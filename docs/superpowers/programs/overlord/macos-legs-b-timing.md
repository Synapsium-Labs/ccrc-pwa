# Overlord wave 328, run 4959: macOS legs green, PR B (the timing)

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md`, section "PR B" (B1 to B6), added by #4269. This PR lands
after #4269, which defines D-9360.

## What landed

- **B1. The reporter survives a cut.** `.github/ci/file-times-reporter.mjs` rewrites its output after every finished
  file, not only at the run's end. It writes a sibling temporary file and renames it over the output, so a kill mid-write
  leaves the previous whole file. The shape, the path and Linux's merged output are unchanged.
- **B2. The macOS shards record their times.** In `.github/workflows/macos.yml`:
  - `test-macos`'s Test step runs with `CCRC_FILE_TIMES_OUT` and the reporter, the same script as ci.yml's server-shard.
  - The step has a 45-minute deadline, under the job's 55. A long shard fails the step instead of having the job
    cancelled, and its times are still kept.
  - An `if: always()` step uploads `macos-times-<shard>` (3 days).
  - A new job, `times-macos-build`, runs on a macOS runner whenever the tests ran, on any ref. It merges the uploads with
    `shards.mjs times` and publishes `testtimes-macos` (14 days).
- **B3. The planner packs by macOS durations.**
  - `shards.mjs` gains `macosDurations` and `planMacosShards`. A file's duration is its macOS time where
    `testtimes-macos` has one, and its Linux time times the profile's scale where it has none. The plan packs them at
    scale 1. With no macOS times, the plan is exactly `planShards(files, linux, profile)`, today's plan.
  - `macosFull` is now scale 1.6 and max 12, and `macosSelected` is scale 1.6 (still max 2).
  - `select.mjs` takes `--macos-times <file>`. A file that is absent, unreadable or not a JSON object reads as no
    macOS times.
- **B4. Both planners read the artifact.** macos.yml's `plan` job fetches `testtimes` and `testtimes-macos` in one
  loop and passes `--macos-times` when the file arrived. ci.yml's `select` job does the same: `testtimes-macos` joins
  its fetch loop, and its Select step passes the flag (the coordinator ruled yes). `full-suite`, release-stable.yml and
  D-8396's logic are not touched.
- **B5. Pins** in `ci-pipeline.test.ts`:
  - the macOS Test script is exactly the server-shard's;
  - the step deadline is at least 10 minutes under the job's;
  - the upload's name, condition and path;
  - times-build's `times-*` matches `times-3` and never `macos-times-3`, and the merge job's `macos-times-*` never
    matches `times-3`;
  - the merge job's needs, condition, macOS runner, no `refs/heads/main`, no working directory, the merge line and the
    upload;
  - the merge over both download layouts, run with a fake node, as D-6740's cases run times-build's;
  - the plan job's fetch loop and its whole Select script, and ci.yml's fetch loop and its `--macos-times` line.

- **A dispatch's run is never lost to another branch's** (added to PR B by the coordinator, found by run 4962).
  macos.yml's concurrency group was one for every dispatch, never cancelled, so GitHub kept one running and one
  pending run, and a newer dispatch replaced the pending one: parallel branches' dispatches cancelled each other. A
  dispatch's group is now `ci-macos-dispatch-<ref>`, so dispatches of one branch still coalesce and other branches'
  never touch them. A called run (the daily run, release-stable's gate) keeps its group of its caller's run and
  inputs. A ci-pipeline case renders the group for each kind of run and pins all three outcomes.

## main-artifact.mjs finds the artifact

`main-artifact.mjs` lists artifacts by name (`/actions/artifacts?name=`) and trusts an artifact by its run: this
repository's `ci.yml`, on `main`, from a push, schedule or dispatch. An artifact that a called workflow uploads belongs
to the caller's run. So the daily ci.yml run's call of macos.yml publishes `testtimes-macos` onto a run the picker
already trusts, and the picker needs no change and no new case. A dispatched macos.yml run publishes `testtimes-macos`
on its own run, which the picker refuses (the path is not ci.yml). That is intended: it proves the merge without feeding
any plan.

## For the ledger

- **The durations stay outside the gate** (the coordinator's ruling, 2026-12-04). ci.yml's `full-suite` needs the
  `macos` call, whose result covers every job of macos.yml. So `times-macos-build` never fails the call:
  - when no shard left a `times.json`, the merge step warns and publishes nothing;
  - when `shards.mjs times` refuses a report, the merge step also warns and publishes nothing;
  - the upload's `if-no-files-found` is `warn`;
  - the job is set to continue on error, so a failed checkout or download cannot red the call either.

  Without a fresh artifact, the next plan reads the previous one, or the Linux times scaled. A ci-pipeline case pins all
  of this.
- **Plan departures, all ruled by the coordinator on 2026-12-04:**
  - the macOS uploads are named `macos-times-<shard>`, not `times-macos-<shard>` (D-9361, below);
  - the merge job runs on any ref, not on `refs/heads/main` only;
  - the merge job runs on a macOS runner, because of the absolute paths.
- **Landing order:** #4269 first (it defines D-9360), landed. After one merge of `main`, licensed by the coordinator,
  the plan's Deviations carry the D-9361 line and its PR B section carries B7 (the dispatch group), both under one
  `Ledger-Edit` trailer.

## Deviations

The plan's Deviations define it; this is the same entry in this note's words.

- **D-9361.** The plan names the macOS shards' uploads `times-macos-<shard>`. A called macos.yml uploads onto its
  caller's run, and ci.yml's times-build downloads `times-*`, which matches `times-macos-1`. The daily run's Linux
  durations would then have folded in the Mac's times. The uploads are `macos-times-<shard>`, merged as
  `testtimes-macos`, and a ci-pipeline case pins that times-build's pattern cannot match them.

## Mutation rows (measured on this branch)

| mutation | red case |
|---|---|
| the reporter writes only at the run's end (the code before B1) | two module ends and no run end leave a file holding both |
| `planMacosShards` packs macOS times at the profile's scale and leaves Linux times unscaled | a file without a macOS time is planned at its Linux time times the scale; orders and packs by those durations; a macOS time is packed at scale 1 |
| `planMacosShards` missing (before B3) | every new ci-shards and `--macos-times` case |
| times-build's pattern widened to `'*times-*'` | ci.yml's times-build pattern matches a Linux shard's upload and never a macOS one |
| the Test step's `timeout-minutes` removed | the Test step's deadline is below the job's |
| the upload named `times-<shard>` | every shard keeps its times, as macos-times-<shard> |
| the merge job without `continue-on-error` | the durations stay outside the gate |
| the merge exits 1 when no shard left a `times.json` | the merge reads both download layouts and warns rather than fails |
| the merge calls `shards.mjs times` bare, so a refusal fails the step | times-macos-build merges on a Mac (its merge line) |
| macos.yml's dispatch group back to one for every dispatch (`'main'`) | macos.yml's group is keyed on the ref for a dispatch (two branches' dispatches share a group) |
| a dispatch's group keyed on the run id | macos.yml's group is keyed on the ref for a dispatch (two dispatches of one branch no longer coalesce) |
