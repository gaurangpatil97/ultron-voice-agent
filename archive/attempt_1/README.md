# Attempt 1 (Archived)

This folder is kept strictly as a historical record and is excluded from packaging and tests.

- **What Attempt 1 was:** Classic offline/concatenative TTS (`flite`, `pico`, `espeak-ng`, `pyttsx3`) fed into RVC v2 (`Hazza1/UltronV1`), plus experimental DSP sound effects (`src/voice_fx.py`: sub-octave doubling, ring modulation, saturation, shelf EQ, Schroeder reverb).
- **Why it was replaced:** The classic base TTS engines sounded robotic and flat, which degraded RVC's HuBERT content encoding. Switching to **Kokoro-82M** neural TTS in Attempt 2 (`voice_engine/approaches/kokoro_rvc/`) produced far more natural prosody and dramatic Ultron cadence.
- **Note:** The duplicated `rvc_engine/` copy that lived here was removed during the repo reorganization; the active copy lives in `voice_engine/vendors/rvc_engine/`.
