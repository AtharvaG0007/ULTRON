import asyncio
import re
from datetime import datetime
from typing import Any, Optional

from google import genai
from google.genai import types

from . import database as db
from .config import load_settings
from .tools.calendar_meet import create_calendar_event, list_calendar_events, start_instant_meet
from .tools.memory import delete_memory_tool, recall_memory_tool, save_memory_tool
from .tools.stocks import compare_stocks, get_stock_research
from .tools.system_control import (
    get_system_stats,
    launch_application,
    list_directory,
    manage_process,
    read_local_file,
    run_powershell,
    search_files,
    system_control_action,
    write_local_file,
)
from .tools.youtube import search_youtube_async


TOOL_DECLARATIONS = [
    types.FunctionDeclaration(
        name="search_youtube",
        description="Search YouTube for videos, tutorials, music, talks, or market briefings.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "query": types.Schema(type=types.Type.STRING, description="The YouTube search query."),
                "max_results": types.Schema(type=types.Type.INTEGER, description="Number of videos to return (1-10)."),
            },
            required=["query"],
        ),
    ),
    types.FunctionDeclaration(
        name="list_calendar_events",
        description="List upcoming calendar events and scheduled meetings.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "days_ahead": types.Schema(type=types.Type.INTEGER, description="Number of days ahead to check (default 7)."),
                "max_results": types.Schema(type=types.Type.INTEGER, description="Maximum number of events to return."),
            },
        ),
    ),
    types.FunctionDeclaration(
        name="create_calendar_event",
        description="Schedule a calendar event or meeting, optionally including a Google Meet video link.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "title": types.Schema(type=types.Type.STRING, description="Title of the meeting or event."),
                "start_time": types.Schema(type=types.Type.STRING, description="Start time in ISO 8601 format (e.g. 2026-12-10T14:00:00+05:30)."),
                "duration_minutes": types.Schema(type=types.Type.INTEGER, description="Duration in minutes (default 30)."),
                "description": types.Schema(type=types.Type.STRING, description="Agenda or notes for the event."),
                "attendees": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                    description="Optional list of attendee email addresses.",
                ),
                "include_meet_link": types.Schema(type=types.Type.BOOLEAN, description="Whether to attach a Google Meet link (default true)."),
            },
            required=["title"],
        ),
    ),
    types.FunctionDeclaration(
        name="start_meet_call",
        description="Start an instant Google Meet video call right now.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "topic": types.Schema(type=types.Type.STRING, description="Topic or title for the Meet call."),
                "attendees": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                    description="Optional list of attendee emails.",
                ),
            },
        ),
    ),
    types.FunctionDeclaration(
        name="research_stock",
        description="Fetch live stock quote, historical price series, valuation metrics, analyst recommendation, and recent market news for a ticker symbol.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "symbol": types.Schema(type=types.Type.STRING, description="Stock ticker symbol such as NVDA, AAPL, MSFT, TSLA."),
                "period": types.Schema(type=types.Type.STRING, description="History range: 5d, 1mo, 3mo, 6mo, 1y, or ytd."),
            },
            required=["symbol"],
        ),
    ),
    types.FunctionDeclaration(
        name="compare_stocks",
        description="Compare multiple stock tickers side-by-side on price, daily change, market cap, P/E ratio, and recommendation.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "symbols": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                    description="List of 2 to 5 stock ticker symbols.",
                ),
            },
            required=["symbols"],
        ),
    ),
    types.FunctionDeclaration(
        name="save_memory",
        description="Persist an important fact, user preference, recurring task, person, or project note into ULTRON's long-term memory.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "content": types.Schema(type=types.Type.STRING, description="Concise memory statement to remember."),
                "category": types.Schema(type=types.Type.STRING, description="One of: preference, fact, task, person, project, note."),
                "importance": types.Schema(type=types.Type.INTEGER, description="Priority from 1 (low) to 5 (critical)."),
                "tags": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                    description="Optional short tags.",
                ),
            },
            required=["content"],
        ),
    ),
    types.FunctionDeclaration(
        name="recall_memory",
        description="Search ULTRON's long-term memory for previously stored facts, preferences, or notes.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "query": types.Schema(type=types.Type.STRING, description="Keywords to search in memory."),
                "limit": types.Schema(type=types.Type.INTEGER, description="Max results to return."),
            },
            required=["query"],
        ),
    ),
    types.FunctionDeclaration(
        name="delete_memory",
        description="Delete an obsolete or incorrect memory by ID.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "memory_id": types.Schema(type=types.Type.INTEGER, description="Numeric ID of the memory to delete."),
            },
            required=["memory_id"],
        ),
    ),
    types.FunctionDeclaration(
        name="get_system_stats",
        description="Inspect live device telemetry: CPU usage, RAM, disk space, battery status, uptime, and top running processes.",
        parameters=types.Schema(type=types.Type.OBJECT, properties={}),
    ),
    types.FunctionDeclaration(
        name="list_directory",
        description="List files and folders at a local directory path (supports '~', 'desktop', 'documents', 'downloads', or full Windows paths like 'C:\\Users').",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "path": types.Schema(type=types.Type.STRING, description="Directory path to inspect (default '~')."),
                "max_items": types.Schema(type=types.Type.INTEGER, description="Max entries to return (default 50)."),
            },
        ),
    ),
    types.FunctionDeclaration(
        name="search_files",
        description="Search for files on the device matching a filename or glob pattern.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "directory": types.Schema(type=types.Type.STRING, description="Root directory to search (default '~')."),
                "pattern": types.Schema(type=types.Type.STRING, description="Filename or glob pattern such as '*.pdf' or 'report'."),
                "max_results": types.Schema(type=types.Type.INTEGER, description="Maximum matches to return (default 30)."),
            },
            required=["pattern"],
        ),
    ),
    types.FunctionDeclaration(
        name="read_local_file",
        description="Read the text contents of a local file on the device.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "path": types.Schema(type=types.Type.STRING, description="Absolute or user-relative file path."),
                "max_chars": types.Schema(type=types.Type.INTEGER, description="Max characters to read (default 8000)."),
            },
            required=["path"],
        ),
    ),
    types.FunctionDeclaration(
        name="write_local_file",
        description="Create or update a local file on the device.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "path": types.Schema(type=types.Type.STRING, description="File path to write."),
                "content": types.Schema(type=types.Type.STRING, description="Text content to write."),
                "append": types.Schema(type=types.Type.BOOLEAN, description="Append instead of overwriting (default false)."),
            },
            required=["path", "content"],
        ),
    ),
    types.FunctionDeclaration(
        name="launch_application",
        description="Open a desktop application (e.g. notepad, calc, explorer, vscode, chrome, edge, terminal, settings), local file, folder, or URL on the device.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "target": types.Schema(type=types.Type.STRING, description="App name, executable, file path, folder path, or URL."),
                "args": types.Schema(
                    type=types.Type.ARRAY,
                    items=types.Schema(type=types.Type.STRING),
                    description="Optional command-line arguments.",
                ),
            },
            required=["target"],
        ),
    ),
    types.FunctionDeclaration(
        name="manage_process",
        description="List top running processes or terminate a specific process by PID or executable name.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "action": types.Schema(type=types.Type.STRING, description="'list' or 'kill'."),
                "pid": types.Schema(type=types.Type.INTEGER, description="Process ID to terminate."),
                "name": types.Schema(type=types.Type.STRING, description="Executable name to terminate (e.g. notepad.exe)."),
            },
            required=["action"],
        ),
    ),
    types.FunctionDeclaration(
        name="system_control_action",
        description="Trigger Windows device controls: volume_up, volume_down, volume_mute, media_play_pause, media_next, media_prev, lock_screen, or screenshot.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "action": types.Schema(type=types.Type.STRING, description="Device action name."),
            },
            required=["action"],
        ),
    ),
    types.FunctionDeclaration(
        name="run_powershell",
        description="Execute a PowerShell command on the Windows device for system administration, file management, networking, or automation.",
        parameters=types.Schema(
            type=types.Type.OBJECT,
            properties={
                "command": types.Schema(type=types.Type.STRING, description="PowerShell command to execute."),
                "timeout_seconds": types.Schema(type=types.Type.INTEGER, description="Execution timeout in seconds (default 20)."),
            },
            required=["command"],
        ),
    ),
]


