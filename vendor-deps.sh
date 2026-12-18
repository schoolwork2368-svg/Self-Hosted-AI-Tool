#!/usr/bin/env bash
# vendor-deps.sh - Download all Python dependencies as wheels for offline/portable use
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$SCRIPT_DIR/server"
VENDOR_DIR="$SERVER_DIR/.vendor"
WHEEL_DIR="$VENDOR_DIR/wheels"
REQUIREMENTS="$SERVER_DIR/requirements.txt"

mkdir -p "$WHEEL_DIR"

echo "=== Vendoring Python dependencies ==="
echo "Target: $WHEEL_DIR"

# Detect platform for platform-specific wheels
PLATFORM=$(python3 -c "import sysconfig; print(sysconfig.get_platform())")
PYTHON_VERSION=$(python3 -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')")
echo "Platform: $PLATFORM, Python: $PYTHON_VERSION"

# Upgrade pip and install wheel
python3 -m pip install --upgrade pip wheel

# Download all requirements as wheels
echo "Downloading wheels..."
python3 -m pip download \
    --dest "$WHEEL_DIR" \
    --platform "$PLATFORM" \
    --python-version "$PYTHON_VERSION" \
    --implementation cp \
    --abi cp${PYTHON_VERSION//./} \
    --only-binary :all: \
    -r "$REQUIREMENTS" 2>&1 | tail -20

# Also download without platform constraints for pure-python packages
python3 -m pip download \
    --dest "$WHEEL_DIR" \
    --only-binary :all: \
    -r "$REQUIREMENTS" 2>&1 | tail -5

# Count wheels
WHEEL_COUNT=$(ls -1 "$WHEEL_DIR"/*.whl 2>/dev/null | wc -l)
echo "Downloaded $WHEEL_COUNT wheels"

# Create a requirements-vendored.txt with local paths
echo "Creating vendored requirements index..."
cd "$WHEEL_DIR"
for whl in *.whl; do
    echo "./.vendor/wheels/$whl"
done > "$VENDOR_DIR/requirements-vendored.txt"

echo "=== Vendoring complete ==="
echo "Wheels stored in: $WHEEL_DIR"
echo "To install offline: pip install --no-index --find-links $WHEEL_DIR -r $VENDOR_DIR/requirements-vendored.txt"