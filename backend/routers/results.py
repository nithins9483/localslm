"""Results Router - Retrieve stored benchmark results."""

from fastapi import APIRouter, Request

router = APIRouter()


@router.get("")
async def list_results(request: Request):
    """List all benchmark runs."""
    storage = request.app.state.storage
    return storage.list_benchmarks()


@router.get("/{run_id}")
async def get_result(request: Request, run_id: str):
    """Get detailed benchmark result."""
    storage = request.app.state.storage
    result = storage.get_benchmark(run_id)
    if not result:
        return {"error": "Not found"}
    return result
