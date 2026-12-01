# Kit W3: every role launches on its pinned kit, the homes untouched — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every role the spec names (coordinator, worker, reviewer, Overlord, plain) launches on its pinned kit when its
Shadow lanes row is live; the homes are never edited, a lane whose home holds its own instructions file serves a kit
launch, and a lane-dependent refusal no longer sticks to the pin. Every new row lands in Shadow. (What a launch loads,
`ccrc run` and the hook round are PR B's plan, below.)

**Architecture:** Wave 5 left ccd's live arm role-free (`_kit_spawn_compose`, `_kit_live_compose`, `_kit_pin_read`,
`_kit_launch_ok` in `ccd/ccd`) and the mint reviewer-only: `kitRouteFor` (`server/src/kit/kitRoute.ts`) answers `none`
for any role outside `KIT_LANE_ROLES = ['reviewer']`, and only the review dispatch calls it. This wave keeps one decider
and one composer. The server gains one mint helper that every session-creating path calls with the role it knows at
creation (dispatch: worker or reviewer; the console's workspace creates: plain; the Overlord's designation: overlord),
and one Shadow lanes row per role, so each role goes live on its own. ccd's arm learns two role-shaped rules (a
profile's own narrower `--setting-sources` is kept; a profile that carries its own hooks keeps them), carries a lane's
own `CLAUDE.md` by value, and re-reads lane-dependent words at every spawn instead of reading them off the pin.

