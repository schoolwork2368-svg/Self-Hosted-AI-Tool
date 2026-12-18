#!/usr/bin/env bash
# portable-start.sh - Fully portable startup using vendored dependencies
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/server"
VENDOR_DIR="$SERVER_DIR/.vendor"
WHEEL_DIR="$VENDOR_DIR/wheels"
LOG_FILE="$SCRIPT_DIR/.localpilot-server.log"
PORT=8443

cleanup() {
    rm -f "$SCRIPT_DIR/localpilot-qr.png"
    if [ -n "${SERVER_PID:-}" ]; then
        kill "$SERVER_PID" 2>/dev/null || true
    fi
    if [ -n "${TUNNEL_PID:-}" ]; then
        kill "$TUNNEL_PID" 2>/dev/null || true
    fi
    echo ""
    echo "Server stopped."
}
trap cleanup EXIT INT TERM

cd "$SERVER_DIR"

# ---- Check for vendored dependencies ----
if [ ! -d "$WHEEL_DIR" ] || [ -z "$(ls -A "$WHEEL_DIR"/*.whl 2>/dev/null)" ]; then
    echo "=== Vendored dependencies not found ==="
    echo "Run ./vendor-deps.sh first to download offline dependencies"
    echo "Or install normally: pip install -r requirements.txt"
    exit 1
fi

# ---- Create isolated virtual environment using vendored wheels ----
if [ ! -d ".venv-portable" ]; then
    echo "Creating portable virtual environment..."
    python3 -m venv .venv-portable --clear
fi

source .venv-portable/bin/activate

# Install from local wheels (no internet needed)
echo "Installing from vendored wheels..."
pip install --no-index --find-links "$WHEEL_DIR" -r "$VENDOR_DIR/requirements-vendored.txt" >/dev/null 2>&1

# ---- Handle portaudio (system dependency for PyAudio) ----
# Try to find or install portaudio locally
PORTAUDIO_DIR="$VENDOR_DIR/portaudio"
if [ ! -f "$PORTAUDIO_DIR/lib/libportaudio.so" ] && [ ! -f "$PORTAUDIO_DIR/lib/libportaudio.dylib" ]; then
    echo "Building portaudio locally..."
    mkdir -p "$PORTAUDIO_DIR"
    cd /tmp
    if [ ! -d "portaudio" ]; then
        git clone --depth 1 --branch v19.7.0 https://github.com/PortAudio/portaudio.git 2>/dev/null || true
    fi
    if [ -d "portaudio" ]; then
        cd portaudio
        mkdir -p build && cd build
        cmake -DCMAKE_INSTALL_PREFIX="$PORTAUDIO_DIR" -DCMAKE_BUILD_TYPE=Release .. 2>/dev/null
        make -j$(nproc) 2>/dev/null
        make install 2>/dev/null
        echo "PortAudio built to $PORTAUDIO_DIR"
    fi
fi

# Set library path for portaudio
export LD_LIBRARY_PATH="$PORTAUDIO_DIR/lib:${LD_LIBRARY_PATH:-}"
export DYLD_LIBRARY_PATH="$PORTAUDIO_DIR/lib:${DYLD_LIBRARY_PATH:-}"
export PKG_CONFIG_PATH="$PORTAUDIO_DIR/lib/pkgconfig:${PKG_CONFIG_PATH:-}"

# Verify PyAudio can import
python3 -c "import pyaudio; print('PyAudio OK')" 2>/dev/null || echo "Warning: PyAudio may not work (portaudio missing)"

cd "$SERVER_DIR"

# ---- Start the server ----
echo "Starting LocalPilot AI server..."
rm -f "$LOG_FILE"
PYTHONPATH="$SERVER_DIR" python -u main.py > "$LOG_FILE" 2>&1 &
SERVER_PID=$!

# ---- Wait for server to start ----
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
echo "  LocalPilot AI Server Running (Portable)"
echo "========================================"
echo ""
echo "Pairing PIN: $PAIRING_PIN"
echo "Local server: http://localhost:$PORT"
echo ""

# ---- Generate QR code for local network ----
QR_FILE="$SCRIPT_DIR/localpilot-qr.png"
python3 -c "
import qrcode
data = 'LP://connect|ws://localhost:$PORT|$PAIRING_PIN'
img = qrcode.make(data)
img.save('$QR_FILE')
print('QR code saved to $QR_FILE')
" 2>/dev/null || echo "QR code generation skipped"

echo "========================================"
echo "  CONNECT FROM PHONE (same network)      "
echo "========================================"
echo ""
echo "  Server URL: ws://<your-laptop-ip>:$PORT"
echo "  Pairing PIN: $PAIRING_PIN"
echo ""
echo "For HTTPS/wss:// access (required for GitHub Pages), run a tunnel:"
echo "  cloudflared tunnel --url http://localhost:$PORT"
echo "  # OR"
echo "  tailscale serve https / http://localhost:$PORT"
echo ""
echo "Press Ctrl+C to stop."
echo ""

wait $SERVER_PID