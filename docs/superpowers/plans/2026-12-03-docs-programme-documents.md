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
| 4 | 4.0 to 4.2 | Named under Build 4 | build 3 merged |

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
(new); `docs/superpowers/programs/native-docs-reader/w95-programme-docs-build-1.md` (new); this plan.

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
| W95-M4 | `ccd/ccd` | the `docs-sections-v3` echo removed | `ccd-archive`, `ccd-docs-index` (`docs-parity` reads the doctor's list, not the echo, and stays green; corrected in build 2) |
| W95-M5 | `ccd/ccrc-doctor-checks` | `docs-sections-v3` dropped from the doctor's list | `docs-parity`, `ccrc-doctor-caps-reader`, `ccrc-doctor-exposure` (the last two added in build 2) |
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

Build 4's rows (wave 101). Each was measured red with its mutant in place, by the Edit tool (the mutation helper runs
Python modules only), and green once restored; the counts are in the W101 note.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| W101-M1 | `useProgrammeRead.ts` | the automatic re-read's timer drops its current-key check | `docs-programme-list-view` (the three cases of task 4.0) |
| W101-M2 | `useProgrammeRead.ts` | the timer skips a superseded key but keeps its `retried` mark | `docs-programme-list-view` (the skipped key keeps its one re-read) |
| W101-M3 | `shared/docs.ts` (`programmeEntryOpensAt`) | `nowhere` opens at the default address | `docs-programme-key-docs`, and the list's own `nowhere` cases |
| W101-M4 | `shared/docs.ts` (`programmeEntryOpensAt`) | any branch taken as a link, addressable or not | `docs-programme-key-docs` |
| W101-M5 | `shared/docs.ts` (`programmeEntryTitle`) | the file-name title whatever `titleFrom` says | `docs-programme-key-docs`, and the list's link-title cases |
| W101-M6 | `shared/docs.ts` (`programmeKeyDocs`) | the groups' order kept, no sort by `keyRank` | `docs-programme-key-docs` |
| W101-M7 | `shared/docs.ts` (`programmeKeyDocs`) | every entry taken, key or not | `docs-programme-key-docs` |
| W101-M8 | `shared/docs.ts` (`programmeKeyDocs`) | a failure made an empty success | `docs-programme-key-docs` |
| W101-M9 | `shared/docs.ts` (`programmeKeyDocs`) | See all written with no trailing slash | `docs-programme-key-docs` |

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

Tasks: 2.0 build 1's review carries and the ledger rule; 2.1 the L0 vocabulary; 2.2 the path gate and `docTitle`'s move;
2.3 the scanner and its step bound; 2.4 the set decision and the read's order; 2.5 the facts port, read and wiring; 2.6
the route, flight and cache; 2.7 the failure words' rows and the reader's words; 2.8 the census, ring and mask rows.
Written in full below (wave 96, run 4889), from `main` at `3cdbe0cf6d`.

### What build 2 measured that the design did not say

- `ROUTES.length` in `auth-gate.test.ts` is 395 on `main`, not 389: it moves to 396. The Docs count, 21, moves to 22, and
  `box-token-census.test.ts`'s "twenty-one session-gated doors" to twenty-two, as the design says.
- The failure table is 71 words, 53 ccd and 18 server, as the design says; it moves to 77, 53 and 24.
- `resolveDocRef` walks all seven sections since build 1, so a link into the programmes folder resolves as a `doc` in
  `programs`. The set leaves it out by name (N15), in `ledgerReference`, with a case.
- Wave 88's "first with an address" is `branchHref`'s test in `pwa/src/docs/branchFallback.ts`: a carrier name that
  parses as a bare ref. The server needs the same rule, so it moves to one L0 predicate, `docsBranchAddressable(name)`,
  which `branchHref` calls; no behaviour of wave 88 changes.
- A lookup cut short with no find has no `DocsFailure` word. The lookup's word is `DocsFailure | 'cut'`
  (`DocsProgrammeLookupWord`): `where` `unmeasured` and `programme-unmeasured`'s `why` carry it. It is a wire word, not a
  sentence; build 3 gives it words.
- The facts reach the read through `composeDocs`' options and a fourth argument of `registerDocsReadRoutes`, defaulting to
  `DOCS_PROGRAMME_FACTS_UNAVAILABLE`, so every existing caller compiles unchanged and `server.ts` changes two lines.
- The existing goals read answers the same shape for "no row" and "a row with no pin" (measured: `goals show` of a slug
  with no row answers `ok` with null fields). The no-row count (§1.2) is therefore read once through the server's own
  `GET /api/runs?closed` listing (every run names its programme), counting the ledgers whose slug no run names, and
  recorded as a number in the W96 note with that method and its one residual: a programme started with no run yet has a
  row and no run, so the count is an upper bound.

### Held paths at build 2's plan time (claims read 2026-12-04 05:40 UTC)

| Path | Held by | What build 2 needs there |
|---|---|---|
| `shared/ledgers.ts` | another programme's wave | `PROGRAMME_TEMPLATE_SLUG = 'TEMPLATE'` beside `isProgramSlug`, and its comment |
| `server/src/coord/ledgersStore.ts` | another programme's wave | `programmeDocFacts(db, slug)`, beside `goalsFor` |
| `server/src/coord/store.ts` | another programme's wave | `CoordStore#programmeDocFacts`, beside `CoordStore#goalsFor` |
| `server/src/server.ts` | another programme's wave | two lines: the facts function to `composeDocs`, and `docs.programmeFacts` to `registerDocsReadRoutes` |
| `server/test/auth-gate.test.ts`, `server/test/box-token-census.test.ts` | the same wave as `server.ts` | the counts above and `DOCS_DOORS`' row |

Every other path of this build is claimed by run 4889. For a held path: build what is free first, then send the holder
alone the exact unified diff against a named `main` and wait for its yes.

### Task 2.0: Build 1's review carries, and the ledger rule

**Files:** `server/test/single-definition/roster-bash.test.ts`; `server/test/single-definition/docs-l0.test.ts`;
`server/test/docs-headers.test.ts`; `server/test/docs-sections-v3.test.ts`; this plan; the design (§3.2, §3.3's test
table, §5.5); `docs/superpowers/programs/native-docs-reader/w95-programme-docs-build-1.md`; the new W96 note.

