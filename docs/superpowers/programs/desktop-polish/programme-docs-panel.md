# Programme screen: the key documents panel (task note)

Desktop polish wave 239, work ticket programme-screen-docs-panel (completion Task 6d). The interface is the Docs reader's
hand-over, [`w101-programme-key-docs-hand-over.md`](../native-docs-reader/w101-programme-key-docs-hand-over.md), with the
design in [the programme documents design](../../specs/2026-12-03-docs-programme-documents-design.md), section 7. The Work
map's own notes are [`programme-work-map.md`](programme-work-map.md) and [`programme-runs-claims.md`](programme-runs-claims.md).

## State

- 2026-12-06: brief acked; this plan written; building red first.
- 2026-12-06: built. The words and the panel tests were written first and measured red (the modules missing), then the
  modules; 27 mutants, all killed (below); the browser leg green. The guard's display entry was carried here as a peer
  packet its holder agreed to, unchanged.
- 2026-12-06: fix round 1 (review 5169, the coordinator's ruling): F1 to F5 and A1 to A4 fixed, A5 overruled and left as
  written. F1 needed one additive field on the Runs section's view (`programmesAnswered`), asked and agreed first. 13 new
  mutants, all killed (below): 40 in all.

## What it is

One panel on the programme screen's Work map tab, directly under the goals panel, in the slot the Work map left for it
(`data-slot="programme-documents"`). Folded by default. Folded, its head names the panel and the count of the programme's
documents; open, it lists the key documents under their group words, in the helper's order, each a link into the Docs
reader, then See all. It is not a tab, and nothing in the Work map tree, Runs and claims, Finished, Waiting or the Docs drawer
changes.

## Files

| File | Ring | What it holds |
|---|---|---|
| `pwa/src/ledgers/programmeDocsWords.ts` (new) | L1 | Every word, the project choice, the ask-again rule, the panel's view of a read (head, body state, groups). Names no Docs reader list type and calls nothing. |
| `pwa/src/ledgers/ProgrammeDocsPanel.tsx` (new) | L4 | The read hook (`api.docs.programme(project, slug, null)`, then the helper `programmeKeyDocs`), and the panel. The one coordination file that joins the guard's display-only list. |
| `pwa/src/ledgers/WorkMapTab.tsx` | L4 | Draws a new `documents` slot in place of the empty one; exports its existing `FoldHead` for the panel. |
| `pwa/src/ledgers/ProgrammeScreen.tsx` | L4 | Calls the read hook once on mount and again on Refresh (its existing `epoch`), and hands the panel to the tab. |
| `pwa/src/ledgers/ProgrammeRuns.tsx` (fix round 1) | L4 | One additive field on the Runs section's view, `programmesAnswered`: the programmes read has answered in any way (a list, an older server, a failure), read off the programmes hook's existing state. No new read; no existing field or consumer changed. |
| `pwa/src/ledgers/programmeWork.css` | | Small layout rules for the panel, existing tokens and existing inks only. |
| the single-definition guard's display list | test | One entry for the panel file, with its reason (a peer packet to its holder; no rule widened). |
| the control census | test | One VARIANT row for the panel's anchors (a peer packet to its holder). |

## Decisions (mine, as the brief allows)

- **Where the read lives.** On the screen, not in the tab: the tab mounts only while it is shown, and the folded head needs its
  count on arrival. So one read when the screen mounts (or the programme or its project changes), one more on Refresh, none on
  a tab switch, no polling. A Refresh keeps the last answer drawn until the new one arrives.
- **The project.** The programme's home project (`homeProjectOf`, the one the goals' spec link uses); else the project of the
  programme's coordinator session (the claimant of its newest run that names one, else the programmes row's `claimedBy`,
  found in the sessions frame), which is this screen's nearest "session's own project"; else nothing is asked and the panel
  says so in words. While the runs frame has not arrived (and, with no home project, the sessions frame and the programmes read
  whose row's claimant the choice falls back on, answered in any way), the panel reads as reading, so a row not heard yet is
  never said in the words for none (fix round 1, F1). Once that read has answered without a row (a failure, an older server),
  the panel says no run names the project; it never reads for good.
- **What a malformed or odd answer is** (fix round 1). An ok answer the helper cannot shape is a failed read with the client's
  word for an answer it cannot read (`malformed-answer`), never a panel left reading. A failure word that is also a built-in
  property name (`__proto__`, `constructor`) is just an unknown word: the sentences are a `Map`. The ask again is sent only
  while the read is still the panel's: an unmounted panel, or one moved to another programme or project, sends nothing more.
- **The ask again.** Only a `programme-elsewhere` failure whose body names a project (a non-empty string) is asked again, once,
  in that project. Whatever the second answer is, it is shown; there is never a third read. An elsewhere failure that names no
  project is shown as failed.
- **Fold memory.** The Work map's own (`workTreeFolds.ts`): the same storage key, per programme, under one reserved row key,
  `panel:documents`, which no tree row can take (tree keys start `phase:`, `epic:`, `cp:`, `other:`, `ticket:`, `group:` or
  `done:`). Absent means folded.
- **How many it shows.** All key documents; the helper never cuts the list, and a programme's key documents are a handful.
- **Groups.** Group words in the order the helper's first entry of each group gives, each group's entries in the helper's
  order, so the most important document comes first.
- **A row.** The title as a link (through the screen's existing Docs navigation, `useTabLink`, so a plain click opens the Docs
  drawer as the goals' Spec link does), built as the ghost button on an anchor (`GHOST_ANCHOR`) because it stands alone in its
  row, as the Work map's run pills and the picker rows are; See all is built the same way. Their `href` is written out on the
  anchor, so the control census counts them, its date when it has one, and one fact for two `where` words: "only on branch NAME"
  for `branch`, and "not on any branch" for `nowhere`, whose row is plain text, not a link.
- **See all** uses the helper's `seeAll` exactly as given, on an ok answer only (the failed arm carries none), the empty state
  included.

## States and their words

| State | Folded head | Open body |
|---|---|---|
| Reading (no answer yet) | Documents, "reading" | "Reading the programme's documents." |
| No project to ask | Documents | "No run names this programme's project yet, so its documents cannot be listed." |
| Ok with keys | Documents, "N documents" | groups and rows, then "See all N documents" |
| Ok, keys empty, `unmeasured` | Documents, "N documents" | "The key documents could not be read just now. Refresh may find them." then See all |
| Ok, keys empty, any other `keyFrom` (`none`, and `heading` or `fallback` that came back empty) | Documents, "N documents" | "No document is marked as key for this programme." then See all |
| Failed or a client case | Documents, "not read" | one sentence per word (below), never the empty state, no See all |

Failed words, by `programmeWordOf`: `unauthenticated` "Sign in to read this programme's documents."; `link-failed` "The
server could not be reached, so the documents are not shown."; `no-programme-route` "This server cannot list a programme's
documents yet."; `programme-elsewhere` "This programme's documents are in another project, which could not be read.";
`no-such-programme` "The Docs reader has no record of this programme."; `no-ledger` "This programme has no ledger to list its
documents from."; any other word "The programme's documents could not be read just now." (the word itself rides a
`data-word` attribute for a test, never the words shown). "N documents" uses "1 document" for one.

A row: the title (a link, or plain text when it has no address), its date when its file name has one, and one fact for two
`where` words: "Only on branch NAME" and "Not on any branch".

## Tests (red first)

- **Words** (`pwa/test/programme-docs-words.test.ts`): the project choice; the ask-again rule (elsewhere with a project, once;
  elsewhere without one; any other failure; never a third); the panel view of every state above, including an ok answer with
  empty keys under `heading` drawn as the empty state, unmeasured and none in different words, a failed answer never empty;
  grouping order; the count words, singular included.
- **Panel** (`pwa/test/programme-docs-panel.test.tsx`): folded by default with the count; open lists the groups and links; a
  `null` address is a plain row; See all's address exactly as supplied; the fold remembered per programme in the Work map's
  memory and read back; the hook reads once, again on a new epoch, asks again once on an elsewhere naming a project, and never a
  third time; a client case is never drawn empty.
- **Screen** (`pwa/test/programme-screen.test.tsx`): the panel sits under the goals and above the tree's heading; one read on
  mount, none on a tab switch, one more on Refresh; a link opens through the screen's Docs drawer.
- **Browser** (`pwa/browser/programme-docs-panel.browser.test.ts`): neutral fixtures, both skins, 390, 900 and 1280 wide,
  folded and open, with keys, empty, unmeasured, failed and the elsewhere retry; keyboard order and focus on the fold and the
  links; no sideways scroll; the Work map tree's measured draw targets unchanged; a programme page opened from the panel shows
  the drawer's breadcrumb above the proper title without repeating the file name.
- **The Runs section's view** (`pwa/test/programme-runs-answered.test.tsx`, fix round 1): `programmesAnswered` for each state
  of the programmes read (in flight, a list, a failure, an older server), in the same render as the rows, and kept by a Refresh.
- **The guard**: the display entry, measured red without it (the panel file names the helper and calls the read).

Each guard is measured red when its rule is removed, by a mutant, recorded below.

## Mutants

Run in a scratch clone of the branch (never the work tree), one exact replacement at a time, each against the test files that
own the code, through the fleet's test wrapper; a mutant counts as killed only when a test fails in files that all loaded. 27
mutants, 27 killed, none survived, no load errors. The first pass killed 26: the slug check in the read hook survived because the
case only covered a late answer, which the effect's cleanup already drops; the case now also proves an answer held for one
programme is not drawn under the next while that one is read, and the mutant is killed.

| Id | The break | Red in |
|---|---|---|
| P1 | no coordinator fallback for the project | the project choice |
| P2 | any failure asked again | the ask again |
| P3 | an elsewhere naming no project asked again | the ask again |
| P4 | a third read allowed | the ask again, never a third |
| P5 | empty keys under `heading` drawn as a list | the empty state (words and panel) |
| P6 | unmeasured said in none's words | unmeasured and none apart |
| P7 | a failed read drawn as empty | failed never empty (words and panel) |
| P8 | groups sorted by name | groups in the helper's order (words and panel) |
| P9 | See all's address rebuilt | See all exactly as supplied (words, panel, drawer opener) |
| P10 | "1 documents" | the count words |
| P11 | the coordinator from an unsorted run | the newest run's claimant |
| P12 | no fact for a row on no branch | the plain row and its reason |
| Q1 | open by default | folded by default (panel and screen) |
| Q2 | a fold memory of its own | the Work map's fold memory, read back |
| Q3 | a read on every render | one read on mount |
| Q4 | no read on Refresh | again on a new epoch (hook and screen) |
| Q5 | no ask again | asks again once |
| Q6 | a third read | never a third read |
| Q7 | a client case shaped as empty | a client case never empty |
| Q8 | a row with no address drawn as a link | a plain row |
| Q9 | links past the screen's Docs navigation | the drawer opener (panel and screen) |
| Q10 | an answer held for another programme drawn | never drawn under the next programme |
| Q11 | a read with no project | nothing asked with no project |
| S1 | the screen skips the coordinator's project | the coordinator project case |
| S2 | the screen hands no panel | the panel's place and reads |
| S3 | the screen's Refresh not passed | Refresh reads once more |
| W1 | the slot always hidden | the panel's place |

The control census row was measured the same way: with the anchors and without the row, the census reds on the panel's one
key alone; with the row, it is green. A first build drew See all as a text link alone in its paragraph, which the tap-target
rule refuses (a link standing alone is a control), so it and the titles became ghost anchors.

The guard's display entry was measured the same way: without it, the single-definition guard reds on the panel file alone
(its import of the reader's list words, the helper, the answer type and the read), and on no other file of the screen.

## Fix round 1 (review 5169)

The review killed 12 of its own mutants and three survived: the read's gate forced open (F1), the project dropped from the
held-answer key (F3), and the documents slot never hidden (F4); its lenses also found the row's claimant unpinned at the screen
(F2). Each is now pinned, and each fix below was measured red with its rule removed and green with it, through the fleet's
test wrapper with 2 workers. Thirteen mutants, all killed:

| Id | The break | Red in |
|---|---|---|
| F1a | the screen's gate forced true | "until the programmes row is heard the open panel says it is reading …" |
| F1b | the gate without the programmes read (the round's starting point) | the same case |
| F2 | the row's claimant not passed to the project choice | "… asked in the programmes row's claimant's project" and the F1 case |
| F3 | the held answer keyed by the programme alone | "an answer held for one project is never drawn under another" |
| F4a | the slot never hidden | "without a panel the documents slot … is hidden and takes no height" |
| F4b | a stylesheet rule giving the slot a display | the same case (its stylesheet arm) |
| A1 | the failure sentence looked up by plain index | "a failure word that is also a built-in property name …" (`__proto__` drew an object) |
| A2 | the shaping taken out of its guard | "an ok answer the helper cannot shape reads as failed" (an unhandled rejection, and reading for good) |
| A3 | the ask again sent without the live check | "no ask-again after cleanup" |
| R1 | `programmesAnswered` always true | its in-flight case, its same-render case, and the screen's F1 case |
| R2 | `programmesAnswered` true only on a list | its failed and older-server cases, and the screen's two no-row cases |
| R3 | `programmesAnswered` turning true one render after the rows | "true in the same render that delivers the rows" |
| R4 | a Refresh resetting it (a local change to the programmes hook, not committed) | "a Refresh does not reset it" |

`programmesAnswered` is read straight off the programmes hook's state, which that hook sets in the same update as the list it
delivers and never sets back to loading on a reload; so the field adds no render to any consumer of the view, and R3's case
records every render to show it (rows and the field arrive together, or neither). The control census row and the guard's
display entry stayed exactly one each; neither asked for more.

F5: the Work page's browser case now measures the documents slot before any fold is opened, the panel folded to its one head
(at least the tap floor, under two), and names each assertion for what it measures; the open page keeps only the order checks.
A4: the note's two rules are one. A5 was overruled and is unchanged.

One existing case was loosened in timing only: the screen's case for a programme with neither a home project nor a
coordinator now waits for the no-project sentence (`findByText`), because the panel now says reading until the programmes read
has answered.

## Measured in the browser

Chrome over the production build, neutral fixtures, the Docs reader's reads answered by the test's route:

- At 390, 900 and 1280 px in Refined and Instrument (light), for each of keys, empty, unmeasured, failed and the elsewhere retry
  (30 cases): folded on arrival with its count; under the goals panel and above the tree's heading; the head at the tap floor;
  no sideways scroll folded or open; nothing wider than its box with a 120-character unbroken title and branch name; every
  document link and See all at the tap floor and inside the panel; the tree's width and a ticket row's tracks the same with the
  panel open as folded; the reads one (two for the elsewhere retry, the second in the project the failure names).
- The keyboard, in both skins at 1280: the head is one stop, Enter opens and folds it with the focus kept on it, the links
  follow in the helper's order and then See all, each with a visible focus mark, and Shift+Tab walks back to the head.
- The compact drawer at 390, in both skins: See all opens the programme's list over the screen (the address stays), with the
  breadcrumb ("project-a", "programmes") above the list's proper title ("Prog a"), and the ledger's file name never repeated;
  a key document opens with its file name shown at most once. Nothing of the drawer's head was added or changed.
- The Work map's own browser file changed one contract only: the documents slot is no longer empty, it holds the folded panel,
  one head tall (measured while folded, fix round 1), between the goals panel and the tree. Without a panel the slot is hidden
  and takes no height, pinned in the Work map tab's own unit case. Every other measurement in the twelve browser files that open the
  programme screen is unchanged: 334 of 336 cases green on the branch. The two red were the Runs & claims tab's 200-run timing
  case ("a Show more draws", 270 and 386 ms against a 250 ms bound) at a box load of about 14 to 17; the same file on a clean
  checkout of `main` at the same load was red the same way (308 ms), so it is the load, not this change.

## Deviations

None yet. Any found is written as `D-TBD-<slug>` here and mailed to the coordinator.
