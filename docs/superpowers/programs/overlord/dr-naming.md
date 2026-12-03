# Delegated rulings PR 1, naming the character: notes for the ledger

Run 4826 built `docs/superpowers/plans/2026-12-03-dr-naming.md` (Tasks 1 to 9), the first of the thirteen pull requests of
the delegated rulings design (`docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md`, section 4, Table 7b
row 1). The operator can name the character the Overlord wears; the name shows where the Overlord speaks and rides the
Overlord's card as data. This note says:

- where `main` differed from the plan, and the migration slot;
- what the build made;
- where the build departed from the plan, each with a slug;
- the mutation rows, and what is known to be left.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger. The piece adds no dependence on the coding harness: the name is stored, served and checked by
Overlord's own server, store and console, and the only place it reaches a Claude Code session is the card Overlord already
writes.

## Step 0: measured on `main` at `37a75d9ff5`

The plan's section 1 holds the measurements. Two facts changed under the build:

- **The migration slot.** The go ruled position 155: #4136 holds 154 and lands first. The banner test numbers every entry by
  its position, so on this branch, whose base has no entry 154 yet, the entry is written as 154 and its comment says it
  becomes 155 when #4136 lands; absorbing `main` renumbers the banner, the two version pins and the two rewinds together.
  The version is pinned through the list (`COORD_SCHEMA_VERSION`, `MIGRATIONS.length`), never a literal in a new test.
- **The holders' files.** `server/src/coord/schema.ts`, `server/src/coord/store.ts`, `pwa/src/lib/api.ts`,
  `server/test/coord-db.test.ts` and two rewind fixtures (`run-close-switch.test.ts`, `limit-samples-store.test.ts`) were
  held by other runs. Each hunk went to its holder as a unified diff against `37a75d9ff5`, and each was applied only after
  the holder's yes, byte for byte (checked by reverse-applying the packet to the tree).

## What was built

- **The parser and the lists (L0).** `shared/face.ts#parseCharacterName`: NFKC, the typographic apostrophe U+2019 folded to
  U+0027 (C1), trimmed, then letters of any script with their combining marks (C2), decimal digits, spaces, apostrophes,
  hyphens, commas and full stops, at most 40 code points; an empty value clears. `shared/faceNames.ts` holds the two
  characters' curated lists (C3), `joinName`, `listNames` and `rollName(character, pool, current, random)`, which never
  answers `current`; the pool is always empty in this PR (PR 13 owns it).
- **The rows (L3).** `face_names (character, name, updatedAt, actor)` and `face_settings.nameCardEndedAt`. The store's
  reader drops a row with an unknown character or a name the parser refuses; `endNameCard` keeps the first stamp
  (`COALESCE`), so the card never returns; `writeFace` writes a body's fields in one transaction (C7).
- **The face door.** `GET` and `POST /api/face` answer `names` and `nameCardEnded` beside the character. The body is decided
  in `server/src/face/faceBody.ts` (L1): `character`, `name` and `nameCard`, each narrowed once, or one refusal
  (`bad-request` with detail `character`, `name` or `nameCard`). Wire: both fields are additive, and an older server's
  answer (no `names`) hides the field and the card on the console.
- **The card.** `CardFacts.characterName?`, gathered for the Overlord's renderer only, from the saved name of the character
  in force. `card.ts` renders one kept section first in the Overlord's body: a line that says the name is one JSON string,
  names U+0027 and U+0020, and calls it data, then the JSON string in the content fence. Every name the parser accepts
  needs no escaping inside the string, so an apostrophe never closes the quoting.
- **The console.** `pwa/src/lib/character.ts` folds the names from every face answer, keeps a copy on the device for the
  first paint (`ccrc-character-names-v1`, a new row in the storage census), and saves only through the server.
  `pwa/src/overlord/NameField.tsx` is the field, its die and the sentence under it, and `NameSave` the field with its own
  Save. The field sits in the Start form (saved only once Start succeeds, C6), on the one-time "Meet your Overlord" card on
  the Throne Room (C8), and in Settings, Appearance, Character, whose purpose line now names the name.
- **The speaker labels** (Table 4f), through `characterWords.ts#speakerName`: the Throne Room's heading, the `ready`
  sentence only (C4), the chat's accessible name and placeholder and each reply's accessible name (C5), and the face's
  accessible name in the bar and on the place.

