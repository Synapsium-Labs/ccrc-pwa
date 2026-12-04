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

## Mutation rows

Each row was measured red with its mutant in place and green once the mutant was removed. The counts are the cases
that went red.

| Row | Mutant | Red |
|---|---|---|
| W98-M14 | `clientNames` adds `docs` only when the destructure captured no rename, so a renamed `docs` is never held | `roster-bash` 2 (the F3 shape row and its reader twin) |
| W98-M15 | the flat-destructure disjunct of `callsTheRead` takes only a renamed `programme` (`programme\s*:`) | `roster-bash` 2 (the F4 shape row and its reader twin) |
| W98-M16 | the context table places `docs/programmeList.ts` in C5 (a file row added to the C5 cell of the architecture spec's table, for the run only) | `roster-bash` 1 (the case that the list's files are C9) |
