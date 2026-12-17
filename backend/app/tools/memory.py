from typing import Any, Optional
from .. import database as db


def save_memory_tool(
    content: str,
    category: str = "fact",
    importance: int = 3,
    tags: Optional[list[str]] = None,
) -> dict[str, Any]:
    """Save an important fact, user preference, task, or project detail to ULTRON's long-term memory."""
    allowed_categories = {"preference", "fact", "task", "person", "project", "note"}
    cat = category.lower().strip() if category else "fact"
    if cat not in allowed_categories:
        cat = "fact"
    mem = db.add_memory(content=content, category=cat, importance=importance, tags=tags or [])
    return {
        "status": "saved",
        "memory": mem,
    }


def recall_memory_tool(query: str, limit: int = 6) -> dict[str, Any]:
    """Search ULTRON's long-term memory for facts, preferences, or past notes matching the query."""
    matches = db.search_memories(query=query, limit=limit)
    if not matches and not query.strip():
        matches = db.list_memories(limit=limit)
    return {
        "status": "ok",
        "count": len(matches),
        "memories": matches,
    }


def delete_memory_tool(memory_id: int) -> dict[str, Any]:
    """Delete a memory entry by its numeric ID."""
    deleted = db.delete_memory(memory_id)
    return {
        "status": "deleted" if deleted else "not_found",
        "memory_id": memory_id,
    }
