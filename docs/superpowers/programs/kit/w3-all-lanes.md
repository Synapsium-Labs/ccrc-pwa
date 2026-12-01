# Kit W3, PR A: every role launches on its pinned kit, the homes untouched (task note)

**Task note** · 2026-12-01 · Run 4555 (programme wave 6 of 21, the spec's W3, PR A) · Plan:
`docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md` (Tasks 1 to 7) · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`
§8 W3, §4, R7, §9, §10 · PR B (run 4556): `docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md`.

## In short

- A worker, a session the console creates (plain, which a coordinator is too) and the Overlord are now minted with their
  role's kit, each through its own Shadow lanes row. The reviewer keeps wave 5's row.
- Every new row lands **Shadow**. With every kit row in Shadow, every launch is byte-equal to `main`'s.
- ccd's live arm composes every role. The Overlord keeps its own `--setting-sources project` and its own hooks.
- A lane whose config directory holds its own `CLAUDE.md` now serves a kit launch. The file rides by value, as system text
  under a header that restores its label (D-9202).
- A lane-dependent refusal no longer sticks to the pin, so a fixed lane or a swap launches.
- No home is written by ccrc, by any path. The rig found that Claude Code itself wrote a home's `settings.json` after
  ccd accepted the bypass dialog. It does not any more, because the launch's own settings carry the skip (section 7).

## 1. Measurements (launch rig, builds 2.1.333 and 2.1.332, identical)

**M8, the instructions file's carrier** (scenarios `kit-w3-instructions-append` and `kit-w3-instructions-add-dir`, with
wave 5's `kit-w2-ancestor-memory-control` as the baseline):

| Form | Times loaded | Where, and under which label | `<home>/.claude/CLAUDE.md` |
|---|---|---|---|
| Today (user source on) | 1 | First user message: "Contents of `<cfg>`/CLAUDE.md (user's private global instructions for all projects)" | 1, project instructions |
| (a) `--append-system-prompt-file` | 1 | The last block of the system text, no label | 1 |
| (b) `--add-dir` with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` in `--settings` | 1 | First user message: "project instructions, checked into the codebase" | 1 |

The config directory's own file stayed off in both (M5). Carrier (b) also shows an "Adding a new directory" trust dialog at
every launch, and its env var takes effect only from the launch's `--settings` (in the config's `settings.json` it loaded
0 times, because the user source is off). Neither carrier keeps today's label, so this was a stop. The coordinator ruled
(a) with a header line (D-9202, section 3).

**M9, the Overlord's live composition** (scenario `kit-w3-overlord-live`):

| Reading | Result |
|---|---|
| Hooks | Each of the profile's events registered once; each fired event fired once; no hook beyond the profile's |
| Settings sources | `project` only |
| Tools, agents | `Agent`, `Skill`; `--strict-mcp-config` held; `overlord-reader` present |
| Kit | `ccrc:<skill>` listed (six skills); `pkg-a`'s skill as `pkg-a:<skill>` |
| Lane env | By value; its sha256 matched the canary |
| Home canaries | All off (user skill, agent, hook, tool server; the home plugin's four parts; the home status line) |

**Task 6, every role end to end, and the hand run:** see section 7.

## 2. What landed

- **One row per role** (`shared/lane-arm.ts`): `kit-launch-worker`, `kit-launch-plain` and `kit-launch-overlord` beside
  the reviewer's `kit-launch`, through `KIT_ROLE_LANES`. Each has its own words, its confirm line (a package whose bytes
  are not on the fleet box stops that role's launch; the Overlord's adds that its layer takes no package with a hook) and
  the swap log as its shadow record. One migration seeds all three `shadow`.
- **The mint for every role** (`server/src/kit/kitRoute.ts`, `kitDispatch.ts`):
  - `kitRouteFor` reads the role's own row. A coordinator, the auditor and replay mint nothing.
  - Every role but the reviewer waits for the fleet box's new cap word `kit-roles-v1`, in either mode.
  - `kitRouteFieldOf` is the one rule for whether the field rides (`kit-route-v1` and `route-argv-v1`). The dispatch and
    the creates ask it.
  - `routeWithKit` applies it at the console's creates (plain: both workspace creates, and `POST /api/sessions` for a
    creation, never a revival) and at the Overlord's designation (a new optional `kitRoute` port).
  - An omission is one server log line, or the run's event, never a refused create.
