import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";
import { tenantKey } from "../tenant/index.js";
import { z } from "zod";

/**
 * Register the update_company_settings tool.
 *
 * Updates company settings (currency, fiscal year start, sales threshold).
 * Admin or owner only - members receive 403 error based on CURRENT role from tenantContext.
 * Invalidates KV cache after update.
 */
export function registerUpdateCompanySettingsTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "update_company_settings",
    {
      description:
        "Update company settings (currency, fiscal year start month, sales threshold). " +
        "Admin or owner role required. " +
        "Currency must be 3-letter ISO code (e.g., USD, EUR, GBP). " +
        "Fiscal year start month must be 1-12 (1=January). " +
        "Sales threshold must be >= 0.",
      inputSchema: {
        currency: z.string().length(3).optional().describe("Currency code (3 letters, e.g., USD)"),
        fiscal_year_start_month: z.number().int().min(1).max(12).optional().describe("Fiscal year start month (1-12)"),
        sales_threshold: z.number().min(0).optional().describe("Sales threshold (>= 0)"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      try {
        // Check role: only admin or owner can update settings
        if (tenantContext.role !== "admin" && tenantContext.role !== "owner") {
          return {
            content: [
              {
                type: "text" as const,
                text: "Forbidden: only admins and owners can update company settings. Your current role is: " + tenantContext.role,
              },
            ],
            isError: true,
          };
        }

        // Validate at least one field provided
        if (!input.currency && !input.fiscal_year_start_month && input.sales_threshold === undefined) {
          return {
            content: [
              {
                type: "text" as const,
                text: "No settings provided. Specify at least one of: currency, fiscal_year_start_month, sales_threshold",
              },
            ],
            isError: true,
          };
        }

        // Validate currency format (3 uppercase letters)
        if (input.currency && !/^[A-Z]{3}$/.test(input.currency)) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Invalid currency format. Must be 3 uppercase letters (e.g., USD, EUR, GBP)",
              },
            ],
            isError: true,
          };
        }

        // Upsert settings via forTenant
        const result = await forTenant(env, tenantContext, async (client) => {
          // Build dynamic UPDATE/INSERT based on provided fields
          const updates: string[] = [];
          const values: any[] = [tenantContext.orgId];
          let paramIndex = 2;

          if (input.currency !== undefined) {
            updates.push(`currency = $${paramIndex++}`);
            values.push(input.currency);
          }
          if (input.fiscal_year_start_month !== undefined) {
            updates.push(`fiscal_year_start_month = $${paramIndex++}`);
            values.push(input.fiscal_year_start_month);
          }
          if (input.sales_threshold !== undefined) {
            updates.push(`sales_threshold = $${paramIndex++}`);
            values.push(input.sales_threshold);
          }

          updates.push(`updated_at = NOW()`);
          updates.push(`updated_by = $${paramIndex++}`);
          values.push(tenantContext.userId);

          // Upsert: INSERT with ON CONFLICT UPDATE
          const setClause = updates.join(", ");
          const insertColumns = ["org_id"];
          const insertValues = ["$1"];
          let insertParamIndex = 2;

          if (input.currency !== undefined) {
            insertColumns.push("currency");
            insertValues.push(`$${insertParamIndex++}`);
          }
          if (input.fiscal_year_start_month !== undefined) {
            insertColumns.push("fiscal_year_start_month");
            insertValues.push(`$${insertParamIndex++}`);
          }
          if (input.sales_threshold !== undefined) {
            insertColumns.push("sales_threshold");
            insertValues.push(`$${insertParamIndex++}`);
          }
          insertColumns.push("updated_at", "updated_by");
          insertValues.push("NOW()", `$${insertParamIndex++}`);

          const upsertQuery = `
            INSERT INTO company_settings (${insertColumns.join(", ")})
            VALUES (${insertValues.join(", ")})
            ON CONFLICT (org_id) DO UPDATE SET ${setClause}
            RETURNING currency, fiscal_year_start_month, sales_threshold, updated_at
          `;

          const updateResult = await client.query<{
            currency: string;
            fiscal_year_start_month: number;
            sales_threshold: string;
            updated_at: string;
          }>(upsertQuery, values);

          return {
            currency: updateResult.rows[0].currency,
            fiscal_year_start_month: updateResult.rows[0].fiscal_year_start_month,
            sales_threshold: parseFloat(updateResult.rows[0].sales_threshold),
            updated_at: updateResult.rows[0].updated_at,
          };
        });

        // Invalidate KV cache
        const cacheKey = tenantKey(tenantContext, "settings");
        await env.SETTINGS_CACHE.delete(cacheKey);

        return {
          content: [
            {
              type: "text" as const,
              text: `Company settings updated:\n` +
                `Currency: ${result.currency}\n` +
                `Fiscal year starts: Month ${result.fiscal_year_start_month}\n` +
                `Sales threshold: ${result.sales_threshold}\n` +
                `Updated at: ${result.updated_at}`,
            },
          ],
          structuredContent: result,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error updating company settings: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
