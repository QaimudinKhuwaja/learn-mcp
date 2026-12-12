import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";

/**
 * Register the list_my_companies tool.
 *
 * Lists all organizations the authenticated user belongs to.
 * Shows which organization the user is currently working in (from token).
 * To switch organizations, the user must reconnect and pick a different one.
 */
export function registerListMyCompaniesTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "list_my_companies",
    {
      description:
        "List all companies (organizations) you belong to. " +
        "Shows your role in each company and which one you are currently working in. " +
        "To work in a different company, disconnect and reconnect to this MCP server, " +
        "then select the company you want during the OAuth flow. " +
        "No tool can switch your active company - you must reconnect.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      try {
        // Query D1 for all organizations this user belongs to
        const userId = tenantContext.userId;
        const currentOrgId = tenantContext.orgId;

        // Join member with organization to get org details
        const result = await env.AUTH_DB
          .prepare(`
            SELECT
              m.organizationId as org_id,
              m.role,
              o.name as org_name,
              o.slug
            FROM member m
            JOIN organization o ON o.id = m.organizationId
            WHERE m.userId = ?
            ORDER BY o.name
          `)
          .bind(userId)
          .all<{
            org_id: string;
            role: string;
            org_name: string;
            slug: string;
          }>();

        if (!result.results || result.results.length === 0) {
          return {
            content: [
              {
                type: "text" as const,
                text: "You are not a member of any companies. Create or join a company first.",
              },
            ],
          };
        }

        const companies = result.results.map((row) => ({
          org_id: row.org_id,
          name: row.org_name,
          slug: row.slug,
          role: row.role,
          is_current: row.org_id === currentOrgId,
        }));

        const currentCompany = companies.find((c) => c.is_current);

        let text = `You belong to ${companies.length} ${companies.length === 1 ? "company" : "companies"}:\n\n`;

        for (const company of companies) {
          const marker = company.is_current ? "→ " : "  ";
          const currentLabel = company.is_current ? " (current)" : "";
          text += `${marker}${company.name} - Role: ${company.role}${currentLabel}\n`;
        }

        text += `\nYou are currently working in: ${currentCompany?.name || "unknown"}\n`;
        text += `\nTo switch to a different company, disconnect from this MCP server and reconnect, `;
        text += `then select the company you want during the OAuth authorization flow.`;

        return {
          content: [
            {
              type: "text" as const,
              text,
            },
          ],
          structuredContent: {
            companies,
            current_org_id: currentOrgId,
          },
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error listing companies: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
