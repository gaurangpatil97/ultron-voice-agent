"""
tts_engine.py
=============
Thin, swappable "base voice" layer.

Every engine implements one method:

    synthesize(text: str) -> (audio: np.ndarray[float32, mono], sample_rate: int)

`voice_fx.py` then takes that raw speech and turns it into the Ultron-style
sound. Keeping this layer dumb and swappable is the whole point of Phase 1's
architecture: the FX chain, the CLI, and a future API layer never need to
change when the underlying speech engine changes.

Engines included today are all fully offline / zero-download, because the
sandbox this project was first built in only had network access to PyPI,
npm, and the Ubuntu package archive -- Hugging Face, GitHub Releases, the
Coqui/Silero/Bing TTS endpoints etc. were all unreachable, which rules out
today's neural voice-cloning models (Coqui XTTS-v2, Kokoro, Resemble
Chatterbox, ElevenLabs...) from being downloaded/called *inside that sandbox*.
See README.md -> "Upgrading the base voice" for how to drop a neural engine
in later (it's a ~30 line class, registered in ENGINES below) once you're
running this on a machine with normal internet access.

Recommended default: `pyttsx3`. It's a thin wrapper that automatically uses:
  - SAPI5 on Windows       (e.g. Microsoft David/Zira/Mark -- already on your PC)
  - NSSpeechSynthesizer on macOS
  - espeak-ng on Linux
...so the *same code* picks up whatever the best already-installed system
voice is, no model download required anywhere.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import platform

import numpy as np
import soundfile as sf


class EngineNotAvailable(RuntimeError):
    """Raised when an engine's required binary/package isn't installed on this machine."""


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


class Pyttsx3Engine(BaseEngine):
    """Cross-platform system TTS via pyttsx3 (SAPI5 / NSSpeechSynthesizer / espeak-ng)."""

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

    @staticmethod
    def list_voices() -> list[str]:
        import pyttsx3

        engine = pyttsx3.init()
        return [f"{v.id}  |  {v.name}" for v in engine.getProperty("voices")]


class EspeakNGEngine(BaseEngine):
    """espeak-ng CLI. Linux: `apt install espeak-ng`. Windows: official espeak-ng installer."""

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
    """SVOX pico2wave. Linux only: `apt install libttspico-utils`."""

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
    """CMU flite. Linux: `apt install flite`. Voices: kal, kal16, awb, rms, slt."""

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


class FestivalEngine(BaseEngine):
    """Festival's text2wave. Linux: `apt install festival`."""

    name = "festival"

    def __init__(self, **_ignored):
        self.bin = shutil.which("text2wave")
        if not self.bin:
            raise EngineNotAvailable("text2wave not found (apt install festival)")

    def synthesize(self, text: str) -> tuple[np.ndarray, int]:
        fd, path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        try:
            proc = subprocess.run(
                [self.bin, "-o", path], input=text.encode(), check=True,
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
            )
            return self._read_wav(path)
        finally:
            if os.path.exists(path):
                os.remove(path)


ENGINES: dict[str, type[BaseEngine]] = {
    "pyttsx3": Pyttsx3Engine,
    "espeak-ng": EspeakNGEngine,
    "pico": PicoEngine,
    "flite": FliteEngine,
    "festival": FestivalEngine,
}


def get_engine(name: str, **options) -> BaseEngine:
    if name not in ENGINES:
        raise ValueError(f"Unknown engine '{name}'. Available: {list(ENGINES)}")
    return ENGINES[name](**options)


def list_available_engines() -> list[str]:
    """Probe which engines actually work on this machine right now."""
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
