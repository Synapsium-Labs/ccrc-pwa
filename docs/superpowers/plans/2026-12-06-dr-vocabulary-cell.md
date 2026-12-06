# Delegated rulings PR 3: the vocabulary and the cell (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** Add the words an entrustment is made of, the catalogue edits of the spec's Table 2d, and the decider cell that
admits a ruling. When this PR lands nothing can rule yet. No door calls the new act kind, the W2 wrapper passes no
entrustment, and the rung the cell needs, `advise`, cannot be raised until the W2 route word ships. What this PR proves
is that the cell refuses everything it must refuse. Each refusal is pinned by a test, a property test and a mutation row.

**Architecture:** The vocabulary is a new L0 file, `shared/entrust.ts`, context K. It holds the states and their moves,
the deadlines, the return reasons, `ENTRUST_EXEMPT_CAUSES`, the placement of each ladder reader, the entrustable predicate
and the rung reason. It imports only sibling `shared/` files and no `node:*` module. The catalogue edits go in
`shared/overlord.ts`. The cell is in `server/src/coord/overlordMayAct.ts` (L1, C5, pure), as one step group that runs
only for a `rule-entrusted` act, before the path choice. Then come the decider's four edits: the `entrusted` path,
step 11 skipped, step 12's `entrusted:<id>` mint, and added members that can only refuse. The W2 wrapper passes "no
entrustment", so every path it can take answers as it does today. No migration and no door.

**Tech stack:** TypeScript (shared, server), vitest, the in-tree mutation runner (`server/test/sim/mutate.ts`).

