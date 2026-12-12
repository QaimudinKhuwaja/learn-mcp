import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";
import { z } from "zod";

/**
 * Register the compare_designs tool.
 *
 * Compares results between normalized tables and staging.flat_sales denormalized table.
 * Useful for demonstrating the differences between normalized and denormalized designs,
 * and finding data quality issues (anomalies) in the flat table.
 */
export function registerCompareDesignsTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "compare_designs",
    {
      description:
        "Compare results between normalized tables and staging.flat_sales denormalized table. " +
        "Choose from 3 comparison questions: revenue_by_city, top_products, customer_cities. " +
        "Returns results from both designs plus any anomalies found (e.g., customers with multiple cities " +
        "in the flat table, products with different spellings, revenue discrepancies). " +
        "If the organization has no staging data, the tool reports that clearly.",
      inputSchema: {
        question: z.enum([
          "revenue_by_city",
          "top_products",
          "customer_cities",
        ]).describe("Which comparison question to run"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ question }) => {
      try {
        const result = await forTenant(env, tenantContext, async (client) => {
          const orgId = tenantContext.orgId;
        // First check if org has staging data
        const stagingCheck = await client.query(
          `SELECT COUNT(*) as count FROM staging.flat_sales WHERE org_id = $1`,
          [orgId]
        );

        const hasStagingData = parseInt(stagingCheck.rows[0].count) > 0;

        if (!hasStagingData) {
          return {
            hasStagingData: false,
            question,
            message: `Organization '${orgId}' has no data in staging.flat_sales table. ` +
              `Comparison cannot be performed. Only normalized tables contain data for this organization.`,
          };
        }

        let flatResult, normalizedResult, anomalies: string[] = [];
        let explanation = "";

        switch (question) {
          case "revenue_by_city":
            // Flat: Group by customer_city, sum quantity * product_price
            flatResult = await client.query(
              `SELECT
                customer_city as city,
                SUM(quantity * product_price) as revenue
              FROM staging.flat_sales
              WHERE org_id = $1
              GROUP BY customer_city
              ORDER BY revenue DESC`,
              [orgId]
            );

            // Normalized: Join order_items → orders → customers, group by city
            normalizedResult = await client.query(
              `SELECT
                cu.city,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.order_items oi
              JOIN public.orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
              JOIN public.customers cu ON cu.org_id = o.org_id AND cu.customer_id = o.customer_id
              WHERE oi.org_id = $1
              GROUP BY cu.city
              ORDER BY revenue DESC`,
              [orgId]
            );

            explanation = "Revenue by customer city: flat table vs normalized tables.";

            // Check for anomalies: cities in flat but not normalized, revenue differences
            const flatCities = new Set(flatResult.rows.map((r: any) => r.city));
            const normCities = new Set(normalizedResult.rows.map((r: any) => r.city));

            for (const city of flatCities) {
              if (!normCities.has(city)) {
                anomalies.push(`City "${city}" appears in flat table but not in normalized customers table`);
              }
            }

            break;

          case "top_products":
            // Flat: Group by product_name, sum quantity * product_price
            flatResult = await client.query(
              `SELECT
                product_name,
                SUM(quantity) as units_sold,
                SUM(quantity * product_price) as revenue
              FROM staging.flat_sales
              WHERE org_id = $1
              GROUP BY product_name
              ORDER BY revenue DESC
              LIMIT 10`,
              [orgId]
            );

            // Normalized: Join order_items → products
            normalizedResult = await client.query(
              `SELECT
                p.name as product_name,
                SUM(oi.quantity) as units_sold,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.order_items oi
              JOIN public.products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
              WHERE oi.org_id = $1
              GROUP BY p.name
              ORDER BY revenue DESC
              LIMIT 10`,
              [orgId]
            );

            explanation = "Top products by revenue: flat table vs normalized tables.";

            // Check for anomalies: different product names, revenue discrepancies
            const flatProducts = new Set(flatResult.rows.map((r: any) => r.product_name));
            const normProducts = new Set(normalizedResult.rows.map((r: any) => r.product_name));

            for (const product of flatProducts) {
              if (!normProducts.has(product)) {
                anomalies.push(`Product "${product}" in flat table may have different spelling in normalized tables`);
              }
            }

            break;

          case "customer_cities":
            // Flat: Get distinct customer_email, customer_city pairs (shows update anomalies)
            flatResult = await client.query(
              `SELECT
                customer_email,
                customer_city as city,
                COUNT(*) as occurrence_count
              FROM staging.flat_sales
              WHERE org_id = $1
              GROUP BY customer_email, customer_city
              ORDER BY customer_email, occurrence_count DESC`,
              [orgId]
            );

            // Normalized: Get customer email and city from customers table
            normalizedResult = await client.query(
              `SELECT
                email as customer_email,
                city
              FROM public.customers
              WHERE org_id = $1
              ORDER BY email`,
              [orgId]
            );

            explanation = "Customer cities: flat table vs normalized tables. Shows update anomalies.";

            // Check for update anomalies: customers with multiple cities in flat table
            const customerCitiesMap = new Map<string, Set<string>>();

            for (const row of flatResult.rows) {
              const email = (row as any).customer_email;
              const city = (row as any).city;

              if (!customerCitiesMap.has(email)) {
                customerCitiesMap.set(email, new Set());
              }
              customerCitiesMap.get(email)!.add(city);
            }

            for (const [email, cities] of customerCitiesMap.entries()) {
              if (cities.size > 1) {
                anomalies.push(
                  `UPDATE ANOMALY: Customer "${email}" has ${cities.size} different cities in flat table: ${Array.from(cities).join(', ')}`
                );
              }
            }

            break;

          default:
            throw new Error(`Unknown question: ${question}`);
        }

          return {
            hasStagingData: true,
            question,
            explanation,
            flatResult: flatResult.rows,
            flatRowCount: flatResult.rows.length,
            normalizedResult: normalizedResult.rows,
            normalizedRowCount: normalizedResult.rows.length,
            anomalies,
          };
        });

        // Handle early return for no staging data
        if (!result.hasStagingData) {
          return {
            content: [
              {
                type: "text" as const,
                text: result.message!,
              },
            ],
            structuredContent: {
              question: result.question,
              hasStagingData: false,
              message: "No staging data for this organization",
            },
          };
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `${result.explanation}\n\n` +
                `Flat table: ${result.flatRowCount} row(s)\n` +
                `Normalized tables: ${result.normalizedRowCount} row(s)\n` +
                `Anomalies found: ${result.anomalies!.length}` +
                (result.anomalies!.length > 0 ? `\n\n${result.anomalies!.join('\n')}` : ''),
            },
          ],
          structuredContent: {
            question: result.question,
            hasStagingData: true,
            explanation: result.explanation,
            flatDesign: {
              source: "staging.flat_sales",
              rows: result.flatResult,
              rowCount: result.flatRowCount,
            },
            normalizedDesign: {
              source: "customers, products, orders, order_items tables",
              rows: result.normalizedResult,
              rowCount: result.normalizedRowCount,
            },
            anomalies: result.anomalies,
            anomalyCount: result.anomalies!.length,
          },
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error comparing designs: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
