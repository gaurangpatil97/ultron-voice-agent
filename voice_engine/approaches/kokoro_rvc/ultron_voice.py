"""
ultron_voice.py
===============
Kokoro-82M neural TTS -> RVC v2 voice conversion approach.
Can be used standalone via `KokoroRVCApproach` or `generate_ultron_speech(...)`
without importing the FastAPI backend.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Any

import soundfile as sf
import yaml

from voice_engine.post_fx import apply_room_reverb
from voice_engine.schemas import KokoroRVCModelManifest
from .rvc_engine import ModelAssetsMissing, convert_to_ultron, missing_rvc_assets
from .tts_engine import get_engine

_tts_engine_cache: dict[str, object] = {}


def _get_cached_tts_engine(name: str, options: dict[str, Any]):
    key = f"{name}:{sorted(options.items())}"
    if key not in _tts_engine_cache:
        _tts_engine_cache[key] = get_engine(name, **options)
    return _tts_engine_cache[key]


class KokoroRVCApproach:
    """Self-contained Kokoro -> RVC v2 synthesis adapter for a specific version."""

    def __init__(
        self,
        version_dir: Path,
        shared_dir: Path,
        *,
        device: str = "auto",
        post_reverb_mix: float = 0.0,
        overrides: dict[str, Any] | None = None,
    ) -> None:
        self.version_dir = Path(version_dir).resolve()
        self.shared_dir = Path(shared_dir).resolve()
        self.device = device
        self.post_reverb_mix = post_reverb_mix
        self.overrides = dict(overrides or {})

        manifest_path = self.version_dir / "model.yaml"
        if not manifest_path.is_file():
            raise FileNotFoundError(f"Model manifest not found: {manifest_path}")
        raw = yaml.safe_load(manifest_path.read_text(encoding="utf-8")) or {}
        self.manifest = KokoroRVCModelManifest.model_validate(raw)

        w = self.manifest.weights
        self.checkpoint_path = (self.version_dir / w.rvc_checkpoint).resolve()
        self.index_path = (self.version_dir / w.rvc_index).resolve()
        self.kokoro_model_path = (self.shared_dir / w.kokoro_model).resolve()
        self.kokoro_voices_path = (self.shared_dir / w.kokoro_voices).resolve()
        self.hubert_dir = (self.shared_dir / w.hubert_dir).resolve()
        self.rmvpe_path = (self.shared_dir / w.rmvpe_model).resolve()

    def missing_assets(self) -> list[Path]:
        missing = missing_rvc_assets(
            self.checkpoint_path,
            self.index_path,
            self.hubert_dir,
            self.rmvpe_path,
        )
        for p in (self.kokoro_model_path, self.kokoro_voices_path):
            if not p.is_file():
                missing.append(p)
        return missing

    def assets_present(self) -> bool:
        return len(self.missing_assets()) == 0

    def synthesize(self, text: str, out_path: str | Path) -> str:
        if not text or not text.strip():
            raise ValueError("text must not be empty")
        missing = self.missing_assets()
        if missing:
            raise ModelAssetsMissing(
                "Missing voice model file(s):\n  "
                + "\n  ".join(str(p) for p in missing)
                + "\n\nRun `python scripts/setup_models.py` to place the model files."
            )

        p = self.manifest.params
        ov = self.overrides

        tts_engine_name = ov.get("tts_engine", p.tts_engine)
        tts_options: dict[str, Any] = {
            "voice": ov.get("tts_voice", p.tts_voice),
            "speed": ov.get("tts_speed", p.tts_speed),
            "lang": ov.get("tts_lang", p.tts_lang),
        }
        if tts_engine_name == "kokoro":
            tts_options["model_path"] = self.kokoro_model_path
            tts_options["voices_path"] = self.kokoro_voices_path

        pitch = ov.get("pitch", p.pitch)
        index_rate = ov.get("index_rate", p.index_rate)
        protect = ov.get("protect", p.protect)
        f0_method = ov.get("f0_method", p.f0_method)
        rms_mix_rate = ov.get("rms_mix_rate", p.rms_mix_rate)
        reverb_mix = ov.get("post_reverb_mix", self.post_reverb_mix)

        tts = _get_cached_tts_engine(tts_engine_name, tts_options)
        raw_audio, raw_sr = tts.synthesize(text)

        fd, raw_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            sf.write(raw_path, raw_audio, raw_sr)
            audio, sr = convert_to_ultron(
                raw_path,
                checkpoint_path=self.checkpoint_path,
                index_path=self.index_path,
                hubert_dir=self.hubert_dir,
                rmvpe_path=self.rmvpe_path,
                pitch=pitch,
                index_rate=index_rate,
                protect=protect,
                f0_method=f0_method,
                rms_mix_rate=rms_mix_rate,
            )
        finally:
            if os.path.exists(raw_path):
                os.remove(raw_path)

        if reverb_mix:
            audio = apply_room_reverb(audio.astype("float32") / 32768.0, sr, mix=reverb_mix)
            audio = (audio * 32767).astype("int16")

        out = Path(out_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        sf.write(str(out), audio, sr)
        return str(out)


def generate_ultron_speech(
    text: str,
    *,
    version_dir: str | Path,
    shared_dir: str | Path,
    out_path: str | Path,
    device: str = "auto",
    post_reverb_mix: float = 0.0,
    overrides: dict[str, Any] | None = None,
) -> str:
    adapter = KokoroRVCApproach(
        Path(version_dir),
        Path(shared_dir),
        device=device,
        post_reverb_mix=post_reverb_mix,
        overrides=overrides,
    )
    return adapter.synthesize(text, out_path)
