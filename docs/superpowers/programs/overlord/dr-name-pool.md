# Delegated rulings PR 13, the name pool: notes for the ledger

Run 4865 built `docs/superpowers/plans/2026-12-04-dr-name-pool.md` (Tasks 1 to 10) as one pull request (Q1, ruled). It adds the
name pool:

- two tables;
- the name pool read and the name pool door;
- the ask, raised in the inbox wake's tick;
- the face door's `pool` and `poolUsed`;
- the console's die, which takes a pool name first.

It also folds in review 4858's carries (F1 to F4 and R1).

This note says:

- where the build departed from the plan;
- where `main` differed;
- the mutation rows;
- what is known to be left.

Each departure has a slug and the number the coordinator issued when it ruled on review 4890: D-9324 to D-9327, in the order
of the table below. The plan's Deviations section carries the same four.

**Dependence on the coding harness: none added.** The Overlord writes the names through its own doors. The pool, the checks
and the ask are the server's, and the die is the console's.

## The rulings it was built to

Q1 to Q8 were ruled as recommended (the go, delivery 49182):

| Question | Ruling |
|---|---|
| Q1 | one PR |
| Q2 | an ask is bounded at six hours |
| Q3 | the hour is per character |
| Q4 | the name pool read's ceiling is 30 an hour |
| Q5 | the duplicate key is the joined name after NFKC, in lower case |
| Q6 | no pool names are served while the private-name list cannot be read |
| Q7 | the ask lane runs in the inbox wake's tick, before the wake |
| Q8 | the two theme lines are written in this PR |

## Departures

| Slug | What the plan said | What was built, and why |
|---|---|---|
| D-9324 `name-pool-refusals-in-prose` | Table 2: "two rows in the door table, one refusal row" in the starting document | The two door rows were added. The pool's refusals (`not-asked`, `too-many`, `pool-ceiling`) are described in the new "A name pool ask" paragraph instead of in the document's refusal table. That table is pinned to the spec's gate order (`overlord-skill.test.ts`), and the pool's words are not gate words. |
| D-9325 `name-pool-words-outside-table-11-6` | Table 2: three words in `shared/refusal.ts` | The words are `not-asked`, `pool-ceiling` and `unknown-pool-name`. They sit in a group whose comment does not name the Overlord. The refusal-table census holds every word of an Overlord-named group to the spec's Table 11.6, and its `codeOnly` list may only shrink. These words are the name pool's own, not the gate's. |
| D-9326 `face-pool-absent-on-read-failure` | Task 8: the face door answers `pool` | When the pool's read throws, the face door leaves `pool` out of its answer and logs one `ccrc-server:` line. It does not answer an empty pool, because an empty pool and an unread pool mean different things (no overloaded null at a seam). Since fix round 1 (review 4890 F5), names withheld because the private-name list cannot be read are answered the same way, so `empty: true` means only a truly empty pool. The console reads an absent `pool` as an empty one, as it does from an older server, so the die rolls from the list. |
| D-9327 `name-pool-words-in-l0` | Not in the plan | The pool writer's ops, its refusals and the reasons a batch records are declared once, in `shared/namePool.ts`: `NAME_POOL_OPS`, `NAME_POOL_WRITE_REFUSALS`, `NAME_POOL_WHYS` and `isNamePoolWord`. The store and the deciders derive their types from these lists. Why: the coordination code-word census reads every quoted kebab token in `server/src/coord`, and the store's `open-ask` was red there. The census now admits these words through one guard. |

## Where `main` differed from the plan, and the held files

- **The migration slot.** The plan put the migration at 156, with 154 on `main` and 155 held by #4136. #4161 took 154. Its
  comment in `schema.ts` said its migration would become 155 once #4136's entry landed, but the order went the other way: 154 is
  #4161's and 155 is #4136's. That comment is corrected beside this PR's entry at 156 (the coordinator's carry, delivery 49228).
  **Land-sync (after acceptance):** #4219 landed first with migration 156 (the start lane's counts), so this PR's entry moved
  to **157** in the land-sync merge. Its comment, the counts and pins in the coord-db test, and the rewinds in the
  limit-samples store and run-close switch tests now name 157. The merge also added a drop of the name pool's two tables to
  two of #4219's own tests: the start-lane store test's rewind to 155 and the consent store test's rewind to 154. Without
  it, entry 157's `CREATE TABLE face_name_pool` fails on reopen ("already exists"); this was measured red before the fix.
