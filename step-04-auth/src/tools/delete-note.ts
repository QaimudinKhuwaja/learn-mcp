import { McpServer, type ServerNotifier } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { AuthContext } from "../index.js";

/**
 * Input schema for delete_note tool.
 * Requires a note ID to delete.
 */
const DeleteNoteInputSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(100)
    .describe(
      "The unique identifier of the note to delete. This action is irreversible. Use list_notes to find note IDs."
    ),
});

/**
 * Output schema for delete_note tool.
 * Returns confirmation of the deletion.
 */
const DeleteNoteOutputSchema = z.object({
  id: z.string(),
  deleted: z.boolean(),
});

/**
 * Registers the delete_note tool with the MCP server.
 * Permanently deletes a note owned by the authenticated user.
 * Use this when the user wants to remove a note they no longer need.
 *
 * @param server - The McpServer instance to register the tool with
 * @param kv - The KV namespace binding for persistent storage
 * @param notify - Notification controls for sending list_changed notifications
 * @param authContext - Authenticated user context for scoping
 */
export function registerDeleteNoteTool(
  server: McpServer,
  kv: KVNamespace,
  notify: ServerNotifier,
  authContext: AuthContext
): void {
  server.registerTool(
    "delete_note",
    {
      description:
        "Permanently delete one of your notes by its ID. This action cannot be undone. Use this when the user confirms they want to remove a note.",
      inputSchema: DeleteNoteInputSchema,
      outputSchema: DeleteNoteOutputSchema,
      annotations: {
        destructiveHint: true,
      },
    },
    async ({ id }) => {
      try {
        // Check if the note exists before deleting (scoped to this user)
        const key = `org:${authContext.orgId}:user:${authContext.userId}:note:${id}`;
        const existingNote = await kv.get(key);

        if (!existingNote) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Note with ID "${id}" not found. It may have already been deleted or doesn't belong to you. Use list_notes to see your available notes.`,
              },
            ],
            isError: true,
          };
        }

        // Delete the note
        await kv.delete(key);

        // Notify clients that the resource list has changed
        notify.resourcesChanged();

        // Structured content for programmatic access
        const structuredContent = {
          id,
          deleted: true,
        };

        return {
          content: [
            {
              type: "text" as const,
              text: `✓ Note "${id}" has been permanently deleted.`,
            },
          ],
          structuredContent,
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error deleting note: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
