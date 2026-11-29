# Overlord W2, the decision model's state reads for a message and a mail: the task note

Run 4243, wave 268, ticket `decision-model-state-reads-for-message-and-mail`. Dispatched by the coordinator's call 2073, which
also carries the ruling this piece builds; fix round 1 is review 4252, ruled in call 2098. Plans read:
`docs/superpowers/plans/2026-11-16-overlord-w2/w2-decision-model.md` (question 7, Tasks 8 and 9) and `w2-label-queue.md` (LQ6,
LQ10, LQ11); the label queue's note, `w2-label-queue-a.md` (Known limits, What PR B reads). This note is what the ledger should
learn; no plan, spec or ledger text is edited here. No deviation number was allocated, so departures are named by slug below.

## In short

- The decision model's anchor-set lane can now rebuild a labelled case on the two readback rows (`readback.omits`,
  `readback.adds`) from its operator message and its mail. Before this, every such case answered `unresolvable`, so the label
  queue's labels on those rows admitted nothing.
- **One lane reader, bounded** (the ruling): one adapter file, `server/src/operatorModel/decisionStateReads.ts`, is the only caller
  of the private store's by-id read outside a route handler, held by name in the operator-message census, which also forbids it
  the console.
- **Never a private-state row on a hosted host.** The lane asks `decisionModel.ts#privateStateHosted` before any read; there the
  reader is never called.
- **An off-the-record message is never a source.** Its case is left out whole, and none of its text is returned. As built, the by-id read selects the text and the
  off-the-record fact in one answer (the store has no text-free reader that carries the fact), so the text is in the adapter's
  memory for one call; it reaches no answer, log, throw or request (review 4276 F1, a reading of call 2098).
- **The port keeps every distinction.** `DecisionStateReads` answers the fields, `unresolvable`, `off-record` or `unmeasured`. The
  lane leaves the three words out of admission, leaves out a case the ask would refuse for its size, and counts the four apart.
- No door, route, gate row, migration, count line or shared word.
- **What a running box gains at merge: nothing**, until the operator switches a readback row to shadow on a host that is not
  hosted. Every row still ships `off`.
- **No dependence on the coding harness.** It reads the product's own two stores (the private store and coord.db), on a lane the
  server schedules.

## What was built

| Piece | Where | What |
|---|---|---|
| The port's answers | `server/src/coord/decisionModelPort.ts#DecisionStateReads` | `unresolvable`, `off-record` and `unmeasured` (`DecisionStateMiss`), declared by the consumer with their failure contract and precedence: never throws, and no answer but the fields carries text. |
| The host rule | `server/src/coord/decisionModel.ts#privateStateHosted` | Index Q10's rule as a table over `DECISION_HOST_KINDS`, so a new kind is a compile error until it is classified. `planDecision`'s row 5 asks it, and the lane asks it before a read. |
| The size rule | `server/src/coord/decisionModel.ts#decisionCaseOverSize` | Whether the ask would refuse a case for its size: the case's own state or any of its canary states, encoded as the ask encodes it, refused `over-size` by the encoder (a field over its cap, or the request over its byte cap). Only the caps that exist. |
| The canary's perturbation, moved | `server/src/coord/decisionModel.ts#decisionPerturbed` | Was a function of the lane; now pure in L1, so the lane and the size rule perturb one way. |
| The adapter | `server/src/operatorModel/decisionStateReads.ts#privateStateReadsOf` | A message through the private store's by-id read (its text and its off-the-record fact, from one answer), a mail through the coordination store's one-row mail read (`mailOrigin`, the reader the label card door uses). Which refs need a read comes from `labelQueue.ts#cardRefNeeds`. Every case that cites no message and no mail goes to the inner reader unchanged. |
| The composition | `server/src/index.ts` | `decisionStateReads = privateStateReadsOf(operatorModel.store, coord, inlineStateReads)`, given to `deps.decisions.states`. The inline reader is unchanged and still serves inline fields and programme refs. A lane case pins this line. |
| The lane | `server/src/coord/decisionModelLane.ts` (`rebuiltCases`) | Reads the host and asks `privateStateHosted`; reads nothing for a private-state row on a hosted host, nor for any row once the host has gone. Two lines, counts only: `<n> labelled case(s) not read (host <kind>), left out`, and `<n> labelled case(s) left out (<a> unresolvable, <b> off the record, <c> unread, <d> over size)`. |
| The census | `server/test/operator-message-readers.test.ts` | Rule 5: `LANE_READERS`, one entry, both ways, with a control that reds a second lane reader in the store's directory, and a listed lane reader names no `console`, with controls. Rules 1 to 4 and their controls are unchanged. |

### The adapter's answers

| The case's refs | Answer |
|---|---|
| Every ref read, and none absent | the fields: the message's text, the mail's body, programme refs as their slug, then any inline field |
| A message or a mail with no row | `unresolvable`, whatever another ref answered; the loop returns at the first absent ref, so refs after it are not read |
| An id that is not one, or a name the row does not cite | `unresolvable`, with no read |
| A goals version beside a message (`scope.widens`) | `unresolvable`, with no read, as before |
| A message sent off the record | `off-record`, unless a ref is proven absent; the case is left out whole, never in part |
| No private store, a store fault, a throw (message or mail) | `unmeasured`, unless a ref is absent or off the record: never counted as unresolvable, never admitted |
| No message and no mail cited | the inline reader's answer, unchanged |

