# main's macOS legs go green (plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement one PR of this plan. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

Programme overlord, wave 326, run 4945, ticket `macos-legs-green`. Promoting a release to `stable` needs a green
`full-suite`, and `full-suite` needs the macOS test legs (`.github/workflows/macos.yml`) green. This plan makes them
green without touching the gate itself: `ci.yml`'s `full-suite` job, `release-stable.yml` and D-8396 stay as they are.

## In short

- **Measured once on `main` 9cae64b647** (macos.yml run 47343601094, 2026-12-04): `plan` and `probe-macos` green.
  Three of eight `test-macos` shards failed after running every file. Five were cancelled at the 55-minute job
  timeout, so 934 of 2416 files never ran.
- **Seven PRs, no file in two of them.**
  - **A**: the GNU-only `touch -d @<epoch>` in six test files, through one portable helper.
  - **B**: the timing. The planner packs macOS shards by measured macOS durations, with more shards.
  - **C1 and C2**: the tests that pin a Linux-only property each gain a darwin case.
  - **D**: a product depth bound in the models probe.
  - **E**: measure, then cut, the tick's extra forks on darwin.
  - **F**: the compile check's memory.
- **Then a second measurement** after B lands: the rows still unclear, and the 934 files that never ran, are
  classified then and cut into further PRs (G and on) by the same rules.
- A, B, C1, C2, D and E run side by side. F waits for B and for the second measurement's heap figures.

## Rulings this plan follows (coordinator, 2026-12-04)

| # | Question | Ruling |
|---|---|---|
| 1 | Timing | The plan may change macos.yml and the planner under `.github/ci`. In order of preference: pack by measured macOS durations where an artifact has them, then more shards, then a longer per-job timeout. Never the gate itself. |
| 2 | Second measurement | Measure again after the timing fix lands. Do not wait for it to cut the independent fixes. |
| 3 | models-probe | A product depth bound, so both platforms answer the same word. A test that accepts either word is refused. |
| 4 | ccd-tick-budget | First measure where darwin's extra forks come from, and cut them if they are ours. A darwin budget needs that measurement and the coordinator's yes. |
| 5 | Linux-property rows | Each gains a darwin case in `platformFixtures.ts`' style that asserts the darwin truth. Never a skip, and no Linux assertion changes. |
| - | Memory rows | In the plan, with the measured heap, per #3628. |
| - | Unclear rows | Classified at the second measurement. |

## Measured on `main` (run 47343601094)

| shard | job | conclusion | files run / assigned | failed files |
|---|---|---|---|---|
| 1 | 145077796995 | failure | 301/301 | 4 |
| 2 | 145077797007 | cancelled | 116/301 | 2 |
| 3 | 145077797069 | cancelled | 152/302 | 0 |
| 4 | 145077796963 | cancelled | 77/302 | 2 |
| 5 | 145077797187 | failure | 302/302 | 3 |
| 6 | 145077797273 | cancelled | 112/303 | 2 |
| 7 | 145077797059 | cancelled | 120/303 | 1 |
| 8 | 145077796914 | failure | 302/302 | 4 |

The red rows. A row from a cancelled shard has no failure message in the log, so its line is the suite's stderr.

| file | rows | first failure line | class | PR |
|---|---|---|---|---|
| ccd-route-holddown | 13 of 15 | `touch: out of range or illegal time specification` | GNU's epoch and free-form date flag | A |
| ccd-fresh-pick | 8 | the same | GNU's epoch and free-form date flag | A |
| ccd-hibernate-roll | 1 | the same | GNU's epoch and free-form date flag | A |
| ccd-route-degrade | 1 | `Command failed: bash -c ...`, with the same touch line | GNU's epoch and free-form date flag | A |
| ccd-route-model-id | 1 | the same touch line | GNU's epoch and free-form date flag | A |
| ccd-alias-launch | green, 30 rows | its one `touch -d @` fails silently on darwin, so the case it sits in does not measure what it says there | GNU's epoch and free-form date flag | A |
| all cancelled shards | 934 files | `The job has exceeded the maximum execution time of 55m0s` | timing | B |
| ccd-launch-profile | 15 | the recorded spawn pin differs | Linux property | C1 |
| ccd-kit-roles | 1 | `ENOENT: scandir .cc-sessions/kit/run` | Linux property | C1 |
| ccd-docs-folder | 1 | reason `EPERM`, expected `EISDIR` | Linux property | C1 |
| ccd-docs-folder-read | 1 | `EILSEQ: illegal byte sequence` on planting a non-UTF-8 name | Linux property | C1 |
| ccrc-expose-artifacts | 1 | the "run ccrc auth off first" hint is not said | Linux property | C2 |
| inflight-manifest | 1 | `ulimit: virtual memory: cannot modify limit` | Linux property | C2 |
| ccrc-doctor-quiz | 1 | `expected +0 to be 2` | Linux property | C2 |
| models-probe | 1 | "the answer is not a JSON object", expected "the answer is not JSON" | product | D |
| ccd-tick-budget | 1 | forks 105, budget 101 | product | E |
| the compile check (pwa) | 2 | none in the log (cancelled shard) | memory | F |
| session-hook-precompact-refuse | 1 | phases `[]`, expected `['refused','pre']` | unclear | second measurement |
| ccd-inflight | 1 (the compaction-lock row) | none (cancelled shard) | unclear | second measurement |
| ccrc-update-kept | 2 | none (cancelled shard), about 67 s each | unclear | second measurement |

