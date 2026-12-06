import { env } from "cloudflare:workers";

/**
 * Serves the OAuth 2.0 protected resource metadata (RFC 9728).
 *
 * This endpoint tells OAuth clients (Claude, ChatGPT) where to find
 * the authorization server for this protected resource.
 */
export function serveProtectedResourceMetadata(request: Request): Response {
  const baseURL = env.BETTER_AUTH_URL;

  const metadata = {
    // The protected resource (our MCP endpoint)
    resource: `${baseURL}/mcp`,

    // Authorization server(s) that protect this resource
    authorization_servers: [baseURL],

    // Supported scopes
    scopes_supported: ["mcp"],

    // How to send the bearer token
    bearer_methods_supported: ["header"],
  };

  return new Response(JSON.stringify(metadata, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=86400",
    },
  });
}

/**
 * Serves the OAuth 2.0 authorization server metadata (RFC 8414).
 *
 * This endpoint provides discovery information about the authorization
 * server's capabilities and endpoints.
 */
export function serveAuthorizationServerMetadata(request: Request): Response {
  const baseURL = env.BETTER_AUTH_URL;

  const metadata = {
    // Issuer identifier
    issuer: baseURL,

    // OAuth 2.0 endpoints
    authorization_endpoint: `${baseURL}/api/auth/oauth/authorize`,
    token_endpoint: `${baseURL}/api/auth/oauth/token`,

    // JWKS endpoint for token verification
    jwks_uri: `${baseURL}/api/auth/jwt/jwks`,

    // Registration endpoint (for DCR fallback)
    registration_endpoint: `${baseURL}/api/auth/oauth/register`,

    // Supported grant types
    grant_types_supported: ["authorization_code", "refresh_token"],

    // Supported response types
    response_types_supported: ["code"],

    // Supported scopes
    scopes_supported: ["mcp", "openid"],

    // Supported token endpoint auth methods
    token_endpoint_auth_methods_supported: [
      "client_secret_post",
      "client_secret_basic",
      "private_key_jwt",
      "none", // For CIMD clients with public client_id
    ],

    // Code challenge methods for PKCE
    code_challenge_methods_supported: ["S256", "plain"],
  };

  return new Response(JSON.stringify(metadata, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
