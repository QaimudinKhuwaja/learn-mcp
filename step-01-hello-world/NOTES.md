https://learn-mcp-step-01.qaimudin-khuwaja.workers.dev/mcp

# Step 01: Hello World MCP Server

## Live Server

**Deployed MCP endpoint:**
```
https://learn-mcp-step-01.qaimudin-khuwaja.workers.dev/mcp
```

Opening this URL in a browser shows "Method not allowed". That is expected: the server answers POST requests from MCP clients, not a browser GET.

---

## What This Server Does

A minimal remote MCP server with two tools:

- **`greet`** - Takes a required `name` parameter and returns a personalized greeting
- **`get_time`** - Takes an optional IANA `timezone` parameter (defaults to UTC) and returns the current date/time

Built with:
- TypeScript 7
- MCP SDK v2 (`@modelcontextprotocol/server` 2.4.0)
- Cloudflare Workers with stateless Streamable HTTP transport
- Vitest for concurrent request isolation testing

---

## Local Development

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Locally

```bash
npm run dev
```

This starts Wrangler's local dev server. The MCP endpoint will be available at:
```
http://localhost:8787/mcp
```

### 3. Run Tests

```bash
npm test
```

This runs Vitest tests that verify:
- 20 concurrent `greet` requests don't mix names (proves stateless per-request isolation)
- Each response contains its own name and none of the other 19 names
- The server correctly parses Server-Sent Events (SSE) responses

For a single test run (non-watch mode):
```bash
npx vitest run
```

### 4. Type Check

```bash
npm run typecheck
```

This generates Cloudflare Worker types from `wrangler.toml` and runs TypeScript compiler checks.

---

## Testing with MCP Inspector

[MCP Inspector](https://github.com/modelcontextprotocol/inspector) is a visual debugging tool for MCP servers.

### Open the Inspector

```bash
npx @modelcontextprotocol/inspector
```

In the Inspector, add a new server, choose the **Streamable HTTP** transport, and enter the server URL:
- Local: `http://localhost:8787/mcp`
- Deployed: `https://learn-mcp-step-01.qaimudin-khuwaja.workers.dev/mcp`

Then connect and open the Tools tab. You can:
- See available tools (`greet`, `get_time`)
- Call tools with different parameters
- Inspect JSON-RPC requests and responses

### Test the Tools

**Test `greet`:**
```json
{
  "name": "Alice"
}
```

Expected response:
```
Hello, Alice! Welcome to the MCP server. It's great to have you here!
```

**Test `get_time` (UTC):**
```json
{}
```

**Test `get_time` (with timezone):**
```json
{
  "timezone": "America/New_York"
}
```

**Test invalid timezone (error handling):**
```json
{
  "timezone": "Invalid/Timezone"
}
```

---

## Deployment

### 1. Login to Cloudflare

First time only:

```bash
npx wrangler login
```

This opens your browser to authenticate with your Cloudflare account.

### 2. Deploy

```bash
npm run deploy
```

Wrangler prints the deployed URL:
```
https://learn-mcp-step-01.qaimudin-khuwaja.workers.dev
```

Your **MCP endpoint** is that URL with `/mcp` added at the end.

### 3. Test the Deployed Server

Use the MCP Inspector with the deployed `/mcp` URL (see above), or test with curl:

```bash
curl -X POST https://learn-mcp-step-01.qaimudin-khuwaja.workers.dev/mcp \
  -H "Content-Type: application/json" \
  -H "Host: learn-mcp-step-01.qaimudin-khuwaja.workers.dev" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "greet",
      "arguments": { "name": "World" }
    }
  }'
```

---

## Architecture Notes

### Stateless Per-Request Pattern

The server uses a **factory pattern** to create a fresh `McpServer` instance per request:

```typescript
// src/index.ts - handler created once at module level
const handler = createMcpHandler(createServer);

// src/server.ts - factory called per request
export function createServer(): McpServer {
  const server = new McpServer({ ... });
  registerGreetTool(server);
  registerGetTimeTool(server);
  return server;
}
```

**Why this matters:**

The handler is created once, but the factory builds a new `McpServer` and registers the tools on every request. Nothing about a request is kept in module scope, so any copy of the Worker can answer any request. Anything that must last between calls would go in a store (KV, D1, Neon or a Durable Object), never in memory.

### Transport Format

The server returns responses in **Server-Sent Events (SSE)** format:

```
event: message
data: {"result": {...}, "jsonrpc": "2.0", "id": 1}
```

This is Streamable HTTP transport. Clients must accept both `application/json` and `text/event-stream`.

---

## Project Structure

```
step-01-hello-world/
├── src/
│   ├── index.ts           # Cloudflare Worker entry point
│   ├── server.ts          # MCP server factory (per-request)
│   ├── index.test.ts      # Vitest concurrent isolation tests
│   └── tools/
│       ├── greet.ts       # greet tool implementation
│       └── get-time.ts    # get_time tool implementation
├── package.json
├── tsconfig.json
├── wrangler.toml          # Cloudflare Worker config
└── vitest.config.ts       # Vitest + Cloudflare plugin
```

---

## Common Issues

**"Missing Host header" error:**
- The handler validates the `Host` header for DNS rebinding protection
- Always include a `Host` header in requests

**"Not Acceptable" error:**
- The server requires clients to accept both `application/json` and `text/event-stream`
- Include: `Accept: application/json, text/event-stream`

**Tests fail with "User10 contains User1":**
- Fixed by checking for exact greeting patterns (`Hello, User10!`) instead of bare name strings
- The current test handles substring collisions

---

## Reflection

- What I learned: A remote MCP server on Cloudflare Workers is stateless. The handler is created once, but a factory builds a fresh McpServer on every request, so nothing is kept in module scope and any copy of the Worker can answer any request. I also learned to check real package versions on my own machine (npm view) instead of trusting what an AI writes from memory.
- What was hard and how I got past it: Claude wrote versions and APIs from old memory (agents@^6 did not exist, TypeScript 5.7.2 instead of 7, and the v1 server.tool instead of registerTool), and its sandbox could not reach npm or the docs. I fixed this by running npm view on Windows, giving Claude the real versions, and making it read the type definitions in node_modules. The Vitest test then failed one error at a time (missing ./config export, 406 Not Acceptable, Missing Host header, and "User10 contains User1"), and I got through each by reading the error message and the real server response before changing anything.
- What I will learn next on my own: How Streamable HTTP and SSE responses work in detail, and how the MCP SDK and createMcpHandler behave when two requests arrive at the same time, by reading their source code myself.