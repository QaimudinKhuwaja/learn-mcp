# GUIDE.md - Step 06: Production Data Tools on Neon

## Quick Summary (Hinglish)

Step 06 abhi fresh copy hai Step 05 ka. Basic structure ready hai (D1 auth, 4 read-only tools), lekin production features missing hain: Hyperdrive nahi hai, list_orders/get_sales_summary/create_order nahi bane, row-level security nahi lagi, forTenant helper nahi bana. Deadline: 13 Dec 2026.

---

## 1. Project Overview

**What this is:**
This is Step 06 of the Panaversity FDE (Full-Stack Development Engineer) bootcamp called "learn-mcp" (learning Model Context Protocol). This bootcamp teaches how to build remote MCP servers on Cloudflare Workers.

**Stockroom's ask:**
Stockroom's first paying customers are coming on. Their staff will page through thousands of orders and record new ones, and they must never see another customer's rows, even if one of your queries has a bug.

**Goal:**
Make the step 5 server production-ready: add Cloudflare Hyperdrive for connection pooling, separate Neon branches per environment, a least-privilege connector role, paginated list tools, write tools with transactions, and row-level security that enforces tenant isolation at the database level.

**Final deliverable:**
A deployed MCP server at learn-mcp-step-06 with:
- Hyperdrive connection to Neon (query caching off)
- Separate Neon branches: step-06 (prod), step-06-dev (local), step-06-test (tests)
- Least-privilege connector role (NOBYPASSRLS) created in a migration
- list_orders tool (filters, cursor pagination)
- get_sales_summary tool (totals by month/product/customer)
- create_order tool (validated, transactional, copies unit_price)
- forTenant helper (opens transaction, sets app.tenant_id via set_config)
- Row-level security on all business tables (ENABLE + FORCE, USING + WITH CHECK)
- Data matrix test with 2 planted bugs (catches policy and transaction bugs, not query bugs)
- Tests and deployment working in Claude and ChatGPT

**Deadline:** 13 Dec 2026

---

## 2. What Step 06 Adds on Top of Step 05

**Current state:** Step 06 is a fresh copy of Step 05 with updated step numbers. The 7 guide parts below describe what MUST be added:

1. **Copy Step 5:** ✅ Done - code copied, step numbers changed (05 → 06), D1 database created
2. **Plan:** ❌ Missing - need to plan Hyperdrive, branches, RLS implementation
3. **Hyperdrive + branches + least-privilege role:**
   - ❌ Hyperdrive binding not in wrangler.toml
   - ❌ Neon branches (step-06, step-06-dev, step-06-test) not created
   - ❌ Connector role migration not written
   - ❌ rolbypassrls test not added
4. **list_orders and get_sales_summary:**
   - ❌ list_orders tool (filters, cursor pagination) not implemented
   - ❌ get_sales_summary tool not implemented
5. **create_order:**
   - ❌ create_order tool (validated, transactional, copies unit_price) not implemented
6. **Row-level security:**
   - ❌ ENABLE + FORCE RLS migration not written
   - ❌ Policies with USING/WITH CHECK not added
   - ❌ forTenant(ctx, fn) helper not implemented
   - ❌ Identical "not found" errors not enforced
   - ❌ No SECURITY DEFINER check
   - ❌ No non-security_invoker views check
   - ❌ No TRUNCATE privilege check
   - ❌ Hyperdrive caching not turned off (not applicable yet - no Hyperdrive)
   - ❌ Rows in logs check not added
   - ❌ Data matrix test not written
   - ❌ 2 planted bugs not added
   - ❌ Query check (3rd bug detection) not implemented
7. **Deploy and test:**
   - ❌ Not deployed
   - ❌ Not tested in Claude
   - ❌ Not tested in ChatGPT

---

## 3. Architecture

