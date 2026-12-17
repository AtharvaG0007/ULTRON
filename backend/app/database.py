import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from .config import load_settings


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection() -> sqlite3.Connection:
    settings = load_settings()
    db_path = Path(settings.ultron_db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_connection()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL DEFAULT 'fact',
                content TEXT NOT NULL,
                importance INTEGER NOT NULL DEFAULT 3,
                tags TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                access_count INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL DEFAULT 'default',
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                tool_events TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS calendar_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                attendees TEXT NOT NULL DEFAULT '[]',
                meet_link TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'local',
                created_at TEXT NOT NULL
            );
            """
        )
        conn.commit()
    finally:
        conn.close()


# === MEMORY OPERATIONS ===

def add_memory(
    content: str,
    category: str = "fact",
    importance: int = 3,
    tags: Optional[list[str]] = None,
) -> dict[str, Any]:
    now = _utc_now()
    tags_json = json.dumps(tags or [])
    importance = max(1, min(5, int(importance)))
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO memories (category, content, importance, tags, created_at, updated_at, access_count)
            VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            (category, content.strip(), importance, tags_json, now, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM memories WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row_to_memory(row)
    finally:
        conn.close()


def list_memories(category: Optional[str] = None, limit: int = 50) -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        if category:
            rows = conn.execute(
                "SELECT * FROM memories WHERE category = ? ORDER BY importance DESC, updated_at DESC LIMIT ?",
                (category, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM memories ORDER BY importance DESC, updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [_row_to_memory(r) for r in rows]
    finally:
        conn.close()


def search_memories(query: str, limit: int = 8) -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute("SELECT * FROM memories ORDER BY updated_at DESC").fetchall()
        if not rows:
            return []

        terms = [t.strip().lower() for t in query.split() if len(t.strip()) >= 2]
        scored: list[tuple[float, sqlite3.Row]] = []
        for row in rows:
            haystack = f"{row['category']} {row['content']} {row['tags']}".lower()
            matches = sum(1 for term in terms if term in haystack)
            if terms and matches == 0:
                continue
            score = matches * 3.0 + float(row["importance"]) * 0.8 + min(row["access_count"], 10) * 0.1
            scored.append((score, row))

        scored.sort(key=lambda item: item[0], reverse=True)
        top_rows = [item[1] for item in scored[:limit]]

        # Bump access count for retrieved memories
        if top_rows:
            ids = [r["id"] for r in top_rows]
            placeholders = ",".join("?" for _ in ids)
            conn.execute(
                f"UPDATE memories SET access_count = access_count + 1 WHERE id IN ({placeholders})",
                ids,
            )
            conn.commit()

        return [_row_to_memory(r) for r in top_rows]
    finally:
        conn.close()


def delete_memory(memory_id: int) -> bool:
    conn = get_connection()
    try:
        cur = conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def _row_to_memory(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "category": row["category"],
        "content": row["content"],
        "importance": row["importance"],
        "tags": json.loads(row["tags"] or "[]"),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "access_count": row["access_count"],
    }


# === CONVERSATION HISTORY ===

def append_message(
    role: str,
    content: str,
    session_id: str = "default",
    tool_events: Optional[list[dict[str, Any]]] = None,
) -> dict[str, Any]:
    now = _utc_now()
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO messages (session_id, role, content, tool_events, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (session_id, role, content, json.dumps(tool_events or []), now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM messages WHERE id = ?", (cur.lastrowid,)).fetchone()
        return {
            "id": row["id"],
            "session_id": row["session_id"],
            "role": row["role"],
            "content": row["content"],
            "tool_events": json.loads(row["tool_events"] or "[]"),
            "created_at": row["created_at"],
        }
    finally:
        conn.close()


def get_recent_messages(session_id: str = "default", limit: int = 20) -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute(
            """
            SELECT * FROM (
                SELECT * FROM messages WHERE session_id = ? ORDER BY id DESC LIMIT ?
            ) ORDER BY id ASC
            """,
            (session_id, limit),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "session_id": r["session_id"],
                "role": r["role"],
                "content": r["content"],
                "tool_events": json.loads(r["tool_events"] or "[]"),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def clear_messages(session_id: str = "default") -> None:
    conn = get_connection()
    try:
        conn.execute("DELETE FROM messages WHERE session_id = ?", (session_id,))
        conn.commit()
    finally:
        conn.close()


# === LOCAL CALENDAR FALLBACK ===

def add_local_event(
    title: str,
    start_time: str,
    end_time: str,
    description: str = "",
    attendees: Optional[list[str]] = None,
    meet_link: str = "",
) -> dict[str, Any]:
    now = _utc_now()
    conn = get_connection()
    try:
        cur = conn.execute(
            """
            INSERT INTO calendar_events (title, description, start_time, end_time, attendees, meet_link, source, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'local', ?)
            """,
            (title, description, start_time, end_time, json.dumps(attendees or []), meet_link, now),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM calendar_events WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row_to_event(row)
    finally:
        conn.close()


def list_local_events(limit: int = 20) -> list[dict[str, Any]]:
    conn = get_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM calendar_events ORDER BY start_time ASC LIMIT ?",
            (limit,),
        ).fetchall()
        return [_row_to_event(r) for r in rows]
    finally:
        conn.close()


def delete_local_event(event_id: int) -> bool:
    conn = get_connection()
    try:
        cur = conn.execute("DELETE FROM calendar_events WHERE id = ?", (event_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def _row_to_event(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "title": row["title"],
        "description": row["description"],
        "start_time": row["start_time"],
        "end_time": row["end_time"],
        "attendees": json.loads(row["attendees"] or "[]"),
        "meet_link": row["meet_link"],
        "source": row["source"],
        "created_at": row["created_at"],
    }
