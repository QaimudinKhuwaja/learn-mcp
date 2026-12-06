# Test Prompts for Claude Desktop and ChatGPT

After configuring your MCP server in Claude Desktop or ChatGPT, try these prompts:

---

## Prompt 1: Explain the Schema

```
Can you show me what database tables are available for our business data? 
I need to understand the structure before running any queries.
```

**Expected behavior:** 
- Uses `describe_schema` tool
- Shows customer, product, sale, and flat_sales tables
- Explains columns, primary keys, and foreign key relationships
- Notes the difference between normalized and denormalized designs

---

## Prompt 2: Monthly Revenue Trend

```
What's our monthly revenue trend over the past year? 
I need to see revenue and transaction counts by month.
```

**Expected behavior:**
- Uses `answer_business_question` with question="monthly_revenue"
- Returns monthly breakdown of revenue and transaction counts
- Presents data in a formatted table

---

## Prompt 3: Top Performing Products

```
Which products are our best sellers? 
I want to see the top 10 by revenue, including how many units we've sold.
```

**Expected behavior:**
- Uses `answer_business_question` with question="top_products"
- Returns top 10 products ranked by total revenue
- Shows product name, category, units sold, and revenue

---

## Prompt 4: Customer Spending Analysis

```
Who are our highest-value customers? 
Show me the top customers by total spending and how many times they've purchased.
```

**Expected behavior:**
- Uses `answer_business_question` with question="top_customers"
- Returns top customers with purchase counts and total spent
- Includes customer region information

---

## Prompt 5: Data Quality Issue - Customer Region Mismatch

```
I'm seeing some inconsistencies in our old reporting spreadsheet. 
Can you check if there are any differences between our normalized database 
and the flat_sales staging table? Specifically, I'm concerned about 
customer information being duplicated or inconsistent. 

Compare the top customers between both designs and tell me if you find 
any data quality issues.
```

**Expected behavior:**
- Uses `compare_designs` with question="top_customers"
- Detects that Acme Corp appears with two different regions in flat_sales:
  - "North America" in one transaction
  - "South America" in another transaction
- Reports this as a data quality anomaly
- Explains that the normalized design prevents this issue through referential integrity
- Recommends refreshing the flat_sales table from the normalized source

**Alternative shorter version:**
```
Why does our old spreadsheet show Acme Corp in two different regions? 
Can you compare the customer data between our database and the staging table?
```

---

## Advanced Prompts to Try

### Revenue by Product Category
```
Break down our revenue by product category. 
How many different products do we have in each category?
```
(Uses `answer_business_question` with `revenue_by_category`)

### Regional Performance
```
Which regions are generating the most revenue? 
Show me customer count and transaction volume by region.
```
(Uses `answer_business_question` with `revenue_by_region`)

### Schema-Aware Question
```
Before I ask about sales data, can you first check what tables exist 
and explain the difference between the 'sale' table and 'flat_sales' table?
```
(Uses `describe_schema` first, then can follow up with business questions)

### Multi-Step Analysis
```
I need a comprehensive sales report:
1. First show me the database schema
2. Then analyze monthly revenue trends
3. Finally, check if there are any data integrity issues by comparing 
   the normalized and flat designs
```
(Uses all three tools in sequence: `describe_schema`, `answer_business_question`, `compare_designs`)

---

## Expected Tool Usage

The model should:
- **Never** try to write raw SQL
- **Always** use `describe_schema` first if unsure about data structure
- Use `answer_business_question` for the 10 predefined business queries
- Use `compare_designs` when asked about data consistency or when comparing designs
- Understand that all tools are read-only and scoped to the user's organization

## Notes

- All queries are automatically scoped to your organization ID
- The model cannot inject arbitrary SQL - only use predefined queries
- The `readOnlyHint: true` flag tells the model these are safe read operations
- Rich descriptions guide the model on when to use each tool