- **`server/src/coord/store.ts`**, held by run 4783. Packet 1 was approved (mail 49211) and applied byte for byte.
- **`pwa/src/lib/api.ts` and `CLAUDE.md`**, held by run 4856. The packet was approved (mail 49231) and applied byte for byte.
  **Correction:** my packet said #4198 changes neither file. The holder corrected that: #4198 changes both, but far from this
  PR's hunks.
- **The other files run 4783 held** were edited after #4136 merged (ee9b514c9f) and its claims ended, under this run's own
  claims:
  - `overlordDoors.ts`
  - `auth/gate.ts`
  - `shared/refusal.ts`
  - `server.ts`
  - `box-token-census.test.ts`
  - `auth-gate.test.ts`
  - `overlord-doors-census.test.ts`
  - `mail-routes.test.ts`
  - `single-definition/core-vocab.test.ts`
  - `overlord-rung-cells-characterization.test.ts`

  `single-definition/refusal-table.test.ts` needed no edit: the pool's words sit in a group whose comment does not name the
  Overlord, so its census does not read them.
- **`schema.ts`, `coord-db.test.ts` and the two rewind fixtures**, held by run 4498. The merge of `main` took `main`'s side of
  the first two unchanged. A refreshed packet against ee9b514c9f then covered all four files (mail 49272 and 49274), and it was
  consented to (mail 49277). It was applied byte for byte, checked against the consented copies with `cmp`. The rewind
  fixtures are `limit-samples-store.test.ts` and `run-close-switch.test.ts`, and each now drops the pool's two tables.
- **#4198 landed while the fix waited**, and its Flows routes line in `server.ts` sits beside the face routes line. The merge
  keeps both: the face door's private-name list and the Flows routes' account gate.
- **The lane counts moved by two**: 124 box-token machine lanes and 127 in all. `gate.ts`, `README.md`'s auth paragraph and
  `auth-gate.test.ts` say so, and there are now 397 scanned routes.

## Mutation rows

Each row was measured by changing the committed tree and running the one suite alone through the fleet test wrapper. The tree
was then restored and checked with an empty `git diff`.

