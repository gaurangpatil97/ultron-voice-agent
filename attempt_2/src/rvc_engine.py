"""
rvc_engine.py
=============
Second stage of the pipeline: raw TTS speech -> Hazza1/UltronV1 (RVC v2)
voice conversion -> Ultron's actual voice. Same vendored, trimmed
RVC-Project inference code as Attempt 1 (infer/, configs/, i18n/, tools/ --
only what's needed for inference, none of the training/webui code).
Credit: https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI
(MIT license, see rvc_engine/LICENSE.rvc-project).

    convert_to_ultron(wav_path, pitch=0, index_rate=0.75, protect=0.33,
                       f0_method="rmvpe", resample_sr=0, rms_mix_rate=1.0)
        -> (audio: np.ndarray[int16], sample_rate: int)

Needs four binary files not stored in this repo (see README):
    rvc_engine/assets/hubert_base/pytorch_model.bin   (~189 MB)
    rvc_engine/assets/rmvpe/rmvpe.pt                   (~181 MB)
    rvc_engine/assets/weights/UltronV1_380e_3040s.pth  (~55 MB)
    rvc_engine/assets/indices/UltronV1.index            (~38 MB)
"""

from __future__ import annotations

import os
import sys
import threading

import numpy as np

_ENGINE_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "rvc_engine"
)
_MODEL_NAME = "UltronV1_380e_3040s.pth"
_INDEX_PATH = os.path.join(_ENGINE_DIR, "assets", "indices", "UltronV1.index")

_lock = threading.Lock()
_vc = None


class ModelAssetsMissing(RuntimeError):
    pass


def _required_assets() -> list[str]:
    return [
        os.path.join(_ENGINE_DIR, "assets", "hubert_base", "pytorch_model.bin"),
        os.path.join(_ENGINE_DIR, "assets", "hubert_base", "config.json"),
        os.path.join(_ENGINE_DIR, "assets", "rmvpe", "rmvpe.pt"),
        os.path.join(_ENGINE_DIR, "assets", "weights", _MODEL_NAME),
        _INDEX_PATH,
    ]


def assets_present() -> bool:
    return all(os.path.isfile(p) for p in _required_assets())


def _get_vc():
    global _vc
    if _vc is not None:
        return _vc
    with _lock:
        if _vc is not None:
            return _vc

        missing = [p for p in _required_assets() if not os.path.isfile(p)]
        if missing:
            raise ModelAssetsMissing(
                "Missing RVC model file(s):\n  "
                + "\n  ".join(missing)
                + "\n\nRun setup_models.ps1 once (see README 'One-time model setup')."
            )

        os.environ.setdefault("weight_root", os.path.join(_ENGINE_DIR, "assets", "weights"))
        os.environ.setdefault("index_root", os.path.join(_ENGINE_DIR, "logs"))
        os.environ.setdefault("outside_index_root", os.path.join(_ENGINE_DIR, "assets", "indices"))
        os.environ.setdefault("rmvpe_root", os.path.join(_ENGINE_DIR, "assets", "rmvpe"))
        os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

        if _ENGINE_DIR not in sys.path:
            sys.path.insert(0, _ENGINE_DIR)

        prev_cwd = os.getcwd()
        os.chdir(_ENGINE_DIR)
        try:
            from configs.config import Config
            from infer.vc.modules import VC

            prev_argv = sys.argv[:]
            sys.argv = [sys.argv[0]]
            try:
                config = Config()
            finally:
                sys.argv = prev_argv

            vc = VC(config)
            vc.get_vc(_MODEL_NAME)
            _vc = vc
        finally:
            os.chdir(prev_cwd)
        return _vc


def convert_to_ultron(
    wav_path: str,
    pitch: int = 0,
    index_rate: float = 0.75,
    protect: float = 0.33,
    f0_method: str = "rmvpe",
    resample_sr: int = 0,
    rms_mix_rate: float = 1.0,
) -> tuple[np.ndarray, int]:
    vc = _get_vc()
    status, result = vc.vc_single(
        0, wav_path, pitch, f0_method, _INDEX_PATH, index_rate, resample_sr, rms_mix_rate, protect,
    )
    if not result or result[0] is None:
        raise RuntimeError(f"RVC conversion failed:\n{status}")
    sr, audio = result
    return audio, sr
