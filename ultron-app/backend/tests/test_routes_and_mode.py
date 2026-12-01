"""Tests for /api/health and /api/conversation/start llm_mode reporting."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_health_and_start_report_mock_mode_when_forced():
    client = TestClient(app)

    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["llm_mode"] == "mock"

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
