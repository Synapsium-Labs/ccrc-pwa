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

| Width | Before | Before, with Previous | After the free part | After |
|---|---|---|---|---|
| 1280 | 204 | 256 | 132 | measured when the held part is in |
| 900 | 204 | 256 | 132 | measured when the held part is in |
| 390 | 156 | 208 | 92 (line one only) | measured when the held part is in |
| 320 | not measured | not measured | not measured | measured when the held part is in |

*"After the free part" is the tree before the head draws the bar: the sheet's bar is gone and the drawer's own row is not
drawn while the head is there, so this column has no Close in the head yet and is not a shippable state. The budget is
`DRAWER_FRAME_TOP_MAX`, 136: the handle (44), line one (44), the 4 px gap, line two (28) and the screen's gap (12) are
132, plus a 4 px margin.*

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

The jsdom table of states (`docs-drawer.test.tsx`, "the bar in every state") and the browser group ("the drawer's chrome
on one or two lines") are red first and stay red until the head draws the bar: 20 of 22 jsdom rows and 4 of 4 browser
views measured red on "one Close" before the held part.

Not red first: the policy module and the three icons were written straight after their tests, without a red run in
between. The mutation rows above are their proof instead.

## Follow-up, not in this wave

The Docs page outside the drawer is unchanged. Line two's rule would also save a line's worth of words on the page (the
default branch at origin/HEAD, an exactly-as-asked ref, local and origin agreeing, the size and the read time), but the
brief keeps the page as it is, so that compaction is a follow-up for the coordinator to file if wanted. The library's
reader controls row is out of scope too.
