import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Input schema for the get_time tool.
 * Accepts an optional IANA timezone identifier (e.g., "America/New_York", "Europe/London").
 */
const GetTimeInputSchema = z.object({
  timezone: z
    .string()
    .optional()
    .describe(
      "IANA timezone identifier (e.g., 'America/New_York', 'Europe/London'). Defaults to UTC if not provided."
    ),
});

/**
 * Registers the get_time tool with the MCP server.
 * Returns the current date and time in the specified timezone.
 *
 * @param server - The McpServer instance to register the tool with
 */
export function registerGetTimeTool(server: McpServer): void {
  server.registerTool(
    "get_time",
    {
      description:
        "Get the current date and time in the specified timezone (defaults to UTC)",
      inputSchema: GetTimeInputSchema,
    },
    async ({ timezone }) => {
      const tz = timezone ?? "UTC";

      try {
        // Validate timezone by attempting to create a DateTimeFormat
        const formatter = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          year: "numeric",
          month: "long",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZoneName: "long",
        });

        const now = new Date();
        const formattedTime = formatter.format(now);

        return {
          content: [
            {
              type: "text" as const,
              text: `Current time in ${tz}: ${formattedTime}`,
            },
          ],
        };
      } catch (error) {
        // Return a clear error message for invalid timezones
        return {
          content: [
            {
              type: "text" as const,
              text: `Error: Invalid timezone "${tz}". Please provide a valid IANA timezone identifier (e.g., "America/New_York", "Europe/London", "Asia/Tokyo"). You can find a list of valid timezones at https://en.wikipedia.org/wiki/List_of_tz_database_time_zones`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
