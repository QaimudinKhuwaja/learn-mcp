import pg from "pg";
const { Client } = pg;
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Run anomaly demonstration queries against the database.
 * Shows update, insert, and delete anomalies in denormalized data.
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

async function runAnomalyDemos() {
  const databaseUrl = getDatabaseUrl();
  console.log("Running anomaly demonstrations...\n");

  const client = new Client({ connectionString: databaseUrl });

  client.on("error", (err) => {
    console.error("Database connection error:", err.message);
  });

  try {
    await client.connect();

    // Read and execute the anomaly demos SQL file
    const sqlPath = join(__dirname, "..", "db", "anomaly_demos.sql");
    const sql = readFileSync(sqlPath, "utf-8");

    // Execute the SQL and get all results
    const result = await client.query(sql);

    // The SQL file returns multiple result sets (one per SELECT)
    // We need to display them all
    console.log("Anomaly Demonstrations\n");
    console.log("=".repeat(60));
    console.log();

    // Display results in a readable format
    if (Array.isArray(result)) {
      // Multiple statements return array of results
      for (const res of result) {
        if (res.command === "SELECT") {
          if (res.rows && res.rows.length > 0) {
            console.table(res.rows);
          } else {
            console.log("(0 rows)");
          }
          console.log();
        } else if (res.command === "DELETE" || res.command === "UPDATE") {
          console.log(`${res.command} ${res.rowCount} row(s)`);
          console.log();
        }
        // BEGIN, COMMIT, ROLLBACK: print nothing
      }
    } else if (result.command === "SELECT") {
      // Single SELECT result
      if (result.rows && result.rows.length > 0) {
        console.table(result.rows);
      } else {
        console.log("(0 rows)");
      }
      console.log();
    }

    console.log("=".repeat(60));
    console.log("\n✓ Anomaly demonstrations complete");
    console.log("\nAll changes were rolled back - your data is unchanged.");
  } catch (err) {
    console.error("Failed to run anomaly demos:", (err as Error).message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

runAnomalyDemos();
