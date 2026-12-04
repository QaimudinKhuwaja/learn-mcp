import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Input schema for get_note tool.
 * Requires a note ID to retrieve.
 */
const GetNoteInputSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(100)
    .describe(
      "The unique identifier of the note to retrieve. Use list_notes to find available note IDs."
    ),
});

/**
 * Output schema for get_note tool.
 * Returns the complete note with all fields.
 */
const GetNoteOutputSchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  createdAt: z.string().describe("ISO 8601 timestamp"),
  updatedAt: z.string().describe("ISO 8601 timestamp"),
});

/**
 * Structure of a note stored in KV
 */
interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Registers the get_note tool with the MCP server.
 * Retrieves the full content of a specific note by its ID.
 * Use this when the user wants to read a note's content.
 *
 * @param server - The McpServer instance to register the tool with
 * @param kv - The KV namespace binding for persistent storage
 */
export function registerGetNoteTool(
  server: McpServer,
  kv: KVNamespace
): void {
  server.registerTool(
    "get_note",
    {
      description:
        "Get the full content of a specific note by its ID. Use this when the user wants to read or view a note's details.",
      inputSchema: GetNoteInputSchema,
      outputSchema: GetNoteOutputSchema,
      annotations: {
        readOnlyHint: true,
      },
    },
    async ({ id }) => {
      try {
        const note = await kv.get<Note>(`note:${id}`, "json");

        if (!note) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Note with ID "${id}" not found. Use list_notes to see available notes.`,
              },
            ],
            isError: true,
          };
        }

        const summary = `# ${note.title}\n\n${note.content}\n\n---\nCreated: ${new Date(note.createdAt).toLocaleString()}\nLast updated: ${new Date(note.updatedAt).toLocaleString()}\nID: ${note.id}`;

        // Structured content for programmatic access
        const structuredContent = {
          id: note.id,
          title: note.title,
          content: note.content,
          createdAt: note.createdAt,
          updatedAt: note.updatedAt,
        };

        return {
          content: [
            {
              type: "text" as const,
              text: summary,
            },
          ],
          structuredContent,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error retrieving note: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
