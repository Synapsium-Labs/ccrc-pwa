# w93: the drawer's chrome on one or two lines (wave 93, run 4774)

The task note for wave 93 of the native Docs reader programme, for the coordinator to fold into the ledger. It closes
`x6-n2-fu-drawer-compact-head` and `x6-n2-fu-previous-in-bar`. The design is the drawer spec's amended §7.1; the
deviations are D-9286 (the sheet's caller bar), D-9287 (line two's rules) and D-9288 (the phone's icons), each defined
once in the drawer plan's "Deviations found".

## What a person sees

Before, the drawer drew four rows above the document at a desk: the handle, the sheet's title row (the file name,
Expand, Close), the Docs head's row (a breadcrumb ending in the same file name, the page's actions) and the truth line.
Previous, when there was one, was a fifth row. After, it draws the handle and at most two lines: line one is Previous,
back, the breadcrumb ending in the file name (drawn once), the page's actions, Page details, Expand or Collapse and Close;
line two is the branch, the short commit with its copy, the fresh chip and only the marks that say something. Everything
line two leaves out is in Page details' whole truth line: at a desk that line is the first thing Page details draws; on a
phone Page details opens with the icons the row moved (when any), then the whole path, then the whole truth line. Line one
stays on screen while the drawer's body scrolls (fix round 2, below).

## Heights

The reader frame's top, measured in Chrome from the drawer panel's top, on the plain reader view of a short document. Since
fix round 2 the budgets are by form: this table is the plain committed state read fresh, and the states with more to say on
a phone have a ceiling of their own (the table under "Fix round 2").

| Width | Before | Before, with Previous | After | After, with Previous | Budget |
|---|---|---|---|---|---|
| 1280 | 204 | 256 | 132 | 132 | 136 |
| 900 | 204 | 256 | 132 | 132 | 136 |
| 390 | 156 | 208 | 144 | 144 | 148 |
| 360 | not measured | not measured | 144 | 144 | 148 |
| 320 | not measured | not measured | 144 | 144 | 148 |

