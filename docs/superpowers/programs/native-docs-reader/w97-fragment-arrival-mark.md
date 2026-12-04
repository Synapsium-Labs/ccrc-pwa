# Wave 97: the place a fragment names is marked on arrival (native Docs reader)

The task note of wave 97 (run 4918, ticket `x6-n2-fu-fragment-arrival-highlight`), on its own dated plan,
`docs/superpowers/plans/2026-12-04-docs-fragment-arrival-mark.md`, which carries the measured table (§1), the element rule
(§2), the frame options (§3), the mutation table (§6) and the two deviations, D-9347 and D-9348. Base: `main` at
`93fbc0ce75`. Every test ran through `ccrc test`, one file at a time, `--maxWorkers=2`; the browser file ran in the box's
Chrome over the production build.

## What a person now sees

| Surface, view | Before (measured at the base) | After (measured at the tip) |
|---|---|---|
| Docs page, reader frame, a direct load or a link at a comment anchor under a heading (`#g-20`) | the frame opened at the anchor's empty span, so the heading sat above the window: 7 px at 1280, 46 px at 390 (F1); nothing marked | the frame opens once, at the heading (D-9348), heading top 62 px at 1280 and 14 px at 390; the library flashes the heading; nothing else moves |
| Docs page, reader frame, at a heading id (`#goal-20`) | scrolled there; nothing marked | the same place, flashed |
| Session drawer, reader frame, a session link at an anchor | as the page: 7 px and 46 px above (F1); nothing marked | as the page: lands on the heading, flashed |
| Docs page and drawer, plain view (no worker), at an id the plain view has (a footnote) | scrolled there; nothing marked | the same scroll; the place is tinted with the accent tint, which fades out and is gone by itself at 1.9 s |
| Plain view, a same-page link | scrolled; nothing marked | scrolled as before; the place it scrolls to is tinted; a second arrival replaces the tint and restarts it |
| Any surface, a fragment that names nothing (CONTROL) | no scroll, nothing said | the same: nothing scrolled, marked or said |

The moment, measured in the frame with 100 ms samples taken from the frame's `ready`: the library's `flash` class stood on
the heading from the first sample to about 1312 ms at 1280 and about 1406 ms at 390, and was gone at the next sample. The
library's span is `FLASH_MS`, 1900 ms, from the flash's start, which comes before the first sample. In the plain view,
`FRAGMENT_MARK_MS` (1900 ms, the same constant) holds the attribute; the tint stands for the first half and fades over the
second, and the browser case reads it gone after the deadline.

## What stays as it was

- No focus is taken (`document.activeElement` stays the body, sampled through the whole flash), no history entry is added
  (`history.length` unchanged) and the address keeps the fragment as written (`#g-20` stays `#g-20` though the frame
  opened at the heading).
- The scroll does not move while the mark shows (one `y` across every sample, page and drawer, both widths).
- The stored reading place is the arrival's own. After a flashed arrival at `#g-20`, the frame stored
  `{"line":"145-145","offset":62.45,"y":5547}` at 1280 and offset 13.86, y 6442 at 390: the heading's place. A load of the
  page with no fragment returns to that heading (the browser case). For comparison, an arrival at a lone anchor, which is
  not flashed, stored line 204, y 7678.
- The bar. The 1.6 s bar hold `goto` brings has no visible effect on either surface, at either width: the frame draws no
  bar of its own there, and scrolling the frame 400 px right after an arrival left the reader's root with no `bar-hidden` change,
  at 600 ms and at 2700 ms, with and without a flash. So the bar is the same before and after.
