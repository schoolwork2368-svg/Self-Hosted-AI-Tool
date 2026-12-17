import pyautogui
import subprocess
import os
import shlex
import requests
from bs4 import BeautifulSoup
from typing import Dict, Any, List

pyautogui.FAILSAFE = True
pyautogui.PAUSE = 0.1

def tool_mouse_click(x: int, y: int, button: str = "left") -> Dict[str, Any]:
    try:
        pyautogui.click(x=x, y=y, button=button)
        return {"success": True, "action": "click", "x": x, "y": y, "button": button}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_mouse_move(x: int, y: int, duration: float = 0.2) -> Dict[str, Any]:
    try:
        pyautogui.moveTo(x, y, duration=duration)
        return {"success": True, "action": "move", "x": x, "y": y}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_mouse_drag(x1: int, y1: int, x2: int, y2: int, duration: float = 0.5) -> Dict[str, Any]:
    try:
        pyautogui.moveTo(x1, y1)
        pyautogui.dragTo(x2, y2, duration=duration, button="left")
        return {"success": True, "action": "drag", "from": [x1, y1], "to": [x2, y2]}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_mouse_scroll(clicks: int, x: int = None, y: int = None) -> Dict[str, Any]:
    try:
        if x is not None and y is not None:
            pyautogui.scroll(clicks, x=x, y=y)
        else:
            pyautogui.scroll(clicks)
        return {"success": True, "action": "scroll", "clicks": clicks}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_type_text(text: str, interval: float = 0.02) -> Dict[str, Any]:
    try:
        pyautogui.write(text, interval=interval)
        return {"success": True, "action": "type", "length": len(text)}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_hotkey(*keys: str) -> Dict[str, Any]:
    try:
        pyautogui.hotkey(*keys)
        return {"success": True, "action": "hotkey", "keys": list(keys)}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_shell_exec(cmd: str, cwd: str = None, timeout: int = 30) -> Dict[str, Any]:
    try:
        result = subprocess.run(
            cmd, shell=True, cwd=cwd, capture_output=True, text=True, timeout=timeout
        )
        return {
            "success": result.returncode == 0,
            "action": "shell",
            "cmd": cmd,
            "returncode": result.returncode,
            "stdout": result.stdout[-5000:],
            "stderr": result.stderr[-5000:],
        }
    except subprocess.TimeoutExpired:
        return {"success": False, "error": f"Command timed out after {timeout}s"}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_write_file(path: str, content: str) -> Dict[str, Any]:
    try:
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        with open(path, "w") as f:
            f.write(content)
        return {"success": True, "action": "write_file", "path": path, "bytes": len(content)}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_read_file(path: str) -> Dict[str, Any]:
    try:
        with open(path, "r") as f:
            content = f.read()
        return {"success": True, "action": "read_file", "path": path, "content": content}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_list_files(path: str = ".") -> Dict[str, Any]:
    try:
        files = os.listdir(path)
        return {"success": True, "action": "list_files", "path": path, "files": files}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_launch_app(app: str, args: List[str] = None) -> Dict[str, Any]:
    try:
        cmd = [app] + (args or [])
        subprocess.Popen(cmd, start_new_session=True)
        return {"success": True, "action": "launch_app", "app": app, "args": args or []}
    except Exception as e:
        return {"success": False, "error": str(e)}

def tool_web_search(query: str, max_results: int = 5) -> Dict[str, Any]:
    try:
        url = "https://html.duckduckgo.com/html/"
        params = {"q": query}
        headers = {"User-Agent": "Mozilla/5.0"}
        resp = requests.post(url, data=params, headers=headers, timeout=10)
        soup = BeautifulSoup(resp.text, "html.parser")
        results = []
        for result in soup.select(".result__snippet")[:max_results]:
            text = result.get_text(strip=True)
            if text:
                results.append(text)
        return {"success": True, "action": "web_search", "query": query, "results": results}
    except Exception as e:
        return {"success": False, "error": str(e)}