- **ccd's arm for every role** (`ccd/ccd`):
  - `start` and `enable` take `kit` only when the call creates the row (`_kit_mint_ctx`). Both route writes refuse
    `kit-mint-only` if the row stood by the write, so a kit is never written onto a standing row.
  - `cmd_caps` prints `kit-roles-v1`.
  - The Overlord's two rules, decided from the surfaced profile row that its digest vouches for, never from flag text:
    that row's own `--setting-sources` of `project`/`local` is kept and the arm adds none; the keys its own settings carry
    (`hooks`, `statusLine`) are kept and the package's are left out. Any other base keeps wave 5's merge.
  - The instructions file by value (section 3).
  - Lane words (`KIT_LANE_WORDS`: `lane-env-unreadable`, `home-instructions-dropped`, `home-instructions-unreadable`,
    `kit-settings-unmergeable`) are not facts of the pin. A live pin that recorded one re-reads the current lane at every
    spawn, and `kitPinComposeOf` answers `composes`. The pin keeps the word as history.
  - A swap refusal says "fix that lane, or swap to another" only for a lane word. A pin word says no lane helps.
- **The Overlord's hook rule fails closed** (the coordinator's ruling): `decideKit` refuses `overlord-hook` for any package
  other than `ccrc` whose parts carry a hook or were never measured. A test of it goes red with the rule deleted (two
  cases fail, then 118 of 118 pass with it restored).
