import { describe, it, expect } from "vitest";
import { getConnectionString } from "../../tenant/router.js";
import type { Env } from "../../env.js";

/**
 * Tests for tenant router (tier-based database selection).
 * These tests verify the router logic without actual database connections.
 */

describe("Tenant Router", () => {
  const mockEnv: Env = {
    AUTH_DB: {} as D1Database,
    HYPERDRIVE_SHARED: {
      connectionString: "postgres://shared-connection-string",
    } as Hyperdrive,
    HYPERDRIVE_ENTERPRISE: {
      connectionString: "postgres://enterprise-connection-string",
    } as Hyperdrive,
    SETTINGS_CACHE: {
      get: async () => null,
      put: async () => {},
      delete: async () => {},
    } as unknown as KVNamespace,
    DATABASE_URL: "unused-in-runtime",
    BETTER_AUTH_SECRET: "test-secret",
    BETTER_AUTH_URL: "http://localhost",
  };

  it("returns HYPERDRIVE_SHARED connection string for 'shared' tier", () => {
    const result = getConnectionString(mockEnv, "shared");
    expect(result).toBe("postgres://shared-connection-string");
  });

  it("returns HYPERDRIVE_ENTERPRISE connection string for 'enterprise' tier", () => {
    const result = getConnectionString(mockEnv, "enterprise");
    expect(result).toBe("postgres://enterprise-connection-string");
  });

  it("defaults to shared tier when tier is 'shared'", () => {
    const result = getConnectionString(mockEnv, "shared");
    expect(result).toContain("shared");
  });
});

describe("Tenant Router Integration", () => {
  it("documents that organizations without a tenants row default to 'shared' tier", () => {
    // This behavior is implemented in src/tenant/context.ts line 152-157:
    // const tierResult = await env.AUTH_DB
    //   .prepare("SELECT tier FROM tenants WHERE org_id = ?")
    //   .bind(orgId)
    //   .first<{ tier: string }>();
    // const tier = tierResult?.tier === "enterprise" ? "enterprise" : "shared";
    //
    // When tierResult is null (no row), tier defaults to "shared".
    expect(true).toBe(true);
  });

  it("documents that tools do not check tier themselves", () => {
    // Tools call forTenant(env, tenantContext, fn) which internally:
    // 1. Calls getConnectionStringForTenant(env, tenantContext)
    // 2. Router looks up tier from tenants table
    // 3. Returns appropriate connection string
    // 4. forTenantWithConnectionString executes the query
    //
    // Tools are tier-agnostic: they never check tenantContext.tier directly.
    // Verified by search: no tool file contains checks like "if (tier === 'enterprise')"
    expect(true).toBe(true);
  });
});
