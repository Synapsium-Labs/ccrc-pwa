# Effortless install: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement your wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** One command on Linux or macOS takes a newcomer from nothing to their first Claude session running on a project.
The installer asks once, installs what is missing, brings a private Node, installs a prebuilt per-platform bundle, sizes
Overlord's limits to the machine, and finishes in the terminal.

**Architecture:** Ten build waves, each one pull request. Four lanes run side by side: sizing, release bundles and the
private Node, the bootstrap's survey, and the terminal finish. Then the bootstrap's install step joins them, the first-run
screen and doctor's WARNs follow, and the proof on clean machines closes the programme. Every decision sits in one owner:
the sizing values in one pure decider (`shared/sizing.mjs`), the Node a process runs in one shim (`ccrc-node`), the asset a
box takes in one picker per side, the setup record in one writer (`ccrc setup`), and the first-run steps in one server
decider (`firstRunOf`).

**Tech stack:** bash (the 3.2 subset for `install.sh` and `ccd/lib/private-node.sh`, 4.4+ for `ccd/ccrc`), Node ES
modules (`shared/*.mjs`, `deploy/*.mjs`), TypeScript (server, PWA), GitHub Actions, vitest, node-pty for terminal-driven
tests, Docker with systemd as PID 1 for the Linux end-to-end legs.

**Spec:** `docs/superpowers/specs/2026-12-05-effortless-install-design.md`. Until the ledger pull request #4406 lands, read it
with `git show origin/ledger/effortless-install:docs/superpowers/specs/2026-12-05-effortless-install-design.md`. Programme
ledger: `docs/superpowers/programs/effortless-install.md`, from the same branch. Measured against `main` at `b64c781a00`.

## In short

- **Ten build waves (2 to 11) after this plan (wave 1).** Eight map to tickets the programme already has. Two need new
  tickets, which the coordinator adds on the plan record (section 2):
  - `bundles-1` splits into `bundles-1` (the release builds, checksums and attests the bundles) and a new `bundles-2` (the
    updater picks its own bundle, and nothing builds on the box).
  - The bootstrap epic gains `bootstrap-3` (the private Node, its shim and its fetcher).
- **The sizing decider is `shared/sizing.mjs`**, a pure function with a `.d.mts` twin, in the shape of
  `shared/model-suggest.mjs`. `deploy/sizing-op.mjs` measures the machine and writes `~/.ccrc/sized.env`. Every reader takes
  the values through the one settings reader, `_ccrc_knob`, which gains a `sized` layer below `ccrc.env` and above the
  default. The server reads the result only through `box-settings.json`'s new `sized` source word. `deriveCap` is
  unchanged: it reads the session slice's limit from the cgroup, so a derived slice limit reaches it as a measured fact and
  nothing recomputes it.
- **Bundles keep every old reader working.** Line 1 of `SHA256SUMS` stays the platform-free tarball's line, byte for byte,
  so every installed updater and every older `install.sh` still read the release they read today. Bundles and `install.sh`
  follow as extra lines. Each bundle is `ccrc-<tag>-<goos>-<goarch>.tar.gz`, built on a native runner with the pinned Node
  (`deploy/node-pin.env`), and attested in its own step. The verifier gains `--subject`.
- **A bundle is taken only by a box that runs the private Node.** A bundle's `node-pty` is compiled for the pinned Node's ABI,
  so the private Node follows the release's pin exactly (D-9446). A box on its own Node keeps the platform-free tarball and
  `npm ci`, as today (D12).
- **The first account is the roster's seeded `claude` row.** The terminal finish signs it in with Claude Code's own
  `auth login`, because `ccrc account auth-start` refuses both the upstream row and macOS (D-9449).
- **The proof runs off the pull-request path.** It is a called workflow, `install-e2e.yml`, in the daily run, a dispatched
  full run and the stable gate. It gates promotion through `full-suite` and uploads the timings to the promoted release.

## Global constraints

Every wave's requirements include these.

- The repository is public. No private names, hosts, lane names or home paths in code, fixtures, docs, commits or pull
  requests. Fixtures use `lane-a`, `project-a`, `the fleet box`.
- Node floor `>=22.16.0`, identical in all three `package.json` files. The private Node pin is a 22.x release at or above it
  (`node-floor.test.ts` gains that case in wave 4).
- `install.sh` and `ccd/lib/private-node.sh` stay in the bash 3.2 subset, because a Mac runs them before Homebrew bash
  exists. `ccd/ccrc` and `ccd/ccd` keep bash 4.4+.
- The console's account gate (`server/src/accounts/gate.ts`) does not change (D14). Sign-in happens in the terminal.
- An installed box sees no change from an update until its operator opts in (D8, D12):
  - no `sized.env` is written on the update of a box that was never sized;
  - no private Node is fetched or switched on without `ccrc update --private-node`;
  - line 1 of `SHA256SUMS` is unchanged, so an old updater reads the same asset.
- Supported platforms:
  - Ubuntu 22.04+, Debian 12+, Fedora 40+ and RHEL-family 9+ (dnf);
  - macOS 14+ on Apple silicon, through the bundle;
  - macOS 14+ on Intel, through the platform-free tarball and the private Node.
  - Anything else is refused at the survey, by name, with the package list.
- Bundle and platform names are Go's `<goos>-<goarch>`: `linux-amd64`, `linux-arm64`, `darwin-arm64`. Node's own names
  (`linux-x64`, `linux-arm64`, `darwin-arm64`, `darwin-x64`) appear only inside the fetcher.
