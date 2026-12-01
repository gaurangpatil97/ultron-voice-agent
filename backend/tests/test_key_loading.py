"""Tests for config.yaml loading, strict Pydantic validation, and .env key reading."""
from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.settings import get_settings, load_settings, read_api_key


def _write_min_config(path: Path, extra_root: str = "") -> Path:
    path.write_text(
        f"""
server:
  backend_host: "127.0.0.1"
  backend_port: 8000
  frontend_port: 3000
  cors_origins: ["http://localhost:3000"]
llm:
  mode: "live"
  provider: "openai"
  model: "gpt-4o-mini"
  base_url: null
  api_key_env: "OPENAI_API_KEY"
  temperature: 0.9
  max_tokens: 220
  timeout: 30.0
voice:
  approach: "kokoro_rvc"
  version: "v01_spader_380e"
  device: "auto"
  post_fx:
    reverb_mix: 0.0
  overrides: {{}}
conversation:
  max_history_messages: 20
  max_user_message_chars: 2000
paths:
  models_dir: "models"
  shared_models_dir: "models/_shared"
  audio_dir: "audio"
{extra_root}
""".strip()
        + "\n",
        encoding="utf-8",
    )
    return path


def test_default_config_loads_cleanly():
    s = get_settings()
    assert s.llm.model == "gpt-4o-mini"
    assert s.voice.approach == "kokoro_rvc"
    assert s.voice.version == "v01_spader_380e"
    assert s.conversation.max_history_messages == 20
    assert s.conversation.max_user_message_chars == 2000


def test_unknown_config_key_fails_loudly(tmp_path: Path):
    cfg = _write_min_config(tmp_path / "bad.yaml", extra_root="typo_key: 123\n")
    with pytest.raises(ValidationError):
        load_settings(config_path=cfg, env_path=tmp_path / ".env")


def test_missing_voice_version_fails_loudly(tmp_path: Path):
    cfg = tmp_path / "bad_ver.yaml"
    _write_min_config(cfg)
    cfg.write_text(
        cfg.read_text(encoding="utf-8").replace("v01_spader_380e", "v99_missing"),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="does not exist"):
        load_settings(config_path=cfg, env_path=tmp_path / ".env")


def test_reads_key_from_dotenv_env_var(tmp_path: Path, monkeypatch):
    cfg = _write_min_config(tmp_path / "config.yaml")
    env_file = tmp_path / ".env"
    env_file.write_text("OPENAI_API_KEY=sk-from-dotenv-test\n", encoding="utf-8")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    s = load_settings(config_path=cfg, env_path=env_file)
    assert read_api_key(s) == "sk-from-dotenv-test"


def test_missing_key_returns_none(tmp_path: Path, monkeypatch):
    cfg = _write_min_config(tmp_path / "config.yaml")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    s = load_settings(config_path=cfg, env_path=tmp_path / "missing.env")
    assert read_api_key(s) is None