Noise that is not a red row:
- The stderr `mv: illegal option` lines come from capability probes of `mv`, and appear in passing files too.
- A `touch: out of range` line also appears in two passing files (ccrc-doctor-graphify, run-routes).

**The timing, measured.** The plan job packed by the Linux durations of ci.yml run 47258570052, using `macosFull`'s
`scale: 1.2`. Over the 1452 files that finished on the Mac, the macOS time was **1.61** times the Linux time, and 1.69
over the 30 heaviest files. The server suite's Linux file time is now 531 minutes, against 368 when D-8265 set 8 shards.
At 1.6 that is about 850 macOS minutes, or 53 minutes a shard at 2 workers over 8 shards, before the 5 minutes of setup.
The heaviest files on the Mac:

| file | Mac (min) | Linux (min) |
|---|---|---|
| session-hook-account-deny | 17.1 | 8.6 |
| ccd-ws-audit | 16.5 | 5.1 |
| session-hook-prune-deny | 14.2 | 7.5 |
| sim/generation-day | 10.7 | 13.4 |

## PR split (no file in two PRs)

| PR | Who | Files |
|---|---|---|
| A, touch | this worker | `server/test/ccdWsHelpers.ts`; `server/test/{ccd-route-holddown,ccd-route-degrade,ccd-route-model-id,ccd-fresh-pick,ccd-alias-launch,ccd-hibernate-roll}.test.ts`; `server/test/macos-platform.test.ts`; this plan |
| B, timing | this worker | `.github/workflows/macos.yml`; `.github/ci/{shards,select,file-times-reporter}.mjs`; `.github/workflows/ci.yml` (the `select` job's download step only, see B4); `server/test/{ci-shards,ci-select-cli,ci-shard-times,ci-pipeline}.test.ts` |
| C1, darwin cases (ccd) | dispatched | `server/test/{ccd-launch-profile,ccd-kit-roles,ccd-docs-folder,ccd-docs-folder-read}.test.ts` |
| C2, darwin cases (ccrc) | dispatched | `server/test/{ccrc-expose-artifacts,inflight-manifest,ccrc-doctor-quiz}.test.ts`, and the fixture file that holds `plantConsoleUnit` if the darwin case needs a launchd sibling there (the worker names it at claim time; no other PR touches it) |
| D, probe depth | dispatched | `ccd/ccrc-models-probe`; `server/test/models-probe.test.ts` |
| E, tick forks | dispatched | `server/test/ccd-tick-budget.test.ts`; `ccd/ccd` only if the measurement finds a cut there |
| F, memory | after B and the second measurement | `server/test/typecheck-tests.test.ts` and whatever #3628's measured fix names |

`server/test/platformFixtures.ts` is in no PR: every darwin case uses its existing `itDarwin`, `describeDarwin` and
`IS_DARWIN`. If a worker finds it must change that file, they ask the coordinator first.

## Deviations found

- **D-9359** — the tests' GNU-only touch. Six test files set a stamp's mtime with GNU `touch -d @<epoch>`, which BSD `touch` refuses.
  The GNU-call corpus in `macos-platform.test.ts` scans `ccd` only, so nothing caught it in a test. PR A adds the test
  tree to the scan for this one call.
- **D-9360** — the macOS shards' scale. `macosFull`'s `scale: 1.2` (D-8265) is now measured at 1.61, and the suite has grown from 368
  to 531 Linux minutes, so 8 shards no longer fit 55 minutes. PR B replaces the scale with measured macOS durations
  where they exist, and sets the fallback scale and the shard cap from this measurement.
- **D-9361 (2026-12-04)** — the macOS uploads' name. B2 named them `times-macos-<shard>`, but a called macos.yml uploads
  onto its caller's run, where ci.yml's `times-build` downloads `times-*`, so the daily run's Linux durations would
  have folded in the Mac's. The uploads are `macos-times-<shard>`, merged as `testtimes-macos`, and a ci-pipeline case
  pins that `times-build`'s pattern cannot match them.
- **D-9458 (2026-12-06)** — the test box updater's lock copy. `deploy/testbox/bin/box-update` held the update lock on a
  descriptor its children inherit, so a call still running when the updater was ended kept the lock held. Wave 343 adds
  an exit arm that withdraws the drain request and then unlocks the open file with `flock -u`, which every copy shares;
  the row and its red-first case are in `docs/superpowers/programs/overlord/w343-macos-legs-i.md`.
- **D-9459 (2026-12-06)** — the hung-boot bound's Darwin deadline. `boot.test.ts`'s wall-clock bound on a boot against a
  hung `ccd` (`HUNG_BOOT_BOUND_MS`, 8 s) failed two of this wave's three Mac runs, at 8084 ms and 8203 ms (6988 ms in
  the second), while its hang check, every `ccd` call still running when `/health` answers, passed each time: slow, not a
  hang. The bound and the wait before it (`HANG_GUARD_MS`) take the D-8398 Darwin deadline, so darwin reads 24 s and
  60 s, and Linux keeps 8 s and 20 s. The control that proves the bound goes red becomes an awaited sleep 2 s past the
  bound in force, because the old race with a 10 s sleep ends at the caps read's own 10 s timeout, under darwin's bound.
  The hang check is unchanged on every platform. The gap, in plain words: on darwin the bound does not catch an await
  under about 22 s that kills nothing. The hang check still catches such an await once the boot outlasts the caps
  read's own 10 s timeout, so what darwin misses is one that ends before it. An await before the caps read starts
  delays the read itself, so nothing is killed and the bound alone sees it: on darwin the gap there is up to about 22 s.
  The spare number issued with it was not used.

