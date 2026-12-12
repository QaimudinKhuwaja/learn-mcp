import type { JWTPayload } from "jose";
import type { Env } from "../env.js";

/**
 * Tenant context resolved from verified token and checked against database.
 * This context is resolved once per request and passed to every handler.
 */
export interface TenantContext {
  orgId: string;
  userId: string;
  role: "owner" | "admin" | "member";
  tier: "shared" | "enterprise";
}

/**
 * Result of tenant resolution - either success or error response.
 */
export type TenantResolutionResult =
  | { success: true; context: TenantContext }
  | { success: false; response: Response };

/**
 * Tier lookup function type for dependency injection in tests.
 */
export type TierLookupFn = (
  env: Env,
  orgId: string
) => Promise<"shared" | "enterprise">;

/**
 * Default tier lookup implementation.
 * Queries the tenants table in the shared Postgres database via HYPERDRIVE_SHARED.
 * Returns "shared" if no row found, "enterprise" if tier column is "enterprise".
 * Throws on query errors (network, DB down, bad binding).
 */
export async function lookupTier(
  env: Env,
  orgId: string
): Promise<"shared" | "enterprise"> {
  const { Client } = await import("pg");
  const client = new Client({
    connectionString: env.HYPERDRIVE_SHARED.connectionString,
  });

  await client.connect();
  const tierResult = await client.query<{ tier: string }>(
    "SELECT tier FROM public.tenants WHERE org_id = $1",
    [orgId]
  );
  await client.end();

  if (tierResult.rows.length > 0 && tierResult.rows[0].tier === "enterprise") {
    return "enterprise";
  }
  return "shared";
}

/**
 * Resolve tenant context from verified JWT claims.
 *
 * This function:
 * 1. Extracts userId and orgId from the verified token
 * 2. Falls back to user's first organization if orgId is missing (Step 5/6 behavior)
 * 3. Checks membership in D1 on EVERY request (removed members lose access immediately)
 * 4. Reads the CURRENT role from the database (not from token)
 * 5. Looks up tier from tenants table (shared vs enterprise)
 *
 * Security notes:
 * - Company ID comes ONLY from the verified token, never from tool input
 * - Membership is re-checked on every request, so removals take effect immediately
 * - Role is read fresh from database, so demotions take effect immediately
 * - Tier lookup errors refuse the request (fail closed, not fail open)
 *
 * @param env - Worker environment bindings
 * @param accessTokenClaims - Verified JWT payload from Better Auth
 * @param tierLookupFn - Optional tier lookup function (for testing)
 * @returns TenantResolutionResult - either context or error response
 */
export async function resolveTenant(
  env: Env,
  accessTokenClaims: JWTPayload,
  tierLookupFn: TierLookupFn = lookupTier
): Promise<TenantResolutionResult> {
  // Extract userId from token
  const userId = accessTokenClaims.sub;
  if (!userId) {
    return {
      success: false,
      response: new Response(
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
      ),
    };
  }

  // Extract orgId from token (may be undefined)
  let orgId = accessTokenClaims.organization_id as string | undefined;

  // Fallback: if orgId is missing, get user's first organization
  // This preserves Step 5/6 auth behavior (src/index.ts lines 82-106)
  if (!orgId) {
    const firstMembership = await env.AUTH_DB
      .prepare("SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1")
      .bind(userId)
      .first<{ organizationId: string; role: string }>();

    if (!firstMembership) {
      return {
        success: false,
        response: new Response(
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
        ),
      };
    }

    orgId = firstMembership.organizationId;
  }

  // Check membership and get CURRENT role from database
  // This happens on EVERY request, so:
  // - Removed members lose access on their next call
  // - Demoted admins see their new role immediately
  const membership = await env.AUTH_DB
    .prepare("SELECT role FROM member WHERE userId = ? AND organizationId = ?")
    .bind(userId, orgId)
    .first<{ role: string }>();

  if (!membership) {
    return {
      success: false,
      response: new Response(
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
          headers: { "Content-Type": "application/json" },
        }
      ),
    };
  }

  // Validate role
  const role = membership.role;
  if (role !== "owner" && role !== "admin" && role !== "member") {
    return {
      success: false,
      response: new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          error: {
            code: -32600,
            message: "Invalid role in membership record",
          },
          id: null,
        }),
        {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }
      ),
    };
  }

  // Get tier for this organization from tenants table
  // Uses injected tierLookupFn (defaults to lookupTier which queries Postgres)
  let tier: "shared" | "enterprise";
  try {
    tier = await tierLookupFn(env, orgId);
  } catch (error) {
    // Query error (network, DB down, bad binding) = REFUSE request (fail closed)
    // Do NOT default to shared on error - that's fail open
    console.error("Tier lookup query failed:", error);
    return {
      success: false,
      response: Response.json(
        { error: "Failed to determine organization tier. Please try again." },
        { status: 503 }
      ),
    };
  }

  return {
    success: true,
    context: {
      orgId,
      userId,
      role: role as "owner" | "admin" | "member",
      tier,
    },
  };
}
