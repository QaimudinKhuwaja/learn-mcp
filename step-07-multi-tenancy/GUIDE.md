# GUIDE.md - Step 07: Multi-Tenancy

## Quick Summary (Hinglish)

Step 07 abhi fresh copy hai Step 06 ka. Step 06 ki production features sab ready hain (Hyperdrive, RLS, forTenant), lekin multi-tier routing missing hai. Step 07 mein HYPERDRIVE_SHARED aur HYPERDRIVE_ENTERPRISE dono bindings configure karni hain. Deadline: 15 Dec 2026.

---

## 1. Project Overview

**What this is:**
This is Step 07 of the Panaversity FDE (Full-Stack Development Engineer) bootcamp called "learn-mcp" (learning Model Context Protocol). This bootcamp teaches how to build remote MCP servers on Cloudflare Workers.

**Stockroom's ask:**
Stockroom is launching an enterprise tier. Enterprise customers get their own dedicated Neon database for guaranteed isolation and performance, while standard customers share one. Route each request to the right database based on the organization's tier.

**Goal:**
Add multi-tier database routing to the Step 06 production server: organizations on the shared tier use HYPERDRIVE_SHARED, organizations on the enterprise tier use HYPERDRIVE_ENTERPRISE (pointing to a separate Neon project), and the routing decision happens transparently based on tier metadata.

**Final deliverable:**
A deployed MCP server at learn-mcp-step-07 with:
- Two Hyperdrive bindings: HYPERDRIVE_SHARED and HYPERDRIVE_ENTERPRISE
- Tier routing logic that selects the correct Hyperdrive based on org metadata
- Separate Neon projects: one for shared tier, one for enterprise tier
- Enterprise Neon project has same schema (via migrations) and connector role
- Tests proving data isolation between tiers
- All Step 06 features intact (RLS, forTenant, pagination, write tools)
- Tests and deployment working in Claude and ChatGPT

**Deadline:** 15 Dec 2026

---

## 2. What Step 07 Adds on Top of Step 06

**Current state:** Step 07 is a fresh copy of Step 06 with updated step numbers. The features below describe what MUST be added:

1. **Copy Step 6:** ✅ Done - code copied, step numbers changed (06 → 07), wrangler.toml updated with two Hyperdrive bindings
2. **Plan:** ❌ Missing - need to plan tier routing implementation
3. **Enterprise Neon project setup:**
   - ❌ Create new Neon project for enterprise tier
   - ❌ Run all 6 migrations (001-006) on enterprise project
   - ❌ Create connector role and set password on enterprise project
   - ❌ Create HYPERDRIVE_ENTERPRISE pointing to enterprise project
4. **Tier routing:**
   - ❌ Add tier field to organization metadata (or separate tier mapping)
   - ❌ Update forTenant or create new routing helper that selects HYPERDRIVE_SHARED vs HYPERDRIVE_ENTERPRISE
   - ❌ Update all tools to use the routing helper
5. **Testing:**
   - ❌ Create test/tenancy/ tests proving tier isolation
   - ❌ Verify shared-tier org cannot access enterprise-tier org's data
   - ❌ Verify enterprise-tier org cannot access shared-tier org's data
6. **Deploy and test:**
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
Cloudflare Worker (learn-mcp-step-07)
at /mcp endpoint
      |
      | OAuth token verification
      v
Better Auth
      |
      | Extract org_id, user_id, role, tier
      v
MCP Server (stateless)
      |
      +---> D1 Database (AUTH_DB)
      |     - Auth tables: user, session, organization, member
      |     - Organization metadata includes tier
      |
      +---> Tier Routing Decision
            |
            +---> HYPERDRIVE_SHARED ---> Neon Project: learn-mcp-shared
            |                           - For standard tier orgs
            |                           - Shared infrastructure
            |
            +---> HYPERDRIVE_ENTERPRISE ---> Neon Project: learn-mcp-enterprise
                                           - For enterprise tier orgs
                                           - Dedicated infrastructure
                                           - Same schema, separate data