## Tasks

### PR A. The portable touch (this worker; first PR)

- [x] **A1. Red first: the guard.** In `macos-platform.test.ts`, add one case beside the GNU-call corpus. It scans
  `server/test/**/*.ts`, executable text only (whole-line `//` comments dropped), for `touch -d` and `touch --date`. It
  expects no hit, and the message names each file and line. On today's tree it is red with the 13 call sites; record
  the red. Its mutation row: add a `touch -d @1` line to a scratch copy of one test, and the case reds again.
  (Widened after review 4973 to the flag in any position and the argv spellings; the red and the mutation rows are in
  `docs/superpowers/programs/overlord/macos-legs-a-followup.md`.)
- [x] **A2. The helper.** In `ccdWsHelpers.ts`, export `touchAtSh(epochS: number, pathExpr: string): string`. It
  returns the shell text `TZ=UTC0 touch -t <CCYYMMDDhhmm.SS> <pathExpr>`, with the stamp computed in node from
  `epochS` in UTC. `touch -t` with that format is POSIX, and GNU and BSD `touch` both read it. `TZ=UTC0` makes the
  shell read the stamp as UTC, so no local zone or DST hour can shift it. This is the one shared shell-text helper: ccd
  has no shim that sets an mtime (`_plat_mtime` only reads), and no other test helper sets one in shell text (node-side
  fixtures use `utimesSync`). A unit case pins the helper:
  - three epochs (0, 1700000000 and a leap-day second) give the expected `-t` text;
  - a file stamped through the helper reads back that epoch from `fs.statSync(...).mtimeMs`.
- [x] **A3. The six files.** Replace every `touch -d @${expr} <path>` with `${touchAtSh(expr, '<path>')}`. That is
  14 sites: route-holddown 5, plus its line-8 comment; fresh-pick 3; model-id 2 (both inside bash snippets, where the
  helper's text drops in unchanged); route-degrade 1; alias-launch 1; hibernate-roll 1. No assertion changes. Each
  file's Linux run is green before and after the change, through `ccrc test`.
- [x] **A4. The guard goes green.** Run A1's case and the six files through `ccrc test`, then this plan's own file
  checks: anchors, deviation refs and ledger guard.
- [x] **A5. Publish.** The plan went out first, alone, on PR A's draft (the coordinator's go: the other workers read it
  from origin). A's code is the second push on the same PR. Fetch, then probe with
  `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`: on a clean answer, push once and open a
  draft PR against main. Wait for the fast run and code scanning, read the job logs, then send the wave-done.

