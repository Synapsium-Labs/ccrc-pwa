# Wave 96: a programme's documents, build 2, the read (task note)

Run 4889, ticket `x6-n2-programme-docs-b2-read`. Build 2 of
`docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`, planned in
`docs/superpowers/plans/2026-12-03-docs-programme-documents.md` (its "Build 2: the read"). Base `main` `3cdbe0cf6d`.
Each departure from the plan below was reported for the coordinator to rule. On review 4904 the coordinator ruled that two
take the numbers issued to this build, defined in the plan's "Deviations found": D-9301 (the slug grammar's home) and
D-9302 (the lanes' `sectionsV3()`). The other six stay here without a number.

Nothing changes for a person yet. Build 3 draws the list.

## What the ledger should learn

- **One new read, `GET /api/docs/:project/programme?slug=&ref=`.** It answers one programme's documents: the ledger, its
  task notes and every document the ledger links, grouped by section, with key entries, where each one opens, and whether
  the default branch has it. Session-gated when sign-in is armed, not EXEMPT, no box token, exempt from the session-text
  mask by the Docs reads' reason. No new verb, dependency or whitelist entry; `FLEET_PROTO` unchanged; no fallback.
- **Every decision is L1, in `server/src/docs/programmeSet.ts`.** The route (`routes.ts`, L4) asks, in order: the slug
  gate, rows 1 to 5 of §4.3 and the ledger's size, the set, the pin the facts lend, the lookups, what each lookup found,
  and the answer, or rows 6 to 12 when no ledger is found. The scanner (`ledgerScan.ts`, L1) reads the ledger's links and
  spans in one bounded pass per line. Both files join the docs ring's role table and its floor as L1.
- **The programme's row reaches the read through a port the Docs context declares** (`DocsProgrammeFacts`,
  `server/src/docs/ports.ts`) and the coordination store answers (`CoordStore#programmeDocFacts`). With no store wired,
  every slug answers `unavailable`, and a read that needs the row says `no-such-programme`.
- **The ledger rule is narrowed, by the coordinator's ruling.** A ledger is never read for coordination state; the Docs
  reader may show it and read its links to build a reading list for a person. Two guards hold it:
  `the program ledger is read for no coordination state` and `no coordination file reads the Docs reader's ledger list`,
  whose display list (`LEDGER_LIST_DISPLAY_FILES`) is empty until the programme card's wave adds its one file.
- **The lanes carry the seventh section's word.** `DocsNodeLanes.sectionsV3()` answers `supported`, `unsupported` or
  `caps-unknown` from the measured capability words (`docsSectionsV3Word`, `server/src/docs/ccdsource.ts`, beside
  `docsSectionsAsk`), so a box without `docs-sections-v3` is answered with no exec.
- **Shared reads, not copies.** The where route's read is `readWhere` (a commit with no behaviour change), which the
  programme read's lookups use, cache included. The file route's show flight is `joinShow`, which the ledger's show uses.
  The where cache and the programme cache are two instances of one LRU (`docsAnswerCache` in `cache.ts`), each with its
  own bounds.
- **Counts:** docs routes 22 (from 21), `ROUTES` 396, HTTP routes 393, gated 256, exempt 137. The Docs failure words are
  77 (from 71).

## What landed, by task

| Task | What |
|---|---|
| 2.0 | The ledger rule narrowed, the new guard, build 1's review carries F1 to F11 |
| 2.1 | The L0 vocabulary: caps, the six failure words, the answer types, `docsApi.programme` |
| 2.2 | `docTitle` moved to L0 unchanged; the where parser asks `docsLookupPlace`; `isListedDocument` and `docsBranchAddressable`, which `branchHref` asks |
| 2.3 | The scanner |
| 2.4 | The set decision |
| 2.5 | The facts port, its read and its wiring |
| 2.6 | `readWhere` lifted; the route, its flight, its cache and its scan memo |
| 2.7 | The six words' rows: HTTP status, retry, sentences; `programmeList.ts` with §4.3's arm sentences and `no-programme-route` |
| 2.8 | The ring rows, the census, gate and mask rows |

