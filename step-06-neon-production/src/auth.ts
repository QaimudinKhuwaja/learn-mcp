import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { organization } from "better-auth/plugins/organization";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { env } from "cloudflare:workers";

/**
 * Better Auth instance with OAuth server for MCP.
 *
 * Configuration:
 * - D1 database adapter (auto-detected from env.AUTH_DB)
 * - JWT tokens with JWKS
 * - MCP OAuth server with protected resource metadata
 * - CIMD for Client ID Metadata Documents (ChatGPT, Claude)
 * - Organization plugin with owner/admin/member roles
 * - Email/password authentication
 */
export const auth = betterAuth({
  database: env.AUTH_DB,

  // Base URL for OAuth endpoints - must match BETTER_AUTH_URL env var
  baseURL: env.BETTER_AUTH_URL,

  // Secret for signing sessions and tokens
  secret: env.BETTER_AUTH_SECRET,

  // Trusted origins for CSRF protection (allows local development and testing)
  trustedOrigins: ["http://localhost"],

  // Email and password authentication
  emailAndPassword: {
    enabled: true,
    // Password requirements
    minPasswordLength: 8,
    // Email verification not required for this step
    requireEmailVerification: false,
  },

  plugins: [
    // JWT plugin for token-based auth
    jwt(),

    // MCP OAuth server
    mcp({
      // OAuth login and consent pages (we'll create minimal versions)
      loginPage: "/auth/login",
      consentPage: "/auth/consent",

      // Protected resource URL (the MCP endpoint)
      resource: `${env.BETTER_AUTH_URL}/mcp`,

      // Refresh token reuse window (default 30 seconds)
      refreshTokenReuseInterval: 30,

      // Enable Dynamic Client Registration (RFC 7591)
      // Required for Claude.ai and other MCP clients to register automatically
      allowDynamicClientRegistration: true,

      // Allow unauthenticated client registration
      // MCP clients (Claude.ai, ChatGPT) register before user authentication
      // Safe with cimd() plugin which verifies client identity via metadata documents
      allowUnauthenticatedClientRegistration: true,

      // Scopes supported by this OAuth server
      // Must include all scopes in clientRegistrationAllowedScopes
      scopes: ["mcp", "openid", "profile", "email", "offline_access"],

      // Scopes that clients can request during registration
      // Must be a subset of scopes above
      clientRegistrationAllowedScopes: ["mcp", "openid", "profile", "email", "offline_access"],
    }),

    // Client ID Metadata Documents for CIMD-based clients (ChatGPT)
    cimd({
      // Fetch transport for metadata documents
      // CIMD security requirements: refuse redirects, no special-use addresses
      fetchClientMetadataResource: async (input, init) => {
        const response = await fetch(input, {
          ...init,
          headers: {
            ...init?.headers,
            "User-Agent": "learn-mcp-step-06/1.0",
          },
          // Prevent automatic redirect following (CIMD requirement)
          // With redirect: "manual", redirects return with their status code (not followed)
          redirect: "manual",
        });

        // Refuse all redirects by checking status code
        // With redirect: "manual", we get the redirect response with its actual status
        // Test cases:
        // - 301 Moved Permanently: REFUSED
        // - 302 Found: REFUSED
        // - 303 See Other: REFUSED
        // - 304 Not Modified: ALLOWED (not a redirect, cache validation)
        // - 307 Temporary Redirect: REFUSED
        // - 308 Permanent Redirect: REFUSED
        // - 200-299 OK: ALLOWED
        if (
          response.status === 301 ||
          response.status === 302 ||
          response.status === 303 ||
          response.status === 307 ||
          response.status === 308
        ) {
          throw new Error(
            `Client metadata fetch received redirect (${response.status}), which is refused per CIMD security requirements`
          );
        }

        // Allow 304 Not Modified (cache validation, not a redirect)
        // Allow 200-299 (successful responses)
        // 4xx/5xx errors pass through - plugin handles validation

        // Return the Response object (not parsed JSON)
        // The plugin handles parsing and validation
        return response;
      },

      // MCP 2026-07-28 profile
      metadataProfile: "mcp-2026-07-28",
    }),

    // Organization plugin for multi-tenancy
    organization({
      // Allow users to create organizations
      allowUserToCreateOrganization: true,

      // Creator gets "owner" role (default)
      creatorRole: "owner",
    }),
  ],

  // Session configuration
  session: {
    // Session expires in 7 days
    expiresIn: 60 * 60 * 24 * 7,
    // Update session activity every 24 hours
    updateAge: 60 * 60 * 24,
  },
});
