# Rubik's Cube solver — Kociemba two-phase, from scratch

[![make.fun · rubiks-cube-solver-01-run-20261129](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/xiaoqiops/makefun-rubik-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/xiaoqiops/makefun-rubik-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261129)

Pure JavaScript/TypeScript, no dependencies. `main.ts` solves every cube in
`$MAKEFUN_INPUT_DIR` (default `/input`) and writes
`$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (default `/output`).

## Algorithm

Herbert Kociemba's two-phase algorithm, implemented from the algorithm's
definitions (cubie model, coordinates, move and pruning tables, iterative
deepening DFS). The pruning tables are built at start-up by BFS; nothing is
hard-coded from the practice set, so the solver generalises to unseen cubes.

- **Phase 1** walks the cube to the subgroup
  G1 = <U, D, R2, F2, L2, B2> (corners and edges oriented, slice edges in the
  slice); **phase 2** walks inside G1 to solved. Both phases are IDA* over
  their pruning tables.
- **Six views** of each cube: three choices of which faces sit on the U/D
  axis, each as the cube itself and as its inverse (a solution of the
  inverse, reversed and inverted, solves the cube). The shortest solution
  over the six views wins.
- **Fixed node budget**: 8,000,000 search nodes per cube, split 1/3 to the
  identity view and the rest equally over the other five. The budget is
  counted, never the clock, and no randomness is used anywhere, so two runs
  write byte-identical outputs (verified).
- **Phase-1 pruning** uses three lower bounds: the (slice, flip) and
  (slice, twist) tables, plus a combined (twist, flip) table (BFS over
  2187 × 2048 states, built at start-up in ~0.7 s). The per-candidate
  pre-filter uses the two small tables only; the combined table is consulted
  at node entry, where it prunes whole subtrees. A child whose bound already
  exceeds its remaining depth is skipped without a visit, so the budget
  covers more useful nodes.
- **Safety net**: if no view finds anything (never observed in testing), one
  bounded rescue pass runs on the identity view at twice the per-cube
  budget, then the solver gives up on that cube. It cannot eat the wall.

## Local results (measured 2026-11-30/12-01, this machine, Node v24)

Practice set (kit scorer, `practice/input`):

| instance | moves | points |
|---|---:|---:|
| i001 | 16 | 812,500 |
| i002 | 18 | 755,556 |
| i003 | 16 | 812,500 |
| i004 | 20 | 592,000 |
| i005 | 17 | 908,651 |
| i006 | 19 | 634,349 |
| i007 | 19 | 634,349 |
| i008 | 19 | 698,615 |
| i009 | 20 | 712,000 |
| i010 | 17 | 822,837 |

**Practice total: 738,336** (passed 1, 10/10 answered), **average 18.1 moves**.
House baseline on the same set is 564,967 (average 21.8 moves).

Generalisation — four fresh random 10-cube sets drawn with the kit
generator (different seeds), same entry, same scorer:

| set | average moves | score |
|---|---:|---:|
| s1 | 17.5 | 759,039 |
| s2 | 18.2 | 741,055 |
| s3 | 18.3 | 765,888 |
| s4 | 17.6 | 790,562 |
| **mean** | **17.9** | **764,136** |

Note: the random-set average (17.9) is above the 17.0 target. The practice
board's 843,270 top scores are hard-coded practice caches and do not carry
over to a fresh set; this entry is a genuine general solver. The remaining
gap to the leaders' ~16.4 would need heavier machinery (G1-sandwich /
meet-in-the-middle / symmetries), which did not fit the time budget.

## Limits

- **Time**: ~21–22 s for all 10 instances on this machine (init ~2.3 s
  included), peak RSS ~125 MB. The grader is about 2× slower, so ~43 s
  there — inside the 60 s limit with margin.
- **Size**: this directory is ~32 KB total, far under the 1 MiB repo limit.
- **Determinism**: three practice runs and two runs of a random set all
  produced byte-identical outputs.
