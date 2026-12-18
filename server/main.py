import asyncio
import json
import yaml
import sys
import os
from contextlib import asynccontextmanager
from typing import Dict, Set, Optional

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

sys.path.insert(0, os.path.dirname(__file__))

from auth import session_auth
from agent.loop import AgentLoop
from capture.linux_cap import capture_screen as linux_capture, start_audio_capture, stop_audio_capture, get_audio_chunk, is_audio_available
from capture.win_cap import capture_screen as win_capture

config = {}
agent_loop: AgentLoop = None
active_websockets: Set[WebSocket] = set()
streaming_task: asyncio.Task = None
audio_streaming_task: asyncio.Task = None
pending_approval_ws: WebSocket = None
approval_result: asyncio.Future = None

# Stream control state
stream_paused = False
stream_quality = 70
stream_scale = 1.0
audio_enabled = False


def load_config():
    global config
    config_path = os.path.join(os.path.dirname(__file__), "config.yaml")
    with open(config_path) as f:
        config = yaml.safe_load(f)
    session_auth.max_clients = config.get("server", {}).get("max_clients", 1)
    session_auth.require_pin = config.get("server", {}).get("require_pairing_pin", True)


def get_capture_fn():
    import platform
    if platform.system() == "Windows":
        return win_capture
    return linux_capture


async def approval_callback(approval_data: Dict) -> bool:
    global pending_approval_ws, approval_result
    if not pending_approval_ws:
        return False
    
    approval_result = asyncio.get_event_loop().create_future()
    await pending_approval_ws.send_json({
        "type": "approval_request",
        "tool": approval_data["tool"],
        "args": approval_data["args"]
    })
    
    try:
        result = await asyncio.wait_for(approval_result, timeout=60.0)
        return result
    except asyncio.TimeoutError:
        return False
    finally:
        approval_result = None


def get_local_ip() -> str:
    import socket
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    global agent_loop
    load_config()
    agent_loop = AgentLoop(
        model_provider=config.get("models", {}).get("default_provider", "omniroute"),
        config=config,
        approval_callback=approval_callback
    )
    port = config.get("server", {}).get("port", 8443)
    local_ip = get_local_ip()
    ssl_enabled = bool(os.environ.get("SSL_CERTFILE") and os.environ.get("SSL_KEYFILE"))
    ws_scheme = "wss" if ssl_enabled else "ws"
    print("LocalPilot AI Server starting...")
    print(f"Pairing PIN: {session_auth.pairing_pin}")
    print(f"Local URL:   {ws_scheme}://{local_ip}:{port}")
    if not ssl_enabled:
        print("Note: GitHub Pages (HTTPS) requires a wss:// tunnel (e.g. Tailscale Serve or Cloudflare Tunnel) or SSL_CERTFILE/SSL_KEYFILE.")
    yield
    if streaming_task:
        streaming_task.cancel()
    if audio_streaming_task:
        audio_streaming_task.cancel()
    stop_audio_capture()


