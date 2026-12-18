# Portable/Local-First Setup

This project can run fully offline/portable with no internet dependencies after initial setup.

## Quick Start (Portable)

### Option 1: Vendor Dependencies Once, Run Anywhere

```bash
# 1. Download all Python wheels locally (run once with internet)
./vendor-deps.sh

# 2. Run fully offline after that
./portable-start.sh
```

This creates:
- `.vendor/wheels/` - All Python packages as `.whl` files
- `.vendor/portaudio/` - Locally built PortAudio library
- `.venv-portable/` - Isolated virtual environment using only local wheels

### Option 2: Single Binary (PyInstaller)

```bash
# Build standalone executable (requires internet for first build)
./build-portable.sh

# Run the binary - completely standalone!
./dist/localpilot
```

The binary includes:
- All Python dependencies
- PortAudio (statically linked)
- Web UI files
- Config

Copy `dist/localpilot` to any compatible Linux machine and run.

---

## What's Included

| Component | Portable Solution |
|-----------|-------------------|
| Python packages | Vendored wheels in `.vendor/wheels/` |
| PortAudio (for PyAudio) | Built from source locally |
| Web UI | Embedded in binary or served from `web/` |
| Config | `config.yaml` next to binary |
| Tunnels | Optional - use `cloudflared` or `tailscale` separately |

---

## Files Added

| File | Purpose |
|------|---------|
| `vendor-deps.sh` | Download all pip wheels for offline install |
| `portable-start.sh` | Start server using only vendored deps |
| `build-portable.sh` | Build single-file executable with PyInstaller |
| `server/.vendor/` | Local dependency cache (gitignored) |
| `dist/localpilot` | Standalone binary (after build) |

---

## Offline Usage

After running `vendor-deps.sh` once:

```bash
# Completely offline - no internet needed
./portable-start.sh

# Or with the binary
./dist/localpilot
```

The server will:
1. Start on `http://localhost:8443`
2. Show a pairing PIN
3. Generate a QR code at `localpilot-qr.png`
4. Accept connections from phone on same network (ws://)

For HTTPS/wss:// (required for GitHub Pages on phone):
```bash
# Run tunnel separately (one-time install)
cloudflared tunnel --url http://localhost:8443
# OR
tailscale serve https / http://localhost:8443
```

---

## Platform Notes

### Linux
- Requires: `python3`, `git`, `cmake`, `build-essential`, `libasound2-dev`
- PortAudio builds with ALSA backend

### macOS
- Requires: `python3`, `git`, `cmake`, `portaudio` (via Homebrew)
- Use `brew install portaudio` instead of building

### Windows
- Use `start.bat` for normal startup
- For portable: run `vendor-deps.sh` in Git Bash/WSL, then `portable-start.sh`
- PyInstaller build works on Windows too

---

## GitIgnore (Auto-generated)

The following are created locally and not committed:
```
server/.vendor/
server/.venv-portable/
server/build/
dist/
localpilot-qr.png
.localpilot-*.log
```

---

## Verifying Portability

Test offline mode:
```bash
# Disconnect network
./portable-start.sh
# Should start successfully using only local wheels
```

Check binary:
```bash
./dist/localpilot --help
# Should run without any external dependencies
```