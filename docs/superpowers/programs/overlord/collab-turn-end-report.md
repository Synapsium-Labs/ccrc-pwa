# Collaboration section 2: a worker's turn-end report — task note

Programme overlord, wave 336, run 5067. Plan: `docs/superpowers/plans/2026-12-05-overlord-collab-turn-end-report.md`
(plan review 5076, call 3604). Spec: `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §2 and §8.1 X5.
This note is for the coordinator's fold into the programme ledger; it edits no existing ledger file.

## 1. What shipped

When a dispatched worker's or reviewer's main turn ends without naming its wake, the report door decides, in one
transaction, whether its coordinator hears of it. In shadow (the default: the `turn-report` Shadow lanes row is unseeded,
and an absent row reads not live) the server writes one observation, `turn-report-shadow:<stopAt>`, and one record-only
feed line ("would have sent"), and sends no mail. Live, it writes `turn-report:<stopAt>` and mails the run's coordinator
one `turn-report` (kind `status`) whose reply is masked, cut to 4 KiB and fenced, with the worker's own next step inside
the same fence. A newer report rejects a still-queued older one on the run with the deliberate reason
`turn report superseded`.

| Piece | Where |
|---|---|
| X5: the turn's start, "nothing new", `sinceAt`, `tet_word` | `ccd/lib/transcript.jq` (`turn_end`, `turn_end_report`), `ccd/session-hook.sh` (`_hook_turn_end_read`) |
| `sinceAt` on the wire | `shared/continuity-reports.ts`, `server/src/continuity/hookReports.ts` |
| The Shadow lanes row | `shared/lane-arm.ts` (`TURN_REPORT_LANE`) |
| The verdict and the body (L1) | `server/src/coord/turnReport.ts` |
| The act, one transaction | `server/src/coord/turnReportTx.ts` |
| The superseding write, its counts, its reason | `server/src/coord/store.ts` |
| The door, the `turnMark` port | `server/src/continuity/routes.ts`, `server/src/server.ts` |

## 2. X5, settled

- **X5a (D-9411).** With no key in the window, the fallback prompt counts only when its whole second is after the previous
  Stop's (`$since`, the marker line's `stopAt`, read with builtins before this Stop's done line is written); otherwise, or
  with no readable timestamp, the word is `start-not-in-tail`. With no previous Stop (after a `clear` line) the fallback
  stands as before. A `start-not-in-tail` now moves the key to the window's newest non-error assistant row (the skip key's
  rule, one jq def for both), so one unproven start is followed by a keyed turn, never by a run of "could not be read"
  reports (G answered no key there; its pin is changed on purpose).
- **X5b (D-9412).** A Stop whose start is the key and after which no non-error main-thread assistant row stands answers
  "nothing": no body, no counts, the key stays. A prompt with nothing after it stays `no-text`. A key followed by a newer
  prompt and no assistant row is also "nothing" (the key wins). Residual, named: a final Stop fired before its rows were
  written, and a turn whose rows after the key are only notices or API-error rows, also report nothing; the stall ladder
  backstops a worker that then stops silently.
- **X5c (D-9413).** The body carries `sinceAt`. The verdict's span opens at `max(sinceAt, the run's last assignment)`.
  Where the text and the span differ: after a StopFailure (`sinceAt` is the failed Stop's, the key stays before the failed
  turn), and when a skip read fails (the old key stands). In both the text covers more than the span, so the error is
  toward sending. `sinceAt` is the fleet box's clock and the assignment and mail stamps are the server's: on a two-box
  fleet a skew between them moves the span's start by the skew. A fast fleet clock can hide a wave-done sent just after
  the previous Stop (a send that should have been quiet); a slow one only widens the span (toward quiet). No tolerance is
  added: the skew is seconds on a synced pair and the span is a turn long.
- **The seam for the produced clock (F4).** `_hook_turn_end_read` keeps the read's outcome in `tet_word` (`text`,
  `no-text`, `start-not-in-tail`, `nothing`, or empty). The produced-clock wave (run 5069, #4355) reads it: a `nothing`
  Stop keeps `producedAt`, `start-not-in-tail` sets it. Agreed by mail with that wave; its suite pins the rule, this PR's
  pins the word.

## 3. Departures (D-9411 to D-9423)

| D | Slug | In short |
|---|---|---|
| D-9411 | `x5-fallback-postdates-the-last-stop` | X5a above |
| D-9412 | `x5-key-with-nothing-after-is-no-report` | X5b above |
| D-9413 | `turn-end-carries-since` | X5c above |
| D-9414 | `standing-wakes-read-now` | an open ask and a pending timer are read as standing |
| D-9415 | `idle-run-is-quiet` | a run outside the active set is quiet, `run-idle` |
| D-9416 | `no-coordinator-is-quiet` | a run with no `claimedBy` is quiet |
| D-9417 | `unmeasured-is-quiet` | any unreadable fact, the marker included, is quiet `unmeasured` |
| D-9418 | `resuming-kinds-only` | only `STALL_RESUMING_KINDS` in this Stop's marker name a wake; a shell does not |
| D-9419 | `phase-line-waits-for-section-3` | no phase line; the follow-up (ticket `collab-turn-end-phase-line`) adds it through a port the act declares then, reading section 3's `phaseOf` |
| D-9420 | `next-step-empty-until-section-3-widens-the-key` | the next step reads the worker's own run-keyed `thread` note, which the note door refuses a worker on `main` (the store itself accepts one; the door's key check is what refuses) |
| D-9421 | `door-reads-the-marker-through-a-port` | an optional `turnMark` port, composed in `server.ts` |
| D-9422 | `turn-report-row-unseeded` | no seed migration; an absent row reads `absent`, not live, so the lane is shadow |
| D-9423 | `supersede-keys-on-the-run` | the superseding write keys on the run, not the run and the worker |

