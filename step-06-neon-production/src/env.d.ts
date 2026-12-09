/**
 * Type definitions for Worker environment bindings
 */
export interface Env {
  AUTH_DB: D1Database;
  HYPERDRIVE: Hyperdrive;
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
}
