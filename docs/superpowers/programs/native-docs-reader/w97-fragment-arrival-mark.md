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
| Session drawer, its Previous (back to an entry with a fragment) | the entry's fragment is handed again and scrolled to; nothing marked | the same scroll, and the place is marked as any arrival (ruled in fix round 1, review 4954 F2; pinned in jsdom on the screen's arrival path, not measured in the browser) |
| Reader frame, a same-page reopening while reader mode's swap into the default layout loads | (no mark before the wave) | the frame the swap opens lands on the heading and flashes it at its own ready; the frame about to go is sent nothing (fix round 1, F1). If that swap is dropped or its texts fail to load, the frame opened in the live layout lands there and is flashed once at its ready (review 5001 A1) |
| Reader frame, a frame replaced before its ready (a layout chosen while the first frame loads) | the new frame opened with no hash, so the stored place won | the new frame opens at the arrival the old frame was given (the heading for an anchor under one) and flashes it at its own ready; the old frame is sent nothing (fix round 1, F13; a row since review 5001) |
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
- The bar, at 1280 and 390 px. The 1.6 s bar hold `goto` brings has no visible effect on either surface at these widths: the
  frame draws no bar of its own there, and scrolling the frame 400 px right after an arrival left the reader's root with no
  `bar-hidden` change, at 600 ms and at 2700 ms, with and without a flash. Between 600 and 700 px it shows: see the limits.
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
- **A lone anchor** gets no mark, in the frame or the plain view. The frame flashes by id alone, and the block after a lone
  anchor has no id of its own, so none is made up; the plain view draws comments as text, so it has no anchor at all. Marking
  the block after a lone anchor waits for the library follow-up (fix round 1, F5, which dropped the plain view's anchor arms no
  surface reached).
- **The page's Back** restores its place and marks nothing, as ruled. The drawer's Previous is not a Back inside the frame: it
  re-arrives at the entry's fragment, and is marked as any arrival (accepted in fix round 1, F2).
- **A Back inside a frame's load window (review 5001 A3, ruled: keep the order):** a Back asked after a frame opened at an arrival
  but before that frame's ready is held for the ready, and the flash goes first, so the place being left can flash once before
  Back moves away. Rare, and not measured in a browser (the review could not catch a Back inside the load window); carried on the
  follow-up ticket. Pinned in jsdom on the real bridge as the flash, then the Back.
- **A frame replaced after its ready, while its replacement loads (review 5001 A2):** the bridge sends nothing to a frame replaced
  before its ready, but a frame still showing at its ready is flashed even when its replacement is already asked for. Measured
  by the review on the real bridge with a fake library, for a layout chosen while the first frame loads into a layout whose texts
  are not yet in, which load after the first frame's ready: `mount f0 hash=goal-one, ready f0, f0.goto(goal-one), f0.destroy,
  mount f1 hash=null, ready f1`. The visible frame flashes the place, then the replacement opens with no hash, so the stored place
  wins, which after a flashed arrival is that heading. With a riding reopening the same window gives two arrivals in quick
  succession, each flashed on the frame showing at the time. Not measured in a browser.
- **The bar hold between 600 and 700 px, on the page's frame (fix round 1, F8):** there the page frame draws its own bar (the
  compact query starts below 600 px) and the library's phone rule (`max-width: 700px`) hides it on scroll, so the 1.6 s hold of
  a flashed arrival shows. Measured by the review at 650 px over the tip's build: after a flashed arrival at `#goal-20`, a 400 px
  scroll left `barHidden` false while the hold stood, and true only on a scroll 1.5 s later; CONTROL `#no-such-place`, no flash,
  hidden within 101 ms. The cause is the library's `holdBar` on its `goto`; carried by the library follow-up.
- **The 1.9 s figure has one copy the console cannot tie (fix round 1, F14):** `FRAGMENT_MARK_MS` is pinned at 1900, and one
  case ties `docs.css`'s animation span to it; the library's own `FLASH_MS` is not exported from its entries, so the literal
  1900 is the copy of it, carried by the library follow-up.
