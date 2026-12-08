/**
 * Better Auth configuration for CLI tools (migration generation).
 *
 * This file is used ONLY by the Better Auth CLI running in Node.js.
 * The Worker never imports this - it uses src/auth.ts with real bindings.
 *
 * Contains the same plugins and schema-affecting options as src/auth.ts
 * to ensure the generated schema matches runtime expectations.
 *
 * Run with: npx auth generate --config src/auth.cli.ts
 */
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { organization } from "better-auth/plugins/organization";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { DatabaseSync } from "node:sqlite";

/**
 * Placeholder fetch function for CIMD plugin.
 * Not used during schema generation, but required by the plugin API.
 * Type: (input: RequestInfo | URL, init?: RequestInit) => Awaitable<Response>
 */
async function fetchClientMetadataResource(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  // This should never be called during schema generation
  return new Response(
    JSON.stringify({ error: "Schema generation should not fetch metadata" }),
    { status: 500, headers: { "Content-Type": "application/json" } }
  );
}

export const auth = betterAuth({
  // In-memory SQLite database using Node 24's built-in node:sqlite
  // The kysely adapter detects DatabaseSync and uses NodeSqliteDialect
  database: new DatabaseSync(":memory:"),

  // Hard-coded placeholder values for CLI
  baseURL: "http://localhost:8787",
  secret: "placeholder-secret-for-cli-only-do-not-use-in-production",

  // Email and password authentication
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    requireEmailVerification: false,
  },

  // Plugins - these define the database schema
  plugins: [
    // JWT plugin for token-based auth
    jwt(),

    // MCP OAuth server
    mcp({
      loginPage: "/auth/login",
      consentPage: "/auth/consent",
      resource: "http://localhost:8787/mcp",
      refreshTokenReuseInterval: 30,
    }),

    // Client ID Metadata Documents for CIMD-based clients
    cimd({
      fetchClientMetadataResource,
      metadataProfile: "mcp-2026-07-28",
    }),

    // Organization plugin for multi-tenancy
    organization({
      allowUserToCreateOrganization: true,
      creatorRole: "owner",
      organizationHooks: {
        async afterAddMember({ user, organization, member }) {
          // Hook implementation not needed for schema generation
        },
      },
    }),
  ],

  // Session configuration
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
});

export default auth;
