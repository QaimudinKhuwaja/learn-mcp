import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { forTenant } from "../helpers/tenant.js";
import { z } from "zod";

/**
 * Register the describe_schema tool.
 *
 * Returns the database schema for the 5 normalized business data tables.
 * Shows table names, columns, data types, primary keys, and foreign key relationships.
 *
 * This is a read-only tool that helps the model understand the database structure
 * before answering business questions.
 */
export function registerDescribeSchemaTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "describe_schema",
    {
      description:
        "Get the database schema for the 5 normalized business data tables: " +
        "customers, categories, products, orders, order_items. " +
        "Returns table names, columns, data types, primary keys, and foreign key relationships. " +
        "Use this tool first to understand what data is available before running business queries. " +
        "All tables are multi-tenant with org_id in their primary keys.",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      try {
        const result = await forTenant(env, tenantContext, async (client) => {
        // Query information_schema for the 5 tables
        // Get columns: table_name, column_name, data_type, is_nullable
        const columnsResult = await client.query(`
          SELECT
            table_name,
            column_name,
            data_type,
            is_nullable,
            column_default
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name IN ('customers', 'categories', 'products', 'orders', 'order_items')
          ORDER BY table_name, ordinal_position
        `);

        // Get primary key constraints
        const pkResult = await client.query(`
          SELECT
            tc.table_name,
            kcu.column_name
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu
            ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
          WHERE tc.constraint_type = 'PRIMARY KEY'
            AND tc.table_schema = 'public'
            AND tc.table_name IN ('customers', 'categories', 'products', 'orders', 'order_items')
          ORDER BY tc.table_name, kcu.ordinal_position
        `);

        // Get foreign key constraints
        const fkResult = await client.query(`
          SELECT
            tc.table_name,
            kcu.column_name,
            ccu.table_name AS foreign_table_name,
            ccu.column_name AS foreign_column_name
          FROM information_schema.table_constraints AS tc
          JOIN information_schema.key_column_usage AS kcu
            ON tc.constraint_name = kcu.constraint_name
            AND tc.table_schema = kcu.table_schema
          JOIN information_schema.constraint_column_usage AS ccu
            ON ccu.constraint_name = tc.constraint_name
            AND ccu.table_schema = tc.table_schema
          WHERE tc.constraint_type = 'FOREIGN KEY'
            AND tc.table_schema = 'public'
            AND tc.table_name IN ('customers', 'categories', 'products', 'orders', 'order_items')
          ORDER BY tc.table_name, kcu.column_name
        `);

        // Build schema structure
        const tables = ['customers', 'categories', 'products', 'orders', 'order_items'];
        const schemaInfo = tables.map((tableName) => {
          const tableColumns = columnsResult.rows.filter(
            (row: any) => row.table_name === tableName
          );

          const tablePks = pkResult.rows
            .filter((row: any) => row.table_name === tableName)
            .map((row: any) => row.column_name);

          const tableFks = fkResult.rows
            .filter((row: any) => row.table_name === tableName)
            .map((row: any) => ({
              column: row.column_name,
              references: `${row.foreign_table_name}(${row.foreign_column_name})`,
            }));

          return {
            table: tableName,
            columns: tableColumns.map((col: any) => ({
              name: col.column_name,
              type: col.data_type,
              nullable: col.is_nullable === 'YES',
              isPrimaryKey: tablePks.includes(col.column_name),
              foreignKey: tableFks.find((fk) => fk.column === col.column_name)?.references,
            })),
          };
        });

        // Build human-readable text
        let schemaText = "Database Schema (Normalized Business Data):\n\n";

        for (const table of schemaInfo) {
          schemaText += `Table: ${table.table}\n`;
          schemaText += "Columns:\n";

          for (const col of table.columns) {
            let colDesc = `  - ${col.name}: ${col.type}`;
            if (col.isPrimaryKey) colDesc += " (PRIMARY KEY)";
            if (col.foreignKey) colDesc += ` (FOREIGN KEY -> ${col.foreignKey})`;
            if (!col.nullable) colDesc += " NOT NULL";
            schemaText += colDesc + "\n";
          }

          schemaText += "\n";
        }

        schemaText += "Notes:\n";
        schemaText += "- All tables have org_id as part of their primary key for multi-tenancy\n";
        schemaText += "- Revenue is calculated as quantity * unit_price from order_items table\n";
        schemaText += "- order_items.unit_price is the historical price at time of sale\n";
        schemaText += "- products.price is the current catalog price\n";

          return { schemaText, schemaInfo };
        });

        return {
          content: [
            {
              type: "text" as const,
              text: result.schemaText,
            },
          ],
          structuredContent: result.schemaInfo,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error describing schema: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
