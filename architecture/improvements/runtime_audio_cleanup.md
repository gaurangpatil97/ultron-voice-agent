# Improvement: Runtime audio cleanup

## Why
Files in `audio/runtime/` currently accumulate forever.

## What
- Auto-delete old files in `audio/runtime/` (age limit and max file count in `config.yaml`).

## Notes & caveats
- None noted yet.

## Status
planned
