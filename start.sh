#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/server"

cd "$SERVER_DIR"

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

echo "Starting LocalPilot AI server..."
echo ""
echo "========================================"
echo "  Copy the Pairing PIN and Local URL    "
echo "  printed below to connect your phone.  "
echo "========================================"
echo ""
exec python -u main.py
