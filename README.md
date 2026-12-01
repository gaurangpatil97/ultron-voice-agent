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

1. **Secrets:** Copy `.env.example` to `.env` and add your `OPENAI_API_KEY` (or set `llm.mode: "mock"` in `config.yaml` for zero-cost testing).
2. **System dependency:** Ensure `ffmpeg` and `ffprobe` are on your `PATH` (e.g., `winget install ffmpeg` on Windows).
3. **Model weights:** Place the downloaded RVC/Kokoro weights into `models/` by running:
   ```bash
   python scripts/setup_models.py
   ```
4. **Frontend dependencies:**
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
