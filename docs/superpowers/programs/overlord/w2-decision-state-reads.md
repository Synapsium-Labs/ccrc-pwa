# Overlord W2, the decision model's state reads for a message and a mail: the task note

Run 4243, wave 268, ticket `decision-model-state-reads-for-message-and-mail`. Dispatched by the coordinator's call 2073, which
also carries the ruling this piece builds. Plans read: `docs/superpowers/plans/2026-11-16-overlord-w2/w2-decision-model.md`
(question 7, Tasks 8 and 9) and `w2-label-queue.md` (LQ6, LQ10, LQ11); the label queue's note, `w2-label-queue-a.md` (Known
limits, What PR B reads). This note is what the ledger should learn; no plan, spec or ledger text is edited here. No deviation
number was allocated, so departures are named by slug below.

## In short

- The decision model's anchor-set lane can now rebuild a labelled case on the two readback rows (`readback.omits`,
  `readback.adds`) from its operator message and its mail. Before this, every such case answered `unresolvable`, so the label
  queue's labels on those rows admitted nothing.
- **One lane reader, bounded** (the ruling): one adapter file, `server/src/operatorModel/decisionStateReads.ts`, is the only caller
  of the private store's by-id read outside a route handler, held by name in the operator-message census.
- **Never on a hosted host.** The lane asks `decisionModel.ts#privateStateHosted` before any read; on a hosted host the reader is
  never called.
- **The port keeps every distinction.** `DecisionStateReads` answers the fields, `unresolvable` (gone, or no reader) or the new
  `unmeasured` (the read could not be made). The lane leaves both words out of admission and counts them apart.
- No door, route, gate row, migration, count line or shared word.
- **What a running box gains at merge: nothing**, until the operator switches a readback row to shadow on a host that is not
  hosted. Every row still ships `off`.
- **No dependence on the coding harness.** It reads the product's own two stores (the private store and coord.db), on a lane the
  server schedules.

## What was built

| Piece | Where | What |
|---|---|---|
| The port's second answer | `server/src/coord/decisionModelPort.ts#DecisionStateReads` | `unmeasured` beside `unresolvable`, declared by the consumer with its failure contract: never throws, and no answer but the fields carries text. |
| The decider, factored | `server/src/coord/decisionModel.ts#privateStateHosted` | Index Q10's rule, written once. `planDecision`'s row 5 asks it, and the lane asks it before a read. |
| The adapter | `server/src/operatorModel/decisionStateReads.ts#privateStateReadsOf` | A message through the private store's by-id read, a mail through the coordination store's one-row mail read (`mailOrigin`, the reader the label card door uses). Which refs need a read comes from `labelQueue.ts#cardRefNeeds`, the one parser of a record's refs. Every case that cites no message and no mail goes to the inner reader unchanged. |
| The composition | `server/src/index.ts` | `decisionStateReads = privateStateReadsOf(operatorModel.store, coord, inlineStateReads)`, given to `deps.decisions.states`. The inline reader is unchanged and still serves inline fields and programme refs. |
| The lane | `server/src/coord/decisionModelLane.ts` (`rebuiltCases`) | Reads the host, asks `privateStateHosted`, and reads nothing for a private-state row on a hosted host (nor for any row once the host has gone). Then one log line of counts: `<n> labelled case(s) unresolvable, <m> unread, left out`, or `<n> labelled case(s) not read (host <kind>), left out`. |
| The census | `server/test/operator-message-readers.test.ts` | Rule 5: `LANE_READERS`, one entry, both ways, with a control that reds a second lane reader in the store's directory. Rules 1 to 4 and their controls are unchanged. |

### The three answers

| The case's refs | Answer |
|---|---|
| Every ref read | the fields: the message's text, the mail's body, programme refs as their slug, then any inline field |
| A message or a mail with no row | `unresolvable`, whatever another ref's read answered (absent outranks unread) |
| An id that is not one, or a name the row does not cite | `unresolvable`, with no read |
| A goals version beside a message (`scope.widens`) | `unresolvable`, with no read, as before |
| No private store, a store fault, a throw (message or mail) | `unmeasured`: never counted as gone, never admitted |
| No message and no mail cited | the inline reader's answer, unchanged |

