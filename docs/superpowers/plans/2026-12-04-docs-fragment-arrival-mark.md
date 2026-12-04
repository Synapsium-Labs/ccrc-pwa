# The place a Docs fragment names is marked on arrival: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a Docs page is reached at a fragment that names something in the document, the reader sees which place
was meant: that heading (or the block a comment anchor belongs to) is marked for a moment, on the Docs page and in the
session drawer, in the plain view and in the reader frame. Native Docs reader wave 97 (run 4918), ticket
`x6-n2-fu-fragment-arrival-highlight`. The neighbouring polish programme's goal links (`…/spec.md#<key>`, a comment
anchor `<!-- id:<key> -->` on its own line under each goal's heading) build on it.

**Status:** PLAN, waiting for the coordinator's rulings on §3 (the frame) before any product code.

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

- [ ] T1 `fragmentMark.ts` red first: jsdom cases for each arm of §2 (heading after anchor, anchor alone per the ruling,
  plain id, decoded id, unknown id CONTROL, empty fragment), and `frameMarkId` over the library's real `render` html.
- [ ] T2 plain view act: `useArrivalMark` + `useFragmentScroll` + `DocLink`, jsdom red first with fake timers: shown on
  direct load, cross-doc link, same-page click; gone at 1900 ms; a second arrival replaces; unmount clears; the unknown
  fragment CONTROL marks nothing; focus and scroll calls unchanged.
- [ ] T3 frame act (per ruling A or B): `ReaderFrame.tsx` `onReady` calls `mount.goto` once per spent fragment;
  `reader-frame.test.tsx`-style jsdom cases over the fake mount.
- [ ] T4 `docs.css` and its print rule.
- [ ] T5 the browser file turns from the probe into assertions: page and drawer × plain and frame × desk and phone,
  reduced motion, print, the CONTROL, Back.
- [ ] T6 the spec sentence (2026-10-12 rich-docs spec, its Fragment grammar row: the place a fragment names is marked on
  arrival, dated), the task note `docs/superpowers/programs/native-docs-reader/w97-fragment-arrival-mark.md`.

## 6. Mutation table

| Guard | Mutant | Expected | Measured |
|---|---|---|---|
| (filled at build) | | red | |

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
