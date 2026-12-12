# Test Directory: Multi-Tenancy Tests

This directory contains tests specific to Step 07's multi-tenancy features:

- **Tier routing tests**: Verify HYPERDRIVE_SHARED vs HYPERDRIVE_ENTERPRISE selection
- **Tenant isolation tests**: Prove data stays separated between organizations on different tiers
- **Performance tests**: Measure query performance differences between shared and dedicated infrastructure

Tests in this directory run via `npm run test:db` using `vitest.db.config.ts`.

**To add a test:**
1. Create a file ending in `.test.ts` in this directory
2. Import test utilities from `src/test-helpers/`
3. Use the same forTenant pattern as other database tests

**Example:**
```typescript
import { describe, it, expect } from "vitest";
// Your test here
```
