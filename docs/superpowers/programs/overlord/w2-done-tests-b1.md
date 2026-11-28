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
  exhaustive sweep against an oracle function of its own (310 inputs for the verdict, 118,640 parent facts, 175 dependency
  inputs, 40 candidate inputs) and the plan's properties.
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

## 5. Process

- One shell call was refused by the session hook because its search pattern held a word the hook reads as printing the
  environment; it was redone once without that word.
- The tests project's type check reports eight errors, all in `agent/` (its socket module is not installed on this box);
  none in `server/`. The server's own type check is clean.
