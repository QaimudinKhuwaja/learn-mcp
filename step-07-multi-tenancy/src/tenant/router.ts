import type { Env } from "../env.js";
import type { TenantContext } from "./context.js";

/**
 * Tenant router: selects the correct database connection based on tier.
 *
 * The tier is already resolved in TenantContext (looked up once in resolveTenant).
 * This router just maps tier to the correct Hyperdrive connection string.
 *
 * Tools must NOT know about tier - they just call forTenant and get the right database.
 */

/**
 * Injectable connection strings for testing.
 * In production, these come from env.HYPERDRIVE_SHARED and env.HYPERDRIVE_ENTERPRISE.
 */
export interface ConnectionStrings {
  HYPERDRIVE_SHARED: { connectionString: string };
  HYPERDRIVE_ENTERPRISE: { connectionString: string };
}

/**
 * Get the connection string for a tenant based on their tier.
 * Uses the tier already resolved in TenantContext (no database lookup here).
 *
 * @param connections - Connection strings (from env or test fixture)
 * @param tier - 'shared' or 'enterprise' (from tenantContext.tier)
 * @returns Postgres connection string
 */
export function getConnectionString(
  connections: ConnectionStrings,
  tier: "shared" | "enterprise"
): string {
  if (tier === "enterprise") {
    return connections.HYPERDRIVE_ENTERPRISE.connectionString;
  }
  return connections.HYPERDRIVE_SHARED.connectionString;
}

/**
 * Get the connection string for a tenant using their already-resolved tier.
 * No database lookup - tier comes from tenantContext (resolved once in resolveTenant).
 *
 * @param env - Worker environment bindings
 * @param tenantContext - Tenant context with tier already set
 * @returns Connection string for the organization's tier
 */
export function getConnectionStringForTenant(
  env: Env,
  tenantContext: TenantContext
): string {
  return getConnectionString(env, tenantContext.tier);
}

