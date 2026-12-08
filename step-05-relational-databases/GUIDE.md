# GUIDE.md - Step 05: Relational Databases

## Quick Summary (Hinglish)
Step 05 abhi setup phase mein hai. Auth tables (D1) ready hain, lekin business data ke liye Neon database aur migrations missing hain. Tools ka code likha hua hai par koi actual data nahi hai test karne ke liye. Deadline: 13 Dec 2026.

---

## 1. Project Overview

**What this is:**
This is Step 05 of the Panaversity FDE (Full-Stack Development Engineer) bootcamp called "learn-mcp" (learning Model Context Protocol). This bootcamp teaches how to build remote MCP servers on Cloudflare Workers.

**Stockroom's ask:**
Stockroom (a fictional AI-native back-office software startup) wants to move from simple KV-based notes storage to a real relational database on Neon. They need proper database design with normalized tables (1NF to 3NF), and read-only SQL tools that let Claude analyze their sales data.

**Goal:**
Learn relational database design, normalization (1NF/2NF/3NF), and how to safely expose read-only database queries through MCP tools. The model must never write arbitrary SQL - only run fixed, parameterized queries.

**Final deliverable:**
A deployed MCP server at learn-mcp-step-05 with:
- Neon database connection for business data
- Normalized sales tables (customers, categories, products, orders, order_items)
- A flat_sales staging table for comparison
- 3 read-only tools: describe_schema, answer_business_question (10 predefined questions), compare_designs
- Multi-tenant isolation with org_id in every table
- Tests proving the tools work
- NOTES.md with live /mcp URL, walkthrough, ER diagram, and reflection

**Deadline:** 13 Dec 2026

---

## 2. Architecture

```
Claude/ChatGPT
      |
      | HTTPS
      v
Cloudflare Worker (learn-mcp-step-05)
at /mcp endpoint
      |
      | OAuth token verification
      v
Better Auth
      |
      | Extract org_id, user_id, role
      v
MCP Server (stateless)
      |
      +---> D1 Database (AUTH_DB)
      |     - Only for auth tables
      |     - User, session, organization, member
      |
      +---> Neon Postgres (business data) [MISSING]
            - Fixed SQL queries
            - Parameterized with org_id
            - Read-only tools
            - Tables: flat_sales, customers, categories,
                      products, orders, order_items
```

**Key points:**
1. Token is verified before any tool runs
2. org_id comes ONLY from the verified token, never from tool input
3. Every SQL query is parameterized with org_id
4. The model never writes SQL - only picks from fixed queries
5. D1 is for auth only; Neon holds business data
6. KV notes tools from step-04 should be removed (not needed in step-05)

---

## 3. Tech Stack and Versions

| Technology | Version | Purpose |
|------------|---------|---------|
| Node.js | (from system) | Runtime |
| TypeScript | 7.0.2 | Type checking |
| Wrangler | 4.170.0 | Cloudflare CLI |
| Zod | 4.6.7 | Schema validation (aliased as zod/v4) |
| Better Auth | 1.7.29 | OAuth + multi-tenancy |
| @better-auth/cimd | 1.7.29 | Client ID Metadata Document |
| @better-auth/mcp | 1.7.29 | MCP integration |
| @modelcontextprotocol/server | 2.4.0 | MCP SDK v2 |
| agents | 0.34.1 | Cloudflare MCP utilities |
| Vitest | 5.1.2 | Test runner |
| @cloudflare/vitest-plugin | 1.10.2 | Workers runtime for tests |
| Cloudflare Workers | - | Hosting platform |
| D1 | - | SQLite for auth data |
| Neon | - | Postgres for business data [NOT CONFIGURED] |
| Workers KV | - | For notes (should be removed) |

**Compatibility date:** 2026-12-03

---

## 4. File Map

### Configuration
- `wrangler.toml` - Cloudflare Worker config: bindings for NOTES (KV), AUTH_DB (D1)
- `package.json` - Dependencies and npm scripts
- `package-lock.json` - Locked dependency versions
- `tsconfig.json` - TypeScript compiler config
- `vitest.config.ts` - Test configuration
- `vitest.global-setup.ts` - Test setup hooks
- `.dev.vars.example` - Template for local secrets
- `.dev.vars` - Local secrets (git-ignored, user creates this)
- `.gitignore` - Excludes node_modules, .wrangler, .dev.vars, dist