## Measured for the record

- **The no-row count (§1.2).** Of the 39 ledgers on `main` (the template excluded), 34 are named by no run in the server's
  closed-runs listing (`GET /api/runs?closed`, 530 runs). It is an upper bound: the listing does not reach the oldest runs,
  and a programme started with no run yet has a row and no run.
- **F3.** A waiting item whose text links a ledger by a code-host link is drawn as plain text; a bare ledger path is drawn
  as a Docs reader link (`pwa/test/ledger-links-programs.test.ts`; the cases need the reader's packages, so they run in
  the reader's suite, not the server's). On a box without `docs-sections-v3`, that link's page shows the `unsupported`
  failure view: "The fleet box's ccd predates Docs; roll out a newer release."
- **F10.** No case feeds the server's argv into the real fleet script, which is true of every Docs verb; none was built.
- **F11, measured with the real ccd in a fixture home.** In an outside folder, a symlinked programmes folder fails the
  whole walk with `symlink-in-path`. In a project, the listing shows `programs` as `not-a-directory`, count 0. An
  unreadable programmes folder was not measured. The design's §3.2 sentence says this.
- **The scanner's steps per character at 2 MiB:** `*a_` repeated, 2.0; `[a](` repeated, 3.25; nested brackets, 4.011;
  `[` repeated, 2.0; a lone backtick and a letter, 1.75; the every-pass line, 2.786. The suite pins eight link-heavy
  inputs at their own measured figure plus 0.25, and every other input at one shared figure, 3.85 plus 0.25 (4.1), not
  the design's one bound, because the design's bound was too loose to see one extra pass over a link target (row W96-M8).
