#!/usr/bin/env bash
# LocalSLM - Start all services
set -e

echo "🚀 Starting LocalSLM..."

# Check Ollama
if ! command -v ollama &>/dev/null; then
  echo "❌ Ollama not found. Install from: https://ollama.com/download"
  exit 1
fi

# Start Ollama in background if not running
if ! curl -sf http://localhost:11434/api/tags &>/dev/null; then
  echo "▶️  Starting Ollama..."
  ollama serve &
  OLLAMA_PID=$!
  sleep 3
  echo "✅ Ollama started (PID $OLLAMA_PID)"
else
  echo "✅ Ollama already running"
fi

# Pull default models if not present
echo ""
echo "📥 Checking default models..."
for MODEL in "phi3:mini" "mistral:7b" "llama3:8b"; do
  if ollama list | grep -q "${MODEL%%:*}"; then
    echo "  ✓ $MODEL already downloaded"
  else
    read -p "  Download $MODEL? (~2-5GB) [y/N] " yn
    if [[ "$yn" =~ ^[Yy]$ ]]; then
      ollama pull "$MODEL"
    fi
  fi
done

# Start Backend
echo ""
echo "▶️  Starting FastAPI backend..."
cd backend

if [ ! -d ".venv" ]; then
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt -q
fi

.venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000 --reload &
BACKEND_PID=$!
echo "✅ Backend started at http://localhost:8000 (PID $BACKEND_PID)"
cd ..

# Start Frontend
echo ""
echo "▶️  Starting React frontend..."
cd frontend

if [ ! -d "node_modules" ]; then
  npm install --silent
fi

npm run dev &
FRONTEND_PID=$!
echo "✅ Frontend started at http://localhost:3000 (PID $FRONTEND_PID)"
cd ..

echo ""
echo "╔══════════════════════════════════════════╗"
echo "║       LocalSLM is ready! 🎉               ║"
echo "║                                          ║"
echo "║  Open: http://localhost:3000             ║"
echo "║  API:  http://localhost:8000/api/docs    ║"
echo "║  Ollama: http://localhost:11434          ║"
echo "║                                          ║"
echo "║  Press Ctrl+C to stop all services      ║"
echo "╚══════════════════════════════════════════╝"
echo ""

# Cleanup on exit
trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo 'Stopped.'" EXIT INT TERM
wait
