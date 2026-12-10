# A closed list of what is and is not an ask: items and asks get their stored class (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** Before anything reaches the operator, the coordinator names its class. O1 to O8 are the classes that may reach
the operator, and N1 to N8 are the cases that are never an ask. Items carry `operatorClass` from the raise. Asks carry
`releaseClass` from the release door. An ask nobody checked reaches the operator marked `unchecked`. Waiting on you shows
the class on every row, and counts the operator's `could-answer` marks by class. Everything sits behind one Shadow
lanes row, `ask-class`, seeded `shadow`.

**Architecture:** The list is L0, in `shared/overlord.ts`: the O map gains O7 and O8, and the N map joins it as a second
map. One L1 decider (`server/src/coord/askClass.ts`) reads a stated class, and the item door and the release door both
call it. It does three things:
- it checks the stated class and its proof (`notInferable` for O7, `reservedBy` for O8);
- it refuses an N code with that code's own text;
- it gives the word to store, `unclassed` in shadow or `class-required` live.

The item raise (`ledgersStore.ts#raiseItem`, already the one writer of `operator_items`) writes the new columns. The
release door's decline (`CoordStore.declineAsk`, already the one writer of a declined ask) writes the ask's. Items the
server raises take their class from one table keyed by their action verb, or name it in their builder when they carry
no action. The views read stored words only. They decide nothing.