- **Many short lines** (review 4904): 2 MiB of one-letter lines (1,048,577 lines) take 2.5 steps per character; the
  median of seven runs was 367 ms (348 to 552 ms; an earlier set's median 1,071 ms), at load about 6. The design's cost
  table carries the row, recorded and not pinned. An early cap on a link target's length is carried, not built.
- **The scanner counts a reference on a plain line of the key section** (not in a list item) with `key` false: the set
  takes every link in the ledger, and "ignored" in the design means ignored as a key entry.

## Mutation rows

Re-measured for review 4904 (2026-12-04), every row at the fix round's code commit `c8efae26f9`, on a scratch copy of
it: each mutant applied alone, then the same fourteen server suites run together every time (`docs-shared`,
`docs-policy`, `docs-ledger-scan`, `docs-programme-set`, `docs-programme-route`, `docs-programme-facts`, `docs-routes`,
`docs-routes-where`, `docs-cache`, `docs-headers`, `docs-sections-v3`, and the single-definition suites `docs-ring`,
`roster-bash` and `docs-l0`), and, for a mutant under `shared/` or `pwa/`, the six reader suites (`docs-programme-list`,
`docs-failures`, `docs-api`, `docs-tree`, `docs-titles`, `docs-branch-fallback`). Baseline: 2,122 server and 347 reader
cases, all green. Each mutant was reverted and the copy compared equal to a pristine one. A count is the failed cases
per suite; a suite not named stayed green. The first figures in this table (build 2's first push) were counted on one
suite each, without saying which, and three of them (M5, M7, M13) did not reproduce; this table replaces them.

| Row | Mutation | Red cases, by suite |
|---|---|---|
| W96-M1 | the ledger guard's allowlist matches an entry in any file | `roster-bash` 1 (`CONTROL: an entry is matched only in its own file (F4)`) |
| W96-M2 | a server C5 file (`coord/store.ts`) imports `docs/programmeSet` | `roster-bash` 1 |
| W96-M3 | the `programmes folder` row removed from `docs-l0`, and a second quoted copy of the folder planted in `shared/ledgers.ts` | `docs-l0` 0 (with the row present, the same plant is `docs-l0` 1); `roster-bash` 1 either way, by the ledger guard, which this row does not replace |
| W96-M4 | the where parser stops asking `docsLookupPlace` (its older section and path checks back); admitting any path instead | `docs-policy` 1, `docs-routes-where` 2; any path: `docs-policy` 1, `docs-routes-where` 9 |
| W96-M5 | `docsLookupPlace` admits a leading `-` | `docs-shared` 2, `docs-programme-set` 6, `docs-policy` 1, `docs-routes-where` 2 (the reader suites green) |
| W96-M6 | a fence opener ignored: a span inside a fence counts | `docs-ledger-scan` 9 |
| W96-M7 | the comment state ignored: never set; never read; the opener never recognised | `docs-ledger-scan` 6; 6; 10 |
| W96-M8 | the link pass walks a target a second time | `docs-ledger-scan` 2 (short links, long targets) |
| W96-M9 | the key section not ended by a level-one heading | `docs-ledger-scan` 1 |
| W96-M10 | a link into the programmes folder counted | `docs-programme-set` 3 |
| W96-M11 | the path gate not asked of a reference; of a listed note | `docs-programme-set` 3; `docs-programme-set` 1 |
| W96-M12 | the pin applied for a row homed in another project | `docs-programme-set` 1, `docs-programme-route` 1 |
| W96-M13 | the facts read above the switch, before a lookup measured `none` | `docs-programme-set` 1, `docs-programme-route` 6 |
| W96-M14 | a cut lookup read as `none`; a cut lookup mapped to `nowhere` | `docs-programme-set` 2, `docs-programme-route` 2; `docs-programme-set` 1 |
| W96-M15 | non-key entries looked up before key ones | `docs-programme-set` 2, `docs-programme-route` 1 |
| W96-M16 | no row read as `recorded` with nulls | `docs-programme-facts` 2 |
| W96-M17 | the read made without `docs-sections-v3` | `docs-programme-route` 1, `docs-headers` 2 |
| W96-M18 | an unmeasured answer cached | `docs-policy` 1, `docs-programme-route` 1 |
| W96-M19 | the slug left out of the flight key | `docs-policy` 1, `docs-programme-route` 1 |
| W96-M20 | an entry lookup made outside `readWhere` | `docs-programme-route` 1 |
| W96-M21 | `no-programme-route` folded into `no-docs-route` | `docs-programme-list` 1 (the server suites green) |
| W96-M22 | `programmeSet.ts` imports a server file | `docs-ring` 1 |
| W96-M23 | the display list ignored: every reader C5 file admitted | `roster-bash` 8; the opposite, no file ever admitted: `roster-bash` 1 |
| W96-M24 | the guard's call shapes narrowed back to `docsApi.programme` and `.docs.programme(` | `roster-bash` 14 (nine planted spellings in a server file, five in a reader file) |
| W96-M25 | `ledgerScan.ts` gains a type import from `shared/docs.ts` | `docs-ring` 2 (the no-import case, and its CONTROL, which counts the planted line beside the live one) |
| W96-M26 | a display entry matched as a prefix of the file name | `roster-bash` 1 (`an entry is matched by the file name whole`) |

Two rows are caught by one suite only, as the table shows: M14's `nowhere` mapping (the set's suite; the route's does
not pin a cut entry's word) and M16 (the facts suite; the route's and the set's feed stubs).

## Where the build departs from the plan

- **D-9301. The slug's grammar is checked by the set decision, not by the query parser.** `policy.ts` may import
  `shared/docs.ts` alone (`docs-policy`'s purity case pins it), and the programme grammar is `shared/ledgers.ts`'s. So the
  parser takes `slug` and `ref` (a missing slug is `bad-query`, one that is no string `bad-programme`), and the route asks
  `programmeSlugGate` right after, before any read. The answer is the same `bad-programme`.
- **D-9302. The capability word is the lanes', not the route's.** "`sectionsAsk() === 'v3'`, else `unsupported`" cannot answer
  `caps-unknown` with no exec, because `sectionsAsk` folds both into `base`; so the lanes gained `sectionsV3()`.
- **The scanner's output type is not imported by the set decision.** The docs ring's L1 rule admits only `shared/`
  imports, so `programmeSet.ts` declares the structural shapes it reads, and a case holds the scanner's types assignable to
  them.
- **The set decision's signatures differ in four places.** `defaultListing`'s failed arm carries its failure word
  (`{ state: 'unmeasured'; cause }`), so the absent entries can take it. `inView` is gone: nothing decides from it, since
  no answer redirects to the ref in view. `programmeNoLedgerAnswer` takes the facts as a function, so a case proves they
  are read only after a measured `none`; its switch is the one statement of that condition (review 4904's F6 deleted a
  helper with no caller that stated it a second time). `programmePin(facts, project)` is the one place the pin is withheld for a row
  homed in another project.
- **The L0 word type is `DocsProgrammeFactsWord`.** The docs ring allows one declaration per name, and the port keeps
  `DocsProgrammeFacts`.
- **`docsBranchAddressable` admits `origin/x` and a short sha**, as wave 88's `branchHref` did: it is "parses as a bare
  ref", and both parse as one.
- **Row 3 (a stat-pinned ledger) and a draft ledger's memo are pinned in the set decision's suite, not through the route.**
  Both need a draft ledger under `?ref=`, which the scripted listings do not build; the route only acts on the step's answer.
- **The W95 M14 row re-measured differently:** routes 3, pairing 2, where the review counted 6 and 3 (or 4). Review 4904
  explained it: the count depends on which call sites hand the reader `base`, and the W95 note's row now carries its
  table.

## Fix round 1 (review 4904, 2026-12-04)

- **F1.** The guard `no coordination file reads the Docs reader's ledger list` is held to its purpose: a C5 file outside
  the display list may not call the read in any spelling. It refuses a `programme` member (member, optional, bracket,
  destructured) in a file that reaches the docs client (`.docs` or `['docs']` on anything, a destructured `docs`,
  `docsApi`, `DocsLoaders`), and the read's address in a string. A bare `programme` member is not refused alone: it
  appears in 28 of the 438 C5 files, as their own rows' field, and none of them reaches the docs client. Measured on both
  packages, the widened rule is green on today's tree. A CONTROL plants each spelling (a local alias, a renamed
  destructured binding, a bracket member, an optional member, a destructured client, the loaders seam, the address
  concatenated, as a template and as a tail) in a copy of a live server C5 file, and four of them in a reader C5 file;
  a programme field with no docs client, a docs call with no programme member, a coordination route ending
  `/programme` and a `programme-card.css` import stay green. Rows W96-M23 (re-measured) and W96-M24.
- **F2.** The mutation table gives its counts suite by suite, every row re-measured at this round's code commit; build
  1's M14 is closed in its note with the review's table.
- **F3.** The docs ring pins that `ledgerScan.ts` has no import of any form, with a CONTROL per form. Row W96-M25.
- **F4.** The display list's whole-name case gains the file's folder with a trailing slash, a true prefix. Row W96-M26.
- **F5.** D-9301 and D-9302 defined in the plan; the design's parse line, capability line, unmeasured shape and route
  total amended, dated; the plan's superseded F11 line, its `defaultListing` shape, its parse line and its guard line
  amended, dated.
- **F6.** `programmeNeedsFacts` deleted, with its two assertions and the header line naming it.
- **F7.** Every ledger place in `programmeSet.ts` derives from `programmeLedgerPlace`, which now types its section as
  `programs`.
- **F8.** `docs-l0`'s comment pasted twice keeps one copy; the scanner's line with two statements is two lines.
- **Record lines.** The design's cost table gains the many-short-lines row; its caps table says the 500-entry cut may
  drop the ledger's own row while the answer's `ledger` field always carries it; `programmeList.ts`'s row 11 comment
  says the page passes its own project; this note's sentence on the scanner's pins says what the cases do.

## Slips

- I edited `server/src/docs/ccdsource.ts` before taking its claim. The claim was free when I took it, minutes later.
