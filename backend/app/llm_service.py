"""
llm_service.py
===============
OpenAI chat completions wrapper driven by root `config.yaml` (`settings.llm`)
and `.env` secrets.

- `llm.mode: "live"` (default): refuses to start if the API key is missing.
- `llm.mode: "mock"`: deterministic in-character replies ($0 spend).
- `ULTRON_LLM_MODE` env var overrides `config.yaml` (used by `pytest` so
  automated tests never hit the OpenAI API).
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Literal

from .settings import get_settings, read_api_key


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
    """Real OpenAI chat completions client."""

    def __init__(
        self,
        api_key: str,
        *,
        model: str,
        base_url: str | None,
        temperature: float,
        max_tokens: int,
        timeout: float,
    ) -> None:
        from openai import OpenAI

        kwargs: dict = {"api_key": api_key, "timeout": timeout}
        if base_url:
            kwargs["base_url"] = base_url
        self._client = OpenAI(**kwargs)
        self._model = model
        self._temperature = temperature
        self._max_tokens = max_tokens

    def complete(self, messages: list[dict]) -> tuple[str, LLMUsage]:
        try:
            resp = self._client.chat.completions.create(
                model=self._model,
                messages=messages,
                temperature=self._temperature,
                max_tokens=self._max_tokens,
            )
        except Exception as e:  # noqa: BLE001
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
    """Deterministic in-character replies for zero-cost testing."""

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

    def __init__(self) -> None:
        self._i = 0

    def complete(self, messages: list[dict]) -> tuple[str, LLMUsage]:
        text = self._BANK[self._i % len(self._BANK)]
        self._i += 1
        chars = sum(len(m.get("content", "")) for m in messages)
        return text, LLMUsage(
            prompt_tokens=chars // 4,
            completion_tokens=len(text) // 4,
            total_tokens=chars // 4 + len(text) // 4,
        )


_client_singleton: BaseLLMClient | None = None


def get_llm_mode() -> Literal["live", "mock"]:
    forced = os.environ.get("ULTRON_LLM_MODE")
    if forced in ("live", "mock"):
        return forced  # type: ignore[return-value]
    return get_settings().llm.mode


def validate_llm_startup() -> None:
    """Refuse to start when live mode is active and the configured API key is missing."""
    if get_llm_mode() == "live":
        settings = get_settings()
        if not read_api_key(settings):
            raise LLMError(
                f"llm.mode is 'live' but {settings.llm.api_key_env} is missing or empty "
                f"(expected in {settings.env_file} or environment). Add your key to .env "
                "or set llm.mode: 'mock' in config.yaml."
            )


def get_llm_client() -> BaseLLMClient:
    global _client_singleton
    if _client_singleton is not None:
        return _client_singleton

    mode = get_llm_mode()
    if mode == "mock":
        _client_singleton = MockUltronClient()
        return _client_singleton

    settings = get_settings()
    key = read_api_key(settings)
    if not key:
        raise LLMError(
            f"llm.mode is 'live' but {settings.llm.api_key_env} is missing "
            f"(expected in {settings.env_file})."
        )
    _client_singleton = OpenAIChatClient(
        api_key=key,
        model=settings.llm.model,
        base_url=settings.llm.base_url,
        temperature=settings.llm.temperature,
        max_tokens=settings.llm.max_tokens,
        timeout=settings.llm.timeout,
    )
    return _client_singleton


def reset_client_for_tests() -> None:
    global _client_singleton
    _client_singleton = None
