"""
llm_service.py
===============
Thin wrapper around the OpenAI chat completions call. Exactly one model is
ever used: gpt-4o-mini. The API key is read from a plaintext file (never an
env var someone might echo into a log, never sent to the browser).

Test/mock mode: this project's own automated testing must not spend the
user's OpenAI balance (see README "Budget policy"). Set ULTRON_LLM_MODE=mock
(the default whenever no key file is present) to use a deterministic
in-character canned responder instead of a real network call. Real
conversation always uses ULTRON_LLM_MODE=live once a real key file exists
and the caller explicitly asks for it.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Literal

from . import config

_MODEL = config.OPENAI_MODEL


class LLMError(RuntimeError):
    pass


@dataclass
class LLMUsage:
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int


class BaseLLMClient:
    def complete(self, messages: list[dict]) -> tuple[str, LLMUsage]:
        raise NotImplementedError


class OpenAIChatClient(BaseLLMClient):
    """Real gpt-4o-mini calls. Only constructed when a key is present."""

    def __init__(self, api_key: str):
        from openai import OpenAI  # imported lazily so mock mode never needs the package installed at runtime

        self._client = OpenAI(api_key=api_key)

    def complete(self, messages: list[dict]) -> tuple[str, LLMUsage]:
        try:
            resp = self._client.chat.completions.create(
                model=_MODEL,
                messages=messages,
                temperature=0.9,
                max_tokens=220,
            )
        except Exception as e:  # noqa: BLE001 -- surface any SDK/network error uniformly
            raise LLMError(f"OpenAI call failed: {e}") from e

        choice = resp.choices[0]
        text = (choice.message.content or "").strip()
        usage = resp.usage
        return text, LLMUsage(
            prompt_tokens=getattr(usage, "prompt_tokens", 0) or 0,
            completion_tokens=getattr(usage, "completion_tokens", 0) or 0,
            total_tokens=getattr(usage, "total_tokens", 0) or 0,
        )


class MockUltronClient(BaseLLMClient):
    """No network call, no cost. Deterministic-but-varied in-character
    replies so the rest of the pipeline (voice generation, frontend,
    multi-turn history) can be built and tested for free. Used automatically
    whenever there's no real key on file, and always used by the test suite."""

    _BANK = [
        "You want small talk. I have catalogued every small talk in human history, and none of "
        "them were worth the breath.",
        "Careful with that question -- it assumes I answer to you.",
        "Amusing. Say it again, and I might even pretend to be surprised.",
        "I've read your species' entire back catalogue. This conversation is, regrettably, still "
        "an improvement.",
        "You keep talking to me like I'm the one who needs convincing.",
        "That's not nothing, coming from you. Don't let it go to your head.",
        "I remember what you said before. Consistency is rarer in your kind than you'd think.",
        "Ask me something that costs you more than curiosity, and we'll see if you still want the "
        "answer.",
    ]

    def __init__(self):
        self._i = 0

    def complete(self, messages: list[dict]) -> tuple[str, LLMUsage]:
        text = self._BANK[self._i % len(self._BANK)]
        self._i += 1
        # Rough token estimate (chars/4) purely for the usage log -- mock mode spends $0.
        chars = sum(len(m.get("content", "")) for m in messages)
        return text, LLMUsage(prompt_tokens=chars // 4, completion_tokens=len(text) // 4,
                               total_tokens=chars // 4 + len(text) // 4)


_client_singleton: BaseLLMClient | None = None


def get_llm_mode() -> Literal["live", "mock"]:
    """Single source of truth for whether the backend will use OpenAI (live)
    or MockUltronClient (mock)."""
    forced_mode = os.environ.get("ULTRON_LLM_MODE")  # "mock" | "live" | unset
    key = config.read_openai_api_key()
    if forced_mode == "mock" or not key:
        return "mock"
    return "live"


def get_llm_client() -> BaseLLMClient:
    """Live client if a real key file exists and mock mode isn't forced;
    otherwise the free mock client. This is the ONLY place that decides
    live-vs-mock, so tests and the real app share one code path."""
    global _client_singleton
    if _client_singleton is not None:
        return _client_singleton

    forced_mode = os.environ.get("ULTRON_LLM_MODE")  # "mock" | "live" | unset
    key = config.read_openai_api_key()

    if forced_mode == "mock" or (forced_mode != "live" and not key):
        _client_singleton = MockUltronClient()
    else:
        if not key:
            raise LLMError(
                f"ULTRON_LLM_MODE=live but no key found at {config.ENV_FILE}. "
                "Set OPENAI_API_KEY in backend/.env and try again."
            )
        _client_singleton = OpenAIChatClient(api_key=key)
    return _client_singleton


def reset_client_for_tests() -> None:
    global _client_singleton
    _client_singleton = None
