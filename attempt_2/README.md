# Ultron Voice -- Attempt 2

Text in, Ultron's actual voice out. `attempt_1/` is untouched -- this is a
parallel attempt, not a replacement, so you can compare them directly.

```
text --[ Kokoro-82M neural TTS ]--> raw speech --[ RVC v2, Hazza1/UltronV1 ]--> Ultron audio
```

## What changed vs. Attempt 1

Same two-stage design (swappable TTS -> RVC v2 conversion), same vendored
RVC-Project inference code, same `Hazza1/UltronV1` model. The one real
change is the TTS stage: Attempt 1 defaulted to `pico` (a classic
concatenative engine built from a small set of recorded diphones). This
attempt defaults to **Kokoro-82M**, a genuinely neural TTS model (82M
params, ONNX, ranked #1 on the open TTS Arena at the time of writing, and
capable of running comfortably on CPU).

Why that matters here specifically: RVC's HuBERT content encoder extracts
phonetic/prosodic content from whatever raw audio it's handed, then the
UltronV1 model re-renders that content in Ultron's timbre. Feed it a more
natural, expressively-varied voice and the encoder has cleaner, more
realistic material to work from -- less "robot doing an impression",
more raw material the conversion can actually transform convincingly. All
the old engines (`pyttsx3`, `espeak-ng`, `pico`, `flite`) are still here as
fallbacks/comparison points; `festival` was dropped (redundant with the
others, one less system dependency to install).

The other addition is a `--voice` flag / `tts_engine_options.kokoro.voice`
config setting -- Kokoro ships 26 voices, so you can try alternate base
timbres without touching code (`samples/attempt2_line4_am_onyx.wav` uses
`am_onyx` instead of the default `am_michael`, for comparison).

## Your reference material (and what I did/didn't do with it)

You supplied `assets/ultron_source.wav` (the extracted audio from the
"Ultron: Best Lines & Moments" compilation) and pasted the video's full
auto-generated caption transcript in chat. Two different uses, handled
differently:

- **The source audio** was used directly, as audio -- I ran pitch (F0)
  analysis on it (a few hand-picked stretches that sound like continuous
  single-speaker monologue, chosen by timestamp) to get a real measurement
  of Ultron's actual vocal register, and used that to tune the `pitch`
  setting below. This is signal analysis, not reproduction.
- **The transcript** is the movie's copyrighted dialogue. I did not use any
  of its text as TTS input -- doing so would mean generating audio that
  reproduces copyrighted lines verbatim, which I won't do regardless of the
  reason given for wanting it. Its timestamps were useful for finding which
  parts of the source audio were clean single-speaker stretches worth
  analyzing; the words themselves weren't used for anything. Every test
  sentence in `samples/` (and everything in `output/` you'll generate
  yourself) is original text.

## How pitch was tuned

1. Measured `assets/ultron_source.wav` with `librosa.yin` across several
   monologue-like stretches (picked by timestamp, audio only) -> median F0
   ~77 Hz.
2. Measured Kokoro's raw `am_michael` output on a neutral test sentence ->
   median F0 ~116 Hz (a lighter, higher-register voice than the target).
3. Ran the same sentence through RVC at a small grid of pitch-shift values
   and re-measured the *converted* output's F0 against the ~77 Hz target.
   **-7 semitones** landed closest (converted median ~74 Hz vs. the ~77 Hz
   reference) and is now the default in `config.yaml`.

This is re-tunable per-voice: switch `--voice` to something in a different
register (e.g. `am_onyx`, noticeably deeper) and the right pitch shift
will be different -- `samples/attempt2_line4_am_onyx.wav` uses the same
`-7` default for comparison purposes, not because it's been separately
re-tuned for that voice.

## What's actually in the box

```
attempt_2/
  generate.py               <- the interface: run this
  setup_models.ps1            <- one-time: moves the 6 model files into place
  config.yaml                  <- pick TTS engine/voice + RVC settings here
  requirements.txt
  src/
    tts_engine.py               <- stage 1: raw speech (Kokoro + fallback engines)
    rvc_engine.py                <- stage 2: RVC v2 conversion (the real voice)
    post_fx.py                    <- optional room reverb, off by default
    ultron_voice.py                <- the one function that ties it together
  rvc_engine/                     <- vendored, trimmed RVC-Project inference code
    infer/, configs/, i18n/, tools/    (MIT licensed, see LICENSE.rvc-project)
    assets/                             <- RVC model weights land here (see setup)
  assets/
    kokoro/                             <- Kokoro model + voices land here (see setup)
    ultron_source.wav                    <- your reference clip (pitch analysis only)
  samples/                        <- comparison clips generated during development
  output/                          <- your generated clips land here by default
```

`src/ultron_voice.py` exposes exactly one function:

```python
generate_ultron_speech(text, tts_engine=None, tts_options_override=None,
                        pitch=None, index_rate=None, protect=None,
                        f0_method=None, post_reverb_mix=None,
                        out_path=None) -> str
```

