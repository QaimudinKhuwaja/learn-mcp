// import { Client } from "pg";
import pg from "pg";
const { Client } = pg;
import { readFileSync, readdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Migration runner for Neon Postgres.
 * Reads DATABASE_URL from .dev.vars or environment.
 * Tracks which migrations ran in schema_migrations table.
 * Runs pending migrations in alphabetical order.
 */

// Read DATABASE_URL from .dev.vars if it exists, otherwise from environment
function getDatabaseUrl(): string {
  // Check environment first
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  // Try to read from .dev.vars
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

async function migrate() {
  const databaseUrl = getDatabaseUrl();
  console.log("Connecting to database...");

  const client = new Client({ connectionString: databaseUrl });

  // Attach error listener
  client.on("error", (err) => {
    console.error("Database connection error:", err.message);
  });

  try {
    await client.connect();
    console.log("Connected to:", await getCurrentDatabase(client));

    // Create schema_migrations table if missing
    // This table tracks which migration files have been applied
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename TEXT PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT NOW()
      )
    `);
    console.log("✓ schema_migrations table ready\n");

    // Read migration files from db/migrations/
    const migrationsDir = join(__dirname, "..", "db", "migrations");

    if (!existsSync(migrationsDir)) {
      console.log("No migrations yet (db/migrations/ not found)");
      return;
    }

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    if (files.length === 0) {
      console.log("No migrations yet (db/migrations/ is empty)");
      return;
    }

    // Get list of already-applied migrations
    const appliedResult = await client.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations ORDER BY filename"
    );
    const appliedSet = new Set(appliedResult.rows.map((r) => r.filename));

    // Run pending migrations
    let ranCount = 0;
    for (const file of files) {
      if (appliedSet.has(file)) {
        console.log(`⊘ ${file} (already applied)`);
        continue;
      }

      console.log(`→ Running ${file}...`);
      const sql = readFileSync(join(migrationsDir, file), "utf-8");

      // Run migration inside a transaction
      // If it fails, the transaction rolls back and we don't record it
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
        console.log(`✓ ${file} applied\n`);
        ranCount++;
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }

    if (ranCount === 0) {
      console.log("All migrations already applied");
    } else {
      console.log(`\n✓ ${ranCount} migration(s) applied successfully`);
    }
  } catch (err) {
    console.error("Migration failed:", (err as Error).message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

async function getCurrentDatabase(client: Client): Promise<string> {
  const result = await client.query<{ current_database: string }>(
    "SELECT current_database()"
  );
  return result.rows[0].current_database;
}

migrate();
