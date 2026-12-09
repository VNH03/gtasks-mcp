import { env } from "cloudflare:workers";
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { McpServer } from "@modelcontextprotocol/server";
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { z } from "zod";
import { GoogleHandler } from "./google-handler";
import type { Props } from "./utils";

const API = "https://tasks.googleapis.com/tasks/v1";

// ---------- Google access token (refreshed automatically) ----------

async function refreshAccessToken(refreshToken: string): Promise<string> {
	const resp = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "Content-Type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			client_id: env.GOOGLE_CLIENT_ID,
			client_secret: env.GOOGLE_CLIENT_SECRET,
			refresh_token: refreshToken,
			grant_type: "refresh_token",
		}).toString(),
	});
	if (!resp.ok) throw new Error(`Google token refresh failed: ${await resp.text()}`);
	const body = (await resp.json()) as { access_token: string; expires_in?: number };
	return body.access_token;
}

function props(): Props {
	const p = getMcpAuthContext()?.props as Props | undefined;
	if (!p?.accessToken) throw new Error("Not signed in. Reconnect the connector.");
	return p;
}

async function getToken(forceRefresh = false): Promise<string> {
	const p = props();
	if (!p.refreshToken) return p.accessToken;
	const key = `gtoken:${p.email}`;
	if (!forceRefresh) {
		const cached = await env.OAUTH_KV.get(key);
		if (cached) return cached;
	}
	const fresh = await refreshAccessToken(p.refreshToken);
	// Google access tokens last 1 hour; cache for 50 minutes
	await env.OAUTH_KV.put(key, fresh, { expirationTtl: 3000 });
	return fresh;
}

async function gapi(path: string, init: RequestInit = {}, query?: Record<string, string | undefined>) {
	const url = new URL(API + path);
	for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
	const call = async (token: string) =>
		fetch(url, {
			...init,
			headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
		});
	let resp = await call(await getToken());
	if (resp.status === 401) resp = await call(await getToken(true));
	if (!resp.ok) throw new Error(`Google Tasks API ${resp.status}: ${await resp.text()}`);
	return resp.status === 204 ? null : resp.json();
}

// ---------- helpers ----------

const due = (d?: string) => (d ? (d.includes("T") ? d : `${d}T00:00:00.000Z`) : undefined);

type Task = { id: string; title?: string; status?: string; due?: string; notes?: string; parent?: string; completed?: string };
const fmt = (t: Task) => ({
	id: t.id,
	title: t.title,
	status: t.status,
	due: t.due ? t.due.slice(0, 10) : null,
	notes: t.notes ?? null,
	parent: t.parent ?? null,
	completed: t.completed ?? null,
});

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });

const listId = z.string().default("@default").describe("Task list id. '@default' is the main list.");
const date = z.string().describe("Date as YYYY-MM-DD");

// ---------- MCP server ----------

