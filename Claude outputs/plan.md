# Plan: ultron-voice -> L3 (re-plan after review #3; ~8 h/week assumed)

## Phase 1 -- DONE (CTO approved 2026-12-02)
P1-01 secrets ✅ (.env, key never in history) · P1-02 one repo ✅ · P1-03 weights out + sha manifest ✅ · P1-04 tests split ✅ (12 unit, 3 integration)
P1-05 history bug ✅ (+test) · P1-06 uv+lock ✅ / ruff ❌ -> P2-06 · P1-07 README ◐ (setup good; visuals -> P2-08)

## Phase 2 -- Level Up (≈4 weeks)
- P2-00 422 for whitespace (0.5h): InvalidInput vs Upstream errors. AC: test "   " -> 422. Learn: error taxonomy.
- P2-01 Per-stage timing (3h): time kokoro / rvc / post_fx separately in adapter; write to report.json; compare.py reports p50/p95 per stage. AC: you can say which stage made s20 take 60 s. Learn: profiling, tail latency.
- P2-02 Noise calibration n>=3 (2h): 3 repeat runs, thresholds = max observed + margin, documented. Learn: measurement noise, statistical honesty.
- P2-03 Structured logging (3h): stdlib logging w/ JSON formatter, turn_id per request, stage ms, token usage, mode. No secrets. AC: one log line per stage per turn. Learn: structured logging, correlation IDs.
- P2-04 Return text first (4h): /message returns text + audio job id; audio fetched/polled when ready (or SSE). AC: text visible <2 s in live mode. Learn: async job pattern.
- P2-05 Sentence-chunked synthesis (1 day): split reply into sentences, synthesize sequentially, frontend plays queue. AC: TTFA measured and logged. Learn: pipelining.
- P2-06 CI (2h): GH Actions -- uv sync (no torch), ruff check+format --check, pytest -m "not integration", frontend lint+build. Badge in README. Learn: GH Actions, caching uv/npm.
- P2-07 Docker (4h): CPU image `uv sync --extra cpu`, models as volume, compose with frontend. AC: `docker compose up` on clean machine. Learn: multi-stage builds.
- P2-08 README visuals (2h): hologram GIF (audio-free), architecture diagram, one table of measured numbers. Learn: technical presentation.
- P2-09 Python 3.12 (2h): bump, re-lock, benchmark vs bench_05. AC: compare verdict PASS. Learn: upgrade-by-evidence.
- P2-10 Housekeeping (2h): runtime audio TTL, session cap/TTL, strip abs paths from API responses. Learn: resource bounds.
- [deferred by owner] own voice model; STT input.

## Phase 3 -- 3-4 YOE (≈5 weeks)
- P3-01 WOW: streaming end-to-end (LLM token stream -> sentence -> TTS -> RVC -> WebSocket audio). Target TTFA <1.5 s; p50/p95 published.
- P3-02 Second approach in registry (e.g. a zero-shot VC like Seed-VC) benchmarked head-to-head on speed with the same harness.
- P3-03 [deferred plan exists] quality metrics: speaker similarity + Whisper WER into the harness.
- P3-04 Tracing per turn (OpenTelemetry or Langfuse), token cost per conversation.
- P3-05 Failure modes doc + tests: LLM timeout, RVC OOM, empty transcript, long reply, persona injection.
- P3-06 ADRs: cascade-vs-zero-shot, kokoro choice, rvc for timbre, uv+extras, model manifest, streaming protocol.
- P3-07 Write-up: requirements -> solution -> results -> next.
