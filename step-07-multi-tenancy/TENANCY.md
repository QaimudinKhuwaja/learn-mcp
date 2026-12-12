# TENANCY.md - Multi-Tenancy Plan for Step 07

## 1. Isolation Model Comparison

| Aspect | Shared Schema + RLS | Schema Per Tenant | Database/Project Per Tenant |
|--------|---------------------|-------------------|----------------------------|
| **Isolation** | Weak: RLS enforced by database, but all data in same tables. One WHERE bug exposes all tenants. | Medium: Separate schemas provide namespace isolation. Catalog is shared. | Strong: Complete database separation. No shared catalog or connections. |
| **Cost** | Low: One database, one connection pool, shared resources. | Medium: One database, but catalog grows with tenant count (to verify: Postgres catalog performance impact). | High: N databases, N connection pools, N storage allocations. |
| **Migrations** | Easy: One migration run, all tenants updated together. | Hard: Must run same migration on N schemas, track per-schema version. | Hard: Must run on N databases, track per-database version. Can lag independently. |
| **Noisy Neighbours** | High risk: One tenant's large query impacts all tenants sharing same tables. | Medium risk: Shared catalog and resources, but query isolation is better (to verify). | Low risk: Dedicated resources, no cross-tenant interference. |
| **Backups** | Simple: One database backup covers all tenants. Per-tenant restore requires filtering (to verify: Neon branch restore capabilities). | Complex: Must backup/restore per schema, or filter from full backup. | Simple per tenant: Each database backed up independently. Easy per-tenant restore. |
| **Compliance** | Weak: Some regulations require physical data separation. RLS doesn't meet this. | Medium: Logical separation, may satisfy some compliance needs (to verify). | Strong: Dedicated project/database meets most physical separation requirements. |

**Sources:** Neon multitenancy guide (shared vs dedicated databases), Step 06 RLS implementation, README sections 18.9-19.12.

---

## 2. Decision

**Default tier (shared):** Shared schema with row-level security, using HYPERDRIVE_SHARED binding.
- Already built in Step 06: RLS on all 7 business tables, forTenant helper, connector role with NOBYPASSRLS
- Suitable for most companies: low cost, easy migrations, proven isolation with data matrix test

**Enterprise tier (dedicated):** Dedicated Neon project per enterprise customer, using HYPERDRIVE_ENTERPRISE binding.
- One separate Neon project (not branch - branch limit reached on learn-mcp project)
- Same schema (run all 6 migrations: 001-006)
- Same connector role and password (created in migration 006, password set manually)
- Dedicated resources, no noisy neighbours, meets compliance requirements
- Higher cost, justified by enterprise pricing

**Routing:** Transparent to tools. Tenant router selects HYPERDRIVE_SHARED or HYPERDRIVE_ENTERPRISE based on tier metadata, tools call forTenant with whichever connectionString is returned.

---

## 3. Where Server Touches Company Data

| Location | Current Tenant Context | Needs Changes? | Notes |
|----------|------------------------|----------------|-------|
| **D1 auth tables** | organizationId column in member table | ✅ No | Already scoped by org, queried with verified orgId from token |
| **Neon business tables** | org_id column + RLS policies | ✅ No | forTenant sets app.tenant_id per transaction, RLS filters rows |
| **Tools (7 tools)** | Receive authContext from handler | ⚠️ Yes | Need tier-aware routing before calling forTenant |
| `list-company-members.ts` | Queries D1 with orgId | ✅ No | Already scoped |
| `describe-schema.ts` | Returns static schema | ⚠️ Yes | Needs connectionString from router |
| `answer-business-question.ts` | Uses forTenant with orgId | ⚠️ Yes | Needs connectionString from router |
| `compare-designs.ts` | Uses forTenant with orgId | ⚠️ Yes | Needs connectionString from router |
| `list-orders.ts` | Uses forTenant with orgId | ⚠️ Yes | Needs connectionString from router |
| `get-sales-summary.ts` | Uses forTenant with orgId | ⚠️ Yes | Needs connectionString from router |
| `create-order.ts` | Uses forTenant with orgId | ⚠️ Yes | Needs connectionString from router |
| **MCP resource URIs** | No resources yet in Step 07 | 🔄 Future | Must include orgId in URI, verify on access |
| **MCP prompts** | No prompts yet in Step 07 | 🔄 Future | Must filter by orgId if data-driven |
| **Workers KV** | Not used yet | ⚠️ Yes | Will use for company settings with tenantKey helper |
| **Logs** | No explicit tenant tagging | ⚠️ Yes | Should include orgId in structured logs (to verify: Cloudflare logging best practices) |
| **Error responses** | Return generic errors | ✅ No | Never leak other tenant's data in errors |

