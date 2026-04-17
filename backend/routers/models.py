"""Models Router - Model management endpoints."""

import asyncio
import json
from typing import Optional

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

router = APIRouter()

RECOMMENDED_MODELS = [
    {
        "name": "llama3:8b",
        "display_name": "Llama 3 8B",
        "size_gb": 4.7,
        "description": "Meta's flagship open model. Excellent reasoning, coding, and instruction following.",
        "tags": ["balanced", "coding", "reasoning"],
        "quantization": "Q4_0",
        "params": "8B",
    },
    {
        "name": "mistral:7b",
        "display_name": "Mistral 7B",
        "size_gb": 4.1,
        "description": "Fast, efficient European model. Great for structured tasks and RAG.",
        "tags": ["fast", "efficient", "rag"],
        "quantization": "Q4_0",
        "params": "7B",
    },
    {
        "name": "phi3:mini",
        "display_name": "Phi-3 Mini",
        "size_gb": 2.3,
        "description": "Microsoft's tiny but capable model. Ideal for CPU-only and low-RAM devices.",
        "tags": ["tiny", "cpu", "laptop"],
        "quantization": "Q4_0",
        "params": "3.8B",
    },
    {
        "name": "gemma2:2b",
        "display_name": "Gemma 2 2B",
        "size_gb": 1.6,
        "description": "Google's smallest capable model. Ultra-fast on any hardware.",
        "tags": ["tiny", "fast", "google"],
        "quantization": "Q4_0",
        "params": "2B",
    },
    {
        "name": "llama3:70b",
        "display_name": "Llama 3 70B",
        "size_gb": 40.0,
        "description": "Full-size Llama 3. Requires high-end GPU. Near GPT-4 quality.",
        "tags": ["large", "high-quality", "gpu"],
        "quantization": "Q4_0",
        "params": "70B",
    },
    {
        "name": "codellama:7b",
        "display_name": "Code Llama 7B",
        "size_gb": 3.8,
        "description": "Specialized for code generation, debugging, and explanation.",
        "tags": ["coding", "specialized"],
        "quantization": "Q4_0",
        "params": "7B",
    },
]


@router.get("")
async def list_models(request: Request):
    """List all locally available models."""
    ollama = request.app.state.ollama
    local_models = await ollama.list_models()
    local_names = {m.get("name", "") for m in local_models}

    # Enrich recommended with local availability
    enriched = []
    for rec in RECOMMENDED_MODELS:
        is_local = rec["name"] in local_names or any(
            lm.get("name", "").startswith(rec["name"].split(":")[0])
            for lm in local_models
        )
        enriched.append({**rec, "installed": is_local})

    # Add any locally installed models not in recommended list
    for lm in local_models:
        name = lm.get("name", "")
        if not any(r["name"] == name for r in RECOMMENDED_MODELS):
            enriched.append({
                "name": name,
                "display_name": name,
                "size_gb": round(lm.get("size", 0) / (1024 ** 3), 1),
                "description": "Locally installed model",
                "tags": ["local"],
                "quantization": "unknown",
                "params": "unknown",
                "installed": True,
            })

    return {"models": enriched, "installed_count": len(local_models)}


@router.get("/installed")
async def list_installed(request: Request):
    """List only installed models."""
    ollama = request.app.state.ollama
    return await ollama.list_models()


@router.post("/pull")
async def pull_model(request: Request, body: dict):
    """Download a model with streaming progress."""
    model_name = body.get("name", "")
    if not model_name:
        return {"error": "Model name required"}

    ollama = request.app.state.ollama

    async def progress_stream():
        async for chunk in ollama.pull_model(model_name):
            yield f"data: {json.dumps(chunk)}\n\n"
        yield f"data: {json.dumps({'status': 'complete', 'model': model_name})}\n\n"

    return StreamingResponse(
        progress_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache"},
    )


@router.delete("/{model_name}")
async def delete_model(request: Request, model_name: str):
    """Delete a local model."""
    ollama = request.app.state.ollama
    success = await ollama.delete_model(model_name)
    return {"deleted": success, "model": model_name}


@router.get("/{model_name}/info")
async def get_model_info(request: Request, model_name: str):
    """Get detailed model information."""
    ollama = request.app.state.ollama
    info = await ollama.get_model_info(model_name)
    return info


@router.get("/recommended")
async def get_recommended():
    """Get list of recommended models."""
    return {"models": RECOMMENDED_MODELS}
