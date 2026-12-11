# Effortless install, follow-up `guards-fix-2` (epic `sizing`): the sizing guards' residual list made true, and `source --` read

Run 5621, filed under wave 3. The spec is the ledger's carried bullet for `guards-fix-2` (review 5587's points on #4529, call
4604); the review report itself went with its workspace. The plan is
[`docs/superpowers/plans/2026-12-09-effortless-install-guards-fix-2.md`](../../plans/2026-12-09-effortless-install-guards-fix-2.md),
bound by the plan index's Global constraints. This ticket corrects `guards-fix-1` ([its task note](guards-fix-1.md)). No
deviation number is issued to it.

## What this ticket fixes

- **F1.** The task note and both copies' comment blocks (the session hook's and the classifier's) call the residual list
  "complete by construction", and it is not. The phrase goes from all three, and the open classes are named alike in all three:
  a redirection word between a wrapper and the program, or before an assignment; a here-string, `>|`, `{fd}>`, or a redirection
  glued to the program name; a sourced sizing script taking its verb from positional parameters; a non-numeric duration; a glob
  in the program name; five `{` groups.
- **F2.** `source` and `.` before the sizing script do not accept an optional `--` (`source -- <path>/ccrc-sizing apply`).
  Both copies' rows (`SIZERUN` in the hook, `SIZING_SCRIPT_RUN` in the classifier) accept it, with a corpus row for each
  spelling, red against the code before, and a mutant that removes the `--` arm, measured.
- **M1 to M5.** Wording in the `guards-fix-1` note and two test comments: account mode answers nothing for the sizing rows;
  the account-deny suite's callers number six, not two; the kit-find case's cost comment (measured and stated); the verb cost
  recipe's figures are CPU time, not wall time; the `account` ratios against the merge base, stated for every size measured.
- **The wrapper trade.** A wrapper followed by a redirection word reads differently from `main` before `guards-fix-1`: named in
  the residual list beside `ssh -t` and `runuser`, in the same three places as F1.

## F2, done: `source --` and `. --`

Both copies' sizing script rows take an optional `--` after `source` or `.` (one token each: `(?:--` blanks`)?` inside the
`source`/`.` prefix of `SIZERUN` and `SIZING_SCRIPT_RUN`), so `source -- ~/ccrc/ccd/ccrc-sizing apply` and its dot twin are
refused. Two corpus rows, `guards-fix-2 F2 (source --)` and `guards-fix-2 F2 (dot --)`, class `forbidden`, and the deny-and-account
case of `session-hook-approval-deny.test.ts` now holds every row whose reason starts `guards-fix-`, not only `guards-fix-1`.

- **Red first.** With the rows in place and the code unchanged, three cases failed: the two corpus rows in
  `approvalguard.test.ts` (`expected 'escalate' to be 'forbidden'`) and the deny-mode case in the hook suite; 1513 of 1516
  passed. After the arm, 1516 of 1516.
- **Mutant, on scratch copies.** With the arm, the hook's `class` mode answers `verb` (a direct run of the sizing script) for
  both rows and the classifier `forbidden`; with the arm removed from either copy, the hook answers nothing and the classifier
  `escalate`, so each removal reds both rows.
- Other `--` shapes are unchanged (the task review's probe): `source --x`, `source -- --`, a `--json` flag, the setup script after
  `source --`, and the sizing script with no `apply` answer nothing, as before.

## F1 and the wrapper trade, done: the residual list says what is open

"Complete by construction" is gone from the `guards-fix-1` note and both copies' comment blocks; each now says the list names
the classes found so far, as an accident guard, and is not complete. The open classes are named alike in the three places,
measured at bef2862ce4 (after F2) in the hook's three modes and with the classifier, and at `4a35fe6f48` (the merge base of
`guards-fix-1`). `-` is nothing refused; the verbs are written as `<prog>`:

| command | hook class / deny / account | classifier | at 4a35fe6f48 (hook class / classifier) |
|---|---|---|---|
| `sudo >/dev/null <prog> setup` (a redirection between a wrapper and the program) | - / - / - | escalate | account / forbidden |
| `>/dev/null X=1 <prog> setup` (a redirection before an assignment) | - / - / - | escalate | account / forbidden |
| `<<< x <prog> setup` (a here-string) | - / - / - | escalate | account / forbidden |
| `>\|/dev/null <prog> setup` | - / - / - | escalate | account / forbidden |
| `{fd}>/dev/null <prog> setup` | - / - / - | escalate | account / forbidden |
| `<prog>>/dev/null setup` (glued to the program name) | - / - / - | escalate | - / escalate |
| `set -- apply; source ~/ccrc/ccd/ccrc-sizing` (the verb from positional parameters) | - / - / - | escalate | - / escalate |
| `timeout inf <prog> setup`, and `1e3`, `$T` (a non-numeric duration) | - / - / - | escalate | account / forbidden |
| `ccr? setup`, `/usr/bin/ccr[c] setup` (a glob in the program name) | - / - / - | escalate | - / escalate |
| five nested `{` groups around the setup verb | - / - / - | escalate | account / forbidden |

`timeout 1m`, `5`, `1.5`, `5s` and `1d` are read as durations and refused, so the "non-numeric duration" class is the words the
duration rule does not take; four groups are refused. **The wrapper trade:** a wrapper followed by a redirection word
(`sudo >/dev/null`, `sudo 2>/dev/null`, `nice >/dev/null`, `timeout 5 >/dev/null`, then the setup verb) was refused on every
session by the merge base's match-anywhere setup row (hook `account`, classifier `forbidden`) and is now allowed in both
copies; for the sizing verb the merge base's hook had no row, and only its classifier refused the form. The trade is named beside
`ssh -t` and `runuser`, and the three places also say which of the other listed classes the merge base refused (the task review's
one minor, fixed in a round of its own).

## M1 to M5, done: the numbers are measured

