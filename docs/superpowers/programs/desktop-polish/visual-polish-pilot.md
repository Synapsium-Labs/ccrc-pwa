# The console visual polish, its session-screen pilot (desktop polish wave 219)

The task note for wave 219, written by its worker for the coordinator to fold into the ledger. It covers Tasks 1 to 4 of
the plan `2026-12-01-console-visual-polish-pilot.md`, built against the spec
`2026-12-01-overlord-console-visual-polish-design.md`, both read from the read-only copies the brief named (they land on
`main` through their own docs pull requests). Base: `main` at `4b121bd650`, which holds wave D (#3969, the one-line
header). Each claim says whether it was **measured** on this branch or **inferred**.

## 1. What each task did

| Task | What it did |
|---|---|
| 1 | `pwa/browser/session-polish.browser.test.ts`, the pilot's proof file. `POLISH_FIXTURE` is one stress session in neutral names: a 96-character title (one hyphenated run, the hardest to fit), a 120-character project path, an actionable fault (a busy session at 95% context whose last turn boundary is three hours old reads `ctx 95% · stalled 3h`), an open PR, a transcript with a 300-column code block and an 80-line tool output (opened), and a 12-line composer draft. `measureSessionScreen` returns the header's height, the title's and the prose's left edges, every header door's box, whether the page scrolls sideways, and the fault's words. Sixteen views (320, 390, 768 and 1280; Refined and Instrument; Phosphor & Ink and light) assert only that the page never scrolls sideways; with `CCRC_SHOTS` each keeps a picture and the figures. The baseline was measured on the untouched base, before any product edit. |
| 2 | `HeaderDoors` (`pwa/src/session/SessionHeader.tsx`) draws the doors inside one group, `<div class="chat-head-actions" role="group" aria-label="Session actions">`: Terminal, the PR door, More, then the overview card's door (`OverviewToggle`, moved inside the group from each skin's header). Both skins' headers draw `HeaderDoors`, so Refined's `SessionChrome` only drops its own `OverviewToggle`. `esc` (Instrument, touch only) stays outside the group, the header's last child. Every door keeps its label, name, `data-command`, gate, order and 44 px target. In `chat.css`, inside the existing `@layer components` block: a door in the group rests on the header's surface in the secondary ink with no hairline of its own, and lifts to the raised ground and the primary ink on hover (where a pointer hovers) and on keyboard focus; the primitive's focus ring is unchanged. The group draws one `--edge-subtle` hairline at `--r-sm` with 2 px padding. `.chat-head .keycap:disabled` is unchanged. |
| 3 | `chat.css`: the crumb and the status line's words take the skin's metadata size (`--fs-meta`) under the title's `--fs-base`. `overview.css`, scoped to `.overview`: section labels drop their caps and tracking and take `--fs-meta`, medium, left-aligned, in the secondary ink (declared beside the page's ground at a desk and the sheet's on a phone); the section after the doors section (`data-section="overview"`) draws one `--edge-subtle` top border. Nothing outside `.overview` changes, so the Inspector rail's eyebrows keep their caps. |
| 4 | The plan's five Review Focus cases, three Task 3 cases and one pin per new rule (below), all in the proof file. |

## 2. Where the build departs from the plan, and why

