import json
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.settings import load_app_settings
from app.core.auth import get_current_user_id
from app.core.config import IMAGES_DIR
from app.core.database import AsyncSessionLocal, get_db
from app.models.db_models import QuizAttemptDB, QuizSetDB
from app.models.schemas import (
    AttemptAnswer,
    BlueprintRequest,
    CreateAttemptRequest,
    DashboardStats,
    Difficulty,
    GenerateQuizRequest,
    GradeEssayRequest,
    GradeEssayResponse,
    QuestionTypeMode,
    QuizAttempt,
    QuizBlueprint,
    QuizQuestion,
    QuizSet,
    QuizSetSummary,
    SourceMode,
)
from app.services.ai_engine import grade_essay_answer, plan_quiz_blueprint, stream_generate_quiz
from app.services.answer_balancer import balance_answer_distribution

router = APIRouter(prefix="/api/quizzes", tags=["quizzes"])


def _row_to_quiz_set(row: QuizSetDB) -> QuizSet:
    raw_qs = json.loads(row.questions_json or "[]")
    return QuizSet(
        id=row.id,
        title=row.title,
        source_mode=row.source_mode,
        source_summary=row.source_summary or "",
        difficulty=row.difficulty,
        question_type=row.question_type,
        questions=[QuizQuestion(**q) for q in raw_qs],
        best_score=row.best_score,
        best_accuracy=row.best_accuracy,
        play_count=row.play_count,
        created_at=row.created_at.isoformat(),
        updated_at=row.updated_at.isoformat(),
    )


def _row_to_summary(row: QuizSetDB) -> QuizSetSummary:
    raw_qs = json.loads(row.questions_json or "[]")
    return QuizSetSummary(
        id=row.id,
        title=row.title,
        source_mode=row.source_mode,
        source_summary=row.source_summary or "",
        difficulty=row.difficulty,
        question_type=row.question_type,
        question_count=len(raw_qs),
        best_score=row.best_score,
        best_accuracy=row.best_accuracy,
        play_count=row.play_count,
        created_at=row.created_at.isoformat(),
        updated_at=row.updated_at.isoformat(),
    )


