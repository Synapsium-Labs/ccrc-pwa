# Task note: the Runs & claims draw budget's press (desktop polish wave 238)

The note for one small change to the Runs & claims tab's browser case, written by its worker for the coordinator to fold into the ledger.
Each claim says whether it was **measured** (read in a browser or a test run by this task) or **inferred**. Nothing in the product
changed: one browser case file and this note.

## 1. In short

Two hosted runs of the 200-run case missed its 250 ms budget on the final Show more at 390 px (253.7 and 287.2 ms; their GitHub run
numbers are not recorded here). Local measurement found the cause in the check's stimulus, not in the panel's draw. The case pressed
Show more with a script's click, which leaves the page at the top, with the button about 49,900 px below the window. The last press
removes the button and the panel moves the focus to the first new row, so the browser scrolled the page that far in one jump. The
window's scroll event then woke six `scroll` listeners that read the scroll position, and the first one forced a layout of the whole
document inside the timed draw. A person pressing the button has it in view, so none of that happens to them.

The case now brings Show more into view, outside the clock, before every press, and asserts that the control was inside the viewport
at the last press. The 250 ms budget, the 188 rows, the timing window (the click to the first frame after the rows show), every other
assertion and the focus move are as they were.

## 2. What changed

| Where | Change | Basis |
|---|---|---|
| `pwa/browser/programme-runs-tab.browser.test.ts`, the 200-run case | Before each timed press: `scrollIntoView({ block: 'center' })`, six idle frames, then the control's rectangle is read (the layout is clean, so the read costs the press nothing). The press, the clock and the budget are unchanged | Measured: §4, §5 |
| The same case | One assertion after the row count: the last press was made with the control inside the viewport | Measured red without the scroll, green with it, at both widths (§5) |
| The same case | A comment at the press says why, in behaviour words | Read |

The assertion is geometry, so it does not depend on load. The alternative, that the page did not scroll across the timed window, is
true at 1280 px with or without the change (§3), so it could not go red there; the viewport check is red at both widths.

## 3. What was measured about the step

Traces and probes ran in scratch against the same fixture page (12 live and 188 closed runs, four `find` pages of 50), headless Chrome,
one box shared with other sessions. The rows added are 20, 10, 20, 20, 20, 20, 10, 20 and 8 over nine presses.

**The focus call, split (measured, Chrome traces at both widths).** At 390 the ninth press makes one `focus()` call (the panel's
focus move, in `pwa/src/ledgers/RunsPanel.tsx`, the branch that runs when the button is gone). Inside it: a forced layout of 36 to
42 ms (12 dirty of about 16.6 thousand layout objects), style under 3 ms a pass, and a scroll that costs nothing by itself but moves
the page 49,503 px. The browser sends the window's `scroll` event before the frame's animation callbacks; a listener that reads
`window.scrollY` forces the layout still pending (12 dirty of 17.3 thousand objects, 32 to 41 ms). That layout is not extra work:
every press has it after its frame, outside the clock (press 8: 34 ms after the clock stops; the variant with no scroll: 36 ms). The
listener moves it into the window. Total layout around press 9 is 82 ms plain and 73 ms with no scroll. At 1280 px the window's
scroll position does not change in the press, there is no scroll event, the focus layout (30 to 45 ms) is the whole window, and there
is no step (ninth 50 ms against 53 ms for the eighth, eight cases).

**One variable at a time, in the page only (measured; 390 px, press 9 over press 8, median of the per-case ratios; n = cases).**

| Variant | 9 / 8 | n | What changed in the page |
|---|---|---|---|
| plain | 1.73 | 11 | nothing |
| focus without scroll (`preventScroll`) | 1.00 | 7 | the focus call does not scroll |
| scroll listeners that read `scrollY` not registered | 1.07 | 5 | the page still scrolls the same 49,503 px |
| focus not run | 1.08 | 6 | the control, as a floor |
| panel size container switched off | 2.00 | 3 | `container: none` on the panel (run at 23% CPU stall) |
| focus run after the status update has committed | 1.65 | 4 | moved later in the same press |
| real pointer press (Playwright mouse) | 0.99 | 4 | the button is scrolled into view first |

No scroll, or no `scrollY` listeners, removes the second payment. Switching off the size container, or moving the focus later, does
not. At 1280 px no variant shows a step.

**A real press (measured, 7 cases).** The button holds the focus before each press, and after the ninth the focus is on the first new
row's link in every case: the same branch runs. The control is in view, the focus call does not move the page, and no listener runs.
Press 9 costs a median 74 ms against 55 for press 8 at 390 (59 against 55 at 1280). A person still pays the focus call's own layout
(about 40 ms on a quiet box, about 75 loaded). So the second payment belongs to the scripted press and not to a person.

