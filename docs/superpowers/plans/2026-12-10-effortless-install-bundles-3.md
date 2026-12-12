# Effortless install follow-up `bundles-3`: the last reviews' minor points, and two test budgets

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). The spec is the ledger's
carried bullet for `bundles-3` in [`docs/superpowers/programs/effortless-install.md`](../programs/effortless-install.md)
(review 5596 on #4522, call 4656; review 5633 on #4657, call 4708; the queue ejections of #4522, calls 4694 and 4700) and the
coordinator's brief for run 5649. The review reports are gone; the bullet and the brief are all of them. What was measured
and built is in the task note,
[`docs/superpowers/programs/effortless-install/bundles-3.md`](../programs/effortless-install/bundles-3.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this task by task. File text goes through the Edit and Write tools only.

**Goal:** the code map's engine job (`ccd/lib/ccrc-graphify-engine.sh`) fails closed on a write it cannot make and says what it
does (A to F, K, L), the census and the notes say what is true (G to J), the sizing guards' comments and notes carry review
5633's wording points (F1 to F7), and two near-limit test budgets are raised to what a loaded shard measures (T1, T2).

## Global constraints for every task

- The repository is public: no private names, hosts, lane names or home paths in code, fixtures, docs, commits or PRs.
- File text goes through the Edit and Write tools only (no `sed -i`, no script rewriting a tracked file).
- Every test runs through `ccrc test -- <command>` from its package, in fixture HOMEs only. Never bare `npx vitest`.
- `ccd/lib/ccrc-graphify-engine.sh` stays in the bash 3.2 subset (its header says so).
- A new guard ships with a test that goes red when the guard is removed, measured before and after. K and L are red first:
  the new case is red against today's code, or a mutant reds it, measured.
- The session hook's static copy (`APPROVAL_FORBIDDEN_JQ` in `ccd/session-hook.sh`) and the classifier
  (`server/src/coord/approvalguard.ts`) carry the same residual list: a wording change to one is made in both and in
  `guards-fix-1.md`.
- Never edit a file another run holds: `ccd/ccrc` and `server/test/ccrc-install-tree.test.ts` (run 5566, until #4668
  lands), `ccd/session-hook.sh` (run 5641). Take each when its claim frees.
- A merged note or plan this ticket edits (`bundles-2.md`, `guards-fix-1.md`, `guards-fix-2.md`, the w06 plan, the
  `guards-fix-2` plan) passes the ledger guard through a `Ledger-Edit:` trailer on the head commit.
- Write numbers only as measured; name the commit, the date and the mode they were measured at.

## Task 1: this plan and the task note's first lines

**Files:** create this plan and `docs/superpowers/programs/effortless-install/bundles-3.md`.

- [x] The task note opens with what this ticket fixes (A to L, F1 to F7, T1 and T2, from the ledger bullet); commit both.

## Task 2: the engine job's values file (A to F, K, L, I)

**Files:** `ccd/lib/ccrc-graphify-engine.sh`, `server/test/ccrc-install-graphify.test.ts`,
`server/test/settings-defaults-census.test.ts`.

- [x] **A, red first.** `_ge_job_env` returns non-zero when a `printf` fails (a write to `/dev/full`); a case sources the
  library and asserts the status, red against today's loop (which ends on `continue`, status 0). `_ge_start`'s values-file step
  removes the file when it fails: a case with `_ge_job_env` stubbed to fail asserts rc 1, no values file, no marker and no
  `systemd-run` call, red against today's `|| return 1`.
- [x] **B.** The noclobber comment says what bash does: the redirection refuses a regular file standing at the path (the line
  above removed one, so a file there now was made by someone else) and creates a new one exclusively, so the umask's 0600
  applies; it does not refuse a FIFO or a device.
- [x] **C.** The comment says why `_ge_start` does not set `~/.ccrc`'s mode (who owns it, what the file's own 0600 keeps), or the
  code sets it: decided by what owns the directory's mode today.
- [x] **D.** Tracing is suspended around the write (`set +x` inside the subshell), so `bash -x` of an install never prints a
  value; a case runs the start under `bash -x` with a proxy value and asserts the value is not on stderr, red without the
  `set +x`.
- [x] **E.** A case measures a non-UTF-8 value: `_ge_job_env` writes its bytes unchanged. The residual is stated in the comment
  and the note: systemd refuses an EnvironmentFile line whose value is not UTF-8 (`check_utf8ness_and_warn` in
  `src/basic/env-file.c`, v249), so the start job fails and `systemd-run` exits non-zero, and `_ge_start` removes the marker
  and the values file and returns 1 on every install (corrected by follow-up `bootstrap-4`, review 5659's F1: this line first
  said the file stays until the next start removes it).
- [x] **F.** The 0600 case asserts the mode at the moment the file is created, before any value is written (a `grep` stub on
  `PATH` that `_ge_job_env`'s `compgen -e | grep` runs inside the redirection, recording the file's mode and size the first
  time it sees it), not only when `systemd-run` reads it.
- [x] **K, red first or by a mutant.** A case where the marker cannot be written (`<marker>.tmp` is a directory): rc 1, no
  values file, no marker, no `systemd-run` call; a mutant that drops the `rm -f -- "$envf"` on that path reds it.
- [x] **L, red first or by a mutant.** A case with `COLUMNS=10` exported and a live process whose argv names
  `graphify-engine-build.sh` at a long path: `_ge_job_alive` reads it alive; a mutant that drops `-ww` reds it.
- [x] **I.** The census row for `graphify-venv.env` says what absence means (no job is starting; a started job removed it) and
  every writer and remover, not the default "its reader starts empty".
- [x] **J (code).** The comment's "systemd 239 and later" reads 241, with why (backslashes inside quotes are literal from 241;
  a transient unit takes `EnvironmentFile=` from 228).
