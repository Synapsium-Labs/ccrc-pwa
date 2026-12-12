# Effortless install, a follow-up under wave 12: the session slice's step down on update (`sizing-4`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). Carries review 5651 of
wave 12 (#4668, merged; calls 4735, 4736, 4743 and 4745), and fix round 1 on review 5660 (call 4763; C1 ruled in scope by
call 4764). Review 5666's minors were carried by call 4784 to follow-up `bootstrap-4`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** an opted-in box's update never lowers its session slice's `MemoryMax` under the memory the slice is using now.
The update says which sized keys moved. The words that wave 12's review found wrong or loose are put right.

**Spec:** §2.6 and D8 of `docs/superpowers/specs/2026-12-05-effortless-install-design.md`. **Depends on:** wave 12 (#4668,
merged). **Collides with:** `ccd/ccrc`: the unmerged Go core and Windows port branches edit it (named in the pull request
body).

## Why

Since wave 12 the test runs take their share from the session slice, so an opted-in box's next update re-derives a lower
slice line: 109G to 88G on a 125 GiB machine. `_inst_slice_limits` renders it, and the update's reload applies it to the
live slice. A slice already holding more than the new cap is then reclaimed, and the kernel can OOM-kill its panes. The
keep path (`_slice_installed`, `_slice_limit`) kept the installed value only for a value it could not use.

## Files

