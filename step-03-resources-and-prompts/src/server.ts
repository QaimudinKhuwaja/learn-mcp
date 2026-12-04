import { McpServer, type ServerNotifier, ResourceTemplate } from "@modelcontextprotocol/server";
import { z } from "zod";
import { Env } from "./env.js";
import { registerListNotesTool } from "./tools/list-notes.js";
import { registerGetNoteTool } from "./tools/get-note.js";
import { registerCreateNoteTool } from "./tools/create-note.js";
import { registerDeleteNoteTool } from "./tools/delete-note.js";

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
 * Factory function that creates a fresh MCP server instance per request.
 * This is called by the handler on every request to maintain stateless behavior.
 *
 * @param env - Worker environment bindings (KV namespaces, etc.)
 * @param notify - Notification controls for sending list_changed notifications
 * @returns A configured McpServer with all tools, resources, and prompts registered
 */
export function createServer(env: Env, notify: ServerNotifier): McpServer {
  const server = new McpServer({
    name: "learn-mcp-step-03",
    version: "1.0.0",
    description: "MCP server with notes as resources and prompts",
  });

  // Register all notes tools with KV access and notification controls
  registerListNotesTool(server, env.NOTES);
  registerGetNoteTool(server, env.NOTES);
  registerCreateNoteTool(server, env.NOTES, notify);
  registerDeleteNoteTool(server, env.NOTES, notify);

  // Register resource template for notes: note://{id}
  const noteTemplate = new ResourceTemplate("note://{id}", {
    list: async () => {
      // List all notes from KV
      const { keys } = await env.NOTES.list({ prefix: "note:" });

      // Fetch all notes to get their titles
      const notes = await Promise.all(
        keys.map(async (key) => {
          const noteData = await env.NOTES.get<Note>(key.name, "json");
          return noteData;
        })
      );

      // Filter out nulls and create resource list
      const validNotes = notes.filter((note): note is Note => note !== null);

      return {
        resources: validNotes.map((note) => ({
          uri: `note://${note.id}`,
          name: note.title,
          mimeType: "text/plain",
          description: `Note created at ${new Date(note.createdAt).toLocaleString()}`,
        })),
      };
    },
  });

  server.registerResource(
    "Note",
    noteTemplate,
    {
      description: "A note stored in Workers KV",
      mimeType: "text/plain",
    },
    async (uri, variables) => {
      const noteId = variables.id as string;
      const note = await env.NOTES.get<Note>(`note:${noteId}`, "json");

      if (!note) {
        throw new Error(`Note with ID "${noteId}" not found`);
      }

      return {
        contents: [
          {
            uri: uri.href,
            text: note.content,
            mimeType: "text/plain",
          },
        ],
      };
    }
  );

  // Register prompt for summarizing notes
  server.registerPrompt(
    "summarize_notes",
    {
      title: "Summarize Notes",
      description:
        "Summarize all notes or notes matching a specific tag/keyword",
      argsSchema: z.object({
        tag: z
          .string()
          .optional()
          .describe(
            "Optional tag or keyword to filter notes (matches title or content)"
          ),
      }),
    },
    async ({ tag }) => {
      const instruction = tag
        ? `Use the list_notes tool to see all available notes, then use get_note or read note:// resources to find notes whose title or content matches "${tag}". Provide a concise summary of those matching notes, organized by topic or theme.`
        : `Use the list_notes tool to see all available notes, then use get_note or read note:// resources to read their content. Provide a concise summary of all notes, organized by topic or theme.`;

      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: instruction,
            },
          },
        ],
      };
    }
  );

  return server;
}
