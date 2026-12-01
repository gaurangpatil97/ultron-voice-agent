# Improvement: Local LLM providers

## Why
Run both cloud and local LLMs as first-class options.

## What
- One OpenAI-compatible adapter covering OpenAI, Ollama, LM Studio, vLLM, and DeepSeek API; switch via `config.yaml` (`provider`, `model`, `base_url`).
- A separate adapter only for non-compatible APIs or models run directly in Python.
- Optional fallback (cloud fails -> local).
- HUD shows which provider answered.

## Notes & caveats
- Small local models stay in character worse and are slower on CPU; test before relying on them.

## Status
planned
