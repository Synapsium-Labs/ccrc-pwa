# Effortless install wave 5: the private Node (`bootstrap-3`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** a box that opts in runs Overlord on a private, checksum-verified Node that every unit, script, `npm` and `npx`
call finds without `PATH`, and that follows the tree through every flip; a box that does not opt in runs exactly what it
runs today.

**Spec:** §2.4 (Node), D5, D12. **Depends on:** wave 4 (`deploy/node-pin.env`) and wave 7 (the bash 3.2 scan,
`server/test/bash32Helpers.ts`). **Collides with:** waves 2, 3, 6, 8, 9 and 10 (index, section 2). The pull request body names
`ccd/ccrc`, `deploy/deploy.sh` and `ccd/install-session-hooks.sh` as Go core collisions, and `ccd/ccrc` as a Windows port
collision.

## Files

- Create:
  - `ccd/ccrc-node` (the shim);
  - `ccd/lib/private-node.sh` (the fetcher, the target rule, the resolver and the platform names; bash 3.2);
  - `server/test/private-node.test.ts`;
  - `server/test/node-callsites.test.ts`.
- Modify:
  - `ccd/ccrc`:
    - `_pn_resolve` called once near the top, and every Node, `npm` and `npx` call site, the presence probes included,
      changed to a form the census accepts. At the plan's base `ccd/ccrc` holds 11 `command -v node` probes, in
      `_box_health`, `cmd_wrappers`, `cmd_passwd`, `cmd_auth`, `cmd_account`, `_models_deps`, `_codex_runtime_wanted`,
      `cmd_install`, `cmd_backup`, `cmd_coordination_snapshot` and `_bak_snap_class`; step 1's census is the full list;
    - `cmd_install` and `cmd_update`: `INST_PRIVATE_NODE` decided once before the spine; the `--private-node` flag, which
      `cmd_update` passes on the staged spine's argv;
    - `_inst_tree`: computes `INST_PN_TARGET` once, calls `_inst_private_node` before its `npm ci` and before the flip,
      and runs its `npm ci` in the census's `npm` form (no new spine step, so `CCRC_INST_SPINE` is unchanged);
    - `_ver_flip_back`: both forms of `spine_env` unset `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX`;
    - `_upd_backup_set` (one more `_upd_backup_copy` line, `ccd-lib-private-node.sh`) and `_uninst_tree_bins` (the
      removal list and its message): the eighth library;
    - `ccrc versions --prune` and `_ver_gc` keep every Node a kept tree names;
    - `_inst_bins` places the shim;
    - `_inst_plist_server`;
    - `_inst_units` renders the shim path where units name it.
  - `ccd/ccd`:
    - `_ccd_lib_load` loads `ccd/lib/private-node.sh` as its eighth pinned library: `__ccd_lib_files`, `__ccd_lib_pins`
      and a new `__CCD_LIB_PRIVATENODE_SHA256`;
    - it calls `_pn_resolve` once after the load, which also covers `ccd/lib/door.sh` (sourced by `ccd`);
    - its two `command -v node` probes take the accepted probe form;
    - `_tmux_new_session` starts the tmux server with `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX` unset, so no pane inherits
      either.
  - `ccd/ccd-entry-install.py`: renders the eighth pin and places `private-node.sh` under `~/.local/libexec/ccrc/lib/`
    beside the other seven.
  - `server/test/ccdWsHelpers.ts`: a `CCD_PRIVATENODE_LIB` constant beside `CCD_ALIASES_LIB`, and `CCD_LIBS` gains it.
  - Standalone scripts that never source `ccd/ccrc`, each sourcing the library as the rule below says:
    `ccd/ccd-account-health`, `ccd/ccd-usage-sweep`, `ccd/ccrc-codex`, `ccd/install-session-hooks.sh` (its `node -e`),
    `ccd/ccrc-adopt`, `ccd/ccd-history-sweep` (history's `.mjs` files spawn Node children by `process.execPath`), and any
    other file step 1's census names. The test tools (`ccd/ccrc-test`, `ccd/ccrc-testbox-admin`, `ccd/testbox-parity`)
    source `ccd/ccrc` and inherit its resolution; their bare calls change to `"$CCRC_NODE"`.
  - `ccd/session-hook.sh`: every Node call (the compact helper's calls, the digest fallback and its probe, the approval
    route's probe and its verify call) goes through the shim's absolute path; the hook never sources the library.
  - `deploy/ccrc.service`, `deploy/ccrc-agent.service` and `deploy/systemd/ccd-quiz-weekly.service`: `ExecStart` names
    `%h/.local/libexec/ccrc/ccrc-node`.
  - `ccd/lib/kit-ccrc.json`: the `ccrc-mcp` `command` names the shim's absolute path, rendered at install.
  - `deploy/deploy.sh`: it places the shim, and the library as the eighth in its library placement and its backup list.
  - `ccd/ccrc-doctor-checks`: `_check_node`, and every Node presence probe. At the plan's base there are 13, in
    `_check_node`, `_check_auth`, `_check_wrappers`, `_check_skills`, `_check_accounts`, `_check_credentials`,
    `_check_build`, `_check_models`, `_check_codex`, `_check_timeout`, `_check_history` (two) and `_check_playwright`.
    Each takes the accepted probe form. The checks source `ccd/ccrc`, so they inherit its resolution.
  - Tests:
    - `ccd-lib-load.test.ts` (the eighth library and its pin);
    - `units-limitcore.test.ts`;
    - `darwin-role-plist.test.ts`;
    - `install-census.test.ts`;
    - `ccrc-install-tree.test.ts`;
    - `ccrc-install-versioned.test.ts` (read for its spine list, which this wave leaves unchanged);
    - `ccrc-update-kept.test.ts` (prune and the flip back);
    - `ccrc-doctor-core.test.ts` (the node block, and the no-Node-on-`PATH` case).

## Interfaces

- **Which Node a tree runs** is one file, `~/ccrc-versions/<tag>/.node`, holding a version such as `22.16.0`. The current tree
  is `~/ccrc`, so `~/ccrc/.node` names the Node the box runs now. A tree with no `.node` runs the system Node. There is no
  other record: a flip of `~/ccrc` (an update, a rollback, the health gate's restore) changes the Node with it.
- `ccd/lib/private-node.sh` is sourced, never run, stays in the bash 3.2 subset, and defines:
  - `_pn_platform`: prints the Go name (`linux-amd64`, `linux-arm64`, `darwin-arm64`, `darwin-amd64`) or nothing.
  - `_pn_node_plat <go-name>`: prints Node's name (`linux-x64`, `linux-arm64`, `darwin-arm64`, `darwin-x64`).
  - `_pn_pin <pin-file> <key>`: reads one key by `grep` and `sed`, never by sourcing.
  - `_pn_fetch <pin-file> <root>`:
    - It downloads `${CCRC_NODE_DIST_URL:-https://nodejs.org/dist}/v<ver>/node-v<ver>-<plat>.tar.gz` into
      `<root>/<ver>.partial.<pid>`.
    - It checks the pin's sha256 and refuses a mismatch by name.
    - It extracts, renames to `<root>/<ver>`, prints `<ver>` and returns 0. It is idempotent when `<root>/<ver>` already
      exists.
  - `_pn_target <current-ver> <pin-file> <floor>`: prints the version the tree should run. It is the pin's version when
    `<current-ver>` is empty, when its major differs from the pin's, or when it is below `<floor>` (the staged tree's
    `server/package.json` `engines.node`, read with `jq`). Otherwise it is `<current-ver>`: the private Node stays where it
    is (spec §2.4). It reads no file but the pin.
  - `_pn_resolve`: sets and exports `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX`, unless `CCRC_NODE` is already set in the
    environment, which wins (so a child of `ccd/ccrc`, and the bootstrap's install child, inherit the parent's choice).
    When `~/ccrc/.node` names a version whose `~/.ccrc/node/<ver>/bin/node` is executable, `CCRC_NODE` is that path and
    `CCRC_NODE_PATH_PREFIX` is `<that bin dir>:`. Otherwise `CCRC_NODE=node` and the prefix is empty, which is exactly
    today's resolution.
- **How a call site names Node.** The census in step 1 accepts only these forms:
  - `"$CCRC_NODE"`, or `"${CCRC_NODE:-node}"` (waves 2 and 3 use the second before this wave lands);
  - the shim's path, in units, the plist and the kit file;
  - `PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npm …` and the same for `npx`: the private Node's `bin` directory is prepended
    for that child only, so `npm`'s env-node shebang finds the private Node even when no Node is on `PATH`;
  - `process.execPath` for a Node child spawned from an `.mjs` file.
- **How a presence probe names Node.** `command -v "${CCRC_NODE:-node}"` (or `command -v "$CCRC_NODE"` after
  `_pn_resolve`), or a test that the shim is executable. The census rejects a bare `command -v node`, `type node` and
  `which node`. On a box whose only Node is the private one, every probe then finds it: no Node-gated doctor check FAILs
  or WARNs "not on PATH" there.
- **One resolver, one owner.** `ccd/lib/private-node.sh` is the only definition of `_pn_resolve`, `_pn_target` and the
  rest. `ccd/ccd` reaches it as its eighth pinned library (`_ccd_lib_load`, with the same refusal as the other seven
  when the file or its pin does not match). `ccd/ccrc` sources the copy beside it in its tree (`$CCRC_HERE/lib/`). The
  standalone scripts source it by the rule below. Units, the plist, the kit file and `ccd/session-hook.sh` reach Node
  through the shim. No file carries a copy of the resolver.
- **Standalone scripts** that never source `ccd/ccrc` source the library the way `ccd/ccd-usage-sweep` finds the settings
  library: from `lib/private-node.sh` beside the script, else `~/.local/libexec/ccrc/lib/private-node.sh`. Then they call
  `_pn_resolve`. When neither copy can be sourced (a box placed before this wave), the line falls back to
  `: "${CCRC_NODE:=node}"`. A script that sources `ccd/ccrc` (the test tools, the doctor checks) inherits its resolution.
- **The session hook** calls `"$HOME/.local/libexec/ccrc/ccrc-node"` wherever it calls `node` today, and probes the shim
  instead of `command -v node`. The hook runs in every session and must not source a library per call; the shim reads
  `~/ccrc/.node` on each run, so a flip is seen at the next call.
- **No inherited stale value.** `_tmux_new_session` creates the tmux server with `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX`
  unset, so a pane never carries the value of whichever `ccd` created the server; a pane's `ccd` resolves afresh from
  `~/ccrc/.node`. Both forms of `_ver_flip_back`'s `spine_env` unset both too, so a kept tree's spine resolves its own
  `.node` and never runs on the Node of the tree it replaces.
- `ccd/ccrc-node` is POSIX `sh` and is installed at `~/.local/libexec/ccrc/ccrc-node`. When `$HOME/ccrc/.node` names a
  version whose `~/.ccrc/node/<ver>/bin/node` is executable, it execs that node. Otherwise it execs `/usr/bin/env node`,
  today's resolution. It never changes `PATH`, so sessions' own `PATH` is never changed.
- `INST_PRIVATE_NODE` is decided once, before the spine, by `cmd_install` and `cmd_update`: `yes` when the run carries
  `--private-node`, or when `~/ccrc/.node` exists (the tree running now is on the private Node). Otherwise `no`.
  `cmd_update` carries it into the staged spine as an explicit `--private-node` on the spine's argv (`spine+=(--private-node)`
  beside `--role`), never through an inherited variable; the staged `cmd_install` then decides from its own argv.
  On a converged box `--private-node` implies `--force`, so the tree is placed again and gets its `.node`. The server and
  agent come up on the private Node through the shim at the spine's normal restart.
- **The first update onto this build** runs the outgoing tree's `cmd_update` and `_upd_resolve`, which know neither the
  flag nor the picker. So it cannot take a bundle or `--private-node`, and the old updater refuses `--private-node` as
  an unknown flag. The private Node arrives with the next update, run as `ccrc update --private-node`. (`ccrc install
  --private-node` is a fresh install's: on an installed box it refuses and points at that update, as fix round 1 ruled.)
  The release notes and wave 8's bootstrap never rely on the first update to bring it.
- **`_inst_tree` decides and writes before the flip.** This wave calls the private-Node step inside `_inst_tree`, before
  the flip, rather than splitting `_inst_tree` into stage and flip; `CCRC_INST_SPINE` keeps its steps. In order:
  1. The copy, unchanged. Its `rsync -a --delete --checksum` names the five subtrees without a trailing slash, so
     `--delete` reaches only inside them and a top-level `.node` or `bundle.json` survives an in-place reinstall with no
     exclude. No exclude is added.
  2. With `INST_PRIVATE_NODE=yes` and a tree `_ver_kept` does not keep, it reads the outgoing tree's version once into
     `INST_PN_FROM` (from `~/ccrc-versions/$VER_CURRENT/.node`, before anything moves) and computes `INST_PN_TARGET`
     once: `_pn_target "$INST_PN_FROM" <staged pin> <staged floor>`. Nothing else computes the target; wave 6 reads the
     same global.
  3. `_inst_private_node "$dest"` only fetches and writes: `_pn_fetch` when `~/.ccrc/node/$INST_PN_TARGET` is absent,
     then `$dest/.node` written atomically (a temporary file and one rename). With `INST_PRIVATE_NODE=no` it does nothing.
     As built (review 5250, recorded in fix round 1): this step is `_pn_inst_tree <dest> <kept-rc>` in
     `ccd/lib/private-node.sh`, not `_inst_private_node`. It computes the target (step 2), fetches, writes `.node` and
     exports (step 4) in one function, and `_inst_tree` keeps the `npm ci` and the flip. With `INST_PRIVATE_NODE=no`
     it removes a `.node` a copy left behind. A second fetch site, `_pn_preflight <tree>`, runs before a verb's tool
     probe when the run opts in and no Node runs at all: in `cmd_install`, and since fix round 1 in `cmd_update` too.
     Both fetch through `_pn_fetch` only. Wave 6's plan still names `_inst_private_node` (carried to wave 6).
  4. It sets and exports `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX` to the target's for the rest of the run, and runs its
     `npm ci` as `PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npm ci --omit=dev …`, so the modules are built on the Node the
     tree will run. Wave 6 replaces this `npm ci` line with its modules decision, in the same form.
  5. The flip.

  So `.node` is in the version directory before the flip, no timer or hook ever sees a current tree without one, and
  `_ver_keep_state` at the spine's end digests it with the rest of the tree. A tree `_ver_kept` keeps (its digest
  re-measures equal) keeps its own `.node` untouched: it is the Node that tree last ran.
- **Flip back.** Rollback and the health gate's restore arm 1 both flip through `_ver_flip_back`. The old tree's `.node`
  names the old Node, which is still on disk, so the flip returns to it with no step of its own and no download.
- **Prune.** One helper, `_pn_prune`, removes each `~/.ccrc/node/<ver>` that no kept tree's `.node` names, and never the
  current tree's. Both pruners call it: `ccrc versions --prune` and `_ver_gc` (its install and update arms).
- `_check_node` reports `PASS node: private <ver>` or `PASS node: system <ver>`. It FAILs a `.node` that names a Node not
  on disk, and a private Node below the tree's floor or of a major other than the pin's.

## Steps

- [ ] **Step 1: Red test — the call-site census** (`node-callsites.test.ts`).
  - Scan these for a `node`, `npm` or `npx` invocation not in one of the accepted forms above:
    - `ccd/` (every file, `.mjs` files for `spawn`/`execFile` of `'node'`);
    - `deploy/*.service` and `deploy/systemd/*`;
    - `ccd/lib/*.json`;
    - `_inst_plist_server`'s template.
  - What counts: a word-boundary `node `, `npm ` or `npx ` command head, `/usr/bin/env node`, `"command": "node"`, and a
    presence probe `command -v node`, `type node` or `which node`. Shebang lines are exempt.
  - Mutation: plant one bare `node -e`, one bare `npm ci` and one bare `command -v node` in a scratch copy, and each goes
    red.
  - It fails on `main` today with every bare site (about 70 candidate lines in `ccd/ccrc` alone, plus `ccd/ccd`, the
    standalone scripts, the session hook, the units and the kit file), which is the list the wave works through.
- [ ] **Step 2: Red tests — the fetcher, the target rule, the resolver and the shim** (`private-node.test.ts`). A fixture "dist"
  directory served by `CCRC_NODE_DIST_URL=file://…` (or a local `python3 -m http.server`, whichever `curl` in the fixture
  supports) holds a tiny `node` tarball.
  - `_pn_fetch` verifies and places it.
  - A digest mismatch refuses by name and leaves no `<ver>` directory.
  - A killed download leaves only `.partial.*`, which a re-run ignores and replaces.
  - `_pn_target`, as a table: empty current gives the pin; the same major at or above the floor stays; another major moves;
    below the floor moves.
  - `_pn_resolve`: a preset `CCRC_NODE` wins; a tree `.node` gives the private path and its prefix; no `.node` gives `node`
    and an empty prefix.
  - The shim runs the private node when `~/ccrc/.node` names one on disk, and `env node` otherwise.
  - The library passes wave 7's `bash32Violations` scan and runs under `bash --posix` with `BASH_COMPAT=3.2`.
- [ ] **Step 3: Red test — no Node on `PATH` at all.** In `ccrc-install-tree.test.ts`, a fixture box whose `PATH` holds no
  `node`, with a private Node at `~/.ccrc/node/<ver>/bin/` whose `node` is a link to the test's own Node and whose `npm` is a
  stub with an env-node shebang that records the Node it ran on. Install the platform-free tarball (the Intel Mac path)
  with `--private-node`: `npm ci --omit=dev` ran, on the private Node. Wave 6 adds the bundle-mismatch case to the same
  block.
  - **Doctor with no Node on `PATH`** (`ccrc-doctor-core.test.ts`): the same fixture shape, a tree `.node` naming the
    private Node on disk. Every Node-gated check listed under Files measures instead of failing: no line in the output
    says Node is not on `PATH`, and `_check_node` reads `PASS node: private <ver>`. Red on `main`, where the probes FAIL.
- [ ] **Step 4: Red tests — the install and update rules** (`ccrc-install-tree.test.ts`, `ccrc-update-kept.test.ts` and
  `private-node.test.ts`).
  - A fresh box installed with `--private-node` gets a tree `.node` and units whose `ExecStart` names the shim.
  - **An installed box with no private Node keeps its Node:** after the update spine, `~/.ccrc/node` does not exist, no
    tree has a `.node`, and the server unit's command resolves through `env node`.
  - **`update --private-node` on a box with no `.node` ends with one.** It runs through `cmd_update` and the staged
    spine: the spine's argv carries `--private-node` (the recorder shows it), the pin is fetched, and the new tree's
    `.node` names it. With the flag dropped from the argv, the case is red.
  - **An update that keeps the major and the floor leaves the Node unchanged:** the new tree's `.node` names the same
    version as the old tree's, and nothing is fetched. One that raises the floor moves it.
  - **`.node` is in place before the flip:** a recorder on the flip (`_plat_ln_swap`) reads `$dest/.node` at the moment
    of the swap and finds the target there.
  - Rollback returns to the old tree's Node.
  - **The health gate's restore** (a planted failing health probe) returns to the old tree's Node, with no download.
  - **The flip back runs on the kept tree's Node:** with `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX` set to the newer
    Node in the caller's environment, a rollback's re-run of a kept tree that has a `.node` runs its spine children on
    that tree's Node (a recorder `npm` notes the Node it ran on). Red until both `spine_env` forms unset the two names.
  - **No pane inherits the value:** `_tmux_new_session` run with both names set starts the server with neither (the
    `systemd-run` and `tmux` recorders show the environment it was given). Red-first.
  - Prune keeps a Node a kept tree names, and removes one no tree names, through `ccrc versions --prune` and through
    `_ver_gc`'s install arm alike.
  - Doctor shows `private` or `system`, and FAILs a `.node` naming a missing Node.
  - **The eighth library** (`ccd-lib-load.test.ts`): `ccd` refuses to start, with the same refusal and exit 125 as the
    other seven, when `lib/private-node.sh` is missing or its pin does not match; with the rendered pin it starts and
    `_pn_resolve` is defined. Red-first.
  - **In-place reinstall keeps `.node` and `bundle.json`.** This is a green characterization test, not a red-first one:
    the copy's `--delete` already reaches only inside the five subtrees, so it passes on `main`'s copy step today. It pins
    that fact so a later change to the copy cannot remove either file.
- [ ] **Step 5: Implement** the shim, the library and the call-site sweep in your own main thread, file by file, through the
  Edit tool: it is mechanical, and step 1's census is its checklist. Then implement the eighth library's load, pin and
  every list that names the libraries, `INST_PRIVATE_NODE` and its argv, `INST_PN_TARGET` and `_inst_private_node`
  inside `_inst_tree`, the two scrubs, the flag, `_pn_prune`, the units, the plist, the kit file and `deploy.sh`.
- [ ] **Step 6: Run** `node-callsites`, `private-node`, `ccd-lib-load`, the `ccrc-install-*` family (`ccrc-install-versioned`
  included, whose spine list must stay as it is), `ccrc-update-kept`, `install-census`, `units-limitcore`,
  `darwin-role-plist`, `ccrc-doctor-core`, `session-hook`, `install-session-hooks` and `typecheck-tests`. Commit.

## Deviations found

- **D-9468** (`private-node-cases-in-new-files`) — steps 3 and 4 place the install, update and doctor cases in
  `ccrc-install-tree.test.ts`, `ccrc-update-kept.test.ts` and `ccrc-doctor-core.test.ts`. Other waves held those files
  while this wave built, so the cases are in three new files with one shared fixture: `ccrc-install-private-node.test.ts`,
  `ccrc-update-private-node.test.ts`, `ccrc-doctor-private-node.test.ts` and `privateNodeFixture.ts`. The cases are the
  plan's. The held files change only where this wave's code changes a line they assert or a fixture they share, each
  with its holder's yes. The task note `docs/superpowers/programs/effortless-install/bootstrap-3.md` lists them.

  The bash 3.2 scan's reader, `server/test/bash32Helpers.ts` (wave 7's), is rewritten under this entry too (review 5250):
  about 500 lines across three commits (568b6ce8c6, de783f35f2, 5010e74aea). Step 1's Node call-site census
  (`node-callsites.test.ts`) needs to find every `node`, `npm` and `npx` command head in `ccd/`, and the bash 3.2 scan
  needs the same reading, so both now use one reader: it carries quote, substitution and heredoc state across lines and
  finds a command head after its prefixes (assignments, `command`, `builtin`, `eval`, `exec`, `env`, `timeout`, `xargs`).
  The two later commits fix what it misread on `ccd/` itself: a bare `{` inside `${…}`, and an array literal's words. The
  same rewrite closes wave 7's two scan minors (the prefix gap and the wrong header example); the task note's minors list
  says what each one measured.
