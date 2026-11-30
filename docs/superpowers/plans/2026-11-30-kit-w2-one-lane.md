# Kit W2: the `ccrc` package, the per-session pin, and one lane behind a switch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ccrc's own skills and hooks become one package, the `ccrc` package. A reviewer session dispatched while the
new Shadow lanes row `kit-launch` stands is minted with the kit its role and project layers decide. At its first launch,
ccd pins that kit on the fleet box and records, in shadow, what the launch would carry. The server re-measures the pin,
and the console's Kit place shows it. No launch changes in this PR.

**Architecture:** The kit is decided on the server by the L1 decider W1 built (`decideKit`), at the one moment a
session is minted (the review dispatch). It reaches ccd as one mint-only route field, `kit`, which carries the role,
the mode, the digest and `name=version` entries. ccd (`_kit_spawn_compose`, after the launch profile's step) writes the
pin `$REG/<id>.kitpin` at the session's first launch and reuses it on every later spawn without asking the server. In
this PR the pin's mode is always `shadow`: ccd works out the composition and journals it, and applies none of it. The
Shadow lanes row stays gated until PR B builds the live arm. The `ccrc` package is defined once in
`ccd/lib/kit-ccrc.json`. The install spine assembles it, one immutable directory per content version, and the census
reads ccrc's own skills from it, `graphify` included.

**Tech Stack:** TypeScript (shared, server, pwa), `node:sqlite` through `CoordStore`, bash and jq (ccd, ccrc), React
(pwa), vitest, the pwa browser suite, the launch rig (`server/test/delegation-rig`).

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md`. §3 K7, K8, K11, K12 and K13, §4, §7, §8 wave 2 and §9 bind
this wave. The ledger is `docs/superpowers/programs/kit.md`: its Carried constraints and its Next-wave brief, read at
`origin/ledger/kit-3` until that lands. W0's results are in `docs/superpowers/programs/kit/w0-launch-measurements.md`.
W1's are in `docs/superpowers/plans/2026-11-29-kit-w1-store.md` and the task notes `w1-store-pr-a.md` and
`w1-store-pr-b.md`.

## Split: two pull requests

**This run builds PR A** (Tasks 1 to 9). It covers the measurements, the `ccrc` package, the route field and the
review dispatch that mints it, the pin and the shadow record, the Shadow lanes row (gated), the server's re-measure, and
the console's pin line. Every launch stays as it is.

**PR B** is a new run, or this workspace, as the coordinator rules. It builds the live arm:
- ccd applies the composition: Route B's `--setting-sources`, `--plugin-dir` per package, and the `ccrc` package's
  settings and the lane env merged into the one `--settings`;
- the dispatch mints `live`;
- the row's gate is lifted, and only once Task 1's measurements read as this plan needs them;
- an end-to-end rig scenario that runs ccd's own composed argv.

## Open choices (each needs the coordinator's yes)

1. **The carrier: the role layer and the decided kit ride the session's route, not `launch-profiles.json`.** This
   departs from the brief's rule 2 as written, so it is the first thing to rule.
   - A kit is the union of a role layer and a **project** layer. A per-role file cannot carry the project part, so a
     per-session carrier is needed whatever the file holds.
   - The route is the launch profile's existing per-session carrier: `profile` and `profiledigest` already ride it.
     Its machinery is the existing owner of "a field minted at create, checked before any side effect": one value per
     field, ccd's pre-write check, and the registry's one reader.
   - The store's layers are operator data in `coord.db`. Writing them into the fleet box's `launch-profiles.json`
     would need a new server-composed write verb, and the installer would become a second writer of that file.
   - So no role row gains a key, every profile digest stays byte-identical, and the kit pin does per session what the
     digest does per role: it fixes the kit at first launch (K8).
   - FleetRole and FLEET_ROLES stay the one role vocabulary: the route value names a FLEET_ROLES key, and ccd checks it
     against `launch-profiles.json`'s keys.
   - Alternative (b), the rule as written: a server-written per-role projection file on the fleet box that ccd merges
     into the row before hashing. It needs a new write verb (a stop), it still cannot carry the project layer, and it
     moves the Overlord's digest.
2. **The lane is the reviewer role, switched by a new Shadow lanes row `kit-launch`**, extending the existing table,
   route and card with one migration seed. It is not an account lane: K1 and K8 make a kit follow its session across
   swaps, so a per-account scope would change a session's kit at a swap. Why reviewers:
   - the server mints every reviewer (the review dispatch), so the kit rides the mint and no first launch races a lane
     pass;
   - a reviewer lives for one review, so a pin never outlives its run, and a bad kit costs one review run;
   - its work is reading.

   The row is not `launch-profile`'s: that row may already be live, and riding it would make the kit live with no act
   of the operator's.
3. **Package bytes: this wave places only the `ccrc` package on the fleet box.**
   - The install spine stages it at `~/.cc-sessions/kit/ccrc/<version>/`, as it stages every ccrc tree today.
   - A kit naming any other package records `package-absent:<name>` at first launch. Shadow records it; PR B's live
     arm refuses on it.
   - So going live needs one of two things first: the reviewer role layer trimmed to nothing (a kit of `ccrc` alone),
     or K14's capture delivery of package bytes, which is a later wave or a PR C.
   - Rejected: reading a package from a home's plugin cache. A hand-run Claude Code's plugin update deletes that cache
     under a pinned session (R7's case), and the bytes would not be ccrc's to keep.
4. **The `ccrc` package's hook and status line ride the one `--settings`**, not a plugin `hooks/hooks.json`. This is
   the Overlord's measured path (W0-15). Its one owner is `server/src/continuity/launchProfile.ts`, `surfaceHooks` and
   `LAUNCH_STATUSLINE_COMMAND`, and a test projects that fragment into `ccd/lib/kit-ccrc.json` and holds the two
   equal. ccrc's hook is never registered twice.
   - **The lane env is read by value** from the lane's own `settings.json` `env` block at every spawn, and `models-op`
     stays its one writer. Only key names are ever journalled.
   - **The setting sources are `project,local`.** That keeps a project's local settings, so Route B drops exactly
     `user`. W0 measured `project` alone, so Task 1 measures `project,local`.
5. **Back to Shadow narrows new sessions only.** A session pinned live keeps its kit until it ends (K8, the first
   anti-goal). Its emergency stop is its run's abandon, which ends the reviewer. This bites only after PR B.
6. **A coord.db migration is needed** for the row's seed. Its number is taken at build time, and I mail the coordinator
   before writing it.

## Global Constraints

- **R7.** No home is written, by any path, test or fixture. ccd reads a lane's `settings.json` and never writes it.
  The install spine writes only under `~/.cc-sessions/`. Every test runs in a fixture HOME (`makeCcdHarness`).
- **Nothing launches a live session.** The launch rig runs a Claude Code binary against its mock API in a private tmux
  server, with a fixture HOME, through `ccrc test --`.
- **No session, test or script sets `kit-launch` live.** Live is the operator's act from the console, and in this PR
  the row's gate refuses it anyway.
- **ccd stays the only component that names Claude Code's flags.** The server, the route value and the pin name
  packages, never flags.
- **No new ccd verb.** The route field rides `ws-add --route` (server-composed through `CcdArgv`, behind the cap word
  `kit-route-v1`), and the pin is written by the spawn ccd already runs.
- **Unmeasured is never empty** (spec §4). A kit that cannot be read is recorded with its own word, never as an empty
  kit or as the home's set.
- **Never journal a value from the lane env.** Key names and counts only, because the env holds endpoints and keys.
- **Every word the console shows goes through `pwa/src/kit/kitWords.ts`.**
- **Public repo hygiene** (CLAUDE.md): fixtures use `lane-a`, `project-a` and `pool-a`. No real account, host or path.

## Review Focus

1. **An older fleet ccd.** A `ws-add` carrying `kit=` on a ccd without `kit-route-v1` dies whole (`unknown routing
   field`), so reviewers stop being dispatched. Task 4 sends the field only behind the cap and pins both branches.
2. **A reviewer minted while the store cannot be read.** Shadow must not block the dispatch: it mints without `kit`
   and the server logs the refusal word. Task 4 pins it.
3. **A pin edited by hand, or a route `kit` changed after mint.** The pin is never re-derived. ccd checks, at every
   spawn, that the pin's entries hash to its digest and equal the route's entries. A mismatch is journalled as
   `kit-pin-mismatch`; shadow launches as today and PR B's live arm refuses. `ccd route --set kit=` is refused
   outright. Tasks 4 and 6 pin it.
4. **A lane env with secrets.** The shadow record names env keys only. A test plants `ANTHROPIC_API_KEY=sk-canary…` in
   the fixture lane's settings and asserts that `swap.log` and the pin never hold the value (Task 6).
5. **A swap, resume, rescue or supervisor restart while the server is down.** The spawn reuses the local pin and reads
   no server state. Task 6 runs the second spawn with the route's `kit` file removed and the agent unreachable, and
   asserts the pin is unchanged and still read.

---

### Task 1: The three owed measurements, plus the plugin skill name, in the launch rig

**Files:**
- Create: `server/test/delegation-rig/scenarios-overlord/kit-w2-plugin-mcp-baseline.json`,
  `kit-w2-plugin-mcp-route-b.json`, `kit-w2-plugin-dir-strict.json` and `kit-w2-settings-carry.json`
- Modify: `server/test/delegation-rig/stubs/` (the probe hook also records a sha256 of the one canary variable's value,
  never the value itself), `server/test/delegation-rig-w0.test.ts` (`KIT_SCENARIOS` gains the four), and `rig.sh` only
  if a flag is not yet on `RIG_LAUNCH_FLAGS`, with a guard row
- Results: section 1 of `docs/superpowers/programs/kit/w2-one-lane-pr-a.md`

**Interfaces:** Produces the go or stop for PR B and the strict-mode choice (M2) that Task 6's would-be composition
records.

- [ ] **Step 1: Make a plugin's own tool server load at all (M1's precondition).** W0 never saw one. Start from W0's
  lead in the builds' text: the switches that skip plugin servers, the allowed and denied lists, and the organisation
  lock that blocks all of them when its policy cannot be read. Also check whether the build defers MCP tools to a
  search list, so a request names them somewhere other than its tools. `kit-w2-plugin-mcp-baseline` must read
  `PLUGIN-MCP` loaded on both builds. **Stop rule:** if no setup loads it, mail the coordinator. Nothing is edited in
  any home and nothing is inferred.
- [ ] **Step 2: M1.** `kit-w2-plugin-mcp-route-b` uses the same setup plus `--setting-sources project,local`. It must
  read `PLUGIN-MCP` off and every `USER-*` off.
- [ ] **Step 3: M2.** `kit-w2-plugin-dir-strict` uses `--plugin-dir <kit-pkg>` and `--strict-mcp-config` with no
  `--mcp-config`. `KIT-MCP` must read loaded **under its plugin's prefix**. If it reads off, the live arm drops strict
  mode, the composition records that, and the coordinator is told.
- [ ] **Step 4: M3 and M4.** `kit-w2-settings-carry` launches with `--setting-sources project,local`, a `--plugin-dir`
  package holding one skill, and one `--settings` whose fragment carries:
  - `env.CCRC_KIT_W0_LANE_ENV=<canary value>`;
  - ccrc's `statusLine`;
  - the `surfaceHooks` hook set, run through the rig's capture arm in place of the session hook.

  Read `LANE-ENV` **by value** (the recorded sha256 equals the canary's), and `STATUS` and `CCRC-HOOK` loaded. Record
  M4, the name the plugin's skill is listed under (for example `<plugin>:<skill>`), from the requests.
- [ ] **Step 5: Guard rows.** In `delegation-rig-w0.test.ts`, the four files differ by their `launch` alone, no
  scenario lands on the fixture config's settings file, and the value probe records a hash, never the value. Run:
  `ccrc test -- ./node_modules/.bin/vitest run test/delegation-rig-w0.test.ts` (from `server/`). Expected: PASS.
- [ ] **Step 6: Run each scenario once per build** on the two builds the fleet's live sessions run most, counted as W0
  counted them: `ccrc test -- bash server/test/delegation-rig/rig.sh run <build> <scenario> <out-dir outside the
  tree>`. Then the leftover check (`rig.sh reap` and the README's `ls`).
- [ ] **Step 7: Write the results table** (canary × scenario × build) into section 1 of the task note, and commit the
  scenarios, the stub, the guard rows and the note.

### Task 2: The `ccrc` package: one definition, staged by the install spine, read by the census

**Files:**
- Create: `ccd/lib/kit-ccrc.json`, the package's one definition:
  `{"v":1,"name":"ccrc","skills":{"ccrc-coordinator":"coordinator-skill","ccrc-worker":"worker-skill","ccrc-reviewer":"reviewer-skill","ccrc-history":"history-skill","ccrc-linear":"linear-skill","graphify":"graphify-skill"},"settings":{"hooks":…,"statusLine":…}}`.
  It names every skill ccrc installs into a home, as `<home skill name>: <staged tree under ~/.cc-sessions>`; it does
  not name `ccrc-overlord`, which is in no home.
- Modify:
  - `ccd/ccrc`: a new `_inst_kit_ccrc`, called after `_inst_skills` and `_inst_graphify_skill`. `_inst_skills` takes
    its tree list from the definition (graphify aside). `_inst_graphify_skill` also stages its assembled tree at
    `~/.cc-sessions/graphify-skill`.
  - `ccd/ccrc-doctor-checks#_check_skills`: takes its list from the definition.
  - `ccd/ccd#_kit_ccrc_skills`: reads the installed package, replacing the staged-tree rule.
  - `server/src/kit/homeCensus.ts`, `shared/kit.ts`: `CensusLine` gains `ccrcPackage`.
  - `deploy/deploy.sh`: its agent arm stages the package the same way.
- Test:
  - `server/test/kit-ccrc-package.test.ts` (new): the definition, the projection equality, the assembly;
  - `server/test/ccd-kit-homes.test.ts`: graphify read as ccrc's own, `ccrc-overlord` not;
  - the existing install and doctor skills suites, as characterization.

**Claims:** run 4390 holds `ccd/ccrc` and `ccd/ccrc-doctor-checks`. Before the edit, send it a peer packet (a unified
diff of these hunks against the named base), per `ccrc-coordinator`'s peer protocol.

**Interfaces:**
- Produces:
  - the package directory `~/.cc-sessions/kit/ccrc/<version>/`, holding `.claude-plugin/plugin.json` with
    `{"name":"ccrc","version":"<version>"}` and `skills/<name>/…`;
  - the one-line file `~/.cc-sessions/kit/ccrc/current`, naming `<version>`, which the installer writes atomically and
    nothing else writes;
  - `CensusLine.ccrcPackage: { state: 'read'; version: string; skills: string[] } | { state: 'absent' } | { state: 'unreadable' }`,
    optional on the wire (an older ccd sends none).
- `<version>` is the first 12 hex of the sha256 over the package tree's sorted `path\0sha256` lines, so the same
  content is the same version and a directory, once written, is never rewritten.

- [ ] **Step 1: Characterization first.** Pin, green on `main`, the skills the install spine converges into a fixture
  home and the doctor's skills verdicts.
- [ ] **Step 2: Write the failing tests.**
  - `kit-ccrc.json` names exactly the skills `_inst_skills` and `_inst_graphify_skill` install.
  - Its `settings` equals `{hooks: surfaceHooks(), statusLine: {type:'command', command: LAUNCH_STATUSLINE_COMMAND}}`,
    printed by the test on a mismatch, as `launch-profiles-file.test.ts` does.
  - An install in a fixture HOME makes `kit/ccrc/<v>/skills/{ccrc-coordinator,…,graphify}`, and `current` reads `<v>`.
  - A second install of the same tree changes nothing (same `<v>`, the directory's mtime unchanged).
  - No path under the fixture's account homes differs from before the package step.
  - The census lists `graphify` in `ccrcSkills` and leaves a home's `ccrc-overlord` out of it.
- [ ] **Step 3: Run them and see them fail.**
- [ ] **Step 4: Implement.**
  - `_inst_kit_ccrc`: assemble in a temp directory beside the target, hash it, `mv` it to `<v>` unless `<v>` stands,
    then write `current`.
  - The loops read the definition with `jq -r '.skills[]'`.
  - The census reads `current` and the package's `skills/` names: absent → `absent`, any read failure →
    `unreadable`, never empty.
- [ ] **Step 5: Run them and see them pass.** Also run the characterization suites, `ccd-contexts` (a contexts row for
  `_inst_kit_ccrc` in `ccd/contexts.tsv`, context C12) and the single-definition guards. Then shellcheck `ccd/ccrc`'s
  changed functions on their own.
- [ ] **Step 6: Commit.**

### Task 3: The route value and the pin, as vocabulary and deciders

**Files:**
- Modify: `shared/kit.ts`
- Create: `server/src/kit/kitRoute.ts` (L1)
- Test: `server/test/kit-route.test.ts`

**Interfaces:**
- Produces in `shared/kit.ts`:
  - `KIT_ROUTE_MODES = ['shadow','live']`;
  - `KitRouteValue { mode; role: FleetRole; digest: string; entries: KitEntry[] }`;
  - `encodeKitRoute(v): string` and `parseKitRoute(s): KitRouteValue | null`. The grammar is
    `v1:<mode>:<role>:<digest64>:<name>=<version>,…`, entries sorted by name and always holding `ccrc=builtin`, at most
    `KIT_ROUTE_MAX_BYTES = 1024`; a name is `[a-z0-9._@-]{1,96}` and a version `[A-Za-z0-9._+-]{1,64}`. (As built: `:`
    separates the header fields, since a version holds `.`; the encoder and both readers live in `kitRoute.ts`, because
    `shared/kit.ts` stays type-only.);
  - `KIT_LAUNCH_WORDS = ['package-absent','ccrc-package-absent','lane-env-unreadable','route-kit-malformed','kit-pin-mismatch']`
    and `KitLaunchWord`, its member type;
  - `KitPin { mode; role; digest; entries: KitEntry[]; ccrcVersion: string | null; at: number; record: 'ok' | KitLaunchWord; recordDetail: string | null }`,
    where `recordDetail` holds a package name for `package-absent`;
  - `KitPinView = { state: 'none' } | { state: 'pinned'; pin: KitPin; check: 'holds' | 'digest-differs' | 'route-differs' | 'route-unmeasured' } | { state: 'unreadable'; detail: string }`.
- Produces in `server/src/kit/kitRoute.ts`:
  - `kitRouteFor({ role, project, lane: LaneArmRowView, layers, store }): { kind: 'none' } | { kind: 'route'; value: string } | { kind: 'refused'; refusal: KitRefusal | 'too-large' }`.
    `none` covers a role other than `reviewer` and a row whose stored choice is unreadable. In this PR the mode is
    `shadow` whatever the row reads, because the gate stands.
  - `kitPinCheckOf(pin: KitPin, route: KitRouteValue | 'absent' | 'unreadable'): KitPinView['check']`.
- Consumes `decideKit`, `kitDigestOf` (`server/src/kit/decideKit.ts`) and `laneArmRowViewOf`.

- [ ] **Step 1: Write the failing tests.**
  - An encode then parse round-trips.
  - The parser refuses a wrong version tag, a mode outside the two, a role FLEET_ROLES lacks, a digest that is not 64
    hex, an unsorted or duplicated entry, a byte outside the classes, and 1025 bytes.
  - `kitRouteFor` answers `none` for `worker`.
  - It answers `route` for `reviewer` with a seeded store, where the decoded digest equals `kitDigestOf(entries)` and
    the entries hold `ccrc=builtin`.
  - It answers `refused/unknown-package` when the reviewer layer names a missing package, and `refused/too-large` for
    a layer whose value exceeds the limit.
  - `kitPinCheckOf` answers each of its four words.
- [ ] **Step 2: Run them and see them fail. Step 3: Implement. Step 4: Run them and see them pass.** Also run
  `kit-vocabulary.test.ts`, the rings guard (`kitRoute.ts` imports nothing from L3 or L4) and single-definition.
- [ ] **Step 5: Commit.**

### Task 4: The mint-only route field `kit`, and the review dispatch that mints it

**Files:**
- Modify:
  - `shared/api.ts`: `ROUTE_WRITABLE_FIELDS` appends `kit`, so it is lane-only by derivation and every door refuses
    it; the doc comment above it says that its one writer is the dispatch's mint.
  - `ccd/ccd`: `ROUTE_FIELDS`, the value check (`parseKitRoute`'s grammar, held equal by a test), `_route_argv_check`
    (accepts it), `cmd_route` (refuses `kit` in every form), and the caps list (`kit-route-v1`).
  - `server/src/ccdargv.ts`: `KIT_ROUTE_CAP`.
  - `server/src/coord/dispatch.ts`: a review run's mint adds `kit` from `kitRouteFor`, only behind the cap.
  - `agent/src`, only if the caps census names every word.
- Test:
  - `server/test/ccd-route-verb.test.ts`, `server/test/route-*.test.ts`: the field census;
  - `server/test/coord-dispatch-kit.test.ts` (new);
  - `server/test/ccd-kit-route.test.ts` (new, fixture HOME).

**Interfaces:**
- Consumes `kitRouteFor` (Task 3) and the store reads of `kitStore.ts`.
- Produces `$REG/<id>.kit`, the route file ccd writes at mint and never again.

- [ ] **Step 1: Write the failing tests.**
  - ccd accepts `ws-add … --route kit=<valid>` and writes `.kit`.
  - It refuses a malformed value at the mint before any side effect (no worktree, no row).
  - It refuses `ccd route --session <id> --set kit=<anything>`, the empty value included.
  - `ccd caps` prints `kit-route-v1`.
  - The dispatch of a review run sends `kit=` when the cap stands and the row reads `shadow`. It sends no `kit` when
    the cap is absent: the argv is byte-equal to today's.
  - It sends no `kit` for a work run.
  - With the store throwing, it dispatches without `kit` and logs one `ccrc-server: kit` line naming the word.
  - With `kitRouteFor` refused, it dispatches without `kit` and logs the refusal word.
  - A door body naming `kit` is refused `lane-only`.
- [ ] **Step 2: Run them and see them fail. Step 3: Implement.** `dispatch.ts` stays L4: it asks `kitRouteFor` and
  composes, and decides nothing.
- [ ] **Step 4: Run them and see them pass.** Also run the whitelist-subset, box-token census, single-definition,
  `ccd-contexts` and anchors guards.
- [ ] **Step 5: Commit.**

### Task 5: The Shadow lanes row `kit-launch`, gated

**Files:**
- Modify:
  - `shared/lane-arm.ts`: `KIT_LAUNCH_LANE`, `LANE_ARM_LANES`, `LANE_ARM_TEXT.rows['kit-launch']` with its title,
    shadow and live words, and `gate` = "This lane goes live once ccd applies the kit; until then it records what a
    reviewer's launch would carry".
  - `server/src/coord/schema.ts`: the migration that seeds the row `shadow` (number at build time, mailed first).
- Test: the lane-arm suites (`coord-lane-arm*.test.ts` and the PWA card's tests), plus a new case that `POST` with
  `live` on `kit-launch` answers `lane-gated`.

- [ ] **Step 1: Mail the coordinator the migration number** (the next free slot at build time), then write the
  failing tests: the row is listed, it is seeded `shadow`, Live is refused `lane-gated`, and the card shows the gate
  sentence.
- [ ] **Step 2: Run them and see them fail. Step 3: Implement. Step 4: Run them and see them pass.** Also run the
  migration suites and `run-states`-style census tests that count lanes.
- [ ] **Step 5: Commit.**

### Task 6: ccd pins at first launch and records the would-be composition

**Files:**
- Modify: `ccd/ccd`: a new `_kit_spawn_compose`, called in `_spawn_start` after `_profile_spawn_compose` and before
  `_advisor_spawn_compose`, with its contexts row (C12).
- Test: `server/test/ccd-kit-pin.test.ts` (new, `makeCcdHarness`, a fixture lane `lane-a` whose settings hold an `env`
  block).

**Interfaces:**
- Consumes `$REG/<id>.kit` (Task 4), `~/.cc-sessions/kit/ccrc/current` (Task 2), `ccd/lib/kit-ccrc.json` and the
  lane's config directory (`_ccrc_cfg_dir`).
- Produces `$REG/<id>.kitpin`, one line:
  `v=1 mode=<m> role=<r> digest=<64hex> entries=<name=version,…> ccrc=<version|-> at=<epoch> record=<ok|word[:name]>`.
  ccd is its one writer, at first launch only, and `_reg_purge` takes it with the row.
- Produces swap.log lines:
  - `kit-shadow <id>: would carry <n> packages (<digest12>): <flag words> ; settings: env <k> keys, statusLine, hooks <e> events`;
  - `kit-shadow-refused <id>: <word>`;
  - `kit-pin-mismatch <id>: <detail>`.

  The would-be flag words, as decided by Task 1:
  - `--setting-sources project,local`;
  - one `--plugin-dir <path>` per resolved package;
  - `--strict-mcp-config`, or not.

**Rules:**
- **First launch** is: no `$REG/<id>.started`, no pin, and a `.kit` that stands. Only then is the pin written, before
  the pane.
- A session that is `.started` with no pin is never pinned later (K8).
- With a pin, every spawn reads the pin alone and checks that its entries hash to its digest and equal the route's
  entries (a missing `.kit` reads as `route-unmeasured` and is no mismatch). It never reads the server, the store or
  the agent.
- In this PR a `live` mode is impossible: the parser accepts it, and `_kit_spawn_compose` treats any pin as shadow,
  journalling `kit-shadow` once per first launch only.

- [ ] **Step 1: Write the failing tests.**
  - The first spawn with `.kit` writes `.kitpin` holding the route's entries, `ccrc=<current>` and `record=ok`, and
    leaves the claude argv **byte-equal** to a spawn without `.kit`.
  - A second spawn (`.started` present) leaves `.kitpin` unchanged even when the route's `.kit` was removed and the
    agent is unreachable, and its argv is equal again.
  - A spawn after a `swap` to `lane-b` reuses the pin.
  - A `.kit` naming `plugin-a@market-a=5.0.1` records `record=package-absent:plugin-a@market-a`.
  - No `current` file gives `record=ccrc-package-absent`.
  - An unreadable lane `settings.json` gives `record=lane-env-unreadable`.
  - A hand-edited pin entry journals `kit-pin-mismatch`, and the argv is still equal.
  - The lane `env` holds `ANTHROPIC_API_KEY=sk-canary-0000`, and neither `swap.log` nor `.kitpin` contains
    `sk-canary-0000`.
  - The fixture's account homes are byte-identical before and after (a tree hash).
- [ ] **Step 2: Run them and see them fail. Step 3: Implement.** Use one jq call for the lane env's key count and the
  definition's settings. The function never fails a spawn in this PR.
- [ ] **Step 4: Run them and see them pass.** Also run the spawn argv suites (`ccd-launch-profile.test.ts` and its
  siblings), `ccd-contexts`, and the growth check. If `ccd/ccd` passes the per-PR limit, record a measured waiver
  under a number from the issued block, defined in this plan's Deviations found in the same commit. Then shellcheck
  `ccd/ccd`'s changed functions on their own.
- [ ] **Step 5: Commit.**

### Task 7: The server re-measures the pin

**Files:**
- Modify:
  - `server/src/registry.ts`: `listedOnlyMeasured('kitpin')`, `kitPinOf(read)` (the one reader), and
    `SessionRecord.kitPin`.
  - `server/src/kit/routes.ts` and `server/src/kit/driftOf.ts`: each `DriftRow` gains `pin: KitPinView`, additive.
- Test: `server/test/registry-kitpin.test.ts` (new) and `server/test/kit-drift.test.ts`.

**Interfaces:** Consumes `KitPin`, `parseKitRoute` and `kitPinCheckOf` (Task 3). Produces `DriftRow.pin`, which the
console reads.

- [ ] **Step 1: Write the failing tests.**
  - `kitPinOf` answers `none` for no file, `pinned` for a valid line, and `unreadable` with a detail for a torn line,
    an unknown `v`, or a digest that is not 64 hex. It never answers `none` for any of those.
  - A drift row carries its session's pin, with `check: 'holds'` when the route matches.
  - It answers `digest-differs` when the entries were edited.
  - It answers `route-differs` when `.kit` differs.
- [ ] **Step 2: Run them and see them fail. Step 3: Implement. Step 4: Run them and see them pass.** Also run the
  wire-revival guard (`reviveFleetSession`, if `SessionRecord` reaches the wire) and single-definition.
- [ ] **Step 5: Commit.**

### Task 8: The console shows each session's pin beside its drift row

**Files:**
- Modify: `pwa/src/kit/kitWords.ts` (`pinLineOf(pin: KitPinView): { text: string; tone: 'quiet' | 'warn' }`, and the
  words for the five launch words and the four checks), and `pwa/src/kit/KitScreen.tsx` (one line under each drift
  row when `pin.state !== 'none'`).
- Test: `pwa/test/kit-words.test.ts` and `pwa/browser/kit-screen.browser.test.ts`.

The words:
- a pin that holds reads `Pinned (shadow) · 3 packages · ab12cd34ef56`;
- `package-absent` reads `Pinned (shadow): a package is not on the fleet box (plugin-a@market-a)`;
- `route-differs` reads `Pinned kit differs from what it was minted with`;
- `unreadable` reads `Pin could not be read: <detail>`.

The final copy is in `kitWords.ts`, tested word for word.

- [ ] **Step 1: Write the failing tests.** Each `KitPinView` arm and each launch word maps to one line, and no wire
  word reaches the screen raw. In the browser test at 390x844 and 1440x900, a pinned row and a warned row draw, and
  nothing scrolls sideways.
- [ ] **Step 2: Run them and see them fail. Step 3: Implement. Step 4: Run them and see them pass.** Run the pwa suite
  through `ccrc test`, and the browser file through `ccrc test` too. Its screenshots are named in the wave-done.
- [ ] **Step 5: Commit.**

### Task 9: Guards, context rows and the task note

**Files:**
- Modify:
  - `ccd/contexts.tsv` (any row Tasks 2 to 6 did not add);
  - `ccd/session-hook.sh` and `shared/api.ts#childDenyRules`, only if the measured write refusal does not already
    cover `~/.cc-sessions/kit/` and `$REG/<id>.kit*`. Tested first, and extended only on a red;
  - `docs/superpowers/programs/kit/w2-one-lane-pr-a.md`.
- Test: the guards the brief names, before the push: `ccd-contexts`, the census and single-definition guards,
  `growth-check`, and `deviation-refs` (after `git fetch origin main`).

- [ ] **Step 1: Measure the session hook and the child deny file** on a write to `~/.cc-sessions/kit/ccrc/x` and to
  `$REG/<id>.kitpin` from a child, in the session-hook suites. If either is allowed, add the refusal with a test that
  goes red when it is deleted.
- [ ] **Step 2: Run every guard above.** Then the server, agent and pwa suites in full, through `ccrc test`, once:
  that run's result is the wave-done's `suite:` line.
- [ ] **Step 3: Write the task note.** It holds:
  - Task 1's results;
  - what landed;
  - the departures;
  - known limits: package bytes beyond `ccrc`; old `ccrc` package versions are never removed (a later GC); and
    Route B's `local` source;
  - what PR B owes.

  Commit it.
- [ ] **Step 4:** `git fetch origin`, then
  `git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`. On exit 1, mail the coordinator and do not
  absorb. On exit 0, push once, open the draft PR, wait for the fast run on the exact tip, and send the wave-done.

## Deviations found

- **D-9193** — The carrier departs from K11 and the spec's §4 bullet as worded. No role row in
  `ccd/lib/launch-profiles.json` gains a package list, and `profiledigest` does not pin the kit. The decided kit (the
  role layer plus the project layer) rides the session's route as the mint-only field `kit`, and ccd pins it per session
  in `$REG/<id>.kitpin`. A per-role file cannot carry a project layer, and projecting the store's layers into the fleet
  box's file would need a new write verb and a second writer of that file. The coordinator ruled it yes (open choice 1,
  recorded as a big call, which the operator may overturn); the spec's K11 and §4 are amended on the coordinator's
  ledger PR.
- **D-9194** — `ccd/ccd` grows by 71 net code lines against the merge-base, past the per-PR limit of 40, and the
  growth waiver `server/test/growth-waivers/D-9194-ccd-ccd.json` allows it (Task 6, step 4). The lines are the kit's
  census reader (`_kit_ccrc_package`, `_kit_ccrc_skills`), the route field's grammar arm and its mint-only refusals, the
  entries digest (`_kit_entries_digest`) and the first-launch pin step (`_kit_spawn_compose`). They stay in `ccd/ccd`
  because ccd is the one component that names Claude Code's on-disk layout and launch flags, and the pin step runs inside
  `_spawn_start`.
- **D-9195** — PR A departs from this plan's text in eight smaller ways, which review 4421 listed (F3). The task note
  records each beside its consequence:
  - The route value's separators are `:`, not `.`, because a package version holds `.`.
  - `_inst_skills`' list and the doctor's list are held equal to `ccd/lib/kit-ccrc.json` by a test
    (`kit-ccrc-package.test.ts`) instead of reading it. This keeps the install spine's and the doctor's edits small, and
    the definition stays the one owner.
  - `deploy/deploy.sh` does not stage the package: it is the fallback path, not the install spine. A box placed only by
    it reads the package `absent`, and a pin records `ccrc-package-absent`.
  - The install step is not fatal when it cannot hash the package (no sha256 tool). The install suite runs a box
    without one and expects the install to finish, so the step warns and stages nothing.
  - `shared/lane-arm.ts` gains `KIT_LAUNCH_SHADOW_LOG` beside the approved row, so the card names the row's shadow
    record the way the other rows do.
  - The version hash covers `jq -cS .` of the definition and `<path> <sha256>` lines, not `path\0sha256` lines alone.
    So a change to the definition alone, such as its settings, mints a new version.
  - The gate sentence reads "This lane goes live once the fleet box can launch a reviewer on its kit; until then it
    records only.", not Task 5's wording. It says what the operator waits for in the card's plain words.
  - The `ccrc` package is staged under `~/.cc-sessions/kit/ccrc/` by the install spine, beside the other staged ccrc
    trees, while spec §7 and the pin step put every other package under `~/.ccrc/kit/` (`KIT_STORE_DIR`). The `ccrc`
    package is ccrc's own install output, not a store download, and the pin step reads each from its own place.

Any further number from the programme's issued block is defined here only for a departure this plan does not foresee,
in the commit that first names it.
