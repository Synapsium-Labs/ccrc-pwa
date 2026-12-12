# effortless-install, wave 6 (`bundles-2`): the updater takes its bundle; nothing builds on the box

What the ledger should learn from wave 6 (run 5320). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w06-bundle-picker.md`, under the index's global
  constraints. Spec §2.3, §2.8, D10.
- **Deviation number:** D-9469 is this wave's, and only if a real deviation is found (call 3793).

## The wave file checked against the merged wave 5 (#4469, 97f1deb57d)

- The wave file names `_inst_private_node`. Wave 5 built `_pn_inst_tree`, in `ccd/lib/private-node.sh`; this wave calls
  that one. `INST_PN_TARGET` and `CCRC_NODE_PATH_PREFIX` are the names that merged, as the wave file says.
- The pin is `deploy/node-pin.conf` (call 3695), not `deploy/node-pin.env` as the index's "In short" still says.
- `cmd_update` decided the private Node in a local (`upd_pn`) and passed it to `_pn_preflight` as a one-call
  environment. It did not set `INST_PRIVATE_NODE`, which the wave file says the picker reads. This wave sets it there,
  before `_upd_resolve`.

## The carries (copied from the coordinator's list of 2026-12-07)

Every item is this wave's unless it says "note only". A red test comes first where the item is a behaviour. An item that
does not fit this wave's code paths goes into "Left over" below, with the reason, and the coordinator carries it again.

### A. The plan's own corrections

1. The wave file names `_inst_private_node` and `INST_PN_TARGET`; wave 5 built `_pn_inst_tree` in
   `ccd/lib/private-node.sh`. Use the names that merged.
2. The pin is `deploy/node-pin.conf` (call 3695), not `node-pin.env`.
3. The code map's `building` WARN on a fresh box: a fresh install shows doctor's graphify line as `WARN … building`,
   never FAIL, while the background build runs.

### B. Wave 4 (`bundles-1`), review 5165 round 3 and earlier

4. I1: a link re-entering through the root name `tree` passes `br_link_inside` (`deploy/build-release.sh`). Red case,
   then refuse it.
5. I2: no test reaches the `br_pty_helpers` call in `build-release.sh`. Add one.
6. N4: a newline in a link's name. Refuse or quote it, with a case.
7. M2: when a placed tree's private Node is checked on the box, compare each link with `MANIFEST.links`, so a link that
   differs from what the build recorded refuses.
8. A mac bundle check: the darwin bundle's agent `spawn-helper` keeps its execute bit through the bundle path the
   picker installs (prove the box side with the bundle the box unpacks).

### C. Wave 5 (`bootstrap-3`): call 3904 and review 5309 (call 4001)

9. The inherited `CCRC_NODE` in a hand-run session (a pane that exported it before an update).
10. Concurrent fetches of the same Node into the store.
11. The kept-tree `npm ci`: which Node runs it (both arms, `npm ci` and the bundle's modules, use the target Node).
12. The update-phases bounds pin; D-9475's exit condition; the unmeasured bounds of the update-private-node cases.
13. F1 (low): `--downgrade` lifts the version floor only; the capability floor needs `--below-cap`. Doctor's remedy
    `update --to <v> --downgrade --private-node --force` dies "pass --below-cap" on a box that a `rollback --below-cap`
    left on an older build. The remedy names what it needs, or says so in its words, with a case.
14. Minors (review 5309's "Minor list"): the stale "Doctor." bullet of `bootstrap-3.md`; its fix-round-2 line not citing
    call 3981; the two unanchored `toContain` remedy assertions in `ccrc-doctor-private-node.test.ts`; no case pinning
    the floor arm's remedy; no case with a stamp version the regexp refuses (`v1.2`, `1.0.0`, `v1.0.0-rc.1`); the
    `existsSync` that was already true before the update; the remedy's run printing `ccrc` where doctor printed
    `overlord`.

### D. Wave 3 (`sizing-2`), review 5206 (call 3857), minors M-c to M-l

15. M-c `KNOB_REFUSER`'s empty arm has no red test. M-d `sizing --json` is not redacted where the text form is. M-e the
    apply's graph unit is not asserted. M-f the WARN text against 2^63. M-g the env-first render against the report.
    M-h it renders from its own tree, not `~/ccrc`. M-i no `update.lock` around `sizing apply` (a partial apply). M-j
    `jq` absence unchecked. M-k the shellcheck pin's slack. M-l cosmetic. (F1, M-a and M-b are another ticket's.)

### E. Wave 10 (`finish-2`): calls 3932, 3976 and 4017; after #4473 merges

16. `overlord setup --github` checks the token's `repo` scope.
17. `ccd/ccrc`: the macOS install line, and the two stale comments that still say a missing linger FAILs.
18. m1: the first-run purity scan misses a dynamic `import(` at the start of a line.
19. m2: the Fleet screen re-reads `/api/setup` on every session-count change.
20. F1 (review 5312): `pwa/src/fleet/FirstRunPanel.tsx`'s success handler runs `'absent' in a` before
    `readFirstRunWire(a)`; a 200 whose body is `null` or a primitive throws there and leaves the read on loading. Guard
    the object first, with a case.
21. F2: a hung first-run read shows loading cards and no New project door for up to 20 s. Give `api.setup()` a short
    timeout, or record it as a residual.
22. F3: no browser case draws the panel itself (no fixture answers `/api/setup` with a wire). Add one.
23. The seven minors in review 5312's "Minor" list (unknown step word, `getJsonOrAbsent<unknown>`, the microtask flush,
    two case names, a comment, `finish-2.md`'s count, the loading cards on every empty mount).
24. Note only: the setup record over the agent link in remote fleet mode stays a residual (call 3822); not this wave.

### F. The operator's ruling of 2026-12-07 (ticket `defaults-1`, call 3900)

"Every setting ccrc reads should be created by install with default values; nothing should depend on a file a person has
to create by hand."

25. Install writes a commented template, with each default, for every settings file a reader on the box reads and that
    a person would otherwise create by hand. Audit every reader: an absent file or an all-commented file never errors
    and never WARNs. Opt-in records keep their meaning when absent (`sized.env`, `setup.json`, `exposure.env`: absence
    there is a fact, so no template). `ccclip.env` gets its Mac-side template. Check the server-role files on a fresh
    box as well. Start from a census test that lists each reader and the file it reads, red on a file install does not
    write. If it grows past the wave, stop at the census and the cheap templates, and mail the coordinator the rest.

## What shipped

- **The picker (step 1, carry 7).** `_upd_pick_asset` (`ccd/lib/ccrc-install-bundle.sh#@upd-pick-asset`) runs at the end of
  `_upd_resolve`. It takes `ccrc-<version>-<plat>.tar.gz` only on a private-Node box on linux-amd64, linux-arm64 or
  darwin-arm64, and only when `SHA256SUMS` holds exactly one line for that name with a 64-hex digest. Any other box keeps
  line 1 and the `update: asset:` line says why. `UPD_SUMS_FILE` names the staged sums once. The verifier gets `--subject`
  only for a bundle. `_upd_check_links` compares the extracted symlinks with `MANIFEST.links` and refuses the first
  difference; a bundle with links and no `MANIFEST.links` is refused. `cmd_update` now sets `INST_PRIVATE_NODE=yes` as a
  global before `_upd_resolve`.
- **No npm with a matching bundle (step 2, carries 8 and 11).** A bundle tree keeps its `node_modules` through the rsync and
  places `bundle.json` in the version tree (a stale one is removed). `_inst_bundle_modules` keeps the modules only when
  `abi.nodeMajor` is the target private Node's major and its N-API level is at least `abi.napi`; otherwise it removes them and
  `npm ci` runs on the private Node. A darwin bundle's `spawn-helper` keeps its exec bit. A kept tree whose `npm ci` runs
  anyway runs it on its own `.node` (`_inst_kept_node`). A placed bundle version stays kept.
- **The venv off the install path (step 3).** `_inst_graphify_engine` hands the venv to `_inst_graphify_bg`
  (`ccd/lib/ccrc-graphify-engine.sh`): ready, building, dead or start, with the marker `~/.ccrc/graphify-venv.building` and
  the job `ccd/graphify-engine-build.sh` (a transient user unit on Linux, a detached child otherwise). A PATH link that
  already points at the venv is converged while the venv builds. The skill step waits; the job runs the skill installer as
  its last act. Doctor and the graph sweep read the build: see below.
- **Doctor and the sweep read the build (carry 3, carry 13).** While the marker stands over a live job, doctor's `graphify`
  check is one `WARN … building (log …)` and its engine and skill arms are silent; `graphify-path` is a WARN while graphify
  is missing for that reason; a pinless failed sweep pass is no finding then. A marker over a dead job is one FAIL naming the
  log, with the remedy "run install, which removes the half-built venv and starts again". The graph sweep, which failed
  every pass with no pin, now ends a pinless pass `engine-building` (exit 0) while the marker stands, so the plan's "the
  sweep already skips" holds (it did not before this wave). Doctor's list of the sweep's status words is eight now. The
  private-Node remedy's `--to <v> --downgrade` form now carries a
  note line: if that update refuses below the capability floor, add the `--below-cap` it names. The note is its own line,
  so the remedy still runs as printed (`ccrc-doctor-private-node.test.ts`, red on the old doctor, green after).
- **B (wave 4 carries 4 to 6).** `br_link_inside` also walks each link target lexically and refuses any climb below the root,
  so `../../tree/x` is refused. A symlink whose name holds a newline is refused by name. A darwin bundle built on Linux
  reaches `br_pty_helpers` in `build-release-bundle.test.ts`.
- **C (wave 5 carries 9, 10, 12, 14).** An inherited `CCRC_NODE` inside the store is kept only when it is the version
  `~/ccrc/.node` names and it is on disk. A partial fetch is `<ver>.partial.<pid>.<n>` and only a dead pid's is removed;
  a fetch that finds the Node placed first drops its own copy. `ccrc-update-phases.test.ts` pins the spine cases' bound;
  D-9475's exemption is gone from `topology-clean.test.ts` (wave 5 merged by squash); the update-private-node bounds are
  measured (`installBudgetMs`). Review 5309's minors: anchored remedy assertions, the floor arm's remedy, the stamp versions
  the regexp refuses, the `existsSync` dropped.
- **D (wave 3 carries M-c to M-l).** All ten: the refuser's empty arm, `sizing --json` redaction, the graph unit asserted, the
  `below 8E` text, the environment named as a source, rendering from the installed tree, `update.lock` around
  `sizing apply` and its partial-apply note, `jq` checked, the settings library's shellcheck pin at 5, and the operator-only
  refusals printing the asked name.
- **E (wave 10 carries 16 to 23).** `setup --github` WARNs by name when the token lists scopes without `repo` (a WARN, as
  `gh auth setup-git` failing is). The macOS bash line names Homebrew's bin directory; the two linger comments say WARN. The
  first-run purity scan sees a dynamic `import(` anywhere. The Fleet screen re-reads the first-run answer only when the
  fleet goes between empty and non-empty. The panel guards a non-object body. `api.setup()` has its own 5 s limit
  (`SETUP_READ_MS`). A browser case draws the panel at 390 and 1280. Review 5312's minors 1 to 5 are fixed.
- **F (the defaults ruling, defaults-1).** `server/test/settings-defaults-census.test.ts` classes about 160 names under
  `~/.ccrc` and `$REG`; a new name reds until it has a row. A fresh `ccrc.env` carries every key of
  `deploy/ccrc.env.example` commented with its default, under the live lines (`ccd/lib/ccrc-install-defaults.sh`). `ccclip`
  writes its own commented `ccclip.env` on the Mac and tells an all-commented file from a typo.
- **Names.** The new libraries are `ccd/lib/ccrc-*.sh`: the shellcheck ratchet and growth censuses read any other
  `ccd/lib/*.sh` as part of `ccd`'s program. Both load as `private-node.sh` does: a tree without them keeps the behaviour
  from before them (line 1, `npm ci`), and an install there refuses at the engine step by name. `ccd/ccrc` grew 11 lines
  net by the growth check's counting rule (cap +40; an earlier figure of 15 here counted raw lines); `ccd/ccrc-doctor-checks` grew by its graphify and remedy arms.
- **Fixtures.** The install and update fixtures' boxes now carry a ready engine venv, so a suite that is not about the
  engine starts no build job; `ccrc-install-graphify.test.ts` covers the build itself.

## Fix round 1 (review 5563, the coordinator's ruling of 2026-12-09)

- **Merge.** `origin/main` (f5ce44e6eb) is merged; the one conflict, `pwa/src/lib/api.ts`, kept both sides' imports. The
  branch now holds #4040, so the census row `leaf-newclass-stop` drops its `scanned: false`.
- **F1, the venv job's environment.** The transient unit now gets one `--setenv=NAME` per variable that is set in the
  caller's environment. The ruling's form was `--setenv=NAME=value`; the name alone makes systemd-run take the same value
  from its own environment, so a proxy password never sits in a process's argv (an automated security review of the first
  form flagged that). The unit's own properties still hold the values, as the ruling accepted. The list is one, in
  `ccd/lib/ccrc-graphify-engine.sh` (`_ge_job_env`): the four proxy names in both
  cases, every `PIP_*` name, `REQUESTS_CA_BUNDLE`, `SSL_CERT_FILE`, `SSL_CERT_DIR` and `CURL_CA_BUNDLE`. The whole
  environment is never imported. The detached `nohup` arm (macOS, or no user manager) inherits the caller's environment
  already. Case: "the unit carries the caller's proxy, pip and CA variables and nothing else of its environment" (an
  `https_proxy`, a `PIP_INDEX_URL` and an unrelated variable, which must not be passed). Red with the array dropped from
  the `systemd-run` line. Fix round 2 replaced this form with a values file: see below.
