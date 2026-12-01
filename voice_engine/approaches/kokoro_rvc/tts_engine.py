"""
tts_engine.py
=============
Attempt 2's "base voice" layer: same swappable-engine interface as Attempt 1
(`synthesize(text) -> (audio, sample_rate)`), but the default engine is now
Kokoro-82M -- a real neural TTS model (ranked #1 on the open TTS Arena;
82M params, ONNX, runs comfortably on CPU) instead of Attempt 1's classic
offline engines (espeak-ng/pico/flite/pyttsx3, still included here as
fallbacks).

Why this matters for the RVC step downstream: RVC's HuBERT content encoder
extracts phonetic/prosodic content from whatever it's given. Feed it a
natural, expressive neural voice instead of a buzzy formant-synth one, and
the conversion has cleaner material to work with -- this is the single
biggest lever "Attempt 2" pulls versus Attempt 1's DSP-only and
classic-engine approaches.

Model files (not stored in this repo -- see README "One-time model setup"):
    assets/kokoro/kokoro-v1.0.fp16.onnx  (~164 MB)
    assets/kokoro/voices-v1.0.bin         (~28 MB, 54 voices)
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf


class EngineNotAvailable(RuntimeError):
    """Raised when an engine's required binary/package/model isn't present."""


class BaseEngine:
    name = "base"

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        raise NotImplementedError

    @staticmethod
    def _read_wav(path: str) -> tuple[np.ndarray, int]:
        audio, sr = sf.read(path, always_2d=False)
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        return audio.astype(np.float32), sr

    @staticmethod
    def _run(cmd: list[str]) -> None:
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


class KokoroEngine(BaseEngine):
    """Neural TTS (Kokoro-82M, ONNX). Cross-platform: pure Python + onnxruntime."""

    name = "kokoro"
    _shared: dict[tuple[str, str], object] = {}

    def __init__(
        self,
        voice: str = "am_michael",
        speed: float = 1.0,
        lang: str = "en-us",
        model_path: str | Path | None = None,
        voices_path: str | Path | None = None,
        **_ignored,
    ):
        if not model_path or not voices_path:
            raise EngineNotAvailable(
                "KokoroEngine requires explicit model_path and voices_path from model.yaml."
            )
        m_path = str(Path(model_path).resolve())
        v_path = str(Path(voices_path).resolve())
        if not (os.path.isfile(m_path) and os.path.isfile(v_path)):
            raise EngineNotAvailable(
                f"Kokoro model files missing (expected {m_path} and {v_path}). "
                "Run `python scripts/setup_models.py`."
            )
        try:
            from kokoro_onnx import Kokoro
        except ImportError as e:
            raise EngineNotAvailable("pip install kokoro-onnx") from e

        cache_key = (m_path, v_path)
        if cache_key not in KokoroEngine._shared:
            KokoroEngine._shared[cache_key] = Kokoro(m_path, v_path)
        self._kokoro = KokoroEngine._shared[cache_key]
        self.voice = voice
        self.speed = speed
        self.lang = lang

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        samples, sr = self._kokoro.create(
            text, voice=self.voice, speed=self.speed, lang=self.lang
        )
        return np.asarray(samples, dtype=np.float32), sr

    @staticmethod
    def list_voices() -> list[str]:
        # Male voices first -- the closest starting points for a male target model.
        return [
            "am_michael", "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam",
            "am_onyx", "am_puck", "bm_daniel", "bm_fable", "bm_george", "bm_lewis",
            "af_alloy", "af_aoede", "af_bella", "af_jessica", "af_kore", "af_nicole",
            "af_nova", "af_river", "af_sarah", "af_sky",
            "bf_alice", "bf_emma", "bf_isabella", "bf_lily",
        ]


class Pyttsx3Engine(BaseEngine):
    """Cross-platform system TTS via pyttsx3 (SAPI5 / NSSpeechSynthesizer / espeak-ng). Fallback."""

    name = "pyttsx3"

    def __init__(self, rate: int = 145, voice_id: str | None = None, **_ignored):
        try:
            import pyttsx3  # noqa: F401
        except ImportError as e:
            raise EngineNotAvailable("pip install pyttsx3") from e
        self.rate = rate
        self.voice_id = voice_id or None

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        import pyttsx3

        engine = pyttsx3.init()
        engine.setProperty("rate", self.rate)
        if self.voice_id:
            engine.setProperty("voice", self.voice_id)
        fd, path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            engine.save_to_file(text, path)
            engine.runAndWait()
            return self._read_wav(path)
        finally:
            engine.stop()
            if os.path.exists(path):
                os.remove(path)


class EspeakNGEngine(BaseEngine):
    name = "espeak-ng"

    def __init__(self, voice: str = "en-us", speed: int = 140, pitch: int = 20, **_ignored):
        self.bin = shutil.which("espeak-ng") or shutil.which("espeak")
        if not self.bin:
            raise EngineNotAvailable("espeak-ng not found on PATH")
        self.voice, self.speed, self.pitch = voice, speed, pitch

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        fd, path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            self._run([
                self.bin, "-v", self.voice, "-s", str(self.speed), "-p", str(self.pitch),
                text, "-w", path,
            ])
            return self._read_wav(path)
        finally:
            if os.path.exists(path):
                os.remove(path)


class PicoEngine(BaseEngine):
    name = "pico"

    def __init__(self, lang: str = "en-US", **_ignored):
        self.bin = shutil.which("pico2wave")
        if not self.bin:
            raise EngineNotAvailable("pico2wave not found (apt install libttspico-utils)")
        self.lang = lang

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        fd, path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            self._run([self.bin, "-l", self.lang, "-w", path, text])
            return self._read_wav(path)
        finally:
            if os.path.exists(path):
                os.remove(path)


class FliteEngine(BaseEngine):
    name = "flite"

    def __init__(self, voice: str = "rms", **_ignored):
        self.bin = shutil.which("flite")
        if not self.bin:
            raise EngineNotAvailable("flite not found (apt install flite)")
        self.voice = voice

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        fd, path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            self._run([self.bin, "-voice", self.voice, "-o", path, text])
            return self._read_wav(path)
        finally:
            if os.path.exists(path):
                os.remove(path)


ENGINES: dict[str, type[BaseEngine]] = {
    "kokoro": KokoroEngine,
    "pyttsx3": Pyttsx3Engine,
    "espeak-ng": EspeakNGEngine,
    "pico": PicoEngine,
    "flite": FliteEngine,
}


def get_engine(name: str, **options) -> BaseEngine:
    if name not in ENGINES:
        raise ValueError(f"Unknown engine '{name}'. Available: {list(ENGINES)}")
    return ENGINES[name](**options)


def list_available_engines() -> list[str]:
    available = []
    for name, cls in ENGINES.items():
        try:
            cls()
            available.append(name)
        except EngineNotAvailable:
            pass
        except Exception:
            pass
    return available
