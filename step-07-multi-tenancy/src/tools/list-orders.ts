import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";

/**
 * Input schema for list_orders tool.
 * All filters are optional.
 */
const ListOrdersInputSchema = {
  date_from: z.string().optional().describe("Start date filter (YYYY-MM-DD)"),
  date_to: z.string().optional().describe("End date filter (YYYY-MM-DD)"),
  customer_id: z.string().optional().describe("Filter by customer ID"),
  product_id: z.string().optional().describe("Filter by product ID"),
  cursor: z.string().optional().describe("Pagination cursor (opaque base64 string)"),
  page_size: z.number().int().min(1).max(50).default(20).optional().describe("Number of orders per page (max 50)"),
};

/**
 * Output schema for list_orders tool.
 */
const ListOrdersOutputSchema = z.object({
  orders: z.array(
    z.object({
      order_id: z.string(),
      order_date: z.string(),
      customer_name: z.string(),
      item_count: z.number().int(),
      order_total: z.number(),
    })
  ),
  next_cursor: z.string().nullable(),
  summary: z.string(),
});

/**
 * Database row structure for order query result.
 */
interface OrderRow {
  order_id: string;
  order_date: string;
  customer_name: string;
  item_count: string;
  order_total: string;
}

/**
 * Decode cursor from base64 to get (order_date, order_id).
 * Returns null if cursor is malformed.
 */
function decodeCursor(cursor: string): { order_date: string; order_id: string } | null {
  try {
    const decoded = Buffer.from(cursor, "base64").toString("utf-8");
    const parts = decoded.split("|");
    if (parts.length !== 2) {
      return null;
    }
    return { order_date: parts[0], order_id: parts[1] };
  } catch {
    return null;
  }
}

/**
 * Encode (order_date, order_id) to base64 cursor.
 */
function encodeCursor(order_date: string, order_id: string): string {
  const payload = `${order_date}|${order_id}`;
  return Buffer.from(payload, "utf-8").toString("base64");
}

/**
 * Registers the list_orders tool with the MCP server.
 * Lists orders with filters and keyset pagination.
 *
 * @param server - The McpServer instance to register the tool with
 * @param env - Worker environment bindings
 * @param tenantContext - Authenticated tenant context
 */
export function registerListOrdersTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "list_orders",
    {
      description:
        "List orders with optional filters (date range, customer, product) and pagination. " +
        "Returns order details with customer name, item count, and total. " +
        "Use this to browse orders, check recent activity, or find orders matching specific criteria. " +
        "Results are paginated - use the next_cursor to fetch the next page.",
      inputSchema: ListOrdersInputSchema,
      outputSchema: ListOrdersOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      try {
        const page_size = input.page_size || 20;

        // Decode cursor if provided
        let cursor_date: string | null = null;
        let cursor_id: string | null = null;
        if (input.cursor) {
          const decoded = decodeCursor(input.cursor);
          if (!decoded) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: "Invalid pagination cursor. Please start from the beginning without a cursor.",
                },
              ],
              isError: true,
            };
          }
          cursor_date = decoded.order_date;
          cursor_id = decoded.order_id;
        }

        const result = await forTenant(env, tenantContext, async (client) => {
          // Build query with filters
          // Simple explanation: Get orders with customer names and calculate totals
          // - Join orders with customers to get customer name
          // - Join with order_items to count items and sum total
          // - Filter by org_id (tenant isolation)
          // - Apply optional filters (date range, customer, product)
          // - Use keyset pagination on (order_date, order_id) for stable ordering
          // - Order by newest first (order_date DESC, order_id DESC)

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

          // Customer filter
          if (input.customer_id) {
            whereClauses.push(`o.customer_id = $${paramIndex}`);
            params.push(input.customer_id);
            paramIndex++;
          }

          // Product filter (must join order_items to filter by product)
          if (input.product_id) {
            whereClauses.push(`EXISTS (
              SELECT 1 FROM order_items oi
              WHERE oi.org_id = o.org_id
                AND oi.order_id = o.order_id
                AND oi.product_id = $${paramIndex}
            )`);
            params.push(input.product_id);
            paramIndex++;
          }

          // Cursor pagination (keyset on order_date, order_id)
          if (cursor_date && cursor_id) {
            whereClauses.push(`(o.order_date, o.order_id) < ($${paramIndex}, $${paramIndex + 1})`);
            params.push(cursor_date, cursor_id);
            paramIndex += 2;
          }

          const whereClause = whereClauses.join(" AND ");

          // Query: Get orders with customer name, item count, and total
          const query = `
            SELECT
              o.order_id,
              o.order_date::text,
              c.name as customer_name,
              COUNT(oi.product_id)::text as item_count,
              SUM(oi.quantity * oi.unit_price)::text as order_total
            FROM orders o
            INNER JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
            LEFT JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
            WHERE ${whereClause}
            GROUP BY o.org_id, o.order_id, o.order_date, c.name
            ORDER BY o.order_date DESC, o.order_id DESC
            LIMIT $${paramIndex}
          `;
          params.push(page_size + 1); // Fetch one extra to check if there's a next page

          const dbResult = await client.query<OrderRow>(query, params);

          // Check if there's a next page
          const hasMore = dbResult.rows.length > page_size;
          const orders = hasMore ? dbResult.rows.slice(0, page_size) : dbResult.rows;

          // Generate next cursor if there are more results
          let next_cursor: string | null = null;
          if (hasMore && orders.length > 0) {
            const lastOrder = orders[orders.length - 1];
            next_cursor = encodeCursor(lastOrder.order_date, lastOrder.order_id);
          }

          // Format results
          const formattedOrders = orders.map((row) => ({
            order_id: row.order_id,
            order_date: row.order_date,
            customer_name: row.customer_name,
            item_count: parseInt(row.item_count, 10),
            order_total: parseFloat(row.order_total),
          }));

          return { orders: formattedOrders, next_cursor };
        });

        // Create summary
        const summary = `Found ${result.orders.length} order${result.orders.length === 1 ? "" : "s"}${result.next_cursor ? " (more available)" : ""}`;

        const structuredContent = {
          orders: result.orders,
          next_cursor: result.next_cursor,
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
              text: `Error listing orders: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
