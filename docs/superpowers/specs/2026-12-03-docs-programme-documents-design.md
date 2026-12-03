# A programme's documents, browsable in the Docs reader

**Spec** · 2026-12-03 · Status: Proposed · Owner: native Docs reader programme, wave 94 · Linear: none · Related:
`docs/superpowers/specs/2026-12-02-docs-absent-path-branch-fallback-design.md`,
`docs/superpowers/specs/2026-11-30-docs-session-drawer-design.md`,
`docs/superpowers/specs/2026-11-18-native-docs-parity-design.md`,
`docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`,
`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`

## In short

- **What this is.** The overview card's Docs section will show a programme's key documents and a **See all** button.
  The card belongs to the desktop polish programme. This spec designs what See all opens: one programme's documents,
  grouped as Specs, Plans and Notes, in the session's Docs drawer and on the Docs page. A row opens its document in
  place, and Previous returns to the list. The spec also designs the one server read that says which documents a
  programme has. The card and the list both ask that read.
- **The folder becomes a seventh section (N1).** The ledgers and task notes under `docs/superpowers/programs/` are not
  served today. The original reader design recorded that as a non-goal, and this spec reverses it. The Notes rows must
  open in place, so the folder becomes a seventh section, `programs`, behind a new capability word, `docs-sections-v3`.
  No new ccd verb is needed for it. By search, it edits 14 source files and about 20 test files (§3.3). Ledgers take no
  section comments in this delivery, and one predicate enforces that (N16).
- **The address is the programme's folder page (N2, ruled).** That is `/docs/<project>/programs/<slug>/`. Once
  `programs` is a section, the existing grammar parses it as a directory page, so no page kind is added. The drawer
  follows it like any other link, it can be bookmarked, and it takes `?ref=`.
- **The read (N3, N4).** `GET /api/docs/:project/programme?slug=<slug>` is composed on the server from reads that exist
  today: one or two listings, one show of the ledger, and bounded branch lookups. The files decide whether a programme
  has a list. The programme's row in the coordination store is asked only when it is needed, through a port the Docs
  context declares, and it only enriches the answer.
- **The ledger is scanned, not parsed (N5, ruled).** A pure scanner that ccrc owns reads the ledger in one pass, with a
  stated linear bound. It counts inline links and whole-path code spans and skips fenced blocks and HTML comments. No
  Markdown library goes on the server. The ledger convention the scanner reads is a table in §5.4, with the known
  differences from the reader.
- **The server box moves first (N13, ruled).** An older server refuses a listing that names a section it does not
  know, so wave 1 rolls server first, and a rollback below wave 1 takes the fleet box down before the server.
- **What you must check.** Nothing is waiting on a ruling. The Mermaid figures were read by eye and are unchecked on the
  rendered page.

## 1. Context

This section says what exists, what was measured, and which rule this spec builds on but does not reopen. Every code
claim was read at `main` `2d3b20f98c` on 2026-12-03. A claim cites `path#symbol`. A claim that was not read in code says
so.

### 1.1 What exists

| Footing | What | Where | Fact |
|---|---|---|---|
| Sourced | The section table | `shared/docs.ts#DOC_SECTIONS` | Six sections, slug to folder, in display order. `DOC_SECTION_SLUGS`, `DOCS_SECTION_RE_BODY`, `isDocsSection` and `resolveDocRef`'s loop derive from it. |
| Sourced | The fleet's parity copy | `ccd/ccd`, the Docs helper's `SECTIONS` line | One line, compared with the table by `server/test/docs-parity.test.ts`. `LS_SECTION_BYTES` and `TREE_SECTION_ORDER` derive from it. |
| Sourced | A later section's gate | `server/src/ccdargv.ts#DOCS_SECTIONS_CAP` (`docs-sections-v2`), `server/src/docs/policy.ts#DOCS_SECTION_GATED`, `server/src/docs/ccdsource.ts#readDocs` | `vision` and `promise` came with one word. The server names either section to ccd only on a box that lists the word; on any other box the answer is `unsupported`. The gate holds a boolean per section, not a word per section. It covers show, log, where and range. The listing names no section, so it is not gated. |
| Sourced | An old server and an unknown slug | `server/src/docs/policy.ts#entryOk`, `#treeShapeOk` | A listing entry whose section fails `isDocsSection` is refused, and one refused entry makes the whole listing a malformed answer. The outside-folder listing does the same through `folderEntryOk`. This is why wave 5b rolled server first (its plan, ruling A23). |
| Sourced | The page grammar | `shared/docs.ts#parseDocsPage`, `#docsPageUrl` | `/docs/<project>/<section>/<path>`, with a trailing slash for a directory, and `ref`, `at`, `view`, `frame` and `variant` keys. A second segment that is not a section is `bad-section`, so `/docs/<project>/programs/<slug>/` is `bad-section` today. |
| Sourced | Relative links | `shared/docs.ts#resolveDocRef` | Resolves a link written in a document at `(section, path)` in repository path space, and answers `doc`, `repo`, `external`, `fragment`, `self-contained` or `refused`. It needs the linking document to be in a section. |
| Sourced | A document | `shared/docs.ts#contentClass` | `md` and `markdown` are `markdown`, `html` and `htm` are `html`, in any case. |
| Sourced | The listing | `shared/docs.ts#DocsTreeOk`, `#DocsEntry` | One `docs-tree` read lists every entry of every served section at one commit. A committed entry carries its blob; a draft carries its state and a fingerprint. It carries no text of any file. |
| Sourced | The show | `server/src/ccdargv.ts`, `CCD_ARGV.docsShowCommitted` and `docsShowDraft` | A committed show is pinned by commit, served ref, section and path. A draft show is pinned by branch, head and fingerprint. No show by blob exists. |
| Sourced | Titles in listings | `pwa/src/docs/docsTree.ts#docTitle` | Every listing draws a title from the file name: the date prefix becomes its own label, and dashes become spaces. No listing reads a heading. |
| Sourced | The tree view's rows | `pwa/src/docs/DocsTreeView.tsx#DocLinkRow`, `#RowButton`, `#DirRow` | A link row with a title, a date label and a badge. A switched-off row (`docs-row docs-row-off` with a note) already exists for an absent section. |
| Sourced | The branch lookup | `GET /api/docs/:project/where` (wave 88) | Which branches carry one path. Session-gated, behind `docs-where-v1`, with a 30 s micro-cache keyed by the project's generation. Its parse refuses a path that starts with `-` (`server/src/docs/policy.ts#parseDocsApiQuery`), because `CCD_ARGV.docsWhere` throws on one. A reader that meets a server with no where route says `no-docs-route` (`pwa/src/docs/branchFallback.ts#WhereWord`). |
| Sourced | The read lane | `server/src/docs/policy.ts#DOCS_LANE_QUEUE` | Two jobs run at once, 32 wait, and a job waits at most 10 s before `docs-busy`. |
| Sourced | The drawer | `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/drawerDocsHost.ts`, `pwa/src/docs/docsDrawerHistory.ts#drawerSetState` | The drawer opens at any in-app Docs address, follows links inside itself, and has a Previous control (D-9236). A drawer history entry has a state record. On Previous today, focus goes to the panel. |
| Sourced | Section comments | `server/src/coord/docCommentsPolicy.ts#parseDestinationQuery`, `pwa/src/docs/comments/DocComments.tsx#DocCommentsMount` | The comment doors admit any `isDocsSection`, and the reader mounts the Comment action on every file page of a project. |
| Sourced | Link scanning in item text | `shared/ledgers.ts#linkCandidates`, `#linksDocumentOutside` | Finds bare absolute addresses in an item's plain text, and refuses one that names a document outside the reader. It knows no Markdown: no code span, no fence, no relative link. |
| Sourced | A programme's facts | `programs` in `coord.db`: `slug`, `homeProject`, `specPath`; `shared/api.ts#ledgerPath`; `shared/ledgers.ts#isProgramSlug`, `#isSpecPath` | The ledger is `docs/superpowers/programs/<slug>.md`. The pinned spec is a `specs` path or null, and the home project is a project name or null. The table is keyed by slug alone. |
| Sourced | Docs settings reach `coord.db` | `server/src/server.ts`, the `composeDocs` call; `server/src/docs/routes.ts`, the settings port | `server.ts` passes two plain functions over `CoordStore` to `composeDocs`, or none when the server has no coordination store, and the route then answers `DOCS_SETTINGS_UNAVAILABLE`. The port is declared in `routes.ts`. `routes.ts` already type-imports one coordination port (`DocsPinnedRead`). |
| Sourced | A recorded non-goal | `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`, §3.1 "Reserved" | "`docs/superpowers/programs/` is not a section: programme ledgers are not addressable (non-goal)." This spec reverses that, and the older spec gets a dated amendment line. |

### 1.2 What was measured (2026-12-03, this repository at `2d3b20f98c`)

Each count names its method. The task note keeps the scripts' description.

