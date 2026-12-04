/**
 * Type declarations for cloudflare:test module provided by @cloudflare/vitest-plugin
 * This module is available at runtime during tests but needs type declarations for tsc
 */
declare module "cloudflare:test" {
  /**
   * Service binding to the worker under test.
   * Use SELF.fetch() to make requests to your worker in tests.
   */
  export const SELF: Fetcher;

  /**
   * Environment bindings for the worker under test.
   * Contains any KV namespaces, D1 databases, R2 buckets, etc.
   */
  export const env: Record<string, unknown>;
}
