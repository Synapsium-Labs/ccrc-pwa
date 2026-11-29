# Overlord W2, act rows A, third part (run 4249, wave 269)

The task note of act rows A's third pull request: the act writer takes the may-act decider's allow. Plan:
`docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md`, §4.3 and the rest of Task A6, with the rulings F1, F5 and F6 of
its section 1. Part one (`w2-act-rows-a1.md`) built the writer, its structural allow and the count reader; the decider is the act
catalogue B's (`w2-act-catalogue-b.md`, #3660). No deviation number was issued for this wave; every departure is named by slug
below, for the coordinator to fold into the ledger. This pull request edits no plan, spec or ledger, and adds no door, route, gate
row, migration, count line, shared word, header or ccd file.

## 1. Step 0: what `main` held, measured against Task A6

Measured on `main` at `90249eede7`:

| Task A6 says | `main` holds | What this part did |
|---|---|---|
| The writer takes `MayActAllow`, asserts `isMayActAllow`, consumes it once | The writer's allow is `ActAllowFacts`, a local structural type consumed by nothing; the four allow words are declared and unreachable | The write's allow is the decider's own `MayActAllow`; the four words have arms (section 3) |
| The allow names the target by programme id and incarnation | The decider's allow: `target: { programme: number \| null; incarnation: number \| null }`. The writer's: `programme: string \| null` (the slug, which `overlord_acts.programme` stores and the count reader keys), `incarnation: string \| null` | Asked, not guessed (section 2, item 1): the write names its programme itself |
| The allow's cell, generation and effect | Decider: `cell` excludes `refuse`, `generation`, `effect: OverlordActKind \| null`. Writer: `cell: RungCellWord`, `generationId`, `effect: string \| null` | The write names its own cell and effect; the verdict compares each with the allow. The row stores the allow's effect, as before. No column changed type or meaning |
| `actCountReaderInTx` and the ceilings inside the write | Built in part one (`actCountReader`, `planWrite`'s re-run of `actCeilingStep`) | Not rebuilt. The counts now read the allow's act and effect; a new case proves the re-check still refuses inside the write per programme slug and for the effect's group |
| A census of every `writeActInTx(` call | `overlord-act-writers.test.ts` pins that the writers have no caller outside the store | Replaced (section 5) |
| `ALLOW_CELL_WRITES` | Not on `main` | Added, in the writer's L1 module |
| The decider's spend step answers whether it spent | `spendMayActAllow` answers `false` both for an allow it never minted and for one already spent; `isMayActAllow` folds the two the same way | Asked (section 2, item 2): an interim three-way read until the decider's own lands |

## 2. The coordinator's rulings in this run

1. **The programme (call 2083, option B sharpened).** The write names its target programme: `null`, or `{ slug, id, incarnation }`
   where the slug is the text the row stores and counts by, and the row id and incarnation are numbers or `null`, both null or both
   set; one alone is `bad-row`, decided in the pure verdict. The allow's programme id equals the write's id (null when the write
   names none, or names one with no id), and the same for the incarnation; either differing alone is `allow-mismatch`. The row
   stores the slug; the count groups and the reader's programme argument stay the slug. No column moves (slug
   `the-write-names-its-programme`).
