"""Approach registry for loading and validating voice synthesis backends."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from .approaches.kokoro_rvc.ultron_voice import KokoroRVCApproach

APPROACH_REGISTRY: dict[str, type[KokoroRVCApproach]] = {
    "kokoro_rvc": KokoroRVCApproach,
}


def get_approach_adapter(approach: str) -> type[KokoroRVCApproach]:
    if approach not in APPROACH_REGISTRY:
        raise ValueError(
            f"Unknown voice approach {approach!r}. Available: {list(APPROACH_REGISTRY)}"
        )
    return APPROACH_REGISTRY[approach]


def load_voice(
    approach: str,
    version: str,
    *,
    models_dir: str | Path,
    shared_dir: str | Path,
    device: str = "auto",
    post_reverb_mix: float = 0.0,
    overrides: dict[str, Any] | None = None,
) -> KokoroRVCApproach:
    cls = get_approach_adapter(approach)
    version_dir = Path(models_dir) / approach / version
    return cls(
        version_dir=version_dir,
        shared_dir=Path(shared_dir),
        device=device,
        post_reverb_mix=post_reverb_mix,
        overrides=overrides,
    )


def check_voice_assets(
    approach: str,
    version: str,
    *,
    models_dir: str | Path,
    shared_dir: str | Path,
) -> tuple[bool, str]:
    try:
        adapter = load_voice(
            approach,
            version,
            models_dir=models_dir,
            shared_dir=shared_dir,
        )
    except Exception as e:  # noqa: BLE001
        return False, str(e)

    missing = adapter.missing_assets()
    if missing:
        return (
            False,
            "Voice model weight files are missing:\n  "
            + "\n  ".join(str(p) for p in missing)
            + "\nRun `python scripts/setup_models.py` to place them.",
        )
    return True, ""
