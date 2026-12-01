# Kit W3, PR B: what a launch loads, and the guards — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The census, `overlord-mods` and a new doctor check read what a ccrc launch actually loads (the pin and the
launch's settings file), not what a home holds; `ccrc run` starts a hand session with the plain role's kit; review
4529's hook round closes; and the package store's write guard is measured for a child and a top-level session.

**Architecture:** Wave 5's live arm writes each live launch's whole settings to `$REG/kit/run/<id>.settings.json` and
pins its kit in `$REG/<id>.kitpin`. A read-only ccd verb lists, per live pin, what those two say (names, events and
fingerprints only). The drift row, `overlord-mods` and a new doctor check read that verb instead of the homes for a
session whose pin is live. `ccrc run` asks the server for the plain role's decided kit and runs ccd's own composition
for a hand id. The hook round follows review 4529's fix directions.

**Tech Stack:** bash and jq (ccd, the session hook, doctor, `ccrc`), TypeScript (shared, server), vitest
(`makeCcdHarness` fixture homes).

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md`: §8 W3, §5 (the launch credential, R6), §7 (`ccrc run`), §9
(the review's checklist), §10. The wave's plan for PR A, `docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md`
(this file was split out of it, the coordinator's ruling). Wave 5's plan
`docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md` (Deviations D-9196 to D-9201) and task note
`docs/superpowers/programs/kit/w2-live-arm-pr-b.md` (§5, §6, §9), and review 4529's report (findings F1 to F10; the
coordinator holds it).

## Open choices from the wave plan (ruled in this PR's brief)

1. **The launch credential.** The wave plan proposed ccd minting one per live spawn and per `ccrc run`, its server half
   left to the gateway (wave 13). The coordinator's ruling (the brief has it): no launch credential this wave; it is
   deferred to the gateway. Task 10 below builds `ccrc run` without one; the brief governs.
2. **`ccrc run` needs a ccd verb that writes.** `ccrc run [--role plain] [--project <p>] [--wrapper <lane>]` asks the
   server for the plain role's decided kit (a box-token read, `GET /api/kit/route?role=plain&project=<p>`, answering the
   route value, never a mode: a hand run is always composed), then `ccd kit-run --kit <value> --wrapper <lane>
   --workdir <dir>` runs `_kit_live_compose` for a hand id (`hand-<12 hex>`), writes the settings file under
   `$REG/kit/run/`, and `exec`s Claude Code in the person's terminal. The coordinator approved it as a person's write
   verb. It is the operator's, by hand: it refuses inside a Claude Code session (`CLAUDECODE` set), as `ccrc auth`
   does, and the brief rules whether the session hook and the child deny file refuse it too.

## Global Constraints

- **R7.** No home is written, by any path, test or fixture. ccd and doctor read a lane's files and never write them.
  Every ccd test runs in a fixture HOME (`makeCcdHarness`).
- **Nothing launches a live session**, and no session, test or script sets a Shadow lanes row live on the box.
- **ccd stays the only component that names Claude Code's flags.**
- **Never print a value** from a lane env, an instructions file or a settings file's commands: names, events, counts and
  hook fingerprints (the first 12 hex of a command's sha256) only.
- **Unmeasured is never empty.** A part that cannot be read is `unreadable`, an absent one `absent`; neither is a pass.
- **Every ccd verb added is read-only or server-composed through `CcdArgv`**, except `kit-run` (open choice 2).
- **`shared/api.ts` gains no code line** without the coordinator's yes (it sits at its code-line cap).
- **The hook's rows:** every new row goes red when its rule is deleted, and the must-allow corpus stays ALLOW for all
  three callers (a top-level id, a dispatched child and a subagent).
- **Public repo hygiene:** fixtures use `lane-a`, `lane-b`, `project-a`, `pkg-a`. No real account, host or path.
- **Never run the shellcheck ratchet locally**; shellcheck a changed file alone.
- **Growth.** `ccd/ccd`, `ccd/session-hook.sh` or `ccd/ccrc` past the per-PR limit takes a measured waiver under a
  number from this PR's own issued block, defined in Deviations found in the commit that first names it.

## Review Focus

1. **A live pin whose settings file is gone or unreadable.** The census says `unreadable`/`absent`, doctor FAILs, and
   `overlord-mods` never passes it (Tasks 8, 9).
2. **An Overlord with a live pin on an account whose home carries a plugin.** The home does not load, so the home line
   is not a FAIL for that session; a hook in its launch's settings that is not ccrc's is (Task 9).
3. **`ccrc run` run from inside a session**: refused, nothing written (Task 10).
4. **A `cd` into the registry and a `find` on the next line** (review 4529 F1): refused for all three callers (Task 11).
5. **A read of the registry after an unrelated deleting find** (F4): the note names it as an accepted over-refusal.

---

### Task 8: The census reads the launches

**Files:**
- Modify: `ccd/ccd` (a read-only verb `kit-launches --all`: for each pin whose mode is `live`, the session id, its
  entries, and its settings file's hook events with fingerprints, the status line's presence and the env's key count,
  names only, one JSON line; a part that cannot be read is `unreadable`, an absent file `absent`), `ccd/contexts.tsv`,
  `server/src/ccdargv.ts` (`kitLaunches()`), `agent/src/whitelist.ts`, `shared/kit.ts` (`LaunchCensusLine`),
  `server/src/kit/driftOf.ts` (a live pin's `loadsNow` and its hooks come from the launch census; a foreign hook in a
  launch's settings is drift).
- Test: a new `server/test/ccd-kit-launches.test.ts`, `server/test/kit-drift.test.ts`, `whitelist-subset`.

- [ ] **Steps:** failing tests (a live pin's census line, an unreadable settings file reads `unreadable`, a shadow pin is
  absent from it, no env value or command in the line), run, implement, run with the census guards, commit.

### Task 9: `overlord-mods` and a doctor check read what a launch loads

**Files:**
- Modify: `ccd/ccrc-doctor-checks`: `_check_overlord-mods` reads, for an Overlord session whose pin is live, its pin and
  its settings file (a package with a hook, a hook not ccrc's: FAIL), and reads the homes as today only for an account
  that can serve an Overlord with no live pin; a new check `kit-launch`, appended at the end of the file by its rule,
  that runs `ccd kit-launches --all` and FAILs a live pin whose settings file is absent or unreadable, WARNs one whose
  hooks are not the package's (or, for the Overlord, the profile's).
- Test: the doctor suites that pin `overlord-mods`, a new `server/test/ccrc-doctor-kit-launch.test.ts`.

- [ ] **Steps:** failing tests, run, implement, run, commit.

### Task 10: `ccrc run` (open choices 1 and 2, as the brief rules them)

**Files:**
- Modify: `ccd/ccd` (`kit-run`), `ccd/ccrc` (`run`), `server/src/kit/routes.ts` (`GET /api/kit/route`, box token, in
  the census), `ccd/session-hook.sh` and the child deny rules only as the brief rules.
- Test: a new `server/test/ccd-kit-run.test.ts`, `server/test/kit-routes.test.ts`, the box-token census.

- [ ] **Steps:** failing tests (`ccrc run` inside a session refuses and writes nothing; a hand run composes the plain
  kit with the arm's flags; its homes hash the same before and after; the settings file is 0600 under `$REG/kit/run/`
  and no env value reaches an argv), run, implement, run, commit.

### Task 11: Review 4529's hook round, and the store guard's check

**Files:**
- Modify: `ccd/session-hook.sh`, `server/test/session-hook-account-deny.test.ts`,
  `server/test/fixtures/account-deny/must-allow.json`, `server/test/kit-pin-compose-parity.test.ts` (header).
  Wave 5's plan is a plans/ file this PR does not edit: its corrections go in the task note.
- The round, by the report's fix directions:
  - **F1:** `CDREST` reads the rest of the PAYLOAD after the `cd`/`pushd`, not its line; rows for six callers.
  - **F3:** `FREL` accepts any relative operand or glob as a root after a `cd` into the registry or the store.
  - **F9:** the xargs writer behind a wrapper (`command`, `sudo`, `nice`, a path) after a kit or registry find.
  - **F10:** `gzip`, `bzip2`, `xz`, `zstd`, `rename`, `split` join `BWR`.
  - **F2:** stays a known limit, named in the hook comment and the note's residual list.
  - **F4 to F8:** the words (the over-refusal in the other direction, the parity header's third shape, D-9201's
    sentence restated in the note, the waiver reason, the two test comments).
- **The store guard (the wave brief's item 7):** wave 5's A3 put `~/.ccrc/kit/**` on `ACCOUNT_WRITE_DIRS`, which every
  spawn carries, child or not, with the hook's literal, directory and glob rows. Measure it for a child id and a
  top-level id with one Edit row and one Bash row each, and mutation-run the entry (red when removed).

- [ ] **Steps:** failing rows for each finding, red with each new arm deleted (`mutation-run.py`), the must-allow corpus
  ALLOW for all three callers, every `session-hook*` suite, `account-deny`, growth (the hook's waiver), commit.

### Task 12: Guards, the note, the push

- [ ] **Step 1:** Run every guard the scope enters: `ccd-contexts`, the box-token census, the single-definition guards,
  `growth-check`, `anchors`, `whitelist-subset`, `typecheck-tests`, every `session-hook*` suite, `deviation-refs`
  (after `git fetch origin main`). Then the server, agent and pwa suites in full, once, through `ccrc test`.
- [ ] **Step 2:** Write the task note `docs/superpowers/programs/kit/w3-launch-reads.md`.
- [ ] **Step 3:** `git fetch origin`, `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`; on exit
  1 merge `origin/main`. Push once, open the draft PR, wait for the fast run on the exact tip, send the wave-done.

## Deviations found

A number from this PR's own issued block is defined here only for a departure this plan does not foresee, or for a
growth waiver, in the commit that first names it.
