"""Tests for /api/health, /api/conversation/start, and live-mode startup checks."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.llm_service import LLMError, validate_llm_startup
from app.main import app


def test_health_and_start_report_mock_mode_and_voice_info():
    client = TestClient(app)

    health = client.get("/api/health")
    assert health.status_code == 200
    body = health.json()
    assert body["llm_mode"] == "mock"
    assert body["voice_approach"] == "kokoro_rvc"
    assert body["voice_version"] == "v01_spader_380e"

    start = client.post("/api/conversation/start")
    assert start.status_code == 200
    assert start.json()["llm_mode"] == "mock"


def test_health_and_start_report_live_mode_when_key_present(monkeypatch):
    monkeypatch.delenv("ULTRON_LLM_MODE", raising=False)
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-live-key")
    client = TestClient(app)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["llm_mode"] == "live"

    start = client.post("/api/conversation/start")
    assert start.status_code == 200
    assert start.json()["llm_mode"] == "live"


def test_live_mode_refuses_startup_when_key_missing(monkeypatch):
    monkeypatch.delenv("ULTRON_LLM_MODE", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr("app.llm_service.read_api_key", lambda _s=None: None)
    with pytest.raises(LLMError, match="missing or empty"):
        validate_llm_startup()
