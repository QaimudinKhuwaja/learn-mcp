import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";

/**
 * Input schema for get_sales_summary tool.
 */
const GetSalesSummaryInputSchema = {
  group_by: z.enum(["month", "product", "customer"]).describe("Group sales by month, product, or customer"),
  date_from: z.string().optional().describe("Start date filter (YYYY-MM-DD)"),
  date_to: z.string().optional().describe("End date filter (YYYY-MM-DD)"),
};

/**
 * Output schema for get_sales_summary tool.
 */
const GetSalesSummaryOutputSchema = z.object({
  groups: z.array(
    z.object({
      group_key: z.string(),
      group_label: z.string(),
      revenue: z.number(),
      order_count: z.number().int(),
    })
  ),
  total_revenue: z.number(),
  total_order_count: z.number().int(),
  summary: z.string(),
});

/**
 * Database row structure for summary query results.
 */
interface SummaryRow {
  group_key: string;
  group_label: string;
  revenue: string;
  order_count: string;
}

/**
 * Registers the get_sales_summary tool with the MCP server.
 * Returns sales summaries grouped by month, product, or customer.
 *
 * @param server - The McpServer instance to register the tool with
 * @param env - Worker environment bindings
 * @param tenantContext - Authenticated tenant context
 */
export function registerGetSalesSummaryTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "get_sales_summary",
    {
      description:
        "Get sales summary grouped by month, product, or customer. " +
        "Returns top 20 groups by revenue with total revenue and order count. " +
        "Use this to analyze sales trends, identify top products, or find best customers. " +
        "Optional date filters let you focus on a specific time period.",
      inputSchema: GetSalesSummaryInputSchema,
      outputSchema: GetSalesSummaryOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      try {
        const result = await forTenant(env, tenantContext, async (client) => {
          // Build query based on group_by
          // Simple explanation: Calculate revenue (quantity * unit_price) and count orders
          // - Join orders with order_items to get quantities and prices
          // - Group by the requested dimension (month, product, or customer)
          // - Filter by org_id (tenant isolation)
          // - Apply optional date filters
          // - Sort by revenue (highest first) and limit to top 20

          const params: any[] = [tenantContext.orgId];
          let paramIndex = 2;
          let whereClauses = ["o.org_id = $1"];

          // Date range filters
          if (input.date_from) {
            whereClauses.push(`o.order_date >= $${paramIndex}`);
            params.push(input.date_from);
            paramIndex++;
          }
          if (input.date_to) {
            whereClauses.push(`o.order_date <= $${paramIndex}`);
            params.push(input.date_to);
            paramIndex++;
          }

          const whereClause = whereClauses.join(" AND ");

          let query: string;
          let totalQuery: string;

          if (input.group_by === "month") {
            // Group by month: Extract year-month from order_date
            // Simple: Show revenue and order count for each month
            query = `
              SELECT
                TO_CHAR(o.order_date, 'YYYY-MM') as group_key,
                TO_CHAR(o.order_date, 'YYYY-MM') as group_label,
                SUM(oi.quantity * oi.unit_price)::text as revenue,
                COUNT(DISTINCT o.order_id)::text as order_count
              FROM orders o
              INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE ${whereClause}
              GROUP BY TO_CHAR(o.order_date, 'YYYY-MM')
              ORDER BY SUM(oi.quantity * oi.unit_price) DESC
              LIMIT 20
            `;

            // Total query for overall stats
            totalQuery = `
              SELECT
                SUM(oi.quantity * oi.unit_price)::text as total_revenue,
                COUNT(DISTINCT o.order_id)::text as total_order_count
              FROM orders o
              INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE ${whereClause}
            `;
          } else if (input.group_by === "product") {
            // Group by product: Join with products table to get product name
            // Simple: Show revenue and order count for each product
            query = `
              SELECT
                p.product_id as group_key,
                p.name as group_label,
                SUM(oi.quantity * oi.unit_price)::text as revenue,
                COUNT(DISTINCT o.order_id)::text as order_count
              FROM orders o
              INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              INNER JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
              WHERE ${whereClause}
              GROUP BY p.org_id, p.product_id, p.name
              ORDER BY SUM(oi.quantity * oi.unit_price) DESC
              LIMIT 20
            `;

            totalQuery = `
              SELECT
                SUM(oi.quantity * oi.unit_price)::text as total_revenue,
                COUNT(DISTINCT o.order_id)::text as total_order_count
              FROM orders o
              INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE ${whereClause}
            `;
          } else {
            // Group by customer: Join with customers table to get customer name
            // Simple: Show revenue and order count for each customer
            query = `
              SELECT
                c.customer_id as group_key,
                c.name as group_label,
                SUM(oi.quantity * oi.unit_price)::text as revenue,
                COUNT(DISTINCT o.order_id)::text as order_count
              FROM orders o
              INNER JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
              INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE ${whereClause}
              GROUP BY c.org_id, c.customer_id, c.name
              ORDER BY SUM(oi.quantity * oi.unit_price) DESC
              LIMIT 20
            `;

            totalQuery = `
              SELECT
                SUM(oi.quantity * oi.unit_price)::text as total_revenue,
                COUNT(DISTINCT o.order_id)::text as total_order_count
              FROM orders o
              INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE ${whereClause}
            `;
          }

          // Execute group query
          const groupResult = await client.query<SummaryRow>(query, params);

          // Execute total query
          const totalResult = await client.query<{
            total_revenue: string;
            total_order_count: string;
          }>(totalQuery, params);

          // Format results
          const groups = groupResult.rows.map((row) => ({
            group_key: row.group_key,
            group_label: row.group_label,
            revenue: parseFloat(row.revenue),
            order_count: parseInt(row.order_count, 10),
          }));

          const total_revenue = totalResult.rows[0]
            ? parseFloat(totalResult.rows[0].total_revenue)
            : 0;
          const total_order_count = totalResult.rows[0]
            ? parseInt(totalResult.rows[0].total_order_count, 10)
            : 0;

          return { groups, total_revenue, total_order_count };
        });

        // Create summary
        const groupType = input.group_by === "month" ? "months" : input.group_by === "product" ? "products" : "customers";
        const summary = `Sales summary by ${input.group_by}: ${result.groups.length} ${groupType}, total revenue $${result.total_revenue.toFixed(2)}, ${result.total_order_count} orders`;

        const structuredContent = {
          groups: result.groups,
          total_revenue: result.total_revenue,
          total_order_count: result.total_order_count,
          summary,
        };

        return {
          content: [
            {
              type: "text" as const,
              text: summary,
            },
          ],
          structuredContent,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error getting sales summary: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