@router.get("", response_model=list[QuizSetSummary])
async def list_quizzes(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(QuizSetDB).where(QuizSetDB.user_id == user_id)
    result = await db.execute(stmt.order_by(desc(QuizSetDB.updated_at)))
    rows = result.scalars().all()
    return [_row_to_summary(r) for r in rows]


@router.get("/stats", response_model=DashboardStats)
async def get_dashboard_stats(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    q_stmt = select(QuizSetDB).where(QuizSetDB.user_id == user_id)
    a_stmt = select(QuizAttemptDB).where(QuizAttemptDB.user_id == user_id)
    q_res = await db.execute(q_stmt.order_by(desc(QuizSetDB.updated_at)))
    quiz_rows = q_res.scalars().all()

    a_res = await db.execute(a_stmt.order_by(desc(QuizAttemptDB.completed_at)))
    attempt_rows = a_res.scalars().all()

    total_quizzes = len(quiz_rows)
    total_attempts = len(attempt_rows)
    total_questions_answered = sum(a.total_count for a in attempt_rows)
    total_correct = sum(a.correct_count for a in attempt_rows)
    average_accuracy = (
        round((total_correct / total_questions_answered) * 100.0, 1)
        if total_questions_answered > 0
        else 0.0
    )
    highest_score = max((a.score for a in attempt_rows), default=0)

    # Calculate today's answered questions & consecutive daily study streak (local server date / UTC+7 friendly via UTC date)
    now_local = datetime.now(timezone.utc) + timedelta(hours=7)
    today_date = now_local.date()

    active_dates = set()
    today_questions_answered = 0
    for a in attempt_rows:
        dt = a.completed_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        d = (dt + timedelta(hours=7)).date()
        active_dates.add(d)
        if d == today_date:
            today_questions_answered += a.total_count

    daily_streak = 0
    check_day = today_date if today_date in active_dates else today_date - timedelta(days=1)
    while check_day in active_dates:
        daily_streak += 1
        check_day -= timedelta(days=1)

    summaries = [_row_to_summary(r) for r in quiz_rows]
    recent_quizzes = summaries[:4]
    weak_quizzes = sorted(
        [s for s in summaries if s.play_count > 0 and s.best_accuracy < 75.0],
        key=lambda s: s.best_accuracy,
    )[:4]

    return DashboardStats(
        total_quizzes=total_quizzes,
        total_questions_answered=total_questions_answered,
        total_attempts=total_attempts,
        average_accuracy=average_accuracy,
        highest_score=highest_score,
        today_questions_answered=today_questions_answered,
        daily_streak=daily_streak,
        recent_quizzes=recent_quizzes,
        weak_quizzes=weak_quizzes,
    )


@router.get("/{quiz_id}", response_model=QuizSet)
async def get_quiz(
    quiz_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(QuizSetDB, quiz_id)
    if not row:
        raise HTTPException(status_code=404, detail="Kuis tidak ditemukan.")
    if row.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke kuis ini.")
    return _row_to_quiz_set(row)


class UpdateQuizRequest(BaseModel):
    title: Optional[str] = None
    source_summary: Optional[str] = None
    questions: list[QuizQuestion]


@router.put("/{quiz_id}", response_model=QuizSet)
async def update_quiz(
    quiz_id: str,
    payload: UpdateQuizRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(QuizSetDB, quiz_id)
    if not row:
        raise HTTPException(status_code=404, detail="Kuis tidak ditemukan.")
    if row.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke kuis ini.")
    if not payload.questions:
        raise HTTPException(status_code=400, detail="Minimal harus ada 1 soal.")

    if payload.title is not None and payload.title.strip():
        row.title = payload.title.strip()
    if payload.source_summary is not None:
        row.source_summary = payload.source_summary
    row.questions_json = json.dumps(
        [q.model_dump() for q in payload.questions], ensure_ascii=False
    )
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    return _row_to_quiz_set(row)


@router.post("/upload-image")
async def upload_question_image(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
):
    ext = Path(file.filename or "image.png").suffix.lower().lstrip(".")
    if ext not in ("png", "jpg", "jpeg", "webp", "gif"):
        raise HTTPException(status_code=400, detail="Format gambar harus PNG, JPG, WEBP, atau GIF.")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="File gambar kosong.")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Ukuran gambar maksimal 10 MB.")
    out_name = f"qimg_{uuid.uuid4().hex[:12]}.{ext}"
    out_path = IMAGES_DIR / out_name
    out_path.write_bytes(data)
    return {"url": f"/storage/images/{out_name}"}


@router.delete("/{quiz_id}")
async def delete_quiz(
    quiz_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(QuizSetDB, quiz_id)
    if not row:
        raise HTTPException(status_code=404, detail="Kuis tidak ditemukan.")
    if row.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke kuis ini.")
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": quiz_id}


@router.post("/blueprint", response_model=QuizBlueprint)
async def create_blueprint(
    req: BlueprintRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    if not req.source_text.strip():
        raise HTTPException(status_code=400, detail="Materi tidak boleh kosong.")
    settings = await load_app_settings(db, user_id)
    try:
        return await plan_quiz_blueprint(req, settings)
    except Exception as exc:
        msg = str(exc)
        status = 429 if any(k in msg.lower() for k in ("429", "rate", "quota")) else 502
        raise HTTPException(status_code=status, detail=msg)


@router.post("/grade-essay", response_model=GradeEssayResponse)
async def grade_essay(
    req: GradeEssayRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    settings = await load_app_settings(db, user_id)
    try:
        return await grade_essay_answer(req, settings)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


class SavePartialQuizRequest(BaseModel):
    title: str = "Kuis Latihan (Parsial)"
    source_mode: SourceMode = "strict"
    source_summary: str = ""
    difficulty: Difficulty = "medium"
    question_type: QuestionTypeMode = "mixed"
    questions: list[QuizQuestion] = Field(default_factory=list)


@router.post("/save-partial", response_model=QuizSet)
async def save_partial_quiz(
    req: SavePartialQuizRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    if not req.questions:
        raise HTTPException(status_code=400, detail="Tidak ada soal untuk disimpan.")
    balanced = balance_answer_distribution(req.questions)
    now = datetime.now(timezone.utc)
    quiz_id = uuid.uuid4().hex
    row = QuizSetDB(
        id=quiz_id,
        user_id=user_id,
        title=req.title.strip() or "Kuis Latihan",
        source_mode=req.source_mode,
        source_summary=req.source_summary,
        difficulty=req.difficulty,
        question_type=req.question_type,
        questions_json=json.dumps([q.model_dump() for q in balanced], ensure_ascii=False),
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return _row_to_quiz_set(row)


@router.post("/generate")
async def generate_quiz_sse(
    req: GenerateQuizRequest,
    request: Request,
    user_id: str = Depends(get_current_user_id),
):
    if not req.source_text.strip():
        raise HTTPException(status_code=400, detail="Materi tidak boleh kosong.")

    async def event_stream():
        async with AsyncSessionLocal() as db:
            stream_user_id = user_id
            settings = await load_app_settings(db, stream_user_id)

        collected_questions: list[dict] = [q.model_dump() for q in req.existing_questions]
        last_title = req.title or (req.blueprint.suggested_title if req.blueprint else "Kuis Latihan")
        last_summary = req.blueprint.summary if req.blueprint else ""

        try:
            async for ev in stream_generate_quiz(req, settings):
                if await request.is_disconnected():
                    break

                ev_name = ev["event"]
                ev_data = ev["data"]

                if ev_name == "batch_questions":
                    collected_questions.extend(ev_data.get("questions", []))
                    if ev_data.get("title"):
                        last_title = ev_data["title"]
                    if ev_data.get("summary"):
                        last_summary = ev_data["summary"]
                    yield f"event: {ev_name}\ndata: {json.dumps(ev_data, ensure_ascii=False)}\n\n"
                elif ev_name == "done_generation":
                    final_qs = ev_data.get("questions", [])
                    if not final_qs:
                        raise RuntimeError("AI tidak menghasilkan soal yang valid.")

                    now = datetime.now(timezone.utc)
                    quiz_id = uuid.uuid4().hex
                    async with AsyncSessionLocal() as db:
                        row = QuizSetDB(
                            id=quiz_id,
                            user_id=stream_user_id,
                            title=(req.title or ev_data.get("title") or last_title).strip(),
                            source_mode=req.source_mode,
                            source_summary=ev_data.get("summary") or last_summary,
                            difficulty=req.difficulty,
                            question_type=",".join(req.question_types) if req.question_types else req.question_type,
                            questions_json=json.dumps(final_qs, ensure_ascii=False),
                            created_at=now,
                            updated_at=now,
                        )
                        db.add(row)
                        await db.commit()
                        await db.refresh(row)
                        quiz_obj = _row_to_quiz_set(row)

                    yield f"event: complete\ndata: {json.dumps({'quiz': quiz_obj.model_dump()}, ensure_ascii=False)}\n\n"
                else:
                    yield f"event: {ev_name}\ndata: {json.dumps(ev_data, ensure_ascii=False)}\n\n"
        except Exception as exc:
            err_payload = {
                "message": str(exc),
                "partial_count": len(collected_questions),
                "title": last_title,
                "summary": last_summary,
            }
            yield f"event: error\ndata: {json.dumps(err_payload, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{quiz_id}/attempts", response_model=QuizAttempt)
async def create_attempt(
    quiz_id: str,
    payload: CreateAttemptRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    quiz = await db.get(QuizSetDB, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Kuis tidak ditemukan.")
    if quiz.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke kuis ini.")

    accuracy = (payload.correct_count / payload.total_count * 100.0) if payload.total_count > 0 else 0.0
    now = datetime.now(timezone.utc)
    attempt_row = QuizAttemptDB(
        id=uuid.uuid4().hex,
        user_id=user_id,
        quiz_id=quiz_id,
        score=payload.score,
        correct_count=payload.correct_count,
        total_count=payload.total_count,
        max_streak=payload.max_streak,
        answers_json=json.dumps([a.model_dump() for a in payload.answers], ensure_ascii=False),
        completed_at=now,
    )
    db.add(attempt_row)

    quiz.play_count += 1
    if payload.score > quiz.best_score:
        quiz.best_score = payload.score
    if accuracy > quiz.best_accuracy:
        quiz.best_accuracy = round(accuracy, 1)
    quiz.updated_at = now

    await db.commit()
    await db.refresh(attempt_row)

    return QuizAttempt(
        id=attempt_row.id,
        quiz_id=attempt_row.quiz_id,
        score=attempt_row.score,
        correct_count=attempt_row.correct_count,
        total_count=attempt_row.total_count,
        max_streak=attempt_row.max_streak,
        answers=[AttemptAnswer(**a) for a in json.loads(attempt_row.answers_json or "[]")],
        completed_at=attempt_row.completed_at.isoformat(),
    )


@router.get("/{quiz_id}/attempts", response_model=list[QuizAttempt])
async def list_attempts(
    quiz_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    quiz = await db.get(QuizSetDB, quiz_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Kuis tidak ditemukan.")
    if quiz.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke kuis ini.")
    result = await db.execute(
        select(QuizAttemptDB)
        .where(QuizAttemptDB.quiz_id == quiz_id, QuizAttemptDB.user_id == user_id)
        .order_by(desc(QuizAttemptDB.completed_at))
    )
    rows = result.scalars().all()
    return [
        QuizAttempt(
            id=r.id,
            quiz_id=r.quiz_id,
            score=r.score,
            correct_count=r.correct_count,
            total_count=r.total_count,
            max_streak=r.max_streak,
            answers=[AttemptAnswer(**a) for a in json.loads(r.answers_json or "[]")],
            completed_at=r.completed_at.isoformat(),
        )
        for r in rows
    ]
