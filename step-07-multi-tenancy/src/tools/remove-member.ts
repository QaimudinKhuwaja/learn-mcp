import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { z } from "zod";

/**
 * Register the remove_member tool.
 *
 * Removes a member from the organization.
 * Admin or owner only.
 * Cannot remove yourself or the last owner.
 *
 * D1 Tables Written:
 * - member table: DELETE from member WHERE id = X (removes the membership row)
 *   Columns affected: entire row deleted (id, organizationId, userId, role, createdAt)
 *
 * The removed member loses access on their next request (resolveTenant checks membership).
 */
export function registerRemoveMemberTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "remove_member",
    {
      description:
        "Remove a member from your organization. " +
        "Admin or owner role required. " +
        "You cannot remove yourself or the last owner. " +
        "The removed member loses access immediately on their next request.",
      inputSchema: {
        user_email: z.string().email().describe("Email address of the member to remove"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) => {
      try {
        // Check role: only admin or owner can remove members
        if (tenantContext.role !== "admin" && tenantContext.role !== "owner") {
          return {
            content: [
              {
                type: "text" as const,
                text: "Forbidden: only admins and owners can remove members. Your current role is: " + tenantContext.role,
              },
            ],
            isError: true,
          };
        }

        // Find the member to remove
        const targetMember = await env.AUTH_DB
          .prepare(`
            SELECT m.id, m.userId, m.role, u.email
            FROM member m
            JOIN user u ON u.id = m.userId
            WHERE m.organizationId = ? AND u.email = ?
          `)
          .bind(tenantContext.orgId, input.user_email)
          .first<{ id: string; userId: string; role: string; email: string }>();

        if (!targetMember) {
          return {
            content: [
              {
                type: "text" as const,
                text: `No member found with email ${input.user_email} in this organization.`,
              },
            ],
            isError: true,
          };
        }

        // Cannot remove yourself
        if (targetMember.userId === tenantContext.userId) {
          return {
            content: [
              {
                type: "text" as const,
                text: "You cannot remove yourself from the organization. Have another admin or owner remove you.",
              },
            ],
            isError: true,
          };
        }

        // Role restriction: only owners can remove other owners
        if (targetMember.role === "owner" && tenantContext.role !== "owner") {
          return {
            content: [
              {
                type: "text" as const,
                text: `Forbidden: only owners can remove other owners. Your current role is: ${tenantContext.role}`,
              },
            ],
            isError: true,
          };
        }

        // If removing an owner, check if they are the last owner
        if (targetMember.role === "owner") {
          const ownerCount = await env.AUTH_DB
            .prepare(`SELECT COUNT(*) as count FROM member WHERE organizationId = ? AND role = 'owner'`)
            .bind(tenantContext.orgId)
            .first<{ count: number }>();

          if (ownerCount && ownerCount.count <= 1) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Cannot remove ${input.user_email}: they are the last owner. ` +
                    `Promote another member to owner first, then remove this owner.`,
                },
              ],
              isError: true,
            };
          }
        }

        // Remove the member
        await env.AUTH_DB
          .prepare(`DELETE FROM member WHERE id = ?`)
          .bind(targetMember.id)
          .run();

        return {
          content: [
            {
              type: "text" as const,
              text: `Removed ${input.user_email} (role: ${targetMember.role}) from the organization.\n` +
                `They will lose access on their next request.`,
            },
          ],
          structuredContent: {
            removed_user_email: input.user_email,
            removed_user_role: targetMember.role,
          },
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error removing member: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
