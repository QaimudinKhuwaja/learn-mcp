import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * DELIBERATELY BAD TOOL DESIGN - DO NOT USE
 * This is an example of poor tool design for educational purposes.
 * See COMPARISON.md for why this is bad vs the good create_note tool.
 */

// BAD: Vague, unclear input schema with no constraints or descriptions
const BadNoteInputSchema = z.object({
  t: z.string(), // BAD: Single letter parameter name
  c: z.string(), // BAD: Single letter parameter name
});

// BAD: No output schema at all

/**
 * BAD: This function demonstrates poor tool design but is NOT registered.
 * It exists only for comparison purposes.
 */
export function registerBadNoteTool(
  server: McpServer,
  kv: KVNamespace
): void {
  server.registerTool(
    "note", // BAD: Vague name - what does this do with notes?
    {
      // BAD: No description at all
      inputSchema: BadNoteInputSchema,
      // BAD: No outputSchema
      // BAD: No annotations (should this be read-only? destructive?)
    },
    async ({ t, c }) => {
      // BAD: No try/catch - will throw if KV fails
      const id = Date.now().toString(); // BAD: Weak ID generation
      const note = {
        id,
        title: t,
        content: c,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await kv.put(`note:${id}`, JSON.stringify(note));

      // BAD: Returns minimal text with no structured content
      // BAD: No validation of output
      // BAD: Unclear success message
      return {
        content: [
          {
            type: "text" as const,
            text: `ok ${id}`, // BAD: Cryptic message, no guidance
          },
        ],
        // BAD: No structuredContent for programmatic access
      };
      // BAD: No error handling - if anything fails, it throws
    }
  );
}
