$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting ULTRON Neural Core (Backend :8000) & HUD (Frontend :5173)..." -ForegroundColor Cyan

$BackendCmd = "Set-Location '$Root\backend'; uv run uvicorn app.main:app --reload --port 8000"
$FrontendCmd = "Set-Location '$Root\frontend'; npm run dev"

Start-Process powershell -ArgumentList "-NoExit", "-Command", $BackendCmd
Start-Process powershell -ArgumentList "-NoExit", "-Command", $FrontendCmd

Write-Host "ULTRON launched. Open http://localhost:5173 in Chrome or Edge for full voice support." -ForegroundColor DarkYellow
