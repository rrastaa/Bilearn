import json
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.quizzes import _row_to_quiz_set
from app.api.settings import load_app_settings
from app.core.auth import get_current_user_id
from app.core.database import get_db
from app.models.db_models import JourneyDB, JourneyStageDB, QuizAttemptDB, QuizSetDB
from app.models.schemas import (
    CompleteStageRequest,
    CreateJourneyRequest,
    ExtractedImage,
    Journey,
    JourneyStage,
    JourneySummary,
    QuizSet,
)
from app.services.journey_engine import (
    enrich_stage_metadata,
    generate_questions_for_stage,
    plan_journey_stages,
)

router = APIRouter(prefix="/api/journeys", tags=["journeys"])


def _stage_to_schema(s: JourneyStageDB) -> JourneyStage:
    return JourneyStage(
        id=s.id,
        journey_id=s.journey_id,
        stage_order=s.stage_order,
        title=s.title,
        stage_type=s.stage_type,
        summary=s.summary or "",
        key_points=json.loads(s.key_points_json or "[]"),
        question_count=s.question_count,
        quiz_id=s.quiz_id,
        status=s.status,
        stars=s.stars,
        best_accuracy=s.best_accuracy,
        best_score=s.best_score,
        play_count=s.play_count,
    )


def _journey_to_schema(j: JourneyDB) -> Journey:
    stages = [_stage_to_schema(s) for s in sorted(j.stages, key=lambda x: x.stage_order)]
    completed = sum(1 for s in stages if s.status == "completed")
    total_stars = sum(s.stars for s in stages)
    return Journey(
        id=j.id,
        title=j.title,
        summary=j.summary or "",
        source_mode=j.source_mode,
        difficulty=j.difficulty,
        question_type=j.question_type,
        visual_mode=j.visual_mode,
        questions_per_stage=j.questions_per_stage,
        total_stages=len(stages),
        completed_stages=completed,
        total_stars=total_stars,
        max_stars=len(stages) * 3,
        stages=stages,
        created_at=j.created_at.isoformat(),
        updated_at=j.updated_at.isoformat(),
    )


def _journey_to_summary(j: JourneyDB) -> JourneySummary:
    stages = sorted(j.stages, key=lambda x: x.stage_order)
    completed = sum(1 for s in stages if s.status == "completed")
    total_stars = sum(s.stars for s in stages)
    next_stage = next((s for s in stages if s.status != "completed"), stages[-1] if stages else None)
    return JourneySummary(
        id=j.id,
        title=j.title,
        summary=j.summary or "",
        total_stages=len(stages),
        completed_stages=completed,
        total_stars=total_stars,
        max_stars=len(stages) * 3,
        next_stage_order=next_stage.stage_order if next_stage else 1,
        next_stage_title=next_stage.title if next_stage else "",
        created_at=j.created_at.isoformat(),
        updated_at=j.updated_at.isoformat(),
    )


@router.get("", response_model=list[JourneySummary])
async def list_journeys(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(JourneyDB)
        .options(selectinload(JourneyDB.stages))
        .where(JourneyDB.user_id == user_id)
    )
    res = await db.execute(stmt.order_by(desc(JourneyDB.updated_at)))
    rows = res.scalars().all()
    return [_journey_to_summary(j) for j in rows]


@router.get("/{journey_id}", response_model=Journey)
async def get_journey(
    journey_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JourneyDB)
        .options(selectinload(JourneyDB.stages))
        .where(JourneyDB.id == journey_id)
    )
    row = res.scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Journey tidak ditemukan.")
    if row.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke journey ini.")
    return _journey_to_schema(row)


