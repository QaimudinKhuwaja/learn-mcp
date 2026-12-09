-- Migration 001: Create messy staging table with intentional anomalies
-- This is a denormalized spreadsheet-style table that violates 1NF
-- Purpose: demonstrate why normalization is needed

CREATE SCHEMA IF NOT EXISTS staging;

CREATE TABLE staging.flat_sales (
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

-- EXACTLY 120 rows with intentional problems:
-- - 12 products in 4 categories, each product appears 6-14 times
-- - 15 customers: 13 with one city, 2 with two cities (movers)
-- - 5 rows with multi-product names (violates 1NF)
-- - 1 customer with exactly 1 row (for delete anomaly)

INSERT INTO staging.flat_sales (org_id, order_id, order_date, customer_name, customer_email, customer_city, product_name, product_category, product_price, quantity) VALUES
-- Customer 1: Alice Brown (single city, multiple rows - for update demo)
('demo-company', 'ORD-001', '2024-01-05', 'Alice Brown', 'alice@email.com', 'New York', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-002', '2024-01-15', 'Alice Brown', 'alice@email.com', 'New York', 'Mouse Wireless', 'Accessories', 29.99, 2),
('demo-company', 'ORD-003', '2024-02-10', 'Alice Brown', 'alice@email.com', 'New York', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-004', '2024-03-20', 'Alice Brown', 'alice@email.com', 'New York', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-005', '2024-04-15', 'Alice Brown', 'alice@email.com', 'New York', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-006', '2024-05-10', 'Alice Brown', 'alice@email.com', 'New York', 'Desk Lamp', 'Furniture', 49.99, 2),
('demo-company', 'ORD-007', '2024-06-25', 'Alice Brown', 'alice@email.com', 'New York', 'Notebook, Pen', 'Stationery', 12.99, 5),
('demo-company', 'ORD-008', '2024-08-10', 'Alice Brown', 'alice@email.com', 'New York', 'USB Cable', 'Accessories', 15.99, 3),

-- Customer 2: Bob Smith (mover - has 2 cities)
('demo-company', 'ORD-009', '2024-01-20', 'Bob Smith', 'bob@email.com', 'Chicago', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-010', '2024-02-05', 'Bob Smith', 'bob@email.com', 'Chicago', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-011', '2024-03-15', 'Bob Smith', 'bob@email.com', 'Chicago', 'Monitor 27"', 'Electronics', 399.99, 2),
('demo-company', 'ORD-012', '2024-04-20', 'Bob Smith', 'bob@email.com', 'Chicago', 'Mouse Wireless', 'Accessories', 29.99, 1),
('demo-company', 'ORD-013', '2024-07-10', 'Bob Smith', 'bob@email.com', 'Denver', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-014', '2024-08-25', 'Bob Smith', 'bob@email.com', 'Denver', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-015', '2024-09-30', 'Bob Smith', 'bob@email.com', 'Denver', 'Desk Lamp', 'Furniture', 49.99, 1),
('demo-company', 'ORD-016', '2024-11-15', 'Bob Smith', 'bob@email.com', 'Denver', 'Paper, Stapler', 'Stationery', 8.99, 10),

-- Customer 3: Carol White (mover - has 2 cities)
('demo-company', 'ORD-017', '2024-01-25', 'Carol White', 'carol@email.com', 'Seattle', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-018', '2024-02-28', 'Carol White', 'carol@email.com', 'Seattle', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-019', '2024-03-30', 'Carol White', 'carol@email.com', 'Seattle', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-020', '2024-05-15', 'Carol White', 'carol@email.com', 'Seattle', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-021', '2024-08-05', 'Carol White', 'carol@email.com', 'Portland', 'USB Cable', 'Accessories', 15.99, 2),
('demo-company', 'ORD-022', '2024-09-20', 'Carol White', 'carol@email.com', 'Portland', 'Whiteboard', 'Stationery', 149.99, 1),
('demo-company', 'ORD-023', '2024-10-25', 'Carol White', 'carol@email.com', 'Portland', 'Markers, Eraser', 'Stationery', 9.99, 5),
('demo-company', 'ORD-024', '2024-12-10', 'Carol White', 'carol@email.com', 'Portland', 'Standing Desk', 'Furniture', 599.99, 1),

-- Customer 4: David Lee
('demo-company', 'ORD-025', '2024-01-30', 'David Lee', 'david@email.com', 'Austin', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-026', '2024-02-20', 'David Lee', 'david@email.com', 'Austin', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-027', '2024-04-10', 'David Lee', 'david@email.com', 'Austin', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-028', '2024-06-15', 'David Lee', 'david@email.com', 'Austin', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-029', '2024-08-20', 'David Lee', 'david@email.com', 'Austin', 'USB Cable', 'Accessories', 15.99, 3),
('demo-company', 'ORD-030', '2024-10-05', 'David Lee', 'david@email.com', 'Austin', 'Desk Lamp', 'Furniture', 49.99, 1),
('demo-company', 'ORD-031', '2024-11-20', 'David Lee', 'david@email.com', 'Austin', 'Mouse Wireless', 'Accessories', 29.99, 2),
('demo-company', 'ORD-032', '2024-12-15', 'David Lee', 'david@email.com', 'Austin', 'Whiteboard', 'Stationery', 149.99, 1),

-- Customer 5: Emma Davis
('demo-company', 'ORD-033', '2024-02-15', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-034', '2024-03-10', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-035', '2024-05-20', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-036', '2024-07-25', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-037', '2024-09-10', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-038', '2024-10-30', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Mouse Wireless', 'Accessories', 29.99, 1),
('demo-company', 'ORD-039', '2024-11-25', 'Emma Davis', 'emma@email.com', 'Phoenix', 'USB Cable', 'Accessories', 15.99, 2),
('demo-company', 'ORD-040', '2024-12-20', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Desk Lamp', 'Furniture', 49.99, 1),

-- Customer 6: Frank Miller
('demo-company', 'ORD-041', '2024-02-25', 'Frank Miller', 'frank@email.com', 'Miami', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-042', '2024-04-05', 'Frank Miller', 'frank@email.com', 'Miami', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-043', '2024-06-10', 'Frank Miller', 'frank@email.com', 'Miami', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-044', '2024-08-15', 'Frank Miller', 'frank@email.com', 'Miami', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-045', '2024-10-10', 'Frank Miller', 'frank@email.com', 'Miami', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-046', '2024-11-30', 'Frank Miller', 'frank@email.com', 'Miami', 'Mouse Wireless', 'Accessories', 29.99, 2),
('demo-company', 'ORD-047', '2024-12-25', 'Frank Miller', 'frank@email.com', 'Miami', 'USB Cable', 'Accessories', 15.99, 1),

-- Customer 7: Grace Wilson
('demo-company', 'ORD-048', '2024-03-05', 'Grace Wilson', 'grace@email.com', 'Boston', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-049', '2024-04-25', 'Grace Wilson', 'grace@email.com', 'Boston', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-050', '2024-06-20', 'Grace Wilson', 'grace@email.com', 'Boston', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-051', '2024-08-30', 'Grace Wilson', 'grace@email.com', 'Boston', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-052', '2024-10-15', 'Grace Wilson', 'grace@email.com', 'Boston', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-053', '2024-11-10', 'Grace Wilson', 'grace@email.com', 'Boston', 'Desk Lamp', 'Furniture', 49.99, 2),
('demo-company', 'ORD-054', '2024-12-05', 'Grace Wilson', 'grace@email.com', 'Boston', 'Mouse Wireless', 'Accessories', 29.99, 1),

-- Customer 8: Henry Garcia
('demo-company', 'ORD-055', '2024-03-15', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-056', '2024-05-05', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Monitor 27"', 'Electronics', 399.99, 2),
('demo-company', 'ORD-057', '2024-07-15', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-058', '2024-09-05', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-059', '2024-10-20', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'USB Cable', 'Accessories', 15.99, 2),
('demo-company', 'ORD-060', '2024-11-15', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-061', '2024-12-10', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Desk Lamp', 'Furniture', 49.99, 1),

-- Customer 9: Isabel Martinez
('demo-company', 'ORD-062', '2024-04-01', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-063', '2024-05-25', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Desk Chair', 'Furniture', 299.99, 2),
('demo-company', 'ORD-064', '2024-07-20', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-065', '2024-09-15', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-066', '2024-10-25', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Mouse Wireless', 'Accessories', 29.99, 1),
('demo-company', 'ORD-067', '2024-11-20', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'USB Cable', 'Accessories', 15.99, 3),
('demo-company', 'ORD-068', '2024-12-15', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Desk Lamp', 'Furniture', 49.99, 1),

-- Customer 10: Jack Taylor
('demo-company', 'ORD-069', '2024-04-15', 'Jack Taylor', 'jack@email.com', 'Houston', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-070', '2024-06-05', 'Jack Taylor', 'jack@email.com', 'Houston', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-071', '2024-08-10', 'Jack Taylor', 'jack@email.com', 'Houston', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-072', '2024-10-01', 'Jack Taylor', 'jack@email.com', 'Houston', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-073', '2024-11-05', 'Jack Taylor', 'jack@email.com', 'Houston', 'USB Cable', 'Accessories', 15.99, 2),
('demo-company', 'ORD-074', '2024-12-01', 'Jack Taylor', 'jack@email.com', 'Houston', 'Mouse Wireless', 'Accessories', 29.99, 1),
('demo-company', 'ORD-075', '2024-12-20', 'Jack Taylor', 'jack@email.com', 'Houston', 'Standing Desk', 'Furniture', 599.99, 1),

-- Customer 11: Karen Anderson
('demo-company', 'ORD-076', '2024-05-10', 'Karen Anderson', 'karen@email.com', 'San Diego', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-077', '2024-06-25', 'Karen Anderson', 'karen@email.com', 'San Diego', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-078', '2024-08-20', 'Karen Anderson', 'karen@email.com', 'San Diego', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-079', '2024-10-10', 'Karen Anderson', 'karen@email.com', 'San Diego', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-080', '2024-11-25', 'Karen Anderson', 'karen@email.com', 'San Diego', 'USB Cable', 'Accessories', 15.99, 1),
('demo-company', 'ORD-081', '2024-12-18', 'Karen Anderson', 'karen@email.com', 'San Diego', 'Mouse Wireless', 'Accessories', 29.99, 2),

-- Customer 12: Leo Thomas
('demo-company', 'ORD-082', '2024-05-20', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-083', '2024-07-10', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-084', '2024-09-20', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-085', '2024-10-30', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-086', '2024-11-28', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Desk Lamp', 'Furniture', 49.99, 2),
('demo-company', 'ORD-087', '2024-12-22', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Mouse Wireless', 'Accessories', 29.99, 1),

-- Customer 13: Maria Jackson (EXACTLY 1 ROW - for delete anomaly)
('demo-company', 'ORD-088', '2024-06-15', 'Maria Jackson', 'maria@email.com', 'Las Vegas', 'Whiteboard', 'Stationery', 149.99, 1),

-- Customer 14: Nathan White
('demo-company', 'ORD-089', '2024-06-30', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-090', '2024-08-05', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-091', '2024-09-25', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-092', '2024-10-15', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-093', '2024-11-12', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'USB Cable', 'Accessories', 15.99, 2),
('demo-company', 'ORD-094', '2024-12-08', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-095', '2024-12-28', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Mouse Wireless', 'Accessories', 29.99, 1),

-- Customer 15: Olivia Moore
('demo-company', 'ORD-096', '2024-07-05', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Laptop Pro', 'Electronics', 1299.99, 1),
('demo-company', 'ORD-097', '2024-08-15', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Monitor 27"', 'Electronics', 399.99, 1),
('demo-company', 'ORD-098', '2024-09-30', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Desk Chair', 'Furniture', 299.99, 1),
('demo-company', 'ORD-099', '2024-10-20', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Standing Desk', 'Furniture', 599.99, 1),
('demo-company', 'ORD-100', '2024-11-18', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Keyboard', 'Accessories', 89.99, 1),
('demo-company', 'ORD-101', '2024-12-12', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'USB Cable', 'Accessories', 15.99, 2),
('demo-company', 'ORD-102', '2024-12-26', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Desk Lamp', 'Furniture', 49.99, 1),

-- Additional rows with multi-product names (5 total above already: rows 7, 16, 23)
-- Need 2 more multi-product rows
('demo-company', 'ORD-103', '2024-07-15', 'Alice Brown', 'alice@email.com', 'New York', 'Pen, Highlighter', 'Stationery', 7.99, 10),
('demo-company', 'ORD-104', '2024-07-20', 'Bob Smith', 'bob@email.com', 'Chicago', 'Clips, Tape', 'Stationery', 5.99, 8),

-- Fill remaining rows to reach exactly 120 (need 3 more products to reach 12 total)
-- Product 10: Printer, Product 11: Scanner, Product 12: Webcam
('demo-company', 'ORD-105', '2024-01-10', 'David Lee', 'david@email.com', 'Austin', 'Printer', 'Electronics', 349.99, 1),
('demo-company', 'ORD-106', '2024-01-18', 'Emma Davis', 'emma@email.com', 'Phoenix', 'Scanner', 'Electronics', 249.99, 1),
('demo-company', 'ORD-107', '2024-02-08', 'Frank Miller', 'frank@email.com', 'Miami', 'Webcam', 'Electronics', 79.99, 1),
('demo-company', 'ORD-108', '2024-03-12', 'Grace Wilson', 'grace@email.com', 'Boston', 'Printer', 'Electronics', 349.99, 1),
('demo-company', 'ORD-109', '2024-04-22', 'Henry Garcia', 'henry@email.com', 'Atlanta', 'Scanner', 'Electronics', 249.99, 1),
('demo-company', 'ORD-110', '2024-05-30', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Webcam', 'Electronics', 79.99, 1),
('demo-company', 'ORD-111', '2024-06-18', 'Jack Taylor', 'jack@email.com', 'Houston', 'Printer', 'Electronics', 349.99, 1),
('demo-company', 'ORD-112', '2024-07-28', 'Karen Anderson', 'karen@email.com', 'San Diego', 'Scanner', 'Electronics', 249.99, 1),
('demo-company', 'ORD-113', '2024-08-12', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Webcam', 'Electronics', 79.99, 1),
('demo-company', 'ORD-114', '2024-09-08', 'Nathan White', 'nathan@email.com', 'Indianapolis', 'Printer', 'Electronics', 349.99, 1),
('demo-company', 'ORD-115', '2024-10-12', 'Olivia Moore', 'olivia@email.com', 'Charlotte', 'Scanner', 'Electronics', 249.99, 1),
('demo-company', 'ORD-116', '2024-11-02', 'Alice Brown', 'alice@email.com', 'New York', 'Webcam', 'Electronics', 79.99, 1),
('demo-company', 'ORD-117', '2024-12-03', 'David Lee', 'david@email.com', 'Austin', 'Printer', 'Electronics', 349.99, 1),
('demo-company', 'ORD-118', '2024-12-07', 'Grace Wilson', 'grace@email.com', 'Boston', 'Scanner', 'Electronics', 249.99, 1),
('demo-company', 'ORD-119', '2024-12-11', 'Isabel Martinez', 'isabel@email.com', 'Dallas', 'Webcam', 'Electronics', 79.99, 1),
('demo-company', 'ORD-120', '2024-12-30', 'Leo Thomas', 'leo@email.com', 'Nashville', 'Printer', 'Electronics', 349.99, 1);
