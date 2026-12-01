"""
Full-loop tests using the mock LLM client (see conftest.py:
ULTRON_LLM_MODE=mock is forced for the whole suite -- $0 spent). These
exercise everything EXCEPT the real OpenAI network call: session
creation, multi-turn history, personality-prompt wiring, and -- using the
real Attempt 2 model assets already present in this sandbox -- the actual
Kokoro->RVC voice pipeline producing a real, valid .wav file.
"""
from __future__ import annotations

import wave
from pathlib import Path

from app import conversation as conv
from app.voice_service import voice_assets_present


def test_create_session_returns_unique_ids():
    s1 = conv.create_session()
    s2 = conv.create_session()
    assert s1.session_id != s2.session_id
    assert conv.get_session(s1.session_id) is s1


def test_single_turn_produces_reply_and_real_wav():
    assert voice_assets_present(), "Attempt 2 model assets must be present in this sandbox for this test"

    session = conv.create_session()
    result = conv.handle_user_text_turn(session.session_id, "Hello. Who are you?")

    assert result.reply_text
    assert result.session_id == session.session_id

    wav_path = Path(result.audio_path)
    assert wav_path.is_file()
    assert wav_path.stat().st_size > 1000

    with wave.open(str(wav_path), "rb") as w:
        assert w.getnframes() > 0
        assert w.getnchannels() >= 1
        assert w.getframerate() > 0


def test_multi_turn_preserves_history_and_context():
    session = conv.create_session()

    conv.handle_user_text_turn(session.session_id, "My name is Alex.")
    conv.handle_user_text_turn(session.session_id, "What is 2 plus 2?")
    result = conv.handle_user_text_turn(session.session_id, "Say something else.")

    # user+assistant pairs for 3 turns = 6 history entries
    assert len(session.history) == 6
    assert session.history[0] == {"role": "user", "content": "My name is Alex."}
    assert session.history[-2]["role"] == "user"
    assert session.history[-1]["role"] == "assistant"
    assert result.reply_text  # third reply produced fine with history present


def test_unknown_session_raises():
    import pytest

    with pytest.raises(conv.SessionNotFound):
        conv.get_session("does-not-exist")


def test_empty_message_rejected():
    import pytest

    session = conv.create_session()
    with pytest.raises(conv.ConversationError):
        conv.handle_user_text_turn(session.session_id, "   ")


def test_history_trims_to_configured_max(monkeypatch):
    from app import config as cfg

    # Each real turn round-trips the full voice pipeline, so rather than
    # burning ~20 real generations to exercise the production limit, drop
    # the cap to something a handful of turns can exceed -- same logic,
    # much cheaper to test.
    monkeypatch.setattr(cfg, "MAX_HISTORY_MESSAGES", 4)

    session = conv.create_session()
    for i in range(5):  # 5 turns = 10 history entries, comfortably over the cap of 4
        conv.handle_user_text_turn(session.session_id, f"Message number {i}.")

    assert len(session.history) <= 4


def test_voice_failure_does_not_mutate_session_history(monkeypatch):
    import pytest
    from app.voice_service import VoiceServiceError

    def _boom(_text: str):
        raise VoiceServiceError("synthetic voice failure")

    monkeypatch.setattr(conv, "generate_ultron_audio", _boom)

    session = conv.create_session()
    with pytest.raises(conv.ConversationError, match="Voice generation failed"):
        conv.handle_user_text_turn(session.session_id, "This should not stick in history.")

    assert session.history == []
    assert session.total_llm_calls == 0
    assert session.total_tokens_estimate == 0