2. **Forged against spent (call 2084, option B).** The decider gains one exported pure read of three words (fresh, spent,
   forged), `mayActAllowState`, in run 4248 (#3723), and the writer keeps no record of its own. Until that read was on `main`, an
   INTERIM in the store gave the same contract from `isMayActAllow` and a writer-side record of the allows it spent (slug
   `allow-state-interim-until-the-decider-read`). At this piece's one merge of `main` (`15059a621f`) both were deleted:
   `allowRead` now takes the state from `mayActAllowState` alone, and the store imports `MayActAllow`, `mayActAllowState` and
   `spendMayActAllow`, the row the importer census gives it. The pure verdict decides from the three-word fact, so the swap
   changed only where the fact is read. What proves nothing of the record is left: a search of `server/src`, `shared` and
   `server/test` for its two names finds neither, and `overlord-act-writers.test.ts` holds the store to it (section 5).

## 3. What was built

- **L1, `server/src/coord/overlordActs.ts`.** `ActAllowRead` (the three-word state, and for a fresh allow the facts it binds),
  `ActAsked` (what the write names), `ALLOW_CELL_WRITES`, `allowMismatch` and `cellBuilt`. `actWriteVerdict` gains, in this order
  after the transaction: `allow-forged`, `allow-spent`, then the shape (state, target, fault, and the programme's id and incarnation
  pairing as `bad-row` with detail `programme`), then `allow-mismatch` naming the first field that differs (act, effect, programme,
  incarnation, natural key, cell, generation, widens), then `cell-not-built`, then the keys and the ceilings as before. The four
  allow words' descriptions no longer say "unreachable".
- **L3, `server/src/coord/overlordActsStore.ts`.** `ActWrite.allow` is `MayActAllow`; `ActAllowFacts` is gone; the write gains
  `effect`, `programme` and `cell`. `allowRead` reads the state and the allow's facts; `planWrite` reads no key and no count under
  an allow that is not fresh, and reads the counts by the allow's act and effect and the write's programme slug. `writeFault` checks
  the programme's slug and that each of its numbers is a count or null. The row stores the allow's effect and the write's slug.
- **The spend** (brief item 3; slug `the-allow-is-spent-with-its-row`), in `applyWrite`.
- **Tests.** `server/test/actAllowCases.ts`: the verdict's allow, pairing, mismatch and cell cases, 94 of them, written from the
  rule text by a subagent that never opened the verdict (brief item 6), extended once with the programme ruling's cases the same way.
  `actCases.ts`: `allowFor`, which mints a real allow through the decider, and `actAllowStoreCases`, the store's allow cases shared
  with the store's mutant sets. `overlord-acts-store.test.ts`: the forged copies (a literal, a spread copy, an assigned copy, a
  frozen clone, a structured clone, another module instance's allow), every mismatch end to end, the widening's three forms, the
  programme pairings, the known limit, the cell table one row per cell word, and no act row under a proposal allow for every kind the
  decider stages.

## 4. When the allow is spent

The spend is the one step of the write that is not read-only. It runs LAST, inside the apply's savepoint, after the row is
inserted: `spendMayActAllow(w.allow)`, and a `false` there throws, so the savepoint undoes the row and the writer answers
`journal-append` (a fault, never a pass). The order inside one write:

1. The plan, read-only: the three-word state, the facts, the verdict. Every refusal here writes nothing and spends nothing.
2. The journal's append, then its apply: the apply re-makes the plan (still fresh), stamps the act line, inserts the row, spends.

| Refusal | Where | The allow afterwards | Case |
|---|---|---|---|
| `allow-forged`, `allow-spent`, `bad-row`, `allow-mismatch`, `cell-not-built` | the plan | unspent (still fresh, or never one) | `overlord-acts-store.test.ts`, the allow block |
| A taken operation key or natural key, `act-ceiling`, `unmeasured` | the plan | unspent | "a taken natural key, a taken operation key, a ceiling and a bad row each leave the allow fresh"; "an unreadable count refuses inside the write" |
| The journal refuses (`not-in-transaction`, `authority-rolled-back`, `authority-unmeasured`) | before the apply | unspent; the same write then passes | `actAllowStoreCases`: "a journal that refuses leaves the allow unspent" |
| The insert fails after the append (`journal-append`) | in the apply, before the spend | unspent; the same write then passes | `actAllowStoreCases`: "an insert that fails after the append" |
| The apply disagrees with its plan (`journal-append`) | in the apply, before the insert | unspent | "the apply that disagrees with its plan leaves the allow fresh" |
| The spend answers false after a fresh read (`journal-append`) | in the apply, last | the row undone; no line | `actAllowStoreCases`: "a spend that answers false after a fresh read is a fault" (a SQL trigger spends it mid-insert) |
| Two writes with one allow in one transaction | the second write's plan | spent by the first | "two writes in one transaction cannot both pass with one allow" |

**A rolled-back transaction.** When the door's transaction rolls back after an ok write (the door throws out of its `tx()`), the
row goes and the spend stays: the spend lives in memory and SQLite cannot undo it. That pair cannot be made safe in both directions
without the decider undoing a spend on a rollback, so this writer takes the safe one, never two rows from one allow. What a retry
then needs: a fresh allow, that is a new call of the decider's W2 door inside the retried transaction (which a door makes on every
call anyway). The same allow answers `allow-spent`. Case: "a transaction rolled back after an ok write keeps the spend and loses the
row".

