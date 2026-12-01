import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = BACKEND_DIR.parent
for p in (str(ROOT_DIR), str(BACKEND_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

# Force mock mode for the whole test suite -- automated testing must never
# spend OpenAI balance.
os.environ["ULTRON_LLM_MODE"] = "mock"


@pytest.fixture(autouse=True)
def _reset_settings_and_llm():
    from app import llm_service, settings

    settings.reset_settings_cache()
    llm_service.reset_client_for_tests()
    yield
    settings.reset_settings_cache()
    llm_service.reset_client_for_tests()


@pytest.fixture(autouse=True)
def _reset_sessions():
    from app import conversation

    conversation._sessions.clear()
    yield
    conversation._sessions.clear()
