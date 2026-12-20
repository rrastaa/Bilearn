import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    claim_legacy_and_guest_data,
    generate_session_token,
    hash_password,
    resolve_user_from_request,
    verify_password,
)
from app.core.config import (
    APPLE_CLIENT_ID,
    GOOGLE_CLIENT_ID,
    SUPABASE_ANON_KEY,
    SUPABASE_URL,
)
from app.core.database import get_db
from app.models.db_models import UserDB, UserSessionDB

router = APIRouter(prefix="/api/auth", tags=["auth"])


class UserOut(BaseModel):
    id: str
    email: str | None = None
    display_name: str
    provider: str
    avatar_url: str | None = None
    is_guest: bool = False


class AuthResponse(BaseModel):
    token: str
    user: UserOut


class RegisterRequest(BaseModel):
    email: str
    display_name: str
    password: str
    guest_id: str | None = None


class LoginRequest(BaseModel):
    email: str
    password: str
    guest_id: str | None = None


class GuestRequest(BaseModel):
    guest_id: str | None = None
    display_name: str | None = None


class UpdateProfileRequest(BaseModel):
    display_name: str | None = None
    email: str | None = None
    current_password: str | None = None
    new_password: str | None = None


class OAuthTokenRequest(BaseModel):
    id_token: str | None = None
    access_token: str | None = None
    email: str | None = None
    display_name: str | None = None
    guest_id: str | None = None


def _to_user_out(u: UserDB) -> UserOut:
    return UserOut(
        id=u.id,
        email=u.email,
        display_name=u.display_name,
        provider=u.provider,
        avatar_url=u.avatar_url,
        is_guest=u.provider == "guest",
    )


async def _create_persistent_session(db: AsyncSession, user_id: str) -> str:
    token = generate_session_token()
    db.add(UserSessionDB(token=token, user_id=user_id))
    return token


@router.get("/providers")
async def get_auth_providers():
    return {
        "google_configured": bool(GOOGLE_CLIENT_ID or (SUPABASE_URL and SUPABASE_ANON_KEY)),
        "apple_configured": bool(APPLE_CLIENT_ID or (SUPABASE_URL and SUPABASE_ANON_KEY)),
        "google_client_id": GOOGLE_CLIENT_ID,
        "apple_client_id": APPLE_CLIENT_ID,
        "supabase_url": SUPABASE_URL,
    }


@router.post("/register", response_model=AuthResponse)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    email_clean = payload.email.strip().lower()
    if not email_clean or "@" not in email_clean:
        raise HTTPException(status_code=400, detail="Format email tidak valid.")
    if len(payload.password) < 6:
        raise HTTPException(status_code=400, detail="Password minimal 6 karakter.")

    existing = await db.execute(select(UserDB).where(UserDB.email == email_clean))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email sudah terdaftar. Silakan masuk.")

    user_id = f"usr_{uuid.uuid4().hex[:16]}"
    user = UserDB(
        id=user_id,
        email=email_clean,
        display_name=payload.display_name.strip() or email_clean.split("@")[0],
        password_hash=hash_password(payload.password),
        provider="email",
    )
    db.add(user)
    await db.flush()

    await claim_legacy_and_guest_data(db, user_id, payload.guest_id)
    token = await _create_persistent_session(db, user_id)
    await db.commit()
    await db.refresh(user)
    return AuthResponse(token=token, user=_to_user_out(user))


