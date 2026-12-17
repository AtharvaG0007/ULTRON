import os
import json
from pathlib import Path
from typing import Any, Optional
from pydantic import BaseModel, Field
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BASE_DIR.parent

load_dotenv(ROOT_DIR / ".env")
load_dotenv(BASE_DIR / ".env")

RUNTIME_CONFIG_PATH = BASE_DIR / "ultron_runtime_config.json"


class Settings(BaseModel):
    # Active AI Brain selection: gemini | grok | claude | openai | openrouter
    brain_provider: str = os.getenv("BRAIN_PROVIDER", "gemini")

    # Google Gemini
    gemini_api_key: str = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

    # xAI Grok
    grok_api_key: str = os.getenv("GROK_API_KEY") or os.getenv("XAI_API_KEY") or ""
    grok_model: str = os.getenv("GROK_MODEL", "grok-3-mini")

    # Anthropic Claude
    claude_api_key: str = os.getenv("CLAUDE_API_KEY") or os.getenv("ANTHROPIC_API_KEY") or ""
    claude_model: str = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-5")

    # OpenAI
    openai_api_key: str = os.getenv("OPENAI_API_KEY", "")
    openai_model: str = os.getenv("OPENAI_MODEL", "gpt-4o-mini")

    # OpenRouter
    openrouter_api_key: str = os.getenv("OPENROUTER_API_KEY", "")
    openrouter_model: str = os.getenv("OPENROUTER_MODEL", "google/gemini-2.5-flash")

    # ElevenLabs Voice
    elevenlabs_api_key: str = os.getenv("ELEVENLABS_API_KEY", "")
    voice_id: str = os.getenv("VOICE_ID", "5TRz5r2w9uv0vYpTSXCU")
    elevenlabs_model_id: str = os.getenv("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2")

    # Tool & Integration API Keys
    youtube_api_key: str = os.getenv("YOUTUBE_API_KEY", "")
    tavily_api_key: str = os.getenv("TAVILY_API_KEY", "")
    finnhub_api_key: str = os.getenv("FINNHUB_API_KEY", "")

    # Custom / Other API Keys
    extra_api_keys: dict[str, str] = Field(default_factory=dict)

    # Google Calendar & Meet OAuth2
    google_credentials_path: str = os.getenv("GOOGLE_CREDENTIALS_PATH", "credentials.json")
    google_token_path: str = os.getenv("GOOGLE_TOKEN_PATH", "token.json")

    # Server & Device Control
    ultron_db_path: str = os.getenv("ULTRON_DB_PATH", str(BASE_DIR / "ultron_memory.db"))
    backend_port: int = int(os.getenv("BACKEND_PORT", "8000"))
    frontend_origin: str = os.getenv("FRONTEND_ORIGIN", "http://localhost:5173")
    system_access_enabled: bool = os.getenv("SYSTEM_ACCESS_ENABLED", "true").lower() in ("1", "true", "yes")
    allow_shell_commands: bool = os.getenv("ALLOW_SHELL_COMMANDS", "true").lower() in ("1", "true", "yes")


def load_settings() -> Settings:
    settings = Settings()
    if RUNTIME_CONFIG_PATH.exists():
        try:
            overrides = json.loads(RUNTIME_CONFIG_PATH.read_text(encoding="utf-8"))
            for key, val in overrides.items():
                if hasattr(settings, key) and val is not None:
                    if isinstance(val, str) and val == "":
                        continue
                    setattr(settings, key, val)
        except Exception:
            pass
    return settings


def save_runtime_overrides(updates: dict[str, Any]) -> Settings:
    current: dict[str, Any] = {}
    if RUNTIME_CONFIG_PATH.exists():
        try:
            current = json.loads(RUNTIME_CONFIG_PATH.read_text(encoding="utf-8"))
        except Exception:
            current = {}

    for key, val in updates.items():
        if key == "extra_api_keys" and isinstance(val, dict):
            existing = current.get("extra_api_keys", {})
            if not isinstance(existing, dict):
                existing = {}
            for k, v in val.items():
                clean_k = str(k).strip().upper().replace(" ", "_")
                if not clean_k:
                    continue
                if v == "__DELETE__":
                    existing.pop(clean_k, None)
                elif v:
                    existing[clean_k] = str(v).strip()
            current["extra_api_keys"] = existing
        elif val is not None:
            current[key] = val

    RUNTIME_CONFIG_PATH.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return load_settings()


def mask_secret(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}...{value[-4:]}"


def resolve_backend_path(path_str: str) -> Path:
    p = Path(path_str)
    if p.is_absolute():
        return p
    return BASE_DIR / p


def get_google_status(settings: Optional[Settings] = None) -> dict[str, Any]:
    s = settings or load_settings()
    creds_path = resolve_backend_path(s.google_credentials_path)
    token_path = resolve_backend_path(s.google_token_path)
    return {
        "credentials_present": creds_path.exists(),
        "token_present": token_path.exists(),
        "mode": "google_oauth" if token_path.exists() else "local_calendar_and_meet",
    }


def get_provider_statuses(settings: Optional[Settings] = None) -> dict[str, dict[str, Any]]:
    s = settings or load_settings()
    return {
        "gemini": {
            "label": "Google Gemini",
            "configured": bool(s.gemini_api_key),
            "model": s.gemini_model,
            "masked": mask_secret(s.gemini_api_key),
        },
        "grok": {
            "label": "xAI Grok",
            "configured": bool(s.grok_api_key),
            "model": s.grok_model,
            "masked": mask_secret(s.grok_api_key),
        },
        "claude": {
            "label": "Anthropic Claude",
            "configured": bool(s.claude_api_key),
            "model": s.claude_model,
            "masked": mask_secret(s.claude_api_key),
        },
        "openai": {
            "label": "OpenAI",
            "configured": bool(s.openai_api_key),
            "model": s.openai_model,
            "masked": mask_secret(s.openai_api_key),
        },
        "openrouter": {
            "label": "OpenRouter",
            "configured": bool(s.openrouter_api_key),
            "model": s.openrouter_model,
            "masked": mask_secret(s.openrouter_api_key),
        },
    }
