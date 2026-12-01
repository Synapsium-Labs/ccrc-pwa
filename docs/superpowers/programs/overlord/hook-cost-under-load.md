# Hook cost under load: task note

Wave 290 of the Overlord programme, run 4595. Tests only: no change to the session hook (`ccd/session-hook.sh`) or to
its jq programs. No deviation number was allocated; departures are recorded below by slug. The programme's
coordinator folds what the ledger should learn from this note into the ledger.

This piece adds no dependence on the coding harness: it changes how two test suites read a jq program's cost, and
nothing it touches runs inside a Claude Code session.

## 1. The problem

Since #3963 merged, merge-queue groups were thrown out by two cost cases of the session hook, in pull requests that
do not touch the hook:

| Case | Queue run | Read | Bound |
|---|---|---|---|
| `session-hook-approval-deny.test.ts`, "timing: 40 KB of distinct build-path assignments is denied, no slower than main (at most 3.5x class mode)" | 46716665428, server 3/12 | deny 4889.6 ms, class 1238.4 ms (3.95x) | 4334.4 ms (3.5x) |
| `session-hook-prune-deny.test.ts`, "quotes: deny stays within the startup-adjusted 06aed21ff bound at 64 KB" | 46724355654, server 12/12 | current 11799 cpu ms, baseline 7554 | 11331 (1.5x) |

#3963's own first queue run failed on a hook timing ratio too. The coordinator measured both cases on the fleet test
box at #3963's parent and at #3963, three runs each, alternating: both pass 6 of 6 on both trees, and prune-deny's
quotes row reads current/baseline 1.30 to 1.40 on both. So #3963 did not slow the hook. The cases are load-sensitive:
the approval deny's ratio read one wall-clock sample of each mode, and the prune deny's cost row the faster of two, so
one load episode on the measured side decided the case.

## 2. Re-measured before the edit

At main 8ff9f4fa5e, on a quiet box (load 1.6 to 2.5), six interleaved pairs each, reference first, wall and CPU read
together (they agree to 0.1% on a quiet box):

| Pin | Per-pair ratio, range | Faster of six, each side | Bound |
|---|---|---|---|
| build-path assignments, deny/class | 2.30 to 2.62 | 2.44 | 3.5 |
| `cd ~/.local/ && ` x 2700, deny/class | 1.97 to 2.40 | 2.19 | 3.0 |
| quotes/deny 64 KB, hook/gate baseline | 1.18 to 1.35 | 1.32 | 1.5 |

The two approval-deny pins hold 30% to 40% of headroom; a single sample of either mode lost all of it on a loaded
shard, where the queue run read the assignments ratio at 3.95x, about 1.6 times its quiet value. The prune row's headroom is thinner,
12% to 25%, and its finding is in §7.

## 3. What changed

- **One CPU runner.** `childCpu`, the prune deny's measure since D-8334 (the CPU a run spent, from bash's `times`) with
  D-8354's input from a file, moved unchanged into `server/test/cpuRun.ts`. The prune deny imports it, and its three
  cases still pin it. The approval deny's ratio pins now read it too, through `modeCpuBy`, instead of wall time.
- **One interleaved reader.** `fasterOfInterleaved(rounds, reference, measured, time)` in `cpuRun.ts`: `rounds` pairs,
  the reference first in every pair, each side the fastest of its own samples. The prune deny's `costReading` and the
  approval deny's `modeRatioReading` both call it; neither keeps a loop of its own.
- **Approval deny:** both mode-ratio pins (`cd` at 3x, build-path assignments at 3.5x) read `modeRatioReading`, four
  pairs (`RATIO_PAIRS`), class first, and print their reading and every pair. The assignments pin keeps its one
  deny run that checks the reason. Bounds and timeouts unchanged.
- **Prune deny:** the four 64 KB cost rows read three pairs (`COST_PAIRS`), up from two. Bounds, floors, sizes,
  baselines and timeouts unchanged. Its scan's counts follow the move (`expect` 106, `scaled` 5).
