# Improvement: Latency reduction

## Why
Replies take 5-12+ s before audio starts.

## What
- Return text before audio.
- Split replies into sentences and synthesise/stream them one by one so sentence 1 plays while the rest renders.
- Measure p50/p95 per stage.

## Notes & caveats
- None noted yet.

## Status
planned