## Where the text goes, and where it never goes

- The text lives only in the fields the adapter returns to the lane's rebuild, and in the request the existing ask makes of a
  local or zero-retention host.
- It is never stored: a maintenance answer is never a record (`decisionModelAsk.ts`), and a private-state record keeps no inline
  fields anyway.
- It is never logged or thrown: the adapter drops a store's reason and a thrown value, and the lane's line holds counts only.
- The marker cases (`decision-model-lane.test.ts`, the last describe) plant a marker in three messages of a real private store and
  three mail bodies of the rig's coord.db, then run a pass on a local host. The marker reaches the host's requests, and is in no
  coord.db table but the mail's own, in no log line and in no test title. A second case makes both stores throw with the marker
  in their messages: every case is unread, the pass resolves, and no log line holds it. A third, on a hosted host, spies on both
  real stores: no read at all.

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
- **A private store that is absent or cannot be read** makes every readback case `unmeasured`, counted on each pass.

## Departures, by slug

- `hosted-check-factored`: the brief asks the lane to use "the one decider that already skips a private-state row on a hosted
  host". That rule was a line inside `planDecision`, which needs a whole plan input. It is factored into `privateStateHosted`, which
  row 5 now calls, so the rule stays written once. Row 5's mutants (DM-PLAN-3 and DM-PLAN-6) follow the new line, and four mutants
  of the factored rule join the same set (no new floor key). The arming door's row 4 (`decisionLines.ts`) keeps its own copy of the
  rule, as on main. It is not touched here.
- `no-host-reads-nothing`: a host that cannot be read when the cases are rebuilt (it changed since the pass began) reads nothing
  for any row, counted in the same line. No ask could be made then anyway.
- `cross-context-pure-import`: the adapter (C11, L3) imports `cardRefNeeds` from `labelQueue.ts` (C5, L1), a pure function,
  inward. It is the label queue's own departure, extended by one importer. `labelQueue.ts`'s header is not edited here.
- `log-line-format`: the lane's one line gains the unread count (`…, <m> unread, left out`). The case on main that pinned the old
  line now expects `0 unread`.
- `departures-in-the-task-note`: as the brief says.
- `lane-test-redone-through-the-editor`: one block of the lane test was first appended through a shell here-document. It was
  reverted with `git checkout` and written again through the editor tools before any commit. No committed text came from a script.

## Mutation rows

| Where | Mutants | Before | After |
|---|---|---|---|
| `decisionModelSets.ts#DECISION_PLAN_SET` (`privateStateHosted`): any row on a hosted host; a private-state row on any host but local; never; every private-state row | 4 (DM-PLAN-20 to -23) | none (new) | 4/4 killed, the set at 23/23, floor 1 kept |
| The adapter, by hand: an absent message read as unread; a message throw read as absent; no mail store read as absent; an absent mail read as unread; a mail throw read as absent; a no-reader or malformed case handed to the inner reader; the first unread returning before an absent; an unread case answering its partial fields; the dispatch to the inner reader inverted | 9 | none (new) | 9/9 killed by `decision-state-reads.test.ts` |
| The lane, by hand: the hosted check dropped (only no host bars); every row barred on a hosted host; unread folded into gone; unread left out uncounted | 4 | the first survives main's own case (a private-state row on a hosted host is not asked: no send, so it cannot see a read) | 4/4 killed: the first by the two spy cases, the second by the not-private hosted case and the screen case, the last two by the unread count case and the marker fault case |
| The census, by hand (after the holder's yes): every store-directory caller counted as listed; no caller recorded | 2 | none (new): on main the store's directory is exempt whole, so a second lane reader passes | 2/2 killed: the first by the planted second lane reader, the second by the both-ways case and the control |

## The held files

`server/src/index.ts` and the census were held by the chat B worker (#3632). Both were edited only after its yes to the exact
diff (sha256 `4c9841ab…`). One seam remains for whoever lands second: chat B adds a reply boot import between the
`citedMessagesForBoot` import and `readPrivateNameList` in `index.ts`, beside this piece's `privateStateReadsOf` import. Keep both.
