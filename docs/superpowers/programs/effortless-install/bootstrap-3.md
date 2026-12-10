# effortless-install, wave 5 (`bootstrap-3`): the private Node

What the ledger should learn from wave 5 (run 5178). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w05-private-node.md`, under the index's global
  constraints. Spec sections §2.4, D5 and D12.
- **The coordinator's rulings, applied.** The pin is `deploy/node-pin.conf`, which wave 4 shipped (F1). There is no
  install route from a new tree: the one way an installed box takes the private Node is `ccrc update --private-node`
  (F2). `ccrc install --private-node` stays, for a fresh install only.
- **D-9468: the install, update and doctor cases sit in new test files.** The plan put the cases of steps 3 and 4 in
  `ccrc-install-tree.test.ts`, `ccrc-update-kept.test.ts` and `ccrc-doctor-core.test.ts`. Other waves hold the first
  and the third, and the second is held for the macOS legs. So the cases are in three new files, with one shared
  fixture (`server/test/privateNodeFixture.ts`): `ccrc-install-private-node.test.ts`, `ccrc-update-private-node.test.ts`
  and `ccrc-doctor-private-node.test.ts`. The held files change only where this wave's code changes a line they
  assert or a fixture they share, each with its holder's yes to a packet:
  - `ccrc-doctor-core.test.ts`'s two node lines now read `PASS node: system …`;
  - `installTreeFixture.ts` lists the library, the shim and the pin;
  - `ccrc-install-tree.test.ts`'s silent sizing stub passes every other script on to the real Node;
  - the bounds above.

  The cases are the plan's; only their files moved. A later wave that holds those files may fold the cases in.

## What shipped

- **One resolver and one shim.** `ccd/lib/private-node.sh` is `ccd`'s eighth pinned library. Its `_pn_resolve` reads
  the current tree's `.node` and exports `CCRC_NODE` and `CCRC_NODE_PATH_PREFIX`. A preset non-empty `CCRC_NODE` wins.
  With no `.node`, the values are `node` and an empty prefix, so a box that has not opted in runs exactly as before
  (D8, D12). `ccd/ccrc-node` is a POSIX `sh` shim that units, the macOS plist and the kit file name by absolute path.
  It runs the private Node when `~/ccrc/.node` names one on disk, and `env node` otherwise. Its `--ccrc-which` mode
  answers whether a Node can be found, without running one.
- **The call-site census.** `server/test/node-callsites.test.ts` reads every shell file under `ccd/` and `deploy/`, the
  units, the kit file and the plist template. It refuses a `node`, `npm` or `npx` command head, `/usr/bin/env node`, a
  `"command": "node"` and a bare presence probe of `node`, outside the accepted forms: `"$CCRC_NODE"`,
  `"${CCRC_NODE:-node}"`, `PATH="${CCRC_NODE_PATH_PREFIX}$PATH" npm|npx …`, `command -v "$CCRC_NODE"`, and the shim's
  path. It reads bash through wave 7's reader (`bash32Helpers.ts`), and follows wrapper functions that take a command
  as their arguments and `for` lists of tool names that include `node`.
- **The sweep.** Every site the census found is converted: `ccd/ccrc`, `ccd/ccrc-doctor-checks`, `ccd/ccrc-test`,
  `ccd/ccd` (its Python `Popen` reads `CCRC_NODE` too), the standalone scripts, `door.sh`, the session hook and
  `ccd-entry-install.py`. The units and the plist exec the shim, and the kit's `.mcp.json` writer rewrites a
  `ccrc-node` command to the shim's absolute path. The doctor's checks file resolves the Node itself when a test
  sources it alone.
- **Install and update.** `_pn_inst_tree` runs inside `_inst_tree` before the flip. It computes `INST_PN_TARGET` once
  from the pin, the tree's `engines.node` floor and the current tree's `.node`, fetches and verifies a missing Node, and
  writes the new tree's `.node`. A box with no private Node gets no `.node`, and a stale one left by a copy over an
  existing version directory is removed. `ccrc update --private-node` implies `--force`, rides the `--detach` re-exec,
  and passes the flag to the staged spine only when the staged `ccd/ccrc` takes it. An older staged tree then runs on the
  system Node, and the update says so in one line (F3). Both `spine_env` forms of the flip back, and
  `_tmux_new_session`, unset the two names, so a kept tree and a pane resolve their own Node.
- **Prune.** `_pn_prune` removes each `~/.ccrc/node/<ver>` that no kept tree's `.node` names, and never the current
  tree's. `_ver_gc` calls it on each return that prunes, so `ccrc versions --prune` and the install and update arms all
  reach it. A Node it could not remove is named in one line, and the next prune tries again.
- **Doctor.** `_check_node` reads `PASS node: private <ver>` or `PASS node: system <ver>`. It FAILs a `.node` that names a
  Node not on disk, and a private Node below the tree's floor or of another major than the pin's, with the remedy
  `ccrc update --private-node --force`.
- **The session hook** finds Node through the shim, and asks it `--ccrc-which` before it runs a Node-gated step, so a
  box with no Node at all skips those steps as before (M7).
- **The library lists.** Every list of `ccd`'s libraries names the eighth (F5): the loader and its pin, the entry
  installer and its staging slot, `deploy.sh`'s backup list, `_upd_backup_set`, the uninstaller, and the tests and
  fixtures that enumerate them.

## The review carries

- **F2:** the install-from-new-tree route is not built (the ruling).
- **F3:** above, under Install and update.
- **F4:** the flip back's case records the Node of a spine step that always runs, not `npm ci`, which a kept tree
  never runs.
- **F5:** above, under The library lists.
- **M3, M4, M5:** `CCRC_NODE` becomes the target's only for a box with `INST_PRIVATE_NODE=yes`; an empty current version
  means `INST_PN_FROM` is empty; the `--detach` re-exec passes `--private-node` on.
- **M11:** the stale `.node` is removed in the copy case; the derived `INST_PRIVATE_NODE=yes` does not force a
  reinstall, only the typed flag does; `.node` is written through a `.ccrc-node.tmp.*` name; the caller passes the floor
  to `_pn_target`.
- **M12:** the fixture Node reports the pin's version, so `_check_node` passes it.
- **Wave 7's scan minors 1 and 2:** this wave rewrote the reader as two views and command heads, and the wrong header
  example went with the old header. A prefix before the command (`IFS= mapfile`, `x=1 readarray`, `command`, `builtin`
  or `eval`) is now read past to the command, and a backtick substitution that spans lines reads each of its lines as
  a command inside it, with no false opener (both measured on the reader).
- **Minor 7:** the `mapfile` that the scan finds as a one-line case arm's first command in `ccd/ccrc` (the exposure
  file's undecided-line arm) needs no change. The bash 3.2 scan covers `install.sh` and `ccd/lib/private-node.sh`, which
  a stock Mac bash runs. `ccd/ccrc` is not in it: it uses `mapfile` in many places and is not held to bash 3.2.

## The install cases' timing (coordinator calls of 53656 and 3821)

Hosted Linux runners timed out four `ccrc-update-phases` cases at the 20 s default on 2026-12-06. Those runners took 20.4
to 21.9 s, in four runs across three PRs. Two `ccrc-install-landing` cases, which run two installs each, timed out in this
wave's local runs too.

How it was measured:
- Medians of three runs on the fleet box, through the test slice, with the timeout lifted for the measurement only.
- `before w9` is `83dc5c50fc`; `main` is `c35699ca13`, before wave 2; `main + w2` is `3da719edab`.
- `tip` is this wave before the doctor fix below; `tip, fixed` is after it.

| case | before w9 | main | main + w2 | tip | tip, fixed |
|---|---|---|---|---|---|
| update: the arm-2 child is a REAL update | 13.35 | 13.30 | 13.71 | 13.86 | 13.35 |
| update: a pre-W6 box migrates in the spine | 13.29 | 13.33 | 13.41 | 13.75 | 13.44 |
| update: a FAILED gate never removes | 13.19 | 13.38 | 13.50 | 13.71 | 13.09 |
| update: --no-gate measured nothing | 13.03 | 13.13 | 13.20 | 13.58 | 12.99 |
| landing: a second run rewrites neither skill | 19.98 | 19.81 | 20.44 | 20.81 | 20.31 |
| landing: the whole verb twice | 20.15 | 20.32 | 20.87 | 21.30 | 20.39 |

*Seconds per case.*

- **What this wave added, and what was cut.** `strace` of one update case counted two extra `node --version` starts: doctor's
  verdict repeated `_check_node`'s own probe. Doctor now asks the verdict only of a tree that has a `.node`, and the tip
  returned to within run-to-run noise of `main + w2`. The rest stays by design: a `sha256sum` per `ccd` call for the
  eighth library's pin (six in that case), and one atomic placement of the shim.
- **The per-install figure.** A real install runs about 7 to 10 s on the fleet box. A whole update case is about 13 s,
  and a case that installs twice is about 20 s. Hosted runners take about 1.6 times as long.
- **The bounds.** The suite-wide 20 s is unchanged.
  - The four update cases take `installBudgetMs(2)`, the install family's two-install bound: 45 s on Linux, and 135 s on
    macOS, where the platform factor puts it above Darwin's 90 s default. That is at least twice the slowest hosted
    figure, 21.9 s. The figures sit in a comment beside the bound.
  - The two landing cases open through `itInstalls(2, it, LANDING_TWO_INSTALL_MS)`, which asserts their two installs
    and bounds them at 60 s (review 5250 F3). No hosted run measured them, so their hosted figure is estimated as 1.6
    times the slowest fleet-box median, 21.3 s, about 34 s; 1.7 times that is about 58 s. The count's own 45 s would
    be about 1.32 times that estimate.
  - The wrapper pin in `ccrc-install-tree.test.ts` lists them. It goes red when one becomes a bare `it` again (measured).

## The first fast run was red, and the fix round

The first fast run on `#4469` (head `25c082e9d0`) was red: 13 server test files. Every one came from this wave.
The checks before the push covered this wave's own suites and the four whole-tree guards, but not the text pins of
the old `node` call forms, nor the guards that read the whole tree or the branch's range. Fixed in one round:

