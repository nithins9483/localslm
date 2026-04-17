"""
LocalSLM - Production-Ready Local Language Model Platform
FastAPI Backend - Main Application Entry Point
"""

import asyncio
import logging
import sys
from contextlib import asynccontextmanager

import uvicorn
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from routers import chat, models, benchmark, results, system
from services.ollama_service import OllamaService
from services.storage_service import StorageService
from utils.logger import setup_logger

logger = setup_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan handler."""
    logger.info("🚀 LocalSLM Backend starting up...")
    
    # Initialize services
    app.state.ollama = OllamaService()
    app.state.storage = StorageService()
    
    await app.state.storage.initialize()
    
    # Check Ollama availability
    try:
        available = await app.state.ollama.health_check()
        if available:
            logger.info("✅ Ollama service is running")
        else:
            logger.warning("⚠️  Ollama service not reachable - start with: ollama serve")
    except Exception as e:
        logger.warning(f"⚠️  Ollama check failed: {e}")
    
    yield
    
    logger.info("🛑 LocalSLM Backend shutting down...")


app = FastAPI(
    title="LocalSLM API",
    description="Production-ready local language model platform with benchmarking",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
)

# CORS - allow local frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"error": str(exc), "type": type(exc).__name__},
    )


# Include routers
app.include_router(models.router, prefix="/api/models", tags=["Models"])
app.include_router(chat.router, prefix="/api/chat", tags=["Chat"])
app.include_router(benchmark.router, prefix="/api/benchmark", tags=["Benchmark"])
app.include_router(results.router, prefix="/api/results", tags=["Results"])
app.include_router(system.router, prefix="/api/system", tags=["System"])


@app.get("/api/health")
async def health_check(request: Request):
    """Health check endpoint."""
    ollama_ok = await request.app.state.ollama.health_check()
    return {
        "status": "healthy",
        "ollama": "connected" if ollama_ok else "disconnected",
        "version": "1.0.0",
        "offline_capable": True,
    }


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info",
    )
