#!/usr/bin/env python3
"""
benchmarks/run_benchmark.py -- Render all canonical test sentences using
`voice_engine` directly and record audio + objective metrics.

Usage:
    python benchmarks/run_benchmark.py --label pre-venv
    python benchmarks/run_benchmark.py --label post-upgrade --approach kokoro_rvc --version v01_spader_380e
"""
from __future__ import annotations

import argparse
import importlib.metadata as importlib_meta
import json
import platform
import random
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

import librosa
import numpy as np
import soundfile as sf
import torch
import yaml

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from voice_engine import check_voice_assets, load_voice

_LABEL_RE = re.compile(r"^[a-z0-9-]+$")
_BENCH_DIR_RE = re.compile(r"^bench_(\d{2})_([a-z0-9-]+)$")


def _load_root_config() -> dict:
    cfg_path = ROOT_DIR / "config.yaml"
    if not cfg_path.is_file():
        raise FileNotFoundError(f"config.yaml not found at {cfg_path}")
    return yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}


def _resolve_path(raw: str) -> Path:
    p = Path(raw)
    return p if p.is_absolute() else (ROOT_DIR / p).resolve()


def _git_state() -> tuple[str, bool]:
    try:
        commit = subprocess.check_output(
            ["git", "-C", str(ROOT_DIR), "rev-parse", "--short", "HEAD"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        dirty_out = subprocess.check_output(
            ["git", "-C", str(ROOT_DIR), "status", "--porcelain"],
            text=True,
            stderr=subprocess.DEVNULL,
        ).strip()
        return commit or "unknown", bool(dirty_out)
    except Exception:
        return "unknown", False


def _pkg_version(candidates: tuple[str, ...]) -> str:
    for name in candidates:
        try:
            return importlib_meta.version(name)
        except importlib_meta.PackageNotFoundError:
            continue
    return "not-installed"


def _collect_env_versions() -> dict[str, str]:
    return {
        "numpy": _pkg_version(("numpy",)),
        "torch": _pkg_version(("torch",)),
        "onnxruntime": _pkg_version(("onnxruntime", "onnxruntime-gpu")),
        "kokoro-onnx": _pkg_version(("kokoro-onnx",)),
        "librosa": _pkg_version(("librosa",)),
        "numba": _pkg_version(("numba",)),
        "faiss": _pkg_version(("faiss-cpu", "faiss")),
    }


def _measure_audio(wav_path: Path) -> dict[str, float]:
    y, sr = sf.read(str(wav_path), always_2d=False)
    if y.ndim > 1:
        y = y.mean(axis=1)
    y = y.astype(np.float32)

    duration = float(len(y) / sr) if sr > 0 else 0.0
    rms = float(np.sqrt(np.mean(np.square(y)))) if len(y) > 0 else 0.0
    peak = float(np.max(np.abs(y))) if len(y) > 0 else 0.0

    # Estimate median F0 (Hz) on voiced frames using librosa.yin + RMS energy gate
    median_pitch = 0.0
    if len(y) >= 2048:
        f0 = librosa.yin(y, fmin=45.0, fmax=300.0, sr=sr, frame_length=2048, hop_length=512)
        frame_rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=512)[0]
        n = min(len(f0), len(frame_rms))
        f0 = f0[:n]
        frame_rms = frame_rms[:n]
        voiced = f0[(frame_rms > max(rms * 0.25, 1e-4)) & (f0 > 46.0) & (f0 < 295.0)]
        if len(voiced) > 0:
            median_pitch = float(np.median(voiced))

    return {
        "duration_seconds": round(duration, 3),
        "rms": round(rms, 6),
        "peak": round(peak, 6),
        "median_pitch_hz": round(median_pitch, 2),
    }


def _next_bench_dir(version_bench_dir: Path, label: str) -> tuple[int, Path]:
    existing_nums: list[int] = []
    if version_bench_dir.is_dir():
        for entry in version_bench_dir.iterdir():
            if not entry.is_dir():
                continue
            m = _BENCH_DIR_RE.match(entry.name)
            if not m:
                continue
            num, existing_label = int(m.group(1)), m.group(2)
            if existing_label == label:
                raise FileExistsError(
                    f"A benchmark with label '{label}' already exists: {entry}\n"
                    "Choose a new --label (existing runs are never overwritten)."
                )
            existing_nums.append(num)
    next_num = (max(existing_nums) + 1) if existing_nums else 1
    return next_num, version_bench_dir / f"bench_{next_num:02d}_{label}"


def set_seed(seed: int) -> None:
    """Reset Python, NumPy, and PyTorch (CPU + CUDA) RNGs to a fixed seed."""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)


def enable_gpu_determinism() -> None:
    """Configure cuDNN for deterministic execution during benchmarks."""
    torch.backends.cudnn.deterministic = True
    torch.backends.cudnn.benchmark = False


