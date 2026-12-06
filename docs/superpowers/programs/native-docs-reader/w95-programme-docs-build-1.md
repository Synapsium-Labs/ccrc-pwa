# Wave 95: a programme's documents, build 1, the seventh section (task note)

Run 4843, ticket `x6-n2-programme-docs-b1-section`. Build 1 of
`docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`, planned in
`docs/superpowers/plans/2026-12-03-docs-programme-documents.md`. Base `main` `db18fc38a5`. Deviations D-9299 and D-9300
are defined in the plan's "Deviations found".

## What the ledger should learn

- **`docs/superpowers/programs` is a seventh Docs section, `programs`, behind `docs-sections-v3`.** ccd lists it only to
  a caller that sends `--sections v3` on its three listing reads (`docs-tree`, `docs-index`, `docs-folder-read --op
  tree`), and the server sends that only behind the word. No new verb, route or dependency; no whitelist change;
  `FLEET_PROTO` unchanged; no fallback retry. Either box may move or roll back first.
- **Ledgers and task notes take no section comments.** `docSectionTakesComments` (L0, `shared/docs.ts`, read from the
  section table's `takesComments`) has three askers: the destination read and the send (`section-no-comments`, 400), and
  the Comment mount, `DocCommentsMount`, which asks it of the opened file's own pin (D-9300: `DocsHead` is not edited).
- **The sections word reaches the reads through the lanes (D-9299).** `DocsNodeLanes.sectionsAsk()` reads the measured
  capability words once per request; the same value keys the flight (tree, index, folder tree) and the index cache, and is
  handed to the reader. No default, no memo, no retry.
- **The program-ledger guard gained one exact allowlist line.** The coordination design's rule, "a ledger is for humans
  and parsed by nothing", is guarded by a text scan of shipped source (`single-definition/roster-bash`). The new
  `DOC_SECTIONS` row names the folder, so the scan flagged it. Serving the folder as documents for a person to read is not
  reading coordination state from a ledger: nothing in the coordination code reads one, and no run, gate or state is
  decided from one. The guard's rule and title are unchanged; row W95-M20 measures it still red on any other mention. The
  design's file search had missed this guard; the coordinator ruled the entry stands and carried the narrowing of the
  rule's letter to build 2 (the plan, Build 2's first carried item).
- **Counts, measured at build 1's tip:** 17 source files (the design's search said 18; `DocsHead.tsx` is not edited,
  D-9300) and 34 test files, 31 suites and three helpers (the design said about 30; the plan planned 27; 31 at the
  first push, three more in fix round 1).
- **A programme ledger's or task note's draft may be shared for review like any Docs document** (the coordinator's
  ruling, 2026-12-04): a share is the operator's own act and shows nothing a spec draft's share does not, so the share
  grammar gains no second rule; a case states it, and the design carries a dated line beside its agreed items.
