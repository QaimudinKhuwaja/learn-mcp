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
    // Extract userId and orgId from JWT claims
    const userId = accessTokenClaims.sub;
    const orgId = accessTokenClaims.organization_id as string | undefined;

    if (!userId || !orgId) {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32600,
            message: "Invalid token: missing userId or organizationId",
          },
          id: null,
        }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // Query role from database
    const role = await getMemberRole(env.AUTH_DB, userId, orgId);

    if (!role) {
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
  }
);

/**
 * Route multiplexer for the Worker.
 * Handles MCP, auth, well-known, and UI routes.
 */
function routeRequest(request: Request): Response | Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;

  // MCP endpoint - requires OAuth token
  if (pathname === "/mcp") {
    return authenticatedMcpHandler(request);
  }

  // Better Auth routes
  if (pathname.startsWith("/api/auth/")) {
    return auth.handler(request);
  }

  // OAuth discovery metadata
  if (pathname === "/.well-known/oauth-protected-resource") {
    return serveProtectedResourceMetadata(request);
  }

  if (pathname === "/.well-known/oauth-authorization-server") {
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
      headers: { "Content-Type": "text/html; charset=utf-8" },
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
        name: "learn-mcp-step-04",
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
    return Promise.resolve(routeRequest(request));
  },
} satisfies ExportedHandler<Env>;
