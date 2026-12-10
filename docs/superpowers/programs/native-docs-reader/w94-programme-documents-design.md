# Wave 94: a programme's documents, the design (task note)

Run 4807, ticket `x6-n2-programme-doc-list`. Design only: the spec
`docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`, plus one dated amendment line in each of three
older specs. No source file, plan or ledger was changed. Every count below was measured at `main` `2d3b20f98c` on
2026-12-03, and each names its method.

Carried into the tree by wave 95 (build 1). Four sentences that build 1 made false are corrected in place, each marked
"corrected in build 1"; the W95 note, `w95-programme-docs-build-1.md`, names each one.

## What the ledger should learn

- **The design** adds a seventh section (`programs`, behind `docs-sections-v3`), uses the programme's folder page as
  the list's address, and adds one server read, `GET /api/docs/:project/programme?slug=`. The read is composed from one
  or two listings, one show of the ledger and bounded branch lookups. A pure scanner reads the ledger, and the set rule
  is one pure decision in the Docs context. The files decide whether a programme has a list. The pinned spec and home
  project come in through a port the Docs context declares, asked only when needed.
- **Ruled during the wave (coordinator, 2026-12-03):**
  - A whole-path code span counts as a link. The rule's owner agreed. Both forms go through one function.
  - A row's title is its link text, else the file-name title. Titles from a document's first heading are Later.
- **Ruled in fix round 1 (coordinator, 2026-12-03, on review run 4811):**
  - The address is the folder page, valid once `programs` is a section.
  - (Server box first, with two carried constraints: replaced in fix round 2, below.)
  - No Markdown library on the server: a bounded single-pass scanner that ccrc owns.
  - Ledgers take no section comments in this delivery, enforced by one L0 predicate that the comment doors and the
    Comment mount both ask. Ledger comments routed by programme are Later.
  - Under `?ref=` the ledger is read at that view, drafts included: a deliberate widening.
  - The files decide; the programme row only enriches. One path gate for every path.
  - Focus on Previous is new behaviour, built in the drawer; on the page, the heading.
  - One L0 table of section words: the tree says "programmes", the list says "Notes".
  - The card's helper returns every key entry with its group, and takes no count.
