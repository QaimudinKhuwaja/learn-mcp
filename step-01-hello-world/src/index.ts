import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server.js";

/**
 * Cloudflare Worker entry point.
 * Creates the MCP handler once at module level with a factory function.
 * The factory creates a fresh McpServer instance per request.
 */
const handler = createMcpHandler(createServer);

export default {
  fetch: handler,
};
