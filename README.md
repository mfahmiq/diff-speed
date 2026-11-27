[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/c/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/mfahmiq/diff-speed/rank.svg)](https://make.fun/c/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/mfahmiq/diff-speed/reward.svg)](https://make.fun/c/diff-speed-01-run-20261126)

# diff-speed

A faster drop-in replacement for `makefun-diff` 1.0.0, written for the
`diff-speed-01-run-20261126` make.fun bounty. It produces an exact Myers diff
in the same patch format as the vendor reference — same output, just faster.

## How it works

- **Line interning:** input lines are mapped to small integers once, so every
  comparison during the search is a cheap integer compare instead of a string
  compare.
- **Myers V-array search with backtracking:** the classic O(ND) Myers search
  over the interned lines, with the full V history kept so the exact edit
  script can be reconstructed — following the reference's greedy rule exactly
  (deletion wins ties, no edge pruning, snakes follow every equal run).
- **Peeled edge diagonals:** the first and last diagonals are handled
  separately, trimming work from the hot loop.
- **Sentinel snake:** a sentinel removes bounds checks from the inner snake
  loop.
- **Fast render:** patch operations and lines are pushed as separate entries
  and joined once at the end.

## Verification

- Fuzz vs the vendor oracle: **6,325/6,325 exact** (6,000 small cases, 300
  medium cases with block moves, and 25 edge cases covering empty texts,
  no-trailing-newline, CRLF, identical files, 5,000-line all-same /
  all-different files, one-side-empty 3,000-line files, and a full block
  swap).
- Practice set via `main.ts`: **4/4 exact**, byte-identical across two runs.
- Fresh generator-profile set (new seed, same generator): **4/4 exact** vs
  the oracle.
- Kit grade-local `--driver` process: passed, 4/4 cases, 4/4 checks.

## Speed

About **3–4.8x faster in-process** than the house baseline (startup netted
out by the grader's null-entry control); roughly 2.6x faster wall-clock on
the practice set including Node startup (median ~1535 ms vs ~4056 ms over
7 runs each).

## Files

- `solve.js` — the diff engine (interned Myers + fast render).
- `main.ts` — the CLI entry point.
- `TOURNAMENT.md` — build notes: the candidate tournament, benchmark
  rounds, and full verification log.

## Usage

```sh
node main.ts
```

Reads every case from `/input/cases.json` (or `MAKEFUN_INPUT_DIR`), answers
each one with `run()` from `solve.js`, and writes `/output/answers.json`
(or `MAKEFUN_OUTPUT_DIR`) — a JSON array of answers, one per case, in order.
No dependencies beyond Node.

## License

MIT — see [LICENSE](LICENSE).
