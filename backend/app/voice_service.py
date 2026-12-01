"""
voice_service.py
=================
Bridges the FastAPI backend to the `voice_engine` package using the active
approach/version configured in root `config.yaml`.
"""
from __future__ import annotations

import shutil
import uuid
from dataclasses import dataclass
from pathlib import Path

from voice_engine import check_voice_assets, load_voice
from voice_engine.approaches.kokoro_rvc.rvc_engine import ModelAssetsMissing

from .settings import get_settings


class VoiceServiceError(RuntimeError):
    pass


@dataclass
class VoiceStatus:
    ready: bool
    detail: str = ""


def voice_status() -> VoiceStatus:
    settings = get_settings()
    if shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None:
        return VoiceStatus(
            ready=False,
            detail=(
                "ffmpeg and/or ffprobe were not found on PATH. Install ffmpeg "
                "(e.g. `winget install ffmpeg`) and restart."
            ),
        )
    ready, detail = check_voice_assets(
        settings.voice.approach,
        settings.voice.version,
        models_dir=settings.models_dir,
        shared_dir=settings.shared_models_dir,
    )
    return VoiceStatus(ready=ready, detail=detail)


def voice_assets_present() -> bool:
    return voice_status().ready


def generate_ultron_audio(text: str) -> Path:
    settings = get_settings()
    settings.runtime_audio_dir.mkdir(parents=True, exist_ok=True)
    out_path = settings.runtime_audio_dir / f"{uuid.uuid4().hex}.wav"

    try:
        adapter = load_voice(
            settings.voice.approach,
            settings.voice.version,
            models_dir=settings.models_dir,
            shared_dir=settings.shared_models_dir,
            device=settings.voice.device,
            post_reverb_mix=settings.voice.post_fx.reverb_mix,
            overrides=settings.voice.overrides,
        )
        adapter.synthesize(text, out_path=out_path)
    except ModelAssetsMissing as e:
        raise VoiceServiceError(str(e)) from e
    except Exception as e:  # noqa: BLE001
        raise VoiceServiceError(f"Voice generation failed: {e}") from e

    return out_path