### Source Code
- `src/index.ts` - Worker entry point: routes, auth, MCP handler
- `src/server.ts` - MCP server factory: registers tools, resources, prompts
- `src/auth.ts` - Better Auth configuration
- `src/auth.cli.ts` - CLI utilities for auth operations
- `src/env.d.ts` - TypeScript types for environment bindings
- `src/well-known.ts` - OAuth discovery endpoints
- `src/pages/auth-pages.ts` - HTML auth UI generator
- `src/pages/login.html` - Login page template

### Tools (src/tools/)
- `describe-schema.ts` - Shows database schema for business tables
- `answer-business-question.ts` - Runs 1 of 10 predefined SQL queries
- `compare-designs.ts` - Compares normalized vs flat table results
- `list-notes.ts` - Lists KV notes (should be removed)
- `get-note.ts` - Gets one KV note (should be removed)
- `create-note.ts` - Creates KV note (should be removed)
- `delete-note.ts` - Deletes KV note (should be removed)
- `list-company-members.ts` - Admin tool: lists org members

### Tests
- `src/index.test.ts` - Integration tests for the MCP server
- `src/fetch-client-metadata.test.ts` - Tests for CIMD security
- `src/test-helpers/auth.ts` - Test utilities for authentication

### Type Definitions
- `src/cloudflare-test.d.ts` - Cloudflare test environment types
- `worker-configuration.d.ts` - Generated Worker types

### Migrations
- `migrations/001_initial_schema.sql` - Better Auth schema for D1 (users, sessions, organizations, members, OAuth tables)

