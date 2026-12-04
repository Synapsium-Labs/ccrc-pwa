# Delegated rulings PR 2: the stated class `none` and the effect (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** A coordinator can state class `none` on an item it raises for the operator's preference, with the effect
`pick-option`. Every item the coordinator raises can carry an `effect`, which the raise door reads and stores in
`operator_items.effect`. The catalogue gains the `pick-option` effect row. The coordinator skill gains the O7 line of
the delegated rulings spec, section 2.2: a preference whose wrong pick would be costly, and that the coordinator cannot
infer, is O7, never `none`.

**Architecture:** The words are L0, in `shared/overlord.ts`. `none` becomes a stated class word beside O1 to O8. It is
not a class member: it states that the item's member set is empty. The `pick-option` row joins
`OVERLORD_ACT_KIND_MAP`. A new L0 reader, `classMembersOf`, gives the member set a stored class word stands for, so an
absent class reads `unknown` and never `none`. The one L1 decider of the class, `server/src/coord/askClass.ts`, gains
`readStatedEffect`. The item door (`ledgersRoutes.ts`) calls it after `readStatedClass`. The item raise
(`ledgersStore.ts#raiseItemInTx`, already the one writer of `operator_items`) writes the new column. The ask release
door (`questions.ts#release`, one writer `CoordStore.declineAsk`) takes `none` through the same `readStatedClass`, with no
code change there. The ask's effect is PR 9's.

