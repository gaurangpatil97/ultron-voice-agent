# Improvement: LLM cost tracking

## Why
Track spend per message and analyse what drives cost.

## What
- Per message, log input/output tokens (OpenAI and Ollama both return them), input/output word counts, `$` for input, output, and total (per-token prices in `config.yaml`, since prices change), `₹` (exchange rate in `config.yaml`), and response time.
- Store one row per message in CSV or SQLite for analysis.

## Notes & caveats
- Input tokens include the personality prompt + remembered history, so cost per message rises as a conversation gets longer.

## Status
planned
