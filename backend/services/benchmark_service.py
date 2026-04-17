"""
Benchmark Service - Runs systematic performance and quality comparisons
across multiple local models using identical prompt sets.
"""

import asyncio
import json
import re
import time
from typing import Optional

import psutil

from services.ollama_service import OllamaService
from utils.logger import setup_logger

logger = setup_logger(__name__)


BENCHMARK_PROMPTS = {
    "summarization": [
        {
            "id": "sum_1",
            "prompt": "Summarize the following in 3 sentences: The Industrial Revolution, beginning in Britain in the late 18th century, transformed manufacturing from hand production to machine-based processes. This shift led to urbanization, new social classes, and fundamentally changed how goods were produced and consumed globally.",
            "expected_elements": ["industrial revolution", "manufacturing", "machine", "britain"],
        }
    ],
    "coding": [
        {
            "id": "code_1",
            "prompt": "Write a Python function that finds the two numbers in a list that add up to a target sum. Include type hints and docstring.",
            "expected_elements": ["def ", "return", "for", "int"],
        }
    ],
    "reasoning": [
        {
            "id": "reason_1",
            "prompt": "If all roses are flowers, and some flowers fade quickly, can we conclude that some roses fade quickly? Explain your reasoning step by step.",
            "expected_elements": ["cannot", "some", "not necessarily", "all"],
        }
    ],
    "classification": [
        {
            "id": "class_1",
            "prompt": "Classify the following text as Positive, Negative, or Neutral sentiment, and explain why: 'The product arrived on time but the packaging was damaged. The item itself works fine though.'",
            "expected_elements": ["neutral", "mixed", "positive", "negative"],
        }
    ],
    "writing": [
        {
            "id": "write_1",
            "prompt": "Write a professional email declining a meeting request while suggesting an alternative time next week.",
            "expected_elements": ["dear", "unfortunately", "alternative", "thank"],
        }
    ],
    "instruction_following": [
        {
            "id": "instr_1",
            "prompt": "List exactly 5 benefits of drinking water. Number each benefit. Keep each point under 15 words.",
            "expected_elements": ["1.", "2.", "3.", "4.", "5."],
        }
    ],
}


def score_response(response: str, expected_elements: list[str], prompt_category: str) -> dict:
    """Heuristic quality scoring for model responses."""
    response_lower = response.lower()
    
    # Adherence score: how many expected elements appear
    found = sum(1 for el in expected_elements if el.lower() in response_lower)
    adherence = round(found / max(len(expected_elements), 1), 2)
    
    # Length coherence
    word_count = len(response.split())
    length_score = 1.0
    if word_count < 10:
        length_score = 0.3
    elif word_count < 30:
        length_score = 0.7
    elif word_count > 1500:
        length_score = 0.7
    
    # Structure score
    has_structure = any([
        "\n" in response,
        "1." in response or "- " in response,
        len(response.split(".")) > 2,
    ])
    
    # Hallucination proxy: detect obvious nonsense patterns
    hallucination_risk = 0.1
    nonsense_patterns = ["i am an ai and", "as an ai language model", "i cannot actually"]
    if any(p in response_lower for p in nonsense_patterns):
        hallucination_risk += 0.3
    
    # Coherence: sentence count vs word count ratio
    sentences = [s.strip() for s in re.split(r'[.!?]', response) if s.strip()]
    coherence = min(1.0, len(sentences) / max(word_count / 15, 1))
    
    # Overall quality (weighted)
    quality = round(
        adherence * 0.35 +
        length_score * 0.20 +
        coherence * 0.25 +
        (1.0 - hallucination_risk) * 0.20,
        3
    )
    
    return {
        "quality_score": quality,
        "adherence_score": adherence,
        "coherence_score": round(coherence, 3),
        "hallucination_risk": round(hallucination_risk, 3),
        "length_score": round(length_score, 3),
        "word_count": word_count,
        "structure_present": has_structure,
    }


