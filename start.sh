#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/server"
LOG_FILE="$SCRIPT_DIR/.localpilot-server.log"
TUNNEL_LOG="$SCRIPT_DIR/.localpilot-tunnel.log"
PORT=8443

cleanup() {
  rm -f "$SCRIPT_DIR/localpilot-qr.png"
  if [ -n "${SERVER_PID:-}" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
  echo ""
  echo "Server stopped. QR code removed."
}
trap cleanup EXIT INT TERM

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

echo ""
echo "========================================"
echo "  LocalPilot AI Server is running       "
echo "========================================"
echo ""
echo "Pairing PIN: $PAIRING_PIN"
echo "Local server: http://localhost:$PORT"
echo ""

# ---- Ensure a wss:// tunnel exists so GitHub Pages (HTTPS) can connect ----
ensure_tunnel() {
  # 1) tailscale already present?
  if command -v tailscale >/dev/null 2>&1; then
    return 0
  fi

  echo "No secure tunnel found. Attempting to install Tailscale..."
  if curl -fsSL https://tailscale.com/install.sh | sh >/dev/null 2>&1; then
    echo "Tailscale installed."
    return 0
  fi
  echo "Tailscale install failed."

  # 2) cloudflared already present?
  if command -v cloudflared >/dev/null 2>&1; then
    return 0
  fi

  echo "Attempting to install Cloudflare Tunnel (cloudflared)..."
  ARCH=$(uname -m)
  case "$ARCH" in
    x86_64) CFLD_ARCH="amd64" ;;
    aarch64|arm64) CFLD_ARCH="arm64" ;;
    armv7l) CFLD_ARCH="arm" ;;
    *) CFLD_ARCH="amd64" ;;
  esac
  CF_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${CFLD_ARCH}"
  if curl -fsL "$CF_URL" -o /usr/local/bin/cloudflared 2>/dev/null && \
     chmod +x /usr/local/bin/cloudflared 2>/dev/null; then
    echo "Cloudflare Tunnel installed."
    return 0
  fi
  # fallback: install to ~/.local/bin
  mkdir -p "$HOME/.local/bin"
  if curl -fsL "$CF_URL" -o "$HOME/.local/bin/cloudflared" 2>/dev/null && \
     chmod +x "$HOME/.local/bin/cloudflared" 2>/dev/null; then
    export PATH="$HOME/.local/bin:$PATH"
    echo "Cloudflare Tunnel installed to ~/.local/bin."
    return 0
  fi

  echo "Cloudflare Tunnel install failed."
  return 1
}

launch_tunnel() {
  local tool="$1"; shift
  echo "Launching $tool tunnel (wss://)..."
  "$@" > "$TUNNEL_LOG" 2>&1 &
  local tunnel_pid=$!
  sleep 5

  local url=""
  case "$tool" in
    tailscale)
      # tailscale serve prints a line like: https://<machine>.tailnet.ts.net
      url=$(grep -oE 'https://[a-zA-Z0-9.-]+\.ts\.net' "$TUNNEL_LOG" 2>/dev/null | head -1 || true)
      ;;
    cloudflared)
      url=$(grep -oE 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com' "$TUNNEL_LOG" 2>/dev/null | head -1 || true)
      ;;
  esac

  if [ -z "$url" ]; then
    echo ""
    echo "  $tool started but no public URL detected yet."
    echo "  Check $TUNNEL_LOG for the URL."
    echo "  Tunnel PID: $tunnel_pid"
    return 1
  fi

  local wss_url="wss://${url#https://}"

  # ---- Generate QR code for phone scanning ----
  QR_FILE="$SCRIPT_DIR/localpilot-qr.png"
  python3 -c "
import qrcode
data = 'LP://connect|$wss_url|$PAIRING_PIN'
img = qrcode.make(data)
img.save('$QR_FILE')
print('QR code: $QR_FILE')
" 2>/dev/null || echo "  (QR code generation skipped - qrcode library not available)"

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
if ensure_tunnel; then
  if command -v tailscale >/dev/null 2>&1; then
    # tailscale needs to be logged in before serve works
    if tailscale status >/dev/null 2>&1; then
      if launch_tunnel tailscale tailscale serve https / http://localhost:$PORT; then
        tunnel_ok=1
      fi
    else
      echo ""
      echo "Tailscale is installed but not logged in."
      echo "Run: tailscale up"
      echo "Then re-run this script."
    fi
  elif command -v cloudflared >/dev/null 2>&1; then
    if launch_tunnel cloudflared cloudflared tunnel --url http://localhost:$PORT; then
      tunnel_ok=1
    fi
  fi
fi

if [ "$tunnel_ok" -eq 0 ]; then
  # ---- Generate QR code with local URL (for same-network scanning) ----
  QR_FILE="$SCRIPT_DIR/localpilot-qr.png"
  python3 -c "
import qrcode
data = 'LP://connect|ws://localhost:$PORT|$PAIRING_PIN'
img = qrcode.make(data)
img.save('$QR_FILE')
print('QR code: $QR_FILE')
" 2>/dev/null || true

  echo ""
  echo "========================================"
  echo "  MANUAL TUNNEL SETUP NEEDED             "
  echo "========================================"
  echo ""
  echo "GitHub Pages loads over HTTPS and browsers block insecure ws:// URLs."
  echo "Install a tunnel tool, then re-run this script:"
  echo ""
  echo "  Option 1 (Tailscale):"
  echo "    curl -fsSL https://tailscale.com/install.sh | sh"
  echo "    tailscale up"
  echo "    tailscale serve https / http://localhost:$PORT"
  echo ""
  echo "  Option 2 (Cloudflare Tunnel):"
  echo "    cloudflared tunnel --url http://localhost:$PORT"
  echo ""
  echo "Once a tunnel is running, enter the resulting wss:// URL and this PIN on your phone:"
  echo "  Pairing PIN: $PAIRING_PIN"
  echo ""
fi

echo "Keeping server running... Press Ctrl+C to stop."
wait $SERVER_PID
