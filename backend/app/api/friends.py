import json
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import and_, desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.quizzes import _row_to_quiz_set
from app.core.auth import get_current_user_id
from app.core.database import get_db
from app.models.db_models import (
    FriendshipDB,
    QuizAttemptDB,
    QuizSetDB,
    SharedQuizDB,
    UserDB,
)

router = APIRouter(prefix="/api", tags=["friends"])


class AddFriendRequest(BaseModel):
    identifier: str  # email or user_id


class CreateShareRequest(BaseModel):
    recipient_user_id: Optional[str] = None


@router.get("/friends")
async def list_friends(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    accepted_rows = (
        await db.execute(
            select(FriendshipDB, UserDB)
            .join(UserDB, FriendshipDB.friend_user_id == UserDB.id)
            .where(
                and_(
                    FriendshipDB.user_id == user_id,
                    FriendshipDB.status == "accepted",
                )
            )
            .order_by(desc(FriendshipDB.created_at))
        )
    ).all()

    incoming_rows = (
        await db.execute(
            select(FriendshipDB, UserDB)
            .join(UserDB, FriendshipDB.user_id == UserDB.id)
            .where(
                and_(
                    FriendshipDB.friend_user_id == user_id,
                    FriendshipDB.status == "pending",
                )
            )
            .order_by(desc(FriendshipDB.created_at))
        )
    ).all()

    outgoing_rows = (
        await db.execute(
            select(FriendshipDB, UserDB)
            .join(UserDB, FriendshipDB.friend_user_id == UserDB.id)
            .where(
                and_(
                    FriendshipDB.user_id == user_id,
                    FriendshipDB.status == "pending",
                )
            )
            .order_by(desc(FriendshipDB.created_at))
        )
    ).all()

    me_user = (await db.execute(select(UserDB).where(UserDB.id == user_id))).scalar_one_or_none()

    return {
        "my_code": user_id,
        "my_username": me_user.username if me_user else None,
        "friends": [
            {
                "id": u.id,
                "username": u.username,
                "display_name": u.display_name,
                "email": u.email,
                "avatar_url": u.avatar_url,
                "created_at": f.created_at.isoformat(),
            }
            for f, u in accepted_rows
        ],
        "incoming_requests": [
            {
                "request_id": f.id,
                "id": u.id,
                "username": u.username,
                "display_name": u.display_name,
                "email": u.email,
                "avatar_url": u.avatar_url,
                "created_at": f.created_at.isoformat(),
            }
            for f, u in incoming_rows
        ],
        "outgoing_requests": [
            {
                "request_id": f.id,
                "id": u.id,
                "username": u.username,
                "display_name": u.display_name,
                "email": u.email,
                "avatar_url": u.avatar_url,
                "created_at": f.created_at.isoformat(),
            }
            for f, u in outgoing_rows
        ],
    }


async def _require_non_guest(db: AsyncSession, user_id: str) -> None:
    provider = (
        await db.execute(select(UserDB.provider).where(UserDB.id == user_id))
    ).scalar_one_or_none()
    if provider == "guest":
        raise HTTPException(status_code=403, detail="Login untuk menambah teman.")


@router.get("/friends/search")
async def search_users(
    q: str = "",
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    await _require_non_guest(db, user_id)
    term = q.strip()
    if len(term) < 2:
        return {"users": []}

    uname_term = term.lstrip("@").lower()
    pattern_name = f"%{term}%"
    pattern_uname = f"%{uname_term}%"

    users = (
        await db.execute(
            select(UserDB)
            .where(
                and_(
                    UserDB.id != user_id,
                    UserDB.provider != "guest",
                    or_(
                        UserDB.username.ilike(pattern_uname),
                        UserDB.display_name.ilike(pattern_name),
                    ),
                )
            )
            .limit(12)
        )
    ).scalars().all()

    if not users:
        return {"users": []}

    user_ids = [u.id for u in users]
    rels = (
        await db.execute(
            select(FriendshipDB).where(
                or_(
                    and_(
                        FriendshipDB.user_id == user_id,
                        FriendshipDB.friend_user_id.in_(user_ids),
                    ),
                    and_(
                        FriendshipDB.user_id.in_(user_ids),
                        FriendshipDB.friend_user_id == user_id,
                    ),
                )
            )
        )
    ).scalars().all()

    rel_map: dict[str, str] = {}
    for r in rels:
        other = r.friend_user_id if r.user_id == user_id else r.user_id
        if r.status == "accepted":
            rel_map[other] = "accepted"
        elif r.status == "pending":
            if r.user_id == user_id:
                rel_map.setdefault(other, "pending_out")
            else:
                rel_map.setdefault(other, "pending_in")

    return {
        "users": [
            {
                "id": u.id,
                "username": u.username,
                "display_name": u.display_name,
                "avatar_url": u.avatar_url,
                "relation": rel_map.get(u.id, "none"),
            }
            for u in users
        ]
    }


@router.post("/friends/add")
async def add_friend(
    req: AddFriendRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    await _require_non_guest(db, user_id)
    ident = req.identifier.strip()
    if not ident:
        raise HTTPException(status_code=400, detail="Masukkan username, email, atau ID teman.")

    uname_clean = ident.lstrip("@").lower()
    target = (
        await db.execute(
            select(UserDB).where(
                or_(
                    UserDB.id == ident,
                    UserDB.username == uname_clean,
                    UserDB.email == ident.lower(),
                )
            )
        )
    ).scalar_one_or_none()

    if not target:
        raise HTTPException(status_code=404, detail="Pengguna dengan username/email tersebut tidak ditemukan.")
    if target.id == user_id:
        raise HTTPException(status_code=400, detail="Tidak bisa menambahkan diri sendiri sebagai teman.")

    existing = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.user_id == user_id,
                    FriendshipDB.friend_user_id == target.id,
                )
            )
        )
    ).scalar_one_or_none()
    if existing:
        if existing.status == "accepted":
            raise HTTPException(status_code=400, detail="Pengguna ini sudah ada di daftar temanmu.")
        raise HTTPException(status_code=400, detail="Permintaan pertemanan sudah dikirim, menunggu persetujuan.")

    # If target already sent a pending request to user_id, accept both mutually!
    reverse_pending = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.user_id == target.id,
                    FriendshipDB.friend_user_id == user_id,
                    FriendshipDB.status == "pending",
                )
            )
        )
    ).scalar_one_or_none()

    if reverse_pending:
        reverse_pending.status = "accepted"
        db.add(
            FriendshipDB(
                id=str(uuid.uuid4()),
                user_id=user_id,
                friend_user_id=target.id,
                status="accepted",
            )
        )
        await db.commit()
        return {
            "status": "accepted",
            "friend": {
                "id": target.id,
                "display_name": target.display_name,
                "email": target.email,
                "avatar_url": target.avatar_url,
            },
        }

    # Otherwise create a pending request awaiting target's approval
    db.add(
        FriendshipDB(
            id=str(uuid.uuid4()),
            user_id=user_id,
            friend_user_id=target.id,
            status="pending",
        )
    )
    await db.commit()
    return {
        "status": "pending",
        "friend": {
            "id": target.id,
            "display_name": target.display_name,
            "email": target.email,
            "avatar_url": target.avatar_url,
        },
    }


