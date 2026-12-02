#!/usr/bin/env python3
"""
benchmarks/compare.py -- Compare two benchmark runs side by side and flag drift.

Usage:
    python benchmarks/compare.py bench_01 bench_02
    python benchmarks/compare.py bench_01 bench_02 --approach kokoro_rvc --version v01_spader_380e
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import yaml

# Thresholds calibrated from measured run-to-run noise on identical setup
# (bench_02 vs bench_03): per-sentence pitch wobbles up to ~7 Hz and RMS ~5%
# because Kokoro's ONNX stage is non-deterministic, while run-level mean
# pitch shift stays under ~1 Hz.
CHECK_DURATION_PCT = 2.0
CHECK_PITCH_HZ = 8.0
CHECK_RMS_PCT = 12.0

VERDICT_DURATION_PCT = 1.0
VERDICT_PITCH_HZ = 2.0
VERDICT_RMS_PCT = 5.0

ROOT_DIR = Path(__file__).resolve().parent.parent


def _load_root_config() -> dict:
    cfg_path = ROOT_DIR / "config.yaml"
    return yaml.safe_load(cfg_path.read_text(encoding="utf-8")) or {}


def _resolve_path(raw: str) -> Path:
    p = Path(raw)
    return p if p.is_absolute() else (ROOT_DIR / p).resolve()


def _find_bench_dir(version_dir: Path, ref: str) -> Path:
    if not version_dir.is_dir():
        raise FileNotFoundError(f"No benchmarks directory found at {version_dir}")

    exact = version_dir / ref
    if exact.is_dir():
        return exact

    matches = sorted(
        p for p in version_dir.iterdir()
        if p.is_dir() and (p.name.startswith(f"{ref}_") or p.name == ref)
    )
    if len(matches) == 1:
        return matches[0]
    if len(matches) > 1:
        raise ValueError(f"Ambiguous benchmark reference '{ref}': {[m.name for m in matches]}")
    raise FileNotFoundError(f"Benchmark '{ref}' not found under {version_dir}")


def _pct_diff(a: float, b: float) -> float:
    if a == 0:
        return 0.0 if b == 0 else 100.0
    return ((b - a) / abs(a)) * 100.0


def main() -> int:
    parser = argparse.ArgumentParser(description="Compare two benchmark runs")
    parser.add_argument("run_a", help="First benchmark (e.g. bench_01 or bench_01_pre-venv)")
    parser.add_argument("run_b", help="Second benchmark (e.g. bench_02 or bench_02_post-venv)")
    parser.add_argument("--approach", help="Override voice.approach from config.yaml")
    parser.add_argument("--version", help="Override voice.version from config.yaml")
    args = parser.parse_args()

    cfg = _load_root_config()
    voice_cfg = cfg.get("voice", {})
    paths_cfg = cfg.get("paths", {})

    approach = args.approach or voice_cfg["approach"]
    version = args.version or voice_cfg["version"]
    audio_dir = _resolve_path(paths_cfg.get("audio_dir", "audio"))
    version_dir = audio_dir / "benchmarks" / approach / version

    dir_a = _find_bench_dir(version_dir, args.run_a)
    dir_b = _find_bench_dir(version_dir, args.run_b)

    rep_a = json.loads((dir_a / "report.json").read_text(encoding="utf-8"))
    rep_b = json.loads((dir_b / "report.json").read_text(encoding="utf-8"))

    print(f"Comparing {approach}/{version}:")
    print(f"  A: {dir_a.name} (commit {rep_a.get('git_commit')}, py {rep_a.get('python_version')})")
    print(f"  B: {dir_b.name} (commit {rep_b.get('git_commit')}, py {rep_b.get('python_version')})")

    # Package version differences
    pkgs_a = rep_a.get("packages", {})
    pkgs_b = rep_b.get("packages", {})
    all_pkgs = sorted(set(pkgs_a) | set(pkgs_b))
    diffs = [
        (k, pkgs_a.get(k, "-"), pkgs_b.get(k, "-"))
        for k in all_pkgs
        if pkgs_a.get(k) != pkgs_b.get(k)
    ]
    if rep_a.get("python_version") != rep_b.get("python_version"):
        diffs.insert(0, ("python", rep_a.get("python_version", "-"), rep_b.get("python_version", "-")))

    print("\nPackage differences:")
    if diffs:
        for name, va, vb in diffs:
            print(f"  {name:<14}: {va} -> {vb}")
    else:
        print("  (none)")

    by_id_a = {s["id"]: s for s in rep_a.get("sentences", [])}
    by_id_b = {s["id"]: s for s in rep_b.get("sentences", [])}
    shared_ids = [sid for sid in by_id_a if sid in by_id_b]

    header = (
        f"\n{'ID':<4} {'Type':<16} {'Dur A/B (diff%)':>19} {'Pitch A/B (diff Hz)':>23} "
        f"{'RMS A/B (diff%)':>23} {'Gen A/B (diff)':>18}  Status"
    )
    print(header)
    print("-" * len(header.lstrip("\n")))

    dur_pcts: list[float] = []
    f0_diffs: list[float] = []
    rms_pcts: list[float] = []
    gen_a_list: list[float] = []
    gen_b_list: list[float] = []

    for sid in shared_ids:
        a = by_id_a[sid]
        b = by_id_b[sid]
        stype = a.get("type") or b.get("type") or "-"

        dur_pct = _pct_diff(a["duration_seconds"], b["duration_seconds"])
        f0_diff = b["median_pitch_hz"] - a["median_pitch_hz"]
        rms_pct = _pct_diff(a["rms"], b["rms"])
        gen_diff = b["generation_seconds"] - a["generation_seconds"]

        dur_pcts.append(dur_pct)
        f0_diffs.append(f0_diff)
        rms_pcts.append(rms_pct)
        gen_a_list.append(a["generation_seconds"])
        gen_b_list.append(b["generation_seconds"])

        is_check = (
            abs(dur_pct) > CHECK_DURATION_PCT
            or abs(f0_diff) > CHECK_PITCH_HZ
            or abs(rms_pct) > CHECK_RMS_PCT
        )

        dur_str = f"{a['duration_seconds']:.2f}/{b['duration_seconds']:.2f} ({dur_pct:+.1f}%)"
        f0_str = f"{a['median_pitch_hz']:.1f}/{b['median_pitch_hz']:.1f} ({f0_diff:+.1f})"
        rms_str = f"{a['rms']:.4f}/{b['rms']:.4f} ({rms_pct:+.1f}%)"
        gen_str = f"{a['generation_seconds']:.2f}/{b['generation_seconds']:.2f} ({gen_diff:+.2f}s)"
        status = "CHECK" if is_check else "OK"
        print(f"{sid:<4} {stype:<16} {dur_str:>19} {f0_str:>23} {rms_str:>23} {gen_str:>18}  {status}")

    if not shared_ids:
        print("\nVERDICT: DRIFT (no shared sentences)")
        return 1

    n = len(shared_ids)
    mean_dur_pct = sum(dur_pcts) / n
    mean_f0_diff = sum(f0_diffs) / n
    mean_rms_pct = sum(rms_pcts) / n

    mae_dur_pct = sum(abs(x) for x in dur_pcts) / n
    mae_f0_diff = sum(abs(x) for x in f0_diffs) / n
    mae_rms_pct = sum(abs(x) for x in rms_pcts) / n

    tot_gen_a = sum(gen_a_list)
    tot_gen_b = sum(gen_b_list)
    avg_gen_a = tot_gen_a / n
    avg_gen_b = tot_gen_b / n

    print(f"\nRun-level summary ({n} sentences):")
    print(f"  Mean signed diff : dur={mean_dur_pct:+.2f}% | pitch={mean_f0_diff:+.2f} Hz | rms={mean_rms_pct:+.2f}%")
    print(f"  Mean abs diff    : dur={mae_dur_pct:.2f}% | pitch={mae_f0_diff:.2f} Hz | rms={mae_rms_pct:.2f}%")
    print(
        f"  Generation time  : A avg={avg_gen_a:.2f}s (total {tot_gen_a:.2f}s) | "
        f"B avg={avg_gen_b:.2f}s (total {tot_gen_b:.2f}s) | "
        f"diff={avg_gen_b - avg_gen_a:+.2f}s/sent ({tot_gen_b - tot_gen_a:+.2f}s total)"
    )

    drift_reasons: list[str] = []
    if abs(mean_dur_pct) > VERDICT_DURATION_PCT:
        drift_reasons.append(f"dur {mean_dur_pct:+.2f}%")
    if abs(mean_f0_diff) > VERDICT_PITCH_HZ:
        drift_reasons.append(f"pitch {mean_f0_diff:+.2f} Hz")
    if abs(mean_rms_pct) > VERDICT_RMS_PCT:
        drift_reasons.append(f"rms {mean_rms_pct:+.2f}%")

    print("\nVERDICT:", end=" ")
    if drift_reasons:
        print(f"DRIFT ({', '.join(drift_reasons)})")
        return 1
    print("SAME")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