*"After" was measured in Chrome on this branch, with wave 91 merged from `main` and the head wired, and the title widths
below in the same run; a scratch tree of this branch measured the same figures before, on each of wave 91's tips. Fix round
2 measured them again on the plain committed state read fresh (the rig's listing stamped as fetched two minutes before),
the same figures. The first measure was on a listing never fetched, and on a phone it held one row only because line two
cut the branch to nothing; fix round 2 has more. The budgets are `DRAWER_FRAME_TOP_MAX`, by form. At a desk the
handle (44), line one (44), the 4 px gap, line two at the dense line's 28 and the screen's gap (12) are 132, plus a 4 px
margin. On a phone line two is a whole tap tall (`--docs-line-h` is the tap floor under a coarse pointer: its copy and refresh
are taps) and the compact head's gap is 8: 44 + 44 + 8 + 44 + 4 is 144, plus the same margin.*

### The phone's title at the narrowest widths

The one bar's title (a control: it opens Page details), its width in the drawer, against its floor of a whole tap (44):

| Width | Without Previous | With Previous | Moved to Page details |
|---|---|---|---|
| 390 | 118 | 74 | none |
| 360 | 88 | 44 | none |
| 320 | 48 | 48 | Contents, with Previous |

Before the give-way, 320 with Previous left the title 8 px, and line two needed 311 px of 272 (the fresh chip ended at 357 on
a 320 px window). With copy as its icon below 600 px, line two holds at 320, every control inside the panel.

Two more mutation rows, measured in Chrome at 320 on the scratch tree: Page details drawing one moved icon fewer went red
("the row's icons, kept then moved, in the row's order"), and a give-way that never moves anything went red on the title's
width (8, against 44).

Before wave 93, at 1280 and 900: the handle 8 to 52, the sheet's bar 56 to 108, the head's row 116 to 160, the truth line
164 to 192. At 390: the handle, the sheet's bar 56 to 108, the one bar 108 to 152. Previous added a row of 52 at every
width.

Putting Expand and Close beside the handle was measured and dropped: at 390 the three controls need about 140 px a side
of the handle, and each side has 119 (the handle's third of a 366 px body is 119.3; Previous measured 86.6, Expand 78.5,
Close 44).

## The one way a head learns it is in the drawer (condition 2)

The head took no surface before this wave (`DocsHead` has no surface prop; `DocsScreen`'s `surface` stops at the
screen). So the drawer provides a context, `DrawerBarContext` (`pwa/src/docs/drawerBar.tsx`), whose presence is the one
way: a head that reads `null` is on the Docs page and draws exactly what it drew on `main`; a head that reads a bar draws
its three. No decision reads both the context and a surface. An address the reader refuses draws no head, so the drawer
draws its own row of the three for it, decided by `drawerBarHome` (`pwa/src/docs/docsDrawerPolicy.ts`).

## The glyph pair at 390 (condition 1)

Below 600 px Previous and Expand or Collapse draw icons, each named and titled by its word. Previous draws `undo-2`, a
curved arrow turning back (a step back through the drawer's own documents). Back draws the head's `‹`, a plain chevron,
one level up the address. The two are drawn side by side at the start of line one, Previous first, and do not share a
shape. Expand draws `maximize-2`, Collapse `minimize-2`, and copy on line two draws `copy` (D-9288's 320 px ruling). These
four glyphs are vendored from lucide by the icon generator (`ui/design/make-icons.mjs`) and join the icon census and the icon
story's set. Fix round 2 draws a fifth on line two, `refresh-cw`, for a fresh read's chip; the set already held it (Settings
draws it), so nothing was vendored for it.

## Mutation rows

Each new guard was measured red under the mutant and green after reverting it.

| Guard | Mutant | Red |
|---|---|---|
| `sheet-stops`, caller bar | the option ignored where it is read: `sheet.tsx`'s `callerBar` made `false` where it is defined, so the panel's padding, the handle's margin and the bar branch all draw the default (re-measured in fix round 2) | 3 |
| `sheet-stops`, caller bar | the bar branch alone ignores it (its `callerBar ? … : …` made `false ? … : …`; the padding and the handle keep the option) (fix round 2) | 2 |
| `sheet-stops`, caller bar | an absent option read as `'caller'` | 14 |
| `docs-drawer-bar` | `compact` ignored (words below 600) | 3 |
| `docs-drawer-bar` | Previous draws the head's chevron | 1 |
| `docs-drawer-bar` | Expand and Collapse keyed as two elements | 1 |
| `docs-drawer-policy` | `drawerBarHome` always answers `head` | 2 |
| `docs-drawer-policy` | via and relation always drawn, the size drawn | 7 |
| `docs-drawer-policy` | `drawerLineTwo`'s `asAsked` reduced to `f.via === 'default:origin-head'` (so `qualified`, and `local` or `origin` when they agree, draw their via sentence) (fix round 2) | 4 |
| `docs-drawer-policy` | `drawerLineTwo`'s `source` made `f.source !== null` (a plain committed source drawn) (fix round 2) | 1 |
| `docs-drawer-policy` | both of the two rows above at once (fix round 2; this row read 6 before, a figure its wording did not let anyone reproduce) | 5 |
| `docs-drawer-policy` | `drawerFold` moves the first icons, not the last | 1 |
| `docs-drawer-policy` | `drawerFold` reverses the moved icons | 2 |
| `docs-drawer-bar` | the tail draws a Close with no context | 1 |
| `docs-head-drawer` | `TruthLine` always marks itself line two | 12 |
| `docs-head-drawer` | the desk row drops the bar's lead | 6 |
| `docs-head-drawer` | `TruthLine` ignores `lineTwo` (the whole line in the drawer) | 5 |
| `docs-head-drawer` | the desk Page details draws no truth line in the drawer | 3 |
| `docs-head-drawer` | the phone row's label keeps the served ref in the drawer: `CompactControls`' `refText` made `rowRefText(page, tree)` with no drawer test (re-measured in fix round 2) | 1 |
| `docs-head-drawer` | the same at both sites, `CompactControls`' and `OneBarControls`' (fix round 2) | 2 |

The `docs-head-drawer` rows (30 cases) were measured first on a scratch tree with the head's wiring drafted, then again on
this branch with the wiring in, after wave 91 merged: the same counts. Its eight no-drawer snapshots were written from
main's head with wave 91 in, before the head's edit, and the wired head draws each of them unchanged (condition 4). Fix
round 2 wrote them again, because their leaf forms read no bytes (see below).

The jsdom table of states (`docs-drawer.test.tsx`, "the bar in every state") and the browser group ("the drawer's chrome
on one or two lines") are red first and stay red until the head draws the bar: 20 of 22 jsdom rows and 4 of 4 browser
views measured red on "one Close" before the held part.

Not red first: the policy module and the three icons were written straight after their tests, without a red run in
between. The mutation rows above are their proof instead.

## Fix round 1: the bar's button and the line-height scan

The whole run at 2d6569e2ee went red on one case, `button-line-height`'s "the scan is not vacuously empty". That scan reads
every Button's class from the source, because a text size in a class it cannot read would drop the button's line height
of 1, and the bar's button built its class from a prop, which the scan cannot read. The bar's button now takes a kind
(Previous, or Expand and Collapse) and gives each face's class as a ternary of literal strings, so the scan reads every
arm, and the classes it draws are the same as before.

## Fix round 2 (review 4866)

### Line one stays on screen (F1)

On `main` the sheet's bar sat above the scrolling body, so Expand and Close never scrolled away. With the bar in the head, a
page whose body scrolls (a listing, the index, the plain view, a failure, a leaf the reader does not draw) took them with it.
In the drawer only, the head now sticks to the body's top on the sheet's own ground (`--bg-sheet`), and the screen is a flex
column for such pages, as it already is around a reader (a sticky grid item is held to its own row). An address the reader
refuses has the drawer's own row, which sticks the same way. With Page details open the head may be taller than the body, so
it is then held to the rest stop's body and scrolls itself, its first row sticking inside it. The rest stop's share reaches
the stylesheet as `--docs-drawer-rest-share`, set by `DocsDrawer` from the Sheet's own `SHEET_REST_SHARE` and declared in
`docsDrawer.css` with no value of its own (`initial`), as `--docs-crumbs-n` is, so the css-vars census sees it defined and
no second copy of the number exists. The body is given
no `container-type`, because size containment would trap the full-screen figure (`position: fixed`) inside it. Line two may
scroll away. The Docs page outside the drawer takes none of this.

The browser group "line one stays on screen while the body scrolls" scrolls the body to its end on a 62-entry listing and on
the plain view (Page details shut, then open), at 390 and 1280. It checks that the body did scroll, that Previous, Expand and
Close are each drawn once, that each is inside the body's visible box, and that each is what is painted at its own middle.

### Line two on a phone (F2, and the coordinator's ruling on it)

Below 600 px line two now wraps when its parts do not fit. A part that is a sentence (the chip, the relation, how the ref was
served) wraps between its words, because a failed fetch's chip is 740 px on one line. The commit and copy stay whole. The
served ref gives way to an ellipsis, never below 12ch, and its basis is that floor, growing to its whole name: a wrapping
line breaks by its parts' bases, so a basis of the whole name pushed the plain state onto a second line it did not need.

Measured, the plain state's line two did not fit at 320, 360 or 390. Before the round it held one row only because the ref
shrank to nothing. So, by the coordinator's ruling, below 600 px a FRESH read's chip on line two is its refresh icon alone, a
whole tap, named and titled by the words it shows elsewhere (its age included). It follows copy's icon with no separator,
because the separator is 21.6 px of a 272 px line that was 10.4 px over at 320 (measured). The age in words is in Page details'
whole line. Every other chip keeps its words: a fresh read's age is not a fact the reader promises on its face, while stale,
failed, draft, version and not-the-default are. The decision is `TruthLine`'s, one place.

The reader frame's top below 600 px, measured in Chrome on this tip, each state read fresh but for its own fact, against what
`main` draws at 390 (measured on a scratch tree at the merge base, which `main` equals in every file that draws the drawer):

| State | 320 | 360 | 390 | `main` at 390 | 390 against `main` |
|---|---|---|---|---|---|
| plain committed, read fresh | 144 | 144 | 144 | 156 | 12 shorter |
| a draft | 206 | 188 | 188 | 156 | 32 taller |
| a version page | 313 | 339 | 295 | 263 | 32 taller |
| never fetched | 188 | 188 | 188 | 156 | 32 taller |
| a failed fetch | 201 | 188 | 188 | 156 | 32 taller |
| an asked ref that disagrees with origin | 260 | 242 | 242 | 156 | 86 taller |

*Main's phone top is 156 in every state but the version page, because main's phone head draws no truth line under its row:
the line is inside Page details, shut. Its version page adds the notice under the head, as this branch's does. The version
page is taller at 360 than at 320 because its line two measured 132 px there and 106 at 320; why its parts fall that way
at 360 was not looked into.*

The budgets, by form (`docsHeadBudgets.ts`): `DRAWER_FRAME_TOP_MAX` stays 136 at a desk and 148 on a phone, the plain state's
ceiling, asserted at 320, 360 and 390 with Previous drawn or not. `DRAWER_FRAME_TOP_WORDY_MAX` is 343, the worst state (the
version page at 360, 339) plus the same 4 px margin: a ceiling for the states with more to say, not a target. The group "line
two on a phone in the wordy states" asserts it at 320, 360 and 390 for each of the five, together with these: line two does
not scroll, the body cannot be panned sideways, the branch is at least 40 px wide, every part and control is inside the panel,
copy is a whole tap, and the state's own fact is on line two.

### The other findings

- **F3.** The outside-the-drawer case now waits for the one bar's tools before its one read. Run alone 5 times at 390, then 5
  times at 320, 360 and 390 together: 20 of 20 green.
- **F5.** Below 600 px the head is drawn again for the page Previous steps to, so the button pressed left the document and the
  focus went to the panel. The drawer now remembers that Previous was pressed with the focus on it, for the arrival it stepped
  to, and the Previous drawn for that arrival takes the focus as it mounts. It is a focus restore and nothing more. Pinned by
  `docs-drawer.test.tsx` "pressed with the focus on it and still drawn after the step, it keeps the focus", below 600 px and at
  a desk (the control), which also checks that the phone's Previous is a new element (so the case is not vacuous) and that the
  last step still leaves the focus on the panel.
- **F6, accepted.** With Page details open, Copy commit and the fresh chip are each drawn twice: line two is the summary, and
  Page details is the whole statement. Recorded as D-9287's residual.
- **F7 and F9, the snapshots.** The fixture's file slot was one level too deep (`answer: { show: … }`, behind a cast), so the
  four leaf forms read no bytes and pinned `NaN KiB`; it is now `answer: fileResponse('# A')`, and the cast is gone. The
  snapshots now pass through `stableIds`, which renumbers React's ids (`_r_0_`…) in the order they first appear, so a case
  run alone matches. Method: on a scratch tree at this branch's last tip with `main`'s `DocsHead.tsx` put in (unchanged from
  the merge base to `main`) and this round's test file, the no-drawer group was run with `-u`; then on this branch, with the
  wired head, the same group was run with `-u`, and `cmp` found all eight files byte-identical to the scratch ones. Four
  changed against the last tip (the four leaf forms, which now draw `1 KiB`), and no snapshot holds a React id.
- **F8.** `useDrawerGiveWay` watches the fonts as `useRowStage` does. Why it stays a second probe for now is in D-9288; the
  coordinator files the follow-up that makes one hook of the two.
- **F10, F11.** The documents are corrected (this note's glyphs and "at the top of Page details", spec §5.2's caller arm and
  §7.1's give-way, copy's icon, line one on screen and the budgets by form, and D-9286 to D-9288's residuals). Rows 1, 8 and
  16 of the table above now name their mutants exactly, measured again. The drag case's label for the sheet's title and the
  Tab comment in `DeskPageDetails` are corrected.

### Mutation rows of fix round 2

| Guard | Mutant | Red |
|---|---|---|
| browser, line one on screen | `position: sticky` deleted from the rule for `.docs-drawer > .docs-screen > .docs-head` and `.docs-drawer > .docs-drawer-bar` | 4 of 4 |
| browser, line two wraps | line two's `flex-wrap: wrap` set back to `nowrap` | 8 of 15 (a draft at 360 and 390, never fetched at each width and a failed fetch at 360 and 390 still pass: their sentence parts wrap inside themselves) |
| browser, line two wraps | the sentence parts' `white-space: normal` deleted | 6 of 15 (a failed fetch and an asked ref that disagrees, at each width) |
| browser, the plain state's budget | `TruthLine`'s `freshIcon` made `false` (the fresh chip draws its words below 600 px) | 3 of 5 (320, 360 and 390, at 188; the desk views are the control) |
| `docs-drawer`, Previous keeps the focus | `PreviousButton`'s focus call never runs | 1 of 2 (below 600 px; the desk case is the control) |

The line-two rows were measured on this tip, after the ruling's chip change; the line-one row on the same code before it
(the ruling touched line two only).

### Whole browser file: local result incomplete

The whole drawer browser file was attempted once locally. The shared test slice killed it for memory after 49 cases passed;
three were skipped and four reached the roughly 90-second wait: opening a written root-relative link at its explicit ref and
fragment (390 px), checking the rest and expanded stops and the dimmed session (390 px), opening a document reference at the
session's branch without changing the session address (1280 px), and opening desk Page details to find Comment (1280 px).
None of the four case bodies changed in this round. There is no local whole-file verdict; the hosted full run covers it.

## Follow-up, not in this wave

The Docs page outside the drawer is unchanged. Line two's rule would also save a line's worth of words on the page (the
default branch at origin/HEAD, an exactly-as-asked ref, local and origin agreeing, the size and the read time), but the
brief keeps the page as it is, so that compaction is a follow-up for the coordinator to file if wanted. The library's
reader controls row is out of scope too.
