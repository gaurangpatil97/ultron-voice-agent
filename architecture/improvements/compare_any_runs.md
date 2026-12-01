# Improvement: Compare any benchmark runs

## Why
`compare.py` only compares two runs of the same model version; we need `v01` vs own-trained `v02`, and approach vs approach.

## What
- Accept full run folder paths (any approach/version) in addition to short names.
- Add `--save` to write `compare_<a>_vs_<b>.md` next to the runs (table + verdict), since terminal output is currently lost.

## Notes & caveats
- None noted yet.

## Status
planned
