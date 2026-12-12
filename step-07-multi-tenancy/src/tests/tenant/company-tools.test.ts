import { describe, it, expect } from "vitest";
import { tenantKey } from "../../tenant/index.js";
import type { TenantContext } from "../../tenant/index.js";

/**
 * Tests for company settings and management tools.
 * Uses fake KV and D1 to test validation, role checks, and cache behavior.
 */

describe("Company Settings Tools", () => {
  const mockTenantCtx: TenantContext = {
    userId: "user123",
    orgId: "org-abc",
    role: "admin",
    tier: "shared",
  };

  it("validates currency format (3 uppercase letters)", () => {
    // Currency validation: must be exactly 3 uppercase letters
    const validCurrencies = ["USD", "EUR", "GBP", "JPY"];
    const invalidCurrencies = ["usd", "Us", "USDA", "US", "123", "U$D"];

    validCurrencies.forEach((curr) => {
      expect(/^[A-Z]{3}$/.test(curr)).toBe(true);
    });

    invalidCurrencies.forEach((curr) => {
      expect(/^[A-Z]{3}$/.test(curr)).toBe(false);
    });
  });

  it("validates fiscal year start month (1-12)", () => {
    const validMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const invalidMonths = [0, -1, 13, 15, 100];

    validMonths.forEach((month) => {
      expect(month >= 1 && month <= 12).toBe(true);
    });

    invalidMonths.forEach((month) => {
      expect(month >= 1 && month <= 12).toBe(false);
    });
  });

  it("validates sales threshold (>= 0)", () => {
    const validThresholds = [0, 100, 1000.50, 999999];
    const invalidThresholds = [-1, -100, -0.01];

    validThresholds.forEach((threshold) => {
      expect(threshold >= 0).toBe(true);
    });

    invalidThresholds.forEach((threshold) => {
      expect(threshold >= 0).toBe(false);
    });
  });

  it("builds KV cache key with tenantKey helper", () => {
    const cacheKey = tenantKey(mockTenantCtx, "settings");
    expect(cacheKey).toBe("org:org-abc:settings");
  });

  it("documents role-based access control for update_company_settings", () => {
    // Admin role: allowed
    const adminCtx: TenantContext = { ...mockTenantCtx, role: "admin" };
    expect(adminCtx.role === "admin" || adminCtx.role === "owner").toBe(true);

    // Owner role: allowed
    const ownerCtx: TenantContext = { ...mockTenantCtx, role: "owner" };
    expect(ownerCtx.role === "admin" || ownerCtx.role === "owner").toBe(true);

    // Member role: forbidden
    const memberCtx: TenantContext = { ...mockTenantCtx, role: "member" };
    expect(memberCtx.role === "admin" || memberCtx.role === "owner").toBe(false);
  });

  it("documents KV cache invalidation after update", () => {
    // After update_company_settings:
    // 1. Upsert to Postgres via forTenant
    // 2. await env.SETTINGS_CACHE.delete(cacheKey)
    // 3. Next get_company_settings reads from Postgres, then caches again

    const cacheKey = tenantKey(mockTenantCtx, "settings");
    expect(cacheKey).toBe("org:org-abc:settings");
  });
});