- **F2, the census and the switchboard.** Every census row whose file is a `SWITCHES` entry is built by `swn(name, …)`,
  which takes its absence text and writer from that entry (`shared/switches.ts`); install's own first-install write is
  appended where the switchboard does not carry it. Twelve rows, among them `testbox-remote-live` and `delegation-adopt`,
  which now read as the switchboard says. Case B pins that every switchboard-named row is built that way and agrees with
  its entry. Measured red: with the old hand-written `delegation-adopt` row planted, "B: a row named by the switchboard
  carries the switchboard's own absence and writer, and no other row claims a board" fails.
- **F3.** `_ge_job_alive` takes a `pid=` marker as alive only when the process's `ps -o args=` names
  `graphify-engine-build.sh`. Case: "a marker whose pid is a live unrelated process is a dead job: the next install starts
  again". Red with bare `kill -0`. Doctor's mid-build cases used the test runner's own pid as the live job, which is now a
  dead one: they plant a real process whose argv names the build script (its own process group, killed after the file),
  and a new doctor case pins that the runner's own live pid reads as "job is gone".
- **F4.** One case per race guard in `_pn_fetch`: a stubbed `tar` places the winner and a failing `mv` leaves only the
  "already placed, so return" guard to save the run; a stubbed `mv` places the winner and then nests the copy, which only
  the "take the nested copy out" guard undoes. Each guard deleted alone turns its own case red (91 of 92 pass each time).
