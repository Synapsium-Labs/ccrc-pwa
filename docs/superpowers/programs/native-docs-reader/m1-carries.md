# Pages that remember, M1's carries: review 5086's findings closed, task note for the ledger

Run 5094, wave 107 of the native Docs reader programme. It closes review 5086's three Important and twelve Minor findings
on the page memory store, which merged dark as #4364. Plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`
(wave M1), design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4 to §6. Nothing here is visible
to a person yet: no console call reaches these doors until M2a. M1's own note (`m1-store.md`) is not edited; this note
adds to it.

## What each finding became

- **I1, the kept answers had no bound.** A kept answer now stores no key text: the batch's id, a 16-hex digest of its place
  and changes, the revisions before and after, and one letter per change for its verdict (`r` removed, `s` set, `k` the
  keyless secret-looking row, and one letter per refusal word). A retry's answer is rebuilt with the retry's own keys, in
  its order. A batch holds at most `PAGE_MEMORY_MAX_CHANGES` changes (2 000, twice `PAGE_MEMORY_MAX_KEYS`, in
  `shared/pageMemory.ts`); one more is refused whole `bad-batch` before anything is read. The rate constant is now derived
  from it (`PAGE_MEMORY_RATE_MAX = 2 * PAGE_MEMORY_MAX_CHANGES`, the same 4 000 as before). The column's bound is
  `PAGE_MEMORY_MAX_KEPT_BYTES` in `pageMemoryPolicy.ts`, derived from the shape and the bounds beside the kept row's
  builder (below). A kept answer of the merged shape (`{id, answer}`, with key text) is still read, its digest unknown,
  and the page's next write stores the new shape. No migration. D-9433.
- **N6, a reused id answered 503.** Ruling 4's exact option: the digest tells a reused id from a retry. Same digest: the
  kept answer, rebuilt, nothing written. Another digest: 400 `bad-batch`, "the id was sent before with another batch",
  nothing written, no log line. A kept answer of the merged shape has no digest, so there the number of changes decides,
  as ruling 4 says. The store no longer throws on it: the policy answers `reused`, and the route refuses before
  `applyBatch`, whose verdict type (`AppliedVerdict`) cannot carry `reused`. In D-9433.
- **I2, what the probe passed, the read could alter.** The five reads are masked item by item: `maskEachItem`
  (`accounts/egress.ts`, beside the fleet frame's mode of the same owner) walks the answer and masks each string through
  `maskItem`, the masker's single-string pass, under its own budget. The write's probe is `itemChangedByMask`, the same
  pass. The routes file names the five reads once (`PAGE_MEMORY_READ_ROUTES`); `server.ts` builds
  `ITEM_MASKED_GET_ROUTES` from it, and the one answer hook takes the item path for those routes. They stay in
  `MASKED_GET_ROUTES`, so the secret-mask census still counts them as masked. The hook chooses by the route's path, not its
  method, so the two writes on the project and folder paths are answered through the item mask too; their answers' strings
  are keys the probe passed and fixed words, so nothing reads less masked than the probe let in, and the design's amendment
  says so. (`server.ts`'s comment on the set says "GET routes"; it is the holder's consented text and is left as it is.)
  Every other route keeps the frame budget, for D-5995's reason. The secret-mask suite pins the hook's text, and its pin is
  updated to the new hook. D-9434.
- **I3, the marker clause had no proof.** One doors case sends each notice (`SECRET_MASK` and `SECRET_MASK_TOO_LARGE`) in a
  key and in a value. The key is answered with the keyless row. The value is answered with its keyed `looks-secret` row,
  not the keyless one the ruling's sentence names: design §4.2 and M1.3 keep the key for a value refusal (only a
  secret-looking key loses its text), and the case follows the design. A mutation row deletes the clause.
