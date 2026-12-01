"""
rvc_engine.py
=============
Second stage of the kokoro_rvc pipeline: raw TTS speech -> RVC v2 conversion.
All weight paths are resolved from config.yaml + the active version's model.yaml,
and cached VC instances are keyed by the resolved checkpoint path.
"""

from __future__ import annotations

import os
import threading
from pathlib import Path
from typing import Any

import numpy as np

_lock = threading.Lock()
_vc_cache: dict[str, Any] = {}


class ModelAssetsMissing(RuntimeError):
    pass


def required_rvc_assets(
    checkpoint_path: str | Path,
    index_path: str | Path,
    hubert_dir: str | Path,
    rmvpe_path: str | Path,
) -> list[Path]:
    hubert = Path(hubert_dir)
    return [
        hubert / "pytorch_model.bin",
        hubert / "config.json",
        Path(rmvpe_path),
        Path(checkpoint_path),
        Path(index_path),
    ]


def missing_rvc_assets(
    checkpoint_path: str | Path,
    index_path: str | Path,
    hubert_dir: str | Path,
    rmvpe_path: str | Path,
) -> list[Path]:
    return [
        p for p in required_rvc_assets(checkpoint_path, index_path, hubert_dir, rmvpe_path)
        if not p.is_file()
    ]


def _get_vc(
    checkpoint_path: str | Path,
    index_path: str | Path,
    hubert_dir: str | Path,
    rmvpe_path: str | Path,
):
    ckpt = Path(checkpoint_path).resolve()
    ckpt_key = str(ckpt)
    if ckpt_key in _vc_cache:
        return _vc_cache[ckpt_key]

    with _lock:
        if ckpt_key in _vc_cache:
            return _vc_cache[ckpt_key]

        missing = missing_rvc_assets(ckpt, index_path, hubert_dir, rmvpe_path)
        if missing:
            raise ModelAssetsMissing(
                "Missing RVC model file(s):\n  "
                + "\n  ".join(str(p) for p in missing)
                + "\n\nRun `python scripts/setup_models.py` to place the model files."
            )

        idx = Path(index_path).resolve()
        hubert = Path(hubert_dir).resolve()
        rmvpe = Path(rmvpe_path).resolve()

        os.environ["weight_root"] = str(ckpt.parent)
        os.environ["outside_index_root"] = str(idx.parent)
        os.environ["rmvpe_root"] = str(rmvpe.parent)
        os.environ["hubert_root"] = str(hubert)
        os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

        from voice_engine.vendors.rvc_engine.configs.config import Config
        from voice_engine.vendors.rvc_engine.infer.vc.modules import VC

        config = Config()
        vc = VC(config)
        vc.get_vc(ckpt.name)
        _vc_cache[ckpt_key] = vc
        return vc


def convert_to_ultron(
    wav_path: str,
    *,
    checkpoint_path: str | Path,
    index_path: str | Path,
    hubert_dir: str | Path,
    rmvpe_path: str | Path,
    pitch: int = 0,
    index_rate: float = 0.75,
    protect: float = 0.33,
    f0_method: str = "rmvpe",
    resample_sr: int = 0,
    rms_mix_rate: float = 1.0,
) -> tuple[np.ndarray, int]:
    vc = _get_vc(checkpoint_path, index_path, hubert_dir, rmvpe_path)
    status, result = vc.vc_single(
        0,
        wav_path,
        pitch,
        f0_method,
        str(Path(index_path).resolve()),
        index_rate,
        resample_sr,
        rms_mix_rate,
        protect,
    )
    if not result or result[0] is None:
        raise RuntimeError(f"RVC conversion failed:\n{status}")
    sr, audio = result
    return audio, sr
