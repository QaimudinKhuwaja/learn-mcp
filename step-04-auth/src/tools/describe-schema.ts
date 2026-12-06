import type { McpServer } from "@modelcontextprotocol/server";
import type { AuthContext } from "../index.js";
import { z } from "zod/v4";

/**
 * Register the describe_schema tool.
 *
 * Returns the database schema for business data tables that belong to the user's organization.
 * Shows table names, columns, data types, and foreign key relationships.
 *
 * This is a read-only tool that helps the model understand the database structure
 * before answering business questions.
 */
export function registerDescribeSchemaTool(
  server: McpServer,
  db: D1Database,
  authContext: AuthContext
): void {
  server.registerTool(
    "describe_schema",
    {
      description:
        "Get the database schema for your organization's business data tables. " +
        "Returns table names, columns, data types, and foreign key relationships. " +
        "Use this tool first to understand what data is available before running business queries. " +
        "The schema includes: customer (customer info), product (product catalog), " +
        "sale (normalized sales transactions), and flat_sales (denormalized staging table).",
      inputSchema: z.object({}),
      readOnlyHint: true,
    },
    async () => {
      // Query SQLite system tables to get schema information
      // Filter to only show tables relevant to business data (not auth tables)
      const tableNames = ["customer", "product", "sale", "flat_sales"];

      const schemaInfo: Array<{
        table: string;
        columns: Array<{ name: string; type: string; pk: boolean; fk?: string }>;
      }> = [];

      for (const tableName of tableNames) {
        // Get column info using PRAGMA table_info
        const columns = await db
          .prepare(`PRAGMA table_info(${tableName})`)
          .all<{ name: string; type: string; pk: number }>();

        // Get foreign key info using PRAGMA foreign_key_list
        const foreignKeys = await db
          .prepare(`PRAGMA foreign_key_list(${tableName})`)
          .all<{ from: string; table: string; to: string }>();

        const columnInfo = columns.results.map((col) => {
          const fk = foreignKeys.results.find((fk) => fk.from === col.name);
          return {
            name: col.name,
            type: col.type,
            pk: col.pk === 1,
            ...(fk && { fk: `${fk.table}(${fk.to})` }),
          };
        });

        schemaInfo.push({
          table: tableName,
          columns: columnInfo,
        });
      }

      // Build a human-readable schema description
      let schemaText = "Database Schema for Business Data:\n\n";

      for (const table of schemaInfo) {
        schemaText += `Table: ${table.table}\n`;
        schemaText += "Columns:\n";

        for (const col of table.columns) {
          let colDesc = `  - ${col.name}: ${col.type}`;
          if (col.pk) colDesc += " (PRIMARY KEY)";
          if (col.fk) colDesc += ` (FOREIGN KEY -> ${col.fk})`;
          schemaText += colDesc + "\n";
        }

        schemaText += "\n";
      }

      schemaText += "Notes:\n";
      schemaText += "- All tables have organizationId for multi-tenancy\n";
      schemaText += "- 'sale' table uses normalized design with foreign keys to customer and product\n";
      schemaText += "- 'flat_sales' table is denormalized staging data for comparison\n";

      return {
        content: [
          {
            type: "text",
            text: schemaText,
          },
        ],
        structuredContent: schemaInfo,
      };
    }
  );
}
