import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";

/**
 * Tests that verify the connector role has the correct privileges:
 * - NOBYPASSRLS (can't skip row-level security)
 * - No TRUNCATE privilege
 * - No CREATE privilege
 *
 * These tests connect as the connector role to verify its restrictions.
 */

describe("Connector Role Privileges", () => {
  let client: Client;

  beforeAll(async () => {
    // Connect as the connector role (not owner)
    const connectionString = process.env.TEST_CONNECTOR_URL;
    if (!connectionString) {
      throw new Error("TEST_CONNECTOR_URL environment variable not set");
    }

    client = new Client({ connectionString });
    await client.connect();

    // Verify we're connected as the connector role
    const userResult = await client.query("SELECT current_user");
    if (userResult.rows[0].current_user !== "connector") {
      throw new Error(
        `TEST_CONNECTOR_URL must connect as 'connector' role, got '${userResult.rows[0].current_user}'. ` +
        `Check TEST_CONNECTOR_URL in .dev.vars.`
      );
    }
  });

  afterAll(async () => {
    if (client) {
      await client.end();
    }
  });

  it("connector role has NOBYPASSRLS (rolbypassrls = false)", async () => {
    // Query the pg_roles system catalog
    // rolbypassrls = true means the role can skip row-level security
    // We want false, so RLS policies always apply
    const result = await client.query<{ rolbypassrls: boolean }>(
      "SELECT rolbypassrls FROM pg_roles WHERE rolname = 'connector'"
    );

    expect(result.rows.length).toBe(1);
    expect(result.rows[0].rolbypassrls).toBe(false);
  });

  it("connector role has no TRUNCATE privilege on business tables", async () => {
    // has_table_privilege checks if the current role has a specific privilege
    // TRUNCATE removes all rows from a table (dangerous)
    // We verify connector can't TRUNCATE any business table
    const tables = ["customers", "categories", "products", "orders", "order_items"];

    for (const table of tables) {
      const result = await client.query<{ has_privilege: boolean }>(
        "SELECT has_table_privilege('connector', $1, 'TRUNCATE') as has_privilege",
        [table]
      );

      expect(result.rows[0].has_privilege).toBe(false);
    }
  });

  it("connector role has no TRUNCATE privilege on staging tables", async () => {
    // Also verify staging tables
    const tables = ["staging.flat_sales", "staging.flat_sales_1nf"];

    for (const table of tables) {
      const result = await client.query<{ has_privilege: boolean }>(
        "SELECT has_table_privilege('connector', $1, 'TRUNCATE') as has_privilege",
        [table]
      );

      expect(result.rows[0].has_privilege).toBe(false);
    }
  });

  it("connector role has no CREATE privilege on public schema", async () => {
    // has_schema_privilege checks schema-level privileges
    // CREATE lets a role create new tables/views in the schema
    // We verify connector can't CREATE in public schema
    const result = await client.query<{ has_privilege: boolean }>(
      "SELECT has_schema_privilege('connector', 'public', 'CREATE') as has_privilege"
    );

    expect(result.rows[0].has_privilege).toBe(false);
  });

  it("connector role has no CREATE privilege on staging schema", async () => {
    // Also verify staging schema
    const result = await client.query<{ has_privilege: boolean }>(
      "SELECT has_schema_privilege('connector', 'staging', 'CREATE') as has_privilege"
    );

    expect(result.rows[0].has_privilege).toBe(false);
  });

  it("connector role has USAGE on all sequences in public and staging", async () => {
    // has_sequence_privilege checks sequence-level privileges
    // USAGE allows the role to call nextval() to generate new IDs
    // Required for INSERT on tables with SERIAL columns
    const result = await client.query<{ schema_name: string; sequence_name: string }>(
      `SELECT schemaname as schema_name, sequencename as sequence_name
       FROM pg_sequences
       WHERE schemaname IN ('public', 'staging')
       ORDER BY schemaname, sequencename`
    );

    // Should have at least 3 sequences (categories, customers, products)
    expect(result.rows.length).toBeGreaterThanOrEqual(3);

    for (const row of result.rows) {
      const fullName = `${row.schema_name}.${row.sequence_name}`;
      const privResult = await client.query<{ has_privilege: boolean }>(
        "SELECT has_sequence_privilege('connector', $1, 'USAGE') as has_privilege",
        [fullName]
      );

      expect(privResult.rows[0].has_privilege).toBe(true);
    }
  });
});
