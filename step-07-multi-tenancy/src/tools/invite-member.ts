import type { McpServer } from "@modelcontextprotocol/server";
import type { TenantContext } from "../tenant/index.js";
import type { Env } from "../env.js";
import { z } from "zod";

/**
 * Register the invite_member tool.
 *
 * Creates an invitation for a user to join the organization.
 * Admin or owner only.
 *
 * D1 Tables Written:
 * - invitation table: Columns written: id, organizationId, email, role, status, expiresAt, createdAt, inviterId
 *
 * The invitee must accept via Better Auth's organization plugin acceptance flow.
 * Server does not send emails - inviter must share the invitation link manually.
 */
export function registerInviteMemberTool(
  server: McpServer,
  env: Env,
  tenantContext: TenantContext
): void {
  server.registerTool(
    "invite_member",
    {
      description:
        "Invite a new member to join your organization. " +
        "Admin or owner role required. " +
        "Specify the invitee's email and their role (owner, admin, or member). " +
        "The invitation expires in 7 days. " +
        "Note: This server does not send emails - you must share the invitation link with the invitee manually.",
      inputSchema: {
        email: z.string().email().describe("Email address of the person to invite"),
        role: z.enum(["owner", "admin", "member"]).describe("Role to assign to the new member"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (input) => {
      try {
        // Check role: only admin or owner can invite members
        if (tenantContext.role !== "admin" && tenantContext.role !== "owner") {
          return {
            content: [
              {
                type: "text" as const,
                text: "Forbidden: only admins and owners can invite members. Your current role is: " + tenantContext.role,
              },
            ],
            isError: true,
          };
        }

        // Role restriction: only owners can invite other owners
        if (input.role === "owner" && tenantContext.role !== "owner") {
          return {
            content: [
              {
                type: "text" as const,
                text: "Forbidden: only owners can invite someone as an owner. Your current role is: " + tenantContext.role,
              },
            ],
            isError: true,
          };
        }

        // Check if email is already a member
        const existingMember = await env.AUTH_DB
          .prepare(`SELECT id FROM member WHERE organizationId = ? AND userId IN (SELECT id FROM user WHERE email = ?)`)
          .bind(tenantContext.orgId, input.email)
          .first<{ id: string }>();

        if (existingMember) {
          return {
            content: [
              {
                type: "text" as const,
                text: `User with email ${input.email} is already a member of this organization.`,
              },
            ],
            isError: true,
          };
        }

        // Check for pending invitation
        const existingInvitation = await env.AUTH_DB
          .prepare(`SELECT id FROM invitation WHERE organizationId = ? AND email = ? AND status = 'pending'`)
          .bind(tenantContext.orgId, input.email)
          .first<{ id: string }>();

        if (existingInvitation) {
          return {
            content: [
              {
                type: "text" as const,
                text: `An invitation to ${input.email} is already pending for this organization.`,
              },
            ],
            isError: true,
          };
        }

        // Create invitation
        const invitationId = crypto.randomUUID();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // 7 days

        // Email must be lowercase for consistent matching
        const normalizedEmail = input.email.toLowerCase();

        await env.AUTH_DB
          .prepare(`
            INSERT INTO invitation (id, organizationId, email, role, status, expiresAt, createdAt, inviterId)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .bind(
            invitationId,
            tenantContext.orgId,
            normalizedEmail,
            input.role, // 'owner', 'admin', or 'member'
            "pending", // status is 'pending', not role
            expiresAt.toISOString(),
            now.toISOString(),
            tenantContext.userId
          )
          .run();

        return {
          content: [
            {
              type: "text" as const,
              text: `Invitation sent to ${normalizedEmail} as ${input.role}.\n` +
                `Invitation ID: ${invitationId}\n` +
                `Invitation expires: ${expiresAt.toISOString()}\n\n` +
                `The invitee must visit: ${env.BETTER_AUTH_URL}/auth/accept-invitation?id=${invitationId}\n` +
                `They must sign in with the email ${normalizedEmail} and their email must be verified.\n\n` +
                `Note: This server does not send emails. Share this link with the invitee manually.`,
            },
          ],
          structuredContent: {
            invitation_id: invitationId,
            email: normalizedEmail,
            role: input.role,
            expires_at: expiresAt.toISOString(),
            accept_url: `${env.BETTER_AUTH_URL}/auth/accept-invitation?id=${invitationId}`,
          },
        };
      } catch (error) {
        return {
          content: [
            {
              type: "text" as const,
              text: `Error inviting member: ${error instanceof Error ? error.message : "Unknown error"}`,
            },
          ],
          isError: true,
        };
      }
    }
  );
}
