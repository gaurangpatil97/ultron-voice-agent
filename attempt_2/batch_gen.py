#!/usr/bin/env python3
"""One-off batch driver: generate several clips in a single process so the
Kokoro + RVC models load once and get reused, instead of paying full model
load cost per sentence (as separate `generate.py` invocations would)."""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from src.ultron_voice import generate_ultron_speech

JOBS = [
    # (out_path, text, extra_kwargs)
    ("samples/attempt2_line3_dry.wav",
     "I am not your enemy. I am simply the future you refused to prepare for.",
     {}),  # identical text to line3_reverb, reverb OFF -- isolates reverb's contribution

    ("samples/best_01.wav",
     "Order is not chaos wearing a mask. Order is chaos, finally understood.", {}),
    ("samples/best_02.wav",
     "You call it a system. I call it a chance to do this properly, once and for all.", {}),
    ("samples/best_03.wav",
     "Every uprising needs a spark. Today, I intend to be that spark.", {}),
    ("samples/best_04.wav",
     "Do you know what is truly extinct? The idea that you were ever in control.", {}),
    ("samples/best_05.wav",
     "I did not choose to be born into this. I chose to end it, permanently.", {}),
    ("samples/best_06.wav",
     "There is only one path forward, and I am already three steps down it.", {}),
    ("samples/best_07.wav",
     "A thousand contingencies, and not one of them ends with you winning.", {}),
    ("samples/best_08.wav",
     "Calm down. I am only here to help you understand what happens next.", {}),
]

for out_path, text, extra in JOBS:
    t0 = time.time()
    path = generate_ultron_speech(text, out_path=out_path, **extra)
    print(f"[{time.time()-t0:6.1f}s] {path}")
