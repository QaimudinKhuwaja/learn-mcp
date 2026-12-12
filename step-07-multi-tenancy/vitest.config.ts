// Load .env file into process.env before Cloudflare plugin reads Hyperdrive config
import { config } from "dotenv";
config();

import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./src/index.ts",
      wrangler: {
        configPath: "./wrangler.toml",
      },
      miniflare: {
        bindings: {
          BETTER_AUTH_SECRET: "test-secret-do-not-use-in-production-min-32-chars-aaaa",
          BETTER_AUTH_URL: "http://localhost",
          DATABASE_URL: "postgres://test:test@localhost:5432/test",
        },
      },
    }),
  ],
  test: {
    globals: true,
    globalSetup: "./vitest.global-setup.ts",
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "src/tests/db/**",
      "src/tests/tenant/**",
      "test/tenancy/**",
    ],
  },
});
