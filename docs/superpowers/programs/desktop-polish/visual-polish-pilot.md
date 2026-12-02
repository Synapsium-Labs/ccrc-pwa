# The console visual polish, its session-screen pilot (desktop polish wave 219)

The task note for wave 219, written by its worker for the coordinator to fold into the ledger. It covers Tasks 1 to 4 of
the plan `2026-12-01-console-visual-polish-pilot.md`, built against the spec
`2026-12-01-overlord-console-visual-polish-design.md`, both read from the read-only copies the brief named (they land on
`main` through their own docs pull requests). Base: `main` at `4b121bd650`, which holds wave D (#3969, the one-line
header). Each claim says whether it was **measured** on this branch or **inferred**. Review 4645 (round 1) read the first
push; its fix round 1 is folded in below, and every figure and evidence row is from the fix round's head.

## 1. What each task did

| Task | What it did |
|---|---|
| 1 | `pwa/browser/session-polish.browser.test.ts`, the pilot's proof file. `POLISH_FIXTURE` is one stress session in neutral names: a 96-character title (one hyphenated run, the hardest to fit), a 120-character project path, an actionable fault (a busy session at 95% context whose last turn boundary is three hours old reads `ctx 95% · stalled 3h`), an open PR, a transcript with a 300-column code block and an 80-line tool output (opened, pass after pass, and asserted open: Refined nests three disclosures before it, Instrument two), and a 12-line composer draft. `measureSessionScreen` returns the header's height, the title's and the prose's left edges, every header door's box, whether the page scrolls sideways, and the fault's words. Sixteen views (320, 390, 768 and 1280; Refined and Instrument; Phosphor & Ink and light) assert only that the page never scrolls sideways; with `CCRC_SHOTS` each keeps a picture and the figures. Twelve more open the overview card in each place (the sheet at 390, the float at 1100, the column at 1440; both skins, both themes), assert the place, and keep a picture. The baseline was measured on the untouched base, before any product edit, and taken again in fix round 1 under the corrected fixture (below). |
| 2 | `HeaderDoors` (`pwa/src/session/SessionHeader.tsx`) draws the doors inside one group, `<div class="chat-head-actions" role="group" aria-label="Session actions">`: Terminal, the PR door, More, then the overview card's door (`OverviewToggle`, moved inside the group from each skin's header). Both skins' headers draw `HeaderDoors`, so Refined's `SessionChrome` only drops its own `OverviewToggle`. `esc` (Instrument, touch only) stays outside the group, the header's last child. Every door keeps its label, name, `data-command`, gate, order and 44 px target. In `chat.css`, inside the existing `@layer components` block: a door in the group rests on the header's surface in the secondary ink with no hairline of its own, and lifts to the raised ground and the primary ink on hover (where a pointer hovers) and on keyboard focus; the primitive's focus ring is unchanged. The group draws one `--edge-subtle` hairline at `--r-sm` with 2 px padding. `.chat-head .keycap:disabled` is unchanged. |
| 3 | `chat.css`: the crumb and the status line's words take the 2xs step under the title's `--fs-base`: Instrument's metadata size (`--fs-meta` resolves to it there), and the 11 px both had in Refined before the pilot, so Refined's metadata gets no louder (review 4645's ruling, section 2). The crumb's size sits on `.chat-head .chat-crumb`, two classes, so it outranks Refined's single-class `.ref-session-crumb` (`refined.css`, the same step, untouched) whatever order the sheets load in. `overview.css`, scoped to `.overview`: section labels drop their caps and tracking and take `--fs-meta`, medium, left-aligned, in the secondary ink (declared beside the page's ground at a desk and the sheet's on a phone); the section after the doors section (`data-section="overview"`) draws one `--edge-subtle` top border. Nothing outside `.overview` changes, so the Inspector rail's eyebrows keep their caps. |
| 4 | The plan's five Review Focus cases, three Task 3 cases and one pin per new rule (below), all in the proof file, and in `overview-card.test.tsx` the overview door pinned as the last of the group's four doors (review 4645 F1). |

## 2. Where the build departs from the plan, and why

The six departures below marked "accepted by review 4645" were accepted as built and numbered by the coordinator, in this
order, on the programme's ledger; the other two bullets are review 4645's ruling and a decision.

- **Accepted by review 4645. The title was already on the prose edge from 900 (measured on the base).** Wave 182
  gave the header the screen's one edge, `--chat-inset`, so at 900 and at 1280, in both skins, `titleLeft - proseLeft` is
  0 on the untouched base. The plan's case `aligns the title with the prose edge at a desk` therefore passed on the base,
  not red; it is kept as a pin, and no CSS was written for it. Refined past its 1200 px chat column, where the transcript
  is centred and the header's title stays on the pane's edge, is a separate gap, carried (section 5 gives its range).
- **Accepted by review 4645. The status line keeps its own inks.** The plan gives `.chat-status` the secondary ink. Its words already carry their
  own inks: the status word says its state (busy, attention, dead) and the fault is the fleet row's marker ink, so a
  secondary ink on the container would paint nothing, and on the words it would fold the state into one grey. Their size
  is the next bullet's. The container's three declarations were also measured to move the shape census's
  clusters (a registered cluster lost `.chat-status` and an unregistered one formed), which is how this was found.
- **Refined's metadata keeps its base size (review 4645's ruling, fix round 1).** As first pushed, the crumb and the status
  words took `--fs-meta`, which is 12 px in Refined, one step above the 11 px its status words had: Refined's header grew
  1 to 3 px and its status words got louder, against the spec's intent, and Refined's crumb stayed 11 px only because
  `refined.css` loaded after `chat.css`. Ruled: in Refined both stay at their base 11 px, inside `chat.css`, with no size
  hanging on the sheets' order. Both now take the 2xs step (Instrument's `--fs-meta`, so Instrument is as built), the crumb
  through a two-class rule; the proof file pins both at 11 px in both skins, and Refined's header is back at its base
  height in every view (section 3). The two `role-census` entries the first push added are gone with the role they named.
