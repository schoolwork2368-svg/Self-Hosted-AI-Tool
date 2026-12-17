@echo off
setlocal enabledelayedexpansion

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%server"
set "LOG_FILE=%SCRIPT_DIR%.localpilot-server.log"
set "TUNNEL_LOG=%SCRIPT_DIR%.localpilot-tunnel.log"
set PORT=8443

:: ---- Python / venv setup ----
where python >nul 2>&1
if errorlevel 1 (
    echo Error: Python is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo Creating Python virtual environment...
    python -m venv .venv
    if errorlevel 1 (
        echo Failed to create virtual environment.
        pause
        exit /b 1
    )
    call ".venv\Scripts\activate.bat"
    python -m pip install --upgrade pip
    pip install -r requirements.txt
) else (
    call ".venv\Scripts\activate.bat"
    python -c "import fastapi" >nul 2>&1
    if errorlevel 1 (
        echo Installing dependencies...
        pip install -r requirements.txt
    )
)

:: ---- Start the server in the background ----
echo Starting LocalPilot AI server...
del "%LOG_FILE%" "%TUNNEL_LOG%" 2>nul
start /b python -u main.py > "%LOG_FILE%" 2>&1

:: ---- Wait for the Pairing PIN to appear in the log ----
echo Waiting for server to start...
set "PAIRING_PIN="
for /L %%i in (1,1,30) do (
    for /f "tokens=3 delims=: " %%p in ('findstr "Pairing PIN:" "%LOG_FILE%" 2^>nul') do set "PAIRING_PIN=%%p"
    if defined PAIRING_PIN goto :server_ready
    timeout /t 1 >nul
)

echo.
echo Timed out waiting for server. Full log:
type "%LOG_FILE%"
pause
exit /b 1

:server_ready
echo.
echo ========================================
echo   LocalPilot AI Server is running
echo ========================================
echo.
echo Pairing PIN: %PAIRING_PIN%
echo Local server: http://localhost:%PORT%
echo.

:: ---- Try to open a wss:// tunnel ----
set "TUNNEL_OK=0"

where tailscale >nul 2>&1
if errorlevel 0 (
    echo Setting up Tailscale Serve tunnel (wss://)...
    start /b tailscale serve https / http://localhost:%PORT% > "%TUNNEL_LOG%" 2>&1
    timeout /t 5 >nul
    for /f "delims=" %%u in ('findstr /E ".ts.net" "%TUNNEL_LOG%" 2^>nul') do (
        set "line=%%u"
        for /f "tokens=2 delims= " %%a in ("!line!") do set "url=%%a"
        if defined url (
            set "wss_url=wss://!url:https://=!"
            goto :tailscale_done
        )
    )
    echo.
    echo Tailscale started but no public URL detected yet. Check %TUNNEL_LOG%.
    goto :no_tunnel
:tailscale_done
    set "TUNNEL_OK=1"
)

if "!TUNNEL_OK!"=="0" (
    where cloudflared >nul 2>&1
    if errorlevel 0 (
        echo Setting up Cloudflare Tunnel (wss://)...
        start /b cloudflared tunnel --url http://localhost:%PORT% > "%TUNNEL_LOG%" 2>&1
        timeout /t 8 >nul
        for /f "delims=" %%u in ('findstr /E ".trycloudflare.com" "%TUNNEL_LOG%" 2^>nul') do (
            set "line=%%u"
            for /f "tokens=2 delims= " %%a in ("!line!") do set "url=%%a"
            if defined url (
                set "wss_url=wss://!url:https://=!"
                goto :cloudflare_done
            )
        )
        echo.
        echo Cloudflared started but no public URL detected yet. Check %TUNNEL_LOG%.
        goto :no_tunnel
:cloudflare_done
        set "TUNNEL_OK=1"
    )
)

if "!TUNNEL_OK!"=="1" (
    echo.
    echo ========================================
    echo   COPY THIS INTO YOUR PHONE
    echo ========================================
    echo.
    echo   Server URL: %wss_url%
    echo   Pairing PIN: %PAIRING_PIN%
    echo.
    echo Open your GitHub Pages URL on your phone, enter the Server URL and PIN above.
    echo Keep this terminal open. Press Ctrl+C to stop.
    echo.
    goto :keepalive
)

:no_tunnel
echo.
echo ========================================
echo   SECURE TUNNEL NOT AVAILABLE
echo ========================================
echo.
echo GitHub Pages loads over HTTPS and browsers block insecure ws:// URLs.
echo Install a tunnel tool and re-run this script:
echo.
echo   Option 1 (Tailscale):
echo     https://tailscale.com/download
echo     tailscale up
echo     tailscale serve https / http://localhost:%PORT%
echo.
echo   Option 2 (Cloudflare Tunnel):
echo     https://github.com/cloudflare/cloudflared
echo     cloudflared tunnel --url http://localhost:%PORT%
echo.
echo Once a tunnel is running, enter the resulting wss:// URL and this PIN:
echo   Pairing PIN: %PAIRING_PIN%
echo.

:keepalive
echo Keeping server running... Press Ctrl+C to stop.
pause
