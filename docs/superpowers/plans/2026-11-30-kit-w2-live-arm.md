# Kit W2, PR B: the live arm for one lane, the reviewer role — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** With the Shadow lanes row `kit-launch` live, ccd launches a reviewer on its pinned kit: the home's own
plugins, skills, hooks and servers off, the kit's packages on, and ccrc's hook, status line and the lane env in the
launch's one `--settings`. Every gate the ledger carries for this step ships with it, and the row stays in shadow.

**Architecture:** PR A built the mint (`kitRouteFor`, the route field `kit`), the pin (`$REG/<id>.kitpin`, written by
ccd at the first launch) and a shadow record. This PR gives `_kit_spawn_compose` (`ccd/ccd`) a live arm. For a pin
whose mode is `live`, it composes `--setting-sources project,local`, one `--plugin-dir` per pinned package, and one
settings fragment, merged into the spawn's `--settings` through the existing `_spawn_settings_last`. Anything it cannot
read refuses the spawn with its own word, the way the launch profile's surface already refuses (`_profile_refused`).
The server mints `live` only while the row reads live **and** the fleet box's ccd advertises the new cap word
`kit-live-v1`, so a server rolled ahead of its fleet box never mints a pin that an older ccd would treat as shadow. The
gate on the row is lifted in this same PR.

