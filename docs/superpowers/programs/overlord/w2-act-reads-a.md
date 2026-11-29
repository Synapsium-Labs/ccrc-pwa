# Overlord W2, the act reads and Seen, PR A (run 4273, wave 276)

The task note of the act reads' first pull request. Plan: `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-reads.md`,
Tasks A1 to A5, with its sections 3, 4 and 6, the open questions that touch PR A, and Review Focus points 1 and 5. PR B
(overturn, Tasks B1 to B4) is not in it. No deviation number was issued; every departure is named by slug below, for the
coordinator to fold into the ledger. This pull request edits no plan, spec or ledger.

**The programme's design rule.** This piece is the server's own read of its own act rows: a coordinator checks a claimed act
by a read of the product's table, never from the words of a mail. It adds no dependence on the coding harness.

## 1. Step 0: what `main` held, measured against the plan

The plan measured `main` at `1834eb8cd` (2026-11-16). Measured on `main` at `3eeff5c5d6`:

| The plan says | `main` holds | What this part does |
|---|---|---|
| Act rows A's `overlord_acts`, with `outcome`, `outcomeAt`, `overturnedAt`, `overturnNote`, `seenAt`, `dependsSince` | All on `main` (migration 136, `server/src/coord/schema.ts`), every column nullable; no writer of the outcome columns or `seenAt` | The two writers |
| `targets` is a list `json_each` reads | A JSON array of `{ kind, id, revision }` (`ActTargetRef`), sorted, written by `writeActInTx` | `actsForProgramme` reads it with `json_each` |
| `ACT_STATE_MAP` and `ActAnswer` in `shared/overlord.ts` | In `shared/overlordActs.ts` (act rows A's slug `act-states-in-their-own-l0-file`) | `ACT_OUTCOMES` and the act read's wire shapes sit there, beside them |
| `OVERLORD_ACT_KINDS` with `answer` (act catalogue A) | On `main`, `shared/overlord.ts`; `answer: true` on `answer-item`, `answer-ask` and `state-a-fact` | The Overlord half of `callsFor` reads it |
| The request store, `overlordRequestStore.ts`, the one SQL owner of `overlord_requests` | On `main`; `owner` holds one programme slug, or null before routing (`w2-requests.md`'s column table) | `requestIdsOwnedBy` reads that column |
| The request store's owner reader | Not on `main`: request ids A (#3656) adds one | Built beside it, the inverse direction (the coordinator's mail of 2026-11-28) |
| The capability step (gates B) | `overlordGate.ts` step 2 refuses `capability-missing` when `SERVER_CAPS` lacks the door's word; `overlord-route-v1` is not in `SERVER_CAPS` | Both doors ask the same words, read at the call |
| `OVERLORD_OPERATOR_DOORS`, `coord/overlordRoutes.ts` (designation A) | On `main`; the census holds that file to no box-token lane (`lanesIn(OVERLORD_SRC)` is `[]`) | The two doors take a routes file of their own (slug `act-doors-in-their-own-routes-file`) |
| `CoordStore#programmeCoordinator` | On `main` | Not read in PR A |
| Act journal A (`ActJournalPort`'s implementation) | Not on `main` (#3700 in review) | Not needed: PR A appends nothing |
| `WaitingView` in `shared/api.ts` | In `shared/ledgers.ts` | Its two fields go there |
| `shared/api.ts` headroom under its cap of 5,140 | 5,140 code lines (the growth check's own `codeLines`): none | Only the two words on `DIGEST_REFUSALS`' existing line; the run record's field rides a type of its own in `shared/overlordActs.ts` (slug `run-record-field-beside-its-view-type`) |
| The four readers of `coordinator_calls` (Table 1) | As the plan says: `callsForOperator`, `callsForRun`, `bigCallsIn`, `bigCallsFor` | Waiting on you and the run page move onto `callsFor`; the digest is PR B's; the goals read stays |

## 2. Departures, by slug

- **`act-doors-in-their-own-routes-file`**: the plan puts both doors in `coord/overlordRoutes.ts`. That file is the designation
  doors', and the box-token census holds it to no box-token lane, which the act read is. They are in
  `server/src/coord/overlordActRoutes.ts`, a lane source of its own for the census, as the inbox, board and sequence reads are.
- **`run-record-field-beside-its-view-type`**: `shared/api.ts` stands at its cap, so the run record's `overlordCalls?` is a
  type of its own beside `OverlordCallView`, joined to `RunRecordAnswer` where the console reads it.
- **`run-record-answers-on-the-console-arm`**: the run record (`GET /api/runs/:id/record`) answers the box token too, so the
  Overlord's answers ride it on the console's arm only: its `onRequest` asks `actReadArm` once, and a token caller hands `callsFor`
  `withheld`, which leaves the field absent. The plan's AR9 keeps the goals read off `callsFor` for this reason; the run page is
  the same case, and a security read of the move found it.
- **`withheld-beside-unmeasured`**: `callsFor` takes `unmeasured` (the act read failed) and `withheld` (the caller's arm carries
  no act words) as two words; both leave the Overlord's fields absent, never `[]`.
- **`programme-column-counts`**: AR4 predates act rows A's `programme` column (their slug `act-row-keeps-its-programme`), so
  `actsForProgramme` also takes an act whose stored programme is the slug, beside a `programme` target, `widenedProgramme` and an
  owned request.
- **`outcome-writer-answers-two-more-words`**: `setActOutcomeInTx` answers `not-in-transaction` outside the caller's
  transaction and `unmeasured` on a failed statement, beside the plan's four; it writes nothing on either.
- **`act-row-by-id-for-seen`**: Seen answers the act's console view (`{ ok, act }`, through `actViewOf`), so the store gains `actRowById` to read the row first.
- **`credential-before-capability`**: each door asks its credential before the capability word (the read its arm, Seen the
  account gate), so an anonymous caller on an armed box gets 401 and learns nothing of the server's words; the plan's Figure 1
  asks the word first. The auth gate's suite requires a route's own 401 there.
- **`outcome-counts-with-their-measure`**: Task A1 lists `actOutcomeCounts`; it is M4's reader, and M4 is PR B's (Task B4), so it
  ships there with its one reader's case.
- **`act-refusal-text-waits-for-its-screen`**: Task A5 lists the two words in `pwa/src/lib/refusalWords.ts`; no console screen
  calls the two doors yet (the Log tab is later), so no text table is added for words nothing shows. The two words and their
  statuses are in `shared/`.
- **`ts-mutants-through-the-in-tree-runner`**: the coordinator skill's reference runner mutates a Python module in memory; these
  deciders are TypeScript, so their mutants run through the in-tree runner (`server/test/sim/mutate.ts`, `MUTANT_SETS`), in
  memory, as act rows A's were (their slug `hand-mutations-in-memory`).
- **`act-doors-take-a-store-port`**: the coordination directory's handle census lets only listed files hold the database
  handle, so the doors declare `ActDoorsStore` (consumer-declared) and `overlordActsStore.ts#actDoorsStoreOf` meets it,
  composed in `server.ts`, as the label card doors' store is; `waitingViewOf` reads through two one-line `CoordStore` delegates,
  `bigCalls` and `answerActsIn`, beside the call record's own.
- **`seen-verb-class-view`**: the Seen door's operator row is `view`: an `admin` row must call `identity.operator`, which Seen
  does not. The precedent is the call Seen door (`POST /api/calls/:id/seen`, D-8126), which records no actor either; it moves no
  authority. (Corrected in review 4293's round: this line named the witness door, which writes no row at all.)
- **`move-commit-carried-the-new-fields`** (review 4293 F9): plan section 4, Task A3 step 4 and the instructions file say a move
  commit changes only what the characterization test imports, and new behaviour is a commit of its own. The move, `cfd135d5d4`,
  also put the two new wire fields `overlordCalls` and `overlordCallsCleared` on Waiting on you and the run record, and until
  `f34a7601ab` the run record served the Overlord's answers to the box token too. History only: the characterization suite is
  byte-identical from `8d26d5f20d` to the tip, so `calls` and `callsCleared` are pinned unchanged across the move.
- **`console-arm-narrower-than-the-row`** (review 4293 F10): Table 2, AR6 and Task A4 say the console's arm answers the whole
  row. `ActView` is narrower, by design and in the safe direction: it leaves out, among others, `dissent`, `options`,
  `recommended`, `citedIds`, `probability`, `model`, `lane`, `stagedUntil`, `stagedOutcome`, the performer columns
  (`performerSession`, `performedAt`), the op columns, `actorIssuer`, `isolation`, `naturalKey`, `divergedAt` and `pushedAt`,
  and masks `reason` and `chosen` as well as `summary`, `why` and `overturnNote`. Any can be added later.

## 3. What was built

- **L0, `shared/overlordActs.ts`.** `ACT_OUTCOMES` (`overturned`, `superseded`, `concurred`), `ACT_SETTLED_STATES`, the read's
  window (30 days, 200 rows), `ActReadRow` (the five fields), `ActView`, `ActCheckView`, `ActReadAnswer`, `OverlordCallView`,
  `RunRecordOverlordCalls`. `shared/api.ts`: `unknown-act` and `not-overturnable` on `DIGEST_REFUSALS`' line; `shared/refusal.ts`
  their statuses. `shared/ledgers.ts`: `WaitingView.overlordCalls?` and `overlordCallsCleared?`.
- **L1, `server/src/coord/overlordActViews.ts`.** `actReadArm`, `actReadProjection`, `actViewOf`, `actIsCallForOperator`,
  `actCallClearedAt`, `overlordCallViewOf`, `ANSWER_ACT_KINDS`. **`server/src/coord/callsFor.ts`.** `callsFor` (the operator and
  run views), `operatorCallRows`, `operatorActsSince`, `actsInOf`.
- **L3.** `overlordActsStore.ts`: `setActOutcomeInTx` (the one writer of the four outcome columns, a compare-and-set on a settled
  row; it appends nothing in PR A, and its `'replay'` arm is the same function), `markActSeen` (the one writer of `seenAt`),
  `actsForProgramme`, `actRowById`, `answerActsIn`, `answerActsForRun`. `overlordRequestStore.ts`: `requestIdsOwnedBy`.
  `coordCallsStore.ts`: `bigCalls`, and `callsForOperator` now asks `callsFor.ts#operatorCallRows`.
- **L4, `server/src/coord/overlordActRoutes.ts`.** `GET /api/acts` and `POST /api/acts/:id/seen`, registered from `server.ts`;
  the read is in `MASKED_GET_ROUTES`. Waiting on you (`ledgersRoutes.ts#waitingViewOf`) and the run record read their calls
  through `callsFor`; the characterization suite, committed on `main`'s code first, passes unchanged.
- **The client.** `ccrc-api acts list --programme <slug>`; the console's `acts` and `markActSeen`.
- **The censuses.** The writers map (row and per-column), the auth gate's EXEMPT row and counts, the box-token census (lane
  source, `ACT_DOORS`), the doors table (`act-seen`, a `NOT_OVERLORD_DOORS` entry), the README and the instructions file, the
  client's row counts, the mutant sets and floors.

"Owns" is one column read by two readers in opposite directions, not two rules: `requestIdsOwnedBy` lists the ids whose `owner`
is the slug, and request ids A's owner reader (#3656, `overlordRequestStore.ts#requestOwnerOf`) answers one request's owner.
One case holds them to each other, added after the merge of `main` at `4566d9819c` (`overlord-acts-outcome.test.ts`, "agrees
with request ids A's owner reader"): for every slug, the ids the first lists are exactly the requests the second says that slug
owns, over requests routed, never routed and absent. It imports the second reader; it copies neither.

## 4. Known limits

1. **`overturn` and `measures` are null** on the console's arm, before PR B's `overturnableNow` and M4/M32 ship.
2. **The Overlord's half of `callsFor` is empty in W2**: no answer door ships before W3. Its cases run on fixture rows, and the
   run record's wiring runs on rows the real writer wrote (review 4293's round).
3. **No writer of the `effective` state exists in W2**, so the outcome writer's settled rule is exercised on `done` only (and
   refused on `pending` and `refused`). The listing's settled rule is held over every state, `effective` included, by a table.
4. **No act exists before `overlord-route-v1`**, so both doors refuse `capability-missing` on every build of today.
5. **The digest** still reads `bigCallsIn`; PR B moves it onto `callsFor`.
6. **The act read checks no ownership** (AR6, as the coordinator ruled on review 4293): a valid box token reads the five fields
   of any programme's acts, as the goals read does. An unknown programme answers `[]` and a malformed slug `bad-request`.
7. **On a dark box, a box-token holder that sends no header reaches the console's arm.** That is what dark means: the plan's
   sentence that a coordinator never gets the whole row while sign-in is dark holds only because `ccrc-api` always sends the
   token, which the token-first order then honours.
8. **The client verb is ungated until the route piece** (Task A5, as the plan has it): `ccrc-api acts list` is sent to a server
   that lacks `overlord-route-v1`, which answers `capability-missing`. The single prefix gate comes with the route piece's RV6.
9. **Waiting on you's act read has no case with a row in it.** No writer in the tree sets an act's `class` or `evidenceClass`,
   so no row the real writers can write is listed there. The one line of wiring is `ledgersRoutes.ts#waitingViewOf`'s
   `actsInOf(coord.answerActsIn(operatorActsSince(now), Number.MAX_SAFE_INTEGER))`; replacing it with `[]` stays green (measured,
   below). The coordinator tickets the case for the piece that first writes the class.
10. **The masks of `chosen` and `reason` are held at the deciders only.** The act writer writes neither column, so no route case
    can carry a credential in them through the real writer; `actViewOf` and `overlordCallViewOf` hold one mutant per mask.

## 5. Mutation rows

The seven L1 deciders join `MUTANT_SETS` (`server/test/sim/actReadsSets.ts`, cases in `server/test/actReadsCases.ts`), each at
floor 1. Every mutant is killed (the middle column is the first push's, the last review 4293's round's):

| Decider | Before | First push | Review round |
|---|---|---|---|
| `server/src/coord/overlordActViews.ts#actReadArm` | new | 8 of 8 | 8 of 8 |
| `server/src/coord/overlordActViews.ts#actReadProjection` | new | 8 of 8 | 8 of 8 |
| `server/src/coord/overlordActViews.ts#actViewOf` | new | 14 of 14 | 14 of 14 |
| `server/src/coord/overlordActViews.ts#actIsCallForOperator` | new | 9 of 9 | 11 of 11 (O10 every state but `pending` settled, O11 `effective` not settled) |
| `server/src/coord/overlordActViews.ts#actCallClearedAt` | new | 9 of 9 | 11 of 11 (A10, A11, the same two) |
| `server/src/coord/overlordActViews.ts#overlordCallViewOf` | new | none | 7 of 7 (one per mask: summary, why, chosen; the clear time always, never; the reason riding along; Seen and outcome times swapped) |
| `server/src/coord/callsFor.ts#callsFor` | new | 31 of 31 | 33 of 33 (F32 the run view's answers carry their Seen as a clear time, F33 any target kind but `item`). One equivalent left out: the `big` filter before `operatorCallRows`, whose predicates already answer "not in the group" for any other class |

By hand, each an edit of a scratch copy, run, then restored, never the work tree's file, all killed:
- The store (Task A1, step 6), against `overlord-acts-outcome.test.ts`: the `outcome IS NULL` compare-and-set dropped (2 red);
  the settled-state rule dropped (1 red); `overturnedAt` written for every outcome (3 red).
- The doors (Task A4, step 3), against `overlord-act-read.test.ts`: the two arms' projections swapped (6 red at `d3de5d3343`,
  measured again in review 4293's round: this line said 5, a count from before the first round's "given no box token" case;
  8 red on that round's suite); the read's capability check dropped (3 red); Seen's account-gate call dropped (4 red); the run
  record's field given to the token's arm (2 red). The arm chosen by the auth state instead of the token is `actReadArm`'s set
  above.
- Review 4293's round, each in a scratch worktree against the suites named: a failed owner read answered with no owned ids
  (`overlord-act-read` 2 red, case 5b); the run record's act read replaced by `[]` (2 red, case 8d); the window at thirty-one
  days (2 red, case 5c); the cap at two hundred and one (1 red, case 5d); `effective` dropped from `ACT_SETTLED_STATES` (the
  `actIsCallForOperator` and `actCallClearedAt` sets red at their baseline, `calls-for` 1 red). Waiting on you's act read
  replaced by `[]` stays green on `overlord-act-read` 38, `ledgers-operator-routes` 87 and `calls-for-characterization` 3: known
  limit 9.

## 6. The censuses, before and after

Re-derived from `main` at `3eeff5c5d6`, by the suites themselves:

| Count | Before | After |
|---|---|---|
| Routes the auth gate's scan finds | 347 | 349 |
| Its HTTP half | 344 | 346 |
| Gated | 224 | 225 |
| Exempt-HTTP | 120 | 121 |
| Files registering routes | 35 | 36 |
| Box-token lanes in all (README, `gate.ts`) | 109 | 110 |
| Machine lanes (`gate.ts`) | 106 | 107 |
| `ccrc-api` ROUTES rows | 105 | 106 |
| The doors table's rows (`overlordDoors.ts`) | 39 | 40 |

Other pieces add routes too, so these move again in the renumbering merge at landing.

Re-derived again in review 4293's round, on the merge with `main` at `4566d9819c`: between `3eeff5c5d6` and `4566d9819c`, `main`
changed none of the files that carry these counts (the auth gate's suite and `gate.ts`, the box-token census, the README and
the instructions file, the client and its two suites, the doors table and its census, `coord-token`), and on the merged tree
each of those suites passes with the figures above unchanged. The coord-token call sites stay 20.

## 7. Proof

Each file alone through the fleet test wrapper, fixture homes only. Green: the four new suites (`overlord-acts-outcome` 17,
`calls-for` 31, `calls-for-characterization` 3, `overlord-act-read` 38: the counts at the tip of review 4293's round, section 9;
the first push held 16 and 31); the act store's and act rows' suites
(`overlord-acts-store`, `overlord-acts`, `overlord-act-writers`, `overlord-act-catalogue`, `overlord-act-compensators`); the
request store's; the call record's (`coord-calls`, `coord-calls-store`, `coord-calls-route`); the run record's; the digest's
(`digest`, `digest-routes`); the Waiting screen's server suites (`ledgers-operator-routes`, `ledgers-frame`); `auth-gate`,
`box-token-census`, `overlord-doors-census`, `overlord-rung-cells-characterization`, `secret-mask`; the `rings/` directory and
`coord-policy-rings`; the `single-definition/` directory whole (the writers map and the coordination handle census among it);
`growth-check`, `growth-caps`; `ccrc-api`, `ccrc-api-closed`, `coordinator-skill`; the docs guards (`anchors`, `citations`,
`dtbd`, `docs-grammar`, `topology-clean`, `deviation-refs` after a fetch of `main`). Both server type checks: `tsconfig.json`
whole, clean; the tests project whole was killed by the test slice's memory cap (exit 137), so it ran narrowed to the changed
test files, clean. The console's type check, clean.

## 8. Fix round 1 (the first push's own fast run)

The first push (`a7d97eb1d7`) redded three server tests, all of this piece's making, in census suites the first proof had not
run: `coord-token` (a second ask of the token in the run record's handler, 20 call sites to 21), `mail-routes` (the outcome
writer's word `not-settled` declared nowhere) and `sequence-stamp-census` (the act table's entry lacked the two column writers).
The cause in one line: the proof ran the censuses the plan named, not every suite that reads coordination source for words or
counts. What changed:
- **The run record measures the credential once.** Its `onRequest` asks the token once, gates as before, and records
  `actReadArm`'s answer for the handler (a `WeakMap` local to the registration), so there is one measured credential and one pure
  decision, and the call-site count stays 20.
- **The outcome writer's answers are declared** in L0 (`ACT_OUTCOME_SET_MAP`), admitted by `isActKebab` with the outcome words,
  and `ActOutcomeSet` derives from the list.
- **The stamp census** lists `setActOutcomeInTx` and `markActSeen` as writers that change no state word.
- **A defect found while making the ask one** (slug `unconfigured-token-lets-the-session-decide`): `checkMailToken` answers
  `unconfigured` on a server given no box token whatever the header, and `actReadArm` read that as `unauthenticated`, so a dark
  box with no box token refused the console's arm. `unconfigured` now lets the session decide, as with no header; only `bad`
  refuses. A route case pins it (red on the old decider, green on the new), and the decider's mutant set re-measured: 8 of 8.
- The fixtures' operator-like sentence names no person.

Run alone before the second push, the whole census family: `mail-routes`, `coord-token`, `sequence-stamp-census`,
`consolidation-census`, `consolidation-path-guard`, `box-token-census`, `auth-gate`, `row-revisions`, `overlord-doors-census`,
`overlord-gate-census`, `overlord-other-lanes-census`, `approval-census`, `registry-refused-census`, `workspace-refusal-census`,
`run-binding-census`, `run-session-census`, `landing-entry-census`, `watcher-quiet-census`, every census directory
(`census-kernel`, `census-w2` to `census-w5`, `census-w7`, `census-w8`), `rings/`, `single-definition/`, `growth-check`,
`growth-caps`, the floors, and this piece's own suites; all green but the floors' two `mood.ts` sets below.

`mutation-floors`: every set of this piece is killed whole; the suite's two `pwa/src/face/mood.ts` sets fail their baseline on
the test box with `Cannot find package '@ccrc/ui'` (the box's checkout resolves no design-system package), which this change
does not touch.

## 9. Review 4293's round

Review 4293 read `d3de5d3343` and found no behaviour defect; the coordinator ruled the round (call 2174): proofs around the
deciders, true sentences, one merge of `main` and the two-reader case. Each item, with its file and case:

| Item | What | Where |
|---|---|---|
| F1 | A failed owner read answers `unmeasured` (502) on both arms, never an empty list | `overlord-act-read.test.ts` 5b (the requests table dropped) |
| F2 | The Overlord's answers on Calls made for you masked, one mutant per mask, `chosen` included | `actReadsCases.ts#overlordCallViewOfCases`, the `overlordCallViewOf` set in `sim/actReadsSets.ts` (C1 to C7), its floor at 1 |
| F3 | The run record's wiring with rows the real writer wrote: listed for the console, never for the box token | `overlord-act-read.test.ts` 8d (dark and armed); Waiting on you is known limit 9 |
| F4 | The thirty-day window, its start included, and the two-hundred-row cap at one over | `overlord-act-read.test.ts` 5c (both arms), 5d |
| F5 | The settled rule over every act state, `effective` included | `actReadsCases.ts#SETTLED_BY_STATE`, in both window deciders' cases; mutants O10, O11, A10, A11 |
| F6 | The run view's two survivors killed | `actReadsCases.ts` callsFor cases "carries no clear time" and "only a run target names the run"; mutants F32, F33 |
| F7 | The note's counts | sections 5 and 7 |
| F8 | The instructions file: the act read asks the token first, by design | `CLAUDE.md`, the sentence after the dual-credential list |
| F9 | The move commit's new fields | slug `move-commit-carried-the-new-fields` |
| F10 | The console's view is narrower than the row | slug `console-arm-narrower-than-the-row`; `overlordActViews.ts`, the README, the client's comment |
| Rulings | No ownership check, the dark box, the ungated verb, the Seen class's precedent | known limits 6 to 8; slug `seen-verb-class-view` |
| Merge | `main` at `4566d9819c`, once | one conflict, `server/test/sim/mutation-floors.test.ts`: both sides' sets kept, as its holder approved |
| Two readers | `requestIdsOwnedBy` held to `requestOwnerOf` | `overlord-acts-outcome.test.ts`, "agrees with request ids A's owner reader" (red on a reader that also lists unrouted requests) |

Every held file went by packet first and was applied as approved: the floors test's merge resolution, the floors file's one
line, the instructions file's sentence and the client's comment.

Run alone on the merged tree, each file or directory by itself through the fleet test wrapper, all green: `mail-routes` 62,
`coord-token` 44, `sequence-stamp-census` 8, `consolidation-census` 33, `box-token-census` 94, `auth-gate` 441, `secret-mask` 98,
`writers-map` 53, `row-revisions` 27, `growth-check` 63, `growth-caps` 12; every other `*-census` suite of the server (25 files);
the census directories (`census-kernel`, `census-w2` to `census-w5`, `census-w7`, `census-w8`), `rings/` 135 and
`single-definition/` 1733; `overlord-act-read` 38, `calls-for` 31, `calls-for-characterization` 3, `overlord-acts-outcome` 17;
the floors' seven act reads sets with the two checks that the floors and the sets agree and that no floor fell; `ccrc-api` 424,
`ccrc-api-closed` 52, `coordinator-skill` 291, `overlord-rung-cells-characterization` 3, `consolidation-path-guard` 6; the docs
guards (`anchors`, `citations`, `dtbd`, `docs-grammar`, `topology-clean`, and `deviation-refs` after a fetch of `main`). The
server's type check whole, the tests project's narrowed to the changed test files (the whole one meets the slice's memory cap),
and the console's, each clean.

## 10. The landing merges (review 4323 accepted)

Two merges of `main`, each keeping both sides, each count re-derived from the census on the merged tree:

| Count | `00c22730f0` | first merge | `64fdbe6e92` | second merge |
|---|---|---|---|---|
| routes scanned | 348 | 350 | 349 | 351 |
| HTTP half | 345 | 347 | 346 | 348 |
| gated | 225 | 226 | 226 | 227 |
| exempt-HTTP | 120 | 121 | 120 | 121 |
| route files | 35 | 36 | 35 | 36 |
| box-token lanes | 109 | 110 | 109 | 110 |
| machine lanes | 106 | 107 | 106 | 107 |
| client rows | 105 | 106 | 105 | 106 |
| door rows (not doors) | 39 (13) | 40 (14) | 40 (13) | 41 (14) |
| coord-token call sites | 20 | 20 | 20 | 20 |

The second merge brought #3759 (act rows A3): the act writer refuses an allow the may-act decider did not mint. So the two
suites that write acts, `overlord-act-read` and `overlord-acts-outcome`, now mint each write's allow through `allowFor`
(`server/test/actCases.ts`), as the store's own suite does. `AllowAsk` gained two optional fields, `answer` and `statedEntry`,
defaulting to what was hard-coded before, so an answer act and `state-a-fact` can be minted too. The answer kinds carry
`acknowledge` as their question's effect, a fixture choice.

Since #3759 the writer widens only into the act's own programme. The read's widened arm still matters for a row an older build
wrote, which the schema still allows. The outcome suite's widened row is therefore a real widening through the writer, its
widened programme then moved by one `UPDATE`, standing for that row (the coordinator's yes). Hand mutant: with the read's
widened arm off, that case alone goes red, so it is the arm's only guard.

## Corrected on the programme's ledger PR after review 4323 (2026-11-29)

The second review (round 2, narrow, at f2fbf5e573) found nothing that held the landing (call 2241). These wording points
are corrected here:

- F2: section 2's `act-row-by-id-for-seen` no longer says Seen answers "the whole row"; it answers the console's view of it.
- F3: section 7's counts now read 17 and 38 (the tip's), with the first push's 16 and 31 named as such.
