import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod/v4";
import type { AuthContext } from "../index.js";

/**
 * Business questions that can be compared between designs.
 * Must be a subset of the questions supported by answer_business_question.
 */
const COMPARABLE_QUESTIONS = [
  "monthly_revenue",
  "top_products",
  "top_customers",
  "revenue_by_category",
  "revenue_by_region",
] as const;

type ComparableQuestion = (typeof COMPARABLE_QUESTIONS)[number];

/**
 * Execute a business question against the normalized schema.
 */
async function executeNormalizedQuery(
  db: D1Database,
  question: ComparableQuestion,
  orgId: string,
  startDate?: string,
  endDate?: string
): Promise<any[]> {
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
      break;
  }

  if (startDate) params.push(startDate);
  if (endDate) params.push(endDate);

  const result = await db.prepare(query).bind(...params).all();
  return result.results;
}

/**
 * Execute a business question against the flat_sales staging table.
 */
async function executeFlatQuery(
  db: D1Database,
  question: ComparableQuestion,
  orgId: string,
  startDate?: string,
  endDate?: string
): Promise<any[]> {
  let query = "";
  const params: any[] = [orgId];

  switch (question) {
    case "monthly_revenue":
      query = `
        SELECT
          strftime('%Y-%m', saleDate) as month,
          SUM(totalAmount) as revenue,
          COUNT(*) as transaction_count
        FROM flat_sales
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY month
        ORDER BY month DESC
      `;
      break;

    case "top_products":
      query = `
        SELECT
          productName as product_name,
          productCategory as category,
          SUM(quantity) as units_sold,
          SUM(totalAmount) as total_revenue
        FROM flat_sales
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY productName, productCategory
        ORDER BY total_revenue DESC
        LIMIT 10
      `;
      break;

    case "top_customers":
      query = `
        SELECT
          customerName as customer_name,
          customerEmail as email,
          customerRegion as region,
          COUNT(*) as purchase_count,
          SUM(totalAmount) as total_spent
        FROM flat_sales
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY customerName, customerEmail, customerRegion
        ORDER BY total_spent DESC
        LIMIT 10
      `;
      break;

    case "revenue_by_category":
      query = `
        SELECT
          productCategory as category,
          COUNT(DISTINCT productName) as product_count,
          SUM(quantity) as units_sold,
          SUM(totalAmount) as revenue
        FROM flat_sales
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY productCategory
        ORDER BY revenue DESC
      `;
      break;

    case "revenue_by_region":
      query = `
        SELECT
          customerRegion as region,
          COUNT(DISTINCT customerEmail) as customer_count,
          COUNT(*) as transaction_count,
          SUM(totalAmount) as revenue
        FROM flat_sales
        WHERE organizationId = ?
        ${startDate ? "AND saleDate >= ?" : ""}
        ${endDate ? "AND saleDate <= ?" : ""}
        GROUP BY customerRegion
        ORDER BY revenue DESC
      `;
      break;
  }

  if (startDate) params.push(startDate);
  if (endDate) params.push(endDate);

  const result = await db.prepare(query).bind(...params).all();
  return result.results;
}

/**
 * Compare results from normalized and flat queries.
 * Detect differences and anomalies.
 */
function compareResults(
  normalizedRows: any[],
  flatRows: any[],
  question: ComparableQuestion
): {
  match: boolean;
  differences: string[];
  anomalies: string[];
} {
  const differences: string[] = [];
  const anomalies: string[] = [];

  // Compare row counts
  if (normalizedRows.length !== flatRows.length) {
    differences.push(
      `Row count mismatch: normalized has ${normalizedRows.length} rows, flat has ${flatRows.length} rows`
    );
  }

  // For revenue comparisons, check if totals match
  if (question.includes("revenue") || question === "top_customers") {
    const normalizedTotal = normalizedRows.reduce(
      (sum, row) => sum + (Number(row.revenue) || Number(row.total_spent) || 0),
      0
    );
    const flatTotal = flatRows.reduce(
      (sum, row) => sum + (Number(row.revenue) || Number(row.total_spent) || 0),
      0
    );

    const diff = Math.abs(normalizedTotal - flatTotal);
    const percentDiff = normalizedTotal > 0 ? (diff / normalizedTotal) * 100 : 0;

    if (percentDiff > 0.01) {
      // More than 0.01% difference
      anomalies.push(
        `Revenue total mismatch: normalized = ${normalizedTotal.toFixed(2)}, ` +
          `flat = ${flatTotal.toFixed(2)}, difference = ${diff.toFixed(2)} (${percentDiff.toFixed(2)}%)`
      );
    }
  }

  // Check for data quality issues in flat table
  // Look for duplicate entries that shouldn't exist in normalized design
  if (question === "top_products" || question === "top_customers") {
    const flatNames = flatRows.map((row) => row.product_name || row.customer_name);
    const uniqueNames = new Set(flatNames);

    if (flatNames.length !== uniqueNames.size) {
      anomalies.push(
        `Flat table has duplicate entries: ${flatNames.length} rows but only ${uniqueNames.size} unique names. ` +
          `This suggests data quality issues in the denormalized staging table.`
      );
    }
  }

  // Check transaction counts if available
  if (normalizedRows[0]?.transaction_count !== undefined) {
    const normalizedTxCount = normalizedRows.reduce(
      (sum, row) => sum + Number(row.transaction_count),
      0
    );
    const flatTxCount = flatRows.reduce(
      (sum, row) => sum + Number(row.transaction_count),
      0
    );

    if (normalizedTxCount !== flatTxCount) {
      differences.push(
        `Transaction count mismatch: normalized = ${normalizedTxCount}, flat = ${flatTxCount}`
      );
    }
  }

  const match = differences.length === 0 && anomalies.length === 0;

  return { match, differences, anomalies };
}

