# Improvement: Alternative voice approaches

## Why
Compare alternative TTS/voice-conversion architectures against `kokoro_rvc` via benchmarks, aiming for lower latency and strong Ultron voice fidelity.

## What
Three approaches to compare against `kokoro_rvc` via benchmarks:
- Zero-shot voice-cloning TTS.
- Fine-tuning a TTS model directly on Ultron (single stage).
- Distilling the current pipeline (generate hours of audio with it, train a fast single-stage TTS on that).

Each becomes `models/<approach>/vNN/` + `voice_engine/approaches/<approach>/`.

## Notes & caveats
- Goal includes lower latency; judge on speed and on how much it sounds like Ultron.

## Status
planned
