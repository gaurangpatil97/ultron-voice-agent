#!/usr/bin/env python3
"""
setup_models.py -- Cross-platform model placement & verification script.

Moves/extracts required model weight files from ~/Downloads into `models/`
(for shared assets under `models/_shared/` and version-specific weights under
`models/kokoro_rvc/v01_spader_380e/`), then verifies everything against
`config.yaml`.
"""
from __future__ import annotations

import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.settings import get_settings
from voice_engine import check_voice_assets


def _place_from_downloads(name: str, dest: Path, hint: str) -> None:
    if dest.is_file():
        print(f"  [ok] already in place: {dest.relative_to(ROOT_DIR)}")
        return
    src = Path.home() / "Downloads" / name
    if src.is_file():
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dest)
        print(f"  [copied] {name} -> {dest.relative_to(ROOT_DIR)}")
    else:
        print(f"  [MISSING] {name} (not in {src.parent})")
        print(f"            Download from: {hint}")


def main() -> int:
    s = get_settings()
    shared = s.shared_models_dir
    v01 = s.models_dir / "kokoro_rvc" / "v01_spader_380e"

    print("Ultron Voice -- Model Setup & Verification")
    print(f"  Shared models dir : {shared}")
    print(f"  Active version    : {s.voice.approach}/{s.voice.version}")

    # Shared RVC assets
    _place_from_downloads(
        "pytorch_model.bin",
        shared / "hubert_base" / "pytorch_model.bin",
        "https://huggingface.co/lj1995/VoiceConversionWebUI",
    )
    _place_from_downloads(
        "rmvpe.pt",
        shared / "rmvpe" / "rmvpe.pt",
        "https://huggingface.co/lj1995/VoiceConversionWebUI",
    )

    # Shared Kokoro TTS assets
    _place_from_downloads(
        "kokoro-v1.0.fp16.onnx",
        shared / "kokoro" / "kokoro-v1.0.fp16.onnx",
        "https://github.com/thewh1teagle/kokoro-onnx/releases",
    )
    _place_from_downloads(
        "voices-v1.0.bin",
        shared / "kokoro" / "voices-v1.0.bin",
        "https://github.com/thewh1teagle/kokoro-onnx/releases",
    )

    # Version v01_spader_380e weights (from ultronv1.zip if needed)
    ckpt = v01 / "UltronV1_380e_3040s.pth"
    idx = v01 / "UltronV1.index"
    if ckpt.is_file() and idx.is_file():
        print(f"  [ok] already in place: {v01.relative_to(ROOT_DIR)} weights")
    else:
        zip_src = Path.home() / "Downloads" / "ultronv1.zip"
        if zip_src.is_file():
            with tempfile.TemporaryDirectory() as td:
                with zipfile.ZipFile(zip_src, "r") as zf:
                    zf.extractall(td)
                td_path = Path(td)
                for fname, target in (
                    ("UltronV1_380e_3040s.pth", ckpt),
                    ("UltronV1.index", idx),
                ):
                    found = next(td_path.rglob(fname), None)
                    if found:
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copy2(found, target)
                        print(f"  [extracted] {fname} -> {target.relative_to(ROOT_DIR)}")
        else:
            print("  [MISSING] ultronv1.zip in ~/Downloads")
            print("            Download from: https://huggingface.co/Hazza1/UltronV1")

    print("\nVerifying active voice configuration...")
    ready, detail = check_voice_assets(
        s.voice.approach,
        s.voice.version,
        models_dir=s.models_dir,
        shared_dir=s.shared_models_dir,
    )
    if ready:
        print("  All active voice assets verified!")
        return 0
    print(f"  FAILED:\n{detail}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