**Where the listeners come from (measured).** Six window `scroll` listeners with the body `c.current = window.scrollY` are registered
on this screen, all from `vaul` 1.1.2 (`usePositionFixed`, an effect with an empty dependency list in `vaul/dist/index.mjs`, so it
registers once on every Drawer root that mounts, open or not). The repository's wrapper over it is the shared Sheet primitive
(`ui/src/primitives/sheet.tsx`); the command palette (`ui/src/primitives/command-palette.tsx`) imports it too. The page carries six
Drawer roots, five of them the app shell's (corrected after this task's review, which counted them; the note first said the
programme screen mounts all six). This is a carry, not a change of this task: the shared primitive serves
other screens, and the listeners move a layout every press pays anyway.

## 4. Before and after, interleaved in the same runs (measured)

Two runs of 16 cases each (eight plain and eight with the scroll, interleaved, at 390 then 1280 px). The probe copies the case's
press loop and adds the scroll before the press. Pressure: system CPU stall (the kernel's `some` figure, which includes the probe's
own Chrome) averaged 1.8% in the first run (peak 3.5%) and 5.1% in the second (peak 12.1%). n = 8 cases a cell; ms; median with the
range; no significance claimed.

| Width | Press | Plain (the case before) | With the scroll (the case after) |
|---|---|---|---|
| 390 | 8, the one before the last | 51 (49-82) | 52 (47-108) |
| 390 | 9, the last | 90 (77-124) | 52 (40-66) |
| 390 | 9 over 8, median of per-case ratios | 1.71 | 0.89 |
| 1280 | 8 | 50 (48-54) | 55 (47-71) |
| 1280 | 9 | 50 (48-61) | 50 (44-99) |
| 1280 | 9 over 8 | 1.00 | 0.96 |

Geometry at the last press, the same in every case of a cell: plain, the control's top is 49,894 px (390) and 49,684 px (1280) below
the window's top, so it is outside the viewport, and at 390 the press scrolls the page 49,503 px. With the scroll, the control's top
is at 400 px (390) and 428 px (1280), inside the viewport, and the press scrolls nothing. After the last press the focus is on the
first new row's link (the first of the last 8 rows) in all 32 cases, and that row is inside the viewport (its top at 395 and 477 px plain, 404 and 432 px with the
scroll, at 390 and 1280).

## 5. The teeth (measured, in the tree's own case through the fleet test wrapper; the mutants never reached the commit)

- **The assertion goes red without the stimulus.** With the scroll and the quiet frames removed, both widths fail the new line:
  `Show more is inside the viewport when the last press is made: expected false to be true`. With the change in place, both widths pass
  (the last press read 53 ms at both, on a run at 1.4% mean stall; the run without the scroll was at 1.9% and the seeded run at 3.0%).
- **The budget still goes red on a draw regression.** Seeded in the panel's row draw (`Row` in `RunsPanel.tsx`): 15 ms of busy work
  in every row's render. Both widths fail, first on `Finished opens: expected 321 to be less than 250` (the assertion that comes first),
  and the printed presses show the Show more times at 326, 332, 338, 336, 371 and 365 ms at 1280 and 374, 392, 346, 396, 348 and
  476 ms at 390: the budget still has teeth with the scroll in.
- **The focus still lands.** The first new row's link holds the focus, with its row in view, after the last press, at both widths
  (§4). The keyboard case in the same file is untouched.

## 6. Open points (recorded, not chased)

1. What puts the 12 dirty layout objects back after the focus call's own layout. The mutation log after the call shows the status
   line's node swap and the new rows' suite chips filling in, but moving the focus after the status update did not remove the step,
   so the status line alone is not shown to be it.
2. Why a layout of 12 dirty objects costs 30 to 40 ms across about 17 thousand layout objects here.
3. The second hosted run's step at 1280 px (193 ms against about 50): no variant shows a step at 1280 px locally.

## 7. Limits

- n is 3 to 11 a cell in the variant table and 8 in §4; no significance test. Four plain traces and two variant traces.
- One Chrome build, headless, on a box shared with other sessions; hosted runs use a different machine, so nothing here says what the
  hosted runs saw. Most runs were near-quiet; one variant run was at 23% stall.
- The long-animation-frame entries the probe reads exist only for frames over 50 ms, so quiet runs read zero there; the traces and the
  timings are what to read.
- The probe's wrappers (focus, `addEventListener`, a mutation log, the long-animation-frame observer) were on in every variant, so they
  cannot separate variants.
- An early probe clicked in a fresh task, which stops the clock before the frame's style and layout; its numbers were discarded and
  the final probe clicks as the case does.
- The 1280 px screen scrolls inside its own container, not the window (the control's top is about 49,700 px down at scroll position
  zero and the window moves at most 127 px with the control in view): inferred from those readings, the container was not named.
- A press made with Show more outside the viewport (assistive activation, a restored scroll position) was not measured. The case now
  presses with the control in view, as a person has it, so the long focus scroll and the listeners' cost on such a press stay
  unmeasured. That cost lives with the closed-sheet scroll listeners above, which are an open carry in the completion plan.
