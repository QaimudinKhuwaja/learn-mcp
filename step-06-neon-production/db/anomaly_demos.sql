-- Anomaly Demonstrations for Denormalized flat_sales Table
-- Each demo runs inside BEGIN...ROLLBACK so data is not changed

-- ============================================================
-- Demo 1: UPDATE ANOMALY
-- Problem: Customer data is repeated on every row
-- If we update one row but miss others, the customer has inconsistent data
-- ============================================================

SELECT '=== UPDATE ANOMALY DEMO ===' AS demo;
SELECT 'Before: Alice Brown has only one city (New York)' AS explanation;

BEGIN;

-- Show Alice's current cities (should be only New York)
SELECT customer_name, customer_email, customer_city, COUNT(*) as order_count
FROM staging.flat_sales
WHERE customer_email = 'alice@email.com'
GROUP BY customer_name, customer_email, customer_city
ORDER BY customer_city;

-- Update Alice's city on ONE row only (simulating a partial update)
-- In a normalized database, we'd update one customer record
-- In a denormalized table, we have to update EVERY row, or we get inconsistency
UPDATE staging.flat_sales
SET customer_city = 'Los Angeles'
WHERE customer_email = 'alice@email.com'
AND order_id = 'ORD-001'
AND product_name = 'Laptop Pro';

SELECT 'After partial update: Alice now has TWO different cities!' AS result;

-- Show Alice's cities after partial update - now she has 2 cities!
SELECT customer_name, customer_email, customer_city, COUNT(*) as order_count
FROM staging.flat_sales
WHERE customer_email = 'alice@email.com'
GROUP BY customer_name, customer_email, customer_city
ORDER BY customer_city;

ROLLBACK;

SELECT 'Update rolled back - data unchanged' AS status;
SELECT '' AS spacer;

-- ============================================================
-- Demo 2: INSERT ANOMALY
-- Problem: Cannot add a product without creating a fake order
-- If we want to add "Wireless Keyboard" to our catalog but have no sales yet,
-- we must create a fake order with fake customer details
-- ============================================================

SELECT '=== INSERT ANOMALY DEMO ===' AS demo;
SELECT 'Problem: Cannot add new product "Wireless Keyboard" without a fake order' AS explanation;

BEGIN;

-- Try to insert just product info - but we need order_id, customer details too!
-- This shows we cannot store product catalog data independently
INSERT INTO staging.flat_sales (
  org_id, order_id, order_date,
  customer_name, customer_email, customer_city,
  product_name, product_category, product_price, quantity
) VALUES (
  'demo-company', 'ORD-FAKE', '2024-12-31',
  'FAKE CUSTOMER', 'fake@email.com', 'FAKE CITY',
  'Wireless Keyboard', 'Accessories', 129.99, 0
);

SELECT 'Result: Had to create fake order ORD-FAKE with fake customer to add product' AS result;

-- Show the fake order we were forced to create
SELECT order_id, customer_name, customer_email, product_name, quantity
FROM staging.flat_sales
WHERE order_id = 'ORD-FAKE';

ROLLBACK;

SELECT 'Insert rolled back - no fake data added' AS status;
SELECT '' AS spacer;

-- ============================================================
-- Demo 3: DELETE ANOMALY
-- Problem: Deleting an order deletes customer information too
-- Maria Jackson has only one order (ORD-025)
-- If we delete that order, all her customer details disappear
-- ============================================================

SELECT '=== DELETE ANOMALY DEMO ===' AS demo;
SELECT 'Before: Maria Jackson has 1 order in the system' AS explanation;

BEGIN;

-- Show Maria exists in the database (before delete)
SELECT 'BEFORE DELETE:' AS status;
SELECT customer_name, customer_email, customer_city
FROM staging.flat_sales
WHERE customer_email = 'maria@email.com';

-- Delete Maria's only order
DELETE FROM staging.flat_sales
WHERE customer_email = 'maria@email.com';

-- Try to find Maria after delete - she is gone!
SELECT 'AFTER DELETE (should be 0 rows):' AS status;
SELECT customer_name, customer_email, customer_city
FROM staging.flat_sales
WHERE customer_email = 'maria@email.com';

ROLLBACK;

SELECT 'Delete rolled back - Maria still exists' AS status;
SELECT '' AS spacer;

-- ============================================================
-- Summary
-- ============================================================
SELECT '=== SUMMARY ===' AS summary;
SELECT 'These anomalies show why normalization is needed:' AS conclusion;
SELECT '1. Update Anomaly: Redundant data leads to inconsistency' AS point_1;
SELECT '2. Insert Anomaly: Cannot store facts independently' AS point_2;
SELECT '3. Delete Anomaly: Deleting one fact deletes unrelated information' AS point_3;
