# Kit wave 0: what a launch can switch off and load for one session

**Results note** · 2026-11-29 · Plan: `docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md` (Tasks 2 and 3) ·
Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` §2, §4, §8 wave 0 · Scenarios:
`server/test/delegation-rig/scenarios-overlord/kit-*.json`

## In short

On the two builds the fleet's live sessions run most, every row read the same. **Route A fails**: overriding
`enabledPlugins` in the launch's `--settings` switches a home plugin's skill, agent and hook off and keeps the lane env,
the status line and ccrc's hook, but none of the measured launches that keep the `user` source switches off the home's
own skill, agent or hook. **The plan's Task 3 rule, as written, lands on Neither**: under `--setting-sources project`
every home item the rig can load reads off, but a home plugin's tool server (`PLUGIN-MCP`) is unmeasured there, and the
rule needs every home item to read off. **The coordinator accepted Route B on an inference**: the plugin's other three
parts read off under project sources and the plugin is not enabled there, so its tool server is taken as off. That row is
owed as a measurement before any live launch (the programme's wave 3). Route B also drops the lane env, the status line
and ccrc's own hook, so carrying each into the launch's one `--settings` is a consequence the next waves owe and measure,
not a result of this wave. `--plugin-dir` loads a kit package's skill, agent and hook. `--strict-mcp-config` with
`--mcp-config` drops the home's own tool server and keeps the server `--mcp-config` names; whether strict mode keeps a
`--plugin-dir` package's own server is not shown (§3).

## 1. Builds and runs

The builds are the two the fleet's live sessions run most, counted from the binaries they execute on 2026-11-29:
**2.1.332** (48 live Claude Code processes; also the newest installed build) and **2.1.330** (6). 2.1.331 is installed
and ran no session, so the newest installed build is one of the two and no third build was run. The plan names the
update results as the source of the builds; this census is a departure from it (⟦D:kit-w0-build-census⟧).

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
**The `LANE-ENV` detector reads environment variable names only** (the probe stub records names, never values), so it
shows whether the entry reached the session, not which value won when two sources set the same name.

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

- **`PLUGIN-MCP`, everywhere, and `KIT-MCP` under `kit-plugin-dir`: unmeasured, because no plugin's tool server reached
  any request in the ten runs.** In `kit-baseline`, on both builds, the home plugin's skill, agent and hook load, and no
  request names its tool server; in `kit-plugin-dir` the package's skill, agent and hook load, and no request names its
  server either. Since the server is missing even where its own plugin demonstrably loads, an absence cannot be read as
  `off`. Why it does not load is not established. The builds' own text names gates on plugin tool servers (environment
  switches that skip them, allowed and denied lists of them, and an organisation lock that blocks them all when its policy
  could not be read); that is a lead for the measurement wave 3 owes, not a reading.
- **`KIT-MCP` under `kit-strict-mcp` is loaded by `--mcp-config`, not by the plugin**: its tools are named
  `mcp__KIT-W0-KIT-MCP-CANARY__*`, with no plugin prefix. That scenario's `--mcp-config` names the package's own
  `.mcp.json`, so it does not show whether `--strict-mcp-config` keeps a `--plugin-dir` package's own tool server. That
  gap sits beside `PLUGIN-MCP`'s and is owed with it.
- **`KIT-*` off in the first three scenarios** means only that the package is not on those launches.
- **`LANE-ENV`'s detector is proved by its control**: in `kit-baseline` every probe hook (three) recorded the name; under
  `kit-sources-project` the one probe that ran (the repository's hook) did not.
- **`CCRC-HOOK` under `kit-sources-project`**: ccrc's hook captured no event at all, so a Route B launch with no hook in
  its `--settings` runs with no ccrc hook, as the Overlord's wave 0 measured for its pinned profile (W0-19).

## 4. Route (Task 3)

**Route A fails.** Its condition needs every home plugin part, `USER-SKILL`, `USER-AGENT`, `USER-MCP` and `USER-HOOK` off
in some scenario that also shows `LANE-ENV`, `STATUS` and `CCRC-HOOK` loaded. `kit-plugin-override` meets it for the
plugin's skill, agent and hook, and `kit-strict-mcp` for `USER-MCP`, but `USER-SKILL`, `USER-AGENT` and `USER-HOOK` read
loaded in every measured scenario that keeps the `user` source, on both builds. No launch tried a `--settings` key aimed
at the home's own skills, agents or hooks.

**As written, the rule lands on Neither.** Route B needs `kit-sources-project` to read every home item off. On both
builds it reads off `PLUGIN-SKILL`, `PLUGIN-AGENT`, `PLUGIN-HOOK`, `USER-SKILL`, `USER-AGENT`, `USER-MCP` and `USER-HOOK`,
but `PLUGIN-MCP` reads unmeasured there, and an unmeasured cell is never off. So the rule's condition for Route B is not
met, and the home item no scenario switched off by a reading is the home plugin's tool server.

**The coordinator accepted Route B on an inference** (a recorded call on review 4333's first finding): under project
sources the plugin is not enabled and its other three parts read off, so its tool server is taken as off. The row stays
owed as a measurement before any live launch, in the programme's wave 3.

**What Route B owes, not what it measured.** Under `kit-sources-project` the lane env, the status line and ccrc's own
hook read off too. Route B's answer is to carry each into the launch's one `--settings`; no scenario here ran that
combination, so it is a consequence the next waves owe: move each into `--settings`, then measure that each arrives, the
lane env with its value and not only its name (this wave's detector reads names only). The Overlord's wave 0 measured, for
its own profile, that a `--settings` file carrying ccrc's hook makes it fire under pinned sources (W0-15) and that such a
file carries the status line (W1 sandbox, M3); that is a different profile, and the lane env was not measured through
`--settings` at all.

**In every case:**

- `--plugin-dir` loads a kit package's skill, agent and hook on both builds; whether it loads the package's tool server is
  unmeasured (§3).
- `--strict-mcp-config` drops the home's own tool server (`USER-MCP` off) and keeps the server `--mcp-config` names
  (`KIT-MCP` loaded), on both builds. Whether it keeps a `--plugin-dir` package's own server is not shown (§3).
- The repository's own `.claude` hook, skill and agent load under every launch, both routes included.

## 5. Findings for the coordinator

1. **No home item needed editing** (R7): every home item read here is switched off by Route B's launch alone; the home
   plugin's tool server is inferred off, not read (§4).
2. **Owed by the next waves under Route B**: the lane env, the status line and ccrc's own hook, each carried into the
   launch's one `--settings` and measured arriving, the lane env by value (§4); and the home plugin's tool server, and a
   `--plugin-dir` package's own server under `--strict-mcp-config`, measured before any live launch (§3).
3. **A plugin's tool server is a rig blind spot**, so the Overlord sandbox's M8 line "its tool server stays out under
   `--strict-mcp-config`" (W1 sandbox load-path note) is not evidence of the flag's effect: in this wave's `kit-baseline`,
   a plugin fixture of the same shape loads its other parts with no strict flag and its server still reaches no request.
4. **`wait_ready` did not know ccd's bypass footer** ("bypass permissions on", on both builds), so this wave's first run
   noted `waitReady: no ready prompt` after a 60 s wait on a session whose pane showed the ready prompt. Fixed in this
   wave (⟦D:kit-w0-wait-ready-bypass⟧), and the ten runs above were made after the fix. Any other bypass scenario run on
   these builds before it would carry the same note for the same reason; none was re-read here.
5. **The session hook refused a read-only `claude mcp list`** run against the rig's fixture home, as a write to a Claude
   Code build; reported here, not rerouted.

## Deviations found

Four departures the plan did not foresee, each with a number from the programme's issued block. The numbers travel in
mail, not here, because a number named in a tracked file before its definition reaches a plan on `main` reds
`deviation-refs.test.ts`; the coordinator folds the definitions into the plan's ledger, and the slugs below are swapped
for the numbers after that lands.

- **⟦D:kit-w0-plugin-dir-flag⟧** — `rig.sh`'s `RIG_LAUNCH_FLAGS` did not carry `--plugin-dir`, so `kit-plugin-dir` and
  `kit-strict-mcp` failed `check-scenario`. The flag joins the list with one value per occurrence, as both builds' `--help`
  describe it, with a guard row; the plan's Task 1 file list did not name `rig.sh`.
- **⟦D:kit-w0-ccrc-hook-no-token⟧** — `CCRC-HOOK` carries no in-file token: it is the registration the rig's setup makes
  with ccrc's installer, and a scenario that wrote it would no longer measure the installer's hook. It is read from the
  hook capture arm. The guard test holds that no kit scenario's launch file lands on the fixture config's settings file
  (before or after a config swap) by any `in` value or path spelling, and that no kit scenario names the session hook. The
  other seventeen canaries are each planted once in the whole scenario, as Task 1 Step 1 asks (the marketplace's source
  copy of the plugin, which mirrors the installed cache file for file, is held by its own row and not counted).
- **⟦D:kit-w0-wait-ready-bypass⟧** — `rig.sh`'s `wait_ready` read no ready footer under ccd's permission bypass, so every
  `scenarios-overlord` bypass run timed its wait out and noted a failure, which would have filled every cell
  `unmeasured`. It now reads "bypass permissions on" too, with a guard row.
- **⟦D:kit-w0-build-census⟧** — the builds were chosen by counting the binaries the fleet's live sessions execute, not
  from the update results the plan names (§1). Ledgered by the coordinator on the ledger branch.
