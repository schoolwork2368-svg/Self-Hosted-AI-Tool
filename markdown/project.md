LocalPilot AI — Self-Hosted PC Control Agent

LocalPilot AI is a zero-subscription, self-hosted AI server that runs directly on your Linux or Windows PC and pairs with your Android phone via a lightweight web interface hosted on GitHub Pages.

See your live desktop stream from your phone, speak or type natural-language commands, and let the AI operate your entire computer—launching apps, running shell commands, controlling Blender, Visual Studio, VS Code, browsing the web, and searching the internet whenever it needs to figure out how to complete a task.

Version 1.0 Scope: Designed for unrestricted local PCs. Linux is the primary target, with Windows support included. Android is supported for mobile control; iOS/Apple support is planned for a future release.

Core Features

Subscription-Free Local Server: Runs entirely on your PC (1 host ↔ 1 Android client at a time). No paid cloud relays or mandatory online subscriptions.

GitHub Pages Web Client: Access your PC control dashboard directly from any Android browser via a static frontend pushed to GitHub Pages.

Live Screen Streaming & Full OS Control: Low-latency WebRTC / MJPEG screen mirroring paired with an AI agent capable of clicking, typing, dragging, hotkeys, and scrolling across any GUI application.

Full Application & Shell Access:

Creative & Dev Tools: Blender (GUI & Python scripting), Visual Studio, Visual Studio Code.

Terminals & Shells: Bash, Zsh, Fish, PowerShell, CMD.

Browsers & Internet: Full browser automation plus built-in web search fallback when the AI encounters an unfamiliar error or workflow.

Flexible Model & Routing Support:

Local Models: Ollama, LM Studio, llama.cpp, vLLM.

API Key Providers: OpenAI, Anthropic, Google Gemini, OpenRouter, or any OpenAI-compatible endpoint.

Developer Ecosystem Integration: Built-in hooks/compatibility for OmniRoute, Kilo Code, and GitHub Copilot (in VS Code).

Strict 1-to-1 Pairing: One active host PC connected to one authenticated Android device session at a time.

Architecture Overview

[ Android Phone (Chrome/PWA) ]
            │
            ▼ (Loads UI from GitHub Pages)
   https://<user>.github.io/localpilot-web
            │
            │  (Direct Encrypted WebSocket / WebRTC Tunnel
            │   via Local LAN, Tailscale, or WireGuard)
            ▼
[ Host PC Server (Linux / Windows) ]
   ├── Screen Capture Engine (X11/Wayland/DXGI)
   ├── Input & Shell Executor (xdotool/ydotool/pyautogui/subprocess)
   ├── AI Orchestrator & Internet Search Fallback
   │     ├── Local Models (Ollama / LM Studio)
   │     ├── OmniRoute / API Key Providers
   │     └── IDE Bridges (Kilo Code / VS Code / GitHub Copilot)
   └── 1-to-1 Session Lock & Pairing Token Auth


Requirements

Host PC (Linux First, Windows Supported)

OS: Ubuntu/Debian/Arch Linux (X11 recommended for v1; Wayland supported via ydotool / portals) or Windows 10/11

Runtime: Python 3.11+ & Node.js 20+

Optional Local LLM: Ollama or LM Studio

System Dependencies (Linux):

sudo apt update && sudo apt install -y \
  python3-venv python3-tk python3-dev \
  scrot xdotool ffmpeg libxcb-xtest0 wmctrl


Mobile Device

Android phone running Chrome, Brave, or Firefox (with HTTPS support for microphone/voice input).

Repository Structure

localpilot/
├── server/                 # Runs on your Linux/Windows PC
│   ├── main.py             # FastAPI + WebSocket/WebRTC server
│   ├── config.yaml         # Model endpoints, OmniRoute, API keys, safety rules
│   ├── agent/
│   │   ├── loop.py         # Observe -> Plan -> Act -> Verify loop
│   │   ├── tools.py        # OS control, shell, app launcher, browser, web search
│   │   └── ide_bridge.py   # VS Code / Kilo Code / GitHub Copilot triggers
│   ├── capture/
│   │   ├── linux_cap.py    # X11 / Wayland screen capture
│   │   └── win_cap.py      # Windows screen capture
│   └── auth.py             # Single-device pairing & token validation
├── web/                    # Deployed to GitHub Pages
│   ├── index.html          # Mobile-first control UI (stream + voice/text chat)
│   ├── app.js              # WebSocket/WebRTC client & connection manager
│   └── styles.css          # Dark-mode responsive layout
├── .github/workflows/
│   └── deploy-pages.yml    # Auto-deploys /web to GitHub Pages on push
└── README.md


Configuration (server/config.yaml)

Create server/config.yaml to configure your local models, API keys, and routing integrations:

server:
  host: "0.0.0.0"
  port: 8443
  max_clients: 1              # Enforces 1 PC <-> 1 Phone at a time
  require_pairing_pin: true

models:
  default_provider: "omniroute" # Options: local, omniroute, api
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
  search_provider: "duckduckgo" # Zero-API-key fallback search


Quick Start

1. Start the Server on Your PC (Linux / Windows)

git clone https://github.com/<your-username>/localpilot.git
cd localpilot/server

python3 -m venv .venv
source .venv/bin/activate      # On Windows: .venv\Scripts\activate

pip install -r requirements.txt
python main.py


On startup, the terminal will display:

Your local Server URL (e.g., wss://<pc-ip>:8443)

A One-Time Pairing PIN / QR Code for your Android phone

2. Deploy the Web Interface to GitHub Pages

Push this repository to your GitHub account.

Go to Repository Settings → Pages.

Set Source to GitHub Actions (or deploy the /web folder from main).

Your control dashboard will be live at:
https://<your-username>.github.io/<repo-name>/

3. Connect Your Android Phone

Ensure your phone can reach your PC:

Same Wi-Fi (LAN): Use your PC's local IP address.

Anywhere in the world (Free): Install Tailscale or WireGuard on both devices so your phone connects securely to your PC without port forwarding.

Open your GitHub Pages URL on Android.

Enter your PC's Server URL and the Pairing PIN.

You will see your live desktop stream and can begin sending voice or text commands.

Example Commands You Can Give from Your Phone

"Open Blender, delete the default cube, add a UV sphere, and save it as test.blend on the Desktop."

"Open VS Code in ~/projects/my-app, ask Kilo Code to refactor the login handler, and run the tests in the terminal."

"Search the web for why npm run build is throwing this error and fix it in the project."

"Open CMD/Bash, check disk usage, and close any stuck Chrome tabs."

Security Warning (Unrestricted v1)

Because LocalPilot AI v1 is built for unrestricted PC control (arbitrary shell execution, mouse/keyboard injection, and file access):

Never expose port 8443 directly to the public internet without a VPN (use Tailscale/WireGuard).

Keep max_clients: 1 and require_pairing_pin: true enabled at all times.

Store all API keys in environment variables (.env), never inside the /web folder pushed to GitHub Pages.

Roadmap

[x] Architecture & README specification

[ ] Linux X11 screen capture + xdotool execution engine

[ ] OmniRoute, Kilo Code, and VS Code / Copilot bridge

[ ] Windows DXGI / PowerShell adapter

[ ] WebRTC ultra-low-latency streaming upgrade

[ ] iOS / Apple mobile client support