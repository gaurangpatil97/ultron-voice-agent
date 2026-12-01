"""
settings.py
===========
Loads and strictly validates root `config.yaml` + `.env` secrets via Pydantic v2
(`extra="forbid"`). Fails loudly on bad values, unknown keys, missing version
folders, or invalid `model.yaml`. Missing binary weight files or ffmpeg do NOT
prevent startup -- `voice_service` surfaces those via `voice_ready: false`.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, Field, model_validator

from voice_engine.registry import get_approach_adapter

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG_PATH = PROJECT_ROOT / "config.yaml"
DEFAULT_ENV_PATH = PROJECT_ROOT / ".env"


class ServerConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    backend_host: str = "127.0.0.1"
    backend_port: int = Field(default=8000, ge=1, le=65535)
    frontend_port: int = Field(default=3000, ge=1, le=65535)
    cors_origins: list[str] = Field(
        default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"]
    )


class LLMConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: Literal["live", "mock"] = "live"
    provider: Literal["openai"] = "openai"
    model: str = Field(default="gpt-4o-mini", min_length=1)
    base_url: str | None = None
    api_key_env: str = Field(default="OPENAI_API_KEY", min_length=1)
    temperature: float = Field(default=0.9, ge=0.0, le=2.0)
    max_tokens: int = Field(default=220, ge=1, le=16384)
    timeout: float = Field(default=30.0, gt=0.0)


class PostFXConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reverb_mix: float = Field(default=0.0, ge=0.0, le=1.0)


class VoiceConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approach: str = Field(default="kokoro_rvc", min_length=1)
    version: str = Field(default="v01_spader_380e", min_length=1)
    device: str = "auto"
    post_fx: PostFXConfig = Field(default_factory=PostFXConfig)
    overrides: dict[str, Any] = Field(default_factory=dict)


class ConversationConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_history_messages: int = Field(default=20, ge=1, le=200)
    max_user_message_chars: int = Field(default=2000, ge=1, le=50000)


class PathsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    models_dir: str = "models"
    shared_models_dir: str = "models/_shared"
    audio_dir: str = "audio"


class AppSettings(BaseModel):
    model_config = ConfigDict(extra="forbid")

    server: ServerConfig
    llm: LLMConfig
    voice: VoiceConfig
    conversation: ConversationConfig
    paths: PathsConfig

    root_dir: Path = Field(default=PROJECT_ROOT, exclude=True)
    env_file: Path = Field(default=DEFAULT_ENV_PATH, exclude=True)

    @property
    def models_dir(self) -> Path:
        p = Path(self.paths.models_dir)
        return p if p.is_absolute() else (self.root_dir / p).resolve()

    @property
    def shared_models_dir(self) -> Path:
        p = Path(self.paths.shared_models_dir)
        return p if p.is_absolute() else (self.root_dir / p).resolve()

    @property
    def audio_dir(self) -> Path:
        p = Path(self.paths.audio_dir)
        return p if p.is_absolute() else (self.root_dir / p).resolve()

    @property
    def runtime_audio_dir(self) -> Path:
        return (self.audio_dir / "runtime").resolve()

    @model_validator(mode="after")
    def _validate_voice_manifest(self) -> "AppSettings":
        # Validates that approach exists, version folder exists, and model.yaml
        # conforms to schema -- fails loudly on typos/missing version folders,
        # while allowing missing weight binaries (handled gracefully via voice_ready).
        get_approach_adapter(self.voice.approach)
        version_dir = self.models_dir / self.voice.approach / self.voice.version
        if not version_dir.is_dir():
            raise ValueError(
                f"Voice version folder does not exist: {version_dir}"
            )
        # Instantiating the adapter validates model.yaml strictly without loading weights
        cls = get_approach_adapter(self.voice.approach)
        cls(
            version_dir=version_dir,
            shared_dir=self.shared_models_dir,
            device=self.voice.device,
            post_reverb_mix=self.voice.post_fx.reverb_mix,
            overrides=self.voice.overrides,
        )
        return self


def load_settings(
    config_path: Path | None = None,
    env_path: Path | None = None,
) -> AppSettings:
    root = PROJECT_ROOT
    cfg_file = Path(
        config_path or os.environ.get("ULTRON_CONFIG_PATH") or DEFAULT_CONFIG_PATH
    ).resolve()
    env_file = Path(env_path or DEFAULT_ENV_PATH).resolve()

    if not cfg_file.is_file():
        raise FileNotFoundError(f"Configuration file not found: {cfg_file}")

    load_dotenv(env_file, override=False)
    raw = yaml.safe_load(cfg_file.read_text(encoding="utf-8")) or {}
    if not isinstance(raw, dict):
        raise ValueError(f"Configuration root in {cfg_file} must be a mapping.")

    return AppSettings.model_validate({**raw, "root_dir": root, "env_file": env_file})


@lru_cache(maxsize=1)
def get_settings() -> AppSettings:
    return load_settings()


def reset_settings_cache() -> None:
    get_settings.cache_clear()


def read_api_key(settings: AppSettings | None = None) -> str | None:
    s = settings or get_settings()
    load_dotenv(s.env_file, override=False)
    key = os.environ.get(s.llm.api_key_env, "").strip()
    return key or None
