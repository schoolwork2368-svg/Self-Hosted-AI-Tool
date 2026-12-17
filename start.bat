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

:: ---- Ensure a wss:// tunnel exists ----
set "TUNNEL_OK=0"

:: 1) tailscale
where tailscale >nul 2>&1
if errorlevel 1 (
    echo No secure tunnel found. Attempting to install Tailscale...
    powershell -Command "Invoke-WebRequest -Uri 'https://pkgs.tailscale.com/stable/tailscale-setup-latest.exe' -OutFile '%TEMP%\tailscale-setup.exe'" >nul 2>&1
    if exist "%TEMP%\tailscale-setup.exe" (
        start /wait "" "%TEMP%\tailscale-setup.exe" /silent >nul 2>&1
        del "%TEMP%\tailscale-setup.exe" 2>nul
    )
)
where tailscale >nul 2>&1
if errorlevel 0 (
    echo Tailscale found.
    tailscale status >nul 2>&1
    if errorlevel 0 (
        echo Tailscale is logged in. Launching tunnel (wss://)...
        start /b tailscale serve https / http://localhost:%PORT% > "%TUNNEL_LOG%" 2>&1
        timeout /t 6 >nul
        for /f "delims=" %%u in ('findstr /E ".ts.net" "%TUNNEL_LOG%" 2^>nul') do (
            set "line=%%u"
            for /f "tokens=2 delims= " %%a in ("!line!") do set "url=%%a"
            if defined url (
                set "wss_url=wss://!url:https://=!"
                set "TUNNEL_OK=1"
                set "QR_FILE=%SCRIPT_DIR%localpilot-qr.png"
                set "QR_DATA=LP://connect|!wss_url!|%PAIRING_PIN%"
                python -c "import qrcode,os; qrcode.make(os.environ['QR_DATA']).save(os.environ['QR_FILE'])" 2>nul && echo QR code: %QR_FILE%
            )
        )
    ) else (
        echo.
        echo Tailscale is installed but not logged in.
        echo Run: tailscale up
        echo Then re-run this script.
    )
)

:: 2) cloudflared fallback
if "!TUNNEL_OK!"=="0" (
    where cloudflared >nul 2>&1
    if errorlevel 1 (
        echo Attempting to install Cloudflare Tunnel (cloudflared)...
        powershell -Command "Invoke-WebRequest -Uri 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile '%TEMP%\cloudflared.exe'" >nul 2>&1
        if exist "%TEMP%\cloudflared.exe" (
            move "%TEMP%\cloudflared.exe" "%USERPROFILE%\cloudflared.exe" >nul 2>&1
            setx PATH "%PATH%;%USERPROFILE%" >nul 2>&1
        )
    )
    where cloudflared >nul 2>&1
    if errorlevel 0 (
        echo Cloudflare Tunnel found. Launching tunnel (wss://)...
        start /b cloudflared tunnel --url http://localhost:%PORT% > "%TUNNEL_LOG%" 2>&1
        timeout /t 8 >nul
        for /f "delims=" %%u in ('findstr /E ".trycloudflare.com" "%TUNNEL_LOG%" 2^>nul') do (
            set "line=%%u"
            for /f "tokens=2 delims= " %%a in ("!line!") do set "url=%%a"
            if defined url (
                set "wss_url=wss://!url:https://=!"
                set "TUNNEL_OK=1"
                set "QR_FILE=%SCRIPT_DIR%localpilot-qr.png"
                set "QR_DATA=LP://connect|!wss_url!|%PAIRING_PIN%"
                python -c "import qrcode,os; qrcode.make(os.environ['QR_DATA']).save(os.environ['QR_FILE'])" 2>nul && echo QR code: %QR_FILE%
            )
        )
    )
)

:: ---- Print result ----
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
echo   MANUAL TUNNEL SETUP NEEDED
echo ========================================
echo.
echo GitHub Pages loads over HTTPS and browsers block insecure ws:// URLs.
echo Install a tunnel tool, then re-run this script:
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
set "QR_FILE=%SCRIPT_DIR%localpilot-qr.png"
set "QR_DATA=LP://connect|ws://localhost:%PORT%|%PAIRING_PIN%"
python -c "import qrcode,os; qrcode.make(os.environ['QR_DATA']).save(os.environ['QR_FILE'])" 2>nul && echo QR code: %QR_FILE%
echo Once a tunnel is running, enter the resulting wss:// URL and this PIN:
echo   Pairing PIN: %PAIRING_PIN%
echo.

:keepalive
echo Keeping server running... Press Ctrl+C to stop.
pause
del "%SCRIPT_DIR%localpilot-qr.png" 2>nul
