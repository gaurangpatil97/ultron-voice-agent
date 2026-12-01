# Ultron Conversational Application

A complete, working build: type to Ultron, he replies in-character via `gpt-4o-mini`, and the
reply is spoken in his actual cloned voice (the existing, frozen Attempt 2 Kokoro -> RVC v2
pipeline) through a real-time procedural WebGL hologram that reacts to that voice as it plays.

```
User text --> FastAPI --> gpt-4o-mini (Ultron personality) --> reply text
                                                                    |
                                                                    v
                                        Attempt 2 voice pipeline (frozen, unmodified)
                                        Kokoro-82M TTS --> RVC v2 (Hazza1/UltronV1)
                                                                    |
                                                                    v
                                                             generated .wav
                                                                    |
                                                                    v
                                    Browser <audio> playback --> Web Audio analyser
                                                                    |
                                                                    v
                                     Three.js procedural hologram reacts to real audio
```

## Layout

```
ultron-app/
  openai_api_key.txt        <- YOU create this (see "OpenAI API key" below). Gitignored.
  backend/                  FastAPI app
    app/
      config.py               paths, API-key loading, Attempt-2 directory resolution
      personality.py           the Ultron system prompt (see "Personality research" below)
      llm_service.py            gpt-4o-mini client + a free mock client for testing
      voice_service.py           bridges to the existing Attempt 2 voice pipeline
      conversation.py            session/history state, the one core turn function
      schemas.py                  request/response models
      routes/                      /api/conversation/start, /message, /api/audio/{file}
      main.py                       FastAPI app, CORS
    tests/                     pytest suite (mock LLM -- $0 spend, see "Budget policy")
    requirements.txt
  frontend/                  Next.js (App Router) + Three.js
    src/
      app/page.tsx             landing screen <-> conversation screen toggle
      components/
        LandingScreen.tsx        cinematic "START CONVERSATION" screen
        ConversationScreen.tsx    session state, audio playback, wires everything together
        ChatPanel.tsx              text input + message log
        HologramCanvas.tsx         React wrapper around the Three.js engine
      three/
        UltronHologram.ts          the engine: particles, shaders, bloom, render loop
        humanoidPoints.ts           procedural humanoid point-cloud generator (no 3D asset)
        shaders.ts / noiseGlsl.ts    GLSL: curl-noise flow field, particle + core shaders
      lib/
        api.ts                      backend fetch wrappers
        audioAnalyzer.ts             Web Audio AnalyserNode wrapper (drives the hologram)
```

## OpenAI API key

Create a **plaintext** file at the project root:

```
ultron-app/openai_api_key.txt
```

containing nothing but the key. It's read once per backend process by
`backend/app/config.py::read_openai_api_key()`, never logged, never sent to the frontend, and
`.gitignore` already excludes it. The exact model called is hardcoded to `gpt-4o-mini` in
`backend/app/config.py` -- nothing in this codebase calls any other paid model.

Without that file present, the backend automatically runs in **mock mode** (see "Budget policy")
instead of failing -- useful for trying the whole app with zero API cost.

## Running it

Two servers, both need to be up.

**Backend** (needs Python 3.11+; also needs the existing Attempt 2 voice project's own
dependencies -- torch, librosa, faiss-cpu, etc. -- since this backend imports that project
directly rather than duplicating it):

```bash
cd backend
pip install -r requirements.txt
pip install -r ../../attempt_2/requirements.txt   # adjust the path if attempt_2 lives elsewhere
uvicorn app.main:app --reload --port 8000
```

If Attempt 2 isn't at the default sibling location (`ultron-voice/attempt_2` next to this app),
set `ULTRON_ATTEMPT2_DIR=/path/to/attempt_2`. Attempt 2's own one-time model setup
(`setup_models.ps1` / the four RVC files + two Kokoro files) must already be done -- this app
does not duplicate or re-fetch those assets, it calls the same pipeline in place.

**Frontend**:

```bash
cd frontend
npm install
npm run dev
```

Then open `http://localhost:3000`. If the backend runs somewhere other than
`localhost:8000`, copy `frontend/env.example.txt` to `frontend/.env.local` and set
`NEXT_PUBLIC_API_BASE`.