| Measure | Value | Method |
|---|---|---|
| Ledgers (`docs/superpowers/programs/*.md`, the template included) | 40 | A file listing |
| Markdown links in all ledgers | 41, in 3 ledgers. 37 ledgers have none | Inline links outside fenced blocks and HTML comments |
| The native Docs reader ledger | 459,392 bytes, 38 Markdown links, of which 5 point into a section | The same |
| The two largest ledgers | 833,407 and 800,006 bytes, with no Markdown links; the largest is 832,888 characters | Byte and character counts |
| Lines in all ledgers, and the longest line | 47,913 lines; 15,327 characters | The same scan |
| Task-note folders | 9, holding 365 Markdown files. The largest holds 159 | A file listing |
| Ledgers with a `Key documents` heading | 0 | A search for the heading |
| Whole-path code spans | 324 occurrences, 210 distinct paths, 204 of them present on `main`, in all 40 ledgers. The native Docs reader ledger has 35, desktop polish 12, overlord 6 and kit 7 | One-backtick spans on one line, outside fenced blocks and HTML comments, whose whole text is a section folder, then segments with no space, `#`, `?`, `:`, `*`, `[`, `]`, `{`, `}` or `,`, ending in `.md`, `.markdown`, `.html` or `.htm` in any case. The review's 212 used the earlier test, which admitted braces and commas |
| What a line scanner meets | 0 images, 0 reference definitions, 6 lines with `][`, 1 reference inside a fence, 0 inside HTML comments, 26 indented reference lines, all of them list continuations | The same scan |
| Programme ledgers with a row | At least 12 of the 39 (the template has none) have a pinned spec, so a row. The other 27 cannot be told apart from a session: the goals read answers the same shape for a programme with no row | `ccrc-api goals show` for each slug. Wave 2 measures the rest on the server |
| Page-kind branches option B would reach | About 80 to 130, in 17 to 21 files | `.kind === '<kind>'` or `case '<kind>':` for the four page kinds over `pwa/src` and `shared/docs.ts` gives 81 in 17 files; a wider match gives 89 in 17; a crude match of every kind comparison gives up to 128 in 21 |

> [!IMPORTANT]
> Ledgers name documents in code spans, not as links. Under links alone, 37 of the 40 programmes would list only their
> ledger, their task notes and, as key, their pinned spec. For that reason the rule's owner agreed on 2026-12-03 that a
> whole-path code span counts as a link (§1.3).

### 1.3 The rule this builds on (agreed between the two coordinators, 2026-12-03)

The set, the groups, the key documents and the not-on-the-default-branch rule were agreed before this spec. Two parts
were agreed while it was written: the code-span reference and the title. They are restated here in the spec's own words
and are not reopened. Readings this spec adds are marked.

- **The set.**
  - The ledger, `docs/superpowers/programs/<slug>.md`.
  - Every document under `docs/superpowers/programs/<slug>/` (the task notes).
  - Every link in the ledger whose target, resolved from the ledger's own folder, is a repository path under one of
    the six document sections, fragment stripped.
  - Every code span in the ledger whose whole text is a repository path under one of those sections, ending in a
    document's extension. It counts as a link to that path. A span holding anything else does not count: a glob, a line
    number, a fragment, two paths, a command, or words around the path. A span gets the same resolution, the same
    collapse of duplicates and the same handling of a path not on the default branch as a link. Its cost was accepted:
    a document of another programme that a ledger mentions in passing is listed.
  - External links, paths outside those sections, and paths that are not documents do not count. Duplicates collapse
    to one entry.
  - *Reading, N14:* a document is a file whose content class is `markdown` or `html`. One predicate decides it for
    links, spans and task notes alike.
  - *Reading, N15:* a link into the programmes folder, such as another programme's ledger, does not count: the rule
    names the six sections.
  - *Reading:* of two links to one path, the first in document order gives the text. A code span inside a link's text
    is part of that link, so it is one entry.
- **The groups.** These go by path. A spec is under Specs and a plan under Plans. The ledger and its task notes are
  under Notes. A document in any of the other four sections is under that section's name.
- **The key documents.**
  - They come from the ledger's level-two heading whose text is exactly `Key documents`. Only one counts, and the first
    wins. *Reading:* the text is compared after inline markup is stripped, and only a heading at the top level counts,
    not one inside a list item or a quote.
  - The key entries are the Markdown links, or the whole-path code spans, in that heading's list items, up to the next
    level-two heading. Plain lines there are ignored, so the group always comes from the path, never from a label.
  - A key entry is in the set even when nothing else links to it.
  - Without that heading, the key documents are the pinned spec and the newest plan the ledger references (by a link
    or a whole-path code span), newest by the date in the plan's file name.
- **The title (ruled 2026-12-03).** A row's title is its link text. Anything with no link text of its own takes the
  file-name title every listing draws today (`docTitle`, its one owner). That covers a code span, a task note, the
  ledger and a fallback key document. A title from a document's first level-one heading is Later: no listing reads a
  heading today, it would cost one show per row, and one task-note folder alone holds 159 files.
- **A document that is not on the default branch.** It is listed, and marked as not on the default branch. Opening it
  uses the reader's rule for such a path (wave 88): it opens on a branch that has it, and the page says so. If no
  branch has it, the row stays, switched off, and says why in words. The ledger is read from the default branch. A
  ledger that is not merged yet is listed from its own branch only if the reader's existing ref rule gives one.
  Otherwise the programme has no list yet. *Ruled in fix round 1:* under `?ref=` the ledger is read at that view, a
  deliberate widening (§5.1).
- **The owner.** The Docs context on the server. The card asks for the key documents and the count, and the list shows
  them all.

## 2. Design

This section shows the whole path once: from See all to the drawer, then the read and its decision. The numbered
sections after it settle each part.

```mermaid
flowchart TD
  C["Overview card, Docs section<br/>key documents and See all"] -->|"See all: a Docs link"| H{"A drawer opener above it?"}
  H -- "yes, a session screen" --> D["The session's Docs drawer<br/>at /docs/project/programs/slug/"]
  H -- "no" --> P["The Docs page<br/>at the same address"]
  D --> V["DocsScreen: the folder page of a programme<br/>draws the programme list"]
  P --> V
  V --> R["GET /api/docs/:project/programme?slug="]
  C -->|"key documents and the count"| R
  R --> A["The answer: groups, entries,<br/>count, key, where each opens"]
  A --> L["Rows: Specs, Plans, Notes, others"]
  L -->|"a row: open in place"| O["The document, in the same host"]
  O -->|"Previous or Back"| V
```
*Figure 1. One address, two hosts, one read. See all is an ordinary Docs link, so the drawer opener catches it inside a
session and the page takes it anywhere else. The folder page of a programme draws the list. A row follows its document
in the same host, and the drawer's Previous (or the page's Back) returns to the list.*

```mermaid
sequenceDiagram
  participant W as Reader or card
  participant S as Docs route (L4)
  participant T as Listing and show (L3, ccd)
  participant F as Programme facts port (L2)
  participant Y as Scan and set decision (L1)
  participant X as Branch lookup (wave 88)
  W->>S: GET programme?slug=s
  S->>S: the gate: slug and every path, then the micro-cache
  S->>T: the listing of the view (default, or the ref view with drafts)
  opt under ?ref= only
    S->>T: the default branch's listing
  end
  alt the ledger is in the view's listing
    S->>T: show the ledger, by the pin the reader's file page uses
    S->>Y: ledger text, listings
    opt no Key documents heading
      Y-->>S: the pin is needed
      S->>F: facts for s
      S->>Y: the pinned spec, gated
    end
    Y-->>S: entries, groups, key, absent paths
    S->>X: at most 8 absent paths, key ones first
    X-->>S: a branch, none, or unmeasured
  else no ledger in the view
    S->>F: facts for s: another home?
    S->>X: the ledger's own lookup
    X-->>S: a branch, none, or unmeasured
  end
  S-->>W: one answer
```
*Figure 2. The read, in order. The files decide first: the listing says whether the ledger is there. The facts port is
asked only to name another home when there is no ledger, or for the pinned spec when there is no key heading. Under
`?ref=` there are two listings, the view's and the default branch's; in the default view there is one. The lookups of
absent paths are bounded, and a path past the bound is marked unchecked rather than looked up.*

## 3. The programmes folder: a seventh section

This section weighs how the ledger and the task notes become servable, counts by search what each option touches, and
names the rules and tests that say "six".

### 3.1 Options

The Notes rows must open their document in place, in the drawer and on the page. Whatever serves the list must
therefore also serve the files.