- **Above the render gate** (documents read in parts): a heading id is flashed in its part. An anchor id opens part 1, as
  before, because parts are placed by heading ids only. The browser case pins both.
- **The plain view** has no heading ids and draws comments as literal text (spec 2026-10-01 §4.11), so its marks appear for
  the ids it has: the footnotes.

## The contrast gate

The mark's rule declares its ink and its ground, so the gate measures `var(--ink-primary) on var(--accent-tint)` for this
rule itself, in every palette, at or above its floor ("measures every docs rule that sets a colour", the Docs chrome
group). The same pair is the gate's existing row `.wi-act .wi-rec` (`var(--ink-primary) on var(--accent-tint)`, the Waiting
on you band group). Measured at the tip: twelve rows, one a palette, from 6.71 (gruvbox dark) to 14.78 (github light), each
over its floor of 4.5. A mutant that paints the mark's ink in its own ground reds the gate, every row at 1.00 (M30).

The fade is a new `@keyframes`, and the gate keeps every one in its registry, `KEYFRAME_TROUGHS` in `pwa/design/audit.mjs`
(outside the brief's bounds: the coordinator allowed the one row, 2026-12-04). The row is `docs.css docs-arrival-mark 1`. Its
figure is the gate's own reading, not a chosen one: `keyframeTroughs()` (the gate's discovery, which takes the lowest opacity
any stop sets) answered `{"file":"docs.css","name":"docs-arrival-mark","min":1}` for the sheet, because the stops fade the
ground and set no opacity, and the gate's failure before the row named that key. Under reduced motion the animation is off
and the tint stands until the mark is taken off. Deleting the row reds the gate (M31).

## The spec

Two dated amendments in `docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md`, both rewritten
in fix round 1 to say what the code does:
- the sentence the brief asked for, in the Fragment grammar row: what each surface marks today, and that marking the block after
  a lone anchor waits for the library follow-up (F5);
- one clause in the bridge's `goto` row, which said the console sends `goto` only on Back and Forward. The arrival's flash is a
  third sender: once, at the ready of the frame opened at an arrival that marks (a direct load, a link from another page, the
  drawer's Previous, a same-page reopening), never for a lone anchor, and never to a frame replaced before its ready; a frame
  still showing at its ready is flashed even when its replacement is already asked for (F10; review 5001 A2).

## Counts

Fix round 1, on the fix's code, each file alone through the test slice:
- jsdom: the decision module 17 passed (17); the frame's arrival on the real bridge 10 passed (10); the plain view's act, the
  drawer's Previous included, 8 passed (8). Beside them: the bridge 105, reader mode's mount 71, the reader frame 97, the Docs
  scans 199, the md parts 47, the reduced-motion pin 7 and the contrast gate 386, all passed. The compile check is green.
- Chrome: the wave's browser file 19 passed (19), over a fresh build.
- Mutation rows: 32, every one measured red on the fix's code (the plan's §6).

Fix round 2 (review 5001), each file alone through the test slice: the frame's arrival on the real bridge 12 passed (12), with
two new cases (the grammar's hand-off, G1; the swap that does not mount, A1); Chrome, the wave's browser file 19 passed (19), with
the frame helper that locates a replaced frame again, over a fresh build. Rows M20 to M28 were measured again on the 12-case file,
and M33 to M35 are new: 35 rows, every one red.

The first build's counts were 21, 10 and 6 jsdom cases, 19 in Chrome and 29 mutation rows.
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

Since fix round 1 the bridge asks that decision, not the frame body: it holds the rendered document and is the one file that
imports the library, so it can hand the decision the library's own fragment grammar (F7). Every frame the bridge opens is
opened at an arrival, and the arrival's flash is sent at that frame's own `ready`, so it never reaches a frame replaced before its
`ready` (F1) and is not dropped by a remount or a held command before `ready` (F13). One mechanism: the separate flash door is
gone. A frame still showing at its `ready` is flashed even when its replacement is already asked for (review 5001 A2, in the
limits).
