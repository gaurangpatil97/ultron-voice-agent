"""
conversation.py
================
Session/history state and the one core function
(`handle_user_text_turn`) that a route calls. Kept input-agnostic on
purpose: today only a text endpoint calls it, but a future microphone/
speech-to-text endpoint would transcribe audio to text and call the exact
same function -- nothing here needs to change to add that.

Storage is in-memory (a process-lifetime dict). That's the right amount of
persistence for a first complete build; swapping in Redis/a DB later only
touches this module.
"""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field

from . import config
from .llm_service import get_llm_client, LLMError, LLMUsage
from .personality import build_messages
from .voice_service import generate_ultron_audio, VoiceServiceError


class ConversationError(RuntimeError):
    pass


class SessionNotFound(ConversationError):
    pass


@dataclass
class Session:
    session_id: str
    history: list[dict] = field(default_factory=list)  # [{role, content}, ...] user/assistant only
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


def _trim_history(history: list[dict]) -> list[dict]:
    if len(history) <= config.MAX_HISTORY_MESSAGES:
        return history
    return history[-config.MAX_HISTORY_MESSAGES:]


@dataclass
class TurnResult:
    reply_text: str
    audio_path: str  # absolute filesystem path to the generated wav
    session_id: str
    usage: LLMUsage


def handle_user_text_turn(session_id: str, user_text: str) -> TurnResult:
    """The single entry point: user text in, (Ultron reply text + generated
    wav path) out, with conversation history updated. A future
    handle_user_audio_turn(session_id, audio_bytes) would just transcribe
    audio_bytes to text and call this."""
    if not user_text or not user_text.strip():
        raise ConversationError("Message text must not be empty.")

    session = get_session(session_id)
    # session.history is already <= MAX_HISTORY_MESSAGES on entry (trimmed at
    # the end of the previous turn, below), so the LLM sees at most that many
    # prior turns plus the new user message.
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

    # Only commit history and usage counters once both LLM and voice generation
    # succeed, so a failed turn leaves session state untouched on retry.
    session.history.append({"role": "user", "content": user_text})
    session.history.append({"role": "assistant", "content": reply_text})
    session.history = _trim_history(session.history)
    session.last_active_at = time.time()
    session.total_llm_calls += 1
    session.total_tokens_estimate += usage.total_tokens

    return TurnResult(
        reply_text=reply_text,
        audio_path=str(audio_path),
        session_id=session_id,
        usage=usage,
    )
