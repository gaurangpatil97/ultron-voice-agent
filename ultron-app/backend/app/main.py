from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import config
from .llm_service import get_llm_mode
from .routes import audio, conversation
from .voice_service import voice_assets_present

app = FastAPI(title="Ultron Conversational Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(conversation.router)
app.include_router(audio.router)


@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "voice_assets_present": voice_assets_present(),
        "openai_key_present": config.read_openai_api_key() is not None,
        "llm_mode": get_llm_mode(),
    }
