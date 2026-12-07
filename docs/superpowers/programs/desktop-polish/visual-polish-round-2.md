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
the runs line, New project, the chooser and the bucket counts. On a phone the count stands in the page head, on the
wordmark's line, not in the list's top, so the phone figures leave it out.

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

The base fails all 24 of the file's first-round cases (16 single views, 4 busy, 4 keyboard; measured). In 12 of the 16
single views the first red is the missing title (the review's count), so the layout checks after it never run on the base; the mutants (§4)
give each change its own red. No view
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
| The chooser back to main's `<select>` | `ClassChooser.tsx` | the browser file, all 20 cases it held then (16 single views, 4 keyboard) |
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
  - `sidebar-polish` 24/24 (16 single views, 4 busy, 4 keyboard), `console-spacing` 90/90, `fleet-toggle-row` 14/14, and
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

## 8. Fix round 1 (the review's findings)

The review read the first round's head and found five things to fix and three cheap ones. Each fix below was red first
on that head, in a scratch copy, and each new guard has a mutant that turns it red.

| Finding | What changed |
|---|---|
| F1, a state word cut to a fragment | The status line wraps instead of shrinking. It is a `row-reverse` wrapping row clipped to one line, with the marker first in flex order, so a state word that cannot fit whole drops whole onto a hidden second line. Its middot goes with it. The lamp, the title and the row's description still carry the state, and the attention words are still cut last. |
| F2, the count chips stretched to the chooser's height | `.bucket-head` centres itself in its row (`align-self: center`), so a chip keeps its own height on the chooser's line. |
| F3, a focus check that could not fail | The keyboard case picks a choice that is not the first, closes, reopens with Enter and again with Space, and expects focus on that choice. |
| F4, the popover had no name, and Tab out was unmeasured | The panel is named "Class". Tab out of the open panel closes it and moves on, as the old select did; Shift+Tab closes it and gives focus back to the trigger. The library did not do the first, so the panel does it. |
| F5, the desk New project door under the tap minimum | The icon door takes the 44 px minimum like the other icon doors. The case pins the floor as well as the ceiling. |
| F7, second point | The busy case's wait for the runs frame fails the case when the frame never comes, instead of swallowing the timeout. |
| F7, fourth point, and F8 | The case counts in this note, the phone count sentence, and the stale comments in the fleet stylesheet and its test. |

Ruled with no change: F6 (the whole status line as the row button's description) and F9 (a popover for six short
choices on the phone). Carried to later work: F7's first and third points, and F10.

The test file now has 26 cases: 16 single views, 6 busy (both skins at 320, 390 and 1280) and 4 keyboard. The busy
fixture's stall reads "stalled 3h 1m", the review's longer time, and it is built per case, so the minutes never drift.

On the first round's head, 13 of the 26 fail:

- F1 in the single views: Refined at 320 and 1280 in both themes, and Instrument light at 1280.
- F1 in the busy views: both skins at 320 and 1280.
- F4's name, in all 4 keyboard cases.

F2, F3 and F5 fail on that head only behind an earlier assertion, or not at all, so their mutants prove them. On the
fixed tree all 26 pass.

Figures, the first round's after against this round's after: no line count moved. In every view the first round
measured, the top and the status line keep their counts. The two new busy views at 320 hold 3 top lines in both skins,
inside the phone's cap. The state word is now whole or not drawn in all 25 measured views; on the first round's head,
11 of them drew it cut. The
count chips are 20 px in every view, where the desk views stretched them to 44 px (Refined) or 32 px (Instrument Project
mode). The desk New project door is 44 px, where it was 42 px.

Mutants, each on a scratch copy, each restored and checked byte for byte:

| Mutant | Result |
|---|---|
| F1: the status line does not wrap | Red, 6 of the 10 Phosphor cases at 320 and 1280: the attention words are cut. |
| F1: the state word keeps its place in flex order | Red, the same 6 cases: the attention words leave the line and the state word stays. |
| F2: the chips stretch again | Red, both busy desk cases (Refined, and Instrument in Project mode): the chips on the chooser's line stretch to 44 px (Refined) or 32 px (Instrument), the others stay 20 px. |
| F3: the panel opens without focusing the choice in force | Red, all 4 keyboard cases: the keyboard pick lands on the wrong choice ("Class: Automatic", not "Class: Default"). |
| F4: the panel has no name | Red, all 4 keyboard cases: no panel named "Class". |
| F4: Tab does not move focus to the trigger first | Red, all 4 keyboard cases: Tab out does not reach the control after the trigger. |
| F4: Shift+Tab is not handled | Red, all 4 keyboard cases: Shift+Tab lands on "Runs · —", not the trigger. |
| F5: the door has no tap minimum | Red at the desk: the door is 42 px, under the 44 px floor. |
| F7: the runs frame never arrives | Red: the wait for "2 active" times out and fails the case. |

The first two F1 mutants survived the first form of the test: it saw whether the state word was cut, but not whether
the attention words stayed inside the line. The measure now counts the marker as cut when the line clips it, at either
edge or onto a second line.

One reader changed: the contrast audit's census of rules it cannot measure keys each rule by its selector. The state
word's middot joins the existing middot rule (the same declarations), so that rule's key in `contrast.test.ts` names
both selectors now. It is the same rule, not a new blind spot, and the census count does not change. (Fix round 2
undid this: the middot has a rule of its own, which the gate measures; §9.)

Evidence for the round, each run alone on the final tree:

- Browser: `sidebar-polish` 26/26, `session-polish` 56/56, `console-spacing` 90/90, `fleet-toggle-row` 14/14,
  `refined-phone` 61/61, `instrument-desk` 33/33, `lanes-row` 89/89, `overview-card` 50/50, `row-fit` 133/133,
  `role-fact` 66/66 and `delegation-rows` 76/76.
- `overview-phone` 18/18, on a third run. Twice before it was 17/18: in Refined, Space after Enter did not reopen a
  sheet section, which no file of this round draws. The same files passed 18/18 in the scratch copy, as did the first
  round's head.
- Unit and guards: `fleet-css` 100/100, `shape-census` 7/7, `contrast` 383/383, `review-contrast` 7/7,
  `hover-states` 42/42, `tap-targets` 112/112, `design-system-boundary` 17/17, `skin-axis-census` 5/5,
  `ui-package-boundary` 26/26, `fleet-class-chooser` 9/9, `sidebar-polish` 2/2, `older-server-render` 1/1,
  `add-workspace-door` 5/5, `fleet-screen` 121/121, `refined-shell` 22/22, `instrument-list` 31/31,
  `fleet-characterization` 2/2 and `button-line-height` 4/4.
- `control-census` 13/13 with a longer timeout. Under this box's load its census case passed the 5 s default by
  about half a second, twice.
- `instrument-shell` 53/54, the same "every route" timeout §6 measured on the base.
- `design/contrast-check.mjs` prints ALL 13260 PASS, and pwa's type check is clean.

## 9. Fix round 2 (the second review's findings)

The second review found nothing in the shipped behaviour to block. It measured gaps in the tests, and one side effect
in Instrument. This round closes five items.

| Finding | What changed |
|---|---|
| F1, the keyboard case fails now and then at the Space step | The library gives focus back to the trigger in a zero-delay timer after the panel closes. The case now waits for that after every close, as it already did before the loop, so a late restore cannot steal focus from the next opening. |
| F2, two mutants survived the state-word guard | The measure counts a word inside the line's clip margin (`overflow-clip-margin`, 12 px) as drawn. Without the row gap, the wrapped word sits in that margin, over the row's next line, and the box alone had let it pass as gone. The views with room (390 and 768, and the busy 390) pin the state word `whole`, with its drawn middot. |
| F3, Instrument's desk Status view packed a dropped line to the left | The floated line packs from its start, which `row-reverse` puts at the right. Where the state word drops, the attention words end flush right like every other row's status; where both fit, the float shrinks to them and nothing moves. What drops is unchanged. |
| F4, the middot admitted by name | The state word's middot is a rule of its own again, and `design/audit.mjs` grounds it on the project card (an `INHERITED_GROUNDS` entry, like its sibling cells'), so the gate measures it. The census key in `contrast.test.ts` is main's again. The uncovered census stays at 193, and the gate measures 12 more pairs (ALL 13272 PASS). |
| F5, stale comments | The comments in `SessionMeta.tsx`, `sessionFacts.ts`, `SessionLine.tsx` and the browser file no longer say the state word is cut first or cut by an ellipsis. |