@router.post("/friends/requests/{request_id}/accept")
async def accept_friend_request(
    request_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    req_row = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.id == request_id,
                    FriendshipDB.friend_user_id == user_id,
                    FriendshipDB.status == "pending",
                )
            )
        )
    ).scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=404, detail="Permintaan pertemanan tidak ditemukan.")

    req_row.status = "accepted"
    reverse = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.user_id == user_id,
                    FriendshipDB.friend_user_id == req_row.user_id,
                )
            )
        )
    ).scalar_one_or_none()
    if reverse:
        reverse.status = "accepted"
    else:
        db.add(
            FriendshipDB(
                id=str(uuid.uuid4()),
                user_id=user_id,
                friend_user_id=req_row.user_id,
                status="accepted",
            )
        )
    await db.commit()
    return {"ok": True}


@router.post("/friends/requests/{request_id}/reject")
async def reject_friend_request(
    request_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    req_row = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.id == request_id,
                    or_(
                        FriendshipDB.friend_user_id == user_id,
                        FriendshipDB.user_id == user_id,
                    ),
                    FriendshipDB.status == "pending",
                )
            )
        )
    ).scalar_one_or_none()
    if not req_row:
        raise HTTPException(status_code=404, detail="Permintaan pertemanan tidak ditemukan.")

    await db.delete(req_row)
    await db.commit()
    return {"ok": True}