@router.delete("/{journey_id}")
async def delete_journey(
    journey_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = await db.get(JourneyDB, journey_id)
    if not row:
        raise HTTPException(status_code=404, detail="Journey tidak ditemukan.")
    if row.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke journey ini.")
    await db.delete(row)
    await db.commit()
    return {"deleted": True, "id": journey_id}


@router.post("", response_model=Journey)
async def create_journey(
    req: CreateJourneyRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    if not req.source_text.strip():
        raise HTTPException(status_code=400, detail="Materi tidak boleh kosong.")
    settings = await load_app_settings(db, user_id)
    try:
        planned = await plan_journey_stages(req, settings)
    except Exception as exc:
        msg = str(exc)
        status = 429 if any(k in msg.lower() for k in ("429", "rate", "quota")) else 502
        raise HTTPException(status_code=status, detail=msg)

    now = datetime.now(timezone.utc)
    journey_id = uuid.uuid4().hex
    qtype_str = ",".join(req.question_types) if req.question_types else req.question_type

    journey_row = JourneyDB(
        id=journey_id,
        user_id=user_id,
        title=planned["title"],
        summary=planned["summary"],
        source_mode=req.source_mode,
        difficulty=req.difficulty,
        question_type=qtype_str,
        visual_mode=req.visual_mode,
        custom_instructions=req.custom_instructions,
        questions_per_stage=req.questions_per_stage,
        pdf_images_json=json.dumps([img.model_dump() for img in req.pdf_images], ensure_ascii=False),
        created_at=now,
        updated_at=now,
    )
    db.add(journey_row)
    await db.flush()

    for st in planned["stages"]:
        db.add(
            JourneyStageDB(
                id=uuid.uuid4().hex,
                journey_id=journey_id,
                stage_order=st["stage_order"],
                title=st["title"],
                stage_type=st["stage_type"],
                summary=st["summary"],
                key_points_json=json.dumps(st["key_points"], ensure_ascii=False),
                source_chunk=st["source_chunk"],
                question_count=st["question_count"],
                status=st["status"],
            )
        )

    await db.commit()

    res = await db.execute(
        select(JourneyDB)
        .options(selectinload(JourneyDB.stages))
        .where(JourneyDB.id == journey_id)
    )
    return _journey_to_schema(res.scalar_one())


@router.post("/{journey_id}/stages/{stage_id}/start", response_model=QuizSet)
async def start_journey_stage(
    journey_id: str,
    stage_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JourneyDB)
        .options(selectinload(JourneyDB.stages))
        .where(JourneyDB.id == journey_id)
    )
    journey = res.scalar_one_or_none()
    if not journey:
        raise HTTPException(status_code=404, detail="Journey tidak ditemukan.")
    if journey.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke journey ini.")

    stage = next((s for s in journey.stages if s.id == stage_id), None)
    if not stage:
        raise HTTPException(status_code=404, detail="Stage tidak ditemukan.")

    # Reuse already-generated QuizSet for this stage (0 extra AI tokens!)
    if stage.quiz_id:
        existing_quiz = await db.get(QuizSetDB, stage.quiz_id)
        if existing_quiz:
            if stage.status == "locked":
                stage.status = "unlocked"
                await db.commit()
            return _row_to_quiz_set(existing_quiz)

    settings = await load_app_settings(db, user_id)
    pdf_images = [ExtractedImage(**i) for i in json.loads(journey.pdf_images_json or "[]")]
    q_types = [t.strip() for t in (journey.question_type or "mcq,true_false").split(",") if t.strip()]
    key_points = json.loads(stage.key_points_json or "[]")

    try:
        # Lazy-enrich stage metadata on first open if it was saved in a later map
        if stage.stage_type != "boss" and not key_points and (stage.source_chunk or "").strip():
            meta = await enrich_stage_metadata(
                stage_order=stage.stage_order,
                fallback_title=stage.title,
                source_chunk=stage.source_chunk or "",
                auto_count=True,
                settings=settings,
            )
            stage.title = meta["title"]
            stage.summary = meta["summary"]
            key_points = meta["key_points"]
            stage.key_points_json = json.dumps(key_points, ensure_ascii=False)
            await db.commit()

        questions = await generate_questions_for_stage(
            stage_title=stage.title,
            stage_type=stage.stage_type,
            stage_summary=stage.summary or "",
            key_points=key_points,
            source_chunk=stage.source_chunk or "",
            question_count=stage.question_count,
            source_mode=journey.source_mode,
            difficulty=journey.difficulty,
            question_types=q_types,
            visual_mode=journey.visual_mode,
            custom_instructions=journey.custom_instructions or "",
            pdf_images=pdf_images,
            settings=settings,
        )
    except Exception as exc:
        msg = str(exc)
        status = 429 if any(k in msg.lower() for k in ("429", "rate", "quota")) else 502
        raise HTTPException(status_code=status, detail=msg)

    now = datetime.now(timezone.utc)
    quiz_id = uuid.uuid4().hex
    quiz_row = QuizSetDB(
        id=quiz_id,
        user_id=user_id,
        title=f"{journey.title} — Stage {stage.stage_order}: {stage.title}",
        source_mode=journey.source_mode,
        source_summary=stage.summary or "",
        difficulty=journey.difficulty,
        question_type=journey.question_type,
        questions_json=json.dumps([q.model_dump() for q in questions], ensure_ascii=False),
        created_at=now,
        updated_at=now,
    )
    db.add(quiz_row)
    await db.flush()

    stage.quiz_id = quiz_id
    if stage.status == "locked":
        stage.status = "unlocked"
    journey.updated_at = now
    await db.commit()
    await db.refresh(quiz_row)
    return _row_to_quiz_set(quiz_row)


@router.post("/{journey_id}/stages/{stage_id}/complete", response_model=Journey)
async def complete_journey_stage(
    journey_id: str,
    stage_id: str,
    payload: CompleteStageRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(JourneyDB)
        .options(selectinload(JourneyDB.stages))
        .where(JourneyDB.id == journey_id)
    )
    journey = res.scalar_one_or_none()
    if not journey:
        raise HTTPException(status_code=404, detail="Journey tidak ditemukan.")
    if journey.user_id != user_id:
        raise HTTPException(status_code=403, detail="Anda tidak memiliki akses ke journey ini.")

    stages = sorted(journey.stages, key=lambda s: s.stage_order)
    stage = next((s for s in stages if s.id == stage_id), None)
    if not stage:
        raise HTTPException(status_code=404, detail="Stage tidak ditemukan.")

    accuracy = (
        round((payload.correct_count / payload.total_count) * 100.0, 1)
        if payload.total_count > 0
        else 0.0
    )
    stars = 3 if accuracy >= 95 else 2 if accuracy >= 80 else 1 if accuracy >= 60 else 0

    stage.play_count += 1
    if payload.score > stage.best_score:
        stage.best_score = payload.score
    if accuracy > stage.best_accuracy:
        stage.best_accuracy = accuracy
    if stars > stage.stars:
        stage.stars = stars

    if accuracy >= 60.0:
        stage.status = "completed"
        # Automatically unlock the next stage
        next_stage = next((s for s in stages if s.stage_order == stage.stage_order + 1), None)
        if next_stage and next_stage.status == "locked":
            next_stage.status = "unlocked"
    elif stage.status == "locked":
        stage.status = "unlocked"

    journey.updated_at = datetime.now(timezone.utc)
    await db.commit()

    res2 = await db.execute(
        select(JourneyDB)
        .options(selectinload(JourneyDB.stages))
        .where(JourneyDB.id == journey_id)
    )
    return _journey_to_schema(res2.scalar_one())