- **The ledger rule (the coordinator's ruling, 2026-12-03; carried item 1).**
  - (a) The guard `the program ledger is parsed by nothing` becomes `the program ledger is read for no coordination
    state`. Its header comment states the narrowed rule: a ledger is never read for coordination state; the Docs reader
    may show it and read its links to build a reading list for a person. Its count is made true (four non-comment
    mentions), and "never a value it reads back off disk" is said of the three coordination entries only.
  - F4 with it: `ALLOWED_NON_COMMENT` becomes `[file, line]` pairs, each matched only in its own file
    (`server/src/coord/db.ts` twice, `shared/api.ts`, `shared/docs.ts`), so the same line in any other file is a violation.
  - F4 also: `docs-l0`'s literal table gains a row `programmes folder`, fingerprint `` /(['"`])docs\/superpowers\/programs\1/ ``,
    holders `['shared/docs.ts']`, with its planted copy and near miss (a comment, and `ledgerPath`'s template, which is
    followed by `/`).
  - (b) A new guard beside it, `no coordination file reads the Docs reader's ledger list`: every file the ring-context map
    (`server/test/rings/ringContextMap.ts`) places in C5, in `server/src` and `pwa/src`, is read comment-stripped, and none
    may import `docs/ledgerScan`, `docs/programmeSet` or `docs/programmeList`, name `ledgerScan`, `programmeDocSet`,
    `ledgerReference`, `programmeKeyDocs` or any type whose name starts `DocsProgramme` except the facts port's input
    (`DocsProgrammeFactsAnswer`, which the coordination side answers), or call `docsApi.programme` or `.docs.programme(`.
    A CONTROL plants each shape in a copy of one live C5 file's text and expects it red.
    **Widened on review 4904 (2026-12-04):** the guard is held to its purpose, no C5 file outside the display list calls
    the read, not to the two spellings above: a `programme` member in any access spelling (member, optional, bracket,
    destructured) in a file that reaches the docs client, and the read's address in a string, each with a CONTROL.
    **Bounded on review 4928 (2026-12-04):** the member counts only when it is taken from the docs client itself, written
    out or held in a name (an alias, a `docs` destructured in one statement, `docsApi` under another name, a binding typed
    `DocsLoaders`). Every destructure stays inside one statement, so honest code beside a `docs` word or another docs port
    stays green. The spellings it does not see are listed as known limits in the task note, each shown green.
    **Ruled in the go (2026-12-04):** the server's C5 files never, as above. The reader's C5 files are refused unless the
    file is in the guard's own display list, `LEDGER_LIST_DISPLAY_FILES`, each entry a `[file, reason]` pair matched only in
    its own file. The list is EMPTY in this build; the wave that builds the programme card's documents section adds its one
    file. The guard's comment says what an entry means: the file may show the list and may not decide anything from it.
    Cases: an unlisted reader C5 file that calls the read, or names the helper, is red; a planted entry admits that one file
    and no other.
  - (c) One dated line in the design's §5.5: the narrowed rule, naming both guards, and in one clause that the programme
    card may show the list and no coordination file decides from it.
  - (d) The pull request text gets the paragraph (which rule, what changed beside it, why).
- **F3:** a case in `docs-sections-v3.test.ts`: an existing waiting item whose text links a ledger by a code-host link
  is drawn as plain text, and a bare ledger path as a Docs reader link, through `ledgerLinks`/`docsLinks` as they are; the
  note records it, with what the page says on a box without `docs-sections-v3` (the reader's `unsupported` failure view
  for a `programs` path, which the case reads from `DOCS_FAILURE_SENTENCE`).
- **F11:** one spec sentence in §3.2 (superseded 2026-12-04, build 2's review 4904: the design's §3.2 sentence, measured
  against the real ccd, is the one that holds; a symlinked folder fails the whole walk in an outside folder only) and one case in `docs-sections-v3.test.ts` driving the real ccd in a fixture home with
  `programs` a symlink, with and without `--sections v3`.
- **F1:** the plan's note name (`w95-programme-docs-build-1.md`) and the blank line inside the mutation table. **F2:** the
  design's §3.3 test table regenerated from build 1's diff (34 paths). **F5:** the note's M1 row reads `10 (2 new), 5 (1
  new), 2 (1 new)`. **F6:** the plan's M4 row expects `ccd-archive` and `ccd-docs-index`. **F7:** the note's M14 row reads
  routes 6, pairing 4. **F8:** the plan's and note's M5 rows name `ccrc-doctor-exposure` too. Each figure I rewrite is
  re-measured at build 2's base before it is written.
- **F9:** `expectDocsUntouched` in `docs-headers.test.ts` reads the index cache under both `base` and `v3`.
- **F10:** one sentence in the W96 note: no case feeds the server's argv into the real fleet script, true of every Docs
  verb; none is built.
- A Later line in this plan for the doctor warning's tail; the W95 note's loose "17 and 31" becomes "17 source files and
  34 test files (31 suites and three helpers)".

**Mutation rows:** W96-M1 (the program-ledger guard matches an entry in any file again), W96-M2 (a C5 file imports
`docs/programmeSet`), W96-M3 (the `programmes folder` fingerprint row removed: a planted second copy passes), W96-M23
(the display list ignored: every reader C5 file admitted, so an unlisted file calling the read passes). Added on review
4904 (2026-12-04), measured in the task note: W96-M24 (the guard's call shapes narrowed back to the two old spellings),
W96-M25 (the ledger scanner gains an import), W96-M26 (a display entry matched as a prefix of the file name). Added on
review 4928 (2026-12-04), measured in the task note: W96-M27 to M40 (the guard's call rule: round 1's rule restored,
each destructure arm unbounded, the member taken from any object, and each arm of the client, the alias and the address
deleted, and the reader hosts' choice undone) and W96-M41 to M43 (the scanner pin's stripper, its line-start anchors and
its span restored).

### Task 2.1: The L0 vocabulary

**Files:** `shared/docs.ts`; `server/test/docs-shared.test.ts`.

**Interfaces produced** (in `shared/docs.ts`, each runtime list derived from its type in the house idiom, `_MAP` then
`Object.keys`):
- Caps, each its own literal: `DOCS_PROGRAMME_LEDGER_MAX_BYTES = 2097152`, `DOCS_PROGRAMME_MAX_LINKS = 5000`,
  `DOCS_PROGRAMME_MAX_ENTRIES = 500`, `DOCS_PROGRAMME_MAX_KEY = 50`, `DOCS_PROGRAMME_MAX_LOOKUPS = 8`,
  `DOCS_PROGRAMME_TITLE_MAX_CHARS = 200`.
- The six words in `DOCS_FAILURES`, all `'server'`, in a group of their own after the sign-in pair: `bad-programme`,
  `no-such-programme`, `no-ledger`, `programme-elsewhere`, `ledger-too-large`, `programme-unmeasured`. Their
  `DOCS_FAILURE_RETRY` rows: `none`, `manual`, `manual`, `none`, `none`, `auto`. `DocsFailureContext` gains `project?:
  string` (`programme-elsewhere`), and its comment names `why` for `no-ledger` and `programme-unmeasured`, `branch` for
  `no-ledger` `branch`, and `size`, `cap` for `ledger-too-large`.
- `DocsOnDefault = 'yes' | 'no' | 'unmeasured'`; `DocsProgrammeLookupWord = DocsFailure | 'cut'`;
  `DocsProgrammeWhere = { word: 'list-ref' } | { word: 'default' } | { word: 'unchecked' } | { word: 'branch'; branch:
  string } | { word: 'default-carries' } | { word: 'nowhere' } | { word: 'unmeasured'; cause: DocsProgrammeLookupWord }`
  with `DOCS_PROGRAMME_WHERE_WORDS` in that order (the §5.2 order).
- `DocsProgrammeEntry { section; path; title: string | null; titleFrom: 'link' | 'file'; key: boolean; keyRank: number |
  null; where: DocsProgrammeWhere; onDefault: DocsOnDefault }`.
- `DocsProgrammeFactsWord = 'not-asked' | 'recorded' | 'unrecorded' | 'unreadable' | 'unavailable'` (built as
  `DocsProgrammeFacts`, renamed because the port in `ports.ts` has that name and `docs-ring`'s one-declaration rule
  refuses two);
  `DocsProgrammeKeyFrom = 'heading' | 'fallback' | 'none' | 'unmeasured'`; `DocsProgrammePin = 'not-needed' | 'used' |
  'none' | 'refused' | 'unmeasured'`; `DocsProgrammeDropWord = 'bad-section' | 'bad-path'`.
- `DocsProgrammeOk { project; slug; facts; ledger: { path; served; commit; draft: boolean; onDefault: DocsOnDefault };
  keyFrom; pin; groups: { group: string; entries: DocsProgrammeEntry[] }[]; count: number; listed: number; bounded: {
  references: boolean; entries: boolean; lookups: number }; dropped: Partial<Record<DocsProgrammeDropWord, number>> }`, and
  `DocsProgrammeResponse { ok: true; programme: DocsProgrammeOk; cacheAgeMs: number | null }`.
- The facts port's answer, `DocsProgrammeFactsAnswer = { state: 'recorded'; homeProject: string | null; specPath: string
  | null } | { state: 'unrecorded' } | { state: 'unreadable' } | { state: 'unavailable' }`, and its default
  `DOCS_PROGRAMME_FACTS_UNAVAILABLE` (frozen `{ state: 'unavailable' }`), as `DOCS_SETTINGS_UNAVAILABLE` is the
  settings port's.
- `docsApi.programme(project, slug, ref: DocsRefSpec | null)`: `/api/docs/<project>/programme?slug=<slug>[&ref=<ref>]`,
  keys in that order.

- [ ] **Step 1: Failing cases** in `docs-shared.test.ts`: the failure table is 77 words, 53 ccd and 24 server; each new
  word is `'server'` with its retry class; each cap's value; each runtime list equals its type's members in order;
  `docsApi.programme` with and without a ref, and a slug and project that need encoding.
- [ ] **Step 2:** Add them. Run `docs-shared` and the type checks of `server` and `pwa` (the exhaustive tables are red
  until 2.7: Steps 1 to 2 of 2.7 land in the same commit). Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the programme read's vocabulary, caps and six words (W96 2.1)`.

### Task 2.2: The path gate, `docTitle`'s move, and the addressable branch

**Files:** `shared/docs.ts`; `server/src/docs/policy.ts` (the where parser); `pwa/src/docs/docsTree.ts`,
`pwa/src/docs/DocsTreeView.tsx`; `pwa/src/docs/branchFallback.ts`; `shared/ledgers.ts` (held). Tests:
`server/test/docs-shared.test.ts`, `server/test/docs-policy.test.ts`, `pwa/test/docs-tree.test.ts`,
`pwa/test/docs-branch-fallback.test.ts`.

**Interfaces produced:**
- `docsLookupPlace(section: string, path: string): { ok: true; section: DocSectionSlug; path: string } | { ok: false;
  why: DocsProgrammeDropWord }`: `isDocsSection` (else `bad-section`), `isDocsRelPath` and no leading `-` (else
  `bad-path`). The where parser calls it in place of its own leading-dash check; its answers are unchanged (a dash path
  is `bad-path`, as today).
- `isListedDocument(path: string): boolean`: `contentClass(path)` is `markdown` or `html`.
- `docTitle(name)`, moved unchanged to `shared/docs.ts`; `docsTree.ts` no longer defines it and `DocsTreeView.tsx`
  imports it from L0, so the server's "newest plan" and the reader's date label are one rule.
- `docsBranchAddressable(name: string): boolean`: `parseDocsRef(name)?.kind === 'bare'`; `branchHref` calls it.
- `PROGRAMME_TEMPLATE_SLUG = 'TEMPLATE'` in `shared/ledgers.ts`, beside `isProgramSlug` (held: a peer packet).

- [ ] **Step 1: Failing cases:** `docsLookupPlace` admits `specs`/`a.md`, refuses an unknown section, `../x.md`, `a//b.md`
  and `-x.md`, and never throws on any string (a table of hostile inputs); `isListedDocument` for `x.MD`, `y.htm`,
  `z.markdown`, `w.png`, `v`; the where parse of `-x.md` stays `bad-path` and of `programs`/`a.md` stays ok; `docTitle`'s
  existing cases now import from L0, plus a case that `docsTree.ts` exports no `docTitle`; `docsBranchAddressable` on a
  bare name, a qualified name and `HEAD`; wave 88's decision cases unchanged.
- [ ] **Step 2:** Build it. Run the four files and the pwa type check. Expected: PASS.
- [ ] **Step 3: Commit**, as moves with no behaviour change, each its own commit (ruled in the go): first `docTitle`'s move
  (its existing cases change only their import); then the where parser calling `docsLookupPlace` (`docs-policy`'s existing
  where cases untouched, green before and after); then `refactor(docs): one path gate, one addressable-branch rule (W96
  2.2)` for the rest.