- [x] The library's growth stays under the limit for this diff (its D-9473 waiver is on `main`, so it waives nothing here).
- [x] Commit.

## Task 3: the wave 6 notes (G, H, J)

**Files:** `docs/superpowers/programs/effortless-install/bundles-2.md`,
`docs/superpowers/plans/2026-12-05-effortless-install-w06-bundle-picker.md`.

- [x] **G.** `bundles-2.md`'s Left over gains a line: a rollback below wave 6's fix round 2 leaves `~/.ccrc/graphify-venv.env`
  where a start left it (its remover is the later build's code).
- [x] **H.** D-9473's amendment says why `_ge_start` does not call `_svc_run_supervised` (CLAUDE.md's "legitimately
  different" rule): a one-shot job with no restart policy, an environment inherited by the nohup arm rather than `env -i`, and a
  values file whose lines need quoting, which that function's two-parser file cannot carry.
- [x] **J.** "systemd 239" reads 241 in both notes, with the same reason as the code.
- [x] Commit, with the `Ledger-Edit:` trailer on the head commit at the end.

## Task 4: T2 then T1, the two budgets

**Files:** `pwa/test/instrument-shell.test.tsx`, then `server/test/ccrc-install-tree.test.ts` (once run 5566 releases it).

- [x] **T2.** Read the pwa shard 1/3 job log of ci.yml run 48447578577 (#4668's fast run) for the case's time, and the queue
  ejection's (call 4700); raise "every route says where you are" to a budget above the loaded measurement, with the
  measurement in the commit.
- [x] **T1.** The case that keeps a personal `~/.tmux.conf` aside: read the queue ejection's log (call 4694) for its time and
  raise its 20 s budget the same way, through the file's own budget formula if it has one. Done after #4668 merged and its
  claim freed, with `origin/main` merged in first (the coordinator's mail 59110).
- [x] Commit each.

## Task 5: review 5633's wording points (F1 to F7)

**Files:** `ccd/session-hook.sh` (the comment block above `SIZERUN`, once run 5641 releases it),
`server/src/coord/approvalguard.ts` (its twin comment), `docs/superpowers/programs/effortless-install/guards-fix-1.md`,
`docs/superpowers/programs/effortless-install/guards-fix-2.md`, `docs/superpowers/plans/2026-12-09-effortless-install-guards-fix-2.md`.

- [x] Measure first, at this branch and at `4a35fe6f48` (`guards-fix-1`'s merge base), in the hook's three modes and with
  the classifier: `source -p PATH -- <the sizing script> apply`, the sourced sizing script with its verb in positional
  parameters, and five nested `{` groups against five nested `(` groups around the setup verb.
- The session hook's copy of F1 and F2 is carried, not done here: its file was held by another run for this whole run (the
  coordinator's ruling, call 4737); the task note's Left over gives the exact text it must mirror.
- [x] **F1.** The wrapper trade names the `source -p PATH --` form before the sizing script (what the merge base did with it),
  and the positional-parameter class moves out of the setup sentence into the sizing one; in the classifier and
  `guards-fix-1.md` here, the hook carried (follow-up `bootstrap-4` mirrored it; review 5659's F7).
- [x] **F2.** "Five groups" says `{` (with what five `(` groups answer); "the merge base" names `4a35fe6f48`; "since a final
  review" names `guards-fix-2`'s whole-branch review; `guards-fix-1.md`'s "Closed in fix round 1" bullet gains the `--` clause.
  Done in the classifier and the notes; the hook's copy was carried and follow-up `bootstrap-4` mirrored it (review 5659's F7).
- [x] **F3.** Re-measure the hook's per-call CPU cost on the kit-find case's commands, this branch against `4a35fe6f48`
  (median of 7 interleaved runs, one caller), and word the 17.6 ms as a dated measurement beside review 5633's 8 to 12 ms and
  this one, in `guards-fix-1.md` and `guards-fix-2.md`.
- [x] **F4.** `guards-fix-2.md`'s M section names the commit it measured at.
- [x] **F5.** `guards-fix-2.md` corrects the two overstatements of #4657's body (the PR is merged and not edited).
- [x] **F6.** `guards-fix-2.md` mentions its first red fast run.
- [x] **F7.** The `guards-fix-2` plan's `timeout 1m` example is fixed, and its checkboxes are ticked where the work was done.
- [x] Commit, with the `Ledger-Edit:` trailer on the head commit at the end.

## Task 6: the task note, the guards, one push

- [x] Complete the task note (what was measured, the mutants, the growth delta, what is left over).
- [x] `git fetch origin main`; from `server/`: `ccrc test -- env GROWTH_CHECK=1 ./node_modules/.bin/vitest run --maxWorkers=2
  test/deviation-refs.test.ts test/anchors.test.ts test/citations.test.ts test/growth-check.test.ts
  test/typecheck-tests.test.ts`; `node .github/ci/ledger-guard.mjs`; and every suite the items reach
  (`ccrc-install-graphify`, `settings-defaults-census`, `approvalguard`, the session-hook deny family, `instrument-shell`,
  `ccrc-install-tree`).
- [ ] One push, a draft PR, the fast run on that head, the wave-done with that run's suite word (after the push, so not
  ticked in the pushed plan).

## Deviations found

D-9530 is issued to this run if a real deviation is found; it is defined in the task note and in the w06 plan's Deviations
found. H is an amendment of D-9473, not a new number.