@router.post("/login", response_model=AuthResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    email_clean = payload.email.strip().lower()
    res = await db.execute(select(UserDB).where(UserDB.email == email_clean))
    user = res.scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email atau password salah.")

    token = await _create_persistent_session(db, user.id)
    await db.commit()
    return AuthResponse(token=token, user=_to_user_out(user))


@router.post("/guest", response_model=AuthResponse)
async def login_guest(payload: GuestRequest, db: AsyncSession = Depends(get_db)):
    guest_id = (payload.guest_id or "").strip()
    if not guest_id or not guest_id.startswith("guest_"):
        guest_id = f"guest_{uuid.uuid4().hex[:16]}"

    res = await db.execute(select(UserDB).where(UserDB.id == guest_id))
    user = res.scalar_one_or_none()
    if not user:
        user = UserDB(
            id=guest_id,
            email=None,
            display_name=(payload.display_name or "").strip() or "Tamu",
            password_hash=None,
            provider="guest",
        )
        db.add(user)
        await db.flush()

    token = await _create_persistent_session(db, user.id)
    await db.commit()
    await db.refresh(user)
    return AuthResponse(token=token, user=_to_user_out(user))


@router.post("/oauth/{provider}", response_model=AuthResponse)
async def oauth_login(
    provider: str,
    payload: OAuthTokenRequest,
    db: AsyncSession = Depends(get_db),
):
    if provider not in ("google", "apple"):
        raise HTTPException(status_code=400, detail="Provider OAuth tidak didukung.")

    # Verify via Google tokeninfo or Supabase Auth if configured
    if provider == "google" and GOOGLE_CLIENT_ID and payload.id_token:
        import httpx

        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(
                "https://oauth2.googleapis.com/tokeninfo",
                params={"id_token": payload.id_token},
            )
            if r.status_code != 200:
                raise HTTPException(status_code=401, detail="Token Google tidak valid.")
            info = r.json()
            if info.get("aud") != GOOGLE_CLIENT_ID:
                raise HTTPException(status_code=401, detail="Google Client ID tidak cocok.")
            email_clean = (info.get("email") or "").strip().lower()
            sub = info.get("sub")
            name = info.get("name") or email_clean.split("@")[0]
            avatar = info.get("picture")
    elif SUPABASE_URL and SUPABASE_ANON_KEY and payload.access_token:
        import httpx

        async with httpx.AsyncClient(timeout=10.0) as client:
            r = await client.get(
                f"{SUPABASE_URL.rstrip('/')}/auth/v1/user",
                headers={
                    "Authorization": f"Bearer {payload.access_token}",
                    "apikey": SUPABASE_ANON_KEY,
                },
            )
            if r.status_code != 200:
                raise HTTPException(status_code=401, detail="Token OAuth Supabase tidak valid.")
            info = r.json()
            email_clean = (info.get("email") or "").strip().lower()
            sub = info.get("id")
            meta = info.get("user_metadata") or {}
            name = meta.get("full_name") or meta.get("name") or (email_clean.split("@")[0] if email_clean else "Pelajar")
            avatar = meta.get("avatar_url")
    else:
        raise HTTPException(
            status_code=501,
            detail=(
                f"Login {provider.title()} belum dikonfigurasi di backend/.env "
                f"(tambahkan {'GOOGLE_CLIENT_ID' if provider == 'google' else 'APPLE_CLIENT_ID'} "
                f"atau SUPABASE_URL + SUPABASE_ANON_KEY)."
            ),
        )

    res = await db.execute(
        select(UserDB).where(
            (UserDB.provider_sub == sub if sub else False)
            | (UserDB.email == email_clean if email_clean else False)
        )
    )
    user = res.scalar_one_or_none()
    is_new_user = user is None
    if not user:
        user = UserDB(
            id=f"usr_{uuid.uuid4().hex[:16]}",
            email=email_clean or None,
            display_name=name,
            provider=provider,
            provider_sub=sub,
            avatar_url=avatar,
        )
        db.add(user)
        await db.flush()
    else:
        if avatar and not user.avatar_url:
            user.avatar_url = avatar

    if is_new_user:
        await claim_legacy_and_guest_data(db, user.id, payload.guest_id)
    token = await _create_persistent_session(db, user.id)
    await db.commit()
    await db.refresh(user)
    return AuthResponse(token=token, user=_to_user_out(user))


@router.get("/me", response_model=UserOut)
async def get_me(request: Request, db: AsyncSession = Depends(get_db)):
    user = await resolve_user_from_request(request, db)
    if not user:
        raise HTTPException(status_code=401, detail="Belum login.")
    return _to_user_out(user)


@router.put("/me", response_model=UserOut)
async def update_me(
    payload: UpdateProfileRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    user = await resolve_user_from_request(request, db)
    if not user:
        raise HTTPException(status_code=401, detail="Belum login.")

    if payload.display_name is not None:
        cleaned = payload.display_name.strip()
        if cleaned:
            user.display_name = cleaned

    if payload.email is not None and user.provider == "email":
        email_clean = payload.email.strip().lower()
        if email_clean and email_clean != user.email:
            dup = await db.execute(select(UserDB).where(UserDB.email == email_clean))
            if dup.scalar_one_or_none():
                raise HTTPException(status_code=409, detail="Email sudah digunakan akun lain.")
            user.email = email_clean

    if payload.new_password:
        if user.provider != "email":
            raise HTTPException(status_code=400, detail="Akun ini tidak memakai password lokal.")
        if len(payload.new_password) < 6:
            raise HTTPException(status_code=400, detail="Password baru minimal 6 karakter.")
        if user.password_hash and not verify_password(payload.current_password or "", user.password_hash):
            raise HTTPException(status_code=401, detail="Password saat ini salah.")
        user.password_hash = hash_password(payload.new_password)

    await db.commit()
    await db.refresh(user)
    return _to_user_out(user)


@router.post("/logout")
async def logout(request: Request, db: AsyncSession = Depends(get_db)):
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        token = auth_header[7:].strip()
        if token:
            await db.execute(delete(UserSessionDB).where(UserSessionDB.token == token))
            await db.commit()
    return {"status": "ok"}
