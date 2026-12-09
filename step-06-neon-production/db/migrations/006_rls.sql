-- Migration 006: Row-Level Security (RLS)
--
-- This migration enables row-level security on all business tables and staging tables.
-- RLS ensures the database itself filters queries to the current company's rows,
-- as a second guard behind the application code's org_id filters.
--
-- Simple explanation:
-- - ENABLE ROW LEVEL SECURITY: Turn on row filtering for this table
-- - FORCE ROW LEVEL SECURITY: Apply policies even to the table owner
-- - CREATE POLICY: Define which rows a query can see (USING) and write (WITH CHECK)
-- - current_setting('app.tenant_id', true): Get the company set by forTenant helper
-- - The 'true' parameter returns NULL if not set, so queries with no company see nothing

-- Enable RLS on customers table
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;

-- Policy for customers: only see/write rows where org_id matches the current company
-- Simple: If app.tenant_id is set to 'acme', you only see rows with org_id = 'acme'
DROP POLICY IF EXISTS customers_isolation ON public.customers;
CREATE POLICY customers_isolation ON public.customers
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Enable RLS on categories table
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;

-- Policy for categories
DROP POLICY IF EXISTS categories_isolation ON public.categories;
CREATE POLICY categories_isolation ON public.categories
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Enable RLS on products table
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;

-- Policy for products
DROP POLICY IF EXISTS products_isolation ON public.products;
CREATE POLICY products_isolation ON public.products
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Enable RLS on orders table
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

-- Policy for orders
DROP POLICY IF EXISTS orders_isolation ON public.orders;
CREATE POLICY orders_isolation ON public.orders
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Enable RLS on order_items table
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

-- Policy for order_items
DROP POLICY IF EXISTS order_items_isolation ON public.order_items;
CREATE POLICY order_items_isolation ON public.order_items
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Enable RLS on staging.flat_sales table (read by compare_designs tool)
ALTER TABLE staging.flat_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales FORCE ROW LEVEL SECURITY;

-- Policy for staging.flat_sales
DROP POLICY IF EXISTS flat_sales_isolation ON staging.flat_sales;
CREATE POLICY flat_sales_isolation ON staging.flat_sales
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Enable RLS on staging.flat_sales_1nf table (read by compare_designs tool)
ALTER TABLE staging.flat_sales_1nf ENABLE ROW LEVEL SECURITY;
ALTER TABLE staging.flat_sales_1nf FORCE ROW LEVEL SECURITY;

-- Policy for staging.flat_sales_1nf
DROP POLICY IF EXISTS flat_sales_1nf_isolation ON staging.flat_sales_1nf;
CREATE POLICY flat_sales_1nf_isolation ON staging.flat_sales_1nf
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Note: org_id is TEXT in all tables, so no casting needed.
-- Note: Policies apply to ALL roles (not just connector).
-- Note: Checked with pg_roles on step-06-dev: neondb_owner has rolbypassrls = true, rolsuper = false;
--       connector has rolbypassrls = false. RLS is proven with the connector role only.
-- Note: This migration creates policies only, no data is touched.