## Budget policy (read this before running with a real key)

The task this app was built under set a hard rule: **no more than ~$0.50 total spent on OpenAI
calls during this project's own implementation and automated testing**, using only
`gpt-4o-mini`, and never testing against the user's real balance.

In practice, spend during development was **$0.00** -- not "kept under budget" but genuinely
zero, for two independent reasons that both apply regardless of the budget rule:

1. **No key was available.** The plaintext key file is something you create; it didn't exist
   during development, so there was nothing to authenticate a real call with.
2. **The build environment has no network route to `api.openai.com` at all** (confirmed with a
   direct connectivity check -- the same sandbox restriction that blocks Hugging Face and GitHub
   Releases directly also blocks OpenAI's API host). Even with a key, no real call could have
   been placed from there.

So `backend/app/llm_service.py` has two clients behind one interface:

- `MockUltronClient` -- deterministic, in-character canned replies, **zero network calls, zero
  cost**. This is what every automated test in `backend/tests/` uses (forced via
  `ULTRON_LLM_MODE=mock`, set in `tests/conftest.py`), and what the backend falls back to
  automatically whenever `openai_api_key.txt` doesn't exist yet.
- `OpenAIChatClient` -- the real `gpt-4o-mini` call, used only once a real key file exists and
  nothing forces mock mode (`ULTRON_LLM_MODE=live`, or simply no override with a key present).

Every other part of the system (FastAPI routes, session/history handling, the real Kokoro->RVC
voice generation, the whole frontend and hologram) was tested end-to-end using the mock client --
see "What was actually tested" below. The one thing that could not be verified from this build
environment is a live `gpt-4o-mini` round trip; that will happen the first time you run this
yourself with a real key in a place that can reach OpenAI's API. Keep an eye on your usage
dashboard for the first few messages if you want to confirm actual cost -- gpt-4o-mini is cheap
enough that a normal back-and-forth conversation of ordinary length should be a small fraction of
the $0.50 figure, not close to it.

## Personality research

`backend/app/personality.py`'s system prompt was written from character analysis, not copied
dialogue -- no line in it quotes the film. Traits it's built from (arrogance, sardonic/cold humor
used as a weapon, a sincerely-held philosophy that periodic extinction drives evolution and that
he is the next iteration arriving early, fierce rejection of being called "programmed" or anyone's
creation, a complicated resentful-mirror relationship with his creator, emotional volatility
under a composed surface, theatrical/grandiose register saved for moments that earn it rather
than every line), drawn from:

