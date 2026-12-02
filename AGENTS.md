# AGENTS.md: rules for any coding agent working in this repo

Ultron voice agent. Read README.md first.
Commands: architecture/commands.md · Terms & naming: architecture/glossary.md
· Backlog: architecture/improvements/

## Structure: where things go
- backend/: FastAPI app. frontend/: Next.js + hologram.
- voice_engine/: voice CODE only (approaches/<approach>/, vendors/).
- models/: weights only. models/_shared/ for shared models;
  models/<approach>/<version>/ holds weights + model.yaml.
- audio/: all audio output (gitignored). benchmarks/: sentences + scripts.
- scripts/: setup and utilities. architecture/: docs.
- archive/: historical code. Never imported, never edited.
- Don't create new top-level folders without asking.

## Configuration
- config.yaml (root) is the single control file. New settings go there and
  are validated in backend/app/settings.py (extra="forbid").
- No hardcoded paths, ports, model names, or tunable values in code.
- Secrets only in .env, referenced by env var name. Never print, log, or
  commit them.
- Model-specific params live only in that version's model.yaml. Switching
  approach/version must stay a config-only change.

## Adding a version or approach
- New version: new folder models/<approach>/<vNN_name>/ with weights +
  model.yaml. Existing version folders are frozen: never modify them.
- New approach: voice_engine/approaches/<approach>/ implementing the same
  interface, registered in registry.py, plus models/<approach>/. If backend
  routes or frontend need changes for it, flag that.
- Benchmark every new version with benchmarks/run_benchmark.py.
- Add every new weight file to models/manifest.yaml (URL, size, SHA-256).

## Scope and behaviour
- Do only what the task asks. No extra features "while you're at it":
  suggest them instead.
- If a change alters behaviour (what the user sees or hears, startup,
  defaults), say so explicitly in the report.
- Don't upgrade dependencies unless the task is about dependencies.
- Dependencies are managed only through `pyproject.toml` + `uv.lock` (`uv add` / `uv remove` / `uv sync`). Never `pip install` into the venv.

## Git
- One branch per task. Commit after each logical step, only when tests
  pass, with a clear message.
- Never stage or commit model weights (*.pth, *.onnx, *.bin, *.pt,
  *.index), any .wav, or .env. Check `git status` before every commit.
- Never force-push, rewrite history, or delete branches/tags unless asked.
- Don't change git config.

## Testing and verification
- Before every commit: backend tests (`python -m pytest -q` in backend/).
  Frontend changes also need `npx tsc --noEmit` and `npm run build`.
- Report real command output (counts, errors), not just "tests pass".
- If something fails: stop and report. Don't push through.
- Changes that affect voice output: run a benchmark and compare against
  the previous run.

## Keep docs in sync (same commit as the change)
- Any new, changed, renamed or removed command, script, CLI flag, or run
  behaviour: update architecture/commands.md (short: command, what it
  does, flags). Check it against the script's --help output.
- New term, abbreviation, or naming convention: architecture/glossary.md.
- Setup or structure changes: README.md.
- Deferred ideas: a new file in architecture/improvements/ plus a row in
  its README.md index. Not code.

## Off limits
- archive/ is read-only. Existing model version folders are frozen.
- Never delete benchmark runs in audio/benchmarks/.
