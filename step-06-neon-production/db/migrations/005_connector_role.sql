-- Migration 005: Create connector role with least privileges
--
-- This migration creates a connector role for the Worker to use.
-- The role has NOBYPASSRLS so row-level security policies always apply.
--
-- Simple explanation:
-- - CREATE ROLE: Makes a new database user called "connector"
-- - LOGIN: This user can connect to the database
-- - NOBYPASSRLS: Row-level security policies always apply (can't skip them)
-- - NOCREATEDB: Can't create new databases
-- - NOCREATEROLE: Can't create new roles
-- - NOSUPERUSER: Doesn't have admin powers
--
-- The Worker will use this role. Migrations use the owner role (neondb_owner).

-- Only create the role if it doesn't exist
-- This makes the migration safe to re-run
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'connector') THEN
    CREATE ROLE connector
      LOGIN           -- Can connect to database
      NOBYPASSRLS     -- Row-level security always applies
      NOCREATEDB      -- Cannot create databases
      NOCREATEROLE    -- Cannot create roles
      NOSUPERUSER;    -- Not a superuser
  END IF;
END
$$;

-- Grant connection rights
-- Simple: Let connector user connect to the neondb database
GRANT CONNECT ON DATABASE neondb TO connector;

-- Grant schema access
-- Simple: Let connector see tables in the public and staging schemas
GRANT USAGE ON SCHEMA public TO connector;
GRANT USAGE ON SCHEMA staging TO connector;

-- Grant table access on business tables
-- Simple: Let connector read and write (SELECT, INSERT, UPDATE, DELETE) on the 5 main tables
GRANT SELECT, INSERT, UPDATE, DELETE ON
  customers,
  categories,
  products,
  orders,
  order_items
TO connector;

-- Grant read-only access to staging tables used by tools
-- Simple: compare_designs tool reads these staging tables
GRANT SELECT ON
  staging.flat_sales,
  staging.flat_sales_1nf
TO connector;

-- Note: No GRANT on staging.products_2nf, staging.orders_2nf, staging.order_lines_2nf
-- (not read by any tools, so connector doesn't need access)

-- Note: No GRANT USAGE ON SEQUENCES
-- Identity columns (like customer_id SERIAL) are auto-managed by Postgres
-- and don't require explicit sequence privileges

-- Explicitly revoke dangerous privileges from connector
-- Simple: Make sure connector can't delete all rows or change the database structure
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM PUBLIC, connector;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA staging FROM PUBLIC, connector;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, connector;
REVOKE CREATE ON SCHEMA staging FROM PUBLIC, connector;

-- Prevent future tables from granting TRUNCATE or CREATE to connector
-- Simple: Any new tables created will NOT let connector use TRUNCATE
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE ON TABLES FROM PUBLIC, connector;
ALTER DEFAULT PRIVILEGES IN SCHEMA staging REVOKE TRUNCATE ON TABLES FROM PUBLIC, connector;

-- Note: Password must be set by hand after migration:
-- ALTER ROLE connector PASSWORD 'your-secure-password';
