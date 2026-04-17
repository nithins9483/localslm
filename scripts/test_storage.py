#!/usr/bin/env python3
"""
Tests for StorageService — run without a full server.
"""
import asyncio
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))

from services.storage_service import StorageService


async def run_tests():
    errors = []

    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "test.db"
        storage = StorageService(db_path=db_path)
        await storage.initialize()

        # ---- Conversations ----
        print("Testing conversations...")
        conv = storage.create_conversation("llama3:8b", "Test Chat", "Be helpful")
        assert conv["id"], "No conversation ID"
        assert conv["title"] == "Test Chat"

        convs = storage.list_conversations()
        assert len(convs) == 1, f"Expected 1 conv, got {len(convs)}"

        updated = storage.get_conversation(conv["id"])
        assert updated["model"] == "llama3:8b"

        storage.update_conversation(conv["id"], title="Updated Title")
        updated2 = storage.get_conversation(conv["id"])
        assert updated2["title"] == "Updated Title", "Title not updated"
        print("  ✓ Conversations OK")

        # ---- Messages ----
        print("Testing messages...")
        msg = storage.add_message(conv["id"], "user", "Hello world", None)
        assert msg["role"] == "user"

        metrics = {"tokens_per_second": 25.5, "total_time_ms": 800}
        storage.add_message(conv["id"], "assistant", "Hi there!", metrics)

        msgs = storage.get_messages(conv["id"])
        assert len(msgs) == 2, f"Expected 2 messages, got {len(msgs)}"
        assert msgs[1]["metrics"]["tokens_per_second"] == 25.5
        print("  ✓ Messages OK")

        # ---- Export ----
        print("Testing export...")
        export = storage.export_conversation(conv["id"])
        assert "conversation" in export
        assert "messages" in export
        assert len(export["messages"]) == 2
        print("  ✓ Export OK")

        # ---- Delete ----
        print("Testing delete...")
        storage.delete_conversation(conv["id"])
        assert storage.get_conversation(conv["id"]) is None
        assert len(storage.list_conversations()) == 0
        print("  ✓ Delete OK")

        # ---- Benchmarks ----
        print("Testing benchmarks...")
        results = {
            "llama3:8b": {
                "coding": {
                    "code_1": [{
                        "run": 1,
                        "response": "def two_sum(nums): ...",
                        "metrics": {"tokens_per_second": 15.2},
                        "quality": {"quality_score": 0.82}
                    }]
                }
            }
        }
        summary = {
            "llama3:8b": {"avg_tokens_per_second": 15.2, "avg_quality_score": 0.82}
        }

        run_id = storage.save_benchmark(
            name="Test Run",
            models=["llama3:8b"],
            prompts=["coding"],
            results=results,
            summary=summary,
            duration_ms=5000
        )
        assert run_id, "No run ID returned"

        bench = storage.get_benchmark(run_id)
        assert bench["name"] == "Test Run"
        assert bench["models"] == ["llama3:8b"]
        assert bench["summary"]["llama3:8b"]["avg_tokens_per_second"] == 15.2

        benches = storage.list_benchmarks()
        assert len(benches) == 1
        print("  ✓ Benchmarks OK")

        # ---- Settings ----
        print("Testing settings...")
        storage.set_setting("theme", "dark")
        storage.set_setting("default_model", "llama3:8b")
        storage.set_setting("complex", {"nested": True, "count": 42})

        assert storage.get_setting("theme") == "dark"
        assert storage.get_setting("default_model") == "llama3:8b"
        assert storage.get_setting("complex")["count"] == 42
        assert storage.get_setting("nonexistent", "fallback") == "fallback"
        print("  ✓ Settings OK")

        # ---- Stats ----
        print("Testing stats...")
        stats = storage.get_stats()
        assert stats["conversations"] == 0
        assert stats["benchmark_runs"] == 1
        print("  ✓ Stats OK")

    print("\n🎉 All storage tests passed!")


async def test_benchmark_scoring():
    print("\nTesting benchmark scoring...")
    sys.path.insert(0, str(Path(__file__).parent.parent / "backend"))
    from services.benchmark_service import score_response

    # Good response
    good = score_response(
        "The Industrial Revolution began in Britain in the 18th century, transforming manufacturing through machine processes. This shift urbanized society and changed global commerce fundamentally.",
        ["industrial revolution", "manufacturing", "machine", "britain"],
        "summarization"
    )
    assert good["quality_score"] > 0.6, f"Good response scored too low: {good['quality_score']}"
    assert good["adherence_score"] == 1.0

    # Bad response (too short)
    bad = score_response("OK.", ["industrial", "manufacturing"], "summarization")
    assert bad["quality_score"] < 0.5, f"Bad response scored too high: {bad['quality_score']}"

    # Hallucination proxy
    deflect = score_response(
        "As an AI language model, I cannot actually summarize this for you.",
        ["industrial", "manufacturing"],
        "summarization"
    )
    assert deflect["hallucination_risk"] > 0.2

    print("  ✓ Scoring logic OK")
    print(f"  Good response quality: {good['quality_score']:.3f}")
    print(f"  Bad response quality:  {bad['quality_score']:.3f}")
    print(f"  Deflect risk score:    {deflect['hallucination_risk']:.3f}")


if __name__ == "__main__":
    asyncio.run(run_tests())
    asyncio.run(test_benchmark_scoring())
