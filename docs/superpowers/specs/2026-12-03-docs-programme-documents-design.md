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
  served today. The original reader design recorded that as a non-goal. The Notes rows must open in place, so the
  folder becomes a seventh section, `programs`, behind a new capability word, `docs-sections-v3`. No new ccd verb is
  needed for it. This touches 7 source files and 9 test files. Serving the folder only through the new read would need
  a second way to open a document.
- **The address is the programme's folder page (N2).** That is `/docs/<project>/programs/<slug>/`. The existing grammar
  already parses it, so no page kind is added. It is followed in the drawer like any other link, can be bookmarked, and
  takes `?ref=`.
- **The read (N3, N4).** `GET /api/docs/:project/programme?slug=<slug>` is composed on the server from reads that exist
  today: the listing, one show of the ledger, and up to 8 branch lookups. The agreed set rule is one pure decision (L1,
  the Docs context). The programme's pinned spec and home project come in through a port that the Docs context declares.
  It is wired with a plain function over `CoordStore`, as the Docs settings are today. The answer keeps its failures
  apart: no such programme, no ledger, a ledger served from another project, unreadable, and over the size cap.
- **Ruled while this was written (2026-12-03).** Ledgers name documents in code spans more than in links, so a code
  span whose whole text is a section path now counts as a link. Every ledger has at least one; across all ledgers there
  are 218 such paths. A row's title is its link text, else the file-name title every listing draws. Reading a title
  from a document's first heading is moved to Later.
- **What you must check.** Two choices are under "Waiting on a ruling", each with a recommendation: the list's address,
  and the order the two boxes move in.

## 1. Context

This section says what exists, what was measured, and which rule this spec builds on but does not reopen. Every code
claim was read at `main` `2d3b20f98c` on 2026-12-03. A claim cites `path#symbol`. A claim that was not read in code says
so.

### 1.1 What exists

