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

## 4. Peer packets (each answered yes before the edit)

| File | Holder | What |
|---|---|---|
| `server/src/server.ts` | run 4534 | The mint at the creates and the Overlord's port |
| `server/src/coord/schema.ts` | run 4498 | The migration (issued 151, by position 149 on this branch since #3961 took 148) |
| `server/test/coord-db.test.ts`, `limit-samples-store.test.ts` | run 4498 | The schema count, the lane listing, the undo line and the offset |

## 5. What the operator sees

- **On each row's Live confirm**, for example "Kit for workers":
  - "Kit for workers stops recording in shadow and acts from its next event."
  - "Its shadow record is ~/.cc-sessions/swap.log on the fleet box; read it first if you have not."
  - "A worker whose kit names a package that is not on the fleet box will not start. Only the ccrc package is there
    today, so trim the worker layer to ccrc first."
  - "Shadow sets it back at any time."
- **When a live session of any role refuses to launch:** one `kit-live-refused <id>: <word>` line in the swap log, ccd's
  stderr, and the Kit page's pin line. A lane word clears by fixing the lane or swapping. A pin word needs a fresh
  session (a dispatched run's abandon and re-dispatch, or a new session from the console).

## 6. Known limits and follow-ups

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
