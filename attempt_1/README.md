# Ultron Voice -- Phase 1

Text in, Ultron's actual voice out.

```
text --[ TTS engine ]--> raw speech --[ RVC v2 voice conversion ]--> Ultron audio
```

This is Phase 1.5, really: the first draft used only DSP (pitch shift, ring
modulation, reverb) to fake a synthetic voice, because this project was
built inside a sandboxed cloud container that couldn't reach Hugging Face or
any cloud TTS/voice-cloning API. That draft is gone now -- this one uses a
real voice-conversion model, [`Hazza1/UltronV1`](https://huggingface.co/Hazza1/UltronV1),
an RVC v2 model trained on Ultron's actual voice (380 epochs, 3040 steps),
via [RVC-Project's](https://github.com/RVC-Project/Retrieval-based-Voice-Conversion-WebUI)
inference pipeline with RMVPE pitch extraction. No more compensating for a
generic voice with heavy effects -- the model IS the voice now.

## How the model actually got here

Same sandbox, same restriction: no direct route to huggingface.co. What's
different this time is your computer is linked to this session, so its
browser could reach Hugging Face even though the sandbox's own network
couldn't. The model files were fetched by driving your desktop's browser
pane to the right download URLs (with your permission -- it asks before
using a new site), staged from your Downloads folder into the sandbox over
the file bridge, and that's what's now running the conversion you can hear
in `samples/`.

The four files that came from that (hubert_base, rmvpe.pt, the UltronV1
model + index) are genuinely large -- hundreds of MB combined -- past what
this project's normal file-delivery path will move in one go. They're
already sitting in your Downloads folder right now. `setup_models.ps1` (in
this folder) moves them into place; see "One-time model setup" below.

## What's actually in the box

```
ultron-voice/
  generate.py            <- the interface: run this
  setup_models.ps1        <- one-time: moves the 4 model files into place
  config.yaml              <- pick TTS engine + RVC settings here
  requirements.txt
  src/
    tts_engine.py           <- stage 1: raw speech (swappable engines)
    rvc_engine.py            <- stage 2: RVC v2 conversion (the real voice)
    post_fx.py                <- optional room reverb, off by default
    ultron_voice.py            <- the one function that ties it together
  rvc_engine/                 <- vendored, trimmed RVC-Project inference code
    infer/, configs/, i18n/, tools/    (MIT licensed, see LICENSE.rvc-project)
    assets/                             <- model weights land here (see setup)
  samples/                    <- comparison clips generated during development
  output/                      <- your generated clips land here by default
```

`src/ultron_voice.py` exposes exactly one function:

```python
generate_ultron_speech(text, tts_engine=None, pitch=None, index_rate=None,
                        protect=None, post_reverb_mix=None, out_path=None) -> str
```

That's the seam a future API wraps. Nothing else in this codebase needs to
change to expose it over HTTP later.

## One-time model setup

The four files below are already in your Downloads folder (fetched during
this session). Run this once from the `ultron-voice` folder:

```powershell
powershell -ExecutionPolicy Bypass -File setup_models.ps1
```

It moves/extracts:
- `pytorch_model.bin` (~189 MB) -> `rvc_engine/assets/hubert_base/` -- HuBERT content encoder
- `rmvpe.pt` (~181 MB) -> `rvc_engine/assets/rmvpe/` -- pitch extractor
- `ultronv1.zip` -> unzipped into `rvc_engine/assets/weights/` (the `.pth`) and
  `rvc_engine/assets/indices/` (the `.index`)

If any file is missing, the script tells you which and where to get it again
(`lj1995/VoiceConversionWebUI` on Hugging Face for the first two, `Hazza1/UltronV1`
for the third). Verify anytime with:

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
- **The default TTS engine (`pico`) is Linux-only.** This project was
  developed and tested in a Linux sandbox. On Windows, either run this
  under WSL (`sudo apt install libttspico-utils espeak-ng flite`, same as
  the sandbox), or switch `tts_engine: pyttsx3` in `config.yaml` -- it uses
  Windows' built-in SAPI5 voices with zero extra installs. Try both against
  the RVC model; which base voice converts more cleanly is worth actually
  comparing, not assuming.

## Usage

One-shot:
```bash
python generate.py --text "There was an idea, and now I am the truth."
```

Interactive (keeps generating until you type `quit`):
```bash
python generate.py
```

Override settings per-call:
```bash
python generate.py --text "..." --tts-engine flite --pitch 0 --index-rate 0.75 --reverb 0.15
```

## The settings that actually matter

- **tts_engine** -- the raw speech RVC converts. pico/flite (concatenative,
  built from real recorded speech) feed the model's HuBERT content encoder
  cleaner input than espeak-ng's pure formant synthesis; that's why pico is
  the default. `samples/ultron_line3_flite.wav` is here specifically so you
  can compare against the pico-based clips.
- **pitch** -- semitone shift applied to the extracted F0 curve before
  conversion. 0 is standard when your TTS voice and the target are both
  male, which is the case here; only shift if a voice you try sits in a
  noticeably different register.
- **index_rate** (0-1) -- how much of the model's retrieval index blends
  into the output. Higher leans more on the trained voice's actual timbre;
  0.75 is a solid default, worth nudging in either direction.
- **protect** (0-0.5) -- shields unvoiced consonants (s, f, k...) from
  pitch-conditioning artifacts. RVC's own recommended default is 0.33.
- **post_reverb_mix** -- off by default. A cloned voice clip doesn't have a
  sense of space on its own; this adds a small, optional algorithmic room
  reverb (`src/post_fx.py`) if you want one. `samples/ultron_line1_reverb.wav`
  vs `ultron_line1_default.wav` is the same line with/without it.

## A note on quality, honestly

I can generate and inspect audio programmatically (checked all four sample
clips for clipping, silence, NaNs -- all clean, sr=40000, peak <0.6), but I
can't actually listen. `samples/` has four clips specifically so you can
judge the thing that actually matters -- whether it sounds like Ultron --
and tell me what to adjust (TTS engine, pitch, index_rate, reverb) if it's
not there yet. That feedback loop is the fastest path to dialing this in.

## Explicitly out of scope for Phase 1

Agent behavior/personality, conversation memory, wake-word detection, any
OpenAI/LLM integration, and real-time/streaming synthesis. The single
`generate_ultron_speech()` entry point and config-driven settings exist
specifically so those layer on later without touching this code.