- Modify: `ccd/ccrc` (the guard, the moved-key relay, the `_test_knobs` header), `deploy/sizing-op.mjs` (prints the moved
  keys on `write`), `shared/sizing.mjs` and `shared/sizing.d.mts` (`sizedEnvMoves`; the built-ins read from
  `TEST_BUILT_INS`), `deploy/ccrc.env.example`, `ccd/ccrc-test` (one comment), `ccd/ccrc-doctor-checks` (one WARN's words),
  `server/test/sizing-decider.test.ts`, `server/test/installTreeFixture.ts` (`fakeMachineNode`), `ccd/ccrc-sizing` (apply's
  words when the guard keeps), `server/test/ccrc-sizing.test.ts` (two apply cases), `server/test/ccrc-installFixture.ts`
  (its `systemctl` answers the slice's `show`; agreed with its holder, run 5649).
- Create: `server/test/slice-limits-step-down.test.ts`, this plan, and the task note
  `docs/superpowers/programs/effortless-install/sizing-4.md`.
- Words only, with a `Ledger-Edit:` trailer: `docs/superpowers/programs/effortless-install/sizing-3.md` and D-9529 in
  `docs/superpowers/plans/2026-12-08-effortless-install-w12-test-slice-sizing.md`.

## The guard's rules (the coordinator's rulings, call 4743)

1. It lives in `_inst_slice_limits`, so both lanes (install and update, and `deploy.sh agent`) and `sizing apply` take it.
   It guards `MemoryMax` only, and only a value from `sized.env` (`KNOB_FROM=sized`) that is lower than the installed
   drop-in's (`_slice_installed`). A pin is never guarded. Values are compared in bytes; a percentage resolves against
   `MemTotal`, as systemd resolves it, or counts as unmeasured.
2. One reader of the slice's use, `_slice_use`, with three answers that are never folded: bytes; `idle` (the slice is
   inactive, which counts as 0); unmeasured (the call fails, no state line, an empty cgroup path, a missing or unreadable
   `memory.stat`, a missing or non-numeric field, or no systemd). The use is anon plus shmem from the slice's `memory.stat`,
   at the cgroup `systemctl --user show -p ControlGroup` names; never `MemoryCurrent`, which counts page cache (call 4745,
   superseding 4743's reader). That `show` is bounded at 10 s (`_plat_timeout 10`), so a user manager that does not
   answer reads as unmeasured; fix round 1's F2 case pins the bound, on both sides since follow-up `bootstrap-4`.
3. The margin is the larger of 1G and a tenth of the new cap. When the use plus the margin is above the new cap, or the
   use is unmeasured, the installed value is kept, and a WARN on stderr names the key, the from, the to, why, that a later
   update moves it, and the way out: pin `CCRC_SESSION_SLICE_MEMORY_MAX` in `ccrc.env` to move it now. Otherwise the value
   moves. When it keeps, `sizing apply`'s closing words name the kept value, never that the new cap took effect. Every
   unmeasured shape keeps, the installed value's included (fix round 1, C1): an installed drop-in that exists but cannot
   be read, or whose `MemoryMax=` `_slice_installed` refuses (`infinity`, a lower-case unit, two lines), is left as it
   stands under a sized value, its swap line too, with a WARN that ends with the same way out, and `sizing apply` says it
   was not re-rendered. A box with no drop-in, or no `sized.env`, takes no new path. When the sized value is one the slice
   does not take (`88gb`) and the drop-in is refused too, the drop-in still stands, and the one WARN says there is no usable
   sized value and the drop-in is left as it stands, never that the slice keeps the default (review 5666's F2, the
   coordinator's ruling in follow-up `bootstrap-4`). The one exception: a `sized.env` line the reader refuses (empty,
   undecidable or unreadable) is not a sized value, so the 24G default is rendered over a refused drop-in (review 5762's
   F1, a residual in the note).
4. `_inst_sizing` prints one line per sized key the rewrite changed, `KEY: from <old> to <new>`, `none` for an absent
   key, and nothing when nothing moved.

## Tasks

- [x] **1. Red first (F1).** `server/test/slice-limits-step-down.test.ts`: the guard's cases through a fixed driver with
  `systemctl` stubbed on PATH, `sizedEnvMoves`, `_inst_sizing`'s lines, and one real update of an opted-in box. The test
  file and its fixture at 6ae9e73c5b, run over the merge base c59608fa9d (no guard, no `sizedEnvMoves`): 14 failed, 8
  passed of 22; the 8 are today's behaviour, kept (re-measured for review 5660, R3).
- [x] **2. The guard.** `_slice_bytes`, `_slice_use` and `_slice_step_down` in `ccd/ccrc`, beside `_slice_installed`;
  `_inst_slice_limits` calls the last after `_slice_limit` when the value came from `sized.env`. Task 1 green.
- [x] **2b. The addendum (call 4745).** The reader moves to `memory.stat`'s anon plus shmem, every keep WARN names the pin,
  and `sizing apply` names a kept cap; tests first (13 red of 39 run before the change, 39 green after).
- [x] **3. The moved keys.** `sizedEnvMoves` in `shared/sizing.mjs`, printed by `deploy/sizing-op.mjs write`, captured by
  `_sizing_write` (`SIZING_MOVED`) and relayed by `_inst_sizing` on a rewrite.
- [x] **4. F2 to F5, m1 to m7.** The words and the decider rows the brief lists; m1's `README` lines are carried (below).
- [x] **5. The scoped suites and the guards** through `ccrc test --`, then the wave-done fingerprint.
- [x] **6. Fix round 1 (review 5660).** F1: `deploy/sizing-op.mjs` reads the old `sized.env` only when `lstat` says it is
  a regular file, so a FIFO there no longer hangs the write; a bounded FIFO case. F2: a `systemctl` that never answers
  pins `_slice_use`'s 10 s bound. F3: a first install pins the quiet moved-key lines. C1: the rule 3 arm above, with its
  cases and one apply case. Each new case measured red with its guard deleted or before its fix. Words: S1, C5/S4, S5, S7,
  R3, and S3 (the shared keep WARN says "once that cause is gone", not that the use is the blocker).

## Notes

- The guard's one systemd call, `systemctl --user show` of the session slice bounded at 10 s, is how rule 2 reads the
  use; `ccd/ccrc` made no call about the slice before. It is not a deviation: rule 2 names the call since call 4745, and
  its bound is now named there too. Review 5660 carried S6 (call 4763) rather than ruling it; follow-up `bootstrap-4`
  measured it against rule 2 and found no departure, so it takes no D-number.

## Not in this plan

- The session slice's swap cap is not guarded: it is a quarter of the slice, so it falls with it, and the reload applies
  it at once (named as a residual in the note).
- m1's two `README` lines: `docs/manual/README.md` is held by another run. The note carries their words.
- m8 (D-9529 into the index) is the coordinator's.

## Deviations found

- **D-9531** (`moved-keys-owner`) — the brief's ruling 4 names one owner for the moved-key lines, `ccd/ccrc` or
  `deploy/sizing-op.mjs`. The comparison is `sizedEnvMoves` in `shared/sizing.mjs`, the op's own import and the file that
  writes the format it reads (`sizedEnvText`), with types in `shared/sizing.d.mts` so the tests import it. The op prints the
  lines on `write`; `_sizing_write` captures them and `_inst_sizing` relays them on a rewrite, while `sizing apply` keeps its
  own from-and-to lines, which name each value's source. So the comparison has one owner and ccd/ccrc stays within its
  growth cap (+39 net code lines, +40 after fix round 1's C1 arm, the cap).
