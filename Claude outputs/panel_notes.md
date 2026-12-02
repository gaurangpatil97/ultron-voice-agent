# Panel notes (review #3, 2026-12-02)

---
# Client -- Brief: "Indie game studio wants an in-character NPC voice agent prototype. Must: speak replies in a custom character voice within ~1.5 s of the player finishing, run on one consumer GPU, swap character voice/persona via config, offline-capable except the LLM, documented setup in <30 min."
Check: config swap YES (registry + model.yaml); setup YES (uv + manifest); single GPU YES; latency NO (whole reply, 5-60 s); voice input NO.
| Meets brief | 4 | L1 |

---
# End User -- Verdict: setup is now followable; the experience then stalls on waits.
Veto "stuck in 2 min?" -> PARTLY: setup is 4 commands + ~600 MB download; first reply can take tens of seconds with no progress indicator beyond the UI state.
| Usability | 5 | L1 |

---
# Interviewer -- Verdict: now has real stories. 10 questions to prep:
1. Why cascade TTS->RVC instead of a single zero-shot TTS/VC? (cost, quality, control; Seed-VC tradeoff)
2. Your benchmark says gen time for the same sentence ranged 6 s to 60 s. Why? (be ready with per-stage data)
3. How did you set drift thresholds and how many runs back them?
4. How did you prove the numpy 1->2 upgrade changed nothing audible? (bench_04/05 vs 02/03)
5. Why pick Kokoro's am_michael and pitch -7? (F0 77 vs 116 Hz measurement)
6. How would you get time-to-first-audio under 1 s?
7. What happens when the LLM times out mid-turn? Is history consistent? (you fixed and tested this)
8. How do you version models and guarantee integrity? (manifest + sha256 + model.yaml)
9. How would this scale to 50 concurrent users on one GPU? (queueing, batching, RVC concurrency)
10. Prompt injection against the persona -- what's the blast radius? (max_tokens 220, no tools)
| Talking-point depth | 6 | L2 |

---
# ML Scientist -- Verdict: the drift benchmark is real engineering rigor; the timing data it collected is telling you something you haven't looked at.
Veto "believe the numbers?" -> PARTLY: audio-drift numbers yes; generation-time numbers vary up to 10x between identical runs and nobody flagged it.
| Dim | Score | Lvl | Evidence |
| ML rigor / eval | 5 | L1 | seeds, determinism, warmup, version stamps, used to validate numpy upgrade. Quality metrics deferred by owner (not scored as blocker). |
Top issues: (1) gen time s20: 6.0/6.2/60.5 s -- unexplained; (2) noise thresholds calibrated from one run pair (n=1); use >=3 repeats and set threshold at e.g. max observed + margin; (3) verdict excludes timing; (4) no TTS vs RVC split so you can't attribute the slowness.
L3 here: per-stage timing, p50/p95 over >=3 repeats, timing as a first-class verdict field.

---
# MLOps -- Verdict: reproducibility went from L0 to genuinely good in two days. Missing the boxes that prove it: CI + Docker.
Veto "runs off author's laptop?" -> PARTLY: fresh clone + uv sync + tests passed for me; torch extra + models unverified in my sandbox; no container.
| Dim | Score | Lvl | Evidence |
| Repro & deploy | 6 | L2 | uv.lock (469), cpu/gpu extras via explicit indexes, sha256 manifest, verify-only 8/8 |
Top issues: (1) no CI; (2) no Dockerfile (CPU image w/ `--extra cpu`, models mounted as volume); (3) Python 3.10 is EOL -- move to 3.12 and re-run benchmark (you have the tool for exactly this); (4) egg-info + .venv clutter in working tree (ignored, fine).

---
# PM -- Verdict: a persona demo, not a product yet; the 5-60 s wait kills the "conversation".
Veto "why does this exist?" -> PARTLY: "talk to a character voice with a reactive hologram" is clear; typed input + long silence undercuts it.
| Product clarity | 4 | L1 |
Issues: (1) latency is the product problem; (2) no voice input in a voice app; (3) no success metric (target TTFA).

---
# Recruiter -- Verdict: clicking in, but nothing above the fold makes me stay.
Veto "click deeper?" -> PARTLY: name + description fine; README has no screenshot/GIF of the hologram (your best asset!), no numbers, no CI badge.
| First impression | 4 | L1 |
Quick wins: 10-s GIF of the hologram speaking at top of README; one line of measured numbers; CI badge.

---
# Security -- Verdict: secrets handled right now; remaining big item is owner-deferred.
Veto "leak / sued?" -> NO leak found; legal item deferred by owner.
| Dim | Score | Lvl | Evidence |
| Security & data | 5 | L1 | .env gitignored; full key never in history (only 8-char prefix); reviews untracked; manifest pins sha256 |
Issues: (1) [deferred] voice model rights; (2) absolute paths in /health & /start responses; (3) no auth/rate limit -- fine while bound to 127.0.0.1, must change before any hosting (each /message spends OpenAI money).

---
# Senior SWE -- Verdict: clean, config-driven package; would approve with "add logging + lint" comments.
Veto "approve as a PR?" -> PARTLY: structure yes, but zero logging and no linter in CI.
| Dim | Score | Lvl | Evidence |
|---|---|---|---|
| Structure & quality | 7 | L2 | voice_engine registry, settings.py extra="forbid", no path hacks; scripts/setup_models.py still does sys.path.insert(ROOT) |
Top issues: (1) no logging anywhere in backend/voice_engine; (2) no ruff/format config; (3) whitespace-only text -> ConversationError -> 502 (conversation route maps every ConversationError to 502; split into InvalidInput(422) vs Upstream(502)); (4) registry typed to KokoroRVCApproach instead of a Protocol -> second approach needs a type change.
L3 here: typed `VoiceApproach` Protocol, structured logs w/ turn_id, ruff+mypy in CI.
Quick wins: ruff config; VoiceApproach Protocol; 422 for whitespace.

---
# Stack Architect -- Verdict: modern Python tooling now (uv w/ torch index extras is exactly how strong teams do it). Missing ruff and a streaming design.
Veto "stack a strong team picks today?" -> MOSTLY.
| Dim | Score | Lvl |
| Stack modernity & justification | 6 | L2 |
Search this run: open-source zero-shot VC moved fast -- Seed-VC advertises real-time conversion at ~300 ms algorithm delay with no training from a 1-30 s reference; MeanVC / X-VC target streaming. The registry you built makes a second approach a config change.
Wow factor (proposal): sentence-chunked streaming pipeline (LLM stream -> per-sentence Kokoro -> RVC -> audio chunks to browser) with per-stage p50/p95 and time-to-first-audio tracked by the existing benchmark harness.
Justification check: lil-gui debug panel, Three.js -- earned (it's the product's face). Nothing resume-driven.

---
# Tester -- Verdict: input validation solid; one wrong status code; no automated run.
Veto "garbage input?" -> MOSTLY HANDLED: ""/null/2001/bad sid/traversal all correct; "   " -> 502.
| Dim | Score | Lvl | Evidence |
| Testing & robustness | 6 | L2 | 12 unit pass on fresh clone without torch; integration marked |
Top issues: (1) no CI running these; (2) whitespace -> 502; (3) no test for LLM timeout path; (4) no frontend tests (acceptable at this stage).