- **Ruled in fix round 2 (coordinator, 2026-12-03, on review run 4820):**
  - **No box order, by the wire rule.** ccd's three listing reads (`docs-tree`, `docs-index`, `docs-folder-read --op
    tree`) take `--sections v3` and list `programs` only with it; the server sends it only behind `docs-sections-v3`.
    Either box may move or roll back first, so the ledger carries **no** rollout constraint for this delivery. Measured:
    the agent's grants are verb-and-flag prefixes, so the added tokens need no whitelist change and no new verb.
  - The path gate is one L0 function, `docsLookupPlace`, which the where route's parser calls too.
  - The table of section words keeps today's words exactly, and gains an order column; the list-group column is the
    only new vocabulary.
  - The listing decides the page: files under a programme's folder with no ledger keep the directory page. `TEMPLATE`
    is never a programme (`PROGRAMME_TEMPLATE_SLUG`, new; no existing owner).
  - Under `?ref=`, `entryView` decides presence and the ledger's pin; never a redirect to the ref in view.
  - The read asks in first-match order: the view, the default listing, the lookup, the facts last.
  - `commentOffer` is the Comment offer's one decider; `section-no-comments` is 400, as `not-markdown`.
- **Ruled in fix round 3 (coordinator, 2026-12-03, on review run 4825):**
  - Every entry carries `onDefault` (`yes`, `no`, `unmeasured`) apart from `where`; a `no` row is marked in any view.
  - Outside-folder file reads gated by the word; folder tree key and index cache take it (17 source files and 34 test
    files in wave 1, corrected in build 1: the design's search said 18 and about 30).
  - The read is mask-exempt; one base sentence per new word; row 6's ref-in-view arm; the scanner's closer and pass list.
- **A recorded non-goal is reversed:** the original reader design said programme ledgers are not addressable. The
  original design, the parity spec and the absent-path fallback spec each carry a dated amendment line.
- **For the operator:** their own instruction file outside this repository says the reader renders six sections. It
  will need a seventh once wave 1 ships.

## Measured

### Ledgers and how they name documents

| Measure | Value | Method |
|---|---|---|
| Ledgers in `docs/superpowers/programs/` (the template included) | 40 | A file listing |
| Markdown links in all ledgers | 41, in 3 ledgers; 37 ledgers have none | Inline links outside fenced blocks and HTML comments |
| Links in the native Docs reader ledger | 38, 5 of them into a section | The same |
| Whole-path code spans to a section document | 324 occurrences; 210 distinct paths, 204 of them on `main`; present in all 40 ledgers | One-backtick spans on one line, outside fences and comments, whose whole text is a section folder then segments with no space, `#`, `?`, `:`, `*`, `[`, `]`, `{`, `}` or `,`, ending `.md`, `.markdown`, `.html` or `.htm` in any case |
| Spans per ledger, examples | native Docs reader 35, desktop polish 12, kit 7, overlord 6 | The same |
| Earlier figures, corrected | The first draft said 218 and desktop polish 13; the review's re-count with the first draft's test gave 212 | The first draft's test admitted braces and commas, and the earlier script differed in edge cases |
| What a line scanner meets | 0 images, 0 reference definitions, 6 lines with `][`, 1 reference inside a fence, 0 inside HTML comments, 26 indented reference lines, all of them list continuations, 0 in an indented-code position | A line scan with a fence state, a comment state and a list-context rule |
| Lines, longest line | 47,873 lines (`wc -l`); 15,327 characters | Line and character counts. The first draft's 47,913 also counted each of the 40 files' empty segment after its last newline |
| Task-note folders with no ledger | 1, `coordinator-advisor/` (one file) | A file listing |
| Largest ledgers (bytes) | 833,407; 800,006; 459,392; 388,163; 371,589. The largest is 832,888 characters | Byte and character counts |
| Task-note folders | 9, holding 365 Markdown files (overlord 159, landing order 63, desktop polish 56) | A file listing |
| Ledgers with a `Key documents` heading | 0 | A search for the heading |

### Programme ledgers with no row

The coordination store with the `programs` table is on the server box; a session on the fleet box has none. Through
`ccrc-api goals show <slug>` for each of the 39 programme ledgers (the template excluded), 12 show a pinned spec, so
have a row. For the other 27 the goals read answers the same shape for a programme with no row as for a row with no
pin, no goals and no modifications, so a session cannot tell them apart. So at most 27 of the 39 have no row. Wave 2's
worker measures the number through the server's own read and records it.

### The scanner prototype

A throwaway prototype of the line scanner (fences, HTML comments by line, indented code by a line rule with list
context, one-backtick spans, inline links not after `!`, per-line next-bracket, next-parenthesis and next-space tables
built from the end) was run in plain Node on this box. It counted its own steps.

