"""System Router - Hardware metrics and system status."""

import platform
import shutil

import psutil
from fastapi import APIRouter, Request

router = APIRouter()


@router.get("/stats")
async def get_system_stats(request: Request):
    """Real-time system resource usage."""
    cpu_freq = psutil.cpu_freq()
    mem = psutil.virtual_memory()
    disk = shutil.disk_usage(str(__import__("pathlib").Path.home()))

    # Try to get GPU info (optional)
    gpu_info = []
    try:
        import subprocess
        result = subprocess.run(
            ["nvidia-smi", "--query-gpu=name,memory.total,memory.used,utilization.gpu",
             "--format=csv,noheader,nounits"],
            capture_output=True, text=True, timeout=3
        )
        if result.returncode == 0:
            for line in result.stdout.strip().split("\n"):
                parts = [p.strip() for p in line.split(",")]
                if len(parts) >= 4:
                    gpu_info.append({
                        "name": parts[0],
                        "vram_total_mb": int(parts[1]),
                        "vram_used_mb": int(parts[2]),
                        "utilization_pct": int(parts[3]),
                    })
    except Exception:
        pass

    # Ollama check
    ollama = request.app.state.ollama
    ollama_ok = await ollama.health_check()

    return {
        "cpu": {
            "cores_physical": psutil.cpu_count(logical=False),
            "cores_logical": psutil.cpu_count(logical=True),
            "percent": psutil.cpu_percent(interval=0.5),
            "freq_mhz": round(cpu_freq.current, 0) if cpu_freq else None,
            "per_core": psutil.cpu_percent(percpu=True, interval=0.1),
        },
        "memory": {
            "total_gb": round(mem.total / (1024 ** 3), 2),
            "used_gb": round(mem.used / (1024 ** 3), 2),
            "available_gb": round(mem.available / (1024 ** 3), 2),
            "percent": mem.percent,
        },
        "disk": {
            "total_gb": round(disk.total / (1024 ** 3), 1),
            "used_gb": round(disk.used / (1024 ** 3), 1),
            "free_gb": round(disk.free / (1024 ** 3), 1),
        },
        "gpu": gpu_info,
        "platform": {
            "os": platform.system(),
            "version": platform.version(),
            "machine": platform.machine(),
            "processor": platform.processor(),
        },
        "ollama": {
            "connected": ollama_ok,
            "url": ollama.base_url,
        },
    }


@router.get("/info")
async def get_system_info():
    """Static system information."""
    mem = psutil.virtual_memory()
    return {
        "platform": platform.system(),
        "cpu": platform.processor(),
        "ram_gb": round(mem.total / (1024 ** 3), 1),
        "python": platform.python_version(),
        "arch": platform.machine(),
    }


@router.get("/storage")
async def get_storage_stats(request: Request):
    """Storage statistics."""
    storage = request.app.state.storage
    return storage.get_stats()
