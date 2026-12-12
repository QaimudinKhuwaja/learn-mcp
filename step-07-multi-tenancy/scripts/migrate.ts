// import { Client } from "pg";
import pg from "pg";
const { Client } = pg;
import { readFileSync, readdirSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Migration runner for Neon Postgres with multi-tier support.
 * Reads DATABASE_URL (shared tier) and ENTERPRISE_DATABASE_URL (enterprise tier) from .dev.vars.
 * Tracks which migrations ran in each database's schema_migrations table.
 * Runs pending migrations on BOTH databases to prevent drift.
 */

// Read a specific variable from .dev.vars or environment
function getEnvVar(varName: string, required: boolean = true): string | null {
  // Check environment first
  if (process.env[varName]) {
    return process.env[varName]!;
  }

  // Try to read from .dev.vars
  const devVarsPath = join(__dirname, "..", ".dev.vars");
  if (existsSync(devVarsPath)) {
    const content = readFileSync(devVarsPath, "utf-8");
    const lines = content.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith(`${varName}=`)) {
        return trimmed.substring(`${varName}=`.length);
      }
    }
  }

  if (required) {
    throw new Error(`${varName} not found in environment or .dev.vars`);
  }
  return null;
}

async function getCurrentDatabase(client: Client): Promise<string> {
  const result = await client.query<{ current_database: string }>(
    "SELECT current_database()"
  );
  return result.rows[0].current_database;
}

/**
 * Run migrations on a single database.
 * Returns count of migrations applied.
 */
async function migrateDatabase(databaseUrl: string, label: string): Promise<number> {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`Migrating: ${label}`);
  console.log(`${"=".repeat(60)}`);

  const client = new Client({ connectionString: databaseUrl });

  // Attach error listener
  client.on("error", (err) => {
    console.error("Database connection error:", err.message);
  });

  try {
    await client.connect();
    const dbName = await getCurrentDatabase(client);
    console.log(`Connected to database: ${dbName}\n`);

    // Create schema_migrations table if missing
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
      console.log("No migrations found (db/migrations/ not found)");
      return 0;
    }

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    if (files.length === 0) {
      console.log("No migrations found (db/migrations/ is empty)");
      return 0;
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
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
        console.log(`✓ ${file} applied`);
        ranCount++;
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
      }
    }

    if (ranCount === 0) {
      console.log("\nAll migrations already applied");
    } else {
      console.log(`\n✓ ${ranCount} migration(s) applied to ${label}`);
    }

    return ranCount;
  } finally {
    await client.end();
  }
}

async function migrate() {
  try {
    // Get connection strings for both tiers
    const sharedUrl = getEnvVar("DATABASE_URL", true)!;
    const enterpriseUrl = getEnvVar("ENTERPRISE_DATABASE_URL", false);

    // Run migrations on shared tier (always present)
    const sharedCount = await migrateDatabase(sharedUrl, "Shared Tier (DATABASE_URL)");

    // Run migrations on enterprise tier (if configured)
    let enterpriseCount = 0;
    if (enterpriseUrl) {
      enterpriseCount = await migrateDatabase(enterpriseUrl, "Enterprise Tier (ENTERPRISE_DATABASE_URL)");
    } else {
      console.log(`\n${"=".repeat(60)}`);
      console.log("Enterprise Tier: SKIPPED (ENTERPRISE_DATABASE_URL not set)");
      console.log(`${"=".repeat(60)}`);
    }

    // Summary
    console.log(`\n${"=".repeat(60)}`);
    console.log("Migration Summary");
    console.log(`${"=".repeat(60)}`);
    console.log(`Shared tier:     ${sharedCount} migration(s) applied`);
    if (enterpriseUrl) {
      console.log(`Enterprise tier: ${enterpriseCount} migration(s) applied`);
    } else {
      console.log(`Enterprise tier: not configured`);
    }
    console.log(`\n✓ All databases migrated successfully`);

  } catch (err) {
    console.error("\n❌ Migration failed:", (err as Error).message);
    process.exit(1);
  }
}

migrate();

