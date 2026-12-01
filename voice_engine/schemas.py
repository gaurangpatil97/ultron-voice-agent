"""Pydantic schemas for per-version model.yaml manifests."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class KokoroRVCWeights(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rvc_checkpoint: str
    rvc_index: str
    kokoro_model: str
    kokoro_voices: str
    hubert_dir: str
    rmvpe_model: str


class KokoroRVCParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tts_engine: str = "kokoro"
    tts_voice: str = "am_michael"
    tts_speed: float = Field(default=1.0, gt=0.0, le=3.0)
    tts_lang: str = "en-us"
    pitch: int = Field(default=-7, ge=-24, le=24)
    index_rate: float = Field(default=0.75, ge=0.0, le=1.0)
    protect: float = Field(default=0.33, ge=0.0, le=0.5)
    f0_method: Literal["rmvpe", "pm", "fcpe"] = "rmvpe"
    rms_mix_rate: float = Field(default=1.0, ge=0.0, le=1.0)


class KokoroRVCModelManifest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approach: Literal["kokoro_rvc"]
    version: str
    description: str = ""
    created_at: str = ""
    weights: KokoroRVCWeights
    params: KokoroRVCParams
