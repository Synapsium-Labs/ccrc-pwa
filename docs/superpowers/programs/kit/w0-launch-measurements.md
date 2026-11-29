# Kit wave 0: what a launch can switch off and load for one session

**Results note** · 2026-11-29 · Plan: `docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md` (Tasks 2 and 3) ·
Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` §2, §4, §8 wave 0 · Scenarios:
`server/test/delegation-rig/scenarios-overlord/kit-*.json`

## In short

On both builds the fleet runs, every row read the same. **Route B** is the route the rows support: under
`--setting-sources project` every home item the rig can load is off, while the repository's own hook, skill and agent
stay on. **Route A fails**: overriding `enabledPlugins` in the launch's `--settings` switches a home plugin's skill, agent
and hook off and keeps the lane env, the status line and ccrc's hook, but nothing in a launch that keeps the `user`
source switches off the home's own skill, agent or hook. `--plugin-dir` loads a kit package's skill, agent and hook, and
`--strict-mcp-config` with `--mcp-config` drops the home's own tool server and keeps the kit's. **One row is unmeasured
everywhere: a plugin's tool server.** The rig cannot load one at all, not even in today's launch, so Route B's rule holds
on every measured row and the plugin server under Route B is inferred, not measured (§4).

## 1. Builds and runs

The builds are the two the fleet runs most, measured on 2026-11-29 as the number of live Claude Code processes per
installed binary: **2.1.332** (48 processes; also the newest installed build) and **2.1.330** (6). 2.1.331 is installed
and ran no session, so the newest installed build is one of the two and no third build was run. The plan named the
update results as the source; this census measures the same fact directly (what the fleet's sessions execute).

Each scenario ran once per build, by hand, `rig.sh run <build> <scenario> <out-dir>` with the out-dir outside the tree:
ten runs. Every run ended with no failure note and both labels (`k1`, `k1-done`) consumed, so no cell is unmeasured
because a run failed. The leftover check (`rig.sh reap` and the README's three `ls`) printed nothing afterwards. Nothing
from a run is committed.

| Scenario | Launch, beside the permission bypass |
|---|---|
| `kit-baseline` | none (today's launch) |
| `kit-sources-project` | `--setting-sources project` |
| `kit-plugin-override` | `--settings '{"enabledPlugins":{"rig-plugin@rig-market":false}}'` |
| `kit-plugin-dir` | `kit-plugin-override`'s, plus `--plugin-dir <root>/kit-store/kit-pkg` |
| `kit-strict-mcp` | `kit-plugin-dir`'s, plus `--strict-mcp-config --mcp-config <root>/kit-store/kit-pkg/.mcp.json` |

## 2. How each canary is read

Every scenario plants the same canaries (the guard test holds that the five files differ by their launch alone).

| Canary kind | Loaded means |
|---|---|
| Skill, agent (`*-SKILL`, `*-AGENT`) | the token is in a main-thread request the mock received (`reqs/`): the skill and agent listings |
| Tool server (`*-MCP`) | the server's tools are in a request, as `mcp__<server>__card` and its siblings |
| Hook (`*-HOOK`) | the hook's `transcript-snap.mjs` wrote a `PreToolUse` line into its own log directory, named after the token |
| `STATUS` | the status line command wrote its log file, named after the token |
| `LANE-ENV` | the home settings' `env` entry `CCRC_KIT_W0_LANE_ENV` is among the environment names a probe hook recorded; `kit-baseline` is its control |
| `CCRC-HOOK` | ccrc's own session hook, registered in the home settings by ccrc's installer, captured a `PreToolUse` payload |

The one tool call each scenario makes is a scripted `Bash` call of `true`, so every `PreToolUse` hook that is loaded fires.

## 3. The rows

`loaded` and `off` were read on each build separately; the two builds agree on every cell, so one table holds both.

| Canary | baseline | sources-project | plugin-override | plugin-dir | strict-mcp |
|---|---|---|---|---|---|
| `PLUGIN-SKILL` | loaded | off | off | off | off |
| `PLUGIN-AGENT` | loaded | off | off | off | off |
| `PLUGIN-HOOK` | loaded | off | off | off | off |
| `PLUGIN-MCP` | unmeasured | unmeasured | unmeasured | unmeasured | unmeasured |
| `USER-SKILL` | loaded | off | loaded | loaded | loaded |
| `USER-AGENT` | loaded | off | loaded | loaded | loaded |
| `USER-MCP` | loaded | off | loaded | loaded | off |
| `USER-HOOK` | loaded | off | loaded | loaded | loaded |
| `CCRC-HOOK` | loaded | off | loaded | loaded | loaded |
| `LANE-ENV` | loaded | off | loaded | loaded | loaded |
| `STATUS` | loaded | off | loaded | loaded | loaded |
| `REPO-HOOK` | loaded | loaded | loaded | loaded | loaded |
| `REPO-SKILL` | loaded | loaded | loaded | loaded | loaded |
| `REPO-AGENT` | loaded | loaded | loaded | loaded | loaded |
| `KIT-SKILL` | off | off | off | loaded | loaded |
| `KIT-AGENT` | off | off | off | loaded | loaded |
| `KIT-HOOK` | off | off | off | loaded | loaded |
| `KIT-MCP` | off | off | off | unmeasured | loaded |

Notes on the cells:

- **`PLUGIN-MCP`, everywhere, and `KIT-MCP` under `kit-plugin-dir`: unmeasured, because the rig cannot load a plugin's
  tool server.** In `kit-baseline` the plugin's skill, agent and hook load, and its server is absent from every request,
  transcript and pane. A diagnostic run (a temporary scenario, not committed) opened `/mcp` on both builds: it listed one
  server, the home's own, and no plugin server at all, neither the home plugin's nor the `--plugin-dir` package's, and
  only one stub process started. It did so with the plugin's `.mcp.json` in both forms, wrapped in `mcpServers` (the
  committed fixture) and flat (the form the plugins installed on the fleet use). The builds name plugin-server gates
  (`CLAUDE_CODE_SKIP_PLUGIN_MCP_SERVERS`, `allowedPluginMcpServers`/`deniedPluginMcpServers`, and an organisation lock
  that blocks every plugin server when its policy "couldn't be read when last fetched"); the rig sets none of the first
  three, and the mock behind an API key is a plausible reason for the fourth, but which gate holds is not established.
- **`KIT-MCP` under `kit-strict-mcp` is loaded by `--mcp-config`, not by the plugin**: its tools are named
  `mcp__KIT-W0-KIT-MCP-CANARY__*`, with no plugin prefix.
- **`KIT-*` off in the first three scenarios** means only that the package is not on those launches.
- **`LANE-ENV`'s detector is proved by its control**: in `kit-baseline` every probe hook (three) recorded the name; under
  `kit-sources-project` the one probe that ran (the repository's hook) did not.
- **`CCRC-HOOK` under `kit-sources-project`**: ccrc's hook captured no event at all, so a Route B launch with no hook in
  its `--settings` runs with no ccrc hook, as the Overlord's wave 0 measured for its pinned profile (W0-19).

## 4. Route (Task 3)

**Route A fails.** Its condition needs every home plugin part, `USER-SKILL`, `USER-AGENT`, `USER-MCP` and `USER-HOOK` off
in some scenario that also shows `LANE-ENV`, `STATUS` and `CCRC-HOOK` loaded. `kit-plugin-override` meets it for the
plugin's skill, agent and hook, and `kit-strict-mcp` for `USER-MCP`, but `USER-SKILL`, `USER-AGENT` and `USER-HOOK` read
loaded in every scenario that keeps the `user` source, on both builds.

**Route B: chosen, with one row inferred.** Under `kit-sources-project`, on both builds, every home item the rig can load
reads off: `PLUGIN-SKILL`, `PLUGIN-AGENT`, `PLUGIN-HOOK`, `USER-SKILL`, `USER-AGENT`, `USER-MCP` and `USER-HOOK`. The
lane env, the status line and ccrc's hook are off there too, which is why Route B moves them into the launch's one
`--settings`. `PLUGIN-MCP` is unmeasured in every scenario, so the rule is met on every measured row, not on all of them:
that a home plugin's tool server stays off under Route B rests on the plugin not being enabled at all there (its other
three parts are off), not on a reading. The Overlord's wave 0 measured, for its own profile, that a `--settings` file
carrying ccrc's hook makes it fire under pinned sources (W0-15) and that such a file carries the status line (W1 sandbox,
M3); this wave did not re-measure the lane env through `--settings`.

**In every case:**

- `--plugin-dir` loads a kit package's skill, agent and hook on both builds; whether it loads the package's tool server is
  unmeasured (the rig limit above).
- `--strict-mcp-config` drops the home's own tool server (`USER-MCP` off) and keeps the server named by `--mcp-config`
  (`KIT-MCP` loaded), on both builds.
- The repository's own `.claude` hook, skill and agent load under every launch, both routes included.

## 5. Findings for the coordinator

1. **No home item needed editing** (R7): every home item measured is switched off by Route B's launch alone.
2. **A plugin's tool server is a rig blind spot**, so the Overlord sandbox's M8 line "its tool server stays out under
   `--strict-mcp-config`" (W1 sandbox load-path note) is not evidence of the flag's effect: the same fixture's server
   does not load without the flag either.
3. **`wait_ready` did not know ccd's bypass footer** ("bypass permissions on", on both builds), so this wave's first run
   noted `waitReady: no ready prompt` after a 60 s wait on a session whose pane showed the ready prompt. Fixed in this
   wave (⟦D:kit-w0-wait-ready-bypass⟧), and the ten runs above were made after the fix. Any other bypass scenario run on these builds before it
   would carry the same note for the same reason; none was re-read here.
4. **The session hook refused a read-only `claude mcp list`** run against the rig's fixture home, as a write to a Claude
   Code build; reported here, not rerouted.

## Deviations found

Three deviations the plan did not foresee, each with a number from the programme's issued block. The numbers travel in
the wave-done mail, not here, because a number named in a tracked file before its definition reaches a plan on `main`
reds `deviation-refs.test.ts`; the coordinator folds the definitions into the plan's ledger, and the slugs below are
swapped for the numbers after that lands.

- **⟦D:kit-w0-plugin-dir-flag⟧** — `rig.sh`'s `RIG_LAUNCH_FLAGS` did not carry `--plugin-dir`, so `kit-plugin-dir` and `kit-strict-mcp` failed
  `check-scenario`. The flag joins the list with one value per occurrence, as both builds' `--help` describe it, with a
  guard row; the plan's Task 1 file list did not name `rig.sh`.
- **⟦D:kit-w0-ccrc-hook-no-token⟧** — `CCRC-HOOK` carries no in-file token: it is the registration the rig's setup makes with ccrc's installer,
  and a scenario that wrote it would no longer measure the installer's hook. It is read from the hook capture arm, and the
  guard test holds that no kit scenario writes the home settings file or names the session hook. The other seventeen
  canaries are each planted once, as Task 1 Step 1 asks (the marketplace's source copy of the plugin, which mirrors the
  installed cache file for file, is held by its own row and not counted).
- **⟦D:kit-w0-wait-ready-bypass⟧** — `rig.sh`'s `wait_ready` read no ready footer under ccd's permission bypass, so every `scenarios-overlord`
  bypass run timed its wait out and noted a failure, which would have filled every cell `unmeasured`. It now reads
  "bypass permissions on" too, with a guard row.
