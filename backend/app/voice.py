from typing import Any, Optional
import httpx

from .config import load_settings

CURATED_VOICES = [
    {"voice_id": "5TRz5r2w9uv0vYpTSXCU", "name": "ULTRON Primary (Custom VOICE_ID)", "category": "custom"},
    {"voice_id": "pNInz6obpgDQGcFmaJgB", "name": "Adam (Deep / Authoritative)", "category": "premade"},
    {"voice_id": "ErXwobaYiN019PkySvjV", "name": "Antoni (Warm / Articulated)", "category": "premade"},
    {"voice_id": "VR6AewLTigWG4xSOukaG", "name": "Arnold (Crisp / Resonant)", "category": "premade"},
    {"voice_id": "EXAVITQu4vr4xnSDxMaL", "name": "Sarah (Clear / Professional)", "category": "premade"},
    {"voice_id": "onwK4e9ZLuTAKqWW03F9", "name": "Daniel (British / Tactical)", "category": "premade"},
]


async def synthesize_speech(
    text: str,
    voice_id: Optional[str] = None,
    model_id: Optional[str] = None,
) -> bytes:
    settings = load_settings()
    if not settings.elevenlabs_api_key:
        raise ValueError("ELEVENLABS_API_KEY is not configured.")

    target_voice_id = (voice_id or settings.voice_id or "5TRz5r2w9uv0vYpTSXCU").strip()
    target_model = (model_id or settings.elevenlabs_model_id or "eleven_multilingual_v2").strip()

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{target_voice_id}"
    headers = {
        "xi-api-key": settings.elevenlabs_api_key,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
    }
    payload = {
        "text": text,
        "model_id": target_model,
        "voice_settings": {
            "stability": 0.45,
            "similarity_boost": 0.78,
            "style": 0.25,
            "use_speaker_boost": True,
        },
    }

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(url, headers=headers, json=payload)
        if resp.status_code >= 400:
            detail = resp.text[:300]
            raise RuntimeError(f"ElevenLabs API error ({resp.status_code}): {detail}")
        return resp.content


async def fetch_available_voices() -> dict[str, Any]:
    settings = load_settings()
    if not settings.elevenlabs_api_key:
        return {
            "configured": False,
            "active_voice_id": settings.voice_id,
            "voices": CURATED_VOICES,
        }

    url = "https://api.elevenlabs.io/v1/voices"
    headers = {"xi-api-key": settings.elevenlabs_api_key}
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url, headers=headers)
            resp.raise_for_status()
            data = resp.json()
            voices = [
                {
                    "voice_id": v.get("voice_id"),
                    "name": v.get("name"),
                    "category": v.get("category", "custom"),
                    "labels": v.get("labels", {}),
                }
                for v in data.get("voices", [])
            ]
            return {
                "configured": True,
                "active_voice_id": settings.voice_id,
                "voices": voices or CURATED_VOICES,
            }
    except Exception as exc:
        return {
            "configured": True,
            "active_voice_id": settings.voice_id,
            "voices": CURATED_VOICES,
            "warning": str(exc),
        }