| Footing | What | Where | Fact |
|---|---|---|---|
| Sourced | The section table | `shared/docs.ts#DOC_SECTIONS` | Six sections, slug to folder, in display order. Every other list derives from it: `DOC_SECTION_SLUGS`, `DOCS_SECTION_RE_BODY`, `isDocsSection`, and `resolveDocRef`'s loop. |
| Sourced | The fleet's parity copy | `ccd/ccd`, the Docs helper's `SECTIONS` line | One line, compared with the table by `server/test/docs-parity.test.ts`. `LS_SECTION_BYTES` and `TREE_SECTION_ORDER` derive from it. |
| Sourced | A later section's gate | `server/src/ccdargv.ts#DOCS_SECTIONS_CAP` (`docs-sections-v2`), `server/src/docs/policy.ts#DOCS_SECTION_GATED`, `server/src/docs/ccdsource.ts#readDocs` | `vision` and `promise` came with one word. The server names either section to ccd only on a box that lists the word; on any other box the answer is `unsupported`. The gate holds a boolean per section, not a word per section. |
| Sourced | The page grammar | `shared/docs.ts#parseDocsPage`, `#docsPageUrl` | `/docs/<project>/<section>/<path>`, with a trailing slash for a directory, and `ref`, `at`, `view`, `frame` and `variant` keys. A second segment that is not a section is `bad-section`. |
| Sourced | Relative links | `shared/docs.ts#resolveDocRef` | Resolves a link written in a document at `(section, path)` in repository path space, and answers `doc`, `repo`, `external`, `fragment`, `self-contained` or `refused`. It needs the linking document to be in a section. |
| Sourced | The listing | `shared/docs.ts#DocsTreeOk` | One `docs-tree` read lists every entry of every served section at one commit. It carries no text of any file. |
| Sourced | Titles in listings | `pwa/src/docs/docsTree.ts#docTitle` | Every listing draws a title from the file name: the date prefix becomes its own label, and dashes become spaces. No listing reads a heading. |
| Sourced | The tree view's rows | `pwa/src/docs/DocsTreeView.tsx#DocLinkRow`, `#RowButton`, `#DirRow` | A link row with a title, a date label and a badge. A switched-off row (`docs-row docs-row-off` with a note) already exists for an absent section. |
| Sourced | The branch lookup | `GET /api/docs/:project/where` (wave 88) | Which branches carry one path. Session-gated, behind `docs-where-v1`, with a 30 s micro-cache keyed by the project's generation. |
| Sourced | The drawer | `pwa/src/docs/DocsDrawer.tsx`, `pwa/src/docs/drawerDocsHost.ts`, `pwa/src/session/useSessionDocsDrawer.ts` | The drawer opens at any in-app Docs address, follows links inside itself, and has a Previous control (D-9236). |
| Sourced | A programme's facts | `programs` in `coord.db`: `slug`, `homeProject`, `specPath`; `shared/api.ts#ledgerPath`; `shared/ledgers.ts#isProgramSlug` | The ledger is `docs/superpowers/programs/<slug>.md`. The pinned spec is a `specs` path or null, and the home project is a project name or null. |
| Sourced | Docs settings reach `coord.db` | Parity spec §7 | The Docs routes call two plain functions that `composeDocs` is given (`server.ts` passes `CoordStore`'s reader and writer), so `server/src/docs` imports no coordination module. |
| Sourced | A recorded non-goal | `docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`, §3.1 "Reserved" | "`docs/superpowers/programs/` is not a section: programme ledgers are not addressable (non-goal)." This spec reverses that, and says so here. |

### 1.2 What was measured (2026-12-03, this repository at `2d3b20f98c`)

| Measure | Value |
|---|---|
| Ledgers (`docs/superpowers/programs/*.md`, the template included) | 40 |
| Markdown links in all ledgers | 41, in 3 ledgers. 37 ledgers have none |
| The native Docs reader ledger | 459,392 bytes, and 38 Markdown links, of which 5 point into a section; the rest are GitHub links |
| The two largest ledgers | 833,407 and 800,006 bytes, with no Markdown links |
| Task-note folders | 9, holding 365 Markdown files. The largest holds 159 |
| Ledgers with a `Key documents` heading | 0 on `main` |
| Code spans whose whole text is a section path ending in `.md` or `.html` | In all 40 ledgers. 218 distinct paths across them, 204 of them present on `main`. The native Docs reader ledger has 35, desktop polish 13, overlord 6 |

> [!IMPORTANT]
> Ledgers name documents in code spans, not as links. Under links alone, 37 of the 40 programmes would list only their
> ledger, their task notes and, as key, their pinned spec. For that reason the rule's owner agreed on 2026-12-03 that a
> whole-path code span counts as a link (§1.3).

### 1.3 The rule this builds on (agreed between the two coordinators, 2026-12-03)

The set, the groups, the key documents and the not-on-the-default-branch rule were agreed before this spec. Two parts
were agreed while it was written: the code-span reference and the title. They are restated here in the spec's own words
and are not reopened. Two readings are added, each marked.

- **The set.**
  - The ledger, `docs/superpowers/programs/<slug>.md`.
  - Every Markdown file under `docs/superpowers/programs/<slug>/` (the task notes).
  - Every link in the ledger whose target, resolved from the ledger's own folder, is a repository path under one of
    the six document sections, fragment stripped.
  - Every code span in the ledger whose whole text is a repository path under one of those sections, ending in a
    document's extension. It counts as a link to that path. A span holding anything else does not count: a glob, a line
    number, a fragment, two paths, a command, or words around the path. A span gets the same resolution, the same
    collapse of duplicates and the same handling of a path not on the default branch as a link. Its cost was accepted:
    a document of another programme that a ledger mentions in passing is listed.
  - External links, paths outside those sections, and paths that are not documents do not count. Duplicates collapse
    to one entry.
  - *Reading, N14:* a document is a file whose content class is `markdown` or `html`.
  - *Reading, N15:* a link into the programmes folder, such as another programme's ledger, does not count: the rule
    names the six sections.
- **The groups.** These go by path. A spec is under Specs and a plan under Plans. The ledger and its task notes are
  under Notes. A document in any of the other four sections is under that section's name.
- **The key documents.**
  - They come from the ledger's level-two heading whose text is exactly `Key documents`. Only one counts, and the first
    wins.
  - The key entries are the Markdown links, or the whole-path code spans, in that heading's list items, up to the next
    level-two heading. Plain lines there are ignored, so the group always comes from the path, never from a label.
  - A key entry is in the set even when nothing else links to it.
  - Without that heading, the key documents are the pinned spec and the newest plan the ledger references (by a link
    or a whole-path code span), newest by the
    date in the plan's file name.
- **The title (ruled 2026-12-03).** A row's title is its link text. Anything with no link text of its own takes the
  file-name title every listing draws today (`docTitle`, its one owner). That covers a code span, a task note, the
  ledger and a fallback key document. A title from a document's first level-one heading is Later (§9): no listing reads
  a heading today. It would cost one show per row, and one task-note folder alone holds 159 files. The other way is a
  new batched read by blob, behind its own capability word.
- **A document that is not on the default branch.** It is listed, and marked as not on the default branch. Opening it
  uses the reader's rule for such a path (wave 88): it opens on a branch that has it, and the page says so. If no
  branch has it, the row stays, switched off, and says why in words. The ledger is read from the default branch. A
  ledger that is not merged yet is listed from its own branch only if the reader's existing ref rule gives one.
  Otherwise the programme has no list yet.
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
  participant F as Programme facts port (L2)
  participant T as Listing and show (L3, ccd)
  participant Y as Set decision (L1)
  participant X as Branch lookup (wave 88)
  W->>S: GET programme?slug=s
  S->>S: parse, then the micro-cache by generation and pin
  S->>F: facts for s: home project, pinned spec
  S->>T: the listing at the default branch (cached flight)
  S->>T: show the ledger at that commit, at most 2 MiB
  S->>Y: ledger text, listing, pinned spec
  Y-->>S: entries, groups, key, absent paths
  S->>X: at most 8 absent paths, key ones first
  X-->>S: a branch, or none, or unmeasured
  S-->>W: one answer
```
*Figure 2. The read, in order. Every step after the parse is a read that exists today, except the facts port. The set
decision is pure and gets everything it needs as values. The lookups of absent paths are bounded, and a path past the
bound is marked unchecked rather than looked up.*

## 3. The programmes folder: a seventh section

This section weighs how the ledger and the task notes become servable, counts what each option touches, and names
the rules and tests that say "six".

### 3.1 Options

The Notes rows must open their document in place, in the drawer and on the page. Whatever serves the list must
therefore also serve the files.

| Option | What it is | Places it touches (read, not estimated) | Verdict |
|---|---|---|---|
| A. A seventh section | `programs: 'docs/superpowers/programs'` in `DOC_SECTIONS`, its parity copy in ccd, and a new capability word | 7 source files and 9 test files (§3.3). No new verb and no new route to open a file. Every Docs read, the tree view and `resolveDocRef` take it from the table | **Chosen** |
| B. Serve the folder only through the new read | A new ccd verb reads the ledger and lists the folder, and the server serves those bytes through the new route | A new verb with its capability, whitelist row and argv builder; a route that serves files beside the existing `file` route; and a page kind for a note that has no section. A new page kind would reach 81 kind branches in 17 files of `pwa/src` and `shared/docs.ts` | Rejected: a second way to open a document |
| C. Move ledgers into an existing section | For example under `plans/` | Every ledger, `ledgerPath`, the coordinator and worker skills, the ledger guard and every brief that names a ledger path | Rejected: a migration out of proportion |
| D. A seventh section left out of listings | Option A plus a flag that keeps `programs` off the index and the project page | Option A, plus a second rule in the index and the project page | Rejected: a hidden section is a second mechanism. A ledger is a document of the repository like a spec |

### 3.2 What the seventh section is

- **Its slug, folder and label.** Slug `programs`, folder `docs/superpowers/programs`, and label "Programmes" (one is
  "programme"). It goes last in `DOC_SECTIONS`, so the order of the other six does not move. Its listing order is
  alphabetical (`SECTION_ORDER`).
- **Its capability word, `docs-sections-v3`.** ccd echoes it in `ccd caps` beside `docs-sections-v2`. The server names
  `programs` to ccd only behind it.
  - `DOCS_SECTION_GATED` becomes a table of the word each section needs: `null` for the first four, `docs-sections-v2`
    for `vision` and `promise`, and `docs-sections-v3` for `programs`.
  - `docsSectionsServed` asks for the word of the section it is given, rather than one fixed word.
  - The type is a `Record` over the slugs, so a slug with no row does not compile.
- **Outside folders.** These see the same seven (N10). The folder read's wall stays "section directories only",
  now seven of them. A folder rarely holds a programmes folder, and a second section list for folders would be a
  parallel table. The security row of the parity spec §8 changes its count only.
- **Item links.** `shared/ledgers.ts#segmentsNameADocument` derives from `DOC_SECTIONS`, so a path in the programmes
  folder will count as a document there too. That is intended: a ledger is a document.

### 3.3 Places that pin six, read on 2026-12-03

**Source, edited by the first build wave:**

| File | What it holds |
|---|---|
| `shared/docs.ts` | `DOC_SECTIONS`, plus the word "six" in its comment |
| `ccd/ccd` | The helper's `SECTIONS` line, and the `ccd caps` echo of the new word |
| `server/src/ccdargv.ts` | The new word's constant, beside `DOCS_SECTIONS_CAP` |
| `server/src/docs/policy.ts` | `DOCS_SECTION_GATED`, now a word per section |
| `server/src/docs/ccdsource.ts` | `docsSectionsServed`, by section |
| `pwa/src/docs/docsTree.ts` | `SECTION_LABEL`, `SECTION_ORDER` and `SECTION_LABEL_ONE` |
| `shared/ledgers.ts` | Not edited: `DOC_SERVER_SECTION` derives from the slugs, and adds `vision` and `promise` again by hand, now redundant. The build tidies it only if it touches the file |

**Tests that pin six or the six names:**

| Test | What it pins |
|---|---|
| `server/test/docs-shared.test.ts` | `DOC_SECTIONS` and `DOC_SECTION_SLUGS`, both equal to the six |
| `server/test/docs-grammar.test.ts` | `DOCS_SECTION_RE_BODY` as the six joined |
| `server/test/docs-parity.test.ts` | ccd's `SECTIONS`, as ordered pairs |
| `server/test/ccdCapTokens.ts` and `server/test/ccd-archive.test.ts` | The known capability words |
| `server/test/ccd-docs-tree.test.ts` | "six sections", and the rows for an absent `vision` and `promise` |
| `server/test/ccd-docs-folder-read.test.ts` | "only the six sections list" |
| `server/test/docs-source-w5b.test.ts` | The gate for the sections that came with a word |
| `pwa/test/docs-tree.test.ts` | Each label table's keys equal to `DOC_SECTION_SLUGS` |
| `server/test/ccd-docs-where.test.ts` | Its case "a section outside the six" stays true; only its name changes |

**Rules pages that say "six".** No page that the repository's rules hang on says six: neither `CLAUDE.md`, `README.md`
nor any skill. The word appears in about 38 dated specs, plans and task notes, as their history. They stay as written.
This spec records the change. The operator's own instruction file outside this repository also says the reader renders
six sections. Updating it is the operator's job, and the hand-over note says so.

## 4. The address

This section settles the one Docs address for a programme's list, and what it shows when there is no list to draw.

### 4.1 Options

| Option | Address | Cost | Verdict |
|---|---|---|---|
| A. The programme's folder page | `/docs/<project>/programs/<slug>/` | The grammar parses it today (a path page with a trailing slash). One pure predicate in the reader, `programmePageOf(loc)`, picks out a path page in `programs` whose path is a single segment that is a programme slug, with a trailing slash. It names what the list is: what is in this programme | **Recommended** (W1) |
| B. A new page kind | `/docs/<project>/programme/<slug>` | A new `DocsPageLocation` kind: the parser, `docsPageUrl`, and 81 kind branches in 17 files. A reserved second segment must never become a section slug | Rejected: the same meaning, at far more places |
| C. A query key on the project page | `/docs/<project>?programme=<slug>` | `PAGE_KEYS_BY_KIND.project` gains a key, and the project page becomes two views | Rejected: one address, two pages |

With option A, a deeper path in a programme's folder, such as `programs/<slug>/notes/`, stays an ordinary directory
page. The ledger stays at `programs/<slug>.md`, a document page. A programme with no task-note folder still has a list:
the predicate decides before the tree view looks for the directory.

### 4.2 What the address does

- **The drawer and the page.** See all is a plain Docs link, so `useTabLink` takes it to the drawer under a session
  screen and to the Docs page elsewhere. Inside the drawer, a row follows the drawer's host. Previous steps back to the
  list (D-9236), and on the page Back does the same.
- **Bookmarks and sharing.** The address names the list. The head's Open in browser carries it, and with it any `?ref=`.
- **`?ref=<branch>`.** The list reads the ledger at that branch. Each row is still marked against the default branch.
- **Its name in the drawer.** The drawer's bar shows "Programme" and the name built from the slug
  (`shared/api.ts#programmeNameFromSlug`), not the folder's name.

### 4.3 What it shows when there is no list

| Case | The read answers | The person sees |
|---|---|---|
| A project the reader does not serve | The listing's own failure (`unknown-project` and its family) | Today's failure view, with its words |
| A programme with no row and no ledger | `no-such-programme` | "No programme by this name in {project}." with a link to the project's programmes section |
| A programme with a row and no ledger anywhere | `no-ledger` | "{Name} has no ledger on the default branch yet, and no branch has one." |
| A ledger only on a branch | `no-ledger`, with the branch that has it | One redirect, replacing the history entry, to the same address at `?ref=<branch>`. The redirect note says the list is shown from that branch (wave 88's note) |
| A row whose home project is another project | `programme-elsewhere`, with that project | One redirect, replacing the entry, to the home project's address |
| A ledger with no programme row (a programme this server never recorded) | A list, marked `unrecorded` | The list. The key documents fall back without a pinned spec, and the head says "This server has no record of this programme." |

## 5. The read

This section gives the read's route, gate, answer, failure words, caps and freshness. Then it writes the set rule as
a pure decision and places each part in a ring and a context.

### 5.1 The route and its gate

`GET /api/docs/:project/programme?slug=<slug>[&ref=<branch>]` is registered in `server/src/docs/routes.ts`, beside
`/where`, inside the one Docs plugin.

- **Gate.** It is session-gated when sign-in is armed, like every Docs read. It takes no box token. The Docs marker
  header check and the response headers apply to it.
- **Census.** It joins `DOCS_DOORS` in `server/test/box-token-census.test.ts` and the Docs count in
  `server/test/auth-gate.test.ts`. It is not a box-token lane.
- **Capability.** The read asks `capSupported` for `docs-sections-v3` before any read. A box without the word answers
  `unsupported`. A box whose caps were never measured answers `caps-unknown`.
- **Parse (L1).** `parseDocsApiQuery('programme', …)` admits exactly `slug` and `ref`. `slug` must pass
  `isProgramSlug` and the path grammar as `<slug>.md`. `ref` must pass `parseDocsRef`. Any other key is `bad-request`.
- **Flight, lane and cache.**
  - The read joins one flight keyed by node, project, slug, ref, the pinned spec and the project's generation.
  - Its own work is one show of the ledger, booked on the read lane as a show-sized job, plus its branch lookups. Each
    lookup goes through the where read's own flight, lane booking and cache.
  - A believed answer fills a micro-cache beside the where cache: `DOCS_PROGRAMME_CACHE_MS = 30000`, at most
    `DOCS_PROGRAMME_CACHE_ENTRIES = 64`. A Refresh, which bumps the generation, retires it.
  - The links parsed from one ledger are kept by that ledger's blob (`DOCS_PROGRAMME_PARSE_MEMO = 16` blobs): a blob
    never changes, so a ledger is parsed once per version.
  - A failure is never cached, and neither is an answer with a lookup that was not measured.

### 5.2 The answer

The wire types are L0, in `shared/docs.ts`, and the URL is built once, by `docsApi.programme`.

| Field | Meaning |
|---|---|
| `project`, `slug` | The ask, echoed |
| `recorded` | `true` when the server has a row for this programme, `false` when it does not (§4.3, the last row) |
| `ledger` | `{ path, served, commit, onDefault }`: the ledger's path in `programs`, the ref and commit it was read at, and whether that is the default branch |
| `keyFrom` | `'heading'` when the `Key documents` heading was found, `'fallback'` when not, `'none'` when the fallback found nothing |
| `groups` | In order: Specs, Plans, Notes, then Product design, Conventions, Vision and Promise. Each is `{ group, entries }`, and an empty group is left out |
| `count` | Every distinct entry of the set, counted whole, even past the listing cap |
| `listed` | The entries sent, at most `DOCS_PROGRAMME_MAX_ENTRIES` |
| `bounded` | `{ links, entries, lookups }`: whether the link scan stopped at its cap, whether entries were cut, and how many absent entries were left unchecked |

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
| `list-ref` | The list was read at `?ref=` and that branch has it | Opens at the same `?ref=` |
| `branch`, with the branch | The lookup found a branch that has it | Opens at `?ref=<branch>`, and is marked with the branch |
| `nowhere` | The lookup measured every branch, and none has it | Switched off, with the reason |
| `unchecked` | Past the bound of 8 lookups | Opens the default address. Wave 88's fallback decides at open |
| `unmeasured`, with the failure word | The lookup failed or was bounded | Opens the default address, marked "could not be checked" |

### 5.3 Failure words

The read adds five words to `DOCS_FAILURES`. Every other failure is a word that exists today, passed through as it came.

| Word | Status | When | Retry |
|---|---|---|---|
| `bad-programme` | 400 | The slug fails `isProgramSlug` | none |
| `no-such-programme` | 404 | No row, and no ledger at the served ref or on any branch | manual |
| `no-ledger` | 404 | A row and no ledger at the served ref. Its context names a branch that has one, if the lookup found one | manual |
| `programme-elsewhere` | 409 | The row's home project is another project. Its context names that project | none |
| `ledger-too-large` | 413 | The ledger's listed size is over `DOCS_PROGRAMME_LEDGER_MAX_BYTES`, decided from the listing before any show | none |

- **Unreadable** answers keep today's words: `caps-unknown`, `unsupported`, `docs-busy`, `git-failed`, `git-timeout`,
  the listing's and the show's own words, and the link words.
- **A facts read that fails** answers `programme-unmeasured` (503, retried automatically). That is a sixth word, never
  folded into `no-such-programme`: a missing row and a row that could not be read have different remedies.

### 5.4 The set, as a pure decision

The rule of §1.3 is one function, `programmeDocSet`, in a new L1 module, `server/src/docs/programmeSet.ts`. It does no
I/O and takes everything as values:

```
programmeDocSet({
  slug, ledgerText, ledgerOnDefault,
  listing: entries at the served ref,      // DocsEntry[]
  defaultListing: entries at the default,  // the same array when no ref was asked
  facts: { recorded, specPath | null },
}) -> { entries, groups, count, keyFrom, absent, bounded }
```

```mermaid
flowchart TD
  T["ledgerText"] --> M["CommonMark parse<br/>(links, inline code, level-two headings)"]
  M --> R1["A link: its target and its text"]
  M --> R2["A code span: its whole text"]
  R2 --> S{"Exactly one section path<br/>ending .md or .html?"}
  S -- "no" --> X["Not counted"]
  S -- "yes" --> R3["The same reference, written<br/>relative to the ledger's folder"]
  R1 --> REF["ledgerReference: resolveDocRef<br/>from programs/slug.md"]
  R3 --> REF
  REF --> F{"kind doc, one of the six sections,<br/>a markdown or html file?"}
  F -- "no" --> X
  F -- "yes" --> U["The set, fragment stripped,<br/>duplicates collapsed"]
  M --> K{"A level-two heading,<br/>exactly Key documents?"}
  K -- "yes, the first" --> KH["Its list items' references, in order"]
  K -- "no" --> KF["The pinned spec, then the newest<br/>referenced plan by the date in its name"]
  KH --> U
  KF --> U
  N["The listing: programs/slug.md<br/>and programs/slug/**.md"] --> U
  U --> G["Groups by section,<br/>key rows first, then the section's order"]
  G --> W["Each entry checked against the listings:<br/>default, list-ref, or absent"]
```
*Figure 3. The set decision. A CommonMark parse finds the links and the code spans, so nothing inside a fenced code
block counts. A whole-path code span becomes the same reference a link would be, so both forms go through one function,
`ledgerReference`, and the span is one case of it. That function resolves with the reader's one resolver,
`resolveDocRef`, from the ledger's own place, which needs the ledger to be in a section. The seventh section gives that.
The decision ends by marking each entry against the listings; the route then looks up the absent ones.*

- **The parse (N5).** A CommonMark parse finds inline links, reference links and their definitions, each with its text,
  inline code spans, and every level-two heading. A hand-written scanner would count a link or a span inside a fenced
  code block, which the reader draws as code. The parse is `mdast-util-from-markdown`, the library under the console's
  own `remark-parse`, added to the server package with no extensions. The build measures the parse time of the largest
  ledger and records it.
- **One reference function.** `ledgerReference(slug, ref)` takes `{ form: 'link', target, text }` or
  `{ form: 'span', text }` and answers a `{ section, path, text }` or nothing.
  - A link goes straight to `resolveDocRef({ section: 'programs', path: slug + '.md' }, target)`.
  - A span first passes one test. Its whole text, with no space at either end, must be one repository path: it starts
    with one of the six section folders, has no space, `#`, `?`, `:`, `*`, `[` or `]` in it, and ends in `.md` or
    `.html`. A span that fails the test is not a reference. One that passes is rewritten as a target relative to the
    ledger's folder (`../../../` and the path, since the ledger sits three folders down) and goes through the same
    `resolveDocRef`. So the grammar, the climb check and the section match are one code path for both forms. A span
    carries no text, so it takes the file-name title.
  - The cases are pinned in one table: a whole path; a path with a line number (`x.md:12`); a fragment (`x.md#a`); a
    glob; two paths; a command (`cat x.md`); a path outside the six sections; a path in the programmes folder; a span
    inside a fenced block; and the same path as a link and as a span, which collapse to one entry with the link's text.
- **The text of a link** is its plain text, with markup dropped, control characters removed and whitespace collapsed,
  cut to `DOCS_PROGRAMME_TITLE_MAX_CHARS = 200`. An empty text has no title of its own.
- **The date in a file name** is read by one function. `docTitle` moves from `pwa/src/docs/docsTree.ts` to
  `shared/docs.ts` (L0), and the reader imports it from there, so the server's "newest plan" and the reader's date label
  are one rule.
- **The order within a group.** Key rows come first, in key order, then the rest in the section's listing order
  (Specs and Plans newest first, the others alphabetical). In Notes, the ledger comes first, then the task notes.
- **The pinned spec** is a repository path. Only a `specs` path is ever pinned (`isSpecPath`), and it becomes
  `{ section: 'specs', path }` by removing the section's folder.

### 5.5 Rings and contexts

Every new part is in the Docs context, C9, except the one read of `programs`. That stays with `CoordStore`, its one
owner, in C5.

| Part | File | Ring | Context |
|---|---|---|---|
| The section row, the answer types, the caps, the new words, `docsApi.programme`, `docTitle` | `shared/docs.ts` | L0 | Shared kernel (Docs vocabulary) |
| The query parse, and the cache key | `server/src/docs/policy.ts` | L1 | C9 |
| `programmeDocSet` | `server/src/docs/programmeSet.ts` (new; a role in `DOCS_RING_ROLES`) | L1 | C9 |
| `DocsProgrammeFacts`, declared by its consumer | `server/src/docs/ports.ts` | L2 | C9 |
| The facts read: one `SELECT homeProject, specPath FROM programs WHERE slug = ?` | `server/src/coord/ledgersStore.ts`, beside `goalsFor` | L3 | C5 |
| Wiring the facts function into the Docs plugin | `server.ts`, through `composeDocs`, as the Docs settings functions are wired | L5 | K |
| The route: parse, gate, cache, flight, then the decision and the lookups | `server/src/docs/routes.ts` | L4 | C9 |
| The client method | `pwa/src/lib/api.ts` | L3 | K |
| `programmePageOf`, and the rows' words | `pwa/src/docs/programmeList.ts` (new) | L1 | C9 |
| The list view | `pwa/src/docs/ProgrammeListView.tsx` (new), mounted by `DocsScreen` | L4 | C9 |

**How the Docs context asks for the pinned spec (N4).** The port is declared in `ports.ts` by its consumer, the Docs
route. It answers one of three things:
- `{ state: 'recorded', homeProject, specPath }`;
- `{ state: 'unrecorded' }`;
- `{ state: 'unreadable' }`.

It is wired exactly as the Docs settings reach `coord.db` today: `server.ts` passes a plain function over `CoordStore`
to `composeDocs`. So nothing writes a second copy of the pin, and no file of `server/src/docs` imports a coordination
module. The alternative, falling back on the ledger alone with the newest linked spec as key, was weighed and rejected.
Most ledgers link nothing (§1.2), so for most programmes it would find no key spec at all.

### 5.6 Caps

Each cap is a literal of its own in `shared/docs.ts`, never an alias of a neighbour.

| Cap | Value | What the person sees at it |
|---|---|---|
| `DOCS_PROGRAMME_LEDGER_MAX_BYTES` | 2 MiB (the largest ledger today is 833,407 bytes) | `ledger-too-large`: "This programme's ledger is larger than Docs reads for a list ({size}). Open the ledger itself." with a link to it |
| `DOCS_PROGRAMME_MAX_LINKS` | 5,000 references (links and code spans) scanned | The list, and one line: "Only the first 5,000 links and paths in the ledger were read." |
| `DOCS_PROGRAMME_MAX_ENTRIES` | 500 entries sent | The list, and "Showing 500 of {count}." Key entries are sent first |
| `DOCS_PROGRAMME_MAX_KEY` | 50 key entries | Key entries past 50 are listed, not marked key |
| `DOCS_PROGRAMME_MAX_LOOKUPS` | 8 branch lookups per read, key entries first | Past 8, rows are `unchecked` and open the default address |
| `DOCS_PROGRAMME_TITLE_MAX_CHARS` | 200 | The title ends with an ellipsis, and the row's details carry the path |
| The read's own deadline | The show's and each lookup's, as today | A lookup that runs out is `unmeasured` |

### 5.7 Freshness

The answer is as fresh as the default branch's listing it was read from. It carries no clock of its own beyond
`cacheAgeMs`, as the where read's answer does.

- **The list page** is a path page, so `DocsHead` draws its usual truth line above the list: the served ref, its short
  commit and the fetch's age. Refresh is the existing project refresh, which bumps the generation and so retires the
  cached answer.
- **The card** shows no time. Its See all opens the list, which shows it.

## 6. The list

This section says what a person sees, at a desk, at 900 px and on a phone, in the drawer and on the page. The list is
drawn by the tree view's rows, so there is one row renderer.

### 6.1 Rows and marks

- **A group heading** is the group's name and its count, drawn as the project page draws a section row's label
  (`SECTION_LABEL`).
- **A row** is `DocLinkRow`: the title, its date label when the file name has one, and badges. Its details (the row's
  `title`) carry the path.
- **The key mark** is a badge with the word "Key", never a colour alone. Key rows lead their group.
- **A row not on the default branch** carries a badge "on {branch}" and opens at that branch's `?ref=`. An `unchecked`
  row carries "not on the default branch" and opens the default address, where wave 88's fallback takes over. An
  `unmeasured` row carries "not on the default branch; other branches could not be checked".
- **A switched-off row** (`nowhere`) is `docs-row docs-row-off` with its note: "Not on any branch of this repository."
  It is not a link and takes no focus. Screen readers read its note.
- **The count** heads the list: "{count} documents · {k} key", with "Showing {listed} of {count}" when cut.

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
| Any failure | `DocsFailureView`, with its Retry where the word's retry class has one, and the words of §4.3 for the new words |
| A list from a branch | The wave 88 redirect note above the list |

### 6.4 Keyboard and focus

These are the tree view's rules, unchanged. Every row that opens is a link in the tab order, a switched-off row is not,
and Enter on a row follows it. Group headings are headings (`h2`) for screen-reader navigation, not tab stops. In the
drawer the order is the bar, Previous, the head, then the list (§6.3 of the drawer spec). Returning to the list with
Previous puts focus back on the row that was opened, if it is still there.

## 7. What the card receives

This section is the card's interface only. The card itself belongs to the desktop polish programme.

- **The call.** The card calls the same read, `docsApi.programme(project, slug)`, through `pwa/src/lib/api.ts`. The
  project is the programme's home project, else the session's own project. A `programme-elsewhere` answer names the
  right one, and the card asks again once.
- **What it reads.** It takes the answer's key entries, in `keyRank` order, and `count`. A small L0 helper,
  `programmeKeyDocs(answer, n)`, picks the first `n` key entries, each with its title, its `where` word and its address
  built by `docsPageUrl`. The card imports only L0 and draws its own rows. It shows four, the card's own rule.
- **See all.** Its address is `docsPageUrl({ kind: 'path', project, section: 'programs', path: slug, dirSlash: true,
  ref: null, … })`, which the helper also returns.
- **When there is nothing.** On a failure word, or with `keyFrom: 'none'`, the card decides its own empty or failed
  state. The read never answers an empty success for a failure.

## 8. Security and privacy

A ledger is text a session wrote. The read treats it as data and acts only on what the parse and the listing prove.

| The read never | Wall |
|---|---|
| Reads a path outside the seven sections | Every entry comes from `resolveDocRef`, whose `doc` arm requires a section folder and the path grammar. A `repo`, `external`, `refused` or `self-contained` answer is dropped |
| Follows a link off the repository | External links are not counted, and nothing fetches a URL |
| Reads a file because a link or a code span names it | A link or a span becomes an entry only through `resolveDocRef` and a match in the listing, the same check for both. The only ccd calls the read makes are the ledger's show (by its listed blob) and the bounded lookups, whose section and path passed the grammar |
| Passes raw HTML to the reader | Titles are plain text drawn through React. A link's markup is dropped by the parse, and an HTML block in the ledger contributes no link |
| Runs on unbounded input | The ledger's size is checked from the listing before the show. Links, entries, key entries, lookups and titles are each capped (§5.6) |
| Reveals more than the reader does | Every entry is a file the ref view lists, or a branch name the where read would answer to the same session (accepted in wave 88, E9) |

**The repository is public.** This spec names no private thing. Its sketches use `project-a`, `programme-a` and
`ws/a`. The read sends nothing outside the console and the fleet box.

## 9. Delivery

This section gives the build waves a plan would have, the order of the two boxes, what each wave proves, and what is
left out on purpose.

```mermaid
flowchart LR
  W1["Wave 1: the seventh section<br/>ccd row and word first,<br/>then the server's gate"] --> W2["Wave 2: the read<br/>port, decision, route,<br/>L0 types and caps"]
  W2 --> W3["Wave 3: the list<br/>folder page predicate,<br/>view, words, browser proof"]
  W3 --> W4["Wave 4: the hand-over<br/>programmeKeyDocs and the<br/>card's interface note"]
  F["Fleet box moves first"] -.-> W1
  S["Server box moves second"] -.-> W2
```
*Figure 4. Four build waves, in order. Wave 1 is the only one that touches the fleet box. Waves 2 to 4 are the server's
and the reader's. The card's own work is the desktop polish programme's, after wave 4.*

| Wave | What lands | What it proves |
|---|---|---|
| 1. The seventh section | The `DOC_SECTIONS` row, ccd's parity line and `docs-sections-v3`, `DOCS_SECTION_GATED` by word, the three label tables, and the tests of §3.3 | A characterization case first: today's server and reader read a listing and an index row that carry an unknown seventh slug without failing. The parity test is green, a ledger and a task note open on the Docs page, and an old box answers `unsupported` for `programs` |
| 2. The read | L0 types, caps and words; `programmeDocSet`; the facts port, its read and its wiring; the route, its census rows, flight and cache | Every rule of §1.3 is pinned as a case of the pure decision, including a link inside a code fence, a duplicate, a fragment, a link above the root, a link into `programs`, and a heading that appears twice. Every failure word is pinned apart. The lookup bound is pinned. The parse time of the largest ledger is measured and recorded |
| 3. The list | `programmePageOf`, `ProgrammeListView`, the words, the drawer's bar name | Jsdom cases for each `where` word and each state of §6.3, and a browser run at 1280, 900 and 390 px in the drawer and on the page: open a row, then Previous back to the list, with focus on that row |
| 4. The hand-over | `programmeKeyDocs`, and a note for the desktop polish coordinator with the interface of §7 | The helper's cases. The card's own wave proves the card |

**Box order: fleet box first (W2).** This is the order wave 5b used for `vision` and `promise`. A new ccd lists
`programs` to every server, so wave 1 first pins that today's server and reader tolerate a slug they do not know. If
that pin is red, the order flips: the reader's tolerance ships first, on the server box, and the fleet box follows.
Either way, a new server asks less of an old box, never more: without the word it answers `unsupported`. Nothing on
the wire changes number, and `FLEET_PROTO` does not move.

**Left out on purpose.**
- The card itself.
- Highlighting a heading on arrival.
- Comments on a ledger: a ledger is not a section-comment target in this delivery.
- Editing the ledger template to carry `Key documents`, which is the coordinator skill's file.
- Titles from a document's first heading (ruled Later, §1.3).

## 10. Decisions

These are proposed by this design, except N6 and N12, which the coordinator ruled while it was written. The set rule
itself was agreed before it (§1.3) and is not in this table.

| # | Decision | Options considered | Proposed, and why | Status |
|---|---|---|---|---|
| N1 | Serving the programmes folder | A seventh section; the read only; move ledgers; a hidden section | A seventh section: rows must open in place, and it adds no verb and no second way to open a document | Proposed |
| N2 | The list's address | The folder page; a new page kind; a query key | The folder page: the grammar parses it today (W1) | Waiting |
| N3 | Where the set is decided | A server read over existing reads; a new ccd verb; the browser | The server, in L1: one owner for the card and the list | Proposed |
| N4 | How Docs learns the pinned spec | A consumer port wired over CoordStore; an import; the ledger alone | The port, as the Docs settings are wired. The ledger alone finds no key spec for most programmes | Proposed |
| N5 | Finding links | A CommonMark parse; a hand scanner; the ccd helper | A CommonMark parse: a link in a code block must not count | Proposed |
| N6 | A row's title with no link text | The file-name title; a batched heading read; learned headings | The file-name title, with no new verb; a heading read by blob is Later | Agreed |
| N7 | Rows not on the default branch | 8 lookups and the rest unchecked; a lookup each; none | 8 lookups, key rows first. Past the bound, wave 88 decides when the row is opened | Proposed |
| N8 | Where key rows go | First in their group with a Key badge; a lead group repeating them | First in their group: no row twice | Proposed |
| N9 | Caching | A 30 s micro-cache and a parse memo by blob; none | Both: a list opened twice reads once, and a ledger is parsed once per version | Proposed |
| N10 | Outside folders | The same seven sections; a flag that keeps six | The same seven: one table | Proposed |
| N11 | The section's capability | A new word; reusing the old one | `docs-sections-v3`: an older ccd already says v2 | Proposed |
| N12 | Which references count | Markdown links only; whole-path code spans too | Both, through one function: 37 of 40 ledgers link nothing | Agreed |
| N13 | Box order | Fleet first; server first | Fleet first, behind a tolerance pin (W2) | Waiting |
| N14 | What a document is | Markdown and HTML; every file the reader opens | Markdown and HTML: the forms a spec, plan or note takes | Proposed |
| N15 | A link into the programmes folder | Not counted; counted | Not counted: the agreed rule names the six sections | Proposed |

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

**Waiting on a ruling**
- **W1, the address.** (a) Recommended: the folder page, `/docs/<project>/programs/<slug>/`, which the grammar parses
  today. (b) A new page kind, `/docs/<project>/programme/<slug>`, which reaches 81 kind branches in 17 files.
- **W2, the box order.** (a) Recommended: the fleet box first, as wave 5b did, behind wave 1's tolerance pin. (b) The
  server box first, always.

**Later**
- Titles from a document's first level-one heading: a batched read by blob, behind its own capability word. It is
  later because no listing reads a heading today, and one per row would cost a show each (159 files in one folder).
- The `Key documents` heading in the ledger template, which is the coordinator skill's file.
- A highlight on the heading a link arrives at.
- Comments on a ledger.
- The operator's own instruction file names six sections. Updating it is the operator's job.