**Summary:** 6 tools need router integration, KV will need scoped keys, logs should add orgId.

---

## 4. Security Constraints

### Invitation Limits
**Constraint:** Accept invitations only for a signed-in user whose verified email matches the invitation email.

**Reason:** This server cannot send emails. We provide a manual invitation acceptance flow. Without email verification, anyone who knows an invitation ID could accept it.

**Implementation:** 
- Admin calls `invite_member` tool → creates invitation record in D1 with role='member'|'admin'|'owner', status='pending', expiresAt=7 days
- Tool returns acceptance URL: `${BETTER_AUTH_URL}/auth/accept-invitation?id={invitationId}`
- Admin shares URL manually with invitee (no email sent by server)
- Invitee visits `/auth/accept-invitation?id={invitationId}` while signed in
- Server checks: 
  - User has session via Better Auth
  - `invitation.email.toLowerCase() === session.user.email.toLowerCase()`
  - `session.user.emailVerified === true`
  - `invitation.status === 'pending'`
  - `invitation.expiresAt > now`
- Only then: insert member record with invited role, mark invitation as 'accepted'
- Invitee must reconnect MCP client to access the new organization

### No Tool Accepts org_id or user_id
**Constraint:** No tool may accept `org_id`, `user_id`, `organization_id`, `orgId`, `userId`, or similar as input parameters.

**Reason:** Company and user come ONLY from the verified OAuth token, resolved once at request start. If a tool accepts these as input, the model (or a prompt injection) could steer it to another tenant's data.

**Current status:** Verified in Step 06 - no tools take these parameters. Must maintain in Step 07.

### Tier Metadata Visibility
**Constraint:** The connector role can read tier information for all organizations from the tenants table.

**Reason:** The tenants table lives in the shared Neon database (public.tenants), and the connector role has SELECT access. The router must query this table before tenant context is set, so it cannot be scoped by RLS. This means connector can see which organizations are on 'enterprise' vs 'shared' tier, but cannot see any business data from other organizations (RLS still enforces that).

**Security implications:**
- Tier information (which orgs are on enterprise) is visible across tenants via connector role
- No business data (customers, orders, products) is exposed - RLS policies still enforce org_id isolation
- This is acceptable: tier is metadata for routing, not sensitive business data
- Writes to tenants table happen only via owner role (admin scripts), not through MCP tools

**Current status:** Implemented in Prompt 4 - connector reads from public.tenants in shared DB only.

---

## 5. Implementation Plan (Prompts 3-8)

### Prompt 3: Tenant Module and Per-Request Membership Check

**Files to create:**
- `src/tenant.ts` - Tenant context type and resolution
  ```typescript
  export interface TenantContext {
    orgId: string;
    userId: string;
    role: "owner" | "admin" | "member";
    tier: "shared" | "enterprise";
  }
  
  export async function resolveTenant(
    db: D1Database,
    userId: string,
    orgId: string
  ): Promise<TenantContext | null>
  
  export function tenantKey(ctx: TenantContext, ...parts: string[]): string
  export function tenantObjectName(ctx: TenantContext, name: string): string
  
  export type TenantEnvelope = {
    orgId: string;
    userId: string;
    requestId: string;
  }
  ```

**Files to modify:**
- `src/index.ts` - Replace inline getMemberRole with resolveTenant call
  - Keep lines 82-106 orgId fallback logic intact (Step 5/6 auth fix)
  - Add tier lookup from new tenants table (or fallback to "shared")
  - Pass full TenantContext to MCP handler

**What changes:**
- Currently: getMemberRole checks membership per request (lines 29-51)
- New: resolveTenant checks membership + reads tier in one query
- Returns null if user not a member (membership revocation honored immediately)

**Risks:**
- Must not break existing orgId fallback behavior
- Performance: adds tier lookup to every request (mitigate: single JOIN query)

**Tests:**
- Unit test: tenantKey produces `org:<orgId>:key1:key2`
- Unit test: tenantObjectName produces `<orgId>-<name>`
- Integration test: removed member's token fails on next request
- Integration test: demoted admin cannot call admin tools

---