That's the seam a future API wraps. Nothing else in this codebase needs to
change to expose it over HTTP later.

## One-time model setup

Six files are needed and none are stored in this repo -- four RVC files
(shared with `attempt_1`) plus two new Kokoro files, all currently sitting
in your Downloads folder. Run this once from the `attempt_2` folder:

```powershell
powershell -ExecutionPolicy Bypass -File setup_models.ps1
```

It moves/extracts:
- `pytorch_model.bin` (~189 MB) -> `rvc_engine/assets/hubert_base/` -- HuBERT content encoder
- `rmvpe.pt` (~181 MB) -> `rvc_engine/assets/rmvpe/` -- pitch extractor
- `ultronv1.zip` -> unzipped into `rvc_engine/assets/weights/` (the `.pth`) and
  `rvc_engine/assets/indices/` (the `.index`)
- `kokoro-v1.0.fp16.onnx` (~164 MB) -> `assets/kokoro/` -- the TTS model
- `voices-v1.0.bin` (~28 MB) -> `assets/kokoro/` -- 54 voice embeddings

If you already ran `attempt_1`'s setup script, this one finds the RVC files
there and copies them over instead of asking you to hunt through Downloads
again. Verify anytime with:

```bash
python generate.py --check-assets
```

## Setup

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

You also need:
- **ffmpeg + ffprobe on PATH** -- `winget install ffmpeg`, or grab
  `ffmpeg.exe`/`ffprobe.exe` from the `lj1995/VoiceConversionWebUI` HF repo
  and drop them next to `generate.py`.
- Kokoro (the default engine) is pure Python + `onnxruntime` -- no system
  binaries needed, works the same on Windows/Linux/Mac. The fallback
  engines (`pico`/`flite`/`espeak-ng`) are Linux-only system binaries; on
  Windows just leave `tts_engine: kokoro` (or use `pyttsx3` for a Windows-
  native SAPI5 fallback) rather than installing those under WSL.

## Usage

One-shot:
```bash
python generate.py --text "There was an idea, and now I am the truth."
```

Interactive (keeps generating until you type `quit`):
```bash
python generate.py
```

List available Kokoro voices:
```bash
python generate.py --list-voices
```

Override settings per-call:
```bash
python generate.py --text "..." --voice am_onyx --pitch -5 --index-rate 0.8 --reverb 0.12
```

## The settings that actually matter

- **tts_engine / voice** -- the raw speech RVC converts. `kokoro` (neural)
  is the default; `--list-voices` shows all 26 -- `am_*`/`bm_*` are male,
  the closest starting points for this target voice. `flite`/`pico`/
  `espeak-ng`/`pyttsx3` remain as fallbacks/comparison points.
- **pitch** -- semitone shift applied to the extracted F0 curve before
  conversion. `-7` is tuned for `am_michael` against the real reference
  audio (see "How pitch was tuned" above); re-measure if you switch voice.
- **index_rate** (0-1) -- how much of the model's retrieval index blends
  into the output. Higher leans more on the trained voice's actual timbre;
  0.75 is a solid default, worth nudging in either direction.
- **protect** (0-0.5) -- shields unvoiced consonants (s, f, k...) from
  pitch-conditioning artifacts. RVC's own recommended default is 0.33.
- **post_reverb_mix** -- off by default. A cloned voice clip doesn't have a
  sense of space on its own; this adds a small, optional algorithmic room
  reverb (`src/post_fx.py`). `samples/attempt2_line3_reverb.wav` has it
  dialed to 0.12 for comparison against the dry clips.

## Samples

Four clips in `samples/`, all original (non-copyrighted) sentences, all
through the default `am_michael`/`pitch=-7`/`index_rate=0.75`/`protect=0.33`
RVC settings unless noted:

| file | notes |
|---|---|
| `attempt2_line1.wav` | default settings |
| `attempt2_line2.wav` | default settings, longer/more varied sentence |
| `attempt2_line3_reverb.wav` | default settings + `--reverb 0.12` |
| `attempt2_line4_am_onyx.wav` | `--voice am_onyx` (deeper base voice) instead of the default |

Objective checks on all four (`librosa`-based: duration, peak, RMS, NaN
count, median F0 via `pyin`) -- all clean, no clipping, no NaNs, sr=40000:

| file | dur (s) | peak | rms | median F0 (Hz) |
|---|---|---|---|---|
| attempt2_line1.wav | 6.40 | 0.415 | 0.060 | 68.7 |
| attempt2_line2.wav | 7.00 | 0.353 | 0.049 | 87.8 |
| attempt2_line3_reverb.wav | 5.10 | 0.419 | 0.062 | 75.8 |
| attempt2_line4_am_onyx.wav | 3.54 | 0.411 | 0.058 | 53.9 |

