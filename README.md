# LocalPilot AI

A zero-subscription, self-hosted AI PC control agent that runs on your Linux or Windows PC and pairs with your Android phone via a lightweight web interface deployed to GitHub Pages.

## Features

- **Subscription-Free**: Runs entirely on your PC — no cloud relays or paid subscriptions
- **GitHub Pages Web Client**: Access your control dashboard from any Android browser
- **Live Screen Streaming**: Low-latency MJPEG desktop mirroring (~10 FPS)
- **Full OS Control**: Mouse/keyboard injection, shell execution, file operations, app launching
- **AI Agent Loop**: Observe → Plan → Act → Verify with LLM reasoning
- **Strict 1-to-1 Pairing**: One PC ↔ One Android device at a time
- **Manual Approval**: Sensitive actions (shell, file writes, app launches) require explicit confirmation on your phone
- **Flexible LLM Providers**: OmniRoute, Ollama (local), OpenAI-compatible APIs
- **Web Search Fallback**: DuckDuckGo search when the AI needs external information

## Architecture

```
[ Android Phone (Chrome/PWA) ]
            │
            ▼ (Loads UI from GitHub Pages)
   https://<user>.github.io/localpilot-web
            │
            │  (Direct Encrypted WebSocket
            │   via Local LAN, Tailscale, or WireGuard)
            ▼
[ Host PC Server (Linux / Windows) ]
   ├── Screen Capture Engine (mss)
   ├── Input & Shell Executor (PyAutoGUI, subprocess)
   ├── AI Orchestrator (OmniRoute / Local / API)
   └── 1-to-1 Session Lock & Pairing Token Auth
```

## Quick Start

### 1. Host PC Setup (Linux / Windows)

```bash
git clone https://github.com/<your-username>/localpilot.git
cd localpilot/server

python3 -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate

pip install -r requirements.txt
python main.py
```

On startup, the terminal displays:
- Your local Server URL (e.g., `wss://<pc-ip>:8443`)
- A One-Time Pairing PIN for your Android phone

#### Linux System Dependencies
```bash
sudo apt update && sudo apt install -y \
  python3-venv python3-tk python3-dev \
  scrot xdotool ffmpeg libxcb-xtest0 wmctrl
```

### 2. Deploy Web Interface to GitHub Pages

1. Push this repository to your GitHub account
2. Go to Repository Settings → Pages
3. Set Source to **GitHub Actions**
4. Your control dashboard will be live at: `https://<your-username>.github.io/<repo-name>/`

### 3. Connect Your Android Phone

Ensure your phone can reach your PC:
- **Same Wi-Fi (LAN)**: Use your PC's local IP address
- **Anywhere (Free)**: Install Tailscale or WireGuard on both devices

Open your GitHub Pages URL on Android, enter your PC's Server URL and the Pairing PIN.

## Configuration

Edit `server/config.yaml`:

```yaml
server:
  host: "0.0.0.0"
  port: 8443
  max_clients: 1
  require_pairing_pin: true

models:
  default_provider: "omniroute"  # Options: local, omniroute, api
  local:
    base_url: "http://localhost:11434/v1"
    model: "qwen2.5-coder:14b"
  omniroute:
    base_url: "http://localhost:20128/v1"
    api_key_env: "OMNIROUTE_API_KEY"
  api:
    base_url: "https://api.openai.com/v1"
    api_key_env: "CUSTOM_AI_API_KEY"
    model: "gpt-4o"

integrations:
  vscode_cli: "code"
  kilo_code_enabled: true
  github_copilot_chat: true
  blender_path: "blender"

internet_fallback:
  enabled: true
  search_provider: "duckduckgo"
```

Set API keys via environment variables:
```bash
export OMNIROUTE_API_KEY="your-key"
export CUSTOM_AI_API_KEY="your-key"
```

## Example Commands

- "Open Blender, delete the default cube, add a UV sphere, and save it as test.blend on the Desktop."
- "Open VS Code in ~/projects/my-app, ask Kilo Code to refactor the login handler, and run the tests."
- "Search the web for why npm run build is throwing this error and fix it in the project."
- "Open Bash, check disk usage, and close any stuck Chrome tabs."

## Security Warning (v1)

Because LocalPilot AI v1 provides unrestricted PC control:

- **Never expose port 8443 directly to the public internet** — use Tailscale/WireGuard
- Keep `max_clients: 1` and `require_pairing_pin: true` enabled at all times
- Store all API keys in environment variables (`.env`), never inside the `/web` folder pushed to GitHub Pages

## Project Structure

```
localpilot/
├── server/                 # Runs on your Linux/Windows PC
│   ├── main.py             # FastAPI + WebSocket server
│   ├── config.yaml         # Model endpoints, API keys, safety rules
│   ├── auth.py             # Single-device pairing & token validation
│   ├── agent/
│   │   ├── loop.py         # Observe → Plan → Act → Verify loop
│   │   └── tools.py        # OS control, shell, browser, web search
│   └── capture/
│       ├── linux_cap.py    # Linux screen capture (mss)
│       └── win_cap.py      # Windows screen capture (mss)
├── web/                    # Deployed to GitHub Pages
│   ├── index.html          # Mobile-first control UI
│   ├── app.js              # WebSocket client & connection manager
│   └── styles.css          # Dark-mode responsive layout
├── .github/workflows/
│   └── deploy-pages.yml    # Auto-deploys /web to GitHub Pages
└── README.md
```

## Roadmap

- [x] Architecture & implementation (v1.0)
- [ ] WebRTC ultra-low-latency streaming upgrade
- [ ] Windows DXGI / PowerShell adapter improvements
- [ ] iOS / Apple mobile client support
- [ ] Sandboxed execution modes for safer multi-user scenarios

## License

MIT License — Free for personal and commercial use.