| Input | Size | Steps per character | Time |
|---|---|---|---|
| `*a_` repeated | 2 MiB | at most 4.0 | 20 ms |
| `[a](` repeated | 2 MiB | at most 4.0 | 33 ms |
| 2,000 levels of nested list items | 2 MiB | at most 4.0 | 40 ms |
| One line of `[` | 2 MiB | at most 4.0 | 11 ms |
| One line of `` `a `` | 2 MiB | at most 4.0 | 119 ms |
| The largest real ledger | 832,888 characters | at most 4.0 | 36 ms |

The review measured the console's CommonMark library on the same shapes: `*a_` to 64 KiB took 14.2 s, and 256 KiB did
not finish in 60 s. The prototype counted four passes. The design's bound covers every pass the scanner makes (the state
check with the indented-code read, the heading and list-item reads, three tables, backtick runs, links, the span test
with its encoding, the link-text clean-up and the title collapse; the line split is the route's): at most 9 steps per
character plus 2 per line, which the third review's every-pass input reached at 8.997, pinned by step count and by a ratio of at most 2.1 between 2 MiB and 1 MiB. The review ran
the grammar against the first draft's Markdown library over all 40 files: 329 references and 219 distinct per ledger
under both, none lost and none extra.

### Places that pin six, recounted by search

The method: a search of `shared`, `server/src`, `pwa/src` and `ccd` for tables keyed by `DocSectionSlug`, objects naming
`'product-design'` and `promise` together, the word `docs-sections-v2`, and "six" within a few words of "section"; then
the same over the test folders; every hit read.

| Kind | Where |
|---|---|
| Source, 17 files (corrected in build 1: the search said 18, with `pwa/src/docs/DocsHead.tsx`, which build 1 did not edit, and `server/src/docs/ports.ts` as comments only, whose reader signatures build 1 changed) | `shared/docs.ts`, `shared/refusal.ts`, `shared/ledgers.ts`, `ccd/ccd`, `ccd/ccrc-doctor-checks`, `server/src/ccdargv.ts`, `server/src/docs/policy.ts`, `server/src/docs/ccdsource.ts`, `server/src/docs/cache.ts`, `server/src/docs/routes.ts`, `server/src/docs/ports.ts`, `server/src/coord/docCommentsPolicy.ts`, `pwa/src/docs/docsTree.ts`, `pwa/src/docs/comments/commentWords.ts`, `pwa/src/docs/comments/DocComments.tsx`, `pwa/src/fleet/settingsText.ts`, and a comment only in `pwa/src/docs/FolderPages.tsx`. The search added the callers of `commentOffer`, the three listing builders, the three listing flight keys and the index cache |
| Derived, no edit | `DOC_SECTION_SLUGS`, `DOCS_SECTION_RE_BODY`, `isDocsSection`, `resolveDocRef`, the helper's `LS_SECTION_BYTES` and `TREE_SECTION_ORDER` |
| Tests, wave 1 (corrected in build 1: measured at its tip, 34 files) | `docs-shared`, `docs-grammar`, `docs-parity`, `ccd-archive` with `ccdCapTokens.ts`, `ccd-docs-tree`, `ccd-docs-folder-read`, `ccd-docs-index` with `docsIndexFixtures.ts`, `ccrc-doctor-caps-reader`, `ccrc-doctor-exposure`, `secret-mask`, `capsupported`, `docs-source`, `docs-policy` and `docs-cache` (the flight keys), `docs-routes`, `docs-headers`, `consolidationCensus.ts` (the three listing calls), `whitelist-subset`, `ccd-can-sites`, `ran-arm-sites`, the comment doors' `doc-comments-destination`, `doc-comments-send` and `doc-comments-envelope`, `docs-url`, `review-shared`, the new `docs-sections-v3` (the item-link case among them), `single-definition/roster-bash` (the program-ledger guard's allowlist), pwa `docs-tree`, `docs-screen`, `docs-sections`, `docs-comments-words` and the new `docs-programs-section` |
| Tests, wave 2 | the failure-word pins (`docs-shared` "71 distinct words, 53 ccd and 18 server" to 77, 53 and 24; `docs-policy`; pwa `docs-failures`), `box-token-census` (twenty-one to twenty-two Docs doors), `auth-gate` (21 to 22, and `ROUTES.length` 389 to 390), both copies of `DOCS_RING_ROLES` (`single-definition/docs-ring`, `rings/ring.ts`, held equal by `rings/outward-edges`), and `secret-mask`'s exempt row for the read |
| Read, left alone | `ccd-docs-where` and pwa `docs-folders` (a case title only), `single-definition/docs-l0` (a control sample) |
| Rules pages | None of `CLAUDE.md`, `README.md` or the skills says six |

### Counts per option

| Option | Touches | Method |
|---|---|---|
| A seventh section | 17 source files and 34 test files in wave 1 (corrected in build 1, measured at its tip: the search said 18 and about 30 across waves 1 and 2), and wave 2's files above; no new verb or route to open a file | The search above |
| The read only | A new verb with its word, whitelist row and argv; a second file route; a page kind for a note with no section | Read |
| A new page kind for the address | About 80 to 130 kind branches in 17 to 21 files | `.kind === '<kind>'` or `case '<kind>':` for the four page kinds over `pwa/src` and `shared/docs.ts`: 81 in 17 files; the review's wider match 89 in 17; a crude match of every kind comparison up to 128 in 21 |
