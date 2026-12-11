# Effortless install wave 6: the updater takes its bundle; nothing builds on the box (`bundles-2`)

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints); deviations live in the index only.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this wave task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** a private-Node box on a bundle platform downloads its platform's bundle and runs no `npm ci` and no compiler, and
the code map's Python environment builds in the background instead of on the install path.

**Spec:** §2.3, §2.8, D10. **Depends on:** waves 4 and 5. **Collides with:** waves 2, 3, 4, 5, 8, 9 and 10 (index, section 2). The pull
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
  - `INST_PRIVATE_NODE` is `yes` (wave 5; `cmd_update` decides it before it calls `_upd_resolve`, and it reaches the
    staged spine as `--private-node` on the argv);
  - `_pn_platform` names a bundle platform;
  - that line exists in `SHA256SUMS`.

  Otherwise it keeps line 1. It never derives `UPD_VERSION` from a bundle's name. The picker runs in the updater of the
  tree the box runs now, so the first update onto this build, run by an older updater, always takes line 1 (wave 5's
  "first update" rule).
- `--subject` is passed to the installed verifier for a bundle. An installed verifier without `--subject` is impossible
  here, because the picker and the flag ship in the same tree as the verifier the box runs.
- **Where `bundle.json` lives.** It sits at the bundle's root (wave 4). `_inst_tree` copies it to
  `~/ccrc-versions/<tag>/bundle.json`, beside the five subtrees its `rsync` places, so `_ver_kept` and a later keep or
  rollback read it from the version tree. A tree placed from the platform-free tarball has none.
- **The modules decision.** It replaces wave 5's `npm ci` line in `_inst_tree` (wave 5's step 4 of the order there),
  after `_inst_private_node` has fetched and written the target and before the flip. It computes no target of its own: it
  reads wave 5's `INST_PN_TARGET`, the one value `_inst_tree` computed, and the `CCRC_NODE_PATH_PREFIX` wave 5 set to
  that target's `bin`. It keeps the bundle's `node_modules`, with `--exclude node_modules` dropped from the `rsync` for a
  bundle tree, when `bundle.json`'s `abi.nodeMajor` equals the target's major and its `abi.napi` is at most the target's
  `process.versions.napi` (read by running `"$CCRC_NODE" -p process.versions.napi`). Otherwise it removes the bundle's
  `node_modules` and runs `PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npm ci --omit=dev`, wave 5's form, so `npm` runs on the
  target even with no Node on `PATH`. A mismatch never fails the update. A box with `INST_PRIVATE_NODE=no` never picks a
  bundle, so it reaches wave 5's `npm ci` unchanged.