`unresolvable` is the port's word for three things: a ref proven absent, a ref this build cannot parse, and a ref kind with no reader.
The lane's line calls it that, never "gone".

## Where the text goes, and where it never goes

- The text lives only in the fields the adapter returns to the lane's rebuild, and in the request the existing ask makes of a host the
  rule allows.
- It is never stored: a maintenance answer is never a record (`decisionModelAsk.ts`), and a private-state record keeps no inline
  fields anyway.
- It is never logged, printed or thrown: the adapter drops a store's reason and a thrown value, names no console (the census), and
  the lane's lines hold counts only.
- The marker cases (`decision-model-lane.test.ts`, the last describe) use one marker per store and kind. A pass on a local host
  sends the message marker and the mail marker to the host; neither is in any coord.db table but the mail's own, in any log line, in
  any console call (the six logging methods spied: log, info, warn, error, debug and trace) or in the test's title. A second case makes both stores throw with their markers in their
  messages: both reads are tried for every case, every case is unread, the pass resolves, and no log line or console call holds a
  marker. A third plants an off-the-record marker: its case is left out and counted, and the marker is in no answer, request, log
  line, console call, thrown value or table. A fourth, on a hosted host, spies on both real stores: no read at all.

## The pin on the label store

`labelQueueStore.ts#labelRefFactsOf` also calls the one-row mail read, and keeps only whether a row came back. Nothing pinned
that it discards the body. `decision-state-reads.test.ts` now does: a mail ref answers one word, the marker body is not in its
answer, and a mail read that throws with the body in its message answers `unmeasured`.

## Known limits

- **A rebuilt readback case lacks `doneTest`.** The readback rows keep no inline fields in a record (a private-state row's
  `inline` is null, decision model question 7), so the optional `doneTest` fact is not in a rebuilt case. The model is asked on
  the request and the readback alone. Not fixed here (a known limit on main).
- **`scope.widens` still rebuilds nothing.** Its `goals` ref is a goals version, which has no reader (ticket
  `label-card-goals-version-reader`).
- **A lost private store file reads as absent, not unread.** The store opens a missing file as a fresh empty database that reads as
  coherent, so every message then answers a measured absent and the lane counts its case `unresolvable`. That is the store's case,
  not this piece's. A store that is closed, faults or throws answers `unmeasured`, as built.
- **A rebuilt case the ask refuses as `missing-field` is not counted as over size.** An empty mail body or empty message text
  makes the ask refuse the case, and `decisionCaseOverSize` counts only `over-size` by design, so such a case could stall its
  row's admission each pass. No producer writes a message or mail ref into a record yet, and an empty message cannot be stored,
  so it cannot happen today; the piece that first writes such refs owns it (review 4276, dropped by the refute pass).
- **What the census cannot see of a console.** Its console rule matches an identifier named `console`; `globalThis['console']`,
  `process.stdout.write` and a logging helper the adapter imports pass it. The adapter's imports contain none, and the one
  console call on its path, in the ask, carries no text (review 4276 F3).
- **A mail of another programme is readable by id.** No record carries a mail ref yet; the rule for which mail a row may name belongs
  to the piece that first writes such records (the coordinator has ticketed it as that piece's duty, call 2098). The label card door
  reads the same way.

## Departures, by slug

- `hosted-check-factored`: the brief asks the lane to use "the one decider that already skips a private-state row on a hosted
  host". That rule was a line inside `planDecision`, which needs a whole plan input. It is factored into `privateStateHosted`, which
  row 5 calls, and since review 4252 F5 it is a table over the host kinds. The arming door's row 4 (`decisionLines.ts#decideRowArm`)
  keeps its own copy of the rule, as on main: the line decider is not touched by this piece (the brief), so the serve and lane rule is
  written once and the arming rule once more there.
- `port-answers-widened`: the plan's `DecisionStateReads` answers the fields or `unresolvable`. This piece adds `unmeasured` (the
  brief) and `off-record` (call 2098), as `DecisionStateMiss`, declared in the consumer's port file.
- `lane-lines`: the lane's one line becomes two. `not read (host <kind>)` when the host bars the row's private state or cannot be
  read; otherwise one count line of the four kinds left out. The case on main that pinned the old line now expects the new one.
- `no-host-reads-nothing`: a host that cannot be read when the cases are rebuilt (it changed since the pass began) reads nothing
  for any row, said in the `not read (host none|unreadable)` line. No ask could be made then anyway. A lane case pins both words.
- `over-size-left-out`: review 4252 F3. A rebuilt case the ask would refuse for its size is left out and counted; the rest of the row
  goes on, so one long message no longer stalls a row's admission every day.
