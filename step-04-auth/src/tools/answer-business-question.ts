import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod/v4";
import type { AuthContext } from "../index.js";

/**
 * Supported business questions as an enum.
 * Each maps to a fixed, parameterized SQL query.
 */
const BUSINESS_QUESTIONS = [
  "monthly_revenue",
  "top_products",
  "top_customers",
  "revenue_by_category",
  "revenue_by_region",
  "average_order_value",
  "sales_growth",
  "customer_retention",
  "product_performance",
  "regional_trends",
] as const;

type BusinessQuestion = (typeof BUSINESS_QUESTIONS)[number];

/**
 * Execute a predefined business question query against normalized tables.
 * All queries are scoped to the user's organization.
 */
async function executeBusinessQuestion(
  db: D1Database,
  question: BusinessQuestion,
  orgId: string,
  startDate?: string,
  endDate?: string
): Promise<{ columns: string[]; rows: any[] }> {
  let query = "";
  const params: any[] = [orgId];

  switch (question) {
    case "monthly_revenue":
      query = `
        SELECT
          strftime('%Y-%m', saleDate) as month,
          SUM(totalAmount) as revenue,
          COUNT(*) as transaction_count
        FROM sale
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY month
        ORDER BY month DESC
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "top_products":
      query = `
        SELECT
          p.name as product_name,
          p.category,
          SUM(s.quantity) as units_sold,
          SUM(s.totalAmount) as total_revenue
        FROM sale s
        JOIN product p ON s.productId = p.id
        WHERE s.organizationId = ?
        ${startDate ? "AND s.saleDate >= ?" : ""}
        ${endDate ? "AND s.saleDate <= ?" : ""}
        GROUP BY p.id, p.name, p.category
        ORDER BY total_revenue DESC
        LIMIT 10
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "top_customers":
      query = `
        SELECT
          c.name as customer_name,
          c.email,
          c.region,
          COUNT(*) as purchase_count,
          SUM(s.totalAmount) as total_spent
        FROM sale s
        JOIN customer c ON s.customerId = c.id
        WHERE s.organizationId = ?
        ${startDate ? "AND s.saleDate >= ?" : ""}
        ${endDate ? "AND s.saleDate <= ?" : ""}
        GROUP BY c.id, c.name, c.email, c.region
        ORDER BY total_spent DESC
        LIMIT 10
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "revenue_by_category":
      query = `
        SELECT
          p.category,
          COUNT(DISTINCT p.id) as product_count,
          SUM(s.quantity) as units_sold,
          SUM(s.totalAmount) as revenue
        FROM sale s
        JOIN product p ON s.productId = p.id
        WHERE s.organizationId = ?
        ${startDate ? "AND s.saleDate >= ?" : ""}
        ${endDate ? "AND s.saleDate <= ?" : ""}
        GROUP BY p.category
        ORDER BY revenue DESC
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "revenue_by_region":
      query = `
        SELECT
          c.region,
          COUNT(DISTINCT c.id) as customer_count,
          COUNT(*) as transaction_count,
          SUM(s.totalAmount) as revenue
        FROM sale s
        JOIN customer c ON s.customerId = c.id
        WHERE s.organizationId = ?
        ${startDate ? "AND s.saleDate >= ?" : ""}
        ${endDate ? "AND s.saleDate <= ?" : ""}
        GROUP BY c.region
        ORDER BY revenue DESC
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "average_order_value":
      query = `
        SELECT
          COUNT(*) as total_orders,
          SUM(totalAmount) as total_revenue,
          AVG(totalAmount) as average_order_value,
          MIN(totalAmount) as min_order,
          MAX(totalAmount) as max_order
        FROM sale
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "sales_growth":
      query = `
        SELECT
          strftime('%Y-%m', saleDate) as month,
          SUM(totalAmount) as revenue,
          LAG(SUM(totalAmount)) OVER (ORDER BY strftime('%Y-%m', saleDate)) as prev_month_revenue,
          ROUND(
            (SUM(totalAmount) - LAG(SUM(totalAmount)) OVER (ORDER BY strftime('%Y-%m', saleDate))) * 100.0 /
            NULLIF(LAG(SUM(totalAmount)) OVER (ORDER BY strftime('%Y-%m', saleDate)), 0),
            2
          ) as growth_percent
        FROM sale
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY month
        ORDER BY month DESC
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "customer_retention":
      query = `
        SELECT
          COUNT(DISTINCT customerId) as total_customers,
          COUNT(DISTINCT CASE WHEN purchase_count > 1 THEN customerId END) as repeat_customers,
          ROUND(
            COUNT(DISTINCT CASE WHEN purchase_count > 1 THEN customerId END) * 100.0 /
            COUNT(DISTINCT customerId),
            2
          ) as retention_rate
        FROM (
          SELECT customerId, COUNT(*) as purchase_count
          FROM sale
          WHERE organizationId = ?
          ${startDate ? "AND saleDate >= ?" : ""}
          ${endDate ? "AND saleDate <= ?" : ""}
          GROUP BY customerId
        )
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "product_performance":
      query = `
        SELECT
          p.name as product_name,
          p.category,
          p.unitPrice,
          COUNT(*) as times_sold,
          SUM(s.quantity) as units_sold,
          SUM(s.totalAmount) as revenue,
          AVG(s.quantity) as avg_quantity_per_order
        FROM sale s
        JOIN product p ON s.productId = p.id
        WHERE s.organizationId = ?
        ${startDate ? "AND s.saleDate >= ?" : ""}
        ${endDate ? "AND s.saleDate <= ?" : ""}
        GROUP BY p.id, p.name, p.category, p.unitPrice
        ORDER BY revenue DESC
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    case "regional_trends":
      query = `
        SELECT
          c.region,
          strftime('%Y-%m', s.saleDate) as month,
          COUNT(*) as transaction_count,
          SUM(s.totalAmount) as revenue
        FROM sale s
        JOIN customer c ON s.customerId = c.id
        WHERE s.organizationId = ?
        ${startDate ? "AND s.saleDate >= ?" : ""}
        ${endDate ? "AND s.saleDate <= ?" : ""}
        GROUP BY c.region, month
        ORDER BY c.region, month DESC
      `;
      if (startDate) params.push(startDate);
      if (endDate) params.push(endDate);
      break;

    default:
      throw new Error(`Unknown business question: ${question}`);
  }

  const result = await db.prepare(query).bind(...params).all();

  // Extract column names from first row
  const columns = result.results.length > 0 ? Object.keys(result.results[0]) : [];

  return {
    columns,
    rows: result.results,
  };
}

/**
 * Register the answer_business_question tool.
 *
 * Runs one of 10 predefined business queries against the normalized database schema.
 * All queries are read-only and scoped to the user's organization.
 *
 * The model cannot provide arbitrary SQL - only select from the predefined question enum.
 */
export function registerAnswerBusinessQuestionTool(
  server: McpServer,
  db: D1Database,
  authContext: AuthContext
): void {
  server.registerTool(
    "answer_business_question",
    {
      description:
        "Answer a predefined business question using your organization's sales data. " +
        "Choose from 10 fixed queries: monthly_revenue (revenue by month), top_products (best sellers), " +
        "top_customers (highest spenders), revenue_by_category (sales by product category), " +
        "revenue_by_region (sales by customer region), average_order_value (order statistics), " +
        "sales_growth (month-over-month growth rates), customer_retention (repeat customer rate), " +
        "product_performance (detailed product metrics), regional_trends (regional sales over time). " +
        "Optionally filter by date range. Use describe_schema first to understand the data model.",
      inputSchema: z.object({
        question: z.enum(BUSINESS_QUESTIONS).describe("The business question to answer"),
        startDate: z.string().optional().describe("Optional start date filter (YYYY-MM-DD format)"),
        endDate: z.string().optional().describe("Optional end date filter (YYYY-MM-DD format)"),
      }),
      readOnlyHint: true,
    },
    async ({ question, startDate, endDate }) => {
      const result = await executeBusinessQuestion(
        db,
        question as BusinessQuestion,
        authContext.orgId,
        startDate,
        endDate
      );

      // Format as a readable table
      let resultText = `Business Question: ${question}\n`;
      if (startDate || endDate) {
        resultText += `Date Range: ${startDate || "beginning"} to ${endDate || "present"}\n`;
      }
      resultText += `\nResults (${result.rows.length} rows):\n\n`;

      if (result.rows.length === 0) {
        resultText += "No data found for the specified criteria.\n";
      } else {
        // Create a simple text table
        const colWidths = result.columns.map((col) =>
          Math.max(
            col.length,
            ...result.rows.map((row) => String(row[col] ?? "").length)
          )
        );

        // Header
        resultText +=
          result.columns.map((col, i) => col.padEnd(colWidths[i])).join(" | ") + "\n";
        resultText += colWidths.map((w) => "-".repeat(w)).join("-+-") + "\n";

        // Rows
        for (const row of result.rows) {
          resultText +=
            result.columns
              .map((col, i) => String(row[col] ?? "").padEnd(colWidths[i]))
              .join(" | ") + "\n";
        }
      }

      return {
        content: [
          {
            type: "text",
            text: resultText,
          },
        ],
        structuredContent: {
          question,
          dateRange: { startDate: startDate || null, endDate: endDate || null },
          columns: result.columns,
          rows: result.rows,
        },
      };
    }
  );
}