- **F5.** The refusal "exists but holds no runnable bin/node" re-tests the runnable Node first, so a concurrent fetch that
  placed it in between is taken, not refused. The case came in fix round 2 (F3'): the reason given here then, "no cheap
  seam between the two checks", was wrong, because every check there is the builtin `[`.
- **F6.** Case: "an engine that answers another version than the pin fails the build, leaves the marker and stamps no pin"
  runs `ccd/graphify-engine-build.sh` with a wheel answering 0.9.8 under pin 0.9.9. Red with the version check removed. Like
  the other two job cases it runs only where Python has `venv`/`ensurepip` (`skipIf(!haveVenv)`): the test box's Python
  has neither, so it ran under `ccrc test --local`.
- **F8.** `_setup_gh_scope` matches `repo` as a whole scope, quoted or bare, and not `public_repo` or `repo:status`. Cases
  for the bare form (no WARN) and a bare list without `repo` (WARN). Red under the old quoted-only match.
- **F9.** Two cases reach the `ccclip.env` overwrite guard: an unreadable file is left with its bytes and mode, and a
  dangling symlink stays a symlink to the same target. Both red with the guard removed. The unreadable case is skipped
  as root.
- **Minors.** The `ccd/ccrc` figure is +11 by the growth check's rule (it said +15); the two departures are recorded
  under D-9473 in the wave file; the two stale test comments are fixed; the `ccd/ccrc-sizing` SC2034 note is scoped to
  `cmd_sizing_apply`. The sweep's own marker read is left as is (optional).
- **F7** is carried to wave 8: see Left over.

## Fix round 2 (review 5580, the coordinator's ruling of 2026-12-09)

- **F1', the values file.** Fix round 1's `--setenv=NAME` does not exist before systemd 250, and Ubuntu 22.04 (systemd
  249) is on the install's floor: there a set proxy, CA or `PIP_*` variable made `systemd-run` refuse and the install end
  degraded. The ruling (its option b): hand the values over without argv, one code path on every systemd. `_ge_job_env`
  now prints each set variable of its one list as `NAME='value'` (a `'` in a value rides in double quotes, `'"'"'`, which
  systemd joins to the quoted runs beside it); `_ge_start` writes them to `~/.ccrc/graphify-venv.env` in a subshell with
  umask 077 and noclobber, so the file is new and 0600 when it is created; `systemd-run` gets `-p EnvironmentFile=<file>`
  (systemd 241 and later: a transient unit takes `EnvironmentFile=` from 228, and a backslash inside quotes reads literally
  from 241, so every byte reads back; this read "239" until follow-up `bundles-3`). The marker carries `env=<file>`; the job (`ccd/graphify-engine-build.sh`) removes the file as
  soon as it starts, since systemd has read it by then; `_ge_start` removes it when `systemd-run` refuses; and every start
  first removes one a dead start left. `PATH` still rides argv. This is an amendment of D-9473 (the wave file).
  Cases, against a `systemd-run` stub that behaves as systemd 249 (it refuses a name-only `--setenv=NAME` and copies the
  EnvironmentFile it is given, with its mode):
  - "the unit reads the caller's proxy, pip and CA variables from a 0600 values file, byte for byte, on systemd 249, and
    nothing else of its environment": every listed name and every `PIP_*` of the runner is unset first; it sets an
    `https_proxy` holding `%`, `#`, `"`, `\`, a space and a `'`, a `PIP_INDEX_URL`, an `SSL_CERT_FILE` with a space, and an
    unrelated variable; a stale 0644 file stands at the path. It reads the copy as systemd does (the test's reader follows
    `parse_env_file_internal` in systemd's `src/basic/env-file.c`) and asserts the exact set of three names and values,
    mode 600, `--setenv=PATH` as the only `--setenv` word, and no value in argv. Red with the `-p EnvironmentFile=` word
    dropped, with a value moved back into argv, and with the file created 0644.
  - "a refused systemd-run leaves neither the marker nor the values file".
  - "the job removes the values file its marker names before any step can fail".
- **The census row.** `~/.ccrc/graphify-venv.env` is a new `~/.ccrc` name, so the defaults census
  (`settings-defaults-census.test.ts`) gains its row beside the other engine files; without it the census's scan case
  is red.
- **F2'.** `_ge_job_alive` reads `ps -ww -o args=`, so an exported narrow `COLUMNS` cannot cut the script's name off.
- **F4' and F5'** ride the F1' case above: the runner's own network variables are unset, the names and values are asserted
  as a set, and a CA name is exercised.
- **F3'.** `private-node.test.ts`'s "the re-test before the refusal: a winner placed into the directory that stood in the
  way is placed, not refused" reaches the re-test through a function named `[` that places the winner when the "something
  is there" check asks for `<root>/<ver>` (it uses `[[` and `builtin [` inside). Red with the re-test deleted (92 of 93).

## Deviation

- **D-9469.** The plan says the code map stays absent until the venv is ready. It does not say what the kit's `ccrc`
  package does meanwhile: `_inst_kit_ccrc` dies when a skill tree it names is absent, and the graphify skill's tree is placed
  from the venv. While the engine is not ready, the kit leaves the graphify skill out of the package and says so; the build
  job places the skill tree when it finishes, and the next install (or update) adds it to the package. Until then a launch's
  kit has no graphify skill. The build job does not rebuild the kit package.
- **D-9473** (issued by the coordinator, answer 55845; defined in the wave file's `## Deviations found`). The two new
  ccrc-only libraries are over the growth check's limit for a new `ccd/lib/*.sh` (+85 and +88 after fix round 2; +86
  after fix round 1 and +78 before it); each carries its own waiver at its measured delta. Fix round 2 amended it: the
  engine job's network environment reaches the unit through a 0600 values file (`-p EnvironmentFile=`), not argv.

## Corrections to other notes (never edited here)

- `bootstrap-3.md`'s "Doctor." bullet is stale (it predates the remedy's `--to` form), and its fix-round-2 line should cite
  call 3981.
- `finish-2.md` line 94: five cases in three suites now wait (two `fleet-screen` cases as well), and the F2 hung-read
  residual belongs in its residuals; after this wave it is bounded at 5 s.
- The index's "In short" names `deploy/node-pin.env`; the pin is `deploy/node-pin.conf`.

## Left over

- Carry 23's minor 7: every empty Fleet mount still shows loading cards for one round trip. That is the cost of never
  swapping the block; the 5 s limit only bounds a hung read.
- Carry 14's naming minor: the update a remedy starts prints `ccrc`, not `overlord`, because `--downgrade` skips the name ask
  on purpose (a run that moves a box down may land on a build that predates the names; `cmd_update`'s comment). Left as is.
- Carry 24 (note only): the setup record over the agent link in remote fleet mode stays a residual (call 3822).
- Carry 8, the box half (review 5563's F7), goes to wave 8, where the box unpacks a real bundle end to end. The builder side
  is proven (`build-release-bundle.test.ts` unpacks the tarball and refuses a non-executable helper), but the only box-side
  case plants the darwin `spawn-helper` in a checkout fixture and places it through `rsync -a`; the update's `tar -xzf` of a
  bundle is never run with a helper. No box-side code changes modes, and `tar` keeps the bit for a non-root user, so this
  is a thin proof, not a failure today.
- Review 5596's G (follow-up `bundles-3`): a rollback to a build before this wave leaves `~/.ccrc/graphify-venv.env` where a
  start left it (an install interrupted between the write and the start, or a start the rollback overtook; a start that
  `systemd-run` reports failed removes it, review 5659's F8). That build does not know the file, so nothing
  removes it: it stays 0600, holding the proxy, pip and CA values of that start, until a build with this wave's code starts
  the engine again and removes it first.
- Review 5580's F6': the three job cases in `ccrc-install-graphify.test.ts` (the built venv, the wrong version, the failed
  build) are `skipIf(!haveVenv)`, and the test box's Python has no `ensurepip`, so they skip there silently; whether CI's
  runner has it is not measured. They ran under `ccrc test --local`.
- Review 5580's F7': the switchboard's own `writer: 'hand-only'` for `nested-rescue-live` and `scope-sweep-live` is stale
  (install writes both on a first install); that is `main`'s text, and its owner is the switchboard (`shared/switches.ts`).
- The shellcheck ratchet could not run in the test slice this wave: every run was killed by the slice's memory cap. CI
  is its arbiter for this push.
- Slips against the file-tools rule, all in subagents and reported by them: one `sed -i` on three PWA files (carry E), a
  python one-liner on a test file and a `sed -i` on one import line (tasks 1 and 2), and a python one-liner on a test
  helper (task 3). Each result was reviewed and committed.

## Carried to defaults-2

The coordinator's ruling (call 4036): these leave wave 6 and become ticket defaults-2. The census pins 1 to 3 as gap rows.

1. `launchd-class` and `project-origins`: their readers (`_launchd_class`, in the byte-identical region of `ccd` and `ccrc`;
   `ccd`'s `_project_origins_dir`) must skip comment lines before install can template them.
2. `history-max-gb`: the history library's reader; goes through the history coordinator (gate code).
3. `digest-hour` and `$REG/hibernate-after-hours`: server-side readers.
4. `snapshot-posture`: doctor WARNs "not stated" when absent and FAILs on a commented file; it has no default to write, so
   it is classed opt-in. The WARN stands (call 4037); defaults-2 adds a commented template and reads an all-commented
   file as not stated.
5. `agent.env` on a non-terminal fleet install: needs `_inst_agent_env` reworked, and doctor and the agent checked on a
   token-less file.
6. `deploy.env`: `rollout` could seed a commented template on the deploying machine; its values are two hosts, no defaults.
7. The server's own `$REG` value files are joined through variables, so the scan cannot see them; classing them needs a
   census over `shared/switches.ts` and the `*_FILE` constants.
