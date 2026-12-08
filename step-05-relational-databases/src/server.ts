import { McpServer, type ServerNotifier } from "@modelcontextprotocol/server";
import { Env } from "./env.js";
import type { AuthContext } from "./index.js";
import { registerListCompanyMembersTool } from "./tools/list-company-members.js";
import { registerDescribeSchemaTool } from "./tools/describe-schema.js";
import { registerAnswerBusinessQuestionTool } from "./tools/answer-business-question.js";
import { registerCompareDesignsTool } from "./tools/compare-designs.js";

/**
 * Factory function that creates a fresh MCP server instance per request.
 * This is called by the handler on every request to maintain stateless behavior.
 *
 * @param env - Worker environment bindings (D1 database for auth, DATABASE_URL for Neon)
 * @param notify - Notification controls for sending list_changed notifications
 * @param authContext - Authenticated user context (userId, orgId, role)
 * @returns A configured McpServer with all tools registered
 */
export function createServer(
  env: Env,
  notify: ServerNotifier,
  authContext: AuthContext
): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-05",
    version: "1.0.0",
    description: "MCP server with OAuth authentication and multi-tenancy",
  });

  // Register admin-only tool (uses D1 for auth data)
  registerListCompanyMembersTool(server, env.AUTH_DB, authContext);

  // Register business data tools (use Neon via DATABASE_URL)
  registerDescribeSchemaTool(server, env.DATABASE_URL, authContext);
  registerAnswerBusinessQuestionTool(server, env.DATABASE_URL, authContext);
  registerCompareDesignsTool(server, env.DATABASE_URL, authContext);

  return server;
}