@router.delete("/friends/{friend_user_id}")
async def remove_friend(
    friend_user_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(FriendshipDB).where(
                or_(
                    and_(
                        FriendshipDB.user_id == user_id,
                        FriendshipDB.friend_user_id == friend_user_id,
                    ),
                    and_(
                        FriendshipDB.user_id == friend_user_id,
                        FriendshipDB.friend_user_id == user_id,
                    ),
                )
            )
        )
    ).scalars().all()
    for row in rows:
        await db.delete(row)
    await db.commit()
    return {"ok": True}


@router.get("/friends/{friend_user_id}/profile")
async def get_friend_profile(
    friend_user_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    friendship = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.user_id == user_id,
                    FriendshipDB.friend_user_id == friend_user_id,
                    FriendshipDB.status == "accepted",
                )
            )
        )
    ).scalar_one_or_none()
    if not friendship:
        raise HTTPException(status_code=403, detail="Kamu hanya bisa melihat profil teman yang sudah disetujui.")

    friend_user = (
        await db.execute(select(UserDB).where(UserDB.id == friend_user_id))
    ).scalar_one_or_none()
    if not friend_user:
        raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan.")

    shared_rows = (
        await db.execute(
            select(SharedQuizDB, QuizSetDB)
            .join(QuizSetDB, SharedQuizDB.quiz_id == QuizSetDB.id)
            .where(
                and_(
                    SharedQuizDB.owner_user_id == friend_user_id,
                    SharedQuizDB.recipient_user_id == user_id,
                )
            )
            .order_by(desc(SharedQuizDB.created_at))
            .limit(30)
        )
    ).all()
    quizzes = [q for _, q in shared_rows]

    attempts = (
        await db.execute(
            select(QuizAttemptDB).where(QuizAttemptDB.user_id == friend_user_id)
        )
    ).scalars().all()

    total_answered = sum(a.total_count for a in attempts)
    total_correct = sum(a.correct_count for a in attempts)
    avg_acc = round((total_correct / total_answered) * 100, 1) if total_answered > 0 else 0.0
    highest_score = max((a.score for a in attempts), default=0)

    # Compute simple daily streak
    day_set = {
        (a.completed_at.replace(tzinfo=timezone.utc) if a.completed_at.tzinfo is None else a.completed_at)
        .date()
        for a in attempts
    }
    streak = 0
    cursor = datetime.now(timezone.utc).date()
    if cursor not in day_set and (cursor - timedelta(days=1)) in day_set:
        cursor = cursor - timedelta(days=1)
    while cursor in day_set:
        streak += 1
        cursor = cursor - timedelta(days=1)

    return {
        "user": {
            "id": friend_user.id,
            "username": friend_user.username,
            "display_name": friend_user.display_name,
            "email": friend_user.email,
            "avatar_url": friend_user.avatar_url,
        },
        "stats": {
            "total_quizzes": len(quizzes),
            "total_questions_answered": total_answered,
            "average_accuracy": avg_acc,
            "highest_score": highest_score,
            "daily_streak": streak,
        },
        "quizzes": [
            {
                "id": q.id,
                "title": q.title,
                "source_summary": q.source_summary or "",
                "difficulty": q.difficulty,
                "question_count": len(json.loads(q.questions_json or "[]")),
                "created_at": q.created_at.isoformat(),
            }
            for q in quizzes
        ],
    }


