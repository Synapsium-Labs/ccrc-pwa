# Effortless install, follow-up `bundles-3` (epic `bundles`): the last reviews' minor points, and two test budgets

Run 5649, filed under wave 6. The spec is the ledger's carried bullet for `bundles-3` (review 5596 on #4522, call 4656;
review 5633 on #4657, call 4708; the merge-queue ejections of #4522, calls 4694 and 4700) and the coordinator's brief for this
run; the review reports themselves went with their workspaces. The plan is
[`docs/superpowers/plans/2026-12-10-effortless-install-bundles-3.md`](../../plans/2026-12-10-effortless-install-bundles-3.md),
bound by the plan index's Global constraints. This ticket corrects three merged notes and two merged plans (`bundles-2.md`,
`guards-fix-1.md`, `guards-fix-2.md`, the wave 6 plan and the `guards-fix-2` plan), so its head commit carries a
`Ledger-Edit:` trailer.

## What this ticket fixes

- Review 5596 on #4522, the code map's engine job and its values file (`ccd/lib/ccrc-graphify-engine.sh` and its callers):
  A, `_ge_job_env` returns 0 when a `printf` fails, and its `|| return 1` path leaves the values file behind; B, the noclobber
  comment; C, `~/.ccrc` follows the umask; D, `bash -x` traces the job's values; E, non-UTF-8 values are not measured; F, the
  0600 test's timing; G, a rollback leaves the values file (a "Left over" line in `bundles-2.md`); H, the "legitimately
  different" reason beside `_svc_run_supervised`, written into D-9473's amendment; I, the census row's wording for the values
  file; J, "systemd 239" reads 241; K, a test for a failing marker write; L, a `COLUMNS` case for `ps -ww`.
- Review 5633 on #4657, wording in the session hook's comment block above `SIZERUN`, the classifier's twin comment and the
  task notes: F1, the wrapper trade names the `source -p PATH --` form before the sizing script, and the positional-parameter
  class moves out from under setup; F2, "five groups" holds for `{` only, "the merge base" names its commit, "since a final
  review" points at one, and `guards-fix-1.md`'s closed-in-round-1 bullet gains the `--` clause; F3, the hook's added cost as a
  dated measurement; F4, the commit the `guards-fix-2` note measured at; F5, the two overstatements of #4657's body; F6, the
  first red fast run; F7, the `guards-fix-2` plan's `timeout 1m` example and its checkboxes.
- The two budgets the merge-queue ejections of #4522 met on `main`: T1, `ccrc-install-tree`'s case that keeps a personal
  `~/.tmux.conf` aside (20 s); T2, `instrument-shell`'s "every route says where you are" (5 s).

## The engine job's values file (A to F, I, J, K, L)

The new cases are one describe in `server/test/ccrc-install-graphify.test.ts`, "the engine library, sourced (bundles-3)":
each sources `ccd/lib/ccrc-graphify-engine.sh` alone in `bash -c`, with a fixture `HOME`, a fixture `bin` first on `PATH`
and `_svc_have_user_manager` stubbed. Two of the library's code lines changed, net 0 (counted as `growthCheck.ts` counts;
review 5659's F4); the rest is comment.

- **A.** `_ge_job_env` returns 1 when a `printf` fails, and `_ge_start`'s values-file step removes the file on failure
  (`|| { rm -f -- "$envf"; return 1; }`). Red first, both against the code before: "_ge_job_env returns non-zero when a write
  fails" (`> /dev/full`; the old loop ended on `continue`, status 0) and "a values file that cannot be written leaves no file,
  no marker and starts no unit" (`_ge_job_env` stubbed to fail; red with "the values file was left").