**Where the build differs from the plan's text** (each checked by me; none changes behaviour the plan promised):

- The open ask is read through the question store's one sanctioned reader, `questions.ts#currentFor` (the worker's
  newest ask, open while `held`, `released` or `answering`; a state this build cannot name is unmeasured), not
  `heldAskFor`: `ask-digest`'s guard refuses a reader of the question store outside `questions.ts`.
- The store gained a third read beside the two the plan names, `queuedTurnReports(runId)`, the still-queued count the
  body's "replaces N" adds to `turnReportsSupersededSince`.
- The reply's text is in `mail.body` and in that mail's delivery envelope (`mail_deliveries.envelope`, the same mail
  rendered for its delivery), and in no other column of any table; the §9 test pins exactly those two.
- `assignedAt` is `max(run.dispatchedAt ?? 0, the reactivation's time)`; an unmeasured reactivation is an unmeasured
  assignment (quiet). A null `dispatchedAt` reads 0, which only widens the span (toward quiet).
- A run in the `unknown` state (in `ACTIVE_RUN_STATES`, so it holds a dispatch slot, but a state the store could not name)
  is quiet `unmeasured` at arm 2, never a send (D-9417).
- A failed act's log line names the error's code or name only, never its message: a masker or a write that fails may
  echo the reply it was handed. The door's test drives a masker that throws with the reply in its message.
