import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

# Force mock mode for the whole test suite -- this project must not spend
# real OpenAI money during automated testing (see README "Budget policy").
os.environ["ULTRON_LLM_MODE"] = "mock"
os.environ.setdefault("ULTRON_ATTEMPT2_DIR", "/home/claude/attempt_2")


@pytest.fixture(autouse=True)
def _reset_llm_singleton():
    from app import llm_service

    llm_service.reset_client_for_tests()
    yield
    llm_service.reset_client_for_tests()


@pytest.fixture(autouse=True)
def _reset_sessions():
    from app import conversation

    conversation._sessions.clear()
    yield
    conversation._sessions.clear()
