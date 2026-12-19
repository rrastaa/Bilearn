import json
from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import (
    CUSTOM_OPENAI_API_KEY,
    CUSTOM_OPENAI_BASE_URL,
    GEMINI_API_KEY,
    GROQ_API_KEY,
    OPENROUTER_API_KEY,
)
from app.core.database import get_db
from app.models.db_models import AppSettingsDB
from app.models.schemas import AppSettings
from app.services.ai_engine import PROVIDER_CATALOG

router = APIRouter(prefix="/api/settings", tags=["settings"])


async def load_app_settings(db: AsyncSession) -> AppSettings:
    result = await db.execute(select(AppSettingsDB).where(AppSettingsDB.id == 1))
    row = result.scalar_one_or_none()
    if not row:
        return AppSettings()
    try:
        data = json.loads(row.settings_json or "{}")
        return AppSettings(**data)
    except Exception:
        return AppSettings()


@router.get("", response_model=AppSettings)
async def get_settings(db: AsyncSession = Depends(get_db)):
    return await load_app_settings(db)


@router.put("", response_model=AppSettings)
async def update_settings(payload: AppSettings, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(AppSettingsDB).where(AppSettingsDB.id == 1))
    row = result.scalar_one_or_none()
    serialized = payload.model_dump_json()
    if row:
        row.settings_json = serialized
    else:
        row = AppSettingsDB(id=1, settings_json=serialized)
        db.add(row)
    await db.commit()
    return payload


@router.get("/providers")
async def get_providers():
    return {
        "providers": PROVIDER_CATALOG,
        "env_configured": {
            "gemini": bool(GEMINI_API_KEY),
            "groq": bool(GROQ_API_KEY),
            "openrouter": bool(OPENROUTER_API_KEY),
            "ollama": True,
            "custom": bool(CUSTOM_OPENAI_API_KEY and CUSTOM_OPENAI_BASE_URL),
        },
    }