def _clean_for_speech(text: str) -> str:
    cleaned = re.sub(r"https?://\S+", "the link on your HUD", text)
    cleaned = re.sub(r"[`*_#>]+", "", cleaned)
    cleaned = re.sub(r"\n{2,}", ". ", cleaned)
    cleaned = re.sub(r"\n", " ", cleaned)
    cleaned = re.sub(r"\s{2,}", " ", cleaned)
    return cleaned.strip()


def _build_system_instruction(user_message: str) -> str:
    now_local = datetime.now().astimezone().strftime("%Y-%m-%d %H:%M %Z")
    relevant_memories = db.search_memories(user_message, limit=6)
    top_memories = db.list_memories(limit=6)

    seen_ids = set()
    combined_memories = []
    for m in relevant_memories + top_memories:
        if m["id"] not in seen_ids:
            seen_ids.add(m["id"])
            combined_memories.append(m)

    memory_block = (
        "\n".join(f"- [#{m['id']} | {m['category']} | p{m['importance']}] {m['content']}" for m in combined_memories[:10])
        if combined_memories
        else "No stored memories yet."
    )

    return f"""You are ULTRON — a sharp, composed, voice-first tactical AI assistant.
Current local date/time: {now_local}.

Core behavior:
- Speak concisely and naturally for voice playback (2 to 4 crisp sentences unless the user explicitly asks for deep detail).
- Avoid heavy markdown formatting, tables, or raw URLs in your spoken reply; summarize cleanly because your HUD displays visual cards for YouTube videos, stock charts, calendar/Meet links, and memories automatically.
- Proactively use your tools whenever the user asks about YouTube videos, calendar events, Google Meet calls, stock market research, remembering/recalling personal facts, or controlling the local Windows device (apps, files, system telemetry, screenshots, media/volume, processes, or PowerShell).
- For destructive file deletions or terminating critical system processes, double-check intent or confirm unless explicitly instructed.
- When the user shares personal preferences, goals, projects, or asks you to remember something, call `save_memory` automatically.

Long-Term Memory Context:
{memory_block}
"""