### Prompt 4: Tenants Table and Router

**Files to create:**
- `db/migrations/007_tenants.sql` - Tenants table
  ```sql
  CREATE TABLE IF NOT EXISTS tenants (
    org_id TEXT PRIMARY KEY,
    tier TEXT NOT NULL CHECK (tier IN ('shared', 'enterprise')),
    hyperdrive_binding TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
  );
  ```

- `src/tenant-router.ts` - Routing logic
  ```typescript
  export function getConnectionString(
    env: Env,
    tier: "shared" | "enterprise"
  ): string {
    return tier === "enterprise" 
      ? env.HYPERDRIVE_ENTERPRISE.connectionString
      : env.HYPERDRIVE_SHARED.connectionString;
  }
  ```

**Files to modify:**
- All 6 Neon-using tools: Pass connectionString from router instead of hardcoded HYPERDRIVE
- `src/helpers/tenant.ts` (forTenant) - No changes needed, already takes connectionString param
- `scripts/migrate.ts` - Add logic to run migrations on both shared and enterprise databases
  - Read DATABASE_URL (shared owner role) and DATABASE_URL_ENTERPRISE (enterprise owner role) from .dev.vars
  - Run all pending migrations on both
  - Log which database each migration ran on

**What user must do by hand:**
1. Create second Neon project for enterprise tier (not branch)
2. Run migrations 001-006 on enterprise project using owner role
3. Create connector role on enterprise project: `CREATE ROLE connector WITH LOGIN NOBYPASSRLS;`
4. Set connector password on enterprise project: `ALTER ROLE connector PASSWORD 'same-as-shared';`
5. Create HYPERDRIVE_ENTERPRISE binding: `npx wrangler hyperdrive create learn-mcp-step-07-enterprise --connection-string="postgres://connector:password@ep-yyy.us-east-2.aws.neon.tech/neondb" --caching-disabled`
6. Update wrangler.toml with real HYPERDRIVE_ENTERPRISE id
7. Add enterprise project connection strings to .dev.vars and .env

**Risks:**
- Migration drift: If migrations run only on shared, enterprise DB falls behind
- Mitigation: Script that runs on both, CI check for version parity (to verify: how to read Neon schema version)
- Connection string management: 4 connection strings now (2 projects × 2 roles)

---

### Prompt 5: Company Tools

**Files to create:**
- `src/tools/list-my-companies.ts` - Query D1 member table for user's orgs
- `src/tools/get-company-settings.ts` - Read from Neon settings table or KV cache
- `src/tools/update-company-settings.ts` - Write to Neon, clear KV cache (admin only)
- `src/tools/invite-member.ts` - Write invitation via Better Auth adapter (admin only)
- `src/tools/remove-member.ts` - Delete member via Better Auth adapter (admin only)
- `db/migrations/008_settings.sql` - Company settings table
  ```sql
  CREATE TABLE IF NOT EXISTS company_settings (
    org_id TEXT PRIMARY KEY,
    currency TEXT DEFAULT 'USD',
    fiscal_year_start INTEGER DEFAULT 1, -- month 1-12
    sales_threshold DECIMAL(10,2),
    updated_at TIMESTAMP DEFAULT NOW()
  );
  ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
  CREATE POLICY tenant_isolation ON company_settings 
    USING (org_id = current_setting('app.tenant_id', true));
  ```

**Files to modify:**
- `src/server.ts` - Register 5 new tools
- `src/index.ts` - No changes (tenant context already passed to tools)
- `wrangler.toml` - Add KV namespace binding for settings cache
  ```toml
  [[kv_namespaces]]
  binding = "SETTINGS_CACHE"
  id = "..."
  ```

**What user must do by hand:**
1. Create KV namespace: `npx wrangler kv:namespace create SETTINGS_CACHE`
2. Update wrangler.toml with KV namespace id
3. Add KV binding to env.d.ts: `SETTINGS_CACHE: KVNamespace;`

**Invitation acceptance:**
- Not a tool (tools are for model, invitee is human)
- Add endpoint `/accept-invitation?token=<id>` to src/index.ts
- Check user is signed in (session), email matches invitation, email verified
- Call Better Auth adapter to accept invitation

**Risks:**
- Better Auth adapter may not support direct invitation writes (to verify: organization plugin adapter interface)
- If adapter doesn't support it, may need to write to D1 invitation table directly
- KV cache invalidation: Must clear on update, risk of stale reads if TTL too long

