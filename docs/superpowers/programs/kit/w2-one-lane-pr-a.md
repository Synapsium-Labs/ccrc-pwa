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
