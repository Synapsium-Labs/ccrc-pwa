# Overlord W2 overlaps, PR B: build notes

What the ledger should learn from PR B of
[`w2-overlaps.md`](../../plans/2026-11-16-overlord-w2/w2-overlaps.md) (Tasks 5 to 7), run 4274. Departures are by slug; the
coordinator mints the numbers. The plan is a snapshot of 2026-11-16: where `main` differs, `main` rules, and the difference is
recorded here.

**No dependence on the coding harness.** This piece is the server's own lane (the overlaps arm), its own ask (the decision
model's one caller) and its own door (`POST /api/programme-pairs/:key/rule`); nothing in it reads or drives Claude Code.

## What this PR ships, and what follows

The coordinator split the work in two stages. Stage 1 (Tasks 6 and 7) is built on `main` at `3eeff5c5d6` alone. The
coordinator then ruled (call 2129) that this PR ships Tasks 6 and 7 as the first part: the ask in shadow and the ruling door.
Task 5 (the `server` sender and one mail per new episode) leaves this run. It waits for request ids B, which creates the push
word map for system senders and the record-only predicate in the sender map's file, and it comes in its own PR.

## Step 0: main against each task (measured at `3eeff5c5d6`, 2026-11-28)

- **Task 6, the ask.**
  - The one caller is `server/src/coord/decisionModelAsk.ts#gatherDecisions(deps, ask)`. It takes rows, each row's state
    (`fields`) and its ref fields (`refs`); it has no key argument. A record is keyed by row, revision, host, model, line and
    the SHA-256 of the state, and a second ask of the same state reuses that record without calling the model. So the
    plan's key `pair:<key>#<episode>` rides in the state, as the row's `signal` fact (`ask-key-rides-the-signal`).
  - The row's fields on `main` (`shared/decisionModel.ts`, `goals.conflict`): `a` and `b`, quoted, ref kind `programme`, and
    `signal`, a fact. The plan says "the state: both programmes' goals"; the arm sends each programme's `inShort` and its
    `doneWhen` lines as `a` and `b`, and the slugs as the refs.
  - The row's state is read through `DecisionAskDeps.arming(row)`, whose store reads an unreadable advice row as `off`
    (`decisionModelStore.ts#decisionRowSideOf`, review 2418 F4). `goals.conflict` is an advice row, so "an unreadable state
    means no call" is the store's fold; a throw from the read is read as unreadable by the arm too.
  - `applyPairMoves` answers the ids it opened in the order of `moves.open`; `overlapsPass` discarded them. The arm now reads
    which goal-conflict episodes the pass opened from `moves.open` itself (the episode and the sighting are there).
  - The watcher's `sweepOverlaps` passes no decision deps on `main`; `deps.decisions.ask` is wired in `index.ts`.
