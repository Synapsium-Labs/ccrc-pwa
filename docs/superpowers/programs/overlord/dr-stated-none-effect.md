# Overlord wave 327, delegated rulings PR 2 (the stated class `none` and the effect): notes for the ledger

Run 4951 built `docs/superpowers/plans/2026-12-04-dr-stated-none-effect.md` (Tasks 1 to 7) as one pull request. A
coordinator can now state the class `none` on a `decide` item it raises for the operator's preference, with the effect
`pick-option`. Every item a coordinator raises can carry an `effect`, which the item door checks and stores in
`operator_items.effect`. The catalogue has the `pick-option` row. The coordinator skill carries the O7 line of the
delegated rulings spec, section 2.2. This note says what the go ruled, what was built, where the build departed from the
plan, the mutation rows, and what the ledger should carry forward.

This piece adds no dependence on the coding harness. The class and the effect are fields of a request body, checked by a
server decider and stored in `coord.db`; the O7 line is skill text the coordinator already reads.

## The go

Q1 to Q10 were ruled as recommended. D-9354 to D-9357 were issued for the four departures and are defined in the plan's
Deviations section. The go made migration 159 provisional and required coordinator-directed renumbering at land-sync,
keeping #4211's 157 and #4222's 158 undo steps. #4244 landed in slot 159; at land-sync the coordinator assigned this PR 160.

## What was built

| Piece | Where |
|---|---|
| `STATED_NONE` and its text, beside the class map (D-9355); `StatedClass`, `STATED_CLASSES` and `isStatedClass` take `none`; `statedClassText` | `shared/overlord.ts` (L0) |
| `classMembersOf`: `none` is the empty set, O1 to O8 is that class, every other stored word (`unclassed`, NULL, `unknown`) is `unknown`, never none | `shared/overlord.ts` (L0) |
| The `pick-option` row: class none, an answer, compensable by the correction mail, rungs `FULL_ARMED`, ceiling `counted('answer')` | `shared/overlord.ts#OVERLORD_ACT_KIND_MAP` |
| `ItemEffect`, `ITEM_EFFECTS`, `isItemEffect`, `readStoredEffect` (an unknown word reads `unknown`, never null), `PICK_OPTION` | `shared/overlord.ts` (L0) |
| `readStatedEffect`: `bad-effect` for a word that is no item effect or a carrier; `effect-mismatch` for none without `pick-option`, `pick-option` with another class or none stated (D-9357), and `pick-option` on any item but `decide` (D-9356) | `server/src/coord/askClass.ts` (L1) |
| Two refusal words, `bad-effect` and `effect-mismatch`, 400 each | `shared/refusal.ts#ASK_CLASS_REFUSALS` |
| Migration 160: `operator_items.effect TEXT`, no CHECK; the count pins and rewinds | `server/src/coord/schema.ts`, `coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts`, `overlord-autostart-store.test.ts`, `overlord-consent-store.test.ts` |
| The raise writes the effect (the one writer, `raiseItemInTx`); `checkRaise` uses the item door's effect decider; `ItemRow.effect` reads through `readStoredEffect` | `server/src/coord/ledgersStore.ts` |
| The item door reads the effect after the class, before any write, in shadow as in live; the item view spreads `effect` when stored | `server/src/coord/ledgersRoutes.ts`, `shared/ledgers.ts` |
| The console labels a `none` row `none · <its text>`; the counts line lists `none` after O8 | `pwa/src/ledgers/askClassWords.ts` |
| The O7 line, verbatim and pinned once, and the sentence on `none`, in the decision procedure (D-9354); the release names "O1 to O8, or `none`" | `ccd/coordinator-skill/references/` |
| The act catalogue's ceiling census counts `pick-option` in the `answer` group | `server/test/sim/actCatalogueSets.ts` |

The ask release door is unchanged: `none` reaches it through `readStatedClass` and is stored by `CoordStore.declineAsk`,
the one writer of `asks.releaseClass`. The ask's effect, `asks.releaseEffect`, is PR 9's. The Overlord's item reader
(`overlordReaders.ts#markedItem`) passes `effect` through with the view's other words; it is a catalogue word, not
coordinator text, so it is not marked.

## Departures from the plan

- **The plan's own text copied O7's class text** in its Goal line, which the ask list's one-home guard refuses. The Goal
  was reworded; no list text is copied anywhere.