- Print never draws the mark: the mark is a screen-only rule (the browser's print emulation reads a transparent ground).
- Leaving the leaf takes the mark off at once and clears its deadline (the timer count drops by one).

## Limits, measured and accepted

- **Reduced motion in the frame (D-9347):** the shared library's sheet turns every animation off under reduced motion, and
  its flash is an animation only, so the frame shows no mark (the browser case reads a transparent ground). The arrival still
  lands on the heading. The plain view meets the brief: under reduced motion the tint stands with no fade and goes at the
  deadline. The library follow-up (a flash at the opening hash, a static tint under reduced motion, an anchor's scroll
  margin) is the coordinator's to file.
- **A same-page link inside the frame to an anchor:** the library's own jump flashes the anchor's empty span and leaves its
  heading above the window. Taking the heading would need a second movement (69 px at 1280), which the ruling forbids. It
  joins the follow-up.
- **A lone anchor in the frame** gets no mark. The frame flashes by id alone, and the block after a lone anchor has no id of
  its own, so none is made up.
- **Previous (Back)** restores its place and marks nothing, as ruled.
- **Above the render gate** (documents read in parts): a heading id is flashed in its part. An anchor id opens part 1, as
  before, because parts are placed by heading ids only. The browser case pins both.
- **The plain view** has no heading ids and draws comments as literal text (spec 2026-10-01 §4.11), so its marks appear for
  the ids it has: the footnotes.

## The contrast gate

The mark's rule declares its ink and its ground, so the gate measures `var(--ink-primary) on var(--accent-tint)` for this
rule itself, in every palette, at or above its floor ("measures every docs rule that sets a colour", the Docs chrome
group). The same pair is the gate's existing row `.wi-act .wi-rec` (`var(--ink-primary) on var(--accent-tint)`, the Waiting
on you band group). Measured at the tip: twelve rows, one a palette, from 6.71 (gruvbox dark) to 14.78 (github light), each
over its floor of 4.5. A mutant that paints the mark's ink in its own ground reds the gate, every row at 1.00 (M24).

The fade is a new `@keyframes`, and the gate keeps every one in its registry, `KEYFRAME_TROUGHS` in `pwa/design/audit.mjs`
(outside the brief's bounds: the coordinator allowed the one row, 2026-12-04). The row is `docs.css docs-arrival-mark 1`. Its
figure is the gate's own reading, not a chosen one: `keyframeTroughs()` (the gate's discovery, which takes the lowest opacity
any stop sets) answered `{"file":"docs.css","name":"docs-arrival-mark","min":1}` for the sheet, because the stops fade the
ground and set no opacity, and the gate's failure before the row named that key. Under reduced motion the animation is off
and the tint stands until the mark is taken off. Deleting the row reds the gate (M25).

## The spec

Two dated amendments in `docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`:
- the sentence the brief asked for, in the Fragment grammar row;
- one clause in the bridge's `goto` row, which said the console sends `goto` only on Back and Forward. The arrival's flash is a
  third sender, so the row would otherwise be false.

## Counts

- jsdom: the decision module 21 passed (21); the frame's arrival and the bridge's flash 10 passed (10); the plain view's act
  6 passed (6).
- Chrome: the wave's browser file 19 cases.
- The contrast gate 386 passed (386).
- Mutation rows: 29, every one measured red (the plan's §6).
- The first run on the pull request was red in one place: the browser leg's own guard, which reads every browser file as
  text and wants the served directory to be named `dist = sharedDist()` before `serveDist(dist)`. The new browser file passed
  `sharedDist()` straight in. Fixed in the file. That guard and the four other jsdom files that read the browser folder were
  not in the hand-off's list, and they now pass.

## One thing a reviewer should know

The frame's decision (`frameArrival`) reads the html the library rendered as text, not through an HTML parser. The Docs scans
allow one parser home in `pwa/src`, and a first build that parsed the html into an inert document reds them. The decision
leans on the library's own form: its text escapes `"`, so ` id="` occurs only inside a tag, and a comment anchor is exactly
`<span class="doc-anchor" id="…"></span>` on the line after its heading. Every case runs over the library's real `render`, so
a change of that form in a later library version reds them. The plain view's decision works on the live document, which it
has anyway.
