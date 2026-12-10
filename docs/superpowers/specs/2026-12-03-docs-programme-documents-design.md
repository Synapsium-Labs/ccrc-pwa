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
  No new ccd verb is needed for it. Build 1 edits 17 source files and 34 test files, 31 suites and three helpers (§3.3; measured at its tip, amended in build 1). Ledgers take no
  section comments in this delivery, and one predicate enforces that (N16).
- **The two boxes may move in either order (N13).** The fleet box answers the seventh section only to a caller that
  asks for it, with an added argument on its three listing reads, and the server asks only behind the capability word.
  An old server gets today's six sections from a new fleet box, and a new server asks an old fleet box nothing new. Both
  orders and both rollbacks are safe, and wave 1 proves each of the four pairings.
- **The listing decides the page (N2, N23).** The address is the programme's folder page,
  `/docs/<project>/programs/<slug>/`, which the grammar parses once `programs` is a section. A ledger in the view makes
  it the programme list. Files under the folder with no ledger keep it the ordinary directory page. The ledger template
  is never a programme.
- **The read (N3, N4).** `GET /api/docs/:project/programme?slug=<slug>` is composed on the server from reads that exist
  today: one or two listings, one show of the ledger, and bounded branch lookups. It asks in a fixed order, and the first
  match answers: the view, then the default branch's listing, then the ledger's branch lookup, and the programme's row in
  the coordination store only after that lookup measured nothing. The row only enriches.
- **The ledger is scanned, not parsed (N5).** A pure scanner that ccrc owns reads the ledger's lines in one pass each,
  with a stated linear bound. It counts inline links and whole-path code spans and skips fenced blocks and HTML
  comments. No Markdown library goes on the server. The ledger convention the scanner reads is a table in §5.4, with
  the known differences from the reader.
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
| Sourced | The console's section words | `pwa/src/docs/docsTree.ts#SECTION_LABEL`, `#SECTION_ORDER`, `SECTION_LABEL_ONE` | Three hand tables keyed by section: the label (`specs`, `plans`, `design`, `conventions`, `vision`, `promise`), the noun of one, and the listing order (`specs` and `plans` newest first, the others alphabetical). |
| Sourced | The fleet's parity copy | `ccd/ccd`, the Docs helper's `SECTIONS` line | One line, compared with the table by `server/test/docs-parity.test.ts`. `LS_SECTION_BYTES` and `TREE_SECTION_ORDER` derive from it. |
| Sourced | A later section's gate | `server/src/ccdargv.ts#DOCS_SECTIONS_CAP` (`docs-sections-v2`), `server/src/docs/policy.ts#DOCS_SECTION_GATED`, `server/src/docs/ccdsource.ts#readDocs` | `vision` and `promise` came with one word. The server names either section to ccd only on a box that lists the word; on any other box the answer is `unsupported`. The gate holds a boolean per section, not a word per section. It covers show, log, where and range. The three listing reads name no section, so they are not gated. The outside-folder file reads (show, prepare and range, through `readFolder`) ask only for `docs-folders-v1`, so they are not gated either. |
| Sourced | An old server and an unknown section | `server/src/docs/policy.ts#entryOk`, `#treeShapeOk`, `#folderEntryOk` | A listing entry whose section fails `isDocsSection` is refused, and one refused entry makes the whole listing a malformed answer. The outside-folder listing does the same. The index check accepts any row object, and the console counts only the sections it knows. This is why wave 5b rolled server first (its plan, ruling A23). |
| Sourced | The agent's grants | `agent/src/whitelist.ts#REQUIRED_VERB_FLAG`, `#isExecAllowed` | A ccd grant is a verb and its one required flag (`docs-tree --project`, `docs-index --all`, `docs-folder-read --label`). Tokens after that prefix are not constrained by the agent; ccd checks its own argument surface. |
| Sourced | The listing argv | `server/src/ccdargv.ts`, `CCD_ARGV.docsTree`, `docsIndex`, `docsFolderRead` | `docs-tree --project P [--ref R]`, `docs-index --all`, `docs-folder-read --label L --op tree`. ccd's `docs-index` takes exactly `--all` today. |
| Sourced | The page grammar | `shared/docs.ts#parseDocsPage`, `#docsPageUrl` | `/docs/<project>/<section>/<path>`, with a trailing slash for a directory, and `ref`, `at`, `view`, `frame` and `variant` keys. A second segment that is not a section is `bad-section`, so `/docs/<project>/programs/<slug>/` is `bad-section` today. |
| Sourced | The breadcrumbs | `pwa/src/docs/DocsHead.tsx#docsCrumbs` | Docs, the project, the section's label, then each segment of the path as written. |
| Sourced | Relative links | `shared/docs.ts#resolveDocRef` | Resolves a link written in a document at `(section, path)` in repository path space, and answers `doc`, `repo`, `external`, `fragment`, `self-contained` or `refused`. It needs the linking document to be in a section. |
| Sourced | A document | `shared/docs.ts#contentClass` | `md` and `markdown` are `markdown`, `html` and `htm` are `html`, in any case. |
| Sourced | The listing | `shared/docs.ts#DocsTreeOk`, `#DocsEntry` | One `docs-tree` read lists every entry of every served section at one commit. A committed entry carries its blob; a draft carries its state and a fingerprint. It carries no text of any file. |
| Sourced | The draft rule | `shared/docs.ts#entryView`, `#admitDraft` | The one owner of what a row of a ref view is: whether it is listed, what it opens (`draft`, `committed`, `none`) and the pin a read of it uses (a blob, a fingerprint, or a stat pin read by range). A deleted or type-changed draft stays listed and opens the committed side; a draft overlays only under one trusted holder whose HEAD is the served commit. |
| Sourced | The show | `server/src/ccdargv.ts`, `CCD_ARGV.docsShowCommitted` and `docsShowDraft` | A committed show is pinned by commit, served ref, section and path. A draft show is pinned by branch, head and fingerprint. No show by blob exists. A draft with a stat pin is read by range (`pwa/src/docs/useDocsVisit.ts`). |
| Sourced | Titles in listings | `pwa/src/docs/docsTree.ts#docTitle` | Every listing draws a title from the file name: the date prefix becomes its own label, and dashes become spaces. No listing reads a heading. |
| Sourced | The tree view's rows | `pwa/src/docs/DocsTreeView.tsx#DocLinkRow`, `#RowButton`, `#DirRow` | A link row with a title, a date label and a badge. A switched-off row (`docs-row docs-row-off` with a note) already exists for an absent section. |
| Sourced | The branch lookup | `GET /api/docs/:project/where` (wave 88) | Which branches carry one path, or `skipped: 'default-carries'` when a fresh read of the default branch has it (`shared/docs.ts`, the where answer). Session-gated, behind `docs-where-v1`, with a 30 s micro-cache keyed by the project's generation. Its parse refuses a path that starts with `-` (`server/src/docs/policy.ts#parseDocsApiQuery`), because `CCD_ARGV.docsWhere` throws on one. A reader that meets a server with no where route says `no-docs-route` (`pwa/src/docs/branchFallback.ts#WhereWord`, a local mapping). |
| Sourced | The read lane | `server/src/docs/policy.ts#DOCS_LANE_QUEUE` | Two jobs run at once, 32 wait, and a job waits at most 10 s before `docs-busy`. |
| Sourced | The drawer | `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/drawerDocsHost.ts`, `pwa/src/docs/docsDrawerHistory.ts#drawerSetState` | The drawer opens at any in-app Docs address, follows links inside itself, and has a Previous control (D-9236). `drawerSetState` writes the current history entry's state record. On Previous today, focus goes to the panel. |
| Sourced | Section comments | `server/src/coord/docCommentsPolicy.ts#parseDestinationQuery`, `#parseSendBody`; `pwa/src/docs/comments/commentWords.ts#commentOffer`; `shared/refusal.ts#DOC_COMMENT_REFUSALS` | The destination read and the send admit any `isDocsSection`. `commentOffer` (L1) decides whether the Comment action is offered, from a place, a path, a size and the body; `DocCommentsMount` only calls it. Each refusal word has one status: `not-markdown` is 400. |
| Sourced | Other scanners in the shared kernel | `shared/ledgers.ts#linkCandidates`, `shared/itemText.ts`, `shared/docHeadingLines.ts#sourceLines` | `linkCandidates` finds bare absolute addresses in an item's plain text. `itemText` projects an item's Markdown to plain words for summaries. `sourceLines` splits a text into lines by the parser's line model (`\r\n`, `\r`, `\n`). |
| Sourced | A programme's facts | `programs` in `coord.db`: `slug`, `homeProject`, `specPath`; `shared/api.ts#ledgerPath`; `shared/ledgers.ts#isProgramSlug`, `#isSpecPath` | The ledger is `docs/superpowers/programs/<slug>.md`. The pinned spec is a `specs` path or null, and the home project is a project name or null. The table is keyed by slug alone. `isProgramSlug` admits `TEMPLATE`, the template's name, which no code names as a constant (one comment in `server/src/coord/routes.ts` names the file). |
| Sourced | Docs settings reach `coord.db` | `server/src/server.ts`, the `composeDocs` call; `server/src/docs/routes.ts`, the settings port | `server.ts` passes two plain functions over `CoordStore` to `composeDocs`, or none when the server has no coordination store, and the route then answers `DOCS_SETTINGS_UNAVAILABLE`. The port is declared in `routes.ts`. `routes.ts` already type-imports one coordination port (`DocsPinnedRead`). |
| Sourced | A recorded non-goal | `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`, §3.1 "Reserved" | "`docs/superpowers/programs/` is not a section: programme ledgers are not addressable (non-goal)." This spec reverses that, and the older spec gains a dated amendment line with wave 1's build (§3.3). |

### 1.2 What was measured (2026-12-03, this repository at `2d3b20f98c`)

Each count names its method here, so a reader can check it from this spec. The task note with the scripts' description
lands with wave 1's build.

