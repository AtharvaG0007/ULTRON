import asyncio
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import database as db
from .brain import process_chat_turn
from .config import ROOT_DIR, get_google_status, load_settings, mask_secret, save_runtime_overrides
from .tools.calendar_meet import create_calendar_event, list_calendar_events, start_instant_meet
from .tools.stocks import compare_stocks, get_stock_research
from .tools.system_control import (
    SCREENSHOT_DIR,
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
from .voice import fetch_available_voices, synthesize_speech


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init_db()
    yield


app = FastAPI(title="ULTRON Neural Assistant API", version="1.0.0", lifespan=lifespan)

settings = load_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_origin.rstrip("/"),
        "https://ultron-nine-zeta.vercel.app",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# === REQUEST MODELS ===

class ChatRequest(BaseModel):
    message: str
    session_id: str = "default"


class VoiceSpeakRequest(BaseModel):
    text: str
    voice_id: Optional[str] = None
    model_id: Optional[str] = None


class MemoryCreateRequest(BaseModel):
    content: str
    category: str = "fact"
    importance: int = 3
    tags: list[str] = []


class CalendarCreateRequest(BaseModel):
    title: str
    start_time: Optional[str] = None
    duration_minutes: int = 30
    description: str = ""
    attendees: list[str] = []
    include_meet_link: bool = True


class MeetStartRequest(BaseModel):
    topic: str = "ULTRON Instant Meet"
    attendees: list[str] = []


class ConfigUpdateRequest(BaseModel):
    gemini_api_key: Optional[str] = None
    gemini_model: Optional[str] = None
    elevenlabs_api_key: Optional[str] = None
    voice_id: Optional[str] = None
    elevenlabs_model_id: Optional[str] = None
    youtube_api_key: Optional[str] = None
    system_access_enabled: Optional[bool] = None
    allow_shell_commands: Optional[bool] = None


class LaunchRequest(BaseModel):
    target: str
    args: list[str] = []


class ProcessActionRequest(BaseModel):
    action: str = "list"
    pid: Optional[int] = None
    name: Optional[str] = None


class SystemActionRequest(BaseModel):
    action: str


class ShellCommandRequest(BaseModel):
    command: str
    timeout_seconds: int = 20


class WriteFileRequest(BaseModel):
    path: str
    content: str
    append: bool = False


# === SYSTEM & CONFIG ===

@app.get("/api/health")
async def health():
    s = load_settings()
    google = get_google_status(s)
    return {
        "status": "online",
        "brain": {"provider": "gemini", "model": s.gemini_model, "configured": bool(s.gemini_api_key)},
        "voice": {"provider": "elevenlabs", "voice_id": s.voice_id, "configured": bool(s.elevenlabs_api_key)},
        "youtube": {"configured_api_key": bool(s.youtube_api_key), "mode": "api_v3" if s.youtube_api_key else "public_search"},
        "calendar_meet": google,
        "memory_count": len(db.list_memories(limit=500)),
        "system_access": {
            "enabled": s.system_access_enabled,
            "shell_enabled": s.allow_shell_commands,
        },
    }


@app.get("/api/config")
async def get_config():
    s = load_settings()
    return {
        "gemini_configured": bool(s.gemini_api_key),
        "gemini_api_key_masked": mask_secret(s.gemini_api_key),
        "gemini_model": s.gemini_model,
        "elevenlabs_configured": bool(s.elevenlabs_api_key),
        "elevenlabs_api_key_masked": mask_secret(s.elevenlabs_api_key),
        "voice_id": s.voice_id,
        "elevenlabs_model_id": s.elevenlabs_model_id,
        "youtube_configured": bool(s.youtube_api_key),
        "youtube_api_key_masked": mask_secret(s.youtube_api_key),
        "google_calendar": get_google_status(s),
        "system_access_enabled": s.system_access_enabled,
        "allow_shell_commands": s.allow_shell_commands,
    }


@app.post("/api/config")
async def update_config(req: ConfigUpdateRequest):
    updates = {k: v for k, v in req.model_dump().items() if v is not None and v != ""}
    s = save_runtime_overrides(updates)
    return {
        "status": "updated",
        "gemini_configured": bool(s.gemini_api_key),
        "elevenlabs_configured": bool(s.elevenlabs_api_key),
        "voice_id": s.voice_id,
        "gemini_model": s.gemini_model,
        "system_access_enabled": s.system_access_enabled,
        "allow_shell_commands": s.allow_shell_commands,
    }


# === BRAIN / CHAT ===

@app.post("/api/chat")
async def chat(req: ChatRequest):
    try:
        return await process_chat_turn(req.message, session_id=req.session_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Brain processing error: {exc}")


@app.get("/api/history")
async def history(session_id: str = "default", limit: int = 30):
    return {"messages": db.get_recent_messages(session_id=session_id, limit=limit)}


@app.delete("/api/history")
async def reset_history(session_id: str = "default"):
    db.clear_messages(session_id=session_id)
    return {"status": "cleared"}


# === VOICE (ELEVENLABS) ===

@app.get("/api/voice/voices")
async def get_voices():
    return await fetch_available_voices()


@app.post("/api/voice/speak")
async def speak(req: VoiceSpeakRequest):
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text is required.")
    try:
        audio_bytes = await synthesize_speech(
            text=req.text,
            voice_id=req.voice_id,
            model_id=req.model_id,
        )
        return Response(content=audio_bytes, media_type="audio/mpeg")
    except ValueError as exc:
        raise HTTPException(status_code=424, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc))


# === MEMORY ===

@app.get("/api/memory")
async def get_memories(q: str = "", category: Optional[str] = None, limit: int = 50):
    if q.strip():
        items = db.search_memories(q.strip(), limit=limit)
    else:
        items = db.list_memories(category=category, limit=limit)
    return {"memories": items}


@app.post("/api/memory")
async def create_memory(req: MemoryCreateRequest):
    if not req.content.strip():
        raise HTTPException(status_code=400, detail="Memory content is required.")
    item = db.add_memory(
        content=req.content,
        category=req.category,
        importance=req.importance,
        tags=req.tags,
    )
    return {"memory": item}


@app.delete("/api/memory/{memory_id}")
async def remove_memory(memory_id: int):
    ok = db.delete_memory(memory_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Memory not found.")
    return {"status": "deleted", "id": memory_id}


# === YOUTUBE ===

@app.get("/api/tools/youtube")
async def youtube_search(q: str = Query(..., min_length=1), max_results: int = 6):
    return await search_youtube_async(query=q, max_results=max_results)


# === CALENDAR & MEET ===

@app.get("/api/tools/calendar")
async def calendar_list(days_ahead: int = 14, max_results: int = 15):
    return await asyncio.to_thread(list_calendar_events, days_ahead=days_ahead, max_results=max_results)


@app.post("/api/tools/calendar")
async def calendar_create(req: CalendarCreateRequest):
    return await asyncio.to_thread(
        create_calendar_event,
        title=req.title,
        start_time=req.start_time,
        duration_minutes=req.duration_minutes,
        description=req.description,
        attendees=req.attendees,
        include_meet_link=req.include_meet_link,
    )


@app.delete("/api/tools/calendar/{event_id}")
async def calendar_delete(event_id: int):
    ok = db.delete_local_event(event_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Local event not found.")
    return {"status": "deleted", "id": event_id}


@app.post("/api/tools/meet/start")
async def meet_start(req: MeetStartRequest):
    return await asyncio.to_thread(start_instant_meet, topic=req.topic, attendees=req.attendees)


# === STOCK RESEARCH ===

@app.get("/api/tools/stocks/{symbol}")
async def stock_research(symbol: str, period: str = "1mo"):
    return await asyncio.to_thread(get_stock_research, symbol=symbol, period=period)


@app.get("/api/tools/stocks")
async def stock_compare(symbols: str = Query(..., description="Comma-separated ticker symbols")):
    sym_list = [s.strip() for s in symbols.split(",") if s.strip()]
    return await asyncio.to_thread(compare_stocks, symbols=sym_list)


# === DEVICE SYSTEM CONTROL ===

@app.get("/api/tools/system/stats")
async def system_stats():
    return await asyncio.to_thread(get_system_stats)


@app.get("/api/tools/system/files")
async def system_list_files(path: str = "~", max_items: int = 60):
    return await asyncio.to_thread(list_directory, path=path, max_items=max_items)


@app.get("/api/tools/system/search")
async def system_search_files(directory: str = "~", pattern: str = "*", max_results: int = 30):
    return await asyncio.to_thread(search_files, directory=directory, pattern=pattern, max_results=max_results)


@app.get("/api/tools/system/read")
async def system_read_file(path: str = Query(...)):
    return await asyncio.to_thread(read_local_file, path=path)


@app.post("/api/tools/system/write")
async def system_write_file(req: WriteFileRequest):
    return await asyncio.to_thread(write_local_file, path=req.path, content=req.content, append=req.append)


@app.post("/api/tools/system/launch")
async def system_launch(req: LaunchRequest):
    return await asyncio.to_thread(launch_application, target=req.target, args=req.args)


@app.post("/api/tools/system/process")
async def system_process(req: ProcessActionRequest):
    return await asyncio.to_thread(manage_process, action=req.action, pid=req.pid, name=req.name)


@app.post("/api/tools/system/action")
async def system_action(req: SystemActionRequest):
    return await asyncio.to_thread(system_control_action, action=req.action)


@app.post("/api/tools/system/shell")
async def system_shell(req: ShellCommandRequest):
    return await asyncio.to_thread(run_powershell, command=req.command, timeout_seconds=req.timeout_seconds)


@app.get("/api/tools/system/screenshot/{filename}")
async def system_screenshot_file(filename: str):
    safe_name = filename.replace("/", "").replace("\\", "")
    file_path = SCREENSHOT_DIR / safe_name
    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="Screenshot not found.")
    return FileResponse(path=str(file_path), media_type="image/png")


# === SERVE BUILT FRONTEND (SINGLE-PROCESS LAUNCH) ===

FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.exists() and candidate.is_file():
            return FileResponse(path=str(candidate))
        return FileResponse(path=str(FRONTEND_DIST / "index.html"))