```

**Key points:**
1. Two separate Neon projects, each with same schema
2. Routing happens per-request based on organization tier
3. Both databases have RLS policies and forTenant pattern
4. Enterprise tier gets dedicated resources, shared tier pools

---

## 4. Environments

**Neon Projects:**
- `learn-mcp-shared`: Shared-tier database (branches: step-07-shared, step-07-shared-dev, step-07-shared-test)
- `learn-mcp-enterprise`: Enterprise-tier database (branches: step-07-enterprise, step-07-enterprise-dev, step-07-enterprise-test)

**Environment variable mapping:**
- `.dev.vars` (git-ignored):
  - `DATABASE_URL`: Points to step-07-shared-dev (owner role, for migrations/seed)
  - `DATABASE_URL_ENTERPRISE`: Points to step-07-enterprise-dev (owner role, for enterprise migrations/seed)
  - `TEST_DATABASE_URL`: Points to step-07-shared-test (owner role)
  - `TEST_CONNECTOR_URL`: Points to step-07-shared-test (connector role)
- `.env` (git-ignored):
  - `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_SHARED`: Points to step-07-shared-dev (connector role)
  - `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_ENTERPRISE`: Points to step-07-enterprise-dev (connector role)
- Production (Wrangler bindings):
  - HYPERDRIVE_SHARED: Points to step-07-shared branch (connector role)
  - HYPERDRIVE_ENTERPRISE: Points to step-07-enterprise branch (connector role)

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
| Neon | - | Postgres for business data (2 projects) |
| Hyperdrive | - | Connection pooling (2 bindings) |

**Compatibility date:** 2026-12-06

---

## 6. File Map

### Configuration
- `wrangler.toml` - Worker config: D1 binding (AUTH_DB), two Hyperdrive bindings (HYPERDRIVE_SHARED, HYPERDRIVE_ENTERPRISE)
- `package.json` - Dependencies and npm scripts
- `tsconfig.json` - TypeScript config
- `vitest.config.ts` - Vitest config with Cloudflare plugin
- `vitest.db.config.ts` - Database tests config (includes test/tenancy/)
- `vitest.global-setup.ts` - Test setup
- `.dev.vars.example` - Template for local secrets
- `.dev.vars` - Actual secrets (git-ignored)
- `.gitignore` - Excludes secrets and build artifacts
- `CLAUDE.md` - Points to this GUIDE.md
- `README.md` - Bootcamp instructions (do not modify)
- `NOTES.md` - Your submission notes

### Source (src/)
- `index.ts` - Worker entry point, auth flow, route multiplexer
- `server.ts` - MCP server factory (registers 7 tools)
- `auth.ts` - Better Auth instance
- `auth.cli.ts` - CLI auth utilities
- `well-known.ts` - OAuth metadata endpoints
- `db.ts` - Database client factory
- `env.d.ts` - TypeScript environment types (Env interface with two Hyperdrive bindings)

### Tools (src/tools/) - All from Step 06
- `list-company-members.ts` - Admin-only, lists org members (D1)
- `describe-schema.ts` - Read-only, returns schema
- `answer-business-question.ts` - Read-only, 10 questions
- `compare-designs.ts` - Read-only, flat vs normalized
- `list-orders.ts` - Paginated orders list
- `get-sales-summary.ts` - Totals by month/product/customer
- `create-order.ts` - Transactional write tool

### Helpers (src/helpers/)
- `tenant.ts` - forTenant helper from Step 06

### Auth Pages (src/pages/)
- `auth-pages.ts` - HTML for login, signup, consent

### Test Helpers (src/test-helpers/)
- `auth.ts` - Test auth utilities

### Tests (src/tests/db/)
- `connector-role.test.ts` - Verifies NOBYPASSRLS
- `data-matrix.test.ts` - Cross-tenant isolation tests
- `query-check.test.ts` - Checks for missing org_id filters

### Tests (test/tenancy/) - New for Step 07
- ❌ Tier routing tests
- ❌ Cross-tier isolation tests

### Database (db/)
- `migrations/001_flat_sales.sql` through `006_rls.sql` - All from Step 06
- `anomaly_demos.sql` - Anomaly demonstrations

### D1 Migrations (migrations/)
- `001_initial_schema.sql` - D1 auth tables

### Scripts (scripts/)
- `migrate.ts` - Runs Neon migrations
- `seed.ts` - Seeds sample data
- `db-check.ts` - Verifies database state
- `run-anomalies.ts` - Demonstrates anomalies

---

## 7. Step 06 Features (Must Not Be Broken)

| Feature | Status | Notes |
|---------|--------|-------|
| Hyperdrive connection pooling | ✅ Inherited | Now need two bindings |
| RLS on all business tables | ✅ Inherited | Must apply to both databases |
| forTenant helper | ✅ Inherited | May need update for tier routing |
| Connector role with NOBYPASSRLS | ✅ Inherited | Must create on enterprise DB too |
| list_orders pagination | ✅ Inherited | Should work on both tiers |
| get_sales_summary | ✅ Inherited | Should work on both tiers |
| create_order transactions | ✅ Inherited | Should work on both tiers |
| Data matrix test | ✅ Inherited | Proves RLS works within each tier |
| Query check test | ✅ Inherited | Checks for org_id filters |
| Auth fallback to first org | ✅ Inherited | src/index.ts lines 82-106 |

---

## 8. Security and Tenancy Rules

| Rule | Status | Notes |
|------|--------|-------|
| orgId only from verified token | ✅ Enforced | From Step 06 |
| Fallback to user's first org | ✅ Enforced | From Step 06 |
| Model never writes SQL | ✅ Enforced | Fixed queries only |
| Every query parameterized | ✅ Enforced | With org_id |
| RLS as second guard | ✅ Enforced | On both databases |
| Tier routing transparent to tools | ❌ Missing | Tools shouldn't know about tiers |
| Enterprise data never on shared DB | ❌ Missing | Must enforce in routing |
| Secrets only in .dev.vars | ✅ Enforced | .gitignore |

---

## 9. Commands

**Package.json scripts:**
```cmd
npm install          REM Install dependencies
npm run dev          REM Local development (wrangler dev)
npm run deploy       REM Deploy to production
npm run typecheck    REM wrangler types && tsc
npm test             REM Run tests (Workers pool)
npm run test:db      REM Run database tests (Node) - includes test/tenancy/
npm run migrate      REM Run Neon migrations
npm run seed         REM Seed sample data
npm run db:check     REM Verify database state
```

**Manual setup (Windows):**
```cmd
REM Create D1 database
npx wrangler d1 create learn-mcp-step-07-auth

