"""One-time Google Calendar & Meet OAuth2 authorization helper.

Place your Google Cloud OAuth Desktop Client `credentials.json` inside `backend/`
and run:
    uv run python authorize_google.py
"""
from pathlib import Path
from google_auth_oauthlib.flow import InstalledAppFlow

SCOPES = ["https://www.googleapis.com/auth/calendar"]
BASE_DIR = Path(__file__).resolve().parent
CREDS_PATH = BASE_DIR / "credentials.json"
TOKEN_PATH = BASE_DIR / "token.json"


def main() -> None:
    if not CREDS_PATH.exists():
        print(f"ERROR: Missing {CREDS_PATH}.")
        print("Download OAuth 2.0 Desktop Client JSON from Google Cloud Console and save it as backend/credentials.json.")
        return

    flow = InstalledAppFlow.from_client_secrets_file(str(CREDS_PATH), SCOPES)
    creds = flow.run_local_server(port=0)
    TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
    print(f"Authorization complete. Saved token to {TOKEN_PATH}.")


if __name__ == "__main__":
    main()
