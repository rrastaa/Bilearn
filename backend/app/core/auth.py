import hashlib
import hmac
import os
import secrets
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models.db_models import (
    AppSettingsDB,
    JourneyDB,
    QuizAttemptDB,
    QuizSetDB,
    UserDB,
    UserSessionDB,
)


def hash_password(password: str) -> str:
    salt = os.urandom(16).hex()
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 120_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        scheme, salt, expected = stored_hash.split("$", 2)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), bytes.fromhex(salt), 120_000)
        return hmac.compare_digest(dk.hex(), expected)
    except Exception:
        return False


def generate_session_token() -> str:
    return secrets.token_urlsafe(48)


async def resolve_user_from_request(
    request: Request,
    db: AsyncSession,
) -> UserDB | None:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            res = await db.execute(
                select(UserSessionDB, UserDB)
                .join(UserDB, UserSessionDB.user_id == UserDB.id)
                .where(UserSessionDB.token == token)
            )
            pair = res.first()
            if pair:
                sess, user = pair
                if sess.revoked_reason == "new_login":
                    raise HTTPException(
                        status_code=401,
                        detail="SESSION_REPLACED: Ada yang baru saja login ke akunmu di perangkat lain.",
                        headers={"X-Session-Replaced": "1"},
                    )
                return user
    return None


async def get_current_user_id(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> str:
    user = await resolve_user_from_request(request, db)
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Sesi tidak valid atau belum login. Silakan masuk terlebih dahulu.",
        )
    return user.id


async def claim_legacy_and_guest_data(
    db: AsyncSession,
    target_user_id: str,
    guest_id: str | None = None,
) -> None:
    """
    Claims any legacy records (user_id IS NULL) on new registration,
    and migrates Guest records (if a valid guest_id is provided) into the new account.
    """
    valid_guest_id = (
        guest_id.strip()
        if guest_id and guest_id.strip().startswith("guest_") and guest_id.strip() != target_user_id
        else None
    )
    source_ids: list[str | None] = [None]
    if valid_guest_id:
        source_ids.append(valid_guest_id)

    for model in (QuizSetDB, QuizAttemptDB, JourneyDB):
        for src in source_ids:
            cond = model.user_id.is_(None) if src is None else (model.user_id == src)
            await db.execute(update(model).where(cond).values(user_id=target_user_id))

    # For AppSettingsDB: only claim if target user has no settings row yet
    existing_target = await db.execute(
        select(AppSettingsDB).where(AppSettingsDB.user_id == target_user_id)
    )
    if not existing_target.scalar_one_or_none():
        for src in ([valid_guest_id] if valid_guest_id else []) + [None]:
            cond = AppSettingsDB.user_id.is_(None) if src is None else (AppSettingsDB.user_id == src)
            res = await db.execute(select(AppSettingsDB).where(cond).limit(1))
            row = res.scalar_one_or_none()
            if row:
                row.user_id = target_user_id
                break