- **Task 7, the door and the read.**
  - The rank door on `main` takes its actor through the identity port, `consoleSubject(deps.identity.console(...))`
    (gates A), not `deps.authEnabled ? deviceActor(...) : 'flag-off'` as the plan quotes. The ruling door copies `main`
    (`ruling-actor-through-the-identity-port`): dark it records `flag-off`, signed in the device's actor.
  - `shared/programmeFacts.ts` already holds `StandingPairWire`, `PairRateWire`, `PAIR_RATE_WEEKS` and the choice table
    (PR A). The choice table's `conflict` column is typed `boolean | null` and is a boolean on all three choices, so no
    choice gives no label (`choice-conflict-column-is-boolean`). The label is read through that column as `main` has it.
  - `LEDGER_ROUTE_REFUSALS` is not one of the Overlord's groups that `single-definition/refusal-table.test.ts` holds to Table
    11.6, and `codeOnly` may only shrink against the merge base. So the two new words need no row in
    `refusal-table.data.json` (`pair-words-need-no-table-row`), and that file is not edited.
  - The kebab census in `mail-routes.test.ts` admits no ledger route word, so the door names its two words through
    `LEDGER_ROUTE_REFUSALS` and the suite needs no edit; a literal `'pair-changed'` in a coordination file would red it.
  - Counts re-derived from `main`: `scanRoutes('coord/ledgersRoutes.ts')` 31, `ROUTES` 347, the HTTP half 344 (the gate's
    header, and the auth gate suite's two prose counts), the exempt HTTP count 120, the gated count 224. The README names no
    ledger operator door and counts none.
  - `WatcherCoordPort` does not carry `goalsFor`; the arm's ask needs it.

## What stage 1 builds

- **Task 6.** `overlaps.ts#goalsConflictAsks` (L1) gates the ask: while `goals.conflict` reads `shadow` or `armed`, one ask per
  goal-conflict episode the pass opened, with each programme's goals as `a` and `b`, the slugs as refs and the pair key and
  episode in `signal`; `off` or unreadable asks nothing and reads nothing. `overlapsLane.ts` asks after `applyPairMoves`, through
  `decisionModelAsk.ts#gatherDecisions`, reads no answer, and warns once a pass by count. `watch.ts#sweepOverlaps` hands it
  `deps.decisions.ask`; `WatcherCoordPort` gains `goalsFor`.
- **The label.** `overlaps.ts#pairOperatorAnswer`: the ruling's `conflict` column, null while unruled or unreadable, for the
  label queue to read.
- **Task 7.** `POST /api/programme-pairs/:key/rule` in `registerLedgerOperatorRoutes`, after the rank door; its verdict is
  `overlaps.ts#pairRulingVerdict` (L1) and its one writer `programmePairsStore.ts#rulePair` (L3), which stamps both goals
  through `stampPairGoalsInTx` in the ruling's own transaction. `GET /api/portfolio` answers `pairs`
  (`overlaps.ts#pairsForOperator`, through `shared/programmeFacts.ts#standingPairWire`) and `pairRate`
  (`overlaps.ts#pairRateOf` over `programmePairsStore.ts#pairsOpenedSince`), each `'unreadable'` when its read fails. The wire:
  `RulePairBody`, `parseRulePairBody`, `RulePairAnswer` and `PortfolioPairsWire` in `shared/programmeFacts.ts`. The words:
  `LEDGER_ROUTE_REFUSALS.pairChanged` and `.pairNotRulable`, 409 each, with their sentences in `LEDGER_REFUSAL_TEXT`.

## Departures

- **`ask-key-rides-the-signal`**: the one caller has no key argument, so the plan's `pair:<key>#<episode>` is the head of the
  row's `signal` fact (`pair:<key>#<episode>: <n> A, B, A claim round trips within 14 days`). Two episodes never share a state,
  and a second ask of one episode reuses the caller's record without calling the model. The signal names the two slugs, which
  the refs carry too; on a hosted host the caller's egress screen sees them like any other field.

  *Against the plan's words* ("the key `pair:<key>#<episode>`, so the same episode is never asked twice"). Where it travels:
  the arm puts the key at the head of the `signal` field. `gatherDecisions` hashes the whole state (`a`, `b`, `signal`) into
  the record's key, beside the row, revision, host, model and line, and `encodeDecisionRequest` sends `signal` as a plain fact
  in the request's state. So the key **is part of what the model is asked**: the model reads the two slugs and the episode
  number, while the two goals stay under opaque labels that its two questions name in swapped order (`orders: 'both'`). On a
  hosted host `decisionTexts(state)` puts the signal through the egress screen, so a slug on the operator's private-name list
  stops the hosted call; it is never sent past that screen. An episode is kept from being asked twice in two ways. First, the
  arm asks only for an episode in `moves.open`, the episodes this pass itself opened, and a pass after a restart reads that
  episode as standing and opens nothing for it. Second, the record is durable in `coord.db` and keyed by the state's hash,
  which holds the episode, so any later ask of the same episode and goals reuses the record without a call. A restart
  between `applyPairMoves` and the ask loses that episode's one shadow ask for good, as the plan accepts (its F11 c).
- **For Task 5, the pair mail (ruled, call 2129).** The mail is held and never typed. When Task 5 is built, it adds one row to
  the fixed-line table (`envelope.ts#FIXED_LINE_MAIL`) in the held form that request ids A brings: held until acked, and
  record-only for the push. The row matches the server sender and the Overlord's role, so no nudge is typed, nothing replays
  and nothing parks. The mail is the operator's record until the inbox's band 3 serves it to the Overlord as a row. Until
  then the Overlord learns of a pair from the board's pair parts, when they land, and from the relay's refusal, which stands
  on the code signal whether or not anyone was told. So `mailedAt` means **recorded, not told**. The row's later inbox text
  is the line this run proposed, with ids and server words only, no body and no client verb: the head, then `a programme
  pair stands: <kind> <a> and <b>, episode <n>`, then a closing sentence by kind: for a goal conflict, "Relays that deepen
  it are refused until the operator rules"; for an overlap, "Check it before a relay to either programme".
- **`ask-goals-text`**: the plan says "both programmes' goals (`inShort` and `doneWhen`)". Each side's field is the `inShort`
  line, then one `Done when: <item>` line per stored item; with neither it is empty, and the caller's own field rule answers it.
- **`ask-unmeasured-goals-not-asked`**: an episode whose either programme's goals read throws is not asked, and is counted in
  the pass's one warning; nothing re-asks it later (the plan's "opened this pass" rule).
