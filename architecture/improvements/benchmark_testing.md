# Improvement: Objective voice metrics for benchmarks

Status: planned (not started)
Depends on: benchmark runner (benchmarks/run_benchmark.py), clean Ultron
reference clips (collected during own-model training)

## Why
Compare voice versions and approaches (kokoro_rvc v01 vs own-trained v02,
zero-shot, fine-tuned, distilled) with numbers, not just by ear. Same
three automatic metrics used across recent TTS / voice-cloning papers
(e.g. Seed-TTS-eval protocol, F5-TTS, Voice Conversion Challenge entries).

## Metrics
1. WER (intelligibility): transcribe each benchmark wav with Whisper,
   compare to the sentence text. Catches garbled words.
2. Speaker similarity (does it sound like Ultron): cosine similarity
   between speaker embeddings (WavLM-based speaker verification model,
   or ECAPA-TDNN) of each output vs reference Ultron clips.
3. UTMOS (predicted naturalness, 1-5): automatic MOS estimate. Note: may
   penalise an intentionally robotic/menacing timbre; use it to detect
   regressions between versions, not as an absolute grade.

## Reference clips (important)
- audio/reference/ultron/ (gitignored): 10-20 clean clips, no music/SFX.
- These clips must NEVER be used for training any model version. Held
  out, so similarity scores aren't the model grading its own homework.

## Prompt for the coding agent (when we implement)
Extend benchmarks/run_benchmark.py with an optional --metrics flag that,
per sentence, computes WER (Whisper, model size configurable in
config.yaml), speaker similarity vs audio/reference/ultron/ (mean cosine
similarity against all reference clips), and UTMOS. Store them in
report.json, add them to compare.py's table with drift thresholds as
constants, and print per-run averages. Models download on first use;
skip a metric with a clear warning if its model or the reference folder
is unavailable. Keep metrics optional so plain benchmark runs stay fast.
Add a README section citing: Harvard sentences (IEEE Recommended
Practice for Speech Quality Measurements, 1969), Seed-TTS-eval, UTMOS.

## Caveats
- Metrics are estimates of human judgement: shortlist with numbers,
  decide by listening.
- Small sentence sets are noisy: use 20-30 sentences for real
  version-vs-version decisions.