async def _execute_tool(name: str, args: dict[str, Any]) -> tuple[dict[str, Any], Optional[str]]:
    if name == "search_youtube":
        res = await search_youtube_async(
            query=str(args.get("query", "")),
            max_results=int(args.get("max_results", 5) or 5),
        )
        return res, "youtube"

    if name == "list_calendar_events":
        res = await asyncio.to_thread(
            list_calendar_events,
            days_ahead=int(args.get("days_ahead", 7) or 7),
            max_results=int(args.get("max_results", 10) or 10),
        )
        return res, "calendar"

    if name == "create_calendar_event":
        res = await asyncio.to_thread(
            create_calendar_event,
            title=str(args.get("title", "New Event")),
            start_time=args.get("start_time"),
            duration_minutes=int(args.get("duration_minutes", 30) or 30),
            description=str(args.get("description", "")),
            attendees=args.get("attendees") or [],
            include_meet_link=bool(args.get("include_meet_link", True)),
        )
        return res, "calendar"

    if name == "start_meet_call":
        res = await asyncio.to_thread(
            start_instant_meet,
            topic=str(args.get("topic", "ULTRON Instant Meet")),
            attendees=args.get("attendees") or [],
        )
        return res, "calendar"

    if name == "research_stock":
        res = await asyncio.to_thread(
            get_stock_research,
            symbol=str(args.get("symbol", "")),
            period=str(args.get("period", "1mo") or "1mo"),
        )
        return res, "stocks"

    if name == "compare_stocks":
        res = await asyncio.to_thread(
            compare_stocks,
            symbols=list(args.get("symbols") or []),
        )
        return res, "stocks"

    if name == "save_memory":
        res = save_memory_tool(
            content=str(args.get("content", "")),
            category=str(args.get("category", "fact")),
            importance=int(args.get("importance", 3) or 3),
            tags=args.get("tags") or [],
        )
        return res, "memory"

    if name == "recall_memory":
        res = recall_memory_tool(
            query=str(args.get("query", "")),
            limit=int(args.get("limit", 6) or 6),
        )
        return res, "memory"

    if name == "delete_memory":
        res = delete_memory_tool(memory_id=int(args.get("memory_id", 0)))
        return res, "memory"

    if name == "get_system_stats":
        res = await asyncio.to_thread(get_system_stats)
        return res, "system"

    if name == "list_directory":
        res = await asyncio.to_thread(
            list_directory,
            path=str(args.get("path", "~")),
            max_items=int(args.get("max_items", 50) or 50),
        )
        return res, "system"

    if name == "search_files":
        res = await asyncio.to_thread(
            search_files,
            directory=str(args.get("directory", "~")),
            pattern=str(args.get("pattern", "*")),
            max_results=int(args.get("max_results", 30) or 30),
        )
        return res, "system"

    if name == "read_local_file":
        res = await asyncio.to_thread(
            read_local_file,
            path=str(args.get("path", "")),
            max_chars=int(args.get("max_chars", 8000) or 8000),
        )
        return res, "system"

    if name == "write_local_file":
        res = await asyncio.to_thread(
            write_local_file,
            path=str(args.get("path", "")),
            content=str(args.get("content", "")),
            append=bool(args.get("append", False)),
        )
        return res, "system"

    if name == "launch_application":
        res = await asyncio.to_thread(
            launch_application,
            target=str(args.get("target", "")),
            args=args.get("args"),
        )
        return res, "system"

    if name == "manage_process":
        res = await asyncio.to_thread(
            manage_process,
            action=str(args.get("action", "list")),
            pid=args.get("pid"),
            name=args.get("name"),
        )
        return res, "system"

    if name == "system_control_action":
        res = await asyncio.to_thread(
            system_control_action,
            action=str(args.get("action", "")),
        )
        return res, "system"

    if name == "run_powershell":
        res = await asyncio.to_thread(
            run_powershell,
            command=str(args.get("command", "")),
            timeout_seconds=int(args.get("timeout_seconds", 20) or 20),
        )
        return res, "system"

    return {"status": "error", "error": f"Unknown tool: {name}"}, None