- `TurnReportActed` carries `coordinatorId` (the run's `claimedBy` as the act read it), for the shadow feed line.
- Task 1's mutation row "the hook's digits check on `stopAt` dropped" cannot go red: a text `null` through `--argjson
  since` is the same as no `since`. Its meaningful variant, a fallback to the line's `at` after a `clear` line, was
  measured red.
- The child mark (ruling S4, "drop the child-mark read") is kept as the input that builds the worker's incarnation for
  the binding read (`runWire.ts#incarnationOfMark`, as the urgent-mail verdict, `heldFor` and the drift lane build it),
  and as nothing else: no gate, no verdict fact. Without it the binding read falls back to the id-string rule and a
  reused worker name could be read as the old worker. Mailed to the coordinator at the go.

## 4. The carry: `collab-g-turnend-wording` (review 4999 A4)

The two hook comments are fixed in this PR. The qualified wording for the two places this PR does not edit, for the
coordinator's fold:

- **The G note, section 3**, the bullet "Counts may be cut, and a turn may be skipped (D-9365)": after "the next
  turn-end reports only its own turn", add: "When the skip read itself fails or answers no key, the old key stands, and
  the next turn-end covers the skipped span as well as its own turn."
- **The G plan, D-9365 (c)**: after "so a skipped turn sends no turn-end", add: "When that second read fails or answers
  no key, `turnendkey` is left as it was, so the next turn-end's text covers the skipped span too."

## 5. Cost

Measured on the fleet's test slice, a loaded box, so each figure is an order of magnitude. The new case in
`session-hook.test.ts` ("what a main-thread Stop costs on a child row and on a plain row", run only under `CCRC_PERF=1`)
times 30 Stops after a warm-up on a fixture HOME, and checks that the child arm really ran (the key moved). Main's
numbers come from main's `ccd` placed beside a copy of the tests in the session's temp root, with no source edit.

| Hook | Child Stop, median / p95 (ms) | Plain Stop, median / p95 (ms) |
|---|---|---|
| This branch, run 1 | 198.9 / 233.1 | 112.1 / 174.7 |
| This branch, run 2 | 183.1 / 207.8 | 76.4 / 91.4 |
| `main`, run 1 | 136.4 / 210.0 | 99.7 / 109.3 |
| `main`, run 2 | 175.1 / 191.8 | 93.4 / 113.3 |

The change adds one builtin read of the marker line on a child's Stop and nothing on a plain row; the two builds' child
figures overlap, so the read is not separable from the box's noise. A child Stop costs about 80 to 100 ms more than a
plain one on both builds (G's turn-end read). The door, with a real store and a stub marker port: about 260 ms a case
including fixture setup (a live send 263 ms, a shadow pass 267 ms), so the act itself is well under that.

## 6. The shadow measures (§9)

Read from `run_events` (detail `turn-report-shadow:<stopAt>`) and the record-only feed line:

- **Would-send a day:** the count of `turn-report-shadow:%` observations per day, over all runs.
- **Share followed by `wave-done` within 10 minutes:** for each shadow observation, whether the same run has a
  `wave-done` or `review-done` mail from its worker within 10 minutes after the observation's `at`.
- **Hours saved against the stall ladder:** for each shadow observation on a run whose stall ladder later sent its first
  `stall-check:` rung, the time between the observation and that rung.

Every observation is a `run_events` row, which the programme story and `childStaleActivity` also read, as the stall
watch's observations already are.

## 7. Process record

- Four implementer subagents edited files outside the Edit and Write tools once each: two pin lines in
  `continuity-hook-reports.test.ts` with `sed` (Task 2), a rewrite of `turnReportTx.ts` with a script (Task 5, before its
  commit), the `routes.ts` edit with a script (Task 6), and one line of the cost case in `session-hook.test.ts` with
  `sed` (Task 7). Each diff was read in full before its commit.
- Task 5's tests were written after its code; each case was then proved by mutation (every row red).
- Mutants on the jq and the hook were measured with `ccrc test --local`, because the test box cannot see a scratch copy.
  Every row is red except Task 1's "digits check dropped" (vacuous, above).
- An own review pass (Opus) found five points after Task 7: the refused start's missing key, the `unknown` run state,
  the clock skew, two build differences not yet written down, and the door's failure path untested for the log. All five
  are fixed or written down here, each fix red-first with a mutation row.
- `ccd-transcript-turn-reply`'s timing case ("a large turn of work commands … finishes well inside the deadline") fails
  under load on main's library and on this branch alike (load about 12; each failed once and passed twice): a load flake,
  not this change.
- The first fast run (on `175c5805d4`) was red on three whole-tree guards not run before that push: the shellcheck
  ratchet (`tet_word` unused in the hook; now a disable line naming #4355 as its reader), the run and session census
  (`claimedBy === ''` read as an equality site; now `!run.claimedBy`), and the coordination kebab scan in
  `mail-routes.test.ts` (the verdict's quoted words; now admitted by `isTurnReportKebab`, derived from the quiet map and
  L0's turn-end map, the scan's line added under the file holder's consent). Failure kind: shallow.
- Harness dependence: none added. The hook reads only what it read before (the Stop payload's `transcript_path`, its
  own marker line); no new hook event.
