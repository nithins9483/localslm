<div align="center">

# 🤖 LocalSLM

### Production-Ready Local AI Platform

**Run · Benchmark · Compare · Chat — 100% On Your Hardware**

[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white)](https://python.org)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![Ollama](https://img.shields.io/badge/Ollama-powered-000000?style=flat-square)](https://ollama.com)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white)](https://docker.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

<br/>

> Run, manage, chat with, and systematically benchmark local language models entirely on your own hardware. Zero cloud dependency. Complete data privacy. Built for engineers, privacy-conscious professionals, and teams evaluating local vs cloud AI tradeoffs.

<br/>

[Architecture](#-architecture) · [Features](#-features) · [Quick Start](#-quick-start) · [Benchmarking](#-benchmarking-guide) · [Model Guide](#-model-recommendations) · [API Reference](#-api-reference) · [Privacy](#-privacy--data-storage) · [Docker](#-docker-setup)

</div>

---

## 🏗 Architecture

```
┌──────────────────────────────────────────────────────────┐
│              Browser UI (React + Vite)                    │
│                                                          │
│   Chat  │  Models  │  Benchmark  │  Results  │  System  │
└────────────────────────┬─────────────────────────────────┘
                         │ HTTP / SSE (streaming)
┌────────────────────────▼─────────────────────────────────┐
│           FastAPI Backend  (Python 3.11)                  │
│                                                          │
│   /api/chat      → OllamaService (SSE token stream)      │
│   /api/models    → OllamaService (pull / delete)         │
│   /api/benchmark → BenchmarkService (metrics + scoring)  │
│   /api/results   → StorageService (SQLite history)       │
│   /api/system    → psutil + nvidia-smi                   │
└────────────────────────┬─────────────────────────────────┘
                         │ REST API (aiohttp)
┌────────────────────────▼─────────────────────────────────┐
│     Ollama   (local inference engine on :11434)           │
│                                                          │
│   llama3:8b  ·  mistral:7b  ·  phi3:mini  ·  gemma2:2b  │
│   codellama:7b  ·  llama3:70b  ·  any Ollama model       │
└────────────────────────┬─────────────────────────────────┘
                         │
┌────────────────────────▼─────────────────────────────────┐
│        Your Hardware  (CPU / GPU / Apple Silicon)         │
│                                                          │
│   Model weights stored in  ~/.ollama                     │
│   Conversation DB stored in  ~/.localslm/localslm.db     │
└──────────────────────────────────────────────────────────┘
```

**Chat data flow:**
```
User prompt → React → POST /api/chat/stream
  → OllamaService → Ollama /api/chat
  → SSE tokens stream back → React renders live
  → SQLite stores conversation history
```

**Benchmark data flow:**
```
Config → POST /api/benchmark/run
  → BenchmarkService loops models × prompts × runs
  → OllamaService.generate_single() per task
  → metrics collected (latency, tokens/s, CPU, RAM)
  → quality scored (adherence · coherence · hallucination risk)
  → SSE progress events → React live progress bar
  → results saved to SQLite
```

---

## ✨ Features

### 💬 Chat Interface
- Real-time token streaming via **Server-Sent Events**
- Conversation history persisted locally in SQLite
- Per-message metrics: tokens/s, first-token latency, total time
- System prompt editor, temperature / top-p / max-token controls
- Export conversations as JSON
- Switch models mid-session

### 🗂 Model Manager
- Curated library of **6 recommended models** with size, tags, and hardware notes
- Download models with **live progress bar** (SSE stream)
- Delete installed models to free disk space
- Any locally installed Ollama model auto-detected

### 📊 Benchmark Suite
- Select any combination of installed models
- **6 task categories**: summarization · coding · reasoning · classification · writing · instruction-following
- Streaming progress via SSE — watch each task complete in real-time
- Configurable **runs per prompt** for statistical reliability (temperature locked at 0.1 for reproducibility)
- Metrics per run:
  - First token latency (ms)
  - Tokens / second
  - Total response time (ms)
  - Model load time (ms)
  - CPU usage %
  - RAM delta (MB)

### 📈 Results Dashboard
- All benchmark runs saved permanently
- Side-by-side model comparison tables
- Speed · latency · quality bar charts via Recharts
- Auto-generated rankings: **Fastest · Best Quality · Lowest Latency · Best Balanced**

### 🖥 System Monitor
- Real-time CPU, RAM, and disk usage via `psutil`
- **NVIDIA GPU**: VRAM total/used + utilisation % via `nvidia-smi`
- **Apple Silicon**: Metal GPU used automatically (Ollama native)
- Ollama connection status indicator
- Local storage statistics (conversations, messages, benchmark runs)

### ⌨️ CLI Benchmark Tool
- `scripts/benchmark_cli.py` — run benchmarks without starting the full server
- Pretty-printed comparison tables in terminal
- JSON output for CI/scripting pipelines

---

## 🚀 Quick Start

### Prerequisites

| Requirement | Version | Notes |
|---|---|---|
| [Ollama](https://ollama.com/download) | Latest | Core inference engine — install first |
| Python | 3.11+ | Backend |
| Node.js | 18+ | Frontend |
| RAM | 8 GB min | 16 GB+ recommended for 7–8B models |
| Disk | 10 GB+ free | ~2–5 GB per model |

**GPU (optional but recommended):**
- NVIDIA: CUDA 11.8+
- Apple Silicon: Metal (automatic — no setup)
- AMD: ROCm 5.6+

### 1 — Install Ollama

```bash
# macOS / Linux
curl -fsSL https://ollama.com/install.sh | sh

# Windows — download installer from https://ollama.com/download
```

### 2 — Clone & start (one command)

```bash
git clone https://github.com/nithins9483/localslm.git
cd localslm
chmod +x start.sh && ./start.sh
```

`start.sh` will:
1. Check Ollama is running (starts it if not)
2. Offer to download default models (`phi3:mini`, `mistral:7b`, `llama3:8b`)
3. Create a Python virtual environment and install dependencies
4. Install Node.js dependencies
5. Launch backend on **:8000** and frontend on **:3000**

Open **http://localhost:3000** → start chatting.

### 3 — Manual setup (alternative)

```bash
# Terminal 1: start Ollama
ollama serve

# Terminal 2: backend
cd backend
python3 -m venv .venv
source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000

# Terminal 3: frontend
cd frontend
npm install
npm run dev
```

| Service | URL |
|---|---|
| **Frontend** | http://localhost:3000 |
| **API Base** | http://localhost:8000/api |
| **Swagger UI** | http://localhost:8000/api/docs |
| **Ollama** | http://localhost:11434 |

---

## 🐳 Docker Setup

Run the full stack — Ollama, backend, and frontend — with a single command:

```bash
cd docker
docker compose up -d
```

Then pull models inside the container:

```bash
docker exec -it localslm-ollama ollama pull phi3:mini
docker exec -it localslm-ollama ollama pull mistral:7b
docker exec -it localslm-ollama ollama pull llama3:8b
```

**NVIDIA GPU passthrough** — uncomment in `docker/docker-compose.yml`:

```yaml
deploy:
  resources:
    reservations:
      devices:
        - driver: nvidia
          count: 1
          capabilities: [gpu]
```

**Services:**

| Container | Port | Purpose |
|---|---|---|
| `localslm-ollama` | 11434 | Ollama inference engine |
| `localslm-backend` | 8000 | FastAPI API server |
| `localslm-frontend` | 3000 | React UI (nginx) |

**Volumes:**
- `ollama_data` → `~/.ollama` — model weights (survives container restarts)
- `localslm_data` → `~/.localslm` — SQLite DB and logs

---

## 📁 Project Structure

```
localslm/
│
├── backend/
│   ├── main.py                      # FastAPI app, lifespan, CORS, router registration
│   ├── requirements.txt
│   ├── Dockerfile
│   │
│   ├── routers/
│   │   ├── chat.py                  # Chat stream (SSE), conversation CRUD, export
│   │   ├── models.py                # List, pull (SSE), delete, model info
│   │   ├── benchmark.py             # Run benchmark (SSE), categories, prompts
│   │   ├── results.py               # List and retrieve saved benchmark runs
│   │   └── system.py                # CPU/RAM/disk/GPU stats, storage stats
│   │
│   ├── services/
│   │   ├── ollama_service.py        # aiohttp Ollama REST client — streaming &
│   │   │                            # non-streaming, pull, delete, model info,
│   │   │                            # first-token latency tracking, metrics
│   │   ├── benchmark_service.py     # 6-category prompt sets, quality scoring
│   │   │                            # (adherence · length · coherence · hallucination),
│   │   │                            # summary + 4-axis ranking engine
│   │   └── storage_service.py       # SQLite: conversations, messages, benchmark
│   │                                # runs, settings — WAL mode, FK constraints
│   └── utils/
│       └── logger.py                # Structured logger setup
│
├── frontend/
│   ├── index.html
│   ├── nginx.conf                   # SPA routing for Docker frontend
│   ├── vite.config.js               # Proxy /api → :8000
│   ├── package.json
│   └── src/
│       ├── App.jsx                  # React Router routes
│       ├── main.jsx                 # Entry point
│       ├── index.css                # Global dark design system
│       ├── store/
│       │   └── useStore.js          # Zustand global state
│       ├── utils/
│       │   └── api.js               # Fetch + SSE helpers
│       ├── components/shared/
│       │   └── Layout.jsx           # Sidebar nav + Outlet wrapper
│       └── pages/
│           ├── ChatPage.jsx         # Chat UI with SSE stream
│           ├── ModelsPage.jsx       # Model library + download
│           ├── BenchmarkPage.jsx    # Benchmark runner + live progress
│           ├── ResultsPage.jsx      # Results history + charts
│           └── SystemPage.jsx       # Hardware monitor
│
├── scripts/
│   ├── benchmark_cli.py             # CLI benchmark runner (headless)
│   └── test_storage.py              # Storage service sanity tests
│
├── docker/
│   └── docker-compose.yml           # 3-service stack: ollama · backend · frontend
│
└── start.sh                         # One-command launcher (macOS/Linux)
```

---

## 📊 Benchmarking Guide

### Running Your First Benchmark

1. Install at least 2 models from the **Models** page
2. Navigate to **Benchmark**
3. Select models and task categories
4. Set **Runs/Prompt** to `2` for reliable averages
5. Click **Run Benchmark** — watch live progress
6. View results in the live dashboard and **Results** history

### Task Categories

| Category | Prompt Task | What It Measures |
|---|---|---|
| `summarization` | Condense a paragraph in 3 sentences | Conciseness, accuracy |
| `coding` | Write a typed Python function with docstring | Syntactic correctness, completeness |
| `reasoning` | Logical deduction (syllogism) | Chain-of-thought quality |
| `classification` | Sentiment analysis with explanation | Label accuracy |
| `writing` | Professional email with specific constraints | Format, tone, instruction adherence |
| `instruction_following` | Numbered list with exact count + word limits | Precision, structure compliance |

### Quality Scoring Formula

Each response is scored using a weighted heuristic rubric:

```
quality = adherence × 0.35
        + length_score × 0.20
        + coherence × 0.25
        + (1 − hallucination_risk) × 0.20
```

| Component | Measures |
|---|---|
| **Adherence** | Fraction of expected keywords present in response |
| **Length score** | Penalises responses < 10 words or > 1500 words |
| **Coherence** | Sentence density relative to word count |
| **Hallucination risk** | Detects deflection patterns: "as an AI…", "I cannot actually…" |

> **Note:** For production evaluation, replace heuristic scoring with an LLM-as-judge approach using a local model (e.g. `llama3:8b` judging `phi3:mini` responses).

### Auto-Rankings

After each benchmark run, four automatic rankings are computed:

| Rank | Metric | Formula |
|---|---|---|
| 🚀 **Fastest** | `avg_tokens_per_second` | Higher is better |
| 🏆 **Best Quality** | `avg_quality_score` | Higher is better |
| ⚡ **Lowest Latency** | `avg_first_token_latency_ms` | Lower is better |
| ⚖️ **Best Balanced** | `speed × quality` | Geometric mean |

### CLI Benchmark (headless)

Run benchmarks without starting the full server — useful for CI, scripting, or air-gapped machines:

```bash
cd backend && source .venv/bin/activate

# Benchmark 3 models across all categories
python ../scripts/benchmark_cli.py \
  --models llama3:8b mistral:7b phi3:mini

# Only coding and reasoning categories, 2 runs each
python ../scripts/benchmark_cli.py \
  --models phi3:mini gemma2:2b \
  --categories coding reasoning \
  --runs 2

# List installed models
python ../scripts/benchmark_cli.py --list-models

# Save results to JSON
python ../scripts/benchmark_cli.py \
  --models llama3:8b mistral:7b \
  --output results/my_benchmark.json
```

---

## 🗂 Model Recommendations

### By Hardware

| Hardware | Recommended | Size | Why |
|---|---|---|---|
| Laptop, 8 GB RAM, no GPU | `phi3:mini` | 2.3 GB | Fits in memory, fast on CPU |
| Laptop, 8 GB RAM, no GPU | `gemma2:2b` | 1.6 GB | Ultra-fast, smallest capable model |
| Desktop, 16 GB RAM, no GPU | `mistral:7b` | 4.1 GB | Great balance, CPU-feasible |
| Any machine, 8 GB VRAM | `llama3:8b` | 4.7 GB | Best quality at this tier |
| High-end GPU, 24 GB+ VRAM | `llama3:70b` | 40 GB | Near frontier model quality |
| Coding tasks | `codellama:7b` | 3.8 GB | Domain-specialised |

### Quantization Guide

| Format | Size vs Full | Quality Loss | Use When |
|---|---|---|---|
| `Q4_0` | ~70% smaller | Minimal | Default — best tradeoff |
| `Q4_K_M` | ~65% smaller | Very low | Slightly better quality |
| `Q8_0` | ~50% smaller | Negligible | High quality, more RAM |
| `F16` | 0% (full) | None | Max quality, large GPU only |

### Speed vs Quality Tradeoff

```
Tokens/sec (higher = faster)
50 │ gemma2:2b   ████████████████████
35 │ phi3:mini   ████████████████
20 │ mistral:7b  ████████████
 8 │ llama3:8b   █████████
   └─────────────────────────────────→

Quality Score (0–1.0, higher = better)
.85│ llama3:8b   ████████████████████
.78│ mistral:7b  ██████████████████
.65│ phi3:mini   █████████████████
.55│ gemma2:2b   █████████████
   └─────────────────────────────────→
```

### Cloud vs Local Cost Analysis

*(1 million tokens/day — moderate enterprise usage)*

| Provider | Cost/1M tokens | Annual Cost |
|---|---|---|
| GPT-4o | $5.00 | $1,825 |
| Claude 3.5 Sonnet | $3.00 | $1,095 |
| GPT-3.5-turbo | $0.50 | $182 |
| **LocalSLM (8B model)** | **$0** | **$0** |

*Local hardware cost amortised: ~$0.001/hr on existing hardware.*

**Local also wins on P99 latency** — cloud APIs have variable tail latency from queue spikes. Local inference: first token in 50–800 ms depending on hardware. No network overhead.

---

## 📡 API Reference

All endpoints at `http://localhost:8000/api`. Interactive docs at `/api/docs`.

### Health

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Ollama connectivity + version |

### Models

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/models` | Recommended + installed models merged |
| `GET` | `/api/models/installed` | Only locally installed models |
| `GET` | `/api/models/recommended` | Curated model catalogue |
| `POST` | `/api/models/pull` | Download a model — returns SSE progress stream |
| `DELETE` | `/api/models/{name}` | Delete an installed model |
| `GET` | `/api/models/{name}/info` | Detailed model metadata |

### Chat

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/chat/stream` | SSE chat completion stream |
| `POST` | `/api/chat/conversations` | Create a new conversation |
| `GET` | `/api/chat/conversations` | List all conversations |
| `GET` | `/api/chat/conversations/{id}` | Get conversation + messages |
| `DELETE` | `/api/chat/conversations/{id}` | Delete conversation |
| `GET` | `/api/chat/conversations/{id}/export` | Export as JSON |

**Chat stream body:**
```json
{
  "model": "llama3:8b",
  "messages": [{ "role": "user", "content": "Explain transformers in 3 sentences." }],
  "system_prompt": "You are a concise ML engineer.",
  "temperature": 0.7,
  "top_p": 0.9,
  "max_tokens": 2048,
  "conversation_id": "optional-uuid",
  "save": true
}
```

**SSE event types:**
```
data: {"type": "token", "content": "Trans"}
data: {"type": "token", "content": "formers"}
data: {"type": "done", "metrics": {"tokens_per_second": 24.3, "first_token_latency_ms": 312, ...}}
```

### Benchmark

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/benchmark/run` | Run benchmark — returns SSE progress stream |
| `GET` | `/api/benchmark/categories` | Available task categories |
| `GET` | `/api/benchmark/prompts` | Full prompt set per category |

**Benchmark body:**
```json
{
  "models": ["llama3:8b", "mistral:7b", "phi3:mini"],
  "categories": ["coding", "reasoning"],
  "runs_per_prompt": 2,
  "name": "April Q2 Eval"
}
```

**SSE event types:**
```
data: {"type": "start", "run_id": "run_1234567"}
data: {"type": "progress", "percent": 33.3, "current_model": "mistral:7b", "current_category": "coding"}
data: {"type": "done", "run_id": "uuid", "summary": {...}, "duration_ms": 45230}
```

### Results

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/results` | List all benchmark runs (last 20) |
| `GET` | `/api/results/{id}` | Full run details with per-prompt results |

### System

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/system/stats` | Live CPU/RAM/disk/GPU metrics |
| `GET` | `/api/system/info` | Static platform info |
| `GET` | `/api/system/storage` | DB statistics (conversation/message/run counts) |

---

## 🗄 Database Schema

All data stored locally at `~/.localslm/localslm.db` (SQLite, WAL mode).

### `conversations`
| Field | Type | Notes |
|---|---|---|
| `id` | TEXT PK | UUID |
| `title` | TEXT | Conversation title |
| `model` | TEXT | Active model name |
| `system_prompt` | TEXT | Per-conversation system prompt |
| `created_at` | TEXT | ISO 8601 UTC |
| `updated_at` | TEXT | Updated on each message add |
| `metadata` | TEXT | JSON store for future extensions |

### `messages`
| Field | Type | Notes |
|---|---|---|
| `id` | TEXT PK | UUID |
| `conversation_id` | FK | Cascade delete |
| `role` | TEXT | `user` · `assistant` · `system` |
| `content` | TEXT | Full message text |
| `metrics` | TEXT | JSON: tokens/s, latency, etc. (assistant only) |
| `created_at` | TEXT | ISO 8601 UTC |

### `benchmark_runs`
| Field | Type | Notes |
|---|---|---|
| `id` | TEXT PK | UUID |
| `name` | TEXT | Human label for the run |
| `models` | TEXT | JSON array of model names |
| `prompts` | TEXT | JSON array of categories |
| `results` | TEXT | Full nested JSON results |
| `summary` | TEXT | Per-model aggregate stats + rankings JSON |
| `duration_ms` | INTEGER | Wall-clock time |
| `created_at` | TEXT | ISO 8601 UTC |

---

## 🔒 Privacy & Data Storage

### What stays on your machine

- ✅ All prompts and model responses
- ✅ Full conversation history
- ✅ Benchmark results and metrics
- ✅ System resource readings
- ✅ Model weights (`~/.ollama`)

### Network activity

The **only** outbound network calls are:
1. **Initial model download** from `registry.ollama.ai` — one-time per model
2. **Google Fonts** CDN — CSS font load (can be removed for air-gapped use)

### Air-gapped deployment

```bash
# On internet-connected machine:
ollama pull phi3:mini && ollama pull mistral:7b

# Copy model weights to air-gapped machine:
rsync -av ~/.ollama user@airgapped-host:~/.ollama

# On air-gapped machine — remove Google Fonts import:
sed -i "/@import url.*fonts.googleapis/d" frontend/src/index.css

# Then start normally — everything works offline
./start.sh
```

---

## ⚙️ Performance Optimization

### CPU-only machines

```bash
# Smallest, fastest models on CPU
ollama pull gemma2:2b    # 15–40 tokens/s on modern CPU
ollama pull phi3:mini    # 10–25 tokens/s

# Set thread count (default = all logical cores)
OLLAMA_NUM_THREAD=8 ollama serve
```

### NVIDIA GPU

```bash
# Verify GPU is detected
ollama run llama3:8b "hello" 2>&1 | grep -i gpu

# Keep model loaded between requests
OLLAMA_KEEP_ALIVE=5m ollama serve
```

### Apple Silicon (M1/M2/M3/M4)

No configuration needed — Ollama uses Metal automatically. All layers run on the unified memory GPU. `llama3:8b` typically achieves 20–40 tokens/s on M-series chips.

### Expected speeds (tokens/s on CPU)

| Model | CPU (modern 8-core) | GPU (RTX 3090) | Apple M2 |
|---|---|---|---|
| `gemma2:2b` | 15–40 | 60–100 | 35–60 |
| `phi3:mini` | 10–25 | 50–80 | 25–45 |
| `mistral:7b` | 3–8 | 30–50 | 15–30 |
| `llama3:8b` | 2–6 | 25–45 | 18–35 |

---

## 🔧 Troubleshooting

**Ollama not connecting:**
```bash
curl http://localhost:11434/api/tags   # test if running
ollama serve                            # start manually
```

**Model download fails:**
```bash
df -h ~/.ollama   # check disk space
ollama pull mistral:7b   # retry
```

**Frontend 404s on API calls:**
Vite proxies `/api` to port 8000 in dev mode. Confirm the backend is running on `:8000` and `vite.config.js` proxy is set.

**Out of memory during benchmark:**
- Use `phi3:mini` or `gemma2:2b`
- Set `runs_per_prompt = 1`
- Benchmark one model at a time

**GPU not detected in Docker:**
Uncomment the `deploy.resources` section in `docker/docker-compose.yml` and ensure `nvidia-container-toolkit` is installed on the host.

---

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the repository
2. Create your feature branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m 'feat: add your feature'`
4. Push to the branch: `git push origin feature/your-feature`
5. Open a Pull Request

**Ideas for contributions:**
- Add more benchmark prompt categories (math, multilingual, tool-use)
- LLM-as-judge quality scoring using a local model
- Windows `start.bat` launcher
- Electron wrapper for desktop app distribution
- Export benchmark results as CSV or PDF report
- RAG document chat using Ollama embeddings

Please follow [Conventional Commits](https://www.conventionalcommits.org/).

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).

---

<div align="center">
  Built with ❤️ for engineers who believe compute should stay on-prem<br/>
  by <a href="https://github.com/nithins9483">nithins9483</a>
</div>
