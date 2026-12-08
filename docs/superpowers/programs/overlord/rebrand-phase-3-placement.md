# The rebrand to Overlord, phase 3, PR B: the second command names are placed, notes for the ledger

Run 4603 builds PR B of phase 3 of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`: section 5, rules 1
and 4. `overlord`, `ovd` and `overlord-api` are placed in `$HOME/.local/bin` beside `ccrc`, `ccd` and `ccrc-api`, each as a
relative symlink to the installed file of its old name (`ovd -> ccd`), never a copy. Every guard learned the names in PR A
(#3963), which the fleet box already runs, so this PR only places them. It changes no old name, no text a person reads
(C1 and C2), and no unit or folder (phase 4). This note says:

- how the names are placed, and the one program that decides it;
- what each list now carries, and the test that goes red when it is removed (measured);
- where the build departed from the brief, each by a slug.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness: it places three links with the product's own installer, decided by a
script the product ships, and reports them through the product's own doctor.

## How the names are placed

`ccd/ccrc-second-names` is the one decider. It declares the pairs once (`SECOND_NAMES=(ccrc:overlord ccd:ovd
ccrc-api:overlord-api)`, held equal to `shared/api.ts#commandNames` by `rebrand-command-names.test.ts`) and answers one
verdict per pair:

"Installed" means `<bin>/<old>` reaches a file (`-e`): an old name that is itself a link reaching nothing is not installed.

