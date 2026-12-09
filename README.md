# Google Tasks MCP

Use your Google Tasks in Claude: on the web, in the desktop app and on your phone.

It runs on your own free Cloudflare account and logs in with your own Google account. Your tasks only go between Google and Claude.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/VNH03/gtasks-mcp)

## What Claude can do

- See your lists and tasks, filter by due date, search by word or #tag
- Add, edit, complete, un-complete, move and delete tasks
- Restore deleted tasks
- Create, rename and delete lists
- Clear finished tasks

## How is this different from Google's own Tasks MCP?

Google has an [official Tasks MCP server](https://developers.google.com/workspace/tasks/guides/configure-mcp-server). Use it if you only need to add, edit and tick off tasks. Use this one if you also organize your lists:

| | This | Google's |
| --- | --- | --- |
| Add, edit, complete, delete, restore tasks | Yes | Yes |
| Create, rename, delete lists | Yes | No |
| Move tasks between lists | Yes | No |
| Clear all finished tasks at once | Yes | No |
| Search by word or #tag, filter by due date | Yes | No |
| Change or add tools yourself | Yes | No |
| Maintained by Google | No | Yes |

## Setup (about 10 minutes)

You need a Google account, a GitHub account and a free [Cloudflare](https://dash.cloudflare.com) account.

Below, `<you>` is your workers.dev subdomain. Find it in Cloudflare → Workers & Pages → Account details.

### 1. Deploy

Click **Deploy to Cloudflare** above and follow the steps. Leave the secrets empty for now.

Your server will be at `https://gtasks-mcp.<you>.workers.dev`.

### 2. Make a Google login for it

1. Go to [Google Cloud console](https://console.cloud.google.com) and create a project.
2. **APIs & Services → Library**: turn on **Google Tasks API**.
3. **Google Auth Platform → Get started**: any app name, your email, choose **External**. Then on **Audience**, add your own email as a test user.
4. **Clients → Create client → Web application**. Under redirect URIs add:
   `https://gtasks-mcp.<you>.workers.dev/callback`
5. Keep the client ID and client secret. The secret is shown only once.

Testing mode makes you log in again every 7 days. To stop that, add a home page and privacy policy link on the **Branding** page, then **Audience → Publish app**.

### 3. Add the secrets

In Cloudflare, open your Worker → **Settings → Variables and Secrets** and add:

| Name | Type | Value |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | Secret | from step 2 |
| `GOOGLE_CLIENT_SECRET` | Secret | from step 2 |
| `COOKIE_ENCRYPTION_KEY` | Secret | any long random text (`openssl rand -hex 32`) |
| `ALLOWED_EMAILS` | Text | your Gmail. Only these accounts can log in. Separate several with commas. |

Click **Deploy** each time, not "Save as draft".

### 4. Connect Claude

claude.ai → **Settings → Connectors → Add custom connector**

URL: `https://gtasks-mcp.<you>.workers.dev/mcp`

Log in with Google. Done. It works in every Claude app on the same account.

## If something breaks

| You see | Do this |
| --- | --- |
| `cookieSecret is required for signing cookies` | Cloudflare → Deployments → newest version → ⋯ → **Promote version** |
| `This Google account is not allowed` | Add that email to `ALLOWED_EMAILS` |
| `redirect_uri_mismatch` | The redirect URI in step 2 must match exactly, ending in `/callback` |
| Google says access blocked | Add yourself as a test user, or publish the app |

## Notes

- Built on Cloudflare's [Google OAuth MCP example](https://github.com/cloudflare/ai/tree/main/demos/remote-mcp-google-oauth).
- Asks Google for: your email, your name and Google Tasks. Nothing else.
- Login tokens are refreshed automatically, so you don't need to reconnect every hour.

To run it locally: `npm install`, copy `.dev.vars.example` to `.dev.vars` and fill it in, then `npx wrangler dev`. Add `http://localhost:8788/callback` to your Google client.

## License

MIT