### PR B. The timing (this worker; second PR)

- [ ] **B1. The reporter survives a cut.** `file-times-reporter.mjs` rewrites its output file after every
  `onTestModuleEnd`, not only at `onTestRunEnd`. A shard cut at its timeout then still leaves the times of every file
  that finished. Same shape, same path, and Linux's merged output is unchanged. Red first in `ci-shard-times.test.ts`:
  a reporter driven through two module ends with no run end leaves a file holding both.
- [ ] **B2. The macOS shards record their times.**
  - In macos.yml's `test-macos`, the Test step runs with `CCRC_FILE_TIMES_OUT` and the reporter, as ci.yml's
    server-shard does.
  - The step gets a `timeout-minutes` below the job's 55. A cut step then fails, and the job is not cancelled.
  - An `if: always()` step uploads `times-macos-<shard>`.
  - A new job, `times-macos-build`, runs with `if: always()` on `refs/heads/main` only, when the tests ran. It merges
    the uploads with `shards.mjs times` and publishes `testtimes-macos` (14 days), as ci.yml's `times-build` publishes
    `testtimes`.
  - A called run publishes the artifact on its caller's run, which is ci.yml's daily run on main, a trusted run that
    `main-artifact.mjs` already reads. B checks that `main-artifact.mjs` finds it there, and adds a case if it does not.
- [ ] **B3. The planner packs by macOS durations.**
  - `select.mjs` takes `--macos-times <file>`. The macOS plan's durations are the macOS time where `testtimes-macos`
    has one, and the Linux time times `macosFull.scale` otherwise. They are packed with scale 1.
  - `shards.mjs`' `macosFull` sets `scale` to the measured 1.6 and `max` to 12. 850 minutes over 12 shards at 2
    workers is about 35 minutes a shard, plus setup, inside 55.
  - `macosSelected` keeps its 2 shards, with the scale measured the same way.
  - Red first in `ci-shards.test.ts` and `ci-select-cli.test.ts`:
    - a file with a macOS time is planned at that time;
    - a file without one is planned at Linux times scale;
    - without the flag, the plan is exactly today's.
  - Cost: with the organisation's 5-job macOS cap, 12 shards run in about three waves, so a nightly run takes about
    2 hours of wall clock and no more runner time than today's 8.
