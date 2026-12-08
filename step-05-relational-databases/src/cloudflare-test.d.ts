/**
 * Re-export all types from @cloudflare/vitest-plugin
 * This allows TypeScript to find the complete type definitions
 */
declare module "cloudflare:test" {
  export * from "@cloudflare/vitest-plugin/types";
}