@router.post("/friends/{friend_user_id}/clone-quiz/{quiz_id}")
async def clone_friend_quiz(
    friend_user_id: str,
    quiz_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    friendship = (
        await db.execute(
            select(FriendshipDB).where(
                and_(
                    FriendshipDB.user_id == user_id,
                    FriendshipDB.friend_user_id == friend_user_id,
                    FriendshipDB.status == "accepted",
                )
            )
        )
    ).scalar_one_or_none()
    if not friendship:
        raise HTTPException(status_code=403, detail="Hanya bisa mengambil materi dari teman yang sudah disetujui.")

    shared_link = (
        await db.execute(
            select(SharedQuizDB).where(
                and_(
                    SharedQuizDB.quiz_id == quiz_id,
                    SharedQuizDB.owner_user_id == friend_user_id,
                    SharedQuizDB.recipient_user_id == user_id,
                )
            )
        )
    ).scalar_one_or_none()
    if not shared_link:
        raise HTTPException(status_code=403, detail="Materi ini belum dibagikan ke kamu.")

    src_quiz = (
        await db.execute(
            select(QuizSetDB).where(
                and_(QuizSetDB.id == quiz_id, QuizSetDB.user_id == friend_user_id)
            )
        )
    ).scalar_one_or_none()
    if not src_quiz:
        raise HTTPException(status_code=404, detail="Materi tidak ditemukan.")

    cloned = QuizSetDB(
        id=str(uuid.uuid4()),
        user_id=user_id,
        title=src_quiz.title,
        source_mode=src_quiz.source_mode,
        source_summary=src_quiz.source_summary,
        difficulty=src_quiz.difficulty,
        question_type=src_quiz.question_type,
        questions_json=src_quiz.questions_json,
        best_score=0,
        best_accuracy=0.0,
        play_count=0,
    )
    db.add(cloned)
    await db.commit()
    await db.refresh(cloned)
    return _row_to_quiz_set(cloned)


@router.post("/share/quiz/{quiz_id}")
async def create_share_link(
    quiz_id: str,
    req: CreateShareRequest = CreateShareRequest(),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    quiz = (
        await db.execute(
            select(QuizSetDB).where(
                and_(QuizSetDB.id == quiz_id, QuizSetDB.user_id == user_id)
            )
        )
    ).scalar_one_or_none()
    if not quiz:
        raise HTTPException(status_code=404, detail="Kuis tidak ditemukan.")

    recipient_id = req.recipient_user_id.strip() if req.recipient_user_id else None
    existing = (
        await db.execute(
            select(SharedQuizDB).where(
                and_(
                    SharedQuizDB.quiz_id == quiz_id,
                    SharedQuizDB.owner_user_id == user_id,
                    SharedQuizDB.recipient_user_id == recipient_id,
                )
            )
        )
    ).scalar_one_or_none()

    if existing:
        return {"share_code": existing.share_code, "quiz_id": quiz_id}

    share_code = secrets.token_urlsafe(8)
    row = SharedQuizDB(
        id=str(uuid.uuid4()),
        share_code=share_code,
        quiz_id=quiz_id,
        owner_user_id=user_id,
        recipient_user_id=recipient_id,
    )
    db.add(row)
    await db.commit()
    return {"share_code": share_code, "quiz_id": quiz_id}


@router.get("/share/inbox/list")
async def list_share_inbox(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(SharedQuizDB, QuizSetDB, UserDB)
            .join(QuizSetDB, SharedQuizDB.quiz_id == QuizSetDB.id)
            .join(UserDB, SharedQuizDB.owner_user_id == UserDB.id)
            .where(SharedQuizDB.recipient_user_id == user_id)
            .order_by(desc(SharedQuizDB.created_at))
        )
    ).all()

    return {
        "items": [
            {
                "share_code": s.share_code,
                "quiz_id": q.id,
                "quiz_title": q.title,
                "question_count": len(json.loads(q.questions_json or "[]")),
                "sender_name": u.display_name,
                "created_at": s.created_at.isoformat(),
            }
            for s, q, u in rows
        ]
    }


@router.get("/share/{share_code}")
async def get_shared_quiz(
    share_code: str,
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(SharedQuizDB, QuizSetDB, UserDB)
            .join(QuizSetDB, SharedQuizDB.quiz_id == QuizSetDB.id)
            .join(UserDB, SharedQuizDB.owner_user_id == UserDB.id)
            .where(SharedQuizDB.share_code == share_code)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Link materi tidak ditemukan atau sudah dihapus.")

    s, q, owner = row
    quiz_data = _row_to_quiz_set(q)
    return {
        "share_code": s.share_code,
        "owner_name": owner.display_name,
        "quiz": quiz_data,
    }


@router.post("/share/{share_code}/import")
async def import_shared_quiz(
    share_code: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    row = (
        await db.execute(
            select(SharedQuizDB, QuizSetDB)
            .join(QuizSetDB, SharedQuizDB.quiz_id == QuizSetDB.id)
            .where(SharedQuizDB.share_code == share_code)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Link materi tidak ditemukan.")

    _, src_quiz = row
    new_id = str(uuid.uuid4())
    cloned = QuizSetDB(
        id=new_id,
        user_id=user_id,
        title=src_quiz.title,
        source_mode=src_quiz.source_mode,
        source_summary=src_quiz.source_summary,
        difficulty=src_quiz.difficulty,
        question_type=src_quiz.question_type,
        questions_json=src_quiz.questions_json,
        best_score=0,
        best_accuracy=0.0,
        play_count=0,
    )
    db.add(cloned)
    await db.commit()
    await db.refresh(cloned)
    return _row_to_quiz_set(cloned)
