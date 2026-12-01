# Improvement: Docker packaging

## Why
Containerise frontend and backend for reproducible deployment while keeping voice models swappable.

## What
- Two containers: frontend, and backend with `voice_engine` inside.
- `models/` mounted from disk, not baked into images, so switching voice versions needs no rebuild.
- A separate voice container only if voice moves to a GPU machine.

## Notes & caveats
- None noted yet.

## Status
planned