## Departures

| Slug | What | Why |
|---|---|---|
| `start-form-stays-in-settings` | The Start form, with its new field, stays in Settings, The Overlord, where wave 299 moved it; the spec places it on the Throne Room | Choice C9, ruled by the go: moving the form back is out of this PR's scope |
| `unnamed-keeps-todays-words` | With no saved name, every speaker label keeps the words it reads today ("The Overlord", "Overlord reply"), not the character's label; `speakerName` takes that fallback as its third argument | A person who never names the character sees nothing change |
| `card-absence-reads-no-name` | An absent `characterName` field (another role's facts, a snapshot stored before the field) reads as no name, unlike `messages`, whose absence reads unmeasured | A missing name is the normal state, and reading it unmeasured would add a kept line to every older card |
| `card-facts-coord-gains-face-reads` | The gather's store type (`CardFactsCoord`, a `Pick` of `CoordStore`) gains `faceSettings` and `faceNames` | The gather reads them; the type names exactly the reads it makes |
| `throne-heading-reads-the-speaker-name` | `placeWords.ts` is unchanged: `OverlordPlace.tsx` passes `THRONE_WORDS.name` to `speakerName` as the fallback | One reader of the name, and the words file keeps its words |
| `mutation-rows-by-edit` | The rows were measured by editing the committed tree, running the one suite alone, restoring by edit and checking that `git diff` is empty, not through the mutation helper | The helper loads Python modules only; these guards are TypeScript |
| `face-names-read-beside-settings` | Task 2 widens `faceSettings()` to four fields; the build keeps it at two, adds `faceNames()` beside it, and the route merges the two reads into its answer | Each read keeps one table; the wire answer is the one the plan names |
| `face-write-in-store` | Task 3 puts the write's transaction in the route; the build puts it in `CoordStore.writeFace`, and the route calls it once | The store owns `coord.db`'s transactions; the route stays delivery and makes no decision |

## Mutation rows

Each row was applied to the committed tree, its suite run alone through the fleet test wrapper, and the tree restored and
checked clean before the next row.

| Row | Mutant | Suite | Result |
|---|---|---|---|
| M1 | The parser's code-point check removed | `server/test/face-names.test.ts` | killed (1 red) |
| M2 | The NFKC step removed | `server/test/face-names.test.ts` | killed (3 red) |
| M3 | The 40 limit off by one (41 accepted) | `server/test/face-names.test.ts` | killed (1 red) |
| M4 | `rollName`'s exclusion of the current name removed | `server/test/face-names.test.ts`, `pwa/test/name-field.test.tsx` | killed (1 and 2 red) |
| M5 | `endNameCard`'s `COALESCE` removed | `server/test/face-names-store.test.ts` | killed (1 red) |
| M6 | The card's `JSON.stringify` replaced by the bare name | `server/test/card-character-name.test.ts` | killed (3 red) |
| M7 | The gather's saved-only read replaced by a default name | `server/test/card-character-name.test.ts` | killed (2 red) |
| M8 | The parser's default-ignorable check removed | `server/test/face-names.test.ts` | killed (7 red) |
| M9 | `startNameToSave`'s outcome clause removed (`outcome !== 'done'`) | `pwa/test/name-field.test.tsx`, `pwa/test/overlord-body-part.test.tsx` | killed (1 and 1 red) |
| M10 | The Start form's re-seed effect emptied | `pwa/test/overlord-body-part.test.tsx` | killed (1 red) |
| M11 | The die given the raw draft, not `dieCurrent`'s parsed value | `pwa/test/name-field.test.tsx` | killed (1 red) |

M5 is credited to the store suite alone (review 4849 F6): the route suite also went red when it was measured, but the route
reads the real clock, so two "card ended" posts in one millisecond let the mutant pass there. The store suite's fixed stamps
kill it every run. In M9 the Start form's red is the step-up case: a refused Start throws before the save is reached, so its
test passes under the mutant and holds the throw instead.

## The first CI run

The first fast run at `6859914905` was red in three places, each a whole-tree guard the build did not run locally:

- **The stylesheet auditor** (`contrast`, `audit-refusals`, `ink-tiers`): the die's `name-die-tumble` keyframe had no row in
  `KEYFRAME_TROUGHS`. It now has one (`pwa/design/audit.mjs`): a rotation of the die's glyph, no opacity stop, and animation
  none under reduced motion.
- **The control census** (`control-census`): the Start form's "Change character" was a hand-drawn `<a>`. It is the design
  system's `TextLink` with `inAppClick`, as the Throne Room's settings links are. The second run then held it to the
  tap-target rule that a `TextLink` alone in its element is a control (`tap-targets`), so it now ends a sentence ("The name
  goes with the face beside it."), the in-a-sentence exemption the rule names.
- **The offered-commands scan** (`single-definition/offered-commands`): its exemption names the literal `Overlord reply ` in
  `ChatReply.tsx`. The unnamed label keeps that literal, and a saved name gets its own template.

## Fix round 1 (review 4849)

- **F1, ruled: refuse in the parser.** `parseCharacterName` refuses every `Default_Ignorable_Code_Point` after NFKC, with the
  invalid-character word: the variation selectors (U+FE00 to U+FE0F and U+E0100 to U+E01EF), the combining grapheme joiner,
  the Mongolian free variation selectors and vowel separator, the Khmer inherent vowels and the Hangul fillers. The card never
  escapes a name, so nothing invisible reaches it. `face-names` has a case per class, inside a name, mid-name and alone, a
  29-selector payload case, and a case that the visible Hangul, Khmer and Mongolian letters are still names (M8).
- **F2.** The Start form's save is decided by `startNameToSave` (L1, `characterWords.ts`): a parsed name, only after a Start
  that answered done, only on a server that keeps names. The Start form's suite now runs with names supported and pins a saved
  name on done, none on a refused Start, a step-up, an empty draft or a refused draft (M9).
- **F3.** The die is given `dieCurrent(draft)`, the parsed name when the draft parses, so a listed name with a trailing space
  is never rolled again (seeded test, M11).
- **F4.** The two departures are in the table above: `face-names-read-beside-settings` and `face-write-in-store`.
- **F5.** `face-route` posts a body with all three fields and reads the answer and a later GET; `face-body` unit-tests
  `decideFacePost`.
- **F6.** M5 is credited to the store suite only.
- **F7.** The Start form re-seeds its draft from the character's saved name when the character or that name changes, as
  `NameSave` does (M10).
- **F8.** The rolled-from sentence is a polite live region.
- **F9.** The name is isolated in every speaker label: a `bdi` in the Throne Room's heading, and U+2068 and U+2069 around it
  in the string labels (`isolatedName`: the readiness sentence, the chat's speaker and reply labels, the face's accessible
  name). No test pinned a label's exact text with a saved name, so no pin moved; `name-field` pins the isolated forms.
- **K1, the coordinator's call.** The name field shows the parser's refusal under itself, in the sentence and alert role
  `NameSave` uses, with `aria-invalid`; it never holds Start, and a Start with a refused name starts and saves no name. The
  field takes at most the parser's 40 code points (`capNameInput`, counted in code points, not UTF-16 units).
- **K2, no change.** A card straight after an unnamed Start is the spec's design: Table 4a ends the card on a saved name or
  "Not now", and nothing else, so the card is a second chance to name the character.
- **The migration** stays at 154 this round; whichever of this PR and #4136 lands second renumbers.
- **The round's first fast run** at `835fcde76e` was red in one place, the markup census (`markup-census`): the refusal
  sentence was written twice, under the field and under its Save. It is now one component, `NameRefused`, that both draw.

## Known left

- The pool is empty, so the die rolls from the character's list only; the pool, its sentences and the server's duplicate
  check are PR 13's.
- The browser files that draw the changed screens run in the merge queue only: `pwa/browser/overlord-place.browser.test.ts`,
  `pwa/browser/overlord-chat.browser.test.ts` and `pwa/browser/settings-overlord.browser.test.ts`.
- The migration entry is renumbered to 155 when `main` is absorbed after #4136 lands, with its two version pins and the two
  rewinds; the holders' consent covered the hunks against `37a75d9ff5` only, so a renumber that needs a changed hunk in a
  held file goes back to its holder.
