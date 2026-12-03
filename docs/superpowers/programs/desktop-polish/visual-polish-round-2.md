# Visual polish, round 2: the sidebar (desktop polish wave 227)

The task note for round 2's sidebar wave, written by its worker for the coordinator to fold into the ledger. The design is
the console visual polish design of 2026-12-01, §3.1, row R2-A. The conversation and the header waves of round 2 write
their own notes beside this one. Each claim says whether it was **measured** (on this branch or its base, in a real
Chrome over the production build or in the unit suites) or **inferred**.

## 1. What changed

The sidebar is the fleet column: beside the session screen at a desk (900 px and up), and the fleet list itself below
that, where the phone opens it. Both skins, every palette.

1. **The status line is one line.** A session row's first line ("working · ctx 95% · stalled 3h") never wraps
   (`fleet.css`, the one exception to the card's two-line wrap). Where it is too long it is cut by an ellipsis, and
   the state word gives way first, so the attention words keep their tone and are cut last. The marker cell does not
   shrink at all: with any shrink weight it ended a fraction of a pixel short of its words and the ellipsis took "3h"
   (measured). The whole line is composed once, `cardStatusLine` in `sessionFacts.ts`. It is the line's `title` and the
   row button's `aria-description`, and the button's name stays the session's name.
2. **The class chooser is the design system's control.** The raw `<select>` ("Automatic") became three primitives the
   ui package already has: `Popover`, a quiet `Button` as its trigger, and a `RadioFieldset`. No primitive was added.
   - The choices are the same six, in the same words and order, and run the same command (`chooseClass`).
   - The trigger is named "Class: <the choice>", and the set's legend is "Class".
   - Enter or Space opens it with focus on the choice in force.
   - An arrow moves the choice, as an arrow on a closed select did.
   - Escape closes it and gives focus back to the trigger, and a press on a choice closes it.
   - The trigger is no taller than the select's 44 px tap floor. Instrument's desk draws it at its row's 32. On a phone
     it keeps the floor (measured: 44, and 32 at Instrument's desk).
3. **The column's top is two lines at a desk.** Where the runs line is drawn over a populated list of the shared cards
   (Refined's desk), the session count opens the runs line, with the Runs door and New project beside it. The chooser
   opens the bucket counts' line (`BucketBar`'s new `lead`). Instrument's Project mode does the same under its head
   row. Nothing is dropped: the first-run panel and a loading list draw no counts, so there the chooser keeps its own
   line, and the phone keeps its head's count and its one runs line.
4. **New project is its "+" icon on the desk runs line** (the coordinator's ruling on a busy fleet's top). The icon
   is named and titled "New project". The phone (from 360 px, item 5) and Instrument's head row keep the words.
   - Measured on a busy fixture at 1280: the count is 158 px wide, the door 125 and New project 129, about 412 px for a
     287 px column.
   - The chooser and four bucket chips wrap on their own (Instrument's bar measured 60 px, two lines).
   - So a busy fleet's top still wraps. It never overlaps and never cuts a word, and the icon may take the line under the
     count and the door. A quiet fleet's top is two lines.
5. **The Runs door's words are never cut, at any width** (the same ruling). On the phone the door used to shrink to
   whatever its line left: at 320 that was 28 px, "Runs · —" on three lines with its first word 9 px past the box in
   Refined and 6 px in Instrument (measured on the base). Now it never shrinks past its longest word
   (`min-width: min-content`).
   - At 320 the door's longest word, the chooser and New project with its words need about 295 px of the 288 px line.
     So below 360 px New project on the runs line is its "+" too, still named and titled "New project", with a 44 px
     target: about 209 px. A busy phone's line at 390 measures about 309 of 358.
   - The phone's line still does not wrap, as on the base (its height budget is pinned), so both skins' phone tops keep
     their lines. A wrap on the phone was tried and dropped: it gave Instrument's phone a fourth line, and it made the
     line's rule the same five declarations as a registered shape (`shape-census`), with no case left that needed it.
   - From 390 up the phone keeps the words.

## 2. Decisions taken in the wave

| Question | Choice | Basis |
|---|---|---|
| Which drawer is the "phone drawer"? | The fleet list below 900 px, which the phone opens; no sidebar drawer exists | Measured: the phone views have no other sidebar |
| Where the whole status line reaches a screen reader | The row button's `aria-description`, not its name, and not a hidden copy | A hidden copy put the words in the row twice and broke text queries in three suites (measured); the name stays the session's |
| Where the chooser lives | `ClassChooser.tsx` (the brief named the caps control) | Measured: the select was there |
| The chooser's height in Refined | The button's tap floor, not `min-h-row` | Measured: Refined's `--row-h` is a list row's 52 px (tokens.css), taller than the select it replaced |
| The trigger's extra class | A `rowHeight` flag and two literal class strings, not a `className` passed through `cn` | The button line-height scan must read every class a `Button` can wear (measured: it flagged the `cn` call as opaque) |
| A busy fleet's top | New project becomes its icon on the desk runs line; the top may wrap | The coordinator's ruling (a structured ask), after the measurement in §1.4 |
| The Runs door at 320, cut on the base | Fixed here: the door's floor is its longest word, and New project is its "+" below 360 | The ruling says the runs words are never cut. A wrap alone gave Instrument's phone a fourth line (measured), and the ruling's "its 44 px target kept on a phone" allows the icon there |
| The gap under Instrument's chooser line | The bucket counts' existing `--sp-1` to the first card | Measured: main's gap under that line was `--sp-1`; only the chooser's own line, now gone, padded itself to `--sp-2` |

## 3. Figures, before and after

Measured by `pwa/browser/sidebar-polish.browser.test.ts` on the session-polish stress fixture. The fixture has a
96-character title, a worker stalled at 95% context three hours ago, an open PR, and an idle second session. "Before" is
the branch's base, with the same measuring file; "after" is this branch. Top lines count the column's top: the count,
the runs line, New project, the chooser and the bucket counts. On a phone the count is the page head's.

| View | Status line, lines | Top, lines | Words cut in the top | Raw selects |
|---|---|---|---|---|
| Refined, both palettes, 320 | 3 → 1 | 2 → 2 | the Runs door → none | 1 → 0 |
| Refined, both palettes, 390 and 768 | 1 → 1 | 2 → 2 | none → none | 1 → 0 |
| Refined, both palettes, 1280 | 3 → 1 | 4 → 2 | none → none | 1 → 0 |
| Instrument, both palettes, 320 | 1 → 1 | 3 → 3 | the Runs door → none | 1 → 0 |
| Instrument, both palettes, 390 and 768 | 1 → 1 | 3 → 3 | none → none | 1 → 0 |
| Instrument, both palettes, 1280, Status mode | 1 → 1 | 1 → 1 | none → none | 0 → 0 |
| Instrument, both palettes, 1280, Project mode | 1 → 1 | 3 → 2 | none → none | 1 → 0 |

The busy fixture (the coordinator's ruling: "Measure and report the line count for a quiet and a busy fixture, before
and after, in both skins"): five sessions in two projects, two of them waiting, one working and one exited, and two
active runs, in Phosphor. Its top may wrap, so its lines are recorded, not capped. Both before and after, no word is cut
and no box overlaps another.

| Busy view | Top, lines | What the lines hold, after |
|---|---|---|
| Refined, 390 | 2 → 2 | the Runs door, the chooser and New project; the buckets |
| Refined, 1280 | 5 → 4 | the count and the Runs door; New project's "+"; the chooser and the first bucket; the other buckets |
| Instrument, 390 | 3 → 3 | the runs line; Status and Project; the buckets |
| Instrument, 1280, Status mode | 1 → 1 | Status and Project with New project |
| Instrument, 1280, Project mode | 4 → 3 | Status, Project and New project; the chooser and two buckets; the other buckets |

The base fails all 24 of the file's cases (measured), which is the red of every change above on main's code. No view
scrolls sideways before or after. The pictures were kept under the temp root, one per view, and were not committed.

## 4. Mutants

Each was run on a scratch copy of this branch's tree, then restored and compared byte for byte with the branch's file.
All were killed.

| Mutant | File | Killed by |
|---|---|---|
| The status line's `title` dropped | `SessionMeta.tsx` | `sidebar-polish.test.tsx`: "the line's title: expected '(no title)' to match …" |
| The row button's `aria-description` dropped | `SessionLine.tsx` | `sidebar-polish.test.tsx`: "the row button's description: expected null to be 'working · ctx 95% · stalled 3h'" |
| `cardStatusLine` leaves the marker out | `sessionFacts.ts` | `sidebar-polish.test.tsx`, both cases |
| A press on a choice no longer closes the panel | `ClassChooser.tsx` | `fleet-class-chooser.test.tsx`: "choosing Fable re-fetches …" |
| The trigger's name loses the choice ("Class") | `ClassChooser.tsx` | `fleet-class-chooser.test.tsx`, 7 cases |
| FleetTable declares a class control of its own | `FleetTable.tsx` | `fleet-class-chooser.test.tsx`: "… declares a class control of its own" |
| The one-line rule dropped | `fleet.css` | the browser file, Refined at 320 and 1280, both palettes: "the status line takes 3 lines" |
| The marker shrinks again (`flex: 0 1 auto`) | `fleet.css` | the browser file, the same four views: "the attention words are cut" |
| The desk top's grouping off (`deskTop` false) | `FleetScreen.tsx` | the browser file, Refined at 1280: "the column's top takes 4 lines" |
| New project keeps its words on the desk line | `FleetScreen.tsx` | the browser file, Refined at 1280: "New project's visible words at a desk" |
| The fleet screen's chooser asks for `rowHeight` | `FleetScreen.tsx` | the browser file, Refined at 1280: "the chooser's height: expected 52 to be less than or equal to 44.5" |
| The chooser back to main's `<select>` | `ClassChooser.tsx` | the browser file, all 20 cases |
| The desk runs line's `column-gap` rule dropped | `fleet.css` | `console-spacing.browser.test.ts`, Refined busy at 1280: "the count and the door share one line" |
| The Runs door's floor back to `min-width: 0` | `fleet.css` | `fleet-css.test.ts`: "expected '0' to be 'min-content'" (no browser view crushes the door now that New project is its "+" at 320, so the pin is a declaration check) |
| New project's words not hidden below 360 | `fleet.css` | the browser file, both skins and palettes at 320: "New project's visible words below 360: expected 'New project' to be ''" |
| The narrow "+" loses its 44 px target | `fleet.css` | the browser file, the same four views: "New project's tap target below 360: expected 42 …" |

## 5. Readers updated

These are the suites that read what changed. Each changed claim is said in the file.

- `fleet-class-chooser.test.tsx`: the cases press the trigger and a radio, and the one-component pins read the
  trigger's name and the set's legend.
- `add-workspace-door.test.tsx` picks a class the same way.
- `fleet-css.test.ts` reads the trigger's classes and the Runs door's new floor.
- `instrument-list.test.tsx`, `instrument-shell.test.tsx` and `refined-shell.test.tsx` find the chooser on the bucket
  counts' line and the count on the runs line.
- `older-server-render.test.tsx` strips the new attributes and the trigger from today's render, and reads New project's
  name, title and words span.
- `fleet-screen.test.tsx`'s fold case names its button, because the closed popover's trigger is a collapsed button too.
- `fleet-characterization.test.tsx` was re-measured on this tree, as its header asks: both columns' text and the desk
  headers. The file says which fields.
- `console-spacing.browser.test.ts`'s Refined desk case changes condition 3 of the coordinator's earlier ruling A: the
  chooser opens the bucket counts' line rather than holding a line of its own. Its Instrument case reads the chooser
  there too.
- `fleet-toggle-row.browser.test.ts` reads the trigger, skips the bucket counts' screen-reader note, and holds the gap
  under the chooser's line at main's `--sp-1`.

## 6. Evidence

Each was run alone through the fleet test slice on this branch's tree, measured.

- Unit suites:
  - `sidebar-polish` 2/2, `fleet-class-chooser` 9/9, `fleet-css` 100/100, `instrument-list` 31/31.
  - `refined-shell` 22/22, `older-server-render` 1/1, `add-workspace-door` 5/5, `fleet-characterization` 2/2.
  - `fleet-screen` 121/121, `button-line-height` 4/4, `browser-dist` 21/21, `new-session-add-project` 14/14,
    `fleet-add-project` 8/8.
  - `instrument-shell` 53/54. The one red is "every route says where you are", a 5 s timeout. It fails the same way
    on the base, alone, twice, and passes in about 12 s with a longer timeout, so it is this box's load and not this
    change.
- Guards: `w7-storage-keys` 25/25, `design-system-boundary` 17/17, `ui-package-boundary` 26/26, `hover-states` 42/42,
  `skin-axis-census` 5/5, `contrast` 383/383, `review-contrast` 7/7, `control-census` 13/13, `tap-targets` 112/112.
- `design/contrast-check.mjs` prints ALL 13260 PASS.
- Type checks: pwa `tsc --noEmit` clean, ui `npm test` (its tsc) clean.
- Server: `growth-check` 63 passed with 3 skipped, `growth-caps` 12/12, `single-definition-pin` 2/2, and
  `single-definition/` 58 files, 1803/1803.
- Browser files, in a real Chrome over the production build:
  - `sidebar-polish` 24/24 (20 quiet cases and 4 busy), `console-spacing` 90/90, `fleet-toggle-row` 14/14, and
    `refined-phone` 61/61 (the phone's height budget at 390), each on the final tree.
  - `instrument-desk` 33/33 on the final tree.
  - `session-polish` 56/56, `lanes-row` 89/89, `overview-card` 50/50 and `overview-phone` 18/18, run before the last
    change: the Runs door's floor and New project's narrow "+", which none of them reads.
- The pull request's first fast run was red in one file, `shape-census` (2 cases): the phone wrap, since dropped (§1.5),
  had made the runs line's rule a registered shape. The file is 7/7 on the final tree.
- The whole pwa suite once, before the readers were updated: 6 red in 5 files, every one a reader named in §5 or the
  route walk above. All are green since, each alone.

No colour token, theme seed, font, package, brand primitive or animation changed. `tokens.css` is untouched. The phone
keeps its 44 px tap targets.

## 7. Seen, not changed

- The busy desk's bucket counts wrap onto a second line in both skins, before and after; they are the bucket bar's own
  wrap, which this row did not change.