/**
 * Register the compare_designs tool.
 *
 * Runs one business question against both the normalized schema (sale/customer/product)
 * and the denormalized staging table (flat_sales), then reports differences and anomalies.
 *
 * This helps validate data integrity and understand trade-offs between normalized and flat designs.
 */
export function registerCompareDesignsTool(
  server: McpServer,
  db: D1Database,
  authContext: AuthContext
): void {
  server.registerTool(
    "compare_designs",
    {
      description:
        "Compare query results between normalized database design (sale/customer/product tables with foreign keys) " +
        "and denormalized staging design (flat_sales table with redundant data). " +
        "Choose from 5 comparable questions: monthly_revenue, top_products, top_customers, revenue_by_category, revenue_by_region. " +
        "Reports differences in results and data quality anomalies. " +
        "Use this to validate data integrity and understand trade-offs between normalized and flat schemas. " +
        "Run describe_schema first to see the table structures being compared.",
      inputSchema: z.object({
        question: z.enum(COMPARABLE_QUESTIONS).describe("The business question to compare between designs"),
        startDate: z.string().optional().describe("Optional start date filter (YYYY-MM-DD format)"),
        endDate: z.string().optional().describe("Optional end date filter (YYYY-MM-DD format)"),
      }),
      readOnlyHint: true,
    },
    async ({ question, startDate, endDate }) => {
      // Run query against both designs
      const [normalizedRows, flatRows] = await Promise.all([
        executeNormalizedQuery(
          db,
          question as ComparableQuestion,
          authContext.orgId,
          startDate,
          endDate
        ),
        executeFlatQuery(
          db,
          question as ComparableQuestion,
          authContext.orgId,
          startDate,
          endDate
        ),
      ]);

      // Compare results
      const comparison = compareResults(
        normalizedRows,
        flatRows,
        question as ComparableQuestion
      );

      // Build report
      let reportText = `Design Comparison Report\n`;
      reportText += `Question: ${question}\n`;
      if (startDate || endDate) {
        reportText += `Date Range: ${startDate || "beginning"} to ${endDate || "present"}\n`;
      }
      reportText += `\n`;

      reportText += `Normalized Design Results: ${normalizedRows.length} rows\n`;
      reportText += `Flat (Staging) Design Results: ${flatRows.length} rows\n`;
      reportText += `\n`;

      if (comparison.match) {
        reportText += `✓ Results match perfectly between both designs.\n`;
        reportText += `No data integrity issues detected.\n`;
      } else {
        if (comparison.differences.length > 0) {
          reportText += `Differences Found:\n`;
          for (const diff of comparison.differences) {
            reportText += `  - ${diff}\n`;
          }
          reportText += `\n`;
        }

        if (comparison.anomalies.length > 0) {
          reportText += `Data Quality Anomalies:\n`;
          for (const anomaly of comparison.anomalies) {
            reportText += `  - ${anomaly}\n`;
          }
          reportText += `\n`;
        }

        reportText += `Recommendation:\n`;
        if (comparison.anomalies.length > 0) {
          reportText += `The flat_sales staging table has data quality issues. `;
          reportText += `Consider refreshing it from the normalized tables or investigating the ETL process.\n`;
        } else {
          reportText += `The differences appear to be structural rather than data quality issues. `;
          reportText += `Review the query logic to ensure both designs are being queried equivalently.\n`;
        }
      }

      return {
        content: [
          {
            type: "text",
            text: reportText,
          },
        ],
        structuredContent: {
          question,
          dateRange: { startDate: startDate || null, endDate: endDate || null },
          normalizedResults: {
            rowCount: normalizedRows.length,
            rows: normalizedRows,
          },
          flatResults: {
            rowCount: flatRows.length,
            rows: flatRows,
          },
          comparison: {
            match: comparison.match,
            differences: comparison.differences,
            anomalies: comparison.anomalies,
          },
        },
      };
    }
  );
}
