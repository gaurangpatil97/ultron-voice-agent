# Improvement: Own Ultron voice model

## Why
The current Ultron RVC model (`Hazza1/UltronV1`) is a community model, not ours.

## What
- Collect and clean Ultron clips (no music/SFX).
- Hold out 10-20 clips that are NEVER trained on (reference set for speaker similarity).
- Train RVC from its pretrained base on a GPU (Colab/Kaggle).
- Save as `models/kokoro_rvc/v02_<name>/` with its own `model.yaml`, and benchmark against `v01`.

## Notes & caveats
- Original scraped source audio (`ultron_source.wav`) is missing and must be recollected.

## Status
planned
