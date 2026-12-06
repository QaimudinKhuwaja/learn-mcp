import { McpServer, type ServerNotifier } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { AuthContext } from "../index.js";

/**
 * Input schema for create_note tool.
 * Requires a title and content for the new note.
 */
const CreateNoteInputSchema = z.object({
  title: z
    .string()
    .min(1, "Title must not be empty")
    .max(200, "Title must be 200 characters or less")
    .describe(
      "A short, descriptive title for the note (1-200 characters). Make it clear and searchable."
    ),
  content: z
    .string()
    .min(1, "Content must not be empty")
    .max(50000, "Content must be 50,000 characters or less")
    .describe(
      "The main content of the note (1-50,000 characters). Can contain multiple paragraphs, lists, code, etc."
    ),
});

/**
 * Output schema for create_note tool.
 * Returns the newly created note with all fields.
 */
const CreateNoteOutputSchema = z.object({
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
 * Generate a URL-safe random ID for a note
 */
function generateNoteId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

/**
 * Registers the create_note tool with the MCP server.
 * Creates a new note owned by the authenticated user.
 * Use this when the user wants to save information for later.
 *
 * @param server - The McpServer instance to register the tool with
 * @param kv - The KV namespace binding for persistent storage
 * @param notify - Notification controls for sending list_changed notifications
 * @param authContext - Authenticated user context for scoping
 */
export function registerCreateNoteTool(
  server: McpServer,
  kv: KVNamespace,
  notify: ServerNotifier,
  authContext: AuthContext
): void {
  server.registerTool(
    "create_note",
    {
      description:
        "Create a new note with a title and content. Use this when the user wants to save information, ideas, tasks, or any text for later retrieval.",
      inputSchema: CreateNoteInputSchema,
      outputSchema: CreateNoteOutputSchema,
    },
    async ({ title, content }) => {
      try {
        const id = generateNoteId();
        const now = new Date().toISOString();

        const note: Note = {
          id,
          title,
          content,
          createdAt: now,
          updatedAt: now,
        };

        // Store in KV with scoped key
        const key = `org:${authContext.orgId}:user:${authContext.userId}:note:${id}`;
        await kv.put(key, JSON.stringify(note));

        // Notify clients that the resource list has changed
        notify.resourcesChanged();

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
              text: `✓ Note created successfully!\n\nTitle: ${title}\nID: ${id}\nCreated: ${new Date(now).toLocaleString()}\n\nUse get_note with ID "${id}" to retrieve it later.`,
            },
          ],
          structuredContent,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error creating note: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
