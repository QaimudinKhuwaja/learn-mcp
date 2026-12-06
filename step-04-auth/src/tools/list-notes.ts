import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { AuthContext } from "../index.js";

/**
 * Input schema for list_notes tool.
 * No parameters required - lists all available notes.
 */
const ListNotesInputSchema = z.object({});

/**
 * Output schema for list_notes tool.
 * Returns an array of note summaries with metadata.
 */
const ListNotesOutputSchema = z.object({
  notes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      createdAt: z.string().describe("ISO 8601 timestamp"),
    })
  ),
  totalCount: z.number().int().nonnegative(),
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
 * Registers the list_notes tool with the MCP server.
 * Returns a list of all notes owned by the authenticated user.
 * Use this when the user wants to see what notes exist.
 *
 * @param server - The McpServer instance to register the tool with
 * @param kv - The KV namespace binding for persistent storage
 * @param authContext - Authenticated user context for scoping
 */
export function registerListNotesTool(
  server: McpServer,
  kv: KVNamespace,
  authContext: AuthContext
): void {
  server.registerTool(
    "list_notes",
    {
      description:
        "List all your notes. Returns note IDs, titles, and timestamps. Use this when the user wants to see what notes exist or needs to find a note ID.",
      inputSchema: ListNotesInputSchema,
      outputSchema: ListNotesOutputSchema,
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      try {
        // List only this user's notes with scoped prefix
        const prefix = `org:${authContext.orgId}:user:${authContext.userId}:note:`;
        const { keys } = await kv.list({ prefix });

        if (keys.length === 0) {
          const structuredContent = { notes: [], totalCount: 0 };
          return {
            content: [
              {
                type: "text" as const,
                text: "No notes found. Create your first note with create_note.",
              },
            ],
            structuredContent,
          };
        }

        // Fetch all notes to get their metadata
        const notes = await Promise.all(
          keys.map(async (key) => {
            const noteData = await kv.get<Note>(key.name, "json");
            return noteData;
          })
        );

        // Filter out any null results and sort by creation date
        const validNotes = notes
          .filter((note): note is Note => note !== null)
          .sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );

        // Format as text summary
        const summary = `Found ${validNotes.length} note${validNotes.length === 1 ? "" : "s"}:\n\n${validNotes
          .map(
            (note, i) =>
              `${i + 1}. ${note.title}\n   ID: ${note.id}\n   Created: ${new Date(note.createdAt).toLocaleString()}`
          )
          .join("\n\n")}`;

        // Structured content for programmatic access
        const structuredContent = {
          notes: validNotes.map((note) => ({
            id: note.id,
            title: note.title,
            createdAt: note.createdAt,
          })),
          totalCount: validNotes.length,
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
              text: `Error listing notes: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
