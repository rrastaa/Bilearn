from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import auth, documents, friends, journeys, quizzes, settings
from app.core.config import FRONTEND_URL, IMAGES_DIR
from app.core.database import init_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    yield


app = FastAPI(title="Bilearn API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL, "http://localhost:3000", "http://127.0.0.1:3000"],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/storage/images", StaticFiles(directory=str(IMAGES_DIR)), name="images")

app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(quizzes.router)
app.include_router(journeys.router)
app.include_router(settings.router)
app.include_router(friends.router)


@app.get("/api/health")
async def health():
    return {"status": "ok", "app": "Bilearn"}
