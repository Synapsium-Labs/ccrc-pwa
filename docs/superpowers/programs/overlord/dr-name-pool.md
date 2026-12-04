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

No deviation number was issued for this wave, so each departure has a slug. The coordinator mints its number when it folds this
note into the ledger.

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
| `name-pool-refusals-in-prose` | Table 2: "two rows in the door table, one refusal row" in the starting document | The two door rows were added. The pool's refusals (`not-asked`, `too-many`, `pool-ceiling`) are described in the new "A name pool ask" paragraph instead of in the document's refusal table. That table is pinned to the spec's gate order (`overlord-skill.test.ts`), and the pool's words are not gate words. |
| `name-pool-words-outside-table-11-6` | Table 2: three words in `shared/refusal.ts` | The words are `not-asked`, `pool-ceiling` and `unknown-pool-name`. They sit in a group whose comment does not name the Overlord. The refusal-table census holds every word of an Overlord-named group to the spec's Table 11.6, and its `codeOnly` list may only shrink. These words are the name pool's own, not the gate's. |
| `face-pool-absent-on-read-failure` | Task 8: the face door answers `pool` | When the pool's read throws, the face door leaves `pool` out of its answer and logs one `ccrc-server:` line. It does not answer an empty pool, because an empty pool and an unread pool mean different things (no overloaded null at a seam). The console reads an absent `pool` as an empty one, as it does from an older server, so the die rolls from the list. |
| `name-pool-words-in-l0` | Not in the plan | The pool writer's ops, its refusals and the reasons a batch records are declared once, in `shared/namePool.ts`: `NAME_POOL_OPS`, `NAME_POOL_WRITE_REFUSALS`, `NAME_POOL_WHYS` and `isNamePoolWord`. The store and the deciders derive their types from these lists. Why: the coordination code-word census reads every quoted kebab token in `server/src/coord`, and the store's `open-ask` was red there. The census now admits these words through one guard. |

## Where `main` differed from the plan, and the held files

- **The migration slot.** The plan put the migration at 156, with 154 on `main` and 155 held by #4136. #4161 took 154. Its
  comment in `schema.ts` said its migration would become 155 once #4136's entry landed, but the order went the other way: 154 is
  #4161's and 155 is #4136's. That comment is corrected beside this PR's entry at 156 (the coordinator's carry, delivery 49228).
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

**Three censuses the first push missed.** The first push's fast run (e5a0bee929) was red in three suites that my local runs had
not included. The cause of the red is those three censuses, left out of my local runs. Each was fixed in a second commit:

- `secret-mask.test.ts`: the name pool read joins `MASKED_GET_ROUTES` in `server.ts`, beside the other Overlord reads. Its names
  are text the Overlord wrote, so the one answer hook masks them.
- `overlord-v1-word.test.ts`: the list of doors that carry `overlord-v1` gains `name-pool` and `name-pool-read`.
- `census-w3/questions.ts`: `namePoolAsk` and `namePoolOpenAsks` match the census's question-shaped name pattern. They read the
  name pool's own ask table, not a question table, so they join `NOT_QUESTION_STORE_METHODS` with that reason.

**A slip of the file-tools rule, reported.** Rows N17 and N18 were applied with `sed` and restored with `cp`, not with the edit
tools. Both restores were checked with an empty `git diff`. Every row after them was applied and restored by edit.

## Known to be left

- **The browser files that draw the changed screens run only in the merge queue.** The name field is drawn in the Start form, in
  Settings › Appearance › Character and on the one-time card.
- **The theme lines are the PR's own (Q8).** The operator may change them later. No door for that exists yet.
