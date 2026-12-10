# Overlord wave 335: the install-graphify suite's two-install cases take the family's bound (run 5004)

`server/test/ccrc-install-graphify.test.ts` timed out at its 20 s case bound on three pull requests in one day, each in a
different case: #4287 (`install (and so update, whose spine it is) leaves ~/.ccrc/graph-sweep-paused in place …`, twice on
one tip, at 20 s and 31 s, after 9.6 s on the run before), #4282 (the always-on block's `is idempotent` case) and one more.
None of them touched the file or the install path on Linux. This wave measured first, then changed tests only. The
coordinator ruled that adopting the existing bound needs no deviation number (its answer to this run's question).

## What was measured

**Main did not get slower; #4210 is not the cause.** One single-install case (`installs the pin into the venv and writes
the stamp`), alone through the test slice on the fleet box, interleaved, three runs each, at load 23 to 35:

| tree | run 1 | run 2 | run 3 |
|---|---|---|---|
| main `d6f9c7b8b2` | 43.4 s | 35.6 s | 53.4 s |
| before #4210 (`56ee0973a6`) | 44.0 s | 35.0 s | 42.8 s |

The ranges overlap. Between those two trees `ccd/ccrc` is the only file the suite reads that changed, and #4210 added two
asks of the name decider per install (each a short, bounded spawn), not seconds.

**Where an install's time goes,** one install in this file's fixture, on the test box, timed per spine step:

| part | time |
|---|---|
| the whole `ccrc install` | 9.8 s |
| its closing doctor | 5.2 s, spread over about 60 checks; the largest are `wrappers`, `docs`, `overlord-mods`, `kit-launch` and `box-settings`, each 0.46 to 0.63 s |
| the spine steps together | 3.7 s; the largest are `_inst_bins` 1.0 s and `_inst_units` 0.75 s |
| the case's own fixture (`freshBox`) | 23 ms |

So a case's own work beside its installs is negligible, and nothing of it could be cut: a two-install case asserts what a
second install does.

**The whole file, before this change,** on the test box, on main: 489 s, the single-install cases at 9.7 to 10.4 s and the
two-install cases at 19.0 to 20.2 s; one of them (`names a BROKEN link …`) timed out at 20.155 s. Seven cases install twice
(measured by counting installs per case, not by reading the source). Three of them already carried an explicit 60 s bound
(the exclude writer's and the hook removal's describes, and the N14 render case); the other four sat on the 20 s default,
and those four are the ones that timed out. The newest `testtimes` artifact (a daily run, before #4210) records the file at
236 s on a hosted runner; #4287's shard that ran it on run 47396203545 passed it at 256 s.

## What changed

The installer family already owns this exact bound: `itInstalls(n)` in `server/test/ccrc-installFixture.ts` (#3408, #3414)
gives a case that runs `ccrc install` n times `installBudgetMs(n)` (45 s for two) and fails it when its measured install count
differs. This file never adopted it because it keeps its own copy of `runInstall`.

- `ccrc-installFixture.ts` exports `countInstallerRun(args)`, the one writer of the install count; its own `runInstall` calls
  it, in place of the inline increment.
- `ccrc-install-graphify.test.ts`'s runner calls `countInstallerRun(args)`, and the four two-install cases on the default open
  through `itInstalls(2)` (`itInstalls(2, itLinux)` for the Linux-only one). No case was skipped and no assertion changed.
  The three cases already at 60 s keep their bound, so no bound is lowered.
- `ccrc-install-tree.test.ts`'s wrapper pin lists the four cases with their count.

The file's runner is not folded into the fixture's: the two `ccrcEnv`s differ in containment (the fixture's adopts planted
systemd and a `systemd-run` front, this file's takes the manager poisons and sets the graphify package override), so
calling the fixture's runner would change the environment every case here runs in.

## Mutation rows

Each mutant made by hand through the edit tool and measured by a targeted run on the test box, then restored:

| mutant | result |
|---|---|
| the graphify runner stops counting (`countInstallerRun(args)` removed) | killed: `is idempotent …` fails `expected +0 to be 2` |
| one converted case reverted to a bare `it` | killed: the wrapper pin fails `… is a bare case again` |
| one converted case opened as `itInstalls(1)` | killed twice: the case fails `expected 2 to be 1`, and the pin fails `does not open through itInstalls(2)` |

## After

The file and `ccrc-install-tree.test.ts` together on the test box: 148 passed, 3 skipped, 519 s; the converted cases ran 18.3
to 23.1 s and passed under their 45 s bound. The file alone, twice more: 79 of 79 passed at 484 s and at 482 s, the slowest
case 19.4 s and 19.5 s. The test-tree typecheck could not run on the fleet box (the shared test slice was at its memory cap
and killed it three times), so the pull request's fast run is its arbiter.

## Follow-up

**The closing doctor costs about 5.2 s of every `ccrc install`** in these fixtures, over half of one install, and it multiplies
across every installer suite (seven files, about 1540 s of the daily run between them in that same `testtimes` artifact). A ticket should look at the doctor's
slowest checks in a fixture box (above); this wave left the product unchanged.
