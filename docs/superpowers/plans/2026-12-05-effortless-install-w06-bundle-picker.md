# Effortless install wave 6: the updater takes its bundle; nothing builds on the box (`bundles-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** a private-Node box on a bundle platform downloads its platform's bundle and runs no `npm ci` and no compiler, and
the code map's Python environment builds in the background instead of on the install path.

**Spec:** §2.3, §2.8, D10. **Depends on:** waves 4 and 5. **Collides with:** waves 2 and 10 (index, section 2). The pull
request body names `ccd/ccrc` as a Go core and Windows port collision.

## Files

- Modify:
  - `ccd/ccrc`:
    - `_upd_resolve` gains a picker, `_upd_pick_asset`;
    - `_upd_fetch` uses the picked asset's digest and `.sigstore.json`, and passes `--subject`;
    - `_inst_tree` copies `bundle.json` into the version tree, keeps `node_modules` from a bundle, and skips
      "(4) THE DEPS" when the bundle's `abi` matches the Node the tree will run;
    - `_ver_kept`;
    - `_inst_graphify_engine` builds the venv in the background.
  - `ccd/ccrc-doctor-checks`: the graphify check reads `building` as a WARN with the job's log path.
  - Tests:
    - `ccrc-update-fetch.test.ts`;
    - `ccrc-install-tree.test.ts` (with wave 5's no-Node block);
    - `ccrc-install-versioned.test.ts`;
    - `ccrc-install-graphify.test.ts`;
    - `ccrc-doctor-graphify.test.ts`;
    - `ccrc-update-kept.test.ts`.

## Interfaces

- `_upd_pick_asset` reads the `SHA256SUMS` file `_upd_resolve` already downloads into `$UPD_STAGE` (named once, as a new
  `UPD_SUMS_FILE`) and sets `UPD_TARNAME` and `UPD_TARSUM`. It picks `ccrc-<UPD_VERSION>-<plat>.tar.gz` when all of these
  hold:
  - `INST_PRIVATE_NODE` is `yes` (wave 5);
  - `_pn_platform` names a bundle platform;
  - that line exists in `SHA256SUMS`.

  Otherwise it keeps line 1. It never derives `UPD_VERSION` from a bundle's name.
- `--subject` is passed to the installed verifier for a bundle. An installed verifier without `--subject` is impossible
  here, because the picker and the flag ship in the same tree as the verifier the box runs.
- **Where `bundle.json` lives.** It sits at the bundle's root (wave 4). `_inst_tree` copies it to
  `~/ccrc-versions/<tag>/bundle.json`, beside the five subtrees its `rsync` places, so `_ver_kept` and a later keep or
  rollback read it from the version tree. A tree placed from the platform-free tarball has none.
- **The modules decision.** `_inst_tree` computes the Node this tree will run with `_pn_target` (wave 5) and fetches it
  (`_pn_fetch` is idempotent, so `_inst_private_node` then finds it in place). It keeps the bundle's `node_modules`, with
  `--exclude node_modules` dropped from the `rsync`, when `bundle.json`'s `abi.nodeMajor` equals that Node's major and its
  `abi.napi` is at most that Node's `process.versions.napi`. Otherwise it removes the bundle's `node_modules` and runs
  `PATH="<that Node's bin>:$PATH" npm ci --omit=dev`, the census's form, so `npm` runs on the private Node even with no
  Node on `PATH`. A mismatch never fails the update.
- The background venv:
  - On Linux it runs as a transient `systemd-run --user --unit ccrc-graphify-engine-<ts>` that builds into
    `~/.ccrc/graphify-venv.partial`, then renames it.
  - On darwin it runs as a detached child with its log at `~/.ccrc/graphify-venv.log`.
  - The code map stays absent until the venv exists, and the sweep already skips while the engine is missing (verify this
    in step 3).

## Steps

- [ ] **Step 1: Red tests — the picker** (`ccrc-update-fetch.test.ts`).
  - A private-Node box on `linux-amd64` takes the bundle with its digest and `--subject`.
  - A system-Node box takes line 1.
  - A one-line `SHA256SUMS` gives line 1.
  - A missing platform line gives line 1.
  - A bundle digest mismatch refuses by name.
  - A bundle whose `.sigstore.json` is 404 is refused without `--allow-unsigned`, as the tarball's is.
- [ ] **Step 2: Red tests — no `npm` with a matching bundle** (`ccrc-install-tree.test.ts`).
  - With a bundle tree and a private Node of the same major and at least its N-API level, the `npm` recorder is empty and
    `node_modules` is in place.
  - A private Node of the same major at a different patch version still matches.
  - With another major, `npm ci --omit=dev` runs once.
  - **Bundle mismatch with no Node on `PATH`**, in wave 5's no-Node block: the fallback `npm ci` runs on the private Node.
  - `bundle.json` is in the version tree, and a kept bundle version is kept.
- [ ] **Step 3: Red tests — the venv off the path.**
  - `ccrc install` returns before the venv exists.
  - The `systemd-run` recorder holds one transient unit.
  - Doctor's graphify line is `WARN … building`, not FAIL.
  - A second install while the build runs starts no second one.
  - Update `ccrc-install-graphify.test.ts`'s step census.
- [ ] **Step 4: Implement**, then run the three families, `ccrc-update-kept`, `node-callsites` and `install-census`. Commit.