TOOL_SCHEMAS = [
    {
        "name": "mouse_click",
        "description": "Click at screen coordinates",
        "parameters": {
            "type": "object",
            "properties": {
                "x": {"type": "integer", "description": "X coordinate"},
                "y": {"type": "integer", "description": "Y coordinate"},
                "button": {"type": "string", "enum": ["left", "right", "middle"], "default": "left"}
            },
            "required": ["x", "y"]
        }
    },
    {
        "name": "mouse_move",
        "description": "Move mouse to coordinates",
        "parameters": {
            "type": "object",
            "properties": {
                "x": {"type": "integer", "description": "X coordinate"},
                "y": {"type": "integer", "description": "Y coordinate"},
                "duration": {"type": "number", "default": 0.2}
            },
            "required": ["x", "y"]
        }
    },
    {
        "name": "mouse_drag",
        "description": "Drag from one point to another",
        "parameters": {
            "type": "object",
            "properties": {
                "x1": {"type": "integer"}, "y1": {"type": "integer"},
                "x2": {"type": "integer"}, "y2": {"type": "integer"},
                "duration": {"type": "number", "default": 0.5}
            },
            "required": ["x1", "y1", "x2", "y2"]
        }
    },
    {
        "name": "mouse_scroll",
        "description": "Scroll mouse wheel",
        "parameters": {
            "type": "object",
            "properties": {
                "clicks": {"type": "integer", "description": "Positive=up, negative=down"},
                "x": {"type": "integer"}, "y": {"type": "integer"}
            },
            "required": ["clicks"]
        }
    },
    {
        "name": "type_text",
        "description": "Type text at current cursor position",
        "parameters": {
            "type": "object",
            "properties": {
                "text": {"type": "string"},
                "interval": {"type": "number", "default": 0.02}
            },
            "required": ["text"]
        }
    },
    {
        "name": "hotkey",
        "description": "Press keyboard shortcut (e.g., ctrl+c, alt+tab)",
        "parameters": {
            "type": "object",
            "properties": {
                "keys": {"type": "array", "items": {"type": "string"}}
            },
            "required": ["keys"]
        }
    },
    {
        "name": "shell_exec",
        "description": "Execute shell command (requires approval)",
        "parameters": {
            "type": "object",
            "properties": {
                "cmd": {"type": "string"},
                "cwd": {"type": "string"},
                "timeout": {"type": "integer", "default": 30}
            },
            "required": ["cmd"]
        }
    },
    {
        "name": "write_file",
        "description": "Write content to file (requires approval)",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "content": {"type": "string"}
            },
            "required": ["path", "content"]
        }
    },
    {
        "name": "read_file",
        "description": "Read file content",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string"}
            },
            "required": ["path"]
        }
    },
    {
        "name": "list_files",
        "description": "List files in directory",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "default": "."}
            }
        }
    },
    {
        "name": "launch_app",
        "description": "Launch application (requires approval)",
        "parameters": {
            "type": "object",
            "properties": {
                "app": {"type": "string"},
                "args": {"type": "array", "items": {"type": "string"}}
            },
            "required": ["app"]
        }
    },
    {
        "name": "web_search",
        "description": "Search the web via DuckDuckGo",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string"},
                "max_results": {"type": "integer", "default": 5}
            },
            "required": ["query"]
        }
    }
]

REQUIRES_APPROVAL = {"shell_exec", "write_file", "launch_app"}

def execute_tool(name: str, **kwargs) -> Dict[str, Any]:
    if name == "mouse_click":
        return tool_mouse_click(**kwargs)
    elif name == "mouse_move":
        return tool_mouse_move(**kwargs)
    elif name == "mouse_drag":
        return tool_mouse_drag(**kwargs)
    elif name == "mouse_scroll":
        return tool_mouse_scroll(**kwargs)
    elif name == "type_text":
        return tool_type_text(**kwargs)
    elif name == "hotkey":
        return tool_hotkey(*kwargs.get("keys", []))
    elif name == "shell_exec":
        return tool_shell_exec(**kwargs)
    elif name == "write_file":
        return tool_write_file(**kwargs)
    elif name == "read_file":
        return tool_read_file(**kwargs)
    elif name == "list_files":
        return tool_list_files(**kwargs)
    elif name == "launch_app":
        return tool_launch_app(**kwargs)
    elif name == "web_search":
        return tool_web_search(**kwargs)
    else:
        return {"success": False, "error": f"Unknown tool: {name}"}