| Measure | Value | Method |
|---|---|---|
| Ledgers (`docs/superpowers/programs/*.md`, the template included) | 40 | A file listing |
| Markdown links in all ledgers | 41, in 3 ledgers. 37 ledgers have none | Inline links outside fenced blocks and HTML comments |
| The native Docs reader ledger | 459,392 bytes, 38 Markdown links, of which 5 point into a section | The same |
| The two largest ledgers | 833,407 and 800,006 bytes, with no Markdown links; the largest is 832,888 characters | Byte and character counts |
| Lines in all ledgers, and the longest line | 47,873 lines (`wc -l`); 15,327 characters | Line and character counts |
| Task-note folders | 9, holding 365 Markdown files. The largest holds 159. One, `coordinator-advisor/`, has no ledger beside it | A file listing |
| Ledgers with a `Key documents` heading | 0 | A search for the heading |
| Whole-path code spans | 324 occurrences, 210 distinct paths, 204 of them present on `main`, in all 40 ledgers. The native Docs reader ledger has 35, desktop polish 12, overlord 6 and kit 7 | One-backtick spans on one line, outside fenced blocks and HTML comments, whose whole text is a section folder, then segments with no space, `#`, `?`, `:`, `*`, `[`, `]`, `{`, `}` or `,`, ending in `.md`, `.markdown`, `.html` or `.htm` in any case. The first draft's 218 used an earlier test |
| What a line scanner meets | 0 images, 0 reference definitions, 6 lines with `][`, 1 reference inside a fence, 0 inside HTML comments, 26 indented reference lines, all of them list continuations | The same scan |
| The scanner's grammar against a Markdown library (the review's comparison) | 329 references and 219 distinct per ledger under both; 0 lost, 0 extra | The review ran the grammar of §5.4 and the first draft's library over all 40 files |
| Programme ledgers with a row | At least 12 of the 39 (the template has none) have a pinned spec, so a row. For the other 27 the goals read (`shared`'s `goalsFor` through `ccrc-api goals show`) answers the same shape for a programme with no row as for a row with no pin, no goals and no modifications | One goals read per slug. Wave 2's worker measures the rest through the server's own read and records it |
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
    names the six sections. So a ledger or a task note is never a key entry.
  - *Reading:* of two links to one path, the first in document order gives the text. A code span inside a link's text
    is part of that link, so it is one entry.
- **The groups.** These go by path. A spec is under Specs and a plan under Plans. The ledger and its task notes are
  under Notes. A document in any of the other four sections is under that section's group word (§3.2).
- **The key documents.**
  - They come from the ledger's level-two heading whose text is exactly `Key documents`. Only one counts, and the first
    wins. *Reading:* the text is compared after inline markup is stripped, and only a heading at the top level counts,
    not one inside a list item or a quote.
  - The key entries are the Markdown links, or the whole-path code spans, in that heading's list items, up to the next
    heading of level one or two (*reading*: the agreed text says level two; a level-one heading ends it too). Plain
    lines there are ignored, so the group always comes from the path, never from a label.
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
  deliberate widening (§5.1). *Ruled in fix round 3:* the mark and the opening are two facts. Every entry carries
  `onDefault`, one of `yes`, `no` or `unmeasured` (the default branch's listing could not be read, never folded into
  either), and a row whose `onDefault` is `no` is marked in any view, a row the ref view lists included (§5.2, §6.1).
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
  D --> Q{"The view's listing:<br/>a ledger, or only files?"}
  P --> Q
  Q -- "only files under the folder" --> DIR["The ordinary directory page,<br/>no programme read"]
  Q -- "a ledger, or nothing" --> V["The programme list"]
  V --> R["GET /api/docs/:project/programme?slug="]
  C -->|"key documents and the count"| R
  R --> A["The answer: groups, entries,<br/>count, key, where each opens"]
  A --> L["Rows: Specs, Plans, Notes, others"]
  L -->|"a row: open in place"| O["The document, in the same host"]
  O -->|"Previous or Back"| V
```
*Figure 1. One address, two hosts, one read. See all is an ordinary Docs link, so the drawer opener catches it inside a
session and the page takes it anywhere else. The view's listing decides the page: files under the programme's folder
with no ledger keep the ordinary directory page. Otherwise the folder page draws the list, a row follows its document in
the same host, and the drawer's Previous (or the page's Back) returns to the list.*

```mermaid
sequenceDiagram
  participant W as Reader or card
  participant S as Docs route (L4)
  participant T as Listing and show (L3, ccd)
  participant X as Branch lookup (wave 88)
  participant F as Programme facts port (L2)
  participant Y as Scan and set decision (L1)
  W->>S: GET programme?slug=s
  S->>S: the gate: slug and every path, then the micro-cache
  S->>T: the view's listing (default, or the ref view)
  opt under ?ref= only
    S->>T: the default branch's listing
  end
  alt the view lists the ledger
    S->>T: show the ledger, by entryView's pin
    S->>Y: the ledger's lines, scanned, references and listings
    opt no Key documents heading
      S->>F: facts for s: the pin, if home is null or this project
    end
    Y-->>S: entries, groups, key, absent paths
    S->>X: at most 8 absent paths, key ones first
    X-->>S: a branch, default-carries, none, or unmeasured
  else under ?ref=, the default branch lists it
    S-->>W: no-ledger, the default branch has it
  else neither
    S->>X: the ledger's own lookup
    X-->>S: a branch, default-carries, none, or unmeasured
    opt measured, uncut, and none
      S->>F: facts for s: another home, or no row?
    end
  end
  S-->>W: one answer
```
*Figure 2. The read, in order, first match winning. The files decide first: the view's listing, then under `?ref=` the
default branch's listing, then the ledger's own lookup. The facts port is asked for the pin when the ledger has no key
heading, or, when there is no ledger, only after the lookup measured every branch and found none. Under `?ref=` there
are two listings; in the default view there is one. The lookups of absent entries are bounded, and a path past the
bound is marked unchecked rather than looked up.*

## 3. The programmes folder: a seventh section

This section weighs how the ledger and the task notes become servable, counts by search what each option touches,
says how the seventh section crosses the wire, and names the rules and tests that say "six".

### 3.1 Options

The Notes rows must open their document in place, in the drawer and on the page. Whatever serves the list must
therefore also serve the files.

| Option | What it is | Places it touches | Verdict |
|---|---|---|---|
| A. A seventh section | `programs: 'docs/superpowers/programs'` in `DOC_SECTIONS`, its parity copy in ccd, and a new capability word | 17 source files and 34 test files in wave 1, measured at build 1's tip (§3.3). No new verb and no new route to open a file. Every Docs read, the tree view and `resolveDocRef` take it from the table | **Chosen** |
| B. Serve the folder only through the new read | A new ccd verb reads the ledger and lists the folder, and the server serves those bytes through the new route | A new verb with its capability, whitelist row and argv builder; a route that serves files beside the existing `file` route; and a page kind for a note that has no section, which reaches about 80 to 130 kind branches (§1.2) | Rejected: a second way to open a document |
| C. Move ledgers into an existing section | For example under `plans/` | Every ledger, `ledgerPath`, the coordinator and worker skills, the ledger guard and every brief that names a ledger path | Rejected: a migration out of proportion |
| D. A seventh section left out of listings | Option A plus a flag that keeps `programs` off the index and the project page | Option A, plus a second rule in the index and the project page | Rejected: a hidden section is a second mechanism. A ledger is a document of the repository like a spec |

### 3.2 What the seventh section is

- **Its slug and folder.** Slug `programs`, folder `docs/superpowers/programs`. It goes last in `DOC_SECTIONS`, so the
  order of the other six does not move.
- **One table of section words (N17).** A new L0 table in `shared/docs.ts`, keyed by `DocSectionSlug`, holds each
  section's words and the facts this delivery needs per section. The first three columns of the six existing rows are
  today's words and order exactly as `docsTree.ts` has them. The `programs` row's words are new, lowercase like the
  others. The list-group column is the only new vocabulary.

  | Section | Label | One | Order | List group | Group rank | Takes section comments |
  |---|---|---|---|---|---|---|
  | `specs` | specs | spec | newest-first | Specs | 1 | yes |
  | `plans` | plans | plan | newest-first | Plans | 2 | yes |
  | `programs` | programmes | programme | alphabetical | Notes | 3 | no |
  | `product-design` | design | design | alphabetical | Design | 4 | yes |
  | `conventions` | conventions | convention | alphabetical | Conventions | 5 | yes |
  | `vision` | vision | vision | alphabetical | Vision | 6 | yes |
  | `promise` | promise | promise | alphabetical | Promise | 7 | yes |

  `SECTION_LABEL`, `SECTION_LABEL_ONE` and `SECTION_ORDER` in `pwa/src/docs/docsTree.ts` derive from it. The tree and
  the breadcrumbs call the folder "programmes", and the programme list calls the same section "Notes". Both words come
  from this one table. The answer's group order is its rank column, and the order within a group is its order column,
  so the server and the console read one table.
- **Its capability word, `docs-sections-v3`.** ccd echoes it in `ccd caps` beside `docs-sections-v2`.
  - `DOCS_SECTION_GATED` becomes a table of the word each section needs: `null` for the first four, `docs-sections-v2`
    for `vision` and `promise`, and `docs-sections-v3` for `programs`.
  - `docsSectionsServed` asks for the word of the section it is given, rather than one fixed word.
  - The outside-folder file reads (show, prepare and range, `readFolder`) ask the same gate as the project reads, so a
    box without the word answers `unsupported` for a `programs` file in a folder, never a `bad-section` refusal.
  - Doctor's list of Docs capability words, `CCRC_DOCTOR_DOCS_CAPS` in `ccd/ccrc-doctor-checks`, gains the word, so a
    fleet box without it is reported. `server/test/docs-parity.test.ts` holds that list equal to the server's constants.
- **The seventh section only to a caller that asks (N13).** The wire rule is additive, and absence permits. ccd's three
  listing reads take one added argument, `--sections v3`:
  - `docs-tree --project P [--ref R] [--sections v3]`;
  - `docs-index --all [--sections v3]`;
  - `docs-folder-read --label L --op tree [--sections v3]`.

  Without the argument, a new ccd lists, counts and walks exactly today's six sections. With it, it adds `programs`.
  The seventh section keeps the six older sections' contract (2026-12-04, build 2, measured against the real ccd for
  build 1's review): in an outside folder, a programmes folder that is a symlink fails the whole seven-section walk
  (`symlink-in-path`, naming no path), as any of the six would, and the same folder asked without the argument lists
  its six as before; in a project, a committed symlink at the programmes folder does not fail the listing, which shows
  the `programs` row as `not-a-directory` with a count of 0, as it shows any of the six. An unreadable folder was not
  measured.
  The server adds the argument only when `capSupported` finds `docs-sections-v3`, so it never sends it to an older
  ccd, which would refuse it as a usage error. The reads that name a section (show, log, where, range, and the
  outside-folder show, prepare and range) need no argument: the server names `programs` only behind the same word.
  - *Measured:* the agent's grants are prefixes (`docs-tree --project`, `docs-index --all`, `docs-folder-read
    --label`), and the added tokens sit after them, so the agent admits them with no change, and no new verb is
    needed. `server/test/whitelist-subset.test.ts` stays green for the same reason.
  - The index takes the argument too, for the new console over an old server over a new fleet box: that server never
    sends the argument, so the new fleet box counts six and the new console lists no project for a seventh section its
    server cannot open. (An older console counts only its own six sections on a ready row, so a seventh count alone
    would not mislead it.)
  - The project tree's, the outside-folder tree's and the index's flight keys, and the index micro-cache's key
    (`server/src/docs/cache.ts`), gain the sections word, so an answer read before the word was measured is never
    served as the seven-section one.
- **Section comments (N16).** Ledgers and task notes take no section comments in this delivery. A mechanism enforces
  it, not a sentence: one L0 predicate, `docSectionTakesComments(section)`, reads the table's last column.
  - The destination read (`parseDestinationQuery`) asks it of the parsed section. The send (`parseSendBody`) asks it
    once, of the parsed pin's section, after the pin parse. Each refuses a `programs` path with a new word,
    `section-no-comments`, whose status is 400, as its nearest sibling refusal `not-markdown` has. The other doors need
    no check: they act on comments that exist.
  - The Comment offer's L1 decider, `commentOffer`, takes the predicate's answer for the page's section in its input
    (`sectionTakesComments`) and offers nothing when it is false. The mount, `DocCommentsMount`, asks the predicate of
    the opened file's own pin and passes the answer (amended in build 1, D-9300: `DocsHead` is not edited); the mount
    decides nothing.
  - `commentWords.ts`'s sentence table gains the word's sentence: "Programme ledgers and task notes do not take
    comments."
  - Without the predicate, a ledger would offer Comment; the send would be refused on the default branch only by
    accident (`document-unowned`), and on a branch view the run tie would deliver it. Wave 1 adds a mutation-table row
    whose test goes red when either door or `commentOffer` stops asking. Ledger comments routed by programme are Later.
- **Outside folders (N10).** A registered outside folder shows the same seven sections when the server asks for them.
  This changes what a registration shows: a folder that holds `docs/superpowers/programs` will show its ledgers and
  task notes, which it does not today. The folder read's wall stays "section directories only", now seven of them, and
  the Settings sentence that describes it changes with it.
- **The Docs index.** `hasDocs` (`pwa/src/docs/DocsIndexView.tsx`) and the index's newest-per-section rows
  (`DOCS_INDEX_NEWEST_PER_SECTION`) count every served section. So the index will list a project whose only documents
  are in its programmes folder. That is intended.
- **Item links (accepted).** `shared/ledgers.ts#segmentsNameADocument` derives from `DOC_SECTIONS`, so
  `linksDocumentOutside` will refuse an operator item that carries a code-host link to a ledger (`outside-doc-link`),
  as it refuses one to a spec today. That is accepted. Wave 1 adds a test for it and says so in one line.

### 3.3 Places that pin six, recounted by search on 2026-12-03

The method: a search of `shared`, `server/src`, `pwa/src` and `ccd` for literal tables keyed by `DocSectionSlug`
(`Record<DocSectionSlug`), for objects that name `'product-design'` and `promise` together, for the capability word
`docs-sections-v2`, for "six" within a few words of "section", and for the callers of the functions wave 1 changes
(`commentOffer`, the three listing builders, the three listing flight keys and the index cache); then the same over
`server/test`, `pwa/test` and `pwa/browser`; then every hit read, and each kept only if wave 1 changes it or it goes red.
Fix round 3 added the outside-folder tree's flight key, the index cache and the outside-folder file reads' gate.

**Source, 17 files edited by wave 1** (18 by the design's search; build 1 edits 17, D-9300):

| File | What changes |
|---|---|
| `shared/docs.ts` | `DOC_SECTIONS` gains `programs`; the table of section words and `docSectionTakesComments`; the comments that say six (on `DOC_SECTIONS`, on the listing's served sections and on the index row's counts) |
| `shared/refusal.ts` | `section-no-comments: 400` in `DOC_COMMENT_REFUSALS` |
| `shared/ledgers.ts` | Its comment on `DOC_SERVER_SECTION` ("the Docs reader's four, and two more"), and the redundant `vision` and `promise` it adds by hand, removed |
| `ccd/ccd` | The helper's `SECTIONS` line; `--sections v3` on `docs-tree`, `docs-index` and `docs-folder-read --op tree`; the `ccd caps` echo of `docs-sections-v3`; two comments of the outside-folder read that say six |
| `ccd/ccrc-doctor-checks` | `CCRC_DOCTOR_DOCS_CAPS` gains `docs-sections-v3` |
| `server/src/ccdargv.ts` | The new word's constant, beside `DOCS_SECTIONS_CAP`; the three listing builders take the sections word |
| `server/src/docs/policy.ts` | `DOCS_SECTION_GATED`, now a word per section; `docsTreeFlightKey`, `docsIndexFlightKey` and `docsFolderTreeFlightKey` gain the sections word |
| `server/src/docs/ccdsource.ts` | `docsSectionsServed`, by section; the listing reads pass the sections word their caps allow; `readFolder`'s show, prepare and range ask the section's word |
| `server/src/docs/cache.ts` | The index micro-cache's key takes the sections word beside the node |
| `server/src/docs/routes.ts` | The three flight-key call sites and the index cache's; each request reads the sections word once and hands that value to the key and to the reader (D-9299) |
| `server/src/docs/ports.ts` | The two listing readers and the folder tree reader take the sections word (D-9299); its comment on six |
| `server/src/coord/docCommentsPolicy.ts` | The destination read and the send ask `docSectionTakesComments` |
| `pwa/src/docs/docsTree.ts` | `SECTION_LABEL`, `SECTION_LABEL_ONE` and `SECTION_ORDER` derive from the L0 table; its comment on six |
| `pwa/src/docs/comments/commentWords.ts` | `CommentOfferInput` gains `sectionTakesComments`; `commentOffer` reads it; the new word's sentence |
| `pwa/src/docs/comments/DocComments.tsx` | `DocCommentsMount` asks `docSectionTakesComments` of the opened file's own pin and hands the answer to `commentOffer`, at both of `DocsHead`'s mounts, which are not edited (D-9300) |
| `pwa/src/fleet/settingsText.ts` | The outside-folders sentence: "only the six docs sections of each" becomes "only the docs sections of each" |
| `pwa/src/docs/FolderPages.tsx` | Comments that say six |

That is 17 rows over 17 paths. Sixteen files change code or an operator-facing sentence, and one,
`pwa/src/docs/FolderPages.tsx`, changes only a comment (amended in build 1: the design counted 18 paths, with
`DocsHead.tsx` and with `ports.ts` as a comment only; D-9299 and D-9300).

**Tests build 1 changed** (regenerated 2026-12-04 from build 1's merged diff: 34 test paths, 31 suites and three
helpers; the list the design's search predicted differed, and this is what the build touched):

| Test | What it pins |
|---|---|
| `server/test/docs-shared.test.ts` | `programs` the seventh section, last; the table of section words, ranks 1 to 7; `docSectionTakesComments` |
| `server/test/docs-grammar.test.ts` | `DOCS_SECTION_RE_BODY` as the seven joined |
| `server/test/docs-url.test.ts` | Its bad-section rows use a name that is not a section, since `programs` now is one |
| `server/test/docs-parity.test.ts` | ccd's sections against the v3 gate, and the doctor's Docs capability words, five, equal to the server's constants |
| `server/test/ccdCapTokens.ts` and `server/test/ccd-archive.test.ts` | The known capability words, `docs-sections-v3` among them |
| `server/test/capsupported.test.ts` | `docs-sections-v3` spelled once in `server/src`, and refused on no evidence |
| `server/test/ccd-docs-tree.test.ts` | Without `--sections` the six; with `--sections v3` `programs` last, counted, with its ledger and task note |
| `server/test/ccd-docs-folder-read.test.ts` | The same two cases for the outside-folder tree walk |
| `server/test/ccd-docs-index.test.ts` | `ccd caps` lists `docs-sections-v3`; an index row's six keys without the argument, seven with it |
| `server/test/docsIndexFixtures.ts` | The capability words its fixtures carry |
| `server/test/ccrc-doctor-caps-reader.test.ts` and `server/test/ccrc-doctor-exposure.test.ts` | The doctor's Docs capability words: a list without `docs-sections-v3` warns and names it |
| `server/test/docs-sections-v3.test.ts` (new) | The pairing: each listing's argv with and without the word, the gate of each section, and the outside-folder reads' `unsupported` for a `programs` file on a box without the word |
| `server/test/whitelist-subset.test.ts` | The three listing argvs end `--sections v3` for v3 and carry no such flag for base |
| `server/test/docs-policy.test.ts` | `DOCS_SECTION_GATED` by section; the tree, index and folder tree keys differ for base and v3 |
| `server/test/docs-cache.test.ts` | The index cache keyed by node and sections word |
| `server/test/docs-routes.test.ts` | Each request reads the sections word once and hands it to the key and the reader (D-9299) |
| `server/test/docs-source.test.ts`, `server/test/ccd-can-sites.test.ts`, `server/test/ran-arm-sites.test.ts` | The readers' calls take the sections word |
| `server/test/docs-headers.test.ts` | Its untouched-cache check reads the index cache with the sections word |
| `server/test/consolidationCensus.ts` | Its rows that pin the text of the three listing calls in `ccdsource.ts` |
| `server/test/secret-mask.test.ts` | The outside-folder tree's exempt reason no longer says six |
| `server/test/doc-comments-destination.test.ts`, `server/test/doc-comments-send.test.ts`, `server/test/doc-comments-envelope.test.ts` | A `programs` path refused `section-no-comments` at the destination read and the send; the envelope's table is the sections that take comments |
| `server/test/review-shared.test.ts` | A ledger or task note draft may be shared for review like any Docs document |
| `server/test/single-definition/roster-bash.test.ts` | The program-ledger guard admits `DOC_SECTIONS`' one row |
| `pwa/test/docs-tree.test.ts` | The labels: today's six and "programmes" |
| `pwa/test/docs-screen.test.tsx` | One section row per section the tree carries; a tree without the seventh draws six |
| `pwa/test/docs-sections.test.tsx` | An index row with the seventh section counts it last |
| `pwa/test/docs-comments-words.test.ts` | `commentOffer` offers nothing in a section that takes no comments |
| `pwa/test/docs-programs-section.test.tsx` (new) | The project page lists the programmes row last, and a ledger and a task note open |

Read and left alone, because they stay true: `server/test/ccd-docs-where.test.ts` and `pwa/test/docs-folders.test.tsx`
name "a section outside the six" in a case title only (`server/test/docs-policy.test.ts` does too, but it moves in wave
1 for its flight keys, above);
and `server/test/single-definition/docs-l0.test.ts` holds a six-joined copy as a control sample.

**Tests that move in wave 2, with the read:**

| Test | What it pins |
|---|---|
| `server/test/docs-shared.test.ts` | The failure-word table: "71 distinct words, 53 ccd and 18 server" becomes 77, 53 and 24 |
| `server/test/docs-policy.test.ts` | The server words, by count |
| `pwa/test/docs-failures.test.tsx` | A sentence row per word |
| `server/test/box-token-census.test.ts` | `DOCS_DOORS` gains the route, and its describe, "twenty-one session-gated doors", becomes twenty-two |
| `server/test/auth-gate.test.ts` | The Docs route count, 21, becomes 22, and `ROUTES.length` becomes one more, with its note (measured at build 2's base: 395 becomes 396) |
| `server/test/single-definition/docs-ring.test.ts` and `server/test/rings/ring.ts` | `DOCS_RING_ROLES` gains `ledgerScan.ts` and `programmeSet.ts`, both L1, in both copies, which `server/test/rings/outward-edges.test.ts` holds equal |
| `server/test/secret-mask.test.ts` | An exempt row for `/api/docs/:project/programme`, by the Docs reads' own reason: "repository content (a ledger's paths and link text, which the file read already serves, and the pinned spec's path after the path gate), not session text" |

`server/src/auth/gate.ts` carries no count of the Docs routes (a search for `twenty-one` and `21` found none). Wave 2
also edits two source tables that are closed over `DocsFailure`, so each new word needs a row: the status table,
`DOCS_FAILURE_HTTP` in `server/src/docs/policy.ts`, and the failure sentences, `DOCS_FAILURE_SENTENCE` in
`pwa/src/docs/docsText.ts`, which takes the base sentence of §5.3.

**Rules pages and older specs.** No page that the repository's rules hang on says six: neither `CLAUDE.md`,
`README.md` nor any skill. Three older specs state the reversed rule, and each gains one dated amendment line with wave
1's build, so its sentence becomes true when the code does: the original reader design,
`docs/superpowers/specs/2026-10-01-native-docs-reader-design.md` (its non-goals and §3.1 "Reserved"), the parity spec,
`docs/superpowers/specs/2026-11-18-native-docs-parity-design.md` (the outside-folder wall, "only the six section
directories"), and the absent-path fallback spec,
`docs/superpowers/specs/2026-12-02-docs-absent-path-branch-fallback-design.md` ("a section of the six"). Other dated plans and
task notes stay as written, as their history. The operator's own instruction file outside this repository also says
the reader renders six sections. Updating it is the operator's job, and wave 4's hand-over note says so.

## 4. The address

This section settles the one Docs address for a programme's list, how the listing decides which page it is, and what
it shows when there is no list to draw.

### 4.1 Options

| Option | Address | Cost | Verdict |
|---|---|---|---|
| A. The programme's folder page | `/docs/<project>/programs/<slug>/` | Once `programs` is a section (N1), the grammar parses it as a path page with a trailing slash, keeps `?ref=`, and `docsPageUrl` writes it back the same. One pure predicate in the reader, `programmePageOf(loc, listing)`, decides it from the view's listing (§4.2) | **Ruled** (N2) |
| B. A new page kind | `/docs/<project>/programme/<slug>` | A new `DocsPageLocation` kind: the parser, `docsPageUrl`, and about 80 to 130 kind branches (§1.2). A reserved second segment must never become a section slug | Rejected: the same meaning, at far more places |
| C. A query key on the project page | `/docs/<project>?programme=<slug>` | `PAGE_KEYS_BY_KIND.project` gains a key, and the project page becomes two views | Rejected: one address, two pages |

### 4.2 The listing decides the page (N23)

`programmePageOf(loc, listing)` reads a path page in `programs` whose path is a single segment with a trailing slash,
and the view's listing the page already has:

1. The segment is the template's name, `TEMPLATE` (`PROGRAMME_TEMPLATE_SLUG`, a new L0 constant beside
   `isProgramSlug` in `shared/ledgers.ts`, since no code names it today), or is not a programme slug: the ordinary
   directory page. The read refuses the template's name too, with `bad-programme`.
2. The view lists `programs/<slug>.md` (by `entryView`, §5.1): the programme list.
3. The view lists files under `programs/<slug>/` and no ledger: the ordinary directory page. No programme read is
   issued. Today `coordinator-advisor/` is such a folder.
4. Neither: the programme list, whose read answers one of the rows of §4.3.

A deeper path, such as `programs/<slug>/notes/`, stays an ordinary directory page, and the ledger stays at
`programs/<slug>.md`, a document page. The branch fallback never fires for a directory page, and the slash redirect
never fires for a missing one, so the address stays as it is.

- **The drawer and the page.** See all is a plain Docs link, so `useTabLink` takes it to the drawer under a session
  screen and to the Docs page elsewhere. Inside the drawer, a row follows the drawer's host. Previous steps back to the
  list (D-9236), and on the page Back does the same.
- **Bookmarks and sharing.** The address names the list. The head's Open in browser carries it, and with it any `?ref=`.
- **`?ref=<branch>`.** The list reads the ledger at that view (§5.1). Each row is still marked against the default
  branch, by its `onDefault` word, which the default branch's listing decides (§5.2): a row the view lists and the
  default branch lacks opens at the `?ref=` and is marked "not on the default branch".
- **Its name.** The drawer's bar and the page's head show "Programme" and the name built from the slug
  (`shared/api.ts#programmeNameFromSlug`). The bar's name is `drawerTitle`'s (`pwa/src/docs/docsDrawerWords.ts`), which
  decides from the address alone today; wave 3 hands it `programmePageOf`'s answer, so a folder with notes and no
  ledger keeps its directory name. The breadcrumbs are `docsCrumbs`' as today: Docs, the project, "programmes",
  then the slug as written. (2026-12-04, build 3, D-9362: the drawer's bar reads the name alone, and the list's own
  heading reads the name with a small "Programme" above it, on the page and in the drawer, so the drawer says
  "Programme" once, under its bar.) (2026-12-08, review 5055, D-9362 amended by the coordinator's ruling, a reversible call: on a programme's page in the drawer, at every
  width, line one is the head's own line, which draws the last crumb, the slug as written, as on every other listing. The
  programme's name is the list's heading below the head, "Programme" above the name. `drawerTitle`'s answer, the name,
  feeds the drawer's dialog name only, which is not drawn.)

### 4.3 What the read answers, first match from the top

The read asks in this order, and the first row that matches answers. So a ledger found on a branch here wins, by
construction, over a row that names another home.

| # | Case | The read answers | The person sees |
|---|---|---|---|
| 1 | A project the reader does not serve, or the view's listing fails | The listing's own failure (`unknown-project` and its family). A failed default listing under `?ref=` is not this row: it makes `onDefault` `unmeasured` (§5.2) | Today's failure view, with its words |
| 2 | The view lists the ledger and it opens by a show pin | A list | The list. When the facts were asked and the server has no row, the head says "This server has no record of this programme." |
| 3 | The view lists the ledger and it opens only by a stat pin | `programme-unmeasured`, why `stat-pin` | "This branch's ledger is a draft Docs could not fingerprint, so it cannot be read for a list. Open the ledger itself." with a link to it |
| 4 | The view lists the ledger and it opens nothing | `no-ledger`, why `opens-none`. No lookup, no redirect | "This branch lists the ledger, but it cannot be opened here ({reason})." |
| 5 | Under `?ref=`, the view lacks the ledger and the default branch's listing has it | `no-ledger`, why `default-has`. No lookup, no redirect | "The default branch has this programme's ledger; this branch does not." with a link to the default view |
| 6 | The ledger's own lookup names a branch, even if it was cut. Of several, the first with an address wins, as wave 88 picks | `no-ledger`, why `branch`, with the branch | One redirect, replacing the history entry, to the same address at `?ref=<branch>`. The redirect note says the list is shown from that branch (wave 88's note). When the branch is the ref already in view (its listing is older than the lookup), no redirect: "This branch has the ledger now. Refresh to list it." with Refresh. A page reached by a redirect answers this row without redirecting again: "{branch} has this programme's ledger." with a link to the same address at that branch. The ref-in-view arm is checked first, so that sentence is for a branch other than the one in view (2026-12-08, review 4839 F2; as built, `programmeList.ts#programmeFailureView`) |
| 7 | The lookup answers that the default branch carries the ledger (`default-carries`) | `no-ledger`, why `default-carries` | In the default view: "The default branch has this ledger now. Refresh to list it." with Refresh. Under a branch view: row 5's sentence, "The default branch has this programme's ledger; this branch does not.", with a link to the default view and no Refresh |
| 8 | The lookup could not be measured (it failed, ran out, was cut and found nothing, or the box lacks `docs-where-v1`) | `programme-unmeasured`, with the lookup's word | "Could not check whether this programme has a ledger on another branch." with Retry |
| 9 | Measured, uncut, none; the facts name a home in another project | `programme-elsewhere`, with that project | One redirect, replacing the entry, to the home project's address. The `?ref=` is dropped: a branch belongs to one project. A page reached by a redirect answers this row without redirecting again: "This programme lives in {project}." with a link to its address. The redirect writes wave 88's note, which only marks the landing page as reached by a redirect: row 9 has no note sentence of its own (2026-12-08, review 4839; as built, `programmeList.ts#ProgrammeRedirect`) |
| 10 | Measured, uncut, none; a row whose home is null or this project | `no-ledger`, why `none` | "{Name} has no ledger on the default branch yet, and no branch has one." |
| 11 | Measured, uncut, none; no row, or no coordination store configured | `no-such-programme` | "No programme by this name in {project}." with a link to the project's programmes section |
| 12 | Measured, uncut, none; the store failed to read | `programme-unmeasured`, why `facts` | "Could not check whether this programme lives in another project." with Retry |

A slug recorded under one home and given a ledger in another project lists in the project where its ledger is, because
row 2 comes first.

## 5. The read

This section gives the read's route, gate, answer, failure words, caps and freshness. Then it states the ledger
convention and the scanner, writes the set rule as a pure decision, and places each part in a ring and a context.

### 5.1 The route, its gate and its inputs

`GET /api/docs/:project/programme?slug=<slug>[&ref=<branch>]` is registered in `server/src/docs/routes.ts`, beside
`/where`, inside the one Docs plugin.

- **Gate.** It is session-gated when sign-in is armed, like every Docs read. It takes no box token. The Docs marker
  header check and the response headers apply to it.
- **Census.** It joins `DOCS_DOORS` in `server/test/box-token-census.test.ts`, whose docs doors become twenty-two, and
  the Docs count in `server/test/auth-gate.test.ts`, which becomes 22 (`ROUTES.length` 396 with build 2's read,
  2026-12-04; the total moves with every route other waves add). It is not a box-token lane.
- **Mask.** It is exempt from the session-text mask, by the Docs reads' own reason: its answer is repository content (a
  ledger's paths and link text, which the file read already serves, and the pinned spec's path after the path gate),
  not session text. Its row joins `server/test/secret-mask.test.ts` in wave 2.
- **Capability.** The read asks `capSupported` for `docs-sections-v3` before any read. A box without the word answers
  `unsupported`. A box whose caps were never measured answers `caps-unknown`. The route asks it through the node's lanes,
  `DocsNodeLanes.sectionsV3()`, which answers `supported`, `unsupported` or `caps-unknown` from `docsSectionsV3Word` in
  `server/src/docs/ccdsource.ts` (2026-12-04, build 2, D-9302).
- **Parse (L1).** `parseDocsApiQuery('programme', …)` admits exactly `slug` and `ref`. Any other key is the existing
  `bad-query` (`why: 'unknown'`). A `slug` that is not a string is `bad-programme`. `ref` must pass `parseDocsRef`, else
  `bad-ref`. The slug's grammar is the set decision's slug gate (`programmeSlugGate`, `server/src/docs/programmeSet.ts`),
  which the route asks right after the parse and before any read: `slug` must pass `isProgramSlug`, must not be
  `PROGRAMME_TEMPLATE_SLUG` and must not start with `-`, else `bad-programme` (2026-12-04, build 2, D-9301: the parser
  imports `shared/docs.ts` alone, and the programme grammar is `shared/ledgers.ts`'s).
- **One path gate (N18).** One L0 function in `shared/docs.ts`, `docsLookupPlace(section, path)`, built from the parts
  already there: `isDocsSection`, `isDocsRelPath`, and no leading `-`. The where route's parser calls it in place of its
  own check, so the rule has one owner. Every path the programme read hands to a show or a lookup passes it first: the
  ledger's path built from the slug, every entry of the set, and the pinned spec. The decision calls it for the entries
  and the pin; the route calls it for the ledger's path. A path that fails is never handed to ccd. For an entry, it is
  left out of the set and counted under its word in `dropped`. For the pinned spec, the answer says `pin: 'refused'`.
  Nothing in the read throws on a hostile path.
- **The two views (N19).** Presence and the ledger's pin come from the one owner of the draft rule,
  `entryView(e, drafts, mode)`, never a restatement of it.
  - *Default view.* One listing, at the default branch, committed. The ledger is shown by the committed pin the
    reader's file page uses (commit, served ref, section, path). The scan of a ledger is memoised by the blob its
    listing entry carries (`DOCS_PROGRAMME_SCAN_MEMO = 16` blobs): a blob never changes, so one version is scanned
    once.
  - *Under `?ref=<branch>`.* A deliberate widening of the agreed rule, which reads the ledger from the default branch:
    a person viewing a branch sees the list that branch's ledger gives. An entry is present when `entryView(e, drafts,
    'ref')` lists it. The ledger's text comes through the pin `entryView` answers: a committed blob by the committed
    show, a draft fingerprint by the draft show (branch, head, fingerprint). A stat pin, a draft the listing could not
    fingerprint and that the file page reads by range, answers row 3 of §4.3; a listed ledger that opens nothing
    answers row 4. A draft is not memoised. Whether each entry is on the default branch is decided against the default
    branch's committed listing, so a ref view costs two listings.
- **Flight, lane and cache.**
  - The read joins one flight keyed by node, project, slug, ref and the project's generation.
  - Its own lane jobs are the listings (each through the listing's own flight), one show, and its lookups. Each lookup
    goes through the where read's own flight, lane booking and cache.
  - The ledger's own lookup, made only when neither listing has the ledger, is separate from the eight entry lookups
    and does not count against them.
  - The entry lookups are issued together; the lane runs two at once and queues the rest. The worst case for one read
    is 11 lane jobs: two listings, one show and eight entry lookups, under the lane's queue of 32. A read that finds no
    ledger makes at most two listings and the ledger's own lookup.
  - A believed answer fills a micro-cache beside the where cache: `DOCS_PROGRAMME_CACHE_MS = 30000`, at most
    `DOCS_PROGRAMME_CACHE_ENTRIES = 64`. A Refresh, which bumps the generation, retires it.
  - A failure is never cached, and neither is an answer with a lookup, a facts read or a default listing that was not
    measured.

### 5.2 The answer

The wire types are L0, in `shared/docs.ts`, and the URL is built once, by `docsApi.programme`.

| Field | Meaning |
|---|---|
| `project`, `slug` | The ask, echoed |
| `facts` | What the facts port said, one of five words: `not-asked` (the key heading made the pin unneeded), `recorded`, `unrecorded`, `unreadable`, `unavailable` (the server has no coordination store) |
| `ledger` | `{ path, served, commit, draft, onDefault }`: the ledger's path in `programs`, the ref and commit it was read at, whether the text was a draft, and whether the default branch has it, as the entries' `onDefault` word below (`yes`, `no` or `unmeasured`) |
| `keyFrom` | `'heading'` when the `Key documents` heading was found; `'fallback'` when not, and the pin and the plans gave key entries; `'none'` when the fallback found nothing; `'unmeasured'` when the fallback needed the pin and the facts could not be read. With `'unmeasured'` no row is marked key, and the list says the key documents could not be read; it is never an empty key list |
| `pin` | `'not-needed'` (the key heading was found), `'used'`, `'none'` (no pinned spec, no row, no store, or a row whose home is another project), `'refused'` (the pin failed the path gate), or `'unmeasured'` (the facts could not be read) |
| `groups` | In the table's group rank. Each is `{ group, entries }`, and an empty group is left out |
| `count` | Every distinct entry of the set the scan reached, counted whole up to the scan's reference cap |
| `listed` | The entries sent, at most `DOCS_PROGRAMME_MAX_ENTRIES` |
| `bounded` | `{ references, entries, lookups }`: whether the scan stopped at its reference cap (then `count` is "at least"), whether entries were cut, and how many absent entries were left unchecked |
| `dropped` | Counts by word of the references the path gate refused, such as `{ 'bad-path': 1 }` |

Each entry is `{ section, path, title, titleFrom, key, keyRank, where, onDefault }`:

| Field | Meaning |
|---|---|
| `section`, `path` | The document, as every Docs address names it |
| `title`, `titleFrom` | The row's words. `titleFrom` is `'link'` when they are a link's text, and `'file'` when the reader draws the file-name title (then `title` is null and the reader calls `docTitle`, so the server never restates it) |
| `key`, `keyRank` | Whether it is a key document, and its place among them (the heading's order, or the fallback's: spec, then plan). `null` when not key |
| `where` | What opens it, as one of seven words (below) |
| `onDefault` | What marks it: `yes` when the default branch's listing has it or its lookup answers `default-carries`, `no` when that listing lacks it and no lookup answered `default-carries`, `unmeasured` when, under `?ref=`, that listing could not be read. The `where` word says what opens the row; `onDefault` says the mark (§6.1) |

The default branch's listing reaches the answer only through `onDefault`, the ledger's and each entry's, and through
the `where` word `default`. In the default view it is the view's own listing, so `onDefault` is never `unmeasured`
there. Under `?ref=` it is the second listing. When that listing fails, the read is not refused: every `onDefault` is
`unmeasured`, an entry the view does not list is `where` `unmeasured` with the listing's word, and a ledger the view
does not list goes to its own lookup, whose `default-carries` reads the default branch afresh (§4.3 row 7).

`where` is exactly one of these: the first that holds, in this order.

| # | Word | When | The row |
|---|---|---|---|
| 1 | `list-ref` | Under `?ref=`, `entryView` lists it in the view | Opens at the same `?ref=` |
| 2 | `default` | The default branch's listing has it | Opens the default address |
| 3 | `unchecked` | Neither listing has it, and it is past the bound of 8 lookups | Opens the default address. Wave 88's fallback decides at open |
| 4 | `branch`, with the branch | The lookup names a branch that has it, even if the lookup was cut: a find wins over a cut. Of several, the first with an address, as wave 88 picks | Opens at `?ref=<branch>`, and is marked with the branch. When that branch is the ref in view (the view's listing is older than the lookup), it is marked "on this branch now; Refresh to list it" |
| 5 | `default-carries` | The lookup answers that a fresh read of the default branch has it | Opens the default address, marked "on the default branch; Refresh to list it" in the default view, and "on the default branch" alone under a branch view |
| 6 | `nowhere` | The lookup measured every branch, uncut, and none has it | Switched off, with the reason |
| 7 | `unmeasured`, with the failure word | The lookup failed, ran out, or was cut with no find; or, under `?ref=`, the default branch's listing could not be read, and then no lookup is made | Opens the default address, marked "could not be checked" |

A listed entry that opens nothing, such as a symlink, is `list-ref` or `default`, and the reader's own refusal answers
when it is opened.

### 5.3 Failure words

The read adds six words to `DOCS_FAILURES`, all server words. Every other failure is a word that exists today, passed
through as it came. The parse uses the existing `bad-query` and `bad-ref`.

| Word | Status | When | Retry | Base sentence |
|---|---|---|---|---|
| `bad-programme` | 400 | The slug fails `isProgramSlug`, is the template's name, or starts with `-` | `none` | "This is not the name of a programme Docs can list." |
| `no-such-programme` | 404 | §4.3 row 11 | `manual` | "No programme by this name in {project}." |
| `no-ledger` | 404 | §4.3 rows 4, 5, 6, 7 and 10. Its context gives `why` (`opens-none`, `default-has`, `branch` with the branch, `default-carries`, `none`), and every arm but `opens-none` and `default-has` rests on a measured lookup | `manual` | "This programme has no ledger Docs can read here." |
| `programme-elsewhere` | 409 | §4.3 row 9. Its context names the project | `none` | "This programme lives in {project}." |
| `ledger-too-large` | 413 | The ledger's listed size is over `DOCS_PROGRAMME_LEDGER_MAX_BYTES`, decided from the listing before any show | `none` | "This programme's ledger is larger than Docs reads for a list ({size}). Open the ledger itself." |
| `programme-unmeasured` | 503 | §4.3 rows 3, 8 and 12. Its context gives `why` (`stat-pin`, the lookup's word, or `facts`) | `auto` | "Could not check this programme's documents." |

Each word has one base sentence, its row of `DOCS_FAILURE_SENTENCE`; a sentence that names a field the answer omits
falls back as today's do (`DOCS_FAILURE_FALLBACK_SENTENCE`). The `why` arms take the words of §4.3's rows, in the
list's own table in `pwa/src/docs/programmeList.ts`, and a `why` the reader does not know reads the base sentence.

- **Unreadable** answers keep today's words: `caps-unknown`, `unsupported`, `docs-busy`, `git-failed`, `git-timeout`,
  and the listing's and the show's own words.
- **A missing row and an unreadable one stay apart.** `no-such-programme` and "no branch has one" are decided only on a
  measured, uncut lookup and a facts answer that was read or a store that is not configured. Anything else is
  `programme-unmeasured`.
- **The count pins.** The failure-word table goes from 71 words (53 ccd, 18 server) to 77 (53 ccd, 24 server), and the
  three tests of §3.3 that pin it move in wave 2. The retry classes are the code's own words (`DocsRetryClass`).
- **A reader on a server with no programme route.** A newer reader can meet an older server, for example after a
  rollback of the server box with a tab still open. The route then answers the plain 404 `{error: 'not-found'}` with no
  `failure`. The reader's word for this case is `no-programme-route`, a local mapping in `pwa/src/docs/programmeList.ts`,
  as wave 88's `no-docs-route` is in `WhereWord`, not a member of the failure slot union: "This console's server cannot
  list a programme's documents yet. Open the ledger itself." with a link to the ledger's address.

### 5.4 The ledger convention, and the scanner that reads it

No Markdown library goes on the server (N5). The server package has none today, the console's parser is superlinear on
hostile input (the first review measured `*a_` repeated to 64 KiB at 14.2 s), and an L1 file under `server/src/docs`
may import only from the shared kernel (`../../../shared/`). Instead, a bounded scanner that ccrc owns reads the ledger.
It is pure and imports nothing.

**The existing owners, and why neither serves.**
- `shared/ledgers.ts#linkCandidates` finds bare absolute addresses in an item's plain text. It knows no code span, no
  fence and no relative link, and its callers must not start to see them, so sharing it would change what an operator
  item's link check finds.
- `shared/itemText.ts` projects an item's Markdown to plain words for summaries. It drops link targets, keeps fenced
  text, has no comment, heading or list model, and its documented worst cases are above linear (`[a](` up to
  `MAX_DEST` steps a character, backtick runs about L·√L).
- `shared/docHeadingLines.ts#sourceLines` is shared: the route splits the ledger with it and hands the scanner the
  lines, so a line means the same as it does for the reader's heading check, and the scanner still imports nothing.
- `resolveDocRef` stays the one resolver.

**The grammar, as the ledger convention.** The scanner reads lines, in order, and holds one state: in a fence, in a
comment, in indented code, or none of them. This table is the convention a ledger writer can rely on.

| Construct | What the scanner does |
|---|---|
| A fence opener, read only when in neither state: a line indented at most three spaces that starts with three or more backticks or three or more tildes. It may carry an info string after the run (for a backtick fence, one with no backtick in it) | Enters the fence. Nothing inside counts, and inside a fence a `<!--` means nothing |
| A fence closer: a line indented at most three spaces of the same character, at least as long as the opener's run, followed only by spaces | Leaves the fence |
| A comment opener, `<!--`, read only when in neither state and only outside a code span on its line | Enters the comment at that place. The text before it on the line is read; the rest of the line is read as comment, so a `-->` later on the same line ends the comment there |
| A comment closer, `-->`, read only in the comment, on the opener's own line or a later one | Leaves the comment. The text after it on the line is read. Inside a comment a fence line means nothing, and a backtick means nothing, so a `-->` between two backticks still ends the comment |
| An indented code line: indented four spaces or a tab, after a blank line, when the last line before the blank was not a list item or its continuation | Nothing in it counts, nor in the lines that follow it while they stay indented or blank |
| A code span: a run of exactly one backtick, closed by the next run of exactly one backtick on the same line | Spans are found first on each line. A span counts if its whole text passes the span test below. The link pass does not read inside a span |
| An inline link: `[`, text with no `[` or `]` in it, `](`, a target with no space and no `)`, then `)`, all on one line, the `[` not after `!` and not inside a span | Counts. The link opens at the last `[` before its `](` with no `]` between, so of `[a [b](t1)](t2)` only `[b](t1)` counts, as in the reader. The target's end is found by one forward walk to the next space or `)`, and the pass resumes after it, so a link inside a link's target does not count: of `[a](x[b](y)` only the outer one is read. A span lying wholly inside a link's text belongs to that link and does not count on its own. The text has its backticks and emphasis marks dropped |
| A level-one or level-two heading at the top level: `#` or `##`, indented at most three spaces, not after `>` or a list marker | `## Key documents`, compared after inline markup and closing `#` marks are stripped and the text trimmed, opens the key section; the first one wins. The key section ends at the next such heading of level one or two |
| A list item in the key section: a line starting `-`, `*`, `+` or a number with `.` or `)`, and its indented continuation lines | Its references are key entries, in order. Other lines in the key section are ignored |

**Known differences from the reader.** None of these counts, though the reader draws some as links:

| Construct | The reader | The scanner |
|---|---|---|
| A reference-style link and its definition, `[a][b]` with `[b]: target` | A link | Not counted (measured: 0 definitions in the ledgers) |
| A link whose text or target crosses a line | A link | Not counted |
| A link whose text holds a bracket, `[see [x] here](t)` | A link | Not counted |
| An image, `![a](b)` | An image | Not counted (measured: 0) |
| An autolink, a bare address, raw HTML `<a href>` | A link | Not counted; each is external or HTML |
| A span of two or more backticks | Code | Not counted |
| A setext heading (text underlined with `-` or `=`) | A heading | Not a key heading, and it does not end the key section |
| A backslash-escaped bracket or backtick | Literal | May open a link or a span. Its target or text must still pass the reference test |
| A `<!--` inside an inline HTML element, or a comment the reader would not treat as one | Varies | The opener rule above decides |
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
- A `doc` answer in one of the six sections passes one predicate, `isListedDocument(path)` (L0): the content class is
  `markdown` or `html` (`md`, `markdown`, `html`, `htm`, any case). Task notes pass the same predicate. Then the path
  gate of §5.1.
- A span carries no text, so it takes the file-name title.
- The cases are pinned in one table: a whole path; a path with a line number (`x.md:12`); a fragment (`x.md#a`); a glob;
  a brace glob (`docs/superpowers/specs/{a,b}.md`); two paths joined by a comma; a command (`cat x.md`); `%20` in a
  name; a `..` segment; `x.MD` and `y.htm` as a link and as a span; a path outside the six sections; a path in the
  programmes folder; a leading `-` in a name; a span inside a fenced block, inside an HTML comment and inside an
  indented block; a span inside a link's text; the same path twice, as a link and as a span, which collapse to one entry
  with the first link's text; a fence opener with an info string; a nested link and a bracket inside link text; a fence
  line inside a comment and a `<!--` inside a fence; link syntax inside a span; a `<!--` mid-line and inside a span; a
  one-line comment, `<!-- id:a -->`, followed by the `Key documents` heading and a span under it, which both count; a
  backtick pair across a closer, `` <!-- `a --> b` ``; and a link inside a link's target.

**The bound (A6).** A step is one read of one character by one pass. The line split is the route's (`sourceLines`),
outside the scanner's counter. Every read the scanner makes is a pass: the state check (fence, comment and indented
code, with the indented-code read of a line's start), the heading read, the list-item read, the three next-tables
built from the end (next `]`, next `(`, next space), the backtick runs, the link pass, which jumps forward through
those tables and finds a target's end by one forward walk, never stepping back, the span test with its segment
encoding, the link-text clean-up and the title collapse. Each reads a character at most once, and the heading,
list-item, span, clean-up and collapse reads touch only the characters of their own construct, so the stated bound for
all the passes together is at most 9 steps per character plus 2 per line. The tests pin the step count against that
bound on
each input below, and pin linearity too: each hostile input's count at 2 MiB is at most 2.1 times its count at 1 MiB.

| Input | Size | Steps per character (a prototype of the state check, the next-tables, the backtick runs and the link pass) | Time (recorded, not pinned) |
|---|---|---|---|
| `*a_` repeated | 2 MiB | at most 4.0 | 20 ms |
| `[a](` repeated | 2 MiB | at most 4.0 | 33 ms |
| 2,000 levels of nested list items, each with a link and a span | 2 MiB | at most 4.0 | 40 ms |
| One line of `[` | 2 MiB | at most 4.0 | 11 ms |
| One line of `` `a `` | 2 MiB | at most 4.0 | 119 ms |
| The largest real ledger | 832,888 characters | at most 4.0 | 36 ms |
| Many short lines: one letter a line, 1,048,577 lines (2026-12-04, build 2's scanner, its review 4904) | 2 MiB | 5.0 (5,242,882 steps over 1,048,576 characters, the sum of line lengths; 2.5 per byte of the whole text, corrected on review 4928) | median of seven runs 367 ms, 348 to 552 ms (an earlier set: median 1,071 ms), at load about 6 |
| Every pass at once: a `##` heading whose one long link text holds spans and emphasis, so the heading, link, span, clean-up and collapse reads all run | 2 MiB | 8.997, every pass counted (the third review's scratch scanner); at most 7.0 on each input above with every pass counted | not recorded |

The times are a prototype's in plain Node, recorded here and not pinned; the task note that lands with wave 1's build
keeps the prototype's description. The last row sits just under the bound, so the
build pins it, and a scanner that needs more is a plan question, not a quiet raise. The scan also stops at
`DOCS_PROGRAMME_MAX_LINKS` references (§5.6), and the answer says so.

**The set, as a pure decision.** The rule of §1.3 is one function, `programmeDocSet`, in a new L1 module,
`server/src/docs/programmeSet.ts`, which imports only the shared kernel (`../../../shared/`). It takes everything as
values, the scanner's references included:

```
programmeDocSet({
  slug,
  references,                 // the scanner's output, which the route memoises by blob in the default view
  viewListing,                // entries of the view, with the drafts facts entryView needs
  defaultListing,             // the default branch's committed entries (the same array in the default view), or { state: 'unmeasured', cause } under a branch view when it could not be read, cause its failure word (2026-12-04, build 2)
  pin: { specPath } | 'not-needed-yet' | 'unmeasured' | 'none',
}) -> { entries, groups, count, keyFrom, pinNeeded, absent, dropped, bounded }
```

The route (L4) splits the ledger with `sourceLines`, calls the scanner (`server/src/docs/ledgerScan.ts`, L1, no imports)
and calls the decision once. When the decision answers `pinNeeded` (no key heading), the route asks the facts port and
calls it once more with the pin, which it passes only when the row's home is null or the asked project. The decision
never asks for anything itself.

```mermaid
flowchart TD
  T["Ledger lines, by sourceLines"] --> SC["ledgerScan: fence and comment state,<br/>indented code, spans, then links"]
  SC --> R1["A link on one line: target and text"]
  SC --> R2["A one-backtick span: its whole text"]
  R2 --> S{"Span test: a section folder,<br/>clean segments?"}
  S -- "no" --> X["Not counted"]
  S -- "yes" --> R3["Segments encoded, written<br/>relative to the ledger's folder"]
  R1 --> REF["ledgerReference: resolveDocRef<br/>from programs/slug.md"]
  R3 --> REF
  REF --> F{"doc in the six sections,<br/>isListedDocument?"}
  F -- "no" --> X
  F -- "yes" --> GATE{"docsLookupPlace:<br/>the one path gate"}
  GATE -- "no" --> DR["dropped, by word"]
  GATE -- "yes" --> U["The set, fragment stripped,<br/>duplicates collapsed"]
  SC --> K{"A top-level heading,<br/>Key documents?"}
  K -- "yes, the first" --> KH["Its list items' references, in order"]
  K -- "no" --> KF["The pinned spec, gated, then the<br/>newest referenced plan"]
  KH --> U
  KF --> U
  N["The view's listing, by entryView:<br/>programs/slug.md and documents under programs/slug/"] --> U
  U --> G["Groups by the table's rank,<br/>key rows first, then the table's order"]
  G --> W["Each entry's where word,<br/>or absent for the lookups"]
```
*Figure 3. The set decision. The scanner finds the links and the code spans and skips what the reader draws as code. A
whole-path code span becomes the same reference a link would be, so both forms go through one function,
`ledgerReference`, and the reader's one resolver, `resolveDocRef`, from the ledger's own place, which needs the ledger
to be in a section. Every path then passes the one path gate, an L0 function the where route's parser also calls. The
decision ends by marking each entry against the listings; the route then looks up the absent ones.*

- **The text of a link** is its plain text, with markup dropped, control characters removed and whitespace collapsed,
  cut to `DOCS_PROGRAMME_TITLE_MAX_CHARS = 200`. An empty text has no title of its own.
- **The date in a file name** is read by one function. `docTitle` moves from `pwa/src/docs/docsTree.ts` to
  `shared/docs.ts` (L0), and the reader imports it from there, so the server's "newest plan" and the reader's date label
  are one rule.
- **The order within a group.** Key rows come first, in key order, then the rest in the table's order column (Specs
  and Plans newest first, the others alphabetical). In Notes, the ledger comes first, then the task notes.
- **The pinned spec** is a repository path. Only a `specs` path is ever pinned (`isSpecPath`). It becomes
  `{ section: 'specs', path }` by removing the section's folder, and then passes the path gate like every other path.
- **A symlinked entry** is listed, as the tree view lists it, and the reader's own refusal answers when it is opened
  (`symlink-in-path`, `not-a-file`).

### 5.5 Rings and contexts

Every new part is in the Docs context, C9, except the one read of `programs`. That stays with `CoordStore`, its one
owner, in C5.

| Part | File | Ring | Context |
|---|---|---|---|
| The section row, the table of section words, `docSectionTakesComments`, `docsLookupPlace`, `isListedDocument`, `docTitle`, the answer types, the caps, the new words, `docsApi.programme`, `programmeKeyDocs` | `shared/docs.ts` | L0 | Shared kernel (Docs vocabulary) |
| `PROGRAMME_TEMPLATE_SLUG` | `shared/ledgers.ts`, beside `isProgramSlug` | L0 | Shared kernel |
| The query parse and the cache key | `server/src/docs/policy.ts` | L1 | C9 |
| The scanner, `ledgerScan` | `server/src/docs/ledgerScan.ts` (new; imports nothing) | L1 | C9 |
| `programmeDocSet` and `ledgerReference` | `server/src/docs/programmeSet.ts` (new; imports only `../../../shared/`) | L1 | C9 |
| `DocsProgrammeFacts`, declared by its consumer | `server/src/docs/ports.ts` | L2 | C9 |
| The facts read: one `SELECT homeProject, specPath FROM programs WHERE slug = ?` that keeps "no row" apart from "a row with no home" | `server/src/coord/ledgersStore.ts`, beside `goalsFor`; a `CoordStore` method of its own delegates to it, as `CoordStore#goalsFor` does | L3 | C5 |
| Wiring the facts function into the Docs plugin | `server/src/server.ts`, through `composeDocs`, beside the Docs settings functions | L4 | K |
| The route: parse, gate, cache, flight, the split, the scan, the decision and the lookups | `server/src/docs/routes.ts` | L4 | C9 |
| The client method | `pwa/src/lib/api.ts` | L3 | K |
| `programmePageOf`, the rows' words, `no-programme-route` | `pwa/src/docs/programmeList.ts` (new; wave 2 creates it with the sentences of §4.3's arms and `no-programme-route`, and wave 3 adds `programmePageOf` and the rows' words) | L1 | C9 |
| The list view | `pwa/src/docs/ProgrammeListView.tsx` (new), mounted by `DocsScreen` | L4 | C9 |

*Amended 2026-12-08 (D-9378, build 4).* Where an entry opens by its `where` word and the words it reads as are
`programmeEntryOpensAt` and `programmeEntryTitle` in `shared/docs.ts` (L0, the Docs vocabulary), not in `programmeList.ts`:
the key-documents helper needs both rules and L0 cannot import the reader, so the one owner is in L0, and the list's
`rowHref` and `programmeRowView` call them. Each caller still builds its address with `docsPageUrl`. The row marks' words
stay in `programmeList.ts`.

The two new server files each take an L1 role in both copies of `DOCS_RING_ROLES`
(`server/test/single-definition/docs-ring.test.ts` and `server/test/rings/ring.ts`), in wave 2, which adds them. Neither
needs an exception to the L1 rule.

**The ledger rule, narrowed (2026-12-04, build 2, the coordinator's ruling of 2026-12-03).** A ledger is never read for
coordination state. The Docs reader may show it and may read its links to build a reading list for a person; the
programme card may show that list, and no coordination file decides anything from it. Two guards in
`server/test/single-definition/roster-bash.test.ts` hold the rule: `the program ledger is read for no coordination
state` (no shipped source names the programmes folder outside its four named lines) and `no coordination file reads the
Docs reader's ledger list` (no file of the coordination context reaches the scanner, the set decision or their answer,
except a reader file named in its display list, which may show the list and decide nothing).

**How the Docs context asks for the pinned spec (N4).** The port is declared in `ports.ts` by its consumer, the Docs
route. It answers one of four things:
- `{ state: 'recorded', homeProject, specPath }`, where a null `homeProject` counts as the project asked;
- `{ state: 'unrecorded' }`;
- `{ state: 'unreadable' }`;
- `{ state: 'unavailable' }`, when `server.ts` builds the Docs plugin with no coordination store. This is the port's
  default, as `DOCS_SETTINGS_UNAVAILABLE` is the settings port's. Since `ports.ts` exports no value, the default is a
  constant in `shared/docs.ts`, as that one is in `shared/docsTracker.ts`, and `routes.ts` falls back to it. It
  decides as `unrecorded` does (§4.3 row 11, and no
  pin), and the answer's `facts` word keeps it apart.

The pin is applied only when the row's home is null or the asked project, so a slug recorded for another project never
lends its pin. The port is wired as the Docs settings reach `coord.db` today: `server.ts` passes a plain function over
`CoordStore` to `composeDocs`. So nothing writes a second copy of the pin, and the Docs plugin adds no value import of
a coordination module. The alternative, falling back on the ledger alone with the newest linked spec as key, was
weighed and rejected. Most ledgers link nothing (§1.2), so for most programmes it would find no key spec at all.

### 5.6 Caps

Each cap is a literal of its own in `shared/docs.ts`, never an alias of a neighbour.

| Cap | Value | What the person sees at it |
|---|---|---|
| `DOCS_PROGRAMME_LEDGER_MAX_BYTES` | 2 MiB (the largest ledger today is 833,407 bytes) | `ledger-too-large`: "This programme's ledger is larger than Docs reads for a list ({size}). Open the ledger itself." with a link to it |
| `DOCS_PROGRAMME_MAX_LINKS` | 5,000 references | The list, and one line: "Only the first 5,000 links and paths in the ledger were read." The count then reads "at least" |
| `DOCS_PROGRAMME_MAX_ENTRIES` | 500 entries sent | The list, and "Showing 500 of {count}." Key entries are sent first. The cut may drop the ledger's own row from the list; the answer's `ledger` field always carries it (2026-12-04, build 2) |
| `DOCS_PROGRAMME_MAX_KEY` | 50 key entries | Key entries past 50 are listed, not marked key |
| `DOCS_PROGRAMME_MAX_LOOKUPS` | 8 entry lookups per read, key entries first | Past 8, rows are `unchecked` and open the default address |
| `DOCS_PROGRAMME_TITLE_MAX_CHARS` | 200 | The title ends with an ellipsis, and the row's details carry the path |
| The read's own deadline | The show's and each lookup's, as today | A lookup that runs out is `unmeasured` |

The reference cap counts references: every link, and every span that passes the span test, before duplicates
collapse. A span that fails the test is not counted, so the largest span ledger, with 4,394 one-line spans of which 9
are document references, is far under it. The ledger cap equals the show's cap for a document today, so
`ledger-too-large` is decided from the listing before a show that would refuse anyway. A ledger listed with no size
falls to the show's own refusal.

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
- **The key mark** is a badge with the word "Key", never a colour alone. Key rows lead their group. A ledger or a task
  note is never key (N15).
- **A row whose `onDefault` is `no`** carries the badge "not on the default branch" in any view, a `list-ref` row
  included, and still opens as its `where` word says. Beside it, a `branch` row carries "on {branch}" and opens at that
  branch's `?ref=`; an `unchecked` row opens the default address, where wave 88's fallback takes over; an `unmeasured`
  row adds "other branches could not be checked". A switched-off row's note says the same in its own words. An
  `unmeasured` row says one of two things, by what failed: its own lookup, under `onDefault` `no`, is that row mark,
  and the default branch's listing, under `onDefault` `unmeasured`, is no row mark and the one line under the count
  below (2026-12-04, build 3; `where` word 7's "could not be checked" is the first of the two). A `branch`
  row whose branch is the ref in view carries "on this branch now; Refresh to list it" in place of "on {branch}", as
  `where` word 4 says. A `default-carries` row (`onDefault` `yes`) carries "on the default branch; Refresh to list it"
  in the default view, and "on the default branch" alone under a branch view.
- **When `onDefault` is `unmeasured`**, the row carries no such mark, and the list says once, under the count: "The
  default branch could not be read, so rows are not compared with it."
- **A switched-off row** (`nowhere`) is `docs-row docs-row-off` with its note: "Not on any branch of this repository."
  It is not a link and takes no focus. Screen readers read its note.
- **The count** heads the list: "{count} documents · {k} key", with "Showing {listed} of {count}" when cut, and "at
  least {count}" when the scan stopped at its cap. A count of one says "1 document", by the tree's own plural idiom
  (2026-12-04, build 3, ruled on its plan).

### 6.2 Sketches

```text
Desk, 1280 px, on the Docs page
┌───────────────────────────────────────────────────────────────────────────────┐
│ ‹ project-a › programmes › programme-a      default · 1a2b3c4 · fetched 2 min │
│ Programme a                                                                   │
│ 24 documents · 2 key                                                          │
│                                                                               │
│ Specs 6                                                                       │
│   Docs programme documents          2026-12-03   Key                          │
│   Docs absent path branch fallback  2026-12-02                                │
│   Old idea                          2026-11-02   not on the default branch    │
│ Plans 4                                                                       │
│   Docs programme documents          2026-12-04   Key   on ws/a                │
│                                                  not on the default branch    │
│ Notes 13                                                                      │
│   Programme a (the ledger)                                                    │
│   w94 programme documents design                                              │
│ Vision 1                                                                      │
│   A missing page        Not on any branch of this repository.  (switched off) │
└───────────────────────────────────────────────────────────────────────────────┘
```
*Sketch 1. At a desk the list sits in the reader's text column, under the head. The breadcrumbs are `docsCrumbs`' own;
the head names the programme. A row's marks follow its date, and wrap under it when they are long. The plan on `ws/a`
is not on the default branch, so it carries both marks. The ledger leads Notes but is not key.*

```text
900 px, in the drawer                      Phone, 390 px, in the drawer (at rest)
┌──────────────────────────────────────┐   ┌──────────────────────────┐
│ Programme a      Expand    Close ✕   │   │ ░ session (dimmed)       │
│ ‹ Previous                           │   ├━━━━━━━━ handle ━━━━━━━━━━┤
│ ‹ programmes › programme-a · 1a2b3c4 │   │ Programme a  Expand  ✕   │
│ 24 documents · 2 key                 │   │ ‹ … › programme-a        │
│ Specs 6                              │   │ 24 documents · 2 key     │
│   Docs programme documents  Key      │   │ Specs 6                  │
│   2026-12-03                         │   │   Docs programme         │
│   Docs absent path branch …          │   │   documents              │
│ Plans 4                              │   │   2026-12-03 · Key       │
│   Docs programme documents  Key      │   │ Plans 4                  │
│   2026-12-04 · on ws/a               │   │   …                      │
│   not on the default branch          │   │                          │
└──────────────────────────────────────┘   └──────────────────────────┘
```
*Sketch 2. Narrower, the date and the marks wrap under the title, as a tree row already wraps. In the drawer, Previous
sits under the bar when there is a step back (D-9236). The list scrolls inside the drawer's body.*

*Amended 2026-12-08 (review 5055, D-9362, §4.2).* Both sketches are as drawn on 2026-12-03 and are not redrawn. On `main`
the drawer's bar row carries no name: line one is the head's own line, Previous first and then the last crumb (the slug as
written, "programme-a"), and the programme's name, with "Programme" above it, is the list's heading below the head. So
"Programme a" on the bar's row in both sketches, and "Previous sits under the bar" in the caption, read as the sketches'
original form.

### 6.3 Empty, failed and loading

| State | What shows |
|---|---|
| Loading | The tree view's loading state |
| A list with only the ledger | The Notes group with one row, and a note under the count: "The ledger names no documents yet." |
| `keyFrom: 'none'` | No row is marked key, and no sentence is added: the card shows its own empty state |
| `keyFrom: 'unmeasured'` | No row is marked key, and one line under the count: "The key documents could not be read. Retry to check again." |
| `pin: 'refused'` | One line under the count: "This programme's pinned spec has a path Docs does not open." |
| Under `?ref=`, the default branch's listing failed (`onDefault` `unmeasured`) | No row mark, and §6.1's one line under the count: "The default branch could not be read, so rows are not compared with it." |
| Any failure | `DocsFailureView`, with its Retry where the word's retry class has one, and the words of §4.3 for the new words |
| `no-programme-route` | The sentence of §5.3, with the ledger's link |
| A list from a branch | The wave 88 redirect note above the list |

### 6.4 Keyboard and focus

Row order and keys are the tree view's rules, unchanged. Every row that opens is a link in the tab order, a
switched-off row is not, and Enter on a row follows it. Group headings are headings (`h2`) for screen-reader
navigation, not tab stops. In the drawer the order is the bar, Previous, the head, then the list (§6.3 of the drawer
spec). *Amended 2026-12-05 by wave 93 (D-9286):* the [drawer design's amended order](2026-11-30-docs-session-drawer-design.md#71-the-heads-row)
holds: line one from Previous to Close, then line two, then the list.
*Amended 2026-12-08 (review 5055):* a listing has no line two (`DocsHead.tsx` draws one only for a document in the drawer),
so on a programme's page the order is line one from Previous to Close, then the rest of the head, then the list.

**Returning to the list is new behaviour (N21).**
- *In the drawer.* When a row is opened, the list records the row's address in the current history entry's state
  record (`drawerSetState`) before the follow pushes the next entry, because `drawerSetState` writes only the current
  entry. On Previous, the list focuses that row; if the row is gone, it focuses the list's heading. Today Previous
  focuses the panel, so this is new, and wave 3 builds it.
- *On the standalone page.* On Back, focus goes to the list's heading. Restoring the opened row there is Later.

## 7. What the card receives

This section is the card's interface only. The card itself belongs to the desktop polish programme.

- **The call.** The card calls the same read, `docsApi.programme(project, slug)`, through `pwa/src/lib/api.ts`. The
  project is the programme's home project, else the session's own project. A `programme-elsewhere` answer names the
  right one, and the card asks again once.
- **What it reads.** A small L0 helper, `programmeKeyDocs(answer)`, returns every key entry, in `keyRank` order, and
  takes no count. Each key entry carries its group, in plain words: the list's group word for its section (Specs,
  Plans, Design, Conventions, Vision or Promise; never Notes, since a ledger or a task note is never key). Each also
  carries its title, its `where` word and its address built by `docsPageUrl`. The helper returns the answer's `count`
  and `keyFrom` beside them. How many the card shows is the card's own decision.
- **See all.** Its address is `docsPageUrl({ kind: 'path', project, section: 'programs', path: slug, dirSlash: true,
  ref: null, … })`, which the helper also returns.
- **When there is nothing.** On a failure word, or with `keyFrom` `'none'` or `'unmeasured'`, the card decides its own
  empty or failed state. The read never answers an empty success for a failure.
- *Amended 2026-12-08 (D-9379, build 4).* As built, the helper's input is the read's wire answer, `DocsProgrammeResponse |
  DocsFailureBody`, and a failure body comes back whole as an `ok: false` arm, so the helper never makes an empty success of a
  failure; the reader's own client slots stay the card's, through `programmeWordOf`. Each key entry carries three fields
  beside the four above: `section` and `path`, the entry's own identity (its address is null for `nowhere`), and `date`, as
  `programmeEntryTitle` yields it, each passed through or taken from that one rule and never computed afresh. An ok answer
  whose `keys` is empty is the card's empty state whatever `keyFrom` says (drawn in `unmeasured`'s words when `keyFrom` is
  `unmeasured`, and in `none`'s words otherwise): with `keyFrom` `heading`, a key section whose
  every reference is a note or a refused path leaves no key. The `project` of a `programme-elsewhere` answer is optional in
  the type (`DocsFailureContext.project`); the server always sets it there.

## 8. Security and privacy

A ledger is text a session wrote, on any branch. The read treats it as data and acts only on what the scan, the
resolver, the path gate and the listing prove. Once committed or listed, it is repository content, which the file read
already serves, so the answer is exempt from the session-text mask as every Docs read is (§5.1).

| The read never | Wall |
|---|---|
| Reads a path outside the seven sections | A link or span reaches the set only through `resolveDocRef`, whose `doc` arm requires a section folder and the path grammar. A `repo`, `external`, `refused` or `self-contained` answer is dropped |
| Hands ccd a path that could read as a flag | Every path, the ledger's path from the slug and the pinned spec included, passes the one L0 path gate, `docsLookupPlace` (§5.1), before any show or lookup. A leading `-` answers a failure word or a `dropped` count; nothing throws |
| Follows a link off the repository | External links are not counted, and nothing fetches a URL |
| Reads a file because a link or a code span names it | A reference becomes an entry only through the resolver, the path gate and a match in the listing. The only ccd calls the read makes are the listings, the ledger's show by `entryView`'s pin, and the bounded lookups |
| Stalls the server on hostile text | The scanner is linear, with a stated bound of 9 steps per character plus 2 per line, pinned by step count and by a ratio at two sizes. No Markdown library runs on the server |
| Passes raw HTML to the reader | Titles are plain text drawn through React. A link's markup is dropped by the scanner, and raw HTML contributes no link |
| Runs on unbounded input | The ledger's size is checked from the listing before the show. References, entries, key entries, lookups and titles are each capped (§5.6) |
| Reveals more than the reader does | Every entry is a file the view lists, or a branch name the where read would answer to the same session (accepted in wave 88, E9) |
| Accepts a comment on a ledger | `docSectionTakesComments` is asked by both comment doors that take a path and by `commentOffer` (§3.2) |
| Shows an older server a section it cannot read | ccd lists `programs` only to a caller that asks with `--sections v3`, and the server asks only behind the capability word (§3.2) |

**The repository is public.** This spec names no private thing. Its sketches use `project-a`, `programme-a` and
`ws/a`. The read sends nothing outside the console and the fleet box.

## 9. Delivery

This section gives the build waves a plan would have, why the two boxes need no order, what each wave proves, and what
is left out on purpose.

```mermaid
flowchart LR
  W1["Wave 1: the seventh section<br/>on request only, the table,<br/>comments off, doctor"] --> W2["Wave 2: the read<br/>scanner, decision, port,<br/>route, words, caps"]
  W2 --> W3["Wave 3: the list<br/>page predicate, view,<br/>focus, browser proof"]
  W3 --> W4["Wave 4: the hand-over<br/>programmeKeyDocs and the<br/>card's interface note"]
  E["Either box first,<br/>either rolled back first"] -.-> W1
```
*Figure 4. Four build waves, in order. Wave 1 is the only one that touches the fleet box, and the two boxes may take it
in either order, because the fleet box lists the seventh section only when asked. Waves 2 to 4 are the server's and
the reader's. The card's own work is the desktop polish programme's, after wave 4.*

| Wave | What lands | What it proves |
|---|---|---|
| 1. The seventh section | The `DOC_SECTIONS` row and the table of section words; `--sections v3` on the three listing reads, their builders and flight keys, and the index cache's key; `docSectionTakesComments` and its three askers; `DOCS_SECTION_GATED` by word, asked by the project reads and the outside-folder file reads; ccd's parity line, `docs-sections-v3` and doctor's list; the Settings sentence; every file and test of §3.3; the three older specs' dated amendment lines (§3.3) and this design's task note, `docs/superpowers/programs/native-docs-reader/w94-programme-documents-design.md` | The four box pairings, each by a test: an old server over a new fleet box (a new ccd without the argument lists, counts and walks exactly the six, so every entry passes the old server's section check); a new server over an old fleet box (no `docs-sections-v3`, so the builders add no argument and `programs` answers `unsupported`), and the same over an old fleet box with outside folders, where a folder's `programs` file answers `unsupported` for show, prepare and range, never `bad-section`; new over new (the argument is sent, and a ledger and a task note open on the Docs page); old over old (today's tests, unchanged). The parity test is green. A `programs` path is refused `section-no-comments` (400) at the destination read and the send, and `commentOffer` offers nothing on a ledger page, with a mutation-table row that goes red when any of the three stops asking. An operator item with a code-host link to a ledger is refused `outside-doc-link`, by a test, as one line of this row |
| 2. The read | L0 types, caps and the six words; `docsLookupPlace`, with the where route's parser calling it; `docTitle` moved to L0 and `isListedDocument`; `PROGRAMME_TEMPLATE_SLUG`; the scanner; `programmeDocSet`; the facts port, its read and its wiring; the route, its census rows, its mask-exempt row, flight and cache; the six words' rows in `DOCS_FAILURE_HTTP` (`server/src/docs/policy.ts`) and `DOCS_FAILURE_SENTENCE` (`pwa/src/docs/docsText.ts`), with §4.3's arms in `programmeList.ts`, which this wave creates with those sentences and `no-programme-route`; both copies of `DOCS_RING_ROLES` | Every rule of §1.3 is pinned as a case of the pure decision, with the span table of §5.4. The scanner's step bound is pinned on every input of §5.4's table, the every-pass row included, and its ratio at two sizes. Every row of §4.3 is pinned in order, each failure word apart, and each `where` word in its order, a find over a cut included, and each `onDefault` word, a failed default listing under `?ref=` included. A leading `-` in a slug, an entry and a pin answers a word and never throws. Both views are pinned through `entryView`, a deleted, a stat-pinned and an unopenable draft ledger included, and no answer redirects to the ref in view. The lookup bound is pinned. The build's worker measures the no-row count of §1.2 through the server's own read and records it |
| 3. The list | `programmePageOf` with the listing and the rows' words, added to wave 2's `programmeList.ts`; `ProgrammeListView`, the words, the bar's name, the drawer's focus record | Jsdom cases for each `where` word and each `onDefault` mark (a `list-ref` row not on the default branch included), each row of §4.3 and each state of §6.3, a folder with notes and no ledger, and the template's name. A browser run at 1280, 900 and 390 px in the drawer and on the page: open a row, then Previous back to the list with focus on that row, in the drawer |
| 4. The hand-over | `programmeKeyDocs`, and a note for the desktop polish coordinator with the interface of §7 and the operator's instruction-file line | The helper's cases. The card's own wave proves the card |

**No box order is needed (N13).** An older server refuses a listing that names a section it does not know (§1.1), and
the console's own update dispatch moves the fleet box first, so the order is not something a rollout can be trusted to
keep. The wire rule removes the need for one: the new fleet box answers the seventh section only to a caller that asks
with `--sections v3`, and a new server asks only behind `docs-sections-v3`.
- *Old server, new fleet box:* the server never sends the argument, so every listing, count and walk is today's six.
- *New server, old fleet box:* the old ccd does not list the word, so the server sends no argument, lists six, and
  answers `unsupported` for `programs`.
- *A rollback of either box* reaches one of those two pairings. The server reads the fleet box's capability words from
  the agent's handshake, which a fleet rollback's restart re-measures, and it also re-reads them about once a minute
  (its caps lane). Until it does, a listing sent with the argument to an older ccd is refused as a usage error and
  answers a failure word, never a wrong listing. So the window is about a minute of failed listings, after a rollback
  the operator chose, and no fallback is wanted: a retry without the argument would hide a real ccd fault and add a
  second writer of the capability words.

Nothing on the wire changes number, and `FLEET_PROTO` does not move.

**Left out on purpose.**
- The card itself.
- Highlighting a heading on arrival.
- Comments on a ledger: refused by `docSectionTakesComments` in this delivery.
- Editing the ledger template to carry `Key documents`, which is the coordinator skill's file.
- Titles from a document's first heading (ruled Later, §1.3).

## 10. Decisions

These are proposed by this design, except those marked as agreed, which the coordinator ruled while it was written. The
set rule itself was agreed before it (§1.3) and is not in this table.

| # | Decision | Options considered | Proposed, and why | Status |
|---|---|---|---|---|
| N1 | Serving the programmes folder | A seventh section; the read only; move ledgers; a hidden section | A seventh section: rows must open in place, and it adds no verb and no second way to open a document | Agreed |
| N2 | The list's address | The folder page; a new page kind; a query key | The folder page, valid once `programs` is a section (N1) | Agreed |
| N3 | Where the set is decided | A server read over existing reads; a new ccd verb; the browser | The server, in L1: one owner for the card and the list | Proposed |
| N4 | How Docs learns the pinned spec | A consumer port wired over CoordStore; an import; the ledger alone | The port, asked only when needed, with four states; the pin applied only for a home that is null or this project | Agreed |
| N5 | Finding links | A CommonMark library; a scanner ccrc owns; the ccd helper | A bounded scanner, pure, no imports, linear and pinned | Agreed |
| N6 | A row's title with no link text | The file-name title; a batched heading read; learned headings | The file-name title, with no new verb; a heading read by blob is Later | Agreed |
| N7 | Rows not on the default branch | 8 lookups and the rest unchecked; a lookup each; none | 8 lookups, key rows first. Past the bound, wave 88 decides when the row is opened | Proposed |
| N8 | Where key rows go | First in their group with a Key badge; a lead group repeating them | First in their group: no row twice | Proposed |
| N9 | Caching | A 30 s micro-cache and a scan memo by blob; none | Both: a list opened twice reads once, and a committed ledger is scanned once per version | Proposed |
| N10 | Outside folders | The same seven sections; a flag that keeps six | The same seven: one table. A registered folder then shows its programmes folder | Proposed |
| N11 | The section's capability | A new word; reusing the old one | `docs-sections-v3`, and doctor checks it: an older ccd already says v2 | Proposed |
| N12 | Which references count | Markdown links only; whole-path code spans too | Both, through one function: 37 of 40 ledgers link nothing | Agreed |
| N13 | Box order | Fleet first; server first; no order needed | No order: the fleet box lists the seventh section only when asked, and the server asks only behind the word | Agreed |
| N14 | What a document is | Markdown and HTML; every file the reader opens | Markdown and HTML by content class, one predicate for links, spans and task notes | Proposed |
| N15 | A link into the programmes folder | Not counted; counted | Not counted: the agreed rule names the six sections | Proposed |
| N16 | Comments on a ledger | Refused by a predicate; accepted; left to the run tie | Refused by `docSectionTakesComments`, asked by both doors that take a path and by `commentOffer` | Agreed |
| N17 | Section words and order | One L0 table; a group list beside `DOC_SECTIONS` | One table keyed by section: today's label, one and order, the list's group and rank, comments | Agreed |
| N18 | Hostile paths | One L0 path gate for every path; per-caller checks | `docsLookupPlace` in `shared/docs.ts`, called by the where route's parser and by the decision | Agreed |
| N19 | The ledger under `?ref=` | Read at the view through `entryView`; always the default branch | At the view, through `entryView`: a deliberate widening, with two listings | Agreed |
| N20 | The span test | One predicate and encoded segments; the span as a URL | Clean segments, encoded, then the one resolver and the content class | Agreed |
| N21 | Focus on Previous | The opened row, kept in the history entry; the panel | The opened row in the drawer, recorded before the follow, else the list's heading; the page focuses the heading | Agreed |
| N22 | The read's order | First match: view, default listing, lookup, then facts; facts first | First match, with the facts only after a measured, uncut lookup found nothing: a ledger here wins | Agreed |
| N23 | Which page the address is | The listing decides; the slug's shape decides | The listing: a folder with notes and no ledger stays a directory page, and the template is never a programme | Agreed |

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
- Fix round 1 rulings (2026-12-03): the folder page as the address (N2); a bounded scanner, not a library (N5); no
  ledger comments, by a predicate (N16); the ledger read at a `?ref=` view (N19); the files decide and the row enriches
  (N4); focus on Previous as new behaviour (N21); the card's helper returns every key entry (§7).
- Fix round 2 rulings (2026-12-03): no box order, by the wire rule, replacing round 1's server first (N13); the path
  gate in L0 (N18); the table of section words with today's words and an order column (N17); the listing decides the
  page, and the template is not a programme (N23); `entryView` for the ref view (N19); the read's first-match order
  (N22); the grammar's precise rules and their pinned cases; `commentOffer` as the offer's one decider (N16).
- Fix round 3 rulings (2026-12-03): every entry carries `onDefault` (`yes`, `no`, `unmeasured`) apart from its `where`
  word, and a `no` row is marked in any view (§1.3, §4.2, §5.2, §6.1); the outside-folder file reads gated by the word;
  the folder tree's flight key and the index cache take the sections word; the read exempt from the mask by the Docs
  reads' reason; a base sentence per new word; row 6's ref-in-view arm; a comment closer on the opener's line. This
  pull request holds this one spec: the three older specs' amendment lines and the task note land with wave 1's build
  (§3.3, §9).
- Build 1 ruling (2026-12-04): a programme ledger's or task note's draft may be shared for review like any Docs
  document. A share is the operator's own act and shows nothing a spec draft's share does not, so the share grammar
  gains no second rule for `programs`; a test case states it.

**Waiting on you**
- Nothing.

**Later**
- Titles from a document's first level-one heading: a batched read by blob, behind its own capability word. It is
  later because no listing reads a heading today, and one per row would cost a show each (159 files in one folder).
- The `Key documents` heading in the ledger template, which is the coordinator skill's file.
- A highlight on the heading a link arrives at.
- Comments on a ledger, routed by programme.
- On the standalone page, restoring focus to the row that was opened.
- The operator's own instruction file names six sections. Updating it is the operator's job.