| Option | What it is | Places it touches | Verdict |
|---|---|---|---|
| A. A seventh section | `programs: 'docs/superpowers/programs'` in `DOC_SECTIONS`, its parity copy in ccd, and a new capability word | 14 source files and about 20 test files, by search (§3.3). No new verb and no new route to open a file. Every Docs read, the tree view and `resolveDocRef` take it from the table | **Chosen** |
| B. Serve the folder only through the new read | A new ccd verb reads the ledger and lists the folder, and the server serves those bytes through the new route | A new verb with its capability, whitelist row and argv builder; a route that serves files beside the existing `file` route; and a page kind for a note that has no section, which reaches about 80 to 130 kind branches (§1.2) | Rejected: a second way to open a document |
| C. Move ledgers into an existing section | For example under `plans/` | Every ledger, `ledgerPath`, the coordinator and worker skills, the ledger guard and every brief that names a ledger path | Rejected: a migration out of proportion |
| D. A seventh section left out of listings | Option A plus a flag that keeps `programs` off the index and the project page | Option A, plus a second rule in the index and the project page | Rejected: a hidden section is a second mechanism. A ledger is a document of the repository like a spec |

### 3.2 What the seventh section is

- **Its slug and folder.** Slug `programs`, folder `docs/superpowers/programs`. It goes last in `DOC_SECTIONS`, so the
  order of the other six does not move. Its listing order is alphabetical (`SECTION_ORDER`).
- **One table of section words (N17).** A new L0 table in `shared/docs.ts`, keyed by `DocSectionSlug`, holds each
  section's words and the two facts this delivery needs per section:

  | Section | Tree label | One | List group | Group rank | Takes section comments |
  |---|---|---|---|---|---|
  | `specs` | Specs | spec | Specs | 1 | yes |
  | `plans` | Plans | plan | Plans | 2 | yes |
  | `programs` | Programmes | programme | Notes | 3 | no |
  | `product-design` | Product design | product design document | Product design | 4 | yes |
  | `conventions` | Conventions | convention | Conventions | 5 | yes |
  | `vision` | Vision | vision document | Vision | 6 | yes |
  | `promise` | Promise | promise document | Promise | 7 | yes |

  `SECTION_LABEL` and `SECTION_LABEL_ONE` in `pwa/src/docs/docsTree.ts` derive from it, keeping today's words (the build
  copies the six rows' words from those tables as they stand). The tree calls the folder "Programmes", and the
  programme list calls the same section "Notes". Both words come from this one table. The answer's group order is its
  rank column, not a second list. The type is a `Record` over the slugs, so a slug with no row does not compile.
- **Its capability word, `docs-sections-v3`.** ccd echoes it in `ccd caps` beside `docs-sections-v2`. The server names
  `programs` to ccd only behind it.
  - `DOCS_SECTION_GATED` becomes a table of the word each section needs: `null` for the first four, `docs-sections-v2`
    for `vision` and `promise`, and `docs-sections-v3` for `programs`.
  - `docsSectionsServed` asks for the word of the section it is given, rather than one fixed word.
  - Doctor's list of Docs capability words, `CCRC_DOCTOR_DOCS_CAPS` in `ccd/ccrc-doctor-checks`, gains the word, so a
    fleet box without it is reported. `server/test/docs-parity.test.ts` holds that list equal to the server's constants.
- **Section comments (N16).** Ledgers and task notes take no section comments in this delivery. A mechanism enforces
  it, not a sentence: one L0 predicate, `docSectionTakesComments(section)`, reads the table's last column. The comment
  doors ask it (`server/src/coord/docCommentsPolicy.ts`: the destination read, the send and the file pin) and refuse a
  `programs` path with a new refusal word, `section-no-comments`. The reader's Comment mount asks it and is not drawn
  on a `programs` page. Without the predicate, a ledger would offer Comment; the send would be refused on the default
  branch only by accident (`document-unowned`), and on a branch view the run tie would deliver it. Wave 1 adds the
  predicate, its two callers and a mutation-table row whose test goes red when either caller stops asking. Ledger
  comments routed by programme are Later.
- **Outside folders (N10).** A registered outside folder shows the same seven sections. This changes what a
  registration shows: a folder that holds `docs/superpowers/programs` will show its ledgers and task notes, which it
  does not today. The folder read's wall stays "section directories only", now seven of them, and the Settings
  sentence that describes it changes with it. A second section list for folders would be a parallel table.
- **The Docs index.** `hasDocs` (`pwa/src/docs/DocsIndexView.tsx`) and the index's newest-per-section rows
  (`DOCS_INDEX_NEWEST_PER_SECTION`) count every served section. So the index will list a project whose only documents
  are in its programmes folder. That is intended.
- **Item links (accepted).** `shared/ledgers.ts#segmentsNameADocument` derives from `DOC_SECTIONS`, so
  `linksDocumentOutside` will refuse an operator item that carries a code-host link to a ledger (`outside-doc-link`),
  as it refuses one to a spec today. That is accepted. Wave 1 adds a test for it and says so in one line.

### 3.3 Places that pin six, recounted by search on 2026-12-03

The method: a search of `shared`, `server/src`, `pwa/src` and `ccd` for literal tables keyed by `DocSectionSlug`
(`Record<DocSectionSlug`), for objects that name `'product-design'` and `promise` together, for the capability word
`docs-sections-v2`, and for "six" within a few words of "section"; then the same over `server/test`, `pwa/test` and
`pwa/browser`; then every hit read, and each kept only if wave 1 changes it or it goes red.

**Source, 14 files edited by wave 1:**

| File | What changes |
|---|---|
| `shared/docs.ts` | `DOC_SECTIONS` gains `programs`; the table of section words and `docSectionTakesComments`; the comments that say six (on `DOC_SECTIONS`, on the listing's served sections and on the index row's counts) |
| `shared/refusal.ts` | `section-no-comments` in the comment refusals |
| `ccd/ccd` | The helper's `SECTIONS` line; the `ccd caps` echo of `docs-sections-v3`; two comments of the outside-folder read that say six |
| `ccd/ccrc-doctor-checks` | `CCRC_DOCTOR_DOCS_CAPS` gains `docs-sections-v3` |
| `server/src/ccdargv.ts` | The new word's constant, beside `DOCS_SECTIONS_CAP` |
| `server/src/docs/policy.ts` | `DOCS_SECTION_GATED`, now a word per section |
| `server/src/docs/ccdsource.ts` | `docsSectionsServed`, by section |
| `server/src/coord/docCommentsPolicy.ts` | The comment doors ask `docSectionTakesComments` |
| `pwa/src/docs/docsTree.ts` | `SECTION_LABEL` and `SECTION_LABEL_ONE` derive from the L0 table; `SECTION_ORDER` gains `programs`; its comment on six |
| `pwa/src/docs/comments/DocComments.tsx` | `DocCommentsMount` asks `docSectionTakesComments` |
| `pwa/src/fleet/settingsText.ts` | The outside-folders sentence: "only the six docs sections of each" becomes "only the docs sections of each" |
| `server/src/docs/ports.ts`, `pwa/src/docs/FolderPages.tsx` | Comments that say six |
| `shared/ledgers.ts` | Its comment on `DOC_SERVER_SECTION` ("the Docs reader's four, and two more"), and the redundant `vision` and `promise` it adds by hand, removed |

That is 13 rows over 14 paths. Twelve files change code or an operator-facing sentence, and two,
`server/src/docs/ports.ts` and `pwa/src/docs/FolderPages.tsx`, change only a comment.

**Tests that go red or must be updated in wave 1:**

| Test | What it pins |
|---|---|
| `server/test/docs-shared.test.ts` | `DOC_SECTIONS` and `DOC_SECTION_SLUGS`, both equal to the six |
| `server/test/docs-grammar.test.ts` | `DOCS_SECTION_RE_BODY` as the six joined |
| `server/test/docs-parity.test.ts` | ccd's `SECTIONS` as ordered pairs, and doctor's Docs capability words equal to the server's constants |
| `server/test/ccdCapTokens.ts` and `server/test/ccd-archive.test.ts` | The known capability words |
| `server/test/ccd-docs-tree.test.ts` | "six sections", and the rows for an absent `vision` and `promise` |
| `server/test/ccd-docs-folder-read.test.ts` | "only the six sections list" |
| `server/test/ccd-docs-index.test.ts` | An index row's `sections` equal to a six-key object (ccd emits one key per `SECTIONS` slug) |
| `server/test/docsIndexFixtures.ts` | The capability words and the six-key counts its fixtures carry |
| `server/test/docs-source-w5b.test.ts` | The gate for the sections that came with a word |
| `server/test/ccrc-doctor-caps-reader.test.ts` and `server/test/ccrc-doctor-exposure.test.ts` | Doctor's Docs capability words |
| `server/test/secret-mask.test.ts` | The outside-folder listing's description, "six sections" |
| `pwa/test/docs-tree.test.ts` | Each label table's keys equal to `DOC_SECTION_SLUGS` |
| `pwa/test/docs-screen.test.tsx` | The project page's six row names |
| `pwa/test/docs-sections.test.tsx` | "counts six" |
| The comment doors' tests | New cases: a `programs` path refused `section-no-comments` at each door, and no Comment action on a ledger page |
| `shared/ledgers.ts`'s item-link tests | A new case: a code-host link to a ledger is refused `outside-doc-link` |

