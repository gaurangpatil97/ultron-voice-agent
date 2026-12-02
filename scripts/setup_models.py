#!/usr/bin/env python3
"""
scripts/setup_models.py -- Download, place, and SHA-256 verify all model weights
listed in models/manifest.yaml.

Usage:
    python scripts/setup_models.py
    python scripts/setup_models.py --verify-only
    python scripts/setup_models.py --from-dir ~/Downloads
    python scripts/setup_models.py --models-dir /tmp/test-models
"""
from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import sys
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

import yaml

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.app.settings import get_settings

MANIFEST_PATH = ROOT_DIR / "models" / "manifest.yaml"
CHUNK_SIZE = 1024 * 1024  # 1 MiB
MAX_RETRIES = 3


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(CHUNK_SIZE), b""):
            h.update(chunk)
    return h.hexdigest()


def _matches_manifest(path: Path, expected_size: int, expected_sha256: str) -> tuple[bool, str]:
    if not path.is_file():
        return False, "MISSING"
    actual_size = path.stat().st_size
    if actual_size != expected_size:
        return False, f"MISMATCH (size {actual_size} != expected {expected_size})"
    actual_sha = _sha256_file(path)
    if actual_sha.lower() != expected_sha256.lower():
        return False, f"MISMATCH (sha256 {actual_sha[:12]}... != expected {expected_sha256[:12]}...)"
    return True, "OK"


def _load_manifest() -> list[dict]:
    if not MANIFEST_PATH.is_file():
        raise FileNotFoundError(f"Model manifest not found at {MANIFEST_PATH}")
    data = yaml.safe_load(MANIFEST_PATH.read_text(encoding="utf-8")) or {}
    files = data.get("files", [])
    if not files:
        raise ValueError(f"No files listed in {MANIFEST_PATH}")
    return files


def _download_with_progress(url: str, dest: Path, label: str) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "ultron-voice-setup/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        total_hdr = resp.headers.get("Content-Length")
        total = int(total_hdr) if total_hdr and total_hdr.isdigit() else 0
        downloaded = 0
        last_print = 0.0
        with dest.open("wb") as out:
            while True:
                chunk = resp.read(CHUNK_SIZE)
                if not chunk:
                    break
                out.write(chunk)
                downloaded += len(chunk)
                now = time.monotonic()
                if now - last_print >= 0.25 or (total and downloaded >= total):
                    if total:
                        pct = (downloaded / total) * 100.0
                        mb_done = downloaded / (1024 * 1024)
                        mb_tot = total / (1024 * 1024)
                        print(f"\r    downloading {label}: {mb_done:6.1f}/{mb_tot:6.1f} MB ({pct:5.1f}%)", end="", flush=True)
                    else:
                        mb_done = downloaded / (1024 * 1024)
                        print(f"\r    downloading {label}: {mb_done:6.1f} MB", end="", flush=True)
                    last_print = now
        print()


def _download_with_retries(url: str, dest: Path, label: str) -> None:
    last_err: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            _download_with_progress(url, dest, label)
            return
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_err = exc
            print(f"\n    attempt {attempt}/{MAX_RETRIES} failed for {label}: {exc}")
            if dest.exists():
                dest.unlink()
            if attempt < MAX_RETRIES:
                time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to download {label} from {url}: {last_err}")


def _extract_member(archive_path: Path, member_name: str, dest: Path) -> None:
    with zipfile.ZipFile(archive_path, "r") as zf:
        matches = [n for n in zf.namelist() if Path(n).name == member_name and not n.endswith("/")]
        if not matches:
            raise FileNotFoundError(f"'{member_name}' not found inside {archive_path.name}")
        with zf.open(matches[0], "r") as src, dest.open("wb") as out:
            shutil.copyfileobj(src, out, length=CHUNK_SIZE)


def _atomic_install(tmp_file: Path, dest: Path, expected_size: int, expected_sha256: str, label: str, url: str) -> None:
    ok, status = _matches_manifest(tmp_file, expected_size, expected_sha256)
    if not ok:
        raise ValueError(f"Verification failed for {label} (source: {url}): {status}")
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Copy onto the destination filesystem first so os.replace is atomic even across drives (e.g. C:\Temp -> D:\)
    same_fs_tmp = dest.parent / f".{dest.name}.tmp"
    try:
        shutil.copyfile(tmp_file, same_fs_tmp)
        os.replace(same_fs_tmp, dest)
    finally:
        if same_fs_tmp.exists():
            same_fs_tmp.unlink()


