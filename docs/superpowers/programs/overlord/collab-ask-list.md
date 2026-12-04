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
| Columns `operator_items.operatorClass`, `classProof` and `asks.releaseClass`, `releaseClassProof`, plus the `ask-class` lane row, seeded `shadow` | migration 156 in `server/src/coord/schema.ts` |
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
  lane row. D-9318's "before migration 158" reads "before migration 156" until a renumber moves it again.
- **The release door.** The plan named the older per-kind release doors. They are no longer registered on `main`, so
  the class is read in the question door's release (`routes.ts`), which calls `questions.release` (coordinator ruling,
  mail 49401).
- **`classMix` absent.** It is absent only when the asks read fails. A failed read of the answer marks keeps the counts
  and puts the affected rows in `unmeasured`, never in `couldAnswer`.
- **Run 4875 moves `raiseForeignMarker`.** Run 4875's branch (#4219) moves it to
  `server/src/coord/overlordStartSteps.ts`. Whoever lands second carries `operatorClass: 'O6'` there, and moves the
  census row in `server-item-class.test.ts` from `overlordRoutes.ts` to the new file.
- **Two raise sites are pinned by the guard alone.** The renewal-degraded item (O5) and the foreign keep-awake marker
  (O6) raise inline, not through an exported builder. A server raise with no class throws (`checkRaise`), so both
  are pinned by their suites, which raise them, and by the census, not by a read-back case of their own.
- **Clause 24's words.** The plan's Task 10 gave clause 24 "give its class, O1 to O8 (`shared/overlord.ts`); an N case
  is yours to rule, and is never released". The skill size ratchet refuses it: the coordinator's `SKILL.md` may not grow
  against `main` without a new pinned clause, and its contract must end inside the restore budget. The clause reads
  "When you release an ask, give its class." (the plan's Q8 table), one byte shorter than the sentence it replaces. The
  list and the N cases are in the decision procedure and the asks reference, which have no cap.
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

## Where landing will meet other branches

Each of these is a mechanical conflict. Whoever lands second keeps both sides.

- `server/src/coord/schema.ts`: the migration's position (see the departures above).
- `shared/lane-arm.ts`, `server/test/lane-arm-route.test.ts`: run 4888 adds a `flows-engine` row at the same three places
  as the `ask-class` row (the lane list's last line, the shadow-log table, the rows map). The order pins in the lane-arm
  route test and `pwa/test/shadow-lanes-section.test.tsx` follow landing order.
- `server/test/mail-routes.test.ts`: #4211 (and #4212) add an admit at the same end of the census chain and the same
  message tail. Keep every admit, end the last with the comma, and join the tails.
- `server/src/coord/overlordRoutes.ts`: #4219 moves `raiseForeignMarker` (see above).
- `server/test/continuity-generations-store.test.ts` (run 4888's consent): #4232 appends `flows-engine` at the same two
  lists. Keep both rows in landing order; if this branch lands second, its comment names both rows.
- `server/test/ccrc-api-closed.test.ts` (run 4865's consent): #4211 changes the file near its end, far from this
  branch's one hunk, the release arm's expected body.

## Slips

- The plan's D-number edit was made with a script, not the Edit tool (noted at the go).
- After hook refusal 1, the first redo used a path form the coordinator then ruled out (49371).
- Hook refusal 2: a search pattern named the permission-prompt release route in plain text (49401).

## For the ledger

- `SERVER_ITEM_CLASS` is the class of every server item with an action verb; a new verb is a compile error until it
  has a row.
- The `ask-class` row is Shadow. Live refuses a raise or release with no class `class-required`.
- D-9323: no triage hold reads the stored class yet. The columns are its source when the hold is built.
