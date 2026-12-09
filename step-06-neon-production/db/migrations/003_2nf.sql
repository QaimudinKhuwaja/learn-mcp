-- Migration 003: Second Normal Form (2NF)
--
-- 2NF Rule: Satisfy 1NF + eliminate partial dependencies
-- (all non-key attributes must depend on the ENTIRE primary key, not just part of it)
--
-- In staging.flat_sales_1nf, the composite key is (order_id, product_name).
--
-- Violations (partial dependencies):
-- - product_category depends only on product_name (not on order_id)
-- - product_price depends only on product_name (not on order_id)
-- - order_date depends only on order_id (not on product_name)
-- - customer_name depends only on order_id (not on product_name)
-- - customer_email depends only on order_id (not on product_name)
-- - customer_city depends only on order_id (not on product_name)
--
-- Only quantity depends on the full composite key (order_id, product_name).
--
-- Solution: Split into three tables:
-- 1. products_2nf: product attributes (depends on product_name)
-- 2. orders_2nf: order/customer attributes (depends on order_id)
-- 3. order_lines_2nf: the many-to-many relationship (depends on both)

-- Create products table
CREATE TABLE staging.products_2nf (
  product_name TEXT PRIMARY KEY,
  product_category TEXT,
  product_price NUMERIC(10, 2)
);

-- Create orders table
CREATE TABLE staging.orders_2nf (
  org_id TEXT,
  order_id TEXT PRIMARY KEY,
  order_date DATE,
  customer_name TEXT,
  customer_email TEXT,
  customer_city TEXT
);

-- Create order lines table (junction table)
CREATE TABLE staging.order_lines_2nf (
  order_id TEXT,
  product_name TEXT,
  quantity INTEGER,
  PRIMARY KEY (order_id, product_name),
  FOREIGN KEY (order_id) REFERENCES staging.orders_2nf(order_id),
  FOREIGN KEY (product_name) REFERENCES staging.products_2nf(product_name)
);

-- Populate products table
-- Get distinct products with their category and price
INSERT INTO staging.products_2nf (product_name, product_category, product_price)
SELECT DISTINCT
  product_name,
  product_category,
  product_price
FROM staging.flat_sales_1nf
ORDER BY product_name;

-- Populate orders table
-- Get distinct orders with their customer and date info
INSERT INTO staging.orders_2nf (org_id, order_id, order_date, customer_name, customer_email, customer_city)
SELECT DISTINCT
  org_id,
  order_id,
  order_date,
  customer_name,
  customer_email,
  customer_city
FROM staging.flat_sales_1nf
ORDER BY order_id;

-- Populate order lines table
-- Get each order-product combination with quantity
INSERT INTO staging.order_lines_2nf (order_id, product_name, quantity)
SELECT DISTINCT
  order_id,
  product_name,
  quantity
FROM staging.flat_sales_1nf
ORDER BY order_id, product_name;
