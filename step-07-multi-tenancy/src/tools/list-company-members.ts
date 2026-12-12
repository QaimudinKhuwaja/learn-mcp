import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { TenantContext } from "../tenant/index.js";

/**
 * Input schema for list_company_members tool.
 * No parameters required - lists all members of the authenticated user's organization.
 */
const ListCompanyMembersInputSchema = z.object({});

/**
 * Output schema for list_company_members tool.
 * Returns an array of organization members with their roles.
 */
const ListCompanyMembersOutputSchema = z.object({
  members: z.array(
    z.object({
      userId: z.string(),
      role: z.enum(["owner", "admin", "member"]),
    })
  ),
  totalCount: z.number().int().nonnegative(),
});

/**
 * Database row structure for member query result.
 */
interface MemberRow {
  userId: string;
  role: string;
}

/**
 * Registers the list_company_members tool with the MCP server.
 * Returns a list of all members in the organization.
 * This tool is restricted to admin and owner roles only.
 *
 * @param server - The McpServer instance to register the tool with
 * @param db - The D1 database binding for auth data
 * @param tenantContext - Tenant context (must be admin or owner)
 */
export function registerListCompanyMembersTool(
  server: McpServer,
  db: D1Database,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "list_company_members",
    {
      description:
        "List all members of your organization with their roles. This tool is only available to organization admins and owners.",
      inputSchema: ListCompanyMembersInputSchema,
      outputSchema: ListCompanyMembersOutputSchema,
      annotations: {
        readOnlyHint: true,
      },
    },
    async () => {
      try {
        // Check if user has admin or owner role
        if (tenantContext.role !== "admin" && tenantContext.role !== "owner") {
          return {
            content: [
              {
                type: "text" as const,
                text: "Forbidden: This tool is only available to organization admins and owners. Your role is 'member'.",
              },
            ],
            isError: true,
          };
        }

        // Query all members in the organization
        const result = await db
          .prepare(
            "SELECT userId, role FROM member WHERE organizationId = ? ORDER BY role, userId"
          )
          .bind(tenantContext.orgId)
          .all<MemberRow>();

        if (!result.results || result.results.length === 0) {
          const structuredContent = { members: [], totalCount: 0 };
          return {
            content: [
              {
                type: "text" as const,
                text: "No members found in this organization.",
              },
            ],
            structuredContent,
          };
        }

        // Validate and structure the members
        const members = result.results
          .filter((row) => {
            // Validate role is one of the expected values
            return (
              row.role === "owner" ||
              row.role === "admin" ||
              row.role === "member"
            );
          })
          .map((row) => ({
            userId: row.userId,
            role: row.role as "owner" | "admin" | "member",
          }));

        // Format as text summary
        const summary = `Found ${members.length} member${members.length === 1 ? "" : "s"} in your organization:\n\n${members
          .map(
            (member, i) =>
              `${i + 1}. ${member.userId}\n   Role: ${member.role}`
          )
          .join("\n\n")}`;

        // Structured content for programmatic access
        const structuredContent = {
          members,
          totalCount: members.length,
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
              text: `Error listing company members: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
