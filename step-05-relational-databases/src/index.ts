import { createMcpHandler } from "agents/mcp/server";
import { requireMcpAuth } from "@better-auth/mcp";
import { createServer } from "./server.js";
import { Env } from "./env.js";
import { env } from "cloudflare:workers";
import { auth } from "./auth.js";
import {
  serveProtectedResourceMetadata,
  serveAuthorizationServerMetadata,
} from "./well-known.js";
import {
  LOGIN_PAGE,
  CONSENT_PAGE,
  SIGNUP_PAGE,
} from "./pages/auth-pages.js";
import type { JWTPayload } from "jose";

/**
 * Authentication context extracted from JWT and database.
 */
export interface AuthContext {
  userId: string;
  orgId: string;
  role: "owner" | "admin" | "member";
}

/**
 * Query the member table to get the user's role in the organization.
 */
async function getMemberRole(
  db: D1Database,
  userId: string,
  orgId: string
): Promise<"owner" | "admin" | "member" | null> {
  const result = await db
    .prepare("SELECT role FROM member WHERE userId = ? AND organizationId = ?")
    .bind(userId, orgId)
    .first<{ role: string }>();

  if (!result) {
    return null;
  }

  // Validate role is one of the expected values
  const role = result.role;
  if (role === "owner" || role === "admin" || role === "member") {
    return role;
  }

  return null;
}

/**
 * MCP handler wrapped with OAuth authentication.
 * Extracts userId and orgId from JWT, queries role from database.
 */
const authenticatedMcpHandler = requireMcpAuth(
  auth,
  async (request: Request, accessTokenClaims: JWTPayload) => {
    // [DEBUG mcp handler] Log successful token validation
    console.log("[DEBUG mcp handler] Token validated, claims:", {
      sub: accessTokenClaims.sub,
      iss: accessTokenClaims.iss,
      aud: accessTokenClaims.aud,
      azp: accessTokenClaims.azp,
      scope: accessTokenClaims.scope,
      organization_id: accessTokenClaims.organization_id,
      exp: accessTokenClaims.exp,
    });

    // Extract userId and orgId from JWT claims
    const userId = accessTokenClaims.sub;
    let orgId = accessTokenClaims.organization_id as string | undefined;

    // If orgId is missing, try to get user's first/only organization
    if (!userId) {
      console.log("[DEBUG mcp handler] REJECT: missing userId (sub claim)");
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32600,
            message: "Invalid token: missing userId",
          },
          id: null,
        }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    if (!orgId) {
      console.log("[DEBUG mcp handler] orgId missing from token, querying user's first membership");

      // Fallback: get user's first organization membership
      const firstMembership = await env.AUTH_DB
        .prepare("SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1")
        .bind(userId)
        .first<{ organizationId: string; role: string }>();

      if (!firstMembership) {
        console.log("[DEBUG mcp handler] REJECT: user has no organization memberships");
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: {
              code: -32600,
              message: "User has no organization. Please create or join an organization first.",
            },
            id: null,
          }),
          {
            status: 403,
            headers: { "Content-Type": "application/json" },
          }
        );
      }

      orgId = firstMembership.organizationId;
      console.log("[DEBUG mcp handler] Using user's first org:", orgId);
    }

    // Query role from database
    const role = await getMemberRole(env.AUTH_DB, userId, orgId);

    if (!role) {
      console.log("[DEBUG mcp handler] REJECT: user not member of org", orgId);
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32600,
            message: "Forbidden: user is not a member of this organization",
          },
          id: null,
        }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    }

    console.log("[DEBUG mcp handler] Auth context created:", { userId, orgId, role });

    // Create auth context
    const authContext: AuthContext = {
      userId,
      orgId,
      role,
    };

    // Create MCP server per request with auth context
    const mcpHandler = createMcpHandler(() =>
      createServer(env, mcpHandler.notify, authContext)
    );

    return mcpHandler(request, env, {} as ExecutionContext);
  },
  {
    // CRITICAL: Must match the resource in mcp() plugin and well-known metadata
    resource: `${env.BETTER_AUTH_URL}/mcp`,
    // CRITICAL: Must match the issuer we publish in well-known metadata
    issuer: `${env.BETTER_AUTH_URL}/api/auth`,
  }
);

/**
 * Route multiplexer for the Worker.
 * Handles MCP, auth, well-known, and UI routes.
 */
async function routeRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  // MCP endpoint - requires OAuth token
  if (pathname === "/mcp") {
    // [DEBUG mcp] Log MCP request details
    const authHeader = request.headers.get("Authorization");
    let jsonRpcMethod = "unknown";

    if (request.method === "POST") {
      try {
        const clonedRequest = request.clone();
        const body = await clonedRequest.json() as { method?: string };
        jsonRpcMethod = body.method || "unknown";
      } catch (e) {
        jsonRpcMethod = "parse-error";
      }
    }

    console.log("[DEBUG mcp] Request:", {
      method: request.method,
      hasAuth: !!authHeader,
      authPrefix: authHeader?.substring(0, 20) + "...",
      jsonRpcMethod,
    });

    const response = await authenticatedMcpHandler(request);

    console.log("[DEBUG mcp] Response:", {
      status: response.status,
      wwwAuth: response.headers.get("WWW-Authenticate")?.substring(0, 100),
      mcpSessionId: response.headers.get("Mcp-Session-Id"),
    });

    return response;
  }

  // Better Auth routes
  if (pathname.startsWith("/api/auth/")) {
    // [DEBUG oauth2/token] Log token requests (never log the actual token or secrets)
    if (pathname === "/api/auth/oauth2/token" && request.method === "POST") {
      console.log("[DEBUG oauth2/token] Token request received");

      const response = await auth.handler(request);

      console.log("[DEBUG oauth2/token] Response:", {
        status: response.status,
        contentType: response.headers.get("Content-Type"),
      });

      return response;
    }

    return auth.handler(request);
  }

  // OAuth discovery metadata (RFC 8414/9728)
  if (pathname === "/.well-known/oauth-protected-resource" ||
      pathname === "/.well-known/oauth-protected-resource/mcp") {
    return serveProtectedResourceMetadata(request);
  }

  if (pathname === "/.well-known/oauth-authorization-server" ||
      pathname === "/.well-known/oauth-authorization-server/api/auth") {
    return serveAuthorizationServerMetadata(request);
  }

  // Auth UI pages
  if (pathname === "/auth/login") {
    return new Response(LOGIN_PAGE, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  if (pathname === "/auth/consent") {
    return new Response(CONSENT_PAGE, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }

  if (pathname === "/auth/signup") {
    return new Response(SIGNUP_PAGE, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // Root - basic info
  if (pathname === "/") {
    return new Response(
      JSON.stringify({
        name: "learn-mcp-step-05",
        version: "1.0.0",
        mcp_endpoint: "/mcp",
        auth_endpoint: "/api/auth",
        discovery: {
          protected_resource: "/.well-known/oauth-protected-resource",
          authorization_server: "/.well-known/oauth-authorization-server",
        },
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  // Not found
  return new Response("Not Found", { status: 404 });
}

/**
 * Cloudflare Worker entry point.
 */
export default {
  fetch(request: Request, _env: Env, ctx: ExecutionContext): Promise<Response> {
    return routeRequest(request);
  },
} satisfies ExportedHandler<Env>;