Read and left alone, because they stay true: `server/test/ccd-docs-where.test.ts`, `server/test/docs-policy.test.ts`
and `pwa/test/docs-folders.test.tsx` name "a section outside the six" in a case title only, and
`server/test/single-definition/docs-l0.test.ts` holds a six-joined copy as a control sample.

**Tests that move in wave 2, with the read:**

| Test | What it pins |
|---|---|
| `server/test/docs-shared.test.ts` | The failure-word table: "71 distinct words, 53 ccd and 18 server" becomes 77, 53 and 24 |
| `server/test/docs-policy.test.ts` | The server words, by count |
| `pwa/test/docs-failures.test.tsx` | A sentence row per word |
| `server/test/box-token-census.test.ts` | `DOCS_DOORS` gains the route, and its describe, "twenty-one session-gated doors", becomes twenty-two |
| `server/test/auth-gate.test.ts` | The Docs route count, 21, becomes 22 |

`server/src/auth/gate.ts` carries no count of the Docs routes (a search for `twenty-one` and `21` found none).

**Rules pages and older specs.** No page that the repository's rules hang on says six: neither `CLAUDE.md`,
`README.md` nor any skill. Three older specs state the reversed rule, and each gets one dated amendment line in this
change: the original reader design (§3.1 "Reserved" and its non-goals), the parity spec (the outside-folder wall,
"only the six section directories") and the absent-path fallback spec ("a section of the six"). Other dated plans and
task notes stay as written, as their history. The operator's own instruction file outside this repository also says
the reader renders six sections. Updating it is the operator's job, and wave 4's hand-over note says so.

## 4. The address

This section settles the one Docs address for a programme's list, and what it shows when there is no list to draw.

### 4.1 Options

| Option | Address | Cost | Verdict |
|---|---|---|---|
| A. The programme's folder page | `/docs/<project>/programs/<slug>/` | Once `programs` is a section (N1), the grammar parses it as a path page with a trailing slash, keeps `?ref=`, and `docsPageUrl` writes it back the same. One pure predicate in the reader, `programmePageOf(loc)`, picks out a path page in `programs` whose path is a single segment that is a programme slug, with a trailing slash. It names what the list is: what is in this programme | **Ruled** (N2) |
| B. A new page kind | `/docs/<project>/programme/<slug>` | A new `DocsPageLocation` kind: the parser, `docsPageUrl`, and about 80 to 130 kind branches (§1.2). A reserved second segment must never become a section slug | Rejected: the same meaning, at far more places |
| C. A query key on the project page | `/docs/<project>?programme=<slug>` | `PAGE_KEYS_BY_KIND.project` gains a key, and the project page becomes two views | Rejected: one address, two pages |

With option A, a deeper path in a programme's folder, such as `programs/<slug>/notes/`, stays an ordinary directory
page. The ledger stays at `programs/<slug>.md`, a document page. A programme with no task-note folder still has a list:
the predicate decides before the tree view looks for the directory. The branch fallback never fires for a directory
page, and the slash redirect never fires for a missing one, so the address stays as it is.

### 4.2 What the address does

- **The drawer and the page.** See all is a plain Docs link, so `useTabLink` takes it to the drawer under a session
  screen and to the Docs page elsewhere. Inside the drawer, a row follows the drawer's host. Previous steps back to the
  list (D-9236), and on the page Back does the same.
- **Bookmarks and sharing.** The address names the list. The head's Open in browser carries it, and with it any `?ref=`.
- **`?ref=<branch>`.** The list reads the ledger at that view, drafts included (§5.1). Each row is still marked against
  the default branch.
- **Its name.** The drawer's bar and the page's head show "Programme" and the name built from the slug
  (`shared/api.ts#programmeNameFromSlug`), not the folder's name. The breadcrumbs stay the folder's path.

### 4.3 What it shows when there is no list

The files decide whether a programme has a list. A ledger in the view's listing is a list, whatever the coordination
store says.

| Case | The read answers | The person sees |
|---|---|---|
| A project the reader does not serve | The listing's own failure (`unknown-project` and its family) | Today's failure view, with its words |
| A ledger in the view | A list | The list. When the facts were asked and the server has no row, the head says "This server has no record of this programme." |
| No ledger in the view; the row's home project is another project | `programme-elsewhere`, with that project | One redirect, replacing the history entry, to the home project's address |
| No ledger in the view; the ledger's own lookup, measured and uncut, finds a branch | `no-ledger`, with the branch | One redirect, replacing the entry, to the same address at `?ref=<branch>`. The redirect note says the list is shown from that branch (wave 88's note) |
| No ledger anywhere, measured and uncut, and a row | `no-ledger` | "{Name} has no ledger on the default branch yet, and no branch has one." |
| No ledger anywhere, measured and uncut, and no row | `no-such-programme` | "No programme by this name in {project}." with a link to the project's programmes section |
| No ledger in the view, and the lookup or the facts could not be measured | `programme-unmeasured`, with the word that failed | "Could not check whether this programme has a ledger on another branch or in another project." with Retry |

A row whose home project is null counts as a row of the project asked. A slug recorded under one home and given a
ledger in another project lists in the project where its ledger is, because the files decide first.

## 5. The read

This section gives the read's route, gate, answer, failure words, caps and freshness. Then it states the ledger
convention, writes the set rule as a pure decision, and places each part in a ring and a context.

### 5.1 The route, its gate and its inputs

`GET /api/docs/:project/programme?slug=<slug>[&ref=<branch>]` is registered in `server/src/docs/routes.ts`, beside
`/where`, inside the one Docs plugin.

- **Gate.** It is session-gated when sign-in is armed, like every Docs read. It takes no box token. The Docs marker
  header check and the response headers apply to it.
- **Census.** It joins `DOCS_DOORS` in `server/test/box-token-census.test.ts`, whose docs doors become twenty-two, and
  the Docs count in `server/test/auth-gate.test.ts`, which becomes 22. It is not a box-token lane.
- **Capability.** The read asks `capSupported` for `docs-sections-v3` before any read. A box without the word answers
  `unsupported`. A box whose caps were never measured answers `caps-unknown`.
- **Parse (L1).** `parseDocsApiQuery('programme', …)` admits exactly `slug` and `ref`. Any other key is the existing
  `bad-query` (`why: 'unknown'`). `slug` must pass `isProgramSlug` and must not start with `-`, else `bad-programme`.
  `ref` must pass `parseDocsRef`, else `bad-ref`.
- **One path gate (N18).** Every path the read hands to a show or a lookup passes one L1 function first: the ledger's
  path built from the slug, every entry of the set, and the pinned spec. It is the where route's own rule, moved out of
  `parseDocsApiQuery` into a named function both call: a section that `isDocsSection` admits, a path that
  `isDocsRelPath` admits, and no leading `-`. A path that fails is never handed to ccd. For an entry, it is left out of
  the set and counted under its word in `dropped`. For the pinned spec, the answer says `pin: 'refused'`. Nothing in
  the read throws on a hostile path.
- **The two views (N19, ruled).**
  - *Default view.* One listing, at the default branch, committed. The ledger is shown by the committed pin the
    reader's file page uses (commit, served ref, section, path). The scan of a ledger is memoised by the blob its
    listing entry carries (`DOCS_PROGRAMME_PARSE_MEMO = 16` blobs): a blob never changes, so one version is scanned
    once.
  - *Under `?ref=<branch>`.* A deliberate widening of the agreed rule, which reads the ledger from the default branch:
    a person viewing a branch sees the list that branch's ledger gives. The set and the `list-ref` words are decided on
    that view's effective listing, drafts included: an added or modified draft is present, a deleted one is absent. The
    ledger text comes through the same show the reader's file page uses at that ref, the committed pin or the draft pin
    (branch, head, fingerprint). A draft is not memoised. Whether each entry is on the default branch is decided
    against the default branch's committed listing, so a ref view costs two listings.