**Mutation rows:** W96-M4 (the where parser stops calling `docsLookupPlace`, with its dash check removed: a `-x.md`
where ask reaches the reader), W96-M5 (`docsLookupPlace` admits a leading `-`).

### Task 2.3: The scanner and its step bound

**Files:** new `server/src/docs/ledgerScan.ts` (L1, imports nothing); new `server/test/docs-ledger-scan.test.ts`.

**Interfaces produced:**
- `LedgerRawRef = { form: 'link'; target: string; text: string; key: boolean } | { form: 'span'; target: string; key:
  boolean }`: a link's target as written and its cleaned text (markup and controls dropped, whitespace collapsed, cut to
  `titleMax` with an ellipsis), or a span already turned into a target relative to the ledger's folder (`../../../` and
  the encoded segments). `key` is true when the reference sits in a list item of the key section.
- `LedgerScanOptions { maxRefs: number; titleMax: number; folders: readonly string[] }`: the six section folders a span
  may start with, handed in by the caller, since the scanner imports nothing.
- `LedgerScan { refs: LedgerRawRef[]; keyHeading: boolean; capped: boolean; steps: number }`.
- `ledgerScan(lines: readonly string[], opts: LedgerScanOptions): LedgerScan`: the grammar of the design's §5.4 table,
  one state (fence, comment, indented code, none), spans first on each line, then links; the first top-level
  `## Key documents` opens the key section, ended by the next level-one or level-two heading; `capped` when it stopped at
  `maxRefs` references (links, and spans that pass the span test, before duplicates collapse). `steps` counts every read
  of one character by one pass, as §5.4's bound defines it.

- [ ] **Step 1: Failing cases** (`docs-ledger-scan.test.ts`): §5.4's span table, every row named there, each a pinned
  case; the review's added case `` <!-- `x --> `path` `` expecting one reference; the step bound (at most 9 steps per
  character plus 2 per line) on every input of §5.4's table, the every-pass row included, each built at 2 MiB in the test;
  linearity: each hostile input's steps at 2 MiB at most 2.1 times its steps at 1 MiB; the reference cap stops at
  `maxRefs` with `capped`.
- [ ] **Step 2:** Build it. Run the file. Expected: PASS. Record the steps per character of each input in the note.
- [ ] **Step 3: Commit** `feat(docs): a bounded ledger scanner (W96 2.3)`.

**Mutation rows:** W96-M6 (a fence opener ignored: a span inside a fence counts), W96-M7 (the comment state ignored),
W96-M8 (the link pass steps back to re-read a target: the step bound goes red), W96-M9 (the key section not ended by a
level-one heading).

### Task 2.4: The set decision and the read's order

**Files:** new `server/src/docs/programmeSet.ts` (L1, imports only `../../../shared/`); new
`server/test/docs-programme-set.test.ts`.

**Interfaces produced:**
- `ledgerReference(slug: string, ref: LedgerRawRef): { ok: true; section: DocSectionSlug; path: string; text: string |
  null } | { ok: false; dropped: DocsProgrammeDropWord } | null`: `resolveDocRef({ section: 'programs', path: slug +
  '.md' }, target)`; only a `doc` answer in a section other than `programs` (N15) whose path passes `isListedDocument`
  counts (else `null`, not counted); then `docsLookupPlace` (a refusal is `dropped`). The fragment is dropped.
- `ProgrammeSetInput { slug; refs: LedgerScan; view: { entries: DocsEntry[]; drafts: DraftsFacts; mode: EntryMode };
  defaultListing: DocsEntry[] | { state: 'unmeasured'; cause } (built so, 2026-12-04: the failed arm carries its failure
  word); pin: { specPath: string } | 'not-needed-yet' | 'unmeasured' | 'none' }`.
- `programmeDocSet(input): ProgrammeDocSet`, where `ProgrammeDocSet = { pinNeeded: boolean; entries:
  ProgrammeSetEntry[]; count: number; keyFrom: DocsProgrammeKeyFrom; pin: DocsProgrammePin; dropped; bounded: {
  references: boolean; entries: boolean } }` and `ProgrammeSetEntry` is a `DocsProgrammeEntry` whose `where` is either
  decided (`list-ref`, `default`, or `unmeasured` with the default listing's failure under `?ref=`) or `absent` (a lookup
  is owed). The rules of §1.3 and §5.4 "The set, as a pure decision": the ledger and the task notes from the view (by
  `entryView`); references collapsed by path, the first link's text winning; key entries from the heading (first 50
  marked), else the pin (a `specs` path made `{ section: 'specs', path }`, gated; `refused` when it fails) and the newest
  referenced plan by `docTitle`'s date; groups by `DOC_SECTION_WORDS`' rank, key rows first in key order, then the order
  column, the ledger first in Notes; cut to `DOCS_PROGRAMME_MAX_ENTRIES`, key entries first; `onDefault` from the default
  listing.
- `programmeLookupFind(where: DocsWhereOk): { kind: 'default-carries' } | { kind: 'branch'; branch: string } | { kind:
  'none' } | { kind: 'cut' }`: `default-carries` when the default carries it or `skipped` says so; else the first carrier
  `docsBranchAddressable` admits, even when `bounded`; else `cut` when `bounded`, `none` when not.
- `programmeLookups(set, inView: string | null): { section; path }[]`: the absent entries to look up, key first, at most
  `DOCS_PROGRAMME_MAX_LOOKUPS`; the rest become `unchecked`.
- `programmeLedgerStep(...)`: §4.3 rows 1 to 5 and the size check, first match from the top, from the view's listing,
  the default listing and the ledger's entry: `{ kind: 'refuse'; body }` (row 1's word passed through, `ledger-too-large`
  with `size` and `cap`, row 3 `programme-unmeasured` `stat-pin`, row 4 `no-ledger` `opens-none`, row 5 `no-ledger`
  `default-has`), `{ kind: 'show'; pin: DocFilePin; blob: string | null }`, or `{ kind: 'lookup' }`.
- `programmeNoLedgerAnswer(lookup, facts, project, inView: string | null)`: rows 6 to 12, in order; a measured, uncut
  `none` alone reaches the facts; `programme-elsewhere` carries `project`; row 6's branch that is the ref in view is still
  `no-ledger` `branch` (the reader decides the words; no answer redirects to the ref in view).
- `programmeAnswer(set, lookups, ledger, facts, project, slug, inView)`: the `DocsProgrammeOk`, each absent entry's `where`
  from its lookup (`branch`, `default-carries` with `onDefault` `yes`, `nowhere`, or `unmeasured` with its word),
  `bounded.lookups` the count left `unchecked`.

