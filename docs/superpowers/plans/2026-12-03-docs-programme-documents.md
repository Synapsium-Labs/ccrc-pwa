# A programme's documents, browsable in the Docs reader: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A programme's ledger and task notes open in the Docs reader, on the page and in the session's drawer, and an
overview card's See all opens one programme's documents. Build 1 makes the programmes folder a seventh Docs section;
builds 2 to 4 add the read, the list and the card's helper.

**Architecture:** Four builds of the native Docs reader programme, in order:
- **Build 1 (wave 95), the seventh section.** `programs` joins `DOC_SECTIONS` behind the capability word
  `docs-sections-v3`. ccd lists it only to a caller that sends `--sections v3`, and the server sends that only behind the
  word, so the two boxes may move in either order. One L0 table of section words feeds every label and order. Ledgers
  take no section comments, by one L0 predicate with three askers.
- **Build 2, the read.** `GET /api/docs/:project/programme?slug=`, the ledger scanner and the set decision.
- **Build 3, the list.** `programmePageOf`, `ProgrammeListView`, the drawer's focus record.
- **Build 4, the hand-over.** `programmeKeyDocs` and the desktop polish coordinator's note.

**Tech Stack:** TypeScript; Fastify; ccd (bash, with the Docs helper in Python); React 19; vitest.

**Spec:** `docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md` (merged at `db18fc38a5`). Read it first.
For build 1: "In short", §3 whole, §5.5's rings table, §8, and §9's wave 1 row with "No box order is needed". Where the
spec and the code on `main` disagree, the code wins and the coordinator hears of it.

## Global Constraints

- **Rings.** `shared/*.ts` imports nothing. The section row, the table of section words and `docSectionTakesComments`
  live in `shared/docs.ts`, and every label and order the reader draws derives from that one table: no second list of
  sections anywhere (the single-definition guards hold this). Decide in L1, act in L4.
- **ccd** is bash with the Docs helper in Python. Its `SECTIONS` line stays the parity copy `docs-parity.test.ts`
  reads. ccd keeps one owner per fact: which sections a listing serves is decided in one helper function.
- **The wire rule (ruling 1).** ccd lists `programs` only to a caller that sends `--sections v3` on `docs-tree`,
  `docs-index` and `docs-folder-read --op tree`. The server sends it only behind `docs-sections-v3`. No fallback retries
  without the argument. Nothing is added to the agent's command list, and `FLEET_PROTO` does not move.
- **Four box pairings (ruling 2),** each a test, old over old included. A `programs` file in an outside folder answers
  `unsupported` for show, prepare and range on a box without the word, never a bad-section word.
- **One predicate, three askers (ruling 3).** `docSectionTakesComments` is asked by the destination read, the send and
  the Comment offer's decider, with a mutation row that goes red when any one stops asking.
- **Red first.** Every new guard ships with a test measured red when the guard is removed (the mutation rows below).
- **Fixture homes only.** No ccd run against the live home. Tests and type checks run through `ccrc test -- …`.
- **File text goes through the Edit and Write tools only**, for the worker and every implementer.
- **The repository is public.** Fixtures use `project-a`, `programme-a`, `lane-a`.

## Review Focus

- The served-sections decision in ccd: one function, read by the three listings, and nothing else narrows `SECTIONS`.
- The sections word: decided once per request, and the same value keys the flight (or the index cache) and builds the
  argv, so a six-section answer is never served as the seven-section one.
- The gate: a `programs` path named to ccd only behind `docs-sections-v3`, for the project reads and the outside-folder
  file reads alike.
- The three askers of `docSectionTakesComments`.

## Builds and file ownership

