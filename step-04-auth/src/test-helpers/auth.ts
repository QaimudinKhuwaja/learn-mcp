/**
 * Authentication test helpers for OAuth flow.
 *
 * For testing, we bypass the full OAuth authorization flow and directly:
 * 1. Insert OAuth client into D1
 * 2. Generate and sign JWT access tokens
 * 3. Insert access token records into D1
 *
 * This avoids the complexity of PKCE, consent pages, authorization codes, etc.
 */

import { exports } from "cloudflare:workers";
import { SignJWT, importPKCS8 } from "jose";

// Type definitions for Better Auth API responses
interface OAuthClientResponse {
  client_id: string;
  client_secret: string;
}

interface UserResponse {
  user: {
    id: string;
    email: string;
    name: string;
  };
}

interface OrganizationResponse {
  id: string;
  name: string;
  role: string;
}

interface InvitationResponse {
  id: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
}

/**
 * Register an OAuth client for testing by inserting directly into D1.
 * This bypasses Dynamic Client Registration which requires allowDynamicClientRegistration.
 */
export async function registerOAuthClient(
  clientName: string,
  redirectUri: string,
  sessionToken: string,
  db: D1Database,
  userId: string
): Promise<{ clientId: string; clientSecret: string }> {
  // Generate client credentials
  const clientId = `test-client-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  const clientSecret = crypto.randomUUID();

  // Insert OAuth client directly into D1
  await db
    .prepare(`
      INSERT INTO oauthClient (
        id, clientId, clientSecret, userId, name, redirectUris,
        grantTypes, responseTypes, tokenEndpointAuthMethod, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      crypto.randomUUID(), // id
      clientId,
      clientSecret,
      userId,
      clientName,
      JSON.stringify([redirectUri]),
      JSON.stringify(["authorization_code", "refresh_token"]),
      JSON.stringify(["code"]),
      "client_secret_post",
      new Date().toISOString(),
      new Date().toISOString()
    )
    .run();

  return {
    clientId,
    clientSecret,
  };
}

/**
 * Create a test user via Better Auth sign-up endpoint
 */
export async function createTestUser(
  email: string,
  password: string,
  name: string
): Promise<{ userId: string; sessionToken: string }> {
  const response = await exports.default.fetch("http://localhost/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": "http://localhost",
    },
    body: JSON.stringify({ email, password, name }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to create user: ${response.status} ${text}`);
  }

  const data = await response.json() as UserResponse;

  // Extract ALL cookies from Set-Cookie headers (there may be multiple)
  // Better Auth may set multiple cookies, we need to capture them all
  const allCookies: string[] = [];
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") {
      allCookies.push(value);
    }
  });

  // Parse cookies and build a Cookie header value
  const cookiePairs: string[] = [];
  for (const cookieHeader of allCookies) {
    // Extract name=value (before the first semicolon)
    const match = cookieHeader.match(/^([^=]+)=([^;]+)/);
    if (match) {
      const name = match[1];
      let value = match[2];
      // URL decode the value
      value = decodeURIComponent(value);
      cookiePairs.push(`${name}=${value}`);
    }
  }

  let sessionToken = cookiePairs.join("; ");

  // If no cookies from sign-up, sign in to get them
  if (!sessionToken) {
    const signInResponse = await exports.default.fetch("http://localhost/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost",
      },
      body: JSON.stringify({ email, password }),
    });

    if (!signInResponse.ok) {
      const text = await signInResponse.text();
      throw new Error(`Failed to sign in after sign-up: ${signInResponse.status} ${text}`);
    }

    const signInData = await signInResponse.json() as UserResponse;

    // Extract ALL cookies from sign-in response
    const signInCookies: string[] = [];
    signInResponse.headers.forEach((value, key) => {
      if (key.toLowerCase() === "set-cookie") {
        signInCookies.push(value);
      }
    });

    const signInCookiePairs: string[] = [];
    for (const cookieHeader of signInCookies) {
      const match = cookieHeader.match(/^([^=]+)=([^;]+)/);
      if (match) {
        const name = match[1];
        let value = match[2];
        value = decodeURIComponent(value);
        signInCookiePairs.push(`${name}=${value}`);
      }
    }

    sessionToken = signInCookiePairs.join("; ");

    if (!sessionToken) {
      throw new Error(
        `Failed to extract session cookies. Sign-in Set-Cookie headers: ${JSON.stringify(signInCookies)}`
      );
    }
  }

  // Create personal organization for the user
  const orgResponse = await exports.default.fetch("http://localhost/api/auth/organization/create", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": "http://localhost",
      Cookie: sessionToken,
    },
    body: JSON.stringify({
      name: `${name}'s Organization`,
      slug: `${data.user.id}-personal`,
    }),
  });

  if (!orgResponse.ok) {
    const text = await orgResponse.text();
    throw new Error(`Failed to create personal organization: ${orgResponse.status} ${text}`);
  }

  return {
    userId: data.user.id,
    sessionToken,
  };
}

