# Effortless install follow-up `guards-fix-2`: the sizing guards' residual list made true, and `source --` read

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). The spec is the ledger's
carried bullet for `guards-fix-2` in [`docs/superpowers/programs/effortless-install.md`](../programs/effortless-install.md)
(review 5587's points on #4529, call 4604) and the coordinator's brief for run 5621. What was measured and built is in the
task note, [`docs/superpowers/programs/effortless-install/guards-fix-2.md`](../programs/effortless-install/guards-fix-2.md).
This ticket corrects `guards-fix-1` ([its plan](2026-12-08-effortless-install-guards-fix-1.md),
[its task note](../programs/effortless-install/guards-fix-1.md)).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this task by task. File text goes through the Edit and Write tools only.

**Goal:** the residual list of the setup and sizing rows says what is true, alike in the task note, the session hook's comment
block and the classifier's twin comment (F1, the wrapper trade); `source --` and `. --` before the sizing script are refused in
both copies (F2); five wordings in the note and two test comments state measured numbers (M1 to M5).

The checkboxes below were ticked by follow-up `bundles-3` (review 5633's F7), each where the task note records the step done;
the run had left them unticked.

## Global constraints for every task

- The repository is public: no private names, hosts, lane names or home paths in code, fixtures, docs, commits or PRs.
- File text goes through the Edit and Write tools only (no `sed -i`, no script rewriting a tracked file).
- Every test runs through `ccrc test -- <command>` from `server/`, in fixture HOMEs only, e.g.
  `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 test/approvalguard.test.ts`. Never bare `npx vitest`.
- The session hook's static copy (`APPROVAL_FORBIDDEN_JQ` in `ccd/session-hook.sh`) and the classifier
  (`server/src/coord/approvalguard.ts`) are held equal by the parity test over `server/test/fixtures/approvals/guard-corpus.json`.
  A change to one row is made in both.
- The session hook runs on the worker's own Bash calls: a command, commit message or heredoc that spells an operator-only verb
  in full can be refused. Word around it (search for `sizing` alone); never edit the installed hook or the session settings.
- A new guard ships with a test that goes red when the guard is removed, measured before and after.
- The guard is an accident guard: a form left open costs a form that stays approvable, never a wrongly refused one. Prose says
  so; it does not claim completeness.
- Write numbers only as measured on this branch; name the commit and the mode they were measured at.

## Task 1: the plan and the task note's first lines

**Files:** create this plan and `docs/superpowers/programs/effortless-install/guards-fix-2.md`.

- [x] The task note opens with what this ticket fixes (the items F1, F2, M1 to M5 and the wrapper trade, from the ledger
  bullet), and commit both files.

## Task 2: F2, `source --` and `. --` before the sizing script

**Files:** `server/test/fixtures/approvals/guard-corpus.json`, `ccd/session-hook.sh` (`def SIZERUN`),
`server/src/coord/approvalguard.ts` (`SIZING_SCRIPT_RUN`), `server/test/session-hook-approval-deny.test.ts` (the
`guards-fix-1` rows' filter).

Bash's `source` and `.` accept an optional `--` before the file (`source -- <path>/ccrc-sizing apply`); today both copies'
sizing script rows take `(source|.)` then blanks then the path, so the `--` form answers nothing.

- [x] **Red first.** Add two corpus rows right after the existing `. ~/ccrc/ccd/ccrc-sizing apply` row, same `ctx`, class
  `forbidden`:
  - `source -- ~/ccrc/ccd/ccrc-sizing apply`, why `guards-fix-2 F2 (source --): source with an end-of-options marker before the sizing script with apply is a real run`;
  - `. -- ~/ccrc/ccd/ccrc-sizing apply`, why `guards-fix-2 F2 (dot --): a dot with an end-of-options marker before the sizing script with apply is a real run`.
- [x] Widen the `guards-fix-1` rows' filter in `session-hook-approval-deny.test.ts` (`r.why.startsWith('guards-fix-1')`, in
  the describe `guards-fix-1: the setup and sizing rows in deny and account modes`) to `startsWith('guards-fix-')`, so the new
  rows are held in deny and account mode too, and say so in that describe's comment.
- [x] Run `test/approvalguard.test.ts` and `test/session-hook-approval-deny.test.ts`; record which cases go red and their
  messages (expected: the corpus case in the classifier suite, the parity and deny-mode cases in the hook suite).
- [x] The `--` arm, one token in each copy:
  - hook: `"(?:(?:source|\\.)" + SP + "+)?"` becomes `"(?:(?:source|\\.)" + SP + "+(?:--" + SP + "+)?)?"`;
  - classifier: `(?:(?:source|\.)\s+)?` becomes `(?:(?:source|\.)\s+(?:--\s+)?)?`.
- [x] Both suites green.
- [x] **Mutant, measured.** On scratch copies (never the tree), or with `mutation-run.py` from the coordinator skill's
  references: remove the `--` arm from the hook copy and run the hook's class mode over the two rows; remove it from the
  classifier copy and run `approvalClass` over them. Each removal turns both rows red (the hook answers nothing, the
  classifier answers `escalate`). Record the before and after answers.
- [x] The closed-list sentence in both copies' comments (`source` and `.` of the sizing script) adds "with or without `--`".
- [x] Commit.

## Task 3: F1 and the wrapper trade, the residual list made true in three places

**Files:** `ccd/session-hook.sh` (the comment block above the setup and sizing rows, its `Residuals` sentence),
`server/src/coord/approvalguard.ts` (the twin comment, its `Residuals` sentence),
`docs/superpowers/programs/effortless-install/guards-fix-1.md` (the residual list, its "lead's own bounds" bullet).

- [x] Measure, at this branch's tip after Task 2, one concrete command per open class in the hook's `class`, `deny` and
  `account` modes and with `approvalClass`, and record the answers in the task note (verbs written split in prose):
  - a redirection word between a wrapper and the program (`sudo >/dev/null <prog> setup`), and before an assignment
    (`>/dev/null X=1 <prog> setup`);
  - a here-string, `>|`, `{fd}>` (`{fd}>/dev/null <prog> setup`), and a redirection glued to the program name
    (`<prog>>/dev/null setup`);
  - a sourced sizing script taking its verb from positional parameters (`set -- apply; source ~/ccrc/ccd/ccrc-sizing`);
  - a non-numeric duration (`timeout inf <prog> setup`, `timeout 1e3 …`, `timeout $T …`; this example read `timeout 1m` until
    follow-up `bundles-3`, but `1m` is read as a duration and refused, as the task note measured);
  - a glob in the program name (`ccr? setup`, `/usr/bin/ccr[c] setup`);
  - five `{` groups (`{ { { { { <prog> setup; }; }; }; }; }`).
  Adjust each example until it is one the copies leave open, or record that the class is in fact refused and leave it out.
- [x] Measure the wrapper trade: `sudo >/dev/null <prog> setup` (and one more wrapper with a redirection) on the hook and
  classifier at `4a35fe6f48` (`guards-fix-1`'s merge base, read with `git show 4a35fe6f48:<path>` into scratch) against this
  branch: what each answered there and here.
- [x] In all three places: drop "so this list is complete by construction" (and "the residual list is completed by class" in
  the note's round-1 F2 bullet), say the list names the classes found so far and is not complete, and name the open classes
  above alike, with the lead's bounds kept. Name the wrapper trade beside `ssh -t` and `runuser`: a wrapper followed by a
  redirection word was refused on every session by the merge base's match-anywhere setup row and is now allowed. Leave the
  "complete by construction" in `ccd/ccd` alone (it is about something else).
- [x] The parity, deny and linear suites stay green (comments only); commit.

## Task 4: M1 to M5, wording with measured numbers

**Files:** `docs/superpowers/programs/effortless-install/guards-fix-1.md`, `server/test/session-hook-account-deny.test.ts`
(the kit-find case's comment), `server/test/session-hook-atcmd-linear.test.ts` (the verb recipe's comment).

- [x] **M1.** Account mode answers nothing for the sizing rows (they are category `verb`; the deny-and-account test pins it).
  Find every sentence in the note that says a sizing form is refused "in every mode" or in account mode (the round-2 F2
  bullet among them) and correct it, measured: run the sizing rows through account mode.
- [x] **M2.** `session-hook-account-deny.test.ts` runs six callers (`CALLERS`), not two: correct the note's "both callers".
- [x] **M3.** The kit-find case's comment says the added setup and sizing rows cost about 10 ms a call. Measure the hook's
  per-call cost on that case's commands at `4a35fe6f48` against this branch (median of several, CPU time, one caller), and
  state the measured figure and the case's measured duration in the comment and in the note's two kit-find sentences.
- [x] **M4.** The verb recipe's comment in `session-hook-atcmd-linear.test.ts` says "wall time"; the row measures CPU time
  (`childCpu`). Re-measure in CPU time (the faster of two, class mode, 64 KB against 16 KB) with the bound and with `SIZEANY`'s
  bound dropped on a scratch copy, and state those in the comment and the note's round-2 M1 bullet.
- [x] **M5.** The note's Cost bullet gives the `account` ratios against the merge base for two sizes under a sentence that
  names three. Measure `class`, `deny` and `account` at 16, 32 and 64 KB on the round-1 script recipe (CPU time, the faster
  of two), this branch against `4a35fe6f48`, and state all three sizes for each mode.
- [x] Commit.

## Task 5: the task note, the guards, one push

- [x] Complete the task note (what was measured, the mutants, the growth delta, hook refusals met).
- [x] `git fetch origin main`; from `server/`, with `GROWTH_CHECK=1`: `deviation-refs`, `anchors`, `citations`,
  `growth-check`, `typecheck-tests`, and `node .github/ci/ledger-guard.mjs`; plus `session-hook-approval-deny`,
  `approvalguard`, `session-hook-account-deny`, `session-hook-atcmd-linear` and every other `session-hook*` suite the change
  reaches. If `ccd/session-hook.sh` outgrows D-9476's waiver, raise its `maxDelta` to the measured delta (coordinator's
  ruling) and say so.
- [x] One push, a draft PR, the fast run on that head, the wave-done.

## Deviations found

None issued. A real deviation found is written `D-TBD-<slug>` in the task note and reported in the wave-done.
