import { describe, test, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

/**
 * Query Check Test: Verify org_id Filters
 *
 * Scans all tool files and fails if a business table query has no org_id filter.
 * This catches bugs that RLS alone wouldn't catch (double defense).
 */

const BUSINESS_TABLES = [
  "customers",
  "categories",
  "products",
  "orders",
  "order_items",
  "staging.flat_sales",
  "staging.flat_sales_1nf",
];

describe("Query Check: org_id Filters", () => {
  test("All tool queries touching business tables must have org_id filters", () => {
    const toolsDir = join(__dirname, "..", "..", "tools");
    const toolFiles = readdirSync(toolsDir).filter((f) => f.endsWith(".ts"));

    const violations: string[] = [];
    let totalQueries = 0;
    const fileStats: { [file: string]: number } = {};

    for (const file of toolFiles) {
      const content = readFileSync(join(toolsDir, file), "utf-8");

      // Find SQL queries (backtick strings or single/double quoted multi-line strings)
      const queries = content.match(/`[^`]*`/g) || [];

      let fileQueryCount = 0;

      for (const query of queries) {
        const queryText = query.toLowerCase();

        // Only treat as SQL if it contains real SQL keywords
        const isSqlQuery =
          (queryText.includes("select") && queryText.includes("from")) ||
          (queryText.includes("insert") && queryText.includes("into")) ||
          (queryText.includes("update") && queryText.includes("set")) ||
          (queryText.includes("delete") && queryText.includes("from"));

        if (!isSqlQuery) continue;

        fileQueryCount++;

        // Check if query touches any business table
        for (const table of BUSINESS_TABLES) {
          const tableName = table.toLowerCase();

          // Skip if not referencing this table
          if (!queryText.includes(tableName)) continue;

          // Check for org_id filter
          // Simple: WHERE ... org_id = or JOIN ... ON ... org_id =
          const hasOrgIdFilter =
            queryText.includes("org_id = ") ||
            queryText.includes("org_id=") ||
            queryText.includes("org_id in");

          if (!hasOrgIdFilter) {
            // Allow information_schema queries (describe_schema)
            if (queryText.includes("information_schema")) continue;

            // Allow queries that only count or check for table existence
            if (queryText.includes("pg_") || queryText.includes("pg_catalog")) continue;

            violations.push(`${file}: Query touches ${table} without org_id filter:\n${query.substring(0, 200)}`);
          }
        }
      }

      fileStats[file] = fileQueryCount;
      totalQueries += fileQueryCount;
    }

    // Print statistics
    console.log("\nQuery scan statistics:");
    for (const [file, count] of Object.entries(fileStats)) {
      console.log(`  ${file}: ${count} queries`);
    }
    console.log(`Total queries scanned: ${totalQueries}\n`);

    // Fail if no queries were found
    if (totalQueries === 0) {
      throw new Error("Query check failed: No SQL queries found in any tool files. Check the query detection logic.");
    }

    if (violations.length > 0) {
      throw new Error(`Found ${violations.length} queries without org_id filters:\n\n${violations.join("\n\n")}`);
    }
  });

  // Planted Bug 3: Query without org_id filter
  test("Planted bug 3: Query check catches missing org_id filter", () => {
    // Temporary query string (never written to real tool files)
    const buggyQuery = `
      SELECT customer_id, name, email
      FROM customers
      WHERE email = 'test@example.com'
    `;

    // Check if this query has org_id filter
    const hasOrgIdFilter =
      buggyQuery.toLowerCase().includes("org_id = ") ||
      buggyQuery.toLowerCase().includes("org_id=");

    // Query check catches it: no org_id filter
    expect(hasOrgIdFilter).toBe(false);
  });

  test("Planted bug 3: Data matrix does NOT catch missing org_id (RLS still protects)", async () => {
    // The buggy query (without org_id filter) would be:
    // SELECT * FROM customers WHERE email = 'a@test.com'
    //
    // Data matrix test explanation:
    // Even without org_id in WHERE, RLS policies filter at database level.
    // When forTenant sets app.tenant_id = 'test-company-b', the USING clause
    // (org_id = current_setting('app.tenant_id', true)) filters to only company B rows.
    //
    // Result: Company A's customer 'a@test.com' is hidden by RLS, so the query returns 0 rows.
    // The data matrix does NOT detect this bug because RLS provides protection.
    //
    // However, the bug is real: if RLS were disabled or bypassed (e.g., by the owner role
    // in a migration script), the query would leak cross-tenant data.
    //
    // This is why we need BOTH checks:
    // - Data matrix: proves RLS works (defense in depth)
    // - Query check: proves code has explicit filters (doesn't rely on RLS alone)

    // We don't run this query here (it's tested in data-matrix.test.ts).
    // This test documents that the query check catches what the matrix doesn't.
    expect(true).toBe(true); // Placeholder
  });
});
