#!/usr/bin/env python3
"""
scripts/generate.py -- Standalone CLI to synthesize Ultron speech using the
active `config.yaml` voice approach and version.

Usage:
    python scripts/generate.py --text "There was an idea, and now I am the truth."
    python scripts/generate.py --check-assets
    python scripts/generate.py --list-voices
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.settings import get_settings
from voice_engine import check_voice_assets, load_voice
from voice_engine.approaches.kokoro_rvc.tts_engine import KokoroEngine


def main() -> int:
    parser = argparse.ArgumentParser(description="Generate Ultron speech from text")
    parser.add_argument("--text", type=str, help="Line to synthesize")
    parser.add_argument("--out", type=str, help="Output .wav path")
    parser.add_argument("--voice", type=str, help="Override Kokoro voice name")
    parser.add_argument("--pitch", type=int, help="Override RVC pitch shift (semitones)")
    parser.add_argument("--index-rate", type=float, help="Override RVC index_rate (0..1)")
    parser.add_argument("--protect", type=float, help="Override RVC protect (0..0.5)")
    parser.add_argument("--reverb", type=float, help="Override room reverb mix (0..0.3)")
    parser.add_argument("--check-assets", action="store_true", help="Verify model files and exit")
    parser.add_argument("--list-voices", action="store_true", help="List Kokoro voices and exit")
    args = parser.parse_args()

    if args.list_voices:
        print("Kokoro voices:", ", ".join(KokoroEngine.list_voices()))
        return 0

    s = get_settings()
    if args.check_assets:
        ready, detail = check_voice_assets(
            s.voice.approach,
            s.voice.version,
            models_dir=s.models_dir,
            shared_dir=s.shared_models_dir,
        )
        print("OK" if ready else f"MISSING:\n{detail}")
        return 0 if ready else 1

    overrides = dict(s.voice.overrides)
    if args.voice is not None:
        overrides["tts_voice"] = args.voice
    if args.pitch is not None:
        overrides["pitch"] = args.pitch
    if args.index_rate is not None:
        overrides["index_rate"] = args.index_rate
    if args.protect is not None:
        overrides["protect"] = args.protect
    if args.reverb is not None:
        overrides["post_reverb_mix"] = args.reverb

    adapter = load_voice(
        s.voice.approach,
        s.voice.version,
        models_dir=s.models_dir,
        shared_dir=s.shared_models_dir,
        device=s.voice.device,
        post_reverb_mix=s.voice.post_fx.reverb_mix,
        overrides=overrides,
    )

    def _run_line(line: str, out: str | None = None) -> None:
        stamp = time.strftime("%Y%m%d_%H%M%S")
        target = Path(out) if out else (s.runtime_audio_dir / f"cli_{stamp}.wav")
        t0 = time.time()
        saved = adapter.synthesize(line, out_path=target)
        print(f"[{time.time() - t0:.2f}s] {saved}")

    if args.text:
        _run_line(args.text, args.out)
        return 0

    print("Interactive mode (type 'quit' to exit):")
    while True:
        try:
            line = input("ultron> ").strip()
        except EOFError:
            break
        if not line or line.lower() in ("quit", "exit"):
            break
        _run_line(line)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
