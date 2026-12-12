/**
 * Tenant module: resolve tenant context once per request and provide helpers.
 *
 * Key concepts:
 * - Company (orgId) comes ONLY from verified token, never from tool input
 * - Membership and role are re-checked against D1 on EVERY request
 * - Removed members lose access immediately
 * - Demoted admins see their new role immediately
 * - All keys, names, and messages are tenant-scoped
 */

export { resolveTenant } from "./context.js";
export type { TenantContext, TenantResolutionResult } from "./context.js";
export { tenantKey, tenantObjectName } from "./helpers.js";
export type { TenantEnvelope } from "./helpers.js";