- Each bundle reserves `core/bin/<goos>-<goarch>/ccrc-core` for the Go core (`bundle.json`'s `"core": null`), and nothing
  is built for it.
- New verbs answer to both names: `ccrc setup` and `overlord setup`, `ccrc sizing` and `overlord sizing`.
- `setup` and `sizing apply` are the operator's. Each refuses inside a Claude Code session (`CLAUDECODE` set) and inside a
  `cc-*` pane, and is a forbidden row for sessions (the classifier, the child deny list, and, for `setup`, the account deny
  rules).
- Tests run through `ccrc test -- <command>`, in fixture HOMEs only. No test runs `ccd`, `ccrc` or an account verb against
  the live home.
- Every new guard ships with a test that goes red when the guard is deleted (mutation-table discipline, measured).
- A wave that edits `deploy/build-release.sh`, a release workflow, `ccd/install-session-hooks.sh` or `deploy/deploy.sh` names
  it in its pull request body, because the unmerged Go core and Windows branches edit those files too.
- Code comments cite by anchor (`# @anchor name`), never by line number.
- Task notes go in `docs/superpowers/programs/effortless-install/<ticket>.md`. No wave edits the ledger.

## Review focus

These are the inputs most likely to bite a person, and no single wave's happy path covers them. Each has its test in the
named wave.

1. **Re-running the one command after an interruption** (Ctrl-C during the package install, or after the no-`sudo` stop).
   It finishes the install. It downloads nothing twice, adds no second profile line, and never uses a `.partial` download.
   Wave 8, test `rerun after interrupt converges`.
2. **An installed fleet box updating onto these releases.** Its updater reads line 1 and takes the platform-free tarball. It
   keeps its Node and gains no `sized.env`, so its effective settings are byte-identical before and after. Waves 3, 4, 5 and
   6.
3. **The repository URL a person pastes.** For example `https://github.com/o/r` without `.git`, a trailing slash, the
   `git@` form, a non-GitHub host, or a private repository with GitHub skipped. GitHub forms are normalised to the accepted
   grammar. Anything else is refused with the reason, and the question is asked again. Wave 9.
4. **A failed or tampered download** (Node, bundle, `install.sh`). A digest mismatch refuses by name, and a partial file is
   never extracted or flipped to. Waves 5, 6 and 8.
5. **A new shell after the install** (`~/.local/bin` not on `PATH`, or Homebrew's `bin` behind `/bin` on a Mac). The profile
   line makes `overlord` and the right `bash` resolve in a fresh login shell. It is written once and never duplicated. Wave
   8.

## 1. What the code says (measured at `b64c781a00`)

These facts drive the plan's choices. Function names are in `ccd/ccrc` unless another file is named.

| Area | Fact |
|---|---|
| Release build | `deploy/build-release.sh` builds one platform-free tarball. It installs no `node_modules`; the box runs `npm ci --omit=dev` in `_inst_tree`'s "(4) THE DEPS". `SHA256SUMS` is one line, pinned by `build-release.test.ts` F4a (91 bytes or fewer). |
| Release readers of `SHA256SUMS` | `_upd_resolve`, `install.sh --release`, `release-main.sh`'s `judge`, and `release-artifact.sh` `record`/`verify`. All four read or demand exactly one line. The first two read line 1 only, so extra lines are safe for them. The last two need changing. |
| Version from name | `_upd_resolve` derives `UPD_VERSION` by stripping `ccrc-` and `.tar.gz` from line 1's name. A platform suffix there would break the `--to` bind, so bundles must never be line 1. |
| Provenance | `deploy/verify-provenance.mjs` checks the subject name `ccrc-${tag}.tar.gz` (`subjectFailure`). It filters the subjects, so a multi-subject bundle passes. The updater runs the INSTALLED tree's verifier. |
| Attest glob | Both release workflows attest `release-out/ccrc-*.tar.gz`. That glob would also match bundles, so wave 4 narrows it to the exact tarball name. |
| Runners | Linux jobs run on `ubuntu-24.04`. macOS jobs run on `macos-latest`, measured as Apple silicon. No workflow uses `ubuntu-24.04-arm` yet. |
| Node in units | Every unit, plist and bash call site resolves `node` through `PATH` (`/usr/bin/env node`, or bare `node` at about 40 places in `ccd/ccrc`). There is no recorded Node path anywhere. |
| Env layering | `_ccrc_knob` reads the environment, then `ccrc.env`, then the default, and reports `KNOB_FROM`. The test-box overlay (`TB_OVERLAY_KEYS`, `~/.ccrc/testbox.env`) is the existing precedent for a file read below `ccrc.env`. Box-wide test keys are file-only (`TBOXWIDE` in `ccd/ccrc-test`). |
| Sizing readers | Slice limits are rendered by `_inst_slice_limits` into `app-claude-session.slice.d/limits.conf`. Pane-scope values are hard-coded in `ccd/ccd-cap-scopes` (`MemoryHigh=8G MemoryMax=12G MemorySwapMax=2G`) with no knob. Heavy slots come from `_test_knobs`, graph values from `_graph_knobs` (the budget is rendered into the graph unit) and the sweep batch from `_upd_sweep_knobs`. |
| Run cap | `server/src/coord/caps.ts#deriveCap` is L1. Its slice limit comes from the agent's cgroup read (`agent/src/pressure.ts`), never from `CCRC_SESSION_SLICE_MEMORY_MAX`. |
| Install spine | `CCRC_INST_SPINE` is one ordered list, run by both `cmd_install` and `cmd_update`. `~/.ccrc/installed` is written last, by `_inst_installed`, so it is absent during a box's first install. |
| Doctor | `_check_gh_auth` FAILs when `gh` is missing, not signed in, or lacks the `repo` scope. `_check_git_email` FAILs by design. Install's exit code is doctor's. |
| Accounts | A fresh roster is one `upstream` row, `claude`, from `deploy/accounts.default.json`. `_acct_auth_start` refuses the upstream row and macOS. Claude Code's `auth login --claudeai` (the same call `ccd-account-auth`'s `_auth_login` makes) signs in the row's config home directly. |
| Projects and start | `ccd project-add --name <n> (--url <u>\|--empty)` accepts only `https://github.com/<o>/<r>.git` or `git@github.com:<o>/<r>.git`. It never leaves a half-added project. `ccd enable <wrapper> <project>` starts the session that `POST /api/sessions` starts. |
| First run | `pwa/src/screens/FleetScreen.tsx` already draws a `.first-run` empty state ("No sessions yet"). No stored fact says a session has ever run. `continuity_starts` (one row per start hook) has one writer and no deleter. |
| CI | There is no container, systemd-in-CI or install end-to-end job today. `macos.yml` is the precedent for a called workflow in `full-suite`'s `needs`. |

## 2. Waves, tickets and order

| Wave | Ticket (epic) | Pull request | Spec |
|---|---|---|---|
| 1 | `plan-1` (plan) | this plan | all |
| 2 | `sizing-1` (sizing) | the sizing decider, `sized.env`, the `sized` layer, the pane-scope keys, doctor's view | §2.6 |
| 3 | `sizing-2` (sizing) | `overlord sizing` and `sizing apply`; installed boxes unchanged until apply | §2.6, §5 |
| 4 | `bundles-1` (bundles) | the release builds, checksums and attests the three bundles and `install.sh`; the Node pin | §2.3, §2.1 (D11) |
| 5 | **`bootstrap-3`** (bootstrap, new) | the private Node: the pin's fetcher, the `ccrc-node` shim, every call site, `update --private-node` | §2.4 (Node), D5, D12 |
| 6 | **`bundles-2`** (bundles, new) | the updater picks its own bundle; no `npm ci` with a bundle; the code-map venv off the install path | §2.3, §2.8, D10 |
| 7 | `bootstrap-1` (bootstrap) | the pipe-safe bootstrap, the survey, the one plan, the one consent, `--yes` | §2.1, §2.2, §2.4 (asked once) |
| 8 | `bootstrap-2` (bootstrap) | packages in one `sudo`, linger, the profile line, Node and bundle fetch, Claude Code, the hand-off and the finish call | §2.4, D13 |
| 9 | `finish-1` (finish) | `overlord setup`: Claude, GitHub, git identity, the first project, the first session, the address | §2.5, §2.7 (command) |
| 10 | `finish-2` (finish) | the first-run screen and its server read; doctor's first-session WARNs | §2.7, §2.5 (doctor) |
| 11 | `proof-1` (proof) | the end-to-end install jobs, the fallback and pipe cases, and the timed runs recorded with the release | §5 |

**Plan record changes for the coordinator.**
- Add `bundles-2` to the bundles epic, at the checkpoint `bundles-start`.
- Add `bootstrap-3` to the bootstrap epic, at the checkpoint `bootstrap-converges`.
- `bundles-1` keeps its title's first half, "Build, checksum and attest the per-platform bundles". "The updater picks its
  own" moves to `bundles-2`.

```mermaid
flowchart LR
  W1["1 plan"] --> W2["2 sizing-1"]
  W1 --> W4["4 bundles-1"]
  W1 --> W7["7 bootstrap-1"]
  W1 --> W9["9 finish-1"]
  W2 --> W3["3 sizing-2"]
  W4 --> W5["5 bootstrap-3"]
  W5 --> W6["6 bundles-2"]
  W2 --> W10["10 finish-2"]
  W9 --> W10
  W5 --> W8["8 bootstrap-2"]
  W6 --> W8
  W7 --> W8
  W9 --> W8
  W3 --> W11["11 proof-1"]
  W8 --> W11
  W10 --> W11
```
*Figure 1. Wave order. An arrow means "merged before the next one is dispatched". Waves 2, 4, 7 and 9 start together once this
plan lands.*

**Why this order.**
- Wave 5 needs wave 4's `deploy/node-pin.env`.
- Wave 6 needs wave 4's bundles and wave 5's private-Node fact, because the picker's rule is "private Node, supported
  platform, row present".
- Wave 8 is the join. The bootstrap fetches the Node through wave 5's fetcher and the bundle by wave 6's name grammar, asks
  through wave 7's consent, and ends by calling wave 9's `ccrc setup`.
- Wave 10 reads wave 9's setup record through the contract fixed in section 11, so it could start beside wave 9. It waits for
  waves 2 and 9 only because all three add rows to doctor's check table and to `ccd/ccrc`'s verb lists.
- Wave 11 proves the whole path, so it comes last.

**Collisions and side-by-side safety.**

| Pair | Shared file | How it is kept safe |
|---|---|---|
| 2 and 5 | `ccd/ccrc` (`CCRC_INST_SPINE`; `ccrc-install-versioned.test.ts`'s order pin) | Different steps (`_inst_sizing` after `_inst_env`, `_inst_private_node` before `_inst_tree`). The second to land merges `origin/main` under clause 16's conflict trigger. |
| 3 and 9 | `ccd/ccrc`'s verb table and help; `server/src/coord/approvalguard.ts`'s forbidden row; `shared/api.ts`'s child deny | One-line additions each. The second to land absorbs. |
| 4 and 6 | `ccd/ccrc-update-fetch` tests | Wave 4 changes no updater code; it only adds a fixture `SHA256SUMS` with extra lines to prove the old reader still takes line 1. |
| 7 and 8 | `install.sh` | Sequential (8 after 7). |
| 4 | `deploy/build-release.sh`, `release-main.yml`, `release.yml`, `build-release.test.ts` | Go core collision; named in the PR body. |
| 5 | `deploy/deploy.sh`, `ccd/install-session-hooks.sh` (if the hook's `node` call is placed there) | Go core and Windows collision; named in the PR body. |

## 3. Wave 2: the sizing decider (`sizing-1`)

**Files.**
- Create:
  - `shared/sizing.mjs` (L0, imports nothing);
  - `shared/sizing.d.mts`;
  - `deploy/sizing-op.mjs` (measures the machine, writes the file);
  - `server/test/sizing-decider.test.ts`;
  - `server/test/sizing-layer.test.ts`.
- Modify:
  - `ccd/ccrc`:
    - `_ccrc_knob`'s `sized` layer;
    - `CCRC_SETTINGS` and `BOX_SETTINGS_TABLE` (three new keys);
    - a new spine step `_inst_sizing` after `_inst_env`;
    - `_set_row_json`'s source word.
  - `ccd/lib/ccrc-settings.sh`, regenerated through `deploy/gen-settings-lib.mjs`.
  - `ccd/ccd-cap-scopes`: it sources the installed settings library and reads the three pane keys.
  - `ccd/ccrc-doctor-checks`: a new `sizing` row in the table and `_check_sizing`.
  - `shared/api.ts`: `BOX_SETTING_TABLE` rows, and `BOX_SETTING_SOURCES` gains `sized`.
  - `deploy/ccrc.env.example`.
  - The PWA box-settings card's words for the `sized` source.
  - Tests that pin today's literals:
    - `cap-scopes.test.ts`;
    - `census-w5/paneScopes.test.ts`;
    - `ccrc-settings-census.test.ts`;
    - `box-settings-table.test.ts`;
    - `ccrc-install-versioned.test.ts` (the spine order).

**Interfaces.**

```ts
// shared/sizing.d.mts
export const SIZED_KEYS: readonly ['CCRC_SESSION_SLICE_MEMORY_MAX', 'CCRC_SESSION_SLICE_SWAP_MAX',
  'CCRC_PANE_SCOPE_MEMORY_HIGH', 'CCRC_PANE_SCOPE_MEMORY_MAX', 'CCRC_PANE_SCOPE_SWAP_MAX',
  'CCRC_TEST_HEAVY_SLOTS', 'CCRC_GRAPH_MAX_WORKERS', 'CCRC_GRAPH_BUDGET', 'CCRC_SWEEP_BATCH'];
export type SizedKey = (typeof SIZED_KEYS)[number];
export interface SizingMachine { memTotalBytes: number; cores: number; swapTotalBytes: number; os: 'linux' | 'darwin' }
/** value is a systemd size ("14G", "512M", "0") or a count ("2"); null = not applicable on this OS. term says why. */
export interface SizedValue { value: string | null; term: string }
export type Sizing =
  | { kind: 'measured'; machine: SizingMachine; values: Record<SizedKey, SizedValue> }
  | { kind: 'unmeasured'; why: 'read-failed' };
export function deriveSizing(m: SizingMachine): Sizing;
/** The sized.env body: a generated header, a `# machine …` line, then per applicable key a `# term <KEY> <words>` line and `KEY=value`. */
export function sizedEnvText(s: Extract<Sizing, { kind: 'measured' }>): string;
```

- `deploy/sizing-op.mjs derive [--json]` prints the derived values for this machine. It measures:
  - memory with `os.totalmem()`;
  - cores with `os.availableParallelism()`;
  - swap from `SwapTotal` in `/proc/meminfo`, and 0 on darwin.
- `deploy/sizing-op.mjs write <path>` writes `sizedEnvText` atomically (temp file, then rename). It exits 3 on
  `unmeasured`.
- In bash, `_ccrc_knob <KEY> <default> [file]` keeps its call shape. When neither the environment nor `ccrc.env` names a key
  in `SIZED_KEYS`, it reads `~/.ccrc/sized.env` (`CCRC_SIZED_FILE`) by recursing on that file, as the test-box overlay does,
  and sets `KNOB_FROM=sized`. In `file` mode, which box-wide keys use, the order is `ccrc.env`, then `sized.env`, then the
  default (D-9448).

**The formulas** (the builder's choice within §2.6, fixed here so the table is decidable). Work in GiB, with
`mem = floor(memTotalBytes / GiB)`:

| Key | Linux | darwin |
|---|---|---|
| reserve (not emitted) | `max(2, ceil(mem / 8))` | — |
| `CCRC_SESSION_SLICE_MEMORY_MAX` | `mem − reserve` G | null |
| `CCRC_SESSION_SLICE_SWAP_MAX` | `min(floor(swap GiB), floor(sliceMax / 4))` G, `0` when no swap | null |
| `CCRC_PANE_SCOPE_MEMORY_MAX` | `min(clamp(floor(mem / 8), 2, 12), sliceMax)` G | null |
| `CCRC_PANE_SCOPE_MEMORY_HIGH` | `max(1, floor(paneMax × 2 / 3))` G | null |
| `CCRC_PANE_SCOPE_SWAP_MAX` | `min(2048, paneMax × 256)` M, written `2G` when 2048 | null |
| `CCRC_TEST_HEAVY_SLOTS` | `clamp(min(floor(cores / 8), floor(mem / 16)), 1, 8)` | same |
| `CCRC_GRAPH_MAX_WORKERS` | `clamp(floor(cores / 4), 1, 8)` | same |
| `CCRC_GRAPH_BUDGET` | same as workers | same |
| `CCRC_SWEEP_BATCH` | `clamp(floor(cores / 3), 1, 10)` | same |

On the large box (128 GiB installed, about 125 GiB reported, 16 cores), this keeps today's per-session values and every count
(12G, 8G, 2G, 2, 4, 4, 5). It does not keep the slice limit (D-9447).

- [ ] **Step 1: Write the decider's table test, red first** (`server/test/sizing-decider.test.ts`).
  - Use `it.each` rows of `[label, memGiB, cores, swapGiB, os, expected]`, where `expected` lists the nine values in
    `SIZED_KEYS` order (`null` for not applicable):

    | label | mem GiB | cores | swap GiB | os | expected |
    |---|---|---|---|---|---|
    | `4 GiB` | 4 | 2 | 0 | `linux` | `['2G','0','1G','2G','512M','1','1','1','1']` |
    | `16 GiB` | 16 | 4 | 4 | `linux` | `['14G','3G','1G','2G','512M','1','1','1','1']` |
    | `64 GiB` | 64 | 16 | 8 | `linux` | `['56G','8G','5G','8G','2G','2','4','4','5']` |
    | `128 GiB` | 128 | 32 | 8 | `linux` | `['112G','8G','8G','12G','2G','4','8','8','10']` |
    | `large box` | 125 | 16 | 8 | `linux` | `['109G','8G','8G','12G','2G','2','4','4','5']` |
    | `Mac 16 GiB` | 16 | 8 | 0 | `darwin` | `[null,null,null,null,null,'1','2','2','2']` |

  - Add a boundary block:
    - `memTotalBytes` of 0 or `NaN` and `cores` of 0 answer `{kind:'unmeasured', why:'read-failed'}`;
    - no derived memory value is ever at or above `mem`;
    - `paneMax ≤ sliceMax` holds on every row;
    - every `term` is non-empty.
  - Add a purity scan copied from `coord-caps-policy.test.ts`'s: no `import`, no `Date`, no `process`.
  - Add a `sizedEnvText` case: the darwin row omits the five null keys.
- [ ] **Step 2: Run it.** `ccrc test -- ./node_modules/.bin/vitest run test/sizing-decider.test.ts` (from `server/`). Expected: FAIL,
  module not found.
- [ ] **Step 3: Implement `deriveSizing` and `sizedEnvText`** in `shared/sizing.mjs` to the formulas above. Write
  `shared/sizing.d.mts`. Step 2's command passes.
- [ ] **Step 4: Write the layer test, red first** (`server/test/sizing-layer.test.ts`). It sources `ccd/ccrc`'s knob reader in a
  fixture HOME, as `ccrc-settings-carveouts.test.ts` does, and pins:
  - a key named only in `sized.env` reads `from sized`;
  - `ccrc.env` beats `sized.env`;
  - the environment beats both, except for a `TBOXWIDE` key, which ignores it;
  - a malformed `sized.env` line refuses that key exactly as a malformed `ccrc.env` line does;
  - `SIZED_KEYS` equals the bash list, read from both files, in both directions.
- [ ] **Step 5: Implement the `sized` layer** in `_ccrc_knob`, and add the three `CCRC_PANE_SCOPE_*` keys (defaults `8G`,
  `12G`, `2G`) to:
  - `CCRC_SETTINGS`;
  - `BOX_SETTINGS_TABLE`;
  - `BOX_SETTING_TABLE`;
  - `ccrc.env.example`.

  Regenerate the library. Change `ccd/ccd-cap-scopes` to source `~/.local/libexec/ccrc/ccrc-settings.sh` and pass the three
  knob values to `set-property`. Update `cap-scopes.test.ts`'s `SET` to come from the defaults, plus one case with a
  planted `sized.env`.
- [ ] **Step 6: Add `_inst_sizing`** to the spine after `_inst_env`.
  - When `~/.ccrc/sized.env` exists, it rewrites the file through `deploy/sizing-op.mjs write`, so a sized box re-derives on
    every update.
  - On a first install it writes the file. `cmd_install` decides "first install" once, before the spine runs, as `INST_FRESH`:
    none of `~/.ccrc/installed`, the build stamp or `~/ccrc` exists. A box placed by `deploy.sh` has no `installed` record
    but has the stamp and `~/ccrc`, so it is never read as fresh.
  - Otherwise it writes nothing.
  - It never touches `ccrc.env`, and a `derive` failure is a degraded step, not a die.

  Tests, in `ccrc-install-tree.test.ts`'s fresh box and an installed-box fixture:
  - a fresh install writes `sized.env`;
  - an installed box without one gains none;
  - a `deploy.sh`-style box (stamp and tree, no `installed`) gains none;
  - a sized box's file is rewritten;
  - the spine order pin is updated.
- [ ] **Step 7: Add `_check_sizing`** to `ccd/ccrc-doctor-checks`. Its lines:
  - `PASS sizing: sized (9 values from sized.env)`;
  - `PASS sizing: not sized: <n> values would change; run overlord sizing`;
  - `PASS sizing: not sized, nothing would change`;
  - `WARN sizing: sized.env unreadable`, with remedy `overlord sizing apply`.
  - On darwin it lists only the four counts.

  Test it in a doctor fixture. Then add `sized` to `BOX_SETTING_SOURCES` and to the PWA card's words, and update
  `box-settings-table.test.ts`.
- [ ] **Step 8: Commit** (one commit per step pair is fine), then run the docs and guard suites:
  - `ccrc-settings-census`;
  - `ccrc-settings-lib`;
  - `install-census`;
  - `single-definition`;
  - `anchors`.

## 4. Wave 3: sizing for installed boxes (`sizing-2`)

**Files.**
- Modify:
  - `ccd/ccrc`: `cmd_sizing`, the verb table and help;
  - `server/src/coord/approvalguard.ts`: the forbidden row beside `ccrc update, rollback or rollout`;
  - `shared/api.ts`: `childDenyRules`, the same heads as `update`;
  - `CLAUDE.md`: the SAFETY list gains `sizing apply`.
- Create: `server/test/ccrc-sizing.test.ts`.

**Interfaces.**
- `ccrc sizing` (and `overlord sizing`) prints one row per applicable key: the key, the value now, its source, the derived
  value and the term. Exit 0. A `--json` flag prints the same rows as JSON. It is read-only and any session may run it.
- `ccrc sizing apply`:
  - It is operator-only (`_ccrc_operator_only "sizing apply"`).
  - It writes `sized.env` through `deploy/sizing-op.mjs write` and prints each changed key's from, to and why.
  - It re-renders only through the existing apply paths: `_inst_slice_limits` and `_inst_graph_service`, then
    `systemctl --user daemon-reload` (Linux).
  - It restarts nothing. Pane scopes take the new values at the cap-scopes timer's next pass, for scopes it has not yet
    capped.

- [ ] **Step 1: Red test — an installed box is unchanged by an update.** Install the fixture box from a tree that predates
  `_inst_sizing` (planted `~/.ccrc/installed`, no `sized.env`). Snapshot `ccrc settings --json`. Run the update spine of the
  new tree, and assert the snapshot is byte-identical and `sized.env` is absent.
- [ ] **Step 2: Red test — `sizing apply`.**
  - On the same box: the values move to `from sized`, the slice drop-in is re-rendered, `daemon-reload` is called once (the
    `systemctl` recorder), and no `restart` or `try-restart` is recorded.
  - Refused with `CLAUDECODE=1`.
  - A pinned key in `ccrc.env` keeps its value and `from file`.
- [ ] **Step 3: Implement `cmd_sizing`**, the verb row and the forbidden rows.
  - In `approvalguard.test.ts`, add refusal cases for `ccrc sizing apply` and `overlord sizing apply`. Add an allowed case
    for bare `ccrc sizing` there too, and in `server/test/fixtures/account-deny/must-allow.json`.
  - Mutation: delete the forbidden row and the refusal cases go red.
- [ ] **Step 4: Run** `ccrc-sizing`, `approvalguard*`, `account-deny`, and every suite that reads `CLAUDE.md` (find them with
  `grep -l CLAUDE.md server/test/*.ts`). Commit.

## 5. Wave 4: the release builds the bundles (`bundles-1`)

**Files.**
- Create:
  - `deploy/node-pin.env`;
  - `server/test/node-pin.test.ts`;
  - `server/test/build-release-bundle.test.ts`.
- Modify:
  - `deploy/build-release.sh` (new `--bundle <goos-goarch>` mode);
  - `deploy/release-artifact.sh` (`compose`; `record`/`verify` for the multi-file hand-over);
  - `deploy/release-main.sh` (`judge` reads line 1 of a multi-line base; `publish` uploads every asset);
  - `deploy/verify-provenance.mjs` (`--subject`);
  - `.github/workflows/release-main.yml` and `release.yml` (the `bundle` matrix job; publish attests twice);
  - `server/test/build-release.test.ts` (F4a becomes "line 1"; the W26-Y pins for the new hand-over);
  - `release-artifact.test.ts`;
  - `release-main.test.ts`;
  - `release-job-boundary.test.ts`;
  - `verify-provenance.test.ts`;
  - `node-floor.test.ts`;
  - `ccrc-update-fetch.test.ts` (one case only, see step 7).

**Interfaces.**
- `deploy/node-pin.env` holds plain `KEY=value` lines, with no shell code:
  - `CCRC_NODE_VERSION=22.<y>.<z>`;
  - `CCRC_NODE_SHA256_linux_x64`, `CCRC_NODE_SHA256_linux_arm64`, `CCRC_NODE_SHA256_darwin_arm64` and
    `CCRC_NODE_SHA256_darwin_x64`, each the sha256 of nodejs.org's `node-v<ver>-<plat>.tar.gz`.
- `deploy/build-release.sh --bundle <goos-goarch> [--untagged]` builds one bundle:
  - It refuses unless `node --version` equals the pin's version, and unless `<goos-goarch>` matches the running machine.
  - It stages exactly the platform-free tree.
  - It runs `npm ci --omit=dev` in the staged `server/` and `agent/` (so `node-pty` builds or fetches here, on CI).
  - It writes `bundle.json`: `{"platform","node","abi","core":null}`, where `abi` is `process.versions.modules`.
  - It extends `MANIFEST` over `node_modules`, and writes `ccrc-<tag>-<goos-goarch>.tar.gz` and
    `ccrc-<tag>-<goos-goarch>.tar.gz.sha256`.
- `release-artifact.sh compose <dir>` writes the published `SHA256SUMS` in a fixed order:
  1. line 1, the platform-free tarball's line, byte-identical to `build-release.sh`'s own one-line file;
  2. the bundles, sorted by platform;
  3. `install.sh`.
- `verify-provenance.mjs --subject <name>` accepts `^ccrc-<tag>(-(linux-amd64|linux-arm64|darwin-arm64))?\.tar\.gz$` or
  `^install\.sh$`. Without the flag the subject stays `ccrc-<tag>.tar.gz`, as today.
- Workflows:
  - `bundle` is a matrix job: `linux-amd64` on `ubuntu-24.04`, `linux-arm64` on `ubuntu-24.04-arm`, `darwin-arm64` on
    `macos-latest`.
  - It runs `needs: build`, only when `build` decided to release, with `contents: read`, `persist-credentials: false` and
    `setup-node` at the pin's version.
  - It ends with a smoke step: with `npm`, `cc`, `gcc`, `c++` and `make` removed from `PATH`, it extracts the bundle, loads
    `node-pty` from `server/` and `agent/`, starts the server on a scratch HOME and port until `/health` answers, and runs the
    agent until it refuses its missing config by name.
  - `publish` then needs `[build, bundle]`. It attests the platform-free tarball by its exact name (step 1, unchanged
    subject), then the bundles and `install.sh` (step 2). It copies each step's bundle to `<asset>.sigstore.json`, and
    uploads all assets.

- [ ] **Step 1: Red tests — the pin.** `node-pin.test.ts`: every key is present, each digest is 64 hex characters, and the version
  parses. `node-floor.test.ts` gains: the pin version is at or above the engines floor, with the same major.
- [ ] **Step 2: Red tests — bundle mode** (`build-release-bundle.test.ts`, the same fixture style as `build-release.test.ts`, with
  `npm` stubbed to plant a `node_modules/node-pty` marker):
  - it refuses a Node other than the pin, and a platform other than the machine's;
  - the layout is the platform-free set plus `server/node_modules`, `agent/node_modules` and `bundle.json`;
  - `MANIFEST` covers the modules;
  - the name grammar holds;
  - the `.sha256` line is right;
  - `core/bin/` is absent and `bundle.json` says `"core": null`.
- [ ] **Step 3: Red tests — the hand-over and the readers.**
  - `release-artifact.test.ts`:
    - `compose` order;
    - line 1 is byte-identical to the one-line file;
    - a missing bundle refuses;
    - a duplicate refuses.
  - `release-main.test.ts`:
    - `judge` on a base whose `SHA256SUMS` has four lines still compares only the tarball and skips on a match;
    - a base whose line 1 is not the tarball is still `malformed`.
  - `verify-provenance.test.ts`:
    - `--subject` for a bundle passes against a multi-subject statement;
    - a bundle name under another tag refuses;
    - the default subject is unchanged.
  - `release-job-boundary.test.ts`: the `bundle` job holds no write permission and no signing identity.
  - `build-release.test.ts`:
    - F4a now pins line 1 (91 bytes or fewer);
    - the W26-Y step-order pins name the two attest steps;
    - the tarball attest's `subject-path` is the exact name.
- [ ] **Step 4: Implement** in this order, running each step's tests:
  - the pin file;
  - `--bundle`;
  - `compose`, `record` and `verify`;
  - `judge`;
  - `--subject`;
  - the workflows;
  - `publish`'s asset list.
- [ ] **Step 5: Prove a bundle starts without npm or a compiler.**
  - Run the smoke step's script (`.github/ci/bundle-smoke.sh`, created here) locally on `linux-amd64` against a bundle built
    by `--bundle --untagged`.
  - The workflow runs it on all three runners.
  - Record the local run's output in the task note.
- [ ] **Step 6: Say what is proved where.**
  - The `bundle` job runs only on a release. At merge time, the proof is the workflow pins plus step 5's local smoke.
  - The first release after this wave merges is the live proof of all three legs. The coordinator reads it, and a red leg
    there is a fix round.
  - The pull request runs the full suite anyway, because it touches `.github/`.
- [ ] **Step 7: Prove an old updater still reads the old asset.** Add one `ccrc-update-fetch.test.ts` case: today's `_upd_resolve`,
  given a four-line `SHA256SUMS`, resolves the platform-free tarball and the same `UPD_VERSION`. It is green on `main`
  before this wave too, which is the point: it pins the contract wave 6 must keep.

## 6. Wave 5: the private Node (`bootstrap-3`)

**Files.**
- Create:
  - `ccd/ccrc-node` (the shim);
  - `ccd/lib/private-node.sh` (the fetcher and the platform names, bash 3.2);
  - `server/test/private-node.test.ts`;
  - `server/test/node-callsites.test.ts`.
- Modify:
  - `ccd/ccrc`:
    - `CCRC_NODE` resolved once near the top, and every bare `node` call site changed to `"$CCRC_NODE"`;
    - `cmd_install`'s probe;
    - a new spine step `_inst_private_node` before `_inst_tree`;
    - `_inst_bins` places the shim and the library;
    - `cmd_update --private-node`;
    - rollback's Node flip, and `versions` prune keeping a Node a kept tree needs;
    - `_inst_plist_server`;
    - `_inst_units` renders the shim path where units name it.
  - `ccd/ccd`: its two `command -v node` probes.
  - `ccd/session-hook.sh`: the approval verify call and the compact helper's calls.
  - `ccd/ccd-history-sweep`.
  - `deploy/ccrc.service`, `deploy/ccrc-agent.service` and `deploy/systemd/ccd-quiz-weekly.service`: `ExecStart` names
    `%h/.local/libexec/ccrc/ccrc-node`.
  - `ccd/lib/kit-ccrc.json`: the `ccrc-mcp` `command` names the shim's absolute path, rendered at install.
  - `deploy/deploy.sh`: it places the shim (Go core collision).
  - `ccd/ccrc-doctor-checks`: `_check_node` reports `private <ver>` or `system <ver>`, and FAILs a private Node that is not
    the pin's version.
  - Tests:
    - `units-limitcore.test.ts`;
    - `darwin-role-plist.test.ts`;
    - `install-census.test.ts`;
    - `ccrc-install-tree.test.ts`;
    - `ccrc-doctor-core.test.ts` (the node block).

**Interfaces.**
- `CCRC_NODE` (in `ccd/ccrc`) is resolved once, as the first executable of these:
  - the installed shim;
  - `~/.ccrc/node/current/bin/node`, which covers a first install before `_inst_bins` has placed the shim;
  - `node`.

  It is the only way `ccd/ccrc` names Node.
- `ccd/ccrc-node` is POSIX `sh` and is installed at `~/.local/libexec/ccrc/ccrc-node`. It execs
  `$HOME/.ccrc/node/current/bin/node` when that file is executable. Otherwise it execs `/usr/bin/env node`, exactly
  today's resolution, so a box that never took the private Node runs what it runs today.
- `ccd/lib/private-node.sh` is sourced, never run, and defines four functions:
  - `_pn_platform`: prints the Go name (`linux-amd64`, `linux-arm64`, `darwin-arm64`, `darwin-amd64`) or nothing.
  - `_pn_node_plat <go-name>`: prints Node's name (`linux-x64`, `linux-arm64`, `darwin-arm64`, `darwin-x64`).
  - `_pn_pin <pin-file> <key>`: reads one key by `grep` and `sed`, never by sourcing.
  - `_pn_fetch <pin-file> <root>`:
    - It downloads `${CCRC_NODE_DIST_URL:-https://nodejs.org/dist}/v<ver>/node-v<ver>-<plat>.tar.gz` into
      `<root>/<ver>.partial.<pid>`.
    - It checks the pin's sha256 and refuses a mismatch by name.
    - It extracts, renames to `<root>/<ver>`, and returns 0. It is idempotent when `<root>/<ver>` already exists.
  - `_pn_flip <root> <ver>`: atomically points `<root>/current` at `<ver>`.
- `_inst_private_node` (spine):
  - When `~/.ccrc/node/current` exists, the box is a private-Node box: it fetches the staged tree's pin version and flips
    `current` with the tree flip (D-9446).
  - It writes the version to `~/ccrc-versions/<tag>/.node`.
  - Otherwise it does nothing.
- `ccrc update --private-node` fetches the pin, flips `current`, then runs the normal update spine. The server and agent come
  up on the private Node through the shim. Sessions' own `PATH` is never changed.
- Rollback to a kept version flips `current` to that tree's `.node` value when it is a private-Node box. `ccrc versions
  prune` keeps every `~/.ccrc/node/<ver>` that a kept tree's `.node` names.

- [ ] **Step 1: Red test — the call-site census** (`node-callsites.test.ts`).
  - Scan these for a `node` invocation that does not go through the shim or `$CCRC_NODE`:
    - `ccd/` (every file);
    - `deploy/*.service` and `deploy/systemd/*`;
    - `ccd/lib/*.json`;
    - `_inst_plist_server`'s template.
  - What counts: a word-boundary `node ` command head, `/usr/bin/env node`, or `"command": "node"`. Shebang lines are
    exempt.
  - Mutation: plant one bare `node -e` in a scratch copy and it goes red.
  - It fails on `main` today with every bare site (about 40 in `ccd/ccrc`, plus `ccd/ccd`, the session hook, the units and the kit file), which is the list the wave works through.
- [ ] **Step 2: Red tests — the fetcher and the shim** (`private-node.test.ts`). A fixture "dist" directory served by
  `CCRC_NODE_DIST_URL=file://…` (or a local `python3 -m http.server`, whichever `curl` in the fixture supports) holds a tiny
  `node` tarball.
  - `_pn_fetch` verifies and places it.
  - A digest mismatch refuses by name and leaves no `<ver>` directory.
  - A killed download leaves only `.partial.*`, which a re-run ignores and replaces.
  - `_pn_flip` is atomic.
  - The shim runs the private node when `current` exists and `env node` otherwise.
  - Run the file under `/bin/bash` 3.2 semantics: `bash --posix` with `BASH_COMPAT=3.2`, plus a scan for 4.x-only syntax
    (`declare -A`, `${x,,}`, `mapfile`).
- [ ] **Step 3: Red tests — the install and update rules** (`ccrc-install-tree.test.ts` and `private-node.test.ts`).
  - A fresh box with a planted `~/.ccrc/node/current` gets units whose `ExecStart` names the shim.
  - **An installed box with no private Node keeps its Node:** after the update spine, `~/.ccrc/node` does not exist, and
    the server unit's command resolves through `env node`.
  - `update --private-node` fetches, flips and records `.node`.
  - Rollback flips back.
  - Prune keeps a needed Node.
  - Doctor shows `private` or `system`.
- [ ] **Step 4: Implement** the shim, the library, `CCRC_NODE`, and the call-site sweep in your own main thread, file by file,
  through the Edit tool: it is mechanical, and step 1's census is its checklist. Then implement `_inst_private_node`, the flag,
  rollback and prune, the units, the plist, the kit file and `deploy.sh`.
- [ ] **Step 5: Run** `node-callsites`, `private-node`, the `ccrc-install-*` family, `install-census`, `units-limitcore`,
  `darwin-role-plist`, `ccrc-doctor-core`, `session-hook` (the approval-verify call) and `typecheck-tests`. Commit.

## 7. Wave 6: the updater takes its bundle; nothing builds on the box (`bundles-2`)

**Files.**
- Modify:
  - `ccd/ccrc`:
    - `_upd_resolve` gains a picker, `_upd_pick_asset`;
    - `_upd_fetch` uses the picked asset's digest and `.sigstore.json`, and passes `--subject`;
    - `_inst_tree` includes `node_modules` from a bundle tree and skips "(4) THE DEPS" when `bundle.json`'s `node` equals
      the private Node's version;
    - `_ver_kept`;
    - `_inst_graphify_engine` builds the venv in the background.
  - `ccd/ccrc-doctor-checks`: the graphify check reads `building` as a WARN with the job's log path.
  - Tests:
    - `ccrc-update-fetch.test.ts`;
    - `ccrc-install-tree.test.ts`;
    - `ccrc-install-versioned.test.ts`;
    - `ccrc-install-graphify.test.ts`;
    - `ccrc-doctor-graphify.test.ts`;
    - `ccrc-update-kept.test.ts`.

**Interfaces.**
- `_upd_pick_asset` reads the `SHA256SUMS` file `_upd_resolve` already downloads into `$UPD_STAGE` (named once, as a new
  `UPD_SUMS_FILE`) and sets `UPD_TARNAME` and `UPD_TARSUM`. It picks
  `ccrc-<UPD_VERSION>-<plat>.tar.gz` when all of these hold:
  - the box is a private-Node box;
  - `_pn_platform` names a bundle platform;
  - that line exists in `SHA256SUMS`.

  Otherwise it keeps line 1. It never derives `UPD_VERSION` from a bundle's name.
- `--subject` is passed to the installed verifier for a bundle. An installed verifier without `--subject` is impossible
  here, because the picker and the flag ship in the same tree as the verifier the box runs.
- A bundle tree is placed by the same `rsync`, with `--exclude node_modules` dropped only when `bundle.json` is present.
  A mismatch between `bundle.json`'s `node` and the box's private Node falls back to `npm ci --omit=dev` with the private
  Node's npm. It never fails the update.
- The background venv:
  - On Linux it runs as a transient `systemd-run --user --unit ccrc-graphify-engine-<ts>` that builds into
    `~/.ccrc/graphify-venv.partial`, then renames it.
  - On darwin it runs as a detached child with its log at `~/.ccrc/graphify-venv.log`.
  - The code map stays absent until the venv exists, and the sweep already skips while the engine is missing (verify this
    in step 3).

- [ ] **Step 1: Red tests — the picker** (`ccrc-update-fetch.test.ts`).
  - A private-Node box on `linux-amd64` takes the bundle with its digest and `--subject`.
  - A system-Node box takes line 1.
  - A one-line `SHA256SUMS` gives line 1.
  - A missing platform line gives line 1.
  - A bundle digest mismatch refuses by name.
  - A bundle whose `.sigstore.json` is 404 is refused without `--allow-unsigned`, as the tarball's is.
- [ ] **Step 2: Red tests — no `npm` with a bundle** (`ccrc-install-tree.test.ts`).
  - With a bundle tree and a matching private Node, the `npm` recorder is empty and `node_modules` is in place.
  - With a mismatched Node, `npm ci --omit=dev` runs once.
  - A kept bundle version is kept.
- [ ] **Step 3: Red tests — the venv off the path.**
  - `ccrc install` returns before the venv exists.
  - The `systemd-run` recorder holds one transient unit.
  - Doctor's graphify line is `WARN … building`, not FAIL.
  - A second install while the build runs starts no second one.
  - Update `ccrc-install-graphify.test.ts`'s step census.
- [ ] **Step 4: Implement**, then run the three families, `ccrc-update-kept` and `install-census`. Commit.

## 8. Wave 7: the bootstrap's survey and consent (`bootstrap-1`)

**Files.**
- Modify: `install.sh` (restructured).
- Create:
  - `server/test/install-bootstrap.test.ts`;
  - `server/test/fixtures/bootstrap/` (`os-release` samples and stub `uname`, `sw_vers`, `apt-get`, `dnf`, `brew`, `sudo`
    and `df` recorders).
- Modify: `install-sh.test.ts`, only where a sentence it holds equal to `ccd/ccrc` moves.

**Interfaces.**
- **Pipe safety.** Checkout mode is chosen only when `BASH_SOURCE[0]` is non-empty and its directory holds
  `server/package.json`. Otherwise the script is in release mode, and the default is the newest stable release
  (`latest/download`).
- **Questions.** Every question reads `/dev/tty` (`read -r ans < /dev/tty`), never stdin. When `/dev/tty` cannot be opened:
  - with `--yes`, the script proceeds;
  - without `--yes`, it prints the plan and the sentence "run again with --yes to proceed without a terminal", and exits 2
    with nothing changed.
- **Flags.**
  - `--yes`, `--release [vX.Y.Z]`, `--role <r>` and `-h`.
  - `--role` is now accepted in both modes, and passed to `ccrc install`.
  - Unknown flags exit 2, as today.
- **Survey functions.** `_bs_survey` sets plain variables:
  - `BS_OS`, `BS_OS_ID`, `BS_OS_VERSION`, `BS_ARCH`, `BS_PM`, `BS_MEM_KB`, `BS_CORES`, `BS_FREE_KB`;
  - `BS_HAVE_<tool>` (`yes`, `no` or `old`) for git, tmux, jq, rsync, curl, flock, python3 (and venv), diff and gh, and,
    on darwin, bash 4.4+, `timeout` and the Command Line Tools.

  It takes two test seams: `CCRC_BOOTSTRAP_OS_RELEASE` (default `/etc/os-release`) and `CCRC_BOOTSTRAP_ROOT` (a prefix for
  the probes). `_bs_plan` prints the plan from those variables alone. `_bs_refuse` names an unsupported OS or package
  manager, or less than 3 GiB free on `$HOME`'s file system, and prints the package list for the person's own manager.
- **Packages per manager**, the only list:
  - apt: `git tmux jq rsync curl util-linux python3 python3-venv diffutils gh`;
  - dnf: `git tmux jq rsync curl util-linux python3 diffutils gh`;
  - brew: `git bash tmux flock jq coreutils gh`.
- **What this wave does after consent.** With nothing missing, it continues with today's release fetch and hand-off. With
  something missing, it prints the exact package command and exits 3 ("waiting for the packages"), with nothing changed.
  Wave 8 makes it install them.

- [ ] **Step 1: Red tests** (`install-bootstrap.test.ts`, fixture HOME, `PATH` limited to the stubs):
  - **The pipe case.**
    - `cat install.sh | bash` with no `/dev/tty` (`setsid`, no controlling terminal) prints the plan, the `--yes` sentence
      and exit 2, and changes nothing (the HOME tree is identical).
    - The same run with `bash -s -- --yes` proceeds.
    - The same run with stdin closed (`<&-`) behaves the same.
  - **The terminal case.** node-pty runs `bash -c 'cat install.sh | bash'`: the consent question is answered through the pty
    while stdin is the script.
  - **Survey rows.** For Ubuntu 24.04, Debian 12, Fedora 41, Rocky 9, Arch (refused) and macOS 15 arm64 and x86_64:
    - the right manager;
    - exactly the missing packages;
    - the refusal by name with its package list.
  - **Disk.** A `df` stub showing 2 GiB free is refused before any change.
  - **Consent declined.** "n" exits 1 with nothing changed.
  - **Bash 3.2 subset.** The whole file passes the same 4.x-syntax scan as wave 5's library.
- [ ] **Step 2: Implement** `_bs_survey`, `_bs_plan`, `_bs_refuse`, the `/dev/tty` reader and the flag parse. Keep the
  `--release` fetch exactly as it is, which `install-sh.test.ts` pins.
- [ ] **Step 3: Run** `install-bootstrap` and `install-sh`. Commit.

## 9. Wave 8: the bootstrap installs (`bootstrap-2`)

**Files.**
- Modify:
  - `install.sh`;
  - `server/test/install-bootstrap.test.ts`;
  - `ccd/ccrc`: `cmd_install`'s darwin preflight tells "run the one command" before "brew install …" when Homebrew bash is
    missing.

**Interfaces.**
- **Order after consent:**
  1. Ask for `sudo` once: `sudo -v`, kept alive for the run. Root needs no prompt.
  2. Install the package list with the manager. On Linux, also run `loginctl enable-linger "$USER"` inside the same grant.
     On a Mac with no Homebrew, run Homebrew's official installer first (`CCRC_BREW_INSTALLER_URL` is the test seam). It
     installs the Command Line Tools itself.
  3. Fetch `SHA256SUMS`. Pick `ccrc-<tag>-<plat>.tar.gz` when the platform has a bundle line, otherwise line 1. A fresh box
     always takes the private Node, so this is the updater's rule with "private Node" true. Download the asset, verify it
     and extract it into staging.
  4. Source `staging/ccd/lib/private-node.sh`, then `_pn_fetch staging/deploy/node-pin.env ~/.ccrc/node` and `_pn_flip`.
  5. When `~/.local/bin/claude` is absent, run Claude Code's official installer (`CCRC_CLAUDE_INSTALLER_URL`, default
     `https://claude.ai/install.sh`).
  6. Write the profile line once. It goes after a marker comment `# added by the Overlord installer`, into the login shell's
     profile: `~/.zprofile` for zsh, `~/.bash_profile` for bash on darwin, `~/.profile` otherwise. Linux gets
     `export PATH="$HOME/.local/bin:$PATH"`. darwin gets Homebrew's `shellenv` line and the same `PATH` line. The script
     prints a sentence naming the file.
  7. Run `bash staging/ccd/ccrc install [--role r]` (no longer `exec`). Wave 5's `CCRC_NODE` finds the private Node there, so
     the bootstrap changes no `PATH`.
  8. Run `~/.local/bin/ccrc setup [--yes]`. Its exit status is the script's when install succeeded.
- **No `sudo`** (not root, `sudo -n true` fails, and the person declines the prompt or has no `sudo`):
  - It runs steps 3 to 5 and runs `mkdir -p ~/projects`. That directory is the default projects root, and wave 9's
    `_inst_dirs` creates it idempotently on every converge.
  - It then stops before step 7, exit 3, printing the exact package command and linger command for an administrator.
  - Re-running the one command finishes the install.
- **`--yes`.** It uses `sudo` only when `sudo -n true` succeeds or the user is root. Otherwise it takes the no-`sudo` path.
  The profile edit is part of the consent.
- **The asset name grammar** is held equal to `_upd_pick_asset`'s by `install-sh.test.ts`'s sentence-parity block (a new
  sentence each side).

- [ ] **Step 1: Red tests** (`install-bootstrap.test.ts`, with stub recorders for `sudo`, `apt-get`, `dnf`, `brew`,
  `loginctl`, the Claude installer, the Node dist and a local release directory served through `CCRC_RELEASE_BASE_URL`):
  - **One grant.** `sudo` is asked once. The package command lists exactly the missing packages, and linger runs in the same
    grant.
  - **The bundle.** It is picked on `linux-amd64`. Line 1 is used on `darwin-amd64`, and when the bundle line is missing.
  - **Node.** It is fetched against the pin, and `current` is flipped.
  - **Claude installer.** It runs only when `claude` is absent.
  - **Profile.** The line is written once. A second run adds nothing, and a fresh `bash -l` resolves `ccrc`.
  - **No `sudo`.** Exit 3 with the command. Node, bundle and Claude Code are in place. A re-run with `sudo` available
    finishes.
  - **`--yes` without passwordless `sudo`.** It takes the no-`sudo` path.
  - **`rerun after interrupt converges`.** Kill the run after the package step and again after a `.partial` Node download.
    The re-run finishes and downloads each asset at most once more.
  - **Hand-off.** `ccrc install`, then `ccrc setup`, in that order (recorder).
- [ ] **Step 2: Implement.** Keep the bash 3.2 subset, and the EXIT trap that removes staging after `ccrc install` returns.
- [ ] **Step 3: Run** `install-bootstrap`, `install-sh` and the `ccrc-install-*` family. Commit.

## 10. Wave 9: the terminal finish (`finish-1`)

**Files.**
- Modify:
  - `ccd/ccrc`:
    - `cmd_setup` and its helpers `_setup_claude`, `_setup_github`, `_setup_identity`, `_setup_project`, `_setup_session`,
      `_setup_address` and `_setup_record`;
    - the verb table and help;
    - `_inst_dirs` creates `CCRC_PROJECTS_ROOT` when absent.
  - The deny and refusal lists:
    - `shared/api.ts`: `ACCOUNT_DENY_RULES` and `childDenyRules` gain `setup` under both names;
    - `ccd/session-hook.sh`'s account arm;
    - `server/src/coord/approvalguard.ts`;
    - the refusal cases in `account-deny.test.ts`, `session-hook-account-deny.test.ts` and `approvalguard.test.ts` (no
      `must-refuse` fixture file exists; the cases live in the tests);
    - `CLAUDE.md`'s account bullet names `setup`.
- Create:
  - `server/test/ccrc-setup.test.ts`;
  - `server/test/fixtures/stub-claude/claude`;
  - `server/test/fixtures/stub-claude/install-claude.sh`.

**Interfaces.**
- `ccrc setup [--claude|--github|--project|--session] [--yes]`. With no step flag it runs every step in order, and a step
  already done is reported and skipped. It refuses inside a Claude Code session or a `cc-*` pane. Without a terminal it
  writes `skipped` for each step not done, prints `overlord setup` as the remedy, and exits 0.
- **Claude.**
  - The account is the roster's first `homeAble` row (`claude` on a fresh box), with its config home and launcher read from
    the roster.
  - The step measures with `<launcher> auth status --json` under `CLAUDE_CONFIG_DIR=<home>`: `loggedIn` true means
    `already`.
  - Otherwise it runs `env -u CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CONFIG_DIR=<home> <launcher> auth login --claudeai` on the
    terminal, re-measures, and offers one retry.
  - It then runs `ccrc account seed --id <id>` when the seed op accepts the row (verify for an upstream row; skip the call
    if it refuses).
  - It writes no roster row (D-9449).
- **GitHub.**
  - `gh auth status --hostname github.com` succeeding means `already`.
  - Otherwise it asks "Sign in to GitHub now? [Y/n]". Yes runs `gh auth login --web --hostname github.com --git-protocol
    https`, then `gh auth setup-git`. No records `skipped`.
- **Git identity.** It acts only when `git config --global user.email` is empty. With GitHub signed in, the name comes from
  `gh api user` (`name` or `login`) and the email is `<id>+<login>@users.noreply.github.com`. Otherwise both are asked on
  the terminal. Both are written with `git config --global`.
- **Project.**
  - The question is "Repository URL (Enter for an empty project):".
  - A GitHub URL is normalised to `https://github.com/<o>/<r>.git`: `.git` is added, a trailing slash is dropped, and `git@`
    stays as is. The name defaults to `<r>`. An empty answer asks for a name, default `first-project`.
  - It runs `ccd project-add`. A non-GitHub URL is explained and asked again.
  - A clone failure while GitHub is `skipped` offers the GitHub step, then asks the question again. A project that already
    exists is offered as the choice.
- **Session.** It runs `ccd enable <wrapper> <project>`, then waits up to 30 s for the registry row to show a live pane.
  The record holds the session id.
- **Address.**
  - It prints `Console: http://127.0.0.1:<port>/`, with the port from `ccrc.env`'s `CCRC_PORT` (default 7788).
  - When `SSH_CONNECTION` is set, or on Linux with neither `DISPLAY` nor `WAYLAND_DISPLAY`, it also prints
    `ssh -L <port>:127.0.0.1:<port> <user>@<hostname>` as the command to run on the person's own machine.
  - Otherwise it opens the console with `xdg-open` or `open`.
- **The setup record.** `~/.ccrc/setup.json` has one writer, `_setup_record`, which writes atomically. Its contract, which
  wave 10 reads:

  ```json
  {"version":1,
   "claude":{"state":"signed-in|already|skipped|failed","at":1796000000000},
   "github":{"state":"signed-in|already|skipped|failed","at":1796000000000},
   "project":{"name":"first-project","at":1796000000000} | null,
   "session":{"id":"claude-first-project","at":1796000000000} | null}
  ```

- **The stub `claude`** (bash):
  - `--version` prints `2.0.0 (Claude Code)`.
  - `auth status --json` prints `{"loggedIn":true|false}` from a marker in `$CLAUDE_CONFIG_DIR`.
  - `auth login` prints a stub URL, reads one line from `/dev/tty` and writes the marker.
  - Anything else prints a banner and sleeps, so a pane stays alive.
- **`install-claude.sh`** places the stub at `~/.local/bin/claude`.

- [ ] **Step 1: Red tests** (`ccrc-setup.test.ts`, the install fixture's healthy box plus the stub `claude`, a contained `gh`
  stub, real `ccd project-add --empty` in the fixture HOME, and the `systemctl` recorder for `enable`), driven through
  node-pty:
  - **Claude.** Already signed in: skipped and recorded `already`. Not signed in: `auth login` on the terminal, recorded
    `signed-in`.
  - **GitHub skipped, private repo.** The clone fails; the GitHub step is offered, then the question again.
  - **URL forms.** `https://github.com/o/r` and `https://github.com/o/r/` normalise. `https://gitlab.com/o/r` is refused with
    the reason and asked again.
  - **Empty project.** It is added.
  - **Session.** `ccd enable claude first-project` is recorded.
  - **Address.** The address is printed. With `SSH_CONNECTION` set, the `ssh -L` line is printed.
  - **Git identity.** Taken from the `gh api user` stub, or asked. It is written only when absent.
  - **No terminal.** Every step is recorded `skipped`, exit 0, and nothing else changes.
  - **Refusal.** `CLAUDECODE=1` refuses.
  - **Interruption.** Ctrl-C after the project step leaves a record with the project. A re-run starts at the session.
  - **Projects root.** `_inst_dirs` creates it.
- [ ] **Step 2: Red tests — the guards.**
  - Refusal cases for `ccrc setup` and `overlord setup`, with and without flags, in:
    - `account-deny.test.ts` (the deny rules);
    - `session-hook-account-deny.test.ts` (the hook's account arm);
    - `approvalguard.test.ts` (the classifier).
  - Mutation: drop the row and those cases go red.
- [ ] **Step 3: Implement**, run `ccrc-setup`, `account-deny`, `session-hook-account-deny`, `approvalguard*` and the install
  family. Commit.

## 11. Wave 10: the first-run screen and doctor's WARNs (`finish-2`)

**Files.**
- Create:
  - `server/src/setup/firstRun.ts` (L1 `firstRunOf`);
  - `server/src/setup/firstRunRead.ts` (L3: reads `setup.json` through `FleetIO`'s measured read, and asks the continuity
    store for any start row);
  - `server/src/setup/routes.ts` (L4, `GET /api/setup`, registered from `server.ts`, session-gated when armed);
  - `pwa/src/fleet/firstRunWords.ts` (L1);
  - `pwa/src/fleet/FirstRunPanel.tsx`;
  - tests: `server/test/first-run-policy.test.ts`, `server/test/setup-route.test.ts`, `pwa/test/first-run-panel.test.tsx`.
- Modify:
  - `shared/api.ts` (`FirstRunWire`);
  - `server/src/continuity/continuityStore.ts` (one read, `anyStart(): boolean`);
  - `pwa/src/screens/FleetScreen.tsx` (draws the panel in place of the `.first-run` section while `everRan` is false);
  - `pwa/src/lib/routes.ts` and `pwa/src/app.tsx` (a `/setup` route drawing the panel, linked from the console's help);
  - `ccd/ccrc-doctor-checks`: `_check_gh_auth`'s four FAIL branches become WARNs.
    - `gh` missing, not signed in and no `repo` scope each take the remedy `overlord setup --github`.
    - The `gh auth status` timeout says it could not measure, with the same remedy.
  - tests: `ccrc-doctor-core.test.ts`, `fleet-screen*.test.tsx` and `app.test.tsx`.

**Interfaces.**

```ts
// shared/api.ts
export type FirstRunStep = 'done' | 'open' | 'unmeasured';
export interface FirstRunWire {
  everRan: boolean;
  claude: FirstRunStep;          // from setup.json: signed-in|already → done; skipped|failed|absent → open; unreadable → unmeasured
  project: FirstRunStep;         // done when the project walk lists any project
  session: FirstRunStep;         // done when everRan
  claudeCommand: 'overlord setup --claude';
  signInArmed: boolean;          // console sign-in armed: step 1 links the Accounts screen instead of showing the command
}
// server/src/setup/firstRun.ts
export interface FirstRunFacts {
  setup: { kind: 'read'; claude: string | null } | { kind: 'absent' } | { kind: 'unreadable' };
  projects: number; fleetSessions: number; anyStart: boolean; signInArmed: boolean;
}
export function firstRunOf(f: FirstRunFacts): FirstRunWire;   // everRan = fleetSessions > 0 || anyStart
```

- The panel draws the three steps of spec §2.7 with their states.
  - **Step 1** shows the command while sign-in is dark, and a link to `/accounts` when it is armed.
  - **Step 2** opens the existing `AddProjectSheet`.
  - **Step 3** opens the existing new-session flow with the project preselected.
- Words live in `firstRunWords.ts`, inside the design system.
- Each new `server/src` and `pwa/src` file takes its ring and context (the Fleet Registry & Accounts context) in the rings
  census the `rings` suite reads. The decider is L1, the reader L3, the route L4, the words L1 and the panel L4.

- [ ] **Step 1: Red test — the policy table** (`first-run-policy.test.ts`).
  - Cases:
    - absent record, no projects, no sessions;
    - `already`, one project, no sessions;
    - `skipped`;
    - an unreadable record (`unmeasured`, never `open`);
    - fleet non-empty;
    - start rows with an empty fleet (`everRan` true);
    - armed and dark.
  - Add the purity scan.
- [ ] **Step 2: Red test — the route** (`setup-route.test.ts`). It answers the wire in local mode with a fixture HOME; it is
  session-gated when armed; it adds no box-token lane (the census stays green).
- [ ] **Step 3: Red test — the panel** (`first-run-panel.test.tsx`).
  - It renders the three states.
  - Dark: the command is shown and there is no button.
  - Armed: the Accounts link.
  - Add project opens the sheet. Start opens the flow.
  - `FleetScreen` draws the panel only while `everRan` is false. It keeps "No sessions yet" after a session has run.
  - `/setup` is in `ROUTES` and the ladder.
- [ ] **Step 4: Red test — doctor.**
  - A fresh healthy fixture box without `gh` sign-in exits 0, with exactly one WARN for `gh_auth`.
  - Measure which other checks FAIL on the install fixture's fresh box (no GitHub, linger granted). Make each one a first
    session does not need a WARN with its remedy, and list them in the task note. `git_email` stays a FAIL, because the
    finish sets it.
- [ ] **Step 5: Implement**, then run the policy, route and panel suites, `app`, `fleet-screen*`, `ccrc-doctor-*`,
  `box-token-census` and `typecheck-tests`. Commit.

## 12. Wave 11: the proof on clean machines (`proof-1`)

**Files.**
- Create:
  - `.github/workflows/install-e2e.yml` (`workflow_call` and `workflow_dispatch`);
  - `.github/e2e/Containerfile.ubuntu-24.04`, `.github/e2e/Containerfile.debian-12` and
    `.github/e2e/Containerfile.fedora`. Each is the official image plus only systemd, `sudo`, `openssh-server`, `curl` and
    one user with `sudo`. A real clean server has these.
  - `.github/e2e/boot-linux.sh`: `docker run --rm --privileged --cgroupns=host`, systemd as PID 1, `tc` shaping the
    container's link to 50 Mbit/s.
  - `.github/e2e/serve-release.sh`: builds the platform-free tarball and this runner's bundle at a throwaway local tag that
    is never pushed, then serves them over HTTP for `CCRC_RELEASE_BASE_URL`.
  - `.github/e2e/drive.mjs`: a node-pty driver over `ssh -t user@container`. It answers the consent, the stub sign-in code,
    "n" to GitHub and Enter to the project question. It asserts the session row is alive and the console answers, and
    writes `install-times-<platform>.json`.
- Modify:
  - `.github/workflows/ci.yml`: a job `install-e2e` calling the workflow on the daily run, a dispatched full run and the
    called full run. It joins `full-suite`'s `needs` and `RESULTS` line.
  - `.github/ci/verdict.mjs`: `fullVerdict`.
  - `deploy/release-stable.sh` and `release-stable.yml`: on promotion, upload the gate run's `install-times` artifact as
    `install-times.json`.
  - `server/test/ci-pipeline.test.ts`: the deadlines, the permissions comment, and the job's absence from pull request and
    queue runs.
  - `release-stable.test.ts`.

**What runs.**

| Leg | Runner | Cases |
|---|---|---|
| Ubuntu 24.04, Debian 12, Fedora | `ubuntu-24.04`, one container each | The one command over SSH (remote, so the tunnel line is checked by opening it from the runner); the fallback (`--yes`, no terminal, then `/api/setup` shows step 1 open, the PWA is served, and `overlord setup` over the pty finishes); the pipe case with stdin closed; doctor exits 0 with only the GitHub WARN |
| macOS | `macos-latest` | The one command in a fresh user's login shell, after `brew uninstall` of every formula the bootstrap installs (D-9450); the same assertions; doctor exits 0 with the linger and GitHub WARNs |

- Claude Code's installer is the stub installer, through `CCRC_CLAUDE_INSTALLER_URL`. Every other download (distro
  packages, Homebrew formulae, nodejs.org) is real.
- **Timing.**
  - Linux is measured under the 50 Mbit/s shaping, from the command to the finish's first question. The driver timestamps
    the first prompt string.
  - macOS records the wall time and the bytes fetched, and computes the 50 Mbit/s projection (D-9450).
  - Each JSON is `{platform, seconds, shaped, bytes}`. The job fails when a shaped run exceeds 300 s.

- [ ] **Step 1: Red test — the pipeline pins** (`ci-pipeline.test.ts`).
  - `install-e2e` has a deadline of 60 minutes or less.
  - It is absent from `pull_request` and `merge_group` runs.
  - It is in `full-suite`'s `needs`.
  - `verdict.mjs` refuses a `full-suite` whose `install-e2e` was skipped on purpose.
- [ ] **Step 2: Red test — the stable upload** (`release-stable.test.ts`). Promotion uploads `install-times.json` when the
  gate's artifact exists, and names its absence without failing the promotion. The time is recorded, and the job's own red
  is what gates.
- [ ] **Step 3: Build the legs.**
  - Run `workflow_dispatch` on `install-e2e.yml` from the branch, once per accepted tip, and read every leg.
  - A container leg that cannot get a working systemd user manager is not worked around in the test. Report it to the
    coordinator with the measured failure: the fallback is a QEMU VM on the runner's KVM, which needs a ruling.
- [ ] **Step 4: Commit,** with the first measured times in the task note.

## Open choices (the coordinator's yes is asked for each; the recommendation is marked)

1. **The slice limit on the large box** (D-9447). *Recommended:* the formulas as given. They keep the per-session values and
   counts, and derive the slice from memory, so a sized large box runs about twice the runs. It stays at 24G until its
   operator runs `sizing apply`. *Alternative:* `min(mem − reserve, 24G)`, which keeps today's value there and caps every
   larger machine.
2. **The ticket split** (section 2). *Recommended:* add `bundles-2` and `bootstrap-3`. *Alternative:* fold wave 6 into
   `bundles-1` and wave 5 into `bootstrap-2`, with the same waves and two fewer tickets.
3. **The first account** (D-9449). *Recommended:* sign in the seeded upstream row. *Alternative:* add a generated lane. That
   needs `auth-start` to work on macOS and for the first row, which is new work in the accounts context.
4. **`gh` without the `repo` scope** becomes a WARN too, not only "not signed in" (wave 10). *Recommended:* yes. A first
   session does not need it, and the remedy is the same command.
5. **Where the proof runs.** *Recommended:* the daily run, a dispatched full run and the stable gate, never a pull request or
   the queue. Its legs take minutes of real downloads each.

## Deviations found

- **D-9446** (`private-node-follows-the-pin`): on a box that runs the private Node, `ccrc update` moves it to the release's
  pinned version on every update, not only when a release raises the floor (spec §2.4). Each bundle's `node-pty` is
  compiled for the pin's ABI, so a private Node at any other version cannot load it. A box on its own Node is untouched
  (D12).
- **D-9447** (`large-box-slice-not-kept`): spec §2.6 asks the formulas to "keep today's values on a machine about the size of
  the large box", and also calls the 24G slice limit wrong for a 128 GiB machine. The formulas keep the large box's
  per-session values and every count, and derive its slice limit from memory (109G there). The box itself keeps 24G until
  its operator runs `sizing apply` (D8). Open choice 1 asks the coordinator to confirm.
- **D-9448** (`box-wide-keys-stay-file-only`): spec §2.6's Figure 2 puts the environment above every file. For the box-wide
  test keys (`TBOXWIDE` in `ccd/ccrc-test`, `CCRC_TEST_HEAVY_SLOTS` among them), the environment stays ignored as today.
  Their order is `ccrc.env`, then `sized.env`, then the default.
- **D-9449** (`first-account-is-the-seeded-row`): spec §2.5 asks that the first account be "the same roster row the Accounts
  screen would make". The Accounts screen adds generated lanes, but `ccrc account auth-start` refuses both an upstream row
  and macOS. So the finish signs in the roster's seeded `claude` row with Claude Code's own `auth login`, and writes no
  roster row. The row the console reads is the one the install seeded, unchanged.
- **D-9450** (`macos-proof-not-a-clean-machine`): spec §5 asks for a clean macOS. A hosted macOS runner ships Homebrew and
  common formulae, so the macOS leg uninstalls every formula the bootstrap installs and runs in a fresh user. Homebrew's own
  absence is proved by wave 8's fixture tests only, and the macOS time is a 50 Mbit/s projection from the measured wall time
  and bytes, not a shaped run.
