"""
rvc_engine.py
=============
Second stage of the pipeline: raw TTS speech -> Hazza1/UltronV1 (RVC v2)
voice conversion -> Ultron's actual voice.

This wraps a trimmed, vendored copy of the RVC-Project inference code that
lives in rvc_engine/ next to this project (infer/, configs/, i18n/, tools/ --
only the modules actually needed to run inference, none of the training/
webui/GUI code). Credit: https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI
(MIT license, see rvc_engine/LICENSE.rvc-project).

One function is exposed:

    convert_to_ultron(wav_path, pitch=0, index_rate=0.75, protect=0.33,
                       f0_method="rmvpe", resample_sr=0, rms_mix_rate=1.0)
        -> (audio: np.ndarray[int16], sample_rate: int)

Needs four binary files that are NOT stored in this repo (multi-hundred-MB
model weights don't fit through the file-transfer path this project was
built through -- see README "One-time model setup"):

    rvc_engine/assets/hubert_base/pytorch_model.bin   (~189 MB, content encoder)
    rvc_engine/assets/rmvpe/rmvpe.pt                   (~181 MB, pitch extractor)
    rvc_engine/assets/weights/UltronV1_380e_3040s.pth  (~55 MB,  the Ultron voice model)
    rvc_engine/assets/indices/UltronV1.index            (~38 MB,  its retrieval index)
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
    """Raised when the large RVC/HuBERT/RMVPE binaries haven't been placed yet."""


def _required_assets() -> list[str]:
    return [
        os.path.join(_ENGINE_DIR, "assets", "hubert_base", "pytorch_model.bin"),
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
                + "\n\nRun setup_models.ps1 once (see README 'One-time model setup') "
                "to move them into place from wherever you downloaded them."
            )

        os.environ.setdefault("weight_root", os.path.join(_ENGINE_DIR, "assets", "weights"))
        os.environ.setdefault("index_root", os.path.join(_ENGINE_DIR, "logs"))
        os.environ.setdefault("outside_index_root", os.path.join(_ENGINE_DIR, "assets", "indices"))
        os.environ.setdefault("rmvpe_root", os.path.join(_ENGINE_DIR, "assets", "rmvpe"))
        os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

        if _ENGINE_DIR not in sys.path:
            sys.path.insert(0, _ENGINE_DIR)

        # infer.hubert / i18n resolve a couple of paths relative to cwd at
        # import time (mirrors how RVC-Project's own infer/cli.py does it).
        prev_cwd = os.getcwd()
        os.chdir(_ENGINE_DIR)
        try:
            from configs.config import Config
            from infer.vc.modules import VC

            # Config() parses sys.argv itself (--port/--pycmd/... for the
            # original webui entry point). Hide our own CLI's argv from it,
            # exactly like RVC-Project's own infer/cli.py does.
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
    """Run one TTS-generated wav file through the UltronV1 RVC v2 model."""
    vc = _get_vc()
    status, result = vc.vc_single(
        0,  # speaker id (single-speaker model)
        wav_path,
        pitch,
        f0_method,
        _INDEX_PATH,
        index_rate,
        resample_sr,
        rms_mix_rate,
        protect,
    )
    if not result or result[0] is None:
        raise RuntimeError(f"RVC conversion failed:\n{status}")
    sr, audio = result
    return audio, sr
