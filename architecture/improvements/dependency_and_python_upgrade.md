# Improvement: Dependency and Python upgrade

## Why
Eliminate the `kokoro-onnx` (`numpy>=2.0.2`) vs `numpy==1.26.4` metadata conflict, migrate to `pyproject.toml` + `uv.lock` as the single source of truth, and eventually move off Python 3.10 before its October 2026 EOL.

## What
- **Done:** Migrated to `pyproject.toml` + `uv.lock` with `numpy>=2.0.2,<2.2` (`2.1.3` resolved), `torch==2.6.0` + `torchaudio==2.6.0` as mutually exclusive `gpu` / `cpu` extras, and `dev` dependency group (`pytest`, `httpx`). Removed `requirements.txt` and `overrides.txt`.
- **Still open:** Evaluate upgrading Python from 3.10 to 3.12 or 3.13 in a separate, benchmarked step.

## Notes & caveats
- Run `benchmarks/run_benchmark.py` and `benchmarks/compare.py` before and after any Python version change to confirm zero audio/pitch drift.

## Status
partially done (numpy upgrade done; newer-Python evaluation open)
