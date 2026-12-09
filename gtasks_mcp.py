"""
Google Tasks MCP server (self-hosted, local).

- Chay tren may cua ban, noi voi Claude Desktop qua stdio.
- Dung OAuth client cua chinh ban (credentials.json), token luu o token.json canh file nay.
- Lan dau: chay `python gtasks_mcp.py auth` de dang nhap Google tren trinh duyet.
"""

import os
import sys
from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from mcp.server.fastmcp import FastMCP

SCOPES = ["https://www.googleapis.com/auth/tasks"]
BASE = Path(__file__).resolve().parent
CREDS_FILE = BASE / "credentials.json"
TOKEN_FILE = BASE / "token.json"

mcp = FastMCP("google-tasks")
_service = None


def _get_creds(interactive: bool = False) -> Credentials:
    creds = None
    if TOKEN_FILE.exists():
        creds = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)
    if creds and creds.valid:
        return creds
    if creds and creds.expired and creds.refresh_token:
        creds.refresh(Request())
    elif interactive:
        flow = InstalledAppFlow.from_client_secrets_file(str(CREDS_FILE), SCOPES)
        creds = flow.run_local_server(port=0)
    else:
        raise RuntimeError(
            "Chua dang nhap Google. Chay: python gtasks_mcp.py auth"
        )
    TOKEN_FILE.write_text(creds.to_json(), encoding="utf-8")
    return creds


def svc():
    global _service
    if _service is None:
        _service = build("tasks", "v1", credentials=_get_creds(), cache_discovery=False)
    return _service


def _due(d: str | None) -> str | None:
    """'YYYY-MM-DD' -> RFC3339. Google Tasks chi luu ngay, bo qua gio."""
    if not d:
        return None
    return d if "T" in d else f"{d}T00:00:00.000Z"


def _fmt(t: dict) -> dict:
    return {
        "id": t.get("id"),
        "title": t.get("title"),
        "status": t.get("status"),
        "due": (t.get("due") or "")[:10] or None,
        "notes": t.get("notes"),
        "parent": t.get("parent"),
        "completed": t.get("completed"),
    }


@mcp.tool()
def list_task_lists() -> list[dict]:
    """Liet ke tat ca task list (id va ten)."""
    out, token = [], None
    while True:
        r = svc().tasklists().list(maxResults=100, pageToken=token).execute()
        out += [{"id": x["id"], "title": x["title"]} for x in r.get("items", [])]
        token = r.get("nextPageToken")
        if not token:
            return out


@mcp.tool()
def list_tasks(
    list_id: str = "@default",
    show_completed: bool = False,
    due_before: str | None = None,
    due_after: str | None = None,
) -> list[dict]:
    """Liet ke task trong mot list. Ngay dang YYYY-MM-DD. list_id mac dinh la list chinh."""
    params = dict(tasklist=list_id, maxResults=100, showCompleted=show_completed,
                  showHidden=show_completed)
    if due_before:
        params["dueMax"] = _due(due_before)
    if due_after:
        params["dueMin"] = _due(due_after)
    out, token = [], None
    while True:
        r = svc().tasks().list(pageToken=token, **params).execute()
        out += [_fmt(t) for t in r.get("items", [])]
        token = r.get("nextPageToken")
        if not token:
            return out


@mcp.tool()
def create_task(
    title: str,
    list_id: str = "@default",
    notes: str | None = None,
    due: str | None = None,
    parent_id: str | None = None,
) -> dict:
    """Tao task moi. due dang YYYY-MM-DD. parent_id de tao subtask."""
    body = {"title": title}
    if notes:
        body["notes"] = notes
    if due:
        body["due"] = _due(due)
    kw = {"parent": parent_id} if parent_id else {}
    return _fmt(svc().tasks().insert(tasklist=list_id, body=body, **kw).execute())


@mcp.tool()
def update_task(
    task_id: str,
    list_id: str = "@default",
    title: str | None = None,
    notes: str | None = None,
    due: str | None = None,
    status: str | None = None,
) -> dict:
    """Sua task. status la 'needsAction' hoac 'completed'. Chi truong nao truyen vao moi bi doi."""
    body = {}
    if title is not None:
        body["title"] = title
    if notes is not None:
        body["notes"] = notes
    if due is not None:
        body["due"] = _due(due)
    if status is not None:
        body["status"] = status
        if status == "needsAction":
            body["completed"] = None
    return _fmt(svc().tasks().patch(tasklist=list_id, task=task_id, body=body).execute())


@mcp.tool()
def complete_task(task_id: str, list_id: str = "@default") -> dict:
    """Danh dau task da xong."""
    return update_task(task_id, list_id, status="completed")


@mcp.tool()
def delete_task(task_id: str, list_id: str = "@default") -> str:
    """Xoa mot task."""
    svc().tasks().delete(tasklist=list_id, task=task_id).execute()
    return "deleted"


@mcp.tool()
def move_task(
    task_id: str,
    list_id: str = "@default",
    destination_list_id: str | None = None,
    parent_id: str | None = None,
    previous_id: str | None = None,
) -> dict:
    """Doi vi tri task: sang list khac (destination_list_id), lam subtask (parent_id), hoac xep sau task khac (previous_id)."""
    kw = {}
    if destination_list_id:
        kw["destinationTasklist"] = destination_list_id
    if parent_id:
        kw["parent"] = parent_id
    if previous_id:
        kw["previous"] = previous_id
    return _fmt(svc().tasks().move(tasklist=list_id, task=task_id, **kw).execute())


@mcp.tool()
def create_task_list(title: str) -> dict:
    """Tao task list moi."""
    r = svc().tasklists().insert(body={"title": title}).execute()
    return {"id": r["id"], "title": r["title"]}


@mcp.tool()
def rename_task_list(list_id: str, title: str) -> dict:
    """Doi ten task list."""
    r = svc().tasklists().patch(tasklist=list_id, body={"title": title}).execute()
    return {"id": r["id"], "title": r["title"]}


@mcp.tool()
def clear_completed(list_id: str = "@default") -> str:
    """An tat ca task da xong khoi list (Google van giu trong lich su)."""
    svc().tasks().clear(tasklist=list_id).execute()
    return "cleared"


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "auth":
        _get_creds(interactive=True)
        print("OK - da luu token.json. Gio mo lai Claude Desktop.")
    else:
        mcp.run()