- **Accepted by review 4645. The header's only disabled door is `esc`.** Review Focus 4 names "Open PR with no PR"; the header draws the PR door
  enabled with no PR (phase `unchecked`) and never disabled (`PrKeycap`'s `aria-disabled` is the Inspector's, before the
  screen loads). Case (4) therefore uses an idle session on a touch screen, whose `esc` is disabled. Its ground is today's
  `:disabled` surface, which is also the family door's resting ground, so the plan's "a computed background different from
  an enabled door's" cannot hold without a transparent ground that only differs in the computed value. The case asserts
  what does differ: `esc` keeps its own `--edge-subtle` hairline and the disabled ink, and a family door has no hairline of
  its own and the secondary ink, so the two differ by more than colour; and, since fix round 1, that the family door rests on
  the header's surface by value.
- **Accepted by review 4645 as built. The group's frame is drawn in the header's padding.** As first built, the group's 2 px padding and hairline added 6 px
  to Instrument's phone header (measured: 159 to 165 at 320, 140.25 to 146.25 at 390, 121.5 to 127.5 at 768) and moved the
  last door 3 px in from the composer's right edge, which `console-spacing` reds (measured: 8 cases). A negative block
  margin and a negative end margin of 3 px keep the group's margin box at the doors' height and the last door on that
  edge, with the frame just outside it. Since fix round 1 the frame case pins the group's margin box to the door's height
  both ways, its 1 px border in `--edge-subtle` on every side, and its `--sp-1` gap.
- **Accepted by review 4645. Five census entries, in two test files the plan does not list.**
  `ui-package-boundary.test.ts`'s appearance census records the family's three keycap rules (`.chat-head-actions .keycap`,
  its hover and its focus) beside the header's existing keycap grounds, for the reason that census already gives: a keycap
  is skinned by where it sits, and the rules stay in the sheet the contrast gate reads. `role-census.test.ts` registered the
  crumb's rule and the status line's rule as readers of the metadata role; fix round 1 took both rules to the 2xs step (the
  ruling above), so those two entries were removed again and `role-census.test.ts` is back as it is on `main`. Three
  entries remain, in one file.
