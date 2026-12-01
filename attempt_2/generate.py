#!/usr/bin/env python3
"""
generate.py -- Attempt 2 interface: text -> Ultron's actual voice -> audio file.

Pipeline: text -> Kokoro-82M neural TTS -> RVC v2 (Hazza1/UltronV1) -> audio.

One-shot:
    python generate.py --text "Your line here."

Interactive (keeps generating until you type quit/exit):
    python generate.py

Useful flags:
    --tts-engine kokoro|pyttsx3|espeak-ng|pico|flite   (default: config.yaml)
    --voice am_michael   Kokoro voice name (see --list-voices)
    --pitch N             semitone shift fed into RVC (default: config.yaml, -7)
    --index-rate 0..1
    --protect 0..0.5
    --reverb 0..~0.3
    --out path/to/file.wav
    --check-assets         verify the model files are in place and exit
    --list-voices           list Kokoro voice names
"""

from __future__ import annotations

import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from src.ultron_voice import generate_ultron_speech
from src.rvc_engine import assets_present, ModelAssetsMissing
from src.tts_engine import KokoroEngine


def main() -> None:
    parser = argparse.ArgumentParser(description="Ultron voice generator -- Attempt 2 (Kokoro TTS -> RVC v2)")
    parser.add_argument("--text", help="Text to speak. Omit to enter interactive mode.")
    parser.add_argument("--tts-engine", dest="tts_engine", default=None)
    parser.add_argument("--voice", default=None, help="Kokoro voice name, e.g. am_michael")
    parser.add_argument("--pitch", type=int, default=None)
    parser.add_argument("--index-rate", dest="index_rate", type=float, default=None)
    parser.add_argument("--protect", type=float, default=None)
    parser.add_argument("--reverb", dest="post_reverb_mix", type=float, default=None)
    parser.add_argument("--out", default=None, help="Output .wav path")
    parser.add_argument("--check-assets", action="store_true")
    parser.add_argument("--list-voices", action="store_true")
    args = parser.parse_args()

    if args.list_voices:
        for v in KokoroEngine.list_voices():
            print(v)
        return

    if args.check_assets:
        if assets_present():
            print("All RVC model files are in place. Ready to generate.")
        else:
            print("Missing model files -- run setup_models.ps1 (see README).")
            sys.exit(1)
        return

    def run(text: str, out_path: str | None = None) -> str:
        tts_options_override = {"voice": args.voice} if args.voice else None
        return generate_ultron_speech(
            text,
            tts_engine=args.tts_engine,
            tts_options_override=tts_options_override,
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

    print("Ultron Voice Generator -- Attempt 2 (Kokoro TTS -> RVC v2)")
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