- **`server/test/sim/actCatalogueSets.ts`** was not in the plan's file list. The act ceiling census pins each counted
  group's kinds, so `pick-option` joins the `answer` group there. Claimed (9284) before the commit.
- **`server/test/coord-db.test.ts`** pins the schema count and was not in the plan's file list. It is held by run 4498,
  so it went in the same peer packet as the other held files, and the holder agreed to the exact hunks (see below).
- **The console's old cases** used `none` as the example of an unknown word. They now use another word, and `none` has
  cases of its own.

## Peer packet

Run 4498 holds `shared/ledgers.ts` (claim 9155), `server/src/coord/schema.ts` (9204), and `coord-db.test.ts`,
`limit-samples-store.test.ts` and `run-close-switch.test.ts` (9253). One unified diff against `main` `74d111841a` went to
its holder, who consented to the exact hunks on that base. The hunks were applied byte for byte. If `main` moves before
this lands, the packet is refreshed with the actual next slot, pins and rewind range.

## Mutation rows

Decider and word rows run through `server/test/sim/mutate.ts#runMutants`, in `server/test/sim/askClassSets.ts`, by
`ask-class.test.ts`. Every mutant is killed.

| Set | Mutants |
|---|---|
| `askClass.ts#readStatedEffect` | AC-EFFECT-1 none without an effect passes; 2 a word that is no item effect passes; 3 a carrier is an item effect; 4 none takes any effect; 5 `pick-option` takes any class; 6 `pick-option` on any subject; 7 a null effect is an effect; 8 any stated class is none; 9 the effect is dropped |
| `overlord.ts` words | W-1 to W-4 `classMembersOf` reads NULL, `unclassed`, absent or any other word as none; W-5 reads none as unknown; W-6 `isStatedClass` drops none; W-7 the stated list drops none; W-8 none has no text of its own; W-9 `readStoredEffect` folds an unknown word into null; W-10 reads NULL as unknown; W-11 `isItemEffect` admits a carrier; W-12 refuses a real effect |

Wiring rows, one Edit-tool mutant each, the named suite run once, the file restored and compared byte for byte:

| Mutant | Suite | Result |
|---|---|---|
| `raiseItemInTx` writes NULL for the effect always | `dr-stated-none-effect`, `ledgers-coordinator-routes` | red (5 failed) |
| `checkRaise`'s effect check removed | `dr-stated-none-effect` | red (1 failed) |
| the item door passes the effect through without `readStatedEffect` | `ledgers-coordinator-routes` | red (4 failed) |
| the item door drops the effect from the raise input | `ledgers-coordinator-routes` | red (3 failed) |
| the item view drops `effect` | `ledgers-coordinator-routes` | red (2 failed) |
| `classLabel` falls back to the other words for `none` | `pwa/test/ask-class-words` | red (1 failed) |
| `pick-option`'s classes set to `['O3']` | `overlord-act-catalogue`, `dr-stated-none-effect` | red (2 failed) |
| `pick-option`'s reversibility set to `reversible` | `overlord-act-catalogue`, `dr-stated-none-effect` | red (2 failed) |
| the O7 line deleted from the decision procedure | `coordinator-skill` | red (1 failed) |
| the O7 line reworded by one word (costly to expensive) | `coordinator-skill` | red (1 failed) |

## Fix round 1 (test-only)

The fast run on the first push was red in eight tests, all ones this change should have updated and which the named runs
did not cover. The round changes tests only:

- The pinned `operator_items` column list in `ledgers-migration.test.ts` takes `effect`.
- The migration replays in `overlord-autostart-store.test.ts` and `overlord-consent-store.test.ts` undo 159 as well. Run
  4888 holds both files (claim 9270) and agreed to the exact hunks against `main` `d73c92ca3b`; they were applied byte for
  byte. At land-sync, whichever of #4232, #4244 and this PR lands later takes the next number. Its undo line goes first,
  above the earlier lander's line.
- The tests that used `none` as a word a newer build stored (`ledgers-store`, `ask-class-views`, `asks-store`) use `O9`,
  which is in no vocabulary: `none` is a stated word now.
- `raiseItem`'s expected row in `ledgers-store.test.ts` carries `effect: null`.
- The two type-shaped fixtures in `ledgers-store.test.ts` (`satisfies ItemRow`) and `overlord-reader-doors.test.ts`
  (`ITEM_FIELDS`, `fullItemOf`) take `effect`. The reader classes it as a word: a catalogue act kind or `unknown`, which
  the reader passes through unmarked.