**Tech Stack:** bash and jq (ccd, the session hook, doctor, `ccrc`), TypeScript (shared, server, pwa), vitest
(`makeCcdHarness` fixture homes), the launch rig (`server/test/delegation-rig`).

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md`: §8 W3, §4, R7, §9 (the review's checklist), §10, K8, K11 to
K13, R6. Wave 5's plan `docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md` (Deviations D-9196 to D-9201), its task
note `docs/superpowers/programs/kit/w2-live-arm-pr-b.md` §5 and §6, the ledger `docs/superpowers/programs/kit.md`
(Carried constraints), and review 4529's report (findings F1 to F10; the coordinator holds it).

## One PR or two: two (the coordinator's yes)

The wave splits cleanly by what it changes, and the halves share no file but `ccd/ccd`, in different functions:

- **PR A (this run, this plan, Tasks 1 to 7): the launch.** Items 1 to 4 and 8 of the brief: the mint for every role,
  the per-role rows, the Overlord's flags, the instructions file by value, lane words off the pin, and the rig measured
  for every role. It touches the server mint, `shared/lane-arm.ts`, one coord.db migration, ccd's kit arm and the rig.
- **PR B (run 4556, its own worker): what a launch loads, and the guards.** Items 5 to 7, in
  `docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md`, which PR B carries.

Why two: PR A changes what every new session launches with once a row goes live, and its review is about launches; PR B
is a reader, a hand door and a hook round, whose review is about guards. Each half's waiver is its own, and the hook
round is the kind of change that draws fix rounds of its own (wave 5 took three). PR B depends on nothing in PR A but the
pin's format, which does not change, so the two run side by side.

## Open choices (the coordinator said yes to 1 to 7, with the rulings written into each; 8 and 9 went to PR B)

1. **One row per role, not one for all.** The card is "one row per switch, one store, one route" (`shared/lane-arm.ts`'s
   header), and a row's Live acts on every session it governs from its next event. One row for all would put every
   role live in one tap, including the Overlord, and would change what `kit-launch` means after the operator may have
   read its confirm. So `kit-launch` stays the reviewer's row, and three rows join it, each seeded `shadow`:
   `kit-launch-worker`, `kit-launch-plain` and `kit-launch-overlord`. Each has its own `LANE_ARM_TEXT` (title, shadow
   note, live note), its shadow log (`~/.cc-sessions/swap.log`, as the reviewer's) and its own confirm line.
   **This needs a coord.db migration** for the three seed rows (`INSERT INTO lane_arm_settings … 'shadow', 0`, as 144
   did). The coordinator issued **151** (148 to 150 are in flight). Re-measure before the push; whichever PR lands
   later renumbers by position.
2. **A coordinator launches on the plain row's kit (K12).** Nothing in the tree creates a coordinator: a session
   becomes one by claiming a run or declaring intent, after its launch (`roleOf`'s `claimsOpenRun` and
   `declaredIntent`). So the role known at its mint is `plain`, its pin holds the plain kit, and K8 keeps it on a swap,
   a resume or a restart. The `coordinator` role layer is read only by the drift row (it shows what a coordinator would
   get) until a deliberate re-pin exists ("Apply now", a later wave). No `kit-launch-coordinator` row is added: it would
   govern no session. The Kit page's coordinator rows show the difference as drift, and the note names the follow-up:
   the coordinator layer reaching a coordinator after its launch, by a re-pin.
   - Alternative (b): mint `coordinator` at a create whose body says so. No create door carries a role today, so this
     adds a field to a door and to its census. Not chosen.
3. **Which creates mint a plain kit.** Every create the console sends through `ws-add` (`POST
   /api/projects/:project/workspaces`, plain and named) mints with role `plain`. `POST /api/sessions`'s `start` and
   `enable` (a project's main checkout) mint too: ccd's `kit` field is mint-only at `ws-add` today
   (`_route_argv_check`'s `ROUTE_ARGV_MINT=ws-add`), so `cmd_start` and `cmd_enable` also accept it, and only when the
   call creates the row (an existing row refuses `kit-mint-only`, nothing touched). A session started by hand with `ccd`
   carries no kit and launches as on `main` (wave 5's "neither pin nor route").
4. **A new cap word, `kit-roles-v1`.** ccd advertises it once it accepts `kit` at `start` and `enable` and composes the
   two role rules of open choice 5. The server mints a kit for a role other than the reviewer only while the fleet box
   advertises it, in either mode: an older ccd refuses `kit` on `start` for the whole call, and would refuse an
   Overlord's live launch `kit-flags-conflict`. The reviewer's mint is unchanged.
5. **The Overlord's two rules, in ccd's arm.**
   - Its profile already launches with `--setting-sources project`, narrower than the arm's `project,local`. A profile
     whose `--setting-sources` value names neither `user` nor anything outside `project,local` keeps its own value, and
     the arm adds none. A profile flag naming `user`, or any `--plugin-dir`, still refuses `kit-flags-conflict`.
   - Its profile carries its own hooks (`surfaceSettings.hooks`, the same 14 events as the `ccrc` package's). A launch
     whose base settings already hold `hooks` keeps exactly those: the package's `hooks` are not merged, so no event
     the profile did not approve can arrive (§9, §10). Today the two sets are equal; a test holds the Overlord's live
     settings' `hooks` equal to the profile's.
   - **Fail closed on the approval record** (the coordinator's ruling): the Overlord's kit refuses any package other
     than `ccrc` that carries a hook, with its own word, decided in the L1 decider. `decideKit` already does this
     (`overlord-hook`, through `mayCarryHook`, which also refuses a package whose parts were never measured), so Task 3
     points a test at that rule and measures it red with the rule deleted. The spec's "unless the operator approved
     that package for the Overlord" needs an operator approval door, which this wave does not build; the note names it
     as owed.
6. **Lane words are re-read at every spawn, and the pin keeps its first record as history.** `lane-env-unreadable`,
   `home-instructions-dropped`, `home-instructions-unreadable` (new, item 3) and `kit-settings-unmergeable` join one
   list, `KIT_LANE_WORDS` in `shared/kit.ts`. A live pin whose record is one of them is read as `ok` by
   `_kit_pin_read` (no `KIT_WHY` from the record), and the spawn's own `_kit_live_compose` re-checks the current lane.
   The server's `kitPinComposeOf` reads the same list and answers `composes`. Pin facts keep refusing: `package-absent`,
   `ccrc-package-absent`, `kit-flags-conflict`, `kit-pin-*`, `route-kit-malformed`, `kit-vocab-unavailable`. The pin
   grammar does not change, so no older pin becomes torn.
   - Alternative (b): write such a pin with `record=ok`. Not chosen: the first launch's word is the one witness of why
     it refused, and the drift row shows it.
7. **The instructions file's carrier is measured first (Task 1, M8), and the plan proceeds only on a reading that meets
   the brief.** Wave 5's M5 read that under `--setting-sources project,local` a lane config directory's own `CLAUDE.md`
   does not load. Two carriers can bring it back by value, from a 0600 copy ccd writes beside the live settings
   (`$REG/kit/run/<id>.instructions.md`, read from the current lane at every spawn, never written back):
   - (a) `--append-system-prompt-file <copy>`;
   - (b) `--add-dir <the copy's directory>` with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` in the launch's
     settings env, the copy named `CLAUDE.md`.
   The brief asks that it load once, "under the name the session sees today" (a user's private global instructions).
   If neither carrier shows it under that name, that is a stop to the coordinator with both readings, not a home edit
   and not a silent choice. If both do, (a) is chosen: it names one file and adds no directory Claude may read.
   **M8 read neither** (2.1.333 and 2.1.332, identical), so it was a stop. Today, with the user source on, the file loads
   once in the first user message as "Contents of `<cfg>`/CLAUDE.md (user's private global instructions for all
   projects)". Carrier (a) loads it once as the last block of the system text, with no label. Carrier (b) loads it once
   in the first user message, labelled "project instructions", and costs a per-launch trust dialog plus the env var in
   the launch's settings. **The coordinator's ruling: (a), with one addition** (a big call the operator may overturn,
   recorded as D-9202 below): the copy's first line restores today's label with a neutral stand-in for the path, then
   holds the lane file's bytes verbatim.
