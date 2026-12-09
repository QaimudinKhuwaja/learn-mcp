import { describe, it, expect, beforeAll, inject } from "vitest";
import { applyD1Migrations } from "cloudflare:test";
import type { D1Migration } from "@cloudflare/vitest-plugin";
import { env, exports } from "cloudflare:workers";
import {
  setupTestEnvironment,
  type TestEnvironment,
} from "./test-helpers/auth";

// MCP JSON-RPC response types
interface McpToolResult {
  result?: {
    content?: Array<{ type: string; text: string }>;
    isError?: boolean;
    structuredContent?: any;
  };
  error?: {
    code: number;
    message: string;
  };
}

interface McpResourcesResult {
  result?: {
    resources?: Array<{
      uri: string;
      name: string;
      description?: string;
      mimeType?: string;
    }>;
  };
  error?: {
    code: number;
    message: string;
  };
}

interface McpResourceReadResult {
  result?: {
    contents?: Array<{
      uri: string;
      mimeType?: string;
      text?: string;
    }>;
  };
  error?: {
    code: number;
    message: string;
  };
}

interface McpPromptResult {
  result?: {
    messages?: Array<{
      role: string;
      content: {
        type: string;
        text: string;
      };
    }>;
  };
  error?: {
    code: number;
    message: string;
  };
}

/**
 * Parse Server-Sent Events (SSE) response to extract JSON from data: lines
 */
function parseSseResponse(sseText: string): unknown {
  const lines = sseText.split("\n");
  for (const line of lines) {
    if (line.startsWith("data: ")) {
      const jsonText = line.substring(6); // Remove "data: " prefix
      return JSON.parse(jsonText);
    }
  }
  throw new Error("No data: line found in SSE response");
}

/**
 * Helper to fetch and validate response status before parsing
 */
async function fetchMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  id: number,
  accessToken?: string
): Promise<McpToolResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Host": "localhost",
    "Accept": "application/json, text/event-stream",
  };

  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const response = await exports.default.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method: "tools/call",
        params: {
          name: toolName,
          arguments: args,
        },
      }),
    })
  );

  // Check HTTP status first
  if (response.status !== 200) {
    const body = await response.text();
    throw new Error(
      `HTTP ${response.status}: ${response.statusText}\n\nBody: ${body}`
    );
  }

  const text = await response.text();

  // Check if it's SSE format
  if (!text.includes("data: ")) {
    throw new Error(
      `Response is not SSE format. Status: ${response.status}\n\nBody: ${text}`
    );
  }

  return parseSseResponse(text) as McpToolResult;
}

/**
 * Helper to call MCP methods (resources/list, resources/read, prompts/get)
 */
async function fetchMcpMethod(
  method: string,
  params: Record<string, unknown>,
  id: number,
  accessToken?: string
): Promise<McpResourcesResult | McpResourceReadResult | McpPromptResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Host": "localhost",
    "Accept": "application/json, text/event-stream",
  };

  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const response = await exports.default.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id,
        method,
        params,
      }),
    })
  );

  if (response.status !== 200) {
    const body = await response.text();
    throw new Error(
      `HTTP ${response.status}: ${response.statusText}\n\nBody: ${body}`
    );
  }

  const text = await response.text();

  if (!text.includes("data: ")) {
    throw new Error(
      `Response is not SSE format. Status: ${response.status}\n\nBody: ${text}`
    );
  }

  return parseSseResponse(text) as McpResourcesResult | McpResourceReadResult | McpPromptResult;
}

// Test environment - shared across all test suites
let testEnv: TestEnvironment;

beforeAll(async () => {
  // Get migrations from global setup (read on Node side)
  const migrations = inject("d1Migrations");

  if (!migrations || !Array.isArray(migrations) || migrations.length === 0) {
    throw new Error(
      `Migrations not properly provided by global setup. Got: ${JSON.stringify(migrations)}`
    );
  }

  // Apply D1 migrations to test database
  await applyD1Migrations(env.AUTH_DB, migrations);

  // Set up test users and organization
  testEnv = await setupTestEnvironment(env.AUTH_DB);
}, 30000); // 30 second timeout for setup

describe("MCP Server - Role-Based Access Control", () => {
  it("should allow owner to call list_company_members", async () => {
    const result = await fetchMcpTool(
      "list_company_members",
      {},
      400,
      testEnv.owner.accessToken
    );

    expect(result.result).toBeDefined();
    expect(result.result!.isError).toBeUndefined();
    expect(result.result!.content![0].text).toContain("member");

    // Should list all 3 members: owner, admin, member
    expect(result.result!.structuredContent).toBeDefined();
    expect(result.result!.structuredContent.members).toHaveLength(3);

    // Find each role
    const ownerMember = result.result!.structuredContent.members.find(
      (m: any) => m.role === "owner"
    );
    const adminMember = result.result!.structuredContent.members.find(
      (m: any) => m.role === "admin"
    );
    const memberMember = result.result!.structuredContent.members.find(
      (m: any) => m.role === "member"
    );

    expect(ownerMember).toBeDefined();
    expect(adminMember).toBeDefined();
    expect(memberMember).toBeDefined();
  });

  it("should allow admin to call list_company_members", async () => {
    const result = await fetchMcpTool(
      "list_company_members",
      {},
      401,
      testEnv.admin.accessToken
    );

    expect(result.result).toBeDefined();
    expect(result.result!.isError).toBeUndefined();
    expect(result.result!.content![0].text).toContain("member");

    // Should list all 3 members
    expect(result.result!.structuredContent.members).toHaveLength(3);
  });

  it("should deny member from calling list_company_members", async () => {
    const result = await fetchMcpTool(
      "list_company_members",
      {},
      402,
      testEnv.member.accessToken
    );

    expect(result.result).toBeDefined();
    expect(result.result!.isError).toBe(true);
    expect(result.result!.content![0].text).toContain("permission");
    expect(result.result!.content![0].text).toContain("admin");
  });
});
