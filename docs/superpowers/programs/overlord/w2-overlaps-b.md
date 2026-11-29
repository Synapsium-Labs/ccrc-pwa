# Overlord W2 overlaps, PR B: build notes

What the ledger should learn from PR B of
[`w2-overlaps.md`](../../plans/2026-11-16-overlord-w2/w2-overlaps.md) (Tasks 5 to 7), run 4274. Departures are by slug; the
coordinator mints the numbers. The plan is a snapshot of 2026-11-16: where `main` differs, `main` rules, and the difference is
recorded here.

**No dependence on the coding harness.** This piece is the server's own lane (the overlaps arm), its own ask (the decision
model's one caller) and its own door (`POST /api/programme-pairs/rule`); nothing in it reads or drives Claude Code.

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
    11.6, and `codeOnly` may only shrink against the merge base. So the three new words, `pair-changed`, `pair-not-rulable`
    and, since fix round 1, `pair-unreadable`, need no row in `refusal-table.data.json` (`pair-words-need-no-table-row`), and
    that file is not edited. For the spec's refusal table (Table 11.6), the third word is `pair-unreadable`, 409: "This pair
    is stored in a form this server cannot read, so your ruling was not saved. It cannot be ruled from here until that is
    fixed."
  - The kebab census in `mail-routes.test.ts` admits no ledger route word, so the door names its three words through
    `LEDGER_ROUTE_REFUSALS` and the suite needs no edit; a literal `'pair-changed'` in a coordination file would red it.
  - Counts re-derived from `main`: `scanRoutes('coord/ledgersRoutes.ts')` 31, `ROUTES` 347, the HTTP half 344 (the gate's
    header, and the auth gate suite's two prose counts), the exempt HTTP count 120, the gated count 224. The README names no
    ledger operator door and counts none.
  - `WatcherCoordPort` does not carry `goalsFor`; the arm's ask needs it.

## What stage 1 builds

- **Task 6.** `overlaps.ts#goalsConflictAsks` (L1) gates the ask: while `goals.conflict` reads `shadow` or `armed`, one ask per
  goal-conflict episode the pass opened, with each programme's goals as `a` and `b`, the slugs as refs and, in `signal`, a
  fixed-length token of the pair key and episode (fix round 1); `off` or unreadable asks nothing and reads nothing. `overlapsLane.ts` asks after `applyPairMoves`, through
  `decisionModelAsk.ts#gatherDecisions`, reads no answer, and warns once a pass by count. `watch.ts#sweepOverlaps` hands it
  `deps.decisions.ask`; `WatcherCoordPort` gains `goalsFor`.
- **The label.** `overlaps.ts#pairOperatorAnswer`: the ruling's `conflict` column, null while unruled or unreadable, for the
  label queue to read. Since fix round 1 a shadow record holds the token, not the pair key and episode, so the label piece
  joins a record to its pair through the same hash port: `DecisionAskDeps.stateHash` over `pair:<key>#<episode>`, cut to
  `GOALS_ASK_TOKEN_HEX` characters.
- **Task 7.** `POST /api/programme-pairs/rule`, body `{ key, episode, choice }` (fix round 1), in `registerLedgerOperatorRoutes`,
  after the rank door; its verdict is
  `overlaps.ts#pairRulingVerdict` (L1) and its one writer `programmePairsStore.ts#rulePair` (L3), which stamps both goals
  through `stampPairGoalsInTx` in the ruling's own transaction. `GET /api/portfolio` answers `pairs`
  (`overlaps.ts#pairsForOperator`, through `shared/programmeFacts.ts#standingPairWire`) and `pairRate`
  (`overlaps.ts#pairRateOf` over `programmePairsStore.ts#pairsOpenedSince`) and `pairsUnreadable` (the count of standing rows
  this build cannot read, fix round 1), each `'unreadable'` when its read fails. The wire: `RulePairBody`, `parseRulePairBody`,
  `RulePairAnswer` and `PortfolioPairsWire` in `shared/programmeFacts.ts`. The words: `LEDGER_ROUTE_REFUSALS.pairChanged`,
  `.pairNotRulable` and `.pairUnreadable` (fix round 1), 409 each, with their sentences in `LEDGER_REFUSAL_TEXT`.

## Fix round 1 (review 4287, ruled as call 2150)

| Item | What changed | Where it is proved |
|---|---|---|
| F1 | The code's own text sent to the model names no programme and not the kind word (the goals are the programme's pinned goals text, and the token is a pseudonym: see `ask-key-rides-the-signal`): the signal carries a 16-character token of `pair:<key>#<episode>`, made by the caller's own hash port | `overlaps-goals-ask.test.ts`, the first case (no slug, key, `pair:`, kind word in the sent request, which holds both orders) and the second (a second pass asks nothing; episode 2 gets its own token); decider cases in `overlapsBCases.ts` (the oracle's); mutants GA-9, GA-15, LA-4, LA-8 |
| F3 | The pair key rides the body: `POST /api/programme-pairs/rule`, `{ key, episode, choice }` | `programme-pairs-rule.test.ts`, "the longest legal key (two slugs at the slug cap) is ruled", a 127-character key |
| F4 | One watcher-level case | `overlaps-lane.test.ts`, "sweepOverlaps hands the pass its decisions ask": red with the wiring line removed (`expected +0 to be 1`), green with it |
| F5 | One lane case and a mutant set over the ask step, with its floor | `overlaps-goals-ask.test.ts`, "two episodes that time out in one pass give exactly one warning, 2 of 2"; `overlapsLaneCases.ts` and `sim/overlapsSets.ts#ASK_GOALS_CONFLICT_SET`, LA-1 (the warning moved into the loop) to LA-8, all killed, floor `overlapsLane.ts#askGoalsConflict` 1 |
| A2 | An unreadable standing row has its own word, `pair-unreadable`, and the portfolio read counts such rows (`pairsUnreadable`) | `programme-pairs-rule.test.ts`, "a standing row this server cannot read answers 409 pair-unreadable"; the portfolio cases (0, 1, `'unreadable'`); mutants RV-3, RV-10 |
| A1 | The unsure case sends two orders that disagree; a malformed answer goes through the lane | `overlaps-goals-ask.test.ts`, the three answer cases and "a malformed answer (another model)" |
| A3 | A trigger fails the ruling's update after the stamp was written, and the goals stay as they were | `programme-pairs-rule.test.ts`, "a ruling write that fails after the stamp was written rolls the stamp back": red with the transaction wrapper removed, green with it |
| A5 d | The overlap is fed through the pass | `overlaps-goals-ask.test.ts`, "an overlap opened by the pass, and a ruled episode seen again, are never asked" |

