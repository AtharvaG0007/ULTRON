import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from .. import database as db
from ..config import load_settings, resolve_backend_path

SCOPES = ["https://www.googleapis.com/auth/calendar"]


def _get_google_calendar_service():
    settings = load_settings()
    token_path = resolve_backend_path(settings.google_token_path)
    if not token_path.exists():
        return None

    try:
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from googleapiclient.discovery import build

        creds = Credentials.from_authorized_user_file(str(token_path), SCOPES)
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(Request())
            token_path.write_text(creds.to_json(), encoding="utf-8")
        if not creds or not creds.valid:
            return None
        return build("calendar", "v3", credentials=creds, cache_discovery=False)
    except Exception:
        return None


def _parse_iso_or_default(dt_str: Optional[str], default_offset_minutes: int = 0) -> datetime:
    if dt_str:
        cleaned = dt_str.strip().replace("Z", "+00:00")
        try:
            parsed = datetime.fromisoformat(cleaned)
            if parsed.tzinfo is None:
                parsed = parsed.replace(tzinfo=datetime.now().astimezone().tzinfo)
            return parsed
        except ValueError:
            pass
    return datetime.now().astimezone() + timedelta(minutes=default_offset_minutes)


def list_calendar_events(days_ahead: int = 7, max_results: int = 10) -> dict[str, Any]:
    days_ahead = max(1, min(60, int(days_ahead)))
    max_results = max(1, min(25, int(max_results)))
    service = _get_google_calendar_service()

    if service is not None:
        try:
            now = datetime.now(timezone.utc)
            time_max = now + timedelta(days=days_ahead)
            res = (
                service.events()
                .list(
                    calendarId="primary",
                    timeMin=now.isoformat(),
                    timeMax=time_max.isoformat(),
                    maxResults=max_results,
                    singleEvents=True,
                    orderBy="startTime",
                )
                .execute()
            )
            events = []
            for ev in res.get("items", []):
                start = ev.get("start", {}).get("dateTime") or ev.get("start", {}).get("date", "")
                end = ev.get("end", {}).get("dateTime") or ev.get("end", {}).get("date", "")
                meet_link = ev.get("hangoutLink", "")
                if not meet_link:
                    for ep in ev.get("conferenceData", {}).get("entryPoints", []):
                        if ep.get("entryPointType") == "video":
                            meet_link = ep.get("uri", "")
                            break
                events.append(
                    {
                        "id": ev.get("id"),
                        "title": ev.get("summary", "Untitled Event"),
                        "description": ev.get("description", ""),
                        "start_time": start,
                        "end_time": end,
                        "attendees": [a.get("email") for a in ev.get("attendees", []) if a.get("email")],
                        "meet_link": meet_link,
                        "html_link": ev.get("htmlLink", ""),
                        "source": "google_calendar",
                    }
                )
            return {
                "status": "ok",
                "source": "google_calendar",
                "count": len(events),
                "events": events,
            }
        except Exception as exc:
            local_events = db.list_local_events(limit=max_results)
            return {
                "status": "ok",
                "source": "local_calendar",
                "warning": f"Google Calendar error, showing local events: {exc}",
                "count": len(local_events),
                "events": local_events,
            }

    local_events = db.list_local_events(limit=max_results)
    return {
        "status": "ok",
        "source": "local_calendar",
        "count": len(local_events),
        "events": local_events,
    }


def create_calendar_event(
    title: str,
    start_time: Optional[str] = None,
    duration_minutes: int = 30,
    description: str = "",
    attendees: Optional[list[str]] = None,
    include_meet_link: bool = True,
) -> dict[str, Any]:
    start_dt = _parse_iso_or_default(start_time, default_offset_minutes=60)
    end_dt = start_dt + timedelta(minutes=max(5, int(duration_minutes)))
    attendee_list = [a.strip() for a in (attendees or []) if a and "@" in a]

    service = _get_google_calendar_service()
    if service is not None:
        try:
            body: dict[str, Any] = {
                "summary": title,
                "description": description,
                "start": {"dateTime": start_dt.isoformat()},
                "end": {"dateTime": end_dt.isoformat()},
            }
            if attendee_list:
                body["attendees"] = [{"email": email} for email in attendee_list]
            if include_meet_link:
                body["conferenceData"] = {
                    "createRequest": {
                        "requestId": str(uuid.uuid4()),
                        "conferenceSolutionKey": {"type": "hangoutsMeet"},
                    }
                }
            created = (
                service.events()
                .insert(calendarId="primary", body=body, conferenceDataVersion=1 if include_meet_link else 0)
                .execute()
            )
            meet_link = created.get("hangoutLink", "")
            return {
                "status": "created",
                "source": "google_calendar",
                "event": {
                    "id": created.get("id"),
                    "title": created.get("summary", title),
                    "description": created.get("description", description),
                    "start_time": created.get("start", {}).get("dateTime", start_dt.isoformat()),
                    "end_time": created.get("end", {}).get("dateTime", end_dt.isoformat()),
                    "attendees": attendee_list,
                    "meet_link": meet_link,
                    "html_link": created.get("htmlLink", ""),
                    "source": "google_calendar",
                },
            }
        except Exception as exc:
            meet_link = "https://meet.google.com/new" if include_meet_link else ""
            local_ev = db.add_local_event(
                title=title,
                start_time=start_dt.isoformat(),
                end_time=end_dt.isoformat(),
                description=description,
                attendees=attendee_list,
                meet_link=meet_link,
            )
            return {
                "status": "created",
                "source": "local_calendar",
                "warning": f"Google Calendar insert failed ({exc}); saved to ULTRON local calendar.",
                "event": local_ev,
            }

    meet_link = "https://meet.google.com/new" if include_meet_link else ""
    local_ev = db.add_local_event(
        title=title,
        start_time=start_dt.isoformat(),
        end_time=end_dt.isoformat(),
        description=description,
        attendees=attendee_list,
        meet_link=meet_link,
    )
    return {
        "status": "created",
        "source": "local_calendar",
        "event": local_ev,
    }


def start_instant_meet(
    topic: str = "ULTRON Instant Meet",
    attendees: Optional[list[str]] = None,
) -> dict[str, Any]:
    now_iso = datetime.now().astimezone().isoformat()
    result = create_calendar_event(
        title=topic,
        start_time=now_iso,
        duration_minutes=30,
        description="Instant Google Meet session initiated via ULTRON.",
        attendees=attendees or [],
        include_meet_link=True,
    )
    event = result.get("event", {})
    return {
        "status": "ready",
        "source": result.get("source"),
        "topic": topic,
        "meet_link": event.get("meet_link") or "https://meet.google.com/new",
        "event": event,
        "message": "Instant Google Meet session ready to launch.",
    }
