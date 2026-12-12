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
  ACCEPT_INVITATION_PAGE,
} from "./pages/auth-pages.js";
import type { JWTPayload } from "jose";
import { resolveTenant } from "./tenant/index.js";
import type { TenantContext } from "./tenant/index.js";

/**
 * Authentication context extracted from JWT and database.
 * @deprecated Use TenantContext from tenant module instead
 */
export interface AuthContext {
  userId: string;
  orgId: string;
  role: "owner" | "admin" | "member";
}

/**
 * Handle GET /api/auth/invitation/get
 * Retrieves invitation details for the accept page.
 */
async function handleGetInvitation(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const invitationId = url.searchParams.get("id");

  if (!invitationId) {
    return Response.json({ error: "Missing invitation ID" }, { status: 400 });
  }

  try {
    // Query invitation with organization and inviter details
    const result = await env.AUTH_DB
      .prepare(`
        SELECT
          i.id,
          i.organizationId,
          i.email,
          i.role,
          i.status,
          i.expiresAt,
          i.inviterId,
          o.name as organizationName,
          u.name as inviterName
        FROM invitation i
        LEFT JOIN organization o ON i.organizationId = o.id
        LEFT JOIN user u ON i.inviterId = u.id
        WHERE i.id = ?
      `)
      .bind(invitationId)
      .first();

    if (!result) {
      return Response.json({ error: "Invitation not found" }, { status: 404 });
    }

    return Response.json(result, { status: 200 });
  } catch (error) {
    console.error("Error fetching invitation:", error);
    return Response.json({ error: "Failed to fetch invitation" }, { status: 500 });
  }
}

/**
 * Handle POST /api/auth/invitation/accept
 * Accepts an invitation and creates a member record.
 */
async function handleAcceptInvitation(request: Request): Promise<Response> {
  try {
    const body = await request.json() as { invitationId?: string };
    const invitationId = body.invitationId;

    if (!invitationId) {
      return Response.json({ error: "Missing invitation ID" }, { status: 400 });
    }

    // Get current session via Better Auth
    const session = await auth.api.getSession({ headers: request.headers });

    if (!session?.user) {
      return Response.json({ error: "Not authenticated" }, { status: 401 });
    }

    const userId = session.user.id;
    const userEmail = session.user.email;
    const emailVerified = session.user.emailVerified;

    if (!userEmail) {
      return Response.json({ error: "User email not found" }, { status: 400 });
    }

    if (!emailVerified) {
      return Response.json({ error: "Email must be verified" }, { status: 403 });
    }

    // Load invitation
    const invitation = await env.AUTH_DB
      .prepare(`
        SELECT id, organizationId, email, role, status, expiresAt
        FROM invitation
        WHERE id = ?
      `)
      .bind(invitationId)
      .first<{
        id: string;
        organizationId: string;
        email: string;
        role: "owner" | "admin" | "member";
        status: string;
        expiresAt: string;
      }>();

    if (!invitation) {
      return Response.json({ error: "Invitation not found" }, { status: 404 });
    }

    // Verify email match (case-insensitive)
    if (invitation.email.toLowerCase() !== userEmail.toLowerCase()) {
      return Response.json(
        { error: `Invitation is for ${invitation.email}, but you are signed in as ${userEmail}` },
        { status: 403 }
      );
    }

    // Check status
    if (invitation.status !== "pending") {
      return Response.json({ error: `Invitation is ${invitation.status}` }, { status: 400 });
    }

    // Check expiry
    const expiresAt = new Date(invitation.expiresAt);
    if (expiresAt < new Date()) {
      return Response.json({ error: "Invitation has expired" }, { status: 400 });
    }

    // Check if already a member
    const existingMember = await env.AUTH_DB
      .prepare(`
        SELECT id FROM member
        WHERE userId = ? AND organizationId = ?
      `)
      .bind(userId, invitation.organizationId)
      .first();

    if (existingMember) {
      return Response.json({ error: "You are already a member of this organization" }, { status: 400 });
    }

    // Create member record with the invited role
    const memberId = crypto.randomUUID();
    const now = new Date().toISOString();

    await env.AUTH_DB
      .prepare(`
        INSERT INTO member (id, organizationId, userId, role, createdAt)
        VALUES (?, ?, ?, ?, ?)
      `)
      .bind(memberId, invitation.organizationId, userId, invitation.role, now)
      .run();

    // Mark invitation as accepted
    await env.AUTH_DB
      .prepare(`
        UPDATE invitation
        SET status = 'accepted'
        WHERE id = ?
      `)
      .bind(invitationId)
      .run();

    return Response.json(
      {
        success: true,
        member_id: memberId,
        organization_id: invitation.organizationId,
        role: invitation.role,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error accepting invitation:", error);
    return Response.json({ error: "Failed to accept invitation" }, { status: 500 });
  }
}

/**
 * MCP handler wrapped with OAuth authentication.
 * Resolves tenant context from verified token and checks membership on every request.
 */
const authenticatedMcpHandler = requireMcpAuth(
  auth,
  async (request: Request, accessTokenClaims: JWTPayload) => {
    // Resolve tenant context (checks membership and role on EVERY request)
    // This preserves Step 5/6 orgId fallback behavior (lines 82-106 logic is inside resolveTenant)
    const resolution = await resolveTenant(env, accessTokenClaims);

    if (!resolution.success) {
      return resolution.response;
    }

    const tenantContext = resolution.context;

    // Create MCP server per request with tenant context
    const mcpHandler = createMcpHandler(() =>
      createServer(env, mcpHandler.notify, tenantContext)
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
    return authenticatedMcpHandler(request);
  }

  // Better Auth routes
  if (pathname.startsWith("/api/auth/")) {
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

  if (pathname === "/auth/accept-invitation") {
    return new Response(ACCEPT_INVITATION_PAGE, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  }

  // Custom API endpoints for invitation management (before better-auth handler)
  if (pathname === "/api/auth/invitation/get") {
    return handleGetInvitation(request);
  }

  if (pathname === "/api/auth/invitation/accept") {
    return handleAcceptInvitation(request);
  }

  // Root - basic info
  if (pathname === "/") {
    return new Response(
      JSON.stringify({
        name: "learn-mcp-step-07",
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