## 5. The census

`server/test/overlord-act-writers.test.ts` replaces part one's pin. Every call of `writeActInTx` in `server/src` outside the store
passes, as its write's `allow`, an allow the same function took from its own call of `mayActW2`: `answer.allow` where `const answer
= mayActW2(…)` in that function, a local `const` holding that, or a local `const` write object whose `allow` is one of those. Red
controls: a literal allow, an allow from a parameter, from a parameter's answer, from a module variable, from the decider called
past its door, from the door called in a nested function, a destructured allow, a write object from a parameter, a write with no
allow, a call at module scope, a settle call and a writer passed on; four passing shapes are controls too. `settleActInTx` keeps its
no-caller pin until the settling lane. **At merge no production caller exists**: the census holds that, and the first production
caller of the act writer waits for act journal B (part one's note, section 6, said act journal A; ruled on call 2231).

**The writer keeps no record of its own** (call 2084). The same file's second block holds the store to the decider's read: it
builds no `Set`, `Map`, `WeakSet` or `WeakMap`, names neither `'spent'` nor `'forged'` itself, and its `allowRead` takes the state
from a call of `mayActAllowState`. Red controls: the interim this piece carried until the merge, a map of spent allows beside the
decider's read, a state made from the boolean check, the decider's read beside a spent word of its own, and no `allowRead`.

**The decider's own census** (`server/test/single-definition/overlord-may-act.test.ts`, by its holder's release after #3723
merged; the coordinator's call 2111):
- `MAY_ACT_IMPORTERS` gains the writer's row: `MayActAllow`, `mayActAllowState`, `spendMayActAllow`.
- Planted controls for the re-export rule's class arm: an exported class holding the decider as a static member, through a getter
  and through a static getter, and an exported object handing it out through a getter. Removing `ts.isClassDeclaration` from the
  exported-declaration arm reds exactly the three class controls (measured: 3 failed, 66 passed).
- The re-export rule sees five more forms, each a planted control, written red first (5 failed, 64 passed, before the rule):
  - a function declared, then named in an export list;
  - the same function exported as the default;
  - a class declared, then named in an export list;
  - a declaration inside an exported namespace;
  - a namespace declared, then named in an export list.
  The rule grew by six lines and the shared parser is unchanged: the top-level alias loop binds a function, class or namespace
  declaration that holds the decider, and the exported-declaration arm takes a namespace declaration. A function declared first
  that only calls the decider stays clean in each form, and that is a passing control too.

## 6. Departures, by slug

- **`the-write-names-its-programme`**: the plan compares the allow's target with "the row"; the row has no programme id or
  incarnation, so the write names them (section 2, item 1), and the row keeps the slug.
- **`allow-binds-programme-by-row-id-only`** (call 2083): see Known limits, 1.
- **`allow-state-interim-until-the-decider-read`** (call 2084): section 2, item 2. Closed at the merge: the interim is deleted.
- **`the-allow-is-spent-with-its-row`**: the plan says the allow is "consumed once" and places nothing; it is spent last inside the
  apply (section 4).
- **`the-write-names-its-cell-and-effect`**: the plan's `ActWrite` carries no cell and no effect, so a cell or an effect "changed
  alone" had nothing to differ from; the write names both, and the row still stores the allow's effect (F1).
- **`the-programme-pairing-is-a-bad-row`** (call 2083): an id without an incarnation, or the reverse, is `bad-row` with detail
  `programme`, decided in the verdict after the other shape checks and before the mismatch.
- **`the-allow-before-the-shape`**: the forged and spent arms run right after the transaction, before the shape, so nothing about a
  write (its keys, its counts) is read under an allow the decider did not mint or one already spent. The mismatch and the cell come
  after the shape, because the natural key they compare needs a target in shape, and before the keys and the ceilings.
- **`the-count-reads-the-allow`**: the ceiling re-check's groups are `writeCountGroups(allow.act, allow.effect)` and
  `actCeilingStep` is asked for the allow's act and effect (brief item 4). With the mismatch arm before it, the write's kind and the
  allow's act are equal on every path that counts, so this changes no answer; it says which fact the count reads.
- **`mutation-floors-two-new-keys`**: the store's allow read and its plan's ceiling re-check have sets of their own
  (`overlordActsStore.ts#allowRead` and `#planWrite`), each at floor 1, by packet to the floors file's holder.
