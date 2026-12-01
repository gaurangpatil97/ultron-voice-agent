from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class StartConversationResponse(BaseModel):
    session_id: str
    voice_ready: bool  # whether the RVC/Kokoro model assets are actually in place
    voice_status_detail: str = ""  # empty when voice_ready=True; a specific,
    # actionable reason otherwise (missing pip package vs. missing model
    # weight files vs. Attempt 2 not found -- never a generic fallback)
    llm_mode: Literal["live", "mock"] = "mock"


class SendMessageRequest(BaseModel):
    session_id: str
    text: str = Field(..., min_length=1, max_length=2000)


class SendMessageResponse(BaseModel):
    session_id: str
    reply_text: str
    audio_url: str  # frontend fetches/plays this
    turn_index: int


class ErrorResponse(BaseModel):
    detail: str
