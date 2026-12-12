import { Client } from "pg";

/**
 * Create a Postgres client connected to Neon through Hyperdrive.
 * Production: reads from env.HYPERDRIVE_SHARED.connectionString or env.HYPERDRIVE_ENTERPRISE.connectionString
 * Local/scripts: reads from a direct DATABASE_URL string
 * Always call client.end() when done to release the connection.
 *
 * @param connectionString - Hyperdrive connection string or direct connection string
 */
export async function createDbClient(connectionString: string): Promise<Client> {
  const client = new Client({
    connectionString,
  });

  // Attach error listener to prevent uncaught errors from crashing the Worker
  // If the connection drops, we log it instead of letting the error propagate
  client.on("error", (err) => {
    console.error("Postgres client error:", err.message);
  });

  await client.connect();
  return client;
}