- **Process.** No file was written with a shell command.

## 7. Mutation rows

Run with the in-tree runner (`server/test/sim/mutation-floors.test.ts`, filtered to the acts keys). No floor is lowered.

| Decider | Before (`main`) | After |
|---|---|---|
| `server/src/coord/overlordActs.ts#actWriteVerdict` | 14 of 14 | 39 of 39: W14 rewritten (the keys copied above the shape, since the allow lines now sit between them); V1 a forged allow goes on; V2 a spent allow read as forged; V3 the allow read after the shape; V4 and V5 the programme pairing not read, or read for one side only; nine comparisons dropped one at a time (act, effect, programme, incarnation, natural key, cell, generation, the widening's presence, the widening's slug); V6 the widening dropped whole; V7 the programme compared with its slug; V8 two fields compared in the other order; V9 the mismatch not read; V10 the cell not read; V11 to V13 a proposal, armed or by-grant cell built; V14 a cell word outside the table built; V15 the cell before the mismatch; V16 the allow compared after the keys |
| `server/src/coord/overlordActsStore.ts#applyWrite` | 1 of 1 | 6 of 6: A6 the allow never spent; A7 spent before the row is inserted; A8 spent before the append; A9 a spend that answers false passes; A10 the row stores a null effect |
| `server/src/coord/overlordActsStore.ts#allowRead` | new | 4 of 4, on the decider's read since the merge (the interim's three were rewritten): R1 a forged allow reads fresh; R2 a spent allow read as forged; R3 a spent allow read fresh; R4 the state not checked, every allow reads fresh |
| `server/src/coord/overlordActsStore.ts#planWrite` | new | 6 of 6: P1 the ceilings not re-run inside the write; P2 the count reads no programme; P3 the effect's group not counted; P4 the counts read the write's kind with no effect; P5 the write's fault check dropped and P6 the programme's shape arm dropped (fix round 1), each killed by the fault check's table |

The plan's by-hand list, each now a mutant above: skip the run-time assert (R1), count by kind only (P4, and part one's by-hand run
of the reader), check the ceiling after the append (P1: no re-check before the append is the same failure), write the act row under
a `proposal` allow (V11), store a NULL effect (A10), drop `widens` from the comparison (V6).

Left out as equivalent, measured: the row storing the caller's effect instead of the allow's (the mismatch arm makes them equal
before any row is written); the plan reading keys and counts under an allow that is not fresh (the verdict refuses it before any
of them).

**The run after the merge of `main`, on this box.** The floors suite ran with `-t overlordActs`:
- The verdict's sets passed.
- The store's four sets passed in about 4 to 14 s each before the merge. After it they each passed the suite's 120 s limit. That
  includes `applySettle`, which this round did not touch, and clean `main` at `15059a621f` timed out on the same set too.
- `main`'s seven new commits change no schema, runner or setup file.
- The box's disk was the bottleneck: I/O pressure read about 10% full stall. Each store case opens a fresh coordination database.

The same runner over the four store sets, from an untracked file with a 900 s limit, killed every mutant of every set: 4 of 4
sets green, in 1235 s. CI's quiet runner is the arbiter of the suite's own limit.

