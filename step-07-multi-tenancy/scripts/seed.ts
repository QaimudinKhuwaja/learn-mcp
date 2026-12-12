import pg from "pg";
const { Client } = pg;
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Seed script: Copy demo-company data to a target organization.
 * Usage: npm run seed -- <target_org_id>
 */

function getDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const devVarsPath = join(__dirname, "..", ".dev.vars");
  if (existsSync(devVarsPath)) {
    const content = readFileSync(devVarsPath, "utf-8");
    const lines = content.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("DATABASE_URL=")) {
        return trimmed.substring("DATABASE_URL=".length);
      }
    }
  }

  throw new Error("DATABASE_URL not found in environment or .dev.vars");
}

async function seed() {
  // Get target_org_id from command line
  const targetOrgId = process.argv[2];

  if (!targetOrgId) {
    console.error("Usage: npm run seed -- <target_org_id>");
    console.error("Example: npm run seed -- my-company");
    process.exit(1);
  }

  // Refuse to seed demo-company
  if (targetOrgId === "demo-company") {
    console.error("Error: Cannot seed into 'demo-company' (source organization)");
    process.exit(1);
  }

  const databaseUrl = getDatabaseUrl();
  console.log(`Seeding organization: ${targetOrgId}\n`);

  const client = new Client({ connectionString: databaseUrl });

  client.on("error", (err) => {
    console.error("Database connection error:", err.message);
  });

  try {
    await client.connect();

    // Check if target org already has customers (idempotent check)
    const existingCheck = await client.query(
      "SELECT COUNT(*) as count FROM public.customers WHERE org_id = $1",
      [targetOrgId]
    );

    if (parseInt(existingCheck.rows[0].count) > 0) {
      console.log(`Organization '${targetOrgId}' already seeded (has ${existingCheck.rows[0].count} customers)`);
      console.log("Skipping seed to maintain idempotence.");
      return;
    }

    // Begin transaction
    await client.query("BEGIN");

    // Set tenant context for this transaction
    // Even though neondb_owner bypasses RLS, set the company for consistency
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [targetOrgId]);

    // 1. Copy categories (FK order: first)
    const categoriesResult = await client.query(`
      INSERT INTO public.categories (org_id, name)
      SELECT $1, name
      FROM public.categories
      WHERE org_id = 'demo-company'
      ORDER BY category_id
      RETURNING category_id, name
    `, [targetOrgId]);

    console.log(`✓ Categories: ${categoriesResult.rowCount} rows inserted`);

    // 2. Copy customers
    const customersResult = await client.query(`
      INSERT INTO public.customers (org_id, name, email, city)
      SELECT $1, name, email, city
      FROM public.customers
      WHERE org_id = 'demo-company'
      ORDER BY customer_id
      RETURNING customer_id, email
    `, [targetOrgId]);

    console.log(`✓ Customers: ${customersResult.rowCount} rows inserted`);

    // 3. Copy products (needs category_id remapping)
    const productsResult = await client.query(`
      INSERT INTO public.products (org_id, category_id, name, price)
      SELECT
        $1,
        tc.category_id,
        dp.name,
        dp.price
      FROM public.products dp
      INNER JOIN public.categories dc ON dc.org_id = 'demo-company' AND dc.category_id = dp.category_id
      INNER JOIN public.categories tc ON tc.org_id = $1 AND tc.name = dc.name
      WHERE dp.org_id = 'demo-company'
      ORDER BY dp.product_id
      RETURNING product_id, name
    `, [targetOrgId]);

    console.log(`✓ Products: ${productsResult.rowCount} rows inserted`);

    // 4. Copy orders (needs customer_id remapping, keep order_id text as is)
    const ordersResult = await client.query(`
      INSERT INTO public.orders (org_id, order_id, customer_id, order_date)
      SELECT
        $1,
        source_order.order_id,
        tc.customer_id,
        source_order.order_date
      FROM public.orders source_order
      INNER JOIN public.customers dc ON dc.org_id = 'demo-company' AND dc.customer_id = source_order.customer_id
      INNER JOIN public.customers tc ON tc.org_id = $1 AND tc.email = dc.email
      WHERE source_order.org_id = 'demo-company'
      ORDER BY source_order.order_id
    `, [targetOrgId]);

    console.log(`✓ Orders: ${ordersResult.rowCount} rows inserted`);

    // 5. Copy order_items (needs product_id remapping, keep order_id and unit_price as is)
    const orderItemsResult = await client.query(`
      INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price)
      SELECT
        $1,
        doi.order_id,
        tp.product_id,
        doi.quantity,
        doi.unit_price
      FROM public.order_items doi
      INNER JOIN public.products dp ON dp.org_id = 'demo-company' AND dp.product_id = doi.product_id
      INNER JOIN public.products tp ON tp.org_id = $1 AND tp.name = dp.name
      WHERE doi.org_id = 'demo-company'
      ORDER BY doi.order_id, doi.product_id
    `, [targetOrgId]);

    console.log(`✓ Order items: ${orderItemsResult.rowCount} rows inserted`);

    // Commit transaction
    await client.query("COMMIT");

    console.log(`\n✓ Successfully seeded organization '${targetOrgId}'`);
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Seed failed:", (err as Error).message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

seed();
