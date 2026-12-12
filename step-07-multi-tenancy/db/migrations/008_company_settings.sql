-- Migration 008: Company Settings Table
--
-- This migration creates a company_settings table for per-organization configuration.
-- Settings are cached in KV for performance, with the database as the source of truth.
--
-- Simple explanation:
-- - CREATE TABLE company_settings: Store settings like currency, fiscal year start, sales thresholds
-- - org_id: One row per organization (matches org_id in business tables)
-- - currency: ISO 4217 currency code (3 letters, default USD)
-- - fiscal_year_start_month: Which month starts the fiscal year (1-12, default 1 = January)
-- - sales_threshold: Minimum sales amount for certain reports (default 0)
-- - updated_at: When these settings were last changed
-- - updated_by: Which user made the last update (userId from token)
--
-- RLS: Yes, settings are tenant-scoped like all business data
-- Grants: Connector can SELECT, INSERT, UPDATE (not DELETE - settings persist even if org leaves)

-- Create company_settings table
CREATE TABLE IF NOT EXISTS public.company_settings (
  org_id TEXT PRIMARY KEY,
  currency TEXT NOT NULL DEFAULT 'USD',
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month >= 1 AND fiscal_year_start_month <= 12),
  sales_threshold NUMERIC NOT NULL DEFAULT 0 CHECK (sales_threshold >= 0),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_by TEXT
);

-- Enable and force RLS on company_settings
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings FORCE ROW LEVEL SECURITY;

-- Policy for company_settings: only see/write rows where org_id matches the current tenant
DROP POLICY IF EXISTS company_settings_isolation ON public.company_settings;
CREATE POLICY company_settings_isolation ON public.company_settings
  FOR ALL
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

-- Grant connector role SELECT, INSERT, UPDATE only (no DELETE or TRUNCATE)
GRANT SELECT, INSERT, UPDATE ON public.company_settings TO connector;

-- Note: This migration is safe to re-run (IF NOT EXISTS, DROP POLICY IF EXISTS, idempotent GRANT)
-- Note: Settings are optional - if no row exists, tools use defaults
-- Note: DELETE is not granted because settings should persist (they can be reset to defaults via UPDATE)
