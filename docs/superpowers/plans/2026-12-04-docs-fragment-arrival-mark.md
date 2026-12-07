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

**Fix round 1 (review 4954, rulings of 2026-12-04):** the flash travels with the opening it belongs to, one mechanism (F1,
F13); a mark on the drawer's Previous is accepted, so "Previous marks nothing" holds for the page's Back only (F2); the plain
view's anchor arms, which no surface reaches, are dropped, and a lone anchor marking the block after it waits for the library
follow-up (F5). Where each finding is answered is §7.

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
| Drawer, Previous (its arrival count rises) | both | re-arrives: the entry's fragment is handed to the visit again (`DocsScreen.tsx`'s `honourIncoming`, read from the code; not probed in the browser) and scrolled to, as any arrival | same | nothing; after the wave it is marked as any arrival (ruled in fix round 1, F2; pinned in jsdom on the screen's arrival path) |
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

*As first planned (the build differs; see "As built" below):* the decision is one pure function, `fragmentMarkTarget`,
over a document root and the fragment, using `DocLink`'s `fragmentTarget` id rule (ids compared as strings, the fragment
as written or decoded once; never a selector):
- the named element is an anchor (`span.doc-anchor`, empty) whose previous element sibling is `h1`…`h6`: **that heading**
  (the coordinator's ruling; F4 holds it in the rendered html);
- an anchor with no heading directly before it: **its own block**. Measured: the library emits a line-start anchor as a
  top-level empty span between blocks, so "its own block" is the empty span, which shows nothing. **Push-back, for a
  ruling:** mark the block that directly follows it instead (the anchor introduces what comes next), and the anchor's
  parent when it sits inside a list item or a quote. No line-start anchor exists in any spec on main today (measured), so
  the goal links are the first users;
- any other element with the id: that element (a heading slug, a footnote);
- nothing named: `null`, and nothing is marked, scrolled or said.

**As built after fix round 1 (F5):** the plain view draws comments as literal text and its headings carry no ids (§1), so no
surface reaches the anchor arms above. They are dropped, with their cases and mutation rows. What the plain view marks is the
element that carries the id itself (`fragmentTarget`, now the one id rule in `fragmentMark.ts`, which also decodes through the one
decoder, `decodedOnce`). In the frame an anchor under a heading opens at the heading (D-9348). A lone anchor marking the block
after it waits for the library follow-up, which can draw it in the frame.

## 3. The reader frame: what the host can and cannot do (brief question 2); RULING ASKED

*As first planned (the ruling chose option A, built as T3 says):* without a library change the host can mark a heading
in the frame: at the frame's first `ready` that spends a handed fragment (and at a same-page reopening's `ready`), call
`mount.goto(id)` with `fragmentMarkTarget`'s answer over `result.html`. What each case then does:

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

## 4. The plain view, as built

- **Decide:** `pwa/src/docs/fragmentMark.ts` (L1, pure, new): `fragmentTarget(root, fragment)` (the one id rule, moved here
  from `DocLink.tsx`, through the one decoder `decodedOnce`), `frameArrival(html, id, inGrammar)` (the frame's arrival, §3 and
  T3: it reads the library's html as TEXT, never through an HTML parser, since the Docs scans allow one parser home in
  `pwa/src`), and `FRAGMENT_MARK_MS = 1900` (the library's `FLASH_MS`, so both views hold the mark alike; `docs.css`'s span is
  tied to it by one case).
- **Act:** `DocsLeaf.tsx`'s one owner, `useArrivalMark()`: puts the fixed attribute `data-arrival-mark` on the element
  `fragmentTarget` names and removes it after `FRAGMENT_MARK_MS`. It is called by `useFragmentScroll` after its
  `scrollIntoView` and by `DocLink`'s same-page fragment click (through the leaf's `ArrivalMarkContext`). Scroll and focus calls
  stay exactly as they are; the mark adds no history entry and no focus. Three departures from the design above (fix round 1,
  F11):
  - the deadline's handle is held on a ref, armed by the arrival's callback, and cleared with the mark by the next arrival and
    when the leaf unmounts; the effect only runs that cleanup. A new body under the same leaf does not clear a standing mark: it
    goes at its own deadline;
  - "an arrival at nothing leaves a standing mark" is decided in the component (`useArrivalMark` returns before it clears),
    not in the pure module, where the element rule simply answers `null`;
  - a second arrival at the element already marked reads the layout once (`offsetWidth`) between taking the mark off and
    putting it back, so its fade starts again; a mutation row pins it (M33).
