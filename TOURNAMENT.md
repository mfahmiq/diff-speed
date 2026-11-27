# diff-speed-01-run-20261126 — entry build notes

## Entry (ready for parent to push + submit; DO NOT push scratch/)
- `solve.js` (11,985 bytes) + `main.ts` (1,218 bytes) — the only entry files.
- `scratch/` holds the tournament prototypes/bench scripts (NOT part of the
  entry; do not include in the submitted repo).
- Free entry, no fee. Deadline 2026-11-29T06:07Z (13:07 WIB 29 Nov).

## Champion design (C10r)
Interned-int Myers with V-array + backtrack (exact replica of the
reference's greedy rule: deletion wins ties, no edge pruning, snakes follow
every equal run), peeled edge diagonals, sentinel snake (no bounds checks),
fast render (op + line pushed as separate entries, one join).

## Tournament (judge brief criteria in weight order: exactness first, then CPU time)
Round 1 — practice set, 5 runs, median ms per 4-case set (baseline 1524):
C1 V-rows/string-snake 681 · C2 +interning 644 · C3 +flat-V 846 ·
C4 string+flat 1033 · C5 +fast-paths 914 · C7 plain-Array rows 672.
All 6 passed the fuzz gate (2,500 random cases + 20 edge cases each, 0 mismatches).
Round 2 — 9 runs: C2 457 · C8 +sentinel 443 · C9 +peeled-edges 367 ·
C10 +both 369 · C11 flat+sentinel 831 · C13 pooled-views 631. All 0 fuzz mismatches.
Round 3 — interleaved, 11 rounds practice + 7 rounds fresh generator-profile
cases: C10 417/394 · C9 554/501 · C2 652/631 · C9p 656/710 · BASE 1681/1577.
Round 4 — interleaved, 9 rounds: C10r 636/780 · C10 731/812 · C10nr 629/730 ·
BASE 3033/3723 (machine heavily loaded this run; ratios hold).
Rejected: bidirectional Myers, patience/histogram anchoring, bit-parallel
Myers, WASM (exactness risk / not JS-TS source); flat V history and pooled
views (measured slower); plain-Array rows (measured slower).

## Verification of the final solve.js + main.ts
- Fuzz vs vendor oracle: 6,325/6,325 exact (6,000 small + 300 medium with
  block moves + 25 edge cases: empty texts, no-trailing-newline, CRLF,
  identical, 5,000-line all-same/all-different, one-side-empty 3,000 lines,
  full block swap).
- Practice set via main.ts: 4/4 exact; two runs byte-identical.
- Fresh generator-profile set (new seed, same generator): 4/4 exact vs oracle.
- Kit grade-local --driver process: passed 1, cases_passed 4/4, checks 4/4,
  L1 regrade reproduced byte for byte.
  result_sha256 d027f924eb70a52a41d4df30515432579f76002c8254e1b7fbee0b49431dcd9b
  (note: server runs node v26.13.1 vs local v24.22.1, so server sha differs).
- Process-level timing, practice set, 7 runs each (wall incl. Node startup):
  ours 1411–1930 ms (median ~1535) vs baseline 3389–4695 ms (median ~4056)
  ≈ 2.6x wall; in-process CPU ratio ≈ 3.0–4.8x (startup netted out by the
  grader's null-entry control).

## Notes for submit
- V-history memory ≈ (D+1)^2 Int32 entries; D ≈ 3,500–4,000 on this
  generator's profile (≈ 64 MB), bounded well under the 1024 MB sandbox.
- No transcripts were bundled by this builder session (parent handles
  bundle/push/submit); grade-local reports authored 0 without a bundle.
- solve.js/main.ts were written fresh in this session across 2+ write
  messages per file (no code copied from any previous entry).
