# Kit wave 0: what a launch can switch off and load for one session — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure, on the Claude Code builds the fleet runs, which of a home's own items a ccrc launch can switch off
for one session while the home's lane settings still apply, and which kit items a launch can add for that session
alone, so wave 1 builds on measured rows only.

**Architecture:** New launch scenarios in the existing launch rig (`server/test/delegation-rig`: a mock Messages API,
a fixture config home, a fixture repository and a private tmux server). Each scenario plants canaries in the fixture
home, the repository and a kit package, launches Claude Code the way ccd would, and records which canaries reached the
session. Nothing touches a live home, the fleet's tmux server or a real account.

**Tech Stack:** bash (`rig.sh`), the rig's JSON scenarios, node (`mockapi.mjs`, the stubs), vitest for the scenario
guard tests.

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md` §2, §4, §8 wave 0 (decisions K4, K11, K13; rulings R6, R7).

## Global Constraints

- Never run anything against a live home, the default tmux server or a real account; the rig's fixture `HOME` is the
  only home (CLAUDE.md SAFETY, "fixture HOMEs only").
- The scenarios measure ccd's launch, which passes the permission bypass, so they live in
  `server/test/delegation-rig/scenarios-overlord/` (the only directory `check-scenario` lets carry it, D-8203), named
  `kit-*.json`. Every one carries `mainMarker` `You are (an interactive agent|an agent working with the user|Claude Code)`.
- Nothing from a run is committed: the results note holds the facts (README, "nothing from a run is committed").
- Run on the two Claude Code builds the fleet runs most, read from the update results as the Overlord sandbox's Task 1
  did, plus the newest installed build if it differs.
- R7: the homes are never edited. A measurement that finds a home item cannot be switched off without editing the home
  is a finding for the coordinator, never a fix.
- Every test and typecheck runs through `ccrc test -- …`.
- Push once, when the wave is complete.

## Review Focus

- A canary absent because the run failed (dialog not answered, a timeout) must read `unmeasured`, never `off`.
- The lane's env block and status line must be measured in the same scenario as the switch-off that might drop them.
- A plugin switched off by `enabledPlugins: false` may still run its hooks or MCP server: each part is measured apart.
- ccrc's own session hook, registered in the home's user settings today, must be measured under each route, because
  wave 2 depends on where it must arrive from.
- The repository's own `.claude` items (settings hook, skill, agent) must be measured under both routes, since the
  project source stays on in every route.

---

### Task 1: The scenarios and their guard

**Files:**
- Create: `server/test/delegation-rig/scenarios-overlord/kit-baseline.json`, `kit-sources-project.json`,
  `kit-plugin-override.json`, `kit-plugin-dir.json`, `kit-strict-mcp.json`
- Modify: `server/test/delegation-rig/README.md` (one paragraph naming the `kit-*` set, its plan and its results note)
- Test: `server/test/delegation-rig-w0.test.ts` (extend; it already holds the `scenarios-overlord` set)

**Interfaces:**
- Consumes: the plugin fixture of `scenarios-overlord/ov-sandbox-plugin.json` (`rig-market`, `rig-plugin@rig-market`
  with a skill, command, agent, hook and `.mcp.json`), and its `launch.files` grammar.
- Produces: five scenarios sharing one canary set, each canary a unique token, `KIT-W0-<ITEM>-CANARY`:

| Canary | Planted in | Item |
|---|---|---|
| `PLUGIN-SKILL`, `PLUGIN-AGENT`, `PLUGIN-HOOK`, `PLUGIN-MCP` | the home's installed, enabled `rig-plugin` | a home plugin's parts |
| `USER-SKILL`, `USER-AGENT` | `cfg/skills/`, `cfg/agents/` | a home's own skill and agent |
| `USER-MCP` | the home's user MCP servers | a home's own MCP server |
| `USER-HOOK` | a foreign hook in `cfg/settings.json` | a home's own hook |
| `CCRC-HOOK` | ccrc's session hook in `cfg/settings.json`, as `install-session-hooks.sh` writes it | ccrc's hook from the home |
| `LANE-ENV` | an `env` entry in `cfg/settings.json`, as `models-op materialise` writes it | the lane's env block |
| `STATUS` | the home's `statusLine` (`statusline-capture.mjs`) | the status line |
| `REPO-HOOK`, `REPO-SKILL`, `REPO-AGENT` | the repository's `.claude/` | the project's own items |
| `KIT-SKILL`, `KIT-AGENT`, `KIT-HOOK`, `KIT-MCP` | a package under `@RIG_ROOT@/kit-store/kit-pkg` | a kit package's parts |

  The launch of each scenario, beside the bypass and ccd's usual flags:

| Scenario | Launch |
|---|---|
| `kit-baseline` | no kit flags (today's launch) |
| `kit-sources-project` | `--setting-sources project` |
| `kit-plugin-override` | `--settings` `{"enabledPlugins":{"rig-plugin@rig-market":false}}` |
| `kit-plugin-dir` | `kit-plugin-override`'s launch plus `--plugin-dir @RIG_ROOT@/kit-store/kit-pkg` |
| `kit-strict-mcp` | `kit-plugin-dir`'s launch plus `--strict-mcp-config --mcp-config <a file naming KIT-MCP's server only>` |

  Each scenario's steps: answer the bypass dialog, wait ready, send one prompt that asks the mock-scripted main thread to
  call one tool (so `PreToolUse` hooks fire), `/exit`. `requests: true` and `timing: true` on all five.

