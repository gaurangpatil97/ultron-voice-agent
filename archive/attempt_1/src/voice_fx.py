"""
voice_fx.py
===========
The part that actually makes it sound like "Ultron" rather than a generic
narrator: a DSP chain applied on top of whatever base engine produced the
raw speech (see tts_engine.py).

Everything here is plain numpy/scipy/librosa math -- no model weights, no
downloads, fully deterministic and offline. Chain, in order:

  1. Pitch shift down          -> deepens the voice
  2. Sub-octave doubling layer -> a faint, slightly-detuned second voice
                                   underneath the main one (synthetic/layered
                                   quality, not a single clean human throat)
  3. Ring modulation            -> the classic "robot/vocoder" metallic edge,
                                   mixed in at low depth so it colors the
                                   voice instead of destroying intelligibility
  4. Harmonic saturation        -> soft-clip drive for a bit of growl/weight
  5. Tilt EQ                    -> low-mid boost + high shelf cut, for the
                                   "big metal chest" low end and to shave off
                                   thin/harsh top end
  6. Algorithmic reverb         -> a small Schroeder reverb (parallel combs +
                                   series allpass) for space/gravitas
  7. Normalize                  -> peak-safe output

Three presets (subtle / medium / heavy) control how far each stage is pushed.
Tune the numbers in `PRESETS` to taste -- that's the primary "iterate on
quality" knob for this project.
"""

from __future__ import annotations

import numpy as np
from scipy import signal
import librosa

PRESETS = {
    "subtle": dict(
        pitch_semitones=-2.0, layer_mix=0.15, ring_freq=42, ring_depth=0.05,
        drive=1.25, low_shelf_db=3, high_shelf_db=-2, reverb_mix=0.14,
    ),
    "medium": dict(
        pitch_semitones=-3.5, layer_mix=0.25, ring_freq=55, ring_depth=0.12,
        drive=1.8, low_shelf_db=5, high_shelf_db=-4, reverb_mix=0.22,
    ),
    "heavy": dict(
        pitch_semitones=-5.0, layer_mix=0.35, ring_freq=68, ring_depth=0.22,
        drive=2.6, low_shelf_db=7, high_shelf_db=-6, reverb_mix=0.32,
    ),
}


def apply_ultron_fx(y: np.ndarray, sr: int, intensity: str = "medium") -> tuple[np.ndarray, int]:
    if intensity not in PRESETS:
        raise ValueError(f"intensity must be one of {list(PRESETS)}, got {intensity!r}")
    p = PRESETS[intensity]
    y = y.astype(np.float32)

    # 1. Pitch shift down
    y = librosa.effects.pitch_shift(y, sr=sr, n_steps=p["pitch_semitones"])

    # 2. Sub-octave doubling layer (slightly detuned + delayed copy, mixed low)
    layer = librosa.effects.pitch_shift(y, sr=sr, n_steps=-0.2)
    delay = int(0.012 * sr)
    layer = np.pad(layer, (delay, 0))[: len(y)]
    y = y * (1 - p["layer_mix"] * 0.5) + layer * p["layer_mix"]

    # 3. Ring modulation (mixed in at low depth for a metallic edge, not a full dalek effect)
    t = np.arange(len(y)) / sr
    carrier = np.sin(2 * np.pi * p["ring_freq"] * t).astype(np.float32)
    y = y * (1 - p["ring_depth"]) + (y * carrier) * p["ring_depth"]

    # 4. Harmonic saturation (soft-clip drive, gain-compensated)
    drive = p["drive"]
    y = np.tanh(y * drive) / np.tanh(drive)

    # 5. Tilt EQ: low-mid shelf boost + high shelf cut
    y = _shelf_filter(y, sr, freq=280, gain_db=p["low_shelf_db"], kind="low")
    y = _shelf_filter(y, sr, freq=3800, gain_db=p["high_shelf_db"], kind="high")

    # 6. Algorithmic reverb, mixed in
    wet = _schroeder_reverb(y, sr)
    y = y * (1 - p["reverb_mix"]) + wet * p["reverb_mix"]

    # 7. Peak-safe normalize
    peak = np.max(np.abs(y)) + 1e-9
    y = (y / peak) * 0.95

    return y.astype(np.float32), sr


def _shelf_filter(x: np.ndarray, sr: int, freq: float, gain_db: float, kind: str) -> np.ndarray:
    """RBJ Audio-EQ-Cookbook low/high shelving biquad."""
    if abs(gain_db) < 1e-6:
        return x
    A = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * freq / sr
    alpha = np.sin(w0) / 2 * np.sqrt((A + 1 / A) * (1 / 0.9 - 1) + 2)
    cos_w0 = np.cos(w0)
    sqrtA = np.sqrt(A)

    if kind == "low":
        b0 = A * ((A + 1) - (A - 1) * cos_w0 + 2 * sqrtA * alpha)
        b1 = 2 * A * ((A - 1) - (A + 1) * cos_w0)
        b2 = A * ((A + 1) - (A - 1) * cos_w0 - 2 * sqrtA * alpha)
        a0 = (A + 1) + (A - 1) * cos_w0 + 2 * sqrtA * alpha
        a1 = -2 * ((A - 1) + (A + 1) * cos_w0)
        a2 = (A + 1) + (A - 1) * cos_w0 - 2 * sqrtA * alpha
    else:  # high shelf
        b0 = A * ((A + 1) + (A - 1) * cos_w0 + 2 * sqrtA * alpha)
        b1 = -2 * A * ((A - 1) + (A + 1) * cos_w0)
        b2 = A * ((A + 1) + (A - 1) * cos_w0 - 2 * sqrtA * alpha)
        a0 = (A + 1) - (A - 1) * cos_w0 + 2 * sqrtA * alpha
        a1 = 2 * ((A - 1) - (A + 1) * cos_w0)
        a2 = (A + 1) - (A - 1) * cos_w0 - 2 * sqrtA * alpha

    b = np.array([b0, b1, b2]) / a0
    a = np.array([1.0, a1 / a0, a2 / a0])
    return signal.lfilter(b, a, x).astype(np.float32)


def _comb(x: np.ndarray, delay: int, gain: float) -> np.ndarray:
    a = np.zeros(delay + 1)
    a[0] = 1.0
    a[delay] = -gain
    return signal.lfilter([1.0], a, x)


def _allpass(x: np.ndarray, delay: int, gain: float) -> np.ndarray:
    b = np.zeros(delay + 1)
    b[0] = -gain
    b[delay] = 1.0
    a = np.zeros(delay + 1)
    a[0] = 1.0
    a[delay] = -gain
    return signal.lfilter(b, a, x)


def _schroeder_reverb(x: np.ndarray, sr: int) -> np.ndarray:
    """Small, dependency-free Schroeder/Moorer style reverb (no impulse-response file needed)."""
    comb_ms = [29.7, 37.1, 41.1, 43.7]
    comb_gains = [0.77, 0.802, 0.783, 0.764]
    allpass_ms = [5.0, 1.7]
    allpass_gain = 0.7

    wet = np.zeros_like(x)
    for ms, g in zip(comb_ms, comb_gains):
        d = max(1, int(sr * ms / 1000))
        wet = wet + _comb(x, d, g)
    wet /= len(comb_ms)

    for ms in allpass_ms:
        d = max(1, int(sr * ms / 1000))
        wet = _allpass(wet, d, allpass_gain)

    peak = np.max(np.abs(wet)) + 1e-9
    return (wet / peak * (np.max(np.abs(x)) + 1e-9)).astype(np.float32)