- **For the operator:** the doctor's Docs warning tail, "lacks per-doc history, the vision and promise sections,
  large-file reads or outside folders", does not name programme documents, so a box missing only `docs-sections-v3` is
  told of gaps it does not have. Not changed here: new words for a person are outside this build's design. A later
  build or a small follow-up can reword it (a caps-reader case pins today's text).

## What landed, by task

| Task | What |
|---|---|
| 1.1 | `DOC_SECTIONS.programs`, the section words table's row (`programmes`, `programme`, list group `Notes`), `takesComments`, `docSectionTakesComments`, `DocsSectionsAsk`; derived lists unchanged |
| 1.2 | The reader's tree words derive from the table (`docsTree.ts`); `FolderPages.tsx` comment only |
| 1.3 | `section-no-comments` (400) at the destination read and the send; `commentOffer` takes `sectionTakesComments`; the mount asks the pin's section (D-9300); the refusal's sentence in `commentWords.ts` |
| 1.4 | ccd: `SECTIONS_V3` in the parity block, `listed_sections(v3)` the one owner of what a listing serves, threaded as an argument through the index, tree, draft and folder tree paths; the three fronts accept a trailing `--sections v3` and nothing else; `ccd caps` says `docs-sections-v3`; the doctor's Docs words gain it |
| 1.5 | `CCD_ARGV` appends `--sections v3` for `v3` only; `docsSectionsAsk`; `DOCS_SECTION_GATED` by gate tag, asked by the project reads and the outside-folder show, prepare and range; the three flight keys and the index cache take the word; the lanes' `sectionsAsk` (D-9299) |
| 1.6 | The outside-folders Settings sentence says "the docs sections"; the item-link case: a code-host link to a ledger is refused `outside-doc-link` (`DOC_SERVER_SECTION` is `DOC_SECTION_SLUGS` alone) |
| 1.7 | A ledger and a task note open on the Docs page and in the session drawer, with breadcrumbs, and offer no Comment; a spec offers it |
| 1.8 | Three older specs' amendment lines, the W94 task note, the design's counts, this note |

## The four box pairings, and where each is proved

| Pairing | Proved by |
|---|---|
| Old server over a new fleet box | ccd's own tests: without the argument, `docs-tree`, `docs-index` and the folder tree list, count and walk exactly the six (W95-M1) |
| New server over an old fleet box | `docs-sections-v3`: no `docs-sections-v3` word, so no argument is sent, and a `programs` show, log, where and range answer `unsupported` with zero execs; an outside folder's `programs` show, prepare and range answer `unsupported`, never `bad-section` (W95-M6, M8, M9) |
| New over new | `docs-sections-v3` (the argument is sent and the routes hand the word on), ccd's tests (the seventh section is listed, counted and walked last), and the reader's `docs-programs-section` (a ledger and a task note open; W95-M2, M7, M14) |
| Old over old | Today's tests, unchanged and green |

## Mutation rows

Each row was measured red in a verification tree, then restored from a saved copy and compared byte for byte.

| Row | Red (failing cases) |
|---|---|
| W95-M1 `listed_sections` lists `programs` always | tree 10 (2 new), index 5 (1 new), folder read 2 (1 new); re-measured at build 2's base (2026-12-04): the older cases go red too, because build 1 made them pass `listed_sections(False)` |
| W95-M2 `listed_sections` never lists it | tree 3, index 1, folder read 1 |
| W95-M3 the tree front admits any `--sections` value | tree 2 |
| W95-M4 the caps echo removed | archive 1, index 1. The plan also named the parity suite: it reads the doctor's list, not the echo, and stayed green |
| W95-M5 the doctor's list drops the word | parity 1, doctor caps reader 5, doctor exposure 1 (re-measured at build 2's base, 2026-12-04) |
| W95-M6 the argv sends `--sections v3` for `base` too | pairing test 8 |
| W95-M7 the argv never sends it | pairing test 9 |
| W95-M8 `programs` gated by nothing | pairing test 7, policy 1, parity 1 |
| W95-M9 the folder read's section gate skipped | pairing test 2 |
| W95-M10 the tree key drops the word | policy 2 |
| W95-M11 the index key drops the word | policy 2 |
| W95-M12 the folder tree key drops the word | policy 2 |
| W95-M13 the index cache keyed by node alone | cache 3, routes 2 |
| W95-M14 the reader handed `base` while the key carries the word | routes 3, pairing test 2, re-measured at build 2's base (2026-12-04) with the mutation in `readTree` alone (the tree read). Build 1's figure (routes 6, pairing 3) and the review's (routes 6, pairing 4) differ, and build 2's review 4904 explained it, measured at the base `3cdbe0cf6d`: the count depends on which call sites hand the reader `base`. Tree only: routes 3, pairing 2. Tree and index: 6 and 3 (build 1's). Tree, index and folder tree: 6 and 4 (build 1's review). Index alone: 5 and 2. Folder tree alone: 0 and 1. All three recorded figures are true, each of its own mutant |
| W95-M15 the destination read stops asking the predicate | destination 3 (the send stays green) |
| W95-M16 the send stops asking | send 1 (the destination stays green) |
| W95-M17 `commentOffer` ignores the flag | comment words 1, reader page 4 |
| W95-M18 the mount passes `true` | reader page 4 |
| W95-M19 `programs` takes comments in the table | shared 1, destination 3, send 1, reader page 4 |
| W95-M20 a second non-comment mention of the folder in shipped source | program-ledger guard 1 |
| W95-M21 `programs` takes comments in the table (fix round 1) | comment envelope 1 (the coordinator page's table must equal the sections that take comments) |

## Test files: 34, against the plan's 27

- `docs-source-w5b` needed no edit (planned edited).
- The item-link case lives in the new `docs-sections-v3`, not `ledgers-coordinator-routes`, which another run held when
  the case was written (the coordinator approved the case; its file moved for the claim).
- Fix round 1 added three: `docs-url`, `review-shared` and `doc-comments-envelope` (above).
- Six joined at the first push: `docs-grammar` (the section pattern's pinned text), `docs-headers` (the index cache's key), `whitelist-subset`
  (the builders' argument, and a case that the `--sections v3` argv is allowed), `ccd-can-sites` and `ran-arm-sites` (the
  reader's argument), and `single-definition/roster-bash` (the allowlist line above).
- Two ccd suites changed for the helper's new argument: direct unit calls of the listing helpers now pass
  `listed_sections(False)`. In `ccd-docs-index`, two cases that used `--section programs` as their example of an unknown
  section now use `notes`, since `programs` is a section.

## Fix round 1: what the whole run found

The first whole run on the first push (Actions run 47226239065) failed two server parts on four cases, all from this
build, none from load; the design's search and my own list had missed them.

- `docs-url`: two cases used `programs` as their example of an unknown section. Now `notes`.
- `rings/wire-totality`: the new `DocsSectionsAsk` union had no runtime list. `shared/docs.ts` gains
  `DOCS_SECTIONS_ASK_MAP` and the derived `DOCS_SECTIONS_ASKS`, in the house idiom. No reader takes the word from the
  wire: the server derives it from the measured capability words, so no guard call is needed today.
- `doc-comments-envelope`: the coordinator skill's comment page lists the sections a commented document can be in, and
  the case held that table equal to all of `DOC_SECTIONS`. A ledger takes no comment, so the page stays byte for byte
  and the case now derives the expected table from `docSectionTakesComments` (row W95-M21).
- `review-shared`: the case used `programs` as a section that is no review source. Now `notes`, and a new case states
  that a `programs` source passes the share grammar (the ruling above).

**The sweep the coordinator asked for, before the second push.** I searched the server, app, browser and agent tests for
`programs` used as a Docs section and for hand-kept lists or counts of the six sections, and read every hit.

- `programs` as a section: no other hit. Every other mention is the coordination `programs` table or a ledger's path.
- Hand-kept six: the lists in `ccd-docs-tree`, `ccd-docs-index` and `ccd-docs-folder-read` pin the default listing,
  which stays six without `--sections v3` (correct); the redactor fixture in `ccd-docs-helper-redactor` is a six-section
  answer line, still a valid shape; `single-definition/docs-l0` holds a six-word string as a control sample; pwa
  `docs-folders` has "the six sections" in one case title only, left as the design said. No count of six tied to sections.
- Every file in `server/test/rings` and `server/test/single-definition` was run alone, and so was each file the round
  touched; the results are in the round's mail.

## Corrections to the W94 task note

The W94 note, `w94-programme-documents-design.md`, was carried from the coordinator's saved copy. Four sentences that
build 1 made false are corrected in place, each marked "corrected in build 1":

1. Fix round 3's bullet, "(18 source files, about 30 tests)": now 17 source files and 34 test files in wave 1.
2. "Source, 18 files": now 17, without `DocsHead.tsx` (D-9300), and `ports.ts` is no longer "comments only" (its reader
   signatures take the sections word).
3. "Tests, wave 1": now the measured list of 31.
4. Option A's count, "18 source files and about 30 test files across waves 1 and 2": now 17 source files and 34
   test files (31 suites and three helpers) in wave 1, beside wave 2's files.

## Findings

- **The session drawer mounts the same component.** `DocsDrawer` renders `DocsScreen` with `surface="drawer"`, so the
  same head and the same `DocCommentsMount`; the reader test opens a ledger and a spec in the drawer (no Comment; Comment).
- **Page details on a ledger page names no Comment.** Measured in the reader test's page: no sentence there mentions
  Comment, so nothing to record against wave 91's Page details.
- **A folder under `programs` reads its file names as titles,** for example a file `programme-a.md` shows as
  "programme a": today's behaviour for every section, unchanged.
- **Shellcheck:** one new finding in the tree front's tail check (an array slice inside `[[ ]]`), fixed by `${*: …}`;
  both changed ccd files have no finding the base lacks.
- **Load reds, not code:** a few ccd folder-read cases, two doctor exposure FIFO cases, one growth-check case and five
  single-definition cases timed out under a box load of 10 to 28 and pass alone.

## Slips

- Two implementer subagents changed a test file other than through the edit tools: one rewrote its new reader test once
  with a script, one changed one line of `ccd-can-sites` with a stream edit. Both contents are the intended edits and
  were re-read; reported to the coordinator.
