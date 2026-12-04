import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.js";
import { Env } from "./env.js";

/**
 * Cloudflare Worker entry point.
 * The handler is created per-request with access to the Worker's env bindings
 * via closure, since McpRequestContext doesn't include env.
 */
export default {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Create handler with factory that closes over env
    const handler = createMcpHandler(() => createServer(env));
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