**Tech Stack:** bash and jq (ccd, the session hook, the installer), TypeScript (shared, server, pwa), vitest
(`makeCcdHarness` fixture homes), the launch rig (`server/test/delegation-rig`).

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md`: K7, K8, K11 (amended: the kit rides the route field),
K12 to K14, §4, §9 (the review's checklist) and R7. Also read PR A's plan
(`docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md`, its Deviations D-9193 to D-9195), its task note
(`docs/superpowers/programs/kit/w2-one-lane-pr-a.md` §1 and §5, "What PR B owes") and the ledger
(`docs/superpowers/programs/kit.md`, Carried constraints; at `origin/ledger/kit-5` until that lands).

## Open choices (each needs the coordinator's yes)

1. **The pin write refusal goes in the account deny file, which every session carries, not the child deny file
   alone.** The brief asks for a refusal of "a session's or a child's" writes. `account-deny.settings.json`
   (`ACCOUNT_DENY_RULES`) is passed to every spawn, top-level and child alike, and the hook's account arm runs on every
   session. So one change covers both. It means **`shared/api.ts` changes**: three path patterns join
   `ACCOUNT_WRITE_DIRS` (`~/.cc-sessions/kit/**`, `~/.cc-sessions/*.kit`, `~/.cc-sessions/*.kitpin`), written on the
   array's existing line, so the file's code-line count does not move. The brief says to mail before any change there;
   this is that mail.
   - Alternative (b): a `KIT_WRITE_PATHS` constant in `shared/kit.ts`, spread into `ACCOUNT_DENY_RULES`. That adds an
     import and a spread to `shared/api.ts` (about two code lines over a file at its cap), and the guard's one list
     is split across two files.
   - Not chosen: the child deny file alone. A top-level session could then still write a pin.
2. **A live first launch that refuses still writes its pin.** The pin records the word (`record=package-absent:<n>`
   and so on), and every later spawn of that pin refuses with the same word. K8 fixes a session's kit at its first
   launch. A reviewer whose kit cannot launch is ended by its run's abandon and dispatched again, and the new session is
   minted with the kit the layers decide then.
   - Alternative (b): write no pin on a refusal, so a respawn retries the first launch and could pass once bytes arrive.
     Not chosen: nothing delivers bytes in this wave, and a session that retries silently hides the refusal.
3. **What a pin or route that cannot be read means for a session whose mode cannot be read.**
   - A pin whose mode reads `live` and does not hold (its entries no longer hash to its digest, or a standing route
     differs from it) refuses `kit-pin-mismatch`. A missing route file is no mismatch: the pin decides (K13).
   - A pin line that cannot be parsed refuses `kit-pin-unreadable`, **unless** the route's `kit` reads as a valid
     `shadow` value. The route is the second witness, so a torn shadow pin still launches as on `main`.
   - A route `kit` that cannot be parsed at a first launch refuses `route-kit-malformed`, unless its text begins
     `v1:shadow:`, which keeps PR A's journal-and-launch.
   - Why: the brief says unmeasured is never empty. A shadow pin never changed a launch, so a hand-torn shadow pin
     must not start refusing spawns either. That is the "byte-equal to main while in shadow" rule.
4. **What the Live confirm says.** It is one table, read by both the server and the card (below). The kit row's lines
   are written once in `LANE_ARM_TEXT`:
   - "Kit for reviewers stops recording in shadow and acts from its next event."
   - "Its shadow record is ~/.cc-sessions/swap.log on the fleet box; read it first if you have not."
   - A new kit-only line: "A reviewer whose kit names a package that is not on the fleet box will not start. Only the
     ccrc package is there today, so trim the reviewer layer to ccrc first."
   - "Shadow sets it back at any time."
   - The row's `liveNote`, as PR A wrote it, already says that running reviewers keep their launch.
   - The count of reviewer-layer packages beyond `ccrc` is not computed on the card. That would make the lane-arm route
     read Kit's store. The coordinator raises the trim as an item when this lands, as the ledger says.
5. **If a brief's "Run the ccrc-reviewer skill" does not reach `ccrc:ccrc-reviewer`** (Task 1, M4): the dispatch
   prefixes a reviewer minted with a **live** kit with `REVIEWER_KIT_KICKOFF_PREFIX`, which names
   `ccrc:ccrc-reviewer`. It does that only when it mints `live`. Every other brief keeps `REVIEWER_KICKOFF_PREFIX`,
   byte for byte. If M4 reads that the bare name resolves, none of this is built, and Task 6 drops its step.
6. **No coord.db migration.** The row was seeded by migration 144. Lifting its gate is a code change in
   `shared/lane-arm.ts`.

## Global Constraints

- **R7.** No home is written, by any path, test or fixture. ccd reads a lane's `settings.json` and never writes it.
  Every ccd test runs in a fixture HOME (`makeCcdHarness`), and every rig run in the rig's own fixture.
- **Nothing launches a live session**, and no session, test or script sets `kit-launch` live on the box. Live is the
  operator's act, from the console.
- **The row lands in shadow.** With it in shadow, every launch is byte-equal to `main`'s. PR A's argv-equality cases
  in `server/test/ccd-kit-pin.test.ts` stay as they are and stay green.
- **ccd stays the only component that names Claude Code's flags.** The server, the route and the pin name packages.
- **No new ccd verb.** The live arm runs in the spawn ccd already runs. The cap word is a line in `cmd_caps`.
- **No `--strict-mcp-config`** on a kit launch (wave 4's M2: it drops a `--plugin-dir` package's own server).
- **The pin decides the launch.** A relaunch (a swap, a resume, a rescue, a supervisor restart) reads the pin and the
  fleet box's own package directories. It never reads the server, the store or the agent.
- **Never journal a value from the lane env**: key names and counts only.
- **Every word the console shows goes through `shared/lane-arm.ts` or `pwa/src/kit/kitWords.ts`.**
- **Public repo hygiene:** fixtures use `lane-a`, `project-a` and `pkg-a`. No real account, host or path.
- `shared/api.ts` changes only as open choice 1 says. `ccd/ccd` growth past the per-PR limit takes a measured waiver
  under a number from the programme's issued block (the brief names it), defined in Deviations found in the commit that
  first names it.

## Review Focus

1. **A server rolled ahead of its fleet box.** The row reads live, but the fleet box's ccd is PR A's. It would pin
   `mode=live` and compose nothing. The mint must read `kit-live-v1` first (Task 5).
2. **A relaunch after the `ccrc` package moves on.** `ccrc update` installs a new version and moves `current`. A pinned
   session relaunches on the version its pin names (`kit/ccrc/<pinned>`), never on `current`, and refuses
   `ccrc-package-absent` if that directory is gone (Task 3).
3. **A swap to a lane whose env cannot be read, or whose env cannot be quoted.** The swap's respawn refuses with
   `lane-env-unreadable` or `kit-settings-unmergeable`. It never launches without the lane env, because that would send
   the session to the wrong endpoint (Task 3).
4. **The home's own instruction file and the bypass prompt under Route B.** K3 keeps "the person's own instructions
   file" with the home. Whether `--setting-sources project,local` still loads the config directory's `CLAUDE.md`, and
   whether the permission-bypass launch shows a first-run dialog with the user source off, are measured, not assumed
   (Task 1, M5 and M6). A reading that is not what this plan needs is a stop.
5. **A deny pattern that also catches a swap or a read.** `ccd swap-self`, `ccd swap`, and reading
   `~/.cc-sessions/swap.log` and `<id>.kitpin` must stay open. `must-allow.json` gains those cases (Task 4).

---

### Task 1: The owed measurements, M4 to M6, in the launch rig

**Files:**
- Create: `server/test/delegation-rig/scenarios-overlord/kit-w2-skill-name.json`
- Modify: `server/test/delegation-rig/rig.sh`: a scenario key `kitCcrc: true` runs the install spine's real
  `_inst_kit_ccrc` with `HOME=<rig home>` at setup and replaces `@RIG_KIT_CCRC@` with the version directory it made.
  The README and the `check-scenario` key list say so.
- Modify: `server/test/delegation-rig-w0.test.ts` (`KIT_SCENARIOS` gains the file; the guard rows hold the key).
- Results: section 1 of `docs/superpowers/programs/kit/w2-live-arm-pr-b.md`.

**What it measures**, on the two builds the fleet's live sessions run most, counted as wave 4 counted them:
- **M4:** the mock's main thread calls the Skill tool with `ccrc-reviewer`, then, in a fresh relaunch, with
  `ccrc:ccrc-reviewer`. The next request's tool result shows whether the skill's text arrived.
- **M5:** the fixture config directory holds a `CLAUDE.md` with a canary line. Under `--setting-sources project,local`,
  is it in the request's system text?
- **M6:** does a permission-bypass launch with the user source off reach a ready prompt with no dialog?

- [ ] **Step 1:** Write the guard rows first (the scenario differs from `kit-w2-settings-carry` by its launch and
  script alone, `kitCcrc` is accepted, and an unknown key is refused). Run
  `ccrc test -- ./node_modules/.bin/vitest run test/delegation-rig-w0.test.ts` from `server/`. Expected: FAIL.
- [ ] **Step 2:** Add the `kitCcrc` arm and the scenario. Run the guard again. Expected: PASS.
- [ ] **Step 3:** Run the scenario once per build:
  `ccrc test -- bash server/test/delegation-rig/rig.sh run <build> kit-w2-skill-name <out-dir in the session temp root>`.
  Then run `rig.sh reap` and the README's leftover check.
- [ ] **Step 4: Stop rule.** M5 reading "off" (the home's instructions are dropped) or M6 reading "dialog" goes to the
  coordinator as a stop before Task 3, and no home is edited. M4 decides open choice 5. Whatever the table reads, mail
  it to the coordinator when this task ends, and go on to Task 2 while they read it, unless it is a stop.
- [ ] **Step 5:** Write the results table (canary × form × build) into the note, and commit.

### Task 2: ccd's `kit` value check is `parseKitRoute`'s grammar

**Files:**
- Modify: `ccd/ccd`, `_route_valid`'s `kit)` arm: it also requires the entries sorted by name with no name twice, and
  `ccrc=builtin` among them. It calls one helper, `_kit_entries_ok`, which the pin step reuses.
- Create: `server/test/kit-route-grammar-parity.test.ts`.

**Interfaces:** `_kit_entries_ok <list>` returns rc 0 iff the list is sorted by name (byte order, as `parseKitRoute`
compares), unique by name, and holds `ccrc=builtin`.

- [ ] **Step 1:** Write the failing test. One table of at least 24 values goes through both `parseKitRoute` (null or
  not) and ccd (`HOME=<fixture> ccd ws-add … --route kit=<v>`, refused or not, before any side effect). Assert the two
  verdicts are equal for every row. The rows cover: unsorted entries, a duplicated name, no `ccrc=builtin`, 1024 and
  1025 bytes, each byte class edge, a wrong version tag, an unknown mode, a role outside `FLEET_ROLES`, a 63-hex
  digest, and an empty entry list.
- [ ] **Step 2:** Run it. Expected: FAIL on the unsorted, duplicated and no-`ccrc` rows (ccd accepts them today).
- [ ] **Step 3:** Implement. Where the role check differs (ccd checks `[a-z]{1,16}`, the parser checks `FLEET_ROLES`),
  ccd reads `launch-profiles.json`'s keys, which `launch-profiles-file.test.ts` already holds equal to `FLEET_ROLES`.
- [ ] **Step 4:** Run it with `ccd-kit-route.test.ts` and `ccd-route-verb.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 3: ccd's live arm

**Files:**
- Modify: `ccd/ccd`:
  - `_kit_spawn_compose id wrapper launchflags` now sets `KIT_SPAWN_FLAGS` and returns rc 1 to refuse;
  - `_spawn_start` calls it with the flags and dies on rc 1, like the profile step;
  - `cmd_caps` gains `kit-live-v1`;
  - the block comment is rewritten for both arms;
  - a contexts row is added for any new function (C12).
- Test: `server/test/ccd-kit-live.test.ts` (new; `makeCcdHarness`, lanes `lane-a` and `lane-b` whose `settings.json`
  hold `env` blocks, a store package `pkg-a` under the fixture's `~/.ccrc/kit/pkg-a/1.0.0`).

**Interfaces:**
- Consumes `.kit` and `.kitpin` (PR A), `kit/ccrc/<v>/` with its `ccrc-launch-settings.json` (PR A's
  `_inst_kit_ccrc`), `_spawn_settings_last`, and `_kit_entries_ok` (Task 2).
- Produces:
  - the live composition, appended after the profile's flags, the advisor's after it:
    `--setting-sources project,local --plugin-dir <kit/ccrc/<pinned v>> [--plugin-dir <~/.ccrc/kit/<n>/<v>>…]`, and
    `--settings` holding the earlier settings with the package's `hooks` and `statusLine` and
    `{env: <the lane's env, by value>}` merged last;
  - swap.log lines `kit-live <id>: <n> packages (<digest12>); settings: env <k> keys, statusLine, hooks <e> events`
    and `kit-live-refused <id>: <word>[: <detail>]`;
  - the refusal words, added to `KIT_LAUNCH_WORDS` in `shared/kit.ts`: `kit-pin-unreadable`,
    `kit-settings-unmergeable` and `kit-flags-conflict` (a profile's flags already carry `--setting-sources` or
    `--plugin-dir`).

**Rules:**
- A pin whose mode is `shadow` behaves as in PR A, byte for byte.
- At a live first launch, every check runs **before** the pin is written and before the pane. The checks are the route
  grammar, the `ccrc` package version, each package directory, the lane env, the merge and the flags conflict. The pin
  is written either way (open choice 2).
- At every live spawn, the pin is read alone. The entries must hash to the digest. A standing route must equal the
  pin. `kit/ccrc/<the pin's ccrc>` and every package directory must stand, and the lane env is read again from the
  **current** wrapper's config directory, because a swap moves the lane.
- The lane env is read once with jq: an object of string values, else `lane-env-unreadable`. An absent
  `settings.json` is a lane with no env.
- A swap re-reads the lane env from the new lane's config directory, as a read only. **ccd never writes a home's
  `settings.json`** (R7), on any arm.
- A torn pin with no route file refuses `kit-pin-unreadable`. That case is in the tests and in the note's known limits.

- [ ] **Step 1:** Write the failing tests.
  - A live first launch composes exactly the flags above. Compare the `--settings` JSON parsed, not as text: it holds
    the fleet pins, the account and child deny rules, the package's 14 hook events and `statusLine`, and the lane's env
    by value.
  - The home's hook is registered once (the user source is off, so only `--settings` names it).
  - A second spawn with `.kit` removed and the agent unreachable composes the same flags.
  - A swap to `lane-b` composes `lane-b`'s env and the same packages.
  - With a newer `kit/ccrc/current`, the relaunch still names the pinned version.
  - With the pinned `ccrc` directory removed, the spawn refuses `ccrc-package-absent` and starts no pane.
  - Each refusal word starts no pane and journals one `kit-live-refused` line: `package-absent:pkg-b`, the lane's
    `settings.json` not JSON, an env value holding `'`, an edited pin entry, a torn pin with a live route, a malformed
    route reading `v1:live:`, and a profile's flags already carrying `--setting-sources`.
  - A torn pin under a `v1:shadow:` route launches, and its argv equals PR A's.
  - A canary key `sk-canary-0000` in the lane env reaches the `--settings` value, never swap.log or the pin.
  - The fixture's account homes hash the same before and after.
  - `ccd caps` prints `kit-live-v1`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. One jq call reads the package's settings file and the lane env and builds the fragment.
  The merge is `_spawn_settings_last`, so a quote in a value is refused there (`kit-settings-unmergeable`).
- [ ] **Step 4:** Run them, then `ccd-kit-pin.test.ts` (PR A's shadow cases, unchanged), the spawn argv suites
  (`ccd-launch-profile*.test.ts`, `ccd-spawn-*.test.ts`), `ccd-contexts`, and the growth check. Expected: PASS. A
  growth past the limit takes the waiver (Global Constraints). Shellcheck the changed functions on their own.
- [ ] **Step 5:** Commit.

### Task 4: The pin write refusal (one deny-file change)

**Files:**
- Modify: `shared/api.ts#ACCOUNT_WRITE_DIRS` (open choice 1, with its doc comment's count, "four", made "seven" and
  the Kit entries named), `ccd/install-session-hooks.sh` (the installer's copy),
  and `ccd/session-hook.sh` (the account arm's write patterns `ARF` and `APRF` gain the three paths).
- Test: `server/test/account-deny.test.ts` (the installer's copy stays equal by iteration),
  `server/test/session-hook-account-deny.test.ts` (new cases), and
  `server/test/fixtures/account-deny/must-allow.json` (new rows).

- [ ] **Step 1:** Write the failing cases. For a top-level session and for a child, each of these is refused:
  - `Edit` and `Write` of `~/.cc-sessions/kit/ccrc/x`, `~/.cc-sessions/s-1.kit` and `~/.cc-sessions/s-1.kitpin`;
  - Bash `echo x > ~/.cc-sessions/s-1.kitpin`, `cp a ~/.cc-sessions/kit/ccrc/b`, and `sed -i … ~/.cc-sessions/s-1.kit`.

  These stay allowed: `cat ~/.cc-sessions/s-1.kitpin`, `Read` of the package, `ccd swap-self`, `ccd swap s-1 lane-b`,
  and `tail ~/.cc-sessions/swap.log`. So does a write under a fixture HOME's `.cc-sessions/kit/` inside the session
  temp root, which this PR's tests and every later Kit wave's make. `must-allow.json` gains that row, measured through
  the hook, not by reading the pattern.
- [ ] **Step 2:** Run them. Expected: FAIL on every refusal row.
- [ ] **Step 3:** Implement. Then delete the new `ACCOUNT_WRITE_DIRS` entries and re-run, which must go RED. Restore
  the entries and re-run, which must be GREEN. Record that measurement in the note.
- [ ] **Step 4:** Run every `session-hook*` suite, `account-deny`, `typecheck-tests` and the single-definition
  guards. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 5: The mint reads the fleet's cap, the gate lifts, and the Live confirm names the record

**Files:**
- Modify:
  - `server/src/ccdargv.ts`: add `KIT_LIVE_CAP = 'kit-live-v1'`.
  - `server/src/kit/kitRoute.ts`: `KitRouteInputs` gains `liveArm: boolean`, and the mode is `live` iff
    `lane.live && i.liveArm`.
  - `server/src/kit/kitDispatch.ts`: passes `liveArm`. Its caller in `dispatch.ts` reads the cap with `capSupported`.
  - `shared/lane-arm.ts`:
    - the `kit-launch` row's `gate` becomes `null`;
    - a new `LANE_ARM_SHADOW_LOGS: Readonly<Record<LaneArmLane, string | null>>` is the one table;
    - `confirmLines` takes the lane and adds the kit row's line (open choice 4).
  - `server/src/coord/laneArm.ts#laneArmShadowLog` reads `LANE_ARM_SHADOW_LOGS`.
  - `pwa/src/fleet/ShadowLanesSection.tsx` drops its own `SHADOW_LOG` and reads the same table.
- Test: `server/test/kit-route.test.ts`, `server/test/coord-dispatch-kit.test.ts`, the lane-arm suites
  (`lane-arm-route.test.ts`, `lane-arm-parity.test.ts`) and the card's tests (`pwa/test/shadow-lanes-section.test.tsx`).

- [ ] **Step 1:** Write the failing tests.
  - The mint is `live` with the row live and the cap standing.
  - It is `shadow` with the row live and the cap absent.
  - It is `shadow` with the row in shadow.
  - `POST` Live on `kit-launch` is no longer refused `lane-gated`: it answers `confirm-required`.
  - The confirm's `facts.shadowLog` reads `~/.cc-sessions/swap.log` for `kit-launch`, and for every lane equals
    `LANE_ARM_SHADOW_LOGS[lane]`.
  - The card draws the kit line.
  - A single-definition scan finds no second shadow-log table.
- [ ] **Step 2:** Run them. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run them, with the box-token census,
  whitelist-subset and single-definition guards. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 6: The drift row carries the package state and a live pin; the kickoff, if M4 needs it

**Files:**
- Modify:
  - `shared/kit.ts`: `DriftRow` gains `ccrcPackage: 'read' | 'absent' | 'unreadable' | 'unmeasured'` (additive;
    `unmeasured` covers an older ccd that sent none).
  - `server/src/kit/driftOf.ts`: takes the census's `ccrcPackage` and the session's `KitPinView`.
  - `server/src/kit/routes.ts`: passes both.
  - `pwa/src/kit/kitWords.ts` and `KitScreen.tsx`: one line for a package that is not read.
  - `server/src/coord/dispatch.ts`: only if M4 read that the bare name fails (open choice 5).
- Test: `server/test/kit-drift.test.ts`, `pwa/test/kit-words.test.ts`, `pwa/browser/kit-screen.browser.test.ts`, and
  `coord-dispatch-kit.test.ts` when open choice 5 is built.

**Rules:**
- With the package not `read`, ccrc's own skills cannot be told apart, so `homeOnly.skills` is empty and the row says
  why (`ccrcPackage`). It never lists every ccrc skill as home-only.
- A session whose pin is `live` and holds loads nothing from its home: `userSourceLoads` is false, and `loadsNow` and
  `homeOnly` are empty.

- [ ] **Step 1:** Write the failing tests.
  - A census with `ccrcPackage: {state:'absent'}` gives a row whose `homeOnly.skills` is `[]` and whose
    `ccrcPackage` is `absent`.
  - The same holds for `unreadable`, and for no field at all (`unmeasured`).
  - A live pin that holds gives `userSourceLoads: false` and empty `homeOnly`.
  - Each word maps to one line in `kitWords.ts`.
  - The browser file draws the warned row at 390x844 and 1440x900 with no sideways scroll.
- [ ] **Step 2:** Run them. Expected: FAIL. **Step 3:** Implement. **Step 4:** Run them, the pwa suite and the
  browser file, through `ccrc test`. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 7: The end-to-end rig scenario runs ccd's own composed argv

**Files:**
- Create: `server/test/delegation-rig/scenarios-overlord/kit-w2-live-arm.json`. Its `launch.args` are ccd's live
  composition for a fixture reviewer, with paths written as rig placeholders. It sets `kitCcrc: true` and adds a store
  package `pkg-a` carrying one skill, one agent, one hook and one tool server. It keeps wave 4's home canaries.
- Create: `server/test/kit-live-argv-scenario.test.ts`. It runs ccd's spawn in a `makeCcdHarness` home, with tmux
  stubbed as the spawn suites do, takes the claude argv, maps the fixture paths to the placeholders, and asserts the
  result equals the scenario's `launch.args`. So the scenario is ccd's argv, held by a test, not a copy.

- [ ] **Step 1:** Write the equality test. Run it. Expected: FAIL (no scenario yet).
- [ ] **Step 2:** Write the scenario from ccd's output. Run the test. Expected: PASS.
- [ ] **Step 3:** Run it once per build in the rig, as in Task 1, then reap. Expected readings:
  - on: `ccrc:ccrc-reviewer` listed, `pkg-a`'s skill, agent, hook and server, the `--settings` lane env by value, the
    status line and ccrc's hook;
  - off: every `USER-*` and home-plugin canary;
  - M5 and M6 as Task 1 read them.

  A reading that differs is a stop to the coordinator, never a home edit.
- [ ] **Step 4:** Write the table into the note's section 1 and commit.

### Task 8: Guards, the note, and the push

- [ ] **Step 1:** Run every guard the scope enters: `ccd-contexts`, the box-token census and the single-definition
  guards, `growth-check`, `anchors`, every `session-hook*` suite, and `deviation-refs` (after `git fetch origin main`).
  Then the server, agent and pwa suites in full, once, through `ccrc test`. That run's result is the wave-done's
  `suite:` line.
- [ ] **Step 2:** Write the task note `docs/superpowers/programs/kit/w2-live-arm-pr-b.md`. It holds:
  - the measurements;
  - what landed;
  - the departures;
  - the deny measurement (red without the rule);
  - what the operator sees on the Live confirm;
  - what the operator and the coordinator see when a live reviewer refuses: its `kit-live-refused` word in swap.log,
    and a dispatch that never comes back, so the abandon and re-dispatch is a known act;
  - known limits: a running child's deny rules take effect at its next spawn; package bytes beyond `ccrc`; old
    `ccrc` versions are never collected; a torn pin with no route file refuses `kit-pin-unreadable`;
  - "What wave 6 owes": what the spec's W3 needs from this wave, and nothing from wave 6's own scope.

  Commit it.
- [ ] **Step 3:** `git fetch origin`, then `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`.
  On exit 1, mail the coordinator and do not absorb. On exit 0, push once, open the draft PR, wait for the fast run on
  the exact tip, and send the wave-done.

## Deviations found

A number from the programme's issued block is defined here only for a departure this plan does not foresee, or for the
`ccd/ccd` growth waiver, in the commit that first names it.

- **D-9196** — `ccd/ccd` grows by 118 net code lines (100 at the first wave-done; 106 after fix round 1's missing-pin
  refusal and shadow checks; 117 after fix round 2's one pin grammar; 118 after fix round 3's shadow-pin vocabulary
  rule) against the merge-base, past the per-PR limit of 40, and the growth
  waiver `server/test/growth-waivers/D-9196-ccd-ccd.json` allows it (Task 3). The lines are the kit's live arm
  (`_kit_live_compose`, `_kit_pin_read`, the live and refusal arms of `_kit_spawn_compose`), the read-only pre-check
  `_kit_launch_ok` that `cmd_swap`, `_swap_refuse`'s restart and `cmd_start` ask before a pane ends, the
  instructions-file rule, the settings file ccd owns for a live launch, the `kit-live-v1` cap word and the kit value check
  of Task 2. They stay in `ccd/ccd` because ccd is the one component that names Claude Code's flags and a lane's on-disk
  layout, and the arm runs inside `_spawn_start`.
- **D-9197** — Task 3 departs from this plan's text in two ways, both found during the build:
  - **The live launch's settings ride a file ccd owns, not the inline `--settings` value.** Merging the lane env by
    value into the inline JSON would put its values, which can hold an endpoint token, on the claude and tmux command
    lines, which any process on the box can read (`ps`, `/proc/<pid>/cmdline`); today those values live only in the
    home's `settings.json`. So a live launch writes the spawn's whole merged settings to `$REG/kit/run/<id>.settings.json`
    (directory 0700, file 0600, written to a temp file and moved into place), passes `--settings '<that path>'`, and
    `_reg_purge` removes it with the row. It sits under `~/.cc-sessions/kit/`, so Task 4's deny rule also refuses a
    session's write to its own live settings. One jq reads the lane's `settings.json` itself and merges last under
    `SETTINGS_UNION_JQ`, so no env value reaches any argv, jq's included; `_spawn_settings_last` is not used for that
    merge. A quote in a value is no longer a hazard, so `kit-settings-unmergeable` means only that the merge or the
    write failed. Shadow launches and launches with no kit write no file and are byte-equal to `main`'s.
  - **A move that ends a pane asks the kit first.** A swap ends the old pane before it respawns, so a refusal at the
    respawn would leave the session down. `_kit_launch_ok` runs the live spawn's checks for the target lane, read only
    (no pin, no settings file), where `_profile_launch_ok` is asked without `make`: `cmd_swap` refuses before any
    teardown, `_swap_refuse`'s restart stays down with the kit's word, and `cmd_start` refuses before it writes. The pin
    rules have one reader, `_kit_pin_read`, shared by the spawn and the check. `kit-flags-conflict` and a failed merge
    or write are still caught only at the spawn, since the check does not know the spawn's flags.
- **D-9198** — Task 6 departs from this plan's "loadsNow and homeOnly are empty" for a live pin (review 4464 F1, the
  coordinator's ruling in fix round 1). A live pin that composes reports `loadsNow` from the pin's own entries, less the
  builtin and `ccrc`, because that is what ccd launches with `--plugin-dir`, and `missing` and `extra` compare it with
  the current layer decision. So a role or project layer changed since the pin shows as drift. `userSourceLoads` stays
  false and `homeOnly` empty.
- **D-9199** — `ccd/session-hook.sh` grows by 76 net code lines against the merge-base, past the per-PR limit of 40
  (39 before fix round 1, 68 after it, 73 after fix round 2). Fix round 3 makes the find rule LINE-WIDE BY DESIGN, the
  coordinator's ruling, in all three find rows (the kit-word row, the registry-rooted row, and the find after a `cd` or
  `pushd` into the registry or the store): once a find on a line names a kit word or has a registry or store root (or
  runs after such a `cd`), and carries an action
  (`-exec`, `-execdir`, `-ok`, `-okdir`, `-delete`, `-fprint`, `-fprintf` or `-fls`), any writer in the rest of that
  line refuses, with no terminator parsing. It over-refuses a redirect, a later writing command or a second deleting
  find on the same line after such a find (the task note's section 9 names them); a kit find with no writer, a
  read-only `-exec`, an unrelated find with `-delete` and `-name kitchen` stay open. Fix round 2's five lines are review 4491's F1 `find` rule, F4's `wget -P` and
  `curl --output-dir` destinations and the xargs writer after a `cd`), and the growth waiver
  `server/test/growth-waivers/D-9199-session-hook.json` allows it. Fix round 1's 29 lines are review 4464's F4 and A3
  rows: the registry directory and the package store `~/.ccrc/kit` as a
  copy, move, sync, link, archive or `find` destination, the same after a `cd` into either, and a glob directly under
  `~/.ccrc` that can name `kit`. They stay in the hook because its account arm is the one place a session's Bash text is
  read before it runs.
- **D-9200** — the launch rig departs from Tasks 1 and 7 as written (review 4464 A4, recorded here as well as in the
  task note):
  - Task 1's scenarios carry their own guard rows rather than joining `KIT_SCENARIOS`, whose rows demand wave 4's
    canary set.
  - The rig gains a second scenario key, `repoUnderHome`, beside `kitCcrc`, so the workspace sits under the fixture HOME
    as on the fleet.
  - M7's two ancestor-memory scenarios are extra to the plan's three readings: the coordinator asked for M7 after M5
    read off.
  - The rig's `graphify` tree is a one-file stand-in, because its installer assembles from a package the rig does not
    have. M4 does not read it.
  - Fix round 1 (review 4464 A6) adds a third key, `kitLiveSettings`, and its placeholder `@RIG_KIT_SETTINGS@`: the
    rig cuts ccd's own composition functions out of `ccd/ccd` and runs them in the fixture home, so the end-to-end
    scenario launches with the settings file ccd writes in that run.
- **D-9201** — three changes the coordinator ruled in fix round 1, which this plan's text did not foresee (review 4491
  F3):
  - **The package store joins the write guard.** `ACCOUNT_WRITE_DIRS` gains `~/.ccrc/kit/**` beyond open choice 1's
    three Kit paths, on the array's existing line, so `shared/api.ts` still gains no code line (review 4464 A3).
  - **A shadow pin's record and log carry the live arm's would-be refusal word.** Task 3's rule "a pin whose mode is
    `shadow` behaves as in PR A, byte for byte" now holds for the argv only. For the same inputs PR A recorded `ok`
    and journalled `kit-shadow`; now the pin records `home-instructions-dropped`, `kit-flags-conflict` or
    `lane-env-unreadable` and the log says `kit-shadow-refused` (review 4464 A2). A shadow launch still never refuses:
    its spawn and every move go through as on `main`, even when the launch profiles file cannot be read (review 4511
    F2, fix round 3).
  - **Two new launch words.** `kit-pin-missing` refuses a started session whose route is not a shadow route and whose
    pin is gone; such a session launched as in PR A before (review 4464 F3). `kit-vocab-unavailable` replaces
    `kit-pin-unreadable` and `route-kit-malformed` where the launch profiles file cannot be read (review 4464 A5).