- **Flight, lane and cache.**
  - The read joins one flight keyed by node, project, slug, ref and the project's generation.
  - Its own lane jobs are the listings (each through the listing's own flight), one show, and its lookups. Each lookup
    goes through the where read's own flight, lane booking and cache.
  - The ledger's own lookup, made only when the view has no ledger, is separate from the eight entry lookups and does
    not count against them.
  - The entry lookups are issued together; the lane runs two at once and queues the rest. The worst case for one read
    is 11 lane jobs: two listings, one show and eight entry lookups, under the lane's queue of 32. A read that finds no
    ledger makes at most two listings and the ledger's own lookup.
  - A believed answer fills a micro-cache beside the where cache: `DOCS_PROGRAMME_CACHE_MS = 30000`, at most
    `DOCS_PROGRAMME_CACHE_ENTRIES = 64`. A Refresh, which bumps the generation, retires it.
  - A failure is never cached, and neither is an answer with a lookup or a facts read that was not measured.

### 5.2 The answer

The wire types are L0, in `shared/docs.ts`, and the URL is built once, by `docsApi.programme`.

| Field | Meaning |
|---|---|
| `project`, `slug` | The ask, echoed |
| `facts` | What the facts port said, one of five words: `not-asked` (the key heading made it unneeded), `recorded`, `unrecorded`, `unreadable`, `unavailable` (the server has no coordination store) |
| `ledger` | `{ path, served, commit, draft, onDefault }`: the ledger's path in `programs`, the ref and commit it was read at, whether the text was a draft, and whether the default branch has it |
| `keyFrom` | `'heading'` when the `Key documents` heading was found; `'fallback'` when not, and the pin and the plans gave key entries; `'none'` when the fallback found nothing; `'unmeasured'` when the fallback needed the pin and the facts could not be read. With `'unmeasured'` no row is marked key, and the list says the key documents could not be read; it is never an empty key list |
| `pin` | `'not-needed'` (the key heading was found), `'used'`, `'none'` (no pinned spec, or no row), `'refused'` (the pin failed the path gate), or `'unmeasured'` (the facts could not be read) |
| `groups` | In the table's group rank. Each is `{ group, entries }`, and an empty group is left out |
| `count` | Every distinct entry of the set the scan reached, counted whole up to the scan's reference cap |
| `listed` | The entries sent, at most `DOCS_PROGRAMME_MAX_ENTRIES` |
| `bounded` | `{ references, entries, lookups }`: whether the scan stopped at its reference cap (then `count` is "at least"), whether entries were cut, and how many absent entries were left unchecked |
| `dropped` | Counts by word of the references the path gate refused, such as `{ 'bad-path': 1 }` |

Each entry is `{ section, path, title, titleFrom, key, keyRank, where }`:

| Field | Meaning |
|---|---|
| `section`, `path` | The document, as every Docs address names it |
| `title`, `titleFrom` | The row's words. `titleFrom` is `'link'` when they are a link's text, and `'file'` when the reader draws the file-name title (then `title` is null and the reader calls `docTitle`, so the server never restates it) |
| `key`, `keyRank` | Whether it is a key document, and its place among them (the heading's order, or the fallback's: spec, then plan). `null` when not key |
| `where` | What opens it, as one of six words (below) |

`where` is one of these, and none is folded into another:

| Word | When | The row |
|---|---|---|
| `default` | The default branch has it | Opens the default address |
| `list-ref` | The list was read at `?ref=` and that view has it | Opens at the same `?ref=` |
| `branch`, with the branch | The lookup found a branch that has it | Opens at `?ref=<branch>`, and is marked with the branch |
| `nowhere` | The lookup measured every branch, uncut, and none has it | Switched off, with the reason |
| `unchecked` | Past the bound of 8 lookups | Opens the default address. Wave 88's fallback decides at open |
| `unmeasured`, with the failure word | The lookup failed or was cut | Opens the default address, marked "could not be checked" |

### 5.3 Failure words

The read adds six words to `DOCS_FAILURES`, all server words. Every other failure is a word that exists today, passed
through as it came. The parse uses the existing `bad-query` and `bad-ref`.

| Word | Status | When | Retry |
|---|---|---|---|
| `bad-programme` | 400 | The slug fails `isProgramSlug`, or starts with `-` | none |
| `no-such-programme` | 404 | No ledger in the view, no row, and the ledger's own lookup measured every branch, uncut, and found none | manual |
| `no-ledger` | 404 | No ledger in the view and a row; or a measured lookup found one on a branch, which its context names | manual |
| `programme-elsewhere` | 409 | No ledger in the view, and the row's home project is another project, which its context names | none |
| `ledger-too-large` | 413 | The ledger's listed size is over `DOCS_PROGRAMME_LEDGER_MAX_BYTES`, decided from the listing before any show | none |
| `programme-unmeasured` | 503 | No ledger in the view, and the lookup or the facts could not be measured. Its context names the word that failed (`docs-busy`, `git-timeout`, `unsupported` without `docs-where-v1`, a cut lookup, or the facts' `unreadable`) | automatic |

- **Unreadable** answers keep today's words: `caps-unknown`, `unsupported`, `docs-busy`, `git-failed`, `git-timeout`,
  and the listing's and the show's own words.
- **A missing row and an unreadable one stay apart.** `no-such-programme` and "no branch has one" are decided only on a
  measured, uncut lookup and a facts answer that was read. Anything else is `programme-unmeasured`.
- **The count pins.** The failure-word table goes from 71 words (53 ccd, 18 server) to 77 (53 ccd, 24 server), and the
  three tests of §3.3 that pin it move in wave 2.
- **A reader on a server with no programme route.** A newer reader can meet an older server, for example after a
  rollback of the server box with a tab still open. The route then answers the plain 404 `{error: 'not-found'}` with no
  `failure`, as wave 88's `no-docs-route` reads it. The reader's word for this case is `no-programme-route`, beside
  `no-docs-route` in `pwa/src/docs/failures.ts`: "This console's server cannot list a programme's documents yet. Open
  the ledger itself." with a link to the ledger's address.

### 5.4 The ledger convention, and the scanner that reads it

No Markdown library goes on the server (N5, ruled). The server package has none today, the console's parser is
superlinear on hostile input (the review measured `*a_` repeated to 64 KiB at 14.2 s), and an L1 file under
`server/src/docs` may import only from `../shared/`. Instead, a bounded single-pass scanner that ccrc owns reads the
ledger. It is pure and imports nothing.

**The existing owner.** `shared/ledgers.ts#linkCandidates` is the one link scanner in the ledgers module. It finds bare
absolute addresses in an item's plain text. The ledger scanner is legitimately different: it reads Markdown structure
(fences, comments, inline links, code spans, headings, list items) and relative paths, which `linkCandidates` does not
know and its callers must not start to see. Sharing one would change what an operator item's link check finds.
`resolveDocRef` stays the one resolver.

**The grammar, as the ledger convention.** The scanner reads lines. This table is the convention a ledger writer can
rely on.

| Construct | What the scanner does |
|---|---|
| A fenced block: a line of three or more backticks or tildes, indented at most three spaces, up to a line of the same character at least as long | Nothing inside counts |
| An HTML comment: a line holding `<!--` | That line is skipped whole. If it holds no `-->` after the opening, every line up to and including the line that holds `-->` is skipped |
| An inline link, `[text](target)`, opening and closing on one line, not after `!` | Counts. The target is the text up to the first `)`, with no space in it. The text has its backticks and emphasis marks dropped |
| A code span: a run of exactly one backtick, closed by the next run of exactly one backtick on the same line | Counts if its whole text passes the span test below. A span inside a link's text is part of that link and counts once, as the link |
| A level-two heading, `## Key documents`, at the top level (no indent of four, not after `>` or a list marker) | Opens the key section, compared after inline markup and closing `#` marks are stripped and the text trimmed. The first one wins. The key section ends at the next top-level `#` or `##` heading line |
| A list item in the key section: a line starting `-`, `*`, `+` or a number with `.` or `)`, and its indented continuation lines | Its references are key entries, in order. Other lines in the key section are ignored |
| An indented code block: a line indented four spaces or a tab, after a blank line, when the last line before the blank was not a list item or its continuation | Nothing inside counts |

**Known differences from the reader.** None of these counts, though the reader draws some as links:

| Construct | The reader | The scanner |
|---|---|---|
| A reference-style link and its definition, `[a][b]` with `[b]: target` | A link | Not counted (measured: 0 definitions in the ledgers) |
| A link whose text or target crosses a line | A link | Not counted |
| An image, `![a](b)` | An image | Not counted (measured: 0) |
| An autolink, a bare address, raw HTML `<a href>` | A link | Not counted; each is external or HTML |
| A span of two or more backticks | Code | Not counted |
| A setext heading (text underlined with `-`) | A level-two heading | Not a key heading |
| A backslash-escaped bracket or backtick | Literal | May open a link or a span. Its target or text must still pass the reference test |
| Indented code inside nested structures, where CommonMark's rule and the line rule disagree | Code | The line rule decides (measured: all 26 indented reference lines are list continuations) |

**The span test, and one reference function (N20).** `ledgerReference(slug, ref)` takes `{ form: 'link', target, text }`
or `{ form: 'span', text }` and answers a `{ section, path, text }` or nothing.

- A span's whole text, with no space at either end, must be a section folder of the six, then one or more segments.
  No segment is empty, `.` or `..`, and none holds a space, `#`, `?`, `:`, `*`, `[`, `]`, `{`, `}` or `,`. A span that
  fails is not a reference.
- A span that passes has each segment percent-encoded, then becomes a target relative to the ledger's folder
  (`../../../` and the encoded path, since the ledger sits three folders down). Encoding keeps the text literal:
  `docs/superpowers/specs/a%20b.md` names a file called `a%20b.md`, never `a b.md`.
- A link's target goes as written. Both forms then go through `resolveDocRef({ section: 'programs', path: slug +
  '.md' }, target)`, so the grammar, the climb check and the section match are one code path.
- A `doc` answer in one of the six sections passes one predicate, `isListedDocument(path)`: the content class is
  `markdown` or `html` (`md`, `markdown`, `html`, `htm`, any case). Task notes pass the same predicate. Then the path
  gate of §5.1.
- A span carries no text, so it takes the file-name title.
- The cases are pinned in one table: a whole path; a path with a line number (`x.md:12`); a fragment (`x.md#a`); a glob;
  a brace glob (`docs/superpowers/specs/{a,b}.md`); two paths joined by a comma; a command (`cat x.md`); `%20` in a
  name; a `..` segment; `x.MD` and `y.htm` as a link and as a span; a path outside the six sections; a path in the
  programmes folder; a leading `-` in a name; a span inside a fenced block, an HTML comment and an indented block; a
  span inside a link's text; and the same path twice, as a link and as a span, which collapse to one entry with the
  first link's text.