- **The code was wrong, and the pin caught it:** `ccd/ccrc`'s usage text had lost a space on its `update` line. `deploy/deploy.sh`
  installed the shim between `ccd` and `ccrc-api`, which must sit within two lines of `ccd`, so the shim now installs after
  `ccrc-api`.
- **The new form is the intended one, so the pin changed:** the passphrase hasher's pipe, the models-op lane lock and its
  stage spelling, the kit package's `.mcp.json` command (the shim's absolute path), the versioned audit's unit and plist
  rows (the shim), the delegation doctor census (`command -v "$CCRC_NODE"`, `"$CCRC_NODE" -e`), and the macOS auth
  job-file cases. Two of those cases, and one Linux unit case, had edits that no longer found their text and so proved
  nothing. Their edits now name the shim, and the macOS loop refuses an edit that changes nothing.
- **The lint ratchet:** the new library is spliced into ccd's linted program (a `# @ccd-lib:privatenode` marker, and its pointer
  in `ccd/ccd` above the resolver's call). Each new warning is fixed (a local renamed, a loop variable dropped) or carries a
  reasoned `disable` directive. `ccd/ccrc-test` and `ccd/testbox-parity` fell below their pins and are lowered.
- **The audit's row 7** now admits exactly the library's three reads of a tree's `.node`. Any other line of ccd that
  names the tree still reds.