Found while building F4: a hash port that threw made the whole pass fail after its moves were applied. The ask's planning now
runs in a `try`, and a plan that throws warns once and asks nothing (`ask-plan-never-fails-the-pass`).

## Fix round 2 (review 4295, ruled as call 2167)

| Item | What changed | Where it is proved |
|---|---|---|
| A | The guard `ask-plan-never-fails-the-pass` gets its proof | `overlapsLaneCases.ts`, "a hash port that throws while the ask is planned: the moves stand, nothing is asked, one warning, the pass completes", run by `overlaps-goals-ask.test.ts`: red with the `try` removed (`Error: the hash port is down`), green with it; mutant LA-9 (the `try` unwrapped), killed, floor unchanged at 1 |
| M4 | The parser's last branches | `programme-pairs-rule.test.ts`, "… is 400 bad-request, before any read": a key and a choice with no episode, a key and an episode with no choice, a null body, an array body; three branches in four rows (the null and array rows share one branch and one detail), and `standingPairs` never called |
| M6 | The door maps each verdict word to its own door word through one exhaustive switch with a `never` default, so a new verdict word is a compile error, never a fold into `pair-not-rulable` | `ledgersRoutes.ts`, the ruling door; the type check (a fifth word added to `PairRulingVerdict` reds the server's type check, measured once and restored) |
| M2, M5, B | The note's words: which rows reach `pair-unreadable`; the three new words, the third named for Table 11.6; the label piece's join through the hash port; what the token does and does not hide | this note: `unreadable-standing-row-is-not-rulable`, "Step 0", "The label", `ask-key-rides-the-signal` |

**Other plans name the old route.** `w2-overlaps.md`, the index `2026-11-16-overlord-w2.md` and `w2-home-requests.md` still
write `POST /api/programme-pairs/:key/rule` with `{ episode, choice }`. A worker does not edit a plan, so the ledger should
learn the new spelling, and whoever builds the home's ruling control (lane F) sends the key in the body.

## Departures

- **`ask-key-rides-the-signal`** (tightened in fix round 1, the coordinator's ruling of call 2150): nothing the model reads
  names a programme or the code's verdict. The goals go under the caller's opaque labels, which its two questions name in
  swapped order (`orders: 'both'`), so the model cannot tell whose goals are whose; the two slugs ride the refs, which the
  record keeps and the request does not send; and the `signal` fact is `<token>: <n> A, B, A claim round trips within 14
  days`, where the token is the first 16 hex characters (`overlaps.ts#GOALS_ASK_TOKEN_HEX`) of the caller's own hash port,
  `DecisionAskDeps.stateHash`, over the plan's key `pair:<key>#<episode>`. So the code's own text sent to a model, hosted or
  local, names no programme, no pair key and not the verdict (fix round 2, review 4295 B, says what holds and what does
  not). The token is a pseudonym, not a secret: it is an unkeyed hash, so a reader of the sent text who holds the list of
  slugs could confirm a pair by hashing each candidate. And the goals sent beside it are the programme's pinned goals text, written by a coordinator and ratified by the operator,
  which may name a programme.

  *Why a hash and not an un-sent field.* The caller has no un-sent field that keys a record: a record is keyed by row,
  revision, host, model, line and the hash of the sent state (`decisionModelAsk.ts#gatherDecisions`), and the refs are kept
  but not hashed. With the key in the refs alone, a second episode of a pair whose goals had not changed would share the
  first one's state and reuse its record, so the second episode would never be asked. The token keeps two episodes apart in
  the state without naming either programme.

  *How one episode is kept from being asked twice.* First, the arm asks only for an episode in `moves.open`, the episodes
  this pass itself opened, and a pass after a restart reads that episode as standing and opens nothing for it. Second, the
  record is durable in `coord.db` and keyed by the state's hash, which holds the token, so any later ask of the same episode
  and goals reuses the record without a call. A restart between `applyPairMoves` and the ask loses that episode's one shadow
  ask for good, as the plan accepts (its F11 c). The record's inline copy of the signal holds the token, not the key; the
  key is recovered by hashing a standing pair's key and episode the same way.
- **`ask-plan-never-fails-the-pass`** (fix round 1): the ask's planning runs after the moves are applied, and a plan that
  throws (a hash port that throws, for one) is warned once and asks nothing, so the ask can never fail the pass. Proved in
  fix round 2 by its own lane case and mutant LA-9.
- **`ruling-key-rides-the-body`** (fix round 1, review F3): the plan's `POST /api/programme-pairs/:key/rule` is
  `POST /api/programme-pairs/rule`, with the key in the body beside the episode and the choice. A key is up to 127
  characters, two 56-character slugs, and the server's default 100-character path parameter cap answers 414 to a longer one
  before any handler runs. No door of this family had solved a long parameter another way. The route count does not move.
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
  verdict's own words are `missing`, `changed`, `unreadable` and `unrulable`, which the door maps to `not-found`,
  `pair-changed`, `pair-unreadable` and `pair-not-rulable`, so no new kebab literal sits in a coordination file.
- **`unreadable-standing-row-is-not-rulable`** (accepted in its refusal and corrected in its words in fix round 1, review A2):
  a standing row whose stored kind or key this build cannot read is refused, before the episode check, since its episode
  cannot be compared. It has its own word, `pair-unreadable` (409), and its own sentence: "This pair is stored in a form this
  server cannot read, so your ruling was not saved. It cannot be ruled from here until that is fixed." Unread is never "no
  pair", nor "cannot be ruled".

  Which rows reach the word (corrected in fix round 2, review 4295 M2): a row of a kind this build does not know (a newer
  build's word) never does, because its key does not parse, so the body's key is refused 400 `bad-request` before any read.
  Only a damaged row whose key still parses, while its stored kind or columns do not agree with it, answers `pair-unreadable`.

  *Why 409 and not a retry word.* The read did not fail: `standingPairs` read the row and answered it as an unreadable entry,
  because its stored kind is outside `PAIR_KINDS` or its key does not parse to its own columns. Reading it again on this
  build gives the same answer, so a 503 that invites a retry would mislead. This build
  cannot know such a row is a goal conflict, and a ruling stored against it would lift a hold that no rule here can read, so
  it refuses that ruling. The portfolio read now carries `pairsUnreadable`, the count of such rows, additively: an older
  server leaves it out, which reads as unknown, never as zero.
- **`ruling-read-again-after-the-write`**: the answer's `pair` is the row re-read after the write; a re-read that fails answers
  `runs-unreadable` with "the ruling is stored", never a guessed row.
- **`unreadable-ruling-sorts-with-unruled`**: the operator's order puts a row whose ruling cannot be read with the unruled ones
  (a re-rule of the same episode overwrites it).
- **`unreadable-kind-rows-left-off-the-read`**: `pairs` lists the rows `standingPairs` could read; a row of an unknown kind is
  not listed, and since fix round 1 it is counted in `pairsUnreadable` (the board's parts may show it later).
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
| This PR's keys in `mutation-floors.json` (fix round 1 adds `overlapsLane.ts#askGoalsConflict`) | 0 | 6 |
| `LEDGER_ROUTE_REFUSALS` words of the ruling door (fix round 1 adds `pair-unreadable`) | 0 | 3 |

Fix round 1 renames the door and moves no route count.

## Corrected on the programme's ledger PR after review 4310 (2026-11-29)

The third review (round 3, narrow, last, at b6edde0da0) found nothing that held the landing (call 2198). These wording
points are corrected here:

- The goals sent beside the token are the programme's pinned goals text, written by a coordinator and ratified by the
  operator, not "the operator's own words" (the F1 row and the `ask-key-rides-the-signal` paragraph).
- The M4 row says three branches in four rows: the null and array rows share one parser branch and one detail.