## Fix round 2 (review)

- The column writer census pins `operator_items.effect` to `raiseItemInTx`'s INSERT. A second statement setting `effect`
  inside `moveItemInTx` made that row red: the census reported the move's SET as well as the raise's INSERT. The
  statement was removed and the store file was verified byte for byte.
- `checkRaise` now uses the item door's `readStatedEffect`. Before that change six mismatched inputs were accepted by
  the store: stated `none` with no effect or another effect, `pick-option` with O3, `unclassed` or no class, and the
  pair on a `value` item. The tests now pin refusals before an item is opened. The ask release still accepts `none`
  without an effect (Q6, Table 2f); D-9356 now says that its restriction is on item raises, not releases.
- The catalogue and the reader refuse the server's own `renew` as an item effect; a stored `renew` reads `unknown`.
  The tests were red before the filter changed. The mutation runs also kill W-13 (admits `renew`), AC-READ-13
  (reads stated `none` as an omitted class), and AC-STORE-4 (drops `, or none` from the class-required detail).
- The release guidance names `none`, and comments distinguish it from an omitted class, a class refusal from an
  effect refusal, and an armed carrier from other armed rows. They no longer claim a compile-time carrier check.
- Fix round 1's five uncontested test paths were held together under claim 9343: `ledgers-migration.test.ts`,
  `ledgers-store.test.ts`, `ask-class-views.test.ts`, `asks-store.test.ts` and `overlord-reader-doors.test.ts`.
  They now appear in the plan's claim table, which also records the reader census's `effect: 'word'` row.

### Peer packet verification

The SHA-256 digests below identify the applied Git diffs for the original two packets, taken with `git diff --no-ext-diff`
from the listed bases and restricted to the named paths. They identify the hunks in the tree, not the mail envelope.

| Packet | Git diff and path scope | SHA-256 |
|---|---|---|
| Initial build | `74d111841a 290b0e03e5`: `shared/ledgers.ts`, `server/src/coord/schema.ts`, and the three test paths `coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts` | `7f419aaf9cd88bd8cc891d4a4c5e41a6e3ca90520742df73147e235d7b3b96bd` |
| Round 1 replays | `290b0e03e5^ 290b0e03e5`: `overlord-autostart-store.test.ts` and `overlord-consent-store.test.ts` | `13d3ea8691762084fddca7380d1f7b39ea0e3970f9cdd3213aab3608acdf6e6c` |

Round 2's holders agreed to the separate hunks against `290b0e03e5` and measured main `d6f9c7b8b2`. These are the
SHA-256 digests of the unified diffs sent (one final LF, no mail prose); each reverse-checks against the tree.

| Held file | SHA-256 |
|---|---|
| `server/test/single-definition/writers-map.test.ts` | `034c7d0e60ba29ae45c3e6b6a95b457508a036e95fc2646efdd46ce8898282cc` |
| `server/test/mail-routes.test.ts` | `f786e5ffa4bb22d2efb4640f784217a7b14d2d1d763573315214301fcff1cc80` |
| `shared/ledgers.ts` | `0b2b92123c79cfab41793a2f17db633da0af4ff2134206a617bba4c0bb8a6202` |

### Land-sync

Both holders consented to the refreshed exact diffs against `1e4b436a6c`, the #4244 merge. The resolved files
were compared byte for byte with the proposed final files. These are the SHA-256 digests of the diffs the holders
consented to, excluding the mail prose:

| Held paths | SHA-256 |
|---|---|
| `schema.ts`, `coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts` | `548bdba1b245274bc2baedad54d9c33e6c17748b525078e518f308ae4c3d4310` |
| `overlord-autostart-store.test.ts`, `overlord-consent-store.test.ts` | `7ffe6d2e04e4f5fd84f99dfc5d39be6f4981244634cbffacb54b4e691a05a2d8` |

## For the ledger

- D-9354 to D-9357 are defined in the plan.
- Migration 160 adds the effect column after #4244's 159. Each of the four rewinds undoes 160 before 159.
- PR 3's entrustable predicate reads `classMembersOf`, never the class column itself.
- `none` on a switch item waits for PR 12's `set-lane`; the ask's effect waits for PR 9.
