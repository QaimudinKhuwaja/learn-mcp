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
        },
      },
    }),
  ],
  test: {
    globals: true,
    globalSetup: "./vitest.global-setup.ts",
  },
});
