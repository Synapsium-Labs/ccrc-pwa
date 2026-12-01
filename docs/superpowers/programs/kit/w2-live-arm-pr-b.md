# Kit W2, PR B: the live arm for the reviewer lane (task note)

**Task note** · 2026-11-30 · Run 4428 (programme wave 5 of 9, the spec's W2) · Plan:
`docs/superpowers/plans/2026-11-30-kit-w2-live-arm.md` (Tasks 1 to 8) · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`
K7, K8, K11 to K14, §4, §9 · PR A: `docs/superpowers/programs/kit/w2-one-lane-pr-a.md`.

## In short

- ccd can now launch a reviewer on its pinned kit. Every gate the ledger carried for this step ships with it, and the
  `kit-launch` row's gate is lifted.
- The row stays **Shadow**. Going Live is the operator's act from the console.
- With the row in shadow, every launch is byte-equal to `main`'s.

## 1. Measurements (launch rig, builds 2.1.332 and 2.1.330)

Every row below read the same on both builds. Nothing from a run is committed; the scenarios and the rig's two new keys
are (`kitCcrc` assembles the real `ccrc` package in the fixture home; `repoUnderHome` puts the workspace under the
fixture HOME, as on the fleet).

| # | Question | Reading |
|---|---|---|
| M4 | Does a brief's "Run the ccrc-reviewer skill" reach the packaged skill? | **Yes.** The bare name `ccrc-reviewer` and `ccrc:ccrc-reviewer` both load the skill from the pinned package's version directory; `ccrc:ccrc-reviewer` is the one listed name. No second kickoff prefix is built (open choice 5). |
| M5 | Does a lane config directory's own `CLAUDE.md` load under `--setting-sources project,local`? | **No.** It loads as "user's private global instructions" only while the user source is on. |
| M6 | Does a permission-bypass launch with the user source off show a dialog? | **Yes**, "Bypass Permissions mode", at every launch. ccd's spawn settle already answers it ("Yes, I accept"); the coordinator ruled it handled, and no skip setting rides the launch. |
| M7 | Does `<home>/.claude/CLAUDE.md` reach a workspace under `<home>` under `--setting-sources project,local`? | **Yes**, once, as "project instructions" (an ancestor of the workspace). Without the switch it is still loaded once, not twice. |

M5 and M6 were stops; the coordinator ruled M6 handled and asked for M7, whose reading lets the live arm proceed with
one refusal of its own (`home-instructions-dropped`, section 2).

The end-to-end scenario `kit-w2-live-arm` (Task 7), whose launch a test holds equal to ccd's own composed argv:

| Reading | Both builds |
|---|---|
| `ccrc`'s six skills listed as `ccrc:<skill>`; the bare `Skill(ccrc-reviewer)` loads it from the pinned version | on |
| The store package's skill, agent, hook and tool server (`pkg-a:…`, `mcp__plugin_pkg-a_…`) | on |
| The lane env, by value from the settings file (the hooks record its sha256, which matches) | on |
| ccd's status line and ccrc's hook, each registered once, from the settings file | on |
| `<home>/.claude/CLAUDE.md`, as project instructions | on |
| The repository's own skill, agent and hook (the control) | on |
| Every home item: the user skill, agent, hook and tool server, the home plugin's four parts, the home's status line | off |

The bypass dialog showed and was answered, as ccd's settle answers it. `kit-live-argv-scenario.test.ts` holds the
scenario's launch equal to ccd's composed argv flag for flag, and the settings file's keys equal ccd's; it names the
flags the rig adds itself, and the box's default `--effort`, which is not the kit's, is left off by the harness.

## 2. What landed

- **ccd's live arm (Task 3).** For a pin whose mode is `live`, `_kit_spawn_compose` composes:
  - `--setting-sources project,local`;
  - one `--plugin-dir` per pinned package: the `ccrc` package at the version the pin names (never `current`), then each
    store package under `~/.ccrc/kit/<name>/<version>`;
  - the spawn's one settings, with the `ccrc` package's hooks and status line and the lane env, by value, merged last.

  The settings ride a 0600 file ccd owns, `~/.cc-sessions/kit/run/<id>.settings.json`, passed by path (D-9197). No
  `--strict-mcp-config`.
- **Refusals.** Anything the arm cannot read refuses the spawn with its own word, and no pane starts:
  - `ccrc-package-absent` and `package-absent:<name>`;
  - `lane-env-unreadable`;
  - `kit-pin-mismatch` and `kit-pin-unreadable` (a pin whose entries are outside the route grammar is unreadable, whatever
    its digest says, and a package name or version of `.` or `..` is outside it; every plugin directory the arm adds is
    single-quoted);
  - `route-kit-malformed`;
  - `kit-settings-unmergeable`;
  - `kit-flags-conflict`;
  - `home-instructions-dropped`: the current lane's config directory holds its own `CLAUDE.md` that is not
    `<home>/.claude/CLAUDE.md`, or the workspace is not under `<home>` while that file exists.

  A refused live first launch still writes its pin, and every later spawn of it refuses with the same word (open
  choice 2).
- **Relaunches.** A swap, a resume, a rescue and a supervisor restart read the pin alone and the fleet box's own
  package directories, never the server.
  - A swap reads the lane env again from the new lane.
  - A move that ends a pane asks the same rules read-only first (`_kit_launch_ok`). So a swap to a lane the kit cannot
    launch on refuses before any teardown, and the session keeps running.
- **The cap word `kit-live-v1` (Tasks 3 and 5).** ccd advertises it. The server mints `live` only while the row reads
  live **and** the fleet box advertises it, so a server rolled ahead of its fleet box never pins live on PR A's
  shadow-only ccd.
- **The gate lifts (Task 5)** in this PR, together with ccd's live arm (review 4421's closing observation). The Live
  confirm and the card read one shadow-log table, `LANE_ARM_SHADOW_LOGS`, held by a single-definition guard
  (review 4427).
- **The kit value check (Task 2).** ccd's check of the route's `kit` value is `parseKitRoute`'s grammar: sorted, unique,
  `ccrc=builtin` held, a role that is a launch profile's row, and no name or version of `.` or `..` (a plugin directory
  is built from them). The same check reads a pin's entries before the live arm builds any path from them. A 49-row
  table holds the two verdicts equal (review 4421 F6).
- **The drift row (Task 6).**
  - It carries the `ccrc` package's state (`read`, `absent`, `unreadable`, `unmeasured`). A package that was not read
    lists no skill as home-only and says why, never "every ccrc skill is home-only" (review 4421 F4).
  - A session whose live pin holds loads its kit and nothing from its home.
- **The pin write refusal (Task 4)**, one deny-file change. These are refused for every session and every child:
  - writes under `~/.cc-sessions/kit/` (the package and the live settings files);
  - writes to a session's `<id>.kit` and `<id>.kitpin`.

  The change covers the account deny list (three entries on `ACCOUNT_WRITE_DIRS`' existing line), the installer's
  copy, the session hook's account arm, and CLAUDE.md's SAFETY line.
  - A fixture HOME under the temp roots stays open, by literal path only.
  - Measured: with the three entries removed, the installer-equality test and the rule test go red.

## 3. Departures from the plan

- **D-9196**: `ccd/ccd` grows past the per-PR limit (100 net code lines at the first wave-done, 106 after fix round 1;
  section 8 has the final figure), under the growth waiver
  `server/test/growth-waivers/D-9196-ccd-ccd.json`.
- **D-9197**:
  - the live settings ride a file ccd owns, not the inline `--settings` value, so no env value reaches an argv;
  - a move that ends a pane asks the kit's rules first.

  Both were found during the build, and the plan's Deviations found holds the detail.
- **Task 1's scenarios** carry their own guard rows rather than joining wave 4's `KIT_SCENARIOS` list, whose rows
  demand wave 4's canary set.
- **The rig's `graphify` tree** is a one-file stand-in, because its installer assembles from a package the rig does not
  have. M4 does not read it.
- **The swap pre-check cannot see the spawn's flags.** So `kit-flags-conflict`, and a failed merge or write, are still
  caught only at the spawn.

## 4. What the operator sees

**On the Live confirm** for "Kit for reviewers":
- "Kit for reviewers stops recording in shadow and acts from its next event."
- "Its shadow record is ~/.cc-sessions/swap.log on the fleet box; read it first if you have not."
- "A reviewer whose kit names a package that is not on the fleet box will not start. Only the ccrc package is there
  today, so trim the reviewer layer to ccrc first."
- "Shadow sets it back at any time."

**When a live reviewer refuses to launch:**
- The fleet box's swap log has one `kit-live-refused <id>: <word>[:detail]` line, and ccd's stderr names it.
- The reviewer's run never gets its dispatch back, so its review never reports.
- The Kit page's pin line shows the word.
- The known act is the run's abandon, then a fresh dispatch, which mints a new session with the kit the layers decide
  then.

## 5. Known limits

- A running child's deny rules take effect at its next spawn.
- Package bytes beyond `ccrc` are not delivered, so a kit naming any other package refuses `package-absent` (K14).
- Old `ccrc` package versions are never collected, and an old `kit/run/` settings file outlives a session only until
  its row is purged.
- A torn pin with no route file refuses `kit-pin-unreadable`, a shadow pin's included, because nothing else witnesses
  its mode.
- A started session with no pin refuses for any route that is not `v1:shadow:` (`kit-pin-missing` for a live route,
  `route-kit-malformed` for any other text), beyond the ruling's "live route" (review 4491 F7). It fails closed. A
  route is mint-only, so this arises only from a corrupted route file or a rollback below a newer minting server. A
  session with neither pin nor route launches as on `main`, because a session started before Kit has neither.
- The hook's kit arm is an accident guard, not a wall. It refuses literal paths, a write through any glob under
  `~/.cc-sessions` that can match a kit name (no guessing of names: it reads the glob component's final literal suffix,
  lower-cased so `nocaseglob` cannot hide one, and `*.log` or `*.claude-canary` are left to the other arms), temp-root words that
  expand onward, relative writes after a `cd` or `pushd` into `~/.cc-sessions` or into `~/.cc-sessions/kit` or below it,
  a write to a word under `~/.cc-sessions/` that holds a `$` or a backtick (its expansion cannot be read), and creating a
  symbolic link whose target or path names `.cc-sessions`. These pass it, the build guard's open list kept as one
  residual set (the coordinator's ruling):
  - a path reached through a symbolic link that already exists, under a temp root or elsewhere, and points into the real
    `.cc-sessions`, and a link to `<home>` made first, then written through;
  - a `cd` in two steps (`cd ~/.cc-sessions; cd kit; …`);
  - a glob or fragment that a later line of the same script builds;
  - `bash -c` with an assembled string, another interpreter, and a script file.
- Route B keeps a project's `.claude/settings.local.json`, as PR A noted.

## 6. What wave 6 owes (from this wave, for the spec's W3)

- **A lane whose home holds its own instructions file.** Today the live arm refuses it (`home-instructions-dropped`).
  Carrying that file into the launch by value, read only, is owed before such a lane can serve a kit launch.
- **The live arm for the other roles.** It is built for reviewers only. The pin, the refusals and the pre-check are
  role-free.
- **`overlord-mods` and the census** should read what a kit launch actually loads (the pin and the settings file), not
  what a home holds.
- **A lane-dependent refusal recorded at the first launch is a fact of the pin** (review 4464 A1). A live pin whose
  first launch recorded `lane-env-unreadable`, `home-instructions-dropped` or `kit-settings-unmergeable` refuses every
  later spawn with that word before any lane is read, so neither fixing the lane nor swapping to another lets it
  launch, although the swap refusal says to. Today the reviewer is abandoned and dispatched again.

## 7. Fix round 1 (review 4464, the coordinator's rulings)

Review 4464 read `bcd83ac6e5` and found no critical finding, and nothing at focus 1 (shadow equals main), 3 (no secret
in an argv), 5 (grammar parity) or 6 (R7 and privacy). F3 and F4 chained: a session could remove its own pin by a form
the hook allowed, and a live session with no pin then launched from the home's own setup. Each ruling, and what was
done:

| # | Ruling | Done | Measured |
|---|---|---|---|
| F3 | A live route on a started session with no pin refuses `kit-pin-missing`, in the spawn and the read-only check | `_kit_unpinned_why`, asked by `_kit_spawn_compose` and `_kit_launch_ok`. A `v1:shadow:` route keeps PR A's launch | A swap, a restart and a resume each refuse it, and the session keeps running. Each case is red without the rule |
| F4 | The registry directory itself is no destination; the archive and `find` forms are in scope | The hook's `dmatch`: cp, mv, rsync, install, ln and `cp -t` to it; `tar -x -C` and `unzip -d`; rm or mv of it; a `find` rooted there with `-delete` or an `-exec` or xargs writer; the same after a `cd` into it | 74 refused Bash rows and 3 edit-tool rows for all six callers, plus 28 store-glob rows, each red with the row deleted; reads stay open (counts corrected by review 4491 F10) |
| F1 (D-9198) | A live pin's `loadsNow` is the pin's own entries | `driftOf` reads the pin; `missing` and `extra` compare it with the current layers | Two drift cases red when `loadsNow` is taken from the decision; a third reads `same` either way (corrected by review 4491 F10) |
| F2 | One answer per pin, the same on both sides | `kitPinComposeOf` (composes, refused with ccd's word, unmeasured), carried as `DriftRow.launch` | `kit-pin-compose-parity.test.ts` runs ccd's own `_kit_launch_ok` on 12 pins; both agree on every one, the word included |
| A2 | The shadow first launch asks what live refuses on | It runs `_kit_live_compose … check` and journals and records the would-be word, still launching as `main` | Env value types, the instructions-file rule and the flags conflict each journal their word with an argv equal to PR A's |
| A3 | The package store goes under the same guard | `~/.ccrc/kit/**` joins `ACCOUNT_WRITE_DIRS` on its existing line (no code line), the installer's copy, CLAUDE.md's SAFETY sentence and the hook's literal, directory and glob rows | A glob directly under `~/.ccrc` that can name `kit` is refused, case-insensitively |
| A5 | `_route_valid`'s third answer keeps its word | `kit-vocab-unavailable` at both kit callers, still failing closed | A first launch and a torn pin under a shadow route each read it with the profiles file unreadable |
| A6 | The end-to-end scenario launches with the settings file ccd writes in that run | The rig's `kitLiveSettings` key runs ccd's own composition in the fixture home | The whole file is compared with the harness spawn's; a changed fleet pin, permission, status line or hook is red. Both builds re-ran with every reading as before |
| A4 (D-9200) | The rig departures go in the plan | Defined in the plan's Deviations found | — |
| A7, A8 | Correct counts, no history rewrite | Below | — |

**Correct counts (A7, A8).** These replace the counts in two commit messages, which stay as written:
- Commit `d6a8367` said "28 refused shapes and 17 open ones, for all six callers". Its rows were 29 refused and 14 open
  for all six callers, plus 4 glob writes checked for non-child callers only, so 18 open in all.
- Commit `67f24cd` said "a 41-row parity table". Its `ROWS` held 42 at that commit; the table holds 49 at
  `bcd83ac6e5`.

**Growth in this round.**
- `ccd/ccd` reaches +106 under D-9196 (+100 before the round).
- `ccd/session-hook.sh` reaches +68 under the new D-9199 (+39 before the round).
- `shared/api.ts` gains no code line.

**Known limits from this round:**
- The server cannot flag a started session whose live pin is gone (`kit-pin-missing` is ccd's alone): the server does
  not know a session has started.
- A live pin whose entries are outside the grammar, under a valid shadow route, reads `shadow` on the server; ccd
  refuses it `kit-pin-unreadable`.
- The hook still passes `wget -P`, `curl --output-dir`, `dd of=` and `git clone` into the directory, and a `find … |
  xargs` after a `cd`.
- A copy out of the store (`cp ~/.ccrc/kit/x /tmp/y`) is refused, as one out of `~/.cc-sessions/kit` already was; reads
  with `ls`, `cat` and `grep` stay open.
- An approval-deny fixture row moved a file into the registry directory itself and expected a top-level session to
  pass. Under F4's ruling that move is refused for every session, so the row now names the guarded file.

**Edits outside the file tools.** Four subagents this wave each made one tracked edit outside the file tools: Python
rewrites of `ccd-kit-live.test.ts` (twice) and `kit-routes.test.ts`, and a `sed -i` on the rig script. Each diff was
read and is the intended content. Every later edit went through the file tools.

## 8. Fix round 2 (review 4491, the coordinator's rulings)

Review 4491 read `5ed5873f71` with the full panel and found no critical finding. The round-1 fixes held for every form
it probed, the shadow argv still equals `main`'s, and the store guard is right. Each ruling, and what was done:

| # | Ruling | Done | Measured |
|---|---|---|---|
| F1 | Refuse a `find` of any root with a writer when a name or path predicate names `kit`, `.kit` or `.kitpin` | A `dmatch` row (`FKR`): `-delete`, `-fprint`, `-fprintf`, `-fls`, a writing `-exec`/`-execdir`/`-ok`/`-okdir`, or an xargs writer, with a `-name`, `-iname`, `-path`, `-ipath`, `-regex`, `-iregex` or `-wholename` predicate that names a kit word or a glob that contains the word, case-insensitively (a glob that could only match one is not read; section 9). Both prefilters learn `find…kit` | The review's seven forms and two more are refused for all six callers, each red with the row deleted. `find . -name '*.tmp' -delete`, a `-name '*.log'` find with `rm`, `-name kitchen` and a kit find with no writer stay open |
| F4 | `wget -P`, `curl --output-dir`, and an xargs writer after a one-step `cd` | A `DIRP` destination arm. The xargs writer is refused after a `cd` into the registry or the store, and the prefilter learns `wget` and `curl` | Each red with its row deleted |
| F6 | The `-exec` arm stops at its terminator | `DIRF` stops at `{} +`; a `\;` then split the find into two segments, which review 4511 found let a writer after it through (fixed in section 9, F1), and the bare-`{}` bound came in section 9 (F3) | `find ~/.cc-sessions -name '*.log' -exec grep -l x {} + > /tmp/out` was open in round 2; fix round 3's line-wide rule refuses it (section 9). `-exec rm {} \;` and `+` stay refused |
| F11 | A child-only row with the old spelling | `mv /tmp/child-deny.digests ~/.cc-sessions` asserts the child's build reason | — |
| F5 | The comment's "every spelling" | It names `..` inside Bash text as the build guard's own residual (D-6064) | — |
| F2 | One pin grammar | `_kit_pin_read` accepts a pin line only when it matches `parseKitPinLine`'s grammar: the route grammar for mode, role, digest and entries, a record of `ok` or a launch word (`KIT_RECORD_WORDS`, held equal to `KIT_LAUNCH_WORDS` by a test), and a `:detail` only where the server allows one. A line the server reads as torn is torn in ccd | Nine new parity rows, each red against the old ccd, now agree. The table header cites review 4464 F2 and review 4491 F2 |
| F9 | Remove the dead `kit` arm in `cmd_route`'s rc-2 branch | Removed; the live twin in `_route_argv_check` stays | A case shows `cmd_route` answers `kit-mint-only` before the vocabulary is read |
| F3 (D-9201) | Ledger three ruled changes | Defined in the plan: the store on `ACCOUNT_WRITE_DIRS`, a shadow pin's record and log carrying the would-be word, and the two new launch words | — |
| F7 | Say what a started, unpinned session does | In section 5's known limits | — |
| F10 | Correct the counts | Section 3's D-9196 line, section 7's F4 and F1 rows, and the plan's D-9200 (the third rig key, `kitLiveSettings`, and its placeholder) | — |

**The one known disagreement (F2).** Both sides now agree on every pin the parity table holds, but one case cannot be
closed. With a torn pin under a valid `v1:shadow:` route and the launch profiles file unreadable, ccd refuses
`kit-vocab-unavailable`, while the server reads `shadow`: it cannot see ccd's vocabulary file. The table asserts this
difference as an explicit exception row, and with the file readable the two sides agree again.

**Growth after this round.**
- `ccd/ccd` reaches +117 under D-9196 (+106 after fix round 1).
- `ccd/session-hook.sh` reaches +73 under D-9199 (+68 after fix round 1).
- `shared/api.ts` gains no code line.

**Known limits added by this round.**
- The hook's writer verbs remain an open-ended list. `git clone`, `git -C … apply`, `ex`, `cpio`, `pax`, `ditto`,
  `rclone` and `mktemp -p` into the registry or the store pass it: the same class as "other interpreters".
- A glob that can match a kit name without spelling `kit` (such as `*.k*`) passes the `find` rule, like the hook's
  other glob rows.
- The `find` rule reads no root, so a kit-naming `find` with a writer under a fixture HOME in the temp root is refused
  too.
- An xargs writer after a `cd` into the registry is refused whatever it reads. That fails closed and is rare.
- The server still shows no pin for a started live-routed session whose pin is gone (review 4491 F8, already named in
  section 7): it does not know a session started.

**Edits outside the file tools this round:** none. One subagent ran its suites with the test runner directly rather
than through `ccrc test` after the wrapper refused it once. The round's final runs of every suite review 4491 ran
went through `ccrc test`.

## 9. Fix round 3 (review 4511, one narrow round the coordinator added)

Review 4511 read `1ef5516a97` with the full panel: no critical finding and one blocking. F4, F9, F11, D-9201 and the
counts held, and about 110 more `find` spellings were refused. The coordinator added one narrow round for four
items:

| # | Ruling | Done | Measured |
|---|---|---|---|
| F1 | The two find arms read the whole find across its own `\;` and quoted `';'` exec terminators | **The rule is line-wide by design** (the coordinator's ruling, recorded under D-9199): for each find on a line, the rest of that line from the find (not cut at `;`, `&` or `\|`) refuses when it names a kit word (`FKR`) or a registry or store root (`FABS`), holds an action (`-exec`, `-execdir`, `-ok`, `-okdir`, `-delete`, `-fprint`, `-fprintf`, `-fls`) and holds any writer (a redirect, `tee`, a writing command, a shell, `-delete`, `-fprint*`). Nothing parses where an `-exec` ends. Two earlier cuts in this round did, and each drew a bypass from the commit security reviews: a regex that marked terminators (`FJ`: a quoted or escaped `;` slipped it, and its marker broke the `scp` and `rmdir` destination rows), then a bare-terminator reader (`XSEMI`: a pipe after a later action, a quoted `;` in an earlier predicate, and escapes inside double quotes slipped it) | Refused for all six callers: the review's seven forms, the registry-rooted pair, the quoted, escaped and `$'…'` forms, `-exec true \; -print \| xargs rm`, a quoted or escaped `;` in an earlier predicate, and the `scp`/`rmdir` destination rows. Open: a kit find with no action or no writer (`-print`, `-print; rm /tmp/x`, `-exec cat {} \;`, `\| xargs cat`), a read-only `-exec`, an unrelated find with `-delete`, `-name kitchen` |
| F2 | A shadow pin whose role cannot be checked stays shadow | With the launch profiles file unreadable, a well-formed shadow pin reads as readable and launches as `main` does; a live pin still refuses `kit-vocab-unavailable` | A shadow test and a shadow parity row, each red before. The parity table names the one known difference in its two shapes: a torn pin under a shadow route, and a well-formed live pin |
| F3 | Bound the `-exec` stop to a bare `{}` | The line-wide rule (F1) needs no `-exec` stop at all, so the stop is gone | The five quoted and `x{} +` forms are refused, each red against round 2's stop. F6's redirect form is refused now (below) |
| F8 | Say what the code does | The hook comment and section 8's F6 row | — |

**Growth after this round.**
- `ccd/ccd` reaches +118 under D-9196 (+117 after fix round 2).
- `ccd/session-hook.sh` reaches +76 under D-9199 (+73 after fix round 2; +75 with the line-wide rule, +1 for the
  third find row below).

**The third find row (the coordinator's ruling on this round's wave-done).** A find after a `cd` or `pushd` into the
registry or the store gets the same line-wide rule: `CDREST` takes the rest of the line from that `cd`, and the row
refuses when a find there (of `.` or a bare predicate) holds an action and a writer, reusing `FREST`, `ACT` and `WRT`.
Refused for all six callers: `cd ~/.cc-sessions && find . -exec echo {} \; -delete`, its quoted form, the store form
(`cd ~/.ccrc/kit`), the `pushd` form, a second `-exec rm`, an xargs writer and an escaped `;`. The first four were open
before and are red with the change reverted; the last three were already refused by the per-segment find clause and the
xargs row, so they pin the row without being red before. Open after a `cd`: a find with no action, a read-only `-exec`,
`-print | xargs cat`, `ls`, and the same find after a `cd` into `/tmp` or `~/.cc-sessions-backup`.

**What the line-wide rule over-refuses** (fail closed, by design). After a find that names a kit word or has a
registry or store root and carries an action, these are refused although they write nothing a kit reads:
- a redirect of the find's own output: `find ~ -name '*.kitpin' -exec cat {} \; > /tmp/out` (and the `+` and `';'`
  forms), and `find ~/.cc-sessions -name '*.log' -exec grep -l x {} + > /tmp/out` — which F6's ruling had kept open;
- a later writing command on the same line: `… -exec cat {} \; ; rm /tmp/x` (and the `{} +` form);
- a second find later on the line that deletes.

A `must-allow.json` row moves with it: its F6 redirect form becomes the same find with no redirect,
`find ~/.cc-sessions -name '*.log' -exec grep -l x {} +`, which stays open.

**Item 5 (the coordinator's addition, then widened).** In `ccrc-install-graphify.test.ts`, two describe blocks whose
cases each run the real installer carry a bound of their own, `{ timeout: scaled(60_000) }`, with one comment saying
why: the graphify exclude writer's block (its case "converges the common-dir exclude for a project AND its worktree"
took 8.7 s to 10 s in a quiet shard and 16.1 s alone, and passed the 20 s default twice in a loaded shard) and the
legacy hook removal's block (its case "is idempotent: a second run finds nothing left to remove" passed the default once
in a loaded shard). Nothing else in the file changes.

**Corrections.** Section 8's F1 row said the predicate reads "a glob that can" name a kit word. It reads a glob that
contains the word (corrected there).

**Known limits, each with its follow-up (review 4511):**
- **F4:** the kit-word predicate is an enumeration. A broad glob (`*.k*`), a regex (`.*kit.*`) or `kitpin` without
  a dot is not read, nor is a pin's own prefix (`project-a-calm-mesa.*`). Follow-up: widen `FKR`.
- **F5:** after a `cd` into the registry, `wget` or `curl` with no destination option, an `xargs` behind a wrapper
  (`command xargs`, a path), and the `cd ~/.ccrc` form are not read. Follow-up: the `$rel` arms.
- **F6:** two arms whose rows other arms refuse as well: the store half of `DIRP`, and two `xargs`-after-`cd` rows.
  The arms work, but no row is refused by them alone. Follow-up: rows only `DIRP` refuses.
- **F7:** `-fprint`, `-fprintf` and `-fls` are refused wherever they point. This fails closed.
- **F9:** the pin parity holds for lines of ASCII. A leading or trailing non-ASCII blank reads valid on the server
  and torn in ccd; only a hand edit makes one.

**Edits outside the file tools this round:** none.