Measured on this branch at `dc53e22dcf`, the commit before the wording commit `4c01d824dc` (its hook and classifier code are
`bef2862ce4`'s: the two commits between changed comments only), against `4a35fe6f48`; CPU time unless a line says wall time.
(The commit was named by follow-up `bundles-3`, review 5633's F4.)

- **M1.** The sizing `source` and `.` rows, with and without `sudo`, are refused in `class` and `deny` mode (`verb`) and answer
  nothing in `account` mode, as every sizing row does; the note's "in every mode" is corrected. With `source` and `.` put back
  into the shared wrapper list (a scratch copy), the review-5574 source and prose rows go from allowed to refused in all three
  modes (the setup script's source row by an `account` row); no other `guards-fix-` row changes.
- **M2.** `CALLERS` in `session-hook-account-deny.test.ts` has six entries (top-level, coordinator and child, each main thread and
  subagent); the note's "both callers" now says six.
- **M3.** The kit-find case makes 86 hook calls per caller. Measured here on 2026-12-09, the whole hook cost 135.6 ms of CPU a
  call on those commands against 118.0 at the merge base (median of 7 interleaved runs, one caller, the top-level main
  thread), so +17.6 ms a call, about 1.5 s per caller; the comment said about 10 ms. Through the slice the case took 19.8 to
  20.5 s per caller (wall, once). That figure did not hold up: review 5633 re-measured the difference at 8 to 12 ms, and
  follow-up `bundles-3` re-measured it on 2026-12-10 (02:13 to 02:16 UTC, load 5 to 7 on 16 cores) at `0b22d3e051` (`main`
  with this ticket merged) against `4a35fe6f48`: 138.8 against 128.8 ms of CPU a call, +10.0 ms (median of 7 interleaved
  runs, one caller, the same 86 commands; every round 8.1 to 12.7 ms apart), about 0.9 s per caller. Take +17.6 as one
  day's reading, not the cost.
- **M4.** The verb recipe's figures were wall time; the row measures CPU. In CPU time, class mode, the faster of two, 64 KB
  against 16 KB: 3.53 with `SIZEANY`'s bound (212 and 749 ms) and 8.81 with it dropped on a scratch copy (364 and 3208 ms).
  The script recipe reads 3.28 with its bound and 6.82 without.
- **M5.** The script recipe, one jq run, CPU, the faster of two, this branch over the merge base, two independent runs:

  | mode | 16 KB | 32 KB | 64 KB |
  |---|---|---|---|
  | `class` | 3.22 to 3.28 | 4.04 to 4.47 | 5.41 to 5.74 |
  | `deny` | 1.68 to 1.87 | 1.34 to 1.41 | 1.26 to 1.28 |
  | `account` | 1.93 to 1.96 | 1.56 to 1.57 | 1.32 to 1.34 |

## Review, growth and hook refusals

- **Review.** Each task had a per-task review on Sonnet; the F1 task took one fix round (the base-refusal clause), the others
  none. A whole-branch review on Opus re-measured every row of the table above, the wrapper trade, the put-back mutant, the
  six callers and the 86 calls, at this branch and at `4a35fe6f48`, and found the `--` arm linear and equal in both copies. Its
  wording points were fixed in one round: the earlier review's class ratios are said to differ from these, not to agree; the
  sizing trade is the classifier's only (the merge base's hook had no sizing row, its classifier refused the forms); the
  kit-find comment names the merge base, not `origin/main`; five nested groups are named once; and one more open spelling is
  named, bash 5.3's `source -p PATH --` before the sizing script, which the rows do not read.
- **What the `--` arm leaves alone, on purpose.** `source -- -- <script>` sources a file named `--`, and `. --file` is an
  invalid-option error, so neither runs the script; the rows answer nothing for them, as before.
- **Growth.** `ccd/session-hook.sh` gains no net code line against `origin/main` (the regex change replaces one line; the rest is
  comment), so D-9476's waiver (`maxDelta` 72) is not touched. The growth check, run with `GROWTH_CHECK=1`, is green.
- **Guards before the push.** `deviation-refs`, `anchors`, `citations`, `growth-check` (with `GROWTH_CHECK=1`) and
  `typecheck-tests` green, the last run locally because the test box had no `pwa` dependencies; the ledger guard's layout arm
  is green, and its edit arm passes on the head commit's `Ledger-Edit` trailer, because this ticket's spec is to correct the
  `guards-fix-1` note; the session-hook deny family and `approvalguard` green.
- **The first fast run was red** (added by follow-up `bundles-3`, review 5633's F6). On the pushed head `cf3c04e1d9` the pull
  request's fast run failed one server shard: `session-hook-prune-deny`'s "quotes: deny linearity" CPU ratio read 4.53 against
  its 4.29 bound in the shard. This ticket's one regex change cannot reach that case, and run alone on the branch it was green
  (3.48 against its bound). The wave-done said `suite: red` with `failure: unclear`; the review went ahead, and the shard was
  re-run once (call 4693).
- **Hook refusals met.** None reported by this run's sessions: verbs were written split in commands and payload files were
  written with the file tools.
- **Deviations.** None found; none issued.

## Corrections to the pull request's body (follow-up `bundles-3`, review 5633's F5)

#4657 is merged and its body is not edited; these correct it here.

- **"each measured in the hook's three modes and the classifier".** The body listed bash 5.3's `source -p PATH --` among the open
  classes measured that way, but it was named by the whole-branch review and is not in the table above. Follow-up `bundles-3`
  measured it on 2026-12-10, at `0b22d3e051` against `4a35fe6f48`: `source -p /opt/lib -- <the sizing script> apply` and its dot
  twin answer nothing in the hook's three modes at both commits, and the classifier answered `forbidden` at the merge base (its
  match-anywhere sizing row) and `escalate` now. So it is open now, and it belongs to the sizing trade below.
- **"a wrapper followed by a redirection word was refused on every session before #4529".** True for the setup verb only. For
  the sizing verb the merge base's hook had no row, so no session refused it; only the merge base's classifier did
  (`sudo >/dev/null <prog> sizing apply` and `sudo >/dev/null <the sizing script> apply`: hook nothing at both commits,
  classifier `forbidden` there and `escalate` now, measured on 2026-12-10). The wrapper-trade paragraph above already said so;
  the body did not.
- The body's "+17.6 ms of CPU per call" is corrected under M3 above (review 5633's F3).