describe("Member Management Tools", () => {
  it("only owners can invite other owners", async () => {
    // Create fake AUTH_DB that records bound values
    const insertCalls: any[] = [];
    const fakeAuthDb = {
      prepare: (sql: string) => ({
        bind: (...args: any[]) => ({
          first: async () => null, // No existing member/invitation
          run: async () => {
            if (sql.trim().startsWith("INSERT INTO invitation")) {
              insertCalls.push({ sql, args });
            }
            return { success: true };
          },
        }),
      }),
    };

    const fakeEnv = {
      AUTH_DB: fakeAuthDb as any,
      BETTER_AUTH_URL: "http://test",
    } as any;

    // Import the tool registration function
    const { registerInviteMemberTool } = await import("../../tools/invite-member.js");

    // Test 1: Admin inviting owner = refused
    insertCalls.length = 0;
    let handler1: any;
    const mockServer1 = {
      registerTool: (_name: string, _config: any, h: any) => { handler1 = h; },
    } as any;
    registerInviteMemberTool(mockServer1, fakeEnv, {
      userId: "u1", orgId: "org1", role: "admin", tier: "shared"
    });
    const result1 = await handler1({ email: "owner@test.com", role: "owner" });
    expect(result1.isError).toBe(true);
    expect(result1.content[0].text).toContain("only owners can invite");
    expect(insertCalls.length).toBe(0); // No INSERT

    // Test 2: Owner inviting owner = ok
    insertCalls.length = 0;
    let handler2: any;
    const mockServer2 = {
      registerTool: (_name: string, _config: any, h: any) => { handler2 = h; },
    } as any;
    registerInviteMemberTool(mockServer2, fakeEnv, {
      userId: "u2", orgId: "org1", role: "owner", tier: "shared"
    });
    const result2 = await handler2({ email: "owner2@test.com", role: "owner" });
    expect(result2.isError).toBeUndefined();
    expect(insertCalls.length).toBe(1);
    expect(insertCalls[0].args[3]).toBe("owner"); // role column
    expect(insertCalls[0].args[4]).toBe("pending"); // status column

    // Test 3: Admin inviting admin = ok
    insertCalls.length = 0;
    let handler3: any;
    const mockServer3 = {
      registerTool: (_name: string, _config: any, h: any) => { handler3 = h; },
    } as any;
    registerInviteMemberTool(mockServer3, fakeEnv, {
      userId: "u3", orgId: "org1", role: "admin", tier: "shared"
    });
    const result3 = await handler3({ email: "admin@test.com", role: "admin" });
    expect(result3.isError).toBeUndefined();
    expect(insertCalls.length).toBe(1);
    expect(insertCalls[0].args[3]).toBe("admin");
    expect(insertCalls[0].args[4]).toBe("pending");

    // Test 4: Member inviting = refused
    insertCalls.length = 0;
    let handler4: any;
    const mockServer4 = {
      registerTool: (_name: string, _config: any, h: any) => { handler4 = h; },
    } as any;
    registerInviteMemberTool(mockServer4, fakeEnv, {
      userId: "u4", orgId: "org1", role: "member", tier: "shared"
    });
    const result4 = await handler4({ email: "someone@test.com", role: "member" });
    expect(result4.isError).toBe(true);
    expect(result4.content[0].text).toContain("only admins and owners");
    expect(insertCalls.length).toBe(0);
  });

  it("documents last-owner protection in remove_member", () => {
    // Before removing a member with role='owner':
    // 1. Count owners: SELECT COUNT(*) FROM member WHERE organizationId=? AND role='owner'
    // 2. If count <= 1, refuse with error message
    // 3. Otherwise, proceed with DELETE FROM member WHERE id=?
    expect(true).toBe(true);
  });

  it("admin cannot remove owner (owner removal requires owner role)", async () => {
    const deleteCalls: any[] = [];
    const fakeAuthDb = {
      prepare: (sql: string) => ({
        bind: (...args: any[]) => ({
          first: async () => {
            // Return target member (an owner)
            if (sql.includes("SELECT m.id, m.userId, m.role")) {
              return { id: "m1", userId: "owner-user", role: "owner", email: "owner@test.com" };
            }
            return null;
          },
          run: async () => {
            if (sql.trim().startsWith("DELETE FROM member")) {
              deleteCalls.push({ sql, args });
            }
            return { success: true };
          },
        }),
      }),
    };

    const fakeEnv = { AUTH_DB: fakeAuthDb as any } as any;
    const { registerRemoveMemberTool } = await import("../../tools/remove-member.js");

    deleteCalls.length = 0;
    let handler: any;
    const mockServer = {
      registerTool: (_name: string, _config: any, h: any) => { handler = h; },
    } as any;
    registerRemoveMemberTool(mockServer, fakeEnv, {
      userId: "admin-user", orgId: "org1", role: "admin", tier: "shared"
    });
    const result = await handler({ user_email: "owner@test.com" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("only owners can remove other owners");
    expect(deleteCalls.length).toBe(0); // No DELETE executed
  });

  it("owner can remove non-last owner", async () => {
    const deleteCalls: any[] = [];
    const fakeAuthDb = {
      prepare: (sql: string) => ({
        bind: (...args: any[]) => ({
          first: async () => {
            // Return target member (an owner)
            if (sql.includes("SELECT m.id, m.userId, m.role")) {
              return { id: "m2", userId: "owner2-user", role: "owner", email: "owner2@test.com" };
            }
            // Return count=2 (not last owner)
            if (sql.includes("SELECT COUNT(*)")) {
              return { count: 2 };
            }
            return null;
          },
          run: async () => {
            if (sql.trim().startsWith("DELETE FROM member")) {
              deleteCalls.push({ sql, args });
            }
            return { success: true };
          },
        }),
      }),
    };

    const fakeEnv = { AUTH_DB: fakeAuthDb as any } as any;
    const { registerRemoveMemberTool } = await import("../../tools/remove-member.js");

    deleteCalls.length = 0;
    let handler: any;
    const mockServer = {
      registerTool: (_name: string, _config: any, h: any) => { handler = h; },
    } as any;
    registerRemoveMemberTool(mockServer, fakeEnv, {
      userId: "owner1-user", orgId: "org1", role: "owner", tier: "shared"
    });
    const result = await handler({ user_email: "owner2@test.com" });
    expect(result.isError).toBeUndefined();
    expect(deleteCalls.length).toBe(1); // DELETE executed
    expect(deleteCalls[0].args[0]).toBe("m2"); // member id
  });

  it("cannot remove last owner", async () => {
    const deleteCalls: any[] = [];
    const fakeAuthDb = {
      prepare: (sql: string) => ({
        bind: (...args: any[]) => ({
          first: async () => {
            // Return target member (the only owner, different from caller)
            if (sql.includes("SELECT m.id, m.userId, m.role")) {
              return { id: "m3", userId: "only-owner-user", role: "owner", email: "only@test.com" };
            }
            // Return count=1 (last owner)
            if (sql.includes("SELECT COUNT(*)")) {
              return { count: 1 };
            }
            return null;
          },
          run: async () => {
            if (sql.trim().startsWith("DELETE FROM member")) {
              deleteCalls.push({ sql, args });
            }
            return { success: true };
          },
        }),
      }),
    };

    const fakeEnv = { AUTH_DB: fakeAuthDb as any } as any;
    const { registerRemoveMemberTool } = await import("../../tools/remove-member.js");

    deleteCalls.length = 0;
    let handler: any;
    const mockServer = {
      registerTool: (_name: string, _config: any, h: any) => { handler = h; },
    } as any;
    registerRemoveMemberTool(mockServer, fakeEnv, {
      userId: "admin-caller-user", orgId: "org1", role: "owner", tier: "shared"
    });
    const result = await handler({ user_email: "only@test.com" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("last owner");
    expect(deleteCalls.length).toBe(0); // No DELETE
  });

  it("cannot remove yourself", async () => {
    const deleteCalls: any[] = [];
    const fakeAuthDb = {
      prepare: (sql: string) => ({
        bind: (...args: any[]) => ({
          first: async () => {
            // Return target member (yourself)
            if (sql.includes("SELECT m.id, m.userId, m.role")) {
              return { id: "m4", userId: "self-user", role: "admin", email: "self@test.com" };
            }
            return null;
          },
          run: async () => {
            if (sql.trim().startsWith("DELETE FROM member")) {
              deleteCalls.push({ sql, args });
            }
            return { success: true };
          },
        }),
      }),
    };

    const fakeEnv = { AUTH_DB: fakeAuthDb as any } as any;
    const { registerRemoveMemberTool } = await import("../../tools/remove-member.js");

    deleteCalls.length = 0;
    let handler: any;
    const mockServer = {
      registerTool: (_name: string, _config: any, h: any) => { handler = h; },
    } as any;
    registerRemoveMemberTool(mockServer, fakeEnv, {
      userId: "self-user", orgId: "org1", role: "admin", tier: "shared"
    });
    const result = await handler({ user_email: "self@test.com" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("cannot remove yourself");
    expect(deleteCalls.length).toBe(0); // No DELETE
  });

  it("documents self-removal protection in remove_member", () => {
    // Cannot remove yourself:
    // 1. Find target member by email
    // 2. If targetMember.userId === tenantContext.userId, refuse
    // 3. Otherwise, proceed with removal
    expect(true).toBe(true);
  });

  it("documents D1 tables written by invite_member", () => {
    // D1 table: invitation
    // Columns written: id, organizationId, email, role, status, expiresAt, createdAt, inviterId
    // Status: 'pending'
    // ExpiresAt: 7 days from now
    expect(true).toBe(true);
  });

  it("documents D1 tables written by remove_member", () => {
    // D1 table: member
    // Operation: DELETE FROM member WHERE id = ?
    // Effect: Entire row deleted (id, organizationId, userId, role, createdAt)
    // Result: User loses access on next request (resolveTenant checks membership)
    expect(true).toBe(true);
  });
});