**Spec:** `docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md`: "In short", section 2 (Tables 2a to
2j, Figure 1), section 6.4 (D1 to D7), Table 7b's PR 3 row and its guards, section 8's "The cell" and "The states", and the
"Later" items addressed to PR 3. Builds on PR 2 (#4285, migration 160), whose plan is
`docs/superpowers/plans/2026-12-04-dr-stated-none-effect.md` and whose task note is
`docs/superpowers/programs/overlord/dr-stated-none-effect.md`. Measured against `main` `532824d789`.

**Adds no dependence on the coding harness.** Every piece is a word list or a pure decision over facts the server already
reads (the ladder, the isolation read, the catalogue).

## In short

- **`shared/entrust.ts`** holds the states (`queued`, `handed`, `staged`, `ruled`, `returned`, `withdrawn`), the ten
  edges of Figure 1, the deadlines of Table 2g, the return reasons of Table 2h and `ENTRUST_EXEMPT_CAUSES =
  ['shared-user']` (Q4 yes). It places every ladder reader in a typed table, so a new reader does not compile until it is
  placed (Q3 below). It also holds the entrustable predicate (Table 2b and 2f, derived from the catalogue) and the rung
  reason (`rung-not-raised` or `released:rung`).
- **Catalogue (Table 2d, less `set-lane`):** a new cover, `entrusted`. `CLASS_COVERS.O3`, `approve-spec` and
  `widen-scope` gain it. A new carrier act kind, `rule-entrusted`. A new authority kind, `entrusted`. `set-lane` is
  PR 12's (Q1).
- **The cell** refuses in this order. A ruling that is not on the open entrustment's row at its revision. Any standing
  latch, and any binding condition with a cap at or below `advise`. Any standing read-by condition whose reader is placed
  `refuses`. The isolation step, which answers in the isolation read's own word. C81's derived `change-goal`. An added or
  unstated class member. Then the staging decision: every ruling it would stage is refused `entrust-refused:staging-absent`
  until PR 6.
- **What can allow in this PR:** after the split install, a class-none `pick-option` ruling (authority `none`) and an O5
  stated fact (authority `entry:<id>`). An O3 ruling is refused here: before the split install with the isolation word,
  after it `staging-absent`. The one exception is the commit re-check, state `staged`, which mints `entrusted:<id>`. No
  input reaches `staged` in this PR, because the cell's only staging answer is the refusal (Q5).

## What the code says, measured at `532824d789`

| Fact | Where | What it means for this PR |
|---|---|---|
| A member is covered only by a cover in both `CLASS_COVERS` and its row's `covers` | `overlordMayAct.ts#allowedForEvery` | `entrusted` must be added in both places, for O3 and for the two effects |
| Step 3 offers a candidate per cover fact: stated entry, request, command, grants | `overlordMayAct.ts#coverVerdicts` | The `entrusted` candidate is offered only for `rule-entrusted`, and `rule-entrusted` is offered no grant, command or request (Q2) |
| Step 11 asks `askOrAct` for every answer row | `overlordMayAct.ts#runPath` | Skipped for `rule-entrusted`. Step 10's evidence floor stays |
| The isolation step runs on the command and grant paths only | `runPath`, step 5 | The cell has its own isolation step, on every `rule-entrusted` path |
| `effectiveRung` answers the binding causes (a cap at or below the rung) and the read-by entries | `overlordLadder.ts#effectiveRung` | The cell reads that answer and the standing latches the same read took (Q4) |
| `LADDER_READER_MAP` holds one reader, `launch-profile-unmet`, which the gate's step 6 reads before any decider | `shared/overlord-ladder.ts` | The reader table places it `passes`: the gate refuses it first (spec "Later": Table 2e's row for `launch-profile-unengaged`) |
| `askOrAct`, arming and the grants lane are not ladder readers yet (W3) | none | `ENTRUST_REFUSING_READERS` is empty today, and the D7 case runs with a synthetic table |
| `classMembersOf` reads only a stated `none` as no member | `shared/overlord.ts` | The predicate reads it, never the class column itself (PR 2's note) |
| `ItemEffect` excludes the carriers by name in its type | `shared/overlord.ts` | `rule-entrusted` is excluded by name too; `ITEM_EFFECTS` is unchanged, because it filters carriers at run time |
| `overlord_acts.authority` is `TEXT NOT NULL` with no CHECK | `schema.ts`, migration 135 | `entrusted:<id>` needs no migration |
| The decider's importer census and its "every template is `said`" rule | `single-definition/overlord-may-act.test.ts` | The cell lives in the decider's file and writes every read through `said`. No new importer |

## The words

| Word | Kind | Home |
|---|---|---|
| `entrusted` | a cover kind, and an authority kind | `shared/overlord.ts` |
| `rule-entrusted` | an act kind | `shared/overlord.ts` |
| `ENTRUST_STATES`, `ENTRUST_TRANSITIONS`, `ENTRUST_TERMINAL_STATES`, `ENTRUST_DEADLINES` | the states, their moves and their deadlines | `shared/entrust.ts` |
| `ENTRUST_RETURN_REASONS` | Table 2h's reasons, each with who decides it and its parameter (`member`, `cause`, `readiness`, `verdict` or none) | `shared/entrust.ts` |
| `ENTRUST_EXEMPT_CAUSES` | `['shared-user']`, typed over `LadderCause` | `shared/entrust.ts` |
| `ENTRUST_READER_PLACES`, `ENTRUST_REFUSING_READERS` | each `LadderReader` placed `refuses` or `passes`; the refusing list derived from it | `shared/entrust.ts` |
| `NOT_ENTRUSTABLE_WHYS` | the predicate's closed list of why-words (Q6) | `shared/entrust.ts` |
| `EntrustCellReason` | the cell's refusal, one closed union (Q7) | `shared/entrust.ts` |

## Tasks

Each task starts red: its test is written and seen failing on the code before the change. Every guard gets a mutation
row: the deciders' rows through `server/test/sim/mutate.ts#runMutants`, in a new `server/test/sim/entrustSets.ts`, and
the existing `mayActSets.ts` for the decider. Wiring rows are one Edit-tool mutant each: the named suite runs once, then
the file is restored and compared byte for byte. Implementers are Sonnet subagents at high effort, one per task, and I
review every diff. Tasks 1 and 2 are independent; 3 needs 1 and 2; 4 and 5 need 3.

### Task 1: the catalogue edits (L0, `shared/overlord.ts`)

- [ ] `COVER_KIND_MAP` gains `entrusted: "the operator's open entrustment of this row at this revision"`.
- [ ] `CLASS_COVERS.O3` becomes `['grant', 'command', 'operator-request', 'entrusted']`. Every other class is unchanged.
- [ ] `approve-spec`'s covers become `['grant', 'command', 'entrusted']`. `widen-scope`'s become
  `['grant', 'command', 'operator-request', 'entrusted']`. No other row's covers change.
- [ ] A new row, `rule-entrusted`: "Rule on an entrusted item with one of its options", `answer: true`, `carrier: true`,
  `mayCarry: 'question-effect'`, `compensable`, compensator `correction-mail` (as the other two carriers), no covers,
  least strength `attributed` (so the decider's `strongest` makes it the effect's), rungs `ADVISE_UP` (chat refuse,
  advise allow, full allow), ceiling `counted('answer')`.
- [ ] `ACT_AUTHORITY_MAP` gains `entrusted`, and `ActAuthority`'s non-none arm takes it with its id.
- [ ] `ItemEffect` also excludes `rule-entrusted` by name. `ITEM_EFFECTS` is unchanged.

Red first: `overlord-act-catalogue.test.ts` (the `rule-entrusted` line of Table 4; the new covers of `approve-spec` and
`widen-scope`; Table 4b's O3), `overlord-may-act-vocab.test.ts` (six authorities, in order), `sim/actCatalogueSets.ts`
(the `answer` group counts `rule-entrusted`), and `dr-stated-none-effect.test.ts`'s `ITEM_EFFECTS` pin, which must stay
green unchanged.

Mutation rows (CAT-E-1 to CAT-E-6): `entrusted` added to `CLASS_COVERS.O5`; to `O7`; to `unknown`; to `approve-dod`'s
covers; `rule-entrusted`'s cell at `chat` set to `allow`; `rule-entrusted`'s `answer` set to `false`.

### Task 2: the vocabulary (L0, `shared/entrust.ts`)

- [ ] **States and moves.** `ENTRUST_STATE_MAP` with the six states. `ENTRUST_TRANSITIONS`: exactly Figure 1's ten
  edges, each named by its trigger (`queued -> handed`, `queued -> withdrawn`, `queued -> returned`,
  `handed -> ruled`, `handed -> staged`, `handed -> returned`, `handed -> withdrawn`, `staged -> ruled`,
  `staged -> withdrawn`, `staged -> returned`). `entrustMoveAllowed(from, to)`. The terminal states are derived (no
  outgoing edge), never listed by hand.
- [ ] **Deadlines (Table 2g).** `ENTRUST_DEADLINES`: `queued` for a tap 30 minutes, `queued` for a batch member the
  batch's bound (3 hours from its start), `handed` 20 minutes, `staged` 10 minutes of observed time or 8 hours of wall
  time. Each names the terminal state its deadline ends in (`returned`) and its reason word. `ENTRUST_BATCH_MAX = 50`.
  PR 4's retention reads them; nothing reads them in this PR but the D1 test.
- [ ] **Return reasons (Table 2h).** `ENTRUST_RETURN_REASON_MAP`, keyed by the head word, each with who decides it
  (`door`, `overlord`, `cell`, `lane`, `decider`, `restore`, `coordinator`) and its parameter. `entrustReasonText(r)`
  renders `operator-only:O2`, `entrust-refused:act-ceiling-hit`, `not-ready:renewing`. `readEntrustReason(text)` reads
  one back, answering `unknown` for any text it does not know, never a near word. The plain sentences stay the console's
  (PR 8).
- [ ] **The exemption and the readers.** `ENTRUST_EXEMPT_CAUSES: readonly LadderCause[] = ['shared-user']`.
  `ENTRUST_READER_PLACES: Readonly<Record<LadderReader, 'refuses' | 'passes'>>` = `{ 'launch-profile-unmet': 'passes' }`,
  with the reason in its comment. `ENTRUST_REFUSING_READERS` is derived from it.
- [ ] **The rung reason.** `entrustRungReason(operatorRung, effectiveRung)`: `rung-not-raised` when the operator's own rung
  is below `advise` (Pause and a manual step-down included; this word wins when a cap also holds), `released:rung` when only
  a cap holds the rung below `advise`, and `null` at `advise` or above. "Below `advise`" is read through `rungRank`, never
  a spelled list of rungs.
- [ ] **The entrustable predicate** `entrustable(row)` over a row's static facts: `rowKind` (`item` or `ask`), the item kind,
  whether it carries an action, its options count, its stored class (read through `classMembersOf`), its stored effect
  (read through `readStoredEffect`), the "Ask me" mark (`marked`, `not-marked` or `unmeasured`; nothing writes the mark yet,
  so today's callers pass `not-marked`), and `via` (`tap` or `batch`). It answers `{ ok: true, effect, members }` or a
  refusal: `no-stated-class`, `operator-only:<member or effect>`, `not-entrustable:<why>` or `unmeasured` (Q6). Coverage is
  **derived from the catalogue**, never written as a second table. An effect's members are covered for a tap when each
  member's `CLASS_COVERS` and the effect row's `covers` share `entrusted` or `stated-entry`, or when it has no members.
  An effect whose rungs refuse at every rung, or whose reversibility is `irreversible`, is never entrustable.
  `change-goal` is not a catalogue row, so C81 is the cell's (Task 3).

Red first: a new `server/test/dr-entrust-vocabulary.test.ts`:
- **D1, derived from the table.** Every non-terminal state has a deadline and an edge to a terminal state. Every
  terminal state has no edge out. Every state is reachable from `queued`. The edge list equals Figure 1's ten, written
  out by hand.
- **The return reasons.** Every head is Table 2h's, written out by hand. Each one round-trips through text and read. An
  unknown head, a missing parameter and a stray parameter each read `unknown`.
- **The reader places.** Every `LADDER_READER` is placed (also held by the type). `launch-profile-unmet` is `passes`.
- **The rung reason.** It holds over every pair of operator rung and effective rung: Pause (operator `chat`) answers
  `rung-not-raised`, a cap alone answers `released:rung`, and operator `off` under a cap answers `rung-not-raised`.
- **The predicate.** One case for each row of Tables 2b and 2f this PR can see.

Mutation rows (ENT-V-1 to ENT-V-14): an extra edge `ruled -> queued`; the edge `handed -> returned` dropped; the `handed`
deadline dropped; a terminal derived as "has a deadline"; `readEntrustReason` reading an unknown head as
`entrust-refused`; `launch-profile-unmet` placed `refuses` but derived as passing (the derivation inverted);
`ENTRUST_EXEMPT_CAUSES` gaining `unwitnessed-third`; `entrustRungReason` answering `released:rung` when both hold;
`entrustRungReason` reading `advise` as below; the predicate reading `classMembersOf`'s `unknown` as `[]`; the predicate
admitting an effect with no stated effect; the predicate admitting `secret`; the predicate admitting O3 in a batch; the
predicate's coverage reading only `CLASS_COVERS` (not the row's `covers`).

### Task 3: the cell and the decider's four edits (L1, `server/src/coord/overlordMayAct.ts`)

- [ ] **The facts.** `MayActFacts` gains `entrust`: `{ kind: 'none' }`, or `{ kind: 'open'; id; state; row; answerRow;
  statedMembers; addedMembers; ladder; latches; goalsSubject }`. Field by field:
  - `state` is the stored state word, read open only when both the row and the journal say so (PR 4 gathers it).
  - `row` and `answerRow` are the entrustment's row and the row the answer names, each `{ kind, id, revision }`.
  - `addedMembers` is the Overlord's own reading, or `unmeasured`.
  - `ladder` is `effectiveRung`'s answer, or `unmeasured`.
  - `latches` is every standing latch the same read took, or `unmeasured`.
  - `goalsSubject` is `not-goals`, `keeps-the-definition-of-done`, `changes-the-definition-of-done-or-pin` or `unmeasured`.

  All of it is one object, so no other act carries a field it does not read. The W2 wrapper passes `{ kind: 'none' }`,
  named field by field as its header requires.
- [ ] **The cell's answer.** `MayActAnswer` gains a fourth arm, `{ kind: 'entrust-refused'; reason: EntrustCellReason;
  evidence }` (Q7). `mayActRank` ranks it 0. `MAY_ACT_STEP_MAP` gains five steps, in this order: `entrust-target`,
  `entrust-ladder`, `entrust-isolation`, `entrust-subject`, `entrust-staging`. They come before step 3's path choice, so
  the cell's word is the answer whatever any path would say.
- [ ] **The cell, for `rule-entrusted` only, first match:**
  1. **The one-target rule.** No open entrustment, or a state other than `handed` or `staged`: `entrustment-ended`. A row
     that differs in kind or id: `not-the-entrusted-row`. Another revision (an ask key, for an ask): `revision-stale`. A
     state word or row that cannot be read: `unmeasured`.
  2. **The ladder, failing closed.** If `ladder` or `latches` is unread: `unmeasured`. Otherwise these refuse, in order:
     - any standing latch, whatever its cap: `entrust-refused:<cause>`, or `entrust-refused:unknown` when its cause is not
       known (Q4);
     - any binding condition, standing or unmeasured, with a cap at or below `advise`, unless its cause is in
       `ENTRUST_EXEMPT_CAUSES`: `entrust-refused:<cause>`, or `:unknown` for a condition this build does not know;
     - any read-by entry, standing or unmeasured, whose reader is placed `refuses`: `entrust-refused:<cause>`.

     Causes are read from the ladder's answer, never from a second list.
  3. **Isolation, on every path.** Isolated means a measured `separate-user` or `separate-host`, with no `shared-user`
     binding in the ladder's answer. A class-none or O5 ruling that is not isolated is staged: the exemption, Q4. Any other
     ruling that is not isolated is refused `server-not-isolated` (a measured `shared-user`) or `unmeasured` (anything
     else). Never `entrust-refused:shared-user`.
  4. **C81.** `changes-the-definition-of-done-or-pin` refuses `operator-only:change-goal`. `unmeasured` refuses
     `unmeasured`.
  5. **Added and unstated members.** Any added member, or any stated member, outside the carried effect's own members
     refuses `operator-only:<member>`. An unread `addedMembers` refuses `unmeasured`.
  6. **Staging.** It stages every O3 ruling, and every ruling that step 3 staged. At state `staged` (the commit re-check)
     nothing is staged again. A ruling to stage is refused `entrust-refused:staging-absent` until PR 6.
- [ ] **The four decider edits:**
  - (a) `coverVerdicts` offers an `entrusted` candidate only for `rule-entrusted` with an open entrustment, and offers
    `rule-entrusted` no grant, command or request (Q2).
  - (b) Step 11 skips `askOrAct` for `rule-entrusted`. Step 10's evidence floor still runs.
  - (c) Step 12 mints `{ kind: 'entrusted', id }` on the `entrusted` path.
  - (d) Added members come in only through the cell's step 5, so they can only refuse.
- [ ] `isMayActKebab` admits the new words from their L0 homes (the step names from `MAY_ACT_STEP_MAP`, the reason heads
  from `shared/entrust.ts`), so the coordination kebab census sees no stray token.

Red first, in a new `server/test/dr-entrust-cell.test.ts` (the named cases) and in `sim/mayActSets.ts` (the oracle and
the property cases):
- **Table 2e, one case per row.** Each case runs the real `effectiveRung` over a ladder fact set, then the decider:
  - off-model at an operator rung of `full` refuses `entrust-refused:off-model`;
  - an unknown-cause latch refuses `entrust-refused:unknown`;
  - the audit latch's ten-point drop, a synthetic latch row with cap `advise` (its row is W3's), refuses by its key;
  - `act-ceiling-hit`, `unwitnessed-third`, `invariant-violation` and `no-witness-since-boot` each refuse by key;
  - `shared-user` answers the isolation word, never `entrust-refused:shared-user`;
  - the missed drill, a synthetic latch, refuses as a latch;
  - a condition this build does not know, and the `chat` caps, are stopped by the rung step first (asserted with
    `rungStep`), and so is the operator's own rung below `advise`, which `entrustRungReason` names.
- **D7, a property test with a synthetic cause table.** Draw latches and conditions with random kinds, caps, readings,
  known or not, and readers placed either way. The cell refuses exactly when the hand-written rule says so:
  - a binding cause at or below `advise`, known or not, refuses;
  - a read-by condition refuses only when its reader is placed `refuses`;
  - the only exemption is a cause in `ENTRUST_EXEMPT_CAUSES`.

  A CONTROL case shows that a reader placed `passes` does not refuse.
- **The isolation step on both installs.**
  - One box (`shared-user`): class none and O5 are staged, then refused `staging-absent`; O3 is refused
    `server-not-isolated`.
  - Two boxes (`unmeasured`): the same, with `unmeasured`.
  - A measured separate user: class none allows with authority `none`, O5 allows with `entry:<id>`, and O3 is refused
    `staging-absent`.
- **Staging absent, per lane:** class none, O5 and O3, each where it would stage.
- **The four edits together.**
  - The evidence floor and the skipped `askOrAct`: `askOrAct` `ask` with evidence `enough` allows, and evidence `too-weak`
    refuses `evidence-too-weak`.
  - The `entrusted` path at the commit re-check mints `entrusted:<id>`.
  - A grant or a command offered with `rule-entrusted` adds no path.
  - An `entrusted` cover is never offered to any other act kind.
- **C81:** each of the four `goalsSubject` words.
- **D4, a property test.** Over every stated class, every effect in the catalogue, both row kinds, every item kind, with
  and without an action, any options count, either "Ask me" word and `via` tap or batch, the predicate and the decider
  never allow `entrusted` to cover:
  - O1, O2, O4, O6, O7, O8 or `unknown`;
  - `approve-dod`, `accept-limit`, or an effect whose subject derives to `change-goal`;
  - an irreversible effect or a refuse-cell effect;
  - a `secret` item, an O3 ask, an "Ask me" row, or O3 in a batch.

  The never list is written out by hand. Further cases:
  - Only `CLASS_COVERS.O3`, `approve-spec` and `widen-scope` gain `entrusted`, compared with a hand-written copy of
    `main`'s table.
  - Adding a member to the stated or added set never turns a refusal into an allow: a monotonicity property over the cell.
  - A class-none or O5 entrusted allow mints authority `none` or `entry`, never `entrusted`. That is the half of "never
    validates a `goals modify` reference" this PR can hold; the arm is PR 6's.
  - The decider has no option or span input, so "an answer that is not an option is refused" is PR 5's door. D4's case
    for it waits there, as the spec's "Later" item says.
- **The existing properties.** The oracle in `sim/mayActSets.ts` gains `rule-entrusted`, the cell and the `entrusted`
  cover, written from this plan's rule list and never from the decider. The exhaustive kind × effect × cell × facts
  cases, the 2000 drawn cases and the monotonicity property (Table 11.7b) run over the widened facts.

Mutation rows (ENT-C-1 to ENT-C-20), through `mayActSets.ts` and `entrustSets.ts`:
- 1 to 4, the one-target rule: it skipped; the revision compare dropped; `staged` not read as open; an unread state read
  as `handed`.
- 5 to 8, the ladder: latches read only at or below `advise`; an unknown latch passing; conditions read at `< advise`
  rather than `<=`; an unmeasured condition skipped.
- 9 and 10, the readers: the read-by arm dropped; the readers' place ignored.
- 11 to 13, isolation and the exemption: the exempt list ignored, so the cell answers `entrust-refused:shared-user`; the
  isolation step skipped for class none; `unmeasured` read as isolated.
- 14 and 15, C81: dropped; unmeasured read as `not-goals`.
- 16 and 17, members: added members ignored; stated members ignored.
- 18, staging-absent dropped, so the ruling allows.
- 19, step 11 skip extended to every answer kind.
- 20, the `entrusted` candidate offered to `answer-item`.

### Task 4: wiring rows and the census

- [ ] Wiring mutants, one Edit-tool mutant each:
  - the W2 wrapper passes an open entrustment it built itself (`overlord-may-act-w2` reds);
  - `isMayActKebab` drops the entrust heads (the kebab census reds);
  - `rule-entrusted`'s row is dropped (`overlord-act-catalogue` reds).
- [ ] Add mutation floors for the two new sets in `sim/mutation-floors.json`, at the measured killed count.
- [ ] Run the four whole-tree guards before the first push: the rings census, `single-definition`, `deviation-refs`, and
  the ledger guard's layout arm.

### Task 5: the task note and the full gate

- [ ] `docs/superpowers/programs/overlord/dr-vocabulary-cell.md`. It covers what was built, the departures, the mutation
  rows, and the seams PR 4 takes. Those seams are the `entrust` facts, the deadlines, the return reasons, the rung reason
  and `entrustable`. It has one line on harness dependence ("none") and one on the advisories ticket.
- [ ] Full gate through `ccrc test --`: the server typecheck, the test typecheck, and every suite named above. The full
  server suite is CI's.

## Files, and the claims they need

Measured from the claims list on 2026-12-06 (77 claims): no path below is held. Every path is claimed at the go, all or
nothing. No peer packet is needed. If a holder appears before the go, I send that holder a packet first.

| File | Task | Held by another run? |
|---|---|---|
| `shared/overlord.ts` | 1 | no |
| `shared/entrust.ts` (new) | 2 | no |
| `server/src/coord/overlordMayAct.ts` | 3 | no |
| `server/src/coord/overlordMayActW2.ts` | 3 | no |
| `server/test/dr-entrust-vocabulary.test.ts` (new), `server/test/dr-entrust-cell.test.ts` (new), `server/test/sim/entrustSets.ts` (new) | 2, 3 | no |
| `server/test/sim/mayActSets.ts`, `server/test/overlord-may-act.test.ts` | 3 | no |
| `server/test/overlord-act-catalogue.test.ts`, `server/test/sim/actCatalogueSets.ts`, `server/test/overlord-may-act-vocab.test.ts` | 1 | no |
| `server/test/sim/mutation-floors.json` | 4 | no |
| `server/test/mail-routes.test.ts` (only if the kebab census needs a row beyond `isMayActKebab`) | 4 | no |
| `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` (this plan), `docs/superpowers/programs/overlord/dr-vocabulary-cell.md` (new) | 5 | no |

**The advisories ticket (dr-stated-none-advisories).** Its two edits, adding `none` to the O1 to O8 lists in
`shared/api.ts` and `shared/lane-arm.ts`, are in files this PR does not touch. Its table nit is in PR 2's task note,
which a worker PR may not edit. So nothing of it is folded here, and the note says so.

## Census rows that move

| Census | Row | Change |
|---|---|---|
| `overlord-may-act-vocab.test.ts` | `ACT_AUTHORITY_KINDS` | five words to six (`entrusted` last) |
| `overlord-act-catalogue.test.ts` | Table 4 | `rule-entrusted` line; `approve-spec` and `widen-scope` covers; Table 4b O3 |
| `sim/actCatalogueSets.ts` | the ceiling census | `answer` group: `answer-item`, `answer-ask`, `pick-option`, `rule-entrusted` |
| `single-definition/overlord-may-act.test.ts` | importers, minter, `said` | unchanged: checked, not edited |
| `single-definition/ladder-rung-words.test.ts` | "only the catalogue maps class words to covers", "no file spells a list of act kinds" | unchanged; `shared/entrust.ts` derives coverage from the catalogue and spells no act-kind list. Checked |
| `sim/mutation-floors.json` | two new sets | added |
| the box-token census, `auth/gate.ts`, `overlordDoors.ts` | none | no door in this PR |

## Open questions, each with my recommendation

- **Q1. `set-lane` in this PR.** Table 2d lists it, but Table 7b gives "the `set-lane` effect and its `lane` ceiling
  group" to PR 12. PR 12 waits on wave 311. Recommended: **leave it to PR 12.** A row with no decider that takes the
  entrusted actor would sit unused, and its ceiling group would be a second change to the census.
- **Q2. Which covers `rule-entrusted` takes.** The spec gives the `entrusted` arm "only for a `rule-entrusted` act" and
  names the authority on every path: `none`, `entry:<id>` or `entrusted:<id>`. It does not say whether a grant, a command
  or a request may also cover a ruling. Recommended: **class none, a stated entry and the entrustment only.** A ruling is
  your tap. If a grant could carry it, the best-path rule would answer `allow-by-grant` and mint a grant's authority on a
  ruling. The opposite pin holds as well: `entrusted` is never offered to any other act kind.
- **Q3. The readers' list.** `askOrAct`, arming and the grants lane are not ladder readers today. A list of names
  typed as text would let W3 add a reader under another spelling, and the cell would then fail open. Recommended: **a
  table typed over `LadderReader`** (`ENTRUST_READER_PLACES`). A new reader does not compile until it is placed, as
  `ENTRUST_LANE_PLACES` does for lanes. `ENTRUST_REFUSING_READERS` is derived from it. `launch-profile-unmet` is placed
  `passes`, because the gate's step 6 refuses it for every door before any decider. That settles the spec's "Later" item
  on Table 2e.
- **Q4. The missed drill, and latches above `advise`.** The spec's "Later" item asks either for "any standing latch is
  refused" or for relabelling the drill row. `effectiveRung`'s `binding` drops a latch whose cap is above the rung, so it
  cannot see such a latch. Recommended: **any standing latch refuses, whatever its cap.** The cell reads the standing
  latches the same ladder read took. This is the fail-closed reading, and the drill row needs no relabel.
- **Q5. The commit re-check in this PR.** At state `staged` the cell runs as the commit, which is where
  `entrusted:<id>` is minted. Recommended: **admit it.** Nothing can reach `staged` before PR 6, because the cell's only
  staging answer here is the `staging-absent` refusal, and a property case pins that. Without it the mint would be dead
  code, and its mutation row would survive. The other option is to refuse `staged` as well and leave the mint untested
  until PR 6.
- **Q6. The predicate's why-words.** Recommended:
  - `not-entrustable:` takes `secret`, `action`, `task`, `no-options`, `ask-me`, `unknown-effect` and `spec-or-scope-in-a-batch`;
  - `no-stated-class` covers no class, `unclassed`, or no effect;
  - `operator-only:<member or effect>` covers a never-list class or a never effect.

  An ask is entrustable only as class `none` with `pick-option`. Asks carry no effect before PR 9, so today every ask
  reads `no-stated-class`. PR 9 adds the effect and PR 11 adds the `another-way` mode, each as one more word.
- **Q7. The shape of the cell's refusal.** Recommended: **a fourth answer arm**, `entrust-refused`, carrying one
  `EntrustCellReason` from L0. Two other ways were weighed. A cause folded into evidence text would be a seam PR 4 parses
  back. A new member of `MAY_ACT_WORDS` with no room for the cause would be a null overloaded with the cause. The arm keeps
  every existing word's meaning and lets PR 4 map it straight onto a return reason.
- **Q8. Deviation numbers.** If you rule Q2, Q3, Q4 and Q7 as departures from the spec's text, I need a block of four.
  Q5 is within the spec's room. Recommended: **issue four at the go.** I write them in before the push.

## Departures by slug (numbered under Deviations found)

- **rule-entrusted-takes-no-grant-command-or-request** (Q2).
- **reader-places-typed-over-every-reader** (Q3).
- **any-standing-latch-refuses-an-entrusted-ruling** (Q4).
- **the-cell-answers-its-own-arm** (Q7).

## Deviations found

The go (call 3827) ruled Q1 to Q8 as recommended and issued D-9480 to D-9483, one per departure above. Each is defined
here in the commit that first uses it.

- **D-9480** (rule-entrusted-takes-no-grant-command-or-request, Q2). The spec names the authority on each path of a ruling
  (`none`, `entry:<id>` or `entrusted:<id>`) but does not say whether a grant, a command or an operator request may cover
  one. `rule-entrusted` has no cover of its own, and the decider offers it no grant, command or request candidate: a ruling
  rests on class none, a stated entry or the open entrustment only. The opposite pin holds as well: the `entrusted`
  candidate is never offered to any other act kind.
- **D-9481** (reader-places-typed-over-every-reader, Q3). The spec names the cell's refusing readers as a list
  (`askOrAct`, arming and the grants lane), none of which is a `LadderReader` yet. `ENTRUST_READER_PLACES` is a table typed
  over every `LadderReader`, each placed `refuses` or `passes`, so a reader W3 adds does not compile until it is placed, and
  `ENTRUST_REFUSING_READERS` is derived from it. `launch-profile-unmet` is placed `passes`, because the gate's step 6 refuses
  it for every door before any decider. The list is empty today, and the D7 case runs over a synthetic table.
- **D-9482** (any-standing-latch-refuses-an-entrusted-ruling, Q4). The spec's cell refuses a binding cause at or below
  `advise` and an unknown latch, and its "Later" item asks how the missed drill (a latch whose cap may sit above `advise`) is
  refused. `effectiveRung`'s `binding` drops a latch capped above the rung, so the cell reads the standing latches the same
  ladder read took, and any standing latch refuses a ruling whatever its cap: `entrust-refused:<cause>`, or
  `entrust-refused:unknown` for a cause this build does not know. The drill row needs no relabel.
- **D-9483** (the-cell-answers-its-own-arm, Q7). The spec names the cell's refusals (`entrust-refused:<cause>`, the
  isolation words, `operator-only:<member>`, `revision-stale`) without saying how the decider answers them. `MayActAnswer`
  gains a fourth arm, `{ kind: 'entrust-refused', reason: EntrustCellReason, evidence }`, with one closed list of heads in
  L0 (`ENTRUST_CELL_REASON_MAP`). `mayActRank` ranks it 0. Every existing word keeps its meaning, and PR 4 maps the arm
  straight onto a return reason.

Plan slip, no number: Task 1 said `dr-stated-none-effect.test.ts`'s `ITEM_EFFECTS` pin would stay green unchanged. Its
excluded list is written by hand, so it names `rule-entrusted` too (claimed and edited, one word).
