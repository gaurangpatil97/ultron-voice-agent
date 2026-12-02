# Conflicts (review #3)
1. ML Scientist "fix the timing noise first" vs Stack Architect "build streaming now". Resolution: per-stage timing first (half a day). Streaming built on an unexplained 10x variance will just stream unpredictably; you need the split to know if Kokoro (CPU ONNX?) or RVC is the culprit.
2. Recruiter "add a demo GIF now" vs Security "voice is deferred, don't showcase it". Resolution: GIF of the hologram + text with audio muted/cut is fine; don't put the cloned voice audio in the README until the voice item is resolved.
3. MLOps "move to Python 3.12" vs owner rule "don't upgrade deps unless that's the task". Resolution: do it as its own task, gated by your benchmark (same as numpy). That's an asset, not a risk.
4. Tester "422 for whitespace" vs Senior SWE "split error types". Same fix.
