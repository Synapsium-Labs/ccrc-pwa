# The delegation capture rig

What Claude Code emits for `Agent`, `Workflow` and a raw `git worktree add` — hook payloads, admin records,
subagent metadata — measured per installed binary, so the delegation broker (spec
`docs/superpowers/specs/2026-10-04-delegation-broker-design.md` §8.1-§8.2) builds only on measured fields.

- `mockapi.mjs` — a scripted mock of the Anthropic Messages API (header comment documents the script grammar).
- `rig.sh` — runs one binary against the mock in a PRIVATE tmux server (`tmux -L dlg… -f /dev/null`) and a FIXTURE
  HOME under a `ccrc-dlg-rig.*` root, with ccrc's own hook registered by ccrc's own installer in a session named
  `cc-rig-hookcap`. It never names the real HOME (except to find the binary) or the default tmux server, and
  grants tools through `permissions.allow` — never a permission bypass, except in `scenarios-overlord/` (below).
- `scenarios/*.json` — one per measured situation; `covers` names the spec §8.1 questions. An `answerDialog` step
  presses Enter, which takes the dialog's default option, once its text is on the pane, and notes
  `dialog answered: <text>`; a dialog whose text does not appear within the step's timeout is a failure note,
  `answerDialog: no dialog: <text>` (nothing is pressed), and the cell builds `unmeasured`. `interrupt-exit` uses it
  after `/exit`: at Claude Code's "Background work is running" dialog the default is "Exit and stop tasks", as read
  from the pane on 2.1.280 and 2.1.289 only (the note names the dialog, never the option). What is measured after
  it: the session ends (SessionEnd `prompt_input_exit`), the agent emits no SubagentStop, and its tree is left,
  locked.