- **Pins with no CPU spent:** `fasterOfInterleaved` (order, cells, a spike in all but one pair not read, a cost
  every pair pays read, zero pairs refused), `costReading` (six calls in order, each cell the fastest of three),
  `modeRatioReading` (eight calls, cells, the printed line) and `modeCpuBy` (the argv, the payload, a failed run
  refused).

### Departures, by slug

- **`cost-pairs-three-not-four`.** The brief asked for N small enough to fit the timeout under load. Four pairs on the
  prune deny's quotes/deny row took 164 s of its 300 s timeout on the fleet test box, where one sample costs about
  20 s of CPU; three take about 125 s. The approval deny's pins are cheaper per pair and keep four.
- **`approval-ratio-reads-cpu`.** The approval deny's two ratio pins read CPU rather than wall time, the measure the
  prune deny has used since D-8334; their absolute "under 1 s" pins still read wall time through `denyJqMs`, as before.

## 4. Every session-hook timing or cost case, changed or not

| Suite | Case | Changed | Why |
|---|---|---|---|
| approval-deny | `cd` x 2700, at most 3x class mode | yes | one wall sample of each mode |
| approval-deny | 40 KB build-path assignments, at most 3.5x class mode | yes | one wall sample of each mode |
| approval-deny | 40 KB of `claude -a `, under 1 s | no | one sample against a fixed ceiling, not a comparison of two samples; it guards backtracking that costs seconds |
| approval-deny | `~/.local/share/` then 40 KB of `./`, under 1 s | no | the same |
| approval-deny | 40 KB of `upstream-a -a ` reading the deny file, under 1 s | no | the same |
| prune-deny | the four 64 KB cost rows | yes | the faster of two pairs |
| prune-deny | the four linearity rows | no | already four alternating rounds read by the median of per-round differences (D-9118) |
| prune-deny | the cost measure's three cases (D-8334, D-8354) | no | they pin the runner, not a program's cost |
| gate-equivalence | the quiz row at 32 and 64 KB, within 1.15x of the row deleted | no | already CPU and the faster of three interleaved rounds; it keeps its own restated copy of the runner, a candidate to import `cpuRun.ts` |
| session-hook | SessionStart at most 4.2x the cheap PostToolUse arm | no | perf job only (`CCRC_PERF`), median of 40 pairs |
| session-hook | compact start at most 4x the cheap arm | no | perf job only, median of 20 pairs |
| session-hook | the spool's increment under 1.5x | no | perf job only, median of 40 pairs |
| session-hook | the three p95 budgets of 40 runs | no | perf job only, one side against a fixed budget |

No other `session-hook*` suite compares two timings.

## 5. Mutation rows

Each changed reader goes red on the regression it exists for, after this change, and is green without the mutation
(the runs in §6). The program mutant evaluates the hook's Bash deny branch twice (the deny side about 2x, the class
side untouched), built in a scratch copy of the tree; the reader mutants edit `cpuRun.ts` in the same copy.

| Mutant | Case | Reading | Verdict |
|---|---|---|---|
| deny branch twice | approval-deny `cd` pin | deny 9361, class 2096 cpu ms, 4.47x against 3x | red |
| deny branch twice | approval-deny assignments pin | deny 3172, class 640 cpu ms, 4.96x against 3.5x | red |
| deny branch twice | prune-deny quotes/deny cost row | current 18526, bound 10087.5 cpu ms | red |
| deny branch twice | prune-deny dqsub/deny cost row | current 240, bound 171 cpu ms | red |
| deny branch twice | prune-deny class cost rows | unchanged class path | green, as they should be |
| `Math.max` for the measured side's `Math.min` | `costReading`, `fasterOfInterleaved` and `modeRatioReading` pins | | red, all three |
| measured side first in each pair | the same three pins | | red, all three |

