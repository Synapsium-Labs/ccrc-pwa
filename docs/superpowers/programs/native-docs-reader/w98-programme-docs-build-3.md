# Wave 98: a programme's documents, build 3, the list (task note)

Run 4965, ticket `x6-n2-programme-docs-b3-list`. Build 3 of
`docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`, planned in
`docs/superpowers/plans/2026-12-03-docs-programme-documents.md` (its "Build 3: the list"). Base `main` `4a4a766ea8`.
The coordinator accepted the plan and ruled on its four questions before the build started.

## Task 3.0: build 2's review carries (review 4947)

All of this task is in the test file `server/test/single-definition/roster-bash.test.ts`, under the guard
`no coordination file reads the Docs reader's ledger list`. No shipped code changes.

- **F1, a known false red (ruled: recorded, not scoped).** A held name is held file-wide. The Overlord reader doors file
  (`server/src/coord/overlordReaderRoutes.ts`) binds another port to a local named `docs` (`const docs = r.docs;`), so in
  that file any later local named `docs` is read as the docs client. An honest read of a row's `programme` field off such
  a local is red there. The case `KNOWN FALSE RED, listed in the task note: a row held in a local named docs, in the file
  that binds docs to another port` plants that read in a copy of the file and expects exactly
  `calls the programme read`; it first checks that the binding still stands. The plan policy row with the same plant was
  removed: that file holds no client name, so a green twin there pinned nothing about the case that matters.
- **F2, three known limits (ruled: listed, not widened).** Each is a green KNOWN LIMIT row: a flat `programme`
  destructure beside a sibling default (`{ programme, n = 1 } = api.docs`), a `docs` destructure beside a nested sibling
  (`{ docs, a: { b } } = api`), and a `docs` destructure with a type annotation (`const { docs }: typeof api = api`). The
  match inside the braces stays bounded to one statement, with no brace, `=`, `;` or quote inside it, so none of the
  three is seen.
- **F3, the renamed docs destructure.** A red row in the CONTROL shapes (`const { docs: d } = api; d.programme(p, s)`)
  and its twin in the reader cases. Row W98-M14.
- **F4, the flat programme destructure.** A red row in the CONTROL shapes (`const { programme } = api.docs;
  programme(p, s)`) and its twin in the reader cases. Row W98-M15.
- **A1, what "every arm is pinned" means (narrowed, no rows added).** Every alternation arm of the guard is pinned
  (rows W96-M32 to M39). The ten optional sub-arms inside an arm are not each pinned by a row of their own: the `?` of
  `?.docs` in the client, `await` before an alias's client, `await` before a flat destructure's client, a non-null `!` after an alias's client, an `as`
  cast after it, a type annotation on the alias, `?.` before a bracket member, `Readonly<…>` around `DocsLoaders`, an
  optional `?:` binding of `DocsLoaders`, and the quoted query part of the read's address. Each one loosens an arm that
  is already pinned red, so ten rows for ten modifiers would pin spellings, not the rule. The plan counted nine; it
  missed the `?` of `?.docs`. The captured rename inside a `docs` destructure was an eleventh, now pinned by F3.
- **A2, the scanner pin's two loosened spellings.** Build 2's fix round 2 rewrote the docs ring's no-import pin of the
  scanner (`ledgerScan.ts`) so that it sees an import wherever the import starts on its line. Two spellings were seen
  before that round and are not seen after it: an import of a quoted module-namespace name
  (`import { 'quoted name' as X } from 'y'`) and `module.require('node:fs')`. They are recorded here, not pinned.
- **The display list (ruled: no entry).** The brief asked for the list view to join `LEDGER_LIST_DISPLAY_FILES`. But the
  view and `programmeList.ts` are in the Docs context, C9 (`pwa/src/docs/**`), which the guard does not read, and the
  guard's own case refuses an entry that is not a reader C5 file. So the coordinator ruled that there is no entry. A
  case pins instead that both files are C9 by the architecture spec's context table, outside the guard's C5 set, and
  absent from the list. If either file is ever placed in C5, that case goes red. Row W98-M16.

