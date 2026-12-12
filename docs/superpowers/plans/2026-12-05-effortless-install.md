# Effortless install: implementation plan (index)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement your wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** One command on Linux or macOS takes a newcomer from nothing to their first Claude session running on a project.
The installer asks once, installs what is missing, brings a private Node, installs a prebuilt per-platform bundle, sizes
Overlord's limits to the machine, and finishes in the terminal.

**Architecture:** Ten build waves, each one pull request, each in its own plan file (section 3). Four lanes run side by side:
sizing, release bundles and the private Node, the bootstrap's survey, and the terminal finish. Then the bootstrap's install
step joins them, the first-run screen and doctor's WARNs follow, and the proof on clean machines closes the programme.
Every decision sits in one owner:
- the sizing values in one pure decider (`shared/sizing.mjs`);
- the Node a process runs in one resolver (`_pn_resolve`, in `ccd/lib/private-node.sh`, which `ccd` loads as its eighth
  pinned library) and one shim (`ccrc-node`), both reading the current tree's `.node`; the Node an install moves to in
  one value, `INST_PN_TARGET`, computed once by `_inst_tree` before the flip;
- the asset a box takes in one picker per side;
- the setup record in one writer (`ccrc setup`);
- the first-run steps in one server decider (`firstRunOf`).

**Tech stack:** bash (the 3.2 subset for `install.sh` and `ccd/lib/private-node.sh`, 4.4+ for `ccd/ccrc`), Node ES
modules (`shared/*.mjs`, `deploy/*.mjs`), TypeScript (server, PWA), GitHub Actions, vitest, node-pty for terminal-driven
tests, Docker with systemd as PID 1 for the Linux end-to-end legs.

**Spec:** `docs/superpowers/specs/2026-12-05-effortless-install-design.md`. Until the ledger pull request #4406 lands, read it
with `git show origin/ledger/effortless-install:docs/superpowers/specs/2026-12-05-effortless-install-design.md`. Programme
ledger: `docs/superpowers/programs/effortless-install.md`, from the same branch. Measured against `main` at `b64c781a00`.

## In short

- **Ten build waves (2 to 11) after this plan (wave 1), one plan file each** (section 3). Eight map to tickets the programme
  already has. Two are new tickets, `bundles-2` and `bootstrap-3`, which the coordinator adds on the plan record
  (section 2).
- **The sizing decider is `shared/sizing.mjs`**, a pure function with a `.d.mts` twin, in the shape of
  `shared/model-suggest.mjs`. `deploy/sizing-op.mjs` measures the machine and writes `~/.ccrc/sized.env`. Every reader takes
  the values through the one settings reader, `_ccrc_knob`, which gains a `sized` layer below `ccrc.env` and above the
  default. Doctor prints each value with its source and why. The server reads the result only through
  `box-settings.json`'s new `sized` source word. `deriveCap` is unchanged: it reads the session slice's limit from the
  cgroup, so a derived slice limit reaches it as a measured fact and nothing recomputes it.
- **Bundles keep every old reader working.** Line 1 of `SHA256SUMS` stays the platform-free tarball's line, byte for byte,
  so every installed updater and every older `install.sh` still read the release they read today. Bundles and `install.sh`
  follow as extra lines. Each bundle is `ccrc-<tag>-<goos>-<goarch>.tar.gz`, built on a native runner with the pinned Node
  (`deploy/node-pin.env`), and attested in its own step. The verifier gains `--subject`.
- **A bundle is taken only by a box that runs the private Node.** `node-pty` is built on N-API, so a bundle records its
  `abi` as the Node major and N-API level it was built with. A box takes a bundle's modules when its private Node has that
  major and at least that N-API level; otherwise it runs `npm ci` with the private Node. The private Node moves to the pin
  when a release raises the floor or changes the pinned major, and otherwise stays where it is (spec §2.4). A box on its
  own Node keeps the platform-free tarball and `npm ci`, as today (D12).
- **The Node is recorded in the version directory before the flip.** `_inst_tree` computes the target once, writes
  `~/ccrc-versions/<tag>/.node`, builds the modules on that Node and only then flips `~/ccrc`, so no process ever sees a
  current tree without its `.node`, and a rollback or restore takes the old tree's Node back. The first update onto this
  build runs the old updater, so it cannot take a bundle or `--private-node`; the private Node arrives with the next one.
