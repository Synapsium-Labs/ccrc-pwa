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
line two leaves out is at the top of Page details.

## Heights

The reader frame's top, measured in Chrome from the drawer panel's top, on the plain reader view of a short document.

| Width | Before | Before, with Previous | After | After, with Previous | Budget |
|---|---|---|---|---|---|
| 1280 | 204 | 256 | 132 | 132 | 136 |
| 900 | 204 | 256 | 132 | 132 | 136 |
| 390 | 156 | 208 | 144 | 144 | 148 |
| 360 | not measured | not measured | 144 | 144 | 148 |
| 320 | not measured | not measured | 144 | 144 | 148 |

*"After" was measured in Chrome on this branch, with wave 91 merged from `main` and the head wired, and the title widths
below in the same run; a scratch tree of this branch measured the same figures before, on each of wave 91's tips. The budgets are `DRAWER_FRAME_TOP_MAX`, by form. At a desk the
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
shape. Expand draws `maximize-2`, Collapse `minimize-2`. All three glyphs are vendored from lucide by the icon generator
(`ui/design/make-icons.mjs`) and join the icon census and the icon story's set.

## Mutation rows

Each new guard was measured red under the mutant and green after reverting it.

| Guard | Mutant | Red |
|---|---|---|
| `sheet-stops`, caller bar | the option ignored (the bar always drawn) | 3 |
| `sheet-stops`, caller bar | an absent option read as `'caller'` | 14 |
| `docs-drawer-bar` | `compact` ignored (words below 600) | 3 |
| `docs-drawer-bar` | Previous draws the head's chevron | 1 |
| `docs-drawer-bar` | Expand and Collapse keyed as two elements | 1 |
| `docs-drawer-policy` | `drawerBarHome` always answers `head` | 2 |
| `docs-drawer-policy` | via and relation always drawn, the size drawn | 7 |
| `docs-drawer-policy` | via kept only for the defaults, the committed source drawn | 6 |
| `docs-drawer-policy` | `drawerFold` moves the first icons, not the last | 1 |
| `docs-drawer-policy` | `drawerFold` reverses the moved icons | 2 |
| `docs-drawer-bar` | the tail draws a Close with no context | 1 |
| `docs-head-drawer` | `TruthLine` always marks itself line two | 12 |
| `docs-head-drawer` | the desk row drops the bar's lead | 6 |
| `docs-head-drawer` | `TruthLine` ignores `lineTwo` (the whole line in the drawer) | 5 |
| `docs-head-drawer` | the desk Page details draws no truth line in the drawer | 3 |
| `docs-head-drawer` | the phone label keeps the served ref in the drawer | 1 |

The `docs-head-drawer` rows (30 cases) were measured first on a scratch tree with the head's wiring drafted, then again on
this branch with the wiring in, after wave 91 merged: the same counts. Its eight no-drawer snapshots were written from
main's head with wave 91 in, before the head's edit, and the wired head draws each of them unchanged (condition 4).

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

## Follow-up, not in this wave

The Docs page outside the drawer is unchanged. Line two's rule would also save a line's worth of words on the page (the
default branch at origin/HEAD, an exactly-as-asked ref, local and origin agreeing, the size and the read time), but the
brief keeps the page as it is, so that compaction is a follow-up for the coordinator to file if wanted. The library's
reader controls row is out of scope too.
