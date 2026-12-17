# ULTRON — Voice-First AI Assistant

A futuristic **Orange / Blue** voice-first tactical AI assistant powered by **Gemini API** (brain + tool calling), **ElevenLabs (`VOICE_ID`)** (voice synthesis with browser TTS fallback), persistent **SQLite Long-Term Memory**, and integrated tools for **YouTube**, **Calendar & Google Meet**, and **Stock Research**.

## Features

- **Voice-First Arc Core HUD**: Interactive SVG + HTML5 Canvas radial audio visualizer with Push-to-Talk (`Space` or click), **Hands-Free Loop** mode, barge-in interruption, and live interim speech transcript (Chrome / Edge Web Speech API).
- **Gemini Brain (`backend/app/brain.py`)**: Uses the `google-genai` SDK with multi-step function calling and automatic long-term memory injection.
- **ElevenLabs Voice (`backend/app/voice.py`)**: Synthesizes speech via `POST /v1/text-to-speech/{VOICE_ID}` with voice selection & live test in **Core Config** (and automatic browser `speechSynthesis` fallback when unconfigured).
- **Tools (`backend/app/tools/`)**:
  - **YouTube (`youtube.py`)**: Searches videos via YouTube Data API v3 (if `YOUTUBE_API_KEY` is set) or zero-key public search fallback, with inline HUD video playback.
  - **Calendar & Google Meet (`calendar_meet.py`)**: Lists events, schedules meetings with Google Meet links, and launches instant Google Meet calls (supports live Google Calendar OAuth2 via `backend/credentials.json` + `authorize_google.py`, or local SQLite calendar + `meet.google.com/new` out of the box).
  - **Stock Research (`stocks.py`)**: Real-time quotes, multi-period SVG trajectory charts, valuation metrics, analyst recommendations, comparisons, and market news via `yfinance`.
  - **Persistent Memory (`database.py`, `tools/memory.py`)**: SQLite-backed long-term memory (`preference`, `fact`, `task`, `person`, `project`, `note`) with automatic retrieval per turn and an interactive Memory Core panel.

## Quick Start

1. Copy `.env.example` to `.env` and fill in your keys (or configure them directly inside the UI via **Core Config**):
   ```powershell
   Copy-Item .env.example .env
   ```
2. Install dependencies (if not already installed):
   ```powershell
   cd backend; uv sync
   cd ..\frontend; npm install
   ```
3. Launch ULTRON:
   ```powershell
   .\start.ps1
   ```
   Or start manually in two terminals:
   - Backend: `cd backend; uv run uvicorn app.main:app --reload --port 8000`
   - Frontend: `cd frontend; npm run dev`
4. Open `http://localhost:5173` in Chrome or Edge.

## Optional: Live Google Calendar & Meet Sync

1. Download a Desktop OAuth 2.0 `credentials.json` from Google Cloud Console (with Google Calendar API enabled).
2. Save it to `backend/credentials.json`.
3. Run:
   ```powershell
   cd backend; uv run python authorize_google.py
   ```
