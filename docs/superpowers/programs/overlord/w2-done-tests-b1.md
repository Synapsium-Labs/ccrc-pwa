# W2 done tests, PR B (first part): task note

The task note of the W2 piece "Done tests", PR B, first part: plan
[`w2-done-tests.md`](../../plans/2026-11-16-overlord-w2/w2-done-tests.md) Tasks B1, B2, B3 and B5 with its sections 5 to 8.
Task B4 (the close door's arm and its refusal word) is not this part's: the close door is the request record's and is not
built yet. The note records what Step 0 measured on `main`, what was built, every departure by slug and the mutation rows.
The coordinator folds it into the programme ledger; this pull request edits no plan, spec or ledger.

**The design rule.** Everything here is the server's own deciders, readers and one lane over its own tables: it adds no
dependence on the coding harness.

**Two stages.** Stage 1 is the pure deciders and their suites, built on `main` alone. Stage 2 (the readers, the follow-on
step inside the move writer, the lane and the measures' store read) follows once request ids A (#3656) is on `main`.

## 1. Step 0: what `main` held (stage 1)

Measured at `2912d2bfe2` (2026-11-28).

| Question | Answer on `main` |
|---|---|
| `doneTestVerdict`, `DoneTestAsk` | Absent. `DoneTestParse`, `parseDoneTest` and `targetVerdict` are PR A's, in `server/src/coord/doneTests.ts`; `DONE_VERDICTS` is in `shared/doneTests.ts`. |
| `child-ended`, `dependency-ended` in `REQUEST_MOVE_REASONS` | Already rows of `REQUEST_MOVE_REASON_MAP` (request record A copied them from this plan). Task B2's edit of `shared/overlordRequests.ts` is not needed. |
| "Answered since it entered `needs-you`" | One L1 rule, `overlordRequests.ts#answeredSinceNeedsYou`, which the move plan already asks. `parentMove` takes its answer as a word rather than re-deriving it from timestamps (below). |
| A programme's stored states | `shared/programmeLifecycle.ts#PROGRAMME_STORED_STATES`: `active`, `paused`, `done`, `abandoned`, `unknown`. |
| A percentile | `server/src/perf/stats.ts#percentile` (nearest rank), already used by four coordination deciders. The measures use it. |
| The floors | `mutation-floors.test.ts` already spreads `DONE_TEST_MUTANT_SETS`, so the new sets join `sim/doneTestSets.ts` and that suite is not edited. The floors file is held by another run: its six keys went to the holder as a diff packet, and were applied on its yes. |
| The coordination kebab census | `mail-routes.test.ts` admits a quoted kebab word in `server/src/coord` only through a declared guard. The measures' two words (`no-data`, `no-reopen-link`) needed one. |

## 2. What was built (stage 1)

- **B1, `doneTestVerdict`** (L1, in `server/src/coord/doneTests.ts`): Table 4, first match, with `DoneTestAsk` and its list.
  Not the reader: `readDoneTest` is stage 2.
- **B2, `server/src/coord/requestFollowOn.ts`** (L1, new): `followOnCandidates`, `followOnAdmit` (the cap and the visited
  check), `parentMove` (Table 5), `dependencyMove` (Table 6) and `FOLLOW_ON_CAP` (16). Not the step inside the move writer,
  not the four readers: stage 2.
- **B5, `server/src/coord/requestMeasures.ts`** (L1, new): `requestMeasures(moves, now)`, M5's median and 85th percentile
  of the time to the first read-back, the awaiting count and the `done` share; M20's `done-unverified` share, declines,
  server moves to `needs-you` by reason, and reopened as `unmeasured`, `no-reopen-link`. Not the store read: stage 2.
- **The oracles.** Each decider's expected answers were written from the plan's tables by a subagent that did not open the
  decider: `doneTestCases.ts#doneTestVerdictCases`, `requestFollowOnCases.ts` and `requestMeasuresCases.ts`, each with an
  exhaustive sweep against an oracle function of its own (310 inputs for the verdict, 118,640 parent facts, 175 dependency inputs (245 since fix round 1 added the two bare prefixes),
  40 candidate inputs) and the plan's properties.
- **The censuses.** The two new files join `time-ports.test.ts`'s list; `mail-routes.test.ts`'s kebab census admits the
  measures' words through `isRequestMeasuresKebab`, derived from the module's map.

## 3. Departures

| Slug | What the plan says | What the code does, and why |
|---|---|---|
| `answers-must-match-the-test` | Table 4 reads the answers | An answer list whose length is not the test's holds (`hold`), so a missing answer never reads as a passed one: with none, "every one passed" would be true of nothing |
| `parent-move-reads-the-one-answered-rule` | `parentMove` takes `answeredAt` and `enteredNeedsYouAt` | It takes `answered`, the answer of `answeredSinceNeedsYou` over the parent's moves (one definition, which reads move order, not timestamps that can tie), and `answeredAt`, the time of the latest answer, which only decides whether a child that ended badly still counts |
| `follow-on-moves-only-from-their-rows` | Table 5 row 2: "the parent is not `needs-you`" | Row 2 fires only from a state the `needs-you` row leaves, so a `done-unverified` parent is not asked a move the planner would refuse every minute |
| `dependency-kind-must-match` | Table 6 reads the target | A target whose kind is not the one `dependsOn` names (`request:` or `programme:`) moves nothing |
| `follow-on-admit-is-a-decider` | The cap and the visited set live in the step | `followOnAdmit` decides them (cap first, then seen), so the stage-2 step only acts; a candidate is "seen" by its id and ask |
| `follow-on-answers-carry-a-null-reason` | `reason?` optional | Each answer carries `reason`, a word or null, never an absent field |
| `measures-read-moves-only` | `requestMeasures(rows, moves, now)` | `requestMeasures(moves, now)`: every figure is a move's, so the request rows are not read |
| `measures-window-is-seven-days` | The plan names no window | `[now - 7 days, now]`, both edges included (M20 reads within seven days) |
| `closings-classed-by-first-ending-state` | The `done` share counts `close` and `close-parent` against `close-unverified`, `fail` and `drop` | A request's first ending (its first move to `done`, `done-unverified`, `failed` or `dropped`) counts once, by the state it reached, so `close-unowned` counts as done and `withdraw` against it; a later `confirm` never counts a request twice |

## 4. Mutation rows (stage 1)

Every set was run through the floors' own runner (`mutation-floors.test.ts`, filtered to the set), and every mutant was
killed, each at its floor of 1. The six floor keys went into the floors file on its holder's yes to a diff packet. In the
full floors run on the test box, every set passed but two PWA face sets (`mood.ts#moodOf`, `#shownMood`), whose baseline
could not resolve the design system's package in the box's checkout: the box's environment, not this change.

| Decider | Mutants | Before | After |
|---|---|---|---|
| `doneTests.ts#doneTestVerdict` | 10 | not registered | 1 |
| `requestFollowOn.ts#followOnCandidates` | 6 | not registered | 1 |
| `requestFollowOn.ts#followOnAdmit` | 4 | not registered | 1 |
| `requestFollowOn.ts#parentMove` | 11 | not registered | 1 |
| `requestFollowOn.ts#dependencyMove` | 9 | not registered | 1 |
| `requestMeasures.ts#requestMeasures` | 17 | not registered | 1 |

Two `parentMove` mutants are left out on purpose, being equivalent: dropping row 1's terminal clause (rows 2 to 5 each ask
for a state no terminal parent holds), and reading row 5 over every child (a child that does not count has ended).
`dependencyMove`'s row 1 (an unreadable read) is likewise implied by the kind check and has no mutant.

The census guard was proved by hand: dropping `no-reopen-link` from the measures' map reds the kebab census; restored.

## 5. Process (stage 1)

- One shell call was refused by the session hook because its search pattern held a word the hook reads as printing the
  environment; it was redone once without that word.
- The tests project's type check reports eight errors, all in `agent/` (its socket module is not installed on this box);
  none in `server/`. The server's own type check is clean.

## 6. Step 0: what `main` held (stage 2)

Measured at `34a9b44e33` (2026-11-28), after request ids A (#3656) merged; stage 1 was merged with it once.

| Question | Answer on `main` |
|---|---|
| The modifications reader | `modificationsForRequest` returned a count. `goals-modified` needs each one's `pr` and `mergedAt` (F12), so the one reader now returns the rows; its count case became a rows case. |
| A request's linked runs | `CoordStore#runsForRequest(id, owner)`, request ids A's, read as it is. |
| A programme's end | `CoordStore#programmeLive` reads the state column alone (`!isEnded`); the decided end is `shared/programmeLifecycle.ts#endRecorded` (the state ended and `planEnd` the same word). |
| The lane table | `LANE_SCHEDULE` had 67 rows; the `doneTests` row makes 68. That is the lane-schedule test's pin, not a gate count line. |
| The coordination handle | A coord file other than the handle holders may not import `node:sqlite`; the lane names the handle as `CoordStore['db']`. |

## 7. What was built (stage 2)

- **B1, the reader** (`server/src/coord/doneTestRead.ts`, `doneTests.ts`): `readDoneTest` gathers a request's facts (its
  owner's linked work runs through `readTarget`, or its owner's modifications citing it, or no owner, or a read that threw)
  and `requestAnswer` (L1) answers each predicate; `laneMoveOf` (L1) turns the lane's verdict into a move. The server's two
  mover ids (`done-tests`, `follow-on`) are declared once there.
- **B2, the follow-on step** (`server/src/coord/overlordRequestStore.ts`, by packets to its holder): `applyRequestMoveInTx`
  writes the move through `applyMoveRowInTx`, then walks the parent and dependency moves it causes, depth-first, under the
  savepoint `request_follow_on`, as actor `server` with no act, capped at 16; `remeasureFollowOnsInTx` is the same walk from
  given rows. Readers: `childrenOf`, `blockedOn`, `openParents`, `blockedRequests`, `parentFactsOf`, `dependencyTargetOf`,
  behind the `FollowOnReads` port.
- **B3, the lane** (`server/src/coord/doneTestLane.ts`, wired in `laneSchedule.ts`, `deps.ts`, `watch.ts` and `index.ts`):
  each pass closes `in-progress` and `done-unverified` requests whose test says so, then re-measures every blocked request and
  open parent; the boot pass re-measures only. One summary line a pass, counts only.
- **B5, the store read** (`requestMeasuresRead`): every move of each request that moved in the window, to `requestMeasures`.
- **Suites:** `done-test-request` (the answers, the verdict, the lane move), `request-follow-on-store` (26 cases),
  `done-test-lane` (23), `request-measures-read` (5), `request-id-readers` (the rows), and one I12 case with the step.

## 8. Departures (stage 2)

| Slug | What the plan says | What the code does, and why |
|---|---|---|
| `modifications-reader-returns-rows` | Count the citing modifications | The one reader returns the rows (`id`, `pr`, `mergedAt`); a second reader would be a second definition |
| `dependency-target-absent` | Table 6 row 1: the read failed | A `dependsOn` naming no row is its own kind, `absent`, apart from `unreadable`; both move nothing |
| `programme-done-reads-the-decided-end` | `planEnd` set, `programmeLive` false | `programmeLive` now reads the state column, so the end is `endRecorded` (state ended, `planEnd` the same word), plus no open run: a kept end with `planEnd` null unblocks nothing (F9) |
| `request-answer-is-a-decider` | The reader answers each predicate | `requestAnswer` (L1) decides over the gathered facts; `readDoneTest` only reads |
| `lane-move-is-a-decider` | The lane moves on `close` and `close-unverified` | `laneMoveOf` (L1): `close` from `in-progress` or `done-unverified`, `close-unverified` from `in-progress` only, never on `hold` or `none` |
| `server-mover-ids-declared-once` | `done-tests` and `follow-on` | One map in `doneTests.ts`, so the kebab census admits them in one place |
| `follow-on-row-write-is-its-own-function` | The step inside the move writer | `applyMoveRowInTx` is the row write; the caller's apply and each follow-on move call it, so the walk does not nest. The writers map, the row-revisions and sequence-stamp censuses name it (packets to their holders) |
| `apply-returns-the-callers-row` | — | `row` and `move` are the row and move row as the caller's own move left them, before the follow-on walk; `followOns` lists what followed. A caller that needs the state after the step reads the row again (the store cases do, through `requestById`) |
| `remeasure-shares-the-walk` | The lane re-measures (F11) | Through `remeasureFollowOnsInTx`, the same walk and savepoint, one transaction a pass |
| `record-a-pins-run-the-writer-alone` | — | Record A's guard and parent-clock pins and the I12 clock pin pass a read double that moves nothing, since the step now moves those parents; the step's own moves are pinned in `request-follow-on-store` and one I12 case. No `expect` line changed; the cases are listed one by one below the table |
| `boot-pass-is-a-flag` | A boot pass once | A flag in `watch.ts#sweepDoneTests`: the first tick runs the re-measure only |
| `lane-counts-unreadable-tests` | — | A stored test that does not parse is counted `unreadable` in the pass's summary line; a request with no test at all (a parent that `start-parent` moved, or a route that set none) is not unreadable: the lane skips it and counts nothing, so the line is not written once a minute for it (review 4306 A1) |
| `close-waits-for-open-children` | The plan and the record's note are silent | `close` and `close-unverified` join the record's refusal set `NO_OPEN_CHILD_MOVES` beside `close-unowned`, `drop` and `escalate` (`has-open-children`), so no caller closes a request on its own test while a child is open; the parent closes on Table 5's `close-parent` when its last counting child closes. The lane counts such a request as `waiting`, with no line of its own and no summary line (review 4306 F1, ruled, call 2207). Record A's guard 7 sweep (the loop over the other moves, which asserts each allowed with open children) now leaves out all five guarded moves; `close` and `close-unverified` are asserted refused in the guard 7 case above it |
| `done-unverified-stays-in-w2` | Task B3: a `done-unverified` request whose second predicate is later measured closes `done` | No predicate can go from `unmeasurable` to measured in W2: a request's `operator-confirms` has no linked item before W3 (`no-linked-item`), and a done review has no recorded verdict (`verdict-not-recorded`). So the case pins the reachable reading, a `done-unverified` request that the next pass leaves there; `done-unverified` to `done` is pinned from a pending run instead (review 4306 A4) |
| `cap-proved-by-a-fan` | "a planted cycle of parents stops at the cap and logs" | A cycle cannot be built through the store (a child cannot be a parent, and a dependency loop moves nothing), so the cap's case is a fan of 18 dependents, which stops at 16 and logs. The visited set's stop is a bare skip with no line; both stops are pinned at the decider (review 4306 A5) |
| `store-file-is-the-callers-census-exemption` | This piece adds the census row for the follow-on caller | The move callers census exempts the store file, so a row for the step would never be read; the step's actor is pinned by the store cases' `actorKind: 'server'` assertions instead |
| `measures-read-omits-request-rows` | `requestMeasures(rows, moves, now)` | The read passes moves only (stage 1's `measures-read-moves-only`) |
| `journal-agreement-pinned-database-side` | "the act journal and the database agree" | The act journal is not on `main`; the throwing-read case pins the database side (the caller's move stands, the step rolled back) |
| `lane-names-the-store-handle` | — | The lane's port types its handle as `CoordStore['db']`, not `node:sqlite`, so it holds no handle of its own |

**`record-a-pins-run-the-writer-alone`, case by case.** No `expect` line was changed or removed in either suite. What
changed is each case's setup move, which now runs through `WRITER_ALONE`, a read port with which the follow-on step moves
nothing:
- **Record A's store suite, "guard 8: route, re-relay and route-elsewhere refuse has-children on a request with ANY child, an
  ended one too".** Before and now it asserts `has-children` for re-relay after the child ends, for route on a fresh parent,
  and for route-elsewhere after a kid closes. Now the child's drop and the kid's close-unowned run alone: with the step, the
  drop moved the parent to `needs-you`, and the re-relay refused `not-answered` first.
- **"drop, close-unowned and escalate on a parent with an open child refuse has-open-children, and pass once it ended".**
  Before and now: three `has-open-children` refusals, an unchanged snapshot, then the parent's drop reaches `dropped`. Now the
  child's drop runs alone.
- **F2, "a child dropped / closed unowned, when it is the last open one, stamps the parent's followUpAt an hour on" (two
  cases).** Before and now: the clock is null while one child is open; then `followUpAt` an hour on, revision 0, state
  `received`, one move, and one new line (the child's). Now both endings run alone.
- **F2, "a parent in in-progress is stamped too; a parent in needs-you (unclocked) is not".** Before and now: `in-progress`
  with the clock stamped, and `needs-you` with null. Now the two endings run alone: with the step, the first parent closed.
- **F2, "a self-loop of a child ends nothing".** Before and now: the parent's clock null and revision 0. Now the child's route
  and re-relay run alone: with the step, the route started the parent (pinned with the step in `request-follow-on-store`, A3).
- **I12, "a parent whose last child was dropped / closed unowned holds through the parent's restamped clock" (two cases).**
  Before and now: I12 holds with one child open and with the clock an hour on, and a nulled clock is a finding. Now the
  endings run alone. One I12 case was added that runs the real step.

**Known limits.** If SQLite has aborted the whole transaction, `ROLLBACK TO` itself throws and the caller's move is lost
with it. The cap cannot be reached by a chain of parents (a child has no children), so its case uses a fan of 18. A step
that rolls back still leaves the parent's `followUpAt` as the caller's move set it (F2).
- **`one-merged-run-and-none-open-passes`.** A request with one linked run merged and a later run failed or closed unmerged,
  none open, closes `done`: that is the plan's rule ("passed when one passes and none is open"; Table 4 row 5).

**No migration, no route, no gate count line, no `shared/api.ts` change.**

## 9. Mutation rows (stage 2)

| Decider | Mutants | Before | After |
|---|---|---|---|
| `doneTests.ts#requestAnswer` | 12 | not registered | 1 |
| `doneTests.ts#laneMoveOf` | 4 | not registered | 1 |

Fix round 1 (review 4306), each new mutant measured before its cases and after:

| Decider | Mutant | Before | After |
|---|---|---|---|
| `overlordRequests.ts#nextRequestState` (record A's set, by packet) | N37 `close` out of `NO_OPEN_CHILD_MOVES` | survived | killed (guard 7's new expects) |
| `overlordRequests.ts#nextRequestState` | N38 `close-unverified` out of it | survived | killed |
| `overlordRequests.ts#nextRequestState` | N14, N15, N16 re-pointed at the longer literal | invalid (old text gone) | killed |
| `requestFollowOn.ts#dependencyMove` | DT-DM-10, DT-DM-11: a bare `request:` or `programme:` names a row | survived | killed (the bare-prefix case and sweep) |
| `doneTestRead.ts#readDoneTest` (new key, floor 1) | DT-RD-1: the work-run filter removed | survived (review 4306 measured it on the three reader suites) | killed (the review-run cases) |

By hand, each restored after: taking `close`, or `close-unverified`, out of the set reds guard 7 at the record, and `close`
also reds the lane's parent case; dropping the lane's no-test skip reds the A1 case; deleting the verdict's hold row reds
the A2 lane case; reading a child's route as its acknowledge in `parentFactsOf` reds the A3 store case; dropping the reader's
work-run filter reds both A7 cases.

Stage 1's six sets still kill every mutant. `requestAnswer`'s parameter is `read`, not `facts`, so its lines are not word
for word PR A's `targetVerdict` lines (a mutant's old text must occur once).

By hand, each restored after: removing the follow-on call reds 15 store cases; dropping the rollback to the savepoint reds
the throw-after-a-move case; reading the state column without `planEnd` reds the three kept-end rows; letting the lane move
on `hold` reds the throwing-read case; dropping `blockedRequests` from the pass reds five lane cases. Counting a child that
failed before the answer is the floors' `DT-PM-1` and `DT-PM-13`.

## 10. Process (stage 2)

- The kebab census's merge conflict was resolved by a script, not the edit tools; the result was checked against both sides.
- `requestAnswer` and `laneMoveOf` were written before their oracle cases (a subagent wrote those cases without the code).
- The first push's fast run was red on two shards, both this piece's. The tests' type check found two type errors in the new
  test code, which the local run had missed: the test slice's memory cap killed that check three times on the shared box. The
  box token's seven-day census found the measures' window (`REQUEST_MEASURES_WINDOW_MS`). The coordinator ruled it the
  twenty-third separate seven-day quantity, so it joins that census's list and does not import the token interval. Both are
  fixed in the second push.
- Every held file went by packet: the store and the delegate (request ids B), the lane wiring (follow-up, overlaps B, chat B),
  the floors (chat B) and the three censuses (act journal A, act reads A, follow-up).

## Corrected on the programme's ledger PR after review 4331 (2026-11-29)

The second review (round 2, narrow, at f842bbd72f) found nothing that held the landing (call 2237). These wording points
are corrected here:

- F1: the departure `close-waits-for-open-children` now says that record A's guard 7 sweep leaves out all five guarded moves, and
  that `close` and `close-unverified` are asserted refused in the guard 7 case above it.
- F4: the parenthetical about the 245 dependency inputs moves after "inputs", so the sentence reads straight.