| Row | Mutant | Suite | Result |
|---|---|---|---|
| N1 | the private-name check removed from `namePoolArrival` | name-pool-arrival | killed: 6 red of 17 |
| N2 | the second reading removed | name-pool-arrival | killed: 3 red of 17 |
| N3 | the Latin-letters rule removed | name-pool-shape | killed: 2 red of 11 |
| N4 | an unreadable list read as none | name-pool-arrival | killed: 2 red of 17 |
| N5 | the duplicate check removed | name-pool-arrival | killed: 1 red of 17 |
| N6 | `pool-ceiling` removed | name-pool-arrival | killed: 1 red of 17 |
| N7 | the ask's `rung-off` hold removed | name-pool-ask | killed: 1 red of 8 |
| N8 | the batch's close and its inserts committed apart | name-pool-store | killed: 1 red of 10 |
| N9 | the generation filter removed from `namePoolServed` | name-pool-arrival | killed: 1 red of 17 |
| N10 | `mark-used`'s unused condition removed | name-pool-store | killed: 1 red of 10 |
| N11 | the inbox's ask row carries its character (set mutant C38) | mutation-floors (composeInbox) | killed |
| C29 to C37 | the asks source's mutants in the compose set | mutation-floors (composeInbox) | all killed |
| N12 | the die passes no pool (pool first reversed) | name-field | killed: 2 red of 26 |
| N13 | R1's four code points removed from the refusal | face-names | killed: 1 red of 26 |
| N14 | `capNameInput` back to the raw count | name-field | killed: 2 red |
| N15 | the rolled sentence from a flag again | name-field | killed: 1 red |
| N16 | the isolate removed at all five sites | the four site suites | killed: 4 red of 184, one per site case; the reply site alone: 1 red of 55 |
| N17 | the ask lane writes on a hold | name-pool-ask-lane | killed: 5 red of 8 |
| N18 | the last answer's unmeasured arm removed | name-pool-ask | killed: 1 red of 9 |
| N19 | the name pool door's row unfenced (`write: false`) | overlord-name-pool-doors | killed: 1 red of 14 |
| N20 | the name pool read's row unfenced (`write: false`) | overlord-name-pool-doors | killed: 3 red of 14 |
| N21 | the name pool read left out of `MASKED_GET_ROUTES` | secret-mask | killed: the first push's own fast run, red at e5a0bee929 (`/api/overlord/name-pool/:askId is neither masked nor exempt`) |
| N22 | F1: the readings back to one separator character at a time (`/[ ',]/g`) | overlord-name-pool-doors; name-pool-arrival | killed: 1 red of 15; 2 red of 22 |
| N23 | the reviewer's mutant: a private-name hit is never dropped | overlord-name-pool-doors | killed: 1 red of 15 (the doors suite was green under it at 865eda6f07) |
| N24 | F1: the fourth reading (runs made one space) removed | name-pool-arrival | killed: 1 red of 22 |
| N25 | F3: the duplicate key without its whitespace fold | name-pool-arrival; name-pool-shape | killed: 1 red of 22; 1 red of 13 |
| N26 | F4: the early `list-unreadable` close removed | name-pool-arrival | killed: 1 red of 22 |
| N27 | F5: `namePoolServed` answers an empty list again while the list is unreadable | name-pool-arrival; face-route (the F5 case alone) | killed: 1 red of 22; 1 red of 1 (review 4898's lens 3: run whole, face-route goes 4 red of 23, the F5 case and the three GETs on a server with no private store) |
| N28 | F6: the lane's mark cleared before the write, as before | name-pool-ask-lane | killed: 2 red of 10 |
| N29 | F7: the used mark's update without its character and generation | name-pool-store | killed: 1 red of 11 |
| N30 | F7: the body's `poolUsed` character left unchecked | face-body | killed: 1 red of 7 |
| N31 | F2: `/api/face` left out of `MASKED_GET_ROUTES` | secret-mask | killed: 1 red of 101 (`/api/face is neither masked nor exempt`) |
| N32 | F8: the raw text not bounded before the cut | name-field | killed: 1 red of 27 (`expected 50001 to be less than or equal to 160`) |
| N33 | F7: the face door passes generation 0 to `writeFace` whatever list is in force | face-route | killed: 1 red of 23 (the F7 scope case) |
| N34 | F7: `writeFace` reads an unreadable list as generation 0 | face-route | killed: 1 red of 23 (the F7 scope case, `expected 200 to be 409`) |
| N35 | R2 F1: the window loop dropped, so only the window of every word is read | name-pool-arrival; overlord-name-pool-doors | killed: 3 red of 26; 1 red of 15 |
| N36 | R2 F1: the form with no separator dropped from each window | name-pool-arrival | killed: 1 red of 26 |
| N37 | R2 F2: the lane's success-clear (`lastWord.delete`) removed | name-pool-ask-lane | killed: 1 red of 11 (`expected [ Array(1) ] to have a length of 2 but got 1`) |
| N38 | R2 F3: the face POST's catch around the list read removed | face-route | killed: 1 red of 24 (`expected 500 to be 409`) |
| N39 | R2 F4: the console's used mark hard-coded to `dark-lord` | name-field | killed: 1 red of 29 |
| N40 | R2 F5: the raw bound doubled (eight times the limit) | name-field | killed: 1 red of 29 |
| N41 | R2 F5: the raw bound cut by code unit (`raw.slice`), not at a grapheme | name-field | killed: 1 red of 29, after the case was corrected (below) |

**Three censuses the first push missed.** The first push's fast run (e5a0bee929) was red in three suites that my local runs had
not included. The cause of the red is those three censuses, left out of my local runs. Each was fixed in a second commit:

- `secret-mask.test.ts`: the name pool read joins `MASKED_GET_ROUTES` in `server.ts`, beside the other Overlord reads. Its names
  are text the Overlord wrote, so the one answer hook masks them.
- `overlord-v1-word.test.ts`: the list of doors that carry `overlord-v1` gains `name-pool` and `name-pool-read`.
- `census-w3/questions.ts`: `namePoolAsk` and `namePoolOpenAsks` match the census's question-shaped name pattern. They read the
  name pool's own ask table, not a question table, so they join `NOT_QUESTION_STORE_METHODS` with that reason.

**A slip of the file-tools rule, reported.** Rows N17 and N18 were applied with `sed` and restored with `cp`, not with the edit
tools. Both restores were checked with an empty `git diff`. Every row after them was applied and restored by edit.

## Fix round 1 (review 4890)

The coordinator ruled the review (call 3283). Each fix was written red first and has a row above (N22 to N34):

- **F1, separator runs.** `poolNameReadings` makes each whole run of spaces, apostrophes, commas and hyphens one hyphen,
  removes it, and makes it one space: four readings. The matcher reads a gap of two separators as another joiner, so
  "Zz--Alpha", "Zz  Alpha" and "Kel Zz, Alpha" passed the three per-character readings. The doors suite now carries a case
  of its own, so it goes red when the check is disabled.
- **F2, the masked face door.** `GET /api/face` joins `MASKED_GET_ROUTES`, and its row leaves the masking census's
  exemptions (run 4889's consent, mail 49505). A name the hook masks no longer parses to itself, so the console's
  `cleanPool` drops it; `character-name.test.ts` pins that.
- **F3, the key.** The duplicate key folds each inner run of whitespace to one space, read as Q5's "the same name".
- **F4, the early close.** An unreadable list closes the ask `list-unreadable` before any name is decided.
- **F5, withheld names.** `namePoolServed` answers `list-unreadable`, never an empty list, and the face door leaves `pool` out
  with one log line (D-9326).
- **F6, the lane's log.** A write that keeps failing, or a writer that keeps refusing, is logged once. The mark is cleared only
  by a write that succeeds.
- **F7, the used mark's scope.** `poolUsed` is `{id, character}`, and the mark lands only on an unused row of that character
  checked under the list's generation in force (`poolGenerationOf`), none while the list is unreadable. `store.ts`'s
  `writeFace` carries the generation, under its holder's consent (#4219's worker, mail 49531), applied as sent.
- **F5 in the face door's own suite.** Its GETs on a server with no private store read the list unreadable, so they now expect
  no `pool` key, where they expected two empty pools before.
- **F8, the cap's bound.** `capNameInput` bounds the raw text at four times the limit before it walks, so a pasted run of
  whitespace neither makes the cut quadratic nor passes through whole.
- **F10.** The comment on the invisible code points names U+180B to U+180D and U+180F; U+180E is a format character.
- **F9** went to the ticket `name-pool-used-mark-retry`, with no change here. The optional re-check of built-in names at serve
  was ruled out.

## Fix round 2 (review 4898)

The coordinator ruled the review (call 3298). Round 1's F2 to F8 and F10 hold. Each fix below was written red first, and
each has a row above (N35 to N41):

- **F1, a `run` row.** A `run` row is refused only as a whole run, with no run joiner on either side. Any reading of the whole
  name puts the title next to the row, so round 1's four readings stored "Zz Alpha the Great" and its split spellings against a
  `run` row, and its collapse stored three comma forms the base had dropped ("Zz Alpha, Kel", "Kel, Zz Alpha", "Zz'Alpha,
  Kel"). The coordinator ruled that the check no longer reads the whole name. `poolNameWindows` (replacing `poolNameReadings`)
  splits the joined name into words on every run of spaces, hyphens, apostrophes and commas. It then reads each contiguous
  window of one or more words on its own, joined by a hyphen, by a single space and by nothing; a window of one word is read once.
  A name is at most 40 code points, so the windows are few. The arrival suite refuses the reviewer's seven stored names, the
  three comma forms and the exact spelling. It does so against an uploaded `run` row (built with `entriesOf`, as the upload door
  builds one) and against a built-in `run` entry. A name that shares no window with any row is stored on both paths. The
  exact-row and part-row cases stay green, the doors suite carries a `run` row too, and a one-word `part` row pins the form with
  no separator.
- **Lens 1 #2, the glued reading, is an accepted residual.** Round 1 dropped the reading that removed every separator, so the
  next lower-case word glued on ("ZzAlphathe"). The review refuted it. The window test makes it moot, because each window is
  read without its neighbours.
- **F2, the lane's success-clear.** A new case holds `ask-open`, expires at the bound, asks again, and passes once more. The
  same hold line must then appear twice, which only the clear after a write that succeeds allows.
- **F3, a list read that throws on the used mark.** The face door reads it as unreadable: 409 `unknown-pool-name`, and the row
  stays unused.
- **F4, an orb pool name.** The orb's die shows it and posts `{ poolUsed: { id, character: 'orb' } }`.
- **F5, the exact kept text.** Both whitespace cases assert the exact text the bound keeps. A new case puts a decomposed letter
  across the bound. My first version of that case had the spaces inside the draft, and N41, a cut by code unit, survived it: the
  measure cut after the bound counted the inner spaces and dropped the stray letter too. The case now leads with the spaces,
  which the parser trims, so the cut keeps what the bound kept, and N41 goes red.

Left as the review left them (refuted, residue only): the comment on the raw bound in `characterWords.ts` says "a draft the
parser keeps is within it", which overstates it for more than 120 leading spaces. The comment on `/api/face`'s mask in
`server.ts` names only `pool`. Neither was in the ruling.

## Known to be left

- **The browser files that draw the changed screens run only in the merge queue.** The name field is drawn in the Start form, in
  Settings › Appearance › Character and on the one-time card.
- **The theme lines are the PR's own (Q8).** The operator may change them later. No door for that exists yet.
