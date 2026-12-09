# gtasks-mcp

Self-hosted Google Tasks MCP server for Claude Desktop. Runs locally, uses your own Google OAuth client. No third-party server.

## Setup (Windows)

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
