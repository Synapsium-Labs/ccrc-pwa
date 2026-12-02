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
  that starts with the title, relying on the diagram's blocks not being buttons (review 4445 F8). They are now, named
  "<title>: arrow keys move it", so the query excludes that ending, and its comment says why.
- **The diagram's role.** The svg was `role="img"` with buttons inside it, which hides them from assistive tech (an image's
  children are presentational). It is a `group` when it can move steps and stays an `img` read-only. Pinned both ways.
- **No non-null assertions** in the new input code: the move handler is narrowed once, and a release whose block is gone
  moves nothing.
- **The censuses** this scope enters were run and are green: role, markup, control, focus ring, literal, shape, mockup,
  fixture, design-system boundary, contrast, theme catalogue, browser theme ids, plain words, prose, saved copy, and the
  browser-leg and browser-dist checks. On the server side: anchors, citations, growth check and caps, ownership, the rings
  suites and the CI reach census. The pwa typecheck is clean. No census needed a change.
- **Rings.** `moveBlock` and `GRID` stay in `flowEdits.ts` (L1, pure); `FlowDiagram.tsx` and `FlowsScreen.tsx` are L4
  components. The diagram's touch hold is a DOM listener in the component that owns the svg, with no decision beyond "did
  this touch start on a step".
- **Copy.** The inspector's empty state said "Select a step in the outline."; it now says "… in the outline or on the
  diagram.", since a click, Enter or Space on a step selects it.

## 4. What the walk found, and the fixes

The plan's Outcome said pointer capture on an SVG group and touch dragging had been measured only in jsdom. The new browser
file walked them in Chrome over the production build, and both of these were red before their fix:

1. **A touch drag did nothing (D-9216).** Chrome ignores `touch-action` on an svg's inner elements: the step's computed
   `touch-action` read `none`, yet the browser took the drag as a pan and sent `pointercancel` after two moves, so the step
   stayed put. The diagram now holds a touch that starts on a step: a non-passive `touchstart` listener on the svg cancels
   it when its target is inside a step, and a touch on the empty canvas is left alone, so the diagram's box and the page
   still pan from there. A cancelled touch fires no click, so a touch tap selects on release. The CSS declaration stays
   for a browser that honours it.
2. **The focus ring never painted.** The step's edge colour is an inline style, which the `:focus-visible` stroke rule could
   not beat, so a focused step looked like any other. The inline style now reads `--flow-step-edge`, falling back to the
   edge colour, and `:focus-visible` sets that variable to the accent. The accent ring clears 3:1 on every ground in every
   palette (the focus-ring census's measure).

Mutation testing of the new jsdom guards found one more. The press-time reset of the "this click ends a drag" flag was dead
(every release recomputes it), while a click that no pointer made (assistive tech activating the button, `detail` 0) right
after a drag was swallowed. A pointer's click now spends the flag, and a pointerless click always selects.

Each guard was measured by mutating it with the edit tool and restoring it: dropping the touch hold, making the svg an `img`
always, letting a pointerless click be swallowed, and dropping the touch-tap select each turn one case red. The browser
cases for the touch drag and the ring were red against the code before the fix.

## 5. The browser cases and screenshots

`pwa/browser/flows-move.browser.test.ts`, at 390 x 844 (a phone, touch) and 1440 x 900 (a desk), light and dark (PHOSPHOR):

- a mouse drag moves the step live, then snaps it to the grid on release (61, 27 → 64, 24); the click it ends with selects
  nothing; a moved step is an unsaved change; Save draft sends one PUT to `/api/flows/1/draft` carrying the new place, and
  nothing else is written (no publish);
- a keyboard-focused step shows the accent ring (its edge's computed colour equals `--accent`, width 2 px); ArrowRight moves
  it 8 px, Shift+ArrowDown 40, an arrow does not scroll the page, and Enter selects it;
- at 390 only, a real touch drag through the DevTools protocol (`Input.dispatchTouchEvent`) moves the step 48, 24 with no
  `pointercancel`, neither the page nor the diagram's box scrolls, and the tap after it selects the next step without
  moving it;
- nothing scrolls sideways, and the page throws nothing.

11 cases pass and 2 are skipped by design (the touch case at 1440). The existing `flows-screen.browser.test.ts` still
passes, 13 of 13. Ten screenshots were saved under the session's temp root, outside the repository:
`flows-move-{drag,keys}-{390,1440}-{light,phosphor}.png` and `flows-move-touch-390-{light,phosphor}.png`.

## 6. Deviations

- **D-8898** (the operator's block): wave 5 ships as 5a and 5b. Defined in the plan.
- **D-9216** (this programme's Flows block): the touch hold above. Defined in the plan in the commit that first names it.

## 7. Known limits

- **No walk on a real phone.** The touch drag is measured in Chrome's phone emulation through the DevTools protocol, which
  drives the same input pipeline as a touch screen, but not on a device. Safari on iOS, with its own touch and click rules,
  is not measured at all.
- **A drag never scrolls the diagram's box.** A step dragged past the visible edge of the box at 390 does not pull the view
  along; the step lands where it is released, and the box grows to hold it.
- **Escape does not cancel a drag.** Releasing puts the step down; a cancelled pointer (the browser's own) puts it back.
- **Keyboard users move one step at a time** and the editor announces no new place; the step's name does not include its
  coordinates.
- **Connecting by dragging and live positions** stay wave 5b's (ticket flows-w5b), as the plan's Decision 4 and D-8898 say.
- **The Flows writes still ask no account gate** (wave 7's limit, follow-up `flows-doors-account-gate`); this wave adds no
  door.

## 8. Peers

None: no other run claims the Flows files or the tests this wave touched.