```
Claude/ChatGPT
      |
      | HTTPS
      v
Cloudflare Worker (learn-mcp-step-06)
at /mcp endpoint
      |
      | OAuth token verification
      v
Better Auth
      |
      | Extract org_id, user_id, role
      | (falls back to user's first org if token has no orgId)
      v
MCP Server (stateless)
      |
      +---> D1 Database (AUTH_DB)
      |     - Only for auth tables
      |     - User, session, organization, member
      |
      +---> [PLANNED] Hyperdrive (not configured yet)
            |
            v
            Neon Postgres (business data)
            - [CURRENT] Direct connection via DATABASE_URL
            - [PLANNED] Through Hyperdrive as connector role
            - [PLANNED] forTenant sets app.tenant_id per transaction
            - [PLANNED] RLS policies filter by current_setting('app.tenant_id')
            - Tables: customers, categories, products, orders, order_items
            - Staging: staging.flat_sales, staging.flat_sales_1nf
```

**Key points:**
1. Token is verified before any tool runs
2. orgId comes ONLY from the verified token (with fallback to user's first org), never from tool input
3. Every SQL query must be parameterized with org_id
4. The model never writes SQL - only picks from fixed queries
5. D1 is for auth only; Neon holds business data
6. [PLANNED] Hyperdrive pools connections to prevent exhaustion
7. [PLANNED] RLS as second guard behind application code

---

## 4. Environments

**Neon Project:** learn-mcp

**Branches (current state):**
- `step-05`: Step 5 production branch (do not touch)
- `step-06`: Production branch for Step 6
- `step-06-dev`: Dev branch (parent: step-06) for local work
- `step-06-test`: Test branch for CI

**Environment variable mapping:**
- `.dev.vars` (git-ignored):
  - `DATABASE_URL`: Points to step-06-dev branch (owner role, for migrations/seed)
  - `TEST_DATABASE_URL`: Points to step-06-test branch (owner role)
  - `TEST_CONNECTOR_URL`: Points to step-06-test branch (connector role, for DB tests)
- `.env` (git-ignored):
  - `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`: Points to step-06-dev branch (connector role, for `wrangler dev`)
- Production (Wrangler secret):
  - Hyperdrive binding configured to point to step-06 branch (connector role)

**IMPORTANT:** Never write connection strings in this file or commit them to git.

---

## 5. Tech Stack and Versions

| Technology | Version | Purpose |
|------------|---------|---------|
| Node.js | (from system) | Runtime |
| TypeScript | 7.0.2 | Type checking |
| Wrangler | 4.170.0 | Cloudflare CLI |
| Zod | 4.6.7 | Schema validation (aliased as zod/v4) |
| Better Auth | ^1.7.30 | OAuth + multi-tenancy |
| @better-auth/cimd | ^1.7.30 | Client ID Metadata Document |
| @better-auth/mcp | 1.7.29 | MCP integration |
| @better-auth/oauth-provider | ^1.7.30 | OAuth provider |
| @modelcontextprotocol/server | 2.4.0 | MCP SDK v2 |
| agents | 0.34.1 | Cloudflare MCP utilities |
| pg | 8.13.1 | PostgreSQL client |
| Vitest | 5.1.2 | Test runner |
| @cloudflare/vitest-plugin | 1.10.2 | Workers runtime for tests |
| Cloudflare Workers | - | Hosting platform |
| D1 | - | SQLite for auth data |
| Neon | - | Postgres for business data |
| Hyperdrive | - | Connection pooling (not configured yet) |

**Compatibility date:** 2026-12-06 (changed from step-05's 2026-12-03)

---

## 6. File Map

### Configuration
- `wrangler.toml` - Worker config: D1 binding (AUTH_DB), no Hyperdrive yet
- `package.json` - Dependencies and npm scripts
- `tsconfig.json` - TypeScript config (strict mode, noEmit, bundler resolution)
- `vitest.config.ts` - Vitest config with Cloudflare plugin
- `vitest.global-setup.ts` - Test setup
- `.dev.vars.example` - Template for local secrets
- `.dev.vars` - Actual secrets (git-ignored, never committed)
- `.gitignore` - Excludes node_modules, .wrangler, .dev.vars, dist
- `CLAUDE.md` - Points to this GUIDE.md
- `README.md` - Bootcamp instructions (do not modify)
- `NOTES.md` - Your submission notes (live URL, walkthrough, reflection)

### Source (src/)
- `index.ts` - Worker entry point, auth flow, route multiplexer
- `server.ts` - MCP server factory (registers 4 tools)
- `auth.ts` - Better Auth instance with mcp, cimd, organization plugins
- `auth.cli.ts` - CLI auth utilities
- `well-known.ts` - OAuth metadata endpoints (RFC 8414/9728)
- `db.ts` - Database client factory
- `env.d.ts` - TypeScript environment types
- `cloudflare-test.d.ts` - Test environment types
- `vitest.d.ts` - Vitest types

### Tools (src/tools/)
- `list-company-members.ts` - Admin-only tool, lists org members (uses D1)
- `describe-schema.ts` - Read-only, returns schema for 5 normalized tables
- `answer-business-question.ts` - Read-only, 10 predefined questions
- `compare-designs.ts` - Read-only, compares flat vs normalized
- ❌ `list-orders.ts` - Not implemented yet
- ❌ `get-sales-summary.ts` - Not implemented yet
- ❌ `create-order.ts` - Not implemented yet

### Auth Pages (src/pages/)
- `auth-pages.ts` - HTML for login, signup, consent pages

### Test Helpers (src/test-helpers/)
- `auth.ts` - Test auth utilities

### Database (db/)
- `migrations/001_flat_sales.sql` - Staging table with 120 rows and anomalies
- `migrations/002_1nf.sql` - First normal form (splits multi-product rows)
- `migrations/003_2nf.sql` - Second normal form (separates customers)
- `migrations/004_3nf.sql` - Third normal form (separates categories)
- `anomaly_demos.sql` - SQL demonstrating update/insert/delete anomalies
- ❌ `migrations/005_connector_role.sql` - Not created yet
- ❌ `migrations/006_rls.sql` - Not created yet

### D1 Migrations (migrations/)
- `001_initial_schema.sql` - D1 auth tables (user, session, organization, member, oauth_client)

### Scripts (scripts/)
- `migrate.ts` - Runs Neon migrations from db/migrations/
- `seed.ts` - Seeds sample data
- `db-check.ts` - Verifies database state
- `run-anomalies.ts` - Demonstrates anomalies in staging.flat_sales

---

## 7. Auth Notes from Step 5 (Must Not Be Broken)

| Item | Status | Location |
|------|--------|----------|
| Better Auth endpoints are `/oauth2/*` (not `/oauth/*`) | ✅ OK | `src/auth.ts` line 46-72 (mcp plugin config) |
| jwks at `/api/auth/jwks` | ✅ OK | `src/well-known.ts` line 38 |
| issuer is BETTER_AUTH_URL + "/api/auth" | ✅ OK | `src/well-known.ts` line 32, `src/index.ts` line 149 |
| scopes list including "mcp" with clientRegistrationAllowedScopes | ✅ OK | `src/auth.ts` lines 67-71 |
| consent page posts JSON to `/api/auth/oauth2/consent` | ✅ OK | `src/pages/auth-pages.ts` (consent page form) |
| the page JS must not use backticks (it lives in a TS string) | ✅ OK | `src/pages/auth-pages.ts` uses single quotes |
| the `/mcp` handler falls back to user's first organization when token has no orgId | ✅ OK | `src/index.ts` lines 82-106 |
| localhost vs 127.0.0.1 must match BETTER_AUTH_URL | ✅ OK | Configured via env var |
| a new D1 is empty so sign-up and org creation happen again and org_id changes | ⚠️ Expected | New D1 for step-06 |

---

## 8. Database Design from Step 5

### Normalized Tables (3NF)

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : "ordered in"
    CATEGORIES ||--o{ PRODUCTS : contains

    CUSTOMERS {
        TEXT org_id PK
        TEXT customer_id PK
        TEXT name
        TEXT email
        TEXT city
    }

    CATEGORIES {
        TEXT org_id PK
        TEXT category_id PK
        TEXT name
    }

    PRODUCTS {
        TEXT org_id PK
        TEXT product_id PK
        TEXT category_id FK
        TEXT name
        NUMERIC price
    }

    ORDERS {
        TEXT org_id PK
        TEXT order_id PK
        TEXT customer_id FK
        DATE order_date
    }

    ORDER_ITEMS {
        TEXT org_id PK
        TEXT order_id PK,FK
        TEXT product_id PK,FK
        INTEGER quantity
        NUMERIC unit_price
    }
```

**Key design decisions:**
- `org_id` in every primary key (multi-tenancy)
- `unit_price` copied to `order_items` on purpose (historical pricing)
- Composite PKs include org_id to enforce isolation at schema level
- Foreign keys reference (org_id, id) pairs

### Staging Tables (Step 5, for learning normalization)

- `staging.flat_sales` - Denormalized table with 120 rows, intentional anomalies
- `staging.flat_sales_1nf` - After 1NF (atomic values, 125 rows)
- (2NF and 3NF are achieved in the main tables above)

### Existing Tools (Step 5)

1. **describe_schema** - Read-only, shows schema for 5 tables
2. **answer_business_question** - Read-only, 10 predefined queries
3. **compare_designs** - Read-only, flat vs normalized comparison
4. **list_company_members** - Admin-only, lists org members (D1)

---

## 9. Security and Tenancy Rules

| Rule | Status | Notes |
|------|--------|-------|
| orgId only from verified token, never from tool arguments | ✅ Enforced | `src/index.ts` extracts from JWT |
| Fallback to user's first org if token has no orgId | ✅ Implemented | `src/index.ts` lines 82-106 |
| Model never writes SQL | ✅ Enforced | Fixed queries only |
| Every query parameterized | ⚠️ Partial | Current tools parameterize org_id, but no RLS yet |
| RLS as second guard | ❌ Missing | No RLS policies yet |
| Secrets only in Wrangler secrets and .dev.vars | ✅ Enforced | .gitignore excludes .dev.vars |
| Never in git | ✅ Enforced | .gitignore, no connection strings in code |

---

## 10. Commands

**Manual commands (must run by hand):**
```cmd
REM Create D1 database (already done for step-06)
wrangler d1 create learn-mcp-step-06-auth

REM Apply D1 migrations (already done)
wrangler d1 migrations apply learn-mcp-step-06-auth

REM Copy .dev.vars.example to .dev.vars
copy .dev.vars.example .dev.vars

REM Copy .env.example to .env (for Hyperdrive local connection string)
copy .env.example .env

REM Generate BETTER_AUTH_SECRET
openssl rand -base64 32

REM Run migrations on step-06-dev, step-06, step-06-test (as owner via DATABASE_URL)
npm run migrate

REM Set connector password on each branch (connect as owner)
REM ALTER ROLE connector PASSWORD 'your-secure-password';

REM Create Hyperdrive config with caching disabled
wrangler hyperdrive create learn-mcp-step-06-hyperdrive --connection-string="postgres://connector:password@ep-xxx.us-east-2.aws.neon.tech/neondb" --caching-disabled

REM Update wrangler.toml with Hyperdrive ID from above
REM No DATABASE_URL secret needed - Hyperdrive binding provides connection string
```

**Package.json scripts (can run with npm):**
```cmd
npm install          REM Install dependencies
npm run dev          REM Local development (wrangler dev)
npm run deploy       REM Deploy to production
npm run typecheck    REM wrangler types && tsc
npm test             REM Run tests (Workers pool)
npm run test:db      REM Run database tests (Node)
npm run migrate      REM Run Neon migrations (tsx scripts/migrate.ts)
npm run seed         REM Seed sample data (tsx scripts/seed.ts)
npm run db:check     REM Verify database state (tsx scripts/db-check.ts)
npm run db:anomalies REM Demo anomalies (tsx scripts/run-anomalies.ts)
```

---

## 11. Current Status

| Item | Status | Notes |
|------|--------|-------|
| Copy complete | ✅ Done | Step 05 → Step 06, all files copied |
| No debug logging left | ✅ Done | Removed console.log("[DEBUG") lines from index.ts |
| Step-05 references fixed | ✅ Done | Fixed name in index.ts, auth.ts, test file |
| tsc clean | ⚠️ Unknown | Cannot run in Linux (platform mismatch); run on Windows: `npm run typecheck` |
| D1 created and migrated | ✅ Done | learn-mcp-step-06-auth (database_id in wrangler.toml) |
| step-06 Neon branches | ✅ Done | Branches exist: step-06, step-06-dev, step-06-test |
| Hyperdrive binding | ⚠️ Partial | [[hyperdrive]] in wrangler.toml, ID is placeholder |
| Connector role migration | ✅ Done | db/migrations/005_connector_role.sql created |
| rolbypassrls + privilege tests | ✅ Done | src/tests/db/connector-role.test.ts |
| vitest.db.config.ts | ✅ Done | Node-based DB tests config + setup file |
| test:db script | ✅ Done | package.json updated |
| list_orders | ✅ Done | src/tools/list-orders.ts with keyset pagination |
| get_sales_summary | ✅ Done | src/tools/get-sales-summary.ts |
| create_order | ✅ Done | src/tools/create-order.ts with transaction, advisory lock, validation |
| forTenant helper | ✅ Done | src/helpers/tenant.ts created |
| Tools registered in server.ts | ✅ Done | All 7 tools use Hyperdrive connectionString |
| RLS migration | ✅ Done | db/migrations/006_rls.sql: ENABLE + FORCE RLS on 7 tables, all org_id TEXT verified |
| FORCE RLS policies | ✅ Done | All 7 tables have FOR ALL policies with USING + WITH CHECK |
| Old tools use forTenant | ✅ Done | describe_schema, answer_business_question, compare_designs updated |
| seed.ts sets tenant | ✅ Done | Calls set_config with bound parameter in transaction |
| Identical "not found" errors | ✅ Done | All 3 occurrences in create-order.ts say "customer or product not found" |
| Data matrix test | ✅ Done | src/tests/db/data-matrix.test.ts with 2 planted bugs (Prompt 6 Part B) |
| Planted-bug checks | ✅ Done | Bug 1 (WITH CHECK true), Bug 2 (no set_config) in data-matrix.test.ts |
| Query check | ✅ Done | src/tests/db/query-check.test.ts with Bug 3 (no org_id filter) |
| NOTES.md | ✅ Done | Bug comparison table, FORCE caveat, lesson 19.10 gaps (6 of 7 closed) |
| .dev.vars.example | ✅ Done | Updated with TEST_CONNECTOR_URL and Hyperdrive local var |
| No committed secrets | ✅ Done | .dev.vars in .gitignore |
| Deployment | ❌ Missing | Not deployed |
| Claude test | ❌ Missing | Not tested |
| ChatGPT test | ❌ Missing | Not tested |
| Screenshots | ❌ Missing | No claude.png or chatgpt.png |

**Summary:** 25 items Done, 4 items Missing, 2 items Partial/Unknown

**Prompt 6 Status:** ✅ **Part A and Part B Complete**
- Part A: Migration 006, old tools updated to forTenant, seed.ts sets tenant, identical errors verified
- Part B: Data matrix test (7 RLS tables × 4 checks + tool isolation + 2 planted bugs), query check test (Bug 3), NOTES.md security sections

---

## 12. Known Issues

| Issue | File | Line | Description |
|-------|------|------|-------------|
| ⚠️ RBAC tests fail | Unknown | Unknown | "No JWKS signing key found" (inherited from Step 4, not caused by Step 6, not blocking) |

**RLS Bypass Behavior:**
- Checked with pg_roles on step-06-dev: neondb_owner has rolbypassrls = true, rolsuper = false; connector has rolbypassrls = false
- Even with `FORCE ROW LEVEL SECURITY`, the owner sees all rows
- This is by design: owner role runs migrations and seed scripts across all orgs
- RLS is proven with the connector role only
- Scripts that connect as DATABASE_URL (owner): migrate.ts, seed.ts (seed.ts now sets app.tenant_id for consistency)
- Tools that connect as HYPERDRIVE (connector): all MCP tools - RLS applies

**Verification status:**
- Reviewed wrangler.toml: D1 configured, Hyperdrive binding added (ID placeholder) ✅
- Reviewed package.json: Dependencies correct, test:db script added ✅
- Reviewed src/index.ts: orgId fallback logic intact (lines 82-106) ✅
- Reviewed src/server.ts: All 7 tools registered ✅
- Reviewed db/migrations/: 6 migrations now (001-006), RLS in 006 ✅
- Created forTenant helper, connector role test, RLS migration ✅
- Updated old tools to use forTenant: describe_schema, answer_business_question, compare_designs ✅

---

## 13. Rules for Claude Working in This Project

1. **Read this file first** before making any changes
2. **Keep prompts and replies short** - Faraz's token budget is small
3. **Explain each SQL statement in simple words** - no jargon without explanation
4. **Ask me to predict results before running** - helps me learn
5. **Never commit or push** - I review in GitHub Desktop and push myself
6. **Never print secrets** - no .dev.vars contents, no connection strings
7. **Ask before fixing anything** - even if it looks wrong
8. **No guessing** - show evidence from files or node_modules; if unsure, say "Unknown" and name the file that would tell
9. **Do not claim something is fixed until I confirm commands pass**
10. **Update Sections 11 and 12 of this file after each change**

---

## 14. Next Step

**Step 07: Multi-Tenant MCP Servers and Databases**

What builds on this:
- Step 7 adds the tenant module that centralizes org resolution
- Step 7 adds shared vs dedicated database routing (enterprise tier gets own Neon DB)
- Step 7 makes all tools use the tenant-scoped helpers
- The forTenant helper, RLS policies, and data matrix test from Step 6 become the foundation for Step 7's multi-tenancy architecture

---

## 15. How to Keep This File Updated

**After each change:**
1. Update Section 11 (Current Status) - mark items Done/Missing/Error
2. Update Section 12 (Known Issues) - add new issues found, remove fixed ones
3. If a file location changes, update Section 6 (File Map)
4. If new npm scripts added, update Section 10 (Commands)

**When major features are added:**
- Update Section 2 (What Step 06 Adds) - mark ✅ Done
- Update Section 3 (Architecture) if design changes
- Update Section 9 (Security Rules) if new rules enforced

---

## Verification: orgId Fallback Logic After Debug Cleanup

**Status:** ✅ **CONFIRMED - Fallback logic intact**

**Location:** `src/index.ts` lines 82-106

**What it does:**
1. Checks if `orgId` is present in JWT claims (`accessTokenClaims.organization_id`)
2. If missing, queries D1: `SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1`
3. If user has no organization memberships, returns 403 error
4. Otherwise, uses the first organization's ID as the fallback `orgId`

**Code snippet (verified):**
```typescript
if (!orgId) {
  // Fallback: get user's first organization membership
  const firstMembership = await env.AUTH_DB
    .prepare("SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1")
    .bind(userId)
    .first<{ organizationId: string; role: string }>();

  if (!firstMembership) {
    return new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: {
          code: -32600,
          message: "User has no organization. Please create or join an organization first.",
        },
        id: null,
      }),
      {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  orgId = firstMembership.organizationId;
}
```

This logic was preserved when debug logging was removed.

---

## Summary

**Items Done:** 7
- Copy complete
- Debug logging removed
- D1 created and migrated
- .dev.vars.example exists
- No committed secrets
- orgId fallback logic intact
- Auth configuration verified

**Items Missing:** 20
- Neon branches (step-06, step-06-dev, step-06-test)
- Hyperdrive binding
- Connector role migration + test
- 3 new tools (list_orders, get_sales_summary, create_order)
- forTenant helper
- RLS migration (ENABLE + FORCE + policies)
- Data matrix test + planted bugs + query check
- Deployment
- Testing in Claude and ChatGPT
- Screenshots
- Complete NOTES.md

**Problems Found:** 2
1. RBAC tests fail with "No JWKS signing key found" (inherited, not blocking)
2. Root endpoint name shows "learn-mcp-step-05" instead of "step-06"
