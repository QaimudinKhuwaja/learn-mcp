https://learn-mcp-step-05.qaimudin-khuwaja.workers.dev/mcp

## Walkthrough: From Flat Data to Normalized Database

### Starting Point: Flat Sales Table (staging.flat_sales)

Created a denormalized spreadsheet-style table with **120 rows** representing order lines. Each row repeated customer details (name, email, city) and product details (name, category, price) for every order line. This is how data often comes from spreadsheets or CSV exports.

**Migration:** `001_flat_sales.sql`

---

### Anomaly Demonstrations

Ran three demonstrations to show why the flat structure is problematic:

1. **Update Anomaly** - Changed Alice Brown's city on one row. Result: Alice now has 2 different cities in the database (New York and Los Angeles). To update a customer's city correctly, you'd need to update every row, and missing even one creates inconsistency.

2. **Insert Anomaly** - Tried to add a new product "Wireless Keyboard" to the catalog. Problem: Can't add a product without creating a fake order with fake customer details. Products can't exist independently.

3. **Delete Anomaly** - Deleted Maria Jackson's only order. Result: All of Maria's customer information (name, email, city) disappeared from the database. Deleting an order shouldn't delete the customer.

**Script:** `db/anomaly_demos.sql`, run with `npm run db:anomalies`

---

### First Normal Form (1NF)

**Rule:** Each cell must contain only one atomic value (no comma-separated values, no repeating groups).

**Violations:** 5 rows had comma-separated product names:
- ORD-007: "Notebook, Pen"
- ORD-016: "Paper, Stapler"
- ORD-023: "Markers, Eraser"
- ORD-103: "Pen, Highlighter"
- ORD-104: "Clips, Tape"

**Solution:** Split each comma-separated row into 2 separate rows, one per product.

**Result:** 120 rows became **125 rows** (5 violations × 2 products = 10 rows, minus original 5 = net +5)

**Migration:** `002_1nf.sql` → creates `staging.flat_sales_1nf`

---

### Second Normal Form (2NF)

**Rule:** Satisfy 1NF + eliminate partial dependencies (all non-key attributes must depend on the ENTIRE primary key, not just part of it).

**Composite key:** (order_id, product_name)

**Violations (partial dependencies):**
- `product_category` and `product_price` depend only on `product_name` (not on order_id)
- `order_date`, `customer_name`, `customer_email`, `customer_city` depend only on `order_id` (not on product_name)
- Only `quantity` depends on the full composite key

**Solution:** Split into 3 tables:
1. `staging.products_2nf` - product attributes (21 products)
2. `staging.orders_2nf` - order/customer attributes (120 orders)
3. `staging.order_lines_2nf` - the many-to-many relationship (125 rows)

**Migration:** `003_2nf.sql`

---

### Third Normal Form (3NF)

**Rule:** Satisfy 2NF + eliminate transitive dependencies (no non-key column depends on another non-key column).

**Transitive dependencies:**
1. `order_id` → `customer_email` → (`customer_name`, `customer_city`)
   - Customer details depend on the email, not directly on the order
2. `product_name` → `product_category`
   - Category depends on the product, should be stored independently

**Solution:** Extract into 5 final normalized tables:

1. **categories** (4 rows)
   - `org_id`, `category_id` (PK)
   - `name`

2. **customers** (15 rows)
   - `org_id`, `customer_id` (PK)
   - `name`, `email` (unique), `city`
   - For customers with multiple cities (Bob Smith, Carol White), used city from most recent order

3. **products** (21 rows)
   - `org_id`, `product_id` (PK)
   - `category_id` (FK), `name` (unique), `price`

4. **orders** (120 rows)
   - `org_id`, `order_id` (PK, text format ORD-001)
   - `customer_id` (FK), `order_date`

5. **order_items** (125 rows)
   - `org_id`, `order_id`, `product_id` (composite PK)
   - `quantity`, `unit_price`

**Why unit_price is copied:** Prices change over time. `unit_price` captures what the customer actually paid at the time of sale. If we only stored `product_id` and joined to `products.price`, historical orders would show today's price, not the original sale price. This is deliberate, justified denormalization for temporal data.

**Total revenue:** $40,691.87 (sum of quantity × unit_price across all order_items)

**Migration:** `004_3nf.sql` → creates tables in `public` schema, loads demo-company data

---

## Entity Relationship Diagram

```mermaid
erDiagram
    CATEGORIES ||--o{ PRODUCTS : "has"
    CUSTOMERS ||--o{ ORDERS : "places"
    ORDERS ||--o{ ORDER_ITEMS : "contains"
    PRODUCTS ||--o{ ORDER_ITEMS : "ordered_in"
    
    CATEGORIES {
        text org_id PK
        int category_id PK
        text name
    }
    
    CUSTOMERS {
        text org_id PK
        int customer_id PK
        text name
        text email UK
        text city
    }
    
    PRODUCTS {
        text org_id PK
        int product_id PK
        int category_id FK
        text name UK
        numeric price
    }
    
    ORDERS {
        text org_id PK
        text order_id PK
        int customer_id FK
        date order_date
    }
    
    ORDER_ITEMS {
        text org_id PK
        text order_id PK,FK
        int product_id PK,FK
        int quantity
        numeric unit_price
    }
```

**Note:** Every primary key and foreign key includes `org_id` for multi-tenant isolation.

---

## Practice:
 1 C, 2 A, 3 D, 4 B, 5 A, 6 C, 7 B, 8 D, 9 A, 10 C, 11 D, 12 C, 13 B, 14 B, 15 A
---

## Reflection:

What I learned:

I learned how to design a relational database, create tables, and connect them using primary keys and foreign keys. I also learned about 1NF, 2NF, and 3NF, and why database normalization is important.

What was hard and how I got past it:

Setting up the database, fixing errors, and connecting the MCP server was challenging. I solved these problems by checking errors, debugging the code, and testing step by step.

What I will learn next on my own:

I will learn more about SQL queries, database relationships, joins, and how to build better database-powered applications.
