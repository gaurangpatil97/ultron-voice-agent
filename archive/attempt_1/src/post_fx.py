"""
post_fx.py
==========
Optional, OFF by default. Now that the voice itself comes from a real
voice-conversion model (rvc_engine.py), it already carries Ultron's pitch
and timbre -- there's no need to reshape either with DSP the way Phase 1's
first draft did. The one thing a cloned voice clip doesn't have on its own
is a sense of space, so this module offers a single, optional, tasteful
addition: a small algorithmic room/chamber reverb.

Dependency-free (plain numpy/scipy comb + allpass filters -- no impulse
response file needed). Enable it via `post_reverb_mix` in config.yaml
(0 = off, ~0.12-0.25 = a subtle sense of a large room).
"""

from __future__ import annotations

import numpy as np
from scipy import signal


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
    comb_ms = [29.7, 37.1, 41.1, 43.7]
    comb_gains = [0.77, 0.802, 0.783, 0.764]
    allpass_ms = [5.0, 1.7]
    allpass_gain = 0.7

    wet = np.zeros_like(x, dtype=np.float64)
    for ms, g in zip(comb_ms, comb_gains):
        d = max(1, int(sr * ms / 1000))
        wet = wet + _comb(x, d, g)
    wet /= len(comb_ms)

    for ms in allpass_ms:
        d = max(1, int(sr * ms / 1000))
        wet = _allpass(wet, d, allpass_gain)

    peak = np.max(np.abs(wet)) + 1e-9
    src_peak = np.max(np.abs(x)) + 1e-9
    return (wet / peak * src_peak).astype(np.float64)


def apply_room_reverb(y: np.ndarray, sr: int, mix: float = 0.0) -> np.ndarray:
    """mix=0 returns audio unchanged. mix in (0, ~0.3] blends in a room tail."""
    if mix <= 0:
        return y
    y64 = y.astype(np.float64)
    wet = _schroeder_reverb(y64, sr)
    out = y64 * (1 - mix) + wet * mix
    peak = np.max(np.abs(out)) + 1e-9
    if peak > 0.98:
        out = out / peak * 0.98
    return out.astype(y.dtype if y.dtype.kind == "f" else np.float64)
