from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .llm_service import get_llm_mode, validate_llm_startup
from .routes import audio, conversation
from .settings import get_settings, read_api_key
from .voice_service import voice_assets_present

_settings = get_settings()


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    # Fail loudly at startup on missing API key when llm.mode is "live"
    validate_llm_startup()
    yield


app = FastAPI(title="Ultron Conversational Backend", lifespan=_lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_settings.server.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(conversation.router)
app.include_router(audio.router)


@app.get("/api/health")
def health() -> dict:
    s = get_settings()
    return {
        "status": "ok",
        "voice_assets_present": voice_assets_present(),
        "voice_approach": s.voice.approach,
        "voice_version": s.voice.version,
        "openai_key_present": read_api_key(s) is not None,
        "llm_mode": get_llm_mode(),
    }