- **The first account is the roster's seeded `claude` row.** The terminal finish signs it in with Claude Code's own
  `auth login`, because `ccrc account auth-start` refuses both the upstream row and macOS (D-9449).
- **The bootstrap finishes with doctor.** It runs `ccrc setup` after the install converges, then a final doctor, whose exit
  is the bootstrap's exit. Linux linger off is a WARN with its command (wave 10), so a box set up without `sudo` still
  exits 0.
- **The proof runs off the pull-request path.** It is a called workflow, `install-e2e.yml`, in the daily run, a dispatched
  full run and the stable gate. It gates promotion through `full-suite` and uploads the timings to the promoted release.

## Global constraints

Every wave's requirements include these.

- The repository is public. No private names, hosts, lane names or home paths in code, fixtures, docs, commits or pull
  requests. Fixtures use `lane-a`, `project-a`, `the fleet box`.
- Node floor `>=22.16.0`, identical in all three `package.json` files. The private Node pin is a 22.x release at or above it
  (`node-floor.test.ts` gains that case in wave 4).
- `install.sh` and `ccd/lib/private-node.sh` stay in the bash 3.2 subset, because a Mac runs them before Homebrew bash
  exists. Wave 7's scan (`server/test/bash32Helpers.ts`) holds both. `ccd/ccrc` and `ccd/ccd` keep bash 4.4+.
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
  `cc-*` pane, and is a forbidden row for sessions (the classifier, the child deny list and its bash twin in
  `ccd/install-session-hooks.sh`, and, for `setup`, the account deny rules and their twin).
- Every Node, `npm` or `npx` call that the install, update or ccd runs, and every Node presence probe, goes through
  `_pn_resolve` or the shim (wave 5). Before wave 5 lands, a new Node call is written `"${CCRC_NODE:-node}"` and a new
  probe `command -v "${CCRC_NODE:-node}"`, which wave 5's census accepts.
- Tests run through `ccrc test -- <command>`, in fixture HOMEs only. No test runs `ccd`, `ccrc` or an account verb against
  the live home.
- Every new guard ships with a test that goes red when the guard is deleted (mutation-table discipline, measured).
- **Go core and Windows collisions.** A wave that edits any of these names it in its pull request body:
  - `deploy/build-release.sh`, a release workflow, `ccd/install-session-hooks.sh`, `deploy/deploy.sh` or `ccd/ccrc`:
    the unmerged Go core branch (`origin/feat/go-core`) edits all of them;
  - `deploy/build-release.sh` or `ccd/ccrc`: the unmerged Windows port branch (`origin/feat/windows-port`) edits these
    two. Both branches add a spine step and edit `_inst_tree`, `_inst_units`, `_inst_caps` and `cmd_settings`, so the cost
    of their rebase grows with every wave that edits `ccd/ccrc`.
- Code comments cite by anchor (`# @anchor name`), never by line number.
- Task notes go in `docs/superpowers/programs/effortless-install/<ticket>.md`. No wave edits the ledger, and no wave edits
  this index or another wave's file.

## Review focus

These are the inputs most likely to bite a person, and no single wave's happy path covers them. Each has its test in the
named wave.

