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

| Verdict | What is at `<bin>/<new>` | `place` does | `remove` does |
|---|---|---|---|
| `ours` | a link whose text is `<old>` (or `<bin>/<old>`) and that reaches the same file as `<bin>/<old>` | leaves it | removes it |
| `absent` | nothing, and `<old>` is installed | `ln -s <old> <bin>/<new>`, with no `-f` | nothing |
| `idle` | nothing, and no `<old>` (a server-role box places no client) | nothing | nothing |
| `stale` | a link with this program's text whose `<old>` is gone | removes it | removes it |
| `unmeasured` | a link whose text could not be read | refuses, leaves it | leaves it |
| `foreign` | anything else: a file, a directory, a link elsewhere | refuses, leaves it untouched | leaves it, and says so |

Four callers ask it, and none judges a second name itself:

| Caller | When | On a refusal |
|---|---|---|
| `_inst_bins` (`ccd/ccrc`), the install spine | last, after the `ccrc` launcher, out of the placed tree | the run degrades (`second-names`), never fails: every old name still works |
| `install_ccrc_shim` (`deploy/deploy.sh`), the fallback | on both lanes, after the launcher, from the rsynced tree | a warning; the deploy goes on |
| `_uninst_tree_bins` (`ccd/ccrc`) | before the tree is removed, from beside the running ccrc | a foreign file is left and named |
| `_check_second-names` (doctor) | every doctor run | WARN for a foreign file (first), WARN for a name owed or stale, SKIP for an unread link |

**ccd is a pair, and the launcher was measured.** `~/.local/bin/ccd` is the Python direct entry (`ccd/ccd-entry.py`), and
its body is under `~/.local/libexec/ccrc/`. The launcher finds its body from its own path, its canonical path first
(`body_path`), so `ovd -> ccd` resolves to `.../.local/bin/ccd` and finds the same body, protected verbs and the digest
check included. It reads no other part of its own name. One layout needed an arm: when `~/.local` or `~/.local/bin` is
itself a link, the canonical path carries no `.local/bin`, and the path the kernel was handed ends in `ovd`. The third
candidate, `one_hop`, reads the link one hop beside itself, which is the `~/.local/bin/ccd` that `ccd`'s second candidate
finds. A copy of the launcher named `ovd` still refuses `entry-layout`, which is why the placement is a link.

**The other two need nothing.** The `ccrc` launcher execs `~/ccrc/ccd/ccrc` by a fixed path, and the client reads no part
of its own name.

**Rollback.** A rollback to a build that does not know the names leaves each link standing and working: that build still
places the old names, so each link reaches its file, and a later install reads it `ours` and leaves it. An uninstall by
such a build leaves the links reaching nothing; their text still reads `stale`, never `foreign`, so a later install removes
or re-uses its own link and never refuses it. An uninstall by this build removes them through the decider beside the
running ccrc, not the placed tree's, so a box rolled back to an older tree still loses its links on uninstall.

## The lists

| List | What it carries now | Red-first test |
|---|---|---|
| `_inst_bins` (`ccd/ccrc`) | runs `"$tree/ccd/ccrc-second-names" place "$bin"` last | `install-census.test.ts` (the second-names case, and every census below through `placedBins`); the install landing cases |
| `_uninst_wrappers`' exclusion `case` | `overlord`, `ovd`, `overlord-api` | `install-census.test.ts`, the id-shaped describe (Pin 4) and the second-names case |
| `deploy/gen-wrappers.mjs#TOOLCHAIN_EXECUTABLES` | the same three | `install-census.test.ts`, the id-shaped describe, which requires it equal to `_inst_bins`' id-shaped names and the case |
| `_uninst_tree_bins` | runs `"$CCRC_HERE/ccrc-second-names" remove "$HOME/.local/bin"` before the tree goes | `install-census.test.ts` (removal census and order), the uninstall case |
| `deploy/deploy.sh` | `install_ccrc_shim` runs the decider's `place` after the launcher | `install-census.test.ts` (deploy places every name `_inst_bins` places) |
| `ccd/ccrc-doctor-checks#CCRC_SESSION_COMMANDS` | `ccrc ccd ccrc-api overlord ovd overlord-api` | `ccrc-doctor-second-names.test.ts` (in `commandNames` order) |
| doctor's `second-names` check | new, on the table's `path` line, the function at the file's end | `ccrc-doctor-second-names.test.ts` |
| `offered-commands.test.ts#NEW_NAME_IS_A_COMMAND` | `true`: a command under `overlord` is judged as one under `ccrc` | its new-name case |
| `installTreeFixture.ts` `TREE_FILES`, `ccrc-doctorFixture.ts#installCcrc` | the decider, as a real tree carries it | the install and doctor suites |

**Session PATH composition.** `ccd`'s launch line adds `$HOME/.local/bin` to a pane's PATH (`SESSION_PANE_PATH`) and names
no command, so it needed no change: the second names sit in the same directory as the first.

### Mutation rows

MUTATION ROWS PENDING.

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
  shebang, for doctor's rule that it must work on a box whose PATH has lost things; the decider asks `readlink` only of a
  link it finds, and a link it cannot read is `unmeasured`, never `foreign`.
- **Peer packet.** `server/test/ccrc-doctorFixture.ts` was claimed by #3980's session; it answered yes to the two added
  lines before the edit.

## Risks for the reviewer

- **A rollback below PR A.** A box rolled back to a build older than PR A (#3963) keeps its `ovd` link, and that build's
  guards do not know the name. The fleet box runs a build with PR A; a rollback that far is the operator's act, and the
  links can be removed by hand first (`ccrc uninstall` of this build removes them). Nothing here closes it.
- **An account named like a second name.** `overlord`, `ovd` and `overlord-api` match the wrapper id shape. They are now
  skipped by the wrapper scans, as every other toolchain name is, so an account with one of these ids would get no
  wrapper. No roster reserves them; the shape is the same as the other toolchain names'.
