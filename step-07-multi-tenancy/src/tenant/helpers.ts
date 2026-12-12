import type { TenantContext } from "./context.js";

/**
 * Envelope for queue messages, Workflow params, tasks, and events.
 * Carries the tenant context with background work so it can be re-verified when handled.
 */
export type TenantEnvelope = {
  orgId: string;
  userId: string;
  requestId: string;
};

/**
 * Validate orgId to prevent injection attacks.
 *
 * orgId must:
 * - Not be empty
 * - Only contain safe characters (alphanumeric, dash, underscore)
 * - Not contain ":" which would break key namespacing
 *
 * @param orgId - Organization ID to validate
 * @throws Error if orgId is invalid
 */
function validateOrgId(orgId: string): void {
  if (!orgId) {
    throw new Error("orgId cannot be empty");
  }

  // Check for colon (would break key namespace)
  if (orgId.includes(":")) {
    throw new Error("orgId cannot contain ':' character");
  }

  // Only allow alphanumeric, dash, underscore
  // This prevents injection attacks where a malicious orgId could
  // construct keys like "org:victim-org:settings" by using parts like "../victim-org"
  const safePattern = /^[a-zA-Z0-9_-]+$/;
  if (!safePattern.test(orgId)) {
    throw new Error("orgId contains invalid characters (only alphanumeric, dash, underscore allowed)");
  }
}

/**
 * Validate key parts to prevent injection attacks.
 *
 * Parts must not contain ":" which would break key namespacing.
 *
 * @param parts - Key parts to validate
 * @throws Error if any part is invalid
 */
function validateKeyParts(parts: string[]): void {
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].includes(":")) {
      throw new Error(`Key part at index ${i} contains ':' character`);
    }
  }
}

/**
 * Build a tenant-scoped key for Workers KV, caches, or other stores.
 *
 * Format: org:<orgId>:<part1>:<part2>:...
 *
 * This ensures two companies can never share a cache entry or KV key.
 *
 * Security:
 * - Validates orgId to prevent injection (no ":" allowed)
 * - Validates parts to prevent injection (no ":" allowed)
 * - A malicious part like "org:victim" cannot escape the namespace
 *
 * Examples:
 * - tenantKey(ctx, "settings") → "org:abc123:settings"
 * - tenantKey(ctx, "cache", "users") → "org:abc123:cache:users"
 *
 * @param ctx - Tenant context
 * @param parts - Key parts to append (must not contain ":")
 * @returns Namespaced key
 * @throws Error if orgId or parts contain invalid characters
 */
export function tenantKey(ctx: TenantContext, ...parts: string[]): string {
  validateOrgId(ctx.orgId);
  validateKeyParts(parts);

  return `org:${ctx.orgId}:${parts.join(":")}`;
}

/**
 * Build a tenant-scoped name for a Durable Object.
 *
 * Format: <orgId>-<name>
 *
 * This ensures each company gets its own Durable Object instance.
 *
 * Security:
 * - Validates orgId to prevent injection
 * - Name should be a fixed string from code, not user input
 *
 * Examples:
 * - tenantObjectName(ctx, "chat") → "abc123-chat"
 * - tenantObjectName(ctx, "counter") → "abc123-counter"
 *
 * @param ctx - Tenant context
 * @param name - Object name (should be a fixed string from code)
 * @returns Namespaced object name
 * @throws Error if orgId contains invalid characters
 */
export function tenantObjectName(ctx: TenantContext, name: string): string {
  validateOrgId(ctx.orgId);

  return `${ctx.orgId}-${name}`;
}
