import re
import ssl
from urllib.parse import parse_qsl, quote, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import DATABASE_URL


def _sanitize_postgres_url(raw_url: str) -> tuple[str, str]:
    """
    Normalizes postgres:// / postgresql:// to postgresql+asyncpg://, safely URL-encodes
    passwords containing special characters (or accidental Supabase [...] brackets),
    and strips libpq-only query params that asyncpg rejects.
    """
    if raw_url.startswith("postgres://"):
        raw_url = "postgresql+asyncpg://" + raw_url[len("postgres://") :]
    elif raw_url.startswith("postgresql://") and "+asyncpg" not in raw_url:
        raw_url = "postgresql+asyncpg://" + raw_url[len("postgresql://") :]

    # Safely parse scheme://user:password@host... using rsplit on '@' in case password has @ or []
    m = re.match(r"^(postgresql\+asyncpg://)([^/]+)(/.*)?$", raw_url)
    if m:
        scheme_prefix, authority, rest = m.group(1), m.group(2), m.group(3) or ""
        if "@" in authority:
            userinfo, hostport = authority.rsplit("@", 1)
            if ":" in userinfo:
                user, password = userinfo.split(":", 1)
                # Strip accidental square brackets from Supabase's [YOUR-PASSWORD] placeholder
                if password.startswith("[") and password.endswith("]") and len(password) > 2:
                    password = password[1:-1]
                # Encode any raw special characters unless already percent-encoded
                safe_password = quote(password, safe="%")
                raw_url = f"{scheme_prefix}{user}:{safe_password}@{hostport}{rest}"

    parts = urlsplit(raw_url)
    query_pairs = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k.lower() not in {"sslmode", "channel_binding", "pgbouncer"}
    ]
    clean_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(query_pairs), parts.fragment)
    )
    return clean_url, (parts.hostname or "")


def _build_engine():
    raw_url = (DATABASE_URL or "").strip()

    if raw_url.startswith(("postgres://", "postgresql://", "postgresql+asyncpg://")):
        clean_url, hostname = _sanitize_postgres_url(raw_url)

        ssl_ctx = ssl.create_default_context()
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_NONE

        is_local = any(h in hostname for h in ("localhost", "127.0.0.1"))
        connect_args: dict = {"statement_cache_size": 0}
        if not is_local:
            connect_args["ssl"] = ssl_ctx

        return create_async_engine(
            clean_url,
            echo=False,
            future=True,
            pool_size=5,
            max_overflow=5,
            pool_pre_ping=True,
            connect_args=connect_args,
        )

    return create_async_engine(raw_url, echo=False, future=True)


engine = _build_engine()
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


class Base(DeclarativeBase):
    pass


async def get_db():
    async with AsyncSessionLocal() as session:
        yield session


async def init_db():
    from sqlalchemy import text
    from app.models import db_models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        is_pg = engine.dialect.name == "postgresql"
        if is_pg:
            await conn.execute(
                text("ALTER TABLE friendships ADD COLUMN IF NOT EXISTS status VARCHAR(24) DEFAULT 'accepted'")
            )
            await conn.execute(
                text("ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(48)")
            )
            await conn.execute(
                text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_username ON users (username)")
            )
            await conn.execute(
                text("ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS revoked_reason VARCHAR(64)")
            )
        else:
            for stmt in (
                "ALTER TABLE friendships ADD COLUMN status VARCHAR(24) DEFAULT 'accepted'",
                "ALTER TABLE users ADD COLUMN username VARCHAR(48)",
                "ALTER TABLE user_sessions ADD COLUMN revoked_reason VARCHAR(64)",
            ):
                try:
                    await conn.execute(text(stmt))
                except Exception:
                    pass
        for table in ("quiz_sets", "quiz_attempts", "app_settings"):
            if is_pg:
                await conn.execute(
                    text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS user_id VARCHAR(64)")
                )
            else:
                try:
                    await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN user_id VARCHAR(64)"))
                except Exception:
                    pass

    # Backfill unique usernames for any existing users without one
    import re
    import uuid
    from sqlalchemy import select
    async with AsyncSessionLocal() as session:
        rows = (
            await session.execute(
                select(db_models.UserDB).where(db_models.UserDB.username.is_(None))
            )
        ).scalars().all()
        if rows:
            for u in rows:
                slug = re.sub(r"[^a-z0-9_]", "", (u.display_name or "").lower().replace(" ", "_"))
                if len(slug) < 3:
                    slug = "pelajar"
                u.username = f"{slug[:20]}_{uuid.uuid4().hex[:4]}"
            await session.commit()
