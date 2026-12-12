import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";
import { tenantKey } from "../tenant/index.js";

/**
 * Register the get_company_settings tool.
 *
 * Reads company settings from KV cache first, then from Postgres if not cached.
 * Caches the result in KV with a 5-minute TTL.
 */
export function registerGetCompanySettingsTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "get_company_settings",
    {
      description:
        "Get company settings like currency, fiscal year start month, and sales threshold. " +
        "Returns cached settings if available, otherwise reads from database. " +
        "Any member can read settings.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      try {
        const cacheKey = tenantKey(tenantContext, "settings");

        // Try KV cache first
        const cached = await env.SETTINGS_CACHE.get(cacheKey, "json");
        if (cached) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Company settings (cached):\n` +
                  `Currency: ${(cached as any).currency}\n` +
                  `Fiscal year starts: Month ${(cached as any).fiscal_year_start_month}\n` +
                  `Sales threshold: ${(cached as any).sales_threshold}\n` +
                  `Last updated: ${(cached as any).updated_at || "never"}`,
              },
            ],
            structuredContent: cached,
          };
        }

        // Not in cache - read from database
        const result = await forTenant(env, tenantContext, async (client) => {
          const settingsResult = await client.query<{
            currency: string;
            fiscal_year_start_month: number;
            sales_threshold: string;
            updated_at: string | null;
            updated_by: string | null;
          }>(
            "SELECT currency, fiscal_year_start_month, sales_threshold, updated_at, updated_by FROM company_settings WHERE org_id = $1",
            [tenantContext.orgId]
          );

          if (settingsResult.rows.length === 0) {
            // No settings row - return defaults
            return {
              currency: "USD",
              fiscal_year_start_month: 1,
              sales_threshold: 0,
              updated_at: null,
              updated_by: null,
            };
          }

          return {
            currency: settingsResult.rows[0].currency,
            fiscal_year_start_month: settingsResult.rows[0].fiscal_year_start_month,
            sales_threshold: parseFloat(settingsResult.rows[0].sales_threshold),
            updated_at: settingsResult.rows[0].updated_at,
            updated_by: settingsResult.rows[0].updated_by,
          };
        });

        // Cache for 5 minutes (300 seconds)
        await env.SETTINGS_CACHE.put(cacheKey, JSON.stringify(result), {
          expirationTtl: 300,
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `Company settings:\n` +
                `Currency: ${result.currency}\n` +
                `Fiscal year starts: Month ${result.fiscal_year_start_month}\n` +
                `Sales threshold: ${result.sales_threshold}\n` +
                `Last updated: ${result.updated_at || "never"}`,
            },
          ],
          structuredContent: result,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error reading company settings: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