REM Apply D1 migrations
npx wrangler d1 migrations apply learn-mcp-step-07-auth

REM Create Hyperdrive for shared tier
npx wrangler hyperdrive create learn-mcp-step-07-shared --connection-string="postgres://connector:password@ep-xxx.us-east-2.aws.neon.tech/neondb" --caching-disabled

REM Create Hyperdrive for enterprise tier
npx wrangler hyperdrive create learn-mcp-step-07-enterprise --connection-string="postgres://connector:password@ep-yyy.us-east-2.aws.neon.tech/neondb" --caching-disabled

REM Update wrangler.toml with both Hyperdrive IDs

REM Run migrations on both databases
npm run migrate
```

---

## 10. Test Configuration

**Which config runs what:**

- `vitest.config.ts`: Runs `src/**/*.test.ts` with Cloudflare Workers environment
  - Command: `npm test`
  - Environment: Workers runtime (miniflare)
  - Includes: src/index.test.ts, src/fetch-client-metadata.test.ts
  - Excludes: src/tests/db/**, src/tests/tenant/**, test/tenancy/** (run in Node via vitest.db.config.ts)

- `vitest.db.config.ts`: Runs database tests with Node environment
  - Command: `npm run test:db`
  - Environment: Node.js (direct Postgres access)
  - Includes: `src/tests/db/**/*.test.ts`, `src/tests/tenant/**/*.test.ts`, AND `test/tenancy/**/*.test.ts`
  - Setup: vitest.db.setup.ts loads .dev.vars for TEST_DATABASE_URL

---

## 11. Current Status

| Item | Status | Notes |
|------|--------|-------|
| Copy complete | ✅ Done | Step 06 → Step 07, files copied |
| Step-06 references fixed | ✅ Done | Renamed to step-07 everywhere |
| wrangler.toml updated | ✅ Done | Two Hyperdrive bindings + KV namespace |
| env.d.ts updated | ✅ Done | HYPERDRIVE_SHARED, HYPERDRIVE_ENTERPRISE, SETTINGS_CACHE |
| test/tenancy/ created | ✅ Done | Directory exists with README placeholder |
| vitest.db.config.ts updated | ✅ Done | Includes test/tenancy/**/*.test.ts |
| GUIDE.md | ✅ Done | This file |
| NOTES.md | ✅ Done | Fresh with placeholder URL |
| CLAUDE.md | ✅ Done | Points to GUIDE.md |
| **Prompt 3: Tenant Module** | ✅ Done | |
| Tenant module | ✅ Done | src/tenant/ with context resolution and helpers |
| Per-request membership check | ✅ Done | resolveTenant checks D1 on every request |
| Tenant context passed to tools | ✅ Done | All 12 tools use TenantContext |
| Helper functions | ✅ Done | tenantKey, tenantObjectName with injection protection |
| Unit tests | ✅ Done | src/tests/tenant/context.test.ts, helpers.test.ts |
| No org_id/user_id in tools | ✅ Verified | All 12 tool inputSchemas checked - none accept these params |
| **Prompt 4: Tier Routing** | ✅ Done | |
| Migration 007_tenants.sql | ✅ Done | Tenants table in Neon, SELECT grant to connector |
| src/tenant/router.ts | ✅ Done | getConnectionString() and getConnectionStringForTenant() |
| resolveTenant tier lookup | ✅ Done | Reads from Postgres tenants table, defaults to 'shared' |
| forTenant helper updated | ✅ Done | Calls router automatically, tools tier-agnostic |
| All 6 Neon tools updated | ✅ Done | Now receive Env, call forTenant(env, ctx, fn) |
| server.ts updated | ✅ Done | Passes env to tools instead of connectionString |
| scripts/migrate.ts enhanced | ✅ Done | Runs on both DATABASE_URL and ENTERPRISE_DATABASE_URL |
| .dev.vars.example updated | ✅ Done | Added ENTERPRISE_DATABASE_URL |
| Router tests | ✅ Done | src/tests/tenant/router.test.ts |
| **Prompt 5: Company Tools** | ✅ Done | |
| KV namespace in wrangler.toml | ✅ Done | SETTINGS_CACHE binding added |
| Migration 008_company_settings.sql | ✅ Done | Settings table with RLS, connector SELECT/INSERT/UPDATE only |
| list_my_companies tool | ✅ Done | Lists user's organizations from D1 |
| get_company_settings tool | ✅ Done | KV cache (5 min TTL) + Postgres fallback |
| update_company_settings tool | ✅ Done | Admin/owner only, validated input, cache invalidation |
| invite_member tool | ✅ Done | Admin/owner only, writes D1 invitation table |
| remove_member tool | ✅ Done | Admin/owner only, last-owner protection, self-removal blocked |
| All 5 tools registered | ✅ Done | In src/server.ts (12 tools total now) |
| Company tools tests | ✅ Done | src/tests/tenant/company-tools.test.ts |
| **Prompt 7: Cross-Tenant Isolation** | ✅ Done | |
| Migration 009_grant_sequences.sql | ✅ Done | GRANT USAGE on 3 sequences to connector |
| Cross-tenant test suite | ✅ Done | src/tests/tenancy/cross-tenant.test.ts (17 tests, all passing) |
| Test infrastructure | ✅ Done | Owner connections with set_config, FK order cleanup, fail-loud on error |
| Owner removal rule | ✅ Done | Admin cannot remove owner (src/tools/remove-member.ts:93-102) |
| Company tools async/await | ✅ Done | Rewritten to surface assertion failures properly |
| vitest.db.config.ts sequential | ✅ Done | fileParallelism: false (data-matrix and cross-tenant share DBs) |
| TENANCY.md documentation | ✅ Done | Test results (41 tests PASS), invitation limits, tier lookup, owner removal |
| NOTES.md | ✅ Done | Isolation tiers, "which check catches which bug" table |
| .gitignore | ✅ Done | add-org.sql, *.sql excluded |
| Test verification | ✅ Done | Windows: 101 tests pass (cross-tenant 17, data-matrix 24, company-tools 15, etc.) |
| **Deploy and Production Testing** | ✅ Done | |
| D1 created | ✅ Done | learn-mcp-step-07-auth created and migrated |
| Enterprise Neon project | ✅ Done | learn-mcp-enterprise project with step-07 branch |
| Migrations on enterprise DB | ✅ Done | 9 migrations (001-009) run on enterprise |
| Connector role on enterprise | ✅ Done | Connector role with NOBYPASSRLS on enterprise |
| HYPERDRIVE_SHARED created | ✅ Done | Points to step-07 shared branch (connector role) |
| HYPERDRIVE_ENTERPRISE created | ✅ Done | Points to learn-mcp-enterprise project (connector role) |
| Deployment | ✅ Done | https://learn-mcp-step-07.qaimudin-khuwaja.workers.dev/mcp |
| Claude test | ✅ Done | User A (shared tier) sees only own orders, cross-tenant refused |
| ChatGPT test | ✅ Done | User B (enterprise tier) sees only own orders, cross-tenant refused |
| Screenshots | ✅ Done | claude.png, chatgpt.png |
| **Optional/Skipped Features** | ⏭️ Skipped | |
| SSO (SAML/OIDC) | ⏭️ Skipped | OAuth only (Google/GitHub); enterprise SSO not implemented |
| Invite-by-email flow (live) | ⏭️ Skipped | Server sends no email; sign-up leaves emailVerified=0, accept-invitation returns 403 until verified |

**Summary:** Prompts 3-7 complete (code + tests + deploy). Multi-tier routing verified in production with two real users.

---

## 12. Known Issues

| Issue | File | Description |
|-------|------|-------------|
| lookupTier connection leak | src/tenant/context.ts:40-56 | client.end() not in finally block; query error leaves connection open |
| SSO not implemented | - | Enterprise customers may require SAML/OIDC; current OAuth supports Google/GitHub only |
| Email verification flow not tested live | - | Server sends no email; emailVerified=0 blocks invitation acceptance (403) |
| Enterprise Neon project | ❌ Missing | Not created yet |
| Migrations on enterprise DB | ❌ Missing | 6 migrations not run |
| Connector role on enterprise | ❌ Missing | Not created yet |
| HYPERDRIVE_SHARED created | ❌ Missing | Not created yet |
| HYPERDRIVE_ENTERPRISE created | ❌ Missing | Not created yet |
| Deployment | ❌ Missing | Not deployed |
| Claude test | ❌ Missing | Not tested |
| ChatGPT test | ❌ Missing | Not tested |

**Summary:** Prompts 3, 4, and 5 complete (code). Manual cloud resource setup and deployment remain.

---

## 12. Known Issues

| Issue | File | Description |
|-------|------|-------------|
| None | - | Prompts 3-5 complete, no known issues |

**Prompt 5 Notes:**
- 5 new company management tools added (12 tools total)
- Settings cached in KV with 5-minute TTL, invalidated after update
- Invitation acceptance handled by Better Auth's existing endpoint
- Member removal: last owner protected, self-removal blocked, immediate access loss
- D1 writes documented: invitation table (invite_member), member table DELETE (remove_member)
- All tools maintain "no org_id/user_id input" security constraint

---

## 13. Rules for Claude Working in This Project

1. **Read this file first** before making any changes
2. **Keep prompts and replies short** - token budget matters
3. **Explain each change in simple words** - no jargon without explanation
4. **Never commit or push** - user reviews in GitHub Desktop
5. **Never print secrets** - no .dev.vars contents, no connection strings
6. **Ask before fixing anything** - even if it looks wrong
7. **No guessing** - show evidence from files
8. **Update Sections 11 and 12 of this file after each change**

---

## 14. Previous Step

**Step 06: Production Data Tools on Neon** - ✅ COMPLETE

What Step 06 delivered:
- Hyperdrive connection pooling with query caching disabled
- Neon branches per environment (step-06, step-06-dev, step-06-test)
- Least-privilege connector role (NOBYPASSRLS) created in migration
- forTenant helper that sets app.tenant_id per transaction
- Row-level security on all 7 business tables (ENABLE + FORCE RLS)
- list_orders tool with keyset pagination
- get_sales_summary tool with grouping
- create_order tool with validation and transactions
- Data matrix test with 2 planted bugs
- Query check test for missing org_id filters
- Deployed and tested in Claude and ChatGPT

Step 07 builds on this foundation by adding multi-tier routing.

---

## 15. How to Keep This File Updated

**After each change:**
1. Update Section 11 (Current Status) - mark items Done/Missing/Error
2. Update Section 12 (Known Issues) - add new issues found, remove fixed ones
3. If a file location changes, update Section 6 (File Map)
4. If new npm scripts added, update Section 9 (Commands)

**When major features are added:**
- Update Section 2 (What Step 07 Adds) - mark ✅ Done
- Update Section 3 (Architecture) if design changes
- Update Section 8 (Security Rules) if new rules enforced
