# Overlord wave 320, the ask list (collaboration design §4): notes for the ledger

Run 4881 built `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` (Tasks 1 to 11) as one pull request,
#4222. Every item and every released ask now carries a class from one closed list, O1 to O8. Eight not-an-ask cases,
N1 to N8, are refused at both doors. A Shadow lanes row, `ask-class`, decides whether a missing class is refused or
stored as `unclassed`. This note says what the go changed, what was built, where the build departed from the plan,
the mutation rows, and what the ledger should carry forward.

This piece adds no dependence on the coding harness. The class is stated in a request body, checked by a server
decider and stored in `coord.db`. Nothing reads a Claude Code file, hook or pane.

## The go (call 3270)

Q1 to Q9 were ruled as recommended. D-9314 to D-9323 were issued for the ten departures and are defined in the plan's
Deviations section. The migration was to take position 158 and be renumbered by whoever lands later.

## What was built

| Piece | Where |
|---|---|
| The list: `OVERLORD_CLASSES` O1 to O8, `NOT_AN_ASK` N1 to N8, `readStoredClass`, `readShownClass`, `ClassMixCount` | `shared/overlord.ts` (L0) |
| The decider: `readStatedClass`, `classToStore`, `SERVER_ITEM_CLASS`, `askClassOf`, `classMixOf` | `server/src/coord/askClass.ts` (L1) |
| Columns `operator_items.operatorClass`, `classProof` and `asks.releaseClass`, `releaseClassProof`, plus the `ask-class` lane row, seeded `shadow` | migration 158 in `server/src/coord/schema.ts` (156 at the build, 157 after the first land-sync below) |
| The item door reads the class, refuses N codes, O8 with no `reservedBy` and O7 with no `notInferable`, and stores the class or `unclassed` | `server/src/coord/ledgersRoutes.ts` |
| Server raises: an action verb takes its `SERVER_ITEM_CLASS` row; the six items with no verb name their class in their builder; a server raise with neither throws | `ledgersStore.ts#checkRaise`, the six builders |
| The ask release reads the class before its compare-and-set, refuses a class on a permission prompt, and writes the class in the decline's own statement | `server/src/coord/routes.ts`, `questions.ts`, `store.ts#declineAsk` |
| Views: the class and its proof on every item and ask row; `unchecked` for a lapsed or released-at-mint ask; `classMix` counts on Waiting on you | `ledgersRoutes.ts#waitingViewOf`, `answerMarkStore.ts` |
| The console: a class label under each row, and one counts line | `pwa/src/ledgers/askClassWords.ts` (L1), `WaitingScreen.tsx` |
| The Shadow lanes row `ask-class` (Live refuses a missing class) | `shared/lane-arm.ts` |
| Skills: clause 24, the decision procedure, the asks reference, SKILL.md's class line | `ccd/coordinator-skill/` |

Five refusal words are new: `class-required`, `bad-class`, `not-an-ask`, `needs-reservation` and `needs-reason`
(`shared/refusal.ts#ASK_CLASS_REFUSALS`).

## Departures from the plan

- **Migration position.** `main` ended at 155 when the build ran, so the migration is entry 156, not 158. The plan's 158
  was a planning position, never a reservation (the go: "whoever lands later renumbers by position"). The
  two rewind fixtures (`limit-samples-store.test.ts`, `run-close-switch.test.ts`) drop the new columns and the seeded
  lane row. The two land-syncs below moved it to 157, then to 158, so D-9318's "before migration 158" is right again.
- **The release door.** The plan named the older per-kind release doors. They are no longer registered on `main`, so
  the class is read in the question door's release (`routes.ts`), which calls `questions.release` (coordinator ruling,
  mail 49401).
- **`classMix` absent.** It is absent only when the asks read fails. A failed read of the answer marks keeps the counts
  and puts the affected rows in `unmeasured`, never in `couldAnswer`.
- **Run 4875 moved `raiseForeignMarker`.** #4219 moved it to `server/src/coord/overlordStartSteps.ts` and landed first,
  so this branch carried `operatorClass: 'O6'` there at its first land-sync, and the census row in
  `server-item-class.test.ts` names the new file (see that land-sync below).
- **Two raise sites are pinned by the guard alone.** The renewal-degraded item (O5) and the foreign keep-awake marker
  (O6) raise inline, not through an exported builder. A server raise with no class throws (`checkRaise`), so both
  are pinned by their suites, which raise them, and by the census, not by a read-back case of their own.