**Tech stack:** TypeScript (shared, server, pwa), Fastify, `node:sqlite` (one migration), vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §4.1 to §4.7, §8 (wave 1, "section 4
(server and skills)"), §9 and its "Ask list" row. O7 and O8 are approved (the delegated rulings spec calls #4002
"approved 2026-12-02"; its Q3 keeps both off the one-tap lane, which this plan's empty covers honour). The delegated
rulings spec (`2026-12-02-overlord-delegated-rulings-design.md`), its row for `operator_items.operatorClass` and
`asks.releaseClass`, names this build as the owner of both columns. Its PR 2 adds the value `none`. Measured against
`main` `ee9b514c9f`.

**Adds no dependence on the coding harness.** The class is a field on two of the server's own doors and two columns in
`coord.db`. Asks still ride the structured ask the session hook already captures, and nothing new is read from Claude
Code.

## In short

- **One list, one file.** O1 to O8 and N1 to N8 live in `shared/overlord.ts`. The coordinator skill and its decision
  procedure point at the list and never copy it. A single-definition guard reds a copy of an N text anywhere else.
- **One decider, two doors.** The raise and the release call the same L1 decider. In shadow a missing class is stored as
  `unclassed`, and the item or ask still reaches the operator. Live, the raise is refused `class-required`, and so is the
  release, which leaves the ask held until its window ends.
- **The server classes its own items.** A table keyed by action verb gives each server item its class. It is a
  `Record` over every verb, so a new verb is a compile error until it has a row. The six server items that carry no
  action name their class in their builder.
- **`unchecked` is derived, never stored.** An ask whose window ended with no release, and an ask minted already
  released, show `unchecked`. Today's `AskMarkHow` (`lapsed`, `released-at-mint`) already tells these apart, so no new
  fact is needed.
- **Two columns, as the spec says, plus their proofs.** `operator_items.operatorClass` and `asks.releaseClass` each have
  one writer. The O7 and O8 proof text gets a proof column on each table (departure `class-proof-columns`).
- **Migration 158**, positional: 156 and 157 belong to runs 4865 and 4875.

## What the code says, measured at `ee9b514c9f`

| Name in the spec or brief | Where it is | Agrees? |
|---|---|---|
| `OVERLORD_CLASSES`, `CLASS_COVERS` | `shared/overlord.ts`: `OVERLORD_CLASS_MAP` O1 to O6 plus `unknown`; `CLASS_COVERS` a `Record<OverlordClass, …>`, O3 and O5 the only non-empty entries | Yes. O7 and O8 join the map and take `[]`. `OverlordActRow.classes` is `Exclude<OverlordClass, 'unknown'>[]`, so no act row names O7 or O8, and `overlord-act-classes.test.ts`'s oracle stays green. |
| `parseRaise` | `server/src/coord/ledgersRoutes.ts#parseRaise`, private, kinds `decide`, `do`, `value`, `secret` (`shared/ledgers.ts#ITEM_KINDS`) | Yes. It reads no class today, as §4.1 says. |
| The raise writer | `server/src/coord/ledgersStore.ts#raiseItem`, `raiseItemCheckedInTx`, `raiseItemWithMail`, all through `checkRaise` then `raiseItemInTx` | Yes: one insert, three checked entries. The class goes into `checkRaise` and the insert. |
| Items the server raises | 18 call sites (listed in Task 5). 12 carry an action verb (`shared/ledgers.ts#ItemAction`). 6 carry none: the invariant finding, the readiness item, the inbound scope item (`raisedItemInput`), the quiz-blocked item, the renewal-degraded item and the foreign keep-awake marker | Partly. "the class their kind's row names" is read as their action verb's row, and as a class in the builder of the six with no verb (departure `server-item-class-by-action-verb`). |
| The release door | `server/src/coord/routes.ts`, `POST /api/questions/:id/release`. Body `QuestionReleaseBody` (`shared/api.ts`) is `{kind, fromId, fromUuid}`. Core: `server/src/coord/questions.ts#release`, then `CoordStore.declineAsk` (CAS `held -> declined`) | Yes. The `ask` arm gains the class. The `approval` arm is untouched. |
| The window | `server/src/askwindow.ts#ASK_GRACE_MS` (180 s). The lapse is `sweepAsks` through `CoordStore.releaseAsk` (CAS `held -> released`, `releaseReason` stays null) | Yes. A lapsed row is `how: 'lapsed'` in `shared/answerMarks.ts#AskMarkHow`, which is what `unchecked` reads. |
| `could-answer` | `shared/answerMarks.ts`. Store `answerMarkStore.ts`. Views `server/src/coord/answerMarks.ts#askListsView`, `itemMarksView` | Yes. A mark grants nothing. The new count only reads marks. |
| The Shadow lanes card | `shared/lane-arm.ts#LANE_ARM_LANES`, rows seeded in `schema.ts` (`INSERT OR IGNORE INTO lane_arm_settings`), live through `laneArmLive` | Yes. `ask-class` joins as one row and one seed. |
| Coordinator clause 24 | `ccd/coordinator-skill/SKILL.md`, pinned verbatim by `server/test/coordinator-skill.test.ts` | Yes. "When you release an ask, give the reason" becomes "give the class". |
| The Overlord's triage hold | `shared/overlord.ts`: the `return-over-asked` catalogue row only. No triage hold on `main` | No reader exists yet. The stored class is ready for it (departure `overlord-triage-reader-later`). |
| #4210 (rebrand phase 3, last piece) | touches `ccd/ccrc` and `deploy/` | No overlap. This plan touches neither. The client `ccd/ccrc-api` passes the release body through (`asks.release` row, `splice_body_field 'kind'`), so it needs no change. |

## The words

| Word | Where it is stored or shown | Meaning |
|---|---|---|
| `O1` … `O8` | `operatorClass`, `releaseClass` | The class the raiser or releaser stated |
| `unclassed` | `operatorClass`, `releaseClass` | Raised or released while the row was shadow, with no class |
| NULL | `operatorClass` | An item raised before migration 158. It reads `unknown` for every decider, as today, and shows no label |
| NULL | `releaseClass` | An ask that was never released by its parent. Its view word comes from `how` |
| `unchecked` | view only | An ask that reached the operator with nobody checking it (`how` is `lapsed` or `released-at-mint`) |

PR 2 of the delegated rulings adds `none` to the stored words. Nothing in this plan blocks that. The decider's accepted
set is a list derived from one map, the columns carry no `CHECK`, and the view's label table is a `Record` over the
stored words, so PR 2 adds one row to each.

## Tasks

Each task is red-first. Its test goes red when the guard it pins is removed, and the mutation rows are run through
`../ccrc-coordinator/references/mutation-run.py`, never hand-made mutants. Section 4.7's eight red cases are mapped as
**R1 to R8**:

| # | §4.7 case | Task |
|---|---|---|
| R1 | `decide` item with no class, row live: refused `class-required` | 4 |
| R2 | Same, row shadow: raised, stored `unclassed` | 4 |
| R3 | Release with N4: refused `not-an-ask`, with N4's text | 6 |
| R4 | O8 with no `reservedBy`: refused `needs-reservation` | 2, 4, 6 |
| R5 | `secret` item with no class: accepted as O4 | 2, 4 |
| R6 | A permission prompt released through the same door: unaffected by the class rule | 6 |
| R7 | Ask whose window ends with no release: reaches the operator, marked `unchecked` | 7 |
| R8 | The N list's wording copied into a skill file: single-definition test fails | 1, 10 |

### Task 1: the list (L0, `shared/overlord.ts`)

- [ ] **Red first.** Write `server/test/overlord-ask-list.test.ts`:
  - `OVERLORD_CLASSES` is O1 to O8 and `unknown`, in that order;
  - `CLASS_COVERS.O7` and `CLASS_COVERS.O8` are empty;
  - `STATED_CLASSES` is the eight, without `unknown`;
  - `NOT_AN_ASK_CODES` is N1 to N8, and each has a non-empty text;
  - `isStatedClass` refuses `unknown`, `none` and `N4`;
  - `isNotAnAskCode` refuses `O1`;
  - O1's text names another's work.

  Then add the single-definition guard (R8) to the area file that holds the class guards today,
  `server/test/single-definition/ladder-rung-words.test.ts`. Every N text from `NOT_AN_ASK_MAP` is searched in the
  tracked text of `ccd/`, `server/src`, `pwa/src`, `shared/` and `docs/` but `shared/overlord.ts` and the spec. It
  fails if any is found. A fixture case plants N4's text in a skill-shaped string and expects the red.
- [ ] **Build.**
  - `OVERLORD_CLASS_MAP` gains O7 and O8, with §4.2's texts (a costly preference; a reserved choice).
  - O1's text is widened as §4.2 says, to name another's work.
  - `CLASS_COVERS` gains `O7: []` and `O8: []`.
  - `NOT_AN_ASK_MAP` holds N1 to N8, §4.2's table word for word. Beside it go `NOT_AN_ASK_CODES` and `isNotAnAskCode`.
  - `STATED_CLASSES` (`Exclude<OverlordClass, 'unknown'>[]`) and `isStatedClass` are derived from the map.
  - The stored word `unclassed` is spelled once, as `ASK_CLASS_UNCLASSED`. The view word `unchecked` is spelled once,
    as `ASK_CLASS_UNCHECKED`.
  - The five refusal words are `class-required`, `bad-class`, `not-an-ask`, `needs-reservation` and `needs-reason`.
    Each is spelled once, where the refusal table wants it (measured at build against `refusal-table.test.ts`).
- [ ] **Mutation rows.** `CLASS_COVERS.O7 = ['grant']` reds the cover case. Drop N5 from the map and the key-set case
  reds. Planting N4's text in `ccd/coordinator-skill/SKILL.md` reds R8. Widening `isStatedClass` to accept `unknown`
  reds its case.

### Task 2: the decider (L1, new `server/src/coord/askClass.ts`)

- [ ] **Red first.** Write `server/test/ask-class.test.ts`, with one case per row:

  | Input | Live | Shadow |
  |---|---|---|
  | no class, `decide`, `do` or `value` | `class-required` | store `unclassed` |
  | no class, `secret` | store O4 (R5) | store O4 |
  | `secret` stating O4 | store O4 | store O4 |
  | `secret` stating any other class | `bad-class` | `bad-class` |
  | `O9`, `unknown`, `none`, a number | `bad-class` | `bad-class` |
  | `N4` | `not-an-ask` with N4's text (R3) | the same |
  | O7 with no `notInferable` | `needs-reason` | `needs-reason` |
  | O8 with no `reservedBy` | `needs-reservation` (R4) | the same |
  | O7 with `notInferable`, O8 with `reservedBy` | store the class and its proof | the same |
  | O1 with a `reservedBy` | `bad-request`: the proof field belongs to its class only | the same |

  A present but wrong class is refused in shadow too. Shadow forgives only a missing class (§4.5). The proof texts are
  bounded by `ITEM_TEXT_MAX` and trimmed, as the item door's texts are.
- [ ] **Build.**
  - `readStatedClass(body, subject)`, where `subject` is `{kind: ItemKind}` for an item or `'ask'` for an ask. It
    answers `{ok: true, stated: {cls, proof} | null}` or a refusal with its word and detail.
  - `classToStore(read, laneLive, subject)`. It answers the stored word and proof, or `class-required`.
  - `serverItemClass(action)` over `SERVER_ITEM_CLASS`, a `Record<ItemAction['verb'], StatedClass | 'raiser-states'>`
    (Task 5's table). It is the one place a server item's class is decided.

  The module is pure: no `fs`, no store and no clock.
- [ ] **Mutation rows.** Each refusal branch is deleted in turn. Each deletion reds its row. Each of the following also
  reds its row:
  - flipping `laneLive`'s branch;
  - letting `secret` take any class;
  - letting shadow store a bad class;
  - accepting an N code.

### Task 3: the migration, the Shadow lanes row, and the store

- [ ] **Red first.** In `server/test/coord-db.test.ts`, migration 158 adds four columns:
  `operator_items.operatorClass`, `operator_items.classProof`, `asks.releaseClass` and `asks.releaseClassProof`. All
  are nullable `TEXT` with no `CHECK`, so PR 2 can add `none` and an older build boots under `db.ts` rule 3. The
  migration also seeds `('ask-class', 'shadow', 0)`. The user_version count moves by one.

  In the store tests (`server/test/ledgers-store.test.ts` and the asks store test):
  - `raiseItem` writes the class and proof, and `itemById` reads them back;
  - a server raise (`actor: 'ccrc'`) whose input has no class and whose action has none throws `RangeError` before any
    transaction;
  - `declineAsk(id, now, cls)` writes `releaseClass` and its proof in the same CAS;
  - a decline that loses the CAS writes nothing;
  - `releaseAsk` (the lapse) never writes `releaseClass`.
- [ ] **Build.**
  - Migration 158, with the positional comment and its re-measure line (`git show origin/main:server/src/coord/schema.ts
    | grep -c '^  // ── [0-9]*: user_version'` must print 157 before this entry counts).
  - `ASK_CLASS_LANE = 'ask-class'` joins `LANE_ARM_LANES` (`shared/lane-arm.ts`), with its card copy. In shadow, an
    item or ask with no class is stored `unclassed` and still reaches you. Live, an item with no class is refused, and
    a release with no class is refused and waits out its window.
  - `RaiseItemInput` gains `operatorClass?: StoredClass | null` and `classProof?: string | null`. `checkRaise` refuses
    a server raise with neither an input class nor a verb row. `raiseItemInTx` writes both.
  - `ItemRow` gains both fields.
  - `AskRow` gains `releaseClass` and `releaseClassProof`. `declineAsk` takes `{cls, proof}` and writes them in its CAS.
- [ ] **Mutation rows.** Drop the class from the insert: the read-back case reds. Drop the `ccrc` check in
  `checkRaise`: the throw case reds. Move the class write out of the decline's CAS: the lost-CAS case reds. Seed the
  lane `live`: the seed case reds.

### Task 4: the item door

- [ ] **Red first.** In `server/test/ledgers-coordinator-routes.test.ts` (the raise door's file):
  - **R1:** a `decide` raise with no class while `ask-class` is live answers 400 `class-required`, and no row is written;
  - **R2:** the same while shadow answers 200, the row reads `unclassed`, and the item is on Waiting on you;
  - **R4:** O8 with no `reservedBy` answers `needs-reservation`;
  - an O7 raise with `notInferable` stores O7 and its proof;
  - **R5:** a `secret` raise with no class stores O4;
  - an N code at the raise answers `not-an-ask` (departure `n-code-refused-at-raise-too`);
  - a proof text that links an outside document is refused `outside-doc-link`, like every other text the operator reads;
  - an older coordinator's body without the field behaves as R2 while shadow.
- [ ] **Build.** `parseRaise` passes `operatorClass`, `notInferable` and `reservedBy` to `readStatedClass`. The route
  reads `laneArmLive(coord.laneArmSetting(ASK_CLASS_LANE))` once, calls `classToStore`, and hands the result to the
  raise. Both raise branches (`raiseItem`, `raiseItemReached`) get it. `outsideDocLink` gains the proof text.
- [ ] **Mutation rows.** Skip the lane read (always shadow): R1 reds. Skip the decider: R4 reds. Drop the proof from
  `outsideDocLink`: its case reds.

### Task 5: items the server raises

- [ ] **Red first.** Write `server/test/server-item-class.test.ts`:
  - `SERVER_ITEM_CLASS` has a row for every verb of `ItemAction`, which the type already forces, and the test pins the
    values below;
  - every server raise site's input, built by its exported builder with fixture arguments, reaches `checkRaise` with a
    class;
  - a raise of each of the six actionless builders stores its class;
  - a census reads `server/src` for `raiseItem(`, `raiseItemWithMail(`, `raiseItemCheckedInTx(` and
    `raiseItemReached(` call sites, and fails on one this test does not list.
- [ ] **Build.** The verb rows (recommended values, open question Q2):

  | Verb | Class | Why |
  |---|---|---|
  | `end-run` | O1 | Abandoning a run cannot be undone |
  | `close-refused` | O1 | Its doors can discard open or unpushed work |
  | `release-review` | O1 | Releasing reclaims another session's workspace |
  | `linear-map` | O1 | It rewrites a tracker's hierarchy: outward-facing |
  | `linear-report` | O1 | Put back reverses outward changes |
  | `linear-drift` | O3 | The plan against what the tracker says: scope |
  | `linear-initiatives` | O4 | A workspace admin's access |
  | `linear-owner` | O5 | Who owns a project is the operator's fact |
  | `linear-team-workspace` | O5 | Which workspace owns a key is the operator's fact |
  | `untrusted-build` | O4 | Trusting a build is an access decision |
  | `disk-lane-stall` | O5 | What holds the disk is the operator's machine fact |
  | `end-programme` | O3 | Ending a programme changes its definition of done |
  | `lane-arm` | `raiser-states` | A switch item's coordinator states its class through `parseRaise` |

  The six actionless builders name theirs:

  | Builder | Class |
  |---|---|
  | the invariant finding (`invariantFindingsStore.ts#invariantItemOf`) | O5 |
  | the readiness item (`overlordReadinessStore.ts#raiseReadinessItem`) | O4 |
  | the inbound scope item (`linear/inboundPolicy.ts#raisedItemInput`) | O3 |
  | the quiz-blocked item (`continuity/quizLane.ts#runQuizLane`) | O5 |
  | the renewal-degraded item (`continuity/renewalActs.ts`) | O5 |
  | the foreign keep-awake marker (`overlordRoutes.ts#raiseForeignMarker`) | O6 |

  None of them is O7 or O8. Those need a proof the server cannot write.
  Amended 2026-12-09 (D-9493): one server item is O8, the Linear rollout summary (`linear/rolloutPolicy.ts#rolloutSummaryInput`). Its proof is a fixed citation of the operator's recorded ruling of 2026-11-30, which the server can write. No server item is O7.
- [ ] **Mutation rows.** Change any row of `SERVER_ITEM_CLASS`: the pinned values red. Drop a class from one actionless
  builder: its raise throws, and its case reds. Add an unlisted raise call: the census reds.

### Task 6: the release door

- [ ] **Red first.** In the question door tests (`server/test/asks-routes.test.ts`, which holds today's release cases):
  - **R3:** `{kind: 'ask', class: 'N4'}` answers 400 `not-an-ask` with N4's text, and the ask stays `held`;
  - **R4:** O8 with no `reservedBy` answers `needs-reservation`, and the ask stays `held`;
  - with no class, live: 400 `class-required`, the ask stays `held`, and the sweep later lapses it (R7's set-up);
  - with no class, shadow: 200, the row is `declined` with `releaseClass` `unclassed`;
  - with O2: 200, `declined`, `releaseClass` O2;
  - **R6:** `{kind: 'approval'}` with no class releases exactly as today, and `{kind: 'approval', class: 'O1'}` answers
    400 `bad-request` (departure `approval-release-refuses-a-class`);
  - the parent's brief (`questions.ts`, the decline line) shows the class field.
- [ ] **Build.**
  - `QuestionReleaseBody` gains `class?`, `notInferable?` and `reservedBy?`.
  - The route reads them for `kind: 'ask'` only. It refuses each on `approval`.
  - `ClaimantRelease` carries the read.
  - `release` calls `classToStore` after the parent check and before the decline CAS. A refusal returns without
    touching the row or the hold.
  - `declineAsk` stores the class.
  - The brief's decline block becomes `{${who},"class":"O<n>"}`, with one line naming the list's home.
- [ ] **Mutation rows.** Check the class after the CAS: the stays-`held` cases red. Apply the class rule to
  `approval`: R6 reds. Drop the N-code text from the detail: R3 reds.

### Task 7: the views (`unchecked`, the class on each row, the counts)

- [ ] **Red first.** In `server/test/answer-marks.test.ts` and `server/test/ledgers-operator-routes.test.ts` (the waiting read):
  - an item's view carries `operatorClass` (a stated class, `unclassed`, or absent for a pre-158 row) and `classProof`;
  - an ask's row carries `askClass`:
    - **R7:** `how: 'lapsed'` gives `unchecked`;
    - `released-at-mint` gives `unchecked` (departure `released-at-mint-shows-unchecked`);
    - `declined` gives its `releaseClass`;
    - `answered` gives its `releaseClass`, or `unchecked` when that is null.
  - `WaitingView.classMix` counts, per class word, the rows shown (open, cleared and asks) and how many of them carry a
    `marked` `could-answer`. An `unmeasured` mark is counted apart and never as marked.
  - An older server omitting `classMix` reads as "no counts" in the console, never as zero.
- [ ] **Build.**
  - `askClassOf(row)` and `classMixOf(items, asks)` in `askClass.ts` (L1).
  - `viewOfItem` and `askListsView` copy the stored words.
  - `ItemView`, `AskMarkRow` and `WaitingView` gain their optional fields. All are additive and absence-permits.
- [ ] **Mutation rows.** Map `lapsed` to `unclassed`: R7 reds. Count `unmeasured` as marked: its case reds. Emit
  `classMix: {}` on a failed mark read: the absent case reds.

### Task 8: the console (Waiting on you)

- [ ] **Red first.** In `pwa/test/waiting-screen.test.tsx` and a new `pwa/test/ask-class-words.test.ts`:
  - each item row shows its class label (`O3 · goals or scope`, or `unclassed`). A pre-158 item shows none;
  - each ask row shows its class or `unchecked`;
  - an O7 or O8 row shows its proof under the label;
  - the class-mix line reads like "Reached you: O1 2, O3 1, unchecked 3 · the Overlord could answer: O3 1, unchecked 2"
    and is absent when the server sent no `classMix`;
  - the label table is a `Record` over the view words, so a new word is a compile error.
- [ ] **Build.** `pwa/src/ledgers/askClassWords.ts` (L1 words) draws the label from `OVERLORD_CLASS_MAP`'s texts, never
  a copy. `WaitingScreen.tsx` draws the label and the line.
- [ ] **Mutation rows.** Hard-code a class text in the words module: R8's guard reds. Render the line on absence: its
  case reds.

### Task 9: the Shadow lanes row on the card

- [ ] **Red first.** `pwa/test/shadow-lanes-section.test.tsx` and `server/test/lane-arm-route.test.ts` gain the
  `ask-class` row: it is listed, seeded shadow, switchable Live and back, and has no gate.
- [ ] **Build.** The card copy from Task 3. Nothing else: the row is one entry in the existing table.
- [ ] **Mutation rows.** Drop the row from `LANE_ARM_LANES`: both suites red.

### Task 10: the skills

- [ ] **Red first.** Update `server/test/coordinator-skill.test.ts`'s pinned clause 24 to the new text below, so the
  suite reds until `SKILL.md` matches.
- [ ] **Build.**
  - Clause 24: "When you release an ask, give the reason." becomes "When you release an ask, give its class, O1 to O8
    (`shared/overlord.ts`); an N case is yours to rule, and is never released." The clause's "with `operatorClass` and
    the effect set" stays as it is. The effect is the delegated rulings' PR 2.
  - `references/decision-procedure.md`, which is not pinned: "O1 to O6" becomes "O1 to O8, and the not-an-ask cases N1
    to N8", pointing at `shared/overlord.ts` and copying no text. Its line 11 and line 96 are both changed.
  - `references/wave-lifecycle-asks.md`: the release body gains `"class"`, and the `notInferable` and `reservedBy` rule
    for O7 and O8.
  - SKILL.md line 142's "(O1 to O6, P1 to P4)" becomes "(O1 to O8, N1 to N8, P1 to P4)".
- [ ] R8's guard (Task 1) runs over `ccd/` and so covers every skill file.

### Task 11: the task note, censuses and the full gate

- [ ] `docs/superpowers/programs/overlord/collab-ask-list.md`: what the ledger should learn, the departures, and one
  line: "adds no dependence on the coding harness".
- [ ] Censuses touched by a new lane row or a new column, measured at build: `coord-db.test.ts`'s counts, the lane-arm
  route test, and `typecheck-tests`. No new door, so `box-token-census.test.ts` and `auth/gate.ts` do not change.
- [ ] `cd server && ccrc test -- npx tsc --noEmit -p test/tsconfig.tests.json`, the pwa typecheck, and the touched
  suites through `ccrc test`. Then one full server run through `ccrc test`, whose first result is the `suite:` line.

## Files, and the claims they need

Read from the claims list on 2026-12-04, before the go.

| File | Task | Held now by |
|---|---|---|
| `shared/overlord.ts` | 1 | free |
| `server/src/coord/askClass.ts` (new) | 2, 5, 7 | free |
| `shared/refusal.ts` | 1 | run 4865 (claim 9079) |
| `server/test/single-definition/refusal-table.data.json`, `refusal-table.test.ts` | 1 | run 4865 (claim 9080) |
| `server/test/single-definition/ladder-rung-words.test.ts` | 1 | free |
| `server/src/coord/schema.ts` | 3 | run 4498 (claim 9098) |
| `shared/lane-arm.ts` | 3, 9 | free |
| `server/src/coord/ledgersStore.ts` | 3 | free |
| `server/src/coord/store.ts` | 3, 6 | run 4875 (claim 9083) |
| `server/src/coord/ledgersRoutes.ts` | 4, 7 | free |
| `server/src/coord/invariantFindingsStore.ts`, `overlordReadinessStore.ts` | 5 | free |
| `server/src/linear/inboundPolicy.ts` | 5 | free (run 4498 holds sibling linear files, not this one) |
| `server/src/continuity/quizLane.ts` | 5 | claim 9040 (run 4809, accepted, releases on merge) |
| `server/src/continuity/renewalActs.ts`, `server/src/coord/overlordRoutes.ts` | 5 | run 4875 (claim 9083) |
| `server/src/coord/routes.ts`, `server/src/coord/questions.ts` | 6 | free |
| `shared/api.ts` | 6 | free |
| `shared/answerMarks.ts`, `server/src/coord/answerMarks.ts` | 7 | free |
| `shared/ledgers.ts` | 7 | run 4498 (claim 9062) |
| `pwa/src/ledgers/WaitingScreen.tsx`, `pwa/src/ledgers/askClassWords.ts` (new) | 8 | free |
| `ccd/coordinator-skill/SKILL.md`, its `references/decision-procedure.md` and `references/wave-lifecycle-asks.md`, `server/test/coordinator-skill.test.ts` | 10 | free |
| `docs/superpowers/programs/overlord/collab-ask-list.md` (new) | 11 | free |
| the tests named in each task | each | free, except where named above |

**Contention, for the coordinator to sequence:**
- Run 4865 holds `shared/refusal.ts` and the refusal table. The five words need a row each.
- Run 4875 holds `coord/store.ts`, `overlordRoutes.ts` and `renewalActs.ts`. Three small edits are needed there: the
  decline's columns, and one class word in each of two builders.
- Run 4498 holds `schema.ts` (migration 158) and `shared/ledgers.ts` (the `ItemView` fields).
- Claim 9040 holds `quizLane.ts` (one class word).

Every other file is free. I take the free claims at the go. For a held file, I mail its holder a peer packet before the
edit (heldBy only), or the coordinator sequences me after it.

## Open questions, each with my recommendation

- **Q1. How a missing class is stored.** Recommended: the literal `unclassed`. NULL stays for items raised before
  migration 158, and a NULL row reads `unknown` for every decider, as the delegated rulings spec expects. A stored word
  tells "raised in shadow without a class" from "raised before the column existed", which §9's measurement needs (the
  share unclassed). Both read `unknown` for the may-act deciders, and neither is ever covered.
- **Q2. The server items' classes.** Recommended: the verb table and the six builder classes in Task 5. No server item
  is O7 or O8. The coordinator may rule any row differently. Each row is one word, pinned by Task 5's test.
  Amended 2026-12-09 (D-9493): the Linear rollout summary is O8, with a fixed citation of the operator's ruling of 2026-11-30 as its proof; no server item is O7.
- **Q3. Where O7's `notInferable` and O8's `reservedBy` are kept.** The spec names one column per table. Recommended:
  one proof column beside each (`operator_items.classProof`, `asks.releaseClassProof`), written by the same writer in
  the same statement. The operator sees the proof under the label, and §4.4's guards are visible only if the proof is
  stored (departure `class-proof-columns`).
- **Q4. An N code at the raise.** The spec names the refusal at the release. Recommended: the raise refuses it too, with
  the same word and text, because an N case is never the operator's (departure `n-code-refused-at-raise-too`).
- **Q5. A `secret` item that states a class.** Recommended: O4 is accepted, and any other class is refused `bad-class`.
  A secret is O4 by its kind (departure `secret-item-states-only-o4`).
- **Q6. An ask minted already released** (`released-at-mint`: no parent, or the hook's forbidden case). Recommended: it
  shows `unchecked`, because nobody could check it (departure `released-at-mint-shows-unchecked`).
- **Q7. A class on an approval release.** Recommended: refused `bad-request`. The class rule is the ask kind's alone,
  and a field that does nothing should not be accepted silently (departure `approval-release-refuses-a-class`).
- **Q8. "Two skill clauses" (§4.6).** Clause 24 is the one whose text is wrong today, and clause 20 already sends
  raises through clause 24's `operatorClass`. Clause 21's prose names O1 to O4 by their meaning, and it stays true.
  Recommended: change clause 24 only, among the pinned clauses, plus the three unpinned references in Task 10
  (departure `one-pinned-clause`). If the coordinator wants clause 21 to name O5 to O8 too, it is one more pinned
  string, in this PR.
- **Q9. Where the could-answer counts show.** The brief puts them on Waiting on you. §9 says each Shadow lanes row's
  card shows its numbers. Recommended: Waiting on you, in this PR. The Shadow lanes card's figures for the row come
  with §9's measurement, as later work (departure `could-answer-counts-on-waiting`).

## Departures by slug (numbered under Deviations found)

- `class-proof-columns`: a proof column beside each class column (Q3).
- `server-item-class-by-action-verb`: "their kind's row" is read as the action verb's row. The six items with no verb
  name their class in their builder (Q2).
- `n-code-refused-at-raise-too` (Q4).
- `secret-item-states-only-o4` (Q5).
- `unclassed-is-a-stored-word`: `unclassed` is stored, and NULL keeps meaning "before migration 158" (Q1).
- `released-at-mint-shows-unchecked` (Q6).
- `approval-release-refuses-a-class` (Q7).
- `one-pinned-clause` (Q8).
- `could-answer-counts-on-waiting` (Q9).
- `overlord-triage-reader-later`: §4.3's "The Overlord … reads the stored class" has no reader on `main`, because there
  is no triage hold yet. The column is its source when the hold is built.

## Deviations found

Issued at the go (call 3270), Q1 to Q9 ruled as recommended. Each slug above is defined here by its number.

- **D-9314** — `class-proof-columns`: `operator_items.classProof` and `asks.releaseClassProof` sit beside the two class
  columns the spec names, written by the same writer in the same statement, so O7's `notInferable` and O8's `reservedBy`
  are stored and shown under the label (Q3).
- **D-9315** — `server-item-class-by-action-verb`: "the class their kind's row names" is read as the row of the item's
  action verb in `SERVER_ITEM_CLASS`; the six server items with no action verb name their class in their builder (Q2).
- **D-9316** — `n-code-refused-at-raise-too`: an N code is refused `not-an-ask` at the item raise as well as at the ask
  release, with the same word and text (Q4).
- **D-9317** — `secret-item-states-only-o4`: a `secret` item with no class is O4, one stating O4 is accepted, and one
  stating any other class is refused `bad-class` (Q5).
- **D-9318** — `unclassed-is-a-stored-word`: a missing class in shadow is stored as the literal `unclassed`; NULL keeps
  meaning "raised before migration 158", and both read `unknown` for every may-act decider (Q1).
- **D-9319** — `released-at-mint-shows-unchecked`: an ask minted already released shows `unchecked`, as a lapsed one does
  (Q6).
- **D-9320** — `approval-release-refuses-a-class`: a class, `notInferable` or `reservedBy` on an approval release is
  refused `bad-request`; the class rule is the ask kind's alone (Q7).
- **D-9321** — `one-pinned-clause`: of the pinned coordinator clauses only clause 24 changes; the decision procedure, the
  asks reference and SKILL.md's class line are the unpinned rest (Q8).
- **D-9322** — `could-answer-counts-on-waiting`: the could-answer counts by class show on Waiting on you; the Shadow lanes
  card's figures for the row come with §9's measurement (Q9).
- **D-9323** — `overlord-triage-reader-later`: no triage hold reads the stored class on `main` yet; the columns are its
  source when the hold is built.
