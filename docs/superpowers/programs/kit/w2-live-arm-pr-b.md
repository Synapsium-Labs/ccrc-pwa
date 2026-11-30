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

- **D-9196**: `ccd/ccd` grows by 100 net code lines, past the per-PR limit, under the growth waiver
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
