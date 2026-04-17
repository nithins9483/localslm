"""
Ollama Service - Core integration with local Ollama inference engine.
Handles streaming, model management, and performance tracking.
"""

import asyncio
import json
import time
from typing import AsyncGenerator, Optional

import aiohttp
import psutil

from utils.logger import setup_logger

logger = setup_logger(__name__)

OLLAMA_BASE_URL = "http://localhost:11434"


class OllamaService:
    def __init__(self, base_url: str = OLLAMA_BASE_URL):
        self.base_url = base_url
        self._session: Optional[aiohttp.ClientSession] = None

    async def _get_session(self) -> aiohttp.ClientSession:
        if self._session is None or self._session.closed:
            timeout = aiohttp.ClientTimeout(total=300, connect=10)
            self._session = aiohttp.ClientSession(timeout=timeout)
        return self._session

    async def health_check(self) -> bool:
        try:
            session = await self._get_session()
            async with session.get(f"{self.base_url}/api/tags", timeout=aiohttp.ClientTimeout(total=5)) as resp:
                return resp.status == 200
        except Exception:
            return False

    async def list_models(self) -> list[dict]:
        """List all locally available Ollama models."""
        try:
            session = await self._get_session()
            async with session.get(f"{self.base_url}/api/tags") as resp:
                if resp.status == 200:
                    data = await resp.json()
                    return data.get("models", [])
                return []
        except Exception as e:
            logger.error(f"Failed to list models: {e}")
            return []

    async def pull_model(self, model_name: str) -> AsyncGenerator[dict, None]:
        """Pull/download a model from Ollama registry."""
        payload = {"name": model_name, "stream": True}
        try:
            session = await self._get_session()
            async with session.post(f"{self.base_url}/api/pull", json=payload) as resp:
                async for line in resp.content:
                    if line.strip():
                        try:
                            data = json.loads(line)
                            yield data
                        except json.JSONDecodeError:
                            continue
        except Exception as e:
            logger.error(f"Failed to pull model {model_name}: {e}")
            yield {"error": str(e)}

    async def delete_model(self, model_name: str) -> bool:
        """Delete a local model."""
        try:
            session = await self._get_session()
            async with session.delete(
                f"{self.base_url}/api/delete",
                json={"name": model_name}
            ) as resp:
                return resp.status == 200
        except Exception as e:
            logger.error(f"Failed to delete model {model_name}: {e}")
            return False

    async def chat_stream(
        self,
        model: str,
        messages: list[dict],
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        top_p: float = 0.9,
        max_tokens: int = 2048,
    ) -> AsyncGenerator[dict, None]:
        """Stream chat completions from Ollama."""
        payload = {
            "model": model,
            "messages": messages,
            "stream": True,
            "options": {
                "temperature": temperature,
                "top_p": top_p,
                "num_predict": max_tokens,
            },
        }
        if system_prompt:
            payload["system"] = system_prompt

        start_time = time.perf_counter()
        first_token_time = None
        token_count = 0

        try:
            session = await self._get_session()
            async with session.post(f"{self.base_url}/api/chat", json=payload) as resp:
                async for line in resp.content:
                    if not line.strip():
                        continue
                    try:
                        data = json.loads(line)
                        
                        if first_token_time is None and data.get("message", {}).get("content"):
                            first_token_time = time.perf_counter() - start_time
                        
                        if data.get("message", {}).get("content"):
                            token_count += 1

                        if data.get("done"):
                            elapsed = time.perf_counter() - start_time
                            data["_metrics"] = {
                                "first_token_latency_ms": round((first_token_time or elapsed) * 1000, 2),
                                "total_time_ms": round(elapsed * 1000, 2),
                                "tokens_generated": data.get("eval_count", token_count),
                                "tokens_per_second": round(
                                    data.get("eval_count", token_count) / max(elapsed, 0.001), 2
                                ),
                                "prompt_tokens": data.get("prompt_eval_count", 0),
                            }
                        
                        yield data
                    except json.JSONDecodeError:
                        continue
        except aiohttp.ClientConnectionError:
            yield {"error": "Cannot connect to Ollama. Run: ollama serve"}
        except Exception as e:
            logger.error(f"Chat stream error: {e}")
            yield {"error": str(e)}

    async def generate_single(
        self,
        model: str,
        prompt: str,
        system_prompt: Optional[str] = None,
        temperature: float = 0.7,
        max_tokens: int = 1024,
    ) -> dict:
        """Generate a complete response (non-streaming) for benchmarking."""
        payload = {
            "model": model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_predict": max_tokens,
            },
        }
        if system_prompt:
            payload["system"] = system_prompt

        start_time = time.perf_counter()
        
        # Capture system metrics before
        cpu_before = psutil.cpu_percent(interval=None)
        mem_before = psutil.virtual_memory().used / (1024 ** 3)  # GB

        try:
            session = await self._get_session()
            async with session.post(f"{self.base_url}/api/generate", json=payload) as resp:
                data = await resp.json()
                elapsed = time.perf_counter() - start_time
                
                cpu_after = psutil.cpu_percent(interval=None)
                mem_after = psutil.virtual_memory().used / (1024 ** 3)

                eval_count = data.get("eval_count", 1)
                eval_duration_ns = data.get("eval_duration", 1)
                prompt_eval_duration_ns = data.get("prompt_eval_duration", 0)
                load_duration_ns = data.get("load_duration", 0)
                total_duration_ns = data.get("total_duration", elapsed * 1e9)

                return {
                    "response": data.get("response", ""),
                    "model": model,
                    "metrics": {
                        "first_token_latency_ms": round(
                            (prompt_eval_duration_ns + load_duration_ns) / 1e6, 2
                        ),
                        "total_time_ms": round(total_duration_ns / 1e6, 2),
                        "tokens_generated": eval_count,
                        "tokens_per_second": round(
                            eval_count / max(eval_duration_ns / 1e9, 0.001), 2
                        ),
                        "prompt_tokens": data.get("prompt_eval_count", 0),
                        "model_load_ms": round(load_duration_ns / 1e6, 2),
                        "ram_used_gb": round(mem_after - mem_before, 3),
                        "cpu_percent": round((cpu_before + cpu_after) / 2, 1),
                        "wall_time_ms": round(elapsed * 1000, 2),
                    },
                    "done": True,
                }
        except aiohttp.ClientConnectionError:
            return {"error": "Cannot connect to Ollama", "model": model, "response": ""}
        except Exception as e:
            logger.error(f"Generate error for {model}: {e}")
            return {"error": str(e), "model": model, "response": ""}

    async def get_model_info(self, model_name: str) -> dict:
        """Get detailed info about a model."""
        try:
            session = await self._get_session()
            async with session.post(
                f"{self.base_url}/api/show",
                json={"name": model_name}
            ) as resp:
                if resp.status == 200:
                    return await resp.json()
                return {}
        except Exception as e:
            logger.error(f"Failed to get model info for {model_name}: {e}")
            return {}

    async def close(self):
        if self._session and not self._session.closed:
            await self._session.close()