def _find_in_local_dir(from_dir: Path, entry: dict, tmp_dir: Path) -> Path | None:
    target_name = Path(entry["path"]).name
    # Check exact relative path or recursive filename match
    rel_candidate = from_dir / entry["path"]
    if rel_candidate.is_file():
        return rel_candidate
    found = next((p for p in from_dir.rglob(target_name) if p.is_file()), None)
    if found is not None:
        return found
    # Fall back to archive extraction (e.g. ultronv1.zip in ~/Downloads)
    archive_member = entry.get("archive_member")
    if archive_member:
        archive_name = Path(entry["url"]).name
        zip_path = next((p for p in from_dir.rglob(archive_name) if p.is_file()), None)
        if zip_path is not None:
            extracted = tmp_dir / f"{archive_member}.extracted"
            _extract_member(zip_path, archive_member, extracted)
            return extracted
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Download and verify Ultron voice model files")
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Check existing files against models/manifest.yaml and exit without downloading",
    )
    parser.add_argument(
        "--from-dir",
        type=Path,
        help="Copy model files from a local folder instead of downloading (still SHA-256 verified)",
    )
    parser.add_argument(
        "--models-dir",
        type=Path,
        help="Target models directory (default: paths.models_dir from config.yaml)",
    )
    args = parser.parse_args()

    manifest = _load_manifest()
    models_dir = args.models_dir.resolve() if args.models_dir else get_settings().models_dir

    print("Ultron Voice -- Model Setup & Verification")
    print(f"  Manifest   : {MANIFEST_PATH}")
    print(f"  Models dir : {models_dir}")

    if args.verify_only:
        all_ok = True
        for entry in manifest:
            rel = entry["path"]
            dest = models_dir / rel
            ok, status = _matches_manifest(dest, int(entry["size"]), entry["sha256"])
            tag = "ok" if ok else status
            print(f"  [{tag}] {rel}")
            if not ok:
                all_ok = False
        return 0 if all_ok else 1

    if args.from_dir and not args.from_dir.is_dir():
        print(f"ERROR: --from-dir does not exist: {args.from_dir}", file=sys.stderr)
        return 1

    # Cache downloaded shared archives (e.g. ultronv1.zip) within this run
    url_cache: dict[str, Path] = {}
    all_ok = True

    with tempfile.TemporaryDirectory(prefix="ultron_models_") as td:
        tmp_root = Path(td)

        for entry in manifest:
            rel = entry["path"]
            url = entry["url"]
            expected_size = int(entry["size"])
            expected_sha = entry["sha256"]
            dest = models_dir / rel

            ok, status = _matches_manifest(dest, expected_size, expected_sha)
            if ok:
                print(f"  [ok] {rel}")
                continue

            if dest.exists():
                print(f"  [re-fetch] {rel}: {status}")
            else:
                print(f"  [fetch] {rel}")

            try:
                staged = tmp_root / f"staged_{Path(rel).name}"
                if args.from_dir:
                    src = _find_in_local_dir(args.from_dir.resolve(), entry, tmp_root)
                    if src is None:
                        raise FileNotFoundError(
                            f"Could not find {Path(rel).name} in {args.from_dir}"
                        )
                    shutil.copy2(src, staged)
                else:
                    archive_member = entry.get("archive_member")
                    if archive_member:
                        archive_path = url_cache.get(url)
                        if archive_path is None:
                            archive_path = tmp_root / Path(url).name
                            _download_with_retries(url, archive_path, Path(url).name)
                            url_cache[url] = archive_path
                        _extract_member(archive_path, archive_member, staged)
                    else:
                        _download_with_retries(url, staged, rel)

                _atomic_install(staged, dest, expected_size, expected_sha, rel, url)
                print(f"  [installed] {rel}")
            except Exception as exc:
                print(f"ERROR: {rel} ({url}): {exc}", file=sys.stderr)
                all_ok = False

    if not all_ok:
        return 1
    print("\nAll model files verified.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
