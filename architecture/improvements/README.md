# Improvements Backlog

| File | Summary | Status | Depends on |
| --- | --- | --- | --- |
| [benchmark_testing.md](benchmark_testing.md) | Add optional WER, speaker similarity, and UTMOS metrics to benchmarks | planned | `benchmarks/run_benchmark.py`, clean Ultron reference clips (`own_voice_model.md`) |
| [compare_any_runs.md](compare_any_runs.md) | Compare any two benchmark run folders across versions/approaches and save markdown reports | planned | `benchmarks/compare.py` |
| [llm_cost_tracking.md](llm_cost_tracking.md) | Log per-message token counts, word counts, USD/INR cost, and latency to CSV or SQLite | planned | `config.yaml` pricing & exchange rate |
| [local_llm_providers.md](local_llm_providers.md) | OpenAI-compatible adapter for cloud/local LLMs with optional fallback and HUD indicator | planned | — |
| [own_voice_model.md](own_voice_model.md) | Collect clean Ultron clips, hold out reference set, train own `kokoro_rvc` v02 on GPU | planned | Recollecting Ultron source audio |
| [alternative_voice_approaches.md](alternative_voice_approaches.md) | Implement and benchmark zero-shot, fine-tuned, and distilled TTS approaches vs `kokoro_rvc` | planned | Benchmarks, clean/generated Ultron audio |
| [latency_reduction.md](latency_reduction.md) | Return text before audio, stream sentence-by-sentence TTS, and measure p50/p95 per stage | planned | — |
| [voice_input.md](voice_input.md) | Push-to-talk microphone in chat UI + Whisper / faster-whisper STT | planned | — |
| [conversation_memory.md](conversation_memory.md) | Long-term memory, persisted history, and Ultron data access design | deliberately deferred | — |
| [runtime_audio_cleanup.md](runtime_audio_cleanup.md) | Auto-delete old files in `audio/runtime/` by age and max file count in `config.yaml` | planned | — |
| [docker.md](docker.md) | Two-container frontend/backend setup with `models/` mounted from disk | planned | — |
| [metallic_voice_layer.md](metallic_voice_layer.md) | Optional subtle metallic/sub-octave post-processing layer from `archive/attempt_1/src/voice_fx.py` | planned | — |
| [distributed_and_agentic.md](distributed_and_agentic.md) | Spread LLM/TTS/STT across spare home laptops and add controlled agent capabilities | idea | Scoping before build |
| [dependency_and_python_upgrade.md](dependency_and_python_upgrade.md) | Upgrade numpy (`>=2.0.2,<2.2`) via `uv.lock` and evaluate moving from Python 3.10 to 3.12/3.13 | partially done | Benchmarks before/after Python upgrade |