Carried to later work: the review's F6 to F11.

Red first:

- F3 on this round's start: the Instrument busy desk case fails with a 49.4 px gap from the attention words to the
  row's right edge.
- F4: with the rule split and no ground, the census test fails on the new key.
- F2 and F1 are proved by their mutants and repeat runs below.

Pictures of F3 at 1280: before is the first fix round's after, taken on the same CSS. After is this round's.

Mutants, each on a scratch copy, each restored and checked byte for byte:

| Mutant | Result |
|---|---|
| The status line's row gap deleted | Red, 8 of 26: the Refined single views at 320 and 1280 in both themes, and the busy views at 320 and 1280 in both skins. The wrapped state word, in the clip margin, is drawn cut. |
| The state word always hidden | Red, 10 of 26: every view at 390 and 768 and both busy views at 390. The state word with room to spare is `none`, not `whole`. |
| The state word's middot content dropped | Red, the same 10: the middot is `none`. |
| Instrument's flush packing dropped | Red, the Instrument busy desk case: a 49.4 px gap to the row's right edge. |
| The middot's ground entry deleted | Red: the census test fails on the new key (the red first above). |

The keyboard case: the whole file, run alone six times on the final tree, was 26/26 each time, at load averages from 5
to 29.

Evidence, each run alone on the final tree:

- Browser: `session-polish` 56/56, `instrument-desk` 33/33, `console-spacing` 90/90, `refined-phone` 61/61,
  `fleet-toggle-row` 14/14, `row-fit` 133/133, `lanes-row` 89/89, `overview-card` 50/50, `overview-phone` 18/18,
  `role-fact` 66/66 and `delegation-rows` 76/76.
- Unit and guards, with a 30 s test timeout for this box's load: `contrast` 383/383, `fleet-css` 100/100,
  `shape-census` 7/7, `instrument-list` 31/31, `hover-states` 42/42, `sidebar-polish` 2/2,
  `design-system-boundary` 17/17, `skin-axis-census` 5/5, `review-contrast` 7/7, `tap-targets` 112/112,
  `control-census` 13/13, `fleet-class-chooser` 9/9, `ui-package-boundary` 26/26, `older-server-render` 1/1,
  `fleet-screen` 121/121, `refined-shell` 22/22, `fleet-characterization` 2/2 and `instrument-shell` 54/54.
- `design/contrast-check.mjs` prints ALL 13272 PASS, and pwa's type check is clean.

## 10. Fix round 3 — the Inbox browser assertion

The merge queue dequeued #4151 when the single-readers browser cases read `closed` and `Automatic` instead of
the Inbox's loading and error states. The old selector list returned the first match in document order, not the
first match from the preferred selector. The new class chooser in the sidebar therefore satisfied the global
`data-state` lookup before the Inbox did.

`single-readers.browser.test.ts` now waits for exactly one marked EmptyState inside the Mail page scaffold and
checks its actual state and text on open, after the feed arrives, on reopen, and after a failed feed read. The run
board and request-count assertions are unchanged. No production code changed.

The isolated file reproduced the queue's assertion failure on the accepted head (24 failed, 8 passed locally),
then passed all 32 cases with the scoped lookup, across both skins, both themes, and all four widths.

The other browser files passed in isolation: `sidebar-polish` 26/26, `session-polish` 56/56,
`instrument-desk` 33/33, `console-spacing` 90/90, `refined-phone` 61/61, `fleet-toggle-row` 14/14,
`row-fit` 133/133, `lanes-row` 89/89, `overview-card` 50/50, `overview-phone` 18/18,
`role-fact` 66/66, and `delegation-rows` 76/76. The shared test slice reported memory kills during
four of the browser runs, each of which reported its full tally and exited zero. The PWA typecheck
exited zero with the same warning on its first run and exited zero without it on rerun.