- **N4, the two-notice check was copied.** `shared/docsTracker.ts` owns it once, as `hasSecretMaskNotice(text)`. The Docs
  settings refusal and the page memory probe both call it. The continuity door's copy (`continuity/probeDoor.ts`) is
  another programme's file and is left, as a follow-up (below).
- **N7, an unreadable folder row read as "not held".** Ruling c's flag covers it: a row that is not usable
  (`usableFolderRow`, the one test of "this row is a usable place", in the policy) leaves its label's pages unmarked and
  sets `foldersUnchecked`. A row for no page's label sets nothing.
- **N8, small decisions in L4.** Moved to the policy, each once: `projectPageKey` (a project to a scope), `folderPageKey`
  (ruling b's mapping: not held to `no-memory-here`, unmeasured to `folder-unmeasured`), `folderWriteStep` (write, refuse,
  or the whole-batch answer for a label not held) and `clearFormOf`. The routes translate and act. The move was
  characterised first: the doors suite, unedited, passed 20 of 20 against the moved code.
- **N9.** The clear registers with `writes`, which carries `bodyLimit: PAGE_MEMORY_MAX_BODY_BYTES`. A case sends one byte
  over (400 `bad-query`, `why: 'body'`, as the docs plugin answers a body over its limit) and one at the limit.
- **N10.** A doors case sends five bad labels to the folder read, the folder revision and the folder write: each is 400
  `bad-request`, "label is not a folder label", and the folder list is never read.
- **N11.** One table-driven case reaches the no-identity branch of all eight doors on a bare app whose reads throw: each
  answers 500 `internal` before any read.
- **N1.** The failing counts of the M1 rows the M1 note did not account for are measured below, at this tree.
- **N2.** The policy's comments no longer cite lettered decisions. Decision F (a key the key rule refuses, or a value nested
  too deep, refuses the whole batch `bad-batch`) is D-9435.
- **N3.** `shared/pageMemory.ts`'s header says it imports `shared/refusal.ts` and `shared/utf8.ts`, the shared byte counter,
  and why. D-9436.
- **N5.** The shared accessor's thrown text is "no coordination store".
- **N12.** Design §6.1's table has the `handle` column, as a dated amendment.
- **The folder list off the read lane.** M1's note says the list "needs no per-document lane"; the lane is per node, not per
  document. The true reason: page memory's doors were wired with the primary node's folder reader and not with the docs
  plugin's per-node lanes, so their folder list read is a direct read beside the lane the docs plugin's own folder doors
  queue the same listing on. Wrapping it in the lane is not this wave's work (ruling, "Not in this wave").

## Mutation rows

Each mutant was made with the Edit tool on the committed tree, run, and reverted with the Edit tool, with `git diff`
empty afterwards. The baselines at this tree are the batch verdict 91, the store 31, the doors 27, the vocabulary 20 and
the box-token census 121, all green. A count is the number of failing cases in the file named.

New guards of this wave:

| Row | Mutant | Red |
|---|---|---|
| I1-a | the batch cap removed in `parseBatch` | batch 1, store 1 |
| I1-b | each kept code replaced by its key's text (key text kept in `recentBatches`) | batch 10, store 11 |
| I1-c | the digest ignored (a kept id with another body read as a retry) | batch 1, doors 1 |
| N6 | a kept answer of the merged shape answered as a retry whatever its number of changes | batch 1 |
| I2-a | the answer hook's item path dropped (every read masked as one frame) | doors 1 ("what the write let in, the read returns unaltered") |
| I2-b | `/list` dropped from `PAGE_MEMORY_READ_ROUTES` | doors 1 ("the five reads are the item-masked routes") |
| I3 | the probe's notice clause deleted | doors 1 |
| N4 | the owner's check reads `SECRET_MASK` only | doors 1 |
| N7 | the unusable-row flag dropped from the list | batch 1 |
| N9 | the clear registered with `reads` (no body limit of its own) | doors 1 ("body limit from shared"; the behaviour case stays green because the framework's default is the same size, as M1-M9 records) |
| N10 | the folder label check replaced with `true` | doors 1 (batch 91 green) |
| N11 | the clear's no-identity branch dropped | doors 1 |
| R-a | the rules sentence as the census reads it loses a door (`/list` replaced by words) | census 1 (the rules case) |
| R-b | the rules sentence as the census reads it gains a name that is no door (`/ghost`) | census 1 (the rules case) |
| R-c | the rules sentence as the census reads it loses the sentence that keeps a page's values out of logs, the feed, notices and pushes | census 1 (the rules case) |
| R-d | the census's door list gains a door the sentence does not name (`/ghost`) | census 2 (the list against the file, and the rules case) |

R-a to R-d alter what the new case reads or the list it compares with, in the census file only; the root instructions file
is never changed. The census is 122 green with the case.

M1's rows the M1 note did not count (N1), measured at this tree. M1-M7 to M1-M10 were already killed in M1's note and are
counted again here so the range is whole:

| Row | Red |
|---|---|
| M1-M1 (step 1 removed) | batch 4 |
| M1-M2 (step 2 compares only the last batch) | batch 4 |
| M1-M3 (a local `via` admitted) | batch 1 |
| M1-M4 (removals' room not freed before the values, the effect of removals applied after them) | batch 3 |
| M1-M5 (keys not counted in the page's bytes) | batch 7 |
| M1-M6 (the lone-surrogate check removed) | vocabulary 1 |
| M1-M7 (the folder twins' dark refusal removed) | doors 1 |
| M1-M8 (the list answers folder rows while dark) | doors 2 |
| M1-M9 (`bodyLimit` written as the literal) | doors 1 |
| M1-M10 (the registrar outside the docs plugin's scope, transient in `server.ts`) | doors 3 |
| M1-M11 (the census admits every path of the page memory file, transient in the census, never committed) | census 1 |
| M1-M18 (a default write whose `servedRef` differs from the row's admitted) | batch 3 |
| M1-M19 (a branch write with no `servedAt` on a row with no anchor admitted) | batch 1 |
| M1-M20 (the handle minted as the row count) | store 1 |
| M1-M22 (a key's seen `rev` not compared) | batch 9 |
| M1-M24 (every batch id kept) | batch 3 |
| M1-M25 (uppercase hex admitted) | batch 3 |
| M1-M26 (`looksSecret` asked of the value only) | batch 13, doors 2 |

## Measured worst cases

- **The kept-answers column.** One kept answer is at most `PAGE_MEMORY_KEPT_BATCH_MAX_BYTES` = 2 132 bytes (a 32-character
  id, a 16-hex digest, the largest revision and prev, 2 000 letters); eight with their brackets and commas make
  `PAGE_MEMORY_MAX_KEPT_BYTES` = 17 065 bytes. A store case writes eight worst-case batches at the largest revision and
  measures the column at exactly that bound; the review's attack (eight bodies of removals refused `changed-elsewhere`,
  which grew the merged column to 8 642 889 bytes) now stays under it, and one change more is refused whole. The read and
  the write parse and rewrite at most this column.
- **One read under per-item budgets.** Bounded by the page: 256 KiB of keys and values over at most 1 000 keys, so at most
  about 12 500 candidate runs of 20 bytes or more (262 144 / 21), about one and a half frames' budgets, each item under its
  own. Measured: four values of about 64 KB with 2 800 candidate runs each (11 200 runs), read back unaltered, 41 ms on the
  folder twin and 51 ms on the project door, on the test box.

## Departures

- **D-9433**: the batch cap, the keyless kept answers and the reused-id answer.
- **D-9434**: the item-by-item read mask.
- **D-9435**: decision F, a refused key or a value nested too deep refuses the whole batch.
- **D-9436**: `shared/pageMemory.ts` imports `shared/utf8.ts`.

Each is defined in the plan's "Deviations found" in this change. Every number of the block (D-9433 to D-9436) is used.

- **A slip, reported.** `server/src/server.ts` is held by another session. Its hunks were first edited before the holder's
  consent, against the rule that the packet goes first. The edit was saved as a unified diff against 6e248e6187, the file
  was put back to that base's bytes and checked (an empty diff), and the packet was sent. Once the holder consented to
  that exact packet, it was applied again; the applied diff's SHA-256 equals the packet's.
- **The I3 value case** follows the design (the keyed row), not the ruling's word "keyless", as above.

## Proofs

Each file alone through the fleet's test wrapper, two workers, in the foreground, at this branch's tip:

- **Page memory files:** vocabulary 20, batch verdict 91, store 31, doors 27, single-definition pin 5.
- **Coordination and vocabulary:** coordination database 160, core vocabulary 62, refusal statuses 29.
- **Census, gate and mail:** box-token census 121, gate 498, mail words 63, secret mask 100 and 1 skipped. The secret mask
  was red on its first run (1 case): it pins the answer hook's text, which the item path changed. Its pin is updated to
  the new hook, and it is green.
- **Rings and tables:** ring totality 11, L4 ring data 5, shared imports 6, the run-close table 21.
- **Growth:** the default run 63 and 3 skipped; with the measuring switch on, 100 passed. Growth caps 12.
- **The stores M1 touched:** limit samples 8, the start lane 38, the consent store 16.
- **Whole-tree guards:** private names 47, topology 65, citations 4, anchors 9, deviation references 35 (against a fresh
  fetch of `main`), the ledger guard's suite 32, and the ledger guard itself against `main`: passed by the trailer, layout
  ok.
- **Compile checks:** the server's is clean. The tests' shows 8 errors, all in `agent/src`, from the missing `ws` module, as
  on `main`; it showed 4 more in the batch test (the `reused` arm has no answer) until the test narrowed them.
- **After the merge of `main` at f3a1498bdb** (wave 106's rules sentence, #4381; the build config rows, #4376; another
  programme's tests, #4371), and with the census case added: page memory files 20, 91, 31, 27 and 5; the box-token census
  121 before the case and 122 with it; ring totality 11, L4 ring data 5, shared imports 6, growth 63 and 3 skipped, growth
  caps 12, deviation references 35, citations 4, anchors 9, private names 47, topology 65, the ledger guard's suite 32,
  secret mask 100 and 1 skipped; the server's compile check clean, the tests' at main's 8 `agent/src` errors; the ledger
  guard against `main` passed by the trailer, layout ok.
- **Not run:** no browser suite and no browser install (the brief). The typecheck-tests file needs the PWA package's
  dependencies, which this worktree does not install.

## Follow-ups

- The continuity door's copy of the two-notice check (`continuity/probeDoor.ts`) can call `hasSecretMaskNotice`; another
  programme's file (ruling, N4).
- The folder list read through the primary node's read lane (ruling, "Not in this wave").
- Page rows are not bounded in number: the kept-answers bound is per page, so a box's total is that bound times its page
  rows. A row is made only by a batch that lands, but a clear keeps it with no values, so the project and box ceilings,
  which count values' bytes, do not bound the number of rows. It was so before this wave.

The census case for the root instructions' page memory sentence, once a follow-up here, is done: wave 106's sentence merged
(#4381) and this branch took it in its one merge of `main`. The case reads the box-token bullet, finds every backticked verb
and path with `docs-page-memory` in it, and compares them with the census's hand-kept door list in both directions (the
comment doors' pin, over page memory's eight); it also holds the bullet to the sentence that keeps a page's values out of
logs, the feed, notices and pushes. The sentence and the doors agreed on all eight names, so neither was bent. The census
file is held by another session: the case went to its holder first as an exact unified diff against `main` at f3a1498bdb,
and was applied by hand only after the holder consented to those bytes; the edited file's blob equals the packet applied
to that base.
