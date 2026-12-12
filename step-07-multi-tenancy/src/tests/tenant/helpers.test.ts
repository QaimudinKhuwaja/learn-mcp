import { describe, it, expect } from "vitest";
import { tenantKey, tenantObjectName } from "../../tenant/helpers.js";
import type { TenantContext } from "../../tenant/context.js";

describe("tenantKey", () => {
  const validCtx: TenantContext = {
    orgId: "org123",
    userId: "user456",
    role: "member",
    tier: "shared",
  };

  it("builds key with single part", () => {
    const key = tenantKey(validCtx, "settings");
    expect(key).toBe("org:org123:settings");
  });

  it("builds key with multiple parts", () => {
    const key = tenantKey(validCtx, "cache", "users", "active");
    expect(key).toBe("org:org123:cache:users:active");
  });

  it("builds key with no parts", () => {
    const key = tenantKey(validCtx, "");
    expect(key).toBe("org:org123:");
  });

  it("rejects orgId with colon (injection attempt)", () => {
    const maliciousCtx: TenantContext = {
      orgId: "org123:victim",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    expect(() => tenantKey(maliciousCtx, "settings")).toThrow(
      "orgId cannot contain ':' character"
    );
  });

  it("rejects part with colon (injection attempt)", () => {
    expect(() => tenantKey(validCtx, "org:victim:settings")).toThrow(
      "Key part at index 0 contains ':' character"
    );
  });

  it("rejects orgId with special characters", () => {
    const maliciousCtx: TenantContext = {
      orgId: "org123/../victim",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    expect(() => tenantKey(maliciousCtx, "settings")).toThrow(
      "orgId contains invalid characters"
    );
  });

  it("allows orgId with safe characters (alphanumeric, dash, underscore)", () => {
    const safeCtx: TenantContext = {
      orgId: "org-123_abc",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    const key = tenantKey(safeCtx, "settings");
    expect(key).toBe("org:org-123_abc:settings");
  });

  it("rejects empty orgId", () => {
    const emptyCtx: TenantContext = {
      orgId: "",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    expect(() => tenantKey(emptyCtx, "settings")).toThrow(
      "orgId cannot be empty"
    );
  });
});

describe("tenantObjectName", () => {
  const validCtx: TenantContext = {
    orgId: "org123",
    userId: "user456",
    role: "member",
    tier: "shared",
  };

  it("builds object name", () => {
    const name = tenantObjectName(validCtx, "chat");
    expect(name).toBe("org123-chat");
  });

  it("builds object name with complex name", () => {
    const name = tenantObjectName(validCtx, "workflow-runner-v2");
    expect(name).toBe("org123-workflow-runner-v2");
  });

  it("rejects orgId with colon (injection attempt)", () => {
    const maliciousCtx: TenantContext = {
      orgId: "victim:org",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    expect(() => tenantObjectName(maliciousCtx, "chat")).toThrow(
      "orgId cannot contain ':' character"
    );
  });

  it("rejects orgId with special characters", () => {
    const maliciousCtx: TenantContext = {
      orgId: "../victim",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    expect(() => tenantObjectName(maliciousCtx, "chat")).toThrow(
      "orgId contains invalid characters"
    );
  });

  it("allows orgId with safe characters", () => {
    const safeCtx: TenantContext = {
      orgId: "org-123_abc",
      userId: "user456",
      role: "member",
      tier: "shared",
    };

    const name = tenantObjectName(safeCtx, "chat");
    expect(name).toBe("org-123_abc-chat");
  });
});