- **`ruling-actor-through-the-identity-port`**: the door takes its actor as the rank door on `main` does,
  `consoleSubject(deps.identity.console(...))` (gates A), not the plan's `deps.authEnabled ? deviceActor(...) : 'flag-off'`. Dark it
  records `flag-off`, signed in the device's actor, as the plan asks.
- **`ruling-verdict-is-l1`**: the plan has `rulePair` answer `not-found`, `pair-changed` and `pair-not-rulable` from inside its
  transaction. Here a pure verdict decides over the standing rows and newest episodes the door read (`pairRulingVerdict`), and
  `rulePair` only writes, re-checking that the row still stands (the door awaits nothing between its read and its write). The
  verdict's own words are `missing`, `changed` and `unrulable`, which the door maps to `not-found`, `pair-changed` and
  `pair-not-rulable`, so no new kebab literal sits in a coordination file.
- **`unreadable-standing-row-is-not-rulable`**: a standing row whose stored kind or key this build cannot read is answered
  `pair-not-rulable`, before the episode check, since its episode cannot be compared.

  *Against the plan's words* (`pair-not-rulable` for "the standing row is an overlap"; the plan names no case for a row this
  build cannot read). The operator sees `pair-not-rulable`, a 409, with the console's sentence "This pair is not a goal
  conflict that can be ruled, so nothing was saved. The list will update." It is not `runs-unreadable` or any unmeasured
  word, because the read did not fail: `standingPairs` read the row and answered it as an unreadable entry, because its
  stored kind is outside `PAIR_KINDS` or its key does not parse to its own columns (a newer build's word, or a damaged
  row). Reading it again on this build gives the same answer, so a word that invites a retry would mislead. This build
  cannot know such a row is a goal conflict, and a ruling stored against it would lift a hold that no rule here can read,
  so it refuses that ruling. The read leaves such a row off `pairs`, so the console does not offer it: the word answers
  only a screen read before the row turned unreadable, or a call made by hand.
- **`ruling-read-again-after-the-write`**: the answer's `pair` is the row re-read after the write; a re-read that fails answers
  `runs-unreadable` with "the ruling is stored", never a guessed row.
- **`unreadable-ruling-sorts-with-unruled`**: the operator's order puts a row whose ruling cannot be read with the unruled ones
  (a re-rule of the same episode overwrites it).
- **`unreadable-kind-rows-left-off-the-read`**: `pairs` lists the rows `standingPairs` could read; a row of an unknown kind is
  not listed (the board's parts may show it later).
- **`choice-conflict-column-is-boolean`**: the plan's "a choice whose column is null gives no label" cannot happen on `main`,
  where all three choices carry a boolean. The label is null only for an unruled or unreadable pair.
- **`pair-words-need-no-table-row`**: the plan lists rows in `refusal-table.data.json` "as code-only". `LEDGER_ROUTE_REFUSALS` is
  not an Overlord group that suite holds to Table 11.6, and `codeOnly` may only shrink, so the file is untouched.
- **`kebab-census-untouched`**: the plan names `mail-routes.test.ts`'s kebab census among the files; the door spells its words
  through `LEDGER_ROUTE_REFUSALS`, so the census needs no edit (a literal `'pair-changed'` in a coordination file reds it).
- **`pair-rate-counts-days`**: the firing rate's week boundaries are counted in days through one helper, so the seven-day census
  in `token-shared.test.ts` sees no seven-day millisecond product.
- **`floors-ride-the-overlaps-sets`**: the five new deciders' mutant sets are in `server/test/sim/overlapsSets.ts`, judged by
  `server/test/overlapsBCases.ts`, and reach `MUTANT_SETS` through its existing spread; only the floors file gains keys.

## Counts (re-derived from `main`, before and after)

| Where | Before | After |
|---|---|---|
| `scanRoutes('coord/ledgersRoutes.ts')` (auth gate suite) | 31 | 32 |
| `ROUTES` (auth gate suite) and its scanner-meta comment | 347 | 348 |
| The HTTP half (the gate's header, two prose counts in the auth gate suite) | 344 | 345 |
| The gated HTTP count | 224 | 225 |
| The exempt HTTP count | 120 | 120 |
| `LEDGER_OPERATOR_DOORS` (box-token census) | 18 entries | 19 entries |
| `CLAUDE.md`'s ledger operator doors sentence | the rank door, then the answer marks | the ruling door between them |
| README | names no ledger operator door | unchanged |
