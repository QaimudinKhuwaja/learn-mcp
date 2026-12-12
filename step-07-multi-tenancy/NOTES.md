Live /mcp URL: https://learn-mcp-step-07.qaimudin-khuwaja.workers.dev/mcp

# Step 07: Multi-Tenancy


**Practice:** 1 D, 2 B, 3 A, 4 C, 5 B, 6 D, 7 C, 8 A, 9 B, 10 C, 11 A, 12 B, 13 D, 14 A, 15 D

## Isolation Tiers

**Shared Tier (default):**
- Uses HYPERDRIVE_SHARED binding → shared Neon database (learn-mcp-shared project)
- Row-level security (RLS) enforces org_id isolation within shared tables
- All companies share same connection pool, same tables, same catalog
- Lower cost, easy migrations (one schema for all)
- Risk: One WHERE bug or RLS bypass exposes all tenants in shared database

**Enterprise Tier:**
- Uses HYPERDRIVE_ENTERPRISE binding → dedicated Neon database (learn-mcp-enterprise project)
- Separate database project with same schema (migrations 001-009 run on both)
- Complete database-level isolation: no shared catalog, no shared connections
- Higher cost, justified by enterprise pricing and compliance requirements
- Benefit: One tenant's workload cannot affect others, physical data separation

**Routing Decision:**
Transparent to tools. The router (src/tenant/router.ts) queries `SELECT tier FROM public.tenants WHERE org_id = $1` on shared database, then returns HYPERDRIVE_SHARED or HYPERDRIVE_ENTERPRISE connection string. Tools call forTenant() with the returned string, unaware of which database they're using.

---

## Which Check Catches Which Bug

| Bug Type | Caught By | Location | Why It Matters |
|----------|-----------|----------|----------------|
| **Missing org_id filter in business query** | Query Check | src/tests/db/query-check.test.ts | Scans all tool source files for `client.query(` calls without `org_id` or `$1` parameter. Catches WHERE clause mistakes before they reach production. |
| **RLS policy allows wrong org_id** | Data Matrix | src/tests/db/data-matrix.test.ts | Creates 3 companies with overlapping data (customers with same email, products with same name). Verifies connector role + RLS returns ONLY own org's rows. Catches RLS policy bugs. |
| **Connector role has BYPASSRLS** | Connector Role Test | src/tests/db/connector-role.test.ts | Queries pg_roles.rolbypassrls and pg_policies to verify connector has NOBYPASSRLS and all 7 tables have FORCE ROW LEVEL SECURITY. Catches privilege escalation. |
| **Tool accepts org_id input from model** | Cross-Tenant InputSchema Scan | src/tests/tenancy/cross-tenant.test.ts | Scans all 12 tool inputSchemas for org_id/user_id parameters. If found, model or prompt injection could steer request to another tenant. |
| **Guessed ID leaks cross-tenant data** | Cross-Tenant Guessed ID Tests | src/tests/tenancy/cross-tenant.test.ts | Company A queries for Company B's known customer_id/order_id/product_id using connector role. RLS must return 0 rows. Catches ID enumeration. |
| **KV key collision** | Cross-Tenant KV Tests | src/tests/tenancy/cross-tenant.test.ts | Verifies tenantKey() builds unique keys per org, rejects colon injection. Company A cannot read Company B's cached settings. |
| **WHERE removed in production code** | Cross-Tenant WHERE Removed Tests | src/tests/tenancy/cross-tenant.test.ts | SELECT without WHERE org_id filter must still return 0 rows due to RLS (app.tenant_id set via forTenant). Verifies RLS is second guard. |
| **Router sends wrong database** | Cross-Tenant Marker Row Test | src/tests/tenancy/cross-tenant.test.ts | Each company has marker customer with database name in city field. Query proves Company A hit shared DB, Company B hit enterprise DB. |
| **Removed member still has access** | Cross-Tenant D1 Membership Tests | src/tests/tenancy/cross-tenant.test.ts | resolveTenant queries D1 member table on every request. Removed member or demoted admin gets Forbidden on next call. |
| **Admin can remove owner** | Company Tools Tests | src/tests/tenant/company-tools.test.ts | Fake D1 returns owner target, admin caller. Tool must refuse with "only owners can remove other owners". No DELETE executed. |

**Key Insight:** Each test suite targets a different attack vector. Query check is static analysis (source code scan). Data matrix is RLS correctness (does policy work?). Connector role test is privilege verification (does connector lack BYPASSRLS?). Cross-tenant suite is runtime isolation (can A reach B's data?). Together they form defense in depth.

---

**Practice:**
1 D, 2 B, 3 A, 4 C, 5 B, 6 D, 7 C, 8 A, 9 B, 10 C, 11 A, 12 B, 13 D, 14 A, 15 D
---


## Reflection

**What I learned:**
One server can serve many companies safely if the company comes only from the verified token and never from tool input. I learned to isolate data in two tiers: shared tables with row-level security for most companies, and a separate Neon project (with its own Hyperdrive) for an enterprise company. A tenant router picks the right database so tools don't know the tier. I also learned that RLS is only proven with a role that has no BYPASSRLS (the connector, not the owner), that every KV key needs the company in it, that a removed member must lose access on the next call because membership is re-checked in the database, and that a failed tier lookup must refuse the request instead of falling back to shared.

**What was hard and how I got past it:**
Most problems were setup and test problems, not the design. My TEST_CONNECTOR_URL pointed at neondb_owner, so RLS looked broken until I checked the user. Connector passwords and strings pointed at the wrong Neon branches. The Neon branch limit forced me to create a separate project for the enterprise tier. Claude's edits were often incomplete (old forTenant calls left in tests, a broken index.ts, missing sequence grants), so I stopped trusting its summaries and used my own Windows tsc and test output as proof. Cleanup of test data with the wrong role (the connector has no DELETE) kept skipping tests; I fixed it by using the owner for fixtures. I also found a real gap: an admin could remove an owner, which I closed with a role check and tests. I got through it by reading exact error lines, finding the root cause, and fixing one thing at a time.

**What I will learn next on my own:**
Per-company single sign-on with Better Auth's SSO plugin (I skipped the optional part), an email flow for invitations, and automated checks in CI so the cross-tenant tests run on every push. I also want to understand Neon and Hyperdrive limits and monitoring better.