- `opaque-ids-moved`: the count of opaque ids a request draws (`DECISION_OPAQUE_IDS`, 16) moved from the ask into
  `decisionModel.ts`, so the size rule encodes with ids of the same length. The ask reads it from there; no number changed.
- `perturbation-moved`: the canary's perturbation moved from the lane into `decisionModel.ts#decisionPerturbed`, unchanged.
- `cross-context-pure-import`: the adapter (C11, L3) imports `cardRefNeeds` from `labelQueue.ts` (C5, L1), a pure function,
  inward. It is the label queue's own departure, extended by one importer. `labelQueue.ts`'s header is not edited here.
- `own-fold-not-the-card-fold`: review 4252 F11. The adapter shares the card's parser, not its fold (`labelCards.ts#cardFieldsOf`):
  the card folds texts read beforehand, in L1, and answers a skip word with its reason, while the adapter reads as it goes, must
  return no text once a ref is off the record, and its port forbids a reason.
- `mail-table-wording`: the first commit's message says the text is in "no coord.db table"; what holds, and what the test and this
  note say, is no coord.db table but the mail's own, where the body lives. The lane has no mail-sending path.
- `departures-in-the-task-note`: as the brief says.
- `lane-test-redone-through-the-editor`: in the first round, one block of the lane test was first appended through a shell
  here-document. It was reverted with `git checkout` and written again through the editor tools before any commit. No committed
  text came from a script.

## Mutation rows

Committed sets (re-run by the floors suite, floor 1 each, none lowered):

| Set | Mutants | Before this round | After |
|---|---|---|---|
| `decisionModel.ts#planDecision` (`DECISION_PLAN_SET`): the host rule: any row on a hosted host; a zero-retention host barred too; never; every private-state row; a hosted host served | DM-PLAN-20 to -24 | four, over the old one-kind line, killed (round 1) | 5/5 killed over the table; the set at 24/24 |
| `decisionModel.ts#decisionCaseOverSize` (`DECISION_CASE_SIZE_SET`, new key): no canary states; never over size; a missing field counted over size; the encoder's byte cap dropped; the perturbation drops its newline; only the first override | DM-SIZE-1 to -6 | none (new) | 6/6 killed |
| `decisionStateReads.ts#privateStateReadsOf` (`DECISION_STATE_READS_SET`, new key, judged by `decisionStateReadsCases.ts`): the nine hand mutants of round 1, plus the off-the-record fact ignored, off the record yielding to an earlier unread, off the record returning before an absent, an absent ref read as unread | SR-1 to SR-13 | SR-1 to SR-9 by hand only (round 1, 9/9) | 13/13 killed, committed |

By hand (the runner cannot take them: the lane's cases are inline `describe` and `it` bodies in a test file, which the runner does not
load as a module, and a census is a test file too; a designation set could open a fixture coord.db, so that was not the obstacle):

| Where | Mutant | Before | After |
|---|---|---|---|
| The lane | the hosted check dropped | survives main's own no-send case (round 1) | killed by the two spy cases |
| The lane | every row barred on a hosted host | | killed by the not-private hosted case and the screen case |
| The lane | unread folded into unresolvable; unread left out uncounted | | killed by the unread count case and the fault marker case |
| The lane | an unreadable host is read (review 4252's M2) | survived, 42/42 green (review 4252) | killed by the no-host case |
| The lane | the size check dropped | | killed by the size case |
| The lane | off the record folded into unresolvable | | killed by the off-the-record marker case |
| The adapter | prints the message text on the console at debug (review 4252's M4) | survived, 54/54 green (review 4252) | killed by the census (rule 5's console scan and its control) and by the two lane marker cases that spy the console |
| The census | every store-directory caller counted as listed; no caller recorded | | killed (round 1) |

## The held files

`server/src/index.ts`, the census and `server/test/sim/mutation-floors.json` were held by the chat B worker (#3632). Each was
edited only after its yes to the exact diff: round 1's packet (sha256 `4c9841ab…`) for the composition and rule 5, and fix round
1's packet (sha256 `f1976d5b…`) for the comment, the console rule and the two floor keys. One seam remains for whoever lands
second: chat B adds a reply boot import between the `citedMessagesForBoot` import and `readPrivateNameList` in `index.ts`, beside
this piece's `privateStateReadsOf` import. Keep both, and keep both sides' floor keys.

## Corrected on the programme's ledger PR after review 4276 (2026-11-29)

The second review (round 2, narrow, at 6a4f0353d6) was accepted with a LAND call (call 2126). These wording points are
corrected here:

- "Never read for a rebuild" is what was built as "never returned": the text is selected with the fact in one answer and
  returned to nothing (F1).
- "Every method spied" now names the six logging methods, and the census's blind spots are a Known limit (F3).
- The adapter's answers say the loop stops at the first absent ref, as the code does (F4). The code's doc comment ("Every ref is
  read") is code and is not edited here.
- The hand mutants' reason is that the cases are inline test bodies, not that they need a fixture coord.db (F5 d).
- A Known limit names the `missing-field` case the size rule does not count.
- Not folded: F2 (the off-the-record test's truthiness) is code; the header now says only an exact `false` lets text through.
  F5 a to c are test gaps.