| Build | Tasks | Claims (create or modify) | Depends on |
|---|---|---|---|
| 1 (wave 95) | 1.1 to 1.8 | Source: `shared/docs.ts`, `shared/refusal.ts`, `shared/ledgers.ts`, `ccd/ccd`, `ccd/ccrc-doctor-checks`, `server/src/ccdargv.ts`, `server/src/docs/policy.ts`, `server/src/docs/ccdsource.ts`, `server/src/docs/cache.ts`, `server/src/docs/routes.ts`, `server/src/docs/ports.ts`, `server/src/coord/docCommentsPolicy.ts`, `pwa/src/docs/docsTree.ts`, `pwa/src/docs/comments/commentWords.ts`, `pwa/src/docs/comments/DocComments.tsx`, `pwa/src/fleet/settingsText.ts`, `pwa/src/docs/FolderPages.tsx` (and `pwa/src/docs/DocsHead.tsx` only if the coordinator rules against Task 1.3's route). Tests: the 27 files of "Build 1's test files" below. Docs: this plan, three older specs (one line each), the design (two sentences), two notes under `docs/superpowers/programs/native-docs-reader/` | the go |
| 2 | 2.1 to 2.8 | Named under Build 2 | build 1 merged |
| 3 | 3.1 to 3.5 | Named under Build 3 | build 2 merged |
| 4 | 4.1, 4.2 | Named under Build 4 | build 3 merged |

### Held paths at plan time (claims read 2026-12-03)

| Path | Held by |
|---|---|
| `shared/refusal.ts` | another programme's wave |
| `shared/ledgers.ts` | another programme's wave |
| `ccd/ccd` | another programme's wave |
| `ccd/ccrc-doctor-checks` | another programme's wave |
| `server/src/docs/routes.ts`, `server/src/docs/policy.ts`, `server/test/secret-mask.test.ts` | one other programme's wave |
| `pwa/src/fleet/settingsText.ts` | another programme's wave |
| `pwa/src/docs/DocsHead.tsx` | this programme's wave 93; Task 1.3 proposes not to edit it |

For each held path: build what is free first, then send the holder alone the exact unified diff against a named `main`
and wait for its yes. A silent holder after one reminder is the coordinator's to rule on.

## Deviation numbers

The coordinator issued four numbers for build 1. Each one used is defined once, in "Deviations found" below, in the
commit that needs it; a number not used is never written in tracked text. The uses the go ruled:

| Task | What it records |
|---|---|
| 1.5 | How the sections word reaches the routes and the readers (the spec names the keys and the argv, not the path between them) |
| 1.3 | The Comment mount asks the predicate of the opened file's own pin, so `DocsHead.tsx` is not edited |

---

## Build 1: the seventh section (wave 95)

### Task 1.1: The L0 table, the row and the predicate

**Files:** `shared/docs.ts`; `server/test/docs-shared.test.ts`.

**Interfaces produced:**
- `DOC_SECTIONS` gains `programs: 'docs/superpowers/programs'`, last, so the other six keep their order.
- `DocSectionWords = { label: string; one: string; order: 'newest-first' | 'alphabetical'; listGroup: string;
  groupRank: number; takesComments: boolean }`.
- `DOC_SECTION_WORDS: Readonly<Record<DocSectionSlug, DocSectionWords>>`, the table of spec §3.2 exactly: the first
  three columns of the six existing rows are `docsTree.ts`'s words and order today (`specs`/`spec`/newest-first,
  `plans`/`plan`/newest-first, `design`/`design`, `conventions`/`convention`, `vision`/`vision`, `promise`/`promise`,
  the last four alphabetical); `programs` is `programmes`/`programme`/alphabetical/`Notes`/3/no. The list-group words
  and ranks: Specs 1, Plans 2, Notes 3, Design 4, Conventions 5, Vision 6, Promise 7.
