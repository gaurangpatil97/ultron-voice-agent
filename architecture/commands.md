# Commands Reference

## First-time setup
- **Create `.venv` on Python 3.10 and sync dependencies with `uv`:**
  ```powershell
  uv venv .venv --python 3.10
  .\.venv\Scripts\Activate.ps1    # PowerShell
  # .venv\Scripts\activate.bat     # cmd.exe
  uv sync --extra gpu              # CUDA 12.4 PyTorch (or --extra cpu for CPU/macOS)
  ```
- **Add / remove / update Python packages:**
  - Add a package: `uv add <pkg>` (updates `pyproject.toml` + `uv.lock`; then `uv sync --extra gpu` or `--extra cpu`).
  - Remove a package: `uv remove <pkg>`.
  - Or edit `pyproject.toml` directly, then run `uv lock` and `uv sync --extra gpu` (note: `uv sync` also removes any packages not in `uv.lock`).
- **Verify `.venv` setup:**
  ```powershell
  python -c "import sys; print(sys.executable)"
  python -c "import numpy, torch; print('numpy:', numpy.__version__, 'torch:', torch.__version__, 'cuda:', torch.cuda.is_available())"
  python -c "import voice_engine; print(voice_engine.__file__)"
  where.exe ffmpeg; where.exe ffprobe
  ```
- **Configure secrets:**
  Copy `.env.example` to `.env` at the repo root and set `OPENAI_API_KEY` (or set `llm.mode: "mock"` in `config.yaml`).
- **System dependency:**
  Install `ffmpeg` and `ffprobe` on your `PATH` (e.g. `winget install ffmpeg` on Windows).
- **Download & verify model weights:**
  `python scripts/setup_models.py` — reads `models/manifest.yaml`, skips valid files, and downloads + SHA-256 verifies missing/mismatched weights into `models/`.
- **Install frontend dependencies:**
  `cd frontend && npm install`

## Run the app
- **`python run.py`** — validates `config.yaml` + `model.yaml`, checks LLM startup requirements, and starts the FastAPI backend (`uvicorn`).
  - `--all` (optional, default `False`): start both the FastAPI backend and the Next.js frontend dev server.
  - `--reload` (optional, default `False`): enable `uvicorn` auto-reload on backend code changes.
- Frontend debug UI: open `http://localhost:3000?debug` for the live hologram `lil-gui` panel.

## Tests
- **Backend tests:**
  `cd backend && python -m pytest -q` — runs all 15 unit + integration tests.
- **Frontend type-check:**
  `cd frontend && npx tsc --noEmit`
- **Frontend production build:**
  `cd frontend && npm run build`

## Benchmarks
- **`python benchmarks/run_benchmark.py --label <label>`** — renders all sentences from `benchmarks/sentences.yaml` via `voice_engine` into `audio/benchmarks/<approach>/<version>/bench_NN_<label>/` (`s01.wav`..., `report.json`) and appends a summary line to `runs.txt`.
  - `--label LABEL` (**required**): short run label (`^[a-z0-9-]+$`, e.g. `pre-venv`); refuses to overwrite if that label already exists for the version.
  - `--approach APPROACH` (optional, default from `config.yaml`): override `voice.approach`.
  - `--version VERSION` (optional, default from `config.yaml`): override `voice.version`.
  - `--seed SEED` (optional, default `1234`): base random seed for reproducible synthesis.
  - `--check-only` (optional, default `False`): validate sentences, load the active voice model, print target folder, and exit without rendering.
- **`python benchmarks/compare.py <run_a> <run_b>`** — compares two benchmark runs side by side (duration, median pitch, RMS, generation time, package diffs). Marks individual sentences `CHECK` (informational only: dur >2%, pitch >8 Hz, RMS >12%) and decides `VERDICT: SAME` vs `DRIFT` from run-level signed means across all sentences (`|mean dur| > 1%`, `|mean pitch| > 2 Hz`, or `|mean RMS| > 5%`).
  - `run_a` (**required**): first benchmark name (e.g. `bench_01` or `bench_01_pre-venv`).
  - `run_b` (**required**): second benchmark name (e.g. `bench_02` or `bench_02_post-venv`).
  - `--approach APPROACH` (optional, default from `config.yaml`): override `voice.approach`.
  - `--version VERSION` (optional, default from `config.yaml`): override `voice.version`.
- **Output locations:** `audio/benchmarks/<approach>/<version>/bench_NN_<label>/` and `audio/benchmarks/<approach>/<version>/runs.txt` (gitignored).
- **Save comparison output:** redirect stdout to a file, e.g.:
  `python benchmarks/compare.py bench_01 bench_02 > audio/benchmarks/kokoro_rvc/v01_spader_380e/compare_01_vs_02.txt`

## Scripts
- **`python scripts/setup_models.py`** — downloads and SHA-256 verifies all model weights listed in `models/manifest.yaml`.
  - `--verify-only` (optional, default `False`): check existing files (`ok` / `MISSING` / `MISMATCH`) without downloading.
  - `--from-dir FROM_DIR` (optional): copy model files (or extract `ultronv1.zip`) from a local folder instead of downloading, still SHA-256 verified.
  - `--models-dir MODELS_DIR` (optional, default from `config.yaml`): override the target `models/` directory.
- **`python scripts/generate.py`** — standalone CLI to synthesize speech using the active `config.yaml` voice; enters interactive mode if `--text` is omitted.
  - `--text TEXT` (optional): single line to synthesize and exit.
  - `--out OUT` (optional, default `audio/runtime/cli_<timestamp>.wav`): output `.wav` path.
  - `--voice VOICE` (optional): override Kokoro voice name.
  - `--pitch PITCH` (optional, `int`): override RVC pitch shift in semitones.
  - `--index-rate INDEX_RATE` (optional, `float`): override RVC `index_rate` (`0..1`).
  - `--protect PROTECT` (optional, `float`): override RVC `protect` (`0..0.5`).
  - `--reverb REVERB` (optional, `float`): override room reverb mix (`0..0.3`).
  - `--check-assets` (optional, default `False`): verify model files and exit.
  - `--list-voices` (optional, default `False`): list Kokoro voices and exit.
- **`python scripts/batch_gen.py`** — renders the 8 hardcoded sample clips (`best_01.wav`–`best_08.wav`) into `audio/legacy/batch_out/` in one process (no flags).

## Switching LLM mode / voice version
Edit root `config.yaml` (no code changes needed):
- **LLM mode:** `llm.mode` (line 18) — `"live"` (OpenAI API, fails startup if key missing) or `"mock"` (canned replies, `$0` cost).
- **Voice approach / version:** `voice.approach` (line 29, e.g. `"kokoro_rvc"`) and `voice.version` (line 30, e.g. `"v01_spader_380e"`).

## Git workflow
- **Start a task branch:** `git checkout -b <branch-name>`
- **Check clean files & author before commit:**
  `git status --short` (ensure no weights, `.wav`, or `.env`)
  `git config user.email`
- **Commit after tests pass:** `git add <paths> && git commit -m "<message>"`
- **Merge to `main` & push:**
  `git checkout main && git merge <branch-name> && git push`
- **Tag a milestone:** `git tag <tag-name>` (e.g. `pre-reorg`)
- **Verify commit author emails:** `git log --format="%h %an <%ae>" -n 10`
