import { McpServer } from "@modelcontextprotocol/server";
import { Env } from "./env.js";
import { registerListNotesTool } from "./tools/list-notes.js";
import { registerGetNoteTool } from "./tools/get-note.js";
import { registerCreateNoteTool } from "./tools/create-note.js";
import { registerDeleteNoteTool } from "./tools/delete-note.js";

/**
 * Factory function that creates a fresh MCP server instance per request.
 * This is called by the handler on every request to maintain stateless behavior.
 *
 * @param env - Worker environment bindings (KV namespaces, etc.) passed via closure
 * @returns A configured McpServer with all tools registered
 */
export function createServer(env: Env): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-02",
    version: "1.0.0",
    description: "MCP server with persistent notes storage in Workers KV",
  });

  // Register all notes tools with KV access
  registerListNotesTool(server, env.NOTES);
  registerGetNoteTool(server, env.NOTES);
  registerCreateNoteTool(server, env.NOTES);
  registerDeleteNoteTool(server, env.NOTES);

  return server;
}