- **Clause 24's words.** The plan's Task 10 gave clause 24 "give its class, O1 to O8 (`shared/overlord.ts`); an N case
  is yours to rule, and is never released". The skill size ratchet refuses it: the coordinator's `SKILL.md` may not grow
  against `main` without a new pinned clause, and its contract must end inside the restore budget. The clause reads
  "When you release an ask, give its class." (the plan's Q8 table), one byte shorter than the sentence it replaces. The
  list and the N cases are in the decision procedure and the asks reference, which have no cap.
- **The skill's class line.** Task 10 gave `SKILL.md`'s class line as "(O1 to O8, N1 to N8, P1 to P4)". It reads "(O1
  to O8, P1 to P4)" for the same reason as clause 24: the size ratchet refuses any net growth of `SKILL.md` against `main`.
  The N cases are named in the decision procedure and the asks reference.
- **The one-home guard's known copies.** The guard reads every O and N text (fix round 1, A6). O1 to O6 were D-8126's
  classes before this list took them, so their words still stand where they were first written: clause 21 of the
  coordinator's skill (pinned verbatim), the Overlord's constitution (R1), the D-8126 and Overlord designs and two plans
  of theirs, one research report, and two citations in the delegated rulings spec. The guard pins each of these copies by
  file and text in `ASK_LIST_KNOWN_COPIES`. The list may only shrink: a new copy anywhere reds the case, and a listed copy
  that has gone reds the control. The two copies this branch had written (a comment in `quizLane.ts` and a row of the
  plan's table) were reworded, not listed. The exemption is the collaboration spec by its full path (A4), not the
  specs folder.
- **The release command's placeholder.** The ask brief (`questions.ts`) and the asks reference both show the release
  body with `"class":"O<n>"`. The placeholder is refused `bad-class`, so a release run without choosing a class leaves
  the ask held rather than storing it `unclassed`.
- **Mutation rows.** `mutation-run.py` runs Python modules, so the TypeScript decider rows ran through
  `server/test/sim/mutate.ts#runMutants`, its in-tree port. The wiring rows (routes, store, views, console) cannot be
  loaded as a copied module. Each was measured by one mutant written with the Edit tool, one run of its suite, and the
  file restored and compared byte for byte.

## Mutation rows

The decider's rows (Tasks 2 and 7) are the mutant sets in `server/test/sim/askClassSets.ts`. They are run by
`ask-class.test.ts` on every run: 12 read rows, 3 store rows, 4 shown-class rows and 4 count rows, all killed. The wiring
rows ran in four batches. Each mutant in a batch reds a case no other mutant in the batch reaches. Every file was
restored, and its SHA-256 checked, after its batch.

| Task | Mutant | Case that went red |
|---|---|---|
| 1 | `CLASS_COVERS.O7 = ['grant']` | "O7 and O8 take empty covers", and the act catalogue's Table 4b pin |
| 1 | N5 dropped from the map | "N1 to N8, in order, each with a text" |
| 1 | N4's text planted in `SKILL.md` | R8: the guard names `ccd/coordinator-skill/SKILL.md` |
| 1 | `isStatedClass` takes `unknown` | "isStatedClass takes the eight and refuses unknown…" |
| 3 | the class dropped from the insert | "a raise writes the class and its proof, and the row reads them back" |
| 3 | the `ccrc` check dropped from `checkRaise` | "a server raise with neither a class nor an action throws…" |
| 3 | the class written outside the decline's CAS | "…a decline that loses the CAS writes no class" |
| 3 | the lane seeded `live` | coord-db's seed cases |
| 4 | the lane read skipped (always shadow) | R1 |
| 4 | the decider skipped | R4, and the O7, N-code and bad-class cases |
| 4 | the proof dropped from `outsideDocLink` | "a proof that links an outside document is refused outside-doc-link" |
| 5 | `SERVER_ITEM_CLASS['end-run']` changed | "pins each verb's class" |
| 5 | the invariant builder's class dropped | "the invariant finding: O5" (its raise throws) |
| 5 | an unlisted raise call added | "every file that raises is listed, with its count" |
| 6 | the class refusals dropped before the CAS | R3, R4 and "a class off the list is bad-class…; the ask stays held" |
| 6 | the class rule applied to a permission prompt | R6 |
| 6 | the N code's text dropped from the detail | R3 |
| 7 | the class dropped from the item view | "a stated class with its proof, unclassed, and nothing for an item from before the column" |
| 7 | `classMix: {}` emitted when the asks read fails | "a failed read of the asks leaves the counts absent, never zero" |
| 7 | the item reader door serves the proof unmarked | "item: every field of ItemView … holds its class" |
| 8 | the O8 text hard-coded in `askClassWords.ts` | R8: the guard names `pwa/src/ledgers/askClassWords.ts` |
| 8 | a counts line drawn on absence | "no counts line when the server sent no counts" |
| 9 | the row dropped from `LANE_ARM_LANES` | the lane-arm route's list pin, and the Shadow lanes card's row case |

Fix round 1 (review 4907) added these rows. Each fix's case was red before its fix. Each mutant below was written with
the Edit tool, run once, and its file restored and checked byte for byte. A mutant in a file another run holds was run in
a scratch copy of the tree, never in this one.

| Finding | Mutant | Case that went red |
|---|---|---|
| F1 | the proof not selected for an ask row (before the fix) | "a declined O8 ask carries its reservation and an answered O7 ask its proof…" |
| F1 | the ask rows drawn with no proof (before the fix) | "an O8 ask shows its reservation on the question row, and an O7 ask its proof on a cleared row" |
| F1 | no link check on the release's proof (before the fix) | "an O7 proof that links a document on a code host is refused outside-doc-link, and the ask stays held" |
| F2 | `moveItemInTx` also sets `classProof` | the census case, naming `moveItemInTx`; its CONTROL finds a planted second writer of each column |
| A1 | the approval arm refuses `class-required` while live | "with ask-class live, an approval release with no class answers 200 and declines the prompt" |
| A3 | the renewal-degraded item raised O3 | "wake-unrestored until the clearing deadline…" (expected O5) |
| A3 | the foreign keep-awake marker raised O5 | "a foreign keep-awake marker > succeeds, and raises exactly one operator item…" (expected O6) |
| A4 | the exemption widened back to the specs folder | the guard's CONTROL (the delegated rulings spec is no longer scanned) |
| A6 | O5's text hard-coded in `askClassWords.ts` | "no tracked file … copies a list text, beyond the known copies" |
| A8 | the open row's label a grid (before the fix) | "an open row's label keeps its proof inline: one block, the label text then the proof span" |

The R8 rows were measured after the first build commit. The guard reads `git ls-files`, and the test box runs a synced
checkout where an uncommitted new file is untracked, so it could not see the words module before the commit.

## Found by the build

The narrow typecheck caught a real gap. The Overlord's item reader door (`overlordReaders.ts#markedItem`) spreads the
console's item view and marks the fields it names, so the new `classProof`, a coordinator's text, would have been served
unmarked. The door now marks it, and the field table in `overlord-reader-doors.test.ts` names `operatorClass` as a word and
`classProof` as marked. That test went red on `$.item.classProof: not marked` before the fix. Any new free-text field on
`ItemView` needs the same row there.

The first full server run caught one test the build had missed. `mail-routes.test.ts`'s census of quoted kebab tokens in
`server/src/coord` reds on the decider's literals. It is fixed by `askClass.ts#isAskClassKebab`, derived from
`ASK_CLASS_REFUSALS` and `SERVER_ITEM_CLASS`, and one admit in the census (run 4865's consent). That run went red for that
reason and was then killed by the test slice's memory cap. Its other failures passed when re-run alone.

The pull request's first fast run went red in eleven files that the local full run never reached, all of them the
build's misses (so the suite stays `red`, `shallow`):
- pins of the new columns: `ledgers-migration.test.ts` (the item columns), and the question sequence pin's
  `expected.json`, whose taken ask row gains two null fields (the same kind of addition as the row revision's, #2965);
- the release body's class: `asks-mint.test.ts` (the ask brief) and `ccrc-api-closed.test.ts` (the reference's example);
- the lane list: `continuity-generations-store.test.ts`;
- a server raise with no class: `end-request.test.ts` raised an `End run` item with no verb, so it now states O1;
- size and form guards: the skill size ratchet (clause 24, above), the growth cap on `shared/api.ts` (the release body
  is one code line again), the ledger's definition form (the plan's D lines take the em dash), and the contrast census
  (the class rules name the box they sit in, so they are measured on its ground).

## Fix round 1 (review 4907, call 3312)

- **F1.** An ask's proof is now shown and checked like an item's. The ask list's query selects `releaseClassProof`, and
  `AskMarkRow` carries it as `askClassProof`, beside a label only. Both ask rows on Waiting on you draw it under the label.
  The release door runs `outsideDocLink` over the proof before the decline's CAS, so a refusal leaves the row held. No
  Overlord door serves an ask row (the board counts asks), so there is no reader door to mark.
- **F2.** `writers-map.test.ts` pins one writer for each of the four columns, with a CONTROL (run 4888's consent).
- **A1, A3.** A live approval release with no class answers 200. The O5 and O6 raise tests assert the stored class (the
  O6 one with run 4875's consent).
- **A4, A6.** See the departures above.
- **A5.** The comments that said "migration 158" now name the ask-class migration, so a renumber cannot miss them.
- **A7, A8.** The skill's class line is a departure above. An open row's label is a block, so its proof stays on the
  label's line.
- **The O1 bullet.** `decision-procedure.md`'s O1 bullet gains one pointer line to the list, and copies none of its text.
- **Ruled no change.** A2: the class is decided before the CAS on purpose, as the comment there says.
- **Carried by the coordinator to later work.** The could-answer counts line is not labelled "all programmes" while
  a filter is on.

## Land-sync after #4219 (the coordinator's go, 49770)

#4219 landed while fix round 1's second push waited, and the merge probe answered a conflict. One `git merge` of main
93fbc0ce75 (no rebase) carries both sides:

- **The migration is now 157**, after #4219's 156 (the start lane's counts). Its comment, the two count pins in
  `coord-db.test.ts`, the slot pin, and both rewind fixtures (`limit-samples-store.test.ts`: thirty-one later migrations,
  the limit-samples slot at `COORD_SCHEMA_VERSION - 32`; `run-close-switch.test.ts`: undo 157, then 156) moved with it.
  #4211 is doing its own land-sync to 157 and will likely land first. This branch then renumbers to 158 at the next
  land-sync, not now: a gap in the sequence would break the counts.
- **O6 moved with `raiseForeignMarker`** into `server/src/coord/overlordStartSteps.ts`, with run 4915's consent (that
  file's holder), and the census row in `server-item-class.test.ts` now names that file.
- **A miss, found by the fast run.** #4219 brought two rewind fixtures of its own (`overlord-consent-store.test.ts` to
  154, `overlord-autostart-store.test.ts` to 155). They did not undo this branch's migration, so the reopen replayed it
  into `duplicate column name: operatorClass`. The land-sync's sweep had covered only the rewind fixtures this branch
  already knew. Both files were run 4865's, so the coordinator ruled the fix into the next land-sync (49904).

## Land-sync after #4211 (the coordinator's go, 49965)

#4211 (the name pool, migration 157) landed after review round 2 accepted this branch. One `git merge` of main
27354393695 (no rebase) carries both sides:

- **The migration is now 158**, after #4211's 157. Its comment, the two count pins in `coord-db.test.ts` and the slot
  pin moved with it. `limit-samples-store.test.ts` undoes thirty-two later migrations, the slot at
  `COORD_SCHEMA_VERSION - 33`; `run-close-switch.test.ts` undoes 158, then 157, and replays 54 through 158.
- **Every rewind fixture that passes this migration undoes it**: the two above and #4219's two, which now drop the four
  class columns and delete the `ask-class` row beside #4211's name pool line. A sweep of every fixture that sets a
  version on a full database finds no other; the rest build fresh up to their slot.
- **`mail-routes.test.ts`**: #4211's name pool admit comes first, then this branch's, and the message tail names both.

## Where landing will meet other branches

Each of these is a mechanical conflict. Whoever lands second keeps both sides.

- `server/src/coord/schema.ts`: the migration's position (see the departures above).
- `shared/lane-arm.ts`, `server/test/lane-arm-route.test.ts`: run 4888 adds a `flows-engine` row at the same three places
  as the `ask-class` row (the lane list's last line, the shadow-log table, the rows map). The order pins in the lane-arm
  route test and `pwa/test/shadow-lanes-section.test.tsx` follow landing order.
- `server/test/mail-routes.test.ts`: #4212 adds an admit at the same end of the census chain and the same message tail
  (#4211's is merged above). Keep every admit, end the last with the comma, and join the tails.
- `server/test/continuity-generations-store.test.ts` (run 4888's consent): #4232 appends `flows-engine` at the same two
  lists. Keep both rows in landing order; if this branch lands second, its comment names both rows.
- `server/test/single-definition/writers-map.test.ts` (run 4888's consent): one new describe block between the
  `programme_pairs` and `coordinator_calls` blocks; #4232 has no hunk in the file.
- `server/test/overlord-designate-route.test.ts` (run 4875's consent): three lines in the foreign-marker test; the holder
  checked that they apply cleanly on #4219's tip, whose own hunk is the lane guard block.

## Slips

- The plan's D-number edit was made with a script, not the Edit tool (noted at the go).
- After hook refusal 1, the first redo used a path form the coordinator then ruled out (49371).
- Hook refusal 2: a search pattern named the permission-prompt release route in plain text (49401).
- Fix round 1's first push (e2e8d1d877) spelled F1b's refusal as a quoted `outside-doc-link` in the release door, and the
  coord token census in the mail routes suite went red on the fast run. The word's one home is
  `LEDGER_ROUTE_REFUSALS.outsideDocLink`, which the two other doors that refuse it already use, and the release door now
  spells it from there. I had not run that census before the push. The fix went out as the round's second push, with the
  coordinator's leave (49752).

## For the ledger

- `SERVER_ITEM_CLASS` is the class of every server item with an action verb; a new verb is a compile error until it
  has a row.
- The `ask-class` row is Shadow. Live refuses a raise or release with no class `class-required`.
- D-9323: no triage hold reads the stored class yet. The columns are its source when the hold is built.
