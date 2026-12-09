# gtasks-mcp

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/VNH03/gtasks-mcp)

A remote [MCP](https://modelcontextprotocol.io) server that lets Claude read and manage your **Google Tasks** from any device: claude.ai on the web, the desktop app, iPhone and iPad.

It runs on your own free Cloudflare Workers account and signs in with your own Google OAuth app. No third-party server sees your tasks.

## Tools

| Tool | What it does |
| --- | --- |
| `list_task_lists` | List all task lists |
| `list_tasks` | List tasks in a list, optionally by due date range |
| `create_task` | Create a task or subtask, with notes and due date |
| `update_task` | Change title, notes, due date or status |
| `complete_task` | Mark a task as done |
| `delete_task` | Delete a task |
| `move_task` | Move a task to another list, under a parent, or reorder it |
| `create_task_list` | Create a task list |
| `rename_task_list` | Rename a task list |
| `clear_completed` | Hide completed tasks in a list |

Dates use `YYYY-MM-DD`. Google Tasks stores the date only, not the time.

## Setup

You need a Google account, a free [Cloudflare](https://dash.cloudflare.com) account and a GitHub account. In the steps below, replace `<subdomain>` with your workers.dev subdomain (Cloudflare dashboard → Workers & Pages → Account details).

### 1. Deploy the Worker

Click **Deploy to Cloudflare** above. It copies this repository to your GitHub account, creates the Worker and its KV store, and sets up automatic deploys. You can leave the secrets blank for now and add them in step 3.

Your server is now at `https://gtasks-mcp.<subdomain>.workers.dev`.

(Manual alternative: fork the repo, then Cloudflare dashboard → **Workers & Pages → Create application → Connect GitHub** and pick your fork.)

### 2. Create a Google OAuth client

1. [Google Cloud console](https://console.cloud.google.com) → create a project.
2. **APIs & Services → Library** → enable **Google Tasks API**.
3. **Google Auth Platform → Get started**: app name, your email, audience **External**. Under **Audience**, add your own account as a test user.
4. **Clients → Create client → Web application**. Add this authorized redirect URI:
   `https://gtasks-mcp.<subdomain>.workers.dev/callback`
5. Copy the client ID and client secret.

Optional: while the app is in **Testing**, Google asks you to sign in again every 7 days. To avoid that, add a home page and privacy policy URL on the **Branding** page (and `workers.dev` or your own domain under authorized domains), then **Audience → Publish app**.

### 3. Add variables and secrets

Cloudflare dashboard → your Worker → **Settings → Variables and Secrets**:

| Name | Type | Value |
| --- | --- | --- |
| `ALLOWED_EMAILS` | Text | Your Google email. Comma-separate several. Only these accounts can connect. |
| `GOOGLE_CLIENT_ID` | Secret | From step 2 |
| `GOOGLE_CLIENT_SECRET` | Secret | From step 2 |
| `COOKIE_ENCRYPTION_KEY` | Secret | Any long random string, e.g. the output of `openssl rand -hex 32` |
| `MCP_RESOURCE` | Text | Optional. Only needed behind a custom domain: `https://<your-domain>/mcp` |

Save each one with **Deploy** (not "Save as draft"). Then open **Deployments** and check that the newest version, the one that added the last secret, shows as active. If not: **⋯ → Promote version**.

### 4. Connect Claude

claude.ai → **Settings → Connectors → Add custom connector** → URL `https://gtasks-mcp.<subdomain>.workers.dev/mcp`. Sign in with Google when asked. The connector then works in every Claude app signed in to the same account.

## How it works

- The Worker is an OAuth server for Claude and an OAuth client for Google ([workers-oauth-provider](https://github.com/cloudflare/workers-oauth-provider)).
- It asks Google for offline access, stores the refresh token inside the encrypted MCP grant, and refreshes the 1-hour access token automatically.
- Scopes: `openid email profile https://www.googleapis.com/auth/tasks`.
- Based on Cloudflare's [remote-mcp-google-oauth](https://github.com/cloudflare/ai/tree/main/demos/remote-mcp-google-oauth) demo.

## Troubleshooting

| Error | Fix |
| --- | --- |
| `cookieSecret is required for signing cookies` | `COOKIE_ENCRYPTION_KEY` is missing from the running version. Deployments → newest version → ⋯ → Promote version. |
| `This Google account is not allowed` | Add the account to `ALLOWED_EMAILS`. |
| Google says `redirect_uri_mismatch` | The redirect URI on your Google client must be exactly `https://gtasks-mcp.<subdomain>.workers.dev/callback`. |
| Google says the app is blocked / access denied | Add your account as a test user (Audience page), or publish the app. |

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in your values
npx wrangler dev                  # http://localhost:8788/mcp
```

For local use, add `http://localhost:8788/callback` as a redirect URI on your Google client.

## License

MIT
