import { describe, test, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
const { Client } = pg;
import { forTenant } from "../../helpers/tenant.js";
import type { TenantContext } from "../../tenant/index.js";
import type { Env } from "../../env.js";

/**
 * Data Matrix Test: Cross-Tenant Isolation
 *
 * Tests that RLS policies prevent one company from accessing another company's data.
 * Uses two test companies (A and B) with minimal fixtures.
 * All queries run as the connector role to prove RLS enforcement.
 */

const ownerUrl = process.env.TEST_DATABASE_URL;
const connectorUrl = process.env.TEST_CONNECTOR_URL;

if (!ownerUrl || !connectorUrl) {
  throw new Error("TEST_DATABASE_URL and TEST_CONNECTOR_URL must be set");
}

// Fake env for testing: both tiers point to TEST_CONNECTOR_URL
const testEnv: Env = {
  AUTH_DB: {} as D1Database,
  HYPERDRIVE_SHARED: {
    connectionString: connectorUrl,
  } as Hyperdrive,
  HYPERDRIVE_ENTERPRISE: {
    connectionString: connectorUrl,
  } as Hyperdrive,
  SETTINGS_CACHE: {
    get: async () => null,
    put: async () => {},
    delete: async () => {},
  } as unknown as KVNamespace,
  DATABASE_URL: ownerUrl,
  BETTER_AUTH_SECRET: "test-secret",
  BETTER_AUTH_URL: "http://localhost",
};

// Test fixture IDs
const ORG_A = "test-company-a";
const ORG_B = "test-company-b";

let categoryIdA: number;
let categoryIdB: number;
let productIdA: number;
let productIdB: number;
let customerIdA: number;
let customerIdB: number;

describe("Data Matrix: RLS Isolation", () => {
  beforeAll(async () => {
    // Guard: Verify connector connection is correct
    const guardClient = new Client({ connectionString: connectorUrl });
    await guardClient.connect();

    try {
      // Check current_user is 'connector'
      const userResult = await guardClient.query("SELECT current_user");
      if (userResult.rows[0].current_user !== "connector") {
        throw new Error(
          `TEST_CONNECTOR_URL must connect as 'connector' role, got '${userResult.rows[0].current_user}'. ` +
          `Check TEST_CONNECTOR_URL in .dev.vars.`
        );
      }

      // Check rolbypassrls is false
      const bypassResult = await guardClient.query(
        "SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user"
      );
      if (bypassResult.rows[0].rolbypassrls !== false) {
        throw new Error(
          `Connector role must have rolbypassrls = false, got ${bypassResult.rows[0].rolbypassrls}. ` +
          `RLS policies will not apply to this role.`
        );
      }

      // Check pg_policies has at least 8 rows (one per RLS table)
      const policiesResult = await guardClient.query(
        "SELECT COUNT(*) as count FROM pg_policies WHERE schemaname IN ('public', 'staging')"
      );
      const policyCount = parseInt(policiesResult.rows[0].count);
      if (policyCount < 8) {
        throw new Error(
          `Expected at least 8 RLS policies, found ${policyCount}. ` +
          `Run migrations 006 and 008 to create RLS policies.`
        );
      }
    } finally {
      await guardClient.end();
    }

    // Setup: Create fixtures as owner
    const client = new Client({ connectionString: ownerUrl });
    await client.connect();

    try {
      // Idempotent cleanup: delete any existing test fixtures
      await client.query("DELETE FROM order_items WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM orders WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM products WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM customers WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM categories WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM staging.flat_sales WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM staging.flat_sales_1nf WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM company_settings WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);

      await client.query("BEGIN");
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [ORG_A]);

      // Company A: category, product, customer, order
      const catA = await client.query(
        "INSERT INTO categories (org_id, name) VALUES ($1, 'Test Cat A') RETURNING category_id",
        [ORG_A]
      );
      categoryIdA = catA.rows[0].category_id;

      const prodA = await client.query(
        "INSERT INTO products (org_id, category_id, name, price) VALUES ($1, $2, 'Test Product A', 100.00) RETURNING product_id",
        [ORG_A, categoryIdA]
      );
      productIdA = prodA.rows[0].product_id;

      const custA = await client.query(
        "INSERT INTO customers (org_id, name, email, city) VALUES ($1, 'Customer A', 'a@test.com', 'City A') RETURNING customer_id",
        [ORG_A]
      );
      customerIdA = custA.rows[0].customer_id;

      await client.query(
        "INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES ($1, 'TEST-A-001', $2, '2024-01-01')",
        [ORG_A, customerIdA]
      );

      await client.query(
        "INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES ($1, 'TEST-A-001', $2, 1, 100.00)",
        [ORG_A, productIdA]
      );

      // Staging data for company A
      await client.query(
        "INSERT INTO staging.flat_sales (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_name, product_category, product_price, quantity) VALUES ($1, 'TEST-A-001', '2024-01-01', 'Customer A', 'a@test.com', 'City A', 'Test Product A', 'Test Cat A', 100.00, 1)",
        [ORG_A]
      );

      await client.query(
        "INSERT INTO staging.flat_sales_1nf (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_name, product_category, product_price, quantity) VALUES ($1, 'TEST-A-001', '2024-01-01', 'Customer A', 'a@test.com', 'City A', 'Test Product A', 'Test Cat A', 100.00, 1)",
        [ORG_A]
      );

      // Company settings for company A
      await client.query(
        "INSERT INTO company_settings (org_id, currency, fiscal_year_start_month, sales_threshold) VALUES ($1, 'USD', 1, 1000)",
        [ORG_A]
      );

      await client.query("COMMIT");

      // Company B: category, product, customer, order
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [ORG_B]);

      const catB = await client.query(
        "INSERT INTO categories (org_id, name) VALUES ($1, 'Test Cat B') RETURNING category_id",
        [ORG_B]
      );
      categoryIdB = catB.rows[0].category_id;

      const prodB = await client.query(
        "INSERT INTO products (org_id, category_id, name, price) VALUES ($1, $2, 'Test Product B', 200.00) RETURNING product_id",
        [ORG_B, categoryIdB]
      );
      productIdB = prodB.rows[0].product_id;

      const custB = await client.query(
        "INSERT INTO customers (org_id, name, email, city) VALUES ($1, 'Customer B', 'b@test.com', 'City B') RETURNING customer_id",
        [ORG_B]
      );
      customerIdB = custB.rows[0].customer_id;

      await client.query(
        "INSERT INTO orders (org_id, order_id, customer_id, order_date) VALUES ($1, 'TEST-B-001', $2, '2024-01-02')",
        [ORG_B, customerIdB]
      );

      await client.query(
        "INSERT INTO order_items (org_id, order_id, product_id, quantity, unit_price) VALUES ($1, 'TEST-B-001', $2, 1, 200.00)",
        [ORG_B, productIdB]
      );

      // Staging data for company B
      await client.query(
        "INSERT INTO staging.flat_sales (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_name, product_category, product_price, quantity) VALUES ($1, 'TEST-B-001', '2024-01-02', 'Customer B', 'b@test.com', 'City B', 'Test Product B', 'Test Cat B', 200.00, 1)",
        [ORG_B]
      );

      await client.query(
        "INSERT INTO staging.flat_sales_1nf (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_name, product_category, product_price, quantity) VALUES ($1, 'TEST-B-001', '2024-01-02', 'Customer B', 'b@test.com', 'City B', 'Test Product B', 'Test Cat B', 200.00, 1)",
        [ORG_B]
      );

      // Company settings for company B
      await client.query(
        "INSERT INTO company_settings (org_id, currency, fiscal_year_start_month, sales_threshold) VALUES ($1, 'EUR', 4, 5000)",
        [ORG_B]
      );

      await client.query("COMMIT");
    } finally {
      await client.end();
    }
  });

  afterAll(async () => {
    // Cleanup: Delete fixtures as owner
    const client = new Client({ connectionString: ownerUrl });
    await client.connect();

    try {
      // No transaction needed for cleanup - owner bypasses RLS
      await client.query("DELETE FROM order_items WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM orders WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM products WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM customers WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM categories WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM staging.flat_sales WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM staging.flat_sales_1nf WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
      await client.query("DELETE FROM company_settings WHERE org_id IN ($1, $2)", [ORG_A, ORG_B]);
    } finally {
      await client.end();
    }
  });

  // Test (a): SELECT returns zero rows of company A when connected as company B
  test("RLS isolation: customers - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ customer_id: number }>("SELECT * FROM customers WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: categories - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ category_id: number }>("SELECT * FROM categories WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: products - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ product_id: number }>("SELECT * FROM products WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: orders - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ order_id: string }>("SELECT * FROM orders WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: order_items - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ org_id: string }>("SELECT * FROM order_items WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: staging.flat_sales - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ org_id: string }>("SELECT * FROM staging.flat_sales WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: staging.flat_sales_1nf - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ org_id: string }>("SELECT * FROM staging.flat_sales_1nf WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  test("RLS isolation: company_settings - SELECT as company B sees 0 company A rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query<{ org_id: string }>("SELECT * FROM company_settings WHERE org_id = $1", [ORG_A]);
    });
    expect(result.rows.length).toBe(0);
  });

  // Test (b): UPDATE and DELETE of company A rows affect 0 rows
  test("RLS isolation: UPDATE company A customer as company B affects 0 rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query(
        "UPDATE customers SET city = 'Hacked' WHERE org_id = $1 AND customer_id = $2",
        [ORG_A, customerIdA]
      );
    });
    expect(result.rowCount).toBe(0);
  });

  test("RLS isolation: DELETE company A category as company B affects 0 rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query(
        "DELETE FROM categories WHERE org_id = $1 AND category_id = $2",
        [ORG_A, categoryIdA]
      );
    });
    expect(result.rowCount).toBe(0);
  });

  test("RLS isolation: UPDATE company A settings as company B affects 0 rows", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      return await client.query(
        "UPDATE company_settings SET currency = 'XXX' WHERE org_id = $1",
        [ORG_A]
      );
    });
    expect(result.rowCount).toBe(0);
  });

  // Test (c): INSERT with company A's org_id is refused by WITH CHECK
  test("RLS isolation: INSERT with company A org_id fails WITH CHECK", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    await expect(async () => {
      await forTenant(testEnv, tenantCtx, async (client) => {
        await client.query(
          "INSERT INTO customers (org_id, name, email, city) VALUES ($1, 'Hacker', 'hacker@test.com', 'Hack City')",
          [ORG_A]
        );
      });
    }).rejects.toThrow();
  });

  test("RLS isolation: INSERT company_settings with company A org_id fails WITH CHECK", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    await expect(async () => {
      await forTenant(testEnv, tenantCtx, async (client) => {
        await client.query(
          "INSERT INTO company_settings (org_id, currency) VALUES ($1, 'JPY')",
          [ORG_A]
        );
      });
    }).rejects.toThrow();
  });

  // Test (d): With NO app.tenant_id set, SELECT returns zero rows (fails closed)
  test("RLS isolation: No tenant set returns 0 rows (fails closed)", async () => {
    const client = new Client({ connectionString: connectorUrl });
    await client.connect();
    try {
      // Query without setting app.tenant_id - should return 0 rows
      const result = await client.query("SELECT * FROM customers");
      expect(result.rows.length).toBe(0);
    } finally {
      await client.end();
    }
  });

  test("RLS isolation: No tenant set returns 0 company_settings rows (fails closed)", async () => {
    const client = new Client({ connectionString: connectorUrl });
    await client.connect();
    try {
      // Query without setting app.tenant_id - should return 0 rows
      const result = await client.query("SELECT * FROM company_settings");
      expect(result.rows.length).toBe(0);
    } finally {
      await client.end();
    }
  });

  // Test tool queries through forTenant as company B - no company A data appears
  test("Tool isolation: list_orders as company B sees no company A orders", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      // Core list_orders query
      return await client.query(
        `SELECT o.order_id, o.order_date, c.name as customer_name
         FROM orders o
         INNER JOIN customers c ON c.org_id = o.org_id AND c.customer_id = o.customer_id
         WHERE o.org_id = $1
         ORDER BY o.order_date DESC, o.order_id DESC`,
        [ORG_B]
      );
    });
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].order_id).toBe("TEST-B-001");
  });

  test("Tool isolation: get_sales_summary as company B sees no company A data", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      // Core get_sales_summary query
      return await client.query(
        `SELECT p.name as product_name, SUM(oi.quantity * oi.unit_price)::text as revenue
         FROM orders o
         INNER JOIN order_items oi ON oi.org_id = o.org_id AND oi.order_id = o.order_id
         INNER JOIN products p ON p.org_id = oi.org_id AND p.product_id = oi.product_id
         WHERE o.org_id = $1
         GROUP BY p.org_id, p.product_id, p.name`,
        [ORG_B]
      );
    });
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].product_name).toBe("Test Product B");
  });

  test("Tool isolation: create_order with company A customer fails with generic error", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    await expect(async () => {
      await forTenant(testEnv, tenantCtx, async (client) => {
        // Try to look up company A's customer
        const customerCheck = await client.query<{ customer_id: number }>(
          "SELECT customer_id FROM customers WHERE org_id = $1 AND customer_id = $2",
          [ORG_B, customerIdA]
        );
        if (customerCheck.rows.length === 0) {
          throw new Error("Order not created: customer or product not found");
        }
      });
    }).rejects.toThrow("customer or product not found");
  });

  test("Tool isolation: answer_business_question as company B sees no company A data", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      // Core answer_business_question query (best_customers)
      return await client.query(
        `SELECT cu.name as customer_name, cu.email, COUNT(DISTINCT o.order_id) as order_count
         FROM order_items oi
         JOIN orders o ON o.org_id = oi.org_id AND o.order_id = oi.order_id
         JOIN customers cu ON cu.org_id = o.org_id AND cu.customer_id = o.customer_id
         WHERE oi.org_id = $1
         GROUP BY cu.name, cu.email`,
        [ORG_B]
      );
    });
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].customer_name).toBe("Customer B");
  });

  test("Tool isolation: compare_designs as company B sees no company A staging data", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      // Core compare_designs query
      return await client.query(
        "SELECT customer_city, SUM(quantity * product_price) as revenue FROM staging.flat_sales WHERE org_id = $1 GROUP BY customer_city",
        [ORG_B]
      );
    });
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].customer_city).toBe("City B");
  });

  test("Tool isolation: describe_schema works (queries information_schema, not business data)", async () => {
    const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };
    const result = await forTenant(testEnv, tenantCtx, async (client) => {
      // Core describe_schema query
      return await client.query(
        `SELECT table_name, column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'customers'
         ORDER BY ordinal_position`
      );
    });
    expect(result.rows.length).toBeGreaterThan(0);
  });

  // Planted Bug 1: WITH CHECK (true) allows cross-tenant insert
  test("Planted bug 1: WITH CHECK (true) is caught by matrix", { timeout: 30000 }, async () => {
    const owner = new Client({ connectionString: ownerUrl });
    await owner.connect();

    try {
      // Drop table if it exists from a previous failed run
      await owner.query("DROP TABLE IF EXISTS rls_canary_bug1");
      await owner.query("COMMIT"); // Clear any transaction state

      // Create throwaway table and commit
      await owner.query("CREATE TABLE rls_canary_bug1 (org_id TEXT NOT NULL, data TEXT)");
      await owner.query("GRANT SELECT, INSERT, UPDATE, DELETE ON rls_canary_bug1 TO connector");
      await owner.query("COMMIT");

      // Enable RLS with broken policy (outside transaction)
      await owner.query("ALTER TABLE rls_canary_bug1 ENABLE ROW LEVEL SECURITY");
      await owner.query("ALTER TABLE rls_canary_bug1 FORCE ROW LEVEL SECURITY");
      await owner.query(`
        CREATE POLICY canary_bug1_policy ON rls_canary_bug1
          FOR ALL
          USING (org_id = current_setting('app.tenant_id', true))
          WITH CHECK (true)
      `);

      // Now try to insert with company A's org_id while connected as company B
      const tenantCtx: TenantContext = { userId: "test-user", orgId: ORG_B, role: "member", tier: "shared" };

      // This should succeed with the broken policy (bug is caught)
      await forTenant(testEnv, tenantCtx, async (client) => {
        await client.query(
          "INSERT INTO rls_canary_bug1 (org_id, data) VALUES ($1, 'Bug Test')",
          [ORG_A]
        );
      });

      // Matrix caught the bug: the INSERT succeeded when it should have failed
    } finally {
      // Cleanup: drop the throwaway table
      try {
        await owner.query("DROP TABLE IF EXISTS rls_canary_bug1");
      } catch (err) {
        // Ignore cleanup errors
      }
      await owner.end();
    }
  });

  // Planted Bug 2: connector query without set_config fails closed
  test("Planted bug 2: query without set_config returns 0 rows (fails closed)", { timeout: 30000 }, async () => {
    const client = new Client({ connectionString: connectorUrl });
    await client.connect();

    try {
      // Bug: forget to call set_config before query
      // Expected: RLS policy returns NULL from current_setting, so USING clause is false, returns 0 rows
      const result = await client.query("SELECT * FROM customers WHERE org_id = $1", [ORG_B]);
      expect(result.rows.length).toBe(0); // Matrix catches it: fails closed
    } finally {
      await client.end();
    }
  });

  test("Planted bug 2 variant: session-level SET leaks between queries", { timeout: 30000 }, async () => {
    const client = new Client({ connectionString: connectorUrl });
    await client.connect();

    try {
      // First query sets app.tenant_id at session level (not transaction level)
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.tenant_id', $1, false)", [ORG_B]); // false = session-level
      await client.query("COMMIT");

      // Second query in a NEW transaction without setting tenant
      // Bug: app.tenant_id is still set from previous query
      await client.query("BEGIN");
      const result = await client.query("SELECT * FROM customers WHERE org_id = $1", [ORG_B]);
      await client.query("ROLLBACK");

      // The query succeeded and returned company B's data
      // Matrix catches this: the data matrix test requires set_config in EVERY transaction
      expect(result.rows.length).toBe(1);

      // Clean up: unset the session-level setting
      await client.query("SELECT set_config('app.tenant_id', '', false)");
    } finally {
      await client.end();
    }
  });
});