1. **Re-running the one command after an interruption** (Ctrl-C during the package install, or after the no-`sudo` stop).
   It finishes the install. It reuses the private Node and Claude Code once they are in place, downloads `SHA256SUMS`
   and the bundle again on each run that reaches them (staging is per run, D-9568), adds no second profile line, and
   never uses a `.partial` download. Wave 8, test `rerun after interrupt converges`. (Amended by the coordinator on
   2026-12-12, after wave 8's reviews found this item still said a finished asset is not downloaded again.)
2. **An installed fleet box updating onto these releases.** Its updater reads line 1 and takes the platform-free tarball. It
   keeps its Node and gains no `sized.env`, so its effective settings are byte-identical before and after. Waves 3, 4, 5 and
   6.
3. **The repository URL a person pastes.** For example `https://github.com/o/r` without `.git`, a trailing slash, the
   `git@` form, a non-GitHub host, or a private repository with GitHub skipped. GitHub forms are normalised to the accepted
   grammar. Anything else is refused with the reason, and the question is asked again. Wave 9.
4. **A failed or tampered download** (Node, bundle, `install.sh`). A digest mismatch refuses by name, and a partial file is
   never extracted or used. Waves 5, 6 and 8 (wave 8's `A tampered download` case).
5. **A box with no Node on `PATH` at all** (a clean Intel Mac, or a bundle whose modules do not match). Every `npm` and `node`
   child the install runs finds the private Node, and every Node-gated doctor check measures instead of failing. Wave 5's
   fixture tests (install and doctor), wave 6's mismatch case, and wave 8's final doctor case, which runs the real doctor.

## 1. What the code says (measured at `b64c781a00`)

These facts drive the plan's choices. Function names are in `ccd/ccrc` unless another file is named.

| Area | Fact |
|---|---|
| Release build | `deploy/build-release.sh` builds one platform-free tarball. It installs no `node_modules`; the box runs `npm ci --omit=dev` in `_inst_tree`'s "(4) THE DEPS", from `PATH`. `SHA256SUMS` is one line, pinned by `build-release.test.ts` F4a (91 bytes or fewer). |
| Release readers of `SHA256SUMS` | `_upd_resolve`, `install.sh --release`, `release-main.sh`'s `judge`, and `release-artifact.sh` `record`/`verify`. All four read or demand exactly one line. The first two read line 1 only, so extra lines are safe for them. The last two need changing. |
| Version from name | `_upd_resolve` derives `UPD_VERSION` by stripping `ccrc-` and `.tar.gz` from line 1's name. A platform suffix there would break the `--to` bind, so bundles must never be line 1. |
| Provenance | `deploy/verify-provenance.mjs` checks the subject name `ccrc-${tag}.tar.gz` (`subjectFailure`). It filters the subjects, so a multi-subject bundle passes. The updater runs the INSTALLED tree's verifier. |
| Attest glob | Both release workflows attest `release-out/ccrc-*.tar.gz`. That glob would also match bundles, so wave 4 narrows it to the exact tarball name. |
| Runners | Linux jobs run on `ubuntu-24.04`. macOS jobs run on `macos-latest`, measured as Apple silicon. No workflow uses `ubuntu-24.04-arm` yet. |
| Node in units and scripts | Every unit, plist and bash call site resolves `node` through `PATH` (`/usr/bin/env node`, or a bare `node`, about 70 candidate lines in `ccd/ccrc` alone). Standalone scripts that never source `ccd/ccrc` call it too: account health, the usage sweep, codex, `ccd/lib/door.sh`, the hook installer, the test tools and history. `npm` is a script with an env-node shebang, so it needs a Node on `PATH`. There is no recorded Node path anywhere. |
| node-pty | Version 1.1.0 is built on N-API, and its prebuilds are keyed by platform and arch, not by the Node ABI. |
| Env layering | `_ccrc_knob` reads the environment, then `ccrc.env`, then the default, and reports `KNOB_FROM`. The test-box overlay (`TB_OVERLAY_KEYS`, `~/.ccrc/testbox.env`) is the existing precedent for a file read below `ccrc.env`. Box-wide test keys are file-only (`TBOXWIDE` in `ccd/ccrc-test`). `ccd/graph-resolve`'s `_gr_knobs` accepts only the four source words it knows. `deploy/gen-settings-lib.mjs` copies only fixed column-0 lines into the settings library. |
| Sizing readers | Slice limits are rendered by `_inst_slice_limits` into `app-claude-session.slice.d/limits.conf` (24G memory, 6G swap). Pane-scope values are hard-coded in `ccd/ccd-cap-scopes` (`MemoryHigh=8G MemoryMax=12G MemorySwapMax=2G`) with no knob. Heavy slots come from `_test_knobs`, graph values from `_graph_knobs` (the budget is rendered into the graph unit) and the sweep batch from `_upd_sweep_knobs`. |
| Run cap | `server/src/coord/caps.ts#deriveCap` is L1. Its slice limit comes from the agent's cgroup read (`agent/src/pressure.ts`), never from `CCRC_SESSION_SLICE_MEMORY_MAX`. |
| Install spine | `CCRC_INST_SPINE` is one ordered list, run by both `cmd_install` and `cmd_update`. `_inst_tree` makes `~/ccrc-versions/<tag>`, copies the tree in with `rsync -a --delete --checksum`, and flips `~/ccrc`. `~/.ccrc/installed` is written last, by `_inst_installed`, so it is absent during a box's first install. Rollback and the health gate's restore arm 1 both flip back through `_ver_flip_back`. |
| Doctor | `_check_gh_auth` has four FAIL branches: `gh` missing, not signed in, no `repo` scope, and the `gh auth status` timeout. `_check_git_email` FAILs by design. On darwin the linger check always WARNs; on Linux "not enabled" is a FAIL. Install's exit code is doctor's, so a step failure and a doctor FAIL both exit 1. An update that completes under a failing doctor exits 3. |
| Accounts | A fresh roster is one `upstream` row, `claude`, from `deploy/accounts.default.json`. `_acct_auth_start` refuses the upstream row and macOS. Claude Code's `auth login --claudeai` (the same call `ccd-account-auth`'s `_auth_login` makes) signs in the row's config home directly. The seed op accepts the upstream row: `deploy/account-op.mjs`'s `seedPathsOf` maps it to `$HOME/.claude.json`, with no trust copy. |
| Projects and start | `ccd project-add --name <n> (--url <u>\|--empty)` accepts only `https://github.com/<o>/<r>.git` or `git@github.com:<o>/<r>.git`. It never leaves a half-added project. `ccd enable <wrapper> <project>` starts the session that `POST /api/sessions` starts. |
| First run | `pwa/src/screens/FleetScreen.tsx` already draws a `.first-run` empty state ("No sessions yet"). No stored fact says a session has ever run. `continuity_starts` (one row per start hook) has one writer and no deleter. |
| CI | There is no container, systemd-in-CI or install end-to-end job today. `macos.yml` is the precedent for a called workflow in `full-suite`'s `needs`. A workflow file that exists only on a branch cannot be dispatched by itself. |

## 2. Waves, tickets and order

| Wave | Ticket (epic) | Pull request | Spec |
|---|---|---|---|
| 1 | `plan-1` (plan) | this plan | all |
| 2 | `sizing-1` (sizing) | the sizing decider, `sized.env`, the `sized` layer, the pane-scope keys, doctor's view | §2.6 |
| 3 | `sizing-2` (sizing) | `overlord sizing` and `sizing apply`; installed boxes unchanged until apply | §2.6, §5 |
| 4 | `bundles-1` (bundles) | the release builds, checksums and attests the three bundles and `install.sh`; the Node pin | §2.3, §2.1 (D11) |
| 5 | `bootstrap-3` (bootstrap, new) | the private Node: the pin's fetcher, the resolver and the shim, every call site, `update --private-node` | §2.4 (Node), D5, D12 |
| 6 | `bundles-2` (bundles, new) | the updater picks its own bundle; no `npm ci` with a matching bundle; the code-map venv off the install path | §2.3, §2.8, D10 |
| 7 | `bootstrap-1` (bootstrap) | the pipe-safe bootstrap, the survey, the one plan, the one consent, `--yes`; the bash 3.2 scan | §2.1, §2.2, §2.4 (asked once) |
| 8 | `bootstrap-2` (bootstrap) | packages in one `sudo`, linger, the profile line, Node and bundle fetch, Claude Code, the hand-off, the finish and the final doctor | §2.4, §2.5, D13 |
| 9 | `finish-1` (finish) | `overlord setup`: Claude, GitHub, git identity, the first project, the first session, the address | §2.5, §2.7 (command) |
| 10 | `finish-2` (finish) | the first-run screen and its server read; doctor's first-session WARNs and linger (a WARN on Linux, not applicable on macOS) | §2.7, §2.5 (doctor), §2.4 |
| 11 | `proof-1` (proof) | the end-to-end install jobs, the fallback and pipe cases, and the timed runs recorded with the release | §5 |
| 12 | `sizing-3` (sizing, added 2026-12-08) | the test runs' memory cap derived with the session slice's, the two within the machine less its reserve; the test runs' CPU quota from the cores | §2.6 |

**Plan record changes** (the coordinator makes them).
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
  W7 --> W5
  W5 --> W6["6 bundles-2"]
  W2 --> W10["10 finish-2"]
  W9 --> W10
  W5 --> W8["8 bootstrap-2"]
  W6 --> W8
  W7 --> W8
  W9 --> W8
  W10 --> W8
  W3 --> W11["11 proof-1"]
  W8 --> W11
  W10 --> W11
```
*Figure 1. Wave order. An arrow means "merged before the next one is dispatched". Waves 2, 4, 7 and 9 start together once this
plan lands.*

**Why this order.**
- Wave 5 needs wave 4's `deploy/node-pin.env`, and reuses wave 7's bash 3.2 scan for its library.
- Wave 6 needs wave 4's bundles and wave 5's private-Node fact, because the picker's rule is "private Node, supported
  platform, row present".
- Wave 8 is the join. The bootstrap fetches the Node through wave 5's fetcher and the bundle by wave 6's name grammar, asks
  through wave 7's consent, and ends by calling wave 9's `ccrc setup`. It also waits for wave 10: its final doctor case
  runs the real doctor, whose exit on a box without `sudo` depends on wave 10's linger and `gh_auth` rows.
- Wave 10 waits for wave 2 because both change doctor's checks and the core doctor test, and wave 10's "exactly these
  WARNs" case must be measured with wave 2's sizing lines already in doctor. It waits for wave 9 because its server read
  and panel are built against the setup record wave 9 writes, tested against the shipped writer rather than the
  contract alone.
- Waves 2 and 3 call the sizing op as `"${CCRC_NODE:-node}"`, a form wave 5's census accepts, so their order against wave 5
  does not matter.
- Wave 11 proves the whole path, so it comes last.

**Collisions and side-by-side safety.** Every pair of waves whose Files lists name the same file has a row. A pair marked
sequential is ordered by Figure 1, so the later wave builds on the earlier one's merged text. For every other row, the
second of the pair to land merges `origin/main` under worker clause 16's conflict trigger. The edits are small and in
different hunks unless the row says otherwise.

| Pair | Shared files |
|---|---|
| 2 and 3 | `ccd/ccrc` (wave 2's knob layer and spine step, wave 3's `cmd_sizing` and verb row); `shared/api.ts`: sequential (3 after 2) |
| 2 and 5 | `ccd/ccrc` (wave 2's `_inst_sizing` in `CCRC_INST_SPINE` after `_inst_env`; wave 5 inside `_inst_tree`, `cmd_install` and `cmd_update`, and every Node call site); `ccd/ccrc-doctor-checks`; `ccrc-doctor-core.test.ts`; `ccrc-install-tree.test.ts` |
| 2 and 6 | `ccd/ccrc`; `ccd/ccrc-doctor-checks`; `ccrc-install-tree.test.ts`; `ccrc-install-versioned.test.ts` |
| 2 and 8 | `ccd/ccrc`'s `cmd_install` (`INST_FRESH` in wave 2, the exit code and darwin preflight in wave 8); `ccrc-install-tree.test.ts`; `ccrc-doctor-core.test.ts` if wave 8 moves its healthy-box builder: sequential (8 after 10, after 2) |
| 2 and 9 | `ccd/ccrc`; `shared/api.ts` |
| 2 and 10 | `ccd/ccrc-doctor-checks`; `ccrc-doctor-core.test.ts`; `shared/api.ts`: sequential (10 after 2) |
| 3 and 5 | `ccd/ccrc`; `ccd/install-session-hooks.sh` (wave 3's deny twin, wave 5's Node call) |
| 3 and 6 | `ccd/ccrc` (wave 3's `cmd_sizing`, wave 6's `_upd_resolve`, `_inst_tree` and `_inst_graphify_engine`) |
| 3 and 8 | `ccd/ccrc` (wave 3's `cmd_sizing`, wave 8's `cmd_install`) |
| 3 and 9 | `ccd/ccrc`'s verb table and help; `server/src/coord/approvalguard.ts` and `approvalguard.test.ts`; `shared/api.ts`'s `childDenyRules`; `ccd/install-session-hooks.sh`'s twins and `install-session-hooks.test.ts`; `CLAUDE.md` |
| 3 and 10 | `shared/api.ts` |
| 4 and 6 | `ccrc-update-fetch.test.ts`: wave 4 changes no updater code; it adds one fixture case that pins the old reader's line 1: sequential (6 after 5, after 4) |
| 5 and 6 | `ccd/ccrc` (wave 6 replaces wave 5's `npm ci` line in `_inst_tree`); `ccd/ccrc-doctor-checks`; `ccrc-install-tree.test.ts` (wave 6 adds to wave 5's no-Node block); `ccrc-update-kept.test.ts`: sequential (6 after 5) |
| 5 and 8 | `ccd/ccrc`; `ccrc-install-tree.test.ts`; `ccrc-doctor-core.test.ts` if wave 8 moves its healthy-box builder: sequential (8 after 5) |
| 5 and 9 | `ccd/session-hook.sh`; `ccd/install-session-hooks.sh`; `ccd/ccrc` |
| 5 and 10 | `ccd/ccrc-doctor-checks`; `ccrc-doctor-core.test.ts` |
| 6 and 8 | `ccd/ccrc`; `ccrc-install-tree.test.ts`: sequential (8 after 6) |
| 6 and 9 | `ccd/ccrc` (wave 6's `_inst_tree` and `_inst_graphify_engine`, wave 9's `_inst_dirs` and `cmd_setup`) |
| 6 and 10 | `ccd/ccrc-doctor-checks` (wave 6's graphify check, wave 10's `gh_auth` and linger checks) |
| 7 and 8 | `install.sh`; `install-sh.test.ts`; `install-bootstrap.test.ts`: sequential (8 after 7) |
| 8 and 9 | `ccd/ccrc` (wave 8's `cmd_install`, wave 9's `cmd_setup` and `_inst_dirs`): sequential (8 after 9) |
| 8 and 10 | `ccrc-doctor-core.test.ts`, only if wave 8 moves its healthy-box builder: sequential (8 after 10) |
| 9 and 10 | `shared/api.ts`: sequential (10 after 9) |

## 3. The wave files

Each wave is one plan file in this directory. Its H1 names its ticket, and it starts with a pointer to this index's global
constraints, which bind it.

| Wave | Plan file |
|---|---|
| 2 | `2026-12-05-effortless-install-w02-sizing-decider.md` |
| 3 | `2026-12-05-effortless-install-w03-sizing-command.md` |
| 4 | `2026-12-05-effortless-install-w04-release-bundles.md` |
| 5 | `2026-12-05-effortless-install-w05-private-node.md` |
| 6 | `2026-12-05-effortless-install-w06-bundle-picker.md` |
| 7 | `2026-12-05-effortless-install-w07-bootstrap-survey.md` |
| 8 | `2026-12-05-effortless-install-w08-bootstrap-install.md` |
| 9 | `2026-12-05-effortless-install-w09-terminal-finish.md` |
| 10 | `2026-12-05-effortless-install-w10-first-run-screen.md` |
| 11 | `2026-12-05-effortless-install-w11-install-proof.md` |
| 12 | `2026-12-08-effortless-install-w12-test-slice-sizing.md` |

## Open choices (the coordinator ruled yes to every recommendation)

1. **The slice limits on the large box** (D-9447). *Yes:* the formulas as given. They keep the per-session values and
   counts, and derive the slice memory and swap limits from the machine, so a sized large box runs about twice the runs. The
   box keeps 24G and 6G until its operator runs `sizing apply`.
2. **The ticket split** (section 2). *Yes:* add `bundles-2` and `bootstrap-3`, narrow `bundles-1`, and add the checkpoints
   `bundles-start` and `bootstrap-converges`. The coordinator updates the plan record.
3. **The first account** (D-9449). *Yes:* sign in the seeded upstream row.
4. **`gh` without the `repo` scope** becomes a WARN too, not only "not signed in" (wave 10). *Yes.*
5. **Where the proof runs.** *Yes:* the daily run, a dispatched full run and the stable gate, never a pull request or the
   queue.

## Known limits

- **No Intel macOS leg in the proof**, unless a hosted Intel runner exists when wave 11 is built. The Intel Mac path (the
  platform-free tarball with the private Node and no Node on `PATH`) is then proved by wave 5's fixture test only. It sits
  beside D-9450, which limits the macOS proof in the same way.

## Deviations found

- **D-9447** (`large-box-slice-not-kept`): spec §2.6 asks the formulas to "keep today's values on a machine about the size of
  the large box", and also calls the 24G slice limit wrong for a 128 GiB machine. The formulas keep the large box's
  per-session values and every count, and derive its slice limits from the machine: 109G of memory where today's value is
  24G, and 8G of swap where today's value is 6G. The box itself keeps 24G and 6G until its operator runs `sizing apply` (D8).
  The coordinator confirmed this (open choice 1).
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
