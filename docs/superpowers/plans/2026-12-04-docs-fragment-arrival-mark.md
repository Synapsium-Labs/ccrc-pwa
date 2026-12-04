# The place a Docs fragment names is marked on arrival: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a Docs page is reached at a fragment that names something in the document, the reader sees which place
was meant: that heading (or the block a comment anchor belongs to) is marked for a moment, on the Docs page and in the
session drawer, in the plain view and in the reader frame. Native Docs reader wave 97 (run 4918), ticket
`x6-n2-fu-fragment-arrival-highlight`. The neighbouring polish programme's goal links (`…/spec.md#<key>`, a comment
anchor `<!-- id:<key> -->` on its own line under each goal's heading) build on it.

**Status:** BUILT (2026-12-04). The coordinator ruled §3 option A and the rest of the questions on 2026-12-04 (GO). What a
person sees before and after, the measured moment, the stored reading place and the limits are in the task note,
`docs/superpowers/programs/native-docs-reader/w97-fragment-arrival-mark.md`.

**Rulings (2026-12-04):** option A, as one movement: the heading's id is the opening hash, and the flash at `ready` moves
nothing (D-9348). Reduced motion in the frame is a known limit (D-9347). A lone anchor marks the block after it, or its list
item or quote; none in the frame. A same-page link in the frame to an anchor is a limit. Previous marks nothing. The 1.6 s
bar hold is accepted. One case for parts above the render gate. 1900 ms is one constant. The accent tint needs the contrast
gate's row.

**Tech stack:** React 19, TypeScript, vitest (jsdom), the browser leg (playwright-core over the production build),
`@synapsium-labs/pinax-lib` 1.2.0 (the reader frame; not changed here).

## 1. Measured (STEP 0), main at 93fbc0ce75, the box's Chrome, 2026-12-04

The probe is the first state of `pwa/browser/docs-fragment-mark.browser.test.ts` (12 cases, all ran). Document: thirty
goals, each `## Goal n` with `<!-- id:g-n -->` on the next line. Arrival at goal 20. `h`/`a` are the heading's and the
anchor's top in the frame's window, in px; `y` the frame's scroll.

| Surface, view, arrival | Width | `#goal-20` (heading id) | `#g-20` (comment anchor) | Marked at arrival |
|---|---|---|---|---|
| Page, frame, direct load | 1280 | scrolls: h 62 | scrolls, but the **anchor** is at the top: a 62, **h −7** | nothing |
| Page, frame, direct load | 390 | scrolls: h 14 | a 14, **h −46** | nothing |
| Drawer, frame, a session link | 1280 | scrolls: h 62 | a 62, **h −7** | nothing |
| Drawer, frame, a session link | 390 | scrolls: h 14 | a 14, **h −46** | nothing |
| Page, frame, same-page link in the frame | both | scrolls | scrolls | **the library flashes the target** (`.flash`, 1.8 s, `FLASH_MS` 1900) and focuses it; at an anchor it flashes the empty `span.doc-anchor` |
| Page, frame, Previous (Back) to the link's place | both | restores the position (y as before) | same | nothing |
| Plain view | both | names nothing: plain headings carry no ids (spec 2026-10-01 §4.11; measured again by `docs-drawer.browser.test.ts`) | names nothing: the comment is drawn as literal text (measured) | — |

Findings:
- **F1, a defect in today's frame path:** arriving at a comment anchor scrolls the anchor's empty span to the top, so the
  heading it belongs to sits above the window, under the bar on a phone. The goal link's whole point is that heading.
- **F2:** the library draws a mark only for a jump made inside the frame (`goTo`, `goToHash`), never at its opening
  hash (`enhance/position.js` reveals and reaches, no flash).
- **F3:** under reduced motion the library's sheet sets `animation: none !important` on everything in the frame, and its
  flash is an animation only: it shows nothing at all.
- **F4:** in the library's rendered html (which the host holds as `result.html`) the anchor is the heading's next element
  sibling; in the frame's live DOM the library inserts its heading controls (a button) between them.
- **F5:** the host can already ask the frame for a jump that flashes: the mount's `goto(id)` (`reader/bridge.ts`, live for
  the Docs reader, which passes `onPlace`) runs the library's `goToHash`: reveal, a pinned jump to the target's top, the
  flash, no focus, no `onHash`, so no history entry; it also holds the phone bar shown for 1.6 s.