## Tasks 3.1 and 3.2: the page's decision, the rows and their words

Everything is pure, in `pwa/src/docs/programmeList.ts`, with its cases in `pwa/test/docs-programme-list.test.ts`.

- **`programmePageOf`** applies the design's §4.2 rules in order, and looks the ledger up through `entryView` in the
  mode the page's ref names, so a withheld draft does not count and a deleted draft the ref view still lists does.
- **One table of words, `PROGRAMME_LIST_TEXT`.** It holds the small word above the heading ("Programme", D-9362), the
  group heading, the count line with the tree's plural idiom (`pluralS`: "1 document"), every mark, the switched-off
  row's note and the six lines under the count. Build 2's two exported sentences are referenced, not restated. The link
  cap in "Only the first 5,000 links…" is filled from `DOCS_PROGRAMME_MAX_LINKS`.
- **The marks' order follows the design's sketches** (§6.2): Key, then "on {branch}" (or the default-carries mark),
  then "not on the default branch", then "other branches could not be checked". The plan's first list put "not on the
  default branch" second. The plan now follows the sketches.
- **A cut count that also stopped at the cap** reads "at least 5000 documents · 1 key · Showing 500 of 5000": the
  design writes "Showing {listed} of {count}" with the plain count, and that is what is drawn.
- **A branch name that cannot be an address** (`docsBranchAddressable` refuses it): the row opens at the default
  address, where wave 88's fallback decides at open, and still says "on {branch}"; the failure view names the branch
  with no link; and there is no redirect. The design did not name this case.
- **Each failure's one action**, from §4.3's last column: the ledger's link for `no-programme-route`,
  `ledger-too-large` and a stat pin; Retry for the other `programme-unmeasured` arms; the home project's link for
  `programme-elsewhere` (none when the home is the page's own project); the project's programmes section for
  `no-such-programme`; for `no-ledger`, the default view's link (`default-has`, and `default-carries` under a branch
  view), Refresh (`default-carries` in the default view, and a branch that is the ref in view), or the branch's link.
  Every other word draws its sentence, and the failure view's own Retry where its retry class has one.
- **Row 6's ref-in-view arm is decided from the page and the failure's branch**, before any redirect or link, and not
  taken from the caller.

## Mutation rows

Each row was measured red with its mutant in place and green once the mutant was removed. The counts are the cases
that went red.

| Row | Mutant | Red |
|---|---|---|
| W98-M1 | `programmePageOf` drops the template's check | `docs-programme-list` 1 (the template with a ledger listed is the directory page) |
| W98-M2 | a folder with notes and no ledger answers the programme | `docs-programme-list` 3 (`coordinator-advisor`'s shape, and the two draft cases that end in rule 3) |
| W98-M3 | the ledger looked up in the raw entries, not through `entryView` | `docs-programme-list` 2 (the withheld draft, and the mode taken from the page's ref) |
| W98-M4 | a `list-ref` row loses "not on the default branch" | `docs-programme-list` 1 |
| W98-M5 | the branch-in-view mark folded into "on {branch}" | `docs-programme-list` 1 |
| W98-M6 | a `nowhere` row given an address | `docs-programme-list` 1 |
| W98-M7 | row 6 redirects to the ref already in view | `docs-programme-list` 1 |
| W98-M8 | `programmeRedirect` ignores `reached` | `docs-programme-list` 1 |
| W98-M9 | on the page, a record focuses the recorded row | `docs-programme-list` 1 |
| W98-M14 | `clientNames` adds `docs` only when the destructure captured no rename, so a renamed `docs` is never held | `roster-bash` 2 (the F3 shape row and its reader twin) |
| W98-M15 | the flat-destructure disjunct of `callsTheRead` takes only a renamed `programme` (`programme\s*:`) | `roster-bash` 2 (the F4 shape row and its reader twin) |
| W98-M16 | the context table places `docs/programmeList.ts` in C5 (a file row added to the C5 cell of the architecture spec's table, for the run only) | `roster-bash` 1 (the case that the list's files are C9) |