app = FastAPI(title="LocalPilot AI", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/pairing-pin")
async def get_pairing_pin():
    return {"pin": session_auth.pairing_pin, "max_clients": session_auth.max_clients}


@app.post("/api/pair")
async def pair_client(request: Request):
    data = await request.json()
    pin = data.get("pin", "")
    token = session_auth.verify_pin(pin)
    if token:
        return {"token": token}
    raise HTTPException(status_code=401, detail="Invalid PIN or max clients reached")


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    global pending_approval_ws, streaming_task, audio_streaming_task, stream_paused, stream_quality, stream_scale, audio_enabled
    
    await websocket.accept()
    
    token = None
    client_id = id(websocket)
    
    try:
        while True:
            data = await websocket.receive()
            
            # Handle binary data (could be used for future features)
            if "bytes" in data:
                continue
            
            # Handle text messages
            if "text" in data:
                msg = json.loads(data["text"])
                msg_type = msg.get("type")
                
                if msg_type == "auth":
                    token = msg.get("token")
                    if not session_auth.validate_token(token):
                        await websocket.send_json({"type": "error", "message": "Invalid token"})
                        await websocket.close()
                        return
                    
                    if not session_auth.register_client(str(client_id)):
                        await websocket.send_json({"type": "error", "message": "Max clients reached"})
                        await websocket.close()
                        return
                    
                    active_websockets.add(websocket)
                    pending_approval_ws = websocket
                    await websocket.send_json({"type": "auth_success", "message": "Connected"})
                    
                    # Start streaming if not already running
                    if not streaming_task or streaming_task.done():
                        stream_paused = False
                        streaming_task = asyncio.create_task(stream_screen())
                    
                    # Start audio streaming if available and enabled
                    if is_audio_available() and not audio_streaming_task:
                        audio_enabled = msg.get("audio", False)
                        if audio_enabled:
                            start_audio_capture()
                            audio_streaming_task = asyncio.create_task(stream_audio())
                
                elif msg_type == "command":
                    if not session_auth.validate_token(token):
                        await websocket.send_json({"type": "error", "message": "Not authenticated"})
                        continue
                    
                    command = msg.get("command", "")
                    if command:
                        asyncio.create_task(handle_command(websocket, command))
                
                elif msg_type == "approval_response":
                    if approval_result and not approval_result.done():
                        approval_result.set_result(msg.get("approved", False))
                
                elif msg_type == "ping":
                    await websocket.send_json({"type": "pong"})
                
                elif msg_type == "stream_control":
                    action = msg.get("action")
                    if action == "pause":
                        stream_paused = True
                        await broadcast_stream_state()
                    elif action == "resume":
                        stream_paused = False
                        await broadcast_stream_state()
                    elif action == "quality":
                        stream_quality = msg.get("quality", 70)
                    elif action == "scale":
                        stream_scale = msg.get("scale", 1.0)
                    elif action == "audio":
                        audio_enabled = msg.get("enabled", False)
                        if audio_enabled and is_audio_available():
                            start_audio_capture()
                            if not audio_streaming_task or audio_streaming_task.done():
                                audio_streaming_task = asyncio.create_task(stream_audio())
                        elif not audio_enabled:
                            audio_enabled = False
                
                elif msg_type == "get_stream_state":
                    await websocket.send_json({
                        "type": "stream_state",
                        "paused": stream_paused,
                        "quality": stream_quality,
                        "scale": stream_scale,
                        "audio_enabled": audio_enabled,
                        "audio_available": is_audio_available()
                    })
    
    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"WebSocket error: {e}")
    finally:
        active_websockets.discard(websocket)
        if pending_approval_ws == websocket:
            pending_approval_ws = None
        session_auth.disconnect_client(str(client_id))
        
        # Stop streaming if no more clients
        if not active_websockets:
            stream_paused = True
            audio_enabled = False


async def stream_screen():
    capture_fn = get_capture_fn()
    frame_interval = 0.1  # ~10 FPS base
    
    while active_websockets:
        try:
            if not stream_paused:
                frame = capture_fn(quality=stream_quality, scale=stream_scale)
                # Send to all connected clients
                for ws in list(active_websockets):
                    try:
                        await ws.send_bytes(frame)
                    except:
                        active_websockets.discard(ws)
            
            await asyncio.sleep(frame_interval)
        except Exception as e:
            print(f"Screen capture error: {e}")
            await asyncio.sleep(1)


async def stream_audio():
    """Stream captured audio to connected clients."""
    while active_websockets and audio_enabled:
        try:
            audio_data = get_audio_chunk()
            if audio_data:
                for ws in list(active_websockets):
                    try:
                        # Send audio with a prefix to distinguish from video frames
                        await ws.send_bytes(b"AUDIO:" + audio_data)
                    except:
                        active_websockets.discard(ws)
            
            await asyncio.sleep(0.05)  # ~20 updates per second for audio
        except Exception as e:
            print(f"Audio streaming error: {e}")
            await asyncio.sleep(0.1)


async def broadcast_stream_state():
    """Broadcast stream state to all connected clients."""
    state_msg = json.dumps({
        "type": "stream_state",
        "paused": stream_paused,
        "quality": stream_quality,
        "scale": stream_scale,
        "audio_enabled": audio_enabled,
        "audio_available": is_audio_available()
    })
    
    for ws in list(active_websockets):
        try:
            await ws.send_text(state_msg)
        except:
            active_websockets.discard(ws)


async def handle_command(ws: WebSocket, command: str):
    try:
        await ws.send_json({"type": "command_start", "command": command})
        result = await agent_loop.process_command(command)
        await ws.send_json({"type": "command_result", "result": result})
    except Exception as e:
        await ws.send_json({"type": "command_error", "error": str(e)})


@app.get("/")
async def root():
    return {"service": "LocalPilot AI", "version": "1.0", "status": "running"}


@app.get("/api/audio/status")
async def audio_status():
    return {"available": is_audio_available()}


if __name__ == "__main__":
    load_config()
    host = config.get("server", {}).get("host", "0.0.0.0")
    port = config.get("server", {}).get("port", 8443)
    ssl_certfile = os.environ.get("SSL_CERTFILE")
    ssl_keyfile = os.environ.get("SSL_KEYFILE")
    uvicorn_kwargs = {"host": host, "port": port}
    if ssl_certfile and ssl_keyfile:
        uvicorn_kwargs["ssl_certfile"] = ssl_certfile
        uvicorn_kwargs["ssl_keyfile"] = ssl_keyfile
    uvicorn.run(app, **uvicorn_kwargs)