- `docSectionTakesComments(section: DocSectionSlug): boolean`, which reads `DOC_SECTION_WORDS[section].takesComments`.
- `DocsSectionsAsk = 'base' | 'v3'`: the sections word a listing is read with (`base`, today's six; `v3`, the seven).
  It is the value Task 1.5 keys flights by and builds argv from.
- The three comments that say six: on `DOC_SECTIONS`, on `DocsTreeOk.sections` ("all six from a ccd that lists the
  sections token, the first four from an older one") and on the index row's `sections`; each now says what a ccd serves
  for the sections word it was asked with, without a count.

- [ ] **Step 1: Failing cases** in `docs-shared.test.ts`:
  - `DOC_SECTION_SLUGS` equals the seven, `programs` last; `isDocsSection('programs')` is true;
    `docRepoPath('programs', 'a.md')` is `docs/superpowers/programs/a.md`.
  - `DOC_SECTION_WORDS`' keys equal `DOC_SECTION_SLUGS`; the six existing rows' label, one and order equal today's
    literal values (written in the test, so a drift of the table is red); the ranks are 1 to 7 with no repeat.
  - `docSectionTakesComments` is false for `programs` and true for the other six.
- [ ] **Step 2:** Add the row, the table, the predicate and the type; fix the three comments. Run: PASS.
- [ ] **Step 3:** Run `server/test/docs-grammar.test.ts` (it derives from the slugs; expected green unedited) and the
  single-definition suite's Docs files (`docs-l0`). Expected: PASS.
- [ ] **Step 4: Commit** `feat(docs): the programmes section row and the table of section words (W95 1.1)`.

### Task 1.2: The reader's words derive from the table

**Files:** `pwa/src/docs/docsTree.ts`; `pwa/test/docs-tree.test.ts`, `pwa/test/docs-sections.test.tsx`,
`pwa/test/docs-screen.test.tsx`; the comment in `pwa/src/docs/FolderPages.tsx` (two lines that say "the six sections").

**Interfaces:** `SECTION_LABEL`, `SECTION_ORDER` and `SECTION_LABEL_ONE` keep their names and types and are built from
`DOC_SECTION_WORDS` (`Object.fromEntries` over `DOC_SECTION_SLUGS`), so no literal per-section word stays in
`docsTree.ts`. Its comment on six (line 93) loses the count.

- [ ] **Step 1: Failing cases:**
  - `docs-tree.test.ts`: each table's keys equal `DOC_SECTION_SLUGS` (already there); `SECTION_LABEL.programs` is
    `programmes`, `SECTION_LABEL_ONE`, through `sectionCountsText`, gives `1 programme` and `2 programmes`; the six
    existing labels unchanged.
  - `docs-sections.test.tsx`: "counts six" becomes a seven-section row (`programs: 2` counts `2 programmes`, last), and
    a six-key row from a `base` fleet still counts its six; `DOC_SECTION_SLUGS` has length 7.
  - `docs-screen.test.tsx`: the project page draws one row per section the tree answer carries, in `DOC_SECTIONS`
    order: seven rows from a seven-section answer, six from a six-section one.
- [ ] **Step 2:** Derive the three tables. Run the three files: PASS.
- [ ] **Step 3: Commit** `refactor(docs): the reader's section words come from the L0 table (W95 1.2)`.

### Task 1.3: No section comments on a ledger

**Files:** `shared/refusal.ts` (held); `server/src/coord/docCommentsPolicy.ts`; `pwa/src/docs/comments/commentWords.ts`;
`pwa/src/docs/comments/DocComments.tsx`; `server/test/doc-comments-destination.test.ts`,
`server/test/doc-comments-send.test.ts`, `pwa/test/docs-comments-words.test.ts`.

**Interfaces produced:**
- `DOC_COMMENT_REFUSALS` gains `'section-no-comments': 400`.
- `parseDestinationQuery` and `parseSendBody` answer `{ ok: false, why: 'section-no-comments' }` for a well-formed
  request whose section (the query's; the parsed pin's) fails `docSectionTakesComments`. The check sits after every
  `bad-request` check and before the `.md` check, so a malformed request stays `bad-request` and a ledger is refused for
  its section whatever its extension. The `why` unions widen to `'not-markdown' | 'section-no-comments'`.
- `CommentOfferInput` gains `readonly sectionTakesComments: boolean`; `commentOffer` offers nothing when it is false.
- `SENTENCES['section-no-comments']`: "Programme ledgers and task notes do not take comments."
- **The mount, measured on `main`:** `DocCommentsMount` already holds the opened file's pin (`file.pin`, a `DocPin`
  whose arms both carry `section`), and it is the only caller of `commentOffer`. So it passes
  `sectionTakesComments: docSectionTakesComments(file.pin.section)` and `DocsHead.tsx` is not edited: the section the
  offer asks about is the opened file's own, and the head (held by wave 93) needs no prop. The spec's §3.3 row has
  `DocsHead` pass the answer at both mounts; this route asks the same predicate of the same fact one step later, and
  `commentOffer` stays the one decider. If the coordinator rules for the spec's route, `DocsHead.tsx` passes
  `docSectionTakesComments(page.section)` at both mounts (lines 1513 and 1793 on `main`) and the mount hands it on.

- [ ] **Step 1: Failing cases:**
  - destination: `section=programs&path=programme-a.md` answers 400 `section-no-comments`; `programs` with a path not
    ending `.md` answers `section-no-comments` too; `specs` with the same paths answers as today (control).
  - send: a well-formed body whose pin is in `programs` answers 400 `section-no-comments`; a malformed body in
    `programs` stays `bad-request`.
  - `commentOffer({ …offered input, sectionTakesComments: false })` is not offered; with `true` it is (control).
  - the sentence table has a row for `section-no-comments` (the existing row-per-word case picks it up).
  - the mount: a page in `programs` whose file opened as Markdown under the reader shows no Comment action; the same
    file in `specs` shows it (Task 1.7's jsdom file carries this case).
- [ ] **Step 2:** Build it. Run the three files: PASS.
- [ ] **Step 3: Commit** `feat(docs): ledgers and task notes take no section comments (W95 1.3)`.

### Task 1.4: ccd lists the seventh section only when asked

**Files:** `ccd/ccd` (held): the helper's `SECTIONS` line; the three fronts (`cmd_docs_index`, `cmd_docs_tree`,
`cmd_docs_folder_read`); the helper's argument readers (`read_args`'s `docs-index` and `docs-tree` arms,
`folder_read_args`' tree arm); the three listing walks; the `ccd caps` echo; two comments of the outside-folder read
that say six. `ccd/ccrc-doctor-checks` (held): `CCRC_DOCTOR_DOCS_CAPS`. Tests: `server/test/ccd-docs-tree.test.ts`,
`ccd-docs-index.test.ts`, `ccd-docs-folder-read.test.ts`, `docsIndexFixtures.ts`, `ccdCapTokens.ts`,
`ccd-archive.test.ts`, `docs-parity.test.ts`, `ccrc-doctor-caps-reader.test.ts`, `ccrc-doctor-exposure.test.ts`.

**Interfaces produced:**
- `SECTIONS` gains `'programs':'docs/superpowers/programs'`, last, in the one line the parity test reads.
- `SECTIONS_V3 = ('programs',)`, beside it: the sections a listing serves only when asked with `--sections v3`.
- `listed_sections(v3)`: the one owner of what a listing serves, `SECTIONS` less `SECTIONS_V3` unless `v3`, in
  `SECTIONS` order. `verb_tree`, `verb_index` and the folder tree walk read their sections only through it, and
  `LS_SECTION_BYTES`/`TREE_SECTION_ORDER` stay derived from `SECTIONS` (a superset, harmless for order and matching).
- Arguments, each an exact shape in bash and asserted again in the helper:
  - `docs-tree --project P [--ref R] [--sections v3]` (2, 4, 4 or 6 tokens; `--sections` always last, value exactly
    `v3`);
  - `docs-index --all [--sections v3]`;
  - `docs-folder-read --label L --op tree [--sections v3]`.
  Any other value or position is the front's `die` (usage, rc 1), as today's malformed argv is.
- `TreeArgs`, `IndexArgs` and the folder tree's `FolderReadArgs` carry `v3: bool`.
- `ccd caps` echoes `docs-sections-v3`, beside `docs-sections-v2`, with its comment.
- The reads that name a section (show, log, where, range, and the folder show, prepare and range) accept `programs`
  through `valid_section`, which derives from `SECTIONS`. The server names it only behind the word.
- `CCRC_DOCTOR_DOCS_CAPS` gains `docs-sections-v3`.

- [ ] **Step 1: Failing cases** (fixture repositories from `ccdDocsHelpers.ts`, fixture `HOME` only):
  - **Old server over new fleet box:** a repository with `docs/superpowers/programs/programme-a.md` and
    `programs/programme-a/note.md` committed. `docs-tree --project` with no `--sections`: `sections` is exactly the six,
    no entry has section `programs`, and every entry's section is one of the six slugs an old server admits
    (`isDocsSection` before this build, written out in the test). `docs-index --all`: each row's `sections` has the six
    keys only and `newest` no `programs`. `docs-folder-read --op tree` on a folder holding the same: the same six.
  - **New over new (the ccd half):** the same three with `--sections v3`: `programs` is listed, last, with its ledger
    and task note entries; the index counts it; the folder tree walks it.
  - Each front refuses `--sections v2`, `--sections`, `--sections v3 --sections v3`, and `--sections v3` before
    `--ref`, with rc 1 and empty stdout.
  - `ccd caps` lists `docs-sections-v3`.
  - The parity test: ccd's `SECTIONS` equals `DOC_SECTIONS` as ordered pairs (existing); a new case: ccd's
    `SECTIONS_V3` equals the slugs whose `DOCS_SECTION_GATED` word is `sections-v3` (Task 1.5), so the two gates are one
    fact; doctor's list equals the server's constants (existing, now with the new constant).
- [ ] **Step 2:** Build it. Run the nine files, then `shellcheck` on `ccd/ccd` and `ccd/ccrc-doctor-checks` alone (never
  the whole ratchet). Expected: PASS.
- [ ] **Step 3: Commit** `feat(ccd): the programmes section, listed only with --sections v3 (W95 1.4)`.

### Task 1.5: The server asks for the seventh section only behind the word

**Files:** `server/src/ccdargv.ts`; `server/src/docs/policy.ts` (held); `server/src/docs/ccdsource.ts`;
`server/src/docs/cache.ts`; `server/src/docs/ports.ts`; `server/src/docs/routes.ts` (held). Tests:
`server/test/capsupported.test.ts`, `docs-source-w5b.test.ts`, `docs-source.test.ts`, `docs-policy.test.ts`,
`docs-cache.test.ts`, `docs-routes.test.ts`, `consolidationCensus.ts`, `secret-mask.test.ts` (held; the reason text of
the folder tree's exempt row loses "six"), and new `server/test/docs-sections-v3.test.ts`.

**Interfaces produced:**
- `DOCS_SECTIONS_V3_CAP = 'docs-sections-v3'` in `ccdargv.ts`, beside `DOCS_SECTIONS_CAP`, spelled once in `server/src`.
- Builders: `docsIndex(sections: DocsSectionsAsk)`, `docsTree(project, ref, sections)`, and the folder read's tree arm
  `{ op: 'tree'; sections: DocsSectionsAsk }`. Each appends `--sections v3` for `v3` and nothing for `base`.
- `DOCS_SECTION_GATED: Readonly<Record<DocSectionSlug, 'sections-v2' | 'sections-v3' | null>>`: `null` for the first
  four, `sections-v2` for `vision` and `promise`, `sections-v3` for `programs`. `policy.ts` still spells no capability
  word; `ccdsource.ts` maps each tag to its constant in one table.
- `ccdsource.ts`:
  - `docsSectionsServed(state, section)`: true when the section's tag is `null` or its constant is in the measured
    list (`capSupported`, refusing on no evidence). Module-level, as today, so `verb-gate.test.ts` reads no gate inside
    `readDocs`.
  - `docsSectionsAsk(state): DocsSectionsAsk`: `v3` when `capSupported(state, DOCS_SECTIONS_V3_CAP)`, else `base`.
    Module-level, exported for the composition.
  - `readFolder` asks `docsSectionsServed` of the section of a show, prepare or range read before any exec, and answers
    `unsupported` when it fails, as `readDocs` does.
  - The listing reads build their argv from the `DocsSectionsAsk` they are handed.
- **How the word reaches the reads (not stated by the spec; measured).** The routes build the flight keys and the index
  cache key but hold no capability list; only the adapter's source does. So `composeDocs` gives each node's lanes
  `sectionsAsk: () => docsSectionsAsk(source.fleetState)`, read once per request by `readTree`, `joinIndex` and the
  folder tree route. The same value keys the flight (or the cache) and is passed to the reader:
  `DocsReader.index(at, sections)`, `DocsReader.tree(src, ref, sections)`, `DocsFolderReader.tree(src, sections)`
  (`ports.ts`). So a key and the argv it stands for cannot disagree, and the gate stays one read of the caps. The port
  comment that says "six sections" loses the count.
- Keys: `docsTreeFlightKey(node, project, ref, gen, sections)`, `docsIndexFlightKey(node, gen, sections)`,
  `docsFolderTreeFlightKey(node, label, gen, sections)`; the index cache's `get(node, sections, now)` and
  `set(node, sections, index, now)`.
- No fallback: an older ccd that refuses `--sections v3` as a usage error answers the failure word it answers today.

- [ ] **Step 1: Failing cases,** in new `docs-sections-v3.test.ts` unless named:
  - **New server over old fleet box:** caps with `docs-v1`, `docs-sections-v2` and no `docs-sections-v3`: the tree,
    index and folder tree argv carry no `--sections` (read from the recording `runCcd`); a `programs` show (committed
    and draft), log, where and range answer `unsupported` with zero execs; with outside folders (`docs-folders-v1`), a
    `programs` folder show, prepare and range answer `unsupported` with zero execs, never `bad-section`.
  - **New over new (the server half):** caps with `docs-sections-v3`: the three listing argv end `--sections v3`; a
    `programs` show is built and run.
  - **Old over old:** the existing cases of `docs-source-w5b.test.ts` run unchanged (a `vision` path on a box without
    `docs-sections-v2` stays `unsupported`), and its six-section fixtures need no edit beyond the reader signature.
  - `capsupported.test.ts`: `DOCS_SECTIONS_V3_CAP` gets the pin `DOCS_SECTIONS_CAP` has (one spelling, refuses on no
    evidence, true only with the token).
  - `docs-policy.test.ts`: each of the three keys differs for `base` and `v3` with every other field equal, and keeps
    its other fields; `DOCS_SECTION_GATED` is exactly the table above.
  - `docs-cache.test.ts`: an index cached under `base` is not a hit for `v3` (and the reverse); the tree key called with
    five arguments.
  - `docs-routes.test.ts`: with caps carrying the word, the route hands the reader `v3`; without it, `base`; and two
    requests across a caps change join two flights.
  - `consolidationCensus.ts`: the three pinned call texts in `ccdsource.ts` follow the new arguments.
- [ ] **Step 2:** Build it. Run the files above, `docs-folder-routes.test.ts`, `docs-read-index.test.ts`,
  `ccd-can-sites.test.ts`, `verb-gate.test.ts` and `whitelist-subset.test.ts` (expected green: the added tokens follow
  the granted prefixes), then the server's type check. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the server asks for the programmes section behind docs-sections-v3 (W95 1.5)`.

### Task 1.6: The outside-folders sentence and the item-link case

**Files:** `pwa/src/fleet/settingsText.ts` (held); `shared/ledgers.ts` (held);
`server/test/ledgers-coordinator-routes.test.ts`.

- `settingsText.ts`: "Folders outside your projects that Docs may read: only the six docs sections of each, read-only."
  becomes "… only the docs sections of each, read-only." (the spec's words).
- `shared/ledgers.ts`: `DOC_SERVER_SECTION` drops the hand-added `'vision', 'promise'` (already in
  `DOC_SECTION_SLUGS`) and its comment ("the Docs reader's four, and two more").
- [ ] **Step 1: Failing case:** an item whose text carries a code-host link to a ledger
  (`…/blob/main/docs/superpowers/programs/programme-a.md`) is refused `outside-doc-link`, beside the spec link case. Red
  before Task 1.1's row; green after (the accepted effect, spec §3.2 "Item links").
- [ ] **Step 2:** The two edits. Run the file and the settings text census (`ccrc-settings-census.test.ts`). PASS.
- [ ] **Step 3: Commit** `docs(settings): outside folders show every docs section; an item may not link a ledger (W95 1.6)`.

### Task 1.7: A ledger and a task note open on the Docs page

**Files:** new `pwa/test/docs-programs-section.test.tsx`.

- [ ] **Step 1: Cases** (jsdom, the screen fixtures `docs-screen.test.tsx` uses, placeholders only):
  - a seven-section tree answer lists the "programmes" row on the project page; its directory page lists
    `programme-a.md` and the folder `programme-a/`;
  - `/docs/project-a/programs/programme-a.md` opens the ledger, with the breadcrumbs Docs, `project-a`, `programmes`,
    `programme-a.md`; `/docs/project-a/programs/programme-a/note.md` opens the task note;
  - the ledger page offers no Comment action; a `specs` page with the same file shape does (Task 1.3's mount case).
- [ ] **Step 2:** Run it: PASS. **Commit** `test(docs): a ledger and a task note open on the Docs page (W95 1.7)`.

### Task 1.8: The carries and the notes

**Files:** the three older specs; the design; `docs/superpowers/programs/native-docs-reader/w94-programme-documents-design.md`
(new); `docs/superpowers/programs/native-docs-reader/w95-programme-docs-b1.md` (new); this plan.

- [ ] **Step 1:** One dated amendment line in each of `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`
  (non-goals), `2026-11-18-native-docs-parity-design.md` (the outside-folder wall) and
  `2026-12-02-docs-absent-path-branch-fallback-design.md` (the `docs-where` sentence), re-made by Edit from the
  coordinator's saved patch, line by line.
- [ ] **Step 2:** The design task note, written from the coordinator's saved copy, correcting only a sentence that is now
  false (each correction named in the W95 note).
- [ ] **Step 3:** The design's two sentences ("In short" and option A's row): "about 30 test files in wave 1" becomes the
  count build 1 actually changed (planned: 27; the final number measured at the build's tip).
- [ ] **Step 4:** The W95 note: what landed, the four pairings and where each is proved, the mutation results, and what
  the ledger should learn.
- [ ] **Step 5: Commit** `docs(docs): build 1's carries, the design note and the W95 note (W95 1.8)`.

### Build 1's test files (27, planned)

- Server, edited (20): `docs-shared`, `docs-parity`, `ccdCapTokens.ts`, `ccd-archive`, `capsupported`, `ccd-docs-tree`,
  `ccd-docs-folder-read`, `ccd-docs-index`, `docsIndexFixtures.ts`, `docs-source-w5b`, `docs-source`,
  `ccrc-doctor-caps-reader`, `ccrc-doctor-exposure`, `secret-mask`, `docs-policy`, `docs-cache`, `docs-routes`,
  `consolidationCensus.ts`, `doc-comments-destination`, `doc-comments-send`.
- Server, edited for the item link (1): `ledgers-coordinator-routes`.
- Server, new (1): `docs-sections-v3`.
- Reader, edited (4): `docs-tree`, `docs-screen`, `docs-sections`, `docs-comments-words`.
- Reader, new (1): `docs-programs-section`.
- Read and expected to stay green unedited: `docs-grammar`, `ccd-docs-where`, `docs-folders`, `single-definition/docs-l0`,
  `whitelist-subset`, `verb-gate`, `ccd-can-sites`, `docs-folder-routes`, `docs-read-index`. Any that goes red joins the
  list, and the note says why.
- **Measured at the build's tip: 34 files, 31 suites and three helpers** (31 at the first push; fix round 1 added three
  the whole run found: `docs-url` and `review-shared` used `programs` as their example of an unknown section, and
  `doc-comments-envelope` held the coordinator page's section table equal to all of `DOC_SECTIONS`). Against the plan: `docs-source-w5b` needed no
  edit; the item-link case went into the new `docs-sections-v3`, because `ledgers-coordinator-routes` was held by
  another run; and six joined, each for the new sections argument or a pinned list: `docs-grammar` (the section
  pattern), `docs-headers` (the index cache's key), `whitelist-subset` (the builders' argument, and a case that the
  `--sections v3` argv is allowed), `ccd-can-sites` and `ran-arm-sites` (the reader's argument), and
  `single-definition/roster-bash` (the program-ledger guard's exact-line allowlist gains the `DOC_SECTIONS` row; the
  design's search missed it, reported to the coordinator). The W95 note lists them.

### Build 1's hand-over

Through `ccrc test`, two workers, one file at a time: every changed or new test file, the type checks of `shared`,
`server` and `pwa`, and `shellcheck` of `ccd/ccd` and `ccd/ccrc-doctor-checks` alone. Then one fetch, the mail check,
the merge probe against `origin/HEAD`, one push, the draft pull request, and `pr-open` to the coordinator.

## Mutation rows

Each row is measured red, then restored from a saved copy, with `mutation-run.py` where it applies. The failing count is
recorded in the W95 note.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| W95-M1 | `ccd/ccd` (`listed_sections`) | `programs` listed whatever the argument | `ccd-docs-tree`, `ccd-docs-index`, `ccd-docs-folder-read` (the old-server cases) |
| W95-M2 | `ccd/ccd` (`listed_sections`) | `programs` never listed | the same three (the new-over-new cases) |
| W95-M3 | `ccd/ccd` (fronts) | `--sections` with a value other than `v3` admitted | `ccd-docs-tree` |
| W95-M4 | `ccd/ccd` | the `docs-sections-v3` echo removed | `ccd-archive`, `docs-parity` |
| W95-M5 | `ccd/ccrc-doctor-checks` | `docs-sections-v3` dropped from the doctor's list | `docs-parity` |
| W95-M6 | `ccdargv.ts` | `--sections v3` appended for `base` too | `docs-sections-v3` (new over old) |
| W95-M7 | `ccdargv.ts` | `--sections v3` never appended | `docs-sections-v3` (new over new) |
| W95-M8 | `policy.ts` (`DOCS_SECTION_GATED`) | `programs` tagged `null` | `docs-sections-v3` (a `programs` show runs on an old box), `docs-policy`, `docs-parity` |
| W95-M9 | `ccdsource.ts` (`readFolder`) | the section gate skipped for show, prepare and range | `docs-sections-v3` (the folder cases) |
| W95-M10 | `policy.ts` | the sections word left out of the tree key | `docs-policy` |
| W95-M11 | `policy.ts` | the sections word left out of the index key | `docs-policy` |
| W95-M12 | `policy.ts` | the sections word left out of the folder tree key | `docs-policy` |
| W95-M13 | `cache.ts` | the index cache keyed by node alone | `docs-cache` |
| W95-M14 | `routes.ts` | the reader handed `base` while the key carries the asked word | `docs-routes` |
| W95-M15 | `docCommentsPolicy.ts` | the destination read stops asking `docSectionTakesComments` | `doc-comments-destination` |
| W95-M16 | `docCommentsPolicy.ts` | the send stops asking | `doc-comments-send` |
| W95-M17 | `commentWords.ts` (`commentOffer`) | `sectionTakesComments` ignored | `docs-comments-words` |
| W95-M18 | `DocComments.tsx` (the mount) | `sectionTakesComments: true` passed in place of the predicate's answer | `docs-programs-section` |
| W95-M19 | `shared/docs.ts` | `programs` takes comments in the table | `docs-shared`, and through the three askers M15 to M18's files |
| W95-M20 | any shipped source (measured in `server/src/docs/ccdsource.ts`) | a second non-comment line naming the programmes folder, split across two lines as a ledger parser would write it | `single-definition/roster-bash` (the program-ledger guard: its one new allowlist entry is the exact `DOC_SECTIONS` row, and nothing else passes) |

| W95-M21 | `shared/docs.ts` | `programs` takes comments in the table (fix round 1) | `doc-comments-envelope` (the coordinator page's section table must equal exactly the sections `docSectionTakesComments` admits) |

Rows M15 to M18 are ruling 3's: each goes red when one asker stops asking. Row M20 is the coordinator's ruling on the
guard (2026-12-03): the allowlist gained one exact line and the guard lost nothing.

---

## Build 2: the read

Interfaces this build **consumes** from build 1: `DOC_SECTIONS.programs`, `DOC_SECTION_WORDS` (its `listGroup`,
`groupRank` and `order`), `docSectionTakesComments`, `DOCS_SECTIONS_V3_CAP` through `capSupported`, `DocsSectionsAsk`
and the lanes' `sectionsAsk`, the listing reads' `sections` argument, `entryView`, `resolveDocRef`, the where read
(wave 88).

Interfaces this build **produces** (spec §5): the L0 answer types, caps and six failure words; `docsLookupPlace` (with the
where route's parser calling it); `docTitle` moved to `shared/docs.ts` and `isListedDocument`; `PROGRAMME_TEMPLATE_SLUG`
in `shared/ledgers.ts`; `server/src/docs/ledgerScan.ts` (`ledgerScan`); `server/src/docs/programmeSet.ts`
(`programmeDocSet`, `ledgerReference`); `DocsProgrammeFacts` in `ports.ts` with its `unavailable` default in
`shared/docs.ts`; the facts read in `ledgersStore.ts` and its `CoordStore` method; its wiring in `server.ts`; the route
`GET /api/docs/:project/programme`; `docsApi.programme`; `pwa/src/docs/programmeList.ts` with §4.3's arm sentences and
`no-programme-route`; the rows of `DOCS_FAILURE_HTTP`, `DOCS_FAILURE_RETRY` and `DOCS_FAILURE_SENTENCE`; both copies of
`DOCS_RING_ROLES`; the census, auth-gate and mask rows.

Tasks (the build's worker writes each in full): 2.1 the L0 vocabulary; 2.2 the path gate and `docTitle`'s move; 2.3 the
scanner and its step bound; 2.4 the set decision; 2.5 the facts port, read and wiring; 2.6 the route, flight and cache;
2.7 the failure words' rows; 2.8 the census, ring and mask rows.

**Carried items (named, not built here):**
- **The program-ledger guard's rule is narrowed on purpose (the coordinator's ruling, 2026-12-03, on build 1's report).**
  The coordination design says a ledger is "for humans and parsed by nothing", and `single-definition/roster-bash`
  guards it by text. This build's scanner reads a ledger's links to list a programme's documents: a parse the text scan
  cannot see, because the scanner reaches the file through the section table. The narrowed rule: a ledger is never read
  for coordination state; the Docs reader may show it and may read its links to build a reading list for a person. This
  build owes, in its own pull request: (a) the guard's comment rewritten to the narrowed rule, its title kept honest;
  (b) a new guard that goes red when any file of the coordination context imports the scanner, the set decision or their
  output, with its mutation row; (c) one dated line in the design's rings section stating the narrowed rule and naming
  both guards; (d) a short paragraph in its pull request text saying which rule, what changed beside it, and why.
  The reason, in one line: the list decides nothing, and a wrong ledger misleads the list no more than it misleads a reader.
- `programmeDocSet`'s input gives `defaultListing` a failed arm, `'unmeasured'`, as `pin` has; and one clause says the
  route sets `onDefault` `yes` from a `default-carries` lookup (review 4834, L1-1).
- One clause at the route: under `?ref=` with the default listing failed, the route stamps that listing's failure word
  onto the absent entries and makes no lookup (review 4839, lens 2, killed but true).
- `DOCS_FAILURE_RETRY` in `shared/docs.ts` is a third table closed over `DocsFailure`; each new word needs its row there
  too, and `programme-elsewhere`'s context field (today's `DocsFailureContext` has no `project`) is named by this build
  (review 4834, L2-6).
- The `CoordStore` method that delegates to the facts read is named beside `CoordStore#goalsFor` (review 4834, L2-9).
- An extra pinned scanner case, `` <!-- `x --> `path` ``, expecting one reference (review 4834, L2-4).
- The worker measures the number of programmes with no row through the server's own read and records it (spec §1.2).

## Build 3: the list

**Consumes:** build 2's answer, `docsApi.programme`, `programmeList.ts`; `DOC_SECTION_WORDS`' list group words; the tree
view's rows (`DocLinkRow`); `drawerSetState`; wave 88's redirect note.

**Produces:** `programmePageOf(loc, listing)` and the rows' words in `programmeList.ts`; `ProgrammeListView.tsx`, mounted
by `DocsScreen`; `drawerTitle` handed `programmePageOf`'s answer; the drawer's focus record on Previous.

Tasks: 3.1 `programmePageOf`; 3.2 the rows and marks; 3.3 the list view and its states; 3.4 the bar's name and the focus
record; 3.5 the browser run at 1280, 900 and 390 px.

**Carried items:**
- Row 6 of §4.3 checks its ref-in-view arm first, with a pin: the redirected-page sentence is for a named branch other
  than the one in view (review 4839, F2).
- Row 9's redirect writes the same note as wave 88's (`DocsScreen.tsx`, `branchFallback.ts`), so "a page reached by a
  redirect" has one marker (review 4839, lens 1, killed but noted).
- A cross-reference row in §6.3's table for the failed default listing, pointing at §6.1's sentence (review 4834, L1-5).
- §6.1's two texts for an `unmeasured` row (a failed lookup under `onDefault` `no`, a failed default listing under
  `onDefault` `unmeasured`) said in one clause (review 4834, L1-3).

## Build 4: the hand-over

**Consumes:** the answer type and `docsPageUrl`. **Produces:** `programmeKeyDocs(answer)` (spec §7) and a note for the
desktop polish coordinator with §7's interface and the line that the operator's own instruction file names six sections.

Tasks: 4.1 `programmeKeyDocs` and its cases; 4.2 the hand-over note.

**Carried item:** the helper hands the card `where`, not `onDefault`: the card asks in the default view only, where the
two carry the same information; the note says so (review 4834, L1-4).

## Later

The spec's Later list.

## Deviations found

Build 1 defines each issued number it uses, in the commit that needs it.

- **D-9299** (Task 1.5, ruled in the go, 2026-12-03). The sections word reaches the listing reads through the lanes:
  `composeDocs` gives each node's lanes `sectionsAsk: () => docsSectionsAsk(source.fleetState)`, and `readTree`,
  `joinIndex` (with `readIndex` and the projects route) and the outside-folder tree route each read it ONCE per request.
  That one value keys the flight (or the index cache) and is handed to the reader: `DocsReader.index(at, sections)`,
  `DocsReader.tree(src, ref, sections)` and `DocsFolderReader.tree(src, sections)` (`server/src/docs/ports.ts`), so a key
  and the argv it stands for cannot disagree. The read is a read of measured capability words only, through
  `capSupported`: no default, no memo and no retry. The design named the keys and the argv, not this path between them;
  its §3.3 rows for `routes.ts` and `ports.ts` say so.

- **D-9300** (Task 1.3, ruled in the go, 2026-12-03). The Comment mount asks `docSectionTakesComments` of the opened
  file's own pin, `file.pin.section`, inside `DocCommentsMount` (`pwa/src/docs/comments/DocComments.tsx`), and passes
  the answer to `commentOffer`. The design's §3.3 named `pwa/src/docs/DocsHead.tsx` as the place that hands the
  section in; it is not edited, because the pin the mount already reads carries the section, so one asker reads one
  fact where it is held. The design's §3.3 table drops its DocsHead row in the same build.