**The bound.** The scanner reads each character a fixed number of times: once to split lines, once to build each
line's next-bracket, next-parenthesis and next-space tables from the end, and once each for the backtick runs and the
link pass, which jump forward through those tables and never step back. Its stated bound is at most 4 steps per
character plus 1 per line, and the tests pin the step count, not a time:

| Input | Size | Steps per character | Time (recorded, not pinned) |
|---|---|---|---|
| `*a_` repeated | 2 MiB | at most 4.0 | 20 ms |
| `[a](` repeated | 2 MiB | at most 4.0 | 33 ms |
| 2,000 levels of nested list items, each with a link and a span | 2 MiB | at most 4.0 | 40 ms |
| One line of `[` | 2 MiB | at most 4.0 | 11 ms |
| One line of `` `a `` | 2 MiB | at most 4.0 | 119 ms |
| The largest real ledger | 832,888 characters | at most 4.0 | 36 ms |

The times are a prototype's in plain Node, recorded in the task note. The scan also stops at
`DOCS_PROGRAMME_MAX_LINKS` references, and the answer says so.

**The set, as a pure decision.** The rule of §1.3 is one function, `programmeDocSet`, in a new L1 module,
`server/src/docs/programmeSet.ts`. It imports only `../shared/` and the scanner, and takes everything as values:

```
programmeDocSet({
  slug,
  references,                 // the scanner's output, memoised by blob in the default view
  viewListing,                // entries of the view: the default, or the ref view with drafts
  defaultListing,             // the default branch's committed entries (the same array in the default view)
  pin: { specPath } | 'not-needed-yet' | 'unmeasured' | 'none',
}) -> { entries, groups, count, keyFrom, pinNeeded, absent, dropped, bounded }
```

The route calls it once. When it answers `pinNeeded` (no key heading), the route asks the facts port and calls it once
more with the pin. The decision never asks for anything itself.

```mermaid
flowchart TD
  T["Ledger text"] --> SC["ledgerScan: one pass, by lines<br/>skips fences, comments, indented code"]
  SC --> R1["A link on one line: target and text"]
  SC --> R2["A one-backtick span: its whole text"]
  R2 --> S{"Span test: a section folder,<br/>clean segments?"}
  S -- "no" --> X["Not counted"]
  S -- "yes" --> R3["Segments encoded, written<br/>relative to the ledger's folder"]
  R1 --> REF["ledgerReference: resolveDocRef<br/>from programs/slug.md"]
  R3 --> REF
  REF --> F{"doc in the six sections,<br/>isListedDocument?"}
  F -- "no" --> X
  F -- "yes" --> GATE{"The path gate:<br/>no leading hyphen"}
  GATE -- "no" --> DR["dropped, by word"]
  GATE -- "yes" --> U["The set, fragment stripped,<br/>duplicates collapsed"]
  SC --> K{"A top-level level-two heading,<br/>Key documents?"}
  K -- "yes, the first" --> KH["Its list items' references, in order"]
  K -- "no" --> KF["The pinned spec, gated, then the<br/>newest referenced plan"]
  KH --> U
  KF --> U
  N["The view's listing: programs/slug.md<br/>and isListedDocument under programs/slug/"] --> U
  U --> G["Groups by the table's rank,<br/>key rows first"]
  G --> W["Each entry checked: default, list-ref,<br/>or absent for the lookups"]
