# Kit W2, PR A: the `ccrc` package, the pin and one lane in shadow (task note)

**Task note** · 2026-11-30 · Run 4407 (programme wave 4 of 8, the spec's W2) · Plan:
`docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md` (Tasks 1 to 9) · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`
§3 K7, K8, K11 to K13, §4, §8 wave 2, §9.

## 1. The measurements wave 0 owed (Task 1)

### In short

Every owed reading is now measured, on the two builds the fleet's live sessions run most, and all four scenarios read the
same on both builds.
- **M1 holds.** A home plugin's own tool server loads at baseline and reads off under `--setting-sources project,local`.
- **M2 does not hold.** `--strict-mcp-config` drops a `--plugin-dir` package's own tool server, so a kit launch must not
  use strict mode.
- **M3 holds.** The lane env arrives through the launch's one `--settings` by value, and so do the status line and
  ccrc's own hook.
- **M4.** A `--plugin-dir` package's skill is listed as `<package>:<skill>`.

No home needed editing (R7 holds).

### Why wave 0 saw no plugin tool server

Wave 0 recorded every plugin tool server as unmeasured because none ever reached a request. The build's own debug log,
now asked for through the rig's new `--debug-file` flag, says why:

`Suppressing plugin MCP server "plugin:rig-plugin:KIT-W0-PLUGIN-MCP-CANARY": duplicates manually-configured "KIT-W0-USER-MCP-CANARY"`

The fixture's three servers (the home's own, the home plugin's and the kit package's) all ran the same stub with the
same arguments, and the build drops a plugin server whose command line duplicates one the home configures itself. It is
a fixture artefact, not a gate. Wave 4's fixture gives each plugin server one argument of its own (`home-plugin`,
`kit-package`), which the stub ignores; with that change alone, both plugin servers connect and list their tools.

### Builds and runs

- **Builds:** 2.1.332 (24 live Claude Code processes) and 2.1.330 (5), counted from the binaries the fleet's live
  sessions execute on 2026-11-30, as wave 0 counted them.
- **Runs:** each scenario ran once per build, `ccrc test -- bash rig.sh run <build> <scenario> <out-dir>`, with the
  out-dir outside the tree, for eight runs in all.
- **Results of the runs:** every run ended with no failure note, `rig.sh reap` left nothing behind, and nothing from a run
  is committed.

| Scenario | Launch, beside the permission bypass and `--debug-file` |
|---|---|
| `kit-w2-plugin-mcp-baseline` | none (today's launch) |
| `kit-w2-plugin-mcp-route-b` | `--setting-sources project,local` |
| `kit-w2-plugin-dir-strict` | `--setting-sources project,local --plugin-dir <kit-pkg> --strict-mcp-config` |
| `kit-w2-settings-carry` | `--setting-sources project,local --plugin-dir <kit-pkg> --settings <env by value, status line, ccrc's hook set>` |

### How the new readings are taken

- **The lane env by value.** The probe hook (`transcript-snap.mjs`) records the sha256 of the canary variable's value,
  never the value. The home's settings carry one value and the launch's `--settings` another, so a run shows which one
  reached the session.
- **The status line.** The home and the launch's `--settings` each name a status line with a log of its own.
- **ccrc's own hook.** Read from the hook capture arm, as in wave 0. In `kit-w2-settings-carry` it is registered only by
  `--settings`, with the hook set `launchRowOf('overlord')` projects (`surfaceHooks`), which the guard test holds equal.
- **A plugin tool server.** It counts as loaded when its tools appear in a request under the plugin's prefix
  (`mcp__plugin_<plugin>_<server>__…`).

### The rows

`loaded` and `off` were read on each build separately; the two builds agree on every cell.

| Canary | baseline | route-b | plugin-dir-strict | settings-carry |
|---|---|---|---|---|
| `PLUGIN-SKILL` | loaded | off | off | off |
| `PLUGIN-AGENT` | loaded | off | off | off |
| `PLUGIN-HOOK` | loaded | off | off | off |
| `PLUGIN-MCP` | **loaded** | **off** | off | off |
| `USER-SKILL` | loaded | off | off | off |
| `USER-AGENT` | loaded | off | off | off |
| `USER-MCP` | loaded | off | off | off |
| `USER-HOOK` | loaded | off | off | off |
| `CCRC-HOOK` | loaded (home) | off | off | **loaded (`--settings`)** |
| `LANE-ENV` | the home's value | unset | unset | **the `--settings` value** |
| `STATUS` (home's) | loaded | off | off | off |
| `STATUS` (`--settings`'s) | off | off | off | **loaded** |
| `REPO-HOOK` | loaded | loaded | loaded | loaded |
| `REPO-SKILL` | loaded | loaded | loaded | loaded |
| `REPO-AGENT` | loaded | loaded | loaded | loaded |
| `KIT-SKILL` | off | off | loaded | loaded |
| `KIT-AGENT` | off | off | loaded | loaded |
| `KIT-HOOK` | off | off | loaded | loaded |
| `KIT-MCP` | off | off | **off** | **loaded** |

How to read the columns:
- `KIT-*` off in the first two scenarios means only that the package is not on those launches.
- The package's skill is listed as `kit-pkg:kit-w0-kit-skill` on both builds (M4).
- Under `kit-w2-plugin-mcp-route-b` the build's log never names the home plugin, so the plugin is not read at all.
- Under `kit-w2-plugin-dir-strict` the package's server is never started.

### What follows for the live arm (PR B)

1. Route B is now measured, not inferred: `--setting-sources project,local` switches every home item off, the home
   plugin's tool server included, and keeps the repository's own items.
2. **No `--strict-mcp-config`** on a kit launch: it would drop the package's own tool server (M2). Route B alone already
   switches the home's servers off. The would-be composition this PR records names no strict flag.
3. The lane env, the status line and ccrc's own hook all ride the one `--settings`, as the plan's choice 4 says (M3).
4. ccrc's skills, loaded through `--plugin-dir`, are listed as `ccrc:ccrc-<role>`. Two things are not measured here:
   - whether a brief's "Run the ccrc-reviewer skill" resolves to `ccrc:ccrc-reviewer`;
   - whether a home's own `ccrc-reviewer` copy shadows it (Route B switches the home's skills off, so it should not).

   The live arm owes that measurement before a reviewer launches on its kit.

## 2. What landed (Tasks 2 to 9)

Nothing changes any launch. Every kit path below records, and none composes a flag onto a claude command line; the tests
hold the composed argv byte-equal with and without a kit.

- **The `ccrc` package (Task 2, K7, K12).**
  - Its one definition is `ccd/lib/kit-ccrc.json`. It names every skill ccrc installs into a home, `graphify` included, as
    a staged tree under `~/.cc-sessions`. Its `settings` are ccrc's hook set and status line, held equal by a test to the
    launch profile's own projection (`launchRowOf`, `surfaceHooks`).
  - The install spine's new step `_inst_kit_ccrc` copies those trees into a plugin directory,
    `~/.cc-sessions/kit/ccrc/<version>/`, and names it in `kit/ccrc/current`. The version is a 12-hex content hash, so a
    version directory is never rewritten. The graphify installer also stages its assembled tree at
    `~/.cc-sessions/graphify-skill`. Uninstall removes `graphify-skill` and `kit`. No home is written (tested by hashing
    the fixture homes).
  - The census reads ccrc's own skills from the installed package (`_kit_ccrc_package`). This replaces wave 3's staged-tree
    rule and closes its known limits: `graphify` counts as ccrc's own, and `ccrc-overlord` no longer does. The census line
    gains `ccrcPackage` (`read` with version and skills, `absent`, or `unreadable`).
- **The route value and the pin (Task 3).**
  - The grammar is `v1:<mode>:<role>:<digest>:<name>=<version>,…`. Every value holds `ccrc=builtin`, and the whole is at
    most 1024 bytes.
  - It has one encoder and one reader, and the pin line has one reader, all in `server/src/kit/kitRoute.ts`.
  - The deciders: `kitRouteFor` (reviewers only, the mode from the `kit-launch` row), `kitPinCheckOf` and
    `kitPinViewOf`.
- **The mint-only route field `kit` (Task 4, D-9193).**
  - It is last in `ROUTE_WRITABLE_FIELDS`, so every door refuses it as lane-only.
  - The review dispatch (`kitRouteForDispatch`, through the dispatch's new `kitRoute` port) mints it, behind the cap word
    `kit-route-v1` and `route-argv-v1`. Every omission is journalled as a run event (`kit-omitted:<why>`) and never stops a
    dispatch. `kitRouteForDispatch` hands `kitRouteFor` lazy readers of the row and the store and keeps no copy of its
    rules (review 4421 F8): the row is read only for a role on the lane, the store only once the row admits a kit.
  - ccd refuses `kit` from `ccd route` in every form. It accepts it only at `ws-add`'s mint, and never from a session's
    shell (the security review's fix, below).
- **The Shadow lanes row `kit-launch` (Task 5).** It is seeded `shadow` by migration 144, the number the coordinator gave.
  Its gate refuses Live until PR B, and its shadow record is the fleet box's swap log.
- **The first-launch pin (Task 6, K8, K13).**
  - `_kit_spawn_compose` runs in `_spawn_start`. At a session's first launch (no `.started`, no pin, a `.kit`) it writes
    `$REG/<id>.kitpin` and journals `kit-shadow` (what the launch would carry: `--setting-sources project,local`, one
    `--plugin-dir` per package, the env key count, the status line, the hook count) or `kit-shadow-refused <record>`.
  - Every later spawn reads the pin alone, with no server, store or agent. It journals `kit-pin-mismatch` when the pin no
    longer hashes to its digest or no longer equals the route.
  - A session started before it carried a pin is never pinned later.
  - The lane env is counted, never printed (tested with a canary key).
- **The server's re-measure (Task 7).**
  - The registry reads the pin (`kitPinOf`): a failed read is `unreadable`, and a torn or edited line is `malformed`.
    Neither is ever read as no pin. A record whose pin read failed is not clean (`isCleanRecord`), so the row cache never
    reuses it (review 4421 F5).
  - The watcher answers the pins of its latest listed tick from that tick's own records (`currentKitPins`). The drift
    route reads them through its own port (`KitRouteDeps.kitPins`), whose failure contract keeps unmeasured, no pin,
    unreadable and malformed apart.
  - Each drift row carries `pin`, decided by `kitPinViewIn`. The pin is not on the fleet wire (section 3).
- **The console (Task 8).**
  - The Kit place draws one line per pinned session through `kitWords.ts#pinLineOf`. It is quiet for a pin that holds and
    launched clean; it warns for a check that does not hold, a launch word or an unreadable pin.
  - The Shadow lanes card names the kit row's shadow record.
  - Browser screenshots: `kit-screen-390.png` and `kit-screen-1440.png`, from the run named in the wave-done.

## 3. Departures from the plan

- **D-9193** (the plan's Deviations found): the kit rides the route and the pin, not `launch-profiles.json`, as the
  coordinator ruled on open choice 1.
- **D-9195** (the plan's Deviations found; review 4421 F3): eight smaller departures from the plan's text.
  - **The route grammar's separators are `:`, not `.`, because a version holds `.`.** The encoder and the readers live
    in `kitRoute.ts`. `shared/kit.ts` holds pure vocabulary plus one wire reader (`reviveKitPinView`) and imports
    nothing at runtime; its import pin lists two type-only imports (`ReadFailure`, `FleetRole`).
  - **The doctor's and `_inst_skills`' lists are held equal to the definition by a test** (`kit-ccrc-package.test.ts`)
    instead of reading it. This keeps the edits to the install spine and the doctor small; the definition stays the one
    owner, and the copies are checked.
  - **`deploy/deploy.sh` does not stage the package.** On a box placed only by that fallback, the census reads the
    package `absent` and a pin records `ccrc-package-absent`.
  - **The install spine's package step is not fatal** when the content cannot be hashed (no sha256 tool): it says so and
    stages nothing. The install suite runs a box without the tool and expects the install to finish.
  - **`shared/lane-arm.ts` gains `KIT_LAUNCH_SHADOW_LOG`** beside the approved row, for the card's shadow-record line. It
    is one line outside the peer packet the rebrand run approved, and not one of its lines.
  - **The version hash covers the definition too** (`jq -cS .` of it, then `<path> <sha256>` lines), not only the tree's
    `path\0sha256` lines, so a change to the definition alone mints a new version.
  - **The gate sentence** reads "This lane goes live once the fleet box can launch a reviewer on its kit; until then it
    records only.", in the card's plain words, not Task 5's wording.
  - **The `ccrc` package lives under `~/.cc-sessions/kit/ccrc/`**, beside the other trees the install spine stages, while
    spec §7 and the pin step put every other package under `~/.ccrc/kit/`. It is ccrc's own install output, not a store
    download; the pin step reads each from its own place.
- **The security review's fix.** `ccd start` and `enable` accept `--route` on a standing row, so `kit` was not yet
  mint-only. `_route_argv_check` now names `kit` only under `ws-add`'s mint, and never with `CLAUDECODE` set, with tests.
- **The pin stays off the fleet wire** (the coordinator's ruling, mail 44442, a routine call recorded as mail 44441).
  Task 7 said the fleet listing carries the view (`FleetSession.kitPin`); the first push did that. `shared/api.ts` sits
  at its growth cap, and the field put it three code lines over. The pin is Kit's fact, and only the Kit place reads it,
  so the drift route reads it through its own port instead. `shared/api.ts` now changes only by the `kit` word in
  `ROUTE_WRITABLE_FIELDS`.
- **D-9194** (the plan's Deviations found): `ccd/ccd` grows by 71 net code lines, past the per-PR limit of 40, under the
  growth waiver `server/test/growth-waivers/D-9194-ccd-ccd.json`.
- **Task 9's write refusal for `~/.cc-sessions/kit/` and the pin files was measured missing, and is deferred to PR B**
  (the coordinator's yes, mail 44341). The reasons:
  - in shadow a pin changes no launch;
  - a hand-edited pin is already reported twice, by ccd and by the server, both tested;
  - a deny-file change now leaves every running child's deny rules not in force until it respawns, for a guard that
    protects nothing yet.

## 4. Known limits

- Package bytes beyond `ccrc`: a kit naming any other package records `package-absent` until byte delivery exists (K14).
- Old `ccrc` package versions are never removed; a later collector owes it.
- Route B's `local` source keeps a project's `.claude/settings.local.json`. It was measured switching every home item off
  (section 1), but a project's local file can still add what it adds today.
- The pin is attribution, not a wall: any process of the box's one user can edit `$REG/<id>.kitpin`. The server's
  re-measure shows it (`digest-differs`, `route-differs`).
- `kit-pin-mismatch` is journalled at every later spawn of a mismatched session, not once.
- The Task 1 measurements (section 1) come from real Claude Code runs whose outputs are not in the tree; the tree holds
  the four scenarios and the stub change. They are evidence for PR B's decision (no strict flag, Route B), not for
  anything PR A ships (review 4421 F10).

## 5. What PR B owes

- The live arm in ccd: apply the recorded composition (`--setting-sources project,local`, `--plugin-dir` per package, the
  `ccrc` package's `ccrc-launch-settings.json` and the lane env by value merged into the one `--settings`). Refuse a first
  launch on any launch word; reuse the pin on every relaunch. No `--strict-mcp-config`.
- The dispatch mints `live` only while the row is live; lift the row's gate. **The gate lifts only together with ccd's live
  arm, in one PR** (review 4421's closing observation): `kitRouteFor` mints `live` whenever the row reads live, so a gate
  lifted alone would mint live pins while ccd still treats every pin as shadow.
- **The drift row carries the `ccrc` package's state** (review 4421 F4). Today `_kit_ccrc_skills` answers no skills for
  both an absent and an unreadable package, so on such a box every ccrc skill in a home reads as home-only drift.
  Unreadable must stay its own answer at that seam, never read as "every ccrc skill is home-only".
- **ccd's kit value check and `parseKitRoute`'s grammar are held equal** (review 4421 F6), order and uniqueness included,
  by a test or by ccd's check calling the same grammar. Today ccd checks shape only, so a hand-composed
  `ws-add --route kit=` with an unsorted or duplicated list is accepted by ccd and read `malformed` by the server.
- The measurement M4 left open: a brief's skill name against `ccrc:ccrc-reviewer`.
- An end-to-end rig scenario that runs ccd's own composed argv.
- **A gate for the live arm, not optional** (the coordinator's ruling, mail 44341): the refusal of writes under
  `~/.cc-sessions/kit/` and to `$REG/<id>.kit` and `$REG/<id>.kitpin`. That means the deny rule, the installer's copy,
  the hook's arm and a test that goes red when the rule is deleted, all landing with the live arm in one deny-file change.
- The reviewer role layer must be trimmed to nothing, or byte delivery built (K14), before Live is useful.
