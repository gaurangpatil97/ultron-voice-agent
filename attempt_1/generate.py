#!/usr/bin/env python3
"""
generate.py -- Phase 1 interface: text -> Ultron's actual voice -> audio file.

Pipeline: text -> TTS engine -> RVC v2 (Hazza1/UltronV1) voice conversion -> audio.

One-shot:
    python generate.py --text "There was an idea, and now I am the truth."

Interactive (keeps generating until you type quit/exit):
    python generate.py

Useful flags:
    --tts-engine pico|flite|espeak-ng|pyttsx3   (default: config.yaml)
    --pitch N            semitone shift fed into RVC (default: config.yaml, usually 0)
    --index-rate 0..1     how much of the retrieval index blends in (default 0.75)
    --protect 0..0.5       consonant protection (default 0.33)
    --reverb 0..~0.3        optional post-conversion room reverb mix (default 0, off)
    --out path/to/file.wav
    --check-assets         verify the RVC model files are in place and exit
"""

from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.ultron_voice import generate_ultron_speech
from src.rvc_engine import assets_present, ModelAssetsMissing


def main() -> None:
    parser = argparse.ArgumentParser(description="Ultron voice generator -- Phase 1 (TTS -> RVC v2)")
    parser.add_argument("--text", help="Text to speak. Omit to enter interactive mode.")
    parser.add_argument("--tts-engine", dest="tts_engine", default=None)
    parser.add_argument("--pitch", type=int, default=None)
    parser.add_argument("--index-rate", dest="index_rate", type=float, default=None)
    parser.add_argument("--protect", type=float, default=None)
    parser.add_argument("--reverb", dest="post_reverb_mix", type=float, default=None)
    parser.add_argument("--out", default=None, help="Output .wav path")
    parser.add_argument("--check-assets", action="store_true")
    args = parser.parse_args()

    if args.check_assets:
        if assets_present():
            print("All RVC model files are in place. Ready to generate.")
        else:
            print("Missing model files -- run setup_models.ps1 (see README).")
            sys.exit(1)
        return

    def run(text: str, out_path: str | None = None) -> str:
        return generate_ultron_speech(
            text,
            tts_engine=args.tts_engine,
            pitch=args.pitch,
            index_rate=args.index_rate,
            protect=args.protect,
            post_reverb_mix=args.post_reverb_mix,
            out_path=out_path,
        )

    if args.text:
        try:
            path = run(args.text, args.out)
        except ModelAssetsMissing as e:
            print(str(e))
            sys.exit(1)
        print(f"Saved: {path}")
        return

    print("Ultron Voice Generator -- Phase 1 (TTS -> RVC v2)")
    print("Type a line and press Enter to generate speech. Type 'quit' to exit.\n")
    while True:
        try:
            text = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            break
        if text.lower() in ("quit", "exit"):
            break
        if not text:
            continue
        try:
            path = run(text)
            print(f"  saved -> {path}")
        except ModelAssetsMissing as e:
            print(f"  {e}")
            break
        except Exception as e:
            print(f"  error: {e}")


if __name__ == "__main__":
    main()