## 2. The element that takes the mark (brief question 3)

The decision is one pure function, `fragmentMarkTarget`, over a document root and the fragment, using `DocLink`'s
`fragmentTarget` id rule (ids compared as strings, the fragment as written or decoded once; never a selector):
- the named element is an anchor (`span.doc-anchor`, empty) whose previous element sibling is `h1`…`h6`: **that heading**
  (the coordinator's ruling; F4 holds it in the rendered html);
- an anchor with no heading directly before it: **its own block**. Measured: the library emits a line-start anchor as a
  top-level empty span between blocks, so "its own block" is the empty span, which shows nothing. **Push-back, for a
  ruling:** mark the block that directly follows it instead (the anchor introduces what comes next), and the anchor's
  parent when it sits inside a list item or a quote. No line-start anchor exists in any spec on main today (measured), so
  the goal links are the first users;
- any other element with the id: that element (a heading slug, a footnote);
- nothing named: `null`, and nothing is marked, scrolled or said.

## 3. The reader frame: what the host can and cannot do (brief question 2); RULING ASKED

Without a library change the host can mark a heading in the frame: at the frame's first `ready` that spends a handed
fragment (and at a same-page reopening's `ready`), call `mount.goto(id)` with `fragmentMarkTarget`'s answer over
`result.html`. What each case then does:

| Case | Host only (`goto` at ready) | Cost |
|---|---|---|
| Heading id | flashed 1.8 s, the library's own tint; the jump lands where the frame already is (no movement, measured to be checked) | the phone bar shows 1.6 s |
| Comment anchor, `goto(anchor id)` | flashes a 0-width span: no visible mark; F1 stays | none, and useless |
| Comment anchor, `goto(heading id)` | the heading is flashed **and brought into view**: fixes F1 | **a scroll change** (desk 69 px, phone 60 px further up) |
| Reduced motion | **no mark** (F3) | only the library can fix it |
| Previous (Back) | no mark: a mark would need `goto` without `from`, which moves off the restored position | — |

Options for the coordinator:
- **A. Host only, with the anchor → heading jump.** Every case above that the host can reach; F1 fixed as a side effect,
  which is a change to scroll and needs your ruling. Gap: no mark under reduced motion in the frame.
- **B. Host only, no scroll change.** Heading ids marked; comment anchors (the goal links' case) not marked in the frame,
  and F1 stays. Not recommended: it misses the case the wave exists for.
- **C. A library change** (the operator signs the release; not this wave): draw the flash at the opening hash, take the
  heading for an anchor, a static tint under reduced motion, an anchor's `scroll-margin` that keeps its heading in view.
  Costs a library release, a pin bump in `pwa/package.json` and its conformance rows; until then A or B.

Recommendation: **A now**, and C filed as a follow-up for the reduced-motion gap.

## 4. The plain view (built either way)

- **Decide:** `pwa/src/docs/fragmentMark.ts` (L1, pure, new): `fragmentMarkTarget(root, fragment)`,
  `frameMarkId(html, fragment)` (the same rule over the rendered html, through `DOMParser` into an inert document, for
  §3), and `FRAGMENT_MARK_MS = 1900` (the library's `FLASH_MS`, so both views hold the mark alike).
- **Act:** `DocsLeaf.tsx`'s one owner, `useArrivalMark(root)`: puts the fixed attribute `data-arrival-mark` on the element
  `fragmentMarkTarget` names, removes it after `FRAGMENT_MARK_MS` (a deadline held by the effect, cleared on unmount, on
  a new arrival and on a new body), and is called by `useFragmentScroll` after its `scrollIntoView` and by `DocLink`'s
  same-page fragment click (through the leaf's context, beside `onFragment`). Scroll and focus calls stay exactly as they
  are; the mark adds no history entry and no focus.
- **Style:** `docs.css`: `[data-arrival-mark]` inside `.doc-body` takes `background-color: var(--accent-tint)` (primary
  ink on it is already in the contrast gate in every theme) and fades with an animation over the mark's span; under
  `prefers-reduced-motion: reduce` no animation (shown, then gone); `@media print` draws none. Background only: no layout
  shift. No role, no live region, no text: nothing is announced.
- In practice the plain view's mark appears for the ids it has (footnotes, and any id the pipeline emits); headings and
  comment anchors have none there (§1).

## 5. Tasks (after the rulings)

- [x] T1 `fragmentMark.ts` red first: jsdom cases for each arm of §2 (heading after anchor, anchor alone per the ruling,
  plain id, decoded id, unknown id CONTROL, empty fragment), and `frameMarkId` over the library's real `render` html.
- [x] T2 plain view act: `useArrivalMark` + `useFragmentScroll` + `DocLink`, jsdom red first with fake timers: shown on
  direct load, cross-doc link, same-page click; gone at 1900 ms; a second arrival replaces; unmount clears; the unknown
  fragment CONTROL marks nothing; focus and scroll calls unchanged.
- [x] T3 frame act (per ruling A or B): `ReaderFrame.tsx` `onReady` calls `mount.goto` once per spent fragment;
  `reader-frame.test.tsx`-style jsdom cases over the fake mount. Built as ruling A asked: `frameArrival(html, fragment)` (the
  plan's `frameMarkId`) answers the opening hash and the id to flash; the mount is handed the opening hash, and the flash is
  asked through a new optional `ReaderMount.flash(id)`, which the bridge holds until `ready` and drops for an id outside the
  library's fragment grammar. The same-page reopening asks it after `openAt`. Cases in `pwa/test/docs-fragment-mark-frame.test.tsx`.
  `frameArrival` reads the rendered html as text, never through an HTML parser: the Docs scans allow one parser home in
  `pwa/src` (clause C1, M5.16), and a first build that parsed the html into an inert document was red there. It reads the
  library's own serialisation: the text escapes `"`, so ` id="` occurs only inside a tag, and an anchor is exactly
  `<span class="doc-anchor" id="…"></span>`, one line after its heading's closing tag. The pure cases run over the library's
  real `render`, so a change of that form reds them.
- [x] T4 `docs.css` and its print rule. Built as a screen-only rule (`@media screen`), so print never draws it and no print
  override is needed: an override's transparent ground merged into the mark's colour rule in the contrast gate, which refused
  it as a translucent ground with no entry.
- [x] T5 the browser file turns from the probe into assertions: page and drawer × plain and frame × desk and phone,
  reduced motion, print, the CONTROL, Back.
- [x] T6 the spec sentence (2026-10-12 rich-docs spec, its Fragment grammar row: the place a fragment names is marked on
  arrival, dated), the task note `docs/superpowers/programs/native-docs-reader/w97-fragment-arrival-mark.md`.

## 6. Mutation table

Each mutant was one edit to the committed source, run against the file named, then the source restored from git
(`git checkout`); every row was measured, none carried. M1 to M6 and M10 were measured at 18 cases in P; M7 to M9 and M26 to
M29 at 21, against the frame decision as it now reads the html (T3). Files: P `pwa/test/docs-fragment-mark.test.ts` (21 cases),
L `pwa/test/docs-fragment-mark-leaf.test.tsx` (6), F `pwa/test/docs-fragment-mark-frame.test.tsx` (10), the reduced-motion
pin `pwa/test/motion-reduced.test.ts` (7), the contrast gate `pwa/test/contrast.test.ts` (386), and B, the wave's browser
file, filtered to the one case.

| # | Guard | Mutant | Run | Measured |
|---|---|---|---|---|
| M1 | an anchor is an EMPTY `span.doc-anchor` | a span holding text counts as an anchor | P | red: 1 failed, 17 passed |
| M2 | an anchor after a heading marks the heading | the heading arm deleted | P | red: 3 failed, 15 passed |
| M3 | an anchor in a list item or quote marks it | the holder arm deleted | P | red: 1 failed, 17 passed |
| M4 | a run of anchors marks the block after the run | the skip over further anchors deleted | P | red: 1 failed, 17 passed |
| M5 | the footnotes at the end are not the block after | the footnote-end check deleted | P | red: 1 failed, 17 passed |
| M6 | a percent-encoded fragment finds its decoded id | the decoded comparison deleted | P | red: 1 failed, 17 passed |
| M7 | the frame opens at an anchor's heading (D-9348) | the opening stays the anchor | P | red: 3 failed, 17 passed |
| M8 | an element named by its own id is flashed | no flash for it | P | red: 2 failed, 18 passed |
| M9 | a lone anchor flashes nothing in the frame | the anchor's own id flashed | P | red: 1 failed, 19 passed |
| M10 | the span is the library's `FLASH_MS` | 3800 | P | red: 1 failed, 17 passed |
| M11 | leaving the leaf clears the mark and its deadline | the unmount cleanup deleted | L | red: 1 failed, 5 passed |
| M12 | a second arrival replaces the first | the clear before a new mark deleted | L | red: 1 failed, 5 passed |
| M13 | the mark goes at `FRAGMENT_MARK_MS` | the deadline doubled | L | red: 2 failed, 4 passed |
| M14 | an arrival at nothing leaves a standing mark | it clears first | L | red: 1 failed, 5 passed |
| M15 | a direct load or a link from another page marks | the mark call after the scroll deleted | L | red: 3 failed, 3 passed |
| M16 | a same-page link marks | `scrollToFragment`'s mark call deleted | L | red: 2 failed, 4 passed |
| M17 | the frame flashes the place it opened at | the flash after the mount deleted | F | red: 2 failed, 8 passed |
| M18 | the opening hash is `frameArrival`'s | the decoded fragment as before | F | red: 2 failed, 8 passed |
| M19 | the reopening's flash comes after `openAt` (which drops a held command) | flash first | F | red: 1 failed, 9 passed |
| M20 | the bridge drops an id outside the fragment grammar | the grammar check deleted | F | red: 1 failed, 9 passed |
| M21 | the reopening flashes | the reopening's flash deleted | F | red: 1 failed, 9 passed |
| M22 | under reduced motion the mark does not fade | the reduced-motion rule deleted | reduced-motion pin | red: 1 failed, 6 passed |
| M23 | print never draws the mark | the mark rule's block for all media, not screen only | B | red: 1 failed, 18 skipped (print read the tint, `rgb(223, 242, 229)`) |
| M24 | the contrast gate measures the mark's own pair | the ink painted in the ground's own colour | gate | red: 5 failed, 381 passed (every palette's row at 1.00) |
| M26 | a heading and its anchor are one line apart in the library's html | the whitespace between them not skipped | P | red: 3 failed, 17 passed |
| M27 | a heading with an empty slug (`## ???` is `id=""`) is not taken | its empty id opened and flashed | P | red: 1 failed, 20 passed |
| M28 | the frame finds a percent-encoded id by its decoded form | the decoded comparison deleted | P | red: 1 failed, 20 passed |
| M29 | an empty fragment names nothing, not an empty id | the empty-fragment return deleted | P | red: 1 failed, 20 passed |
| M25 | the fade is a row in the gate's keyframe registry (`KEYFRAME_TROUGHS`, `pwa/design/audit.mjs`) | the row deleted | gate | red: 5 failed, 381 passed |

M23 to M25 were measured on the tip with the registry row, where the gate is green (386 passed). Before the row, the gate was
red on the unregistered keyframe, and on a print override's transparent ground until the rule became screen-only (T4).

## Deviations found

- **D-9347** (reduced motion in the reader frame shows no mark; the coordinator's ruling 2 of 2026-12-04). The brief held that,
  with reduced motion asked for, the mark shows and goes with no fade. In the reader frame nothing shows: the shared library's
  sheet sets `animation: none !important` on everything in the frame under `prefers-reduced-motion: reduce`, and its flash is an
  animation only (F3), and the host cannot style inside the sandboxed frame. Accepted as a known limit of this wave; the plain view
  meets the brief in full. The library follow-up (the coordinator files it, plan §3 option C): a flash at the opening hash, the
  heading for an anchor, a static tint under reduced motion, an anchor's scroll margin.
- **D-9348** (an arrival at a comment anchor under a heading lands on the heading; the coordinator's ruling 1, option A, of
  2026-12-04). The brief held scroll exactly as today. Today the frame opens at the anchor's empty span, so the heading it belongs to
  sits above the window (F1: 7 px above on a desk, 46 px on a phone, page and drawer alike). Now `frameArrival` decides over the
  rendered html before the mount and hands the frame the heading's id as its opening hash, so the frame lands once, on the heading,
  never on the anchor first; the address keeps the fragment as written, no history entry, no focus move. Ruled a fix of F1.