## 6. Runs

Each changed file alone, at most two workers, through the fleet test wrapper, on the fleet test box. The box's own
load is not readable from the session that ran them; the readings carry it, and the local box sat at load 2 to 10.

| Run | File | Tests | Readings (against bound) | Slowest ratio case / its timeout | File wall |
|---|---|---|---|---|---|
| alone 1 | approval-deny | 348/348 | `cd` 2.19x (3x), assignments 2.53x (3.5x) | `cd` 69.7 s / 180 s | 332 s |
| alone 2 | approval-deny | 348/348 | 2.25x, 2.43x | 70.9 s / 180 s | 330 s |
| alone 3 | approval-deny | 348/348 | 2.07x, 2.44x | 72.2 s / 180 s | 340 s |
| alone 1 | prune-deny | 44/44 | quotes/deny 22711 of 26895 (1.27x); dqsub/deny 307 of 408 | quotes/deny 125.0 s / 300 s | 553 s |
| alone 2 | prune-deny | 44/44 | quotes/deny 22822 of 25629 (1.34x); dqsub/deny 295 of 390 | 125.7 s / 300 s | 545 s |
| alone 3 | prune-deny | 44/44 | quotes/deny 22888 of 26143.5 (1.31x); dqsub/deny 298 of 396 | 123.8 s / 300 s | 547 s |

**Beside another heavy suite.** Both files at once, each the other's neighbour, on the session's own box in the fleet
test slice (four CPUs of quota for both), at most two workers each. A first attempt on the fleet test box does not
count: the box lost the approval-deny half, which fell back to the session's box. A second attempt on the session's
box passed both (44/44 and 348/348, load 1.8 to 18.9) but printed no readings. The third, with readings:

| File | Tests | Readings (against bound) | Slowest case / its timeout | Load during the run |
|---|---|---|---|---|
| approval-deny | 348/348 | `cd` 2.25x (3x), assignments 2.37x (3.5x) | | 2.9 to 20.6 |
| prune-deny | 43/44 | quotes/deny 12762 of 13746 (1.39x); dqsub/deny 192 of 250.5; class rows 80 of 152, 62 of 147 | quotes/deny 188.5 s / 300 s | the same |

The one red is not a reading: the quotes/class **linearity** row, which this change does not touch, read 1.17x
against its 4.12x bound and ran 386 s, past its 300 s timeout. That is the limit the file's header already states for
that row on a loaded box ("Under load a run on a box at load 20 or more may pass two thirds of a row's timeout"); here
two suites shared four CPUs of quota, and the slice recorded one out-of-memory kill of a process this session cannot
attribute. It is left as it was, out of this wave's scope, and reported here. The changed quotes/deny cost row took
0.63 of its timeout in the same run, about 1.5 times what two pairs would take: three pairs is the most it holds.

The class cost rows read 88 to 117 cpu ms against bounds of 170 to 183 in every run. A first run of the prune file with
four pairs (before `cost-pairs-three-not-four`) read quotes/deny 23005 of 25743 (1.34x) and took 164.2 s of the row's
300 s.

## 7. For the hook's owner: the prune row's headroom

On the quote-dense deny shape the hook's program now costs 1.18 to 1.35 times the vendored 06aed21ff program, the
cost rows' baseline (D-9141), on every box measured here and by the coordinator; hosted runs read about 1.0 when the
baseline was vendored. The row's bound is 1.5x, so the hook has spent most of the row's headroom on this shape since
the gate. This wave makes the row read the hook's quiet cost under load; it cannot make room the program has spent. A
further increase of about 10% to 25% on this shape reds the row on every box, as it should.

## 8. Where main differed

Main reads the approval deny's pins as one wall sample of each mode and the prune deny's cost rows as the faster of
two pairs. On a quiet box the per-pair ratios above are what main reads, one pair a run; under the queue's load main
read 3.95x and 1.56x, the two reds in §1.