class BenchmarkService:
    def __init__(self, ollama: OllamaService):
        self.ollama = ollama
        self._active_run: Optional[dict] = None

    async def run_benchmark(
        self,
        models: list[str],
        categories: Optional[list[str]] = None,
        runs_per_prompt: int = 1,
        on_progress=None,
    ) -> dict:
        """Run a full benchmark across models and prompt categories."""
        start_time = time.perf_counter()
        
        if categories is None:
            categories = list(BENCHMARK_PROMPTS.keys())
        
        results = {}  # model -> category -> prompt_id -> run results
        all_prompts = []
        
        for cat in categories:
            for p in BENCHMARK_PROMPTS.get(cat, []):
                all_prompts.append((cat, p))
        
        total_tasks = len(models) * len(all_prompts) * runs_per_prompt
        completed = 0

        for model in models:
            results[model] = {}
            for cat, prompt_obj in all_prompts:
                if cat not in results[model]:
                    results[model][cat] = {}
                
                prompt_results = []
                for run_idx in range(runs_per_prompt):
                    logger.info(f"Benchmarking {model} | {cat} | run {run_idx+1}")
                    
                    try:
                        # Capture system state before
                        mem_before = psutil.virtual_memory()
                        cpu_pct = psutil.cpu_percent(interval=0.5)
                        
                        result = await self.ollama.generate_single(
                            model=model,
                            prompt=prompt_obj["prompt"],
                            temperature=0.1,  # Low temp for reproducibility
                            max_tokens=512,
                        )
                        
                        mem_after = psutil.virtual_memory()
                        
                        if "error" not in result:
                            quality = score_response(
                                result["response"],
                                prompt_obj["expected_elements"],
                                cat,
                            )
                            
                            prompt_results.append({
                                "run": run_idx + 1,
                                "response": result["response"],
                                "metrics": result.get("metrics", {}),
                                "quality": quality,
                                "ram_used_mb": round(
                                    (mem_after.used - mem_before.used) / (1024 ** 2), 1
                                ),
                                "system_cpu_pct": cpu_pct,
                                "system_ram_pct": mem_after.percent,
                            })
                        else:
                            prompt_results.append({
                                "run": run_idx + 1,
                                "error": result.get("error", "Unknown error"),
                            })
                    except Exception as e:
                        logger.error(f"Benchmark error: {e}")
                        prompt_results.append({"run": run_idx + 1, "error": str(e)})
                    
                    completed += 1
                    if on_progress:
                        await on_progress({
                            "completed": completed,
                            "total": total_tasks,
                            "percent": round(completed / total_tasks * 100, 1),
                            "current_model": model,
                            "current_category": cat,
                        })
                
                results[model][cat][prompt_obj["id"]] = prompt_results
        
        elapsed_ms = round((time.perf_counter() - start_time) * 1000)
        summary = self._compute_summary(results, models)
        
        return {
            "results": results,
            "summary": summary,
            "models": models,
            "categories": categories,
            "total_prompts": len(all_prompts),
            "runs_per_prompt": runs_per_prompt,
            "duration_ms": elapsed_ms,
        }

    def _compute_summary(self, results: dict, models: list[str]) -> dict:
        """Compute per-model aggregate statistics."""
        summary = {}
        
        for model in models:
            all_metrics = []
            all_quality = []
            
            for cat in results.get(model, {}).values():
                for prompt_runs in cat.values():
                    for run in prompt_runs:
                        if "error" not in run:
                            all_metrics.append(run.get("metrics", {}))
                            all_quality.append(run.get("quality", {}))
            
            if not all_metrics:
                summary[model] = {"error": "No successful runs"}
                continue
            
            def avg(lst, key):
                vals = [x.get(key, 0) for x in lst if x.get(key) is not None]
                return round(sum(vals) / max(len(vals), 1), 2)

            summary[model] = {
                "avg_tokens_per_second": avg(all_metrics, "tokens_per_second"),
                "avg_first_token_latency_ms": avg(all_metrics, "first_token_latency_ms"),
                "avg_total_time_ms": avg(all_metrics, "total_time_ms"),
                "avg_quality_score": avg(all_quality, "quality_score"),
                "avg_adherence_score": avg(all_quality, "adherence_score"),
                "avg_coherence_score": avg(all_quality, "coherence_score"),
                "avg_hallucination_risk": avg(all_quality, "hallucination_risk"),
                "avg_model_load_ms": avg(all_metrics, "model_load_ms"),
                "avg_cpu_percent": avg(all_metrics, "cpu_percent"),
                "total_runs": len(all_metrics),
            }
        
        # Rankings
        if len(models) > 1:
            ranked_speed = sorted(models, key=lambda m: summary.get(m, {}).get("avg_tokens_per_second", 0), reverse=True)
            ranked_quality = sorted(models, key=lambda m: summary.get(m, {}).get("avg_quality_score", 0), reverse=True)
            ranked_latency = sorted(models, key=lambda m: summary.get(m, {}).get("avg_first_token_latency_ms", 99999))
            
            # Balance score: geometric mean of normalized speed and quality
            def balance_score(m):
                spd = summary.get(m, {}).get("avg_tokens_per_second", 0)
                qual = summary.get(m, {}).get("avg_quality_score", 0)
                return spd * qual
            
            ranked_balanced = sorted(models, key=balance_score, reverse=True)
            
            summary["_rankings"] = {
                "fastest": ranked_speed[0] if ranked_speed else None,
                "best_quality": ranked_quality[0] if ranked_quality else None,
                "lowest_latency": ranked_latency[0] if ranked_latency else None,
                "best_balanced": ranked_balanced[0] if ranked_balanced else None,
                "speed_ranking": ranked_speed,
                "quality_ranking": ranked_quality,
            }
        
        return summary
