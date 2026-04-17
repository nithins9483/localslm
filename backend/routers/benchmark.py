"""Benchmark Router - Trigger and monitor benchmark runs."""

import asyncio
import json
from typing import Optional

from fastapi import APIRouter, Request, BackgroundTasks
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from services.benchmark_service import BenchmarkService, BENCHMARK_PROMPTS

router = APIRouter()

# In-memory progress tracker
_progress: dict = {}


class BenchmarkRequest(BaseModel):
    models: list[str]
    categories: Optional[list[str]] = None
    runs_per_prompt: int = 1
    name: str = "Benchmark Run"


@router.get("/prompts")
async def get_prompts():
    """Return the benchmark prompt sets."""
    return {
        cat: [{"id": p["id"], "prompt": p["prompt"]} for p in prompts]
        for cat, prompts in BENCHMARK_PROMPTS.items()
    }


@router.post("/run")
async def run_benchmark(request: Request, body: BenchmarkRequest):
    """Run a full benchmark with streaming progress via SSE."""
    ollama = request.app.state.ollama
    storage = request.app.state.storage
    bench_service = BenchmarkService(ollama)

    run_id = f"run_{int(asyncio.get_event_loop().time() * 1000)}"
    _progress[run_id] = {"status": "starting", "percent": 0}

    async def stream():
        yield f"data: {json.dumps({'type': 'start', 'run_id': run_id})}\n\n"

        async def on_progress(p):
            _progress[run_id] = p
            yield_data = {
                "type": "progress",
                "run_id": run_id,
                **p,
            }
            # We use a queue to communicate back to the stream
            progress_queue.put_nowait(yield_data)

        progress_queue = asyncio.Queue()

        async def run_with_progress():
            result = await bench_service.run_benchmark(
                models=body.models,
                categories=body.categories,
                runs_per_prompt=body.runs_per_prompt,
                on_progress=on_progress,
            )
            progress_queue.put_nowait({"type": "complete", "result": result})

        task = asyncio.create_task(run_with_progress())

        while True:
            try:
                item = await asyncio.wait_for(progress_queue.get(), timeout=120.0)
                if item.get("type") == "complete":
                    result = item["result"]
                    # Save to storage
                    saved_id = storage.save_benchmark(
                        name=body.name,
                        models=body.models,
                        prompts=body.categories or list(BENCHMARK_PROMPTS.keys()),
                        results=result["results"],
                        summary=result["summary"],
                        duration_ms=result["duration_ms"],
                    )
                    yield f"data: {json.dumps({'type': 'done', 'run_id': saved_id, 'summary': result['summary'], 'duration_ms': result['duration_ms']})}\n\n"
                    break
                else:
                    yield f"data: {json.dumps(item)}\n\n"
            except asyncio.TimeoutError:
                yield f"data: {json.dumps({'type': 'heartbeat'})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"
                break

        _progress.pop(run_id, None)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/categories")
async def get_categories():
    """Return available benchmark categories."""
    return {"categories": list(BENCHMARK_PROMPTS.keys())}
