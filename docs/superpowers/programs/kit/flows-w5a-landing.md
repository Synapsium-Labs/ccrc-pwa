# Kit wave 12: Flows wave 5a landed on main

Run 4622, ticket flows-w5a. Plan: `docs/superpowers/plans/2026-11-20-flows-w5a.md` (its "Landing on main" section).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§4 a locked step is placed, never edited; §9; §10 item 5; §11).

## In short

The built Flows wave 5a (draft #3116, branch `flows-w5`, stacked on `flows-w4`) is brought onto main by cherry-pick, on top
of Flows waves 1 to 4a as main holds them (#3904, #3936, #3947, #3970, #3991). In the flow editor a step now moves by a
pointer drag or by the arrow keys, snapped to an 8 px grid, and the saved draft carries its place. Nothing publishes and no
flow runs. The walk the plan owed was made in the browser suite's real Chrome, and it found two defects that jsdom could not
see, both fixed here: a touch drag never moved a step (D-9216), and the focus ring never painted. No server change, no
coord.db migration, no ccd verb, and `shared/api.ts` is untouched. This PR supersedes #3116; `flows-w5`, `flows-w4` and
#3116 are untouched.

## 1. What was brought over, and how

`git log origin/flows-w4..origin/flows-w5` lists three commits:

| On `flows-w5` | What it is | How it came over |
|---|---|---|
| `4ff4cb7972` | the feature: `moveBlock`, the diagram's input, the editor's wiring, the plan | `git cherry-pick`; three files conflicted (§2) |
| `14d73642b2` | the plan's placeholder given a self-assigned number | not brought: the next commit replaces that number |
| `bca987e91a` | the operator's block replaces the self-assigned numbers in six plans | its wave 5a hunk only, by the edit tool: `D-8898`. Main already carries the other five plans with their final numbers. |

The picked commit carried its builder's own author identity; it was re-authored to the repository's neutral noreply
identity before the first push, so every commit on the branch carries that identity as author and committer.

## 2. Conflicts and how each was resolved

| File | Main | `flows-w5` | Resolution |
|---|---|---|---|
| `pwa/src/flows/FlowsScreen.tsx` | imports `roleOptionsFor` (wave 2's role rule) | imports `moveBlock` | The union, in one sorted list. |
| `pwa/test/flow-edits.test.ts` | imports `roleOptionsFor` | imports `GRID`, `moveBlock` | The union, in one sorted list. |
| `docs/superpowers/specs/2026-11-19-flows-design.md` §10 | item 4 in its final words (evidence of one to 2000 characters, D-8897) | item 4 in wave 4a's first words; item 5's "as built so far" | Main's item 4; wave 5a's item 5 note, naming D-8898. |

`FlowDiagram.tsx`, `flowEdits.ts`, `flows.css`, `flow-diagram.test.tsx` and `flows-screen.test.tsx` applied cleanly.

## 3. Brought up to main's rules

- **An outline query that now matched twice.** Main's editor test finds the outline's row for "Dispatch the wave" by a name
  that starts with the title, relying on the diagram's blocks not being buttons (review 4445 F8). They are now, and each
  button's name ends "arrow keys move it" (`flowWords.ts#stepButtonName`), so the query excludes that ending, and its
  comment says why.
- **The diagram's role.** The svg was `role="img"` with buttons inside it, which hides them from assistive tech (an image's
  children are presentational). It is a `group` when it can move steps and stays an `img` read-only. Pinned both ways.
- **No non-null assertions** in the new input code: the move handler is narrowed once, and a release whose block is gone
  moves nothing.
- **The censuses** this scope enters were run and are green: role, markup, control, focus ring, literal, shape, mockup,
  fixture, design-system boundary, contrast, theme catalogue, browser theme ids, plain words, prose, saved copy, and the
  browser-leg and browser-dist checks. On the server side: anchors, citations, growth check and caps, ownership, the rings
  suites and the CI reach census. The pwa typecheck is clean. No census needed a change.
- **Rings.** `moveBlock` and `GRID` stay in `flowEdits.ts` (L1, pure); `FlowDiagram.tsx` and `FlowsScreen.tsx` are L4
  components. The diagram's touch hold is a DOM listener in the component that owns the svg, with no decision beyond "is
  this a one-finger move on a step". The step button's name is a word rule, so it lives in `flowWords.ts` (L1).
- **Copy.** The inspector's empty state said "Select a step in the outline."; it now says "… in the outline or on the
  diagram.", since a click, Enter or Space on a step selects it.

## 4. What the walk found, and the fixes

The plan's Outcome said pointer capture on an SVG group and touch dragging had been measured only in jsdom. The new browser
file walked them in Chrome over the production build, and both of these were red before their fix:

1. **A touch drag did nothing (D-9216).** Chrome ignores `touch-action` on an svg's inner elements: the step's computed
   `touch-action` read `none`, yet the browser took the drag as a pan and sent `pointercancel` after two moves, so the step
   stayed put. The diagram now holds a touch on a step itself, with a non-passive listener on the svg; a touch on the empty
   canvas is left alone, so the diagram's box and the page still pan from there. A held touch fires no click, so a touch
   tap selects on release. The CSS declaration stays for a browser that honours it. (First landed as a `touchstart` hold;
   fix round 1 moved it to a one-finger `touchmove`, §9 F2.)
2. **The focus ring never painted.** The step's edge colour is an inline style, which the `:focus-visible` stroke rule could
   not beat, so a focused step looked like any other. First fixed by a CSS variable on the edge; fix round 1 replaced that
   with a ring of its own inside the edge (§9 F1), so focus and selection no longer share one look.

Mutation testing of the new jsdom guards found one more. The press-time reset of the "this click ends a drag" flag was dead
(every release recomputes it), while a click that no pointer made (assistive tech activating the button, `detail` 0) right
after a drag was swallowed. A pointer's click now spends the flag, and a pointerless click always selects.

The browser cases for the touch drag and the ring were red against the code before the fix. The jsdom guards were measured
by hand mutation after fix round 1, with the results in §9.

## 5. The browser cases and screenshots

`pwa/browser/flows-move.browser.test.ts`, at 390 x 844 (a phone, touch) and 1440 x 900 (a desk), light and dark (PHOSPHOR):

- a mouse drag moves the step live, then snaps it to the grid on release (61, 27 → 64, 24); the click it ends with selects
  nothing; a moved step is an unsaved change; Save draft sends one PUT to `/api/flows/1/draft` carrying the new place, and
  nothing else is written (no publish);
- a keyboard-focused step shows its focus ring (a 2 px ring inside the edge, its computed colour `--accent`, at least 3:1
  against the step's fill), while its own edge keeps the unselected colour; ArrowRight moves it 8 px, Shift+ArrowDown 40,
  an arrow does not scroll the page, and Enter selects it;
- focus and selection read apart (fix round 1): with one step selected and another focused, the selected one has the accent
  edge and no ring, and the focused one has the ring and its own edge; Shift+Tab back to the selected step shows both;
- at 390 only, a real touch drag through the DevTools protocol (`Input.dispatchTouchEvent`) moves the step 48, 24 with no
  `pointercancel`, neither the page nor the diagram's box scrolls, and the tap after it selects the next step without
  moving it; and a two-finger touch on a step is left to the browser (no touchstart or two-finger touchmove is held);
- nothing scrolls sideways, and the page throws nothing.

15 cases pass and 2 are skipped by design (the touch case at 1440). The existing `flows-screen.browser.test.ts` still
passes, 13 of 13. Eighteen screenshots were saved under the session's temp root, outside the repository:
`flows-move-{drag,keys,focus-other,focus-selected}-{390,1440}-{light,phosphor}.png` and
`flows-move-touch-390-{light,phosphor}.png`.

## 6. Deviations

- **D-8898** (the operator's block): wave 5 ships as 5a and 5b. Defined in the plan.
- **D-9216** (this programme's Flows block): the touch hold above. Defined in the plan in the commit that first names it.

## 7. Known limits

- **No walk on a real phone.** The touch drag is measured in Chrome's phone emulation through the DevTools protocol, which
  drives the same input pipeline as a touch screen, but not on a device. Safari on iOS, with its own touch and click rules,
  is not measured at all.
- **A drag never scrolls the diagram's box.** A step dragged past the visible edge of the box at 390 does not pull the view
  along; the step lands where it is released, and the box grows to hold it.
- **A swipe that starts on a step does not scroll or pan** (fix round 1, F2c). One finger on a step is a drag, so a phone
  user scrolls the diagram's box or the page from the empty canvas or from outside the diagram. Two fingers on a step are
  the browser's (a pinch still zooms).
- **Escape does not cancel a drag.** Releasing puts the step down; a cancelled pointer (the browser's own) puts it back.
- **Keyboard users move one step at a time** and the editor announces no new place; the step's name does not include its
  coordinates.
- **Connecting by dragging and live positions** stay wave 5b's (ticket flows-w5b), as the plan's Decision 4 and D-8898 say.
- **The Flows writes still ask no account gate** (wave 7's limit, follow-up `flows-doors-account-gate`); this wave adds no
  door.

## 8. Peers

None: no other run claims the Flows files or the tests this wave touched.

## 9. Fix round 1 (review 4625)

| Finding | What changed | Proof |
|---|---|---|
| F1 focus has its own cue | A 2 px ring in the accent hue, inside the step's edge (`.flow-focus`, painted only on `:focus-visible`). A selected step's cue stays its accent edge, so the two read apart and together. | Browser: one step selected and another focused, then the selected one focused, at 390 and 1440, light and dark; the ring at least 3:1 against the step's fill, measured in Chrome. jsdom: the ring is drawn on every movable step. |
| F2a a pinch still zooms | The hold moved from `touchstart` to a `touchmove` with exactly one finger down. | jsdom rows: a one-finger move on a step held; a touchstart, a two-finger move and the empty canvas not. Browser: a two-finger touch on a step is left to the browser. |
| F2b a second pointer | Ignored while a drag stands: its press starts nothing, its move and release change nothing. | jsdom rows, red when reverted (M9, M10, M11). |
| F2c a swipe on a step | Named as a known limit (§7). | — |
| F3 slop | Euclidean distance, 4 px for a mouse and 10 px for touch. | The (2, 2) row is now a click and (3, 3) a drag; a touch wobble of 8.5 px selects, 10 px drags. |
| F4 far edge | `moveBlock` clamps at `FLOW_LIMITS.canvas`, the validator's own bound. | A move past it lands on the bound and the doc still validates. |
| F5 missing rows | Rows for the primary button only, the same pointer for move and up, and the drag flag spent once; the read-only case now moves the pointer between press and release. | Each red when its guard is reverted (the mutation table below). |
| F6 the step's name | `stepButtonName` (`flowWords.ts`, L1) keeps the step's title, kind and role and says "locked" for ccrc's own; `aria-pressed` on the selected step; the edge outcome words are `aria-hidden`. | jsdom rows and a words test; the outline query still finds its row. |
| F7 no change, no edit | `moveBlock` answers the same doc when the snapped place equals the current one. | A row asserts identity. |
| F8 keys | Alt, Ctrl and Meta are left to the browser; `gridStep` takes an off-grid step to the next grid line in the key direction first. | Rows for the modifiers and for a step at (27, 99). |

**F2 against the ruling's letter.** The ruling said to cancel a `touchstart` only when exactly one finger is down. Measured
in Chrome's mobile emulation, with two touch points sent through the DevTools protocol, that still stops a pinch whose first
finger lands on a step: the first finger's `touchstart` arrives alone, with one touch, so it is held, and the page's scale
stayed 1. Holding a one-finger `touchmove` instead let the same pinch zoom (scale 2.89) and still held a one-finger drag
from panning. That serves the ruling's stated goal, so the hold is on `touchmove` (D-9216 in the plan records it).

**Hand mutation, after the fixes.** 23 mutants of `FlowDiagram.tsx`, `flowEdits.ts` and `flowWords.ts`, each made with the
edit tool, run against the four Flows unit files, and restored. All 23 turned at least one case red:

| Mutant | Guard reverted | Red case |
|---|---|---|
| M1, M2, M3 | the touch hold removed, moved to `touchstart`, or the one-finger test dropped | the one-finger move held, never a touchstart, two fingers or the canvas |
| M4 | the svg an `img` always | every step a button inside a group |
| M5, M6 | a pointerless click swallowed; the flag not spent | the pointerless click selects; the flag is spent once |
| M7, M12 | no touch-tap select; one slop for both | the touch wobble row |
| M8, M9 | the second-pointer check; the button check | the primary-button row; the second-pointer row |
| M10, M11 | the same-pointer check on move and up | the same-pointer rows |
| M13 | Manhattan distance for Euclidean | the mouse slop and touch wobble rows |
| M14 | the modifier keys handled | the modifier row |
| M15 | an arrow adds 8 px to an off-grid place | the off-grid row |
| M16, M17 | no `aria-pressed`; the edge words not hidden | the group row; the name row |
| M18 | no focus ring | the focus ring row |
| M19, M20, M21 | the same-doc check; the far clamp; the near clamp | the same-doc, far-edge and bounds rows |
| M22 | `gridStep` adds whole cells to an off-grid place | the grid-step and off-grid rows |
| M23 | "locked" dropped from the name | the name and words rows |

The earlier note's claim that four named guards each turned one case red was made before these rows existed; this table
replaces it.
