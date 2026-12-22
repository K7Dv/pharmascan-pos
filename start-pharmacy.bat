@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "APP_URL=http://127.0.0.1:8000"
set "HEALTH_URL=%APP_URL%/api/health"

REM 1. Pick Python interpreter (prefer backend\.venv)
set "PY_EXE="
if exist "backend\.venv\Scripts\python.exe" set "PY_EXE=%~dp0backend\.venv\Scripts\python.exe"
if "!PY_EXE!"=="" (
    where python >nul 2>&1
    if !errorlevel! equ 0 set "PY_EXE=python"
)

if "!PY_EXE!"=="" (
    echo [ERROR] Python was not found. Please install Python 3.10+ or create backend\.venv.
    pause
    exit /b 1
)

REM 2. Warn early if production frontend build is missing
if not exist "dist\index.html" (
    echo [ERROR] Frontend build not found at dist\index.html.
    echo Please install Node.js LTS and run: npm install ^&^& npm run build
    pause
    exit /b 1
)

REM 3. Check if backend is already running
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%HEALTH_URL%' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if %errorlevel% equ 0 (
    echo PharmaScan backend is already running.
) else (
    echo Starting PharmaScan local server...
    start "PharmaScan Backend" /min "!PY_EXE!" -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

    REM 4. Wait up to 20 seconds for /api/health
    set "READY=0"
    for /l %%i in (1,1,20) do (
        if "!READY!"=="0" (
            powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%HEALTH_URL%' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
            if !errorlevel! equ 0 (
                set "READY=1"
            ) else (
                timeout /t 1 /nobreak >nul
            )
        )
    )
    if "!READY!"=="0" (
        echo [ERROR] PharmaScan backend did not respond on %HEALTH_URL%.
        echo Check the "PharmaScan Backend" window for errors.
        pause
        exit /b 1
    )
)

REM 5. Open Chrome or Edge in standalone app window mode
set "BROWSER_EXE="
call :find_browser "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
call :find_browser "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
call :find_browser "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
call :find_browser "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
call :find_browser "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if not "!BROWSER_EXE!"=="" (
    start "" "!BROWSER_EXE!" --app=%APP_URL%
) else (
    start "" %APP_URL%
)

exit /b 0

:find_browser
if not "!BROWSER_EXE!"=="" exit /b 0
if exist "%~1" set "BROWSER_EXE=%~1"
exit /b 0