- **D-9474:** a growth waiver for the library (+239, which lifts the ccd program row's +250).
- **D-9475:** the topology range row's blob-id exemption (the wave file says why). A planted token in another blob, or in a
  new blob of the same file, still reds (measured: widening the exemption to the path reds its case).
- **Not this wave's:** six `ccrc-models-advance` stall cases fail on this box on `origin/main` as on this branch, and
  passed in the PR's run. The SIGTERM `shutdown-seal` case passes alone, here and on `origin/main`.

Two more red runs followed, each on one file, each a slip of the same shallow kind:

- **The platform scan** (head `bb453032dc`): the splice marker brought the library into ccd's scanned program, where its
  own hashing helper named a GNU-only tool. The helper now hashes through the platform block's one shim
  (`_plat_sha256`), and a caller without it gets a refusal that names no tool. The round's guards had left that scan out.
- **Growth** (head `6ff0e7f831`): that helper came out one code line longer, over D-9474's 239. It is one line shorter
  again, and D-9474 is unchanged. The local batch showed growth-check as passed because, outside CI, its growth rows
  skip unless `GROWTH_CHECK=1` is set, and the test box does not carry that variable. A guard that skips outside CI
  reads as passed in a local batch, so the skip count is part of the result: run it with the variable on the slice's
  local path, against a committed tree, and read the skip line as well as the pass count.

## Fix round 1: review 5250 (coordinator call 3904)

The review read head `febcf8f089`. Each fix has a case that was measured red on that head first, unless it says otherwise.

- **F1, the fallback deploy's server lane.** `deploy/deploy.sh` placed the shim only in its agent lane, but the server lane
  installs `ccrc.service`, whose `ExecStart` names the shim. That lane now makes `~/.local/libexec/ccrc` and places the shim
  after its rsync and before the unit. The deploy case (`deploy-verify.test.ts`) was red on `febcf8f089`.
- **F2, a box whose only Node is gone.** Doctor now judges the tree's `.node` before its `PATH` probe, so such a box
  FAILs naming the `.node` and the remedy, never "not on PATH, install Node". That hunk is in a file the first-run wave
  holds, and it said yes to it. `update` decides the opt-in once, before its tool probe. A run that opts in on a box
  where no Node runs at all first places the tree's pinned Node through the install's own preflight (`_pn_preflight`).
  So the remedy doctor prints works on that box, and there is no second fetch path. Both cases run on a `PATH` with no
  `node` at all and were red on `febcf8f089`.
- **F3, the landing pair's bound.** The pair is bounded at 60 s, at least 1.7 times their estimated hosted figure (the
  bounds above). `itInstalls` takes an optional per-case minimum that only raises a bound. The wrapper pin reads the new
  form and holds the constant at or above 58 s. The landing file is also first-run's, and it said yes to the hunks.
  This is a case bound only: no suite limit changed.