### Documentation
- `README.md` - Step instructions (bootcamp-owned, don't edit)
- `GUIDE.md` - This file (single source of truth)
- `NOTES.md` - Student work log (MISSING)

### Missing Files/Folders
- `db/` - Database migrations for Neon business tables
- `scripts/` - Migration runner, seed script
- Neon connection configuration
- Business data migrations (flat_sales, customers, etc.)

---

## 5. Database Design

### Current State: Only D1 Auth Schema Exists

**D1 (AUTH_DB) - Auth tables only:**
The migration `001_initial_schema.sql` creates Better Auth tables:
- `user` - User accounts
- `session` - Active sessions with activeOrganizationId
- `account` - OAuth provider accounts
- `organization` - Companies (tenants)
- `member` - Organization membership with roles
- `invitation` - Pending invitations
- OAuth tables: `oauthClient`, `oauthResource`, `oauthAccessToken`, `oauthRefreshToken`, `oauthConsent`, `jwks`, `verification`, `oauthClientAssertion`, `oauthClientResource`

All auth tables use D1 (SQLite).

### Expected Neon Design (NOT YET IMPLEMENTED)

**Staging table (denormalized):**
- `staging.flat_sales` - Raw sales data in one flat table with redundancy

**1NF (First Normal Form):**
- Remove repeating groups
- Each cell has atomic values
- Table: `staging.flat_sales` → split into separate tables

**2NF (Second Normal Form):**
- Satisfy 1NF
- Remove partial dependencies (all non-key attributes depend on entire primary key)
- Tables: `customers`, `products`, `orders`, `order_items`

**3NF (Third Normal Form):**
- Satisfy 2NF
- Remove transitive dependencies (non-key attributes depend only on primary key)
- Tables: Extract `categories` table from products

**Final normalized tables (expected):**

```
categories
  - id (PK)
  - org_id (composite key part)
  - name
  - description
  - PRIMARY KEY (org_id, id)

customers
  - id (PK)
  - org_id (composite key part)
  - name
  - email
  - region
  - PRIMARY KEY (org_id, id)

products
  - id (PK)
  - org_id (composite key part)
  - category_id (FK to categories)
  - name
  - unit_price (kept here deliberately for point-in-time pricing)
  - PRIMARY KEY (org_id, id)
  - FOREIGN KEY (org_id, category_id) REFERENCES categories(org_id, id)

orders
  - id (PK)
  - org_id (composite key part)
  - customer_id (FK to customers)
  - order_date
  - PRIMARY KEY (org_id, id)
  - FOREIGN KEY (org_id, customer_id) REFERENCES customers(org_id, id)

order_items
  - id (PK)
  - org_id (composite key part)
  - order_id (FK to orders)
  - product_id (FK to products)
  - quantity
  - unit_price (copied from product at time of sale - deliberate denormalization)
  - PRIMARY KEY (org_id, id)
  - FOREIGN KEY (org_id, order_id) REFERENCES orders(org_id, id)
  - FOREIGN KEY (org_id, product_id) REFERENCES products(org_id, id)
```

**Why unit_price is kept in order_items:**
Prices change over time. We need to know what price was charged at the time of sale, not the current price in the products table. This is a deliberate, justified denormalization.

**Mermaid ER Diagram:**
```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : contains
    CUSTOMERS ||--o{ ORDERS : places
    ORDERS ||--o{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : "ordered in"
    
    CATEGORIES {
        uuid id PK
        uuid org_id PK
        string name
        string description
    }
    
    CUSTOMERS {
        uuid id PK
        uuid org_id PK
        string name
        string email
        string region
    }
    
    PRODUCTS {
        uuid id PK
        uuid org_id PK
        uuid category_id FK
        string name
        decimal unit_price
    }
    
    ORDERS {
        uuid id PK
        uuid org_id PK
        uuid customer_id FK
        date order_date
    }
    
    ORDER_ITEMS {
        uuid id PK
        uuid org_id PK
        uuid order_id FK
        uuid product_id FK
        int quantity
        decimal unit_price
    }
```

**Note:** The tools' code references old table names (customer, product, sale) instead of the normalized names above. This is a discrepancy that needs fixing.

---

## 6. Tools

### Tool 1: describe_schema

**Purpose:** Show the database schema for business data tables.

**Input:** None (empty object)

**What SQL it runs:**
```sql
PRAGMA table_info(customer)
PRAGMA foreign_key_list(customer)
PRAGMA table_info(product)
PRAGMA foreign_key_list(product)
PRAGMA table_info(sale)
PRAGMA foreign_key_list(sale)
PRAGMA table_info(flat_sales)
PRAGMA foreign_key_list(flat_sales)
```

**readOnlyHint:** true

**Problem:** References D1 (AUTH_DB) but should reference Neon. Table names don't match expected schema.

---

### Tool 2: answer_business_question

**Purpose:** Run one of 10 predefined business questions.

**Input:**
- `question` (enum): Which question to answer
- `startDate` (optional): Filter start date (YYYY-MM-DD)
- `endDate` (optional): Filter end date (YYYY-MM-DD)

**The 10 named questions and their parameters:**

1. **monthly_revenue**
   - Params: orgId, startDate?, endDate?
   - Returns: month, revenue, transaction_count
   - SQL: Groups sales by month

2. **top_products**
   - Params: orgId, startDate?, endDate?
   - Returns: product_name, category, units_sold, total_revenue
   - SQL: Joins sale + product, groups by product, top 10 by revenue

3. **top_customers**
   - Params: orgId, startDate?, endDate?
   - Returns: customer_name, email, region, purchase_count, total_spent
   - SQL: Joins sale + customer, groups by customer, top 10 by spending

4. **revenue_by_category**
   - Params: orgId, startDate?, endDate?
   - Returns: category, product_count, units_sold, revenue
   - SQL: Joins sale + product, groups by category

5. **revenue_by_region**
   - Params: orgId, startDate?, endDate?
   - Returns: region, customer_count, transaction_count, revenue
   - SQL: Joins sale + customer, groups by region

6. **average_order_value**
   - Params: orgId, startDate?, endDate?
   - Returns: total_orders, total_revenue, average_order_value, min_order, max_order
   - SQL: Aggregates from sale table

7. **sales_growth**
   - Params: orgId, startDate?, endDate?
   - Returns: month, revenue, prev_month_revenue, growth_percent
   - SQL: Uses window function LAG() to calculate month-over-month growth

8. **customer_retention**
   - Params: orgId, startDate?, endDate?
   - Returns: total_customers, repeat_customers, retention_rate
   - SQL: Counts customers with more than one purchase

9. **product_performance**
   - Params: orgId, startDate?, endDate?
   - Returns: product_name, category, unitPrice, times_sold, units_sold, revenue, avg_quantity_per_order
   - SQL: Detailed product metrics with joins

10. **regional_trends**
    - Params: orgId, startDate?, endDate?
    - Returns: region, month, transaction_count, revenue
    - SQL: Sales by region over time

**readOnlyHint:** true

**Security:** All queries are parameterized. org_id comes from authContext, never from tool input. The model picks a question enum, not arbitrary SQL.

**Problem:** References D1 (AUTH_DB) but should reference Neon.

---

### Tool 3: compare_designs

**Purpose:** Compare results between normalized tables and flat_sales staging table.

**Input:**
- `question` (enum): One of 5 comparable questions
- `startDate` (optional): Filter start date
- `endDate` (optional): Filter end date

**Comparable questions:** monthly_revenue, top_products, top_customers, revenue_by_category, revenue_by_region

**What SQL it runs:**
Runs the same business question twice:
1. Against normalized tables (sale/customer/product with JOINs)
2. Against flat_sales staging table (denormalized)

Then compares row counts, revenue totals, transaction counts, and detects anomalies.

**readOnlyHint:** true

**Problem:** References D1 (AUTH_DB) but should reference Neon.

---

## 7. Security and Tenancy Rules

**Rule 1: org_id from token only**
The org_id comes ONLY from the verified OAuth token (via authContext). No tool accepts org_id as input. This prevents users from accessing other organizations' data.

**Rule 2: Model never writes SQL**
The model cannot provide arbitrary SQL. It can only:
- Pick a question from a fixed enum
- Provide optional date filters
All SQL is predefined and parameterized.

**Rule 3: Every query is parameterized**
All SQL uses placeholders (`?`) and `.bind(...params)`. No string concatenation of user input into SQL.

**Rule 4: Every query is scoped by org_id**
Every business query has `WHERE organizationId = ?` with org_id as the first parameter. Multi-tenant isolation is enforced at the query level.

**Rule 5: Secrets in Wrangler secrets and .dev.vars only**
- Production secrets: `npx wrangler secret put SECRET_NAME`
- Local secrets: `.dev.vars` file (git-ignored)
- Never commit secrets to git
- Never hardcode secrets in code

**Rule 6: .dev.vars is git-ignored**
The `.gitignore` file excludes `.dev.vars`, `node_modules/`, `.wrangler/`, and `dist/`.

---

## 8. Data Flow and Data Sources

**Expected flow (NOT YET IMPLEMENTED):**

1. **Sample data source:** Unknown - no seed script exists yet
2. **Staging:** Raw data loaded into `staging.flat_sales` table (denormalized)
3. **Normalization:** ETL process or migration splits flat_sales into normalized tables (customers, categories, products, orders, order_items)
4. **Seed script:** Should copy demo company data and create a copy for the learner's own organization
5. **Tools:** Query the normalized tables (and flat_sales for comparison)

**Current state:** No data, no Neon connection, no seed script.

---

## 9. Commands

**Install dependencies:**
```bash
cd step-05-relational-databases
npm install
```

**Run migrations (D1 only):**
```bash
npx wrangler d1 execute learn-mcp-step-05-auth --local --file=migrations/001_initial_schema.sql
npx wrangler d1 execute learn-mcp-step-05-auth --remote --file=migrations/001_initial_schema.sql
```

**Run locally:**
```bash
npm run dev
```
(Starts wrangler dev on http://localhost:8787)

**Type check:**
```bash
npm run typecheck
```
(Runs `wrangler types && tsc`)

**Run tests:**
```bash
npm test
```
(Runs vitest)

**Deploy:**
```bash
npm run deploy
```
(Runs wrangler deploy)

**Note:** No migration runner script exists. No seed script exists. No Neon migration commands exist.

---

## 10. Current Status

| Item | Status | Notes |
|------|--------|-------|
| Neon database created | Unknown | User must create Neon project with dev/test branches |
| Neon connection configured | Done | DATABASE_URL in env.d.ts, src/db.ts created |
| Migration runner script | Done | scripts/migrate.ts, scripts/db-check.ts created |
| Migration 001: flat_sales staging | Done | 120 rows, 5 with comma-separated products |
| Anomaly demonstration queries | Done | db/anomaly_demos.sql with 3 demos, npm run db:anomalies |
| Migration 002: 1NF tables | Done | 002_1nf.sql, splits to 125 rows |
| Migration 003: 2NF tables | Done | 003_2nf.sql, creates products/orders/order_lines |
| Migration 004: 3NF + demo data | Done | 004_3nf.sql, 5 final tables with demo-company |
| Seed script | Done | scripts/seed.ts, copies demo-company to target org |
| describe_schema tool | Done | Queries information_schema for 5 normalized tables |
| answer_business_question tool | Done | 10 predefined questions with fixed SQL, reads Neon |
| compare_designs tool | Done | Compares normalized vs flat_sales, detects anomalies |
| readOnlyHint on all tools | Done | All 3 business tools have readOnlyHint: true |
| Tests against real database | Missing | Tests exist but not for new tools |
| NOTES.md created | Done | Walkthrough, ER diagram, practice, reflection |
| Live /mcp URL in NOTES.md | Missing | No deployment yet |
| ER diagram in NOTES.md | Done | Mermaid diagram of 5 final tables |
| Reflection in NOTES.md | Missing | Left empty for user to fill |
| .dev.vars.example | Done | Includes DATABASE_URL and TEST_DATABASE_URL |
| .dev.vars created by user | Unknown | User must create with real connection strings |
| No secrets in git | Done | .gitignore excludes .dev.vars |
| D1 database created | Done | Database ID: bf552b01-f704-4a4a-a89e-565d0bbe16c7 |
| D1 auth migration applied | Unknown | User must run wrangler d1 execute |
| KV namespace created | Done | Removed - not needed for step 05 |
| Deployment to Cloudflare | Unknown | User must deploy |

**Summary:** 16 Done, 7 Missing, 4 Unknown

---

## 11. Not Built Yet (Step 05 Work)

These items are the work to be completed for Step 05. Items marked ✓ are done.

### Item 1: Neon database connection ✓ DONE
**Files created/modified:** `src/env.d.ts`, `src/db.ts`, `.dev.vars.example`, `package.json`
**What was built:** Added DATABASE_URL to Env interface. Created db.ts helper with pg Client and error listener. Updated .dev.vars.example with DATABASE_URL and TEST_DATABASE_URL placeholders. Added pg and @types/pg dependencies.

### Item 2: Business data migrations ✓ DONE
**Files created:** `db/migrations/001_flat_sales.sql`, `db/migrations/002_1nf.sql`, `db/migrations/003_2nf.sql`, `db/migrations/004_3nf.sql`, `db/anomaly_demos.sql`, `scripts/run-anomalies.ts`
**What was built:** 
- 001_flat_sales.sql: Creates staging.flat_sales table with 120 rows of demo sales data for 'demo-company'. Includes intentional 1NF violations (5 rows with comma-separated products), 2 movers (Bob Smith, Carol White), and Maria Jackson (single-order customer for delete anomaly demo).
- 002_1nf.sql: Splits comma-separated products into atomic values. Creates staging.flat_sales_1nf with 125 rows (120 + 5 splits).
- 003_2nf.sql: Eliminates partial dependencies. Creates staging.products_2nf (21 products), staging.orders_2nf (120 orders), staging.order_lines_2nf (125 rows).
- 004_3nf.sql: Eliminates transitive dependencies. Creates public.categories (4), public.customers (15), public.products (21), public.orders (120), public.order_items (125). Loads demo-company data with multi-tenant org_id keys.
- anomaly_demos.sql: Three demonstrations (update, insert, delete anomalies) that run inside BEGIN...ROLLBACK transactions.
- scripts/run-anomalies.ts: Runner script that executes anomaly demos and displays results.
- Added npm script `db:anomalies` to run demonstrations.

### Item 3: Migration runner script ✓ DONE
**Files created:** `scripts/migrate.ts`, `scripts/db-check.ts`
**What was built:** Migration runner that reads DATABASE_URL from .dev.vars, creates schema_migrations tracking table, runs pending SQL files in order inside transactions, records success. Added npm scripts: `migrate` and `db:check`.

### Item 4: Seed script ✓ DONE
**Files created:** `scripts/seed.ts`
**What was built:** Idempotent seeding script that copies demo-company data to a target organization. Usage: `npm run seed -- <target_org_id>`. Checks if target already seeded, refuses 'demo-company' as target, copies in FK order (categories → customers → products → orders → order_items) with ID remapping via natural keys (email, name). All inserts wrapped in transaction.

### Item 5: Update business tools to use Neon ✓ DONE
**Files created:** `src/tools/describe-schema.ts`, `src/tools/answer-business-question.ts`, `src/tools/compare-designs.ts`
**What was built:** Three read-only tools that query Neon Postgres via createDbClient(). Each tool closes the client in finally block. All queries are parameterized with org_id from authContext (never from tool arguments). All have readOnlyHint: true.
- describe_schema: Queries information_schema to show tables, columns, types, PKs, FKs for the 5 normalized tables
- answer_business_question: 10 predefined questions (monthly_revenue, top_products, best_customers, revenue_by_category, orders_per_month, average_order_value, top_cities, products_never_ordered, repeat_customers, revenue_by_customer_city) with optional limit and year filters
- compare_designs: Compares normalized tables vs staging.flat_sales for 3 questions (revenue_by_city, top_products, customer_cities), detects anomalies like customers with multiple cities

### Item 6: Update server.ts to pass Neon connection ✓ DONE
**File modified:** `src/server.ts`
**What was done:** Added imports for 3 new tools. Registered them with env.DATABASE_URL as the connection string parameter. Each tool calls createDbClient() inside its handler with the DATABASE_URL, executes queries, and closes the client.

### Item 7: Remove KV notes tools ✓ DONE
**Files deleted:** `src/tools/list-notes.ts`, `src/tools/get-note.ts`, `src/tools/create-note.ts`, `src/tools/delete-note.ts`
**Files modified:** `src/server.ts` (removed tool registrations, resource, prompt), `wrangler.toml` (removed NOTES KV binding), `src/env.d.ts` (removed NOTES from Env interface), `src/index.test.ts` (removed all notes/resources/prompts tests, kept only RBAC tests)
**What was done:** Completely removed KV-based notes functionality. Server now only has list_company_members tool registered (uses D1 for auth data).

### Item 8: Align table names
**Files to modify:** All three tool files
**What to build:** Decide on table names and make tools consistent. Currently tools query `customer`, `product`, `sale`, `flat_sales`. May need to match normalized design names or update schema design to match tool code.

### Item 9: Create NOTES.md ✓ DONE
**File created:** `NOTES.md`
**What was built:** Student work log with:
- Live /mcp URL placeholder (to be filled after deployment)
- Complete walkthrough of normalization journey: flat table (120 rows) → anomaly demos → 1NF (125 rows) → 2NF (3 tables) → 3NF (5 tables)
- Explanation of each normal form rule and what violations were fixed
- Mermaid ER diagram showing 5 final tables with multi-tenant org_id keys
- Practice section (empty, for student exercises)
- Reflection section (empty, for student to fill after completing step)

### Item 10: Add error listener for pg Client ✓ DONE
**File created:** `src/db.ts`
**What was built:** Every Client created by createDbClient() has client.on("error", ...) attached to log connection errors instead of crashing the Worker.

### Item 11: Create KV namespace (or remove binding)
**File to modify:** `wrangler.toml` line 10
**What to build:** Either create a real KV namespace and replace PLACEHOLDER_KV_ID, or remove the NOTES binding entirely since step 05 won't use KV.

### Item 12: Tests for new tools
**Files to create/modify:** Test files in `src/`
**What to build:** Integration tests for the three business tools against a real Neon database (TEST_DATABASE_URL).

---

## 12. Rules for Claude Working in This Project

**Rule 1: Read GUIDE.md first**
Before touching any code, read this file completely. It's the single source of truth.

**Rule 2: Keep prompts and replies short**
Faraz has a small token budget. Be concise. Explain only what's necessary.

**Rule 3: Explain each SQL statement**
When writing or modifying SQL, explain:
- What tables it queries
- What it returns
- How org_id scoping works
- Why the query is safe (parameterized, read-only)

**Rule 4: Never commit or push**
Faraz reviews all changes in GitHub Desktop and commits/pushes by hand. You only edit files.

**Rule 5: Ask before fixing anything**
After listing problems, ask "Fix this? (yes/no)" for each one. Wait for approval.

**Rule 6: Update GUIDE.md after changes**
When you change code, update Sections 10 (Current Status) and 11 (Problems Found) in this file.

**Rule 7: Follow AGENTS.md**
Read `../../AGENTS.md` for bootcamp-wide rules: multi-tenancy, security, testing, Neon vs D1, etc.

---

## 13. Next Step

**Step 06: Production Data Tools on Neon**
Step 06 builds on this step by adding:
- Hyperdrive for connection pooling to Neon
- Write tools (not just read-only)
- Row-level security (RLS) policies on Neon tables
- Transactional tools that write data safely

Step 06 expects step 05 to have:
- Working Neon connection
- Normalized tables already created
- Read-only tools tested and working
- Sample data seeded

---

## 14. How to Keep This File Updated

**After each change:**
1. Update Section 10 (Current Status) - mark items Done/Missing/Error
2. Update Section 11 (Problems Found) - add new problems or remove fixed ones
3. If you add new files, update Section 4 (File Map)
4. If you change commands, update Section 9 (Commands)
5. If you change the database schema, update Section 5 (Database Design)

**When to update:**
- After running migrations
- After creating seed script
- After fixing any problem
- After deployment
- After creating NOTES.md
