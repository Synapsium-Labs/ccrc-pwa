# Effortless install wave 5: the private Node (`bootstrap-3`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** a box that opts in runs Overlord on a private, checksum-verified Node that every unit, script, `npm` and `npx`
call finds without `PATH`, and that follows the tree through every flip; a box that does not opt in runs exactly what it
runs today.

**Spec:** §2.4 (Node), D5, D12. **Depends on:** wave 4 (`deploy/node-pin.env`) and wave 7 (the bash 3.2 scan,
`server/test/bash32Helpers.ts`). **Collides with:** waves 2, 3, 9 and 10 (index, section 2). The pull request body names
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
    - `_pn_resolve` called once near the top, and every Node, `npm` and `npx` call site changed to a form the census
      accepts;
    - `cmd_install` and `cmd_update`: `INST_PRIVATE_NODE` decided once before the spine; the `--private-node` flag;
    - a new spine step `_inst_private_node`, right after `_inst_tree`;
    - `_inst_tree`'s `rsync` excludes `.node`;
    - `_inst_bins` places the shim and the library;
    - `versions` prune keeps every Node a kept tree names;
    - `_inst_plist_server`;
    - `_inst_units` renders the shim path where units name it.
  - `ccd/ccd`: its two `command -v node` probes; it calls `_pn_resolve`, which also covers `ccd/lib/door.sh` (sourced by
    `ccd`).
  - Standalone scripts that never source `ccd/ccrc`, each sourcing the library as the rule below says:
    `ccd/ccd-account-health`, `ccd/ccd-usage-sweep`, `ccd/ccrc-codex`, `ccd/install-session-hooks.sh` (its `node -e`),
    `ccd/ccrc-adopt`, `ccd/ccd-history-sweep` (history's `.mjs` files spawn Node children by `process.execPath`), and any
    other file step 1's census names. The test tools (`ccd/ccrc-test`, `ccd/ccrc-testbox-admin`, `ccd/testbox-parity`)
    source `ccd/ccrc` and inherit its resolution; their bare calls change to `"$CCRC_NODE"`.
  - `ccd/session-hook.sh`: the approval verify call and the compact helper's calls.
  - `deploy/ccrc.service`, `deploy/ccrc-agent.service` and `deploy/systemd/ccd-quiz-weekly.service`: `ExecStart` names
    `%h/.local/libexec/ccrc/ccrc-node`.
  - `ccd/lib/kit-ccrc.json`: the `ccrc-mcp` `command` names the shim's absolute path, rendered at install.
  - `deploy/deploy.sh`: it places the shim and the library.
  - `ccd/ccrc-doctor-checks`: `_check_node`, and its own bare `node` call.
  - Tests:
    - `units-limitcore.test.ts`;
    - `darwin-role-plist.test.ts`;
    - `install-census.test.ts`;
    - `ccrc-install-tree.test.ts`;
    - `ccrc-update-kept.test.ts` (prune);
    - `ccrc-doctor-core.test.ts` (the node block).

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
- **Standalone scripts** that never source `ccd/ccrc` source the library the way `ccd/ccd-usage-sweep` finds the settings
  library: from `lib/private-node.sh` beside the script, else `~/.local/libexec/ccrc/lib/private-node.sh`. Then they call
  `_pn_resolve`. When neither copy can be sourced (a box placed before this wave), the line falls back to
  `: "${CCRC_NODE:=node}"`. A script that sources `ccd/ccrc` (the test tools, the doctor checks) inherits its resolution.
- `ccd/ccrc-node` is POSIX `sh` and is installed at `~/.local/libexec/ccrc/ccrc-node`. When `$HOME/ccrc/.node` names a
  version whose `~/.ccrc/node/<ver>/bin/node` is executable, it execs that node. Otherwise it execs `/usr/bin/env node`,
  today's resolution. It never changes `PATH`, so sessions' own `PATH` is never changed.
- `INST_PRIVATE_NODE` is decided once, before the spine, by `cmd_install` and `cmd_update`: `yes` when the run carries
  `--private-node`, or when `~/ccrc/.node` exists (the tree running now is on the private Node). Otherwise `no`.
- `_inst_private_node` (spine, right after `_inst_tree`, so the version directory exists and the tree has just flipped):
  - with `INST_PRIVATE_NODE=yes`, it computes `_pn_target` from the outgoing tree's `.node`, the staged pin and the staged
    floor, runs `_pn_fetch` when `~/.ccrc/node/<target>` is absent, and writes `~/ccrc-versions/<tag>/.node` atomically;
  - with `no`, it does nothing.
  - No step restarts anything between `_inst_tree` and this step, so no process starts in the moment the new tree has no
    `.node` yet.
- `_inst_tree`'s `rsync -a --delete --checksum` excludes `.node`, so an in-place reinstall keeps it.
- `_inst_tree`'s `npm ci` runs on the Node the run resolved: the outgoing tree's private Node, or the one `--private-node`
  just fetched. node-pty is N-API, so modules built on it load on the target too.
- `ccrc install --private-node` and `ccrc update --private-node`: fetch the pin's version first, export `CCRC_NODE` and
  `CCRC_NODE_PATH_PREFIX` for the run, then run the normal spine with `INST_PRIVATE_NODE=yes`. On a converged box the flag
  implies `--force`. The server and agent come up on the private Node through the shim at the spine's normal restart.
- **Flip back.** Rollback and the health gate's restore arm 1 both flip through `_ver_flip_back`. The old tree's `.node`
  names the old Node, which is still on disk, so the flip returns to it with no step of its own and no download.
- `ccrc versions prune` removes each `~/.ccrc/node/<ver>` that no kept tree's `.node` names, and never the current tree's.
- `_check_node` reports `PASS node: private <ver>` or `PASS node: system <ver>`. It FAILs a `.node` that names a Node not
  on disk, and a private Node below the tree's floor or of a major other than the pin's.

## Steps

- [ ] **Step 1: Red test — the call-site census** (`node-callsites.test.ts`).
  - Scan these for a `node`, `npm` or `npx` invocation not in one of the accepted forms above:
    - `ccd/` (every file, `.mjs` files for `spawn`/`execFile` of `'node'`);
    - `deploy/*.service` and `deploy/systemd/*`;
    - `ccd/lib/*.json`;
    - `_inst_plist_server`'s template.
  - What counts: a word-boundary `node `, `npm ` or `npx ` command head, `/usr/bin/env node`, or `"command": "node"`.
    Shebang lines are exempt.
  - Mutation: plant one bare `node -e` and one bare `npm ci` in a scratch copy, and each goes red.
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
- [ ] **Step 4: Red tests — the install and update rules** (`ccrc-install-tree.test.ts`, `ccrc-update-kept.test.ts` and
  `private-node.test.ts`).
  - A fresh box installed with `--private-node` gets a tree `.node` and units whose `ExecStart` names the shim.
  - **An installed box with no private Node keeps its Node:** after the update spine, `~/.ccrc/node` does not exist, no
    tree has a `.node`, and the server unit's command resolves through `env node`.
  - `update --private-node` fetches the pin and writes the new tree's `.node`.
  - An update whose pin keeps the major and the floor keeps the private Node's version; one that raises the floor moves it.
  - An in-place reinstall keeps `.node`.
  - Rollback returns to the old tree's Node.
  - **The health gate's restore** (a planted failing health probe) returns to the old tree's Node, with no download.
  - Prune keeps a Node a kept tree names, and removes one no tree names.
  - Doctor shows `private` or `system`, and FAILs a `.node` naming a missing Node.
- [ ] **Step 5: Implement** the shim, the library and the call-site sweep in your own main thread, file by file, through the
  Edit tool: it is mechanical, and step 1's census is its checklist. Then implement `INST_PRIVATE_NODE`,
  `_inst_private_node`, the `rsync` exclude, the flag, prune, the units, the plist, the kit file and `deploy.sh`.
- [ ] **Step 6: Run** `node-callsites`, `private-node`, the `ccrc-install-*` family, `ccrc-update-kept`, `install-census`,
  `units-limitcore`, `darwin-role-plist`, `ccrc-doctor-core`, `session-hook` (the approval-verify call),
  `install-session-hooks` and `typecheck-tests`. Commit.
