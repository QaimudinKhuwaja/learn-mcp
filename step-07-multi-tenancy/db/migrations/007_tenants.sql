-- Migration 007: Tenants Table
--
-- This migration creates a tenants table in the shared Neon database to map organizations to their tier.
-- The tier determines which Hyperdrive binding (shared vs enterprise) the router uses.
--
-- Simple explanation:
-- - CREATE TABLE tenants: Store which tier each organization is on
-- - org_id: Links to organization.id in D1 auth tables
-- - tier: Either 'shared' (default for most) or 'enterprise' (dedicated database)
-- - database_binding: Which Hyperdrive binding to use ('HYPERDRIVE_SHARED' or 'HYPERDRIVE_ENTERPRISE')
-- - created_at: When this org was assigned a tier
--
-- RLS Decision: NO RLS on this table.
-- Reason: The router must read this table BEFORE setting app.tenant_id (before tenant context exists).
-- Without RLS, we rely on application-level access control: the router only queries using orgId
-- from the verified JWT token, so no cross-tenant leakage is possible at the application layer.
--
-- Grants: Connector role gets SELECT only. Writes happen via owner role (admin scripts only).

-- Create tenants table (not tenant-scoped, lives in public schema)
CREATE TABLE IF NOT EXISTS public.tenants (
  org_id TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('shared', 'enterprise')),
  database_binding TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Grant SELECT to connector role (router needs to read tier)
GRANT SELECT ON public.tenants TO connector;

-- Note: No RLS on this table - router reads it before tenant context is set
-- Note: Only owner role can INSERT/UPDATE/DELETE (via admin scripts, not MCP tools)
-- Note: This migration is safe to re-run (IF NOT EXISTS, GRANT is idempotent)
-- Note: Initially, all existing orgs default to 'shared' tier (no row = shared fallback in code)
-- Note: To assign an org to enterprise tier, run as owner:
--       INSERT INTO public.tenants (org_id, tier, database_binding)
--       VALUES ('org-id', 'enterprise', 'HYPERDRIVE_ENTERPRISE');

