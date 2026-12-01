"""
voice_service.py
=================
Bridges to the EXISTING, FROZEN Attempt 2 voice pipeline
(Kokoro-82M TTS -> RVC v2 Hazza1/UltronV1) instead of duplicating or
modifying any of it. This module adds Attempt 2's directory to sys.path at
call time and imports its real `generate_ultron_speech` function -- it does
not copy, patch, or override a single line of that project.

Deliberately uses the "dry" default configuration already baked into
Attempt 2's own config.yaml (kokoro/am_michael, pitch=-7, index_rate=0.75,
protect=0.33, f0_method=rmvpe, post_reverb_mix=0.0) -- the same settings
that produced attempt2_line3_dry.wav, the configuration this build was
asked to use. No parameter is overridden here; calling the function with
just `text` + `out_path` reproduces that configuration exactly.
"""
from __future__ import annotations

import sys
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

    attempt2_dir = config.ATTEMPT2_DIR
    entry_point = attempt2_dir / "src" / "ultron_voice.py"
    if not entry_point.is_file():
        raise VoiceServiceError(
            f"Attempt 2 voice project not found at {attempt2_dir} (looked for "
            f"{entry_point}). Set ULTRON_ATTEMPT2_DIR to its location, or place this "
            "app as a sibling of attempt_2 inside the ultron-voice folder."
        )

    attempt2_str = str(attempt2_dir)
    if attempt2_str not in sys.path:
        sys.path.insert(0, attempt2_str)

    try:
        from src.ultron_voice import generate_ultron_speech  # type: ignore
        from src.rvc_engine import assets_present, ModelAssetsMissing  # type: ignore
    except (ModuleNotFoundError, ImportError) as e:
        # This is a MISSING PYTHON PACKAGE in whatever environment is running
        # this backend process, not missing model weight files -- e.name is
        # the specific module (e.g. "soundfile") when Python provides it.
        missing = getattr(e, "name", None) or str(e)
        req_hint = (attempt2_dir / "requirements.txt")
        raise VoiceServiceError(
            f"The Attempt 2 voice pipeline's Python dependencies are not installed in "
            f"this backend's environment (missing: {missing}). Attempt 2 itself is fine "
            f"-- this backend process just needs its packages too, in the SAME "
            f"Python/pip it uses to run `uvicorn`. Fix: "
            f"pip install -r \"{req_hint}\" "
            f"(run that from whichever interpreter starts this backend -- if you use "
            f"conda/venv, activate it first). Original error: {e}"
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
