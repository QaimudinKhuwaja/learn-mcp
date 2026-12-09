https://learn-mcp-step-06.qaimudin-khuwaja.workers.dev/mcp
# Step 06: Neon Production

**Practice:** 1 B, 2 C, 3 A, 4 D, 5 B, 6 A, 7 D, 8 C, 9 C, 10 B, 11 A, 12 D, 13 D, 14 B, 15 C


---

## Notes

### Local Development Setup

Two git-ignored files needed:
- `.dev.vars` - Better Auth secrets, DATABASE_URL (owner role for migrations), TEST_DATABASE_URL, TEST_CONNECTOR_URL
- `.env` - Hyperdrive local connection string (CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE)

Both files have .example templates in the repo.
### Local Development Setup

**Two config files (both git-ignored):**
1. `.dev.vars` - Better Auth secrets, DATABASE_URL (owner role), TEST_DATABASE_URL, TEST_CONNECTOR_URL
2. `.env` - Hyperdrive local connection string (read by wrangler dev): `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`

**Setup:**
```cmd
copy .dev.vars.example .dev.vars
copy .env.example .env
REM Fill in actual connection strings
```

---

## Security: Which Check Catches Which Bug

Three types of security checks protect against different classes of bugs:

| Bug | Data Matrix | Query Check | rolbypassrls Test |
|-----|-------------|-------------|-------------------|
| **Bug 1: WITH CHECK (true)** - Policy allows cross-tenant writes | ✅ Catches | ❌ Misses (has org_id) | ❌ Misses |
| **Bug 2: Query without set_config** - Reads without tenant context | ✅ Catches (fails closed) | ❌ Misses (has org_id) | ❌ Misses |
| **Bug 3: Query without org_id filter** - Relies only on RLS | ❌ Misses (RLS protects) | ✅ Catches | ❌ Misses |

**Simple explanation:**
- **Data matrix** (data-matrix.test.ts): Runs real queries as the connector role with test companies A and B. Proves RLS policies block cross-tenant access. Catches bugs in RLS policies or missing tenant context, but NOT missing org_id filters (because RLS still protects).
- **Query check** (query-check.test.ts): Scans tool code for queries that touch business tables without org_id filters. Catches code that relies only on RLS (defense in depth). Does NOT catch RLS policy bugs or missing tenant context.
- **rolbypassrls test** (connector-role.test.ts): Verifies the connector role has rolbypassrls = false. Proves RLS policies will apply to the connector. Does NOT catch specific bugs in policies or code.

**Why we need all three:**
- RLS alone (without org_id filters) works, but if RLS is ever disabled or bypassed, data leaks.
- org_id filters alone (without RLS) work, but a single forgotten filter leaks data.
- Both together provide defense in depth: even if one fails, the other protects.

---

## FORCE ROW LEVEL SECURITY Caveat

**What FORCE means:**
- `FORCE ROW LEVEL SECURITY` applies RLS policies even to the table owner.
- However, FORCE only protects if the owner has `rolbypassrls = false`.

**In this step:**
- Checked with `SELECT rolname, rolbypassrls, rolsuper FROM pg_roles` on step-06-dev:
  - `neondb_owner`: rolbypassrls = **true**, rolsuper = false
  - `connector`: rolbypassrls = **false**, rolsuper = false
- Even with FORCE, neondb_owner bypasses RLS and sees all rows.
- RLS is proven with the **connector role only**.

**Why this is by design:**
- The owner role runs migrations and seed scripts across all companies.
- The connector role runs MCP tools and enforces tenant isolation.

---

## Lesson 19.10: Seven Security Gaps

This step addresses the 7 production security gaps from lesson 19.10:

| Gap | Status | Implementation |
|-----|--------|----------------|
| **1. Least-privilege connector role** | ✅ **CLOSED** | migration 005: connector role with LOGIN NOBYPASSRLS, grants only SELECT/INSERT/UPDATE/DELETE on business tables, no TRUNCATE, no CREATE |
| **2. Row-level security** | ✅ **CLOSED** | migration 006: ENABLE + FORCE RLS on 7 tables, policies filter by current_setting('app.tenant_id', true) |
| **3. Transaction-scoped tenant context** | ✅ **CLOSED** | forTenant helper: wraps queries in transaction with set_config('app.tenant_id', $1, true) |
| **4. Data matrix test** | ✅ **CLOSED** | data-matrix.test.ts: 2 test companies, checks isolation for all 7 RLS tables, includes 2 planted bugs |
| **5. Query code check** | ✅ **CLOSED** | query-check.test.ts: scans src/tools/*.ts for business table queries without org_id filters |
| **6. Hyperdrive caching off** | ❌ **OPEN** | Hyperdrive not yet created (will be created in Prompt 7 with max_age=0, stale_while_revalidate=0) |
| **7. Separate branch per environment** | ✅ **CLOSED** | Neon branches: step-06 (production), step-06-dev (development), step-06-test (CI/testing) |

**Summary:** 6 of 7 gaps closed. Hyperdrive caching configuration remains open until Hyperdrive is created.

---

## Planted Bugs: Detailed Explanation

### Bug 1: WITH CHECK (true) - Policy Allows Cross-Tenant Writes

**The Bug:** A policy has `WITH CHECK (true)` instead of checking `org_id = current_setting('app.tenant_id', true)`. This allows a user connected as company B to INSERT rows with company A's org_id.

**Data Matrix Catches It:**
- Test: Connected as company B (via forTenant with tenant_id = B), try to INSERT a row with org_id = A
- Expected: INSERT should fail (policy should block it)
- With the bug: INSERT succeeds (WITH CHECK true allows any org_id)
- Result: ✅ **Matrix detects the bug** - the test fails because the INSERT succeeded when it should have been blocked

**Query Check Misses It:**
- Query check scans code for missing org_id filters
- The INSERT query has `org_id = $1` in its values (the filter is present)
- Result: ❌ **Query check doesn't detect it** - the code looks correct, only the policy is broken

### Bug 2: Query Without set_config - Reads Without Tenant Context

**The Bug:** A helper query runs directly on the connector connection without calling forTenant (no `set_config('app.tenant_id', ...)`). The RLS policy gets NULL from `current_setting('app.tenant_id', true)`, so the USING clause evaluates to false.

**Data Matrix Catches It:**
- Test: Connect as connector, run query WITHOUT calling set_config first
- Expected with RLS: Query returns 0 rows (fails closed - NULL tenant means no match)
- With the bug: Query returns 0 rows (same result)
- Result: ✅ **Matrix detects the bug** - the test asserts that queries without tenant context return 0 rows, proving fail-closed behavior. A variant test shows session-level SET leaking between transactions, which the matrix also catches.

**Query Check Misses It:**
- Query check scans code for missing org_id filters
- The query has `WHERE org_id = $1` (the filter is present in code)
- Result: ❌ **Query check doesn't detect it** - the code has the right filters, only the execution context is wrong

### Bug 3: Query Without org_id Filter - Relies Only on RLS

**The Bug:** A business query is missing `WHERE org_id = $1`. It relies entirely on RLS to filter rows.

**Data Matrix Misses It:**
- Test: Run the buggy query through forTenant as company B
- RLS policy filters at database level: `org_id = current_setting('app.tenant_id', true)` with tenant_id = B
- Result: Only company B rows are returned (RLS protects)
- Result: ❌ **Matrix doesn't detect the bug** - RLS makes the query work correctly despite the missing filter

**Query Check Catches It:**
- Query check scans code for queries touching business tables
- Checks if query contains `org_id = ` or `org_id=` in WHERE or JOIN clause
- The buggy query has no org_id filter
- Result: ✅ **Query check detects it** - scan fails, reports the missing filter

**Why This Matters:**
- If RLS is ever disabled (e.g., during a migration run by the owner role), the query leaks data
- Defense in depth: both code filters AND RLS policies protect
- If either fails, the other still enforces isolation

---

## Reflection

**What I learned:**

I learned how Row-Level Security (RLS) protects data by ensuring users can only access records belonging to their own organization. I understood the difference between USING and WITH CHECK policies, and how transaction-scoped context helps identify the current tenant securely. I also learned why database-level security is important in multi-tenant applications.

**What was hard and how I got past it:**

The most challenging part was understanding how RLS policies work, especially the difference between USING and WITH CHECK. I overcame this by studying the policy conditions, checking how tenant context is passed within transactions, and testing access with different users and organizations to understand how data isolation works.

**What I will learn next on my own:**

I want to explore Cloudflare Hyperdrive configuration, database performance monitoring, advanced RLS policies, and audit logging. I also want to learn more about advanced tenant isolation techniques to build secure and scalable multi-tenant applications.
---
