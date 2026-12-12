import { McpServer, type ServerNotifier } from "@modelcontextprotocol/server";
import { Env } from "./env.js";
import type { TenantContext } from "./tenant/index.js";
import { registerListCompanyMembersTool } from "./tools/list-company-members.js";
import { registerListMyCompaniesTool } from "./tools/list-my-companies.js";
import { registerInviteMemberTool } from "./tools/invite-member.js";
import { registerRemoveMemberTool } from "./tools/remove-member.js";
import { registerGetCompanySettingsTool } from "./tools/get-company-settings.js";
import { registerUpdateCompanySettingsTool } from "./tools/update-company-settings.js";
import { registerDescribeSchemaTool } from "./tools/describe-schema.js";
import { registerAnswerBusinessQuestionTool } from "./tools/answer-business-question.js";
import { registerCompareDesignsTool } from "./tools/compare-designs.js";
import { registerListOrdersTool } from "./tools/list-orders.js";
import { registerGetSalesSummaryTool } from "./tools/get-sales-summary.js";
import { registerCreateOrderTool } from "./tools/create-order.js";

/**
 * Factory function that creates a fresh MCP server instance per request.
 * This is called by the handler on every request to maintain stateless behavior.
 *
 * @param env - Worker environment bindings (D1 for auth, Hyperdrive for Neon)
 * @param notify - Notification controls for sending list_changed notifications
 * @param tenantContext - Tenant context resolved from verified token (orgId, userId, role, tier)
 * @returns A configured McpServer with all tools registered
 */
export function createServer(
  env: Env,
  notify: ServerNotifier,
  tenantContext: TenantContext
): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-07",
    version: "1.0.0",
    description: "MCP server with OAuth authentication and multi-tenancy",
  });

  // Register company management tools (D1 auth data)
  registerListCompanyMembersTool(server, env.AUTH_DB, tenantContext);
  registerListMyCompaniesTool(server, env, tenantContext);
  registerInviteMemberTool(server, env, tenantContext);
  registerRemoveMemberTool(server, env, tenantContext);

  // Register company settings tools (Postgres + KV cache)
  registerGetCompanySettingsTool(server, env, tenantContext);
  registerUpdateCompanySettingsTool(server, env, tenantContext);

  // Register business data tools (use Neon via Hyperdrive with automatic tier routing)
  // Tools call forTenant(env, tenantContext, fn) which automatically routes to
  // HYPERDRIVE_SHARED or HYPERDRIVE_ENTERPRISE based on the organization's tier
  registerDescribeSchemaTool(server, env, tenantContext);
  registerAnswerBusinessQuestionTool(server, env, tenantContext);
  registerCompareDesignsTool(server, env, tenantContext);
  registerListOrdersTool(server, env, tenantContext);
  registerGetSalesSummaryTool(server, env, tenantContext);
  registerCreateOrderTool(server, env, tenantContext);

  return server;
}