A8 is killed by every passing write, not only by the refusing journal's case: a spend before the append makes the apply's re-made
plan read the allow as spent, so the apply disagrees and throws. That is the apply's own check catching it.

## 8. Known limits

1. **The allow binds no programme in W2** (`allow-binds-programme-by-row-id-only`, call 2083). No reader binds a slug to a row id
   and incarnation, because the product gives a programme neither yet, so every caller passes null for both to the decider and to the
   write, and the writer cannot tell a write for one slug from a write for another under the same allow. The act, the effect, the
   natural key, the cell and the generation still bind, and one allow still never writes two rows; a store case pins both as
   measured behaviour. The coordinator ticketed the binding for the piece that gives programmes that identity
   (`act-allow-binds-programme-slug`).
2. **The spend outlives a rolled-back transaction** (section 4): the decider's registries live in memory, so a door that rolls
   back after an ok write keeps the spend and loses the row, and a retry asks the decider again.
3. **The row's `authority` is still the caller's text.** The allow carries its own `authority` (none, command, request, entry or
   grant, with an id); nothing in W2 compares the two or stores the allow's. The `by-grant` row of `ALLOW_CELL_WRITES` is where W3
   writes the grant's authority. Likewise the writer reads the allow's cell and never its word or its mode, so once grants exist a
   staged allow under a built cell would be written as a performed act. Latent in W2: no grant is passed (review 4296, call 2181).
4. **No production caller** (section 5): the first one waits for act journal B, so no door answers anything new at merge. No grant is passed by any door here: W2's door
   into the decider passes none.
5. **The whole test project's type check** is killed by the test slice's memory cap on this box (exit 137); it was run narrowed to
   the changed test files and their imports, clean, and the server's own type check ran whole, clean.

## 9. Fix round 1 (review 4296, the coordinator's call 2181)

- **The write's fault check, a row per shape arm** (F1). It is in `actAllowStoreCases`, in `server/test/actCases.ts`: "the write's
  fault check refuses each malformed field bad-row with its word, and the allow stays fresh". Each row answers `bad-row` with its
  arm's word as the detail, under a fresh allow, before any append, and the allow stays fresh. The rows:
  - the programme: an empty slug with both ids null, a programme that is not an object, a negative id, a fractional id, and a
    negative incarnation;
  - every older arm: the actor, the operation key, the operation, the fence, the request id, the opens, the targets (a kind
    outside the list, and not a list), the text (an empty authority, and a summary that is not a string), the widening and the
    checks.
  None was left. The plan set's P5 (the check dropped) and P6 (the programme arm alone dropped) are each killed by this table
  (measured, 6 of 6 in the set).
- **Known limit 3** names the unread word and mode of the allow.
- **The first part's carry** (ticket `act-rows-settle-line-other-transitions`), in its own group, `actSettleLineCases`. The store
  suite and the settle set's suite hold it. The write's apply set does not: with the cases inside its suite that set took 87 s of
  the floors suite's 120 s in CI, so the coordinator ruled the move.
  - A lane's and a boot pass's settle of a session's and an operator's row write the server's line on each transition: to
    refused, to unknown, unknown then done, and unknown then refused. That is sixteen cases.
  - The natural-key case of the write's apply asserts its detail: `act write apply disagrees with its plan (natural-key-taken)`.

## 10. What a running box gains at merge, and the design rule

Nothing at merge: no production caller writes an act row yet, so no answer of any door moves. The writer is ready for act journal
B's first caller. This piece adds no dependence on the coding harness: it is the product's own writer over the product's own decider,
read by the server.

## Corrected on the programme's ledger PR after review 4326 and call 2231 (2026-11-29)

The second review (round 2, narrow, at 1d1e7fea20) found nothing that held the landing (call 2230). The coordinator's call
2231 ruled one wording point. It is corrected here:

- Call 2231: sections 5, 8 (known limit 4) and 10 no longer say act journal A wires the first caller of the act writer. The first
  production caller waits for act journal B, as the census test's name and the store header now say.