```
*Figure 3. The set decision. The scanner finds the links and the code spans and skips what the reader draws as code. A
whole-path code span becomes the same reference a link would be, so both forms go through one function,
`ledgerReference`, and the reader's one resolver, `resolveDocRef`, from the ledger's own place, which needs the ledger
to be in a section. Every path then passes the one path gate. The decision ends by marking each entry against the
listings; the route then looks up the absent ones.*

- **The text of a link** is its plain text, with markup dropped, control characters removed and whitespace collapsed,
  cut to `DOCS_PROGRAMME_TITLE_MAX_CHARS = 200`. An empty text has no title of its own.
- **The date in a file name** is read by one function. `docTitle` moves from `pwa/src/docs/docsTree.ts` to
  `shared/docs.ts` (L0), and the reader imports it from there, so the server's "newest plan" and the reader's date label
  are one rule.
- **The order within a group.** Key rows come first, in key order, then the rest in the section's listing order
  (Specs and Plans newest first, the others alphabetical). In Notes, the ledger comes first, then the task notes.
- **The pinned spec** is a repository path. Only a `specs` path is ever pinned (`isSpecPath`). It becomes
  `{ section: 'specs', path }` by removing the section's folder, and then passes the path gate like every other path.
- **A symlinked entry** is listed, as the tree view lists it, and the reader's own refusal answers when it is opened
  (`symlink-in-path`, `not-a-file`).

### 5.5 Rings and contexts

Every new part is in the Docs context, C9, except the one read of `programs`. That stays with `CoordStore`, its one
owner, in C5.

| Part | File | Ring | Context |
|---|---|---|---|
| The section row, the table of section words, `docSectionTakesComments`, the answer types, the caps, the new words, `docsApi.programme`, `docTitle`, `isListedDocument` | `shared/docs.ts` | L0 | Shared kernel (Docs vocabulary) |
| `programmeKeyDocs` | `shared/docs.ts` | L0 | Shared kernel |
| The query parse, the path gate, and the cache key | `server/src/docs/policy.ts` | L1 | C9 |
| The scanner, `ledgerScan` | `server/src/docs/ledgerScan.ts` (new; imports nothing) | L1 | C9 |
| `programmeDocSet` and `ledgerReference` | `server/src/docs/programmeSet.ts` (new; imports `../shared/` and `./ledgerScan.js`) | L1 | C9 |
| `DocsProgrammeFacts`, declared by its consumer | `server/src/docs/ports.ts` | L2 | C9 |
| The facts read: one `SELECT homeProject, specPath FROM programs WHERE slug = ?` that keeps "no row" apart from "a row with no home" | `server/src/coord/ledgersStore.ts`, beside `goalsFor` | L3 | C5 |
| Wiring the facts function into the Docs plugin | `server.ts`, through `composeDocs`, beside the Docs settings functions | L5 | K |
| The route: parse, gate, cache, flight, then the decision and the lookups | `server/src/docs/routes.ts` | L4 | C9 |
| The client method | `pwa/src/lib/api.ts` | L3 | K |
| `programmePageOf`, the rows' words, `no-programme-route` | `pwa/src/docs/programmeList.ts` (new), `pwa/src/docs/failures.ts` | L1 | C9 |
| The list view | `pwa/src/docs/ProgrammeListView.tsx` (new), mounted by `DocsScreen` | L4 | C9 |

The two new server files each need a role in both copies of `DOCS_RING_ROLES`
(`server/test/single-definition/docs-ring.test.ts` and `server/test/rings/ring.ts`, held equal by
`server/test/outward-edges.test.ts`), both as L1. The L1 rule there admits imports from `../shared/` only, so the role
table gains the one named sibling import, `./ledgerScan.js`, for `programmeSet.ts`.

**How the Docs context asks for the pinned spec (N4).** The port is declared in `ports.ts` by its consumer, the Docs
route. It answers one of four things:
- `{ state: 'recorded', homeProject, specPath }`, where a null `homeProject` counts as the project asked;
- `{ state: 'unrecorded' }`;
- `{ state: 'unreadable' }`;
- `{ state: 'unavailable' }`, when `server.ts` builds the Docs plugin with no coordination store. This is the port's
  default, as `DOCS_SETTINGS_UNAVAILABLE` is the settings port's. It decides as `unrecorded` does, since no store can
  name another home or a pin, and the answer's `facts` word keeps it apart.

It is wired as the Docs settings reach `coord.db` today: `server.ts` passes a plain function over `CoordStore` to
`composeDocs`. So nothing writes a second copy of the pin, and the Docs plugin adds no value import of a coordination
module. The alternative, falling back on the ledger alone with the newest linked spec as key, was weighed and rejected.
Most ledgers link nothing (§1.2), so for most programmes it would find no key spec at all.

### 5.6 Caps

Each cap is a literal of its own in `shared/docs.ts`, never an alias of a neighbour.

| Cap | Value | What the person sees at it |
|---|---|---|
| `DOCS_PROGRAMME_LEDGER_MAX_BYTES` | 2 MiB (the largest ledger today is 833,407 bytes) | `ledger-too-large`: "This programme's ledger is larger than Docs reads for a list ({size}). Open the ledger itself." with a link to it |
| `DOCS_PROGRAMME_MAX_LINKS` | 5,000 references (links and code spans) scanned | The list, and one line: "Only the first 5,000 links and paths in the ledger were read." The count then reads "at least" |
| `DOCS_PROGRAMME_MAX_ENTRIES` | 500 entries sent | The list, and "Showing 500 of {count}." Key entries are sent first |
| `DOCS_PROGRAMME_MAX_KEY` | 50 key entries | Key entries past 50 are listed, not marked key |
| `DOCS_PROGRAMME_MAX_LOOKUPS` | 8 entry lookups per read, key entries first | Past 8, rows are `unchecked` and open the default address |
| `DOCS_PROGRAMME_TITLE_MAX_CHARS` | 200 | The title ends with an ellipsis, and the row's details carry the path |
| The read's own deadline | The show's and each lookup's, as today | A lookup that runs out is `unmeasured` |

The ledger cap equals the show's cap for a document today, so `ledger-too-large` is decided from the listing before a
show that would refuse anyway. A ledger listed with no size falls to the show's own refusal.

### 5.7 Freshness

The answer is as fresh as the listing it was read from. It carries no clock of its own beyond `cacheAgeMs`, as the
where read's answer does.

- **The list page** is a path page, so `DocsHead` draws its usual truth line above the list: the served ref, its short
  commit and the fetch's age. Refresh is the existing project refresh, which bumps the generation and so retires the
  cached answer.
- **The card** shows no time. Its See all opens the list, which shows it.

## 6. The list

This section says what a person sees, at a desk, at 900 px and on a phone, in the drawer and on the page. The list is
drawn by the tree view's rows, so there is one row renderer.

### 6.1 Rows and marks

- **A group heading** is the group's word from the table of section words and its count.
- **A row** is `DocLinkRow`: the title, its date label when the file name has one, and badges. Its details (the row's
  `title`) carry the path.
- **The key mark** is a badge with the word "Key", never a colour alone. Key rows lead their group.
- **A row not on the default branch** carries a badge "on {branch}" and opens at that branch's `?ref=`. An `unchecked`
  row carries "not on the default branch" and opens the default address, where wave 88's fallback takes over. An
  `unmeasured` row carries "not on the default branch; other branches could not be checked".
- **A switched-off row** (`nowhere`) is `docs-row docs-row-off` with its note: "Not on any branch of this repository."
  It is not a link and takes no focus. Screen readers read its note.
- **The count** heads the list: "{count} documents · {k} key", with "Showing {listed} of {count}" when cut, and "at
  least {count}" when the scan stopped at its cap.

### 6.2 Sketches

```text
Desk, 1280 px, on the Docs page
┌──────────────────────────────────────────────────────────────────────────────┐
│ ‹ project-a › Programmes › Programme a      default · 1a2b3c4 · fetched 2 min │
│ 23 documents · 3 key                                                          │
│                                                                               │
│ Specs 6                                                                       │
│   Docs programme documents          2026-12-03   Key                          │
│   Docs absent path branch fallback  2026-12-02                                │
│   Old idea                          2026-11-02   not on the default branch    │
│ Plans 4                                                                       │
│   Docs programme documents          2026-12-04   Key   on ws/a                │
│ Notes 13                                                                      │
│   Programme a (the ledger)                       Key                          │
│   w94 programme documents design                                              │
│ Vision 1                                                                      │
│   A missing page        Not on any branch of this repository.  (switched off) │
└──────────────────────────────────────────────────────────────────────────────┘
```
*Sketch 1. At a desk the list sits in the reader's text column, under the head. A row's marks follow its date on the
same line.*

```text
900 px, in the drawer                      Phone, 390 px, in the drawer (at rest)
┌──────────────────────────────────────┐   ┌──────────────────────────┐
│ Programme a      Expand    Close ✕   │   │ ░ session (dimmed)       │
│ ‹ Previous                           │   ├━━━━━━━━ handle ━━━━━━━━━━┤
│ ‹ programs › programme-a/ · 1a2b3c4  │   │ Programme a  Expand  ✕   │
│ 23 documents · 3 key                 │   │ ‹ programs › programme-a │
│ Specs 6                              │   │ 23 documents · 3 key     │
│   Docs programme documents  Key      │   │ Specs 6                  │
│   2026-12-03                         │   │   Docs programme         │
│   Docs absent path branch …          │   │   documents              │
│ Plans 4                              │   │   2026-12-03 · Key       │
│   Docs programme documents  Key      │   │ Plans 4                  │
│   2026-12-04 · on ws/a               │   │   …                      │
└──────────────────────────────────────┘   └──────────────────────────┘
```
*Sketch 2. Narrower, the date and the marks wrap under the title, as a tree row already wraps. In the drawer, Previous
sits under the bar when there is a step back (D-9236). The list scrolls inside the drawer's body.*

### 6.3 Empty, failed and loading

| State | What shows |
|---|---|
| Loading | The tree view's loading state |
| A list with only the ledger | The Notes group with one row, and a note under the count: "The ledger names no documents yet." |
| `keyFrom: 'none'` | No row is marked key, and no sentence is added: the card shows its own empty state |
| `keyFrom: 'unmeasured'` | No row is marked key, and one line under the count: "The key documents could not be read. Retry to check again." |
| `pin: 'refused'` | One line under the count: "This programme's pinned spec has a path Docs does not open." |
| Any failure | `DocsFailureView`, with its Retry where the word's retry class has one, and the words of §4.3 for the new words |
| `no-programme-route` | The sentence of §5.3, with the ledger's link |
| A list from a branch | The wave 88 redirect note above the list |

### 6.4 Keyboard and focus

Row order and keys are the tree view's rules, unchanged. Every row that opens is a link in the tab order, a
switched-off row is not, and Enter on a row follows it. Group headings are headings (`h2`) for screen-reader
navigation, not tab stops. In the drawer the order is the bar, Previous, the head, then the list (§6.3 of the drawer
spec).

**Returning to the list is new behaviour (N21).**
- *In the drawer.* When a row is opened, the row's address is kept in that history entry's state record
  (`drawerSetState`). On Previous, the list focuses that row; if the row is gone, it focuses the list's heading. Today
  Previous focuses the panel, so this is new, and wave 3 builds it.
- *On the standalone page.* On Back, focus goes to the list's heading. Restoring the opened row there is Later.

## 7. What the card receives

This section is the card's interface only. The card itself belongs to the desktop polish programme.

- **The call.** The card calls the same read, `docsApi.programme(project, slug)`, through `pwa/src/lib/api.ts`. The
  project is the programme's home project, else the session's own project. A `programme-elsewhere` answer names the
  right one, and the card asks again once.
- **What it reads.** A small L0 helper, `programmeKeyDocs(answer)`, returns every key entry, in `keyRank` order, and
  takes no count. Each key entry carries its group, in plain words: whether it is a spec, a plan or a note, which is the
  group word the list shows. Each also carries its title, its `where` word and its address built by `docsPageUrl`. The
  helper returns the answer's `count` and `keyFrom` beside them. How many the card shows is the card's own decision.
- **See all.** Its address is `docsPageUrl({ kind: 'path', project, section: 'programs', path: slug, dirSlash: true,
  ref: null, … })`, which the helper also returns.
- **When there is nothing.** On a failure word, or with `keyFrom` `'none'` or `'unmeasured'`, the card decides its own
  empty or failed state. The read never answers an empty success for a failure.

## 8. Security and privacy

A ledger is text a session wrote, on any branch. The read treats it as data and acts only on what the scan, the
resolver, the path gate and the listing prove.

| The read never | Wall |
|---|---|
| Reads a path outside the seven sections | A link or span reaches the set only through `resolveDocRef`, whose `doc` arm requires a section folder and the path grammar. A `repo`, `external`, `refused` or `self-contained` answer is dropped |
| Hands ccd a path that could read as a flag | Every path, the ledger's path from the slug and the pinned spec included, passes the one path gate (§5.1) before any show or lookup. A leading `-` answers a failure word or a `dropped` count; nothing throws |
| Follows a link off the repository | External links are not counted, and nothing fetches a URL |
| Reads a file because a link or a code span names it | A reference becomes an entry only through the resolver, the path gate and a match in the listing. The only ccd calls the read makes are the listings, the ledger's show by the reader's own pin, and the bounded lookups |
| Stalls the server on hostile text | The scanner is linear, with a stated bound of 4 steps per character plus 1 per line, pinned on hostile inputs and on the largest real ledger. No Markdown library runs on the server |
| Passes raw HTML to the reader | Titles are plain text drawn through React. A link's markup is dropped by the scanner, and raw HTML contributes no link |
| Runs on unbounded input | The ledger's size is checked from the listing before the show. References, entries, key entries, lookups and titles are each capped (§5.6) |
| Reveals more than the reader does | Every entry is a file the view lists, or a branch name the where read would answer to the same session (accepted in wave 88, E9) |
| Accepts a comment on a ledger | `docSectionTakesComments` is asked by every comment door and by the Comment mount (§3.2) |

**The repository is public.** This spec names no private thing. Its sketches use `project-a`, `programme-a` and
`ws/a`. The read sends nothing outside the console and the fleet box.

## 9. Delivery

This section gives the build waves a plan would have, the order of the two boxes, what each wave proves, and what is
left out on purpose.

```mermaid
flowchart LR
  W1["Wave 1: the seventh section<br/>table, gate by word, comments off,<br/>ccd row and word, doctor"] --> W2["Wave 2: the read<br/>scanner, decision, port,<br/>route, words, caps"]
  W2 --> W3["Wave 3: the list<br/>folder page predicate,<br/>view, focus, browser proof"]
  W3 --> W4["Wave 4: the hand-over<br/>programmeKeyDocs and the<br/>card's interface note"]
  S["Server box moves first"] -.-> W1
  F["Fleet box moves second"] -.-> W1
