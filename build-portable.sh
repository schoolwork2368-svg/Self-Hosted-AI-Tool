#!/usr/bin/env bash
# build-portable.sh - Build fully portable single binary with PyInstaller
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/server"
DIST_DIR="$SCRIPT_DIR/dist"

echo "=== Building Portable Binary ==="

# Install PyInstaller if needed
pip install pyinstaller --quiet

# Build portaudio statically first
PORTAUDIO_DIR="$SERVER_DIR/.vendor/portaudio"
if [ ! -f "$PORTAUDIO_DIR/lib/libportaudio.a" ]; then
    echo "Building static portaudio..."
    mkdir -p "$PORTAUDIO_DIR"
    cd /tmp
    if [ ! -d "portaudio" ]; then
        git clone --depth 1 --branch v19.7.0 https://github.com/PortAudio/portaudio.git 2>/dev/null || true
    fi
    if [ -d "portaudio" ]; then
        cd portaudio
        mkdir -p build && cd build
        cmake -DCMAKE_INSTALL_PREFIX="$PORTAUDIO_DIR" \
              -DCMAKE_BUILD_TYPE=Release \
              -DBUILD_SHARED_LIBS=OFF \
              -DPA_USE_JACK=OFF \
              -DPA_USE_ALSA=ON \
              -DPA_USE_PULSEAUDIO=OFF \
              .. 2>/dev/null
        make -j$(nproc) 2>/dev/null
        make install 2>/dev/null
    fi
fi

# Create PyInstaller spec
cat > "$SERVER_DIR/localpilot.spec" << 'SPEC_EOF'
# -*- mode: python ; coding: utf-8 -*-

import os
import sys
from pathlib import Path

SERVER_DIR = Path(__file__).parent.absolute()
VENDOR_DIR = SERVER_DIR / ".vendor"
PORTAUDIO_DIR = VENDOR_DIR / "portaudio"

# Collect all data files
datas = [
    (str(SERVER_DIR / "config.yaml"), "."),
    (str(SERVER_DIR / "auth.py"), "."),
    (str(SERVER_DIR / "agent"), "agent"),
    (str(SERVER_DIR / "capture"), "capture"),
]

# Add web files for serving
WEB_DIR = SERVER_DIR.parent / "web"
if WEB_DIR.exists():
    datas.append((str(WEB_DIR), "web"))

# Hidden imports
hiddenimports = [
    'fastapi', 'uvicorn', 'websockets', 'pydantic', 'yaml',
    'mss', 'pyautogui', 'requests', 'PIL', 'bs4', 'qrcode',
    'pyaudio', 'numpy', 'asyncio', 'json', 'threading',
    'agent.loop', 'agent.tools', 'auth', 'capture.linux_cap', 'capture.win_cap',
]

# Binary dependencies (portaudio)
binaries = []
if (PORTAUDIO_DIR / "lib" / "libportaudio.so").exists():
    binaries.append((str(PORTAUDIO_DIR / "lib" / "libportaudio.so"), "."))
if (PORTAUDIO_DIR / "lib" / "libportaudio.dylib").exists():
    binaries.append((str(PORTAUDIO_DIR / "lib" / "libportaudio.dylib"), "."))

a = Analysis(
    ['main.py'],
    pathex=[str(SERVER_DIR)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib', 'pytest', 'IPython', 'jupyter'],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=None,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=None)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.zipfiles,
    a.datas,
    [],
    name='localpilot',
    debug=False,
    bootloader_ignore_signals=False,
    strip=True,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
SPEC_EOF

cd "$SERVER_DIR"
echo "Running PyInstaller..."
pyinstaller --clean localpilot.spec --distpath "$DIST_DIR" --workpath "$SERVER_DIR/build"

echo ""
echo "=== Build Complete ==="
echo "Binary: $DIST_DIR/localpilot"
echo ""
echo "To run: ./dist/localpilot"
echo "Config: $SERVER_DIR/config.yaml (copied next to binary)"