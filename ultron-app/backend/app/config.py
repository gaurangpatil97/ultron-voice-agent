"""
config.py
=========
Central place for paths and settings. No secrets live in code -- the OpenAI
key is loaded from `ultron-app/backend/.env` (`OPENAI_API_KEY`) via
python-dotenv (never baked into a committed file, never logged, never sent to
the frontend).
"""
from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

# backend/app/config.py -> backend/app -> backend -> ultron-app (project root)
PROJECT_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = PROJECT_ROOT / "backend"
STATIC_DIR = BACKEND_DIR / "static"
GENERATED_AUDIO_DIR = STATIC_DIR / "generated"
ENV_FILE = BACKEND_DIR / ".env"

load_dotenv(ENV_FILE)

OPENAI_API_KEY_FILE = Path(os.environ.get("OPENAI_API_KEY_FILE", str(PROJECT_ROOT / "openai_api_key.txt")))

OPENAI_MODEL = "gpt-4o-mini"  # hardcoded on purpose -- never call any other paid model from this app

# Where the existing (frozen) Attempt 2 Kokoro->RVC voice project lives.
# Resolution order:
#   1. ULTRON_ATTEMPT2_DIR env var, if set
#   2. <project_root>/../attempt_2   (sibling layout: .../ultron-voice/{attempt_2,ultron-app})
#   3. <project_root>/attempt_2      (nested layout, if someone copies attempt_2 inside this app)
def resolve_attempt2_dir() -> Path:
    env = os.environ.get("ULTRON_ATTEMPT2_DIR")
    if env:
        return Path(env).resolve()
    sibling = (PROJECT_ROOT.parent / "attempt_2").resolve()
    if (sibling / "src" / "ultron_voice.py").is_file():
        return sibling
    nested = (PROJECT_ROOT / "attempt_2").resolve()
    if (nested / "src" / "ultron_voice.py").is_file():
        return nested
    # Return the sibling guess anyway; callers surface a clear error if it's wrong.
    return sibling


ATTEMPT2_DIR = resolve_attempt2_dir()

# Conversation memory bounds (keeps token/cost usage predictable; doesn't
# affect what the user sees -- the model just stops seeing the very oldest
# turns once a conversation runs long).
MAX_HISTORY_MESSAGES = 20

# CORS: the Next.js dev server (and whatever origin the user runs it from).
ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def read_openai_api_key(path: Path | None = None) -> str | None:
    """Read the OpenAI API key from `OPENAI_API_KEY` (loaded from
    `backend/.env`). When an explicit `path` is passed (e.g., in tests),
    reads that file directly. Never raises for a missing key/file."""
    if path is not None:
        if not path.is_file():
            return None
        key = path.read_text(encoding="utf-8").strip()
        return key or None

    load_dotenv(ENV_FILE, override=False)
    key = os.environ.get("OPENAI_API_KEY", "").strip()
    if key:
        return key
    return None