- [ ] **Step 1: Failing cases** (`docs-programme-set.test.ts`, all values, no I/O): every rule of §1.3 as a case; §5.4's
  span table through `ledgerReference` (a whole path, a link into `programs`, a `repo` path, an external link, `x.MD` and
  `y.htm`, `%20`, `..`, a leading `-` dropped and counted); every row of §4.3 in order, each failure word apart; each
  `where` word in its order, a find over a cut included; each `onDefault` word, a failed default listing under `?ref=`
  included (carried item 3: the absent entries take that listing's word and no lookup is made); both views through
  `entryView`, a deleted, a stat-pinned and an unopenable draft ledger included; the lookup bound (nine absent entries,
  two key: the two key ones and six others looked up, one `unchecked`); the template's name; carried item 2 (the default
  listing's `'unmeasured'` arm, and `onDefault` `yes` from a `default-carries` lookup).
- [ ] **Step 2:** Build it. Run the file. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the programme set and the read's first-match order (W96 2.4)`.

**Mutation rows:** W96-M10 (a link into `programs` counted), W96-M11 (`docsLookupPlace` not asked of an entry), W96-M12
(the pin applied for a row whose home is another project), W96-M13 (the facts asked before a lookup measured `none`),
W96-M14 (a cut lookup read as `nowhere`), W96-M15 (non-key entries looked up before key ones).

### Task 2.5: The facts port, its read and its wiring

**Files:** `server/src/docs/ports.ts`; `server/src/coord/ledgersStore.ts` (held); `server/src/coord/store.ts` (held);
`server/src/docs/routes.ts` (`composeDocs`); `server/src/server.ts` (held); new `server/test/docs-programme-facts.test.ts`.

**Interfaces produced:**
- `DocsProgrammeFacts { read(slug: string): DocsProgrammeFactsAnswer }` in `ports.ts`, type-only, declared by its consumer.
- `programmeDocFacts(db: DatabaseSync, slug: string): DocsProgrammeFactsAnswer` in `ledgersStore.ts`: one `SELECT
  homeProject, specPath FROM programs WHERE slug = ?`; no row is `unrecorded`, a row is `recorded` with its two columns as
  read (a null home stays null); a throw is `unreadable`. `CoordStore#programmeDocFacts(slug)` delegates to it, beside
  `CoordStore#goalsFor` (carried item 5).
- `DocsComposeOptions.programmeFacts?: DocsProgrammeFacts`; `DocsComposition.programmeFacts`, defaulting to a reader of
  `DOCS_PROGRAMME_FACTS_UNAVAILABLE`; `server.ts` passes `{ read: (slug) => docsCoord.programmeDocFacts(slug) }` when it
  has a store, and hands `docs.programmeFacts` to `registerDocsReadRoutes`.

- [ ] **Step 1: Failing cases** (`docs-programme-facts.test.ts`, a fixture `coord.db` through `openCoordDb`): a row with a
  home and a pin; a row with a null home; no row; a closed database is `unreadable`; the composition with no facts
  answers `unavailable`.
- [ ] **Step 2:** Build it (the held halves after the holders' yes). Run the file and the server type check. PASS.
- [ ] **Step 3: Commit** `feat(docs): the programme facts port, read and wiring (W96 2.5)`.

**Mutation row:** W96-M16 (no row read as `recorded` with nulls: the no-row answer folds into "a row with no home").

### Task 2.6: The route, its flight and its cache

**Files:** `server/src/docs/policy.ts`; `server/src/docs/cache.ts`; `server/src/docs/routes.ts`; new
`server/test/docs-programme-route.test.ts`; `server/test/docs-policy.test.ts`, `server/test/docs-cache.test.ts`,
`server/test/docs-routes.test.ts`.

**Stated before the code (Global Constraints):** gate class session-gated when sign-in is armed, no box token, not EXEMPT;
census row in `DOCS_DOORS`; mask row exempt, by the Docs reads' reason (§5.1). No second route, verb or dependency.

**Interfaces produced:**
- `policy.ts`: `DocsApiRoute` gains `'programme'`, its keys `['slug', 'ref']`, and `DocsApiRequest` the arm `{ route:
  'programme'; slug: string; ref: DocsRefSpec | null }` (`bad-programme` for a slug that is not a string; `bad-ref`; the
  slug's grammar, `isProgramSlug`, not `PROGRAMME_TEMPLATE_SLUG`, no leading `-`, is `programmeSet.ts`'s
  `programmeSlugGate`, asked by the route before any read, built so 2026-12-04, D-9301); `docsProgrammeFlightKey(node, project, slug, ref, gen)`;
  `docsProgrammeCacheable(answer)` (no lookup, facts read or default listing left unmeasured); `DOCS_PROGRAMME_CACHE_MS =
  30000`, `DOCS_PROGRAMME_CACHE_ENTRIES = 64`, `DOCS_PROGRAMME_SCAN_MEMO = 16`, beside the where cache's.
- `cache.ts`: `caches.programme` (keyed by the flight key, as the where cache is) and `caches.ledgerScans` (by blob, LRU of
  16).
- `routes.ts`: the where route's body moves into `readWhere(reader, at, src, section, path, signal)` (its flight, lane
  booking and cache, unchanged), which the where route and the programme read both call; the route
  `GET /api/docs/:project/programme`, beside `/where`: parse, `capSupported` of `docs-sections-v3` through the lanes
  (`sectionsAsk() === 'v3'`, else `unsupported`, and `caps-unknown` from the adapter's own word; built as the lanes'
  `sectionsV3()`, D-9302), the cache, then one
  flight joining: the view's listing (`readTree`), under `?ref=` the default listing too, `programmeLedgerStep`, the show
  of the ledger by its pin (booked on the read lane at the show plan, believed as the file route believes it), the split
  by `sourceLines`, the scan (memoised by blob in the default view), `programmeDocSet`, the facts when `pinNeeded`, the
  set again with the pin, the lookups through `readWhere` (issued together), and `programmeAnswer`; with no ledger, the
  ledger's own lookup and `programmeNoLedgerAnswer`. Decides nothing itself.

- [ ] **Step 1: Failing cases** (`docs-programme-route.test.ts`, a recording reader, no ccd): the parse (unknown key,
  repeated key, `TEMPLATE`, `-x`, a bad ref); a box without `docs-sections-v3` answers `unsupported` with zero execs; one
  case per row of §4.3 through the route; the worst case books at most 11 lane jobs (two listings, one show, eight
  lookups); the ledger's own lookup does not count against the eight; a second request inside 30 s is a cache hit, a
  Refresh's generation retires it, and an answer with an unmeasured part is not cached; the scan memo reads one blob once;
  a draft ledger is not memoised; the where route's existing cases (`docs-routes`) stay green after `readWhere`.
- [ ] **Step 2:** Build it. Run the four files. Expected: PASS.
- [ ] **Step 3: Commit**, in two (ruled in the go): first `readWhere` lifted out of the where route with no behaviour
  change (`docs-routes`' where cases untouched, green before and after); then `feat(docs): the programme read, GET
  /api/docs/:project/programme (W96 2.6)`.

**Mutation rows:** W96-M17 (the read made without `docs-sections-v3`), W96-M18 (an unmeasured answer cached), W96-M19
(the slug left out of the flight key), W96-M20 (a lookup made outside `readWhere`, so it skips the where cache).

### Task 2.7: The failure words' rows and the reader's words

**Files:** `server/src/docs/policy.ts` (`DOCS_FAILURE_HTTP`); `pwa/src/docs/docsText.ts` (`DOCS_FAILURE_SENTENCE`, its
fallbacks); `pwa/src/lib/api.ts` (`docs.programme`); `pwa/src/docs/failures.ts` (the loader type); new
`pwa/src/docs/programmeList.ts`; `pwa/test/docs-failures.test.tsx`, new `pwa/test/docs-programme-list.test.ts`,
`pwa/test/docs-api.test.ts`, `server/test/docs-policy.test.ts`.

- `DOCS_FAILURE_HTTP`: 400, 404, 404, 409, 413, 503 (§5.3).
- `DOCS_FAILURE_SENTENCE`: §5.3's six base sentences; `{project}` and `{size}` fall back as today's do.
- `docs.programme(project, slug, ref)` in `pwa/src/lib/api.ts`, through `read` with `['programme']`, beside `where`, and
  its loader type beside `DocsWhereLoader`.
- `programmeList.ts` (L1): `ProgrammeWord = DocsFailure | 'no-programme-route'`; the §4.3 arm sentences keyed by word and
  `why` (`stat-pin`, `opens-none`, `default-has`, `branch`, `default-carries` in the default view and under a branch
  view, `none`, `facts`, the lookup's words), and `no-programme-route`'s sentence; an unknown `why` reads the base
  sentence. Only the sentences: `programmePageOf` and the rows' words are build 3's.

- [ ] **Step 1: Failing cases:** each new word's status; a sentence row per word (the existing case picks them up); each
  arm's sentence exactly as §4.3 writes it; an unknown `why`; a 404 `not-found` from a server with no route resolves to
  `no-programme-route`; the client's URL.
- [ ] **Step 2:** Build it. Run the four files and the pwa type check. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the programme read's words and the client call (W96 2.7)`.

**Mutation row:** W96-M21 (`no-programme-route` folded into `no-docs-route`).

### Task 2.8: The census, ring and mask rows

**Files:** `server/test/box-token-census.test.ts` (held), `server/test/auth-gate.test.ts` (held),
`server/test/single-definition/docs-ring.test.ts`, `server/test/rings/ring.ts`, `server/test/secret-mask.test.ts`.

- `DOCS_DOORS` gains `GET /api/docs/:project/programme`; "twenty-one" becomes "twenty-two" where it counts the docs doors.
- `auth-gate`: the Docs count 22, `ROUTES.length` 396, with a note line.
- `DOCS_RING_ROLES` gains `'ledgerScan.ts': 'L1'` and `'programmeSet.ts': 'L1'` in both copies, and `DOCS_RING_FLOOR`
  the two names.
- `secret-mask`: the exempt row `'/api/docs/:project/programme'` with §5.1's reason.

- [ ] **Step 1:** The rows; run the five files. Expected: PASS (each red before its row, measured).
- [ ] **Step 2: Commit** `test(docs): the programme read's census, ring and mask rows (W96 2.8)`.

**Mutation row:** W96-M22 (`programmeSet.ts` imports a server file: the docs ring's L1 rule goes red).

### Build 2's test files (planned)

- Server, new (4): `docs-ledger-scan`, `docs-programme-set`, `docs-programme-facts`, `docs-programme-route`.
- Server, edited (11): `docs-shared`, `docs-policy`, `docs-cache`, `docs-routes`, `docs-headers`, `docs-sections-v3`,
  `secret-mask`, `single-definition/docs-ring`, `rings/ring.ts`, `single-definition/roster-bash`,
  `single-definition/docs-l0`; held (2): `auth-gate`, `box-token-census`.
- Reader, new (2): `docs-programme-list`, and `ledger-links-programs` (F3's item-link cases: they reach `docsLinks.ts`,
  which needs the reader's own packages, so they cannot run in a server suite); edited (5): `docs-failures`,
  `docs-tree`, `docs-api`, `docs-branch-fallback`, `docs-titles` (where `docTitle`'s cases live).
- Read and expected green unedited: `rings/outward-edges`, `rings/totality`, `rings/wire-totality`, `docs-parity`,
  `verb-gate`, `docs-where-word`, `docs-branch-fallback-screen`. Any that goes red joins the list, and the note says why.

### Build 2's hand-over

Through `ccrc test`, two workers, one file at a time: every changed or new test file and the type checks of `server` and
`pwa`. Then one fetch, the mail check, the merge probe against `origin/HEAD`, one push, the draft pull request, and
`pr-open` to the coordinator; `wave-done` after the full run on the tip.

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

Tasks: 3.0 build 2's review carries; 3.1 `programmePageOf`; 3.2 the rows and marks; 3.3 the list view and its states;
3.4 the bar's name and the focus record; 3.5 the browser run at 1280, 900 and 390 px. Written in full below (wave 98, run
4965), from `main` at `4a4a766ea8`.

### What build 3 measured that the design did not say

- **The Docs host already carries an entry record on both hosts** (`DocsHost.entryState`/`setEntryState`: the drawer's
  `drawerSetState`, and on the page `history.replaceState`), and `MockupView.tsx` already writes it before a follow. So
  the focus record (§6.4) is written by the list view through the host, before its follow, and the drawer component is
  not edited for it. On the page the same record is present after Back; §6.4 rules the page focuses the list's heading
  anyway, so the decision reads the surface.
- **The drawer's bar cannot see the listing.** `drawerTitle(address)` is computed in `DocsDrawer.tsx` from the address
  alone, and the listing lives in `DocsScreen`'s visit. So `DocsScreen` gains one optional prop, `onProgrammePage`, which
  it calls with `programmePageOf`'s answer, and `DocsDrawer` hands that answer to `drawerTitle` (§4.2: "wave 3 hands it
  `programmePageOf`'s answer"). Both drawer files are held (wave 93): a peer packet.
- **`DocLinkRow` draws one badge** and calls `docTitle` on a name. A row here needs several marks and, for a link's text,
  its own title with the file name's date. So `DocLinkRow` gains two optional props, `marks` and `words`, additive: every
  existing caller passes neither and draws as today. *As built (fix round 1, 2026-12-04):* three, the third being
  `beforeFollow`, which the drawer's focus record is written through before the row's follow (Task 3.4).
- **Wave 88's one marker is the screen's `Note` with `fallback: true`** (`DocsScreen.tsx`, `reachedByFallback`). Rows 6
  and 9 of §4.3 redirect through the same `Redirect`/`Note` path, so the page they land on is "reached by a redirect" by
  the one marker, and answers its row without redirecting again. Row 6's note is wave 88's `not-on-default` note ("This
  page is not on the default branch yet. Shown from {branch}."). Row 9 has no note sentence in the design, and none is
  added (ruled on plan-ready): its landing page carries the marker only, and the breadcrumbs name the project.
- **`DocsScreen`'s loaders may lack `programme`** (every fixture loader in today's suites does). As with `where`, a
  loader with no `programme` asks no read, and the folder page draws today's view.
- **The view is C9, not C5.** `ringContextMap` places `pwa/src/docs/**` in C9, the guard of task 3.0 reads only C5 files,
  and its own case "every display entry names a reader C5 file" would go red on a C9 entry. Ruled on plan-ready: no
  entry, and a case pins the two files outside the guard's set.
- **The name (ruled on plan-ready, D-9362; line one amended 2026-12-08, see the entry in "Deviations found").** The drawer's
  bar reads the programme's name alone; the list's heading reads
  the name with a small "Programme" above it, on the page and in the drawer. The count line says "1 document" for one,
  by the tree's plural idiom, and the design's §6.1 gains that clause.

### Held paths at build 3's plan time (claims read 2026-12-04 16:09 UTC)

| Path | Held by | What build 3 needs there |
|---|---|---|
| `pwa/src/docs/docsDrawerWords.ts` | this programme's wave 93 | `drawerTitle(address, programme?)`: a programme page reads its name |
| `pwa/src/docs/DocsDrawer.tsx` | this programme's wave 93 | hold the screen's `programmePageOf` answer and hand it to `drawerTitle` (three lines) |
| `pwa/src/docs/docs.css` | this programme's wave 97 | nothing: the list draws with today's row, badge and note classes; any style of its own goes in a new `programmeList.css` |

Every other path of this build is claimed by run 4965. For a held path: build what is free first, then send the holder
alone the exact unified diff against a named `main` and wait for its yes.

### Task 3.0: Build 2's review carries (review 4947)

**Files:** `server/test/single-definition/roster-bash.test.ts`; `docs/superpowers/programs/native-docs-reader/w96-programme-docs-build-2.md`
is not edited (a ledger-guarded note of another branch's wave); this build's note,
`docs/superpowers/programs/native-docs-reader/w98-programme-docs-build-3.md`, carries the record. No shipped code.

- **F1 (ruled: record, no scoping).** A held name is held file-wide, so in the one server file that binds a reader port
  to a local named `docs` (`server/src/coord/overlordReaderRoutes.ts`, `const docs = r.docs`), an honest local named
  `docs` carrying a row's `programme` field reads as the read. A new case, `KNOWN FALSE RED, listed in the task note: a
  row held in a local named docs, in the file that binds docs to another port`, plants
  `export function firstOwner(rows: readonly { readonly programme: string }[]): string { const docs = rows[0]!; return docs.programme; }`
  in a copy of that file and expects exactly `calls the programme read`. The planPolicy row "the same, with the row held
  in a local named docs" moves there (the ruling's "move"); the planPolicy file holds no client name, so a green twin
  there pinned nothing the guard does where it matters.
- **F2 (ruled: list, no widening).** Three KNOWN LIMIT rows, each green: `{ programme, n = 1 } = api.docs` (a sibling
  default), `{ docs, a: { b } } = api; docs.programme(p, s)` (a nested sibling), and `const { docs }: typeof api = api;
  docs.programme(p, s)` (an annotation). The match inside the braces is not widened.
- **F3.** A red SHAPES row `the docs destructure, renamed`: `const { docs: d } = api; const l2 = d.programme(p, s);`, and
  its reader twin in the reader cases. Mutation row W98-M14.
- **F4.** A red SHAPES row `a destructured programme, flat`: `const { programme } = api.docs; programme(p, s);`, and its
  reader twin. Mutation row W98-M15.
- **A1 (my choice: narrow the record).** The note says "every alternation arm of the guard is pinned (rows W96-M32 to
  M39); the optional sub-arms inside an arm (the `?` of `?.docs`, `await` twice, `!`, an `as` cast, a type annotation,
  `?.` before a bracket, `Readonly<…>`, `?:`, the quoted query part) are not each pinned", listing the ten (this plan
  first counted nine, missing the `?` of `?.docs`). No rows are added: each sub-arm is a loosening of an arm already
  red-pinned, and ten rows for ten modifiers would pin spelling, not the rule.
- **A2.** The note records the scanner pin's two loosened spellings: a quoted module-namespace name
  (`import { 'quoted name' as X } from 'y'`) and `module.require('node:fs')`, both measured seen before round 2 and missed
  after it.
- **The display list (ruled on plan-ready: no entry).** The view is C9 and the guard reads C5 only, so the view takes no
  entry in `LEDGER_LIST_DISPLAY_FILES`. A case pins that the view and `programmeList.ts` are C9 by the context table,
  outside the guard's C5 set, and absent from the list, with the reason.

- [ ] **Step 1: Red first.** Each new red row measured red with its arm deleted (W98-M14, M15); each green row measured
  green; the moved CONTROL measured red as planted. Run `roster-bash`.
- [ ] **Step 2: Commit** `test(docs): build 2's review carries on the ledger-list guard (W98 3.0)`.

**Mutation rows:** W98-M14 (`clientNames` drops the captured rename: `names.add('docs')` only when nothing was captured),
W98-M15 (the flat-destructure disjunct takes only a renamed `programme`), W98-M16 (the context table places
`docs/programmeList.ts` in C5: the case that the list's files are C9 goes red).

### Task 3.1: `programmePageOf`

**Files:** `pwa/src/docs/programmeList.ts` (L1); `pwa/test/docs-programme-list.test.ts`.

**Interfaces produced:**
- `ProgrammePage = { kind: 'programme'; slug: string; name: string } | { kind: 'not-programme'; why: 'not-a-folder-page'
  | 'template' | 'not-a-slug' | 'notes-no-ledger' }`.
- `programmePageOf(loc: DocsPageLocation, tree: DocsTreeOk): ProgrammePage`, §4.2 in order: `not-a-folder-page` for any
  page that is not a path page in `programs` whose path is one segment with a trailing slash (a deeper path, no slash,
  another section, a folder page); `template` for `PROGRAMME_TEMPLATE_SLUG`; `not-a-slug` when `isProgramSlug` refuses
  it; `programme` when `entryView(e, tree.drafts, mode)` lists `programs/<slug>.md` (mode from `loc.ref`); then
  `notes-no-ledger` when the view lists any entry under `programs/<slug>/`; else `programme` (rule 4). `name` is
  `programmeNameFromSlug(slug)`.

- [ ] **Step 1: Failing cases:** each of the four rules, in order, and each `why`; `coordinator-advisor/`'s shape (notes,
  no ledger); `TEMPLATE/` with a ledger listed (still `template`); a deeper path and a slash-less path; under `?ref=`, a
  deleted draft ledger the ref view still lists (`entryView` lists it) and a withheld draft (the view does not); a folder
  page (`folder-path`) in `programs`.
- [ ] **Step 2:** Build it. Run the file and the pwa type check. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the listing decides the programme page (W98 3.1)`.

**Mutation rows:** W98-M1 (the template read as a programme), W98-M2 (notes with no ledger read as a programme),
W98-M3 (the ledger looked up in the raw entries, not through `entryView`: the withheld draft counts).

### Task 3.2: The rows and marks

**Files:** `pwa/src/docs/programmeList.ts`; `pwa/test/docs-programme-list.test.ts`.

**Interfaces produced** (all pure; every word a person reads is the design's, in one table `PROGRAMME_LIST_TEXT`):
- `ProgrammeRowView = { kind: 'link'; href: string; title: string; date: string | null; detail: string; marks: readonly
  string[] } | { kind: 'off'; title: string; date: string | null; detail: string; note: string }`.
- `programmeRowView(e: DocsProgrammeEntry, page: DocsPageLocation & { kind: 'path' }, view: ProgrammeView):
  ProgrammeRowView`: the title is `e.title` when `titleFrom` is `link`, else `docTitle(leafName(e.path)).title`; the date
  is `docTitle(leafName(e.path)).date` either way; `detail` is the path. The href by `where` (§5.2): `list-ref` at the
  page's ref; `default`, `unchecked`, `default-carries` and `unmeasured` at the default address (ref `null`); `branch` at
  `?ref=<branch>`; `nowhere` is `off`. Built by `docsPageUrl(docsLocation(page, …))`. The marks (§6.1), in the order
  §6.2's sketches draw them (Key, then "on ws/a", then "not on the default branch"):
  - "Key" when `e.key`;
  - for `branch`: "on {branch}", or "on this branch now; Refresh to list it" when the branch is the ref in view;
  - for `default-carries`: "on the default branch; Refresh to list it" in the default view, "on the default branch"
    under a branch view;
  - "not on the default branch" when `onDefault` is `no`, in any view, a `list-ref` row included;
  - for `unmeasured` under `onDefault` `no`: "other branches could not be checked"; under `onDefault` `unmeasured`
    (a failed default listing): no row mark, and the list's one line below says it (carried item 4);
  - `nowhere`: the off row's note, "Not on any branch of this repository."
- `programmeListLines(a: DocsProgrammeOk): { count: string; notes: readonly ProgrammeNote[] }`: the count line,
  "{count} documents · {k} key" (`k` the key rows sent), with "at least" before the count when `bounded.references`,
  and "Showing {listed} of {count}" after it when `bounded.entries`; and the notes under it, in this order, each with
  its design source: "This server has no record of this programme." (row 2: `facts` `unrecorded` or `unavailable`);
  "The default branch could not be read, so rows are not compared with it." (§6.1: any `onDefault` `unmeasured`);
  "Only the first 5,000 links and paths in the ledger were read." (§5.6); "The ledger names no documents yet." (§6.3:
  `count` 1 and that one is the ledger); "The key documents could not be read. Retry to check again." (§6.3:
  `keyFrom` `unmeasured`, with Retry); "This programme's pinned spec has a path Docs does not open." (§6.3: `pin`
  `refused`). `ProgrammeNote = { text: string; retry: boolean }`.
- `programmeGroupHeading(group: { group: string; entries: readonly unknown[] }): string`: the group word and its count.
- The failure arms: `programmeFailureView(word, why, view, facts, page): { sentence: string; action: 'refresh' |
  'retry' | 'ledger-link' | 'default-link' | 'branch-link' | 'project-link' | 'programmes-link' | null; href: string |
  null }`, §4.3's last column and §5.3's `no-programme-route` (sentence from build 2's `programmeArmSentence`).
- `programmeRedirect(word, why, context, page, reached: boolean): { href: string; note: 'not-on-default' |
  'elsewhere' } | null`: row 6 (`no-ledger` `branch`, a branch other than the ref in view, carried item 1: the ref-in-view
  arm first) to the same address at `?ref=<branch>`; row 9 (`programme-elsewhere`) to the home project's address with no
  ref; `null` when `reached`, so a page reached by a redirect answers its row in place (carried item 2).
- `programmeListFocus(record: unknown, rows: readonly string[], surface: 'page' | 'drawer'): { kind: 'row'; href: string }
  | { kind: 'heading' } | { kind: 'none' }`: no record is `none`; on the page a record is `heading` (§6.4); in the drawer
  the recorded row when `rows` holds it, else `heading`. The record key is `PROGRAMME_FOCUS_KEY`.

- [ ] **Step 1: Failing cases:** each `where` word's href and marks in both views, a `list-ref` row with `onDefault`
  `no` marked; the branch-in-view mark; `default-carries` in each view; `unmeasured` under `no` and under `unmeasured`;
  the off row has no href; a link title with a date from the file name; each count shape (cut, at least, both); each
  note's condition and order; each group heading; every §4.3 row's failure view in both views, row 6's ref-in-view arm
  first; `programmeRedirect` for rows 6 and 9, and `null` when reached; each `programmeListFocus` arm.
- [ ] **Step 2:** Build it. Run the file. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the programme list's rows, marks and lines (W98 3.2)`.

**Mutation rows:** W98-M4 (a `list-ref` row loses the "not on the default branch" mark), W98-M5 (the branch-in-view mark
folded into "on {branch}"), W98-M6 (a `nowhere` row given an href), W98-M7 (row 6 redirects to the ref already in view),
W98-M8 (`programmeRedirect` ignores `reached`), W98-M9 (the page focuses the recorded row).

### Task 3.3: The list view and its states

**Files:** new `pwa/src/docs/ProgrammeListView.tsx` (L4); new `pwa/src/docs/useProgrammeRead.ts` (L4, the read's slot);
`pwa/src/screens/DocsScreen.tsx`; `pwa/src/docs/DocsTreeView.tsx` (`DocLinkRow`'s optional props, three as built); new
`pwa/test/docs-programme-list-view.test.tsx`.

- `useProgrammeRead(page, slug, loaders, treeKey)`: one read per (project, slug, ref, tree answer); `loading`, `ok`, or
  `DocsNotOk`; `retry()`. An auto-class word reads once more after its wait, as the tree does. *Fix round 1
  (2026-12-04, review 5010 F2):* a new tree answer for the same project, slug and ref keeps the last ok list drawn while
  its read is out, and the new answer replaces it; a change of project, slug or ref still shows the loading line.
  *Fix round 2 (2026-12-05, review 5028 G1 and A-a):* the carry is per programme, and holds the order of that
  programme's newest settled request whether its answer was ok or not, so an older read's late answer moves nothing and
  a programme visited again keeps its own list.
- `ProgrammeListView({ page, programme, read, surface, onRedirect, refresh })`: draws, in order, the list's heading
  (`h1`, the programme's name; the word above it per the plan-ready ruling), the count line and its notes, then each group
  as an `h2` and a list of rows: a `DocLinkRow` per `link` row, a `docs-row docs-row-off` `div` with its note per `off`
  row. Loading is the tree view's loading line; a failure is `programmeFailureView`'s sentence and its one action (Retry
  through `DocsFailureView`'s Retry where the word's retry class has one); `no-programme-route` names the ledger's link.
  It decides nothing: every word, href, mark, redirect and focus comes from `programmeList.ts`. *As built (fix round 1,
  2026-12-04):* `ProgrammeListView({ page, programme, read, surface, arrival, refresh })`, with no `onRedirect`: rows 6
  and 9 redirect from the screen (`DocsScreen`, through its existing `Redirect`/`Note` path), and `arrival` is the
  drawer's Previous count, at whose rise focus is decided again.
- `DocsScreen`: when the tree is ok and `programmePageOf` answers `programme` and the loaders carry `programme`, the body
  is `ProgrammeListView` in place of `DocsTreeView`; a redirect the view asks for joins the screen's chain as a
  `Redirect` with a fallback note, so the landing page is reached by the one marker; `onProgrammePage` (task 3.4) is
  called with each new answer.

- [ ] **Step 1: Failing cases** (jsdom, fixture loaders): each `where` word and each `onDefault` mark drawn; each row of
  §4.3 through the view (the redirect rows: one replace, and no second redirect on the landing page); each state of §6.3;
  a folder with notes and no ledger draws today's directory page and asks no read; the template's folder likewise;
  loaders with no `programme` draw today's view; the off row is no link and takes no focus; group headings are `h2`.
- [ ] **Step 2:** Build it. Run the file, `docs-screen`, `docs-tree` and the pwa type check. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the programme list on the Docs page and in the drawer (W98 3.3)`.

**Mutation rows:** W98-M10 (the view's redirect written with no fallback note: the landing page redirects again),
W98-M11 (as built: `DocsScreen` reads and draws the list for any non-null answer of `programmePageOf`, with
`programmeSlug` taken from the page's path whenever the answer is not null and the draw condition `programmePage !==
null`; the draw condition's half alone reds nothing, so it is redundant with the slug's, not proven), W98-M18 (fix round
1: the read slot returns no carry, so a new read blanks the list), W98-M21 (fix round 2: the carry's order check
deleted, so an older read's late answer moves the carry), W98-M22 (fix round 2: one carry for the whole slot, so a
programme visited again loses its own). Measured counts are in the build's note.

### Task 3.4: The bar's name and the focus record

**Files:** `pwa/src/docs/docsDrawerWords.ts` (held), `pwa/src/docs/DocsDrawer.tsx` (held); `ProgrammeListView.tsx`;
new `pwa/test/docs-drawer-programme.test.tsx`.

- `drawerTitle(address, programme?: ProgrammePage | null)`: a `programme` answer reads its name; anything else is
  today's answer. `DocsDrawer` holds the screen's last answer for the current address and passes it.
- The focus record: a row's click writes `{ [PROGRAMME_FOCUS_KEY]: href }` through `host.setEntryState` before
  `host.follow`; on mount and at each `arrival`, the view asks `programmeListFocus(host.entryState()[key], hrefs,
  surface)` and focuses the row or the `h1` (which carries `tabIndex={-1}`).

- [ ] **Step 1: Failing cases** (jsdom, the drawer through its test seam): the bar names the programme on a programme
  page and the folder's own name on a notes-only folder; open a row, then Previous: focus on that row; the row gone from
  the re-read list: focus on the heading; on the page, Back with a record: focus on the heading; a fresh visit moves no
  focus. Tab order in the drawer: the bar, Previous, the head, the list.
- [ ] **Step 2:** Build the free half; the held half after wave 93's yes. Run the file and the drawer's own suites
  (`docs-drawer`, `docs-drawer-history`, `docs-drawer-seam`, read and expected green). Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the drawer names a programme and Previous returns to its row (W98 3.4)`.

**Mutation rows:** W98-M12 (the record written after the follow, onto the new entry), W98-M13 (`drawerTitle` ignores the
answer), W98-M17 (`onProgrammePage` called only when the answer changes, not the address: added in the build, with the
keying fix), W98-M19 (fix round 1: the drawer's title drops the address check, so a render after a move names the
programme left), W98-M20 (fix round 1: the list's focus effect drops its once-per-arrival check).

### Task 3.5: The browser run at 1280, 900 and 390 px

**Files:** new `pwa/browser/docs-programme-list.browser.test.ts`: it names `sharedDist()` first, then serves it.

- [ ] **Step 1:** At each width, on the page and in a session's drawer: the list draws its groups and marks; no sideways
  scroll at 390 (`scrollWidth <= clientWidth` on the drawer's body and the page's column); open a row, then Previous
  (the drawer) or Back (the page): the drawer focuses that row, the page the heading. Each mark's contrast (the badge and
  the note) measured on every palette of `SKINS` in light and dark, at least 4.5.
- [ ] **Step 2:** Run it and `docs-drawer`, `docs-branch-fallback`, `docs-compact-head` and `docs-host-characterization`
  browser files, one at a time; record the counts.
- [ ] **Step 3: Commit** `test(docs): the programme list in a real browser at three widths (W98 3.5)`.

### Build 3's test files (planned)

- Reader, new (3): `docs-programme-list-view`, `docs-drawer-programme`, and the browser file `docs-programme-list`;
  edited (1): `docs-programme-list`.
- Server, edited (1): `single-definition/roster-bash`.
- Read and expected green unedited: `docs-screen`, `docs-tree`, `docs-titles`, `docs-drawer`, `docs-drawer-history`,
  `docs-drawer-seam`, `docs-failures`, `docs-branch-fallback-screen`; and the tests that read the browser folder as text
  (`browser-dist`, `browser-leg`, `browser-theme-ids`, `review-built`), on the hand-off list. Any that goes red joins the
  list, and the note says why.

### Build 3's hand-over

Through `ccrc test`, two workers, one file at a time: every changed or new test file and the type checks of `pwa` and
`server`. Then one fetch, the mail check, the merge probe against `origin/HEAD`, one push, and the draft pull request.
`pr-open` goes to the coordinator at once after the push, and the coordinator adds the full-run label then. `wave-done`
goes when the checks on the exact tip report, and says which kind of run it read: a run that started before the label
is the fast one. If the whole run is still owed on that tip, the coordinator starts it; no extra push and no reopen.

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

Tasks: 4.0 build 3's review carries; 4.1 `programmeKeyDocs` and its cases; 4.2 the hand-over note. Written in full below
(wave 101, run 5048), from `main` at `467f9204d1`. No plan gate: the build was written with this text and handed in once.

**Carried items:**
- The helper hands the card `where`, not `onDefault`: the card asks in the default view only, where the two carry the same
  information; the note says so (review 4834, L1-4).
- The hand-over note tells the card's builder to add the card's file to `LEDGER_LIST_DISPLAY_FILES`, the display list of
  the guard `no coordination file reads the Docs reader's ledger list`, with its one-line reason (ruled in build 2's go).

### What build 4 measured that the design did not say

- **Two rules the helper needs were the reader's alone.** The group words (`DOC_SECTION_WORDS`) and `docsPageUrl` are in
  `shared/docs.ts`, so the helper is pure L0 where §5.5 places it. But where an entry opens by its `where` word (`rowHref`)
  and the words it reads as (inside `programmeRowView`) lived in `pwa/src/docs/programmeList.ts`, which L0 cannot import.
  Ruled on the build's question (2026-12-05): move, not copy. Both move into `shared/docs.ts` as `programmeEntryOpensAt`
  and `programmeEntryTitle`, the list calls them, and the helper calls the same two (D-9378).
- **The helper's input is the route's wire answer**, `DocsProgrammeResponse | DocsFailureBody`, both L0. The reader's client
  slots (sign-in, unreachable, no route, an unexpected answer) are the card's, read through `programmeWordOf`, the word the
  list already uses. A failure body comes back whole as its own arm (ruled, D-9379).
- **A key entry carries three fields beside §7's four**: `section` and `path` (the entry's own identity, the card's key,
  since the address can be null) and `date` (as `programmeEntryTitle` yields it), each passed through or taken from the
  one rule and never computed afresh (ruled, D-9379).
- **The slug grammar never needs encoding** (letters, digits, `_` and `-`), so the encoding case feeds the helper a project
  and a slug that do, to pin that every address goes through the one builder.
- **The display list admits only a reader file of C5**: its own case checks each entry is in the guard's `PWA_C5` set and
  has a reason. `programmeKeyDocs` is already one of the words the guard refuses in such a file.

### Held paths at build 4's plan time (claims read 2026-12-05)

None of this build's paths was held. Wave 93's drawer files are not touched. Every path of this build is claimed by run
5048.

### Task 4.0: Build 3's review carries (review 5036)

**Files:** `pwa/src/docs/useProgrammeRead.ts`; `pwa/test/docs-programme-list-view.test.tsx`; build 3's note
(`docs/superpowers/programs/native-docs-reader/w98-programme-docs-build-3.md`, row W98-M18 only).

- **H1 and A1, one cause (ruled).** The automatic re-read's timer re-read a key a Refresh had replaced, and that read, the
  programme's newest settled request, moved the carry under the key on screen. The timer now does nothing when another
  key is current, and lets go of that key's `retried` mark, so a later read of it, after a return, still gets its one
  automatic re-read. The header's auto re-read sentence gains "when its key is still the one asked then"; the `retry`
  contract holds as written.
  *Amended 2026-12-10 (native Docs reader wave 126, point 2):* that later read is now the read on the return itself. When the
  reader comes back to a key whose automatic failure's re-read timer fired while another key was shown, the key is read
  again on the return, once. Any other key is not read on a return.
- **A2.** The settle comment states the rule the hook follows: the newest settled request of the programme moves the carry,
  whatever its answer, a superseded failure that was never shown included. No behaviour change, no case.
- **A3.** Build 3's note spells out W98-M18's second mutant in the form that reds one case:
  `answer: state.s === 'ok' ? state.answer : (held?.answer ?? null)`.

- [x] **Step 1: Red first.** Three cases under "the automatic re-read is for the key still shown": the stale re-read that
  would answer ok (Retry on the newer failure shows the loading line, never that list), the one that would fail (the newer
  list stays carried under the read that follows), and the key whose re-read was skipped keeps its one automatic re-read.
  The first two measured red on `main`'s hook (7 drawn where the loading line belongs; the loading line where 5 should
  stay), the third red there at its no-stray-read check.
- [x] **Step 2:** Build it. Run the file. Expected: PASS (61 of 61).
- [x] **Step 3: Commit** `fix(docs): the programme read's automatic re-read is for the key still shown (W101 4.0)`.

**Mutation rows:** W101-M1, W101-M2 (in the Mutation rows section above).

### Task 4.1: `programmeKeyDocs`

**Files:** `shared/docs.ts` (L0, after `docTitle`); `pwa/src/docs/programmeList.ts` (the move only); new
`pwa/test/docs-programme-key-docs.test.ts`.

**Interfaces produced** (all pure, L0, in `shared/docs.ts`):
- `type ProgrammeEntryOpens = { opens: true; ref: DocsRefSpec | null } | { opens: false }`, two arms so "the default
  address" and "opens nothing" never share one null.
- `programmeEntryOpensAt(where: DocsProgrammeWhere, viewRef: DocsRefSpec | null): ProgrammeEntryOpens`: `list-ref` at the
  view's ref; `default`, `unchecked`, `default-carries` and `unmeasured` at the default address; `branch` at the branch
  when `docsBranchAddressable`, else the default address; `nowhere` opens nothing. Moved from `rowHref`.
- `programmeEntryTitle(e: DocsProgrammeEntry): { title: string; date: string | null }`: the link's text when `titleFrom` is
  `link` and the text is not null, else `docTitle` of the leaf name; the date is the file name's either way. Moved from
  `programmeRowView`.
- `interface ProgrammeKeyDoc { section; path; group: string; title: string; date: string | null; where: DocsProgrammeWhere;
  href: string | null }`.
- `type ProgrammeKeyDocs = { ok: true; keys: readonly ProgrammeKeyDoc[]; count: number; keyFrom: DocsProgrammeKeyFrom;
  seeAll: string } | { ok: false; failure: DocsFailureBody }`.
- `programmeKeyDocs(answer: DocsProgrammeResponse | DocsFailureBody): ProgrammeKeyDocs`: a failure body whole as the
  `ok: false` arm; else every entry the read marked key, in `keyRank` order across the groups (ties in the groups' order),
  no count taken, each with the group word it was filed under, `programmeEntryTitle`'s words, its `where` as sent and its
  address, `docsPageUrl` of a path location at `programmeEntryOpensAt(where, null)`'s ref (null for `nowhere`); the
  answer's `count` and `keyFrom`; and `seeAll`, `docsPageUrl({ kind: 'path', project, section: 'programs', path: slug,
  dirSlash: true, ref: null, … })`.

- [x] **Step 1: The move, its own commit.** `rowHref` and `programmeRowView` call the two moved functions; nothing else in
  `programmeList.ts` changes. The list's cases (`docs-programme-list`, `docs-programme-list-view`) stay green and unedited
  (143 of 143), and the pwa type check passes. Commit
  `refactor(docs): a programme entry's address and words, one L0 owner (W101 4.1)`.
- [x] **Step 2: Failing cases** in `docs-programme-key-docs`: for `programmeEntryOpensAt`, each `where` word with the view's ref null (the only view the helper asks in; the list's own cases carry the `?ref=` views, and no case here has an addressable branch opening at its own branch under `?ref=`),
  a branch name that cannot be a link, and `nowhere`'s own arm; for `programmeEntryTitle`, a link's text, the file-name
  title below a folder, and a link-titled entry with no text; for `programmeKeyDocs`, the order (fifteen keys across four
  groups, no count taken), a ledger and a task note never key, each of the six group words, the fields and the address
  (a `branch` row opens at `?ref=`), a `nowhere` key with no address, `count` and `keyFrom` as sent, `keyFrom` `none` and
  `unmeasured` (no keys, the word kept), a failure body back whole (`programme-elsewhere` with its project, and
  `docs-busy`), See all (parsed back to the folder page), and a project and slug that need encoding.
- [x] **Step 3:** Build it. Run the file and the pwa, server, server test-tree and agent type checks. Expected: PASS
  (19 of 19).
- [x] **Step 4: Commit** `feat(docs): programmeKeyDocs, what the programme card receives (W101 4.1)`.

**Mutation rows:** W101-M3 to W101-M9 (in the Mutation rows section above).

### Task 4.2: The hand-over note

**Files:** new `docs/superpowers/programs/native-docs-reader/w101-programme-key-docs-hand-over.md`, written for the card's
builder in another programme, who has read none of this programme's documents: the call and the project it asks with,
the one re-ask on `programme-elsewhere`, the helper's signature and each field in plain words, See all, what the card
decides itself (how many it shows, its own empty and failed states), the display list entry with its one-line reason,
that the card never needs `programmeEntryOpensAt` or `programmeEntryTitle` directly, and the line that the operator's own
instruction file still names six sections. Repository links only; no private name. Build 4's own record is a second new
note, `docs/superpowers/programs/native-docs-reader/w101-programme-docs-build-4.md`.

- [x] **Step 1:** Write both notes. Commit with the plan.

### Build 4's test files

- Reader, new (1): `docs-programme-key-docs`; edited (1): `docs-programme-list-view`. Read and expected green unedited:
  `docs-programme-list`.
- Server, read and expected green unedited (they read `shared/docs.ts` as text or compile it): `docs-shared`,
  `single-definition/docs-ring`, `single-definition/docs-l0`, `single-definition/roster-bash`,
  `single-definition/late-census`, `single-definition/ask-digest`, `single-definition/update-stall`,
  `single-definition/utf8-bytes`, `docs-url`, `docs-grammar`, `docs-budget`, `docs-policy`, `docs-parity`,
  `redact-profiles`, `ci-reach`.
- The list's browser file, `docs-programme-list`, once (the hook changed under it).

### Build 4's hand-over

Through `ccrc test`, two workers, one file at a time: the files above and the compile checks of `pwa`, `server` (and its
test tree) and `agent`. Then one fetch, the mail check, the merge probe against `origin/HEAD`, one push, the draft pull
request, and `pr-open` to the coordinator at once; `wave-done` when the checks on the exact tip report.

## Later

The spec's Later list, and:
- The doctor's Docs warning tail ("lacks per-doc history, the vision and promise sections, large-file reads or outside
  folders") names no programme documents, so a fleet box missing only `docs-sections-v3` is told of gaps it does not
  have. Reword it to name what each missing word costs, with the caps reader's case that pins today's text (build 1's
  review; new words for a person, so outside builds 1 to 4).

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

Build 2 defines the two numbers issued to it, in its review's fix round.

- **D-9301** (Task 2.6, ruled on review 4904, 2026-12-04). The slug's grammar has its home in the set decision, not in
  the query parser: `policy.ts` may import `shared/docs.ts` alone (the docs-policy purity case pins it), and the
  programme grammar (`isProgramSlug`, `PROGRAMME_TEMPLATE_SLUG`) is `shared/ledgers.ts`'s. So `parseDocsApiQuery`
  refuses only a slug that is not a string (`bad-programme`), and the route asks `programmeSlugGate`
  (`server/src/docs/programmeSet.ts`) right after the parse, before any read; a slug the gate refuses answers the same
  `bad-programme`. The design's §5.1 parse line says so.

- **D-9302** (Task 2.6, ruled on review 4904, 2026-12-04). The node's lanes gain `sectionsV3()`, answering
  `supported`, `unsupported` or `caps-unknown` from the measured capability words (`docsSectionsV3Word`, beside
  `docsSectionsAsk` in `server/src/docs/ccdsource.ts`, a file the plan did not list). The plan's "`sectionsAsk() ===
  'v3'`, else `unsupported`" cannot answer `caps-unknown` with no exec, because `sectionsAsk` folds both into `base`.
  The design's §5.1 capability line says so.

Build 3 defines the number it uses, in the commit that needs it.

- **D-9362** (Tasks 3.3 and 3.4, ruled on build 3's plan, 2026-12-04). The design's §4.2 said the drawer's bar and the
  page's head show "Programme" and the name. What is built: the bar reads the programme's name alone, and the list's own
  heading (an `h1` in `ProgrammeListView`) reads the name with a small "Programme" above it, on the page and in the
  drawer. Why: the drawer then says "Programme" once, directly under its bar, and the bar repeats nothing, which is what
  the operator asked of that bar; the page's head is not edited. The design's §4.2 name line carries a dated clause.
  Amended 2026-12-08 (review 5055, the coordinator's ruling): in the drawer, at every width, line one is the head's own
  line, which draws the last crumb (the slug as written), not the name; the name is the list's heading below the head, and
  `drawerTitle`'s name feeds the dialog's hidden title only. The design's §4.2 carries the same dated clause, and its §6.2
  and §6.4 each carry one dated line.

Build 4 defines the two numbers issued to it, in the commit that needs them.

- **D-9378** (Task 4.1, ruled on the build's question, 2026-12-05). Two decisions the reader's list took of one entry,
  where it opens by its `where` word and the words it reads as, move from `pwa/src/docs/programmeList.ts` into
  `shared/docs.ts` as `programmeEntryOpensAt` and `programmeEntryTitle`, and `rowHref` and `programmeRowView` call them.
  The design's §5.5 table places the rows' words in `programmeList.ts` and `programmeKeyDocs` in `shared/docs.ts`; the
  helper needs both rules, and L0 cannot import the reader, so the rule moved to its one owner in L0 rather than being
  written twice. Each caller still builds its address with `docsPageUrl`. The move was its own commit, with the list's
  cases green and unedited.
- **D-9379** (Task 4.1, ruled on the build's question, 2026-12-05). The design's §7 names `programmeKeyDocs(answer)` with
  four fields per key entry. As built, its input is the route's wire answer, `DocsProgrammeResponse | DocsFailureBody`, and
  a failure body comes back whole as an `ok: false` arm, so the helper never makes an empty success of a failure; the
  reader's client slots stay the card's, through `programmeWordOf`. Each key entry carries three fields beside §7's four:
  `section` and `path`, the entry's own identity (the card's key, since the address is null for `nowhere`), and `date`, as
  `programmeEntryTitle` yields it. Each is passed through or taken from the one rule, never computed afresh.
- **D-9505** (wave 119, the server-side carries; issued for this plan and defined in that wave's document commit). Task
  2.3's `LedgerScanOptions` names three fields, and its scan counts every link toward `maxRefs` whatever its target's
  length, so a ledger of links whose targets are too long to be a path could reach the cap and hide the links after them.
  Instead: the options gain a required `targetMax`, and `PROGRAMME_SCAN_OPTIONS` sets it to `DOCS_PATH_MAX_BYTES` (1 024).
  A link whose target, as written, is longer than that, in characters, is dropped by its length alone and uses no part
  of `maxRefs`: the earlier passes over the line still count its characters, but nothing of it is sliced, cleaned or
  resolved. It is dropped even when it would resolve to a path the gate admits (a long fragment, escapes or dot segments
  around a short path, for example): a deliberate cost, since such a link is not one a sane ledger holds. A shorter
  target is still put to the gate as before, and a code span is not affected. The wave's note,
  `closeout-server-side-carries.md`, gives the cases and their measured red count.
- **D-9533** (wave 126, the programme documents and place closeout, point 5; issued for this plan, defined in the commit that
  makes the cure). The rich reader design's `goto` row (amended 2026-12-04, wave 97) says a frame opened at an arrival that
  marks is flashed at its `ready` "before any held command". Instead: a command held before that `ready` replaces the flash,
  and the frame is sent the held command alone. A Back or a Forward decided before `ready` moves the reader away from the
  arrival, so a flash there marks the place being left. What a person sees: a Back pressed while a document is still opening
  takes them back with no flash of the place they are leaving. A held command the frame refuses moves nothing, so the frame
  stands at its arrival, which is then flashed after it, as it is with nothing held (fix round 1, review 5663 F3). The
  bridge's ready handler (`pwa/src/docs/reader/bridge.ts`) flashes only when nothing is held or the held command was refused;
  the fragment mark test's held-Back case now expects the Back alone, and a new case pins the refused Back. The design
  carries a dated clause after the message table; the wave's note, `closeout-programme-documents-and-place.md`, gives the
  measured red counts.