- The background venv:
  - It is built at its final path, `~/.ccrc/graphify-venv`, never built elsewhere and moved: a Python venv records its
    own path in `pyvenv.cfg` and in every `bin/` script's shebang, so a renamed venv's `graphify` fails to start.
  - The build first writes `~/.ccrc/graphify-venv.building` (holding the job's unit name or pid and its log path), then
    creates the venv and installs the engine, then checks `"$venv/bin/graphify" --version`, and removes the marker
    last. A run that finds the venv directory but also the marker treats the venv as unfinished. A marker whose job is
    gone (no unit, no pid) means a dead build: the next install removes that venv and the marker, then starts again.
  - On Linux it runs as a transient `systemd-run --user --unit ccrc-graphify-engine-<ts>`.
  - On darwin it runs as a detached child with its log at `~/.ccrc/graphify-venv.log`.
  - The code map stays absent until the venv exists without a marker, and the sweep already skips while the engine is
    missing (verify this in step 3).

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
  - Doctor's graphify line is `WARN … building`, not FAIL, while the marker stands.
  - A second install while the build runs starts no second one.
  - **The built venv runs.** After the build finishes (the test runs the job's command in the foreground with a stub
    package index that installs a tiny `graphify` console script), `"$HOME/.ccrc/graphify-venv/bin/graphify" --version`
    exits 0, `pyvenv.cfg` names the final path, and the marker is gone.
  - A marker whose job is gone makes the next install rebuild.
  - Update `ccrc-install-graphify.test.ts`'s step census.
- [ ] **Step 4: Implement**, then run the three families, `ccrc-update-kept`, `node-callsites` and `install-census`. Commit.

## Deviations found

- **D-9473** (`bundle-engine-lib-growth`) - the bodies this wave adds would grow `ccd/ccrc` past its +40, so they live in
  two new ccrc-only libraries, which `ccd/ccrc` sources beside `ccd/lib/private-node.sh`: `ccd/lib/ccrc-install-bundle.sh`
  (the asset picker, the symlink check against `MANIFEST.links`, and the decision about a bundle's `node_modules`) and
  `ccd/lib/ccrc-graphify-engine.sh` (the engine venv's background build: ready, building, dead, start). The growth check
  holds a new `ccd/lib/*.sh` to the limit of 40, as it did `private-node.sh` (D-9474). Measured against the merge base by
  the check's own function: +85 and +78 net code lines, and +85 and +86 after review 5563's fix round (the engine job's
  network variables and its identity check). Each carries its own waiver,
  `server/test/growth-waivers/D-9473-ccd-lib-ccrc-install-bundle-sh.json` (`maxDelta` 85) and
  `server/test/growth-waivers/D-9473-ccd-lib-ccrc-graphify-engine-sh.json` (`maxDelta` 88, after the amendment below); no
  other file is waived.
  `ccd/ccrc` itself is +11 net, by the growth check's counting rule (an earlier figure of +15 here came from another count). The
  coordinator issued the number (call 3793's block, answer 55845).

  Amended by review 5580 (the coordinator's ruling, fix round 2): the background job's network environment reaches its
  transient unit through a values file, never argv. `_ge_job_env` writes the set variables of its one list (the proxy
  names in both cases, every `PIP_*`, `REQUESTS_CA_BUNDLE`, `SSL_CERT_FILE`, `SSL_CERT_DIR`, `CURL_CA_BUNDLE`) in systemd's
  EnvironmentFile syntax, single-quoted so every byte reads back, to `~/.ccrc/graphify-venv.env`, created 0600;
  `systemd-run` reads it as `-p EnvironmentFile=` (systemd 241 and later: a transient unit takes `EnvironmentFile=` from
  228, and a backslash inside quotes reads literally from 241, so every byte reads back; this read "239" until follow-up
  `bundles-3`), one code path on every systemd the install supports, with no version gate. The marker names the file
  (`env=`), the job removes it once it starts, `_ge_start` removes it when the unit does not start, and the next start
  removes one a dead start left. This replaces fix round 1's `--setenv=NAME`, which systemd before 250 (Ubuntu 22.04 ships
  249) refuses. With it the engine library is +88 net, and its waiver's `maxDelta` is 88.

  Amended by review 5596 (follow-up `bundles-3`, H): why `_ge_start` starts its own transient unit instead of calling
  `_svc_run_supervised` (`ccd/ccrc`), the owner of "start a supervised process as a transient user unit, or a nohup child
  where there is no manager". CLAUDE.md's consolidation rule asks for a recorded "legitimately different" reason before a
  second mechanism; these are it. First, the job is one-shot: it must run once and end, and `_svc_run_supervised` sets
  `Restart=always` with a start-limit burst on every unit it starts, which would rebuild the venv in a loop after a failed
  build; the build's own failure must stand, read through the marker. Second, the nohup arm must inherit the caller's
  environment (the proxy, pip and CA variables the build needs), and `_svc_run_supervised`'s nohup arm starts from `env -i`
  on purpose, so that a session's variables never reach a long-lived tier. Third, the values need quoting (a proxy password
  can hold any byte), and `_svc_run_supervised`'s envfile is read by two parsers, systemd's and the shell's, so its lines
  must be plain `NAME=value` with nothing to quote; the single-quoted form here is systemd's syntax alone. Fourth, the start
  is identified by a marker the install, doctor and the graph sweep read (`unit=` or `pid=`, `log=`, `env=`), not by the
  one-line answer `_svc_run_supervised` prints. Bending that function to take a one-shot, inheriting, quoting mode would grow
  a parallel mode inside it for one caller, which the same rule forbids. The two share `_svc_have_user_manager`, the one
  answer to "is there a user manager", and nothing else.

  Two departures from the steps are recorded under this entry too (review 5563), beside D-9469 in the task note
  `docs/superpowers/programs/effortless-install/bundles-2.md`. First, `_ver_kept` and `server/test/ccrc-update-kept.test.ts`
  are listed under Modify but did not change: a placed bundle version is kept by the code that already keeps a version, and
  the kept-bundle case went into `server/test/ccrc-install-versioned.test.ts`, beside the other cases on a placed version
  tree. Second, step 3's premise that "the sweep already skips while the engine is missing" was false: the graph sweep
  failed every pass that had no pin. The wave added the sweep's `engine-building` pass status (`ccd/ccd-graph-sweep`),
  which ends such a pass with exit 0 while the build marker stands, and doctor's list of the sweep's status words grew to
  eight with it.