- **D-9474** (`private-node-lib-growth`) — the growth check holds every `ccd/lib/*.sh` like `ccd/ccd` (D-6913), so the
  new `ccd/lib/private-node.sh` is over its limit of 40. The spec put the resolver, the verified fetcher and the target
  rule in that library to keep `ccd/ccrc` under its +40. Measured at the wave's first fast run: +239 net code lines for
  the library, and +250 for the `ccd (program)` row. The waiver `server/test/growth-waivers/D-9474-ccd-lib-private-node-sh.json`
  takes `maxDelta` 239 for that file only, which lifts the program row by the same 239.
- **D-9475** (`topology-range-version-blobs`) — the topology guard's range row reads every blob the branch introduces.
  Three early blobs of `server/test/private-node.test.ts` carry a malformed four-part version fixture, which the public
  IPv4 class reads as an address. The fixture is a version the semver check must refuse, not an address. Those blobs were
  already on the public pull request, and the tip now writes the fixtures in a private range. The coordinator ruled out
  a history rewrite (no session force-pushes) and a token exemption (it would spell the strings into `main` for good).
  So `RANGE_EXEMPT_BLOBS` in `server/test/topology-clean.test.ts` exempts those three git object ids, from the range row
  only and for the public IPv4 class only. Its cases pin that the same token in any other blob, in a new blob of that
  same file, or of another class still reds. The tree row is unchanged.
