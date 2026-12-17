#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/server"
LOG_FILE="$SCRIPT_DIR/.localpilot-server.log"
TUNNEL_LOG="$SCRIPT_DIR/.localpilot-tunnel.log"
PORT=8443

cd "$SERVER_DIR"

# ---- Python / venv setup ----
if ! command -v python3 >/dev/null 2>&1; then
  echo "Error: python3 is not installed or not in PATH."
  exit 1
fi

if [ ! -d ".venv" ]; then
  echo "Creating Python virtual environment..."
  python3 -m venv .venv
  source .venv/bin/activate
  pip install --upgrade pip
  pip install -r requirements.txt
else
  source .venv/bin/activate
  if ! python -c "import fastapi" >/dev/null 2>&1; then
    echo "Installing dependencies..."
    pip install -r requirements.txt
  fi
fi

# ---- Start the server in the background ----
echo "Starting LocalPilot AI server..."
rm -f "$LOG_FILE" "$TUNNEL_LOG"
python -u main.py > "$LOG_FILE" 2>&1 &
SERVER_PID=$!

# ---- Wait for the server to print the Pairing PIN (means it's up) ----
echo "Waiting for server to start..."
PAIRING_PIN=""
for i in $(seq 1 30); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo ""
    echo "Server process died. Full log:"
    cat "$LOG_FILE"
    exit 1
  fi
  PAIRING_PIN=$(grep -oP 'Pairing PIN: \K\d+' "$LOG_FILE" 2>/dev/null || true)
  if [ -n "$PAIRING_PIN" ]; then
    break
  fi
  sleep 1
done

if [ -z "$PAIRING_PIN" ]; then
  echo ""
  echo "Timed out waiting for server. Full log:"
  cat "$LOG_FILE"
  exit 1
fi

LOCAL_URL=$(grep -oP 'Local URL:.*://\K.*' "$LOG_FILE" 2>/dev/null | head -1 || echo "localhost:$PORT")

echo ""
echo "========================================"
echo "  LocalPilot AI Server is running       "
echo "========================================"
echo ""
echo "Pairing PIN: $PAIRING_PIN"
echo "Local server: $LOCAL_URL"
echo ""

# ---- Try to open a wss:// tunnel so GitHub Pages (HTTPS) can connect ----
setup_tunnel() {
  local tool="$1"
  shift
  echo "Setting up $tool tunnel (wss://)..."
  "$@" > "$TUNNEL_LOG" 2>&1 &
  local tunnel_pid=$!
  sleep 4

  local url=""
  case "$tool" in
    tailscale)
      url=$(grep -oE 'https://[a-zA-Z0-9.-]+\.ts\.net' "$TUNNEL_LOG" 2>/dev/null | head -1 || true)
      ;;
    cloudflared)
      url=$(grep -oE 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com' "$TUNNEL_LOG" 2>/dev/null | head -1 || true)
      ;;
  esac

  if [ -z "$url" ]; then
    echo ""
    echo "  $tool started but no public URL detected yet."
    echo "  Check $TUNNEL_LOG for the URL, or run the tunnel command manually."
    echo "  Tunnel PID: $tunnel_pid"
    return 1
  fi

  local wss_url="wss://${url#https://}"
  echo ""
  echo "========================================"
  echo "  COPY THIS INTO YOUR PHONE              "
  echo "========================================"
  echo ""
  echo "  Server URL: $wss_url"
  echo "  Pairing PIN: $PAIRING_PIN"
  echo ""
  echo "Open your GitHub Pages URL on your phone, enter the Server URL and PIN above."
  echo "Keep this terminal open. Press Ctrl+C to stop the server and tunnel."
  echo ""
  return 0
}

tunnel_ok=0
if command -v tailscale >/dev/null 2>&1; then
  if setup_tunnel tailscale tailscale serve https / http://localhost:$PORT; then
    tunnel_ok=1
  fi
elif command -v cloudflared >/dev/null 2>&1; then
  if setup_tunnel cloudflared cloudflared tunnel --url http://localhost:$PORT; then
    tunnel_ok=1
  fi
fi

if [ "$tunnel_ok" -eq 0 ]; then
  echo ""
  echo "========================================"
  echo "  SECURE TUNNEL NOT AVAILABLE             "
  echo "========================================"
  echo ""
  echo "GitHub Pages loads over HTTPS and browsers block insecure ws:// URLs."
  echo "To connect from your phone, install a tunnel tool and re-run this script:"
  echo ""
  echo "  Option 1 (Tailscale):"
  echo "    curl -fsSL https://tailscale.com/install.sh | sh"
  echo "    tailscale up"
  echo "    tailscale serve https / http://localhost:$PORT"
  echo ""
  echo "  Option 2 (Cloudflare Tunnel):"
  echo "    # download cloudflared from https://github.com/cloudflare/cloudflared"
  echo "    cloudflared tunnel --url http://localhost:$PORT"
  echo ""
  echo "Once a tunnel is running, enter the resulting wss:// URL and this PIN on your phone:"
  echo "  Pairing PIN: $PAIRING_PIN"
  echo ""
fi

echo "Keeping server running... Press Ctrl+C to stop."
wait $SERVER_PID