- [ ] **Step 1: Write the failing test** in `delegation-rig-w0.test.ts`: `it('the kit scenarios share one canary set and pass check-scenario')`
  asserts that the five files exist, each passes `rig.sh check-scenario`, each carries the `mainMarker` above, and each
  plants every canary in the table above exactly once (read from the file's `launch.files` texts and settings).
- [ ] **Step 2: Run it to see it fail.** `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/delegation-rig-w0.test.ts` from `server/`; expected: FAIL, files absent.
- [ ] **Step 3: Write the five scenarios** from `ov-sandbox-plugin.json`'s fixture, with the launches above.
- [ ] **Step 4: Run it to see it pass**, the same command; expected: PASS, and the file's other cases still pass.
- [ ] **Step 5: `rig.sh print-launch <build> <scenario> <root>`** for each scenario on one build; expected: the launch line
  shows exactly the flags of the table.
- [ ] **Step 6: Commit.** `test(rig): the kit scenarios, what a launch switches off and adds (Kit wave 0)`

### Task 2: Run them and record the rows

**Files:**
- Create: `docs/superpowers/programs/kit/w0-launch-measurements.md`

**Interfaces:**
- Consumes: Task 1's scenarios and canary set.
- Produces: the results note's table, one row per canary, one column per scenario and build, each cell `loaded`, `off`
  or `unmeasured` (with the reason), read from the bundle's `reqs/` (system prompt, tool list, skill and agent lists),
  the hook logs, the door and status logs; and its "Route" section (Task 3).

- [ ] **Step 1: Run each scenario by hand**, one at a time: `bash server/test/delegation-rig/rig.sh run <build> <scenario> <out-dir>`, out-dir outside the tree, for each build.
- [ ] **Step 2: Read each canary** from the bundle and fill the table. A run with a failure note fills its cells `unmeasured`.
- [ ] **Step 3: Leftover check** as the README's "leftover check" lists; expected: each `ls` prints nothing.
- [ ] **Step 4: Commit.** `docs(kit): wave 0's measured rows, per build`

### Task 3: The route

**Files:**
- Modify: `docs/superpowers/programs/kit/w0-launch-measurements.md` ("Route" section)

- [ ] **Step 1: Decide the route from the rows**, by this rule, and write it with the rows it rests on:
  - **Route A** (keep the home's `user` source, switch home items off in the launch's `--settings`) when every home
    plugin part, `USER-SKILL`, `USER-AGENT`, `USER-MCP` and `USER-HOOK` read `off` in some scenario that also shows
    `LANE-ENV`, `STATUS` and `CCRC-HOOK` `loaded`.
  - **Route B** (`--setting-sources project`, with the lane env, the status line and ccrc's hooks moving into the
    launch's one `--settings`) when Route A's condition fails and `kit-sources-project` reads every home item `off`.
  - **Neither:** name each home item no scenario switched off. That is a stop for the coordinator, because R7 rules out
    editing the homes.
  - And in every case: whether `--plugin-dir` loads each `KIT-*` part, and whether `--strict-mcp-config` drops
    `USER-MCP` and keeps `KIT-MCP`.
- [ ] **Step 2: Commit.** `docs(kit): wave 0's route for wave 1`

## Deviations found

The programme coordinator holds the issued blocks; this wave used the four numbers below.

- **D-9187** (kit-w0-plugin-dir-flag): `rig.sh`'s launch flag list lacked `--plugin-dir`, so two kit scenarios failed
  `check-scenario`. Added with exactly one value, with a guard row (wave 0, PR #3805).
- **D-9188** (kit-w0-ccrc-hook-no-token): the `CCRC-HOOK` canary has no token of its own in a file: it is ccrc's
  installer's registration of the session hook, read from the hook's capture. A row holds that no kit scenario writes
  the home's settings file or names the session hook; the other canaries are planted once each (wave 0, PR #3805).
- **D-9189** (kit-w0-wait-ready-bypass): the rig's ready wait did not know the permission-bypass footer, so every
  bypass run waited 60 s and noted a failure, which would have left every cell unmeasured. Fixed with a guard row
  before the runs (wave 0, PR #3805).
- **D-9190** (kit-w0-build-census): the plan names the builds as read from the update results; the wave counted the
  binaries the fleet's live sessions execute instead, a departure from the plan's source. Review 4333 F5.
