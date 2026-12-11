# Run 5718 (`w9-pr-facts`): the per-pull-request line carries the title, head branch and creation time

Linear hierarchy wave 9, the follow-up the auto-ticket build (#3917) left in D-9206 and D-9208. The plan is
`docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md` (Tasks 5 and 6, and D-9206's "Limits, until
ccd's per-pull-request line carries…" paragraph); it is a snapshot and is left as written. The spec is
`docs/superpowers/specs/2026-11-30-linear-automation-design.md` §2.2 and §2.3, whose sentences this run brings up to date.

## What changed, and the test that pins it

| Task | Change | Pinned by |
|---|---|---|
| 1. ccd emits the three facts | `PR_VIEW_FIELDS` asks GitHub for `title`, `headRefName` and `createdAt` as well. The `by-pr` arm of `_pr_py` prints them last on every line: `title` when a string, `headRefName` when a non-empty string, `createdAt` when it has the ISO UTC shape the arm already checks `mergedAt` against (`ISO_AT`, now named once in the arm and used for both); each null otherwise. They are facts only: none decides `state`, `reason` or a train field, and a missing or malformed one is null, never `missing-field`. They are null on every line that is not a row: `absent`, and every `unmeasured` line, the train-unproven and train-unread lines included (those keep their echo of the other facts, as before). They leave as JSON data on stdout only, never in an argv or a shell. | `server/test/ccd-pr-state.test.ts`, the PR-keyed block: every existing case now expects the three keys (null where the body carries none) and the widened field list, with its verdict unchanged; the new block "the three facts a ticket reads" covers an open, a merged and a closed row carrying all three (each read back by `readPrStatePrRow`), a fractional-second `createdAt`, all three missing, a non-UTC, date-only and numeric `createdAt`, an empty and a non-string `headRefName`, a non-string and a null `title`, an empty title, a title with quotes, a newline and command substitutions (one line, no file created), `missing-field`, `unreadable` and `absent` lines (all null), a train-unproven line (null) and a train-proved line (carries them). |
| 2. The lane end to end | No server code changed: the reader (`readPrStatePrRow`) and the decider were already done, and the tests below pass against them as they stand. | `server/test/fleet-ticket-lane.test.ts`, the block "a run-less landing entry, read through the line that carries the three facts", whose stub ccd answers the form's exact new line (and, for the older-ccd cases, that line without the three keys): public files under the real title; a title with a tracker id falls back to `Pull request #7`; a null and a blank title fall back; private with a branch that names no issue files under the real title; private with `ws/aaa-12-widget-speed`, `AAA-12` or `aaa-12-widget` files nothing on two passes; private with an empty head branch files nothing; an older ccd files `Pull request #7` in public and nothing in private; a malformed `createdAt` still files (a landing sight is first seen at its pin). |
| 3. The spec's words | §2.3 now says the run-less landing entry takes the title from the per-pull-request line, falls back to `Pull request #<n>` on a failed public-text check or no title, and that a private project's entry files once the line gives a head branch naming no issue of the team's key, and waits on a line with none. §2.2's "already names a Linear issue" bullet says where a landing entry's branch comes from. | No behaviour. |

## What was measured

Every run went through the fleet test slice with `--maxWorkers=2`.

| Run | Result |
|---|---|
| Task 1 red, tests first (`ccd-pr-state`, the PR-keyed block) | 54 failed, 2 passed: every case of the block that prints a line, on the field list and the three keys |
| Task 1 green (`ccd-pr-state`, `ccd-pr-state-pr-words`, `ccd-train-members`, `prstate-pr-line`, `ccdargv-pr-state-pr`) | 387 passed |
| Task 2, first run (`fleet-ticket-lane`) | 1 failed, 56 passed: the older-ccd case built two rigs on one database, so the second pass re-read the first rig's row; split into two cases, no assertion weakened |
| Task 2 mutation: `readPrStatePrRow` answers `title: null, branch: null` | 3 of the new cases red (public real title; private files under the real title; malformed `createdAt` still files); restored |
| Task 2 mutation: the private branch-names-an-issue skip and the private landing no-branch filter in `fleetTicketPolicy.ts` both turned off | 5 of the new cases red (the three issue-branch cases, the empty-branch case, the older-ccd private case); restored |
| Final (the five above plus `fleet-ticket-lane`, `fleet-ticket-policy`) | 539 passed; server `tsc --noEmit -p tsconfig.json` exit 0 |
| Server test tree (`tsc --noEmit -p test/tsconfig.tests.json`) | 8 errors, all in `agent/src/testbox/main.ts` (`ws` not found and the implicit anys that follow): this checkout has no `agent/node_modules`; none in a file this run touched. CI's typecheck rules on it. |

The full-suite word in the wave-done mail is the pull request's own fast run on the pushed head.

## For the ledger

- No deviation: neither of the two numbers issued to this run is used.
- Wire: additive only. The three keys are new trailing fields of an existing line; no `FLEET_PROTO` bump and no new cap. An
  older ccd omits them, the reader reads them as null, and the lane keeps today's behaviour (pinned above).
- Limit, unchanged by this run: a landing sight is still first seen at its pin time (spec §2.2), so the lane does not read
  `createdAt` for it; the line carries it for any later reader. A title reaches the ticket unbounded in length, as a
  session's title already did; GitHub bounds a pull request title itself.
