# Effortless install wave 12: the test runs' memory and CPU caps are sized (`sizing-3`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** the sizing decider derives two more keys: `CCRC_TEST_SLICE_MEMORY_MAX`, together with the session slice's cap so
the two never sum above the machine less its reserve, and `CCRC_TEST_SLICE_CPU_QUOTA`, from the cores. `ccrc test`, doctor,
`overlord sizing` and the box settings card read both through the existing `sized` layer with no new reader.

**Spec:** §2.6 (the two rows added 2026-12-08, and the bullets "Session and test memory together" and "Test runs' CPU"). **Depends on:** waves 2 and 3
(merged). **Collides with:** wave 6 and wave 3's follow-up in `ccd/ccrc` only if either is still open when this one is
dispatched; read the landing line first. The pull request body names `ccd/ccrc` as a Go core and Windows port collision.

## Why

The test slice (`ccrctests.slice`) holds every `ccrc test` run and every code-map build on the box, beside the session
slice, not inside it. Sizing left its memory cap at the built-in 6G on every machine. On a large fleet box the operator had
pinned it at 12G and the slice still killed runs at that cap several times a day, code-map builds among them. Its CPU
quota stayed at the built-in four cores, and there the slice was held back in most of its CPU periods: finished code-map
builds ran at under half a core and the large repositories timed out. The operator ruled on 2026-12-08 that sizing derives
both.

## What is already true (measured on `main` at the plan's base)

- `_test_knobs` (`ccd/ccrc`) reads `CCRC_TEST_SLICE_MEMORY_MAX` and `CCRC_TEST_SLICE_CPU_QUOTA` through `_ccrc_knob … file`, and `file` mode reads the sized
  layer for a `SIZED_KEYS` key. `ccd/ccrc-test`'s `_tload` already names `~/.ccrc/sized.env` for a `sized` value. So adding
  the keys to `SIZED_KEYS` is the whole reader change; the runner needs none. `_tshape` already owns the quota's shape (a
  whole percentage).
- `CCRC_TEST_HEAVY_SLOTS` already takes this path (wave 2), so its tests are the pattern to copy.
- `deploy/systemd/ccrctests.slice` carries `MemoryMax=6G` and `CPUQuota=400%`, and `ccrc-test-wrapper.test.ts` holds them
  equal to `_test_knobs`' defaults. Neither changes.

## Files

