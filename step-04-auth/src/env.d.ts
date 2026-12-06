/**
 * Type definitions for Worker environment bindings
 */
export interface Env {
  NOTES: KVNamespace;
  AUTH_DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
}