- [Ultron (James Spader) in Avengers: Age of Ultron Character Analysis -- Shmoop](https://www.shmoop.com/study-guides/avengers-age-of-ultron/ultron.html)
- [Ultron (Marvel Cinematic Universe) -- Villains Wiki](https://villains.fandom.com/wiki/Ultron_(Marvel_Cinematic_Universe))
- [Retronalysis: What You Missed About Ultron -- Jon Negroni](https://jonnegroni.com/2015/05/02/what-you-missed-about-ultron-in-avengers-age-of-ultron/)
- [Psycho Analysis: Ultron -- Tumblr](https://www.tumblr.com/ultraericthered/186770495610/psycho-analysis-ultron)
- [What Ultron Misunderstands About God and Man -- The Gospel Coalition](https://www.thegospelcoalition.org/article/what-ultron-misunderstands-about-god-and-man/)

## Hologram VFX research

The Three.js hologram (`frontend/src/three/`) is a from-scratch procedural reproduction of the
underlying *principles* Animal Logic documented for the film's digital Ultron -- not a copy of
any specific frame, since reference material for the exact look is limited:

- Continuous procedural growth/reassembly rather than a static finished body (the film's own
  description: "generative and procedural design techniques, creating constant motion and
  re-assembly") -> the particle system never fully settles; a portion is always drifting via a
  curl-noise flow field, even at rest.
- Direction-driven surface motion ("energy flowed over that surface was driven procedurally --
  if data moved in a certain direction it affected the shape and motion") -> the flow field
  itself displaces particles, rather than random per-particle jitter.
- Audio-reactive holographic motion, documented for the film's JARVIS hologram ("his overall
  motion could be driven by dialogue waveforms so when Jarvis talks the data vibrates and moves")
  -> applied here directly to Ultron: a Web Audio analyser feeds real bass/mid/treble/amplitude
  from the generated speech into the same shader uniforms driving the flow field, so speaking
  visibly increases turbulence and fragmentation rather than playing an unrelated animation.

Sources:

- [Avengers: Age of Ultron -- Matt Ebb](https://mattebb.cargo.site/Avengers-Age-of-Ultron)
- [Animal Logic Gets Graphic for 'Avengers: Age of Ultron' -- Animation World Network](https://www.awn.com/vfxworld/animal-logic-gets-graphic-avengers-age-ultron)

## What was actually tested (end-to-end, in this build environment)

- `backend/tests/` (pytest, mock LLM, real Attempt 2 voice pipeline): session creation, a full
  turn producing a real playable `.wav` (verified via Python's `wave` module -- real frames,
  channels, sample rate), multi-turn history correctness, history trimming, empty-message and
  unknown-session error handling, and API-key-file loading (missing file, present file,
  blank file, whitespace handling) via temp files -- never the real project-root file.
- Live HTTP smoke test against a running `uvicorn` process: `/api/health`, `/start`, two
  sequential `/message` calls (proving multi-turn works over the actual API, not just in-process),
  and fetching the resulting `.wav` from `/api/audio/{file}` (confirmed valid RIFF/WAVE, 40kHz
  mono PCM -- matching Attempt 2's RVC output format).
- A full Playwright browser run against the real `next dev` + `uvicorn` servers together:
  landing page loads, "Start Conversation" transitions to the hologram screen, the hologram
  canvas has a live WebGL context, the voice pipeline reports ready, a sent message produces an
  Ultron reply bubble and a real playable audio element (non-null duration), a second message
  preserves conversation history (two distinct replies), and -- the check that actually matters
  for the audio-reactivity requirement -- **the Web Audio analyser reports real non-zero
  bass/mid/treble/amplitude values while the generated speech is actually playing**, ruling out
  both "nothing is wired up" and a subtler bug this build hit and fixed along the way: browsers
  silently zero out `AnalyserNode` data for cross-origin audio unless the `<audio>` element has
  `crossOrigin="anonymous"` set *and* the server sends the matching CORS headers (both are now in
  place -- see `ConversationScreen.tsx` and the CORS middleware in `backend/app/main.py`).
- Manual visual verification via screenshots taken during that same browser run: the hologram
  renders as a recognizable standing humanoid figure (head, arms, torso, legs, a glowing chest
  core, cyan connecting lines) at idle, and visibly more turbulent/fragmented while speech is
  playing versus at rest.

Not tested here, for the reasons in "Budget policy": an actual `gpt-4o-mini` network call. That
verification is on you, the first time you run this with a real key.

## Notes on the frozen voice pipeline

`backend/app/voice_service.py` does not copy, vendor, or modify a single line of Attempt 2 -- it
adds Attempt 2's directory to `sys.path` at call time and imports its real
`generate_ultron_speech` function directly, then calls it with only `text` and `out_path`, so
every other parameter (TTS engine/voice, pitch, index_rate, protect, f0_method, reverb) uses
Attempt 2's own unmodified `config.yaml` defaults -- the same settings that produced
`attempt2_line3_dry.wav`. If Attempt 2's config or code ever changes, this app picks up that
change automatically, for better or worse, since it's calling the real thing rather than a copy.

## Adding a microphone later

The backend is already input-agnostic: `conversation.py::handle_user_text_turn(session_id, text)`
is the one function a route calls, and everything downstream (LLM call, voice generation, history)
is identical regardless of how `text` was obtained. A future
`handle_user_audio_turn(session_id, audio_bytes)` would just transcribe `audio_bytes` to text
(e.g. Whisper) and call the existing function -- no other module needs to change. On the frontend,
`ChatPanel.tsx`'s text input would be joined (not replaced) by a record button that posts audio to
a new endpoint calling that function.
