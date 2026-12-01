# Kit W3 PR B: what a launch loads, `ccrc run`, and the hook round — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The census, `overlord-mods` and a new doctor check read what a ccrc launch actually loads (the pin and the
launch's own settings file), not what a home holds; `ccrc run` starts a hand session with the plain role's kit; review
4529's hook round closes F1, F3, F9 and F10 and corrects the words of F2 and F4 to F8; and wave 5's store guard is
measured for a child and a top-level session. No home is written and nothing launches a live session.

**Architecture:** This is PR B of kit wave 6 (the spec's W3). PR A (run 4555,
`docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md`, Tasks 1 to 7) builds the launch for every role; this plan holds
that plan's Tasks 8 to 12, renumbered 1 to 5, and PR A's plan keeps only a pointer here. The two PRs share only `ccd/ccd`,
in different functions, and the pin's format, which neither changes. Every new ccd verb but one is read-only and
server-composed through `CcdArgv`; the one write verb, `kit-run`, is the person's, by hand (the coordinator's ruling,
below). The server gains one box-token read, `GET /api/kit/route`, decided by one pure helper over the existing
`decideKit`.

**Tech Stack:** bash and jq (ccd, the session hook, doctor, `ccrc`), TypeScript (shared, server, agent), vitest
(`makeCcdHarness` fixture homes).

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md`: §8 W3, §4, R7, §9 (the review's checklist), §10. Wave 5's
plan `docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md` (D-9196 to D-9201), its task note
`docs/superpowers/programs/kit/w2-live-arm-pr-b.md` (§5, §6 and §9's residual lists), the ledger
`docs/superpowers/programs/kit.md`, and review 4529's report (F1 to F10; the coordinator holds it).

## Rulings already made (the coordinator, on PR A's open choices 8 and 9)

1. **No launch credential this wave** (call 2581). It is deferred to the gateway wave, which designs its server side.
   Nothing mints, stores or reads one. `ccrc run` ships without it, and the note names it as owed.
2. **`kit-run` is approved as a person's write verb.** It writes only under `$REG/kit/run/` (the settings file, 0600),
   then execs Claude Code in the person's terminal with the plain role's kit. It refuses inside a Claude Code session
   (`CLAUDECODE` set), as the other operator-only verbs do, and it is a child deny rule (one entry on an existing line of
   `childDenyRules`) with its hook arm and a test that goes red when the rule is deleted. CLAUDE.md names it beside the
   other refused verbs.
3. **`GET /api/kit/route` as a box-token read is approved.** It goes in the auth gate's table with its reason, the
   box-token census and CLAUDE.md's Kit sentence, both directions.

## What this plan changes from PR A's Tasks 8 to 12

- **Task 10 loses the credential** (ruling 1): no `CCRC_LAUNCH_CREDENTIAL`, no `.credential` file, no hash.
- **The deny entry's line** (ruling 2): `kit-run` joins `CHILD_SCOPE_DENY_CCD_VERBS` (`'ws-add'.split('|')` becomes
  `'ws-add|kit-run'.split('|')`), the child-scope list, because it is not a SAFETY verb: a top-level session is refused by
  the verb itself (`CLAUDECODE`), and the operator's shell runs it. Its twins move with it: the installer's child-scope
  loop (`for v in ws-add` in `ccd/install-session-hooks.sh`) and the hook's child arm (`CCD_WSADD_RE`'s verb becomes
  `(ws-add|kit-run)`, with its own reason line). No `shared/api.ts` code line is added.
- **The hand route's decider is a new L1 file** (`server/src/kit/handRoute.ts`, `kitHandRouteOf`), not a change to
  `kitRouteFor`, which PR A is reworking: a hand run is always composed (mode `live`), for the `plain` role, so it needs
  no lane row and no cap. It calls `decideKit` and `encodeKitRoute` as `kitRouteFor` does.
- **`ccrc run` reaches the route through `ccrc-api`** (a new closed row, `kit route`), never `curl`, as every other ccrc
  verb that reads the server.
- **`kit-run` needs the workdir of a session with no registry row.** `_kit_live_compose` reads `_reg_get "$id" workdir`
  for the instructions-file rule; a hand id has no row. One change in PR A's function (a workdir the caller may pass, an
  optional seventh argument, read before the registry), sent to PR A's worker as a peer packet before the edit.
- **Hand settings files are swept by `kit-run` itself**: before it writes its own, it removes `hand-*.settings.json` in
  `$REG/kit/run/` older than 7 days (`_reg_purge` never sees a hand id). A hand session older than that whose Claude
  Code re-reads its settings file loses the kit's settings at that read; the note names it.

## Global Constraints

- **R7.** No home is written, by any path, test or fixture. ccd reads a lane's `settings.json` and `CLAUDE.md` and never
  writes either. Every ccd test runs in a fixture HOME (`makeCcdHarness`).
- **Nothing launches a live session.** No session, test or script sets a kit row live on the box, and no test execs a
  real Claude Code: `kit-run`'s tests stub the launcher in the fixture HOME's PATH.
- **The spec's anti-goals (§9) are the review's checklist.**
- **Every ccd verb added is read-only or server-composed through `CcdArgv`**, except `kit-run` (ruling 2).
- **Never journal or print a value** from the lane env or a settings file: key names, counts, event names and
  fingerprints only (`kit-launches` prints no command, no env value, no status line text).
- **Unmeasured is never empty.** Every new read that can fail answers its own word (`absent`, `unreadable`, `malformed`).
- **`shared/api.ts` gains no code line**: the deny entry goes on an existing line. New types live in `shared/kit.ts`.
- **ccd stays the only component that names Claude Code's flags.**
- **Public repo hygiene:** fixtures use `lane-a`, `lane-b`, `project-a`, `pkg-a`. No real account, host or path.
- **Growth.** `ccd/ccd` or `ccd/session-hook.sh` past the per-PR limit takes a measured waiver under a number from the
  block the coordinator issued for this PR, defined in Deviations found in the commit that first names it.
- **Claims.** A file a peer holds gets a peer packet (`references/peer-protocol.md`) before the edit: `ccd/ccd` and
  `shared/kit.ts` (PR A); `shared/api.ts`, `ccd/session-hook.sh`, `ccd/install-session-hooks.sh` and
  `server/test/fixtures/account-deny/must-allow.json` (the rebrand phase 3 worker); `CLAUDE.md`, `server/src/auth/gate.ts`,
  `server/test/auth-gate.test.ts` and `server/test/box-token-census.test.ts` (Flows wave 3b).

## Review Focus

1. **`kit-launches` leaks nothing.** No hook command, no env value, no status line command, no path outside the
   registry in its line; a settings file that cannot be read is `unreadable`, never empty (Task 1).
2. **`overlord-mods` on a live Overlord.** It reads the pin and the settings file the launch uses, FAILs a package with
   a hook or a hook not the profile's, and still reads the homes for an account that can serve an Overlord with no live
   pin (Task 2).
3. **`kit-run` writes nothing but its own settings file** and refuses inside a session, for a child and a top-level id;
   the fixture homes hash the same before and after (Task 3).
4. **The hook round over-refuses nothing in the must-allow corpus** for a top-level id, a child and a subagent, and each
   new arm is red when deleted (Task 4).
5. **The store guard** (`~/.ccrc/kit/**` on `ACCOUNT_WRITE_DIRS`) refuses an Edit and a Bash write for a child and a
   top-level id, and a mutation of the entry turns those rows red (Task 4).

---

### Task 1: The census reads the launches (PR A's Task 8)

**Files:**
- Modify: `ccd/ccd` (a read-only verb `kit-launches --all`, its dispatcher line, `cmd_caps` printing `kit-launches` and
  `kit-launches-v1`; `ccd/contexts.tsv` for the new functions), `server/src/ccdargv.ts` (`kitLaunches()` and
  `KIT_LAUNCHES_CAP`, a `ccdCan` row), the cap-token census file beside it, `agent/src/whitelist.ts` (`'kit-launches':
  '--all'`), `shared/kit.ts` (`LaunchCensusLine`), `server/src/kit/driftOf.ts` (a live pin's hooks come from the launch
  census; a hook in a launch's settings file that is not the package's is drift).
- Test: a new `server/test/ccd-kit-launches.test.ts`, `server/test/kit-drift.test.ts`, `whitelist-subset`.

**The line:** `{v: 1, verb: "kit-launches", ok: true, launches: [{id, entries, settings: {state, hooks: [{event,
fingerprint}], statusLine: bool, envKeys: n}}]}`, one per pin whose mode reads `live` (through `_kit_pin_read`, the one
pin reader), its settings file `$REG/kit/run/<id>.settings.json`; `state` is `read`, `absent`, `unreadable` or
`malformed`. A hook's fingerprint is the first 12 hex of the sha256 of its command string, as `kit-homes` computes it
(`_kit_settings`, reused). A shadow pin and a hand file are not in it. (As built, D-9230: a torn pin that `_kit_pin_read`
reads as live is listed too, and every entry carries a `record` field, its launch's refusal word or null.)

- [ ] **Step 1:** Failing tests: a live pin's line (entries, hook events and fingerprints, statusLine, env key count); a
  settings file at mode 000 reads `unreadable`; an absent one `absent`; a non-object `malformed`; a shadow pin is absent
  from the line; no env value, hook command or status line command appears in the output (a canary in each);
  `ccd caps` prints `kit-launches-v1`; the drift row of a live pin whose settings hold a foreign hook names it.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them with `whitelist-subset`, the cap-token census, `ccd-contexts` and the single-definition guards.
  Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 2: `overlord-mods` and a doctor check read what a launch loads (PR A's Task 9)

**Files:**
- Modify: `ccd/ccrc-doctor-checks`: `_check_overlord-mods` reads, for an Overlord session whose pin is live (the
  session holding a `profiledigest`, as today), its pin's entries and its launch settings file through
  `ccd kit-launches --all` (a package with a hook, a hook not the profile's: FAIL; the file absent or unreadable: FAIL),
  and reads the homes as today only for an account that can serve an Overlord with no live pin. A new check
  `kit-launch`, appended at the end of the file by its rule and named on the check list's line, FAILs a live pin whose
  settings file is absent or unreadable and WARNs one whose hooks are not the ccrc package's (or, for the Overlord, the
  profile's). Both SKIP on a `server` box and when ccd has no `kit-launches` (`ccd caps`).
- Test: `server/test/ccrc-doctor-overlord-mods.test.ts` (new cases), a new `server/test/ccrc-doctor-kit-launch.test.ts`.

- [ ] **Step 1:** Failing tests: a live Overlord pin with a clean settings file and dirty homes PASSes (the home is not
  what it loads); its settings with a foreign hook FAILs; an absent settings file FAILs; an Overlord with no live pin
  reads the homes as today (the existing cases unchanged); `kit-launch` PASS, FAIL and WARN rows; SKIP without the verb.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them and the doctor suites that list the check names. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 3: `ccrc run` (PR A's Task 10, rulings 1 to 3)

**Files:**
- Create: `server/src/kit/handRoute.ts` (L1: `kitHandRouteOf({ project, layers, store }) -> KitRouteDecision`, role
  `plain`, mode `live`).
- Modify: `server/src/kit/routes.ts` (`GET /api/kit/route?role=plain&project=<p>`: the box token, a `role` other than
  `plain` refused `role-unsupported`, a project off the registry grammar refused, the store unreadable refused
  `store-unreadable`, a refusal of the decider answered with its word; the answer is `{ route: <value> }`),
  `server/src/auth/gate.ts` (EXEMPT, with its reason: its one caller is the operator's own shell on the fleet box through
  `ccrc-api`, which holds the token and no cookie), `ccd/ccrc-api` (one closed row `kit route`, its query values through
  `SAFE_RE`), `ccd/ccd` (`kit-run --kit <value> --wrapper <lane> --workdir <dir>`: refuses `CLAUDECODE`, checks the value
  with `_route_valid kit` and that it is `v1:live:plain:`, mints a hand id `hand-<12 hex>`, runs `_kit_live_compose` with
  the workdir passed, sweeps its old hand files, and `exec`s the lane's launcher in the workdir with the composed flags),
  `ccd/ccrc` (`run [--project <p>] [--wrapper <lane>]`: `_ccrc_operator_only "run"`, the route through `ccrc-api`, then
  `exec ccd kit-run …`), `shared/api.ts` (`CHILD_SCOPE_DENY_CCD_VERBS`, one entry on its line),
  `ccd/install-session-hooks.sh` (the child-scope loop), `ccd/session-hook.sh` (`CCD_WSADD_RE`'s verb), `CLAUDE.md` (the
  Kit sentence names the route; the child-only bullet names `kit-run`).
- Test: a new `server/test/ccd-kit-run.test.ts`, `server/test/kit-routes.test.ts`, `server/test/kit-hand-route.test.ts`,
  `server/test/box-token-census.test.ts` (the kit describe: seven doors, one of them the box-token read), the auth gate
  suite, `server/test/ccrc-api-closed.test.ts`, the child deny suites (`ccd-spawn-child-settings`,
  `install-session-hooks`, `session-hook-ws-add-deny`).

- [ ] **Step 1:** Failing tests: `kit-run` with `CLAUDECODE` set refuses and writes nothing; a value that is not
  `v1:live:plain:` refuses; a hand run writes `$REG/kit/run/hand-<12 hex>.settings.json` at 0600 and execs the stub
  launcher with `--settings <that file> --setting-sources project,local` and one `--plugin-dir` per package; the env
  value is in the file and in no argv; a hand file older than 7 days is removed and a newer one kept; the fixture homes
  hash the same; `ccrc run` inside a session refuses; the route answers the plain kit's value with the box token and 401
  without it; the deny file holds `Bash(ccd kit-run:*)` and the hook refuses `ccd kit-run` for a child, each red with the
  entry or the arm deleted; a top-level session's `ccd kit-run` is refused by the verb.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement (the peer packets first, below).
- [ ] **Step 4:** Run them, the census, the gate suite, `ccrc-api-closed`, every `session-hook*` suite and the child deny
  suites. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 4: Review 4529's hook round, and the store guard's check (PR A's Task 11)

**Files:**
- Modify: `ccd/session-hook.sh`, `server/test/session-hook-account-deny.test.ts`,
  `server/test/fixtures/account-deny/must-allow.json`, `server/test/kit-pin-compose-parity.test.ts` (its header only, F5),
  `server/test/growth-waivers/D-9199-session-hook.json` is NOT edited (a waiver of a merged wave): F7's correction goes in
  this wave's note and, if the hook grows past its limit, in this wave's own waiver text.
  `docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md` is NOT edited (a ledger-class file): F6's corrected sentence goes
  in this wave's note.
- **The round, by the report's fix directions:**
  - **F1:** `CDREST` reads the rest of the PAYLOAD after the `cd`/`pushd`, not its line; the hook comment says so. Rows
    for six callers (`cd`, `pushd`, the store form, a blank line between, `-fprint x`, `> /tmp/x` as the writer).
  - **F3:** `FREL` accepts any relative operand or glob as a find root after a `cd` into the registry or the store
    (`find *.kitpin -delete`, `find kit -delete`, `find * -delete`, `find *.kitpin -exec echo {} \; -delete`).
  - **F9:** the xargs writer behind a wrapper (`command`, `sudo`, `nice`, a path such as `/usr/bin/xargs`, a newline
    after the pipe) after a kit-word or registry-rooted find.
  - **F10:** `gzip`, `bzip2`, `xz`, `zstd`, `rename`, `split` join `BWR`.
  - **F2:** stays a known limit, named in the hook comment and the note's residual list ("a quoted newline inside a
    find's argument splits the find across the hook's lines"; follow-up: test the find rows over the whole payload).
  - **F4 to F8, the words:** F4's over-refusal (a deleting find first, then a read naming a kit word or the registry) joins
    the note's accepted over-refusals and the hook comment, and the test comment at the `:492` row says what the rule
    reads; F5's third shape named in the parity header (any role ccd cannot check); F6's sentence restated in this wave's
    note ("a well-formed shadow pin, or a first launch of a shadow route, never refuses"); F7 in this wave's note; F8's test
    comment corrected (the `-print0 | xargs -0 rm` row was already refused).
- **The store guard:** wave 5's A3 put `~/.ccrc/kit/**` on `ACCOUNT_WRITE_DIRS`, which every spawn carries. One Edit row
  and one Bash row each for a child id and a top-level id, and a `mutation-run.py` pass over the entry (red when removed).

- [ ] **Step 1:** Failing rows for F1, F3, F9 and F10 for the top-level id, a child and a subagent; the store guard rows.
- [ ] **Step 2:** Run them. Expected: the finding rows FAIL; the store guard rows PASS (it shipped) and go red under the
  mutation pass.
- [ ] **Step 3:** Implement, after the peer packet to the hook's holder.
- [ ] **Step 4:** Red with each new arm deleted (`mutation-run.py`); the must-allow corpus ALLOW for all three callers;
  every `session-hook*` suite, `account-deny`, `growth-check` (the hook's waiver if needed). Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 5: Guards, the note, the push (PR A's Task 12)

- [ ] **Step 1:** Run every guard the scope enters: every `session-hook*` suite, the deny tests, `ccd-contexts`, the
  box-token census, the single-definition guards, `growth-check`, `anchors`, `whitelist-subset`, `typecheck-tests`,
  `ccrc-api-closed`, and `deviation-refs` (after `git fetch origin main`); the text-reader tests the change reaches. Then
  the server and agent suites in full, once, through `ccrc test`; that run is the wave-done's `suite:` line. Never the
  shellcheck ratchet locally: shellcheck the changed functions alone.
- [ ] **Step 2:** Write the note `docs/superpowers/programs/kit/w3-launch-reads.md`: what landed, the departures, the
  known limits (no launch credential, owed to the gateway wave; F2; old hand files for 7 days; hand runs carry the plain
  kit only), F4 to F8's corrections, the residual lists carried from wave 5, and what later waves owe.
- [ ] **Step 3:** `git fetch origin`, `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`; on exit
  1 merge `origin/main`. Push once (plan, note and code together), open the draft PR, wait for the fast run on the exact
  tip, send the wave-done.

## Deviations found

A number from the block the coordinator issued for this PR is defined here only for a departure this plan does not foresee, or
for a growth waiver, in the commit that first names it.

- **D-9228** — `ccd/ccd` grows past the per-PR limit: +59 net code lines against the merge-base (24335 to 24394, on Kit W3 PR A's merge as the base), the two kit
  verbs Tasks 1 and 3 add (`kit-launches`, `kit-run`), their caps words and dispatcher lines. Waiver
  `server/test/growth-waivers/D-9228-ccd-ccd.json`.
- **D-9229** — `ccd/ccrc-doctor-checks` grows past the per-PR limit: +56 net code lines against the merge-base (7590 to 7646;
  +55 at the first push, +1 in fix round 1 for the package manifest's hooks), Task 2's `overlord-mods` launch reading and the
  new `kit-launch` check. Waiver
  `server/test/growth-waivers/D-9229-ccd-ccrc-doctor-checks.json`.
- **D-9230** — the launch census departs from Task 1's line (review 4587 F7). `ccd kit-launches` lists every pin that
  `_kit_pin_read`, the one pin reader, reads as live, so a torn pin whose route is not a valid shadow route is listed (a torn pin
  with a valid shadow route is omitted, as the plan said), and every entry carries a `record` field: the word its launch
  refuses with, or null when none. Both doctor checks build on it: `overlord-mods` reads no settings file for a row with a
  record, and `kit-launch` WARNs it. Why: a pin that reads live decides a launch, and leaving a torn one out of the census would
  hide the one launch that cannot start; the record says why without the doctor re-deciding it. The plan's line under Task 1
  is corrected in place.