- Modify:
  - `shared/sizing.mjs` and `shared/sizing.d.mts`: the two keys, their formulas and terms, and the joint rule (below).
  - `ccd/ccrc`: `SIZED_KEYS` gains the two keys (the literal list `sizing-layer.test.ts` holds equal to the decider's).
  - `deploy/gen-settings-lib.mjs`'s output, `ccd/lib/ccrc-settings.sh`, regenerated (never hand-edited).
  - `ccd/ccrc-doctor-checks`: `_dr_sizing_reads` gains the two literal reads with their built-in defaults `6G` and
    `400%`, in `SIZED_KEYS`' order; the comments that say "nine" say "eleven".
  - `deploy/ccrc.env.example`: both keys' paragraphs say sizing derives them on a sized box.
  - `shared/api.ts`: only if `BOX_SETTING_TABLE` marks which keys may read `sized`; the two rows then say so.
  - Tests: `sizing-decider.test.ts` (the machine table), `sizing-layer.test.ts`, `ccrc-sizing.test.ts`,
    `ccrc-doctor-core.test.ts`, `ccrc-settings-census.test.ts`, `ccrc-settings-lib.test.ts`, and any count of sized keys
    a census holds (search for `9` beside `SIZED_KEYS` and for "nine").

## The formulas' rules

The formulas are the builder's (spec §6), held to these rules. Each is a row in the decider's table test.

### Memory

1. **Joint cap.** On Linux, the derived session slice cap plus the effective test cap is at most `mem − reserve`, the same
   reserve the decider computes today. Where the test key is sized, the session slice gives up exactly what the test cap
   takes, and the session slice's term says so ("… less N GiB for the test runs").
2. **Never below the built-in.** A formula value under 6G leaves the key unsized (null, no line in `sized.env`), as the
   pane keys do, and rule 1 then counts the built-in 6G.
3. **Small machines.** Under the size where the session slice would fall below its own 3 GiB floor because of the test
   cap, the test key is unsized. No derived memory value is ever at or above `mem` (R1).
4. **macOS.** Null, with the five memory keys' words: no cgroups.
5. **The large box.** On the machine today's numbers were tuned on, the derived test cap is at least the built-in and the
   session slice stays within today's derived value less the test cap.
6. **Traceable.** The term names memory, the share it took, and any clamp, as the other terms do.

### CPU

7. **From the cores.** The quota is a whole percentage (100% per core) that grows with the cores, never above
   `(cores − a reserve of at least one core) × 100%`, so the host and the sessions always keep a core the tests cannot take.
8. **Never below the built-in.** A formula value under 400% leaves the key unsized, and the built-in applies.
9. **Both systems.** macOS has no cgroups: null, with the memory keys' words.
10. **The weight is not sized.** `CCRC_TEST_SLICE_CPU_WEIGHT` stays 20; a test pins that the decider never emits it.
11. **Traceable.** The term names the cores, the share and any clamp.

## Tasks

- [x] **1. Red first.** Add the decider's table rows: 4, 16, 64 and 128 GiB Linux machines, the tuned large box, a 2 GiB
  machine and a macOS machine, with core counts from 2 to 32. Each asserts both new values or their nulls and words; on
  every Linux row the joint memory sum within `mem − reserve`, and the quota within the cores less the core reserve. Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/sizing-decider.test.ts`
  from `server/`, and see it red.
- [x] **2. The decider.** Add the two keys to `SIZED_KEYS` in `shared/sizing.mjs` (after `CCRC_TEST_HEAVY_SLOTS`, so the
  test keys sit together), their types in `sizing.d.mts`, the formulas, and the session slice's reduction. Task 1 goes green.
- [x] **3. The layer.** `SIZED_KEYS` in `ccd/ccrc`; regenerate `ccd/lib/ccrc-settings.sh`. `sizing-layer.test.ts` holds the
  two lists equal; for each key add a case where `sized.env` names it, `ccrc.env` does not, and `_test_knobs` prints it
  with `sized`; and one where `ccrc.env` pins it and wins.
- [x] **4. Doctor and `overlord sizing`.** The two literal reads; the `sizing` row lists them with their sources and terms,
  and `overlord sizing` shows the from, to and why for them like the other nine. Update `ccrc-doctor-core.test.ts` and
  `ccrc-sizing.test.ts`.
- [x] **5. An installed box is unchanged.** An update test: a box with no `sized.env` keeps 6G and 400% (or its pins) after
  the update. A box that has a `sized.env` gets the two lines on its next update, and its session slice line changes with
  them. The pull request body says that second behaviour in one sentence, because an opted-in box's session cap moves on
  update.
- [x] **6. Words.** `deploy/ccrc.env.example`'s paragraph; the counts and "nine" in comments; the plan's checkboxes.
- [x] **7. The scoped suites** through `ccrc test --`, then the wave-done fingerprint.

## Not in this wave

- The test slice's CPU and IO weights and its swap cap.
- Any change to `ccrctests.slice`'s built-in values or to how `ccrc test` applies them.

## Deviations found

- **D-9529** (`small-machine-session-slice`) — rule 1 holds only above the small-machine size. On a 5 to 10 GiB machine
  the session slice cannot also leave the test runs their built-in 6G without falling under its 3 GiB floor, so there
  the test key is unsized (rule 3) and the session slice keeps today's derivation, not reduced for the test runs: no
  machine is worse than today (rule 5, D8), and the joint cap does not hold at that size. Its term says so, and the
  decider's table pins 5 GiB at 3G and 8 GiB at 6G. The coordinator's ruling on the wave's one structured ask. Amended by
  call 4729 (the plateau): a bigger machine never derives a smaller session slice, so from 11 to 15 GiB the session slice
  is held at 8G, the largest slice the small-machine rule keeps (its 3 GiB floor plus the test cap's built-in 6, less one),
  and the joint cap does not hold there yet: the two caps exceed `mem − reserve` by 5 GiB down to 1 GiB, less than today's
  6 GiB: the excess is never above today's; an opted-in box of 11 to 16 GiB does lose 1 to 6 GiB of session slice on its
  next update; D8 covers boxes that have not opted in. From 16 GiB up rules 1 and 2 stand as written. The session slice's
  swap is still a quarter of the slice, so it moves with it. The table pins 11, 12, 15 and 16 GiB at 8G, and two
  properties hold that the slice never decreases as memory grows and that the session slice never exceeds avail.
