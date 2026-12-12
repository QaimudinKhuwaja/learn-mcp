-- Migration 002: First Normal Form (1NF)
--
-- 1NF Rule: Each cell must contain only one atomic value (no repeating groups, no comma-separated values)
--
-- Violations in staging.flat_sales (5 rows):
-- 1. ORD-007: product_name = 'Notebook, Pen'
-- 2. ORD-016: product_name = 'Paper, Stapler'
-- 3. ORD-023: product_name = 'Markers, Eraser'
-- 4. ORD-103: product_name = 'Pen, Highlighter'
-- 5. ORD-104: product_name = 'Clips, Tape'
--
-- What this migration does:
-- Creates staging.flat_sales_1nf table with split rows.
-- Each comma-separated product_name is split into 2 separate rows, one per product.
-- Product prices: These products only appear in split cells, so we use the original cell price for both parts.
-- Result: 120 rows become 125 rows (5 split rows × 2 = 10 rows, minus original 5 = net +5)

CREATE TABLE staging.flat_sales_1nf (
  org_id TEXT,
  order_id TEXT,
  order_date DATE,
  customer_name TEXT,
  customer_email TEXT,
  customer_city TEXT,
  product_name TEXT,
  product_category TEXT,
  product_price NUMERIC(10, 2),
  quantity INTEGER
);

-- Insert all rows WITHOUT comma-separated products (115 rows)
INSERT INTO staging.flat_sales_1nf
SELECT
  org_id,
  order_id,
  order_date,
  customer_name,
  customer_email,
  customer_city,
  product_name,
  product_category,
  product_price,
  quantity
FROM staging.flat_sales
WHERE product_name NOT LIKE '%,%';

-- Split row 1: ORD-007, 'Notebook, Pen' -> 2 rows
-- Note: These products don't appear elsewhere, using cell price $12.99 for both
INSERT INTO staging.flat_sales_1nf VALUES
('demo-company', 'ORD-007', '2024-06-25', 'Alice Brown', 'alice@email.com', 'New York', 'Notebook', 'Stationery', 12.99, 5),
('demo-company', 'ORD-007', '2024-06-25', 'Alice Brown', 'alice@email.com', 'New York', 'Pen', 'Stationery', 12.99, 5);

-- Split row 2: ORD-016, 'Paper, Stapler' -> 2 rows
-- Note: These products don't appear elsewhere, using cell price $8.99 for both
INSERT INTO staging.flat_sales_1nf VALUES
('demo-company', 'ORD-016', '2024-11-15', 'Bob Smith', 'bob@email.com', 'Denver', 'Paper', 'Stationery', 8.99, 10),
('demo-company', 'ORD-016', '2024-11-15', 'Bob Smith', 'bob@email.com', 'Denver', 'Stapler', 'Stationery', 8.99, 10);

-- Split row 3: ORD-023, 'Markers, Eraser' -> 2 rows
-- Note: These products don't appear elsewhere, using cell price $9.99 for both
INSERT INTO staging.flat_sales_1nf VALUES
('demo-company', 'ORD-023', '2024-10-25', 'Carol White', 'carol@email.com', 'Portland', 'Markers', 'Stationery', 9.99, 5),
('demo-company', 'ORD-023', '2024-10-25', 'Carol White', 'carol@email.com', 'Portland', 'Eraser', 'Stationery', 9.99, 5);

-- Split row 4: ORD-103, 'Pen, Highlighter' -> 2 rows
-- Note: Pen appeared in ORD-007 at $12.99, using that price
-- Highlighter doesn't appear elsewhere, using cell price $7.99
INSERT INTO staging.flat_sales_1nf VALUES
('demo-company', 'ORD-103', '2024-07-15', 'Alice Brown', 'alice@email.com', 'New York', 'Pen', 'Stationery', 12.99, 10),
('demo-company', 'ORD-103', '2024-07-15', 'Alice Brown', 'alice@email.com', 'New York', 'Highlighter', 'Stationery', 7.99, 10);

-- Split row 5: ORD-104, 'Clips, Tape' -> 2 rows
-- Note: These products don't appear elsewhere, using cell price $5.99 for both
INSERT INTO staging.flat_sales_1nf VALUES
('demo-company', 'ORD-104', '2024-07-20', 'Bob Smith', 'bob@email.com', 'Chicago', 'Clips', 'Stationery', 5.99, 8),
('demo-company', 'ORD-104', '2024-07-20', 'Bob Smith', 'bob@email.com', 'Chicago', 'Tape', 'Stationery', 5.99, 8);
