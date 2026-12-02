# Scorecard: ultron-voice   (2026-12-02, review #3)
Target role: AI/LLM Engineer   Target level: L3   Current overall: L1, edging L2 (was L1)
Positioning line: "Built a self-hosted streaming voice agent (LLM -> Kokoro TTS -> RVC) with versioned, checksum-verified models, a seeded drift-benchmark harness, and <1.5 s time-to-first-audio."
Owner-deferred (not scored as blockers): voice-model rights; quality metrics (similarity/WER).

| Dimension | Owner | Now | Target | Δ vs #2 | Status |
|---|---|---|---|---|---|
| Code structure & quality | Senior SWE | 7 (L2) | 8 | +1 | logging + ruff missing |
| ML rigor / eval | ML Scientist | 5 (L1) | 8 | +1 | seeded drift harness; timing 10x unstable, n=1 noise calib |
| Reproducibility & deploy | MLOps | 6 (L2) | 8 | +2 | uv.lock + extras + sha manifest; fresh clone works; no CI/Docker |
| Testing & robustness | Tester | 6 (L2) | 8 | 0 | 12/12 fresh; whitespace->502; no CI |
| Security & data | Security | 5 (L1) | 8 | +1 | clean; voice item deferred |
| Stack modernity | Stack Architect | 6 (L2) | 8 | +1 | uv done right; no ruff; py3.10 EOL |
| Product clarity | PM | 4 (L1) | 7 | 0 | latency kills the conversation |
| Meets client brief | Client | 4 (L1) | 7 | +1 | fails latency + voice input |
| Usability | End User | 5 (L1) | 7 | +1 | setup good; long silent waits |
| First impression | Recruiter | 4 (L1) | 8 | +1 | no GIF/numbers/badge |
| Talking-point depth | Interviewer | 6 (L2) | 8 | +1 | benchmark + upgrade story |

Phase 1: APPROVED (all P1 tasks done except ruff -> moved to P2-06). Current phase: 2.
Top 3 blockers: (1) latency -- whole reply synthesized before return, gen time 5-60 s, 10x run variance unexplained; (2) zero logging/observability; (3) no CI/Docker/visuals, so none of the good work is visible.
Next 3: per-stage timing (TTS vs RVC) + logging; GitHub Actions (ruff + pytest + frontend build); return-text-first / sentence chunking.