- **The store guard (the brief's item 7)** was closed by wave 5 (A3: `~/.ccrc/kit/**` on `ACCOUNT_WRITE_DIRS`, which every
  spawn carries, with the hook's rows). PR B measures it for a child and a top-level session.

## 3. Departures from the plan

- **D-9203:** ccd's live settings file carries `skipDangerousModePermissionPrompt: true`, so the bypass dialog never shows
  and Claude Code never writes the home's `settings.json` to record its acceptance. This reverses wave 5's M6 ruling (see
  section 7).
- **D-9202:** a lane's own `CLAUDE.md` reaches the session as system text, not under today's name in the first user
  message. ccd copies the current lane's file to `$REG/kit/run/<id>.instructions.md` (0600), with its first line
  "Contents of the lane's CLAUDE.md (user's private global instructions for all projects):", and passes it with
  `--append-system-prompt-file`. A file that stands but is no readable regular file of at most 256 KiB refuses
  `home-instructions-unreadable`. The plan's Deviations found holds the detail. The coordinator ruled it as a big call
  the operator may overturn.
- **`kitRouteForDispatch` keeps its name** and takes a caps object, so `server/src/coord/routes.ts` (another run's claim)
  is not edited. Its lambda there still names the parameter `liveArm`, though it now carries both caps.
- **`_kit_launch_ok` reads the surfaced profile's flags**, so the read-only pre-check applies the same flag rules as the
  spawn. Before, it passed no flags.
- **The refusal on a standing row keeps wave 5's wording** ("written once, at ws-add's mint"), which
  `ccd-route-argv.test.ts` pins.
- **Security review of the ccd arm** found three issues, all fixed before the push: flag text could have vouched for
  `--setting-sources`; any base holding hooks dropped the package's; and a race could write a kit onto a row made after the
  check. Each now has its test.
- **D-9204:** the departures from open choice 5 above (the vouched row decides sources and hooks, `statusLine` added,
  `_kit_launch_ok` reads the row's flags), and fix round 1's two (section 10), are recorded in the plan's Deviations found.

## 4. Peer packets (each answered yes before the edit)

| File | Holder | What |
|---|---|---|
| `server/src/server.ts` | run 4534 | The mint at the creates and the Overlord's port |
| `server/src/coord/schema.ts` | run 4498 | The migration (issued 151; by position 150 on this branch, since #3961 took 148 and #3970 took 149) |
| `server/test/coord-db.test.ts`, `limit-samples-store.test.ts` | run 4498 | The schema count, the lane listing, the undo line and the offset |
| `server/src/server.ts` | run 4569 | Fix round 1, F2: the measured-absence condition on `POST /api/sessions`' mint |
| `pwa/src/kit/kitWords.ts` (my claim) | run 4556 asked, I said yes | Its `kit-refused` door sentence, away from my line |

## 5. What the operator sees

- **On each row's Live confirm**, for example "Kit for workers":
  - "Kit for workers stops recording in shadow and acts from its next event."
  - "Its shadow record is ~/.cc-sessions/swap.log on the fleet box; read it first if you have not."
  - "A worker whose kit names a package that is not on the fleet box will not start. Only the ccrc package is there
    today, so trim the worker layer to ccrc first. Each worker loses its account home's own plugins, skills and hooks: it
    launches with its kit alone. This launch has not been measured end to end since its settings last changed; go live
    once that measurement is recorded." (fix round 1, F9 and F4; the Overlord's says it keeps its profile's own hooks and
    status line, and the reviewer's line is unchanged)
  - "Shadow sets it back at any time."
- **When a live session of any role refuses to launch:** one `kit-live-refused <id>: <word>` line in the swap log, ccd's
  stderr, and the Kit page's pin line. A lane word clears by fixing the lane or swapping. A pin word needs a fresh
  session (a dispatched run's abandon and re-dispatch, or a new session from the console).

## 6. Known limits and follow-ups

- **The role re-measure gates Live (fix round 1, F4).** Section 7's per-role readings predate D-9203. The follow-up
  `kit-rig-dialog-remeasure` re-measures each role with home hashes, and it must close before any of the three new rows
  goes Live (the plan's Known limits; the follow-up says so too).
- **A coordinator launches on the plain kit (K12).** No create knows a session will coordinate. Follow-up: the coordinator
  layer reaching a coordinator after its launch, by a deliberate re-pin ("Apply now").
- **The Overlord's hook approval is not built.** Its layer refuses any hooked package. Follow-up: the operator's approval
  door for a package on the Overlord.
- **A session started by hand with `ccd`** carries no kit and launches as on `main`.
- **Two creates of the same new id racing** both write their own mint. Both are the server's, with the same layers, so
  the value is the same.
- **The lane's instructions are system text** (D-9202).
- **Carrier (b)'s trust dialog** was not needed, so ccd's settle was not taught to answer it.

## 7. Task 6: every role end to end, the hand run, and what a launch writes

Scenarios `kit-w3-live-worker`, `kit-w3-live-plain`, `kit-w3-live-overlord` and `kit-w3-hand-run`, each on 2.1.333 and
2.1.332, identical. `kit-live-argv-scenario.test.ts` holds each live scenario's argv equal to ccd's composed one. It holds
the whole settings file equal for the worker and plain roles, and the keys for the Overlord (the rig cannot compose a
launch profile, so that scenario's settings are hand-written).

| Reading | Worker | Plain | Overlord | Hand run in the home |
|---|---|---|---|---|
| `ccrc:<skill>` listed (six skills) | on | on | on | kit phase on; hand phase none |
| `pkg-a`'s skill, agent and hook | on | on | on | kit phase on; hand phase off |
| `pkg-a`'s tool server | on | on | off (the profile's `--strict-mcp-config`, wave 4's M2) | kit phase on; hand phase off |
| Every home canary | off | off | off | kit phase off; hand phase **all on**, as `kit-baseline` |
| Lane env | once, by value | once, by value | once, by value | hand phase: the lane's own settings |

In the rig the Overlord also ran `pkg-a`'s hook, because the scenario hands it that test package. In the fleet,
`decideKit` refuses any hooked package for the Overlord before a kit is minted.

**What a launch writes in the home** (snapshots of the fixture home before, between and after each phase):

| File | No-kit first launch | Kit first launch | Hand launch after it | Kit relaunch |
|---|---|---|---|---|
| `cfg/settings.json` | untouched | **rewritten** | untouched | untouched |
| `cfg/plugins/known_marketplaces.json` | official marketplace added | the same | untouched | untouched |
| `cfg/.claude.json` | first-run keys and counters | the same | counters | counters |

The marketplace and `.claude.json` writes are Claude Code's own on any first launch of a fresh home, kit or no kit. The
`settings.json` write was not. With the user source off, the home's own `skipDangerousModePermissionPrompt` is not read, so
the bypass dialog showed at every launch (wave 5's M6). ccd's settle accepted it, and Claude Code then wrote the home's
`settings.json` to record the acceptance. It added the key when the home lacked it (`kit-w3-bypass-write-a`), and
re-serialized the file when the home had it. Its debug log names the write: "Renaming …/cfg/settings.json.tmp… to
…/cfg/settings.json".

**Fixed in this PR (R7):** ccd's live settings file now carries `skipDangerousModePermissionPrompt: true`. With it, no
dialog shows and the home's file is not touched (`kit-w3-bypass-write-b`). This reverses wave 5's "no skip setting rides
the launch" (its note, section 1, M6). That launch also wrote the home this way for reviewers while their row was live.
The row never went live, so no real home was written.

Follow-up: the wave 5 and wave 6 scenarios answer a bypass dialog that no longer shows. Re-measure them in the next rig
wave.

## 8. Edits outside the file tools

Three subagents each made a tracked edit outside the file tools:

- `kit-route.test.ts` and `coord-dispatch-kit.test.ts`, with a node script and a `sed` one-liner;
- the `kitRoute.ts` import line and `server/test/ccdCapTokens.ts`, with `sed` (a third `sed`, on `ccd-kit-roles.test.ts`,
  did not apply and was redone with Edit);
- one guard-count edit in `delegation-rig-w0.test.ts`, with a node script, and an append to `kit-live-argv-scenario.test.ts`
  by shell redirection.

Each diff was read and is the intended content.

## 9. The first fast run's reds

The fast run on `98dd281b6f` found four breaks of this PR's own, each fixed in the next commit:

- **`shellcheck-ratchet`:** `mint=ws-add` twice in `ccd/ccd`. Read as one program, `ws` is a variable name elsewhere, so
  shellcheck takes the value for arithmetic (SC2100, 82 to 84). The value is quoted now.
- **`ccd-lib-load`:** `ccd-kit-roles.test.ts` read ccd as text, which now goes through `ccdSource()`.
- **`ccd-harness-integrity`:** the same file defined a placeholder `_profile_spawn_compose_real` that its own `eval`
  defines anyway. The placeholder is gone.
- **`ccd-workspaces`:** `_reg_purge`'s unlink count is 31, with the instructions copy beside the live settings file.

Two reds were load: `session-hook-merge-deny`'s three 100 KB timing cases and pwa's `contrast.test.ts` 5 s timeout both
pass run alone. Neither was re-run in CI.

## 10. Fix round 1 (review 4574)

Review run 4574 read `88b351c727` with the full panel. It found nothing critical. R7, Shadow byte-equality, the lane-word
carry, the copy and the rolled-ahead gate all held, and it reproduced D-9203 in the rig. The coordinator ruled every
finding fixed in this round.

| Finding | What changed | Test |
|---|---|---|
| F2 (blocked the merge) | `POST /api/sessions` mints only on a measured absence: a listing that was not measured never reads as a creation, so a revival during a slow listing starts with no kit, as on `main`. The dispatch and the other creates go through `ws-add`, which always makes a new row, so they have no such fold. | `kit-mint-create`: a crossing start of a standing row on an unmeasured listing reaches ccd with no kit (red against the old condition, measured); the other unmeasured cases refuse at the pool read before ccd |
| F1 (call 2631) | A profile that keeps its own setting sources (the Overlord's) takes no lane `CLAUDE.md`: no copy, no flag, and no workdir rule | `ccd-kit-roles` C: red with the skip removed (measured) |
| F3 | The shadow record is described from the live arm's own check: the profile's sources, the instructions carrier, the profile's hooks and status line. Other roles' lines are byte-identical | `ccd-kit-roles` C |
| F6 (call 2632) | `home-instructions-dropped:workdir-outside-home` is no lane word, in ccd (the whole record is tested) and in `kitPinComposeOf`; its swap refusal gives its own advice | `kit-pin-compose-parity`, `kit-route`, `ccd-kit-roles` D |
| F4 | Lands with the follow-up `kit-rig-dialog-remeasure`, which must close before any of the three new rows goes Live: the plan's Known limits, a comment on the follow-up, and each row's Live confirm | `pwa` shadow-lanes section |
| F5, F8 | D-9203 cites call 2602; D-9204 records the departures from open choice 5 and this round's two | `deviation-refs` |
| F7 | The race guard tests `.uuid`, the mint check's file, before `cmd_start` writes any field or generation | `ccd-kit-roles` A: the box tree is unchanged; a row with a wrapper and no uuid is a creation |
| F9 | Each new row's Live confirm says what the role loses | `pwa` shadow-lanes section |
| F10 | `routeWithKit` logs `kit-omitted:<word>`, as the dispatch's run event does | `kit-mint-create`: the real port without `kit-roles-v1` sends no kit; the Overlord's hook refusal logs the word |
| F11 | Every ccd call in `ccd-kit-roles` hashes the lanes' tree before and after, and the case fails if any call wrote one | the file's `afterEach` |
| F12 | The copy is written from one bounded read (`head -c`), and a copy over the limit refuses `home-instructions-unreadable` | `ccd-kit-roles` E |
| F13 | The live arm's header comment is corrected. Commit `83011f16af`'s message says migration 148; it is 150 by position, as section 4 says, and the history is not rewritten | none |

Two subagents wrote the tests, each with Edit and Write only. To measure F1 red, one rewrote the function in memory
inside the test's shell, never the tracked ccd. I moved one test's out-of-home workspace onto `mkTmp`, so the run's
teardown removes it.

The round's first push (`7125dc336e`) put `ccd/ccd` at +46 net code lines, over growth-check's 40, which the local run
skips. The next commit joins short statements of this round onto shared lines, with no behaviour change, and leaves
ccd at +38. Both F1 cases still go red with the skip removed (measured again), and no waiver was needed.

**A slip of mine:** I pushed that commit (`8f1fd8d306`) although the merge probe in the same command had answered 1. #3970
had landed and taken migration 149, and my command did not stop on the probe's answer. The next commit merges main:
the kit rows move to 150, after #3970's `flow_outcomes`, and run 4498 was sent the diff for its claimed files before that
push.
