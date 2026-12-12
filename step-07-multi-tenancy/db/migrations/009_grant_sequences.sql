-- Migration 009: Grant Sequence Access to Connector Role
--
-- Problem: Connector role cannot INSERT into tables with SERIAL columns without USAGE on sequences.
-- Solution: Grant USAGE and SELECT on the 3 sequences that back SERIAL columns.
--
-- Simple explanation:
-- - categories.category_id uses categories_category_id_seq
-- - customers.customer_id uses customers_customer_id_seq
-- - products.product_id uses products_product_id_seq
-- - Connector needs USAGE to call nextval() during INSERT
-- - Connector needs SELECT to read currval() after INSERT RETURNING
--
-- Safe to re-run: GRANT is idempotent (no error if already granted)

-- Grant USAGE and SELECT on sequences for SERIAL columns
GRANT USAGE, SELECT ON SEQUENCE public.categories_category_id_seq TO connector;
GRANT USAGE, SELECT ON SEQUENCE public.customers_customer_id_seq TO connector;
GRANT USAGE, SELECT ON SEQUENCE public.products_product_id_seq TO connector;

-- Note: orders.order_id is TEXT (UUID), not SERIAL, so no sequence needed
-- Note: order_items has no auto-increment column, so no sequence needed