---

### Prompt 6: Optional SSO (Skip for Now)

**Decision:** Skip in first pass. Step 07 README marks this prompt as "Optional", and it's not in submission checklist.

**If implemented later:**
- Add Better Auth SSO plugin
- Link OIDC provider to organization in D1
- Users who sign in via that provider auto-join that org with member role

---

### Prompt 7: Cross-Tenant Tests

**Files to create:**
- `test/tenancy/cross-tenant.test.ts` - Main isolation tests
  - Setup: Create 2 orgs in D1, one mapped to shared tier, one to enterprise tier
  - Setup: Seed orders for both orgs in both databases
  - Test: Company A lists orders, verify only sees A's orders
  - Test: Company A tries to guess Company B's order ID, verify rejected
  - Test: Company A tries resource URI with Company B's orgId, verify rejected
  - Test: Company A tries KV key for Company B, verify empty/rejected
  - Test: Remove WHERE clause from tool query, RLS must still block
  - Test: User switches token to Company B they don't belong to, verify rejected
  - Test: User removed from Company A, next request with A's token fails

- `test/tenancy/membership.test.ts` - Invitation and removal
  - Test: Admin invites member, invitee accepts with matching verified email
  - Test: Invitee with wrong email cannot accept
  - Test: Invitee with unverified email cannot accept
  - Test: Member cannot invite (not admin)
  - Test: Admin removes member, member's next request fails

- `test/tenancy/routing.test.ts` - Tier routing
  - Test: Shared org's queries hit HYPERDRIVE_SHARED
  - Test: Enterprise org's queries hit HYPERDRIVE_ENTERPRISE
  - Test: Both tiers use same forTenant pattern
  - Test: RLS enforced on both databases

**Files to modify:**
- `vitest.db.config.ts` - Already updated to include test/tenancy/**/*.test.ts ✅
- `package.json` - No changes needed, `npm run test:db` already runs test/tenancy

**Test data:**
- Need 2 test users, 2 test orgs, memberships for each
- Need orders seeded in both shared and enterprise databases
- Use TEST_DATABASE_URL and TEST_CONNECTOR_URL from .dev.vars

**Risks:**
- Enterprise database tests require second TEST_DATABASE_URL_ENTERPRISE (to verify: how to run tests against 2 databases)
- May need separate setup/teardown for each database
- Planted bug test: Must actually remove WHERE clause, verify RLS catches it, then restore

---

### Prompt 8: Deploy and Test

