# gtasks-mcp

Self-hosted Google Tasks MCP server for Claude Desktop. Runs locally, uses your own Google OAuth client. No third-party server.

## Get your own OAuth client (one time)

Everyone uses their own Google Cloud OAuth client. Nothing in this repo gives access to anyone else's account.

1. console.cloud.google.com → create a project.
2. APIs & Services → Library → enable **Google Tasks API**.
3. Google Auth Platform → Get started: app name, your email, audience **External**. Add yourself under Audience → Test users.
4. Clients → Create client → **Desktop app** → Download JSON, rename it to `credentials.json`.
5. Optional: in Testing mode the token expires every 7 days. To avoid that, add a home page and privacy policy link on the Branding page, then Audience → Publish app.

## Setup (Windows)

Requires Python 3.10+ (tick "Add python.exe to PATH" when installing).

1. Put `gtasks_mcp.py` and `credentials.json` (OAuth Desktop client from Google Cloud) in one folder, e.g. `C:\Users\<you>\gtasks`.
2. In PowerShell, inside that folder:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\pip install "mcp<2" google-api-python-client google-auth-oauthlib
   .\.venv\Scripts\python gtasks_mcp.py auth
   ```
3. Claude Desktop → Settings → Developer → Edit Config:
   ```json
   {
     "mcpServers": {
       "google-tasks": {
         "command": "C:\\Users\\<you>\\gtasks\\.venv\\Scripts\\python.exe",
         "args": ["C:\\Users\\<you>\\gtasks\\gtasks_mcp.py"]
       }
     }
   }
   ```
4. Quit Claude Desktop fully and reopen.

If the OAuth app is in Testing mode, the token expires after 7 days: rerun `python gtasks_mcp.py auth`.

Never commit `credentials.json` or `token.json` (already in `.gitignore`).
