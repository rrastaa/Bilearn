"""
Optional one-shot migration script: copies existing quizzes, attempts, and settings
from local SQLite (bylearnly.db) into the PostgreSQL DATABASE_URL in backend/.env.

Usage:
    cd /Users/admin/bylearnly/backend
    .venv/bin/python scripts/migrate_sqlite_to_postgres.py
"""
import asyncio
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
import sys

# Ensure backend/ is on sys.path
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import DATABASE_URL
from app.core.database import AsyncSessionLocal, init_db
from app.models.db_models import AppSettingsDB, QuizAttemptDB, QuizSetDB


def _parse_dt(val: str | None) -> datetime:
    if not val:
        return datetime.now(timezone.utc)
    try:
        dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return datetime.now(timezone.utc)


async def migrate():
    if "postgres" not in (DATABASE_URL or "").lower():
        print("ERROR: DATABASE_URL di backend/.env belum mengarah ke PostgreSQL.")
        print(f"Saat ini: {DATABASE_URL}")
        return

    sqlite_path = BACKEND_DIR / "bylearnly.db"
    if not sqlite_path.exists():
        print(f"Tidak menemukan file SQLite lokal di {sqlite_path}.")
        return

    print("1. Membuat tabel di PostgreSQL (jika belum ada)...")
    await init_db()

    conn = sqlite3.connect(str(sqlite_path))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    quizzes = cur.execute("SELECT * FROM quiz_sets").fetchall()
    attempts = cur.execute("SELECT * FROM quiz_attempts").fetchall()
    settings_rows = cur.execute("SELECT * FROM app_settings").fetchall()
    conn.close()

    copied_q = 0
    copied_a = 0
    copied_s = 0

    async with AsyncSessionLocal() as db:
        for r in quizzes:
            if await db.get(QuizSetDB, r["id"]):
                continue
            db.add(
                QuizSetDB(
                    id=r["id"],
                    title=r["title"],
                    source_mode=r["source_mode"],
                    source_summary=r["source_summary"] or "",
                    difficulty=r["difficulty"],
                    question_type=r["question_type"],
                    questions_json=r["questions_json"] or "[]",
                    best_score=r["best_score"] or 0,
                    best_accuracy=r["best_accuracy"] or 0.0,
                    play_count=r["play_count"] or 0,
                    created_at=_parse_dt(r["created_at"]),
                    updated_at=_parse_dt(r["updated_at"]),
                )
            )
            copied_q += 1

        await db.flush()

        for r in attempts:
            if await db.get(QuizAttemptDB, r["id"]):
                continue
            db.add(
                QuizAttemptDB(
                    id=r["id"],
                    quiz_id=r["quiz_id"],
                    score=r["score"] or 0,
                    correct_count=r["correct_count"] or 0,
                    total_count=r["total_count"] or 0,
                    max_streak=r["max_streak"] or 0,
                    answers_json=r["answers_json"] or "[]",
                    completed_at=_parse_dt(r["completed_at"]),
                )
            )
            copied_a += 1

        for r in settings_rows:
            if await db.get(AppSettingsDB, r["id"]):
                continue
            db.add(
                AppSettingsDB(
                    id=r["id"],
                    settings_json=r["settings_json"] or "{}",
                    updated_at=_parse_dt(r["updated_at"]),
                )
            )
            copied_s += 1

        await db.commit()

    print(
        f"Selesai! Berhasil menyalin {copied_q} kuis, {copied_a} riwayat main, dan {copied_s} pengaturan ke PostgreSQL."
    )


if __name__ == "__main__":
    asyncio.run(migrate())
