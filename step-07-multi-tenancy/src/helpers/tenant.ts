import { Client } from "pg";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { getConnectionStringForTenant } from "../tenant/router.js";

/**
 * Execute a database operation within a tenant-scoped transaction with automatic routing.
 *
 * This is the main helper that tools should use. It automatically:
 * 1. Selects the correct Hyperdrive binding based on tenantContext.tier (already resolved)
 * 2. Opens a Postgres connection to the right database
 * 3. Sets app.tenant_id for RLS policies
 * 4. Executes the provided function
 * 5. Commits and closes
 *
 * Tools must NOT check tier or select database - this helper does it transparently.
 * The tier was already looked up once in resolveTenant, so no additional lookup here.
 *
 * @param env - Worker environment bindings
 * @param tenantContext - Tenant context (contains orgId and tier from verified token)
 * @param fn - Function to execute within the tenant-scoped transaction
 * @returns Result from the function
 * @throws Error if transaction fails (automatically rolls back)
 */
export async function forTenant<T>(
  env: Env,
  tenantContext: TenantContext,
  fn: (client: Client) => Promise<T>
): Promise<T> {
  // Router selects the right database based on tier (already in context, no lookup)
  const connectionString = getConnectionStringForTenant(env, tenantContext);

  // Execute with the selected connection string
  return forTenantWithConnectionString(tenantContext, connectionString, fn);
}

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
 * @param tenantContext - Tenant context (contains orgId from verified token)
 * @param connectionString - Hyperdrive connection string
 * @param fn - Function to execute within the tenant-scoped transaction
 * @returns Result from the function
 * @throws Error if transaction fails (automatically rolls back)
 */
export async function forTenantWithConnectionString<T>(
  tenantContext: TenantContext,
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
      [tenantContext.orgId]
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
