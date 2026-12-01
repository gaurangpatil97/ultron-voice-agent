from __future__ import annotations

from fastapi import APIRouter, HTTPException

from .. import conversation as conv
from ..llm_service import get_llm_mode
from ..schemas import (
    SendMessageRequest,
    SendMessageResponse,
    StartConversationResponse,
)
from ..voice_service import voice_status

router = APIRouter(prefix="/api/conversation", tags=["conversation"])


@router.post("/start", response_model=StartConversationResponse)
def start_conversation() -> StartConversationResponse:
    session = conv.create_session()
    status = voice_status()
    return StartConversationResponse(
        session_id=session.session_id,
        voice_ready=status.ready,
        voice_status_detail=status.detail,
        llm_mode=get_llm_mode(),
    )


@router.post("/message", response_model=SendMessageResponse)
def send_message(payload: SendMessageRequest) -> SendMessageResponse:
    try:
        result = conv.handle_user_text_turn(payload.session_id, payload.text)
    except conv.SessionNotFound as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except conv.ConversationError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    from pathlib import Path

    filename = Path(result.audio_path).name
    session = conv.get_session(payload.session_id)

    return SendMessageResponse(
        session_id=result.session_id,
        reply_text=result.reply_text,
        audio_url=f"/api/audio/{filename}",
        turn_index=session.total_llm_calls,
    )