| Verdict | What is at `<bin>/<new>` | `place` does | `remove` does |
|---|---|---|---|
| `ours` | a link that reaches the same file as the installed `<bin>/<old>` (bash's `-ef`, no `readlink`) | leaves it | removes it |
| `absent` | nothing, and `<old>` is installed | `ln -sn <old> <bin>/<new>`, with no `-f`, then confirms the name is a link reaching `<old>` | nothing |
| `idle` | `<old>` is not installed (a server-role box places no client), so nothing is owed: nothing at the name, or something ccrc did not place | nothing; says what is there and that it is left untouched | nothing; names what is there |
| `stale` | a link that reaches nothing, with this program's text, whose `<old>` is not installed | removes it | removes it |
| `unmeasured` | a link that reaches nothing and whose text could not be read | refuses, leaves it | leaves it |
| `foreign` | `<old>` is installed, and the name holds anything but its link: a file, a directory, a link to another file, a link that reaches nothing | refuses, leaves it untouched | leaves it, and says so |

A refusal exits 3 and the install degrades one step (`refusal-degrades-not-fails`); `idle` never refuses, so a box that
owes a name nothing never degrades over what stands there (the coordinator's ruling on review 4629 F7).

Four callers ask it, and none judges a second name itself:

| Caller | When | On a refusal |
|---|---|---|
| `_inst_bins` (`ccd/ccrc`), the install spine | last, after the `ccrc` launcher, out of the placed tree | the run degrades (`second-names`), never fails: every old name still works |
| `install_ccrc_shim` (`deploy/deploy.sh`), the fallback | on both lanes, after the launcher, from the rsynced tree; on the agent lane after the ccd pair and `ccrc-api` (pinned) | a warning; the deploy goes on. Exit 3 points at the decider's line; any other exit (ssh, a tree without the decider) says so itself |
| `_uninst_tree_bins` (`ccd/ccrc`) | before the tree is removed, from beside the running ccrc | a foreign file is left and named; a missing decider stops the uninstall with a line that names it |
| `_check_second-names` (doctor) | every doctor run | WARN for a foreign file (first), WARN for a name owed and for a stale link (each said apart), SKIP for an unread link; both remedies are `ccrc update --to <the version this box runs> --downgrade --force`, with the version read from the build stamp |

**ccd is a pair, and the launcher was measured.** `~/.local/bin/ccd` is the Python direct entry (`ccd/ccd-entry.py`), and
its body is under `~/.local/libexec/ccrc/`. The launcher finds its body from its own path, its canonical path first
(`body_path`), so `ovd -> ccd` resolves to `.../.local/bin/ccd` and finds the same body, protected verbs and the digest
check included. It reads no other part of its own name. One layout needed an arm: when `~/.local` or `~/.local/bin` is
itself a link, the canonical path carries no `.local/bin`, and the path the kernel was handed ends in `ovd`. The third
candidate, `one_hop`, reads the link one hop beside itself, which is the `~/.local/bin/ccd` that `ccd`'s second candidate
finds. It reads no name: any link, under any name, whose one-hop target is the installed `~/.local/bin/ccd` finds that
body, as the canonical candidate already does for any name in the ordinary layout, and `check_body` holds it to the digest
either way (review 4629 F9; one case pins a link named otherwise). A copy of the launcher named `ovd` still refuses
`entry-layout`, which is why the placement is a link.

**The other two need nothing.** The `ccrc` launcher execs `~/ccrc/ccd/ccrc` by a fixed path, and the client reads no part
of its own name.

**Rollback.** A rollback to a build that does not know the names leaves each link standing and working: that build still
places the old names, so each link reaches its file, and a later install reads it `ours` and leaves it. An uninstall by
such a build (its own `ccrc uninstall`, which never asks the decider) removes the old names and leaves the links reaching
nothing; their text reads `stale`, never `foreign`. The next install of this build puts the old names back first, so
each link reaches its file again, reads `ours` and is re-used; the next uninstall of this build removes them (row F3b
holds that arm; F3a holds `place` removing a stale link whose old name stays gone). Neither ever refuses its own link.
An uninstall by this build removes them through the decider beside the running ccrc, before the tree goes.

**The remedy reinstalls the running version: `ccrc update --to <the version this box runs> --downgrade --force`**
(reviews 4629 F1 and 4649 F1). A refused name only degrades the install, and the update's convergence reads a degraded
step as done, so a box on its build stops at the "already there" gate and a plain update places nothing. On a managed
box at rest, the steady state of almost every real box, it fails earlier: the control plane answers `desired none`, and
an update without `--to` resolves its target, and dies ("name one with --to <tag>"), before it reads `--force`. So the
remedy names its target:
- `--to` the version this box runs. Doctor reads it from the build stamp (`_box_build_fields`, the reader its `build`
  check uses) and prints it; a box whose stamp carries no release version gets the placeholder
  `<the version this box runs>`. The decider is handed only a directory and cannot read the stamp cheaply, so its
  refusal prints the placeholder and points at doctor's `second-names` line, which prints the version.
- `--downgrade`, decided from the code: the floor check reads it only when the target is below this box's floor
  (`_upd_floor_check`). A box runs below its floor after an update whose health gate failed and was restored (the floor
  is raised before the gate and never lowered), and there the reinstall of the running version would otherwise be
  refused. Everywhere else the flag is inert. The rollback's own "nothing to do" line prints the same form.
- `--force` skips the "already there" gate, so the converged box reinstalls; the staged install is the spine that
  places the names.

`ccrc-update-phases.test.ts` runs that form on a managed converged fixture box (`desired none`, as the case beside it
plants): with `--force` alone the box dies at target resolution and fetches nothing; with `--to v1.0.0 --downgrade
--force` it resolves its target from `--to`, fetches that release from the fixture catalogue and runs the staged
install, exit 0. Not the install verb: run bare it installs role `both` whatever role the box recorded, and a hand
install records its tree `unsigned` (doctor's provenance check names the forced update as that cure too); the update
reads the recorded role and verifies the release. The forced update needs the release catalogue reachable and restarts
the supervisors, as any reinstall does. The landing suite's foreign-`ovd` case re-runs the install spine itself (moved
aside, `ovd` is placed with nothing degraded); its title says so.

**A link or a directory that appears between the verdict and the link** (reviews 4629 F5 and 4649 F2). `place` links
with `ln -sn`: a file, a link, or a link to a directory standing at the name makes the link fail and writes nothing
(`-n` keeps `ln` from following that last one into the directory it names). A real directory still takes the link
inside it (`ln` without `-T`, which macOS lacks, follows it), so `place` confirms afterwards that the name is a link
reaching `<old>`, and reports it not placed otherwise; nothing is overwritten either way. No test races it: the window
is between two calls in one process, and making something appear inside it needs a hook in the decider.

## The lists

| List | What it carries now | Red-first test |
|---|---|---|
| `_inst_bins` (`ccd/ccrc`) | runs `"$tree/ccd/ccrc-second-names" place "$bin"` last | `install-census.test.ts` (the second-names case, and every census below through `placedBins`); the install landing cases |
| `_uninst_wrappers`' exclusion `case` | `overlord`, `ovd`, `overlord-api` | `install-census.test.ts`, the id-shaped describe (Pin 4) and the second-names case |
| `deploy/gen-wrappers.mjs#TOOLCHAIN_EXECUTABLES` | the same three | `install-census.test.ts`, the id-shaped describe, which requires it equal to `_inst_bins`' id-shaped names and the case |
| `_uninst_tree_bins` | runs `"$CCRC_HERE/ccrc-second-names" remove "$HOME/.local/bin"` before the tree goes | `install-census.test.ts` (removal census and order), the uninstall case |
| `deploy/deploy.sh` | `install_ccrc_shim` runs the decider's `place` after the launcher, and the agent lane calls it after the ccd pair and `ccrc-api` | `install-census.test.ts` (deploy places every name `_inst_bins` places); `agent/test/deploy-verify.test.ts` (the order) |
| the decider's own arms | each verdict and acting arm | `ccrc-second-names.test.ts` (one case per arm the other suites do not reach, the two `rm`-failure arms included since fix round 2) |
| `ccd/ccrc-doctor-checks#CCRC_SESSION_COMMANDS` | `ccrc ccd ccrc-api overlord ovd overlord-api` | `ccrc-doctor-second-names.test.ts` (in `commandNames` order) |
| doctor's `second-names` check | new, on the table's `path` line, the function just before the model-advance checks (which are pinned as the file's last five) | `ccrc-doctor-second-names.test.ts` |
| `offered-commands.test.ts#NEW_NAME_IS_A_COMMAND` | `true`: a command under `overlord` is judged as one under `ccrc` | its new-name case |
| `installTreeFixture.ts` `TREE_FILES`, `ccrc-doctorFixture.ts#installCcrc` | the decider, as a real tree carries it | the install and doctor suites |
| `ccrc-installFixture.ts#FLEET_BOX_CLASSES` | `second-names: PASS`, re-measured from the PR's first CI run, whose two box-token cases in `ccrc-install-codex.test.ts` were red on that one key | those two cases |

**Session PATH composition.** `ccd`'s launch line adds `$HOME/.local/bin` to a pane's PATH (`SESSION_PANE_PATH`) and names
no command, so it needed no change: the second names sit in the same directory as the first.

### Mutation rows

Each mutation changed one site, ran each suite in its row alone through the fleet wrapper, and was restored exactly (the
tree was measured equal to the commit afterwards). A suite named under "Suites run" and not under "Red" stayed green. Rows
M-a to M-e were measured by two subagents on Sonnet during the build (M-c to M-e with a name filter, on the cases named);
the rest by the worker.

| Mutation | Suites run | Red (failing tests) |
|---|---|---|
| M-a `body_path` without the `one_hop` candidate (`ccd/ccd-entry.py`) | `ccd-entry-second-name` | 2 of 8 (the symlinked `~/.local/bin` case, and the link named otherwise, which also rests on `one_hop`); re-measured in fix round 2 (1 of 7 before fix round 1 added the second) |
| M-b the decider's `place` writes a copy (`cp`) instead of a link | `ccd-entry-second-name` | 6 of 8 (all but the copy-refuses case, which never places, and the link-named-otherwise case, which builds its own links); re-measured in fix round 2 |
| M-c the decider's foreign arm of `place` overwrites (`ln -sf`) | `ccrc-install-landing` | 1 (the foreign `ovd` case) |
| M-d the decider's `place` run taken out of `_inst_bins` | `ccrc-install-landing` | 5 (the bin listing, the relative links, the closing line, the foreign case, the second install) |
| M-e the decider's `remove` run taken out of `_uninst_tree_bins` | `ccrc-uninstall` | 1 (the new uninstall case) |
| O1 `NEW_NAME_IS_A_COMMAND` back to false | `offered-commands` | 1 (the new-name case) |
| S1 `SECOND_NAMES` without its `ccrc-api:overlord-api` pair | `rebrand-command-names`, `install-census` | 1; 3 (the second-names case, both id-shaped equalities) |
| N1 `overlord` out of `TOOLCHAIN_EXECUTABLES` | `install-census` | 1 (the id-shaped Set equality) |
| N2 `ovd` out of `_uninst_wrappers`' case | `install-census` | 2 (the second-names case, the case equality) |
| N4 the deploy.sh run of the decider replaced by `true` | `install-census` | 2 (the second-names case, deploy places every name) |
| D1 doctor's foreign arm disabled | `ccrc-doctor-second-names` | 1 (the foreign case) |
| D2 `CCRC_SESSION_COMMANDS` back to the three old names | `ccrc-doctor-second-names`, `ccrc-doctor-session-path` | 1; 5 |
| U1 the decider's unread dangling link answered `foreign` instead of `unmeasured` | `ccrc-doctor-second-names` | 1 (the unread-link case) |

Fix round 1 (review 4629) added these rows, each measured by the worker, each restored, and the three mutated files
compared byte for byte with copies taken before the first mutation:

| Mutation | Suites run | Red (failing tests) |
|---|---|---|
| F2 (X13) the stale arm's link-text condition replaced by `true` | `ccrc-second-names` | 1 (the dangling link at a name owed nothing). The text condition decides only while `<old>` is not installed: with `<old>` installed a dangling link is `foreign` before the text is read, so the case with the old name installed (also pinned) stays green under this mutation, and the red comes from the unowed case |
| F3a `place`'s stale arm removes nothing (`rm` replaced by `true`) | `ccrc-second-names` | 2 (the stale case and F4's, which places over a stale link) |
| F3b `remove` takes `ours` only, not `stale` | `ccrc-second-names` | 1 (remove on a stale link) |
| F3c the failed-link arm no longer sets exit 3 | `ccrc-second-names` | 1 (the link that cannot be made) |
| F3d `place` passes over an unmeasured link instead of refusing it | `ccrc-second-names` | 1 (the unread link) |
| F4 the stale arm again asks that `<old>` is not a link | `ccrc-second-names` | 1 (its own link over a dangling old name) |
| F7 a file at a name owed nothing reads `foreign` | `ccrc-second-names`, `ccrc-doctor-second-names` | 1; 1 (the server-shaped box with the operator's own `overlord-api`) |
| F12 the agent lane's `install_ccrc_shim` moved above `install_ccd_pair` | `deploy-verify` (agent) | 1 (the new order case; the shim's existing order case stays green, since it still follows the rsync and the roster) |
| F1 the doctor's foreign remedy back to a plain `ccrc update` | `ccrc-doctor-second-names` | 1 (the foreign case) |

Fix round 2 (review 4649) added these rows, measured the same way (the two mutated shell files compared byte for byte
with copies taken first; `ccd/ccd-entry.py` checked equal to the commit):

| Mutation | Suites run | Red (failing tests) |
|---|---|---|
| R2-F1a `--to $to` dropped from both of doctor's printed remedies | `ccrc-doctor-second-names` | 3 (the foreign case, the owed and stale case, the stamped-version case) |
| R2-F1b `--to <the version this box runs>` dropped from the decider's refusal | `ccrc-second-names` | 1 (the file at an owed name) |
| R2-F4a `remove`'s failed-removal arm no longer sets exit 3 | `ccrc-second-names` | 1 (the read-only bin under `remove`, for an `ours` and a `stale` link) |
| R2-F4b `place`'s failed stale removal no longer sets exit 3 | `ccrc-second-names` | 1 (the read-only bin under `place`, for a stale link) |

`ln -sn` (R2-F2) has no row: it changes only what the race window does, and no test races it (above).

**ovd behaves as ccd** (`ccd-entry-second-name.test.ts`, eight cases on the real launcher and body): the protected verbs
`ws-reclaim`, `ws-expire`, `docs-folder` and `ws-audit --session x --expire` refuse identically under both names; under
both, `ws-lease-mark` and the case variant `WS-RM` start under `bash -p` and drop an inherited `BASH_ENV`, which an ordinary
start consumes; an unknown verb, a body whose digest no longer matches (`entry-body-digest`) and a symlinked
`~/.local/bin` give the same exit code, stdout and stderr under both; and a copy named `ovd` refuses `entry-layout`.
Measured: no byte differs between the two names, because the body runs as `bash -- <body path>` and never sees the name.

## Departures

- **`decider-not-inline`.** The brief listed the lists to extend; the build adds one program they all ask instead of four
  copies of the same test. The census reads its `SECOND_NAMES` line as it reads ccd's pair publisher's constants.
- **`doctor-pass-when-nothing-installed`.** With no old name in `$HOME/.local/bin` the check PASSes, saying no second name
  is owed, rather than SKIPping: it is a measured answer, and a SKIP would move the healthy fixture's skip count, which
  another open PR (#3980) also moves.
- **`refusal-degrades-not-fails`.** Rule 4 says the installer refuses and says so. It does, for that one name, and the run
  goes on degraded (`second-names` in the closing line) instead of failing, because the update's health gate would
  otherwise roll back a box whose every old name works over a file the operator owns.
- **`decider-runs-under-doctors-bash`.** Doctor runs the decider under its own `$BASH`, not the decider's `env bash`
  shebang, for doctor's rule that it must work on a box whose PATH has lost things. The decider judges a link that
  reaches a file by `-ef` alone and asks `readlink` only of a link that reaches nothing; one it cannot read is
  `unmeasured`, never `foreign`.
- **`ours-by-reach-not-text`.** "A link to our installed file" is read as what it says: any link that reaches the
  installed old name's file is ours, whatever its text. So a hand-made `ovd -> ~/.local/bin/ccd` is left as converged,
  and an uninstall removes it too. A text check would need `readlink` on every doctor run and buys no safety: such a
  link runs the same file.
- **`unowed-name-is-idle`** (the coordinator's ruling on review 4629 F7). Rule 4 says a file ccrc did not place is never
  replaced. At a second name whose old name is not installed nothing is owed, so whatever stands there reads `idle`
  (except a link that reaches nothing and cannot be read, which stays `unmeasured`): it is neither refused nor touched,
  the install does not degrade over it, and doctor does not WARN. Rule 4 holds, because `idle` touches nothing. At an
  owed name the same file still refuses. Both directions are pinned (row F7).
- **`remedy-is-update-force`** (reviews 4629 F1 and 4649 F1). The remedies name the update verb with `--to` the running
  version, `--downgrade` and `--force`, not the install verb, for the reasons under "The remedy reinstalls the running
  version" above.
- **Peer packets.** `server/test/ccrc-doctorFixture.ts` is claimed by #3980's session; it answered yes, before each edit,
  to the two added lines in `installCcrc` (the decider beside ccrc) and to the two in `healthy()` (the `ovd` link beside
  its `ccd`, so its every-check-passes contract holds). `ccrc-doctor-session-path.test.ts` now installs the second names
  with the first, and its expectations name all six commands.

## Carries

- **`replay-spellings-after-placement`** (PR A's departure, restated). The history replay driver's allow list
  (`deploy/history-replay.mjs#allowedToolSpellings`) owes an `overlord history` spelling, which can be probed only once
  `overlord` exists. This PR places it, so this is the event that lifts that blocker; the spelling joins C1. The file is
  one of the history gate-code files, so its coordinator says yes before any PR edits it. This PR does not touch it.
- **`guard-learns-new-name-early`** (phase 2's carried width). Phase 2 left making an unshaped `overlord <verb>` red to
  phase 3, with the command. With `NEW_NAME_IS_A_COMMAND` true the new name is judged exactly as `ccrc` is, so that
  width is closed: what remains is the known width both names share (a verb that needs no subcommand passes in prose).
  PR A's `offered-commands-flip-with-placement` is the flip itself, landed here (row O1).
- **The path check counts any executable at a name** (review 4629 F8). `_check_path` asks `[ -x "$bin/$c" ]` with no
  ownership test, for the second names as it already does for the old ones, so a foreign executable `overlord` counts as
  reachable. The `second-names` check WARNs about that same file in the same run. Carried, no code.

## Risks for the reviewer

- **A rollback below PR A.** A box rolled back to a build older than PR A (#3963) keeps its `ovd` link, and that build's
  guards do not know the name. The fleet box runs a build with PR A; a rollback that far is the operator's act, and the
  links can be removed by hand first (`ccrc uninstall` of this build removes them). Nothing here closes it.
- **An account named like a second name.** `overlord`, `ovd` and `overlord-api` match the wrapper id shape. They are now
  skipped by the wrapper scans, as every other toolchain name is, so an account with one of these ids would get no
  wrapper. No roster reserves them; the shape is the same as the other toolchain names'.