- **Accepted by review 4645. Review Focus 2 measures the ring's contrast itself.** The gate measures the accent ring
  on the page's ground; the header's doors draw it over the header's surface, so case (2) computes that ratio in the browser
  and requires 3:1 (Phosphor & Ink and light, both skins, at 1280). Gate rows for the ring and the PR door's marks on the
  header's surface are carried (section 5).
- **The group's resting hairline is decorative (a decision, review 4645 F11 (c)).** At rest the group's `--edge-subtle`
  hairline stands at 1.24 to 1.71:1 against the header's surface across the twelve palettes (the review's arithmetic from
  `tokens.css`), so on its own it does not mark the group's boundary for WCAG 1.4.11. It is not meant to: `tokens.css` calls
  hairlines decorative, each door's glyph carries its own boundary as a control, and the hairline only says the doors belong
  together.

## 3. Baseline and after, per view

Measured by `measureSessionScreen` over `POLISH_FIXTURE`, in this box's Chromium: the baseline on the untouched base
before any product edit, the after at the fix round's head. Height is `.chat-head`'s border box in CSS px; the edge is
`titleLeft - proseLeft`; the doors' right is the last door's right edge; the span runs from the first door's left edge to
the last door's right edge. No view scrolls the page sideways, before or after. Every door is 44 px tall, before and after.

**The fixture, corrected in fix round 1 (review 4645 F9).** As first pushed, the proof file opened the transcript's
disclosures in two passes and let a failed click pass silently; in Refined the tool output sits behind three nested
disclosures, so its 80 lines stayed folded in every Refined view, the baseline's included. The opener now repeats until no
disclosure is left closed and asserts the 80th line is drawn. The baseline was taken again on the base's four product
files under the corrected fixture: every figure below is the same as the first baseline's, view for view (the header's
figures do not depend on the transcript's rows); only the Refined pictures differ.

| View | Height before | Height after | Change | Edge before / after | Doors | Doors' right before / after | Span before / after |
|---|---|---|---|---|---|---|---|
| refined, phosphor, 320 | 342.8 | 342.8 | 0 | +44 / +44 | 3 | 308 / 308 | 148.2 / 140.2 |
| refined, phosphor, 390 | 190.55 | 190.55 | 0 | +44 / +44 | 3 | 378 / 378 | 148.2 / 140.2 |
| refined, phosphor, 768 | 102.55 | 102.55 | 0 | +44 / +44 | 3 | 692 / 692 | 148.2 / 140.2 |
| refined, phosphor, 1280 | 83.8 | 83.8 | 0 | 0 / 0 | 4 | 1264 / 1264 | 360.7 / 348.7 |
| refined, light, 320 | 342.8 | 342.8 | 0 | +44 / +44 | 3 | 308 / 308 | 148.2 / 140.2 |
| refined, light, 390 | 190.55 | 190.55 | 0 | +44 / +44 | 3 | 378 / 378 | 148.2 / 140.2 |
| refined, light, 768 | 102.55 | 102.55 | 0 | +44 / +44 | 3 | 692 / 692 | 148.2 / 140.2 |
| refined, light, 1280 | 83.8 | 83.8 | 0 | 0 / 0 | 4 | 1264 / 1264 | 360.7 / 348.7 |
| instrument, phosphor, 320 | 159 | 159 | 0 | -8 / -8 | 4 | 308 / 308 | 200 / 192 |
| instrument, phosphor, 390 | 140.25 | 140.25 | 0 | -8 / -8 | 4 | 378 / 378 | 200 / 192 |
| instrument, phosphor, 768 | 121.5 | 121.5 | 0 | -8 / -8 | 4 | 692 / 692 | 200 / 192 |
| instrument, phosphor, 1280 | 73.5 | 73.5 | 0 | 0 / 0 | 4 | 1264 / 1264 | 356.3 / 344.3 |
| instrument, light, 320 | 159 | 159 | 0 | -8 / -8 | 4 | 308 / 308 | 200 / 192 |
| instrument, light, 390 | 140.25 | 140.25 | 0 | -8 / -8 | 4 | 378 / 378 | 200 / 192 |
| instrument, light, 768 | 121.5 | 121.5 | 0 | -8 / -8 | 4 | 692 / 692 | 200 / 192 |
| instrument, light, 1280 | 73.5 | 73.5 | 0 | 0 / 0 | 4 | 1264 / 1264 | 356.3 / 344.3 |

