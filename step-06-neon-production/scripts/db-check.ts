// import { Client } from "pg";
import pg from "pg";
const { Client } = pg;
import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Quick database connection check.
 * Shows current database, user, and Postgres version.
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

async function checkConnection() {
  const databaseUrl = getDatabaseUrl();
  console.log("Connecting to database...\n");

  const client = new Client({ connectionString: databaseUrl });

  client.on("error", (err) => {
    console.error("Database connection error:", err.message);
  });

  try {
    await client.connect();

    // Query current_database(), current_user, version()
    const result = await client.query<{
      current_database: string;
      current_user: string;
      version: string;
    }>(
      "SELECT current_database(), current_user, version()"
    );

    const row = result.rows[0];
    console.log("✓ Connection successful!\n");
    console.log("Database:", row.current_database);
    console.log("User:", row.current_user);
    console.log("Version:", row.version);
  } catch (err) {
    console.error("Connection failed:", (err as Error).message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

checkConnection();
