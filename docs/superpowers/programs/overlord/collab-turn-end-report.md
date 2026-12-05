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
- Fix round 1 (review 5090, call 3629) is section 8 below.
- Harness dependence: none added. The hook reads only what it read before (the Stop payload's `transcript_path`, its
  own marker line); no new hook event.

## 8. Fix round 1 (review 5090)

- **F1, the mail read's floor.** The act read the worker's mail with a floor of 0, so every child Stop scanned the
  worker's whole mail history twice inside the act's transaction (the reviewer measured 22 to 110 ms at 60,000 mail
  rows). The floor is now `turnReportMailFloor` (L1): the span's start, `max(sinceAt, assignment)`, and never earlier than
  the run's `openedAt`, so even a run with no dispatch stamp and no previous Stop does not read from 0. Nothing the
  verdict reads is lost: `stallMailFor` takes the run's own mail at any age through its run clause, so the floor bounds
  only the worker's mail on other runs, which arm 5 drops. An unmeasured assignment makes no read (the verdict is quiet
  there anyway). Pinned by act cases that record the floor the read was given and that the worker's older mail on
  another run is not read.
- **F2, F3, F4.** New act cases for the superseding write's run key and its subject and sender filter; for a mail read,
  a timer read, a lane read and a reactivation time that cannot be read (each quiet `unmeasured`, with no observation and
  no mail); and for the assignment half of the span (a wave-done dated before the dispatch with no `sinceAt`, and a
  reactivation after an earlier wave-done).
- **F5, the ask fold.** "Is the worker's newest ask open" moved into the L1 file as `turnReportAskOpen`, one table keyed by
  `AskState` (open: `held`, `released`, `answering`; closed: `answered`, `declined`, `stale`; `unknown` unmeasured), with
  the reason it differs from the stall watch's hold, which counts `held` and `answering` only: a released ask is lapsed to
  the operator and still answered (D-5289), so the worker is still waiting on it. The act only reads. Act cases drive
  every state through the store, an unnamed state by a raw row write, and two open runs on one incarnation.
- **F6.** D-9411 is amended in the plan (its text, the Task 1 line and the key line) to record the key every
  `start-not-in-tail` answer now carries and G's rewritten pin; the jq comment's credit now names the worker's own review,
  not review 5076. No new number.
- **F7, a live turn report and the operator's push.** Not changed here. A live `turn-report` is `operator` mail of kind
  `status`, and nothing marks it record-only, so once the lane is live each reported turn end would push. This is a gate
  on arming the `turn-report` lane live, carried as ticket `collab-turn-report-no-push`: the likely fix is a
  `turn-report` row in `FIXED_LINE_MAIL` with `push: 'record-only'`, pinned by a case that drives a real `pushNewMail`.
  Shadow writes no mail, so nothing pushes today.
- **Advisories taken:** A2 (the next step's three filters, one case each), A3 (the door: no store answers 503
  `unavailable`; a marker port that throws is quiet `unmeasured`, never ignored; with no masker given the door masks with
  the shape-only masker), A4 (a symlinked marker is not read; a 20-character stamp `strptime` cannot parse reaches the
  catch and is not proven), A5 (a wave-done subject on another kind is a named wake, not a done claim), A6 (an end past
  the date range is written as its epoch number, so `toISOString` never throws and the report is not lost), A7 (the plan's
  text now names the three build departures: the delivery envelope, `currentFor`, `queuedTurnReports`).
- **Advisories left, named here:**
  - A1: in shadow, each `turn-report-shadow:<stopAt>` observation is a `run_events` row, and the idle-compaction nudge
    reads the newest `run_events` time of a run as its coordinator's freshness (`idleNudgeOpenRunOf`), so a shadow
    observation lifts that nudge's `tasks-stale` hold, as the stall watch's observations already do. A deliberate lift,
    kept; it belongs to the arming decision with F7.
  - A5's other half: commit 6814be516a retitled an unrelated case in `pwa/test/shadow-lanes-section.test.tsx` from "act:
    its" to "act:its". That file is held by the work-state wave (claim 9530), so the space is not restored here; nothing
    reads the title.
  - CF5's residual: a `foreign` marker also covers an unregistered row with an empty uuid; the stricter reading would be a
    one-word change and a plan amendment, not taken.
  - CR3's residual: a fleet-clock step back larger than one turn drops that Stop's report (`sinceAt > stopAt`); it heals
    at the next Stop.
