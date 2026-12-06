# Step 04 Deployment Guide

## 1. Apply D1 Migrations

Apply both migrations to your D1 database:

```powershell
cd C:\Users\Aaman\Desktop\learn-mcp\step-04-auth
npx wrangler d1 migrations apply learn-mcp-step-04-auth --local
npx wrangler d1 migrations apply learn-mcp-step-04-auth --remote
```

## 2. Set Secrets

Generate and set the BETTER_AUTH_SECRET:

```powershell
# Generate a random secret (PowerShell)
$secret = -join ((65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object {[char]$_})
echo $secret

# Set the secret in Cloudflare
npx wrangler secret put BETTER_AUTH_SECRET
# When prompted, paste the generated secret

# Set the base URL (replace with your actual worker URL after first deploy)
# After deployment, update this to your actual worker URL
npx wrangler secret put BETTER_AUTH_URL
# Enter: https://learn-mcp-step-04.<your-subdomain>.workers.dev
```

## 3. Deploy

```powershell
npm run deploy
```

## 4. Insert Sample Business Data

After deployment, insert sample data using the D1 console or wrangler:

```powershell
# Insert sample customers
npx wrangler d1 execute learn-mcp-step-04-auth --remote --command "
INSERT INTO customer (id, organizationId, name, email, region, createdAt) VALUES
('cust-001', 'your-org-id', 'Acme Corp', 'contact@acme.example', 'North America', '2024-01-15'),
('cust-002', 'your-org-id', 'TechStart Inc', 'hello@techstart.example', 'Europe', '2024-02-20'),
('cust-003', 'your-org-id', 'Global Solutions', 'info@global.example', 'Asia', '2024-03-10');
"

# Insert sample products
npx wrangler d1 execute learn-mcp-step-04-auth --remote --command "
INSERT INTO product (id, organizationId, name, category, unitPrice, createdAt) VALUES
('prod-001', 'your-org-id', 'Enterprise License', 'Software', 999.00, '2024-01-01'),
('prod-002', 'your-org-id', 'Professional Services', 'Services', 150.00, '2024-01-01'),
('prod-003', 'your-org-id', 'Support Contract', 'Support', 299.00, '2024-01-01');
"

# Insert sample sales (normalized)
npx wrangler d1 execute learn-mcp-step-04-auth --remote --command "
INSERT INTO sale (id, organizationId, customerId, productId, quantity, saleDate, totalAmount, createdAt) VALUES
('sale-001', 'your-org-id', 'cust-001', 'prod-001', 5, '2024-06-15', 4995.00, '2024-06-15'),
('sale-002', 'your-org-id', 'cust-002', 'prod-002', 10, '2024-07-20', 1500.00, '2024-07-20'),
('sale-003', 'your-org-id', 'cust-001', 'prod-003', 3, '2024-08-10', 897.00, '2024-08-10'),
('sale-004', 'your-org-id', 'cust-003', 'prod-001', 2, '2024-09-05', 1998.00, '2024-09-05');
"

# Insert flat_sales with intentional data quality issue (customer region mismatch)
npx wrangler d1 execute learn-mcp-step-04-auth --remote --command "
INSERT INTO flat_sales (id, organizationId, saleDate, customerName, customerEmail, customerRegion, productName, productCategory, unitPrice, quantity, totalAmount, createdAt) VALUES
('flat-001', 'your-org-id', '2024-06-15', 'Acme Corp', 'contact@acme.example', 'North America', 'Enterprise License', 'Software', 999.00, 5, 4995.00, '2024-06-15'),
('flat-002', 'your-org-id', '2024-07-20', 'TechStart Inc', 'hello@techstart.example', 'Europe', 'Professional Services', 'Services', 150.00, 10, 1500.00, '2024-07-20'),
('flat-003', 'your-org-id', '2024-08-10', 'Acme Corp', 'contact@acme.example', 'South America', 'Support Contract', 'Support', 299.00, 3, 897.00, '2024-08-10'),
('flat-004', 'your-org-id', '2024-09-05', 'Global Solutions', 'info@global.example', 'Asia', 'Enterprise License', 'Software', 999.00, 2, 1998.00, '2024-09-05');
"
```

**Note:** Replace `'your-org-id'` with the actual organization ID from your first registered user/organization. You can find this by:
1. Sign up at your worker URL: https://your-worker.workers.dev/auth/signup
2. Query the organization table to get your org ID
3. Update the INSERT commands above

## 5. Test Access

Create a test account and get an OAuth token:

1. Visit: `https://your-worker.workers.dev/auth/signup`
2. Create an account
3. Use the test helper functions or manual OAuth flow to get an access token
4. Configure Claude Desktop or ChatGPT to use your MCP server

---

## Verification

After deployment:
- Check `.well-known/oauth-protected-resource`: https://your-worker.workers.dev/.well-known/oauth-protected-resource
- Check `.well-known/oauth-authorization-server`: https://your-worker.workers.dev/.well-known/oauth-authorization-server
- Verify MCP endpoint requires auth: https://your-worker.workers.dev/mcp
