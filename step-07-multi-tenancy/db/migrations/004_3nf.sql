-- Migration 004: Third Normal Form (3NF) + Demo Company Data
--
-- 3NF Rule: Satisfy 2NF + eliminate transitive dependencies
-- (no non-key column depends on another non-key column)
--
-- Transitive dependencies in 2NF tables:
-- 1. In orders_2nf: order_id -> customer_email -> (customer_name, customer_city)
--    The customer's name and city depend on the email, not directly on the order.
--    One customer can have multiple orders, so customer data is repeated.
--
-- 2. In products_2nf: product_name -> product_category -> (category properties)
--    The category depends on the product, not stored independently.
--    Multiple products share a category, so category data is repeated.
--
-- Note: customer_city depends on the customer (their current address), not on the order.
-- A customer who moves will have different cities in different orders, but we store
-- only their most recent city in the customers table.
--
-- Solution: Extract customers and categories into separate tables.

-- Categories table
CREATE TABLE public.categories (
  org_id TEXT NOT NULL,
  category_id SERIAL,
  name TEXT NOT NULL,
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name)
);

-- Customers table
CREATE TABLE public.customers (
  org_id TEXT NOT NULL,
  customer_id SERIAL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  city TEXT NOT NULL,
  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email)
);

-- Products table
CREATE TABLE public.products (
  org_id TEXT NOT NULL,
  product_id SERIAL,
  category_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  PRIMARY KEY (org_id, product_id),
  UNIQUE (org_id, name),
  FOREIGN KEY (org_id, category_id) REFERENCES public.categories(org_id, category_id)
);

-- Orders table
CREATE TABLE public.orders (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  customer_id INTEGER NOT NULL,
  order_date DATE NOT NULL,
  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES public.customers(org_id, customer_id)
);

-- Order items table
CREATE TABLE public.order_items (
  org_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  product_id INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, order_id, product_id),
  FOREIGN KEY (org_id, order_id) REFERENCES public.orders(org_id, order_id),
  FOREIGN KEY (org_id, product_id) REFERENCES public.products(org_id, product_id)
);

-- Why unit_price is duplicated in order_items:
-- unit_price captures the price at the time of sale. Product prices change over time.
-- If we stored only product_id and joined to products.price, historical orders would
-- show today's price, not what the customer actually paid.
-- This is deliberate, justified denormalization for temporal data.

-- Load categories from staging (4 categories)
INSERT INTO public.categories (org_id, name)
SELECT DISTINCT
  'demo-company',
  product_category
FROM staging.products_2nf
ORDER BY product_category;

-- Load customers from staging (15 customers)
-- For customers with multiple cities (movers), use the city from their most recent order
INSERT INTO public.customers (org_id, name, email, city)
SELECT
  'demo-company',
  o.customer_name,
  o.customer_email,
  o.customer_city
FROM staging.orders_2nf o
INNER JOIN (
  SELECT customer_email, MAX(order_date) as latest_date
  FROM staging.orders_2nf
  WHERE org_id = 'demo-company'
  GROUP BY customer_email
) latest ON o.customer_email = latest.customer_email AND o.order_date = latest.latest_date
WHERE o.org_id = 'demo-company'
ORDER BY o.customer_email;

-- Load products from staging (21 products after 1NF split)
INSERT INTO public.products (org_id, category_id, name, price)
SELECT
  'demo-company',
  c.category_id,
  p.product_name,
  p.product_price
FROM staging.products_2nf p
INNER JOIN public.categories c ON c.org_id = 'demo-company' AND c.name = p.product_category
ORDER BY p.product_name;

-- Load orders from staging (120 orders)
INSERT INTO public.orders (org_id, order_id, customer_id, order_date)
SELECT
  'demo-company',
  o.order_id,
  c.customer_id,
  o.order_date
FROM staging.orders_2nf o
INNER JOIN public.customers c ON c.org_id = 'demo-company' AND c.email = o.customer_email
WHERE o.org_id = 'demo-company'
ORDER BY o.order_id;

-- Load order items from staging (125 items)
-- unit_price comes from staging.flat_sales_1nf (the price at the time of that specific sale)
INSERT INTO public.order_items (org_id, order_id, product_id, quantity, unit_price)
SELECT
  'demo-company',
  ol.order_id,
  p.product_id,
  ol.quantity,
  fs.product_price  -- Historical price from the original sale
FROM staging.order_lines_2nf ol
INNER JOIN public.products p ON p.org_id = 'demo-company' AND p.name = ol.product_name
INNER JOIN staging.flat_sales_1nf fs ON fs.order_id = ol.order_id AND fs.product_name = ol.product_name
WHERE fs.org_id = 'demo-company'
ORDER BY ol.order_id, p.product_id;
