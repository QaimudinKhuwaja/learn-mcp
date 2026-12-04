import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.js";
import { Env } from "./env.js";
import { env } from "cloudflare:workers";

/**
 * Cloudflare Worker entry point.
 * The handler is created once at module level with access to env via cloudflare:workers.
 * The McpServer is created per request via the factory function.
 */
const handler = createMcpHandler(() => createServer(env, handler.notify));

export default {
  fetch(request: Request, _env: Env, ctx: ExecutionContext): Promise<Response> {
    return handler(request, _env, ctx);
  },
} satisfies ExportedHandler<Env>;