- **Style:** `docs.css`: `[data-arrival-mark]` inside `.doc-body`, in a `@media screen` block, takes
  `background-color: var(--accent-tint)` and declares its ink, `var(--ink-primary)`, so the contrast gate measures the pair in
  every palette; it fades with the keyframes `docs-arrival-mark` over 1.9 s (a row in the gate's keyframe registry). Under
  `prefers-reduced-motion: reduce` no animation: the tint stands until the mark is taken off. Print never draws it, because the
  rule is screen-only; there is no `@media print` rule (an override's transparent ground merged into the colour rule in the
  contrast gate, which refused it). Background only: no layout shift. No role, no live region, no text: nothing is announced.
- In practice the plain view's mark appears for the ids it has (footnotes, and any id the pipeline emits); headings and
  comment anchors have none there (§1).

## 5. Tasks (after the rulings)

- [x] T1 `fragmentMark.ts` red first: jsdom cases for each arm of §2 (heading after anchor, anchor alone per the ruling,
  plain id, decoded id, unknown id CONTROL, empty fragment), and `frameMarkId` over the library's real `render` html. As built
  after fix round 1 (F5, F7, F12; review 5001 A5): `fragmentMark.ts` holds `fragmentTarget` (the element carrying the id itself,
  matched as written or decoded once), `decodedOnce` (the one decoder) and `frameArrival(html, id, inGrammar)` (the frame's
  opening and flash); there is no `frameMarkId`, and the anchor arms and their cases are gone (§2's as-built paragraph).
- [x] T2 plain view act: `useArrivalMark` + `useFragmentScroll` + `DocLink`, jsdom red first with fake timers: shown on
  direct load, cross-doc link, same-page click; gone at 1900 ms; a second arrival replaces; unmount clears; the unknown
  fragment CONTROL marks nothing; focus and scroll calls unchanged.
- [x] T3 frame act (per ruling A or B): `ReaderFrame.tsx` `onReady` calls `mount.goto` once per spent fragment;
  `reader-frame.test.tsx`-style jsdom cases over the fake mount. Built as ruling A asked, and rebuilt in fix round 1 (F1, F13,
  F7): `ReaderFrame` hands the bridge the fragment decoded once, as before the wave, both as the first mount's `initialHash` and
  through `openAt`. The bridge reads every opening as an ARRIVAL, `frameArrival(html, id, inGrammar)` over the document it holds,
  with the library's own grammar (`isFragmentId`; only the bridge imports the library): the frame opens at the answer's hash and
  is flashed, by the library's `goto(id)` with no `from`, at THAT frame's `ready`, before any held command. The arrival is carried
  by the opening, never sent by itself: an anchor riding reader mode's swap carries it to the frame the swap opens (the old frame
  is sent nothing), and a frame replaced before its `ready` hands its arrival to the frame that replaces it (`unreached`). The
  first build's separate `ReaderMount.flash(id)` is gone. A heading id outside the grammar is not taken: the anchor opens, as
  before, and nothing flashes (F7). Cases in `pwa/test/docs-fragment-mark-frame.test.tsx`, on the real bridge.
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
- [x] T6 the spec (2026-10-12 rich-docs spec), two dated amendments: its Fragment grammar row (the place a fragment names is
  marked on arrival, as each surface does it today), and the bridge's `goto` row (the console sends `goto` on Back and Forward,
  and once more at the `ready` of a frame opened at an arrival that flashes: a heading, or an element carrying the id itself, at a
  direct load, a link from another page, a drawer's Previous or a same-page reopening; a lone anchor is not flashed). The task
  note `docs/superpowers/programs/native-docs-reader/w97-fragment-arrival-mark.md`.

## 6. Mutation table

Re-measured whole in fix round 1 (F6), on the fix's code (commit `9e39e8e760`, whose source the push carries unchanged): the
rows of the first build were replaced, since the anchor arms they guarded are gone (F5) and the flash door is now the opening's
(F1). Each mutant was one edit to the committed source, run against the file named, then the source restored from git
(`git checkout`); every row was measured, none carried. The counts are what each run printed. Files: P
`pwa/test/docs-fragment-mark.test.ts` (17 cases), L `pwa/test/docs-fragment-mark-leaf.test.tsx` (8), F
`pwa/test/docs-fragment-mark-frame.test.tsx` (10, on the real bridge), the reduced-motion pin `pwa/test/motion-reduced.test.ts`
(7), the contrast gate `pwa/test/contrast.test.ts` (386), and B, the wave's browser file, filtered to the one case. M19 edits
`pwa/src/screens/DocsScreen.tsx`, which this wave does not change: a local mutant only, restored from git at once.

Fix round 2 (review 5001) added two cases to F, which now has 12. Rows M20 to M28 were measured again on the 12-case file, with
the same edits (commit `578588ee1f`, whose source differs from round 1's only in the bridge's header comment), and their counts
below are that run's. M33 to M35 are new; each was measured on the same file and restored from git.

| # | Guard | Mutant | Run | Measured |
|---|---|---|---|---|
| M1 | a percent-encoded fragment finds its decoded id (the plain view) | the decoded comparison deleted | P | red: 1 failed, 16 passed |
| M2 | an empty fragment names nothing, not an element whose id is empty | the empty-fragment return deleted | P | red: 1 failed, 16 passed |
| M3 | the one decoder keeps a malformed escape raw | it answers the empty string | P | red: 2 failed, 15 passed |
| M4 | the frame opens at an anchor's heading (D-9348) | the opening stays the anchor | P | red: 4 failed, 13 passed |
| M5 | an element named by its own id is flashed | no flash for it | P | red: 3 failed, 14 passed |
| M6 | a lone anchor flashes nothing in the frame | the anchor's own id flashed | P | red: 1 failed, 16 passed |
| M7 | a heading id outside the fragment grammar is not taken (F7) | the grammar check on the heading replaced, exactly: `inGrammar(headingId)` becomes `headingId !== ''` (replaced by `true` it also reds the `## ???` empty-slug case: 2 failed, 15 passed; review 5001 A6) | P | red: 1 failed, 16 passed |
| M8 | an element id outside the grammar is not flashed | the grammar check on the element deleted | P | red: 2 failed, 15 passed |
| M9 | a heading and its anchor are one line apart in the library's html | the whitespace between them not skipped | P | red: 4 failed, 13 passed |
| M10 | the span is the library's `FLASH_MS` | 3800 | P | red: 1 failed, 16 passed |
| M11 | `docs.css` runs the fade over `FRAGMENT_MARK_MS` (F14) | the sheet's span 3.8 s | P | red: 1 failed, 16 passed |
| M12 | leaving the leaf clears the mark and its deadline | the unmount cleanup deleted | L | red: 1 failed, 7 passed |
| M13 | a second arrival replaces the first | the clear before a new mark deleted | L | red: 2 failed, 6 passed |
| M14 | the mark goes at `FRAGMENT_MARK_MS` | the deadline doubled | L | red: 3 failed, 5 passed |
| M15 | an arrival at nothing leaves a standing mark (decided in the component, F11) | it clears first | L | red: 1 failed, 7 passed |
| M16 | a direct load, a link from another page or the drawer's Previous marks | the mark call after the scroll deleted | L | red: 4 failed, 4 passed |
| M17 | a same-page link marks | `scrollToFragment`'s mark call deleted | L | red: 3 failed, 5 passed |
| M18 | a second arrival at the marked place restarts the fade (F11) | the layout read between the removal and the new mark deleted | L | red: 1 failed, 7 passed |
| M19 | the drawer's Previous re-arrives, and so is marked (F2) | the screen's arrival-count effect never honours the fragment | L | red: 1 failed, 7 passed |
| M20 | a frame's arrival is flashed at its `ready` | the ready's flash deleted | F | red: 8 failed, 4 passed |
| M21 | the first frame opens at the arrival's hash | the input's document mounted as it came | F | red: 4 failed, 8 passed |
| M22 | the flash is held until the frame's `ready` (F3) | sent at the FIRST mount only, before `ready`, exactly: after the first mount's `startReading(frame);` the line `if (unreached.flash !== null && onPlace !== undefined) { frame.goto(unreached.flash); unreached = { ...unreached, flash: null }; }` (every mount sending at once gives more reds; review 5001 A6) | F | red: 4 failed, 8 passed |
| M23 | a riding anchor's flash goes to the frame the swap opens, never to the frame about to go (F1) | the first build's path: the flash sent to the live frame, the anchor riding without it | F | red: 2 failed, 10 passed (the old frame's goto called once: the review's probe; the second red is fix round 2's swap that does not mount) |
| M24 | a frame replaced before its `ready` hands its arrival on (F13) | the replacement opens with no arrival of its own | F | red: 1 failed, 11 passed |
| M25 | the flash comes before a command held for the same `ready` | the held command first | F | red: 1 failed, 11 passed |
| M26 | an arrival is spent at its frame's `ready` (a later remount opens with no hash) | not spent | F | red: 1 failed, 11 passed |
| M27 | a same-page reopening opens at the anchor's arrival | it opens at the id, with no flash | F | red: 1 failed, 11 passed |
| M28 | a mount with no `onPlace` (the reader lab) sends no `goto` | the `onPlace` check deleted | F | red: 1 failed, 11 passed |
| M29 | under reduced motion the mark does not fade | the reduced-motion rule deleted | reduced-motion pin | red: 1 failed, 6 passed (7 passed unmutated) |
| M30 | the contrast gate measures the mark's own pair | the ink painted in the ground's own colour | gate | red: 5 failed, 381 passed |
| M31 | the fade is a row in the gate's keyframe registry (`KEYFRAME_TROUGHS`, `pwa/design/audit.mjs`) | the row deleted | gate | red: 5 failed, 381 passed |
| M32 | print never draws the mark | the mark rule's block for all media, not screen only | B | red: 1 failed, 18 skipped (print read the tint, `rgb(223, 242, 229)`); the file unmutated: 19 passed |
| M33 | the bridge hands the arrival the library's own grammar (review 5001 G1) | in `arrivalAt`, `(id) => frameLibrary.isFragmentId(id)` becomes `(_id) => true` | F | red: 1 failed, 11 passed (the long-heading case: the frame opened at the 416-character slug) |
| M34 | a riding anchor whose swap does not mount is flashed at the ready of the frame opened in the live layout (review 5001 A1) | in `keepFrame`, `mountAgain(anchor)` becomes `mountAgain({ hash: anchor.hash, flash: null })` | F | red: 1 failed, 11 passed (the swap-not-mounting case, at its dropped arm) |
| M35 | the same, on the arm where the texts fail to load | in the load's rejection handler, before `keepFrame()`, the line `if (pendingAnchor !== null) pendingAnchor = { hash: pendingAnchor.hash, flash: null };` | F | red: 1 failed, 11 passed (the same case, at its failed-texts arm: no `goto(goal-one)`) |

Before the registry row the gate was red on the unregistered keyframe, and on a print override's transparent ground until the
rule became screen-only (T4).

## 7. Fix round 1 (review 4954): where each finding is answered

| Finding | Answered in | How |
|---|---|---|
| F1, F13 | `pwa/src/docs/reader/bridge.ts`, `ReaderFrame.tsx`; F cases on the real bridge; M22 to M27 | the flash is part of the opening: every frame opens at an arrival and flashes it at its own `ready`; a riding anchor carries it to the frame the swap opens; a frame replaced before `ready` hands it on. One mechanism: `ReaderMount.flash` is gone (T3) |
| F2 | §1's drawer row; the task note's limits; L's drawer case; M19 | the drawer's Previous re-arrives and is marked, as ruled; "marks nothing" is said of the page's Back only |
| F3 | F's first bridge case (nothing before `ready`, the flash at it); M22 | |
| F4, F9 | the browser file's Back and reduced-motion cases | an upper bound, `< 120`, beside the lower |
| F5 | `fragmentMark.ts` (the anchor arms, `arrivalMarkOf`, `fragmentMarkTarget` and their cases and rows dropped); §2; the spec's Fragment grammar row | the element carrying the id itself stays; a lone anchor marking the block after it waits for the library follow-up |
| F6 | §6 | every row re-measured on the fix's code |
| F7 | `frameArrival` takes the library's grammar from the bridge; P's 61-word heading case; F's case "an anchor under a heading whose id is outside the library's grammar opens at the anchor and sends no goto" (the bridge's hand-off, review 5001 G1); M7, M8, M33 | a heading id outside the grammar is not taken: the anchor opens, as before, and nothing flashes |
| F8 | the task note's limits | the bar hold between 600 and 700 px, carried by the library follow-up |
| F10 | the spec's `goto` row; T6 | says a lone anchor is not flashed, names the reopening and the drawer's Previous, and cites the plan beside D-9348 |
| F11 | §4's three departures; M15, M18 | |
| F12 | `fragmentTarget` decodes through `decodedOnce`; `DocLink.tsx`'s re-export removed; `mdParts.ts`'s citation now `fragmentMark.ts#fragmentTarget` | one decoder, one home |
| F14 | P's span case; M11; the task note | `docs.css`'s 1.9 s is tied to `FRAGMENT_MARK_MS`; the library's `FLASH_MS` is not exported, so its literal copy is carried |
| §4's residue (the refuted item) | §4 | says what was built: no DOMParser, a screen-only rule, no print rule |

## 8. Fix round 2 (review 5001): where each finding is answered

Tests, one browser helper and documents; no change to shipped behaviour (the bridge's header comment only).

| Finding | Answered in | How |
|---|---|---|
| G1 | F's long-heading case on the real bridge; M33; §7's F7 row | an anchor under a 61-word heading opens at the anchor and no `goto` is sent; red when the bridge hands the arrival a grammar that is always true |
| A1 | F's case "a riding anchor whose swap does not mount…", which holds both arms of `keepFrame` (the swap dropped by a request for the live layout, then the texts failing to load), one rig each; M34, M35 | the frame opened in the live layout lands at the heading and is flashed once at its ready; the frame that went is sent nothing |
| A2 | the task note (the carrier sentence, the spec section, a limit with the review's measured sequence); the spec's `goto` row; the bridge's header | "a frame replaced before its ready is sent nothing; a frame still showing at its ready is flashed even when its replacement is already asked for" |
| A3 | the task note's limits | ruled: the order stays (the flash, then a Back held for the same ready); the window is a limit, not measured in a browser, carried on the follow-up ticket |
| A4 | the task note's contrast-gate section | the citations are M30 and M31 |
| A5 | T1's as-built line; "as first planned" markers in §2 and §3 | |
| A6 | §6 rows M7 and M22 | each states the mutant's exact edit |
| Refuted, as text | the task note's table (a row for a frame replaced before its ready); the reader-mode design of 2026-11-20 (its "no opening hash" sentence, a dated clause; the file was unclaimed, claimed for this round) | |
| The browser helper | `readerFrame` in the wave's browser file | it locates the frame again when the one it found is replaced (no content yet, or detached while waited on), until a frame's document shows, within the same 90 s |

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
  rendered html at each opening (the bridge asks it since fix round 1, with the library's grammar) and the frame is opened with
  the heading's id as its opening hash, so it lands once, on the heading, never on the anchor first; the address keeps the fragment as written, no history entry, no focus move. Ruled a fix of F1.
