#!/usr/bin/env python3
"""Batch driver: generate sample clips in one process so models load once."""
from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.settings import get_settings
from voice_engine import load_voice

JOBS = [
    ("best_01.wav", "Order is not chaos wearing a mask. Order is chaos, finally understood."),
    ("best_02.wav", "You call it a system. I call it a chance to do this properly, once and for all."),
    ("best_03.wav", "Every uprising needs a spark. Today, I intend to be that spark."),
    ("best_04.wav", "Do you know what is truly extinct? The idea that you were ever in control."),
    ("best_05.wav", "I did not choose to be born into this. I chose to end it, permanently."),
    ("best_06.wav", "There is only one path forward, and I am already three steps down it."),
    ("best_07.wav", "A thousand contingencies, and not one of them ends with you winning."),
    ("best_08.wav", "Calm down. I am only here to help you understand what happens next."),
]


def main() -> int:
    s = get_settings()
    out_dir = s.audio_dir / "legacy" / "batch_out"
    adapter = load_voice(
        s.voice.approach,
        s.voice.version,
        models_dir=s.models_dir,
        shared_dir=s.shared_models_dir,
        device=s.voice.device,
        post_reverb_mix=s.voice.post_fx.reverb_mix,
        overrides=s.voice.overrides,
    )
    for filename, text in JOBS:
        t0 = time.time()
        path = adapter.synthesize(text, out_path=out_dir / filename)
        print(f"[{time.time() - t0:6.1f}s] {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
