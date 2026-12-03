# Wave 94: a programme's documents, the design (task note)

Run 4807, ticket `x6-n2-programme-doc-list`. Design only: the spec
`docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`. No source file, plan or ledger was changed.
Every count below was measured at `main` `2d3b20f98c` on 2026-12-03.

## What the ledger should learn

- **The design proposes** a seventh section (`programs`, behind `docs-sections-v3`), the programme's folder page as the
  list's address, and one server read, `GET /api/docs/:project/programme?slug=`. The read is composed from the listing,
  one show of the ledger and up to 8 branch lookups, with the set rule as one pure decision in the Docs context. The
  pinned spec and home project come in through a port the Docs context declares, wired over `CoordStore` the way the
  Docs settings already are.
- **Ruled during the wave (coordinator, 2026-12-03):**
  - A whole-path code span counts as a link. The rule's owner agreed. Both forms go through one function.
  - A row's title is its link text, else the file-name title. Titles from a document's first heading are Later.
- **Open for a ruling:** the address (folder page recommended), and the box order (fleet box first recommended, behind
  a tolerance pin).
- **A recorded non-goal is reversed:** the original reader design said programme ledgers are not addressable.
- **For the operator:** their own instruction file outside this repository says the reader renders six sections. It
  will need a seventh once wave 1 ships.

## Measured

### Ledgers and how they name documents

| Measure | Value |
|---|---|
| Ledgers in `docs/superpowers/programs/` (the template included) | 40 |
| Markdown links in all ledgers | 41, in 3 ledgers; 37 ledgers have none |
| Links in the native Docs reader ledger | 38, 5 of them into a section |
| Whole-path code spans to a section document (`.md` or `.html`) | Present in all 40 ledgers; 218 distinct paths, 204 of them on `main` |
| Spans per ledger, examples | native Docs reader 35, desktop polish 13, kit 7, overlord 6 |
| Largest ledgers (bytes) | 833,407; 800,006; 459,392; 388,163; 371,589 |
| Task-note folders | 9, holding 365 Markdown files (overlord 159, landing order 63, desktop polish 56) |
| Ledgers with a `Key documents` heading | 0 |

### Places that pin six

| Kind | Where |
|---|---|
| Source, to edit | `shared/docs.ts` (`DOC_SECTIONS`); `ccd/ccd` (the helper's `SECTIONS` line, and the caps echo); `server/src/ccdargv.ts` (the new word); `server/src/docs/policy.ts` (`DOCS_SECTION_GATED`); `server/src/docs/ccdsource.ts` (`docsSectionsServed`); `pwa/src/docs/docsTree.ts` (`SECTION_LABEL`, `SECTION_ORDER`, `SECTION_LABEL_ONE`) |
| Derived, no edit | `DOC_SECTION_SLUGS`, `DOCS_SECTION_RE_BODY`, `isDocsSection`, `resolveDocRef`, the helper's `LS_SECTION_BYTES` and `TREE_SECTION_ORDER`, and `shared/ledgers.ts`'s `DOC_SERVER_SECTION`, which also repeats `vision` and `promise` by hand |
| Tests | `docs-shared`, `docs-grammar`, `docs-parity`, `ccd-archive` with `ccdCapTokens.ts`, `ccd-docs-tree`, `ccd-docs-folder-read`, `docs-source-w5b`, pwa `docs-tree`, and `ccd-docs-where` (its name only) |
| Rules pages | None of `CLAUDE.md`, `README.md` or the skills says six. About 38 dated specs, plans and notes do, as history |

### Counts per option

| Option | Touches |
|---|---|
| A seventh section | 7 source files and 9 test files; no new verb or route to open a file |
| The read only | A new verb with its word, whitelist row and argv; a second file route; a page kind for a note with no section |
| A new page kind for the address | 81 kind branches in 17 files of `pwa/src` and `shared/docs.ts` |