**Tech stack:** TypeScript (shared, server, pwa), Fastify, `node:sqlite` (one migration), vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md`: "In short", section 2.2 (Q1,
answered yes on item 879), Tables 2a to 2d, Table 6b (the rows for `operator_items.operatorClass`, `asks.releaseClass`,
`operator_items.effect` and `asks.releaseEffect`), and Table 7b's PR 2 row with its guards. Builds on #4222 (the ask
list, migration 158), whose plan is `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md`. Measured against
`main` `74d111841a`.

**Adds no dependence on the coding harness.** The class and the effect are fields on the server's own item door,
checked by a server decider and stored in `coord.db`. The O7 line is skill text the coordinator already reads. Nothing
new is read from Claude Code.

## In short

- **`none` is stated, never assumed.** A raise with no class still stores `unclassed` in shadow, or is refused
  `class-required` live. `classMembersOf` reads `unclassed`, NULL and any word this build does not know as `unknown`.
  Only a stored `none` reads as the empty set.
- **`none` goes with `pick-option`, and `pick-option` goes with `none`.** A stated `none` without the effect
  `pick-option` is refused. So is `pick-option` with any other class, and `pick-option` on an item with no options to
  pick (anything but a `decide` item).
- **The effect is one act kind from the catalogue**, never a carrier (`answer-item`, `answer-ask`). It is optional on O1
  to O8 in this PR, as clause 24 asks for it but nothing refused its absence until now (open question Q4).
- **One writer each.** The raise writes `operatorClass` and `effect`. The release door keeps `releaseClass`. No second
  writer is added.
- **The O7 line goes in the decision procedure**, a reference file of the coordinator skill, pinned verbatim by
  `coordinator-skill.test.ts`. `SKILL.md`'s contract ends 12 bytes inside its restore budget and the file may not grow
  without a new clause, so the line cannot go there (open question Q2).

## What the code says, measured at `74d111841a`

| Fact | Where |
|---|---|
| `OVERLORD_CLASS_MAP` holds O1 to O8 and `unknown`. `StatedClass` is every class but `unknown`. `STATED_CLASSES`, `isStatedClass`, `readStoredClass` and `readShownClass` all derive from that map | `shared/overlord.ts` |
| A comment on `StoredClass` says PR 2 adds `none` "as a row of `OVERLORD_CLASS_MAP`". The spec does not say so; Q1 below recommends otherwise and this PR rewrites the comment | `shared/overlord.ts#StoredClass` |
| `CLASS_COVERS` is a `Record<OverlordClass, …>`. An act row's `classes: []` already means class none, and `effectiveClasses` yields no member for it | `shared/overlord.ts` |
| `readStatedClass` is the one reader of a stated class, for the raise (`operatorClass`) and the release (`class`). `classToStore` gives `class-required` live, `unclassed` in shadow | `server/src/coord/askClass.ts` |
| `parseRaise` reads no `effect`. Unknown body fields are ignored | `server/src/coord/ledgersRoutes.ts` |
| Clause 24 already says "Raise operator-bound items … with `operatorClass` and the effect set" | `ccd/coordinator-skill/SKILL.md` |
| `SKILL.md`'s contract ends at byte 16,738 of the 16,750 budget. The file is 25,619 bytes against a cap of 25,622, and R5 lets it grow only by an appended clause | `server/test/skill-size-ratchet.test.ts`, `server/test/skill-size-caps.json` |
| Migrations are positional. `main` ends at 158 (#4222). #4232 takes 159 next, and #4244 and #4255 follow | `server/src/coord/schema.ts` |
| Two rewind fixtures undo migrations by position | `server/test/limit-samples-store.test.ts`, `server/test/run-close-switch.test.ts` |

## The words

| Word | Kind | Home |
|---|---|---|
| `none` | a stated class word, not a class member | `shared/overlord.ts` (`STATED_NONE`) |
| `pick-option` | an act kind, the routine effect: "Answer a routine question with one of its options" | `shared/overlord.ts` (`OVERLORD_ACT_KIND_MAP`) |
| `bad-effect` (400) | a refusal: an effect this build does not know, a carrier, or a server act | `shared/refusal.ts#ASK_CLASS_REFUSALS` |
| `effect-mismatch` (400) | a refusal: `none` without `pick-option`, `pick-option` without `none`, or `pick-option` on an item with no options | `shared/refusal.ts#ASK_CLASS_REFUSALS` |

## Tasks

Each task is red first: its test is written and seen failing on the code before the change. Every guard gets a mutation
row, measured with `server/test/sim/mutate.ts#runMutants` for the deciders, as #4222 did, and with one Edit-tool mutant
per row for the wiring, its suite run once and the file restored and compared byte for byte. Implementers are Sonnet
subagents at high effort, one per task, and I review every diff.

### Task 1: the words (L0, `shared/overlord.ts`)

- [ ] `STATED_NONE = 'none'` and its text in a small map of its own (`STATED_NONE_MAP`), never a row of
  `OVERLORD_CLASS_MAP`. `StatedClass` becomes `Exclude<OverlordClass, 'unknown'> | typeof STATED_NONE`.
  `STATED_CLASSES` is O1 to O8 then `none`. `isStatedClass` takes `none`. `statedClassText(c)` answers each stated
  word's text, through `overlordClassText` for O1 to O8. `readStoredClass` and `readShownClass` follow unchanged.
- [ ] `classMembersOf(stored)`: `none` is `[]`; O1 to O8 is `[that class]`; `unclassed`, NULL, `unknown` and anything
  else is `['unknown']`. This is the guard "a raise with no class reads `unknown`", which PR 3's entrustable predicate
  reads.
- [ ] The `pick-option` row, as Table 2d writes it: `classes: []`, `answer: true`, `compensable`, compensator
  `correction-mail`, no covers, rungs `FULL_ARMED`, ceiling `counted('answer')`, off the critical list.
- [ ] The effect words: `ItemEffect` is an Overlord act kind whose row is not a carrier; `isItemEffect` reads the
  actor and carrier fields. `readStoredEffect(v)` gives NULL as null, a known effect as itself, and any other text as
  `unknown`, never null.
- [ ] Rewrite the `StoredClass` comment to say what this PR did.

Red first: `overlord-ask-list.test.ts` (the stated list with `none`; `isStatedClass('none')` true; `unknown` still
refused), `overlord-act-catalogue.test.ts` (the `pick-option` tuple), a new `server/test/dr-stated-none-effect.test.ts`
(`classMembersOf` over every stored word, `readStoredEffect`, `isItemEffect` refusing both carriers),
`single-definition/ladder-rung-words.test.ts` (`STATED_CLASSES`, the stated texts' one home).

Mutation rows: `classMembersOf` reading NULL as `[]`; `classMembersOf` reading `unclassed` as `[]`; `isStatedClass`
dropping `none`; `readStoredEffect` folding an unknown word into null; `isItemEffect` admitting a carrier;
`pick-option`'s `classes` set to `['O3']`; its reversibility set to `reversible`.

### Task 2: the decider (L1, `server/src/coord/askClass.ts`)

- [ ] `readStatedEffect({ effect }, subject, stated)`, after `readStatedClass`: absent or null is no effect; a value
  that is not an item effect is `bad-effect`; `none` without `pick-option` is `effect-mismatch`; `pick-option` with any
  stated class but `none` (none stated included) is `effect-mismatch`; `pick-option` on any subject but `decide` is
  `effect-mismatch`.
- [ ] `none` on a `secret` item stays `bad-class` (O4 by its kind), unchanged.
- [ ] The two words join `ASK_CLASS_REFUSALS`, so `isAskClassKebab` admits them with no hand list.

Red first: `ask-class.test.ts` cases for each refusal and each pass. Mutation rows: a new set in
`server/test/sim/askClassSets.ts`, run by `ask-class.test.ts` as #4222's sets are: each refusal arm removed, the
`decide` check removed, the carrier check removed.

### Task 3: the migration and the store

- [ ] Migration 159 (provisional, positional): `ALTER TABLE operator_items ADD COLUMN effect TEXT;`, no CHECK, NULL for
  a row from before the column or with no effect stated. Its comment says how to renumber at land-sync, as 158's does.
- [ ] `RaiseItemInput.effect`, `ItemRow.effect` (read through `readStoredEffect`), `ITEM_COLS`, and the insert in
  `raiseItemInTx`. `checkRaise` shares the item door's effect decider: it throws on an invalid effect word or a mismatch
  with the class or kind, whoever raises. The server's existing items omit the effect and still store NULL.
- [ ] Both rewind fixtures gain `ALTER TABLE operator_items DROP COLUMN effect` at 159's place.

Red first: a store round trip in the new test file (`none` with `pick-option` read back; NULL read back as null; a
stored word of a newer build read back as `unknown`); `checkRaise` throwing on `answer-item`; the schema count. Mutation
rows: the insert writing NULL always; `checkRaise`'s effect check removed.

### Task 4: the item door

- [ ] `POST /api/programmes/:slug/items` reads `effect` through `readStatedEffect`, before any write, in shadow as in
  live, and hands it to the raise.
- [ ] The item views carry `effect` beside `operatorClass`, spread only when non-null, so an older console reads
  nothing new (open question Q8). `shared/ledgers.ts`'s item view type gains `effect?: ItemEffect | 'unknown'`.
- [ ] The release door is untouched: `none` reaches it through `readStatedClass`.

Red first, in `ledgers-coordinator-routes.test.ts`: a `decide` item stated `none` with `pick-option` stored and read
back; `none` with no effect refused `effect-mismatch`; `none` with `approve-spec` refused; `pick-option` with O3, and with
no class, refused; `none` with `pick-option` on a `value` item and on a `do` item refused; `effect: 'answer-item'` refused
`bad-effect`; O3 with `approve-spec` stored; a raise with no class in shadow stored `unclassed`, whose
`classMembersOf` is `['unknown']`. In `asks-routes.test.ts`: a release stating `none` stored as `none`. Mutation rows,
one Edit-tool mutant each: the door not calling `readStatedEffect`; the door dropping the effect from the raise input;
the view dropping `effect`.

### Task 5: the console (Waiting on you)

- [ ] `pwa/src/ledgers/askClassWords.ts`: a `none` row reads `none · <its text>` through `statedClassText`, and the
  counts line lists `none` after O8.

Red first: `pwa/test/ask-class-words.test.ts`. Mutation row: `classLabel` falling back to the other words for `none`.

### Task 6: the skill text

- [ ] `ccd/coordinator-skill/references/decision-procedure.md`, in the O7 and O8 bullet, the O7 line of section 2.2
  in the skill's voice: "A preference whose wrong pick would be costly and that you cannot infer is O7, with its
  `notInferable`, never `none`." Beside it, one sentence on `none`: state it only on a `decide` item you chose to raise
  for the operator's preference that touches no operator-only class, with `"effect":"pick-option"`; an item with no
  class is never `none`.
- [ ] `ccd/coordinator-skill/references/wave-lifecycle-asks.md`: the release names its class, "O1 to O8, or `none`".
- [ ] `server/test/coordinator-skill.test.ts`: a case pinning the O7 line verbatim, once, in the decision procedure.
  `CONTRACT` and `SKILL.md` do not change, so no clause moves.

Mutation row: the O7 line deleted, and the line reworded by one word, each reds the pin.

### Task 7: censuses, the task note and the full gate

- [ ] The coordination directory's kebab census (`mail-routes.test.ts`): `pick-option` is never a literal in
  `server/src/coord`; the decider reads it from L0.
- [ ] The ask list's one-home guard (`ASK_LIST_KNOWN_COPIES`): `none`'s text must have no copy in the tree. Its wording
  is chosen so the delegated rulings spec's phrases do not match it.
- [ ] The refusal status census reads the two new words from `ASK_CLASS_REFUSALS`.
- [ ] The task note, `docs/superpowers/programs/overlord/dr-stated-none-effect.md`: what was built, departures, the
  mutation rows, the dependence line.
- [ ] Full gate through `ccrc test`: server, pwa and both typechecks.

## Files, and the claims they need

Measured from the claims list on 2026-12-04. Every path below is claimed at the go, all or nothing.

| File | Task | Held by another run? |
|---|---|---|
| `shared/overlord.ts` | 1 | no |
| `shared/refusal.ts` | 2 | no |
| `shared/ledgers.ts` | 4 | **yes**: claim 9155, run 4498. Peer packet planned |
| `server/src/coord/askClass.ts` | 2 | no |
| `server/src/coord/ledgersRoutes.ts` | 4 | no |
| `server/src/coord/ledgersStore.ts` | 3 | no |
| `server/src/coord/schema.ts` | 3 | **yes**: claim 9204, run 4498. Peer packet planned |
| `pwa/src/ledgers/askClassWords.ts` | 5 | no |
| `ccd/coordinator-skill/references/decision-procedure.md` | 6 | no |
| `ccd/coordinator-skill/references/wave-lifecycle-asks.md` | 6 | no |
| `server/test/limit-samples-store.test.ts`, `server/test/run-close-switch.test.ts` | 3 | **yes**: claim 9253, run 4498. Peer packet planned |
| `server/test/dr-stated-none-effect.test.ts` (new) | 1, 3 | no |
| `server/test/ask-class.test.ts`, `server/test/sim/askClassSets.ts` | 2 | no |
| `server/test/overlord-ask-list.test.ts`, `server/test/overlord-act-catalogue.test.ts`, `server/test/single-definition/ladder-rung-words.test.ts` | 1, 7 | no |
| `server/test/ledgers-coordinator-routes.test.ts`, `server/test/asks-routes.test.ts` | 4 | no |
| `pwa/test/ask-class-words.test.ts` | 5 | no |
| `server/test/coordinator-skill.test.ts` | 6 | no |
| `docs/superpowers/programs/overlord/dr-stated-none-effect.md` (new) | 7 | no |
| `server/test/ledgers-migration.test.ts` | fix round 1: column pin | no; claim 9343 |
| `server/test/ledgers-store.test.ts` | fix round 1: stored row and unknown class | no; claim 9343 |
| `server/test/ask-class-views.test.ts`, `server/test/asks-store.test.ts` | fix round 1: unknown class | no; claim 9343 |
| `server/test/overlord-reader-doors.test.ts` | fix round 1: `effect` word field and the complete item fixture | no; claim 9343 |
| `server/test/overlord-autostart-store.test.ts`, `server/test/overlord-consent-store.test.ts` | fix round 1: undo 159 | **yes**: claim 9270, run 4888; exact hunks agreed |
| `server/test/single-definition/writers-map.test.ts` | fix round 2: one writer for `effect` | **yes**: claim 9246, run 4888; exact hunks agreed |
| `server/test/mail-routes.test.ts` | fix round 2: census comment | **yes**: claim 9275, run 4944; exact hunk agreed |
| `shared/ledgers.ts` (comment only) | fix round 2: stated vs omitted class | **yes**: claim 9293, run 4498; exact hunk agreed |
| `server/src/coord/questions.ts`, `server/src/coord/overlordMayActW2.ts`, this plan | fix round 2: release guidance, armed-row comment and ledger correction | no; claim 9360 |

`server/src/coord/store.ts` is held by run 4915 (claim 9190). This plan does not edit it: `declineAsk` takes
`StoredClass`, which widens to `none` with no code change. If the typecheck says otherwise, I send a packet first.

**Peer packets.** Before each edit to a file run 4498 holds, I send its holder (and only its holder) a unified diff
against `origin/main`: the one `ALTER TABLE` and its comment in `schema.ts`, the one `DROP COLUMN` in each rewind
fixture, and the optional `effect` field in `shared/ledgers.ts`. I edit what is uncontested while I wait, and do not
edit a held file until the holder answers or the coordinator rules on a silent holder.

## Census and EXEMPT rows that move

- **No door is added or removed**, and no gate changes, so no EXEMPT row, no `SESSION_ONLY` row and no box-token census
  row moves.
- **The kebab census** admits `bad-effect` and `effect-mismatch` from `ASK_CLASS_REFUSALS` through `isAskClassKebab`,
  with no hand list.
- **The refusal status census** gains the two words with their 400s.
- **The act catalogue's censuses** (`overlord-act-catalogue`, `overlord-act-ceiling`, `overlord-ladder`,
  `overlord-policy`, `overlord-act-compensators`, `calls-for`) take the `pick-option` row: it counts in the `answer`
  group, its compensator's door is registered, and `ANSWER_ACT_KINDS` derives it.
- **The ask list's one-home guard** checks `none`'s text the way it checks O1 to O8.
- **The item reader's field census** classes `effect` as a catalogue word or `unknown`, not marked text.
- **The column writer census** pins `operator_items.effect` to `raiseItemInTx`'s INSERT alone.

## Open questions, each with my recommendation

- **Q1. How `none` joins the words.** Recommended: **a stated word beside the class map, not a row of it.** As a row,
  `OverlordClass` would gain `none`, so `CLASS_COVERS` would need a `none` entry and an act row's `classes` could name
  it, though `classes: []` already means class none and the decider has no member to cover. Kept apart, the decider's
  vocabulary is unchanged, and `classMembersOf` is the one place that maps the stored word onto members. The comment on
  `main` that says "a row of `OVERLORD_CLASS_MAP`" was #4222's guess, not the spec's, and this PR rewrites it.
- **Q2. Where the O7 line goes.** Recommended: **the decision procedure** (`references/decision-procedure.md`), pinned
  verbatim by `coordinator-skill.test.ts`. `SKILL.md`'s contract has 12 bytes left of its restore budget, and the file
  may not grow without an appended clause. A clause 25 would push the contract past the budget, which needs the
  operator's decision. Clause 24 already asks for the effect, so it needs no edit.
- **Q3. `none` on items other than `decide`.** Recommended: **`decide` only in this PR.** `pick-option` picks an option,
  and only a `decide` item carries options. A switch item stated `none` needs `set-lane`, which is PR 12's; until then a
  switch item stated `none` is refused `effect-mismatch`, and its coordinator states the class it states today.
- **Q4. Whether O1 to O8 must state an effect.** Recommended: **optional in this PR.** Requiring it now would refuse
  raises from coordinators whose skill copy predates this build, and nothing reads the effect of an O-class item until
  PR 3. An absent effect is NULL, which PR 3's cell reads as no effect stated, never covered.
- **Q5. `pick-option` with a class other than `none`.** Recommended: **refused `effect-mismatch`.** Its row's class set is
  empty, so pairing it with O3 states two things at once.
- **Q6. `none` at the release door.** Recommended: **accepted now, with no effect.** Table 6b says PR 2 adds `none` to
  what both doors accept, and Table 2f says an ask released without the effect comes back `no-stated-class` at the tap.
  The ask's effect, `asks.releaseEffect`, is PR 9's.
- **Q7. The refusal words.** Recommended: **two new words**, `bad-effect` and `effect-mismatch`, each 400. The caller fixes
  its body either way, but a coordinator reading the answer should see which field was wrong.
- **Q8. `effect` on the item views now.** Recommended: **yes, beside `operatorClass`**, spread only when non-null. It is
  additive, and a coordinator can read back what it stated. The console draws nothing from it until PR 8.
- **Q9. `classMembersOf` in this PR.** Recommended: **yes.** It is the guard Table 7b names for this PR ("a raise with no
  class reads `unknown`"), and PR 3's entrustable predicate needs one reader of it rather than its own.
- **Q10. Deviation numbers.** Four departures below need numbers. I ask for a block of four at the go and write them in
  before the push. (Ruled at the go: D-9354 to D-9357, under Deviations found.)

## Departures by slug (numbered under Deviations found)

- **o7-line-in-the-decision-procedure:** the spec says the coordinator skill's text gains the O7 line. It goes in the
  skill's decision procedure, not `SKILL.md`, because of the size ratchet (Q2).
- **none-is-not-a-class-member:** `none` is a stated word beside `OVERLORD_CLASS_MAP`, not a row of it, against the
  comment #4222 left on `main` (Q1).
- **none-on-decide-items-only:** a stated `none` is accepted only on `decide` items until PR 12 adds `set-lane` (Q3).
- **pick-option-needs-none:** the spec's guard is one-way ("a stated `none` without `pick-option` is refused"). This
  plan also refuses `pick-option` without `none` (Q5).

## Deviations found

The coordinator's go ruled Q1 to Q10 as recommended and issued four numbers, one per departure above, in its order.

- **D-9354** (o7-line-in-the-decision-procedure): the O7 line of spec §2.2 goes in the coordinator skill's
  `references/decision-procedure.md`, pinned verbatim by `coordinator-skill.test.ts`, not in `SKILL.md`, whose contract
  sits 12 bytes inside its restore budget. No clause moves.
- **D-9355** (none-is-not-a-class-member): `none` is a stated word beside `OVERLORD_CLASS_MAP` (`STATED_NONE`), not a
  row of it, so `OverlordClass`, `CLASS_COVERS` and the decider's member vocabulary are unchanged; `classMembersOf` is the
  one reader that maps a stored word onto members.
- **D-9356** (none-on-decide-items-only): on item raises, a stated `none` is accepted only on a `decide` item with
  `pick-option`, until PR 12 adds `set-lane`. Other pairings at the item raise are refused `effect-mismatch`; a
  `secret` item is already O4 by kind, so it first refuses `bad-class`. The ask release is separate: Q6 accepts a
  stated `none` without an effect, as in spec Table 2f. The ask's effect waits for PR 9.
- **D-9357** (pick-option-needs-none): beside the spec's one-way guard, `pick-option` with any class but `none`, or with
  no class, is refused `effect-mismatch`.