- **The title was already on the prose edge from 900 (measured on the base).** Wave 182 gave the header the screen's one
  edge, `--chat-inset`, so at 900 and at 1280, in both skins, `titleLeft - proseLeft` is 0 on the untouched base. The
  plan's case `aligns the title with the prose edge at a desk` therefore passed on the base, not red; it is kept as a pin,
  and no CSS was written for it. Not measured and not changed: Refined at a window whose chat column passes its 1200 px
  cap (a column centred in a wider pane, from roughly 2000 px with the card's column open), where the transcript is
  centred and the header's title stays on the pane's edge (inferred from `--measure-chat` and wave 182's header rule).
  That is a decision the plan does not take, reported rather than built.
- **The status line keeps its own inks.** The plan gives `.chat-status` the secondary ink. Its words already carry their
  own inks: the status word says its state (busy, attention, dead) and the fault is the fleet row's marker ink, so a
  secondary ink on the container would paint nothing, and on the words it would fold the state into one grey. Only the
  size changed. The container's three declarations were also measured to move the shape census's clusters (a registered
  cluster lost `.chat-status` and an unregistered one formed), which is how this was found.
- **The header's only disabled door is `esc`.** Review Focus 4 names "Open PR with no PR"; the header draws the PR door
  enabled with no PR (phase `unchecked`) and never disabled (`PrKeycap`'s `aria-disabled` is the Inspector's, before the
  screen loads). Case (4) therefore uses an idle session on a touch screen, whose `esc` is disabled. Its ground is today's
  `:disabled` surface, which is also the family door's resting ground, so the plan's "a computed background different from
  an enabled door's" cannot hold without a transparent ground that only differs in the computed value. The case asserts
  what does differ: `esc` keeps its own `--edge-subtle` hairline and the disabled ink, and a family door has no hairline of
  its own and the secondary ink, so the two differ by more than colour.
- **The group's frame is drawn in the header's padding.** As first built, the group's 2 px padding and hairline added 6 px
  to Instrument's phone header (measured: 159 to 165 at 320, 140.25 to 146.25 at 390, 121.5 to 127.5 at 768) and moved the
  last door 3 px in from the composer's right edge, which `console-spacing` reds (measured: 8 cases). A negative block
  margin and a negative end margin of 3 px keep the group's margin box at the doors' height and the last door on that
  edge, with the frame just outside it.
- **Five census entries, in two test files the plan does not list.** `ui-package-boundary.test.ts`'s appearance census
  records the family's three keycap rules (`.chat-head-actions .keycap`, its hover and its focus) beside the header's
  existing keycap grounds, for the reason that census already gives: a keycap is skinned by where it sits, and the rules
  stay in the sheet the contrast gate reads. `role-census.test.ts` registers the crumb's rule and the status line's rule as
  readers of the metadata role.
- **Review Focus 2 measures the ring's contrast itself.** The gate measures the accent ring on the page's ground; the
  header's doors draw it over the header's surface, so case (2) computes that ratio in the browser and requires 3:1.

## 3. Baseline and after, per view

Measured by `measureSessionScreen` over `POLISH_FIXTURE`, in this box's Chromium: the baseline on the untouched base
before any product edit, the after at the pushed head. Height is `.chat-head`'s border box in CSS px; the edge is
`titleLeft - proseLeft`; the doors' right is the last door's right edge; the span runs from the first door's left edge to
the last door's right edge. No view scrolls the page sideways, before or after. Every door is 44 px tall, before and after.

| View | Height before | Height after | Change | Edge before / after | Doors | Doors' right before / after | Span before / after |
|---|---|---|---|---|---|---|---|
| refined, phosphor, 320 | 342.8 | 345.8 | +3 | +44 / +44 | 3 | 308 / 308 | 148.2 / 140.2 |
| refined, phosphor, 390 | 190.55 | 192.55 | +2 | +44 / +44 | 3 | 378 / 378 | 148.2 / 140.2 |
| refined, phosphor, 768 | 102.55 | 103.55 | +1 | +44 / +44 | 3 | 692 / 692 | 148.2 / 140.2 |
| refined, phosphor, 1280 | 83.8 | 84.8 | +1 | 0 / 0 | 4 | 1264 / 1264 | 360.7 / 348.7 |
| refined, light, 320 | 342.8 | 345.8 | +3 | +44 / +44 | 3 | 308 / 308 | 148.2 / 140.2 |
| refined, light, 390 | 190.55 | 192.55 | +2 | +44 / +44 | 3 | 378 / 378 | 148.2 / 140.2 |
| refined, light, 768 | 102.55 | 103.55 | +1 | +44 / +44 | 3 | 692 / 692 | 148.2 / 140.2 |
| refined, light, 1280 | 83.8 | 84.8 | +1 | 0 / 0 | 4 | 1264 / 1264 | 360.7 / 348.7 |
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
- **Refined's header is 1 to 3 px taller (a finding, not a better measure).** Refined's `--fs-meta` is 12 px, one step
  above the 11 px its status line used, so the status words grow by a pixel and, where the title wraps, a line's worth
  adds up (+3 at 320, where the title takes six lines). Its crumb keeps 11 px: Refined draws it by its own rule
  (`.ref-session-crumb`, `refined.css`, `--fs-2xs`), which is outside this pilot's files and was left as it is. Keeping
  Refined's height would mean taking its status words back to `--fs-2xs`, a size outside the metadata role the plan names.
- **The doors take less room** (measured): the family's span is 8 px narrower on a phone and 12 px narrower at 1280, its
  gap 4 px inside the group instead of the header's 8, with the last door on the same right edge as before.
- **The edge**: 0 from 900 before and after; below 900 the phone layouts keep their own edges (Refined's title sits after
  Back, Instrument's under it on the header's phone pad), which the plan does not change.
- **The header ceilings stay as pinned**: `session-header`'s Instrument cases at 1280 and 900 pass at the pushed head
  (65.5 and 84 px), and no pinned figure in any browser file was raised.

## 4. Pictures (kept under the worker's temp root, never committed)

Two sets of sixteen, the same names in each, one before (the untouched base) and one after (the pushed head), from
`POLISH_FIXTURE` only, written by the proof file under `CCRC_SHOTS`:

`polish-refined-phosphor-320.png`, `polish-refined-phosphor-390.png`, `polish-refined-phosphor-768.png`,
`polish-refined-phosphor-1280.png`, `polish-refined-light-320.png`, `polish-refined-light-390.png`,
`polish-refined-light-768.png`, `polish-refined-light-1280.png`, `polish-instrument-phosphor-320.png`,
`polish-instrument-phosphor-390.png`, `polish-instrument-phosphor-768.png`, `polish-instrument-phosphor-1280.png`,
`polish-instrument-light-320.png`, `polish-instrument-light-390.png`, `polish-instrument-light-768.png`,
`polish-instrument-light-1280.png`, and beside each set its figures, `polish-figures.json`.

## 5. Not measured, and why

- **The overview card is not pictured.** At 320 to 1280 the card is closed on arrival (a sheet below 900, a closed float at
  1280, where the pane is narrower than `OVERVIEW_COLUMN_MIN`), so the sixteen pictures show the header and the
  transcript. The card's new labels and divider are measured instead, in Phosphor & Ink only: the label and divider cases
  at 1440 in both skins, and case (5) at 1440 (column), 1100 (float), 390 (sheet, opened from the handle), the column
  boundary and one pixel short of it (the window whose pane is `OVERVIEW_COLUMN_MIN`, derived per skin), and 900 and 899.
  The light theme's card is not measured; its labels' ink is gated by the contrast gate in every theme.
- **Themes other than Phosphor & Ink and light** are not laid out: the change adds no theme-specific rule, and the contrast
  gate measures every new ink and ground pair in every theme (ALL PASS).
- **Enlarged text** is measured at 1280 only (case 3, root font size 200%), not on a phone.
- **Refined past its 1200 px column** (a window of roughly 2000 px or more with the card's column open): not measured;
  the header's title stays on the pane's edge while the transcript is centred (section 2).
- **Pointer hover** is not driven in the browser: the hover lift's ground and ink pair are measured by the contrast gate and
  recorded by the appearance census; the keyboard-focus lift is driven (case 2).
- **Live capture** is not part of the pilot (the spec's acceptance); every view is a fixture.

## 6. Evidence at the pushed head

Every run below was made at the final product files of this branch, each file alone, in the foreground, through the
fleet's test slice (`ccrc test --local`), in this box's Chromium for the browser files.

**Red first** (measured on the base or before the rule existed):

- `header.test.tsx`, `groups the header doors as one family, in order`: red on the base (no group).
- `session-polish.browser.test.ts`, `labels overview sections in sentence case` and `draws one divider after the doors
  section`: red at 1440 in both skins before the `overview.css` rules.
- `console-spacing.browser.test.ts`: 8 cases red with the group's frame and no end margin (the last door 3 px in from the
  composer's edge), green once the frame was drawn in the header's padding.
- `aligns the title with the prose edge at a desk` was green on the base (section 2), so it is a pin, not a red-first case.

**Unit suites** (pwa, each alone): `header` 110, `refined-session` 10, `tap-targets` 108, `contrast` 383, `hover-states`
42, `ui-package-boundary` 26, `role-census`, `shape-census` 7, `control-census`, `markup-census`,
`design-system-boundary`, and every pwa suite that reads the session header, `SessionChrome`, the card's sections or the
overview handle (41 suites): all green. The pwa tree scanners (81 suites), each alone: green. The pwa typecheck: clean.
The contrast gate (`design/contrast-check.mjs`): ALL PASS, 13104 pairs over every theme.

**Server guards** (each alone): `single-definition` 1785, `growth-check` 63 (3 skipped), `growth-caps` 12,
`deviation-refs` 35 (against `origin/main`), `anchors` 9, `citations` 4, `ci-ledger-guard` 32: all green.

**Browser files** (each alone, at the final product files):

| File | Tests |
|---|---|
| `session-polish` (new) | 44 of 44 |
| `session-header` | 88 of 88 |
| `overview-card` | 24 of 24 |
| `overview-phone` | 10 of 10 |
| `console-spacing` | 90 of 90 |
| `one-waiting-page` | 12 of 12 |
| `role-fact` | 66 of 66 |
| `refined-phone` | 61 of 61, three runs in a row; one earlier run had 1 red of 61, whose case was not captured |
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

**One mutant per new rule**, each on a scratch clone under the temp root (never this tree), each killed:

| Rule removed or changed | Killed by |
|---|---|
| The group's `role` and name | `header`: `groups the header doors as one family, in order` |
| The family door's `border-color: transparent` | case (4), the disabled door |
| The family's hover lift | `ui-package-boundary` (2 cases) |
| The family's focus lift | `ui-package-boundary` |
| The group's `margin-block` | `the crumb and the status are metadata-sized…` (the group's margin box 50 px against a 44 px door) |
| The group's `margin-inline-end` | `console-spacing` (8 cases, measured before the rule existed) |
| The crumb's `--fs-meta` | `the crumb and the status are metadata-sized…`, Instrument |
| The status words back to `--fs-2xs` | `the crumb and the status are metadata-sized…`, Refined |
| The labels' `text-transform: none` | `labels overview sections in sentence case` |
| The labels' secondary ink | `labels overview sections in sentence case` |
| The one divider | `draws one divider after the doors section` and case (5) |
| The sheet's label ground | case (5), the labels on the sheet's ground (5 patches) |

Case (5) finds each skin's column boundary by measuring the pane: the first whole window whose pane is
`OVERVIEW_COLUMN_MIN` wide, checked again at that window and one pixel short of it (Refined's left side is not a fixed
width, so one window's measure is not enough), and it asserts the column at the boundary and the float one pixel short.
