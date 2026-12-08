# Effortless install wave 12: the test runs' memory cap is sized (`sizing-3`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** the sizing decider derives a tenth key, `CCRC_TEST_SLICE_MEMORY_MAX`, together with the session slice's cap, so
the two never sum above the machine less its reserve; `ccrc test`, doctor, `overlord sizing` and the box settings card read
it through the existing `sized` layer with no new reader.

**Spec:** §2.6 (the row added 2026-12-08, and the bullet "Session and test memory together"). **Depends on:** waves 2 and 3
(merged). **Collides with:** wave 6 and wave 3's follow-up in `ccd/ccrc` only if either is still open when this one is
dispatched; read the landing line first. The pull request body names `ccd/ccrc` as a Go core and Windows port collision.

## Why

The test slice (`ccrctests.slice`) holds every `ccrc test` run and every code-map build on the box, beside the session
slice, not inside it. Sizing left its memory cap at the built-in 6G on every machine. On a large fleet box the operator had
pinned it at 12G and the slice still killed runs at that cap several times a day, code-map builds among them. The operator
ruled on 2026-12-08 that sizing derives it.

## What is already true (measured on `main` at the plan's base)

- `_test_knobs` (`ccd/ccrc`) reads `CCRC_TEST_SLICE_MEMORY_MAX` through `_ccrc_knob … file`, and `file` mode reads the sized
  layer for a `SIZED_KEYS` key. `ccd/ccrc-test`'s `_tload` already names `~/.ccrc/sized.env` for a `sized` value. So adding
  the key to `SIZED_KEYS` is the whole reader change; the runner needs none.
- `CCRC_TEST_HEAVY_SLOTS` already takes this path (wave 2), so its tests are the pattern to copy.
- `deploy/systemd/ccrctests.slice` carries `MemoryMax=6G`, and `ccrc-test-wrapper.test.ts` holds it equal to
  `_test_knobs`' default. Neither changes.

## Files

- Modify:
  - `shared/sizing.mjs` and `shared/sizing.d.mts`: the tenth key, its formula and term, and the joint rule (below).
  - `ccd/ccrc`: `SIZED_KEYS` gains the key (the literal list `sizing-layer.test.ts` holds equal to the decider's).
  - `deploy/gen-settings-lib.mjs`'s output, `ccd/lib/ccrc-settings.sh`, regenerated (never hand-edited).
  - `ccd/ccrc-doctor-checks`: `_dr_sizing_reads` gains the tenth literal read with its built-in default `6G`, in
    `SIZED_KEYS`' order; the comments that say "nine" say "ten".
  - `deploy/ccrc.env.example`: the key's paragraph says sizing derives it on a sized box.
  - `shared/api.ts`: only if `BOX_SETTING_TABLE` marks which keys may read `sized`; the key's row then says so.
  - Tests: `sizing-decider.test.ts` (the machine table), `sizing-layer.test.ts`, `ccrc-sizing.test.ts`,
    `ccrc-doctor-core.test.ts`, `ccrc-settings-census.test.ts`, `ccrc-settings-lib.test.ts`, and any count of sized keys
    a census holds (search for `9` beside `SIZED_KEYS` and for "nine").

## The formula's rules

The formula is the builder's (spec §6), held to these rules. Each is a row in the decider's table test.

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

## Tasks

- [ ] **1. Red first.** Add the decider's table rows: 4, 16, 64 and 128 GiB Linux machines, the tuned large box, a 2 GiB
  machine and a macOS machine. Each asserts the tenth value or its null and words, and on every Linux row the joint sum
  within `mem − reserve`. Run `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/sizing-decider.test.ts`
  from `server/`, and see it red.
- [ ] **2. The decider.** Add the key to `SIZED_KEYS` in `shared/sizing.mjs` (after `CCRC_TEST_HEAVY_SLOTS`, so the
  test keys sit together), its type in `sizing.d.mts`, the formula, and the session slice's reduction. Task 1 goes green.
- [ ] **3. The layer.** `SIZED_KEYS` in `ccd/ccrc`; regenerate `ccd/lib/ccrc-settings.sh`. `sizing-layer.test.ts` holds the
  two lists equal; add a case where `sized.env` names the key, `ccrc.env` does not, and `_test_knobs` prints it with
  `sized`; and one where `ccrc.env` pins it and wins.
- [ ] **4. Doctor and `overlord sizing`.** The tenth literal read; the `sizing` row lists it with its source and term, and
  `overlord sizing` shows the from, to and why for it like the other nine. Update `ccrc-doctor-core.test.ts` and
  `ccrc-sizing.test.ts`.
- [ ] **5. An installed box is unchanged.** An update test: a box with no `sized.env` keeps 6G (or its pin) after the
  update. A box that has a `sized.env` gets the tenth line on its next update, and its session slice line changes with it.
  The pull request body says that second behaviour in one sentence, because an opted-in box's session cap moves on update.
- [ ] **6. Words.** `deploy/ccrc.env.example`'s paragraph; the counts and "nine" in comments; the plan's checkboxes.
- [ ] **7. The scoped suites** through `ccrc test --`, then the wave-done fingerprint.

## Not in this wave

- `CCRC_TEST_SLICE_CPU_QUOTA`: the spec's "Waiting on you" asks the operator whether sizing derives it. If the answer is
  yes before this wave is dispatched, the coordinator adds it to this plan; otherwise it is a wave of its own.
- Any change to `ccrctests.slice`'s built-in values or to how `ccrc test` applies them.
