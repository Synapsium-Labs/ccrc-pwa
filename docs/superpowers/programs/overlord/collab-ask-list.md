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
- **Mutation rows.** `mutation-run.py` runs Python modules, so the TypeScript decider rows ran through
  `server/test/sim/mutate.ts#runMutants`, its in-tree port. The wiring rows (routes, store, views, console) cannot be
  loaded as a copied module. Each was measured by one mutant written with the Edit tool, one run of its suite, and the
  file restored and compared byte for byte.

## Mutation rows

MUTATION_ROWS_PENDING

## Slips

- The plan's D-number edit was made with a script, not the Edit tool (noted at the go).
- After hook refusal 1, the first redo used a path form the coordinator then ruled out (49371).
- Hook refusal 2: a search pattern named the permission-prompt release route in plain text (49401).

## For the ledger

- `SERVER_ITEM_CLASS` is the class of every server item with an action verb; a new verb is a compile error until it
  has a row.
- The `ask-class` row is Shadow. Live refuses a raise or release with no class `class-required`.
- D-9323: no triage hold reads the stored class yet. The columns are its source when the hold is built.
