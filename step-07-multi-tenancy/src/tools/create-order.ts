import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";

/**
 * Input schema for create_order tool.
 */
const CreateOrderInputSchema = {
  customer_id: z.number().int().positive().describe("Customer ID (positive integer)"),
  order_date: z.string().optional().describe("Order date (YYYY-MM-DD, optional, defaults to today)"),
  items: z.array(
    z.object({
      product_id: z.number().int().positive().describe("Product ID (positive integer)"),
      quantity: z.number().int().min(1).max(1000).describe("Quantity (1-1000)"),
    })
  ).min(1).max(50).describe("Order items (1-50 items)"),
};

/**
 * Output schema for create_order tool.
 */
const CreateOrderOutputSchema = z.object({
  order_id: z.string(),
  order_date: z.string(),
  item_count: z.number().int(),
  order_total: z.number(),
  summary: z.string(),
});

/**
 * Database row structure for product lookup.
 */
interface ProductRow {
  product_id: number;
  price: string;
}

/**
 * Registers the create_order tool with the MCP server.
 * Creates a new order with items, copying current product prices.
 *
 * @param server - The McpServer instance to register the tool with
 * @param env - Worker environment bindings
 * @param tenantContext - Tenant context
 */
export function registerCreateOrderTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "create_order",
    {
      description:
        "Create a new order for a customer with one or more products. " +
        "Records the current product prices at the time of sale. " +
        "Use this tool ONLY when the user explicitly asks to create, record, or place a new order. " +
        "Before creating an order, confirm the customer ID and product IDs are correct by using list_orders or answer_business_question. " +
        "The order is created as one transaction - all items are saved or none.",
      inputSchema: CreateOrderInputSchema,
      outputSchema: CreateOrderOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (input) => {
      try {
        // Validate order_date if provided
        let order_date = input.order_date;
        if (!order_date) {
          order_date = new Date().toISOString().split("T")[0]; // Today in YYYY-MM-DD
        } else {
          // Validate format and not in future
          const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
          if (!dateRegex.test(order_date)) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: "Invalid order_date format. Use YYYY-MM-DD.",
                },
              ],
              isError: true,
            };
          }
          const orderDate = new Date(order_date);
          const today = new Date();
          today.setHours(0, 0, 0, 0); // Start of today
          if (orderDate > today) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: "Order date cannot be in the future.",
                },
              ],
              isError: true,
            };
          }
        }

        // Check for duplicate product_id in items
        const productIds = input.items.map((item) => item.product_id);
        const uniqueProductIds = new Set(productIds);
        if (productIds.length !== uniqueProductIds.size) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Duplicate product_id found in items. Each product can only appear once per order.",
              },
            ],
            isError: true,
          };
        }

        const result = await forTenant(env, tenantContext, async (client) => {
          // Everything below runs in ONE transaction

          // 1. Verify customer exists and belongs to this org
          // Simple: Check if customer_id exists for this org_id
          const customerCheck = await client.query(
            "SELECT customer_id FROM customers WHERE org_id = $1 AND customer_id = $2",
            [tenantContext.orgId, input.customer_id]
          );

          if (customerCheck.rows.length === 0) {
            // Generic error - don't reveal if customer exists in another org
            throw new Error("Order not created: customer or product not found");
          }

          // 2. Verify all products exist and belong to this org, fetch their prices
          // Simple: Look up each product and get its current price
          const productCheckResults = await Promise.all(
            input.items.map((item) =>
              client.query<ProductRow>(
                "SELECT product_id, price FROM products WHERE org_id = $1 AND product_id = $2",
                [tenantContext.orgId, item.product_id]
              )
            )
          );

          // Check if any product is missing
          const missingProduct = productCheckResults.some((result) => result.rows.length === 0);
          if (missingProduct) {
            // Generic error - don't reveal which product or if it exists elsewhere
            throw new Error("Order not created: customer or product not found");
          }

          // Build a map of product_id -> price for the inserts
          const productPrices = new Map<number, string>();
          productCheckResults.forEach((result, index) => {
            const product = result.rows[0];
            productPrices.set(product.product_id, product.price);
          });

          // 3. Take advisory lock for this company to prevent race conditions
          // Simple: Get a "turn ticket" for this company so only one transaction
          // at a time can generate order IDs. The lock is automatically released
          // when the transaction commits or rolls back. Different companies don't
          // block each other because the lock is based on the orgId hash.
          await client.query(
            "SELECT pg_advisory_xact_lock(hashtext($1))",
            [tenantContext.orgId]
          );

          // 4. Generate order_id
          // Simple: Find the highest order number for this org and add 1
          // Format is "ORD-001", "ORD-002", etc.
          // Extract the number part, increment it, format with leading zeros
          //
          // Note: Under high concurrency, two transactions could get the same number.
          // The UNIQUE constraint on (org_id, order_id) would cause one to fail.
          // This is acceptable for a learning project. In production, use a sequence
          // or a distributed ID generator.
          const maxOrderResult = await client.query<{ max_num: string | null }>(
            `SELECT MAX(SUBSTRING(order_id FROM 5)::integer) as max_num
             FROM orders
             WHERE org_id = $1`,
            [tenantContext.orgId]
          );

          const nextNum = (parseInt(maxOrderResult.rows[0]?.max_num || "0", 10) + 1);
          const order_id = `ORD-${String(nextNum).padStart(3, "0")}`;

          // 4. Insert order
          // Simple: Create a new row in the orders table
          await client.query(
            "INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES ($1, $2, $3, $4)",
            [tenantContext.orgId, order_id, input.customer_id, order_date]
          );

          // 5. Insert order items with current product prices
          // Simple: For each item, save the quantity and copy the current price from products table
          for (const item of input.items) {
            const unit_price = productPrices.get(item.product_id)!;
            await client.query(
              "INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4, $5)",
              [tenantContext.orgId, order_id, item.product_id, item.quantity, unit_price]
            );
          }

          // 6. Calculate order total
          // Simple: Sum quantity * unit_price for all items
          const totalResult = await client.query<{ order_total: string }>(
            `SELECT SUM(quantity * unit_price)::text as order_total
             FROM order_items
             WHERE org_id = $1 AND order_id = $2`,
            [tenantContext.orgId, order_id]
          );

          const order_total = parseFloat(totalResult.rows[0].order_total);
          const item_count = input.items.length;

          return {
            order_id,
            order_date,
            item_count,
            order_total,
          };
        });

        // Create summary
        const summary = `Order ${result.order_id} created: ${result.item_count} item${result.item_count === 1 ? "" : "s"}, total $${result.order_total.toFixed(2)}`;

        const structuredContent = {
          order_id: result.order_id,
          order_date: result.order_date,
          item_count: result.item_count,
          order_total: result.order_total,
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
        // Check for specific error messages
        const errorMessage = error instanceof Error ? error.message : "Unknown error";

        // Check for PostgreSQL unique violation (code 23505)
        // This could happen if two transactions somehow get the same order_id
        if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
          return {
            content: [
              {
                type: "text" as const,
                text: "Order not created: please try again",
              },
            ],
            isError: true,
          };
        }

        // Return generic error for customer/product not found (don't reveal details)
        if (errorMessage.includes("customer or product not found")) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Order not created: customer or product not found",
              },
            ],
            isError: true,
          };
        }

        // Return generic error without row data
        return {
          content: [
            {
              type: "text" as const,
              text: `Error creating order: ${errorMessage}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
