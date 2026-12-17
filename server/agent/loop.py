import json
import asyncio
import requests
import os
from typing import Dict, Any, List, Optional, Callable, Awaitable
from .tools import execute_tool, TOOL_SCHEMAS, REQUIRES_APPROVAL

class AgentLoop:
    def __init__(
        self,
        model_provider: str = "omniroute",
        config: Dict[str, Any] = None,
        approval_callback: Callable[[Dict[str, Any]], Awaitable[bool]] = None
    ):
        self.config = config or {}
        self.provider = model_provider
        self.approval_callback = approval_callback
        self.conversation_history: List[Dict[str, Any]] = []
        self.pending_approval: Optional[Dict[str, Any]] = None
        self.approval_result: Optional[bool] = None
        self.approval_event = asyncio.Event()

    def _get_model_config(self) -> Dict[str, str]:
        models = self.config.get("models", {})
        provider_config = models.get(self.provider, {})
        base_url = provider_config.get("base_url", "http://localhost:11434/v1")
        api_key_env = provider_config.get("api_key_env")
        api_key = os.environ.get(api_key_env, "") if api_key_env else ""
        model = provider_config.get("model", "qwen2.5-coder:14b")
        return {"base_url": base_url, "api_key": api_key, "model": model}

    def _build_system_prompt(self) -> str:
        tools_desc = "\n".join([
            f"- {t['name']}: {t['description']}" for t in TOOL_SCHEMAS
        ])
        return f"""You are LocalPilot AI, a PC control agent that operates a desktop via tools.
Available tools:
{tools_desc}

Rules:
1. Respond with JSON tool calls only, one at a time.
2. Format: {{"tool": "tool_name", "args": {{...}}}}
3. For tools requiring approval (shell_exec, write_file, launch_app), the system will pause for user confirmation.
4. Use web_search when you need information not in your training.
5. After each tool result, continue with next action or final response.
6. To respond to user, use: {{"tool": "final_response", "args": {{"text": "your response"}}}}

Current screen resolution will be provided in context."""

    async def _call_llm(self, messages: List[Dict[str, Any]]) -> str:
        model_cfg = self._get_model_config()
        url = f"{model_cfg['base_url']}/chat/completions"
        headers = {"Content-Type": "application/json"}
        if model_cfg["api_key"]:
            headers["Authorization"] = f"Bearer {model_cfg['api_key']}"
        
        payload = {
            "model": model_cfg["model"],
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": 2048,
        }
        
        try:
            resp = requests.post(url, headers=headers, json=payload, timeout=60)
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"]
        except Exception as e:
            return f"LLM Error: {str(e)}"

    def _parse_tool_call(self, text: str) -> Optional[Dict[str, Any]]:
        try:
            start = text.find("{")
            end = text.rfind("}") + 1
            if start >= 0 and end > start:
                return json.loads(text[start:end])
        except json.JSONDecodeError:
            pass
        return None

    async def request_approval(self, tool_name: str, args: Dict[str, Any]) -> bool:
        if not self.approval_callback:
            return False
        
        self.pending_approval = {"tool": tool_name, "args": args}
        self.approval_event.clear()
        
        approved = await self.approval_callback({"tool": tool_name, "args": args})
        
        self.pending_approval = None
        self.approval_event.set()
        return approved

    async def process_command(self, user_input: str, screen_context: str = "") -> str:
        system_prompt = self._build_system_prompt()
        if screen_context:
            system_prompt += f"\n\nScreen context: {screen_context}"
        
        messages = [
            {"role": "system", "content": system_prompt},
            *self.conversation_history,
            {"role": "user", "content": user_input}
        ]
        
        max_iterations = 20
        for _ in range(max_iterations):
            response = await self._call_llm(messages)
            
            tool_call = self._parse_tool_call(response)
            if not tool_call:
                self.conversation_history.append({"role": "assistant", "content": response})
                self.conversation_history.append({"role": "user", "content": "Invalid format. Respond with JSON tool call."})
                continue
            
            tool_name = tool_call.get("tool")
            args = tool_call.get("args", {})
            
            if tool_name == "final_response":
                final_text = args.get("text", "")
                self.conversation_history.append({"role": "assistant", "content": final_text})
                return final_text
            
            if tool_name in REQUIRES_APPROVAL:
                approved = await self.request_approval(tool_name, args)
                if not approved:
                    result = {"success": False, "error": "User denied approval"}
                else:
                    result = execute_tool(tool_name, **args)
            else:
                result = execute_tool(tool_name, **args)
            
            self.conversation_history.append({"role": "assistant", "content": response})
            self.conversation_history.append({"role": "user", "content": f"Tool result: {json.dumps(result)}"})
            
            if len(self.conversation_history) > 20:
                self.conversation_history = self.conversation_history[-20:]
        
        return "Max iterations reached"

    def clear_history(self):
        self.conversation_history.clear()
