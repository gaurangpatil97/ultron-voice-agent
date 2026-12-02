# Recon #3 (2026-12-02) -- commands run on the owner's machine + a fresh clone
## History
- 23 commits; 6 new since review #2 (00:01 -> 08:06 today). Messages good. HEAD == origin/main. venv-setup branch deleted.
- e142956 removed architecture/reviews from tracking + gitignored. edcad8f .gitattributes `* text=auto` (CRLF noise gone; `git status` clean).
## Dependencies
- requirements.txt + overrides.txt deleted. Single source: pyproject.toml + uv.lock (469 pkgs). `uv lock --check` -> OK.
- numpy moved to 2.1.x (override hack gone). torch via `--extra cpu` / `--extra gpu` with explicit PyTorch indexes + uv conflicts. Clean.
- README setup pins `--python 3.10` (3.10 hit end-of-life Oct 2026).
## Fresh clone reproduction
- `git clone` -> 3.5 MB working tree.
- `uv sync` (no torch) -> succeeds; `pytest -m "not integration"` -> 12 passed, 3 deselected.
- `uv sync --extra cpu` -> failed ONLY because my sandbox can't reach download.pytorch.org (proxy tunnel error). Not a repo bug; unverified.
- frontend: `npm ci` OK, `npm run lint` clean, `npm run build` OK (Next 16 static). `tsc --noEmit` alone errors on LayoutProps (Next typegen; fine after build).
## Models
- models/manifest.yaml: 8 files with url/size/sha256/source. setup_models.py: download w/ retries, atomic install, --verify-only, --from-dir. `--verify-only` on owner machine -> 8/8 OK.
## Benchmarks (audio/benchmarks/kokoro_rvc/v01_spader_380e)
- 5 runs logged w/ commit, dirty flag, py/numpy/torch versions. Seeds (1234), cudnn deterministic, warmup. compare.py thresholds "calibrated" from ONE pair (bench_02 vs 03).
- Used to validate the numpy 1.26 -> 2.1 upgrade (bench_04/05). Good practice.
- Generation time (GPU, cu124), 20 sentences, mean ~8.5 s for ~5 s audio (RTF ~1.7-2.5). Unstable between identical runs:
  s20 (12 s audio): 6.0 / 6.2 / 60.5 s;  s17: 16.3 / 5.5 / 20.1 / 47.1 s;  s08 (2.8 s audio): 6.0 / 1.9 / 11.0 / 24.0 s.
  compare.py verdict ignores generation time. No per-stage (TTS vs RVC) split.
## Backend probe (TestClient, mock LLM, voice stubbed)
- "" -> 422, 2001 chars -> 422, null -> 422, bad session -> 404, unicode -> 200, path traversal on /api/audio -> 404. Good.
- "   " (whitespace only) -> 502 "Message text must not be empty." (client error reported as upstream failure).
- /start and /health return absolute filesystem paths in voice_status_detail (fine locally, leaks if ever hosted).
## Gaps
- No logging at all: zero `logging`/logger usage in backend/ or voice_engine/ (excl. vendored).
- No .github/workflows, no ruff/pre-commit, no Dockerfile.
- /message still synthesizes the whole reply before returning (latency_reduction.md says "planned").
- No STT. No generated-audio cleanup (runtime_audio_cleanup.md planned). Sessions unbounded in memory.
- README 81 lines: setup + run good; no screenshot/GIF, no numbers.
