import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";
import { z } from "zod";

/**
 * Register the answer_business_question tool.
 *
 * Runs one of 10 predefined business questions against the normalized tables.
 * All queries are scoped to the organization and use fixed, parameterized SQL.
 */
export function registerAnswerBusinessQuestionTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "answer_business_question",
    {
      description:
        "Answer one of 10 predefined business questions about sales data. " +
        "Questions cover: monthly revenue, top products, best customers, revenue by category, " +
        "orders per month, average order value, top cities, products never ordered, " +
        "repeat customers, and revenue by customer city. " +
        "All queries run against the normalized tables and are scoped to your organization. " +
        "Use describe_schema first to understand the data model.",
      inputSchema: {
        question: z.enum([
          "monthly_revenue",
          "top_products",
          "best_customers",
          "revenue_by_category",
          "orders_per_month",
          "average_order_value",
          "top_cities",
          "products_never_ordered",
          "repeat_customers",
          "revenue_by_customer_city",
        ]).describe("Which business question to answer"),
        limit: z.number().int().min(1).max(20).optional().default(5)
          .describe("Maximum number of results to return (1-20, default 5)"),
        year: z.number().int().min(2020).max(2030).optional().default(2024)
          .describe("Filter by year (default 2024)"),
      },
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ question, limit = 5, year = 2024 }) => {
      try {
        const result = await forTenant(env, tenantContext, async (client) => {
          const orgId = tenantContext.orgId;
          let queryResult;
          let explanation = "";

        switch (question) {
          case "monthly_revenue":
            // Groups order_items by month, sums quantity * unit_price as revenue
            queryResult = await client.query(
              `SELECT
                TO_CHAR(o.order_date, 'YYYY-MM') as month,
                COUNT(DISTINCT o.order_id) as order_count,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.orders o
              JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE o.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY TO_CHAR(o.order_date, 'YYYY-MM')
              ORDER BY month`,
              [orgId, year]
            );
            explanation = `Monthly revenue for ${year}, grouped by month. Revenue = sum of (quantity × unit_price).`;
            break;

          case "top_products":
            // Joins order_items → products → categories, groups by product, orders by revenue
            queryResult = await client.query(
              `SELECT
                p.name as product_name,
                c.name as category,
                SUM(oi.quantity) as units_sold,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.order_items oi
              JOIN public.products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
              JOIN public.categories c ON c.org_id = p.org_id AND c.category_id = p.category_id
              JOIN public.orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
              WHERE oi.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY p.name, c.name
              ORDER BY revenue DESC
              LIMIT $3`,
              [orgId, year, limit]
            );
            explanation = `Top ${limit} products by revenue in ${year}. Revenue = sum of (quantity × unit_price).`;
            break;

          case "best_customers":
            // Joins order_items → orders → customers, groups by customer, orders by total spent
            queryResult = await client.query(
              `SELECT
                cu.name as customer_name,
                cu.email,
                cu.city,
                COUNT(DISTINCT o.order_id) as order_count,
                SUM(oi.quantity * oi.unit_price) as total_spent
              FROM public.order_items oi
              JOIN public.orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
              JOIN public.customers cu ON cu.org_id = o.org_id AND cu.customer_id = o.customer_id
              WHERE oi.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY cu.name, cu.email, cu.city
              ORDER BY total_spent DESC
              LIMIT $3`,
              [orgId, year, limit]
            );
            explanation = `Top ${limit} customers by total spending in ${year}.`;
            break;

          case "revenue_by_category":
            // Joins order_items → products → categories, groups by category
            queryResult = await client.query(
              `SELECT
                c.name as category,
                COUNT(DISTINCT p.product_id) as product_count,
                SUM(oi.quantity) as units_sold,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.order_items oi
              JOIN public.products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
              JOIN public.categories c ON c.org_id = p.org_id AND c.category_id = p.category_id
              JOIN public.orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
              WHERE oi.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY c.name
              ORDER BY revenue DESC`,
              [orgId, year]
            );
            explanation = `Revenue breakdown by product category for ${year}.`;
            break;

          case "orders_per_month":
            // Counts distinct orders grouped by month
            queryResult = await client.query(
              `SELECT
                TO_CHAR(order_date, 'YYYY-MM') as month,
                COUNT(DISTINCT order_id) as order_count
              FROM public.orders
              WHERE org_id = $1 AND EXTRACT(YEAR FROM order_date) = $2
              GROUP BY TO_CHAR(order_date, 'YYYY-MM')
              ORDER BY month`,
              [orgId, year]
            );
            explanation = `Number of orders per month in ${year}.`;
            break;

          case "average_order_value":
            // Calculates average order value (sum of order_items per order, then AVG)
            queryResult = await client.query(
              `SELECT
                COUNT(DISTINCT o.order_id) as total_orders,
                SUM(oi.quantity * oi.unit_price) as total_revenue,
                AVG(order_totals.order_value) as average_order_value,
                MIN(order_totals.order_value) as min_order_value,
                MAX(order_totals.order_value) as max_order_value
              FROM public.orders o
              JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              JOIN (
                SELECT
                  oi2.org_id,
                  oi2.order_id,
                  SUM(oi2.quantity * oi2.unit_price) as order_value
                FROM public.order_items oi2
                WHERE oi2.org_id = $1
                GROUP BY oi2.org_id, oi2.order_id
              ) order_totals ON order_totals.org_id = o.org_id AND order_totals.order_id = o.order_id
              WHERE o.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2`,
              [orgId, year]
            );
            explanation = `Average order value statistics for ${year}.`;
            break;

          case "top_cities":
            // Joins order_items → orders → customers, groups by city, orders by revenue
            queryResult = await client.query(
              `SELECT
                cu.city,
                COUNT(DISTINCT cu.customer_id) as customer_count,
                COUNT(DISTINCT o.order_id) as order_count,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.order_items oi
              JOIN public.orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
              JOIN public.customers cu ON cu.org_id = o.org_id AND cu.customer_id = o.customer_id
              WHERE oi.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY cu.city
              ORDER BY revenue DESC
              LIMIT $3`,
              [orgId, year, limit]
            );
            explanation = `Top ${limit} cities by revenue in ${year}.`;
            break;

          case "products_never_ordered":
            // Products that don't appear in order_items for this org
            queryResult = await client.query(
              `SELECT
                p.name as product_name,
                c.name as category,
                p.price as current_price
              FROM public.products p
              JOIN public.categories c ON c.org_id = p.org_id AND c.category_id = p.category_id
              WHERE p.org_id = $1
                AND NOT EXISTS (
                  SELECT 1
                  FROM public.order_items oi
                  WHERE oi.org_id = p.org_id AND oi.product_id = p.product_id
                )
              ORDER BY p.name
              LIMIT $2`,
              [orgId, limit]
            );
            explanation = `Products that have never been ordered (up to ${limit}).`;
            break;

          case "repeat_customers":
            // Customers who have more than one order
            queryResult = await client.query(
              `SELECT
                cu.name as customer_name,
                cu.email,
                cu.city,
                COUNT(DISTINCT o.order_id) as order_count,
                SUM(oi.quantity * oi.unit_price) as total_spent
              FROM public.orders o
              JOIN public.customers cu ON cu.org_id = o.org_id AND cu.customer_id = o.customer_id
              JOIN public.order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
              WHERE o.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY cu.name, cu.email, cu.city
              HAVING COUNT(DISTINCT o.order_id) > 1
              ORDER BY order_count DESC
              LIMIT $3`,
              [orgId, year, limit]
            );
            explanation = `Top ${limit} repeat customers (2+ orders) in ${year}.`;
            break;

          case "revenue_by_customer_city":
            // Same as top_cities
            queryResult = await client.query(
              `SELECT
                cu.city,
                COUNT(DISTINCT cu.customer_id) as customer_count,
                COUNT(DISTINCT o.order_id) as order_count,
                SUM(oi.quantity * oi.unit_price) as revenue
              FROM public.order_items oi
              JOIN public.orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
              JOIN public.customers cu ON cu.org_id = o.org_id AND cu.customer_id = o.customer_id
              WHERE oi.org_id = $1 AND EXTRACT(YEAR FROM o.order_date) = $2
              GROUP BY cu.city
              ORDER BY revenue DESC
              LIMIT $3`,
              [orgId, year, limit]
            );
            explanation = `Revenue by customer city (top ${limit}) for ${year}.`;
            break;

          default:
            throw new Error(`Unknown question: ${question}`);
        }

          return {
            explanation,
            rows: queryResult.rows,
            rowCount: queryResult.rows.length,
          };
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `${result.explanation}\n\nResults: ${result.rowCount} row(s)`,
            },
          ],
          structuredContent: {
            question,
            year,
            limit,
            explanation: result.explanation,
            rows: result.rows,
            rowCount: result.rowCount,
          },
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error answering business question: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