What the figures say:

- **Instrument's header is no taller anywhere** (measured, all eight views), and its crumb drops from the title's 15 px to
  the 11 px metadata size, so the title is the line's one loud thing.
- **Refined's header is at its base height in every view** (measured, all eight), its crumb and status words at their base
  11 px. As first pushed it was 1 to 3 px taller (345.8, 192.55, 103.55 and 84.8 px at 320, 390, 768 and 1280), because
  its status words took Refined's 12 px `--fs-meta`; fix round 1 took them back (section 2).
- **The doors take less room** (measured): the family's span is 8 px narrower on a phone and 12 px narrower at 1280, its
  gap 4 px inside the group instead of the header's 8, with the last door on the same right edge as before.
- **The edge**: 0 from 900 before and after; below 900 the phone layouts keep their own edges (Refined's title sits after
  Back, Instrument's under it on the header's phone pad), which the plan does not change.
- **The header ceilings stay as pinned**: `session-header`'s Instrument cases at 1280 and 900 pass at the fix round's head
  (65.5 and 84 px), and no pinned figure in any browser file was raised.

## 4. Pictures (kept under the worker's temp root, never committed)

From `POLISH_FIXTURE` only, written by the proof file under `CCRC_SHOTS`, in two directories under the worker's temp root:
`polish/baseline2` (before: the base's product files under the fix round's proof file) and `polish/after3` (after: the fix
round's head). Each holds the sixteen views and their figures, `polish-figures.json`:

`polish-refined-phosphor-320.png`, `polish-refined-phosphor-390.png`, `polish-refined-phosphor-768.png`,
`polish-refined-phosphor-1280.png`, `polish-refined-light-320.png`, `polish-refined-light-390.png`,
`polish-refined-light-768.png`, `polish-refined-light-1280.png`, `polish-instrument-phosphor-320.png`,
`polish-instrument-phosphor-390.png`, `polish-instrument-phosphor-768.png`, `polish-instrument-phosphor-1280.png`,
`polish-instrument-light-320.png`, `polish-instrument-light-390.png`, `polish-instrument-light-768.png`,
`polish-instrument-light-1280.png`.

Both directories also hold the overview card open in each place (review 4645 F10), twelve pictures:
`polish-card-refined-phosphor-390-sheet.png`, `polish-card-refined-phosphor-1100-float.png`,
`polish-card-refined-phosphor-1440-column.png`, `polish-card-refined-light-390-sheet.png`,
`polish-card-refined-light-1100-float.png`, `polish-card-refined-light-1440-column.png`,
`polish-card-instrument-phosphor-390-sheet.png`, `polish-card-instrument-phosphor-1100-float.png`,
`polish-card-instrument-phosphor-1440-column.png`, `polish-card-instrument-light-390-sheet.png`,
`polish-card-instrument-light-1100-float.png`, `polish-card-instrument-light-1440-column.png`. The before set shows the
card's labels in caps with no divider, the after set the pilot's labels and its one divider.

## 5. Not measured, and why

- **The overview card's labels and divider are measured in Phosphor & Ink only.** The label and divider cases run at 1440 in
  both skins, and case (5) at 1440 (column), 1100 (float), 390 (sheet, opened from the handle), the column boundary and one
  pixel short of it (the window whose pane is `OVERVIEW_COLUMN_MIN`, measured per skin), and 900 and 899. In the light theme
  the card is pictured open in each place (section 4) and its place is asserted, but its labels are not measured by
  computed style; their ink is gated by the contrast gate in every theme.
- **Themes other than Phosphor & Ink and light** are not laid out: the change adds no theme-specific rule, and the contrast
  gate measures every new ink and ground pair in every theme (ALL PASS).
- **Enlarged text** is measured at 1280 only (case 3, root font size 200%), not on a phone.
- **Refined past its 1200 px column** (carried, `visual-polish-pilot-review-4645-carries`): not changed. The range was
  measured once, by a scratch probe on a throwaway clone (not in the tree), Refined in Phosphor & Ink from 1500 to 2600 px in
  25 px steps: the title leaves the prose edge once the transcript's column reaches its 1200 px cap, between 1625 and
  1650 px with the card folded (the transcript centred in the pane, the title on the pane's edge; -3 px at 1650) and
  between 1900 and 1925 px with the card's column open (-3 px at 1925). Past that the title sits half of every further pixel
  to the left of the prose (-178 px folded and -40 px open at 2000; -478 and -340 at 2600). Instrument's chat column is the
  whole pane, so it has no such range. The probe ran once; the proof file does not carry it.
- **Gate rows carried** (review 4645 F11 (a) and (b), `visual-polish-pilot-review-4645-carries`): the contrast gate measures
  the focus ring on the page's ground, not the header's surface (case 2 measures it there in two themes), and the PR door's
  marks on the header's surface are not gate rows. The sharder's time entry for the new proof file (F8) is carried too.
- **Pointer hover** is not driven in the browser: the hover lift's ground and ink pair are measured by the contrast gate and
  recorded by the appearance census; the keyboard-focus lift is driven (case 2).
- **Live capture** is not part of the pilot (the spec's acceptance); every view is a fixture.

## 6. Evidence at the pushed head

Every run below was made at the fix round's product files and tests, each file alone, in the foreground, through the
fleet's test slice (`ccrc test --local`), in this box's Chromium for the browser files.

**Red first** (measured on the base or before the rule existed). The proof file, run whole over the base's four product
files (`SessionHeader.tsx`, Refined's `SessionChrome.tsx`, `chat.css`, `overview.css`) in the fix round: 16 of 56 red, 40
green. The red: the metadata-sized and frame case (4: no group, so no frame), the label and divider cases (4), case (2)
(4: no group), case (4) (2) and case (5) (2). The green on the base are pins: the sixteen measured views, the title-edge
cases (section 2), cases (1) and (3) and the twelve card-open views. Also:

- `header.test.tsx`, `groups the header doors as one family, in order`: red on the base (no group).
- `overview-card.test.tsx`, `the Overview button is a door to toggle-overview, last of the header's doors…`: red with the
  door moved out of the group (below), in both skins; on the base there is no group to hold it.
- `console-spacing.browser.test.ts`: 8 cases red with the group's frame and no end margin (the last door 3 px in from the
  composer's edge), green once the frame was drawn in the header's padding.

**Unit suites** (pwa, each alone): `header` 110, `overview-card` 38, `refined-session` 10, `tap-targets` 108, `contrast` 383,
`hover-states` 42, `ui-package-boundary` 26, `role-census` 10, `shape-census` 7, `control-census`, `markup-census`,
`design-system-boundary`, and every pwa suite that reads the session header, `SessionChrome`, the card's sections or the
overview handle (41 suites): all green. The pwa tree scanners (81 suites), each alone: green. The pwa typecheck: clean.
The contrast gate (`design/contrast-check.mjs`): ALL PASS, 13104 pairs over every theme.

**Server guards** (each alone): `single-definition` 1785, `growth-check` 63 (3 skipped), `growth-caps` 12,
`deviation-refs` 35 (against `origin/main`), `anchors` 9, `citations` 4, `ci-ledger-guard` 32: all green. The pwa
`docs-scans` 199 and the ledger guard script: green.

**Browser files** (each alone, at the fix round's head):

| File | Tests |
|---|---|
| `session-polish` (new) | 56 of 56 |
| `session-header` | 88 of 88 |
| `overview-card` | 24 of 24 |
| `overview-phone` | 10 of 10 |
| `console-spacing` | 90 of 90 |
| `one-waiting-page` | 12 of 12 |
| `role-fact` | 66 of 66 |
| `refined-phone` | 61 of 61, three runs in a row (and three in a row before fix round 1, after one run with 1 red of 61 whose case was not captured; review 4645 ran it three times green too) |
| `instrument-desk` | 33 of 33 |
| `chat-width` | 46 of 46 |
| `chat-foot` | 22 of 22 |
| `helpers-rail` | 5 of 5 |
| `session-panel-words` | 26 of 26 |
| `archive-claims-sheet` | 32 of 32 |
| `model-sheet-labels` | 16 of 16 |
| `delegation-rows` | 76 of 76 |
| `lanes-row` | 89 of 89 |
| `ask-inline` | 500 of 500 (12 skipped) |
| `chat-history` | 46 of 46 |
| `session-timers` | 17 of 17 |

**One mutant per new rule** (at the first push; the crumb's and status words' size rules it also covered were replaced in
fix round 1 and are mutated in the next table), each on a scratch clone under the temp root (never this tree), each
killed:

| Rule removed or changed | Killed by |
|---|---|
| The group's `role` and name | `header`: `groups the header doors as one family, in order` |
| The family door's `border-color: transparent` | case (4), the disabled door |
| The family's hover lift | `ui-package-boundary` (2 cases) |
| The family's focus lift | `ui-package-boundary` |
| The group's `margin-block` | `the crumb and the status are metadata-sized…` (the group's margin box 50 px against a 44 px door) |
| The group's `margin-inline-end` | `console-spacing` (8 cases, measured before the rule existed) |
| The labels' `text-transform: none` | `labels overview sections in sentence case` |
| The labels' secondary ink | `labels overview sections in sentence case` |
| The one divider | `draws one divider after the doors section` and case (5) |
| The sheet's label ground | case (5), the labels on the sheet's ground (5 patches) |

**Fix round 1: one mutant per new assertion**, on the same scratch clone at the fix round's head, each killed:

| Mutant | Killed by |
|---|---|
| The overview door moved out of the group (F1) | `overview-card.test.tsx`'s door case (2, both skins) and case (2) (4) |
| Case (2) scrolls down instead of up (F2, test side) | case (2) (4: the transcript did not move) |
| The group's block margin at -5 px, the frame shorter than a door (F3) | the metadata-sized and frame case (4) |
| The group's border in `--edge-strong` (F3) | the metadata-sized and frame case (4) |
| The group's border 2 px wide (F3) | the metadata-sized and frame case (4) |
| The group's gap at `--sp-2` (F3) | the metadata-sized and frame case (4) |
| The family door resting on `--bg-page` (F4) | case (4) (2) |
| The labels' `letter-spacing: normal` removed (F5) | `labels overview sections in sentence case` (2) |
| The group laid out as a grid, its doors in a column (F7) | case (3) (4) |
| Two opening passes only (F9, test side) | the four Refined Phosphor 390 cases (the tool row left closed) |
| The header crumb at `--fs-meta` (item 8) | the metadata-sized case, Refined (2: 12 px) |
| The header crumb's rule removed (item 8) | the metadata-sized case, Instrument (2: the title's size) |
| The status words at `--fs-meta` (item 8) | the metadata-sized case, Refined (2: 12 px) |
| `OVERVIEW_COLUMN_MIN` moved to 2000 (F10) | the card-open views at 1440 (4: a float, not a column) |

Case (5) finds each skin's column boundary by measuring the pane: the first whole window whose pane is
`OVERVIEW_COLUMN_MIN` wide, checked again at that window and one pixel short of it (Refined's left side is not a fixed
width, so one window's measure is not enough), and it asserts the column at the boundary and the float one pixel short.
