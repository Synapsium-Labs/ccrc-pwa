# Effortless install follow-up `guards-fix-1`: the session hook and the guard corpus catch up with the setup and sizing verbs

Bound by the [index's global constraints](2026-12-05-effortless-install.md#global-constraints). The findings, the measurement
and what was built are in the task note,
[`docs/superpowers/programs/effortless-install/guards-fix-1.md`](../programs/effortless-install/guards-fix-1.md); this file
exists to define the run's one deviation, which the growth check reads from a plan.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this task by task. File text goes through the Edit and Write tools only.

**Goal:** the session hook's static forbidden set and the guard corpus hold the classifier's setup and sizing rows (F1); the
quoted forms are refused in both copies (M-a); prose that only names a verb is allowed, by reading the verb at the command
position (M-b); and the setup suite's pty driver drains its output after the exit (call 3889).

**Spec:** review 5206's findings on wave 3, re-found on `origin/main`; the coordinator's brief for run 5327.

## Files

- Modify: `ccd/session-hook.sh`, `server/src/coord/approvalguard.ts`, `server/test/fixtures/approvals/guard-corpus.json`,
  `server/test/session-hook-approval-deny.test.ts`, `server/test/approvalguard.test.ts`,
  `server/test/session-hook-account-deny.test.ts`, `server/test/ccrc-setup.test.ts`, `server/test/mail-routes.test.ts`.
- Create: `server/test/ptyRun.ts`, `server/test/pty-run-drain.test.ts`, `server/test/session-hook-atcmd-linear.test.ts`,
  `server/test/growth-waivers/D-9476-ccd-session-hook-sh.json`, the task note.

## Steps

- [x] The findings and the F1 measurement into the task note.
- [x] F1, M-a and M-b in both copies, red first, with corpus rows refused and allowed.
- [x] The runPty drain, red first on a fake terminal.
- [x] The final review's fix rounds: linear jq pieces with cost rows, the fed-shell reading, the quote-aware pipe scan.
- [x] Task note, guards, one push, the fast run, the wave-done.
- [x] Review 5564 fix round 1: cut rows, one-token wrapper and lead carries, bounded sizing rows, refusal text, rows per arm, documentation.
- [x] Review 5574 fix round 2: the lead's bounds named, source and dot in the sizing script rows only, a verb cost recipe, the file hint pinned, the cost figures.

## Deviations found

- **D-9476** (`session-hook-growth`) — the hook's twins of the classifier's setup and sizing rows, the command-position
  reading, the fed-shell arms and the quote-aware pipe scan all live in `APPROVAL_FORBIDDEN_JQ`, the static copy the parity
  test compares with the classifier, so they cannot move to a library; `ccd/session-hook.sh` measured +71 net code lines against
  the merge-base at the run's first fast run, over the growth check's +40, and +72 after review 5564's fix round 1. A waiver
  for that file alone, `server/test/growth-waivers/D-9476-ccd-session-hook-sh.json`, lifts it by 72.