def warmup_pipeline(adapter) -> None:
    """Run one untimed full-pipeline synthesis (Kokoro + RVC + pitch) into a temp dir."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_wav = Path(tmpdir) / "warmup.wav"
        adapter.synthesize("Warming up the neural voice pipeline.", out_path=tmp_wav)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run voice pipeline benchmark suite")
    parser.add_argument(
        "--label",
        required=True,
        help="Short run label (lowercase letters, numbers, hyphens only, e.g. pre-venv)",
    )
    parser.add_argument("--approach", help="Override voice.approach from config.yaml")
    parser.add_argument("--version", help="Override voice.version from config.yaml")
    parser.add_argument(
        "--seed",
        type=int,
        default=1234,
        help="Base random seed for reproducible synthesis (default: 1234)",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Validate sentences, load the active voice model, and exit without rendering",
    )
    args = parser.parse_args()

    if not _LABEL_RE.match(args.label):
        print(
            f"ERROR: Invalid --label '{args.label}'. Use lowercase letters, numbers, and hyphens only.",
            file=sys.stderr,
        )
        return 1

    cfg = _load_root_config()
    voice_cfg = cfg.get("voice", {})
    paths_cfg = cfg.get("paths", {})

    approach = args.approach or voice_cfg["approach"]
    version = args.version or voice_cfg["version"]
    models_dir = _resolve_path(paths_cfg.get("models_dir", "models"))
    shared_dir = _resolve_path(paths_cfg.get("shared_models_dir", "models/_shared"))
    audio_dir = _resolve_path(paths_cfg.get("audio_dir", "audio"))

    sentences_path = ROOT_DIR / "benchmarks" / "sentences.yaml"
    sentences = (yaml.safe_load(sentences_path.read_text(encoding="utf-8")) or {}).get("sentences", [])
    if not sentences:
        print(f"ERROR: No sentences found in {sentences_path}", file=sys.stderr)
        return 1

    ready, detail = check_voice_assets(
        approach, version, models_dir=models_dir, shared_dir=shared_dir
    )
    if not ready:
        print(f"ERROR: Voice assets not ready for {approach}/{version}:\n{detail}", file=sys.stderr)
        return 1

    adapter = load_voice(
        approach,
        version,
        models_dir=models_dir,
        shared_dir=shared_dir,
        device=voice_cfg.get("device", "auto"),
        post_reverb_mix=float((voice_cfg.get("post_fx") or {}).get("reverb_mix", 0.0)),
        overrides=voice_cfg.get("overrides") or {},
    )

    version_bench_dir = audio_dir / "benchmarks" / approach / version
    try:
        run_num, out_dir = _next_bench_dir(version_bench_dir, args.label)
    except FileExistsError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1

    if args.check_only:
        print(
            f"Check OK: {approach}/{version} loaded, {len(sentences)} sentences ready, "
            f"next run would write to {out_dir}"
        )
        return 0

    out_dir.mkdir(parents=True, exist_ok=False)
    now_iso = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    git_commit, git_dirty = _git_state()
    py_ver = platform.python_version()
    pkg_versions = _collect_env_versions()

    enable_gpu_determinism()
    print("Warming up full voice pipeline (untimed)...")
    set_seed(args.seed)
    warmup_pipeline(adapter)

    print(f"Running benchmark bench_{run_num:02d}_{args.label} ({approach}/{version}, seed={args.seed})...")
    results: list[dict] = []
    for idx, item in enumerate(sentences):
        sid = item["id"]
        stype = item.get("type", "")
        text = item["text"]
        wav_path = out_dir / f"{sid}.wav"
        set_seed(args.seed + idx)
        t0 = time.perf_counter()
        adapter.synthesize(text, out_path=wav_path)
        gen_sec = round(time.perf_counter() - t0, 3)

        metrics = _measure_audio(wav_path)
        rec = {
            "id": sid,
            "type": stype,
            "text": text,
            "generation_seconds": gen_sec,
            **metrics,
        }
        results.append(rec)
        print(
            f"  {sid}: gen={gen_sec:5.2f}s | dur={metrics['duration_seconds']:5.2f}s | "
            f"f0={metrics['median_pitch_hz']:6.1f} Hz | rms={metrics['rms']:.4f} | peak={metrics['peak']:.3f}"
        )

    report = {
        "run_id": f"bench_{run_num:02d}",
        "run_number": run_num,
        "label": args.label,
        "seed": args.seed,
        "timestamp": now_iso,
        "git_commit": git_commit,
        "git_dirty": git_dirty,
        "approach": approach,
        "version": version,
        "python_version": py_ver,
        "packages": pkg_versions,
        "sentences": results,
    }
    (out_dir / "report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    dirty_tag = " (dirty)" if git_dirty else ""
    runs_line = (
        f"bench_{run_num:02d} | {args.label} | {now_iso} | "
        f"{git_commit}{dirty_tag} | "
        f"py={py_ver} numpy={pkg_versions['numpy']} torch={pkg_versions['torch']}\n"
    )
    runs_file = version_bench_dir / "runs.txt"
    with runs_file.open("a", encoding="utf-8") as f:
        f.write(runs_line)

    print("\n=== BENCHMARK SUMMARY ===")
    print(f"Output : {out_dir}")
    print(f"{'ID':<5} {'Gen(s)':>7} {'Dur(s)':>7} {'F0(Hz)':>8} {'RMS':>9} {'Peak':>7}")
    for r in results:
        print(
            f"{r['id']:<5} {r['generation_seconds']:7.2f} {r['duration_seconds']:7.2f} "
            f"{r['median_pitch_hz']:8.1f} {r['rms']:9.5f} {r['peak']:7.3f}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
