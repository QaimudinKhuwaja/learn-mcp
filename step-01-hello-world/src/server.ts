import { McpServer } from "@modelcontextprotocol/server";
import { registerGreetTool } from "./tools/greet.js";
import { registerGetTimeTool } from "./tools/get-time.js";

/**
 * Factory function that creates a fresh MCP server instance per request.
 * This is called by the handler on every request to maintain stateless behavior.
 *
 * @returns A configured McpServer with all tools registered
 */
export function createServer(): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-01",
    version: "1.0.0",
    description: "A minimal MCP server with greet and get_time tools",
  });

  // Register both tools
  registerGreetTool(server);
  registerGetTimeTool(server);

  return server;
}
