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
