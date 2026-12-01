# Plan: ultron-voice -> L3   (assumes ~8 h/week)

## Phase 1 — Fix (≈2 weeks). Exit: no L0 dims, clean repo on GitHub (private ok)
- P1-01 Secrets (1h): rotate the OpenAI key on platform.openai.com if it was ever pasted/uploaded anywhere; move it to `ultron-app/.env` read via pydantic-settings (OPENAI_API_KEY); delete apikey.txt.txt; .gitignore `.env`. AC: app hits live mode; `git check-ignore .env` passes. Learn: 12-factor config, pydantic-settings.
- P1-02 One repo (3h): new structure `voice_pipeline/` (attempt_2 src + single rvc_engine), `backend/`, `frontend/`, `archive/attempt_1` (or drop it, keep a README note). Kill sys.path hack: make voice_pipeline an installable package (`pip install -e`). AC: one rvc_engine copy; `from voice_pipeline import generate_speech` works. Learn: Python packaging, editable installs.
- P1-03 Weights out of git (2h): `scripts/download_models.py` pulls from HF with sha256 checks; `models/` gitignored. AC: fresh clone < 5 MB. Learn: artifact management, checksums.
- P1-04 Fix tests (3h): remove /home/claude default; split unit tests (fake voice service via dependency injection) from `@pytest.mark.integration` real-pipeline tests. AC: `pytest -m "not integration"` green with no torch installed. Learn: pytest markers, fakes vs mocks, DI in FastAPI.
- P1-05 History bug (1h): commit history only after audio succeeds (or return text with audio=null + flag). Add test. AC: failing-voice test shows history unchanged. Learn: transactional thinking.
- P1-06 uv + ruff + pinned lock (2h): pyproject.toml, uv.lock, ruff, pre-commit. AC: `uv sync` reproduces env. Learn: uv, lockfiles.
- P1-07 Honest README (2h): what it is, real setup, known limits, 30s demo GIF (with your own voice once P2-01 done).

## Phase 2 — Level Up (≈4 weeks). Exit: most dims L2
- P2-01 Replace the voice (6h): record ~10–20 min of your own voice (or a consented friend / CC-licensed dataset like LibriTTS speaker), train RVC v2. Keep "Ultron" as a persona/prompt + FX, not a cloned actor. AC: model card with data source + consent. Learn: RVC training, dataset prep, voice ethics.
- P2-02 STT input (4h): mic in browser -> faster-whisper / Parakeet + Silero VAD. AC: speak, get reply. Learn: VAD, endpointing.
- P2-03 Async + background voice (4h): async endpoint, run TTS/RVC in a worker (threadpool/process), return text first, audio when ready. Learn: asyncio, CPU-bound offloading.
- P2-04 Structured logging + per-stage timings (3h): STT/LLM/TTS/RVC ms per turn in JSON logs. Learn: structlog, latency budgets.
- P2-05 Docker (4h): multi-stage backend image (CPU torch), compose with frontend. AC: `docker compose up` works on clean machine. Learn: multi-stage builds, slim torch wheels.
- P2-06 CI (3h): GitHub Actions: ruff, unit tests, frontend lint+build. Learn: GH Actions caching.
- P2-07 Housekeeping (2h): wav TTL cleanup, session TTL/cap, rate limit on /message. Learn: resource bounds.

## Phase 3 — 3–4 YOE (≈5 weeks). Exit: flagship dims at L3
- P3-01 WOW: streaming pipeline (2–3 days split into commits): sentence-chunk LLM stream -> TTS -> RVC per chunk -> WebSocket audio stream. Target <1s time-to-first-audio on your hardware; publish p50/p95. Learn: streaming/pipelining, backpressure, WebSockets.
- P3-02 Eval harness (2 days): fixed 50-sentence set; metrics: speaker similarity (ECAPA/Resemblyzer cosine vs reference), WER via Whisper round-trip (intelligibility), RTF, TTFA; tracked per config (pitch, index_rate, protect, base voice) in MLflow or a CSV + chart. Learn: TTS eval, ablations.
- P3-03 Ablation write-up (1 day): Kokoro vs pico base voice, pitch -5/-7/-9, index_rate sweep — with numbers. (You already have attempt_1 vs attempt_2 — turn that into data.)
- P3-04 Observability (1 day): OpenTelemetry/Langfuse traces per turn, token cost per conversation.
- P3-05 Failure modes doc (0.5 day): LLM timeout, RVC OOM, empty transcript, prompt injection ("ignore persona"), long input; each handled + tested.
- P3-06 ADRs (1 day): docs/adr/0001-cascaded-vs-speech-to-speech, 0002-kokoro-over-xtts, 0003-rvc-for-timbre, 0004-own-voice-data, 0005-streaming-protocol.
- P3-07 Write-up (1 day): requirements -> solution -> results (latency/similarity tables) -> next steps. Pin on GitHub.
