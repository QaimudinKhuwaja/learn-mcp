import { Client } from "pg";
import type { AuthContext } from "../index.js";

/**
 * Execute a database operation within a tenant-scoped transaction.
 *
 * This helper:
 * 1. Opens a Postgres connection
 * 2. Starts a transaction
 * 3. Sets app.tenant_id to the authenticated user's organization (from verified token)
 * 4. Executes the provided function with the client
 * 5. Commits the transaction
 * 6. Closes the connection
 *
 * Row-level security policies use current_setting('app.tenant_id', true) to filter rows,
 * so this ensures every query sees only the authenticated user's organization's data.
 *
 * The 'true' parameter makes the setting transaction-local (deleted after COMMIT/ROLLBACK),
 * which prevents one request's company from leaking into the next request on a pooled connection.
 *
 * @param authContext - Authenticated user context (contains orgId from verified token)
 * @param connectionString - Hyperdrive connection string
 * @param fn - Function to execute within the tenant-scoped transaction
 * @returns Result from the function
 * @throws Error if transaction fails (automatically rolls back)
 */
export async function forTenant<T>(
  authContext: AuthContext,
  connectionString: string,
  fn: (client: Client) => Promise<T>
): Promise<T> {
  const client = new Client({
    connectionString,
  });

  // Attach error listener to prevent uncaught errors from crashing the Worker
  client.on("error", (err) => {
    console.error("Postgres client error:", err.message);
  });

  try {
    await client.connect();

    // Start transaction
    await client.query("BEGIN");

    // Set the tenant context for this transaction
    // The 'true' parameter makes it transaction-local (deleted after COMMIT/ROLLBACK)
    // This prevents leaking between requests on pooled connections
    await client.query(
      "SELECT set_config('app.tenant_id', $1, true)",
      [authContext.orgId]
    );

    // Execute the user's function
    const result = await fn(client);

    // Commit transaction
    await client.query("COMMIT");

    return result;
  } catch (error) {
    // Rollback on error
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      // Log rollback failure but throw original error
      console.error("Failed to rollback transaction:", rollbackError);
    }
    throw error;
  } finally {
    // Always close the connection
    await client.end();
  }
}
