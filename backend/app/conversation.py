"""
conversation.py
================
Session/history state and the core turn function (`handle_user_text_turn`).
"""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field

from .llm_service import LLMError, LLMUsage, get_llm_client
from .personality import build_messages
from .settings import get_settings
from .voice_service import VoiceServiceError, generate_ultron_audio


class ConversationError(RuntimeError):
    pass


class SessionNotFound(ConversationError):
    pass


@dataclass
class Session:
    session_id: str
    history: list[dict] = field(default_factory=list)
    created_at: float = field(default_factory=time.time)
    last_active_at: float = field(default_factory=time.time)
    total_llm_calls: int = 0
    total_tokens_estimate: int = 0


_sessions: dict[str, Session] = {}


def create_session() -> Session:
    session_id = uuid.uuid4().hex
    session = Session(session_id=session_id)
    _sessions[session_id] = session
    return session


def get_session(session_id: str) -> Session:
    session = _sessions.get(session_id)
    if session is None:
        raise SessionNotFound(f"Unknown session_id: {session_id}")
    return session


def _trim_history(history: list[dict], max_messages: int) -> list[dict]:
    if len(history) <= max_messages:
        return history
    return history[-max_messages:]


@dataclass
class TurnResult:
    reply_text: str
    audio_path: str
    session_id: str
    usage: LLMUsage


def handle_user_text_turn(session_id: str, user_text: str) -> TurnResult:
    settings = get_settings()
    if not user_text or not user_text.strip():
        raise ConversationError("Message text must not be empty.")
    if len(user_text) > settings.conversation.max_user_message_chars:
        raise ConversationError(
            f"Message exceeds maximum length of {settings.conversation.max_user_message_chars} characters."
        )

    session = get_session(session_id)
    messages = build_messages(session.history, user_text)

    client = get_llm_client()
    try:
        reply_text, usage = client.complete(messages)
    except LLMError as e:
        raise ConversationError(str(e)) from e

    if not reply_text:
        reply_text = "..."

    try:
        audio_path = generate_ultron_audio(reply_text)
    except VoiceServiceError as e:
        raise ConversationError(f"Voice generation failed: {e}") from e

    session.history.append({"role": "user", "content": user_text})
    session.history.append({"role": "assistant", "content": reply_text})
    session.history = _trim_history(
        session.history, settings.conversation.max_history_messages
    )
    session.last_active_at = time.time()
    session.total_llm_calls += 1
    session.total_tokens_estimate += usage.total_tokens

    return TurnResult(
        reply_text=reply_text,
        audio_path=str(audio_path),
        session_id=session_id,
        usage=usage,
    )
