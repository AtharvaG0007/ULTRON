@echo off
setlocal
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo Checking ULTRON Neural Core on port 8000...
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"

if %ERRORLEVEL% NEQ 0 (
    if not exist "%ROOT%\frontend\dist\index.html" (
        echo Building ULTRON HUD frontend for first launch...
        pushd "%ROOT%\frontend"
        call npm run build
        popd
    )
    echo Starting ULTRON Neural Core in background window...
    start "ULTRON Core" /min cmd /c "cd /d "%ROOT%\backend" && "%ROOT%\backend\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
    powershell -NoProfile -Command "for ($i=0; $i -lt 20; $i++) { try { $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8000/api/health' -UseBasicParsing -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; Start-Sleep -Milliseconds 500 }"
)

echo Opening ULTRON HUD at http://localhost:8000 ...
start "" "http://localhost:8000"
endlocal
