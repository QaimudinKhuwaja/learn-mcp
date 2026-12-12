import { defineConfig } from "vitest/config";

/**
 * Vitest config for database tests that run in plain Node (not Workers runtime).
 * These tests connect directly to Postgres to verify role privileges and RLS policies.
 *
 * Uses environment variables:
 * - TEST_DATABASE_URL: Connection string for step-07-test branch (owner role)
 * - TEST_CONNECTOR_URL: Connection string for step-07-test branch (connector role)
 *
 * Setup file loads .dev.vars before tests run.
 */
export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: [
      "src/tests/db/**/*.test.ts",
      "src/tests/tenant/**/*.test.ts",
      "src/tests/tenancy/**/*.test.ts",
    ],
    setupFiles: ["./vitest.db.setup.ts"],
    testTimeout: 60000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
