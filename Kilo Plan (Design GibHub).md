LocalPilot AI - GitHub Pages Web Client Design & Function Plan
Overview
This document outlines the design and functional specifications for the LocalPilot AI web client deployed to GitHub Pages. The client connects via WebSocket to a self-hosted LocalPilot AI server running on the user's PC (Linux/Windows) over LAN, Tailscale, or WireGuard.

1. Design Plan
1.1 Visual Design System
Color Palette (Dark Mode Primary)
Token	Hex	Usage
--bg	#0d0d0d	Primary background
--bg-elevated	#1a1a1a	Cards, modals, headers
--fg	#f0f0f0	Primary text
--fg-muted	#888	Secondary text, placeholders
--accent	#00d4aa	Primary actions, connected status
--accent-dim	#00d4aa33	User message bubbles
--danger	#ff4444	Destructive actions, errors
--danger-dim	#ff444433	Error messages
--border	#333	Borders, dividers
Typography
Font Stack: System UI (-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)
Scale: 14px base, 16px inputs, 28px heading
Weights: 400 (regular), 500 (medium), 600 (semibold), 700 (bold)
Spacing & Radius
Base Unit: 4px
Radius: 8px (inputs/buttons), 12px (cards/modals), 24px (pill inputs)
Shadow: 0 4px 20px rgba(0,0,0,0.5) for elevated surfaces
Iconography
Inline SVG (24×24) for all UI icons
Lucide-style stroke icons for consistency
1.2 Layout & Screens
Screen 1: Pairing / Connection
┌─────────────────────────────┐
│    LocalPilot AI            │  ← Logo/Title
│    Connect to your PC       │  ← Subtitle
├─────────────────────────────┤
│  Server URL (wss://...)     │  ← Input with label
│  [____________________]     │
├─────────────────────────────┤
│  Pairing PIN                │  ← Input with label
│  [______]                   │  ← 6-digit, numeric
├─────────────────────────────┤
│  [      Connect      ]      │  ← Primary CTA
├─────────────────────────────┤
│  [Error message if any]     │  ← Inline error
└─────────────────────────────┘
Centered card, max-width 400px
Auto-focus Server URL → PIN → Connect on Enter
Persists server URL to localStorage
Screen 2: Main Control Dashboard
┌─────────────────────────────┐
│ ● Connected    [Disconnect] │  ← Header (sticky)
├─────────────────────────────┤
│                             │
│      ┌─────────────┐        │
│      │   STREAM    │        │  ← Live MJPEG stream
│      │  (MJPEG)    │        │     Full-width, aspect-fit
│      │             │        │
│      └─────────────┘        │
│                             │
│  ┌─────────────────────┐    │  ← Chat/Log area (bottom overlay)
│  │ User: command       │    │     Max-height ~200px, scrollable
│  │ Assistant: response │    │
│  │ Error: ...          │    │
│  └─────────────────────┘    │
│                             │
│  ┌─────────────────────┐    │  ← Approval Modal (overlay)
│  │ Approval Required   │    │
│  │ Tool: shell_exec    │    │
│  │ cmd: rm -rf /tmp/*  │    │
│  │ [Approve] [Deny]    │    │
│  └─────────────────────┘    │
├─────────────────────────────┤
│ 🎤 [ Type a command... ] ➤  │  ← Footer (sticky)
└─────────────────────────────┘
1.3 Responsive Breakpoints
Breakpoint	Width	Adjustments
Mobile	≤ 480px	Full-width cards, 16px padding, larger touch targets
Tablet	481–768px	Centered card, max-width 500px
Desktop	> 768px	Same as tablet (mobile-first PWA)
1.4 PWA Configuration
Manifest: manifest.json with display: standalone, theme color #00d4aa
Icons: SVG data URI placeholder (replace with proper 192/512px PNGs)
Service Worker: Optional future enhancement for offline shell
1.5 Accessibility
Semantic HTML (header, main, footer, button, label)
ARIA labels on icon-only buttons
Focus-visible outlines (accent color)
Color contrast ≥ 4.5:1
user-scalable=no only for app-like feel (configurable)
Screen reader announcements for connection status changes
2. Function Plan
2.1 Core User Flows
Flow 1: Initial Pairing
User opens GitHub Pages URL on Android
Enters PC's WebSocket URL (e.g., wss://192.168.1.50:8443)
Enters 6-digit PIN displayed on PC terminal
Client POSTs to https://<host>/api/pair with PIN
Server validates PIN, returns JWT-like token
Client opens WebSocket to wss://<host>:8443
Client sends { type: "auth", token }
Server validates token, enforces max_clients: 1
On success: stream starts, UI transitions to main screen
Flow 2: Command Execution
User types/speaks command in footer input
Client sends { type: "command", command } via WebSocket
Message appears in chat as "user" bubble
Server routes to Agent Loop → LLM → Tool calls
For approval-required tools: Server sends { type: "approval_request", tool, args }
Client shows modal with tool details
User taps Approve/Deny → Client sends { type: "approval_response", approved }
Server executes or cancels tool
Result sent as { type: "command_result", result } or { type: "command_error", error }
Client renders in chat as "assistant" or "error" bubble
Flow 3: Live Stream
Server pushes MJPEG frames as binary WebSocket messages (~10 FPS)
Client receives ArrayBuffer → Blob → URL.createObjectURL()
Updates <img src> — previous URL revoked on load
Placeholder hidden once first frame arrives
Flow 4: Reconnection & Resilience
Ping every 30s ({ type: "ping" } / { type: "pong" })
On close/error: exponential backoff (2s, 4s, 8s… max 5 attempts)
After max attempts: show error, return to pairing screen
Server disconnects client → new PIN generated
2.2 WebSocket Protocol
Client → Server Messages
// Authentication
{ "type": "auth", "token": "hex-string" }

// User command
{ "type": "command", "command": "open vscode and run tests" }

// Approval response
{ "type": "approval_response", "approved": true }

// Heartbeat
{ "type": "ping" }
Server → Client Messages
// Auth success
{ "type": "auth_success", "message": "Connected" }

// Stream frame (binary ArrayBuffer, not JSON)

// Command result
{ "type": "command_result", "result": "Done." }
{ "type": "command_error", "error": "Timeout" }

// Approval request
{ "type": "approval_request", "tool": "shell_exec", "args": { "cmd": "ls" } }

// Generic error
{ "type": "error", "message": "Invalid token" }

// Heartbeat
{ "type": "pong" }
2.3 Security Model
Layer	Mechanism
Transport	WSS (TLS) — user must terminate TLS at reverse proxy (Caddy/Traefik) or use Tailscale/WireGuard
Authentication	One-time PIN → token; token validated on every WS auth
Authorization	max_clients: 1 enforced server-side; token invalidated on disconnect
Approval Gate	All destructive tools (shell_exec, write_file, launch_app) require explicit user confirmation via modal
Secret Storage	API keys only in server .env / config.yaml; never in web bundle
CORS	Server allows * for development; production should restrict to GitHub Pages origin
2.4 Error Handling & Edge Cases
Scenario	Handling
Invalid PIN / max clients	Show inline error, allow retry
WS connection fails	Exponential backoff, max 5 retries
Stream stalls	Placeholder reappears; no crash
Voice input unsupported	Toast error, fallback to keyboard
Approval timeout (60s)	Server treats as denied
Large tool output	Truncate to 5000 chars in chat
Orientation change	Stream reflows, chat scrolls to bottom
Background tab (mobile)	WS stays open; stream pauses (browser throttles)
2.5 Performance Targets
First Paint: < 1.5s on 3G
Stream Latency: < 200ms (LAN), < 500ms (Tailscale)
Bundle Size: < 50 KB gzipped (HTML + CSS + JS)
Memory: < 50 MB during 30-min session
3. Technical Architecture
3.1 File Structure (Deployed to GitHub Pages)
web/
├── index.html          # Entry point, two-screen layout
├── app.js              # LocalPilotClient class, all logic
├── styles.css          # Design system + component styles
├── manifest.json       # PWA manifest
└── sw.js               # (Future) Service Worker
3.2 Module Responsibilities
Module	Responsibilities
LocalPilotClient	WS lifecycle, auth, stream, chat, approval, voice
connect()	HTTP pairing → token → WS connect
connectWebSocket()	WS setup, binary/text handlers, reconnection
handleMessage()	Routes JSON messages to UI handlers
handleStreamFrame()	Blob → ObjectURL → <img> swap
showApproval()	Modal render, returns Promise
sendCommand()	Input validation, WS send, chat append
startVoiceInput()	Web Speech API wrapper
disconnect()	Cleanup, UI reset
3.3 State Machine
DISCONNECTED → CONNECTING (HTTP pair) → AUTHENTICATING (WS auth) → CONNECTED
     ↑              │                        │                    │
     │              ▼                        ▼                    ▼
     └────────── ERROR ────────────────── RECONNECTING ←──── DISCONNECTED
4. Deployment Plan
4.1 GitHub Pages Configuration
Source: GitHub Actions (.github/workflows/deploy-pages.yml)
Artifact: /web directory
Custom Domain: Optional (CNAME file in /web)
HTTPS: Enforced by GitHub Pages
4.2 CI/CD Workflow
# .github/workflows/deploy-pages.yml
on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/configure-pages@v4
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./web
      - uses: actions/deploy-pages@v4
4.3 Environment-Specific Configuration
No build step — static files served as-is
Server URL entered by user at runtime (no compile-time config)
For multi-user deployments: consider config.json fetched at load
5. Future Enhancements (v1.1+)
Feature	Priority	Notes
WebRTC Streaming	High	Sub-100ms latency, adaptive bitrate
Touch Gesture Map	High	Pan/zoom stream, virtual trackpad
Command History	Medium	Persisted, searchable, tappable re-run
File Browser	Medium	Tree view, download/upload via WS
Multi-PC Selector	Low	Dropdown to switch paired servers
Theme Toggle	Low	Light/dark/system
Offline Shell	Low	Service Worker + IndexedDB queue
iOS Safari Support	Medium	Requires WebRTC + secure context
6. Validation Checklist
Pre-Deploy
 npm run lint (if linting added)
 Test on Android Chrome, Firefox, Brave
 Verify PWA install prompt appears
 Test LAN + Tailscale connections
 Verify approval modal blocks correctly
 Test reconnection after server restart
Post-Deploy
 GitHub Pages URL loads without console errors
 Pairing flow works end-to-end
 Stream renders at ≥ 5 FPS
 Voice input works on HTTPS
 Disconnect/reconnect cycle works
7. Open Questions
TLS Termination: Should the plan include a Caddy/Traefik config template for automatic HTTPS on the PC?
Config Discovery: Should the client auto-discover server via mDNS/Bonjour on LAN?
Clipboard Sync: Bidirectional clipboard via WebSocket messages?
Keyboard Shortcuts: Desktop-style shortcuts (Ctrl+C, Alt+Tab) via on-screen toolbar?
Telemetry: Opt-in anonymous usage metrics?
Plan version: 1.0
Generated: 2026-12-17
Target: GitHub Pages static deployment