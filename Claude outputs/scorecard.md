# Scorecard: ultron-voice   (2026-11-25, review #1)
Target role: AI/LLM Engineer   Target level: L3   Current overall: L0-L1
Positioning line (aim): "Built a self-hosted streaming voice agent (STT->LLM->Kokoro TTS->RVC) with <1s time-to-first-audio, a speaker-similarity eval harness, and a voice model trained on consented data."

| Dimension | Owner persona | Now | Target | Status |
|---|---|---|---|---|
| Code structure & quality | Senior SWE | 3 (L1) | 8 | phase 1 — 3 copies, sys.path hack, no lint/types |
| ML rigor / eval | ML Scientist | 2 (L0) | 8 | phase 3 — pitch tuned by F0 (good), zero similarity/latency/MOS eval |
| Reproducibility & deploy | MLOps | 1 (L0) | 8 | phase 1 — no git, unpinned, 470MB weights in tree, no Docker |
| Testing & robustness | Tester | 3 (L1) | 8 | phase 1 — 3/10 fail, hardcoded /home/claude path |
| Security & data | Security | 1 (L0) | 8 | phase 1 — plaintext key at root, cloned-actor voice |
| Stack modernity | Stack Architect | 5 (L1) | 8 | phase 2 — FastAPI/Kokoro/Next16 fine; no streaming, no STT, no uv/ruff |
| Product clarity | PM | 3 (L1) | 7 | phase 2 — "talk to Ultron" is a toy; voice app with typed input |
| Meets client brief | Client | 2 (L0) | 7 | phase 2 |
| Usability | End User | 2 (L0) | 7 | phase 2 — 2 servers + torch + manual model setup, silently mock |
| First impression | Recruiter | 2 (L0) | 8 | phase 3 — not on GitHub; Marvel fan-project read |
| Talking-point depth | Interviewer | 4 (L1) | 8 | phase 3 — RVC/HuBERT/F0 is genuinely good material |

Current phase: 1   CTO phase sign-off: pending
Top 3 blockers:
1. No version control + key sitting in plaintext at root (and the app can't even find it).
2. Built on a cloned Marvel actor voice -> can't be shown publicly; needs a voice you have rights to.
3. No measurement: no latency numbers, no voice-similarity eval, no streaming -> nothing L3 to talk about.
Next 3 tasks: P1-01 rotate/move key, P1-02 consolidate to one repo + git init, P1-04 fix tests.
