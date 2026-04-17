#!/usr/bin/env python3
"""
LocalSLM CLI Benchmark Runner
Run benchmarks from the command line without starting the full server.

Usage:
    python scripts/benchmark_cli.py --models llama3:8b mistral:7b phi3:mini
    python scripts/benchmark_cli.py --models phi3:mini --categories coding reasoning
    python scripts/benchmark_cli.py --list-models
"""

import argparse
import asyncio
import json
import sys
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))

from services.ollama_service import OllamaService
from services.benchmark_service import BenchmarkService, BENCHMARK_PROMPTS


def print_header(text: str):
    print(f"\n{'='*60}")
    print(f"  {text}")
    print(f"{'='*60}")


def print_table(headers: list, rows: list, widths: list = None):
    if not widths:
        widths = [max(len(str(row[i])) for row in [headers] + rows) for i in range(len(headers))]

    def fmt_row(row):
        return " | ".join(str(cell).ljust(widths[i]) for i, cell in enumerate(row))

    print(fmt_row(headers))
    print("-" * (sum(widths) + 3 * (len(headers) - 1)))
    for row in rows:
        print(fmt_row(row))


async def list_models(ollama: OllamaService):
    models = await ollama.list_models()
    if not models:
        print("No models installed. Run: ollama pull phi3:mini")
        return
    print_header("Installed Models")
    rows = [[m.get("name", "?"), f"{m.get('size', 0) / 1e9:.1f}GB"] for m in models]
    print_table(["Model", "Size"], rows, [40, 10])


async def run_benchmark(
    models: list[str],
    categories: list[str],
    runs: int,
    output_file: str | None,
):
    ollama = OllamaService()
    bench = BenchmarkService(ollama)

    # Verify connectivity
    if not await ollama.health_check():
        print("❌ Ollama not running. Start with: ollama serve")
        sys.exit(1)

    print_header(f"LocalSLM Benchmark — {len(models)} models × {len(categories)} categories")
    print(f"  Models:     {', '.join(models)}")
    print(f"  Categories: {', '.join(categories)}")
    print(f"  Runs/prompt: {runs}")
    print()

    completed = 0
    total = len(models) * len(categories) * runs

    async def on_progress(p):
        nonlocal completed
        pct = p.get("percent", 0)
        model = p.get("current_model", "?").split(":")[0]
        cat = p.get("current_category", "?")
        bar_len = 30
        filled = int(bar_len * pct / 100)
        bar = "█" * filled + "░" * (bar_len - filled)
        print(f"\r  [{bar}] {pct:5.1f}%  {model}/{cat}    ", end="", flush=True)

    print("  Running...\n")
    result = await bench.run_benchmark(
        models=models,
        categories=categories,
        runs_per_prompt=runs,
        on_progress=on_progress,
    )
    print()

    summary = result["summary"]
    rankings = summary.get("_rankings", {})

    # Speed table
    print_header("Speed Results (tokens/second)")
    speed_rows = []
    for m in models:
        s = summary.get(m, {})
        if "error" in s:
            speed_rows.append([m.split(":")[0], "ERROR", "—", "—", "—"])
        else:
            speed_rows.append([
                m.split(":")[0],
                f"{s.get('avg_tokens_per_second', 0):.1f}",
                f"{s.get('avg_first_token_latency_ms', 0):.0f}ms",
                f"{s.get('avg_total_time_ms', 0):.0f}ms",
                f"{s.get('avg_model_load_ms', 0):.0f}ms",
            ])
    print_table(
        ["Model", "Tokens/s", "First Token", "Total Time", "Load Time"],
        speed_rows,
        [20, 12, 14, 14, 12],
    )

    # Quality table
    print_header("Quality Results")
    quality_rows = []
    for m in models:
        s = summary.get(m, {})
        if "error" in s:
            quality_rows.append([m.split(":")[0], "ERROR", "—", "—", "—"])
        else:
            quality_rows.append([
                m.split(":")[0],
                f"{s.get('avg_quality_score', 0)*100:.0f}%",
                f"{s.get('avg_adherence_score', 0)*100:.0f}%",
                f"{s.get('avg_coherence_score', 0)*100:.0f}%",
                f"{s.get('avg_hallucination_risk', 0)*100:.0f}%",
            ])
    print_table(
        ["Model", "Quality", "Adherence", "Coherence", "Hallucination Risk"],
        quality_rows,
        [20, 10, 12, 12, 20],
    )

    # Rankings
    if rankings:
        print_header("Rankings")
        print(f"  🏆 Fastest model:       {rankings.get('fastest', '—')}")
        print(f"  ⭐ Best quality:         {rankings.get('best_quality', '—')}")
        print(f"  ⚖️  Best balanced:        {rankings.get('best_balanced', '—')}")
        print(f"  ⚡ Lowest latency:       {rankings.get('lowest_latency', '—')}")
        print()
        print(f"  Speed ranking:   {' > '.join(rankings.get('speed_ranking', []))}")
        print(f"  Quality ranking: {' > '.join(rankings.get('quality_ranking', []))}")

    print(f"\n  ⏱  Total benchmark time: {result['duration_ms']/1000:.1f}s")

    # Save output
    if output_file:
        out = Path(output_file)
        out.write_text(json.dumps(result, indent=2))
        print(f"\n  💾 Full results saved to: {output_file}")

    print()


def main():
    parser = argparse.ArgumentParser(
        description="LocalSLM CLI Benchmark Runner",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python scripts/benchmark_cli.py --models phi3:mini mistral:7b
  python scripts/benchmark_cli.py --models llama3:8b --categories coding reasoning
  python scripts/benchmark_cli.py --list-models
  python scripts/benchmark_cli.py --models phi3:mini --output results.json
        """,
    )
    parser.add_argument("--models", nargs="+", help="Models to benchmark")
    parser.add_argument(
        "--categories",
        nargs="+",
        choices=list(BENCHMARK_PROMPTS.keys()),
        default=list(BENCHMARK_PROMPTS.keys()),
        help="Task categories to run",
    )
    parser.add_argument("--runs", type=int, default=1, help="Runs per prompt (default: 1)")
    parser.add_argument("--output", type=str, help="Save JSON results to file")
    parser.add_argument("--list-models", action="store_true", help="List installed models")

    args = parser.parse_args()

    async def run():
        ollama = OllamaService()
        if args.list_models:
            await list_models(ollama)
            return
        if not args.models:
            parser.error("--models required (or use --list-models)")
        await run_benchmark(args.models, args.categories, args.runs, args.output)

    asyncio.run(run())


if __name__ == "__main__":
    main()
