LocalPilot AI Implementation Plan
Goal
Implement LocalPilot AI v1: a zero-subscription, self-hosted AI PC control agent running on Linux (primary) and Windows, pairing 1-to-1 with an Android phone via a web client.

Core Decisions & Architecture
Screen Capture & Input Automation: Python cross-platform libraries (mss for screen capture and PyAutoGUI for mouse/keyboard input).
Communication Protocol: WebSocket for bi-directional chat/commands and MJPEG stream for live desktop viewing.
LLM / Orchestrator: OmniRoute proxy as initial primary provider with multi-provider configuration (local Ollama, OmniRoute, and direct API endpoints).
Tool Safety & Confirmation: Manual Android Approval required before executing shell commands, file writes, or destructive OS operations.
Architecture Components
Server (server/):
main.py: FastAPI application serving WebSocket endpoints, static files, and pairing token authentication.
config.yaml: YAML configuration for models, providers (omniroute, local, api), and integrations.
agent/loop.py: Observe → Plan → Act → Verify agent execution loop, enforcing approval gates before acting on shell/file tools.
agent/tools.py: OS control tools (PyAutoGUI actions, shell subprocess runner, browser automation, web search fallback).
capture/linux_cap.py & capture/win_cap.py: Screen capture adapters using mss.
auth.py: 1-to-1 session pairing token validation and max_clients: 1 enforcement.
Web Client (web/):
index.html, app.js, styles.css: Mobile-first dashboard deployed to GitHub Pages, handling WebSocket connection, pairing PIN entry, live MJPEG viewport, voice/text command input, and approval prompt modals.
Detailed Failure Modes & Error Recovery
Malformed Tool Calls / LLM Parsing Failures: If the LLM returns invalid JSON or unrecognized tool parameters, agent/loop.py catches the parsing error, feeds the error message back to the LLM as a correction prompt, and halts automatic execution.
Client Disconnection: If the Android WebSocket client disconnects mid-task, active GUI action loops pause and session locks free (max_clients = 0), waiting for re-authentication.
Screen Capture Lag: Frame rate throttle (5-10 FPS) for MJPEG streaming over WebSocket to prevent network saturation.
Security Boundaries & Safety
Pairing PIN & Token Auth: One-time pairing PIN generated on server startup; subsequent WebSocket connections require token validation.
Strict 1-to-1 Enforcement: max_clients: 1 prevents concurrent remote access.
Manual Android Approval: Sensitive tools (shell execution, file writes, app launches) pause execution and emit an approval prompt to the Android web client. Action proceeds only upon explicit user confirmation.
Environment Isolation: API keys and sensitive tokens stored exclusively in .env or config.yaml, never pushed to GitHub Pages.
Implementation Tasks
Repository & Server Scaffold (server/, requirements.txt, config.yaml)
Capture & Input Engine (mss + PyAutoGUI implementation)
Session & Pairing Auth (auth.py with 1-to-1 lock)
WebSocket Server & Agent Loop (main.py + agent/loop.py + agent/tools.py with approval gating)
Web Frontend (web/ mobile dashboard with approval modals)
Testing & Validation Plan
Validation Plan
Verify FastAPI startup, configuration parsing, and WebSocket handshake.
Test mss screen capture frame generation and PyAutoGUI input safety bounds.
Test approval prompt round-trip over WebSocket for shell/file tools.
Execute end-to-end command flow with OmniRoute / local LLM provider.