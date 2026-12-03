import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Input schema for the greet tool.
 * Requires a name to personalize the greeting.
 */
const GreetInputSchema = z.object({
  name: z.string().min(1).describe("The name of the person to greet"),
});

/**
 * Registers the greet tool with the MCP server.
 * Returns a friendly, personalized greeting.
 *
 * @param server - The McpServer instance to register the tool with
 */
export function registerGreetTool(server: McpServer): void {
  server.registerTool(
    "greet",
    {
      description: "Generate a friendly, personalized greeting for the given name",
      inputSchema: GreetInputSchema,
    },
    async ({ name }) => {
      return {
        content: [
          {
            type: "text" as const,
            text: `Hello, ${name}! Welcome to the MCP server. It's great to have you here!`,
          },
        ],
      };
    }
  );
}
