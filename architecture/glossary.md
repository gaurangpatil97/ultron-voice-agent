# Glossary

## Terms
- **TTS (Text-to-Speech):** Software that converts written text into spoken audio.
- **RVC (Retrieval-based Voice Conversion):** Neural voice conversion that transforms an input voice's timbre to match a target speaker while keeping the original words and timing.
- **Voice conversion:** Changing who a recording sounds like without changing what is said.
- **Kokoro:** Fast, lightweight 82M-parameter ONNX TTS model (`kokoro-onnx`) used in stage 1 of `kokoro_rvc` to generate clean speech before RVC.
- **HuBERT:** Self-supervised speech representation model used by RVC to extract phonetic/content features from the input audio.
- **RMVPE:** Neural pitch-extraction model used by RVC to estimate fundamental frequency (`F0`) accurately from speech.
- **F0 / pitch:** Fundamental frequency of the voice in Hertz (Hz); higher F0 sounds higher-pitched, lower F0 sounds deeper.
- **Semitone:** Musical pitch step (12 semitones = 1 octave); used in RVC `pitch` shift to raise or lower the voice.
- **FAISS index:** Vector similarity index (`.index` file) built from the target speaker's training features to retrieve matching timbre nuances during RVC.
- **index_rate:** Blend weight (`0.0`–`1.0`) controlling how strongly RVC pulls features from the FAISS index toward the target speaker.
- **protect:** RVC parameter (`0.0`–`0.5`) that protects voiceless consonants and breath sounds from conversion artifacts.
- **Cascaded pipeline:** Multi-stage voice synthesis where one model's output feeds the next (here: Kokoro TTS -> RVC).
- **Approach:** A distinct voice synthesis architecture under `voice_engine/approaches/<approach>/` (e.g. `kokoro_rvc`).
- **Version:** A specific trained model checkpoint and parameter set under `models/<approach>/<version>/`.
- **model.yaml:** Per-version config file holding model-specific weights filenames and tuning parameters.
- **Benchmark run:** A numbered, non-overwriting execution of `benchmarks/run_benchmark.py` producing WAVs, `report.json`, and a line in `runs.txt`.
- **WER (Word Error Rate):** Intelligibility metric measuring transcription errors (substitutions, insertions, deletions) against the ground-truth text.
- **Speaker similarity (SIM):** Cosine similarity between speaker embeddings of generated audio and held-out reference Ultron clips.
- **UTMOS:** Automatic neural predictor of Mean Opinion Score (1–5) estimating perceived speech naturalness.
- **MOS (Mean Opinion Score):** Standard 1–5 subjective speech quality rating scale.
- **Harvard sentences:** Phonetically balanced English test sentences from the 1969 IEEE speech quality measurement standard (`s01`–`s05`).
- **LLM mode (live/mock):** `config.yaml` setting (`llm.mode`) choosing between real API calls (`live`, requires key) and deterministic $0 canned replies (`mock`).
- **Provider:** The LLM backend service configured in `config.yaml` (`llm.provider`, currently `openai`).
- **venv:** Isolated Python virtual environment (`.venv/`) keeping project dependencies separate from global Python.
- **uv:** Fast Python package and virtual environment manager.
- **Editable install:** Installing this repo (`pip install -e .`) so `voice_engine` and `backend` import directly from source without reinstalling after edits.
- **FastAPI:** Python web framework serving the backend REST API and static audio files.
- **uvicorn:** ASGI server that runs the FastAPI backend process.
- **Next.js:** React framework powering the `frontend/` web UI and Three.js Neural Core hologram.
- **Bloom:** Post-processing glow pass in Three.js that makes bright hologram lines and core elements radiate light.
- **Curl noise:** Divergence-free 3D noise field used in the hologram shaders for smooth, swirling, non-clumping motion.

## Naming conventions
- **Sentence IDs:** Permanent, zero-padded IDs (`s01`, `s02`, ...) in `benchmarks/sentences.yaml`; never renumbered, only appended.
- **Benchmark runs:** Folders named `bench_NN_<label>` (two-digit auto-incremented `NN`, lowercase `[a-z0-9-]` label) under `audio/benchmarks/<approach>/<version>/`, indexed in `runs.txt`.
- **Version folders:** `vNN_<name>` (e.g. `v01_spader_380e`) under `models/<approach>/`; frozen once created.
- **Approach folders:** `snake_case` (e.g. `kokoro_rvc`) matching in both `voice_engine/approaches/` and `models/`.
- **`audio/legacy/` folders:** Historical sample audio preserved from earlier experiments (e.g. `audio/legacy/batch_out/`, `audio/legacy/attempt_1/`).
- **Branch names:** One descriptive branch per task (e.g. `repo-reorg`, `feat/benchmarks`, `fix/pitch-gate`).
