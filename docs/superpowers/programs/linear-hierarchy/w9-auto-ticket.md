# Run 4388 (`w9-auto-ticket`): every pull request with no run gets a Linear ticket

Linear hierarchy wave 9, the `automation` epic's first ticket. The plan is
`docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md`; its Deviations section defines D-9205 to
D-9208, and this note defines none. The spec is `docs/superpowers/specs/2026-11-30-linear-automation-design.md` §1, §2,
§4 and §5 (§3, the rollout, is the next wave).

## What the ledger should learn

- **Checkpoint `auto-ticket-landed`** is met by this pull request's merge: the setting, filing from the landing line and
  from the pull request state rows, settling after an archive, the review comment, and both settings controls.
- **The coordinator's rulings on plan-ready** (all four D-lines accepted; the review comment changed): a pull request is
  keyed `(project, pr)` (D-9206); a withdrawn landing record never settles, the row re-reads instead (D-9206); a fleet
  ticket is held by no run, moves while started, and is never dropped by hand (D-9207); nothing before the setting's
  `since` is filed or commented (D-9208); a review's comment names its round and the tip it read, from the review run's
  own `review-done` mail, and nothing is counted (D-9208).
- **Built differently from the plan's first text**, each recorded in its D-line:
  - `since` is stamped at the server's first boot with this build, not by the migration: no SQL in `server/src` may read
    the clock (the time-ports census), so the migration creates the table empty and `seedAutoTicketSetting` seeds it at
    boot (D-9205).
  - A comment Linear refuses is given up once, with its word on the note and one mail to the programme's coordinator,
    the way a refused pull request link is (D-9208). The first build failed the ticket's binding instead, which re-bound
    on the next re-plan and re-sent the comment about 250 times a pass; review caught it before any push.
  - The global switch sits at the top of the Project linking card, fed by that card's one hierarchy read, not in a
    block of its own beside the Linear keys: the Integrations section reads the hierarchy once (its pin) (D-9205).
- **Doors and censuses.** One new door, `POST /api/hierarchy/auto-tickets`, in `coord/hierarchyRoutes.ts` beside
  `POST /api/hierarchy/owner`: session-gated, no box token, not EXEMPT, in no census set and no `CLAUDE.md` sentence. The
  global value rides `GET /api/hierarchy` (already masked). The gated route count moved by one (`auth-gate.test.ts`,
  `auth/gate.ts`).
- **Consolidation record.** The new `fleetTickets` lane is a second reader of the `pr` lane's in-memory states, not a
  second poller: its only ccd call is the existing per-pull-request verb the landed lane uses, at most five a pass.
- **Merge order with the Flows landing (#3904).** Both take migration slot 145 and move the same route counts; whichever
  lands second renumbers its entry to 146 and re-derives the counts (with both: 366 HTTP routes, 369 scanned, 241
  gated).

## Process slips, for the record

- Three edits went through a shell instead of the file tools (a heredoc append, one `sed -i`), each checked after.
- Two files another session held (the route counts in `auth-gate.test.ts` and `auth/gate.ts`) were edited before the
  diff packet went to the holder; the holder consented afterwards. The implementer rules were tightened mid-wave: any
  file outside a task's list is a stop, never an edit.
- Several tasks wrote code before their first failing run; each has a mutation run instead, recorded in its report.

## Left for later

- The `runs open --ticket` gate in `coord/openRun.ts` relies on the store's backstop to refuse a started fleet ticket
  (the same word, `ticket-unavailable`); a pin test for it is a follow-up.
- The Behaviour switch is not re-read after a save whose outcome is unknown (the same as the Project linking card's
  other controls).
- ccd's `pr-state --pr` line (`PR_VIEW_FIELDS` and the `by-pr` line) should carry `title`, `headRefName` and `createdAt`.
  Until it does, a landing-line ticket's title is `Pull request #<n>`, and a private project's run-less landing entries
  file nothing. A session's pull request takes its creation time from the `pr` sweep's `--project` row, which carries it.