- **B.** The comment says what `set -C` does: the `>` refuses a regular file at the path (one there after the removal above
  was made by someone else, and the start fails rather than write into it, its failure arm removing that file: review
  5659's F5), a missing file is created exclusively, so the
  umask's 0600 is its mode from creation, and a FIFO or a device standing there is not refused.
- **C.** Comment, no code: no one install step owns `~/.ccrc`'s mode (many create it with a plain `mkdir -p`), so setting it
  here would be a second writer of that fact. A file the write created is 0600, which keeps its bytes from other users.
  Named residual: under a umask that leaves `~/.ccrc` group- or world-writable, another user can plant a FIFO, or a symlink
  to one, between the `rm` and the write; noclobber does not refuse it, so the values go to that user's reader, and a FIFO
  with no reader hangs the install. The same exposure every file in that directory has. (Corrected by follow-up
  `bootstrap-4`, review 5659's F2.)
- **D.** `set +x` is the subshell's first command. Red first: "a trace (bash -x) of the start never shows a value" saw the
  planted value on stderr before the change; after it, the trace holds no value and the file still does.
- **E.** "a value that is not UTF-8 is written unchanged…" (`$'\xff'` in `https_proxy`, compared as bytes): the file holds the
  bytes as given. Residual, in the comment: systemd v249's `check_utf8ness_and_warn` (`src/basic/env-file.c`) refuses an
  EnvironmentFile value that is not valid UTF-8. The manager loads the file before it forks, so the start job fails,
  `systemd-run` exits non-zero, and `_ge_start` removes the marker and the values file and returns 1, on every install;
  such a box never builds the engine through the unit. The same check logs the value in the manager's journal, its valid
  bytes in clear. Read from systemd's source, not run against a real manager (tests never reach one). (Corrected by
  follow-up `bootstrap-4`, review 5659's F1 and F3: this bullet first said the file stays until the next start.)
- **F.** "the values file is 0600 and empty at the moment it is created…": a `grep` stub first on `PATH` (the one
  `_ge_job_env` runs inside the redirection) records the file's mode and size the first time it sees it. Mutant (reverted):
  write under the caller's umask 022, then `chmod 600`. The install-level case, which reads the mode when `systemd-run` does,
  stayed green; the new case went red (`expected '644 0' to be '600 0'`).
- **I.** The census row for `graphify-venv.env` names its own reader (systemd, once, when the unit starts), every writer and
  remover, and its absence ("no engine job is starting"), instead of the class default "its reader starts empty".
- **J.** The library's comment says 241, with 228 and 249 as above.
- **K.** "a failed marker write leaves no values file and no marker, and starts no unit" (`<marker>.tmp` made a directory).
  Green on the code; mutant (reverted): drop the `rm -f -- "$envf";` on that path, red ("the values file was left").
- **L.** "_ge_job_alive reads a pid marker's live build script as alive under a narrow COLUMNS" (a real process whose argv
  names `graphify-engine-build.sh` at a long path, `COLUMNS=10`). Mutant (reverted): `ps -o args=` without `-ww`, red
  (`expected 1 to be +0`).
- **H's pointer.** `_ge_start`'s header names D-9473's amendment as the reason it is not `_svc_run_supervised`.

`ccrc-install-graphify` ran 95 passed and 3 skipped (the three venv job cases, skipped where Python has no `ensurepip`, as
before); `settings-defaults-census` 8 of 8.

## The wave 6 notes (G, H, J)

- **G.** `bundles-2.md`'s Left over gains the rollback line: a build before wave 6 does not know `~/.ccrc/graphify-venv.env`,
  so one a start left stays, 0600, until a build with wave 6's code starts the engine again.
- **H.** D-9473's amendment in the wave 6 plan now records why `_ge_start` starts its own transient unit and does not call
  `_svc_run_supervised`: the job is one-shot (that function sets `Restart=always` and a start-limit burst on every unit), its
  nohup arm must inherit the caller's proxy and CA variables (that function's starts from `env -i`), its values need quoting
  (that function's envfile is read by systemd and by the shell, so it holds only plain `NAME=value`), and its start is read
  through the marker. The two share `_svc_have_user_manager` only.
- **J.** Both notes and the library say 241. From systemd's NEWS: a transient unit takes `EnvironmentFile=` from 228
  ("CHANGES WITH 228"), and "The files read from the EnvironmentFile= setting in unit files now parse backslashes inside
  quotes literally" from 241, which the byte-for-byte reading needs. The install's floor, Ubuntu 22.04, ships 249.

## Review 5633's wording points (F1 to F7)

Measured on 2026-12-10, at `0b22d3e051` (`main` at this run's start) against `4a35fe6f48` (`guards-fix-1`'s merge base), in
the hook's three modes (`class` / `deny` / `account`, `-` is nothing refused) and with the classifier; the sizing script is
`~/ccrc/ccd/ccrc-sizing`, `<prog>` the program:

| command | hook at `4a35fe6f48` | classifier there | hook now | classifier now |
|---|---|---|---|---|
| `source -p /opt/lib -- <the sizing script> apply` | - / - / - | forbidden | - / - / - | escalate |
| `. -p /opt/lib -- <the sizing script> apply` | - / - / - | forbidden | - / - / - | escalate |
| `set -- apply; source <the sizing script>` | - / - / - | escalate | - / - / - | escalate |
| five nested `{` groups around `<prog> setup` | account / account / account | forbidden | - / - / - | escalate |
| five nested `(` groups around `<prog> setup` | account / account / account | forbidden | account / account / account | forbidden |
| four nested `{` groups (control) | account / account / account | forbidden | account / account / account | forbidden |
| `source -- <the sizing script> apply` (control) | - / - / - | forbidden | verb / verb / - | forbidden |
| `sudo >/dev/null <prog> sizing apply` | - / - / - | forbidden | - / - / - | escalate |
| `sudo >/dev/null <the sizing script> apply` | - / - / - | forbidden | - / - / - | escalate |

- **F1.** The wrapper trade, alike in the classifier's twin comment and `guards-fix-1.md` (the session hook's copy is carried:
  see Left over): the setup sentence keeps
  the glued redirection and the program-name globs as open at the merge base too, and the positional-parameter class moves to
  the sizing sentence (a sizing class, open at both commits); the sizing sentence names `source -p PATH --` and its dot twin,
  refused by the merge base's classifier and open now, so they are part of the classifier-only sizing trade.
- **F2.** "Five groups" says five nested `{` groups, with five nested `(` groups refused at both commits (a `(` cuts the piece
  the rows read), in the trade and in the lead's bounds; "the merge base" names `4a35fe6f48`; "since a final review" says
  "since guards-fix-2's whole-branch review" (that review named the form; it had no review-run number); `guards-fix-1.md`'s
  "Closed in fix round 1" bullet gains the `--` clause.
- **F3.** The hook's added CPU a call on the kit-find case's 86 commands, one caller (a top-level session, main thread),
  median of 7 interleaved runs: 138.8 ms at `0b22d3e051` against 128.8 at `4a35fe6f48`, +10.0 ms (every round 8.1 to 12.7 ms
  apart), measured 2026-12-10 02:13 to 02:16 UTC, load 5 to 7 on 16 cores, CPU as the change of `cutime + cstime` over each
  86-call pass. So review 5633's 8 to 12 ms holds, and `guards-fix-2`'s +17.6 (2026-12-09) was one day's reading. Both notes
  now give the figures as dated measurements.
- **F4.** `guards-fix-2.md`'s M section names `dc53e22dcf`, the commit before its wording commit `4c01d824dc`; the two
  commits after `bef2862ce4` change comments only (measured: the diff's non-comment lines are none).
- **F5.** `guards-fix-2.md` gains "Corrections to the pull request's body": its list of open classes "each measured" named
  `source -p PATH --`, which was not measured then (measured now, in the table above), and it said the wrapper trade was
  refused "on every session" before #4529, which holds for the setup verb only (for the sizing verb only the classifier
  refused it). The body's +17.6 ms is pointed at F3. The review report is gone, so these two are this run's reading of
  "two overstatements", from the body against the note's own table.
- **F6.** `guards-fix-2.md` says its first fast run was red: `session-hook-prune-deny`'s "quotes: deny linearity" CPU ratio,
  4.53 against 4.29 in the shard, green alone.
- **F7.** The `guards-fix-2` plan's non-numeric duration example reads `timeout inf` (and `1e3`, `$T`), since `1m` is read and
  refused; its checkboxes are ticked, each where its task note records the step done.

## The two budgets (T1, T2)

- **T2.** "every route says where you are" takes its own 20 s. CI's pwa shard 1/3, 2026-12-10: 3692 ms and 4975 ms green in two
  merge-queue runs (48446956484, 48447321547), and killed at vitest's 5 s default in #4668's fast run (48447578577, 5147 ms);
  it also left #4522 from the queue on 2026-12-09 (call 4700). 20 s is four times the slowest green reading and lies above one
  `settled()` wait's own 15 s. Green locally through the slice.
- **T1.** In #4522's queue ejection (ci run 48407731518, server 4/12, 2026-12-09) the case was killed at the 20 s default
  at 20,192 ms, while the file's other single-install cases ran 10 to 13 s in that shard. It now opens through
  `itInstalls(1, it, PERSONAL_TMUX_CONF_MS)`: the install count is asserted, and its bound is 45 s
  (`ccrc-installFixture.ts`), at least twice that reading, the family's convention (the 20,192 ms is the case's whole run
  time in that shard, not a lower bound: review 5659's F10). `itInstalls(1)` alone would give
  30 s, 1.5 times it. The wrapper pin in `ccrc-install-tree.test.ts` lists the case with its minimum, so a return to a bare
  `it` or a dropped minimum reds, and a size pin holds the constant at twice 20,192 ms or more. On the test box the case ran
  12.6 s. The file was free only after #4668 merged, so `origin/main` was merged in first (the coordinator's mail 59110).

## Review, growth and guards

- **Review.** The engine items were built by one implementer subagent on Sonnet, its diff read here before it was kept; the
  hook and classifier answers and the hook's cost were measured by a second subagent, on scratch copies, editing nothing.
- **Growth.** `ccd/lib/ccrc-graphify-engine.sh` changes two code lines against `origin/main`, net 0 (the rest is comment;
  review 5659's F4), so
  D-9473's waiver (on `main`, so it waives nothing in this diff) is not needed; no other listed file gains a code line.
- **Guards.** From `server/`, after `git fetch origin main`: `deviation-refs`, `anchors`, `citations`, `growth-check` (with
  `GROWTH_CHECK=1`) and `typecheck-tests` green (the last locally, because the test box has no `pwa` dependencies);
  `approvalguard` and `settings-defaults-census` green (1171 tests); `ccrc-install-graphify` 95 passed and 3 skipped;
  `instrument-shell`'s case green.
- **Slips, reported by the subagent:** one `sed -i` on the engine library to apply the L mutant (reverted with `git checkout`
  of that file, its backup file removed), against the file-tools rule; and its census commit swept up this run's
  uncommitted doc edits, which were split back into their own commits before anything was pushed.
- **Deviations.** None found; D-9530 is unused.

## Left over

- **Carried: the session hook's twin of F1 and F2** (the coordinator's ruling, call 4737). `ccd/session-hook.sh` was held by
  another programme's run for the whole of this one, so its comment block above `SIZERUN` (the residual list) still reads as
  before. The next run that holds the file mirrors, word for word, what commit `6b09ee7548` did to the classifier's twin
  comment (`git show 6b09ee7548 -- server/src/coord/approvalguard.ts`), in the hook's `#` comment form, comment lines only:
  - "since a final review, bash 5.3's" becomes "since guards-fix-2's whole-branch review, bash 5.3's";
  - "was refused on every session by the merge base's match-anywhere setup row and is now allowed" becomes "was refused on
    every session by the match-anywhere setup row of the merge base, `4a35fe6f48`, and is now allowed";
  - in the setup sentence, "and five groups were refused on every session by that row and are open now, while the glued
    redirection, the sourced script with positional parameters and the program-name globs were open there too; for the
    sizing verb the merge base's hook had no row at all, and its classifier's match-anywhere row refused the same forms it
    refused for setup (so the sizing trade is classifier-only)" becomes "and five nested `{` groups were refused on every
    session by that row and are open now (five nested `(` groups are refused at both commits: a `(` cuts the piece), while
    the glued redirection and the program-name globs were open there too. For the sizing verb the merge base's hook had no
    row at all, and its classifier's match-anywhere row refused the same forms it refused for setup and also bash 5.3's
    `source -p PATH -- <the sizing script> apply` and its dot twin, which are open now; the sourced sizing script with its
    verb in positional parameters was open there too (so the sizing trade is classifier-only; measured in bundles-3,
    2026-12-10)";
  - in the lead's bounds, "and five nested groups stay open" becomes "and five nested `{` groups stay open (five nested `(`
    groups are refused)".
  The hook's copy says "only the classifier's match-anywhere row" where the classifier's says "only this classifier's"; keep
  that difference.
- The census row of the engine's marker, `graphify-venv.building`, also takes the class default absence text ("its reader
  starts empty") where its comment says "absent: no build in flight". It was not in review 5596's list; left as it is.
- E stays a residual: a proxy or CA variable holding bytes that are not UTF-8 keeps the engine from building through the
  unit; the install says only that the engine build could not start, and the reason is in the manager's journal (review
  5659's F1).
