"""
voice_service.py
=================
Bridges to the Attempt 2 voice pipeline (Kokoro-82M TTS -> RVC v2
Hazza1/UltronV1), installed as the `ultron-voice-pipeline` local package
(`pip install -e ../../attempt_2`) with no sys.path or os.chdir hacks.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from pathlib import Path

from . import config

_imported = False
_generate_ultron_speech = None
_assets_present = None
_ModelAssetsMissing = None


class VoiceServiceError(RuntimeError):
    pass


@dataclass
class VoiceStatus:
    ready: bool
    # Empty when ready=True. Otherwise a specific, actionable reason -- never
    # a generic "assets not detected" fallback, so a missing Python package
    # is never confused with genuinely missing model weight files.
    detail: str = ""


def _ensure_imported() -> None:
    global _imported, _generate_ultron_speech, _assets_present, _ModelAssetsMissing
    if _imported:
        return

    try:
        from ultron_voice_pipeline.ultron_voice import generate_ultron_speech  # type: ignore
        from ultron_voice_pipeline.rvc_engine import assets_present, ModelAssetsMissing  # type: ignore
    except (ModuleNotFoundError, ImportError) as e:
        missing = getattr(e, "name", None) or str(e)
        attempt2_dir = config.ATTEMPT2_DIR
        req_hint = attempt2_dir / "requirements.txt"
        raise VoiceServiceError(
            f"The Attempt 2 voice pipeline or its Python dependencies are not installed in "
            f"this backend's environment (missing: {missing}). Fix:\n"
            f"  pip install -e \"{attempt2_dir}\"\n"
            f"  pip install -r \"{req_hint}\"\n"
            f"Original error: {e}"
        ) from e
    except Exception as e:  # noqa: BLE001
        raise VoiceServiceError(f"Failed to import the Attempt 2 voice pipeline: {e}") from e

    _generate_ultron_speech = generate_ultron_speech
    _assets_present = assets_present
    _ModelAssetsMissing = ModelAssetsMissing
    _imported = True


def voice_status() -> VoiceStatus:
    """Distinguishes the three ways voice generation can be unavailable:
    Attempt 2 not found, its Python dependencies missing (see _ensure_imported),
    or its dependencies present but its model weight files not downloaded yet.
    Callers should surface `detail` to the user instead of a generic message
    -- these three causes need three different fixes."""
    try:
        _ensure_imported()
    except VoiceServiceError as e:
        return VoiceStatus(ready=False, detail=str(e))
    if not bool(_assets_present()):
        return VoiceStatus(
            ready=False,
            detail=(
                "Attempt 2's Python dependencies are installed, but its model weight "
                "files (the RVC checkpoint / Kokoro assets) were not found. Run "
                "Attempt 2's one-time model setup (see its README / setup_models script) "
                "and confirm the files exist under its assets/ folder."
            ),
        )
    return VoiceStatus(ready=True)


def voice_assets_present() -> bool:
    """True once the (large, not-committed-to-git) RVC/Kokoro model files are
    in place AND the Python environment running this backend has Attempt 2's
    dependencies installed. Kept for backward compatibility -- prefer
    voice_status() when the caller can use the detailed reason."""
    return voice_status().ready


def generate_ultron_audio(text: str) -> Path:
    """Text -> Kokoro TTS -> RVC v2 UltronV1 -> a .wav file under
    backend/static/generated/, using Attempt 2's unmodified default (dry)
    settings. Returns the output path. Raises VoiceServiceError on any
    failure (missing assets, missing Attempt 2 dir, pipeline error)."""
    _ensure_imported()

    config.GENERATED_AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    out_path = config.GENERATED_AUDIO_DIR / f"{uuid.uuid4().hex}.wav"

    try:
        _generate_ultron_speech(text, out_path=str(out_path))
    except _ModelAssetsMissing as e:
        raise VoiceServiceError(str(e)) from e
    except Exception as e:  # noqa: BLE001
        raise VoiceServiceError(f"Voice generation failed: {e}") from e

    return out_path
