# Programme screen: the key documents panel (task note)

Desktop polish wave 239, work ticket programme-screen-docs-panel (completion Task 6d). The interface is the Docs reader's
hand-over, [`w101-programme-key-docs-hand-over.md`](../native-docs-reader/w101-programme-key-docs-hand-over.md), with the
design in [the programme documents design](../../specs/2026-12-03-docs-programme-documents-design.md), section 7. The Work
map's own notes are [`programme-work-map.md`](programme-work-map.md) and [`programme-runs-claims.md`](programme-runs-claims.md).

## State

- 2026-12-06: brief acked; this plan written; building red first.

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
| `pwa/src/ledgers/programmeWork.css` | | Small layout rules for the panel, existing tokens and existing inks only. |
| the single-definition guard's display list | test | One entry for the panel file, with its reason (a peer packet to its holder; no rule widened). |

## Decisions (mine, as the brief allows)

- **Where the read lives.** On the screen, not in the tab: the tab mounts only while it is shown, and the folded head needs its
  count on arrival. So one read when the screen mounts (or the programme or its project changes), one more on Refresh, none on
  a tab switch, no polling. A Refresh keeps the last answer drawn until the new one arrives.
- **The project.** The programme's home project (`homeProjectOf`, the one the goals' spec link uses); else the project of the
  programme's coordinator session (the programmes row's `claimedBy`, found in the sessions frame), which is this screen's
  nearest "session's own project"; else nothing is asked and the panel says so in words. While the runs frame has not arrived,
  the panel reads as reading.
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
  drawer as the goals' Spec link does), its date when it has one, and one fact for two `where` words: "only on branch NAME"
  for `branch`, and "not on any branch" for `nowhere`, whose row is plain text, not a link.
- **See all** uses the helper's `seeAll` exactly as given, on an ok answer only (the failed arm carries none), the empty state
  included.

## States and their words

| State | Folded head | Open body |
|---|---|---|
| Reading (no answer yet) | Documents, "reading" | "Reading the programme's documents." |
| No project to ask | Documents | "No run names this programme's project yet, so its documents cannot be listed." |
| Ok with keys | Documents, "N documents" | groups and rows, then "See all N documents" |
| Ok, keys empty, `unmeasured` | Documents, "N documents" | "The key documents could not be read just now; Refresh may find them." then See all |
| Ok, keys empty, any other `keyFrom` (`none`, and `heading` or `fallback` that came back empty) | Documents, "N documents" | "No document is marked as key for this programme." then See all |
| Failed or a client case | Documents, "not read" | one sentence per word (below), never the empty state |

Failed words, by `programmeWordOf`: `unauthenticated` "Sign in to read this programme's documents."; `link-failed` "The
server could not be reached, so the documents are not shown."; `no-programme-route` "This server cannot list a programme's
documents yet."; `programme-elsewhere` "This programme's documents are in another project, which could not be read.";
`unknown-programme` "The Docs reader has no record of this programme."; any other word "The programme's documents could not
be read just now." (the word itself rides a `data-word` attribute for a test, never the words shown).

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
- **The guard**: the display entry, measured red without it (the panel file names the helper and calls the read).

Each guard is measured red when its rule is removed, by a mutant, recorded below.

## Deviations

None yet. Any found is written as `D-TBD-<slug>` here and mailed to the coordinator.