- [ ] **B4. The two planners read the new artifact.**
  - macos.yml's `plan` job downloads `testtimes-macos` beside `testtimes` and passes `--macos-times`.
  - ci.yml's `select` job does the same in its download loop and its args. That is a change to ci.yml outside
    `full-suite`, so it waits for the coordinator's yes. Without it, the daily run plans by Linux times scale only
    (B3's fallback), and only a dispatched macos.yml benefits from B2.
- [ ] **B5. Pins.** `ci-pipeline.test.ts` pins the new job, the step timeout and the upload. The comments in macos.yml
  and shards.mjs state the new measurement, the D-number and run 47343601094.
- [ ] **B6. Publish.** A change under `.github/` runs the full suite on its PR, which is expected. Probe, push once,
  open a draft, wait for the runs and code scanning, read the logs, then send the wave-done. The PR's own run does not
  exercise the macOS legs. After B lands, the coordinator (or this worker, at its go) dispatches macos.yml once on main.
  That is the second measurement.
- [ ] **B7. A dispatch's run is never lost** (added by the coordinator, found by run 4962). macos.yml's concurrency
  group keys a dispatch on its ref (`ci-macos-dispatch-<ref>`), so parallel branches' dispatches no longer replace
  each other's pending run; a called run keeps its own group, and a ci-pipeline case pins it.

### PR C1. Darwin cases for the ccd tests (dispatched)

Each Linux case stays exactly as it is and becomes Linux-only by `itLinux`/`describeLinux`. Beside it, an
`itDarwin`/`describeDarwin` case asserts the darwin truth in its own words, never a weaker one.

- [ ] **ccd-launch-profile** (15 rows). The recorded spawn pin embeds the Linux arm of `_plat_workdirid_pane`
  (`stat -c %d:%i:%W`). Darwin's arm is `stat -f %d:%i:%B`. The darwin case pins the same spawn with darwin's bytes.
- [ ] **ccd-kit-roles** (1 row). The test's stub reads `/proc/self/fd/0`. The darwin case's stub learns the same fact
  by a darwin means (for example `lsof -p $$ -a -d 0`, or a path the test passes in). It asserts the same run files.
- [ ] **ccd-docs-folder** (1 row). Unlinking a directory is `EISDIR` on Linux and `EPERM` on darwin. The darwin case
  expects `reason: 'EPERM'`, with the label still registered.
- [ ] **ccd-docs-folder-read** (1 row). APFS refuses a name that is not UTF-8 (`EILSEQ`), so on darwin such a name
  cannot exist on disk. The darwin case asserts that the plant is refused with `EILSEQ`. It also asserts the reader's
  count on a name APFS accepts that the wire still cannot carry, if one exists (the worker measures which). If none
  exists, the worker asks the coordinator before writing the case.

### PR C2. Darwin cases for the ccrc tests (dispatched)

- [ ] **ccrc-expose-artifacts** (1 row). `plantConsoleUnit` plants only the systemd unit. The darwin case plants the
  launchd artifact that `ccrc auth on` writes on darwin, and expects the same hint.
- [ ] **inflight-manifest** (1 row). The case caps python's memory with `ulimit -v`, which darwin refuses. The darwin
  case reaches the same failure path by a limit darwin enforces (the worker measures `ulimit -d` or a stub
  interpreter), and asserts the same verdict.
- [ ] **ccrc-doctor-quiz** (1 row). The case runs the check on the host platform, and on darwin the check answers PASS
  by design, which the same case already pins with its own `'darwin'` call. The Linux expectations pass `'linux'`
  explicitly, as the case's "unloaded" call already does, and the darwin expectation stays. No assertion changes; the case stops depending on the host.

### PR D. The models probe's depth bound (dispatched; product)

- [ ] **D1. Red first.** In `models-probe.test.ts`, an answer nested deeper than the bound but shallow enough for
  Linux python to parse (for example 600 levels) is a failed lookup with the reason "the answer is not JSON". Today it
  answers "the answer is not a JSON object", so the case is red on Linux.
- [ ] **D2. The bound.** `ccd/ccrc-models-probe`'s `lookup()` refuses an answer whose nesting depth passes a named
  bound (512, or what the worker measures as the deepest real answer times a margin) before `json.loads`. It reports
  "the answer is not JSON". The depth is counted with strings skipped. The existing 100k case then answers the same
  word on both platforms, with no platform branch.

### PR E. The tick's forks on darwin (dispatched; measure first)

- [ ] **E1. Measure.** Count the forks of the failing case (fable session whose poolset exists) on darwin, by command,
  using the case's own counter. Use a Mac run, or `CCD_OS` forced to darwin where the arm's commands exist on Linux.
  Name every command darwin forks that Linux does not.
- [ ] **E2. Cut or ask.** If an extra fork is ours (a shim calling `stat` twice, a variant that forks where a builtin
  would do), cut it in `ccd/ccd`, with the budget unchanged. Otherwise mail the coordinator the measurement and wait.
  A darwin budget comes only with their yes.

### PR F. The compile check's memory (after B and the second measurement)

- [ ] **F1.** From the second measurement, record the pwa compile check's peak heap on the Mac, beside #3628's Linux
  figure. Plan the fix #3628 names against that figure: a measured `--max-old-space-size` for the spawned compiler,
  or a split of the check. Mail the coordinator the figures first. No change without them.

### The second measurement (after B lands)

- [ ] Dispatch macos.yml once on main. List every red row and its first failure line, as in the table above.
  Classify the three unclear rows and every new red among the 934 files that never ran. Cut further PRs (G and on) by
  this plan's rules: no file in two PRs, a red-first test for a product defect, and anything that weakens a test goes to
  the coordinator. Mail the table before any change.
- ccd-alias-launch and ccd-route-model-id are no Mac evidence for the touch change: their replaced touch sits
  mid-snippet and changes no result there (review 4973 F2), so the Mac evidence for PR A is the holddown, degrade,
  fresh-pick and hibernate-roll rows and the helper's own case.

## Not in this plan

- `ci.yml`'s `full-suite`, `release-stable.yml` and D-8396: the gate itself.
- Re-running a red job.
- A darwin skip of any case.