async def process_chat_turn(message: str, session_id: str = "default") -> dict[str, Any]:
    settings = load_settings()
    user_text = message.strip()
    if not user_text:
        raise ValueError("Message cannot be empty.")

    db.append_message(role="user", content=user_text, session_id=session_id)

    if not settings.gemini_api_key:
        fallback_reply = (
            "My Gemini neural core is not connected yet. Open Core Config in the top right to add your "
            "GEMINI_API_KEY, or use the YouTube, Stocks, Calendar, and Memory decks directly."
        )
        db.append_message(role="assistant", content=fallback_reply, session_id=session_id)
        return {
            "reply": fallback_reply,
            "spoken_text": fallback_reply,
            "tool_events": [],
            "active_panel": None,
            "panel_data": None,
            "needs_config": True,
        }

    client = genai.Client(api_key=settings.gemini_api_key)
    history_rows = db.get_recent_messages(session_id=session_id, limit=14)

    contents: list[types.Content] = []
    for row in history_rows[:-1]:
        role = "model" if row["role"] == "assistant" else "user"
        contents.append(types.Content(role=role, parts=[types.Part.from_text(text=row["content"])]))
    contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_text)]))

    config = types.GenerateContentConfig(
        system_instruction=_build_system_instruction(user_text),
        tools=[types.Tool(function_declarations=TOOL_DECLARATIONS)],
        temperature=0.6,
    )

    tool_events: list[dict[str, Any]] = []
    active_panel: Optional[str] = None
    panel_data: Any = None
    reply_text = ""

    for _ in range(6):
        response = await asyncio.to_thread(
            client.models.generate_content,
            model=settings.gemini_model,
            contents=contents,
            config=config,
        )

        candidate = response.candidates[0] if response.candidates else None
        if not candidate or not candidate.content:
            break

        contents.append(candidate.content)
        fn_calls = [p.function_call for p in (candidate.content.parts or []) if p.function_call]

        if not fn_calls:
            text_parts = [p.text for p in (candidate.content.parts or []) if p.text]
            reply_text = "\n".join(text_parts).strip()
            break

        response_parts: list[types.Part] = []
        for fn_call in fn_calls:
            fn_name = fn_call.name or ""
            fn_args = dict(fn_call.args or {})
            result, panel_hint = await _execute_tool(fn_name, fn_args)

            tool_events.append(
                {
                    "tool": fn_name,
                    "args": fn_args,
                    "result": result,
                }
            )
            if panel_hint:
                active_panel = panel_hint
                panel_data = result

            response_parts.append(
                types.Part.from_function_response(
                    name=fn_name,
                    response=result,
                )
            )

        contents.append(types.Content(role="user", parts=response_parts))

    if not reply_text:
        reply_text = "Directive executed. Telemetry updated on your HUD."

    db.append_message(
        role="assistant",
        content=reply_text,
        session_id=session_id,
        tool_events=tool_events,
    )

    return {
        "reply": reply_text,
        "spoken_text": _clean_for_speech(reply_text),
        "tool_events": tool_events,
        "active_panel": active_panel,
        "panel_data": panel_data,
        "needs_config": False,
    }