8. and 9. (the launch credential and `ccrc run`) moved to PR B's plan; the coordinator rules them in PR B's brief.

## Global Constraints

- **R7.** No home is written, by any path, test or fixture. ccd reads a lane's `settings.json` and `CLAUDE.md` and never
  writes either. Every ccd test runs in a fixture HOME (`makeCcdHarness`), every rig run in the rig's own fixture.
- **Nothing launches a live session.** Every row this wave adds is seeded `shadow`, and no session, test or script sets
  a row live on the box. Live is the operator's act from the console.
- **With every kit row in Shadow, every launch is byte-equal to `main`'s.** Wave 5's argv-equality cases
  (`ccd-kit-pin.test.ts`, `ccd-kit-live.test.ts`'s shadow cases) stay as they are and stay green.
- **ccd stays the only component that names Claude Code's flags.** The server, the route and the pin name packages.
- **No `--strict-mcp-config`** added by the arm (wave 4's M2). The Overlord's profile keeps its own.
- **The pin decides the launch.** A swap, a resume, a rescue and a supervisor restart read the pin and the fleet box's
  own directories, never the server, for every role.
- **Never journal a value** from the lane env or the instructions file: key names, counts, sizes and hashes only.
- **Unmeasured is never empty.** Every new read that can fail refuses with its own word.
- **Every word the console shows goes through `shared/lane-arm.ts` or `pwa/src/kit/kitWords.ts`.**
- **`shared/api.ts` gains no code line.** New lists live in `shared/kit.ts` and `shared/lane-arm.ts`.
- **No ccd verb is added in PR A.** The mint at `start`/`enable` widens two existing verbs' `--route`; the arm runs in
  the spawn ccd already runs; the cap word is a line in `cmd_caps`.
- **Public repo hygiene:** fixtures use `lane-a`, `lane-b`, `project-a`, `pkg-a`. No real account, host or path.
- **Growth.** `ccd/ccd` or `ccd/session-hook.sh` past the per-PR limit takes a measured waiver under a number from the
  issued block, defined in Deviations found in the commit that first names it.

## Review Focus

1. **A server rolled ahead of its fleet box.** A row reads live for the plain role, the fleet box's ccd is wave 5's: it
   would refuse `kit` on `start` for the whole create. The mint must read `kit-roles-v1` first, pinned by a Task 3 test:
   with the row live, `kit-live-v1` standing and `kit-roles-v1` absent, a plain `start` create, a worker dispatch and
   the Overlord's designation each send no `kit` and the create succeeds, while a reviewer dispatch still mints.
2. **A swap of a live Overlord, plain or worker session to a lane that holds its own `CLAUDE.md`, or whose file cannot
   be read.** The move asks `_kit_launch_ok` first and refuses before teardown with `home-instructions-unreadable`; a
   readable file is carried from the NEW lane (Task 4).
3. **A pin recorded `lane-env-unreadable` at its first launch, then the lane is fixed or the session swaps.** The next
   spawn launches (Task 5).
4. **The Overlord's live launch.** No hook event beyond its profile's, its `--setting-sources project` kept, its
   `--strict-mcp-config` and `--agents` untouched, registered once (Task 4).
5. **Claude Code run by hand in a home after a kit launch.** It loads every home item as before, and the home's files
   hash the same (Task 6).

---

## PR A — the launch (this run)

### Task 1: The owed measurements, M8 and M9, in the launch rig

**Files:**
- Create: `server/test/delegation-rig/scenarios-overlord/kit-w3-instructions-append.json`,
  `kit-w3-instructions-add-dir.json`, `kit-w3-overlord-live.json`.
- Modify: `server/test/delegation-rig-w0.test.ts` (guard rows for the three scenarios); the rig's README if a key is
  added.
- Results: section 1 of `docs/superpowers/programs/kit/w3-all-lanes.md`.

**What it measures**, on the two builds the fleet's live sessions run most (as wave 5 counted them):
- **M8:** with the fixture lane config directory holding a `CLAUDE.md` with a canary line, and `--setting-sources
  project,local`, carrier (a) and carrier (b) (open choice 7): is the canary in the request's system text, how many
  times, and under which label?
- **M9:** the Overlord's live composition (its profile's flags with the arm's, open choice 5): the hooks registered
  (once each), the settings sources, the tools, the agents, and the home canaries off.

- [ ] **Step 1:** Write the guard rows (each scenario differs from `kit-w2-live-arm` by its launch and canaries only).
  Run `ccrc test -- ./node_modules/.bin/vitest run test/delegation-rig-w0.test.ts` from `server/`. Expected: FAIL.
- [ ] **Step 2:** Write the scenarios. Run the guard. Expected: PASS.
- [ ] **Step 3:** Run each scenario once per build, `ccrc test -- bash server/test/delegation-rig/rig.sh run <build>
  <scenario> <out-dir in the session temp root>`, then `rig.sh reap` and the README's leftover check.
- [ ] **Step 4: Stop rule.** M8 with no carrier showing the file once under today's label, or M9 with a hook beyond the
  profile's, a hook twice, or a home canary on, goes to the coordinator before Task 4. No home is edited.
- [ ] **Step 5:** Write the table into the note and commit.

### Task 2: One row per role, seeded Shadow

**Files:**
- Modify: `shared/lane-arm.ts` (three lane names, `LANE_ARM_LANES`, `LANE_ARM_SHADOW_LOGS`, `LANE_ARM_CONFIRM_EXTRA`,
  `LANE_ARM_TEXT`), `server/src/coord/schema.ts` (one migration, the number the coordinator issues).
- Test: `server/test/lane-arm-route.test.ts`, `server/test/lane-arm-parity.test.ts`, the migration's own suite,
  `pwa/test/shadow-lanes-section.test.tsx`.

**Interfaces:**
- Produces: `KIT_LAUNCH_WORKER_LANE = 'kit-launch-worker'`, `KIT_LAUNCH_PLAIN_LANE = 'kit-launch-plain'`,
  `KIT_LAUNCH_OVERLORD_LANE = 'kit-launch-overlord'`; `KIT_ROLE_LANES: Readonly<Record<KitLaunchRole, LaneArmLane>>`
  with `KitLaunchRole = 'reviewer' | 'worker' | 'plain' | 'overlord'` (`kit-launch` stays the reviewer's).

- [ ] **Step 1:** Failing tests: each new row reads `shadow` after the migration; `POST` Live answers `confirm-required`
  with `facts.shadowLog` equal to `LANE_ARM_SHADOW_LOGS[lane]`; the card draws four kit rows in `LANE_ARM_LANES` order;
  `KIT_ROLE_LANES` names four distinct lanes, each in `LANE_ARM_LANES`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Each row's confirm extra says what its role loses ("…launches with its pinned kit and none
  of its account home's own plugins, skills or hooks") and, for the Overlord, that its role layer takes no package with
  a hook.
- [ ] **Step 4:** Run them with the single-definition and box-token census guards. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 3: The mint for every role

**Files:**
- Modify: `server/src/kit/kitRoute.ts` (`KIT_LANE_ROLES` goes; `kitRouteFor` reads the role's row through
  `KitRouteInputs.readLane(lane)` and takes `rolesArm: boolean`; `kitRouteFieldOf`, the one rule for whether the field
  rides), `server/src/kit/kitDispatch.ts` (`kitRouteForSession` and `routeWithKit` beside `kitRouteForDispatch`, whose
  name stays so `coord/routes.ts`, another run's claim, is not edited), `server/src/coord/dispatch.ts` (passes
  `kit-roles-v1`), `server/src/server.ts` (the two workspace creates, `POST /api/sessions` for a creation, and the
  Overlord's port; the holder said yes to the packet), `server/src/coord/overlordRoutes.ts` (an optional `kitRoute`
  port) and `server/src/coord/overlordBody.ts` (the create carries `kit`), `server/src/ccdargv.ts`
  (`KIT_ROLES_CAP = 'kit-roles-v1'`).
- Test: `server/test/kit-route.test.ts`, `server/test/coord-dispatch-kit.test.ts`, a new
  `server/test/kit-mint-create.test.ts`, the Overlord designation suite that pins the create's route.

**Interfaces:**
- Produces: `kitRouteForSession(coord, { role: FleetRole, project: string }, caps: KitMintCaps): KitRouteDecision` and
  `routeWithKit(coord, fleetState, role, project, route): RouteFields | null` in `server/src/kit/kitDispatch.ts`;
  `kitRouteFieldOf(decision, { kitRoute, routeArgv }): { kit: string | null; omitted: string | null }` and
  `KitMintCaps = { liveArm; rolesArm }` in `kitRoute.ts`; `kitRouteFor` answers `none` for a role with no
  `KIT_ROLE_LANES` row (auditor, replay, coordinator), and `none` for any role but the reviewer while `rolesArm` is
  false.
- Each caller adds `kit` to the create's route only while the box advertises `kit-route-v1` and `route-argv-v1` (as the
  dispatch does today); an omission is logged (`console.warn('ccrc-server: kit: …')`, the dispatch's run event where a
  run exists), never a refusal of the create.

- [ ] **Step 1:** Failing tests: a worker dispatch, a plain workspace create, a named create, a `start` create and the
  Overlord's designation each mint `v1:<mode>:<role>:…` with their role, `shadow` while the role's row is shadow and
  `live` only with the row live, `kit-live-v1` and `kit-roles-v1`; without `kit-roles-v1` only the reviewer mints; an
  unreadable store logs `kit-omitted:store-unreadable` and the create goes on; an operator body naming `kit` is still
  refused by `parseOperatorRoute`; the Review Focus 1 case (no `kit-roles-v1`); the Overlord's designation with its
  role layer naming a package whose parts carry a hook, or were never measured, mints no kit and logs
  `kit-omitted:overlord-hook` (`decideKit`'s rule, open choice 5), measured red with that rule deleted, while a hooked
  package in the plain layer mints.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them, the dispatch suites, `whitelist-subset`, the box-token census and `routes.test.ts`.
  Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 4: ccd's arm for every role: the mint at `start`, the Overlord's rules, the instructions file

**Files:**
- Modify: `ccd/ccd`: `_route_argv_check`'s mint rule (also `start` and `enable` when they create the row),
  `cmd_start`/`cmd_enable` (set the mint context only on a new row), `_kit_live_compose` (open choices 5 and 7),
  `cmd_caps` (`kit-roles-v1`), `_reg_purge` (the instructions copy goes with the row); `ccd/contexts.tsv` for any new
  function; `shared/kit.ts` (`KIT_LAUNCH_WORDS` gains `home-instructions-unreadable`).
- Test: `server/test/ccd-kit-live.test.ts` (new cases), `server/test/ccd-kit-route.test.ts`,
  `server/test/kit-pin-compose-parity.test.ts`.

**Rules:**
- The instructions file is the CURRENT lane's `<cfg>/CLAUDE.md` when it stands and is not `<home>/.claude/CLAUDE.md`
  (which M7 already loads as project instructions). ccd copies it whole (at most 256 KiB; larger refuses
  `home-instructions-unreadable`) to `$REG/kit/run/<id>.instructions.md` (0600, temp file then rename) and adds the
  carrier Task 1 chose. A file that stands and cannot be read refuses `home-instructions-unreadable`. The old
  `home-instructions-dropped` stays only for the workdir-outside-home case, unless M8's carrier also carries
  `<home>/.claude/CLAUDE.md`, in which case it is carried the same way and the word goes unused by new pins.
- `_kit_launch_ok` (the read-only pre-check) runs the same reads and writes no copy.
- The Overlord's rules are open choice 5's, decided from the flags and the base settings, never from the role's name.

- [ ] **Step 1:** Failing tests: a live Overlord first launch composes its profile's flags with `--setting-sources
  project` once and no arm-added sources, its settings file's `hooks` equal to the profile's `surfaceSettings.hooks`,
  and each package by `--plugin-dir`; a profile naming `--setting-sources user,project` still refuses
  `kit-flags-conflict`; a lane with its own `CLAUDE.md` launches live with the copy byte-equal to the file and the
  carrier flag; a swap to `lane-b` carries `lane-b`'s file; an unreadable file (mode 000) refuses
  `home-instructions-unreadable` at the spawn and in `_kit_launch_ok`, and the swap refuses before teardown; a 256 KiB
  + 1 file refuses the same; a canary line in the file never reaches swap.log, the pin or an argv; `ccd start` with
  `--route kit=<v>` writes the route on a new row and refuses `kit-mint-only` on an existing one; `ccd caps` prints
  `kit-roles-v1`; the fixture's homes hash the same before and after every case.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them, `ccd-kit-pin`, `ccd-launch-profile*`, `ccd-spawn-*`, `ccd-contexts`, `growth-check` and
  the parity table. Shellcheck the changed functions alone. Expected: PASS. A growth past the limit takes the waiver.
- [ ] **Step 5:** Commit.

### Task 5: Lane words are not facts of the pin (review 4464 A1)

**Files:**
- Modify: `shared/kit.ts` (`KIT_LANE_WORDS`), `ccd/ccd` (`_kit_pin_read`: a record in the list sets no `KIT_WHY`; ccd's
  copy of the list is one line beside `KIT_RECORD_WORDS`), `server/src/kit/kitRoute.ts` (`kitPinComposeOf`).
- Test: `server/test/ccd-kit-live.test.ts`, `server/test/kit-pin-compose-parity.test.ts`,
  `server/test/kit-route.test.ts`, a parity row holding ccd's list equal to `KIT_LANE_WORDS`.

- [ ] **Step 1:** Failing tests: a live pin recorded `lane-env-unreadable` launches once the lane's settings are
  fixed, and launches after a swap to a readable lane; one recorded `home-instructions-dropped` or
  `kit-settings-unmergeable` likewise; one recorded `package-absent:pkg-b` still refuses; `kitPinComposeOf` answers
  `composes` for each lane word and `refused` for each pin word; the swap refusal's text no longer advises a swap that
  cannot help (it is only shown for a pin word now).
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run them with the parity table. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 6: Every role, end to end in the rig, and the hand run unchanged

**Files:**
- Create: `server/test/delegation-rig/scenarios-overlord/kit-w3-live-worker.json`, `kit-w3-live-plain.json`,
  `kit-w3-live-overlord.json` (from Task 1's M9, now with ccd's composed argv), `kit-w3-hand-run.json` (plain `claude`
  in the fixture home after a kit launch, no kit flags).
- Modify: `server/test/kit-live-argv-scenario.test.ts` (one case per role: the scenario's `launch.args` equal ccd's
  composed argv, the settings file's keys equal ccd's).

- [ ] **Step 1:** Write the equality cases. Run them. Expected: FAIL (no scenarios).
- [ ] **Step 2:** Write the scenarios from ccd's output. Run them. Expected: PASS.
- [ ] **Step 3:** Run each once per build, then reap. Expected: for every role, the kit's packages on, every home canary
  off, the lane env and the instructions file once; for the hand run, every home canary on, as `kit-baseline` reads; the
  rig's home hashes the same before and after the run.
- [ ] **Step 4:** Write the table into the note's section 1. A reading that differs is a stop to the coordinator.
- [ ] **Step 5:** Commit.

### Task 7: Guards, the note, the push (PR A)

- [ ] **Step 1:** Run every guard the scope enters: `ccd-contexts`, the box-token census, the single-definition guards,
  `growth-check`, `anchors`, `whitelist-subset`, `typecheck-tests`, `deviation-refs` (after `git fetch origin main`).
  Then the server, agent and pwa suites in full, once, through `ccrc test`; that run is the wave-done's `suite:` line.
- [ ] **Step 2:** Write the note `docs/superpowers/programs/kit/w3-all-lanes.md`: the measurements, what landed, the
  departures, what the operator sees on each row's Live confirm and when a live session of each role refuses, the known
  limits (coordinator kit = plain kit until a re-pin exists; the Overlord's hook approval not built; hand `ccd` sessions
  carry no kit), and what PR B and later waves owe.
- [ ] **Step 3:** `git fetch origin`, `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`; on exit
  1 merge `origin/main`. Push once, open the draft PR, wait for the fast run on the exact tip, send the wave-done.

### Known limits (PR A lands with these)

- **The role re-measure gates Live (review 4574 F4).** Task 6's per-role readings and the hand run were taken before D-9203
  changed the launch, and the role scenarios take no home-hash snapshots; only `kit-w3-bypass-write-b` and the fixture
  homes measure "home unchanged" end to end since. The follow-up `kit-rig-dialog-remeasure` re-measures each role with
  hashes, and it must close before any of `kit-launch-worker`, `kit-launch-plain` and `kit-launch-overlord` goes Live.
  Until then each row's Live confirm says its launch has not been measured end to end since its settings changed.
- **A coordinator launches on the plain kit** until the coordinator layer can reach it by a re-pin (follow-up
  `kit-coordinator-repin`).
- **The Overlord's hook approval door is not built** (follow-up `kit-overlord-hook-approval`): its layer refuses every
  package but `ccrc` that carries a hook.
- **A session started by hand with `ccd` carries no kit** and launches as on `main`.

---

## PR B — what a launch loads, and the guards

Tasks 8 to 12 (the launch census, `overlord-mods` and the doctor check, `ccrc run`, review 4529's hook round and the
store guard's check) are run 4556's, in its own plan `docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md`, which its
worker builds from Tasks 8 to 12 as they read at commit `00c0cc9a23`.

## Deviations found

A number from PR A's issued block is defined here only for a departure this plan does not foresee,
or for a growth waiver, in the commit that first names it.

- **D-9202** — a lane's own `CLAUDE.md` reaches a kit launch as system text, not under the name the session sees today
  (the brief's item 3 asked for that name; M8 found no carrier that keeps it). The coordinator ruled carrier (a): ccd
  writes `$REG/kit/run/<id>.instructions.md` (0700 directory, 0600 file, temp file then rename) from the CURRENT lane at
  every live spawn, never writing the lane's file back. Its first line is `KIT_INSTRUCTIONS_HEADER`, "Contents of the
  lane's CLAUDE.md (user's private global instructions for all projects):", which restores today's label in words;
  the rest is the file's bytes verbatim. It rides `--append-system-prompt-file`, so the model reads it as the last block
  of the system text rather than in the first user message. A file that stands but is no readable regular file of at
  most 256 KiB refuses `home-instructions-unreadable`, a new lane word (re-checked at every spawn; a swap carries the new
  lane's file). `<home>/.claude/CLAUDE.md` is not copied: it still reaches the workspace once as an ancestor (M7). A
  profile flag that already appends a system prompt refuses `kit-flags-conflict` while a lane file rides. `_reg_purge`
  takes the copy with the row. `home-instructions-dropped` remains only for a workdir outside `<home>` while
  `<home>/.claude/CLAUDE.md` exists. Fix round 1 (review 4574 F1, the coordinator's call 2631): a profile that keeps its
  own setting sources, the Overlord's, takes neither rule. It never loaded a lane's file before any kit, so no copy and
  no flag ride its launch, and the workdir rule does not apply to it. F12: the copy is written from one bounded read, and
  a copy over the limit refuses `home-instructions-unreadable`.
- **D-9203** — ccd's live settings file carries `skipDangerousModePermissionPrompt: true`, reversing wave 5's "no skip
  setting rides the launch" (its M6 ruling). Task 6's snapshots found that a kit launch rewrote the lane's own
  `settings.json`, which a no-kit launch never does. The cause: with the user source off, the home's own skip key is not
  read, so the bypass dialog showed at every launch. ccd's settle accepted it, and Claude Code then wrote the home's file to
  record the acceptance. The key was added when it was missing, and the file re-serialized when it was present
  (`kit-w3-bypass-write-a`; the debug log names the atomic write). With the key in ccd's own file, no dialog shows and the
  home is not touched (`kit-w3-bypass-write-b`). R7 requires it; the coordinator ruled it in call 2602. A launch without
  the bypass flag ignores the key.
- **D-9204** — open choice 5's two rules, as built, depart from the plan's words in four places, found by the security
  review of the first ccd commit and recorded in the note's section 3:
  - **Sources:** a profile keeps its own `--setting-sources` only when the surfaced profile row its digest vouches for
    (`_profile_digest_ok`) names that pair in its flags. Flag text alone vouches for nothing: a pair the row does not
    name, or one inside another flag's quoted value, refuses `kit-flags-conflict`. The plan read "a profile whose
    `--setting-sources` value names neither `user` nor anything outside `project,local`".
  - **Hooks:** the package's `hooks` are left out only when the vouched row's `surfaceSettings` carry `hooks` and the
    base settings hold them. The plan read "a launch whose base settings already hold `hooks`", which let any base drop
    the package's hooks.
  - **Status line:** the same rule covers `statusLine`, which the plan did not name.
  - **`_kit_launch_ok`:** it reads the vouched row's flags, so a swap's pre-flight asks the rules the spawn will.
  Fix round 1 (review 4574 F1, F6; the coordinator's calls 2631 and 2632) adds two more, both in the note's section 10:
  - **The Overlord takes no lane file:** a profile that keeps its own sources carries no lane instructions file (D-9202).
  - **A detail form is no lane word:** `home-instructions-dropped:workdir-outside-home` refuses as a fact of the pin
    (open choice 6 named the bare word only). The box's own instructions file and the workdir are the same on every lane.
