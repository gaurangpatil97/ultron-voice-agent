"""
ultron_voice.py
===============
The one function everything else (CLI today, an API later) should call:

    generate_ultron_speech(text) -> path to a .wav file

Pipeline (Phase 1, per Hazza1/UltronV1):

    text --[ base TTS engine ]--> raw speech --[ RVC v2 voice conversion ]--> Ultron audio

This is deliberately the ONLY entry point that knows about the TTS engine,
the RVC engine, and the optional reverb -- which is what "modular / ready to
expose as an API" means in practice: a future FastAPI/Flask route just
imports this function and calls it, no other code needs to change.
"""

from __future__ import annotations

import os
import tempfile
import time

import soundfile as sf
import yaml

from .tts_engine import get_engine
from .rvc_engine import convert_to_ultron, assets_present, ModelAssetsMissing
from .post_fx import apply_room_reverb

_PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_CONFIG_PATH = os.path.join(_PROJECT_ROOT, "config.yaml")

_tts_engine_cache: dict[str, object] = {}


def load_config() -> dict:
    with open(_CONFIG_PATH, "r") as f:
        return yaml.safe_load(f) or {}


def _get_cached_tts_engine(name: str, options: dict):
    key = f"{name}:{options}"
    if key not in _tts_engine_cache:
        _tts_engine_cache[key] = get_engine(name, **options)
    return _tts_engine_cache[key]


def generate_ultron_speech(
    text: str,
    tts_engine: str | None = None,
    pitch: int | None = None,
    index_rate: float | None = None,
    protect: float | None = None,
    f0_method: str | None = None,
    post_reverb_mix: float | None = None,
    out_path: str | None = None,
) -> str:
    """
    Text -> base TTS -> UltronV1 RVC v2 conversion -> a saved .wav file.
    Returns the output path. Any parameter left as None falls back to config.yaml.
    """
    if not text or not text.strip():
        raise ValueError("text must not be empty")
    if not assets_present():
        raise ModelAssetsMissing(
            "The RVC model files aren't in place yet. Run setup_models.ps1 once "
            "(see README 'One-time model setup')."
        )

    cfg = load_config()
    tts_name = tts_engine or cfg.get("tts_engine", "pico")
    tts_options = (cfg.get("tts_engine_options") or {}).get(tts_name, {})
    rvc_cfg = cfg.get("rvc", {})
    pitch = cfg.get("rvc", {}).get("pitch", 0) if pitch is None else pitch
    index_rate = rvc_cfg.get("index_rate", 0.75) if index_rate is None else index_rate
    protect = rvc_cfg.get("protect", 0.33) if protect is None else protect
    f0_method = rvc_cfg.get("f0_method", "rmvpe") if f0_method is None else f0_method
    post_reverb_mix = (
        cfg.get("post_reverb_mix", 0.0) if post_reverb_mix is None else post_reverb_mix
    )

    tts = _get_cached_tts_engine(tts_name, tts_options)
    raw_audio, raw_sr = tts.synthesize(text)

    fd, raw_path = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        sf.write(raw_path, raw_audio, raw_sr)
        audio, sr = convert_to_ultron(
            raw_path,
            pitch=pitch,
            index_rate=index_rate,
            protect=protect,
            f0_method=f0_method,
        )
    finally:
        if os.path.exists(raw_path):
            os.remove(raw_path)

    if post_reverb_mix:
        audio = apply_room_reverb(audio.astype("float32") / 32768.0, sr, mix=post_reverb_mix)
        audio = (audio * 32767).astype("int16")

    if out_path is None:
        out_dir = os.path.join(_PROJECT_ROOT, cfg.get("output_dir", "output"))
        os.makedirs(out_dir, exist_ok=True)
        stamp = time.strftime("%Y%m%d_%H%M%S")
        out_path = os.path.join(out_dir, f"ultron_{stamp}.wav")
    else:
        parent = os.path.dirname(out_path)
        if parent:
            os.makedirs(parent, exist_ok=True)

    sf.write(out_path, audio, sr)
    return out_path
