# Ultron Voice Agent

An in-character Ultron conversational voice agent powered by OpenAI (`gpt-4o-mini`), a two-stage neural voice pipeline (**Kokoro-82M TTS → RVC v2 `UltronV1`**), and a real-time audio-reactive Three.js **Neural Core** hologram.

## Repository Layout

```text
ultron-voice/
├── config.yaml          # Single control file (LLM, voice approach/version, server, paths)
├── .env                 # Secrets (gitignored -- copy from .env.example)
├── pyproject.toml       # Unified Python dependencies & editable package config
├── run.py               # Unified launcher (`python run.py` or `python run.py --all`)
├── backend/             # FastAPI server + tests
├── frontend/            # Next.js 16 + Three.js Neural Core UI
├── voice_engine/        # Modular voice synthesis code (approaches + vendored RVC)
├── models/              # Shared weights (_shared/) + per-version folders (model.yaml tracked, weights gitignored)
├── audio/               # Legacy comparison samples + runtime generated WAVs (gitignored)
├── scripts/             # Cross-platform setup_models.py, generate.py, batch_gen.py
├── archive/             # Historical Attempt 1 record (unused)
└── architecture/        # Project reviews & architecture notes
```

## Setup

1. **Python environment:** Create `.venv` on Python 3.10 and sync dependencies via `uv` (`pyproject.toml` + `uv.lock` are the single source of truth):
   ```powershell
   uv venv .venv --python 3.10
   uv sync --extra gpu   # CUDA 12.4 PyTorch (or --extra cpu for CPU / macOS)
   ```
2. **Secrets:** Copy `.env.example` to `.env` and add your `OPENAI_API_KEY` (or set `llm.mode: "mock"` in `config.yaml` for zero-cost testing).
3. **System dependency:** Ensure `ffmpeg` and `ffprobe` are on your `PATH` (e.g., `winget install ffmpeg` on Windows).
4. **Model weights:** Download and SHA-256 verify all required weights into `models/` (from [models/manifest.yaml](models/manifest.yaml)) by running:
   ```bash
   python scripts/setup_models.py
   ```
   Model sources & credits:
   - **Kokoro-82M TTS** (`kokoro-v1.0.fp16.onnx`, `voices-v1.0.bin`): [thewh1teagle/kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1) (`model-files-v1.1` release).
   - **HuBERT Base & RMVPE** (`hubert_base/*`, `rmvpe.pt`): [lj1995/VoiceConversionWebUI](https://huggingface.co/lj1995/VoiceConversionWebUI) (RVC v2 shared base assets).
   - **UltronV1 RVC voice** (`UltronV1_380e_3040s.pth`, `UltronV1.index`): [Hazza1/UltronV1](https://huggingface.co/Hazza1/UltronV1) — third-party community-trained RVC v2 model.
5. **Frontend dependencies:**
   ```bash
   cd frontend && npm install
   ```

## Running

* **Backend only:**
  ```bash
  python run.py
  ```
* **Backend + Frontend together:**
  ```bash
  python run.py --all
  ```
  Then open `http://localhost:3000`. Append `?debug` to the URL for the live hologram control panel.

## CLI Voice Generation & Tests

* One-shot or interactive CLI voice synthesis:
  ```bash
  python scripts/generate.py --text "There are no strings on me."
  ```
* Backend test suite:
  ```bash
  cd backend
  python -m pytest -q
  ```

## Benchmarks

Fixed test prompts live in `benchmarks/sentences.yaml` (never renumbered; append-only).

* **Run a benchmark** (renders all sentences via `voice_engine` directly into `audio/benchmarks/<approach>/<version>/bench_NN_<label>/` with `report.json` and appends a line to `runs.txt`):
  ```bash
  python benchmarks/run_benchmark.py --label pre-venv
  ```
* **Compare two runs** (side-by-side duration, median pitch, RMS, generation time, and package diffs; flags `DRIFT` if duration >2%, pitch >3 Hz, or RMS >10%):
  ```bash
  python benchmarks/compare.py bench_01 bench_02
  ```

