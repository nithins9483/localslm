"""
Storage Service - Local SQLite-based persistence for conversations,
benchmark results, and user settings. All data stays on-device.
"""

import json
import sqlite3
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from utils.logger import setup_logger

logger = setup_logger(__name__)

DB_PATH = Path.home() / ".localslm" / "localslm.db"


class StorageService:
    def __init__(self, db_path: Path = DB_PATH):
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn: Optional[sqlite3.Connection] = None

    async def initialize(self):
        """Initialize the database schema."""
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA foreign_keys=ON")
        self._create_schema()
        logger.info(f"📦 Storage initialized at {self.db_path}")

    def _create_schema(self):
        self._conn.executescript("""
            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                model TEXT NOT NULL,
                system_prompt TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                metadata TEXT DEFAULT '{}'
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('user', 'assistant', 'system')),
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                metrics TEXT DEFAULT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS benchmark_runs (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                models TEXT NOT NULL,
                prompts TEXT NOT NULL,
                results TEXT NOT NULL,
                summary TEXT DEFAULT '{}',
                created_at TEXT NOT NULL,
                duration_ms INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_messages_conversation 
                ON messages(conversation_id);
            CREATE INDEX IF NOT EXISTS idx_benchmark_created 
                ON benchmark_runs(created_at);
        """)
        self._conn.commit()

    # ---- Conversations ----

    def create_conversation(self, model: str, title: str = "New Chat", system_prompt: str = "") -> dict:
        conv_id = str(uuid.uuid4())
        now = datetime.utcnow().isoformat()
        self._conn.execute(
            "INSERT INTO conversations VALUES (?, ?, ?, ?, ?, ?, ?)",
            (conv_id, title, model, system_prompt, now, now, "{}")
        )
        self._conn.commit()
        return {"id": conv_id, "title": title, "model": model, "created_at": now}

    def get_conversation(self, conv_id: str) -> Optional[dict]:
        row = self._conn.execute(
            "SELECT * FROM conversations WHERE id = ?", (conv_id,)
        ).fetchone()
        if not row:
            return None
        return dict(row)

    def list_conversations(self, limit: int = 50) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM conversations ORDER BY updated_at DESC LIMIT ?", (limit,)
        ).fetchall()
        return [dict(r) for r in rows]

    def update_conversation(self, conv_id: str, **kwargs):
        allowed = {"title", "model", "system_prompt"}
        updates = {k: v for k, v in kwargs.items() if k in allowed}
        if not updates:
            return
        updates["updated_at"] = datetime.utcnow().isoformat()
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        values = list(updates.values()) + [conv_id]
        self._conn.execute(
            f"UPDATE conversations SET {set_clause} WHERE id = ?", values
        )
        self._conn.commit()

    def delete_conversation(self, conv_id: str) -> bool:
        self._conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
        self._conn.commit()
        return True

    def add_message(self, conv_id: str, role: str, content: str, metrics: Optional[dict] = None) -> dict:
        msg_id = str(uuid.uuid4())
        now = datetime.utcnow().isoformat()
        metrics_json = json.dumps(metrics) if metrics else None
        self._conn.execute(
            "INSERT INTO messages VALUES (?, ?, ?, ?, ?, ?)",
            (msg_id, conv_id, role, content, now, metrics_json)
        )
        self._conn.execute(
            "UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conv_id)
        )
        self._conn.commit()
        return {"id": msg_id, "role": role, "content": content, "created_at": now}

    def get_messages(self, conv_id: str) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
            (conv_id,)
        ).fetchall()
        result = []
        for r in rows:
            d = dict(r)
            if d.get("metrics"):
                d["metrics"] = json.loads(d["metrics"])
            result.append(d)
        return result

    def export_conversation(self, conv_id: str) -> dict:
        conv = self.get_conversation(conv_id)
        if not conv:
            return {}
        messages = self.get_messages(conv_id)
        return {"conversation": conv, "messages": messages}

    # ---- Benchmarks ----

    def save_benchmark(self, name: str, models: list, prompts: list, results: dict, summary: dict, duration_ms: int) -> str:
        run_id = str(uuid.uuid4())
        now = datetime.utcnow().isoformat()
        self._conn.execute(
            "INSERT INTO benchmark_runs VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (
                run_id, name,
                json.dumps(models),
                json.dumps(prompts),
                json.dumps(results),
                json.dumps(summary),
                now, duration_ms
            )
        )
        self._conn.commit()
        return run_id

    def get_benchmark(self, run_id: str) -> Optional[dict]:
        row = self._conn.execute(
            "SELECT * FROM benchmark_runs WHERE id = ?", (run_id,)
        ).fetchone()
        if not row:
            return None
        d = dict(row)
        for field in ["models", "prompts", "results", "summary"]:
            d[field] = json.loads(d[field])
        return d

    def list_benchmarks(self, limit: int = 20) -> list[dict]:
        rows = self._conn.execute(
            "SELECT id, name, models, created_at, duration_ms, summary FROM benchmark_runs ORDER BY created_at DESC LIMIT ?",
            (limit,)
        ).fetchall()
        result = []
        for r in rows:
            d = dict(r)
            d["models"] = json.loads(d["models"])
            d["summary"] = json.loads(d["summary"])
            result.append(d)
        return result

    # ---- Settings ----

    def get_setting(self, key: str, default: Any = None) -> Any:
        row = self._conn.execute(
            "SELECT value FROM settings WHERE key = ?", (key,)
        ).fetchone()
        if not row:
            return default
        try:
            return json.loads(row[0])
        except Exception:
            return row[0]

    def set_setting(self, key: str, value: Any):
        now = datetime.utcnow().isoformat()
        self._conn.execute(
            "INSERT OR REPLACE INTO settings VALUES (?, ?, ?)",
            (key, json.dumps(value), now)
        )
        self._conn.commit()

    def get_stats(self) -> dict:
        conv_count = self._conn.execute("SELECT COUNT(*) FROM conversations").fetchone()[0]
        msg_count = self._conn.execute("SELECT COUNT(*) FROM messages").fetchone()[0]
        bench_count = self._conn.execute("SELECT COUNT(*) FROM benchmark_runs").fetchone()[0]
        return {
            "conversations": conv_count,
            "messages": msg_count,
            "benchmark_runs": bench_count,
            "db_path": str(self.db_path),
        }
