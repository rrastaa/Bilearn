import re
import uuid
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import delete, select, update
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
    username: str | None = None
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
    email: str = ""
    identifier: str | None = None
    password: str
    guest_id: str | None = None


class GuestRequest(BaseModel):
    guest_id: str | None = None
    display_name: str | None = None


class UpdateProfileRequest(BaseModel):
    display_name: str | None = None
    username: str | None = None
    email: str | None = None
    avatar_url: str | None = None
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
        username=u.username,
        email=u.email,
        display_name=u.display_name,
        provider=u.provider,
        avatar_url=u.avatar_url,
        is_guest=u.provider == "guest",
    )


async def generate_unique_username(db: AsyncSession, seed_name: str) -> str:
    slug = re.sub(r"[^a-z0-9_]", "", (seed_name or "").lower().replace(" ", "_"))
    if len(slug) < 3:
        slug = "pelajar"
    slug = slug[:20]
    for _ in range(8):
        candidate = f"{slug}_{uuid.uuid4().hex[:4]}"
        dup = (await db.execute(select(UserDB.id).where(UserDB.username == candidate))).scalar_one_or_none()
        if not dup:
            return candidate
    return f"user_{uuid.uuid4().hex[:8]}"


async def _create_persistent_session(db: AsyncSession, user_id: str) -> str:
    # Single-active-session: mark previous active sessions as replaced by new login
    await db.execute(
        update(UserSessionDB)
        .where(UserSessionDB.user_id == user_id, UserSessionDB.revoked_reason.is_(None))
        .values(revoked_reason="new_login")
    )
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
    dname = payload.display_name.strip() or email_clean.split("@")[0]
    uname = await generate_unique_username(db, dname)
    user = UserDB(
        id=user_id,
        username=uname,
        email=email_clean,
        display_name=dname,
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
    raw_id = (payload.identifier or payload.email or "").strip().lower()
    if not raw_id:
        raise HTTPException(status_code=400, detail="Masukkan email atau username.")

    if "@" in raw_id and not raw_id.startswith("@"):
        res = await db.execute(select(UserDB).where(UserDB.email == raw_id))
    else:
        uname = raw_id.lstrip("@")
        res = await db.execute(
            select(UserDB).where(UserDB.username == uname, UserDB.provider != "guest")
        )
    user = res.scalar_one_or_none()

    if user and not user.password_hash:
        raise HTTPException(
            status_code=401,
            detail="Akun ini terdaftar lewat Google. Masuk dengan Google atau atur password di Pengaturan.",
        )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email/username atau password salah.")

    if payload.guest_id:
        await claim_legacy_and_guest_data(db, user.id, payload.guest_id)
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
        dname = (payload.display_name or "").strip() or "Tamu"
        uname = await generate_unique_username(db, dname)
        user = UserDB(
            id=guest_id,
            username=uname,
            email=None,
            display_name=dname,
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
        uname = await generate_unique_username(db, name)
        user = UserDB(
            id=f"usr_{uuid.uuid4().hex[:16]}",
            username=uname,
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

    if payload.username is not None:
        uname_clean = payload.username.strip().lstrip("@").lower()
        if uname_clean:
            if not re.fullmatch(r"[a-z0-9_]{3,32}", uname_clean):
                raise HTTPException(
                    status_code=400,
                    detail="Username harus 3–32 karakter (huruf kecil, angka, atau underscore).",
                )
            if uname_clean != user.username:
                dup = await db.execute(select(UserDB).where(UserDB.username == uname_clean))
                if dup.scalar_one_or_none():
                    raise HTTPException(status_code=409, detail="Username sudah dipakai pengguna lain.")
                user.username = uname_clean

    if payload.avatar_url is not None:
        user.avatar_url = payload.avatar_url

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
