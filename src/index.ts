#!/usr/bin/env bun
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const WORKOS_API_BASE = "https://api.workos.com";
const WORKOS_DASHBOARD_BASE = "https://dashboard.workos.com";

const apiKey = process.env.WORKOS_API_KEY;
const clientId = process.env.WORKOS_CLIENT_ID;
const environmentId = process.env.WORKOS_ENVIRONMENT_ID;

if (!apiKey) {
  console.error("WORKOS_API_KEY environment variable is required");
  process.exit(1);
}

if (!clientId) {
  console.error("WORKOS_CLIENT_ID environment variable is required");
  process.exit(1);
}

if (!environmentId) {
  console.error("WORKOS_ENVIRONMENT_ID environment variable is required");
  process.exit(1);
}

async function workosRequest(
  method: string,
  path: string,
  body?: Record<string, unknown>
): Promise<{ data?: unknown; error?: { message: string } }> {
  try {
    const response = await fetch(`${WORKOS_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: response.statusText }));
      return { error: { message: (error as any).message || response.statusText } };
    }

    if (response.status === 204) {
      return { data: { success: true } };
    }

    return { data: await response.json() };
  } catch (err) {
    return { error: { message: err instanceof Error ? err.message : String(err) } };
  }
}

const server = new McpServer({
  name: "workos-mcp",
  version: "1.0.0",
});

// =============================================================================
// USER MANAGEMENT TOOLS
// =============================================================================

server.tool(
  "list_users",
  "List all users in the WorkOS environment with optional filtering",
  {
    email: z.string().optional().describe("Filter users by email address"),
    organization_id: z.string().optional().describe("Filter users by organization ID"),
    limit: z.number().min(1).max(100).optional().default(10).describe("Maximum number of users to return"),
    before: z.string().optional().describe("Pagination cursor for previous page"),
    after: z.string().optional().describe("Pagination cursor for next page"),
    order: z.enum(["asc", "desc"]).optional().describe("Sort order by created_at"),
  },
  async ({ email, organization_id, limit, before, after, order }) => {
    const params = new URLSearchParams();
    if (email) params.set("email", email);
    if (organization_id) params.set("organization_id", organization_id);
    if (limit) params.set("limit", limit.toString());
    if (before) params.set("before", before);
    if (after) params.set("after", after);
    if (order) params.set("order", order);

    const query = params.toString();
    const result = await workosRequest("GET", `/user_management/users${query ? `?${query}` : ""}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "get_user",
  "Get details of a specific user by ID",
  {
    user_id: z.string().describe("The WorkOS user ID"),
  },
  async ({ user_id }) => {
    const result = await workosRequest("GET", `/user_management/users/${user_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "create_user",
  "Create a new user in WorkOS",
  {
    email: z.string().describe("The user's email address"),
    password: z.string().optional().describe("The user's password (optional if using passwordless)"),
    first_name: z.string().optional().describe("The user's first name"),
    last_name: z.string().optional().describe("The user's last name"),
    email_verified: z.boolean().optional().describe("Whether the email is pre-verified"),
  },
  async (params) => {
    const result = await workosRequest("POST", "/user_management/users", params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "update_user",
  "Update an existing user's information",
  {
    user_id: z.string().describe("The WorkOS user ID"),
    first_name: z.string().optional().describe("The user's first name"),
    last_name: z.string().optional().describe("The user's last name"),
    email_verified: z.boolean().optional().describe("Whether the email is verified"),
  },
  async ({ user_id, ...params }) => {
    const result = await workosRequest("PUT", `/user_management/users/${user_id}`, params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "delete_user",
  "Delete a user from WorkOS",
  {
    user_id: z.string().describe("The WorkOS user ID to delete"),
  },
  async ({ user_id }) => {
    const result = await workosRequest("DELETE", `/user_management/users/${user_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify({ success: true, deleted: user_id }, null, 2) }] };
  }
);

// =============================================================================
// ORGANIZATION TOOLS
// =============================================================================

server.tool(
  "list_organizations",
  "List all organizations in the WorkOS environment",
  {
    limit: z.number().min(1).max(100).optional().default(10).describe("Maximum number of organizations to return"),
    before: z.string().optional().describe("Pagination cursor for previous page"),
    after: z.string().optional().describe("Pagination cursor for next page"),
    order: z.enum(["asc", "desc"]).optional().describe("Sort order by created_at"),
    search: z.string().optional().describe("Searchable text matched against the organization name"),
  },
  async ({ limit, before, after, order, search }) => {
    const params = new URLSearchParams();
    if (limit) params.set("limit", limit.toString());
    if (before) params.set("before", before);
    if (after) params.set("after", after);
    if (order) params.set("order", order);
    if (search) params.set("search", search);

    const query = params.toString();
    const result = await workosRequest("GET", `/organizations${query ? `?${query}` : ""}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "get_organization",
  "Get details of a specific organization by ID",
  {
    organization_id: z.string().describe("The WorkOS organization ID"),
  },
  async ({ organization_id }) => {
    const result = await workosRequest("GET", `/organizations/${organization_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "create_organization",
  "Create a new organization in WorkOS",
  {
    name: z.string().describe("The organization's name"),
    allow_profiles_outside_organization: z.boolean().optional().describe("Allow users to join without domain matching"),
  },
  async (params) => {
    const result = await workosRequest("POST", "/organizations", params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "update_organization",
  "Update an existing organization",
  {
    organization_id: z.string().describe("The WorkOS organization ID"),
    name: z.string().optional().describe("The organization's name"),
    allow_profiles_outside_organization: z.boolean().optional().describe("Allow users to join without domain matching"),
  },
  async ({ organization_id, ...params }) => {
    const result = await workosRequest("PUT", `/organizations/${organization_id}`, params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "delete_organization",
  "Delete an organization from WorkOS",
  {
    organization_id: z.string().describe("The WorkOS organization ID to delete"),
  },
  async ({ organization_id }) => {
    const result = await workosRequest("DELETE", `/organizations/${organization_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify({ success: true, deleted: organization_id }, null, 2) }] };
  }
);

// =============================================================================
// ORGANIZATION MEMBERSHIP TOOLS
// =============================================================================

server.tool(
  "list_organization_memberships",
  "List all organization memberships, optionally filtered by user or organization",
  {
    user_id: z.string().optional().describe("Filter by user ID"),
    organization_id: z.string().optional().describe("Filter by organization ID"),
    limit: z.number().min(1).max(100).optional().default(10).describe("Maximum number of memberships to return"),
    before: z.string().optional().describe("Pagination cursor for previous page"),
    after: z.string().optional().describe("Pagination cursor for next page"),
    order: z.enum(["asc", "desc"]).optional().describe("Sort order by created_at"),
  },
  async ({ user_id, organization_id, limit, before, after, order }) => {
    const params = new URLSearchParams();
    if (user_id) params.set("user_id", user_id);
    if (organization_id) params.set("organization_id", organization_id);
    if (limit) params.set("limit", limit.toString());
    if (before) params.set("before", before);
    if (after) params.set("after", after);
    if (order) params.set("order", order);

    const query = params.toString();
    const result = await workosRequest("GET", `/user_management/organization_memberships${query ? `?${query}` : ""}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "get_organization_membership",
  "Get details of a specific organization membership",
  {
    membership_id: z.string().describe("The organization membership ID"),
  },
  async ({ membership_id }) => {
    const result = await workosRequest("GET", `/user_management/organization_memberships/${membership_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "create_organization_membership",
  "Add a user to an organization",
  {
    user_id: z.string().describe("The WorkOS user ID"),
    organization_id: z.string().describe("The WorkOS organization ID"),
    role_slug: z.string().optional().describe("The role to assign (e.g., 'member', 'admin')"),
  },
  async (params) => {
    const result = await workosRequest("POST", "/user_management/organization_memberships", params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "update_organization_membership",
  "Update a user's role in an organization",
  {
    membership_id: z.string().describe("The organization membership ID"),
    role_slug: z.string().describe("The new role to assign"),
  },
  async ({ membership_id, ...params }) => {
    const result = await workosRequest("PUT", `/user_management/organization_memberships/${membership_id}`, params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "delete_organization_membership",
  "Remove a user from an organization",
  {
    membership_id: z.string().describe("The organization membership ID to delete"),
  },
  async ({ membership_id }) => {
    const result = await workosRequest("DELETE", `/user_management/organization_memberships/${membership_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify({ success: true, deleted: membership_id }, null, 2) }] };
  }
);

// =============================================================================
// INVITATION TOOLS
// =============================================================================

server.tool(
  "list_invitations",
  "List all pending invitations",
  {
    email: z.string().optional().describe("Filter by email address"),
    organization_id: z.string().optional().describe("Filter by organization ID"),
    limit: z.number().min(1).max(100).optional().default(10).describe("Maximum number of invitations to return"),
    before: z.string().optional().describe("Pagination cursor for previous page"),
    after: z.string().optional().describe("Pagination cursor for next page"),
    order: z.enum(["asc", "desc"]).optional().describe("Sort order by created_at"),
  },
  async ({ email, organization_id, limit, before, after, order }) => {
    const params = new URLSearchParams();
    if (email) params.set("email", email);
    if (organization_id) params.set("organization_id", organization_id);
    if (limit) params.set("limit", limit.toString());
    if (before) params.set("before", before);
    if (after) params.set("after", after);
    if (order) params.set("order", order);

    const query = params.toString();
    const result = await workosRequest("GET", `/user_management/invitations${query ? `?${query}` : ""}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "get_invitation",
  "Get details of a specific invitation",
  {
    invitation_id: z.string().describe("The invitation ID"),
  },
  async ({ invitation_id }) => {
    const result = await workosRequest("GET", `/user_management/invitations/${invitation_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "send_invitation",
  "Send an invitation email to a new user",
  {
    email: z.string().describe("The email address to invite"),
    organization_id: z.string().optional().describe("The organization to invite the user to"),
    role_slug: z.string().optional().describe("The role to assign when they accept"),
    expires_in_days: z.number().optional().describe("Number of days until the invitation expires"),
  },
  async (params) => {
    const result = await workosRequest("POST", "/user_management/invitations", params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "revoke_invitation",
  "Revoke a pending invitation",
  {
    invitation_id: z.string().describe("The invitation ID to revoke"),
  },
  async ({ invitation_id }) => {
    const result = await workosRequest("POST", `/user_management/invitations/${invitation_id}/revoke`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

// =============================================================================
// SESSION TOOLS
// =============================================================================

server.tool(
  "list_sessions",
  "List all active sessions for a user",
  {
    user_id: z.string().describe("The user ID to list sessions for"),
    limit: z.number().min(1).max(100).optional().default(10).describe("Maximum number of sessions to return"),
    before: z.string().optional().describe("Pagination cursor for previous page"),
    after: z.string().optional().describe("Pagination cursor for next page"),
    order: z.enum(["asc", "desc"]).optional().describe("Sort order by created_at"),
  },
  async ({ user_id, limit, before, after, order }) => {
    const params = new URLSearchParams();
    params.set("user_id", user_id);
    if (limit) params.set("limit", limit.toString());
    if (before) params.set("before", before);
    if (after) params.set("after", after);
    if (order) params.set("order", order);

    const result = await workosRequest("GET", `/user_management/sessions?${params.toString()}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "revoke_session",
  "Revoke an active session",
  {
    session_id: z.string().describe("The session ID to revoke"),
  },
  async ({ session_id }) => {
    const result = await workosRequest("DELETE", `/user_management/sessions/${session_id}`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify({ success: true, revoked: session_id }, null, 2) }] };
  }
);

// =============================================================================
// PASSWORD & VERIFICATION TOOLS
// =============================================================================

server.tool(
  "send_password_reset_email",
  "Send a password reset email to a user",
  {
    email: z.string().describe("The user's email address"),
    password_reset_url: z.string().describe("The URL to redirect to for password reset"),
  },
  async (params) => {
    const result = await workosRequest("POST", "/user_management/password_reset/send", params);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

server.tool(
  "send_verification_email",
  "Send an email verification email to a user",
  {
    user_id: z.string().describe("The user ID to send verification email to"),
  },
  async ({ user_id }) => {
    const result = await workosRequest("POST", `/user_management/users/${user_id}/email_verification/send`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

// =============================================================================
// AUTH FACTOR TOOLS (MFA)
// =============================================================================

server.tool(
  "list_auth_factors",
  "List all authentication factors (MFA) for a user",
  {
    user_id: z.string().describe("The user ID to list auth factors for"),
  },
  async ({ user_id }) => {
    const result = await workosRequest("GET", `/user_management/users/${user_id}/auth_factors`);

    if (result.error) {
      return { content: [{ type: "text", text: `Error: ${result.error.message}` }], isError: true };
    }

    return { content: [{ type: "text", text: JSON.stringify(result.data, null, 2) }] };
  }
);

// =============================================================================
// IMPERSONATION TOOLS (DASHBOARD LINKS)
// =============================================================================

server.tool(
  "get_impersonation_url",
  "Generate a WorkOS Dashboard URL to impersonate a user. Opens the impersonation dialog directly.",
  {
    user_id: z.string().describe("The WorkOS user ID to impersonate"),
  },
  async ({ user_id }) => {
    const impersonationUrl = `${WORKOS_DASHBOARD_BASE}/${environmentId}/users/${user_id}?dialog=impersonate`;
    const userDashboardUrl = `${WORKOS_DASHBOARD_BASE}/${environmentId}/users/${user_id}`;

    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          user_id,
          impersonation_url: impersonationUrl,
          user_dashboard_url: userDashboardUrl,
        }, null, 2)
      }]
    };
  }
);

server.tool(
  "get_user_dashboard_url",
  "Generate a WorkOS Dashboard URL to view a user's details",
  {
    user_id: z.string().describe("The WorkOS user ID"),
  },
  async ({ user_id }) => {
    const url = `${WORKOS_DASHBOARD_BASE}/${environmentId}/users/${user_id}`;

    return {
      content: [{
        type: "text",
        text: JSON.stringify({ user_id, dashboard_url: url }, null, 2)
      }]
    };
  }
);

// =============================================================================
// SERVER STARTUP
// =============================================================================

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("WorkOS MCP Server running on stdio");