- `scenarios-overlord/*.json` and `stubs/` — the Overlord's W0 spike (plan
  `docs/superpowers/plans/2026-11-10-overlord/w0-spike.md`; results in
  `docs/superpowers/plans/2026-11-11-overlord-w0-spike-results.md`). These scenarios measure the launch ccd makes, so
  they may carry a permission bypass (D-8203). `check-scenario` refuses a bypass spelled anywhere in a scenario (a
  flag, a `--settings` value, a file the scenario writes: any string or key once JSON escapes are decoded, again inside
  every string that is itself JSON, to `BYPASS_JSON_DEPTH` levels, and each of those strings and the raw text with
  `\xHH`, `\uHHHH` and `\UHHHHHHHH` escapes decoded, a backslash before any line terminator (LF, CRLF, CR, U+2028,
  U+2029) joined with the next line's leading whitespace, every other backslash removed and the letters lower-cased,
  which reads YAML frontmatter and a settings file that is not strict JSON too) unless the file itself sits in this
  directory's own `scenarios-overlord/` (by its physical path, so a directory merely called that does not count), and a
  test holds the delegation corpus bypass-free. A scan that cannot run refuses, and so does a file that is not exactly
  one JSON document (every check reads the last of several, the run all of them). `recapture.sh` and `rig.sh all` never run
  them; each is run by hand, one at a time, with `rig.sh run <version> <file> <out-dir>`, and nothing from a run is
  committed: the results note holds the facts. **Run the set again whenever the fleet's model class advances, and on a
  new Claude Code build before a W1 piece relies on a row it measured** (spec 2026-11-09 §3.3: "W0 and the probes
  measure it again"). Each scenario carries its own `mainMarker` (below), so the re-run needs no environment: 2.1.322's
  main-thread prompt no longer opens with the mock's default marker, and without it the mock files main requests as a
  subagent's and every label times out.
  A scenario may carry, at its top level (all optional; a scenario without them runs exactly as before):
  - `launch.args` — flags from `RIG_LAUNCH_FLAGS` only: one of `RIG_LAUNCH_BARE_FLAGS` alone, or any other with
    exactly one value (the next argument, or `--flag=value`), so no positional argument or subcommand rides a launch;
  - `launch.env` — names from `RIG_LAUNCH_ENV` only (`PATH`, `HOME`, `TMPDIR`, `CLAUDE_CONFIG_DIR` and `ANTHROPIC_*`
    refused, here and in `launch.settings.env`);
  - `launch.settings` — merged over the fixture's `settings.json` with jq's `*`, each `hooks.<event>` array appended so
    ccrc's own hook stays;
  - `launch.files` — `[{in: "cfg"|"repo"|"cfg2"|"root", path, text, exec?}]`, written under the fixture config, the
    fixture repo or the run root at setup, or under the second config when `swapConfig` makes it; a path may name
    `@RIG_PROJECT@`, the project directory Claude Code derives from the fixture repo (for project memory). An entry may
    carry `link` in place of `text` (and no `exec`): the path is then a symbolic link to `link`, which must spell
    `@RIG_ROOT@/` followed by `..`-free segments, so a link never leaves the run root (the sandbox piece's linked skill
    and memory file, plan `2026-11-14-overlord-w1/w1-sandbox.md` Task 1);
  - placeholders `@RIG_ROOT@`, `@RIG_HOME@`, `@RIG_CFG@`, `@RIG_REPO@` and `@RIG_STUBS@`, replaced literally in
    args, env values, settings strings and file texts;
  - `capS` (60 to 5400, the run's cap in place of 1200), `timing: true` (each step's start and `waitReady`'s elapsed
    milliseconds, in the bundle's `timing` file; never in `notes`, which `build-matrix.mjs` reads as failures) and
    `requests: true` (every request the mock answers, in the bundle's `reqs/`);
  - `mainMarker` — the regular expression the mock reads a main-thread request by (its script's own key, over
    `MOCK_MAIN_MARKER` and the default; one that does not compile is refused by `check-scenario` and answered HTTP 500
    by the mock); every `scenarios-overlord` file carries
    `You are (an interactive agent|an agent working with the user|Claude Code)`, which a test holds.
  - `kitCcrc` — `true` (a boolean; any other value is refused): at setup the rig stages this repo's six skill trees in the
    fixture home (`<root>/fixhome/.cc-sessions/<tree>`, the five of `_inst_skills` by `_inst_tree_copy`, and a one-file
    stand-in for the graphify tree, which its installer assembles from a venv package the rig does not have) and runs the
    install spine's REAL `_inst_kit_ccrc`, cut out of `ccd/ccrc`, with `HOME` set to the fixture home and nothing else of
    the real environment. The package it makes, `<root>/fixhome/.cc-sessions/kit/ccrc/<version>/`, is what the placeholder
    `@RIG_KIT_CCRC@` expands to (in args, env values, settings strings and file texts, like the five above). A scenario
    that names `@RIG_KIT_CCRC@` without `kitCcrc: true` is refused. Kit W2 PR B's `kit-w2-skill-name` is the one user:
    whether a brief's bare skill name reaches the package's skill, whether the home's own `CLAUDE.md` loads under
    `--setting-sources project,local`, and whether the permission-bypass launch shows a dialog.
  - `repoUnderHome` — `true` (a boolean; any other value is refused, and so is the key inside `launch`): the fixture repo, the
    directory Claude Code runs in, is made at `<root>/fixhome/repo` instead of `<root>/repo`, and `@RIG_REPO@`, the launch
    line's `cd`, the trusted project in `cfg/.claude.json`, `@RIG_PROJECT@` and the worktree readings follow it. The
    fixture home is then an ancestor of the working directory, as the real home is of a fleet session's workspace, so
    `<root>/fixhome/.claude/CLAUDE.md` (a `launch.files` entry `in: "root"`, path `fixhome/.claude/CLAUDE.md`) is an
    ancestor's project instructions file while the lane's config directory (`CLAUDE_CONFIG_DIR`, `<root>/fixhome/cfg`) is
    another directory, so a canary there is not the config's user memory. Kit W2 PR B's `kit-w2-ancestor-memory` and
    `kit-w2-ancestor-memory-control` (measurement M7) are the users.
  - `kitLiveSettings` — `true` (a boolean; any other value is refused, and so is `true` without `kitCcrc: true`, and so is the key
    inside `launch`): at setup, after the scenario's files are planted, the rig runs ccd's OWN composition of the live kit's one
    `--settings` file in the fixture home, with `HOME` set to it and nothing else of the real environment, so a scenario launches
    with the settings file ccd writes in that run and never a planted copy (review 4464 A6). The definitions are cut out of `ccd/ccd`
    (the roster, which ccd refuses to be sourced without, is the one thing stubbed: `_ccrc_cfg_dir` names `<root>/fixhome/cfg`) and run
    in the order `_spawn_start` runs them for a top-level row: `_account_spawn_compose` over the account deny file the installer wrote
    in the fixture home, `_fleet_spawn_compose` (the fleet pins), then `_kit_live_compose` (not its `check` arm), which reads the lane's
    `env` from the fixture config's `settings.json`, merges the ccrc package's hooks and status line, and writes
    `<root>/fixhome/.cc-sessions/kit/run/<id>.settings.json` (0600, in a 0700 directory). The browser servers' denial and the launch
    profile are not composed: the fixture home enables no browser plugin and the row names no profile. The packages it pins are the
    ccrc package and each `--plugin-dir` of `launch.args` under `<root>/fixhome/.ccrc/kit/`; the row staged is `workdir` alone, the
    fixture repo. `@RIG_KIT_SETTINGS@` expands to that file (in args, env values, settings strings and file texts); a scenario that
    names it without `kitLiveSettings: true` is refused. `server/test/kit-live-argv-scenario.test.ts` holds the file equal, key for key,
    to what ccd's full spawn writes in a harness home (env values replaced by a marker), and `delegation-rig-w0.test.ts` mutates a copy
    of `ccd/ccd` to show the rig reads ccd's code. Kit W2 PR B's `kit-w2-live-arm` is the one user.
  Steps gain `relaunch` `{"mode":"fresh"}` (no `--resume`) and `{"mode":"fork"}` (`--resume <sid> --fork-session`)
  beside `true`, `paneSnap: <name>` (the pane's text, for a dialog), and `sessionsSnap: <name>` (Claude Code's `sessions/*.json`, and each transcript's name and size, at
  that instant). `rig.sh print-launch <version> <scenario> <root>` prints the launch line a run would type, after the same
  setup, and starts nothing.
  **Known limits.** The env names in `launch.settings.env` are a deny-list, not an allow-list: beside the reserved names
  above, any name passes there (`HTTPS_PROXY`, `NODE_OPTIONS` and the like). The bypass check reads spellings, and of a
  shell's unescaping it undoes the backslash only: quote removal (`bypass''Permissions`, `bypass$'\x50'ermissions`,
  `--dangerously-skip"-"permissions`) passes it, as does a bypass assembled at run time (a script a file writes, say);
  each needs code to run. Both guard against accidents in a committed scenario, which review reads; neither is a wall.
  The bypass is D-8203's, the permission bypass ccd's launch uses (the flag, or the `bypassPermissions` mode by
  `--permission-mode`, a settings `defaultMode` or a subagent's `permissionMode`). `--permission-mode dontAsk`, `auto`
  or `acceptEdits`, `--allowedTools` and a hook that allows every tool are not bypasses by that definition, and the
  check passes them; the delegation corpus grants its tools through `permissions.allow`. The `Claude Code` alternative
  in the `mainMarker` above would also match a subagent prompt that opens "You are Claude Code", so the split rests on
  Claude Code's `cc_is_subagent=true` stamp, which the mock reads first. Smaller limits of the check and its rows: the
  raw text is read for two spellings, `bypasspermissions` and `dangerously-skip-permissions`, not the whole pattern the strings
  are read for, so an underscore spelling a later duplicate key hides from the parse passes (the parse keeps the last
  key, so the hidden value never reaches a launch); the `--import` marker row asserts its marker fits in 200
  characters, so under a temp directory long enough to break that it fails on its premise, never passes; and the depth
  row holds `BYPASS_JSON_DEPTH` at two or more, with no row telling three levels from four or a fifth passing. node,
  compiling the marker, inherits the caller's environment, `NODE_OPTIONS` included: that is the operator's environment,
  which a scenario cannot set, not scenario data.
- `scenarios-overlord/kit-*.json` — Kit's wave 0 (plan `docs/superpowers/plans/2026-11-29-kit-w0-launch-measurements.md`;
  results in `docs/superpowers/programs/kit/w0-launch-measurements.md`): five launches of ONE fixture, which differ by
  their `launch.args` alone (a test holds that). The fixture plants one canary per item, `KIT-W0-<ITEM>-CANARY`: a home
  plugin's skill, agent, hook and tool server; the home's own skill, agent, tool server (`.claude.json`) and foreign hook;
  the lane's env entry (`CCRC_KIT_W0_LANE_ENV`) and status line in the home's settings; the repository's own hook, skill
  and agent; and a kit package's skill, agent, hook and tool server under `@RIG_ROOT@/kit-store/kit-pkg`. ccrc's own hook
  carries no canary: it is the one the rig's setup registers with ccrc's installer, read from the hook capture arm. A hook
  canary is the log directory its `transcript-snap.mjs` writes, the status line's is its log file, the lane env's is the
  variable's name in a hook's env list, and every other canary is read from the request dumps. Each scenario answers the
  bypass dialog, sends one prompt whose scripted reply calls one tool (so `PreToolUse` hooks fire), and exits. The launch
  flag `--plugin-dir` is on `RIG_LAUNCH_FLAGS` for them. Run them as every `scenarios-overlord` file is run: by hand,
  one at a time, nothing committed.
- `scenarios-overlord/kit-w3-*.json` — Kit W3 Task 1 (plan `docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md`): M8, two
  carriers of a lane config directory's `CLAUDE.md` under `--setting-sources project,local` (`kit-w3-instructions-append`:
  a copy passed as `--append-system-prompt-file`; `kit-w3-instructions-add-dir`: the copy, named `CLAUDE.md`, in a directory
  passed as `--add-dir`, with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` in the launch's settings env), each beside
  the config's own file and the ancestor's; and M9, `kit-w3-overlord-live`, the Overlord profile's own flags with
  no arm-added sources and a `--settings` file (a `launch.files` entry in the run root) that registers one canary hook
  per profile event, counted per event. `--append-system-prompt-file` and `--add-dir` are on `RIG_LAUNCH_FLAGS` for them,
  one value each. Run them by hand, one at a time, nothing committed.
- `scenarios-overlord/kit-w3-live-{worker,plain,overlord}.json` and `kit-w3-hand-run.json` — Kit W3 Task 6: every role launched on
  its pinned kit, with the launch argv ccd's own spawn composes (`kit-live-argv-scenario.test.ts` holds each equal; the worker's and
  plain's settings file is the rig's `kitLiveSettings` composition, the Overlord's, which the rig cannot compose, is a hand-written file
  whose keys the test holds equal to ccd's), and a plain `claude` typed by hand in the same home afterwards. The hand run uses two
  keys: the step `relaunch {"mode":"bare"}` respawns the pane with none of the scenario's `launch.args` (its env stays), and the
  top-level `hashHome: true` records `sha256sum`'s line for every file under the fixture home before the launch and after the
  last step, in `snapshots/home-hash-before` and `snapshots/home-hash-after` of the bundle (GNU `sha256sum`; without it the files
  come out empty). The step `{"hashSnap": "<name>"}` takes the same record at that instant (`snapshots/<name>`), so a changed
  hash can be placed in a phase. Each record is followed by `snapshots/<name>.json/`, a copy of the fixture config's JSON files
  (depth two under `cfg/`), so a change reads as a diff of keys. `kit-w3-kit-repeat.json` is the kit phase alone with a resume
  relaunch between two `hashSnap` points. Run them by hand, one at a time, nothing committed.
- `recapture.sh` — the corpus's one re-capture script: the steps below, in order (spec §8.2).
- `sanitize.mjs` — raw run bundles → `server/test/fixtures/delegation/<version>/<scenario>.json`, fail-closed on any
  residue of a real path, user or host.
- `build-matrix.mjs` — the fixtures → `server/test/fixtures/delegation/matrix.json` (derived; never hand-edited).

Re-capture (on a box with the binaries; takes hours, runs in the foreground) is one script:

    bash server/test/delegation-rig/recapture.sh --missing      # every installed version the corpus has no directory for
    bash server/test/delegation-rig/recapture.sh                # every installed version: a full re-capture
    bash server/test/delegation-rig/recapture.sh 2.1.292 ...    # exactly these (each must be installed)
    bash server/test/delegation-rig/recapture.sh --dry-run --missing    # print the versions and the steps; make and run nothing

`--missing` is the every-wave case: a version "is in the corpus" when `server/test/fixtures/delegation/<version>/` exists
(`--missing` with named versions is a usage error; a named version that is already in the corpus is captured again). The
versions are resolved ONCE, when the script starts — "installed" is `rig.sh versions`, which `rig.sh all` shares — so a
version installed during the capture waits for the next one; a version that is not `x.y.z` or not installed refuses the
whole run, exit 2, before anything is made. The script then runs, in order, what this section used to be written out as
(`<versions>` is the list it resolved, `$RAW` the raw root it made; `--dry-run` prints the same steps, in order):

    RAW=$(mktemp -d "${TMPDIR:-/tmp}/ccrc-dlg-raw.XXXXXX")      # with <versions>, one per line, and the UTC start time in $RAW/versions-at-start
    set -o pipefail; bash server/test/delegation-rig/rig.sh all "$RAW" <versions> 2>&1 | tee "$RAW/all.log"     # and $RAW/.done must exist after it, and all.log hold no `rig: N of M run(s) failed` line
    node server/test/delegation-rig/sanitize.mjs "$RAW" server/test/fixtures/delegation
    node server/test/delegation-rig/build-matrix.mjs server/test/fixtures/delegation server/test/delegation-rig/scenarios --write
    node server/test/delegation-rig/sanitize.mjs --scan server/test/fixtures/delegation        # the committed corpus's own residue check

A step that fails stops the script with its exit status (the sanitiser fails closed on any residue) and names the raw
root, which it keeps; it never deletes the raw root, on success or on failure. Every path is resolved from the script's
own location, so the working directory does not matter.

Run roots live in `${TMPDIR:-/tmp}`, except that a TMPDIR under `$HOME` (a fleet session's is) — by its spelling or
its physical path — falls back to `/tmp`: the root guard refuses anything under `$HOME`, so `rig.sh run-base` names
the directory `run` and `reap` use.

**The raw capture root** (`$RAW` above): `recapture.sh` makes `ccrc-dlg-raw.*` in `${TMPDIR:-/tmp}` with `mktemp -d`, so its
mode is 0700, and ends by printing its path. (Run by hand, the four commands take any directory outside the source tree:
`rig.sh all` refuses one inside it.) It holds the UNSANITISED bundles: never commit it, never share it, never copy it off
the box. A box's `/tmp` reaper may remove `/tmp/ccrc-dlg-raw.*` after some hours (the fleet box removes unprotected
top-level `/tmp` entries older than 12 h), so a raw root that must outlive that, to re-sanitise the corpus from it after a
sanitiser change, belongs in another directory outside the tree (`TMPDIR=<that directory>` for the script). Otherwise, once its sanitised
corpus is committed and nothing more needs it, remove it:

    rm -rf "$RAW"      # e.g. rm -rf /tmp/ccrc-dlg-raw.<suffix>

A leftover check after a capture looks in both places run roots can be made — `rig.sh run-base` as well as
`${TMPDIR:-/tmp}` — and for raw roots and the rig's private sockets too. With no rig test running (the rig's tests
make and remove `ccrc-dlg-raw.*` fixtures in `${TMPDIR:-/tmp}`), each `ls` prints nothing, except a raw root you
chose to keep:

    bash server/test/delegation-rig/rig.sh reap
    ls -d "$(bash server/test/delegation-rig/rig.sh run-base)"/ccrc-dlg-rig.* "${TMPDIR:-/tmp}"/ccrc-dlg-rig.* 2>/dev/null
    ls -d /tmp/ccrc-dlg-raw.* "${TMPDIR:-/tmp}"/ccrc-dlg-raw.* 2>/dev/null
    ls "${TMUX_TMPDIR:-/tmp}/tmux-$(id -u)/" | grep '^dlg'

The captures are SYNTHETIC — a mock API, a fixture HOME, a fixture repo — which is why their payloads may be
committed after `sanitize.mjs`. A capture from a REAL fleet lane never leaves the box; only
`deploy/hook-capture-reduce.mjs` output from one is committed.
