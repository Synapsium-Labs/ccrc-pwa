# Delegated rulings PR 13: the name pool (plan)

Programme overlord, wave 318, run 4865, call 3231. The design is
`docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md`: section 4.2 (the die and the pool), section 6.1
(the name pool door, the name pool read, the face door's `pool` and `poolUsed`, the census bullets and the `act: null`
pin), section 6.2 (Table 6b's `face_name_pool` and the batch ask's record), section 6.3 (the `name-pool` inbox kind in the
`background` band), Table 7b's row 13 with review 4812's C10 to C13 and C15, section 8's name pool bullet and Table 7a's
two name rows. PR 1 (#4161, naming) is merged; this plan builds on it, and folds in the follow-up ticket
`dr-naming-r2-carries` from review 4858 (its F1 to F4 and R1), because it touches the same files.

## In short

- **Two tables**, `face_name_pool` (one row per name that passed the checks) and `face_name_pool_asks` (the batch ask's
  record), in one migration entry, both written only by `CoordStore.writeNamePool`.
- **Two Overlord doors**: the name pool read `GET /api/overlord/name-pool/:askId` (a fenced view) and the name pool door
  `POST /api/overlord/name-pool` (a fenced write, `act: null`), each with its row in `overlordDoors.ts`, its EXEMPT row,
  its census lane, a `DOOR_TOOLS` row, a client verb and a row in the starting document's door table.
- **One inbox kind**, `name-pool`, in the `background` band, which this PR serves. The row carries the ask's id only.
- **One server lane** raises an ask per character when its unused pool falls below 20, and ends an ask left unanswered
  past its bound. Nothing asks while the rung is `off`.
- **The checks on arrival**, in one L1 decider: the face parser, the Latin-letters rule, the join grammar, the 40 limit,
  the duplicate check, and the private-name check in its three readings, failing closed.
- **The face door** answers each character's unused pool (`pool`) and takes `poolUsed`; the console's die takes a pool
  name first, marks it used as it shows it, and says where the name came from in three sentences.
- **The carries of review 4858**: the field's cap by the parser's measure, the rolled sentence that clears on a re-seed,
  isolate pins at the five remaining sites, a U+180E case, and four more blank-drawing code points refused.
- **Dependence on the coding harness:** none added. The names are written by the Overlord's own model through the
  existing door process (two more tool rows on it); the pool, the ask, the checks and the die are Overlord's server,
  store and console.

## 1. Measured on main

Measured at `09b230cddfff2ce2dfda61fbc7e270e6eeb64004` on 2026-12-04.

| What | Where | What it means here |
|---|---|---|
| The roll | `shared/faceNames.ts#rollName(character, pool, current, random)`, L0: already pool first, `from: 'pool' \| 'list'`; every caller passes `pool: []` | The console passes the unused pool names; the roll does not change |
| The lists | `shared/faceNames.ts#NAME_LISTS`, `listNames`, `joinName` (a title starting "the" or "of" after a space, any other after a comma) | The duplicate check reads `listNames`; the join grammar is checked against `joinName` |
| The parser | `shared/face.ts#parseCharacterName`: NFKC, U+2019 folded, trim, 1 to 40 code points of `\p{L}\p{M}\p{Nd}` and five named code points, `Default_Ignorable_Code_Point` refused | The pool's names pass it first, then the narrower rule |
| The face door | `server/src/face/routes.ts` (L4), `faceBody.ts#decideFacePost` (L1), `CoordStore.writeFace` | Widened again: `pool` on the answer, `poolUsed` in the body |
| The console | `pwa/src/overlord/NameField.tsx` (`rollName(character, [], …)`), `pwa/src/fleet/characterWords.ts` (`NAME_FIELD_WORDS`, `capNameInput` counting raw code points, `isolatedName`), `pwa/src/lib/character.ts` (`foldNames`), `pwa/src/lib/api.ts#FaceAnswer` | The pool rides the same fold; the die rolls from it |
| The door table | `server/src/coord/overlordDoors.ts#OVERLORD_DOORS`: the only `act: null` rows are the three timer rows; `overlord-act-catalogue.test.ts` pins exactly those three ("only the three timer rows are null") | This PR adds the fourth null row and amends that pin and the `act` cell's comment |
| The gate | `overlordGate.ts#overlordGate`: step 4 (`offStep`) refuses an `other`-class door at rung `off`; step 10 is skipped for an `act: null` row | The pool door works at every rung but `off`, and counts toward no act ceiling, with no gate change |
| The inbox | `shared/overlordInbox.ts`: bands `probe`, `operator`, `deadline`, `moves`, `background`; `INBOX_SERVED_BANDS` is `['probe', 'operator']`; kinds `probe-round` and `operator-message`; `READ_CEILINGS` per read door | `background` is not served on main: this PR serves it and adds the kind and a read ceiling |
| The inbox composer | `server/src/coord/overlordInbox.ts#composeInbox(sources)`: two sources, each with an unmeasured arm; the wake lane (`overlordInboxWake.ts`, ticked by `FleetWatcher.sweepInboxWake`) wakes for a new row with no nudge of its own | A third source, the open asks; the wake covers the new kind |
| The private-name check | built-in: `shared/private-names.mjs#PRIVATE_NAMES` through `hitsIn(line, '', PRIVATE_NAMES)` (the tree scan's class in `linking/publicTextClasses.ts`); uploaded: `operatorModel/nameListRead.ts#readPrivateNameList` answering `none`, `list` (with its `generation`) or `unreadable`, then `privateNameHits`, which throws on a list it cannot trust (`decisionModel.ts#decisionEgressOf` is the precedent of a fail-closed screen) | One check function over both, with `none` meaning built-in only; the list's `generation` is stored with each name (C13) |
| The reader doors | #4157 (`overlordReaderRoutes.ts`): the newest box-token Overlord routes file, and the full list of what one touches (C15) | The template for this PR's two doors |
| The migration list | `server/src/coord/schema.ts`: 154 entries, the last `face_names` (#4161). #4136 takes 155 | This PR's entry is planned at **156**; whichever lands second renumbers |

*Table 1. What the tree holds.*

## 2. Files, rings and contexts

| File | Ring | Context | Change |
|---|---|---|---|
| `shared/face.ts` | L0 | K | R1: refuse U+16FE4, U+1BC9D, U+13441, U+13442 |
| `shared/namePool.ts` (new) | L0 | K | the constants (floor 20, batch 10, an hour, the ask's bound), the theme line per character, the wire types of both doors and of `pool`, `poolNameShape` (the Latin-letters rule and the join grammar), `poolNameReadings` (the three readings) |
| `shared/faceNames.ts` | L0 | K | comment only: the pool is real now |
| `shared/overlordInbox.ts` | L0 | C5 | kind `name-pool` (band `background`, door `name-pool-read`), `background` served, its row type, a read ceiling for the read door |
| `shared/refusal.ts` | L0 | K | `not-asked`, `pool-ceiling`, `unknown-pool-name` (`too-many` exists) |
| `server/src/coord/schema.ts` | L3 | K | one migration entry, positional |
| `server/src/coord/store.ts` | L3 | C6 | `writeNamePool` (the one writer) and its reads |
| `server/src/face/namePool.ts` (new) | L1 | C6 | `namePoolArrival` (the checks on arrival), `poolNameCheck` (the private-name check, fail-closed), `namePoolAskVerdict` (the ask, per character), `namePoolServed` (which names `GET /api/face` serves) |
| `server/src/face/namePoolAskLane.ts` (new) | L4 | C6 | the lane: reads the facts, asks the decider, writes through the store |
| `server/src/watch.ts` | L4 | C5 | `sweepNamePoolAsks`, run in the inbox wake's tick, before the wake |
| `server/src/face/faceBody.ts`, `server/src/face/routes.ts` | L1 / L4 | C6 | `poolUsed` decided; `pool` answered |
| `server/src/coord/overlordNamePoolRoutes.ts` (new) | L4 | C5 | the two Overlord doors, behind the gate runner |
| `server/src/coord/overlordDoors.ts` | L1 | C5 | two rows; the `act` cell's comment |
| `server/src/coord/overlordInbox.ts`, `overlordInboxRoutes.ts`, `overlordInboxWake.ts` | L1 / L4 / L4 | C5 | the asks as a third source |
| `server/src/auth/gate.ts` | L4 | K | two EXEMPT rows |
| `server/src/server.ts` | L4 | — | registers the routes file |
| `ccd/door-process.mjs` | — | — | `name_pool_read` (view, fenced) and `name_pool` (operate, fenced) |
| `ccd/ccrc-api` | — | — | two verbs under `overlord-v1`, the identity arm |
| `ccd/overlord-skill/references/starting.md` | — | — | two rows in the door table, one refusal row |
| `CLAUDE.md` | — | — | one sentence in the box-token bullet naming the two doors |
| `pwa/src/lib/api.ts`, `pwa/src/lib/character.ts` | L3 / L4 | C6 | `FaceAnswer.pool?`, `markPoolNameUsed`; the pool folded with the names |
| `pwa/src/fleet/characterWords.ts` | L1 | C6 | the pool's two sentences; `capNameInput` by the parser's measure (F1) |
| `pwa/src/overlord/NameField.tsx` | L4 | C5 | pool first, the used mark, the three sentences; the rolled value, not a flag (F2) |
| tests | — | — | listed in each task |

*Table 2. Every file, with its ring and context.*

## 3. The migration

One entry at **156** (main ends at 154, #4136 holds 155). The slot is positional: whoever lands second merges main and
renumbers the entry, its comment, the two version pins and the rewinds. Two NEW TABLES, so an older build opening the file
takes `db.ts` rule 3 and boots.

```sql
CREATE TABLE face_name_pool (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  character      TEXT NOT NULL,
  name           TEXT NOT NULL,
  title          TEXT NOT NULL,
  joined         TEXT NOT NULL,
  folded         TEXT NOT NULL,   -- the duplicate key: NFKC, lower case
  askId          INTEGER NOT NULL,
  listGeneration INTEGER NOT NULL, -- 0: no list was ever uploaded (built-in names only)
  storedAt       INTEGER NOT NULL,
  usedAt         INTEGER
);
CREATE UNIQUE INDEX face_name_pool_folded ON face_name_pool (character, folded);
CREATE TABLE face_name_pool_asks (
  askId      INTEGER PRIMARY KEY AUTOINCREMENT,
  character  TEXT NOT NULL,
  askedAt    INTEGER NOT NULL,
  endedAt    INTEGER,
  ended      TEXT,               -- 'answered', 'expired'
  stored     INTEGER,
  dropped    INTEGER,
  why        TEXT                -- a server word, never a name: 'list-unreadable', 'check-threw'
);
```

`character` carries no CHECK, `face_settings.character`'s reason. The readers drop a row whose character `isCharacter`
refuses. No name text reaches a log line; the ask record holds counts and server words only.

## 4. Census rows

| Census | Row |
|---|---|
| `overlordDoors.ts` | `name-pool-read`: `GET /api/overlord/name-pool/:askId`, `view`, `write: true` (the fence, as the inbox's reads), `overlord-v1`, `others: 'refuse'`, `ladderClass: 'other'`, `act: 'read'`, `unmeasuredDesignation: 'refuse'`. `name-pool`: `POST /api/overlord/name-pool`, `operate`, `write: true`, `overlord-v1`, `others: 'refuse'`, `ladderClass: 'other'`, `act: null`, `unmeasuredDesignation: 'refuse'` |
| `overlord-act-catalogue.test.ts` | "only the three timer rows are null" becomes the timer rows and `name-pool`, with a case on this row |
| `auth/gate.ts` EXEMPT | two rows, each with its reason: a box-token machine lane of the Overlord, checked in its own `onRequest` before any body is read |
| `box-token-census.test.ts` | `overlordNamePoolRoutes.ts` read as a lane source of its own; the numerals move by two |
| `overlord-doors-census`, the gate census, `overlord-other-lanes-census`, `overlord-op-key-no-header`, `rung-cells-characterization`, `coord-policy-rings`, `rings/fastify-l4.data.ts` | the two doors, as #4157 moved each for its five |
| `door-tools.test.ts`, `door-tools-argv.test.ts` | the two tool rows |
| `ccrc-api.test.ts`, `ccrc-api-closed.test.ts`, `ccrc-api-overlord-word.test.ts` | the two verbs, the word gate case, the identity arm |
| `CLAUDE.md` box-token bullet | one sentence: the name pool read and the name pool door, box token, the Overlord gate with its own row's key, EXEMPT, `overlordNamePoolRoutes.ts` a lane source of its own |
| The face door | none: it stays the face door (spec 6.1), session-gated, in no census set |

*Table 3. Census rows.*

## 5. Tasks

**Every file edit goes through the Edit and Write tools only, in this session and in every subagent's brief, first
sentence.** Each task is red first: its test is written and seen red before its code. Each guard has a mutation row
(Table 5), measured by editing the committed tree, running the one suite alone through the fleet test wrapper, restoring
by edit and checking `git diff` is empty (PR 1's slug `mutation-rows-by-edit`: the mutation helper loads Python only).

### Task 1. The carries of review 4858 (L0 and console)

- **R1.** `parseCharacterName` refuses U+16FE4, U+1BC9D, U+13441 and U+13442 with the invalid-character word, alone and
  inside a name, beside the default-ignorable check (one named alternative, its comment saying why these four).
- **F4.** A `face-names` case for U+180E, named as already refused by the character pattern (a format character), so it
  pins the outcome, not the default-ignorable line.
- **F1.** `capNameInput` cuts only when the draft's NFKC-and-trimmed code-point count passes 40; then it cuts the raw
  text at a grapheme boundary (`Intl.Segmenter`) to the longest prefix whose measure is at most 40.
- **F2.** `NameField` keeps `rolledName: string | null`, and the rolled sentence shows only while `rolledName === value`,
  so a re-seed from outside clears it.
- **F3.** One render case per site with a saved name: the chat region's accessible name, a reply's accessible name, the
  face's accessible name in the bar and on the place, and a `bdi` inside the Throne Room heading.
- Tests: `server/test/face-names.test.ts`, `pwa/test/name-field.test.tsx` (a leading-space draft, an NFD draft, a roll
  then a re-seed), and the five site cases in their screens' suites (`overlord-place`, `overlord-chat`,
  `overlord-face-part`, `face-mark`).

### Task 2. The pool's vocabulary (L0)

- `shared/namePool.ts`: `NAME_POOL_FLOOR = 20`, `NAME_POOL_BATCH = 10`, `NAME_POOL_HOUR_MS = 3_600_000`,
  `NAME_POOL_ASK_BOUND_MS` (Q2), `NAME_POOL_THEME: Record<Character, string>` (one line per character's voice), the wire
  types (`NamePoolAsk` as the read serves it, `NamePoolBatch` as the door takes it, `PoolNameView {id, name}`,
  `FacePool = Partial<Record<Character, {names: PoolNameView[], empty: boolean}>>`).
- `poolNameShape(name, title)`: the face parser on each and on the joined name; after NFKC, the name and the title hold
  `A-Z a-z`, space, hyphen and apostrophe only; the joined name is `joinName(name, title)` (so the join grammar holds by
  construction, and a title that would join with a comma adds only that comma); at most 40 code points. Answers
  `{kind: 'shaped', name, title, joined}` or `{kind: 'dropped', why: 'shape' | 'latin' | 'length'}`.
- `poolNameReadings(joined)`: three texts: the joined name; spaces, apostrophes and commas made hyphens; and them removed.
  The two review fix rounds changed this. Round 1 (review 4890 F1) made it four readings over runs of separators. Round 2
  (review 4898 F1, the coordinator's ruling) replaced it with `poolNameWindows(joined)`: each contiguous window of the name's
  words, read on its own, joined by a hyphen, a space and nothing. The task note's fix round sections say why.
- Tests (`server/test/name-pool-shape.test.ts`): a lookalike Cyrillic letter dropped `latin`; a digit, a full stop and a
  comma inside a part dropped; the join for each title kind; 40 and 41; the three readings of "Zz Alpha", "Zz'Alpha",
  "Zz, Alpha"; every list name passes `poolNameShape` (the lists are Latin).

### Task 3. The rows (L3)

- The migration of section 3.
- `CoordStore.writeNamePool(op)`, the one writer, one transaction per op: `open-ask {character, at}` (refuses a second
  open ask for the character), `store-batch {askId, rows, dropped, why, at}` (inserts the rows, closes the ask as
  `answered` with its counts and why, in one transaction, C12), `expire-ask {askId, at}`, `mark-used {id, at}` (only an
  unused row; answers `unknown` for an id it does not hold or already used).
- Reads: `namePoolOpenAsk(character)`, `namePoolLastAnswer(character)`, `namePoolHeld(character)` (every `folded`),
  `namePoolUnused(character, generation)` (unused rows checked under that generation), `namePoolUnusedCount`.
- Tests (`server/test/name-pool-store.test.ts`): each op; the batch and its ask's close commit together (a throwing
  insert leaves the ask open); a second open ask refused; `mark-used` twice answers `unknown`; a row of an unknown
  character read as absent; `coord-db.test.ts` for the version.

### Task 4. The decisions (L1)

- `poolNameCheck(text, list)` over `hitsIn(text, '', PRIVATE_NAMES)` and, for a `list` verdict, `privateNameHits(text,
  list)`: `clear`, `hit` or `unreadable` (an `unreadable` verdict, or a throw from either matcher).
- `namePoolArrival(batch, facts)`: refuses `not-asked` (no open ask, another ask, or a body naming another character than
  the ask's), `too-many` (more than 10), `pool-ceiling` (an answered batch for this character within the hour); else
  decides each name in order: shape, then the duplicate check (a `folded` the pool has held, a joined list name, or one
  earlier in the batch), then the check on all three readings. A `hit` drops the name; an `unreadable` stores no name at
  all and records `list-unreadable` or `check-threw`. Answers the rows to store, the dropped count and the why.
- `namePoolAskVerdict(facts)`, per character: `open` or `hold` with a word: `rung-off`, `rung-unmeasured`,
  `not-designated`, `at-floor`, `ask-open`, `hour-spent`, `unmeasured`. Also `expire` for an open ask past its bound.
- `namePoolServed(rows, list)`: only rows whose `listGeneration` is the current one (0 when no list was ever uploaded);
  nothing while the list is unreadable (C13).
- Tests (`server/test/name-pool-arrival.test.ts`, `name-pool-ask.test.ts`): every refusal; each check drops and counts;
  "Zz Alpha" and "Zz'Alpha" hits where "Zz-Alpha" is (with a fixture list carrying it); with no list uploaded the
  built-in names alone checked and the batch stored; an unreadable list and a throwing matcher each store nothing; a
  repeat (held, used or not; listed; twice in the batch) dropped; no ask at `off`, at the floor or with one open; an ask
  after Pause (`chat`); an ask expired past its bound.

### Task 5. The two Overlord doors (L4)

- `overlordNamePoolRoutes.ts`: each door checks the box token in its own `onRequest`, then runs the gate with its own
  row's key (`doorRow('name-pool-read')`, `doorRow('name-pool')`), then decides through Task 4 and writes through Task 3.
  The read serves the ask's character, theme line, the most it may send and every name the pool has held, inside the
  content fence (only `folded` names come from the store, never text the operator typed). The door answers
  `{stored, dropped}`: counts only.
- The rows of section 4 and every census of Table 3; the act catalogue's pin amended, with a case on this row; the refusal
  words in `shared/refusal.ts`.
- Tests (`server/test/overlord-name-pool-doors.test.ts`): no token 401; another session `not-the-overlord`; rung `off`
  refused at step 4; the read with no such ask `not-asked`; the door's refusals; the counts answer; the read's fence; the
  censuses.

### Task 6. The inbox and the lane

- `shared/overlordInbox.ts`: kind `name-pool` (band `background`, door `name-pool-read`), its row type carrying the
  `askId` and the character word only, `background` in `INBOX_SERVED_BANDS`, a read ceiling for the read door (Q4).
- `composeInbox` gains an `asks` source with its unmeasured arm; the inbox door and the wake read it through one reader.
- `namePoolAskLane.ts` (L4), run from `FleetWatcher`'s inbox wake tick before the wake: reads the designation, the rung,
  the counts and the open asks, asks `namePoolAskVerdict` per character, writes `open-ask` or `expire-ask`, and logs a
  hold word only when it changes (the wake's own manner).
- Tests: `overlord-inbox-vocab.test.ts` and `overlord-inbox-deciders.test.ts` (the row carries the ask's id only; the
  background band ordered last; an unmeasured asks source fails the whole), `overlord-inbox-routes.test.ts` and
  `overlord-inbox-wake.test.ts` (the third source read through one reader), `name-pool-ask-lane.test.ts` (the lane acts
  on the verdict and decides nothing).

### Task 7. The door process, the client and the starting document

- `DOOR_TOOLS`: `name_pool_read` (`view`, fenced, verb `overlord.name-pool-read`) and `name_pool` (`operate`, fenced,
  verb `overlord.name-pool`), each with its input schema.
- `ccrc-api`: the two rows under `overlord-v1`, filling the pane's identity, `capability-missing` against a cap file
  without the word.
- `starting.md`: two door rows; the name pool's one procedure line (answer an ask with up to 10 names in the theme's
  voice; never a name the read lists); `not-asked`, `too-many` and `pool-ceiling` in the refusal table.
- Tests: `door-tools.test.ts`, `door-tools-argv.test.ts`, `ccrc-api*.test.ts`.

### Task 8. The face door's `pool` and `poolUsed`

- `GET` and `POST /api/face` answer `pool`: per character, the served unused names (`namePoolServed`) with their ids,
  and `empty`. `decideFacePost` takes `poolUsed: <id>` beside the other fields; the route writes `mark-used` in the same
  transaction as the rest of the body; an id the store does not hold unused answers `unknown-pool-name`.
- Tests (`face-route.test.ts`, `face-body.test.ts`): the answer carries `pool`; a used name is never served again;
  `unknown-pool-name`; an older body still answers as today.

### Task 9. The console

- `api.ts`: `FaceAnswer.pool?`, `markPoolNameUsed(id)`. `character.ts` folds `pool` with the names (absence reads an
  empty pool, an older server).
- `NameField`: the roll passes the character's unused pool names; a pool roll posts `poolUsed` for that name's id as it
  shows it (the die never waits on the answer); the three sentences of section 4.2: after a pool name "Written for the
  Dark Lord by the Overlord, not checked against the web"; after a list name "Rolled from the Dark Lord's list", and while
  the pool is empty "Names come from the list until the Overlord writes more"; otherwise "Type a name, or roll one".
- Tests (`name-field.test.tsx`, `character-name.test.ts`): pool first; an empty pool rolls from the list with its
  sentence; a shown pool name marked used and never shown again; an older server's answer reads an empty pool.

### Task 10. Proof

- Each new and changed suite alone, at most two workers, through the fleet test wrapper; the browser files that draw the
  changed screens run only in the merge queue and are named in the wave-done.
- The mutation rows of Table 5; the task note `docs/superpowers/programs/overlord/dr-name-pool.md`.

| Row | Mutant | Suite |
|---|---|---|
| N1 | the private-name check removed from `namePoolArrival` (a planted private name enters the pool) | `name-pool-arrival` |
| N2 | the second reading removed ("Zz Alpha" passes) | `name-pool-arrival` |
| N3 | the Latin-letters rule removed (a lookalike letter passes) | `name-pool-shape` |
| N4 | an unreadable list read as `none` | `name-pool-arrival` |
| N5 | the duplicate check removed | `name-pool-arrival` |
| N6 | `pool-ceiling` removed | `name-pool-arrival` |
| N7 | the ask's `rung-off` hold removed | `name-pool-ask` |
| N8 | the batch's insert and the ask's close in two transactions | `name-pool-store` |
| N9 | the generation filter removed from `namePoolServed` | `name-pool-arrival` |
| N10 | `mark-used`'s unused condition removed | `name-pool-store` |
| N11 | the inbox row carries a name | `overlord-inbox-deciders` |
| N12 | the console's pool-first order reversed | `name-field` |
| N13 | R1's four code points removed from the refusal | `face-names` |
| N14 | `capNameInput` back to the raw count | `name-field` |
| N15 | the rolled sentence from a flag again | `name-field` |
| N16 | one isolate removed at each of the five sites | the site's suite |

*Table 5. Mutation rows.*

## 6. Claims

Measured from the live claims list on 2026-12-04. Taken at the go, all-or-nothing; a held path gets a peer packet to its
holder (never the coordinator) before its edit.

| Path | Held by | What this PR adds there |
|---|---|---|
| `server/src/coord/store.ts`, `overlordDoors.ts`, `server/src/auth/gate.ts`, `server/src/server.ts`, `shared/refusal.ts`, `server/test/box-token-census.test.ts`, `auth-gate.test.ts`, `overlord-doors-census.test.ts` | run 4783, auto-start build 1 (#4136, waiting on its run) | the pool's writer and reads; two door rows; two EXEMPT rows; one registration; three words; the census rows |
| `server/src/coord/schema.ts`, `server/test/coord-db.test.ts` | run 4498 | one migration entry at the end |
| `CLAUDE.md`, `pwa/src/lib/api.ts` | run 4856 (#4198) | one sentence in the box-token bullet; `FaceAnswer.pool?` and one write |
| everything else in Table 2 | free | |

*Table 6. Contested paths.* If #4136 lands before the go, its claims end and only the other two holders remain.

## 7. Open questions (recommendation first)

| # | Question | Recommended | Other |
|---|---|---|---|
| Q1 | One pull request or two | **One**, Table 7b's row: the console half needs `pool` on the face door, and the carries touch the same console files | Two: the server's half, then the console's and the carries |
| Q2 | The open ask's bound (C11) | **6 hours**: the ask is unhurried, and the lane ends it `expired` so a new one can open | 24 hours |
| Q3 | The hour's scope (C11) | **Per character**: the spec's "at most 10 a character an hour", one open ask per character | In all |
| Q4 | The read door's ceiling | **30 an hour**: at most one open ask per character, read once or twice each | The inbox's 240 |
| Q5 | The duplicate key (C10) | **The joined name, NFKC and lower case**, against every row the pool has held and every joined list name | Also the bare name, so a list name never comes back under a new title |
| Q6 | Names served while the list is unreadable (C13) | **None**: the die rolls from the list, failing closed as the arrival does | The last coherent generation's names |
| Q7 | Where the lane runs | **In the inbox wake's tick, before the wake**, so a raised ask wakes in the same pass | A tick of its own |
| Q8 | `NAME_POOL_THEME`'s words | **One line per character, written in this PR** ("a dark lord who rules a fleet of coding sessions: grand, menacing, a little wry"; "a calm, glowing orb that watches over the work: gentle, steady, bright") | The operator writes them |

*Table 7. Open questions.*

## Deviations found

The build's four departures, named by slug in the task note (`docs/superpowers/programs/overlord/dr-name-pool.md`), took
these numbers when the coordinator ruled on review 4890 (fix round 1):

- **D-9324** (`name-pool-refusals-in-prose`): Table 2 asked for one refusal row in the starting document. The pool's
  refusals are described in its "A name pool ask" paragraph instead, because that document's refusal table is pinned to the
  spec's gate order and the pool's words are not gate words.
- **D-9325** (`name-pool-words-outside-table-11-6`): the pool's three refusal words sit in a group of `shared/refusal.ts`
  whose comment does not name the Overlord, so the refusal-table census, which holds every Overlord-named group to the
  spec's Table 11.6, does not read them.
- **D-9326** (`face-pool-absent-on-read-failure`): Task 8 had the face door answer `pool`. When the pool cannot be read,
  or its names are withheld because the private-name list cannot be read (review 4890 F5), the door leaves `pool` out with
  one log line, and `empty` means only a truly empty pool.
- **D-9327** (`name-pool-words-in-l0`): the pool writer's ops, refusals and reasons are declared once in
  `shared/namePool.ts`, with `isNamePoolWord`, so the coordination code-word census admits them through one guard.