/**
 * Get user's first organization (auto-created personal org)
 */
export async function getUserOrganization(
  sessionToken: string
): Promise<{ orgId: string; role: string }> {
  const response = await exports.default.fetch(
    "http://localhost/api/auth/organization/list",
    {
      method: "GET",
      headers: {
        Cookie: sessionToken,
      },
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `Failed to get organizations: ${response.status} ${text}. ` +
      `Cookies sent: ${sessionToken}`
    );
  }

  const data = await response.json() as OrganizationResponse[];

  if (!data || data.length === 0) {
    throw new Error("No organizations found for user");
  }

  return {
    orgId: data[0].id,
    role: data[0].role,
  };
}

/**
 * Authorize OAuth client for user and get authorization code
 */
/**
 * Invite a member to an organization
 */
export async function inviteMember(
  sessionToken: string,
  orgId: string,
  email: string,
  role: "owner" | "admin" | "member"
): Promise<{ inviteId: string }> {
  const response = await exports.default.fetch(
    "http://localhost/api/auth/organization/invite-member",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost",
        Cookie: sessionToken,
      },
      body: JSON.stringify({ organizationId: orgId, email, role }),
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to invite member: ${response.status} ${text}`);
  }

  const data = await response.json() as InvitationResponse;
  return { inviteId: data.id };
}

/**
 * Accept an invitation to join an organization
 */
export async function acceptInvitation(
  sessionToken: string,
  inviteId: string
): Promise<void> {
  const response = await exports.default.fetch(
    "http://localhost/api/auth/organization/accept-invitation",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Origin": "http://localhost",
        Cookie: sessionToken,
      },
      body: JSON.stringify({ invitationId: inviteId }),
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Failed to accept invitation: ${response.status} ${text}`);
  }
}

/**
 * Generate a test access token by directly creating a JWT and inserting it into D1.
 * This bypasses the full OAuth flow (authorize/consent/code exchange) for testing.
 */