function createServer() {
	const server = new McpServer({ name: "Google Tasks", version: "1.0.0" });

	server.registerTool(
		"list_task_lists",
		{ description: "List all task lists (id and title).", inputSchema: z.object({}) },
		async () => {
			const out: { id: string; title: string }[] = [];
			let pageToken: string | undefined;
			do {
				const r = (await gapi("/users/@me/lists", {}, { maxResults: "100", pageToken })) as any;
				for (const l of r.items ?? []) out.push({ id: l.id, title: l.title });
				pageToken = r.nextPageToken;
			} while (pageToken);
			return ok(out);
		},
	);

	server.registerTool(
		"list_tasks",
		{
			description: "List tasks in a list, optionally filtered by due date range.",
			inputSchema: z.object({
				list_id: listId,
				show_completed: z.boolean().default(false),
				due_after: date.optional(),
				due_before: date.optional(),
			}),
		},
		async ({ list_id, show_completed, due_after, due_before }) => {
			const out: ReturnType<typeof fmt>[] = [];
			let pageToken: string | undefined;
			do {
				const r = (await gapi(`/lists/${encodeURIComponent(list_id)}/tasks`, {}, {
					maxResults: "100",
					showCompleted: String(show_completed),
					showHidden: String(show_completed),
					dueMin: due(due_after),
					dueMax: due(due_before),
					pageToken,
				})) as any;
				for (const t of r.items ?? []) out.push(fmt(t));
				pageToken = r.nextPageToken;
			} while (pageToken);
			return ok(out);
		},
	);

	server.registerTool(
		"create_task",
		{
			description: "Create a task. Use parent_id to make it a subtask.",
			inputSchema: z.object({
				title: z.string(),
				list_id: listId,
				notes: z.string().optional(),
				due: date.optional(),
				parent_id: z.string().optional(),
			}),
		},
		async ({ title, list_id, notes, due: d, parent_id }) => {
			const t = (await gapi(
				`/lists/${encodeURIComponent(list_id)}/tasks`,
				{ method: "POST", body: JSON.stringify({ title, notes, due: due(d) }) },
				{ parent: parent_id },
			)) as Task;
			return ok(fmt(t));
		},
	);

	server.registerTool(
		"update_task",
		{
			description: "Update a task. Only the fields you pass change. status is 'needsAction' or 'completed'.",
			inputSchema: z.object({
				task_id: z.string(),
				list_id: listId,
				title: z.string().optional(),
				notes: z.string().optional(),
				due: date.optional(),
				status: z.enum(["needsAction", "completed"]).optional(),
			}),
		},
		async ({ task_id, list_id, title, notes, due: d, status }) => {
			const body: Record<string, unknown> = {};
			if (title !== undefined) body.title = title;
			if (notes !== undefined) body.notes = notes;
			if (d !== undefined) body.due = due(d);
			if (status !== undefined) {
				body.status = status;
				if (status === "needsAction") body.completed = null;
			}
			const t = (await gapi(`/lists/${encodeURIComponent(list_id)}/tasks/${encodeURIComponent(task_id)}`, {
				method: "PATCH",
				body: JSON.stringify(body),
			})) as Task;
			return ok(fmt(t));
		},
	);

	server.registerTool(
		"complete_task",
		{ description: "Mark a task as done.", inputSchema: z.object({ task_id: z.string(), list_id: listId }) },
		async ({ task_id, list_id }) => {
			const t = (await gapi(`/lists/${encodeURIComponent(list_id)}/tasks/${encodeURIComponent(task_id)}`, {
				method: "PATCH",
				body: JSON.stringify({ status: "completed" }),
			})) as Task;
			return ok(fmt(t));
		},
	);

	server.registerTool(
		"delete_task",
		{ description: "Delete a task.", inputSchema: z.object({ task_id: z.string(), list_id: listId }) },
		async ({ task_id, list_id }) => {
			await gapi(`/lists/${encodeURIComponent(list_id)}/tasks/${encodeURIComponent(task_id)}`, { method: "DELETE" });
			return ok("deleted");
		},
	);

	server.registerTool(
		"move_task",
		{
			description: "Move a task to another list (destination_list_id), under a parent (parent_id), or after another task (previous_id).",
			inputSchema: z.object({
				task_id: z.string(),
				list_id: listId,
				destination_list_id: z.string().optional(),
				parent_id: z.string().optional(),
				previous_id: z.string().optional(),
			}),
		},
		async ({ task_id, list_id, destination_list_id, parent_id, previous_id }) => {
			const t = (await gapi(
				`/lists/${encodeURIComponent(list_id)}/tasks/${encodeURIComponent(task_id)}/move`,
				{ method: "POST" },
				{ destinationTasklist: destination_list_id, parent: parent_id, previous: previous_id },
			)) as Task;
			return ok(fmt(t));
		},
	);

	server.registerTool(
		"create_task_list",
		{ description: "Create a new task list.", inputSchema: z.object({ title: z.string() }) },
		async ({ title }) => {
			const r = (await gapi("/users/@me/lists", { method: "POST", body: JSON.stringify({ title }) })) as any;
			return ok({ id: r.id, title: r.title });
		},
	);

	server.registerTool(
		"rename_task_list",
		{ description: "Rename a task list.", inputSchema: z.object({ list_id: z.string(), title: z.string() }) },
		async ({ list_id, title }) => {
			const r = (await gapi(`/users/@me/lists/${encodeURIComponent(list_id)}`, {
				method: "PATCH",
				body: JSON.stringify({ title }),
			})) as any;
			return ok({ id: r.id, title: r.title });
		},
	);

	server.registerTool(
		"clear_completed",
		{ description: "Hide all completed tasks from a list.", inputSchema: z.object({ list_id: listId }) },
		async ({ list_id }) => {
			await gapi(`/lists/${encodeURIComponent(list_id)}/clear`, { method: "POST" });
			return ok("cleared");
		},
	);

	return server;
}

const mcpHandler = createMcpHandler(createServer);

// The OAuth provider binds tokens to the server's /mcp URL. Use MCP_RESOURCE if set,
// otherwise derive it from the first request, so no configuration is needed.
let provider: OAuthProvider<Env> | undefined;

export default {
	fetch(request: Request, env: Env, ctx: ExecutionContext) {
		provider ??= new OAuthProvider<Env>({
			apiHandler: {
				fetch(request: Request, env: Env, ctx: ExecutionContext) {
					return mcpHandler(request, env, ctx);
				},
			},
			apiRoute: "/mcp",
			authorizeEndpoint: "/authorize",
			clientRegistrationEndpoint: "/register",
			defaultHandler: GoogleHandler as any,
			tokenEndpoint: "/token",
			resourceMetadata: { resource: env.MCP_RESOURCE || new URL("/mcp", request.url).href },
		});
		return provider.fetch(request, env, ctx);
	},
};
