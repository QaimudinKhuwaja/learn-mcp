import { McpServer, type ServerNotifier } from "@modelcontextprotocol/server";
import { z } from "zod";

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
 * Permanently deletes a note by its ID.
 * Use this when the user wants to remove a note they no longer need.
 *
 * @param server - The McpServer instance to register the tool with
 * @param kv - The KV namespace binding for persistent storage
 * @param notify - Notification controls for sending list_changed notifications
 */
export function registerDeleteNoteTool(
  server: McpServer,
  kv: KVNamespace,
  notify: ServerNotifier
): void {
  server.registerTool(
    "delete_note",
    {
      description:
        "Permanently delete a note by its ID. This action cannot be undone. Use this when the user confirms they want to remove a note.",
      inputSchema: DeleteNoteInputSchema,
      outputSchema: DeleteNoteOutputSchema,
      annotations: {
        destructiveHint: true,
      },
    },
    async ({ id }) => {
      try {
        // Check if the note exists before deleting
        const existingNote = await kv.get(`note:${id}`);

        if (!existingNote) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Note with ID "${id}" not found. It may have already been deleted. Use list_notes to see available notes.`,
              },
            ],
            isError: true,
          };
        }

        // Delete the note
        await kv.delete(`note:${id}`);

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
