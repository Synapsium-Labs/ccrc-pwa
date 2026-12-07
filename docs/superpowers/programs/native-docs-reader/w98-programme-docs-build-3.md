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
  `calls the programme read`; it first checks that the binding still stands. *Corrected in fix round 1 (review 5010,
  F3):* this task first removed the plan policy CONTROL with the same plant ("the same, with the row held in a local named
  docs"), saying a green twin there pinned nothing about the case that matters. That was wrong: it was the one honest-code
  control for a local named `docs` in a file that binds no client, and so the one row that reds when the destructure's
  braces are widened again. The ruling asked for the control to be moved onto the reader doors file as well, not removed.
  The row is back. With it, build 2's W96-M28 (the `docs` destructure widened to `[^}]*` on both sides) reds 2 of 127,
  this control and the known limit of a destructured `docs` with a default value, so build 2's note stands as written.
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

## Task 3.3 and the free half of 3.4: the view, its read and the focus record

- **The view, `ProgrammeListView.tsx` (L4), decides nothing.** It draws, in order, the small "Programme" above the
  programme's name (an `h1` that takes focus by script), the count line and its notes (the key-documents note with
  Retry), then each group as an `h2` with its rows. A row that opens is the tree view's `DocLinkRow`, which gains three
  optional props, all additive: `marks`, `words` (the row's own title and date) and `beforeFollow`. A switched-off row is
  a `docs-row docs-row-off` with its note, no link and no tab stop. A failure draws what `programmeFailureView` says:
  the arm's own sentence and its one action, or the reader's ordinary failure view (`draw: 'docs'`) with the Retry its
  word's class has. The choice between the two, and each link's words, are decided in `programmeList.ts`; the first
  build of the view decided them itself, and they were moved there in review.
- **Its read, `useProgrammeRead.ts` (L4).** One read per project, slug, ref and listing answer, so a Refresh or a
  re-list asks again. An auto-class word is read once more after its wait. A loader with no `programme` asks nothing,
  and the page is today's directory page.
- **The screen.** `DocsScreen` draws the list when the page is a path page, its listing is held, `programmePageOf`
  answers `programme` and the loaders carry `programme`. Rows 6 and 9 join its redirect chain after the slash redirect,
  each with `others: []`, which is what marks a redirect as a fallback, so the page they land on is reached by wave
  88's one marker and answers its row in place. Row 6's note is wave 88's own sentence; row 9's is empty, a marker with
  no line, and the banner draws nothing for it. The body is the loading line while either redirect is pending. A new
  optional prop, `onProgrammePage`, hands each answer of `programmePageOf` to whoever asks (the drawer's bar), with the
  address it is for. It is called again whenever the address or the answer changes, so a move that changes only the
  ref, with the same answer, still reaches the drawer. Wave 93 asked for this in its reply to the first packet.
- **No new style and no new mark.** The marks are the tree's `docs-badge`, the notes `docs-note`, the small word
  `docs-row-note`, and the headings `docs-row-name`, so no new colour needs a contrast measure. `docs.css` is held by
  another wave, and a new stylesheet would join the contrast suite's closed list; neither was needed.
- **Words.** "Refresh", the button beside "… Refresh to list it.", joins `PROGRAMME_LIST_TEXT`; Retry is the banner's
  existing word. A link's words are its target's own name, since the design words no link: the ledger's title, the
  branch, the home project, the section's label, or the programme's name.
- **The focus record (§6.4).** A row's plain click writes its address into the current entry through the Docs host,
  before the follow. Once per mount and per Previous, when the list is drawn, `programmeListFocus` says where focus
  goes: the recorded row in the drawer (or the heading if the row is gone), the heading on the page, nothing on a fresh
  visit. The drawer does not take focus back after Previous (measured in `docs-drawer-programme`), so the drawer's
  component needs no edit for focus; its held half is only the bar's name.

## The held half of 3.4: the bar's name

- **Agreed with wave 93, which holds the drawer's files.** The first packet set the Sheet's title only, and wave 93
  said no to it: on its branch that title is for assistive technology only, and the visible row is the head's listing
  line. The second packet carried two diffs, one against main and one against wave 93's tip. Wave 93 said yes to both,
  as approval of the file changes only, with no agreement on merge order.
- **On this branch (main's drawer).** `docsDrawerWords.ts` gains `drawerProgrammeName(answer)`, the programme's name for a
  `programme` answer and `null` for anything else; `drawerTitle(address, answer?)` asks it first. `DocsDrawer.tsx` holds
  the screen's answer with the address it came for, and names the Sheet from it only while that address shows. On
  main the Sheet's title is both the visible bar and the dialog's accessible name.
- **The combined version.** When wave 93 has landed, the second of the two pull requests to land applies the carry diff
  agreed with wave 93: `DrawerBar` gains `name`, and the head's listing line draws it, so the visible row and the dialog
  read the same answer at every width. The breadcrumbs, folders of notes, Previous and focus are unchanged.
- **Pins.** `docs-drawer-programme` has four new cases: the bar and the dialog read the name at desk and at phone width,
  a move that changes only the ref keeps the name, and a folder of notes keeps its own name and asks no programme read.
  The earlier cases now find the list's dialog by the programme's name.

## Task 3.5: the browser file

- **`pwa/browser/docs-programme-list.browser.test.ts`.** It serves the production build with a stubbed Docs API and draws a
  programme: a key spec, a plan on a branch, a plan on no branch, the ledger and a task note. At 1280, 900 and 390 px:
  - On the page and in the drawer: the groups and marks are drawn, and nothing is wider than its box.
  - On the page, Back after opening a row focuses the heading.
  - In the drawer, Previous focuses the row that was opened.
  Each mark's contrast is measured on its own ground, in both skins and in light and Phosphor, 2 of 12 palettes. The
  lowest is 4.94, a badge in the light palette; the floor is 4.5. No new colour was added. (The marks reuse
  `.docs-badge` and `.docs-row-note`, whose inks the palette contrast check holds in every palette.)
- **A slip.** The helper that wrote the file once corrected its own fixture's count with a stream editor, not the edit
  tools. The file's content is as intended. Every later edit went through the edit tools.
- **Measured locally, one file at a time, on a loaded box (load 15 to 19):**
  - The new browser file: 10 of 10.
  - The text readers of the browser folder: `browser-dist` 21, `browser-leg` 22, `browser-theme-ids` 15,
    `review-built` 12, `browser-docs-host` 11, `docs-host-boundary` 3, `reader-paired-verdict` 9.
  - `docs-branch-fallback`: 1 of 1.
  - `docs-drawer`: 112 of 120. The 8 red cases all timed out at 90 s in `drawerReady`, waiting for the reader's frame
    in the drawer to load; none of them opens a programme page. One of them, re-run alone, passed (2 of 2, its two
    widths).
  - `docs-compact-head` and `docs-host-characterization`: not run locally. The shared test queue was deep, and the
    coordinator asked that this file's group not wait on it.
  - The pwa type check: green.
  - The server test type check: killed by the shared test slice's memory cap (exit 137). Its file, `roster-bash`, ran
    green (126).
  The pull request's full run is the arbiter for what could not run cleanly here.

## Fix round 1 (review 5010, ruled 2026-12-04)

- **F1, a long branch name pushed the phone sideways.** The "on {branch}" mark is a `.docs-badge` flex item in the row,
  and a branch name with no hyphen or space (slashes, underscores and dots only) has no break of its own, so the badge's
  minimum width was the whole name. The list's marks now carry a class of their own, `docs-list-mark`
  (`DocLinkRow`'s `marks` only), whose one rule in `docs.css` lets them wrap inside the row as its other long-text
  classes do (`min-width: 0; max-width: 100%; overflow-wrap: anywhere`), placed directly after the badge rule. No other
  badge changes, and the rule sets no colour. `docs.css` is held by wave 97: the three lines went to its holder as a
  packet against main `4d0a98b6bb`, and it answered yes (the two branches' hunks do not touch). The browser file's
  listing gains a plan on a 68-character branch,
  `ws/programme_a/long_branch_name.with_no_hyphen_or_space.never_breaks`, drawn at every width, for the page and the
  drawer. Measured at 390 px in Chrome over the production build:
  - before (the class taken off the marks, for the run only): both 390 px cases red. On the page the document scrolls
    83 px sideways (the list 91 px); in the drawer the list overflows 123 px and the drawer body 115 px.
  - after: the whole browser file 10 of 10; at every width nothing is wider than its box and the page does not scroll
    sideways (each asserted at 0).
- **F3, the plan policy control is back.** See task 3.0 above: the row is restored, the sentence corrected, and build
  2's W96-M28 reds 2 of 127 with it, so build 2's note stands.
- **F2, a refresh no longer blanks the list on screen.** `useProgrammeRead` carries a programme's list (project, slug
  and ref) and draws it while a new read of the same programme is out; the new answer, ok or not, replaces it. The rows
  stay mounted, so focus stays where it was. A change of project, programme or ref still shows the loading line and
  never another programme's rows. As fix round 2 corrected (below), each programme's carry is the answer of its newest
  settled request, kept with that request's order whether it was ok or not, so a failure on screen is replaced by the
  loading line under the read that follows, and an older read's late answer never moves the carry, whatever the newer
  answer was. The second read is unchanged: a new listing is still a new read. The limit review 5010 named, an answer
  filed under a key a refresh already replaced and so never shown, is gone: that answer now feeds the carry, and a case
  shows it drawn while the new read is out. Five cases in
  `docs-programme-list-view`: the list stays drawn and its focused row keeps focus across a refresh (a MutationObserver
  sees no loading line at any moment); a new failure replaces the carried list and the old list is not drawn again; the
  dead-key answer is drawn; another ref, and another programme, each show the loading line and never the first rows.
  Row W98-M18.
- **A1.** Row W98-M16's count is 2, with its second red named (below). The plan's mutation rows for task 3.4 gain
  W98-M17.
- **A2.** Row W98-M11 states its exact mutant, and that the draw condition's half is redundant with the slug's.
- **A3.** A case in `docs-drawer-programme` follows a row from one programme's list to another programme's folder and
  records the bar's title on every render (a pass-through spy on `drawerTitle`): no render at another address is given
  the programme it left, and the bar ends on the new programme's name. Row W98-M19.
- **A4.** A case in `docs-drawer-programme` holds a focus record (open a row, then Previous: focus on that row), moves
  focus to another row, then fires the list's Retry (the key documents could not be read) without moving focus. When
  the new answer arrives, focus stays where the person put it. Row W98-M20.
- **A6.** The plan's interfaces now say what was built: no `onRedirect` on the view (rows 6 and 9 redirect from the
  screen), `arrival` beside `refresh`, and three optional props on `DocLinkRow`.
- **A7.** The hook's header says only what is true: the automatic re-read is as the tree's is (`useDocsVisit`); the
  slot machinery is as the where ask's is (`useDocsWhere`, which has no automatic re-read).
- **A8.** The guard's rule comment no longer promises that a row's `programme` field never counts: it names the known
  false red, and the KNOWN LIMITS pointer names the KNOWN FALSE RED case beside it. Build 2's note carries one dated
  clause under its A1 line, pointing here.
- **The palettes.** This note and the pull request body say "light and Phosphor, 2 of 12 palettes", which is what the
  browser file measures.

## Fix round 2 (review 5028, ruled 2026-12-05)

- **G1, an older read's late answer could bring back the carry after a newer read failed.** At fix round 1's tip a
  not-ok answer kept no order: it cleared the carry, or recorded nothing when none was held, so an older read's ok answer
  landing afterwards became the carry again, and Retry or the automatic re-read drew that old list where the loading
  line belongs. The carry now keeps, for each programme, the order of its newest settled request whatever its answer
  was, and that answer only when it was ok. An older answer moves nothing after a newer one has settled, ok or not. The
  hook's header and its `retry` contract, and the F2 sentences above, are true in both orders of arrival; no limit line
  is taken.
- **G2, the order check had no red case.** Two cases, "the carry's order: an older read that answers after a newer one
  moves nothing", run the slot alone under a tree key the case moves: once with the newer answer ok (a third read is out
  and the newer list is carried, never the older), once with the newer answer failed and Retry out (the loading line,
  never the older list; then the new answer). The second is the order review 5028 measured. Row W98-M21.
- **A-a, one carry per programme.** The carry was one slot for the whole hook, so after a visit to another programme a
  new listing at the first blanked its list. It is now per programme (a map keyed by project, slug and ref, the choice
  between the two the ruling offered), so a list is still never drawn under another address. A case through the screen:
  A, then B, back to A, and the refresh that lands keeps A's rows (the same element) while A's new read is out. Row
  W98-M22.
- **A-b.** The plan's Task 3.3 rows state M11's exact mutant and the redundant half, and gain M18, M21 and M22; its Task
  3.4 rows gain M19 and M20. The view test's header drops the old M11 wording.
- **A-c.** The case "another ref shows the loading line, never the first ref's rows; its answer replaces it" now
  resolves the second read and asserts the new list in place of the loading line.
- **A-d, what M18's reds measure.** Under W98-M18 the case "a new failure replaces the carried list ..." goes red at its
  setup (the heading is not drawn while read 2 is out), not at the property in its name; that property is pinned by
  M18's second mutant, a not-ok answer that keeps the earlier carry (1 red).
- **A-e.** Row W98-M11 reads 5 of 55 at fix round 1's tip, as review 5028 measured, and 5 of 58 at this round's tip,
  the same five cases.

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
| W98-M10 | the screen's programme redirect carries no `others`, so it is not marked as a fallback | `docs-programme-list-view` 2 (rows 6 and 9: the landing page redirects again) |
| W98-M11 | `DocsScreen` reads and draws the list for any non-null answer of `programmePageOf`: `programmeSlug` taken from the page's path whenever the answer is not null, and the draw condition `programmePage !== null` | `docs-programme-list-view` 5 (the notes-only folder, the template, a name that is not a slug, a deeper path, the bar's answer for a notes-only folder): 5 of 50 at the build's tip as review 5010 measured, 5 of 55 at fix round 1's tip as review 5028 measured, 5 of 58 at fix round 2's tip. The build first wrote 7, with "two that follow from them"; those two did not red. The draw condition's half alone reds nothing: `programmeSlug` already decides that no read is asked, so that half is redundant with the slug's, not proven. |
| W98-M12 | `DocsPageLink` calls `beforeFollow` after the follow, so the record lands on the new entry | `docs-drawer-programme` 3 (Previous focuses the row; the record is on the entry left; on the page, Back focuses the heading) |
| W98-M13 | `drawerTitle` ignores the answer | `docs-drawer-programme` 11 (the three name cases, and the eight that find the list's dialog by the programme's name) |
| W98-M17 | `onProgrammePage` is called only when the answer changes, not the address | `docs-programme-list-view` 1 (a move to another ref and back, each with the same answer, reaches the asker with each address) |
| W98-M14 | `clientNames` adds `docs` only when the destructure captured no rename, so a renamed `docs` is never held | `roster-bash` 2 (the F3 shape row and its reader twin) |
| W98-M15 | the flat-destructure disjunct of `callsTheRead` takes only a renamed `programme` (`programme\s*:`) | `roster-bash` 2 (the F4 shape row and its reader twin) |
| W98-M16 | the context table places `docs/programmeList.ts` in C5 (a file row added to the C5 cell of the architecture spec's table, for the run only) | `roster-bash` 2, as review 5010 measured: the case that the list's files are C9, and the live scan "no C5 file of server/src or pwa/src imports, names or calls the Docs reader's ledger list", because the pure file names `DocsProgramme*` identifiers. The build first wrote 1. |
| W98-M18 | `useProgrammeRead` returns no carry: a loading or absent entry reads `{ s: 'loading' }` whatever was last drawn (fix round 1, F2) | `docs-programme-list-view` 3 of 55 at fix round 1's tip (the list stays drawn across a refresh; a new failure replaces it; the dead-key answer is drawn); 5 of 58 at fix round 2's tip (those three, the programme visited again, and the newer-ok order case). One of the reds, the new failure case, is red at its setup; the property in its name is pinned by the second mutant, a not-ok answer that keeps the earlier carry, which reds 1 (that case), at both tips. That second mutant, spelt out (build 4, review 5036 A3): the settle's carry line written `answer: state.s === 'ok' ? state.answer : (held?.answer ?? null)`; it reds 1 of 58 at fix round 2's tip and 1 of 61 at build 4's tip, the case "a new failure replaces the carried list ...". The other form, where only an ok answer moves the carry, reds 2 of 58 at fix round 2's tip (that case and the newer-failure order case), so the count names the form. |
| W98-M21 | the carry's order check deleted: every settled answer moves its programme's carry (fix round 2, G2) | `docs-programme-list-view` 2 of 58 (both cases of the carry's order: the newer ok, and the newer failure with Retry out); `docs-drawer-programme` stays 16 of 16 |
| W98-M22 | one carry for the whole slot: a settled answer clears every other programme's carry (fix round 2, A-a) | `docs-programme-list-view` 1 of 58 (a programme visited again keeps its own carry); `docs-drawer-programme` stays 16 of 16 |
| W98-M19 | `DocsDrawer`'s title argument drops the address check (`programmePage?.answer ?? null`), for the run only (fix round 1, A3) | `docs-drawer-programme` 1 of 16 (the bar never names the programme it left) |
| W98-M20 | `ProgrammeListView`'s focus effect drops `\|\| decidedFor.current === arrival` (fix round 1, A4) | `docs-drawer-programme` 1 of 16 (focus is placed once per arrival); `docs-programme-list-view` stays 55 of 55 (at fix round 1's tip) |
