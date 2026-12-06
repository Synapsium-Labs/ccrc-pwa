# Pages that remember, M1's second carries: review 5105's findings closed, task note for the ledger

Run 5114, wave 108 of the native Docs reader programme. It closes the five Minor findings of review 5105 on M1's carries
(wave 107, #4390), on the page memory store that merged dark in #4364. Plan
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` (wave M1, "Deviations found"), design
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2 and §6.3. Nothing here is visible to a person:
no console call reaches these doors until M2a. The earlier notes (`m1-store.md`, `m1-carries.md`) are not edited; this
note adds to them.

## What each finding became

- **F1, an old row could wedge its page.** The first build had no batch cap, so a row it wrote can keep an answer of more
  results than a batch may now hold. Read as letters, that answer was written back by the page's next batch over the
  column's bound, after which the page's reader refused the row and every read and write of the page failed until a clear.
  Now the reader's arm for the first build's shape leaves such an answer out of the list (`keptOf` answers `UNREACHABLE`,
  a word of its own, not null, so "unreadable" and "left out" stay two answers). Nothing is lost: a retry of it has more
  changes than `parseBatch` admits and is refused `bad-batch` before step 2 could look for it. This build's own shape over
  the cap is still unreadable, as before. A store case writes a first-build row with one result past the cap beside a
  small one, reads it, writes one more batch and reads again: the page reads, the oversized answer is gone, the small one
  stays, and the column is within `PAGE_MEMORY_MAX_KEPT_BYTES`. D-9456.
- **F2, a stale batch was recorded.** A batch refused for its epoch (step 1) is no longer recorded: its verdict carries the
  row's kept answers as they were. So the same stale send, repeated, changes nothing about the page (a store case compares
  the whole page row before and after three sends) and is refused the same way each time, and its id never makes the same
  changes sent at the page's epoch read as a retry (a batch case and a store case: that send lands as a fresh batch). A
  batch refused for its place (step 3) is still recorded, and a case pins that. The digest's comment is now true: a clear
  empties the kept answers and a stale-epoch batch is not kept, so every kept answer is of the row's own epoch. Design
  §6.3's step 1 and step 7 say so in one dated amendment. Not a new mechanism: step 1 returns the same `apply` verdict with
  nothing landing and the row's list unchanged, which the store already writes as given. D-9457.
- **F3, the documents.** D-9433 is not rewritten. D-9456 says how a retry against a first-build kept answer is decided (its
  number of changes) and that the first build's shape is read with its keys dropped, where D-9433 says "as it was stored";
  design §6.3 step 2 has the same rule as one dated clause, with F1's leaving-out beside it.
- **F4, the real-masker case.** The case "what the write let in, the read returns unaltered" now opens with a control in
  the same case, on the same masker: a write whose value holds the first held secret is refused `looks-secret`, and its
  answer holds no text of the secret. With the masker's keys emptied the case goes red (row F4-a below), where before it
  passed.
- **F5, a condition, stated.** The masker is not touched. "A value the probe let in reads back byte for byte" holds while
  the masker has one or two live key generations. One item's budget of candidate runs is shared among the live
  generations, so with three or more, a value made of very many runs of a held secret's length (about 2 700 or more 20-byte
  runs at three generations, from about 1 700 at five, as review 5105 measured) can read back as the mask's too-large
  notice. It fails closed: no secret text leaks, and the console treats a notice in a seed as a failed read. Reaching it
  needs two or more box-token rotations before a re-key lands and a value of exactly held-length runs. Design §4.2's
  amendment says so in a dated clause, and the doors case's comment names the condition. The earlier note's cost figure for
  one read ("about one and a half frames' budgets", `m1-carries.md`, "Measured worst cases") is a one-key figure: with `n`
  live generations each item's budget is divided by `n`, so the same read may cost its runs `n` times over.

## Mutation rows

Each mutant was made with the Edit tool on the committed tree, run alone, and reverted with the Edit tool, with
`git diff` empty afterwards. Baselines at this tree: batch verdict 95, store 33, doors 27, all green. A count is the number
of failing cases in the file named.

| Row | Mutant | Red |
|---|---|---|
| F1-a | the first-build arm's cap check removed (an answer past the cap read as letters) | batch 1, store 1 |
| F1-b | the cap check off by one (`>=`: an answer of exactly the cap left out) | batch 1 (store green: its case is one past the cap) |
| F2-a | step 1 records its refusal again | batch 2, store 2 |
| F2-b | step 3 does not record its refusal (the control on the other side) | batch 2, store 1 |
| F4-a | the doors case's masker given no keys (disarmed) | doors 1 ("what the write let in, the read returns unaltered", at the control) |

## Departures

- **D-9456**: a retry against a first-build kept answer is decided by its number of changes; the first build's shape is
  read with its keys dropped; one over the batch cap is left out.
- **D-9457**: a batch refused for its epoch is not recorded.

Both are defined in the plan's "Deviations found" in this change. Every number of the block (D-9456, D-9457) is used.

One test edit, said here because a judge may read it as weakened: the store's secret-key table case "step 1, another
epoch" asked that a stale batch's kept answer hold the keyless letter. A stale batch is no longer kept at all, so that case
now asks that it is not kept, and still asks that nothing stored holds the key and that a retry is answered with the
keyless row.

## Proofs

Each file alone through the fleet's test wrapper, two workers, in the foreground, on this branch (main at 8c54e7df77, not
moved since the branch was cut):

- **Page memory files:** batch verdict 95 (91 before, four new cases), store 33 (31, two new), doors 27 (the control is
  in an existing case), vocabulary 20, single-definition pin 5. Before the fix the five new batch and store cases were red
  (batch 3, store 2) and the doors control green, as a control should be.
- **Coordination and vocabulary:** coordination database 160, core vocabulary 62, refusal statuses 29, docs tracker 136.
- **Census and gate:** box-token census 122, auth gate 498, secret mask 100 and 1 skipped.
- **Rings:** coordination policy rings 25, ring totality 11, shared imports 6, L4 ring data 5, outward edges 8.
- **Growth:** growth check 63 and 3 skipped, growth caps 12.
- **Whole-tree guards:** private names 47, topology 65, citations 4, anchors 9, deviation references 35 (after a fresh
  fetch of `main`), the ledger guard's suite 32, and the ledger guard itself against `main`: passed by the trailer, layout
  ok.
- **Compile check:** the server's is clean.
- **Not run:** no browser suite (the brief); the tests' compile check needs the PWA package's dependencies, which this
  worktree does not install.

## Not done here

The review's three hardening notes (the digest match without the number of letters, the `ITEM_MASKED_GET_ROUTES` comment,
N9's source pin), anything in the masker, and the continuity door, by the brief.
