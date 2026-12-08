import { Client } from "pg";

/**
 * Create a Postgres client connected to Neon.
 * Attaches an error listener to log connection errors instead of crashing.
 * Always call client.end() when done to release the connection.
 */
export async function createDbClient(databaseUrl: string): Promise<Client> {
  const client = new Client({
    connectionString: databaseUrl,
  });

  // Attach error listener to prevent uncaught errors from crashing the Worker
  // If the connection drops, we log it instead of letting the error propagate
  client.on("error", (err) => {
    console.error("Postgres client error:", err.message);
  });

  await client.connect();
  return client;
}