- **F4, the eighth library everywhere the libraries are listed.** The README's restore runbook gains its line, and its
  two prose lists name the eighth library. `SCANNED` in `session-hook.test.ts` holds its comments to the
  dangling-name rule, and its control reds when the library leaves the list. The uninstall case plants the library and
  the shim and proves both removed. Those two cases were green on `febcf8f089`, because the code was right and the
  tests were missing. Each was measured red by a mutation instead: the library dropped from `SCANNED`, and the two
  paths dropped from the uninstall's removal list.
- **F5, `install --private-node` on an installed box.** It refuses by name, exit 2, with one line pointing at
  `update --private-node`. "Installed" is the completed-install record. `update` removes that record before it runs
  the staged install, so its own `--private-node` spine is not refused, and a fresh box keeps the flag. The flag's
  help line moved to `update`; `install`'s help says fresh install only. The installed-record pin in
  `single-definition/roster-bash.test.ts` gains the refusal's line. Red on `febcf8f089`.
- **F6, an update that does not opt in.** The plan's case is added as it is worded: after the update spine,
  `~/.ccrc/node` does not exist, no tree has a `.node`, and the server unit's shim answers the `PATH` node. It is a
  characterization of D8 and D12, green on `febcf8f089`, where the code already behaved.
- **Minors.** The doctor case's stale tool comment is corrected, and it links only `grep` and `sed` now. The Darwin
  bound is stated as it is (135 s, above the 90 s default) in this note and in the update-phases comment. The shim
  takes a `.node` only by the resolver's own X.Y.Z rule, with a case that was red on `febcf8f089`. The wave file records
  `_pn_inst_tree` and the second fetch site as built. It also records the bash 3.2 reader's rewrite under D-9468. No new
  D-number.
