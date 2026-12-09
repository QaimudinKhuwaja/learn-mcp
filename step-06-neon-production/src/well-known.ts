import { env } from "cloudflare:workers";

/**
 * Serves the OAuth 2.0 protected resource metadata (RFC 9728).
 */
export function serveProtectedResourceMetadata(request: Request): Response {
  const baseURL = env.BETTER_AUTH_URL;
  const issuer = `${baseURL}/api/auth`;

  const metadata = {
    resource: `${baseURL}/mcp`,
    authorization_servers: [issuer],
    scopes_supported: ["mcp", "openid", "profile", "email", "offline_access"],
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
 * Matches Better Auth's own metadata at /api/auth/.well-known/oauth-authorization-server.
 */
export function serveAuthorizationServerMetadata(request: Request): Response {
  const baseURL = env.BETTER_AUTH_URL;
  const issuer = `${baseURL}/api/auth`;

  const metadata = {
    issuer: issuer,
    authorization_endpoint: `${issuer}/oauth2/authorize`,
    token_endpoint: `${issuer}/oauth2/token`,
    jwks_uri: `${issuer}/jwks`,
    registration_endpoint: `${issuer}/oauth2/register`,
    grant_types_supported: ["authorization_code", "refresh_token"],
    response_types_supported: ["code"],
    scopes_supported: ["mcp", "openid", "profile", "email", "offline_access"],
    token_endpoint_auth_methods_supported: [
      "client_secret_post",
      "client_secret_basic",
      "private_key_jwt",
      "none",
    ],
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