async function generateTestAccessToken(
  db: D1Database,
  userId: string,
  orgId: string,
  clientId: string,
  sessionId: string | null,
  mcpResourceUrl: string,
  secret: string
): Promise<string> {
  // Create JWT claims for MCP access token
  const now = Math.floor(Date.now() / 1000);
  const expiresIn = 3600; // 1 hour

  const claims = {
    sub: userId,
    organization_id: orgId,
    aud: mcpResourceUrl,
    scope: "openid profile email",
    iat: now,
    exp: now + expiresIn,
    iss: "http://localhost",
  };

  // Fetch the signing key from Better Auth's jwks table
  // Better Auth uses asymmetric keys (ES256, RS256, etc.) not HS256
  const jwksResult = await db
    .prepare(`SELECT id, privateKey, alg FROM jwks ORDER BY createdAt DESC LIMIT 1`)
    .first<{ id: string; privateKey: string; alg: string }>();

  if (!jwksResult) {
    throw new Error("No JWKS signing key found in database - Better Auth may not be initialized");
  }

  // The privateKey is stored as base64-encoded PEM format
  // Decode it using atob (available in Cloudflare Workers)
  const pemKey = atob(jwksResult.privateKey);
  const privateKey = await importPKCS8(pemKey, jwksResult.alg);

  // Sign JWT with Better Auth's private key using the correct algorithm
  const jwt = await new SignJWT(claims)
    .setProtectedHeader({ alg: jwksResult.alg, typ: "JWT", kid: jwksResult.id })
    .setIssuedAt(now)
    .setExpirationTime(now + expiresIn)
    .sign(privateKey);

  // Insert access token record into D1
  const tokenId = crypto.randomUUID();
  const expiresAt = new Date((now + expiresIn) * 1000).toISOString();
  const createdAt = new Date(now * 1000).toISOString();

  await db
    .prepare(`
      INSERT INTO oauthAccessToken (
        id, token, clientId, sessionId, userId,
        resources, scopes, expiresAt, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .bind(
      tokenId,
      jwt,
      clientId,
      sessionId,
      userId,
      JSON.stringify([mcpResourceUrl]),
      "openid profile email",
      expiresAt,
      createdAt
    )
    .run();

  return jwt;
}

/**
 * Complete OAuth flow: register client, authorize, get token
 * For tests, we bypass the actual OAuth flow and directly create tokens.
 */
export async function getAccessTokenForUser(
  sessionToken: string,
  orgId: string,
  db: D1Database,
  userId: string
): Promise<string> {
  const redirectUri = "http://localhost/test-callback";
  const mcpResourceUrl = "http://localhost/mcp";
  const secret = "test-secret-do-not-use-in-production-min-32-chars-aaaa";

  // Register OAuth client by inserting directly into D1
  const { clientId } = await registerOAuthClient(
    "Test Client",
    redirectUri,
    sessionToken,
    db,
    userId
  );

  // Directly generate a valid JWT access token and insert it into D1
  // This bypasses the OAuth authorize/consent/code flow entirely
  const accessToken = await generateTestAccessToken(
    db,
    userId,
    orgId,
    clientId,
    null, // sessionId - not needed for MCP tokens
    mcpResourceUrl,
    secret
  );

  return accessToken;
}

/**
 * Test setup: Create a complete test environment with users and org
 */
export interface TestEnvironment {
  owner: {
    userId: string;
    email: string;
    sessionToken: string;
    accessToken: string;
  };
  admin: {
    userId: string;
    email: string;
    sessionToken: string;
    accessToken: string;
  };
  member: {
    userId: string;
    email: string;
    sessionToken: string;
    accessToken: string;
  };
  outsider: {
    userId: string;
    email: string;
    sessionToken: string;
  };
  organization: {
    id: string;
    name: string;
  };
}

export async function setupTestEnvironment(db: D1Database): Promise<TestEnvironment> {
  const timestamp = Date.now();

  // Create owner (auto-creates personal org)
  const ownerEmail = `owner-${timestamp}@test.local`;
  const owner = await createTestUser(ownerEmail, "password123", "Test Owner");

  // Get owner's auto-created organization
  const ownerOrg = await getUserOrganization(owner.sessionToken);

  // Generate access token for owner
  const ownerAccessToken = await getAccessTokenForUser(
    owner.sessionToken,
    ownerOrg.orgId,
    db,
    owner.userId
  );

  // Create admin user
  const adminEmail = `admin-${timestamp}@test.local`;
  const admin = await createTestUser(adminEmail, "password123", "Test Admin");

  // Invite and add admin to owner's org
  const adminInvite = await inviteMember(
    owner.sessionToken,
    ownerOrg.orgId,
    adminEmail,
    "admin"
  );
  await acceptInvitation(admin.sessionToken, adminInvite.inviteId);

  // Generate access token for admin
  const adminAccessToken = await getAccessTokenForUser(
    admin.sessionToken,
    ownerOrg.orgId,
    db,
    admin.userId
  );

  // Create member user
  const memberEmail = `member-${timestamp}@test.local`;
  const member = await createTestUser(memberEmail, "password123", "Test Member");

  // Invite and add member to owner's org
  const memberInvite = await inviteMember(
    owner.sessionToken,
    ownerOrg.orgId,
    memberEmail,
    "member"
  );
  await acceptInvitation(member.sessionToken, memberInvite.inviteId);

  // Generate access token for member
  const memberAccessToken = await getAccessTokenForUser(
    member.sessionToken,
    ownerOrg.orgId,
    db,
    member.userId
  );

  // Create outsider (not in the organization)
  const outsiderEmail = `outsider-${timestamp}@test.local`;
  const outsider = await createTestUser(
    outsiderEmail,
    "password123",
    "Test Outsider"
  );

  return {
    owner: {
      userId: owner.userId,
      email: ownerEmail,
      sessionToken: owner.sessionToken,
      accessToken: ownerAccessToken,
    },
    admin: {
      userId: admin.userId,
      email: adminEmail,
      sessionToken: admin.sessionToken,
      accessToken: adminAccessToken,
    },
    member: {
      userId: member.userId,
      email: memberEmail,
      sessionToken: member.sessionToken,
      accessToken: memberAccessToken,
    },
    outsider: {
      userId: outsider.userId,
      email: outsiderEmail,
      sessionToken: outsider.sessionToken,
    },
    organization: {
      id: ownerOrg.orgId,
      name: "Personal Organization",
    },
  };
}