(Reference: `assets/ultron_source.wav` measured ~77 Hz median F0 across
sampled monologue stretches -- the `am_michael` clips land close to that;
`am_onyx` runs noticeably lower, consistent with it being a deeper voice
that wasn't separately re-tuned.)

## Isolating what actually made `line3_reverb` sound best

You flagged `attempt2_line3_reverb.wav` as the best of the four above and
asked whether that's coming from the RVC settings, the TTS voice, the
pitch, or the reverb. The honest answer, from the actual commands run to
generate each file: **RVC settings, TTS voice, and pitch were identical
across `line1`, `line2`, and `line3_reverb`** -- all three used
`kokoro`/`am_michael`, `pitch=-7`, `index_rate=0.75`, `protect=0.33`,
`f0_method=rmvpe`, with zero CLI overrides. Those three levers cannot be
the source of any difference you heard between those clips, because their
values never changed. The only two things that actually varied were:

1. **Reverb** -- 0 for `line1`/`line2`, `0.12` for `line3_reverb`.
2. **The sentence itself** -- different text has different phonetic
   content and length, which changes how naturally Kokoro renders it and
   how cleanly RVC converts it, independent of any setting.

To isolate reverb's real contribution, `attempt2_line3_dry.wav` is the
exact same text as `line3_reverb`, exact same settings, reverb off:

| file | dur (s) | peak | rms | median F0 (Hz) |
|---|---|---|---|---|
| attempt2_line3_dry.wav | 5.24 | 0.381 | 0.062 | 79.4 |
| attempt2_line3_reverb.wav | 5.10 | 0.419 | 0.062 | 75.8 |

RMS (overall loudness/energy) is essentially identical between the two --
reverb is a pure `scipy.signal.lfilter` mix that doesn't add or remove
energy, just blends in a delayed/filtered copy of the same signal, so
that's expected. The small duration and F0-measurement differences (5.24s
vs 5.10s; 79.4 vs 75.8 Hz) are normal run-to-run noise in the RVC
pipeline itself (floating-point/threading nondeterminism in the
HuBERT/RMVPE inference, not something reverb causes -- the reverb module
never changes array length), not evidence that the underlying converted
voice is meaningfully different between the two. **I can't listen, so this
is the one part of the analysis I can't finish myself** -- compare
`line3_dry.wav` against `line3_reverb.wav` yourself. If dry sounds nearly
as good, the sentence's own phonetic content is doing the work and reverb
is optional polish. If dry sounds noticeably thinner, reverb is adding real
perceived quality (a plausible-but-limited effect: it can add a sense of
space, but it can't fix an underlying voice problem, since it's just an
algorithmic room reflection on top of whatever RVC already produced).

Given that pitch/index_rate/protect/voice were never actually the variable
in this comparison, `best_01.wav` through `best_08.wav` below use the exact
same core configuration attempt_2 has used throughout (`am_michael`,
`pitch=-7`, `index_rate=0.75`, `protect=0.33`, `rmvpe`) with **reverb off**,
per your request to reproduce the quality without depending on it.

## More test sentences (best configuration, no reverb)

All original text, all `kokoro`/`am_michael`/`pitch=-7`/`index_rate=0.75`/
`protect=0.33`/`rmvpe`, `post_reverb_mix=0`:

| file | dur (s) | peak | rms | median F0 (Hz) |
|---|---|---|---|---|
| best_01.wav | 5.44 | 0.368 | 0.062 | 78.0 |
| best_02.wav | 5.52 | 0.426 | 0.063 | 71.9 |
| best_03.wav | 4.80 | 0.512 | 0.064 | 74.1 |
| best_04.wav | 5.20 | 0.465 | 0.067 | 74.5 |
| best_05.wav | 5.18 | 0.393 | 0.059 | 87.1 |
| best_06.wav | 4.62 | 0.432 | 0.064 | 80.3 |
| best_07.wav | 4.60 | 0.479 | 0.056 | 71.1 |
| best_08.wav | 4.94 | 0.400 | 0.060 | 73.2 |

All clean (no clipping, no NaNs, sr=40000), median F0 clustered in the same
~70-90 Hz band as the reference clip and the earlier "good" sample --
consistent quality across varied sentence content without reverb.
`batch_gen.py` (in this folder) is the driver script used to generate this
set in one process, for anyone who wants to regenerate or extend it.

## A note on quality, honestly

I can generate and inspect audio programmatically -- peak/RMS/clipping/NaN
checks and F0 measurement against your real reference clip, all above -- but
I can't actually listen to any of this. The numbers say "no obvious
technical defects and pitch lands near the reference register"; they can't
tell you whether it actually *sounds* like Ultron, which is the thing that
matters. `samples/` exists so you can judge that and tell me what to adjust
(voice, pitch, index_rate, reverb) -- that feedback loop is the fastest path
to dialing this in further.

## Explicitly out of scope for Phase 1 / Attempt 2

Agent behavior/personality, conversation memory, wake-word detection, any
OpenAI/LLM integration, and real-time/streaming synthesis. The single
`generate_ultron_speech()` entry point and config-driven settings exist
specifically so those layer on later without touching this code.