```
*Figure 4. Four build waves, in order. Wave 1 is the only one that touches the fleet box, and its first rollout moves
the server box first. Waves 2 to 4 are the server's and the reader's. The card's own work is the desktop polish
programme's, after wave 4.*

| Wave | What lands | What it proves |
|---|---|---|
| 1. The seventh section | The `DOC_SECTIONS` row and the table of section words; `docSectionTakesComments` and its two callers; `DOCS_SECTION_GATED` by word; ccd's parity line, `docs-sections-v3` and doctor's list; the Settings sentence; every file and test of §3.3 | The parity test is green. A ledger and a task note open on the Docs page. A box without the word answers `unsupported` for `programs`. A `programs` path is refused `section-no-comments` at each comment door, and a ledger page draws no Comment action, with a mutation-table row that goes red when either caller stops asking. An operator item with a code-host link to a ledger is refused `outside-doc-link`, by a test, as one line of this row |
| 2. The read | L0 types, caps and the six words; the scanner; `programmeDocSet`; the path gate as one function; the facts port, its read and its wiring; the route, its census rows, flight and cache; `no-programme-route` | Every rule of §1.3 is pinned as a case of the pure decision, with the span table of §5.4. The scanner's step bound is pinned on the five hostile inputs and the largest real ledger. Every failure word is pinned apart, including `programme-unmeasured` for an unmeasured lookup and for unreadable facts. A leading `-` in a slug, an entry and a pin answers a word and never throws. Both views are pinned, a draft ledger under `?ref=` included. The lookup bound is pinned. The no-row count of §1.2 is measured on the server box and recorded |
| 3. The list | `programmePageOf`, `ProgrammeListView`, the words, the bar's name, the drawer's focus record | Jsdom cases for each `where` word and each state of §6.3, and a browser run at 1280, 900 and 390 px in the drawer and on the page: open a row, then Previous back to the list with focus on that row, in the drawer |
| 4. The hand-over | `programmeKeyDocs`, and a note for the desktop polish coordinator with the interface of §7 and the operator's instruction-file line | The helper's cases. The card's own wave proves the card |

**Box order: server box first (N13, ruled).** An older server refuses a listing that names a section it does not know
(§1.1), and the listing is not gated by any capability word. So a new ccd that lists `programs` would turn every
listing of every project with a programmes folder into a malformed answer until the server moved. A new server over an
old ccd is safe: the old ccd lists six sections, and the new server answers `unsupported` for `programs`. The ledger
carries two constraints from this:
- The first rollout that carries wave 1 is `--server-first`, whichever tag it is.
- A rollback below wave 1 takes the fleet box below wave 1 before the server box.

Nothing on the wire changes number, and `FLEET_PROTO` does not move.

**Left out on purpose.**
- The card itself.
- Highlighting a heading on arrival.
- Comments on a ledger: refused by `docSectionTakesComments` in this delivery.
- Editing the ledger template to carry `Key documents`, which is the coordinator skill's file.
- Titles from a document's first heading (ruled Later, §1.3).
- A listing check that skips an entry of an unknown section instead of refusing the whole listing (Later).

## 10. Decisions

These are proposed by this design, except those marked as ruled. The set rule itself was agreed before it (§1.3) and is
not in this table.

| # | Decision | Options considered | Proposed, and why | Status |
|---|---|---|---|---|
| N1 | Serving the programmes folder | A seventh section; the read only; move ledgers; a hidden section | A seventh section: rows must open in place, and it adds no verb and no second way to open a document | Proposed |
| N2 | The list's address | The folder page; a new page kind; a query key | The folder page, valid once `programs` is a section (N1) | Agreed |
| N3 | Where the set is decided | A server read over existing reads; a new ccd verb; the browser | The server, in L1: one owner for the card and the list | Proposed |
| N4 | How Docs learns the pinned spec | A consumer port wired over CoordStore; an import; the ledger alone | The port, asked only when needed, with four states. The ledger alone finds no key spec for most programmes | Proposed |
| N5 | Finding links | A CommonMark library; a scanner ccrc owns; the ccd helper | A bounded single-pass scanner, pure, no imports, linear and pinned | Agreed |
| N6 | A row's title with no link text | The file-name title; a batched heading read; learned headings | The file-name title, with no new verb; a heading read by blob is Later | Agreed |
| N7 | Rows not on the default branch | 8 lookups and the rest unchecked; a lookup each; none | 8 lookups, key rows first. Past the bound, wave 88 decides when the row is opened | Proposed |
| N8 | Where key rows go | First in their group with a Key badge; a lead group repeating them | First in their group: no row twice | Proposed |
| N9 | Caching | A 30 s micro-cache and a scan memo by blob; none | Both: a list opened twice reads once, and a committed ledger is scanned once per version | Proposed |
| N10 | Outside folders | The same seven sections; a flag that keeps six | The same seven: one table. A registered folder then shows its programmes folder | Proposed |
| N11 | The section's capability | A new word; reusing the old one | `docs-sections-v3`, and doctor checks it: an older ccd already says v2 | Proposed |
| N12 | Which references count | Markdown links only; whole-path code spans too | Both, through one function: 37 of 40 ledgers link nothing | Agreed |
| N13 | Box order | Fleet first; server first; an earlier tolerance release | Server first, with the two carried constraints | Agreed |
| N14 | What a document is | Markdown and HTML; every file the reader opens | Markdown and HTML by content class, one predicate for links, spans and task notes | Proposed |
| N15 | A link into the programmes folder | Not counted; counted | Not counted: the agreed rule names the six sections | Proposed |
| N16 | Comments on a ledger | Refused by a predicate; accepted; left to the run tie | Refused by `docSectionTakesComments`, asked by every door and the mount | Agreed |
| N17 | Section words and group order | One L0 table; a group list beside `DOC_SECTIONS` | One table keyed by section, with the tree's label and the list's group | Agreed |
| N18 | Hostile paths | One path gate for every path; per-caller checks | One gate, the where route's rule, before any show or lookup | Agreed |
| N19 | The ledger under `?ref=` | Read at the view, drafts included; always the default branch | At the view: a deliberate widening, with two listings | Agreed |
| N20 | The span test | One predicate and encoded segments; the span as a URL | Clean segments, encoded, then the one resolver and the content class | Agreed |
| N21 | Focus on Previous | The opened row, kept in the history entry; the panel | The opened row in the drawer, else the list's heading; the page focuses the heading | Agreed |

## 11. Promise delta

This section is the design's Promise change, in the grammar the review judge parses.

```promise-delta
none - design of a reading surface of the native Docs reader programme; it ships no behaviour, and the build pull requests carry any Promise change
```

## Where things stand

**Agreed**
- The shape: one in-app Docs address for a programme's list, which the drawer opens like any other, and one server
  read that the card and the list both ask.
- The owner: the Docs context on the server.
- The set rule of §1.3, as agreed between the two coordinators on 2026-12-03, with its two additions of the same day: a
  whole-path code span counts as a link (N12), and a row with no link text takes the file-name title (N6).
- Fix round 1 rulings (2026-12-03): the folder page as the address (N2); server first, with its two carried
  constraints (N13); no Markdown library, a bounded scanner (N5); no ledger comments, by a predicate (N16); the ledger
  read at a `?ref=` view (N19); one path gate (N18); the files decide, the row enriches (N4); focus on Previous as new
  behaviour (N21); one table of section words (N17); the card's helper returns every key entry (§7).

**Waiting on you**
- Nothing.

**Later**
- Titles from a document's first level-one heading: a batched read by blob, behind its own capability word. It is
  later because no listing reads a heading today, and one per row would cost a show each (159 files in one folder).
- The `Key documents` heading in the ledger template, which is the coordinator skill's file.
- A highlight on the heading a link arrives at.
- Comments on a ledger, routed by programme.
- On the standalone page, restoring focus to the row that was opened.
- A listing check that skips an entry of an unknown section instead of refusing the listing, after which a later
  section could roll in either order.
- The operator's own instruction file names six sections. Updating it is the operator's job.