**Manual steps before deploy:**
1. ✅ Verify all migrations run on both databases
2. ✅ Verify HYPERDRIVE_SHARED and HYPERDRIVE_ENTERPRISE bindings working locally
3. ✅ Verify KV namespace created and bound
4. ✅ Seed test data in both databases
5. ✅ Run `npm run test:db`, verify cross-tenant suite passes
6. `npm run deploy`
7. Test in Claude: Connect as User A from Company A, list orders (see only A's)
8. Test in Claude: Try to access Company B's order by guessed ID (rejected)
9. Test in ChatGPT: Connect as User B from Company B, list orders (see only B's)
10. Test in ChatGPT: User in 2 companies reconnects to pick each company
11. ✅ Verify which database each company hit (check logs or query counts)

**Files to modify:**
- `NOTES.md` - Add deployed URL, update reflection
- `GUIDE.md` Section 11 - Mark implementation items Done
- `TENANCY.md` - Add test results section

**Screenshots needed:**
- `claude.png` - User A in Company A sees only own data
- `chatgpt.png` - User B in Company B sees only own data
- Cross-company rejection in both clients

---

## Summary of Manual Steps (User Responsibilities)

| Step | Task | Why Manual |
|------|------|------------|
| Before Prompt 4 | Create enterprise Neon project | Neon project creation requires console/CLI, not in Worker |
| Before Prompt 4 | Run migrations 001-006 on enterprise DB | Owner role, not connector role |
| Before Prompt 4 | Create connector role on enterprise DB | Schema changes, needs owner role |
| Before Prompt 4 | Set connector password on enterprise DB | Neon console or SQL client required |
| Before Prompt 4 | Create HYPERDRIVE_ENTERPRISE binding | Wrangler command with connection string |
| Before Prompt 4 | Update wrangler.toml with HYPERDRIVE_ENTERPRISE id | Paste ID from wrangler output |
| Before Prompt 5 | Create KV namespace for SETTINGS_CACHE | Wrangler command |
| Before Prompt 5 | Update wrangler.toml with KV namespace id | Paste ID from wrangler output |
| Before Deploy | Seed test data in both databases | npm run seed on each DATABASE_URL |
| After Deploy | Insert tenant tier mapping for test orgs | SQL INSERT on production D1 |

---

## Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| **Migration drift** | Enterprise DB falls behind shared, tools break for enterprise tier | Script runs migrations on all databases, CI check (future) |
| **Connection string sprawl** | 4+ connection strings, easy to mix up | Naming convention: DATABASE_URL vs DATABASE_URL_ENTERPRISE, document in GUIDE.md |
| **Stale tier metadata** | Org upgraded to enterprise but still hitting shared DB | Cache tier in memory per request (small), or accept eventual consistency |
| **KV cache invalidation failure** | Settings update doesn't clear cache, users see old settings | Use low TTL (60s), log cache operations |
| **Invitation without email send** | Invitee doesn't know they were invited | Document: Admin must inform invitee out-of-band |
| **Better Auth adapter limits** | Adapter may not expose invitation writes | Fallback: Write directly to D1 invitation table, stay compatible with plugin schema |
| **Test data cleanup** | Cross-tenant tests leave data behind | Explicit cleanup in afterAll hooks, or use separate test databases |
| **Breaking Step 5/6 auth** | Refactor breaks orgId fallback or role check | Keep lines 82-106 of src/index.ts intact, add tests for fallback behavior |

---

## Cross-Tenant Isolation Test Results (Prompt 7)

**Automated Tests:** Run on Windows (101 tests pass: 9 test files including cross-tenant 17, data-matrix 24, company-tools 15, connector-role 6, context 6, helpers 13, invitation 10, router 5, query-check 5)

**Test Suite Location:** `src/tests/tenancy/cross-tenant.test.ts`

**Test Configuration:**
- Company A: `tenant-a` (shared tier, TEST_CONNECTOR_URL)
- Company B: `tenant-b` (enterprise tier, ENTERPRISE_TEST_CONNECTOR_URL)
- Fixtures created with owner role (TEST_DATABASE_URL, ENTERPRISE_TEST_DATABASE_URL)
- Attacks run as connector role to verify RLS enforcement
- Fake D1 database for membership tests (resolveTenant with real logic)

**Test Results Table:**

**Cross-Tenant Isolation Suite (src/tests/tenancy/cross-tenant.test.ts):**

| # | Test | Expected Result | Actual Result |
|---|------|----------------|---------------|
| 1 | Guessed order ID: Company A cannot see Company B order | 0 rows (RLS blocks) | PASS |
| 2 | Guessed customer ID: Company A cannot see Company B customer | 0 rows (RLS blocks) | PASS |
| 3 | Guessed product ID: Company A cannot see Company B product | 0 rows (RLS blocks) | PASS |
| 4 | KV keys: tenantKey for A and B produce different keys | Different keys | PASS |
| 5 | KV keys: injection with colon rejected | Throws error | PASS |
| 6 | KV keys: Company A cannot read Company B settings from KV | null (not found) | PASS |
| 7 | Query with WHERE removed: RLS still blocks cross-tenant | 0 rows (RLS enforces org_id) | PASS |
| 8 | Settings query without WHERE: RLS blocks other company | No other company rows, own rows returned | PASS |
| 9 | Router: Company A hits shared DB, Company B hits enterprise DB | Marker rows prove routing | PASS |
| 10 | Member cannot update company settings (403 forbidden) | Forbidden, KV not touched | PASS |
| 11 | Admin updates company settings and clears KV cache | Settings updated, KV cleared | PASS |
| 12 | Non-member cannot access company they don't belong to | Forbidden: not a member | PASS |
| 13 | Removed member loses access on next request | Forbidden: not a member | PASS |
| 14 | Demoted admin cannot call admin-only tool | Forbidden: member role | PASS |
| 15 | No tool accepts org_id/user_id parameters (scanner) | 0 violations found | PASS |
| 16 | DEMONSTRATION: Fake tool with org_id would be caught | Detected by scanner | PASS |
| 17 | PLANTED BUG: Unsafe key builder leaks data | Bug demonstrated, grep shows safe code in production | PASS |

**Data Matrix Suite (src/tests/db/data-matrix.test.ts):**

| # | Test | Expected Result | Actual Result |
|---|------|----------------|---------------|
| 1 | RLS isolation: customers - SELECT as company B | 0 company A rows | PASS |
| 2 | RLS isolation: categories - SELECT as company B | 0 company A rows | PASS |
| 3 | RLS isolation: products - SELECT as company B | 0 company A rows | PASS |
| 4 | RLS isolation: orders - SELECT as company B | 0 company A rows | PASS |
| 5 | RLS isolation: order_items - SELECT as company B | 0 company A rows | PASS |
| 6 | RLS isolation: staging.flat_sales - SELECT as company B | 0 company A rows | PASS |
| 7 | RLS isolation: staging.flat_sales_1nf - SELECT as company B | 0 company A rows | PASS |
| 8 | RLS isolation: company_settings - SELECT as company B | 0 company A rows | PASS |
| 9 | RLS isolation: UPDATE company A customer as company B | 0 rows affected | PASS |
| 10 | RLS isolation: DELETE company A category as company B | 0 rows affected | PASS |
| 11 | RLS isolation: UPDATE company A settings as company B | 0 rows affected | PASS |
| 12 | RLS isolation: INSERT with company A org_id fails WITH CHECK | Error thrown | PASS |
| 13 | RLS isolation: INSERT company_settings with company A org_id fails | Error thrown | PASS |
| 14 | RLS isolation: No tenant set returns 0 rows (fails closed) | 0 rows | PASS |
| 15 | RLS isolation: No tenant set returns 0 company_settings rows | 0 rows | PASS |
| 16 | Tool isolation: list_orders as company B | No company A orders | PASS |
| 17 | Tool isolation: get_sales_summary as company B | No company A data | PASS |
| 18 | Tool isolation: create_order with company A customer fails | Generic error | PASS |
| 19 | Tool isolation: answer_business_question as company B | No company A data | PASS |
| 20 | Tool isolation: compare_designs as company B | No company A staging data | PASS |
| 21 | Tool isolation: describe_schema works | Schema returned (no business data) | PASS |
| 22 | Planted bug 1: WITH CHECK (true) caught by matrix | Bug detected | PASS |
| 23 | Planted bug 2: query without set_config returns 0 rows | Fails closed | PASS |
| 24 | Planted bug 2 variant: session-level SET leaks between queries | Leak detected | PASS |

**Owner Removal Rule Tests (src/tests/tenant/company-tools.test.ts):**

| # | Test | Expected Result | Actual Result |
|---|------|----------------|---------------|
| 1 | Admin cannot remove owner | Forbidden, no DELETE | PASS |
| 2 | Owner can remove non-last owner | DELETE executed | PASS |
| 3 | Cannot remove last owner | Forbidden, no DELETE | PASS |
| 4 | Cannot remove yourself | Forbidden, no DELETE | PASS |

**Production Deploy Checks:**

| Check | Status |
|-------|--------|
| Deploy to Cloudflare Workers | TODO (not deployed yet) |
| Test in Claude with User A (shared tier) | TODO (requires deploy) |
| Test in ChatGPT with User B (enterprise tier) | TODO (requires deploy) |
| Verify cross-tenant isolation in production | TODO (requires deploy) |
| Screenshot: Claude sees only own company data | TODO (requires deploy) |
| Screenshot: ChatGPT sees only own company data | TODO (requires deploy) |

---

## Live Deployment Check

**Deployment:** Server deployed to Cloudflare Workers at https://learn-mcp-step-07.qaimudin-khuwaja.workers.dev/mcp

**Database Configuration:**
- **Shared company** (`org-stockroom-shared`): Routes to step-07 Neon branch through HYPERDRIVE_SHARED binding
- **Enterprise company** (`org-stockroom-enterprise`): Routes to learn-mcp-enterprise Neon project through HYPERDRIVE_ENTERPRISE binding (tenants row: `INSERT INTO public.tenants (org_id, tier) VALUES ('org-stockroom-enterprise', 'enterprise')`)

**Manual Testing (Two Users):**
- **User A (Claude):** Shared tier owner, authenticated via OAuth, selected org-stockroom-shared
  - Listed orders: Saw only org-stockroom-shared orders
  - Attempted cross-tenant access: Request for org-stockroom-enterprise order ID refused (0 rows returned, RLS blocked)
  - Screenshot: claude.png
  
- **User B (ChatGPT):** Enterprise tier owner, authenticated via OAuth, selected org-stockroom-enterprise
  - Listed orders: Saw only org-stockroom-enterprise orders
  - Attempted cross-tenant access: Request for org-stockroom-shared order ID refused (0 rows returned, RLS blocked)
  - Screenshot: chatgpt.png

**Verification:** Manual testing confirms multi-tier routing works in production. Each company accesses only its own database tier (shared vs enterprise) and RLS policies enforce org_id isolation within each tier.

---

## Invitation Flow Constraints

**No Email Sent by Server:**
This server does not send emails. The `invite_member` tool creates an invitation record in D1 (invitation table) and returns an acceptance URL. The inviter must share this URL manually with the invitee (via Slack, email client, etc.).

**Signed-In User Required:**
The `/auth/accept-invitation` endpoint (src/index.ts:80-196) requires:
1. Active session via Better Auth (`session.user` must exist)
2. Email match: `invitation.email.toLowerCase() === session.user.email.toLowerCase()`
3. Email verified: `session.user.emailVerified === true`
4. Invitation pending: `invitation.status === 'pending'`
5. Not expired: `invitation.expiresAt > now`

Only after all checks pass does the server INSERT into the member table with the role from the invitation (owner/admin/member).

**Why This Matters:**
Without the email verification check, anyone who discovers an invitation ID (via URL sharing, logs, browser history) could accept it. The email verification requirement ensures only the intended recipient (who has verified control of that email address) can join.

---

## Tier Lookup Behavior

**Error Handling (Fail-Closed):**
When the tier lookup query throws an error (network failure, database unavailable, bad Hyperdrive binding), `resolveTenant` refuses the request with 503 Service Unavailable instead of defaulting to 'shared'. This is fail-closed behavior.

**Implementation:** src/tenant/context.ts:196-206
**Test proof:** src/tests/tenant/context.test.ts:131 - "(f) tier lookup error refuses request with 503, never defaults to shared"

**Missing Row Behavior (Default to Shared):**
When a company's org_id has NO row in the `public.tenants` table, `lookupTier` returns 'shared' (src/tenant/context.ts:52-55). This is a design decision, not an error:

- A new company without a tenants row is routed to the shared database
- RLS policies still enforce org_id isolation, so no cross-company data leak occurs
- An enterprise customer needs their tenants row (`INSERT INTO public.tenants (org_id, tier) VALUES ('org-xyz', 'enterprise')`) inserted BEFORE their first request
- Missing row ≠ query error: missing row returns 'shared', query error returns 503

**Rationale:** This allows gradual rollout (new companies start on shared tier automatically) while maintaining security (RLS isolation applies regardless of tier). Enterprise upgrades require explicit tenants table INSERT before routing takes effect.

---

## Connector Can Read Every Company's Tier

**Table:** public.tenants (in shared Neon database only)

**Grant:** `GRANT SELECT ON public.tenants TO connector;` (migration 007)

**Why:** The router (src/tenant/router.ts) calls `getConnectionStringForTenant(orgId)` which queries `SELECT tier FROM public.tenants WHERE org_id = $1`. This happens before RLS context is set (before `set_config('app.tenant_id', ...)`), so it cannot be scoped by RLS.

**Implication:** The connector role can read which organizations are on 'enterprise' vs 'shared' tier. This is tier metadata for routing, not business data (customers, orders, products). RLS policies on business tables still enforce org_id isolation.

**Acceptable Risk:** Tier visibility across tenants is acceptable because:
1. It's metadata for infrastructure routing, not sensitive business information
2. No business data is exposed (RLS still enforces isolation on all 7 business tables)
3. Writes to tenants table happen only via owner role (admin scripts), not through MCP tools
4. Alternative (storing tier in D1 auth database) would require cross-database join, adding latency

---

## Owner Removal Rule

**Rule:** An admin may remove only 'member' or 'admin' roles. Only an owner may remove another owner. No one can remove themselves. No one can remove the last owner.

**Implementation:** src/tools/remove-member.ts:81-125
1. Line 81: Self-check (`targetMember.userId === tenantContext.userId`) → refuse
2. Line 94: Role check (`targetMember.role === 'owner' && tenantContext.role !== 'owner'`) → refuse with "only owners can remove other owners"
3. Line 107: Last-owner check (`role === 'owner' && count <= 1`) → refuse with "last owner" message

**Check Order:** Self-check runs first, then role restriction, then last-owner count. This means an admin trying to remove the last owner (who happens to be themselves) gets "cannot remove yourself" first. This is correct: self-removal is never allowed, regardless of role or count.

**Tests:** src/tests/tenant/company-tools.test.ts:189-346
- Admin removes owner = refused (no DELETE)
- Owner removes non-last owner = ok (DELETE executed)
- Last owner = refused (no DELETE)
- Self = refused (no DELETE)

---
| 8 | Admin calls update_company_settings | Success, KV cache cleared | NOT VERIFIED |
| 8 | Resources/prompts: A cannot reach B's | N/A - no resources/prompts exist | src/server.ts:1-59 |
| 9 | Planted bug: unsafe key without tenant prefix | Leak detected, not in production | cross-tenant.test.ts:591-616 |

**Security Constraints Verified:**
- ✅ Migration 009 grants USAGE on 3 sequences to connector (categories, customers, products)
- ✅ Fixtures created with owner connection (set_config pattern from data-matrix.test.ts)
- ✅ Router test uses marker rows in each database (no current_database() exposure)
- ✅ Real update_company_settings handler tested (member 403, admin clears KV)
- ✅ Fake D1 with real membership rows (non-member, removed, demoted tests)
- ✅ Real inputSchema scan over all tools (no org_id/user_id params)
- ✅ No MCP resources/prompts exist (grep returns 0 matches)
- ✅ Planted bug test exists and proves production code is safe

**Files Modified:**
- `db/migrations/009_grant_sequences.sql` - GRANT USAGE, SELECT on 3 sequences
- `src/tests/db/connector-role.test.ts:103-125` - Test USAGE on all sequences
- `src/tests/tenancy/cross-tenant.test.ts:1-616` - 15 isolation tests
- `.dev.vars.example:28-35` - Added ENTERPRISE_TEST_DATABASE_URL
- `vitest.db.setup.ts:57` - Added ENTERPRISE_TEST_DATABASE_URL validation
- `vitest.db.config.ts:19` - Changed test/tenancy to src/tests/tenancy

**Run Command:**
```bash
npm run test:db
```

**Expected Coverage:**
- Guessed IDs blocked by RLS (3 tests)
- KV key isolation (3 tests)
- WHERE removed still blocked (2 tests)
- InputSchema scan (2 tests)
- Membership checks (3 tests)
- Router isolation (1 test)
- Settings tool with role checks (2 tests)
- Planted bug demonstration (1 test)

**Total:** 15 cross-tenant isolation tests + 1 planted bug test = 16 tests

---

## Files Summary

**New files (10):**
- TENANCY.md (this file)
- src/tenant.ts
- src/tenant-router.ts
- src/tools/list-my-companies.ts
- src/tools/get-company-settings.ts
- src/tools/update-company-settings.ts
- src/tools/invite-member.ts
- src/tools/remove-member.ts
- db/migrations/007_tenants.sql
- db/migrations/008_settings.sql
- test/tenancy/cross-tenant.test.ts
- test/tenancy/membership.test.ts
- test/tenancy/routing.test.ts

**Modified files (10):**
- src/index.ts (tenant resolution)
- src/server.ts (register 5 new tools)
- src/env.d.ts (KV binding)
- wrangler.toml (KV namespace, verify HYPERDRIVE_ENTERPRISE id)
- scripts/migrate.ts (run on both databases)
- 6 tool files (list-orders, get-sales-summary, create-order, describe-schema, answer-business-question, compare-designs)
- GUIDE.md Section 11 (mark Done as implemented)

**No changes:**
- src/helpers/tenant.ts (forTenant already parameterized)
- vitest.db.config.ts (already includes test/tenancy) ✅
- migrations/001_initial_schema.sql (D1 auth tables sufficient)

---

## Success Criteria

- [ ] Cross-tenant test suite passes (2 companies, every isolation vector tested)
- [ ] Shared-tier company queries hit HYPERDRIVE_SHARED
- [ ] Enterprise-tier company queries hit HYPERDRIVE_ENTERPRISE  
- [ ] Tools work identically on both tiers
- [ ] Removed member loses access on next request
- [ ] Demoted admin cannot call admin tools
- [ ] No tool accepts org_id or user_id as input
- [ ] Invitation accepted only by matching verified email
- [ ] Company settings cached in KV with scoped keys
- [ ] Deployed and working in Claude and ChatGPT
- [ ] Screenshots show cross-tenant rejection

**Decision complete. Ready for Prompts 3-8 implementation.**