- **Growth.** `ccd/lib/private-node.sh` is unchanged, so it stays at 239 within D-9474. `ccd/ccrc` and
  `ccd/ccrc-doctor-checks` grow within their 40 (the wave-done gives the measured rows); `deploy/deploy.sh` has no row.

## Fix round 2: review 5297 (the coordinator's mail 55072)

The review read head `a440307cde`, and all six round-1 fixes held. Each fix below has a case measured red on that head
first.

- **F1, doctor's remedy names its target.** Doctor printed `ccrc update --private-node --force` for a `.node` whose Node
  is gone. On a managed box that is converged, the control plane resolves no target, so that run dies "name one with
  --to". A new helper in the doctor checks, `_dr_pn_remedy`, is now the one writer of that remedy, and both private-Node
  verdicts call it. It prints `--to` with the release version the box's build stamp names, plus `--downgrade`, which is
  the second-names remedy's form for a box whose floor stands above it (D-3285). A stamp that names no release version
  (an install from an untagged checkout) gets the bare form, whose update follows the control plane or stable. The
  helper is in a file the first-run wave holds; it answered the packet before the edit.
  `_pn_verdict`'s message no longer carries a remedy of its own. Doctor, its one caller, prints the remedy beside it, so
  this keeps one writer of that text and adds no line to the library, which stays at D-9474's 239. Two cases:
  - Doctor's: a stamp with a version prints the `--to` form, and the fixture's unversioned stamp keeps the bare form.
  - The update case: it reads the remedy from doctor's own node check on a managed, converged box, runs it as printed,
    and ends with the tree's Node on disk. On `a440307cde` it died "name one with --to".
- **F2, the landing pair's minimum is held.** The installer wrapper's census gives each entry an optional third field,
  the minimum its case must pass, and the two landing cases name `LANDING_TWO_INSTALL_MS` there. Dropping the argument
  from one case reds the census. That was measured in a scratch worktree, against a file the first-run wave holds, so its
  own tree was never touched; the old census stayed green on the same mutation.
- **Minors.** The deploy case pins only the two orders that matter: the shim before the unit, and its directory before
  the shim. The update case's comment says the helper deletes the `node` stub. The plan's sentence about
  `install --private-node` from the new tree now points at `update --private-node`. `install`'s help line names the
  completed-install record. The "Left to wave 6" list below names `_inst_private_node`.

## Limits

- **The reader.** A bare `{` inside `${…}` is text, as bash reads it; only `${` nests. An array literal's words are data,
  not commands, but a `$(…)` inside an array literal is not read.
- **Left to wave 6:** wave 4's minor M2 (`MANIFEST.links` on the box side); wave 6's plan naming `_inst_private_node`,
  which this wave built as `_pn_inst_tree`; and the items call 3904 carried: the inherited `CCRC_NODE` in a hand-run
  session, concurrent fetches, the kept-tree `npm ci` Node, the update-phases bounds pin, D-9475's exit condition, and
  the unmeasured bounds of the update-private-node cases.
- **Left to wave 8** (review 5297's handoff note, which the coordinator carries to wave 8's brief): a bootstrap re-run after an install that
  ended 3 meets the install's `--private-node` refusal, because the completed-install record is the spine's last write.
- **The README's library lists and the `SCANNED` list** were left at seven in the first round ("held by wave 2"). Wave
  2 has merged, and fix round 1 brings all three to eight (review 5250 F4, ruled in call 3904).
