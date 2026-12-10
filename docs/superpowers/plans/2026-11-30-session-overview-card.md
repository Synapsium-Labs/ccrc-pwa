# Session overview card: implementation plan (2026-11-30)

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (or superpowers:executing-plans)
> to carry this plan out task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put every session fact in one overview card: a column beside the chat where the session pane is 1040 px or
wider (folded to a rail for the visit on the Overview button or `i`), a floating card at narrower desks, and a sheet
from a handle above the composer on a phone, in both skins. The header keeps crumb, title, status and clock, one fault
marker, and the Terminal / Open PR / More / Overview doors. The landing line moves into the card. A later epic makes the
left panel programme-first.

**Architecture:** The card is built from the Inspector's shared sections (`pwa/src/inspector/`) plus three new ones
(Overview doors, Session, Programme) and Landing, and it mounts INSIDE `SessionScreen`, in the session pane
(`main#content`), not in the frame's `<aside>`. That one choice answers the spec's Instrument question (section 2.5): both
skins' detail track is a plain `minmax(0, 1fr)` (`skins/instrument/instrument.css:13`, `:70`; `skins/refined/refined.css:196`,
`:228`), so a grid inside the pane gives Instrument the column with no frame change, and the pane's own width (measured,
not the window's) is what decides the placement. One pure decider (`overviewPlacement`) turns the desk query and the
measured pane width into `column | float | sheet`; L4 parts act on it. The Session and Programme sections render the
header's own view (`useSessionHeaderView`, `sessionFacts`), so no fact gains a second reader and nothing new is fetched,
except the landing line, whose existing poll moves with it.

**Tech stack:** React 19, TypeScript, `@ccrc/ui` (consumed as source), vaul `Sheet`, vitest + jsdom, vitest browser mode.

**Spec:** `docs/superpowers/specs/2026-11-29-session-overview-card-design.md` (approved 2026-11-30).

**Read the code at `origin/main`.** The workspace branch this plan was drafted on is a week behind `main`; every line
number below was read at `origin/main` 1d089beb23 (`git show origin/main:<path>`). Re-measure before editing.

---

## Global constraints

- **Rings.** New pure modules are L1 and import no React, no DOM, no store: `inspector/overviewPlacement.ts`,
  `inspector/overviewWords.ts`, and the additions to `fleet/sessionFacts.ts` and `fleet/landingLineView.ts`. Components,
  hooks and the measuring hook are L4. Decide in L1, act in L4: no width threshold, row limit or pull distance is
  written in a component.
- **One reader per fact.** The card's Session and Programme sections draw from the `SessionHeaderView` and the
  `SessionFactSet` that `SessionScreen` already builds (`screens/SessionScreen.tsx:587-602`). Never recompute a fact from
  the row in a section.
- **One instance per width.** Tasks, mail and helpers are mounted once at any width: in the card where it holds them, in
  the chat's strips otherwise (today's rule, `SessionScreen.tsx:582-586`, generalised; never two copies).
- **Consolidate.** Extend the owners named in each task: `InspectorSection`, `HeaderChips`, `SessionDetails`,
  `SessionMeta`'s marker, `LandingLine` + `useLandingLines`, `useMeasuredColumn`, the command target slot, `Sheet`.
  No parallel inspector, header model, poll or media hook.
- **Single-source values** (`OVERVIEW_COLUMN_MIN`, `OVERVIEW_ROWS`, `PULL_OPEN_PX`, the door ids the Overview section
  shows) are each written once and derived everywhere else; a CSS width that must match one is pinned by a census case
  (`test/skin-axis-census.test.ts` is the precedent for `RUN_COLUMN`).
- **Guards ship with a red test**: each "never" below (Escape never interrupts while a floating card takes it, a click
  in the chat is never swallowed, strips never mount twice, the header draws no chip rail) has a case measured red with
  the guard removed, before it is green.
- **Moves are characterised first.** A move commit changes only imports in its test; a behaviour change is its own commit.
- **Public repo.** Fixtures use neutral names (`lane-a`, `project-a`, `ws-a`). No hosts, people or absolute paths.
- **Every tree edit through the file tools.** No scripted rewrites.
- **Tests:** from `pwa/`, `ccrc test --local -- npx vitest run --maxWorkers=2 test/<file>`; browser files
  `ccrc test --local -- npx vitest run --config vitest.browser.config.ts browser/<file>`. Browser files run for real
  only in the merge queue: run the wave's browser files locally before wave-done, and say in the PR that the queue is
  their arbiter.
- **Deviations:** a deviation found while building is written `D-TBD-<slug>` and reported to the coordinator, who has
  the number issued. Never write a D-number you were not issued.
- **No server, agent, `ccd` or `shared/` change in waves A to F.** The left-panel epic may need one (open question 6).

## Review focus

1. Placement: the decider's three answers at 899/900/1039/1040 px of PANE width, re-measured when the left panel or the
   window changes, and the column re-opened on every session open.
2. Keyboard and focus: `i` in both skins; Escape closes a floating card before `useEscapeInterrupt` can read it; focus
   returns to the Overview button, never to `<body>`.
3. Click-through: a click in the chat closes a floating card AND still does what it does (no scrim, no
   `preventDefault`).
4. No duplication: strips once per width; no fact drawn by a second derivation; the landing line polled once per project.
5. Both skins, light and dark; the phone's composer reachable and never covered by the handle.
6. Landmarks: the card is a `<section aria-label="Overview">` inside `main` (an `<aside>` nested in `main` fails axe's
   `landmark-complementary-is-top-level`).

## Waves

| Wave | One PR | Mergeable because |
|---|---|---|
| A | The card's sections: counts, show more, Overview doors, Session, Programme | new components with their own suites; nothing mounted yet |
| B | The card placed at a desk: measurement, column + fold, float, `toggle-overview`, Escape, click-through; Refined's rail unplaced | replaces the rail; header still carries every fact |
| C | The phone: handle above the composer, tap or pull, the sheet | additive below 900 |
| D | The header slims to one line, with the row's fault marker | the card now holds every fact at every width |
| E | The landing line moves from the project card into the card | one poll moves, one surface leaves |
| F | The Inspector's remnants retire: choice, storage key, frame slot, CSS tracks | dead code after B |
| H | The card folds like the reference: headings fold sections, remembered; doors and list rows as one-line rows; See all; the card as a panel (spec 2.7, the operator 2026-12-02) | presentation of the card's own sections; no fact, route or fetch changes |
| G1-G3 | Later epic: a programme-first left panel | after A-F, on its own approval |

---

## Wave A: the card's sections

### Task A1: section frame with a count and "show N more"

**Files:** create `pwa/src/inspector/overviewWords.ts`; modify `pwa/src/inspector/InspectorSection.tsx` (14 lines, read
whole), `TasksSection.tsx` (`TasksBody`, lines 24-54), `MailSection.tsx` (`MailBody`, 13-21), `HelpersSection.tsx`
(`HelpersBody`, 38-46); test `pwa/test/inspector.test.tsx` (extend) and new `pwa/test/overview-words.test.ts`.

**Interfaces:**
```ts
// overviewWords.ts (L1)
export const OVERVIEW_ROWS = 5;
export interface ShownRows { readonly shown: number; readonly more: number }
export function shownRows(total: number, expanded: boolean, limit?: number): ShownRows;
export function moreLabel(more: number): string;           // "show 3 more"
// InspectorSection.tsx
export function InspectorSection(props: { id: string; title: string; count?: number; children?: ReactNode }): ReactNode;
export function ShowMore(props: { more: number; expanded: boolean; onToggle: () => void; controls: string }): ReactNode;
```

- [ ] Write the failing cases: `shownRows(0..12)` at and around `OVERVIEW_ROWS`; a section heading carries its count
  ("Tasks 7") as text a screen reader hears; Tasks with 7 rows draws 5 and "show 2 more", which expands to 7 and back
  (`aria-expanded`, `aria-controls`); Mail sliced the same way (`MailStrip` gets the slice); Helpers slices `view.main`
  only (`HelpersPanel` already folds `finished`); a section with nothing still renders nothing (today's D-6334 cases
  in `inspector.test.tsx` stay green).
- [ ] Run, expect red: `ccrc test --local -- npx vitest run --maxWorkers=2 test/overview-words.test.ts test/inspector.test.tsx`
- [ ] Implement. Expansion is local `useState` per section; the slice is `shownRows`', never a literal.
- [ ] Run green, plus `test/helpers-section.test.tsx` and `test/mail-strip.test.tsx`.
- [ ] Commit: `feat(pwa): inspector sections show a count and fold past five rows`.

### Task A2: split the header's chips into status and facts (a move)

**Files:** modify `pwa/src/session/SessionHeader.tsx` (`HeaderChips`, lines 224-307); test `pwa/test/header.test.tsx`,
`pwa/test/refined-session.test.tsx` (unchanged: characterisation).

**Interfaces:**
```ts
export function HeaderStatus(props: { view: SessionHeaderView }): ReactNode;      // lines 238-254 today
export function SessionFactChips(props: { view: SessionHeaderView; beforeDetails?: ReactNode; afterDetails?: ReactNode;
  details?: boolean }): ReactNode;                                                 // lane .. details, lines 256-304
```
- [ ] `HeaderChips` becomes `<HeaderStatus/>{afterStatus}<SessionFactChips …/>`; markup and order identical.
- [ ] Run `test/header.test.tsx test/refined-session.test.tsx test/session-header-view.test.ts test/card-header-facts.test.tsx`: green with no test edit.
- [ ] Commit: `refactor(pwa): HeaderChips splits into HeaderStatus and SessionFactChips`.

### Task A3: the Overview doors, Session and Programme sections

**Files:** create `pwa/src/inspector/OverviewDoorsSection.tsx`, `SessionSection.tsx`, `ProgrammeSection.tsx`; modify
`pwa/src/session/SessionDetails.tsx` (`SessionDetails`, lines 99-169), `pwa/src/inspector/overviewWords.ts`; test new
`pwa/test/overview-sections.test.tsx`, extend `pwa/test/header-details-facts.test.tsx`.

**Interfaces:**
```ts
// overviewWords.ts
export const OVERVIEW_DOOR_IDS = ['session-docs', 'open-history', 'session-browser'] as const;
export function overviewDoors(menu: readonly SessionMenuEntry[]): readonly SessionMenuEntry[]; // view.menu, filtered, in that order
// sections take the view the screen already built; they read no store
export function OverviewDoorsSection(props: { view: SessionHeaderView }): ReactNode;
export function SessionSection(props: { view: SessionHeaderView }): ReactNode;   // SessionFactChips + SessionDetails
export function ProgrammeSection(props: { view: SessionHeaderView }): ReactNode; // SessionCoordination + GoalsDoor
// SessionDetails gains where it is drawn
export function SessionDetails(props: { facts: SessionFactSet; coordination: Coordination | null; placement?: 'header' | 'card' }): ReactNode;
```
- [ ] Failing cases: the doors are exactly `overviewDoors(view.menu)` (Docs only when `sessionMenu` offers it,
  `sessionMenu.ts:45`), each a `commandDoor` of its id, Terminal never among them; Session draws lane, restart, repo,
  archived, model and effort doors, branch, and the details rows in full at a phone width too (`placement="card"`: no
  "details" door, no lifted glance, `SessionDetails.tsx:138-158`); Programme draws the coordination line and the Goals
  door from `view.goals` and nothing for a session in no programme; every fact `headerFacts(f)` lists appears in the
  three sections together (a new `card-header-facts`-style case over the card, both skins' fixtures).
- [ ] Run red: `ccrc test --local -- npx vitest run --maxWorkers=2 test/overview-sections.test.tsx test/header-details-facts.test.tsx`
- [ ] Implement. `SessionSection` passes `details` to `SessionFactChips` through `SessionDetails placement="card"`.
- [ ] Run green, plus `test/header.test.tsx` (the header is unchanged in this wave).
- [ ] Commit: `feat(pwa): Overview, Session and Programme sections for the overview card`.

### Task A4: the card body in the spec's order

**Files:** create `pwa/src/inspector/OverviewSections.tsx`; modify `pwa/src/inspector/InspectorSections.tsx` (lines
19-31); test `pwa/test/overview-sections.test.tsx`.

**Interfaces:** `export function OverviewSections(props: { view: SessionHeaderView; landing?: ReactNode }): ReactNode;`
Order: Overview doors, Session, Programme, PR, `landing` slot (filled in wave E), Tasks, Mail, Helpers, Routing, Lane,
History.
- [ ] Failing case: section `data-section` order equals the list above for a fixture with every section present; with
  none present only Overview doors, Session and History draw.
- [ ] Implement; `InspectorSections` stays exported until wave F (the rail still uses it).
- [ ] Run green; commit `feat(pwa): OverviewSections composes the card in the spec's order`.

---

## Wave B: the card placed at a desk

### Task B1: measure an element by a namer (a move), and the placement decider

**Files:** create `pwa/src/lib/useMeasured.ts`, `pwa/src/inspector/overviewPlacement.ts`; modify
`pwa/src/screens/runColumn.ts` (`useMeasuredColumn`, lines 19-33); test `pwa/test/run-column.test.ts` (unchanged), new
`pwa/test/overview-placement.test.ts`, extend `pwa/test/skin-axis-census.test.ts`.

**Interfaces:**
```ts
// lib/useMeasured.ts (L4): one ResizeObserver; null until measured or without ResizeObserver
export function useMeasured<T>(ref: RefObject<HTMLElement | null>, read: (width: number) => T): T | null;
// screens/runColumn.ts
export function useMeasuredColumn(ref: RefObject<HTMLElement | null>): ColumnName | null; // = useMeasured(ref, columnName)
// overviewPlacement.ts (L1)
export const OVERVIEW_COLUMN_MIN = 1040;
export const OVERVIEW_FLOAT_WIDTH = 320;
export type OverviewPlacement = 'column' | 'float' | 'sheet';
export function overviewPlacement(desk: boolean, paneWidth: number | null): OverviewPlacement; // !desk: sheet; unmeasured: float
export function overviewOpensOn(placement: OverviewPlacement): boolean;     // column: true; float, sheet: false
export function overviewHoldsStrips(placement: OverviewPlacement): boolean; // column, float: true; sheet: false
```
- [ ] Move commit first: `useMeasuredColumn` delegates to `useMeasured`; `run-column.test.ts` green untouched.
- [ ] Failing cases for the decider at 899, 900, 1039, 1040 and null; a census case that every `@container overview`
  or `min-width` the card's CSS writes equals `OVERVIEW_COLUMN_MIN` or `OVERVIEW_FLOAT_WIDTH`.
- [ ] Implement; run `test/overview-placement.test.ts test/run-column.test.ts test/skin-axis-census.test.ts` green.
- [ ] Commits: `refactor(pwa): useMeasured owns the element observer` then `feat(pwa): overviewPlacement decides column, float or sheet`.

### Task B2: the toggle-overview command and the Overview button

**Files:** create `pwa/src/inspector/overviewTarget.ts` (the slot code moves from `inspectorShown.ts:80-98`),
`pwa/src/inspector/OverviewToggle.tsx` (from `InspectorToggle.tsx`); modify `pwa/src/command/registry.ts` (lines 46-48,
59-62), `pwa/src/command/commands.ts` (lines 178-187), `pwa/src/command/CommandLayer.tsx` (line 146); test
`pwa/test/command-layer.test.tsx`, `pwa/test/command-registry.test.ts`.

**Interfaces:**
```ts
export interface OverviewCommandTarget { placement: OverviewPlacement; open: boolean; toggle: () => void }
// registry ctx field `overview: OverviewCommandTarget | null` replaces `inspector`; command id `toggle-overview`, keys ['i'],
// title 'Show or hide the overview'
export function useOverviewCommandTarget(): OverviewCommandTarget | null;
export function usePublishOverviewTarget(next: OverviewCommandTarget | null): void;
export function OverviewToggle(): ReactNode; // Keycap, aria-label "Overview", aria-expanded={open}, aria-controls=OVERVIEW_ID, aria-keyshortcuts "i"
```
- [ ] Failing cases: `i` runs the published target's toggle in both skins' frames; no target (off a session route)
  offers no command and `i` does nothing; the toggle mounts only while a target is published.
- [ ] Implement; `InspectorRail` publishes nothing from here on (it is unplaced in B3).
- [ ] Run `test/command-layer.test.tsx test/command-registry.test.ts`; commit `feat(pwa): toggle-overview replaces toggle-inspector`.

### Task B3: the card in the session pane: column and fold

**Files:** create `pwa/src/inspector/OverviewCard.tsx`, `pwa/src/inspector/overview.css`; modify
`pwa/src/screens/SessionScreen.tsx` (return block 604-852; strips rule 582-586 and 749-766),
`pwa/src/skins/refined/parts.tsx` (`Inspector: InspectorRail` → `null`), `pwa/src/skins/refined/SessionChrome.tsx`
(`InspectorToggle` → `OverviewToggle`), `pwa/src/session/SessionHeader.tsx` (`SessionHeader` places `OverviewToggle`
after `HeaderDoors`); test new `pwa/test/overview-card.test.tsx`, update `pwa/test/refined-session.test.tsx`,
`pwa/test/skin-switch.test.tsx`.

**Interfaces:**
```ts
export const OVERVIEW_ID = 'overview';
export function OverviewCard(props: { inputs: SessionHeaderProps; placement: OverviewPlacement }): ReactNode;
```
- `SessionScreen` wraps `.chat` in `<div className="session-pane" ref={paneRef} data-overview={placement}>` inside
  `SessionFlows`, measures it with `useMeasured(paneRef, (w) => w)`, and renders `<OverviewCard key={id} …/>` as the
  pane's second keyed child. `key={id}` is what makes the fold last one visit: the next session mounts it open again.
- The column is full height beside `.chat` (header included), 320 px; folded it is a narrow rail holding the unfold
  door. It publishes `{ placement, open, toggle }`.
- Strips: `overviewHoldsStrips(placement)` replaces `inspectorHoldsStrips`, so from this wave they leave the chat at
  every desk width.
- [ ] Failing cases: at a measured pane of 1040 the card is open on mount, `i` folds it to the rail and unfolds it, a
  new session id opens it again; the strips render in the chat at a phone width only and the card holds them at 900+;
  nothing is stored (`localStorage` untouched); Refined's frame has an empty `<aside>` (`data-inspector="none"`);
  `skin-switch` keeps the composer node and its text across a switch with the pane wrapper in place.
- [ ] Implement. `.session-pane` is a grid (`minmax(0, 1fr) auto`) that fills `.shell-detail` as `.chat` does today
  (`styles/shell.css:404`); the card scrolls itself.
- [ ] Run `test/overview-card.test.tsx test/refined-session.test.tsx test/skin-switch.test.tsx test/inspector.test.tsx`.
- [ ] Commit: `feat(pwa): the overview card opens as a column beside the chat`.

### Task B4: the floating card at 900-1039

**Files:** modify `pwa/src/inspector/OverviewCard.tsx`, `overview.css`, `pwa/src/screens/SessionScreen.tsx` (publish the
header's height as `--session-head-h` with the observer pattern at lines 311-323); test `pwa/test/overview-card.test.tsx`,
`pwa/test/session-screen-refusals.test.tsx` (Escape cases).

- Float: 320 px, absolutely placed under the header, its max height leaving `--composer-h` clear, closed on mount.
  Opens on the button or `i`; closes on the button, `i`, Escape, and a pointer down in `.chat`.
- Escape: a window `keydown` listener in the CAPTURE phase, mounted only while the float is open, calls
  `preventDefault()` and closes; `useEscapeInterrupt` already skips a prevented event (`useEscapeInterrupt.ts`, the
  `e.defaultPrevented` check), so the hook is not touched. Focus then moves to `[data-command='toggle-overview']`, else
  `focusShownLandmark()` (`skins/frame.tsx:67-72`).
- Click-through: a capture `pointerdown` on `.chat` closes the card and never prevents or stops the event.
- [ ] Failing cases (each measured red with its guard removed): Escape with the float open and the session busy closes
  the card and does NOT call `onInterrupt`; with the float closed Escape still interrupts; a click on a transcript
  button closes the card AND runs the button's handler; hover over the header opens nothing; focus lands on the
  Overview button after Escape.
- [ ] Implement; run the two files; commit `feat(pwa): the overview card floats over the chat below 1040`.

### Task B5: browser proof at desk widths

**Files:** create `pwa/browser/overview-card.browser.test.ts`; update `pwa/browser/chat-width.browser.test.ts`,
`helpers-rail.browser.test.ts`, `session-panel-words.browser.test.ts`, `delegation-rows.browser.test.ts` (each reads the
rail or `data-inspector` today).
- [ ] Cases at 900, 1280, 1440 and 1920 px windows, both skins, light and dark: placement as the decider says for the
  measured pane; the column open on every session open; the float never covers the composer and the chat's width does
  not change when it opens; resizing the left panel's track re-places the card live.
- [ ] Run locally: `ccrc test --local -- npx vitest run --config vitest.browser.config.ts browser/overview-card.browser.test.ts`
- [ ] Commit: `test(pwa): overview card placement in a browser`.

---

## Wave C: the phone

### Task C1: the handle and the pull decider

**Files:** create `pwa/src/inspector/OverviewHandle.tsx`; modify `pwa/src/inspector/overviewPlacement.ts`,
`pwa/src/screens/SessionScreen.tsx` (a keyed `overview-handle` child between `strips` and `composer`, lines 749-771),
`overview.css`; test `pwa/test/overview-placement.test.ts`, new `pwa/test/overview-handle.test.tsx`.

**Interfaces:**
```ts
export const PULL_OPEN_PX = 32;
export function pullOpens(startY: number, nowY: number): boolean;   // an upward pull of PULL_OPEN_PX or more
export function OverviewHandle(props: { open: boolean; onOpen: () => void; label: string }): ReactNode; // a button, 44 px tall
```
- [ ] Failing cases: `pullOpens` at 31/32/33 px and downward; a tap opens; a pointer pull past the threshold opens; the
  handle renders only for `placement === 'sheet'`, and the composer keeps its node (keyed order unchanged around it).
- [ ] Implement with pointer events and `setPointerCapture`; run; commit `feat(pwa): a handle above the composer opens the overview`.

### Task C2: the sheet

**Files:** modify `pwa/src/inspector/OverviewCard.tsx` (the `sheet` placement renders `@ccrc/ui`'s `Sheet` with
`title="Overview"` around `OverviewSections`); test `pwa/test/overview-card.test.tsx`, new
`pwa/browser/overview-phone.browser.test.ts`; update `pwa/browser/refined-phone.browser.test.ts`.
- The sheet is the existing bottom sheet: a pull down on its grabber or the scrim closes it (vaul's drag, enabled below
  900 by `Sheet`, `primitives/sheet.tsx`), and so does a tap on the handle; `i` toggles it too. See open question 2 on
  whether the composer must stay usable while it is open.
- [ ] Failing cases: tap opens the sheet with the same sections in the same order as the column; closing returns focus
  to the handle; strips stay in the chat below 900; the browser file at 390 px opens and closes by tap and by pull and
  checks the composer is on screen and focusable once the sheet is closed.
- [ ] Implement; run both; commit `feat(pwa): the overview card opens as a sheet on a phone`.

---

## Wave D: the header slims to one line

### Task D1: the fault marker the row already chooses

**Files:** modify `pwa/src/fleet/SessionMeta.tsx` (the private `Marker`, lines 79-91, and the row's branch at
162-165), `pwa/src/session/sessionHeaderView.ts` (`SessionHeaderView`, lines 84-104; builder 240-343); test
`pwa/test/session-header-view.test.ts`, `pwa/test/card-header-facts.test.tsx`.

**Interfaces:**
```ts
// SessionMeta.tsx: the row's own marker cell, now shared
export function CardMarker(props: { facts: SessionFactSet }): ReactNode; // spawn chip or Marker, from cardFacts(f).marker
// SessionHeaderView gains
fault: Fact | null;  // exactly cardFacts(facts).marker; null before the first fleet frame
```
- [ ] Failing cases: for every `MARKER_ORDER` key the header's `fault` equals the row's `cardFacts(f).marker` (one
  fixture per key), and the rendered header cell equals the rendered row cell's text and `data-marker`.
- [ ] Implement (the row switches to `CardMarker` in the same commit: one renderer); run; commit
  `feat(pwa): the session header shows the row's attention marker`.

### Task D2: one header line in both skins

**Files:** modify `pwa/src/session/SessionHeader.tsx` (`SessionHeader`, 336-365: drop `HeaderCoordination`, the
`chat-meta` row and `HeaderGoalsKey`; place `HeaderStatus` and `CardMarker` after the title),
`pwa/src/skins/refined/SessionChrome.tsx` (drop `ref-chip-rail`, put status and marker on the title row),
`pwa/src/session/sessionHeaderView.ts` (`goals` loses `slot`; delete `GoalsSlot`, line 114, and the `desk` input),
`pwa/src/session/SessionDetails.tsx` (delete the `placement="header"` arm: the phone door and the lifted glance),
`chat.css` / `refined.css` (dead chip-rail rules); test `pwa/test/header.test.tsx`, `pwa/test/refined-session.test.tsx`,
`pwa/test/session-header-view.test.ts`, `pwa/test/card-header-facts.test.tsx`, `pwa/test/header-details-facts.test.tsx`.
- [ ] Failing cases, both skins: the header holds crumb, title, status word and clock, the fault, Terminal, Open PR
  (only with `hasPrCap`), More, Overview, and `esc` where no Escape key exists; no `.chat-meta`, `.ref-chip-rail`,
  `.chat-facts`, coordination line or Goals key; `card-header-facts`' rendered half now asserts the row's facts appear
  in header ∪ overview card (the superset rule, retargeted, not dropped).
- [ ] Implement; run all five files.
- [ ] Commit: `feat(pwa): the session header keeps one line; facts live in the overview card`.

### Task D3: browser proof and the retired height test

**Files:** update `pwa/browser/session-header.browser.test.ts` (before and after screenshots, both skins, 390/900/1440);
delete `pwa/browser/goals-door-height.browser.test.ts` (it measures a door the header no longer holds: say so in the
commit body; the Goals door's own case is in `overview-sections.test.tsx`).
- [ ] Run locally; commit `test(pwa): one-line session header in a browser`.

---

## Wave E: the landing line moves into the card

### Task E1: this session's PR in the line

**Files:** modify `pwa/src/fleet/landingLineView.ts` (near `LandingRow`, line 99), `pwa/src/fleet/LandingLine.tsx`
(`LandingLineProps`, lines 42-49); test `pwa/test/landing-line-view.test.ts`, `pwa/test/landing-line.test.tsx`.

**Interfaces:**
```ts
export function landingRowOfPr(card: LandingLineCard, pr: number | null): LandingRow | null; // L1
// LandingLineProps gains
mine?: number | null;   // the open session's PR: its row is marked data-mine and its role read out first in the summary
```
- [ ] Failing cases: the session's PR found, absent, null; the row marked and its role spoken; no `mine` draws as today.
- [ ] Implement; run; commit `feat(pwa): the landing line marks the open session's PR`.

### Task E2: the Landing section

**Files:** create `pwa/src/inspector/LandingSection.tsx`; modify `pwa/src/inspector/OverviewCard.tsx` (fill the
`landing` slot); test new `pwa/test/overview-landing.test.tsx`.

**Interfaces:** `export function LandingSection(props: { project: string; pr: number | null }): ReactNode;` It reads
`useLandingLines({ projects: [project] })` (`fleet/useLandingLines.ts:23`, the same poll, one project) and draws
`LandingLine` with `focusFallback` = its own section ref and `mine={pr}`; `kind: 'none'` draws nothing.
- [ ] Failing cases with an injected `read`: the section draws the line, the pause control and the withdraw door; one
  read per mount and per reload; nothing for `none`.
- [ ] Implement; run; commit `feat(pwa): the overview card holds the project's landing line`.

### Task E3: the project card lets it go

**Files:** modify `pwa/src/fleet/ProjectCard.tsx` (prop at 248-252, render at 485), `pwa/src/fleet/FleetCards.tsx`
(poll 96, open state 98, the no-sessions split input 107-110, hold part 145, props 258-259); test
`pwa/test/landing-line-hold.test.tsx`, `pwa/test/landing-line-rolled-up.test.tsx`, `pwa/browser/landing-line.browser.test.ts`.
- [ ] Failing case: no project card draws the landing line itself, only its one-line marker; the marker opens the
  same view; a project with an entry and no sessions stays out of the closed group.
- [ ] Implement as ruling 4: the project card keeps a one-line marker ("N in the landing line") that opens the same
  view, and the split's `landingLine` input reads the marker, so such a project stays out of the closed group. Hold-part tests that measured the card's landing block are
  deleted with the reason in the commit body; the fold-state key stays (`foldState.ts`) and is read by the section.
- [ ] Run; commit `feat(pwa): the landing line leaves the project card`.

---

## Wave F: the Inspector's remnants retire

### Task F1: the choice and its storage key

**Files:** delete `pwa/src/inspector/inspectorShown.ts`'s choice half (lines 24-78) and `INSPECTOR_QUERY`
(`useInspectorSession.ts:16`); delete `pwa/src/skins/refined/InspectorRail.tsx`, `pwa/src/inspector/InspectorToggle.tsx`;
test `pwa/test/w7-storage-keys.test.ts` (drop the case at 74-79 and `'ccrc-inspector'` from the list at 154), delete
`pwa/test/inspector-hide.test.tsx` and `pwa/browser/inspector-hide.browser.test.ts` (they guard a retired choice: reason
in the commit body).
- [ ] Red first: the census list without `'ccrc-inspector'` fails while the module still writes it. Then delete; run
  `test/w7-storage-keys.test.ts test/inspector.test.tsx`; commit `refactor(pwa): retire the inspector's stored choice`.

### Task F2: the frame slot and its tracks

**Files:** modify `pwa/src/skins/types.ts` (`Inspector`, lines 37-38), both `parts.tsx`, `pwa/src/skins/frame.tsx`
(`INSPECTOR_ID` 57-59, `flipInspector` 74-85, `NO_PARTS` 95-97, `data-inspector` 148-160, the aside 191-195, and the
header comment's landmark list), `skins/refined/refined.css` (166-180), `skins/instrument/instrument.css` (63-74); test
`pwa/test/instrument-shell.test.tsx`, `pwa/test/skin-switch.test.tsx`, `pwa/test/fleet-css.test.ts`,
`pwa/test/fleet-screen-frame.test.tsx`.
- [ ] Failing case: the frame renders no `aside[aria-label="Inspector"]` and no `data-inspector` in either skin.
- [ ] Implement; run the four files; commit `refactor(pwa): the frame drops the inspector slot`.

### Task F3: the contrast suite over the card

- [ ] Confirm `overview.css` uses only token pairs `design/audit.mjs` audits; run
  `ccrc test --local -- npx vitest run --maxWorkers=2 test/contrast.test.ts test/review-contrast.test.ts`; fix any pair; commit if changed.

---

## Wave H: the card folds like the reference (spec 2.7)

The operator, 2026-12-02: the shipped card "still doesn't quite match" a reference overview panel, "in particular look at
the folding unfolding". Spec 2.7 is the target and decisions D8 to D10 bind. Build on `main` after wave F (#4035) merges;
read every file at `origin/main` first. Nothing the card shows changes: the same sections, in the same order, with the
same facts, rows and doors. What changes is how a section folds, how a row reads, and the card's frame. No token, theme
seed, font, package or animation change (adding an icon name to the icon generator's list and re-running it is allowed);
the contrast gate stays ALL PASS.

### Task H1: the fold's words and its remembered state

**Files:** modify `pwa/src/inspector/overviewWords.ts`; create `pwa/src/inspector/sectionFold.ts` (the store of a
section's fold); test `pwa/test/overview-words.test.ts`, new `pwa/test/section-fold.test.ts`, and
`pwa/test/w7-storage-keys.test.ts` (the new key in the census and its own case, driven through the module's read and
write as the census's other owners are).

**Interfaces:**
```ts
// overviewWords.ts (L1)
export const OVERVIEW_ROWS = 4;                    // was 5
export const SEE_ALL_LABEL = 'See all';            // replaces moreLabel(n)
export const FEWER_LABEL = 'Show fewer';
export type FoldableSection = 'session' | 'programme' | 'pr' | 'landing' | 'tasks' | 'mail' | 'helpers' | 'routing' | 'lane';
export const SECTION_FOLDED_BY_DEFAULT: Readonly<Record<FoldableSection, boolean>>; // mail, helpers, routing, lane: true
// sectionFold.ts (L4, one storage owner, key 'ccrc-overview-folds', a JSON object of section id -> 'open' | 'folded')
export function useSectionFold(id: FoldableSection): readonly [folded: boolean, toggle: () => void];
```
- [ ] Red first: the census lists `'ccrc-overview-folds'` while no module writes it; `shownRows` at the new limit (4);
  a default per section from `SECTION_FOLDED_BY_DEFAULT`; a toggle survives a remount and a second hook instance sees
  it; a stored value that is not valid JSON, or a section value other than the two words, falls back to the default
  and is rewritten only on the next toggle; storage that throws (private mode) still folds for the visit.
- [ ] Implement through the storage port the census owners use (read the census's header and C7l's port). Commit
  `feat(pwa): the overview card remembers each section's fold`.

### Task H2: the heading folds its section

**Files:** modify `pwa/src/inspector/InspectorSection.tsx` and each section the card draws (Session, Programme, PR,
Landing, Tasks, Mail, Helpers, Routing, Lane), `overview.css`; test `pwa/test/inspector.test.tsx`,
`pwa/test/overview-sections.test.tsx`, `pwa/test/overview-card.test.tsx`.

**Interfaces:** `InspectorSection` gains `fold?: FoldableSection`. With it, the `h2` holds one `button`
(`aria-expanded`, `aria-controls` naming the section's body) with the name, the count in a pill (`.insp-count`) and a
chevron (`Icon`, down while open, right while folded); folded, the body is not rendered. Without it, as today (the
Overview section, and the test-only `InspectorSections()`).
- [ ] Red first: a heading's button folds and opens its section by click, Enter and Space; the screen reader hears
  "Helpers 28, collapsed"; a folded section draws its heading line only; the defaults (Mail, Helpers, Routing, Lane
  folded); the fold is the same on the next session opened; the Overview section has no button. The chevron shows on
  hover and on `:focus-visible` with a fine pointer, and always with a coarse one (`@media (hover: none)`), in CSS,
  pinned by a census of the rule rather than by jsdom's hover.
- [ ] Implement; commit `feat(pwa): the overview card's sections fold from their headings`.

### Task H3: rows

**Files:** `OverviewDoorsSection.tsx`, `PrSection.tsx`, `TasksSection.tsx`, `MailSection.tsx`, `HelpersSection.tsx`
(and the row components they render, read first), `InspectorSection.tsx` (`ShowMore`), `overview.css`; the icon
generator's list if a glyph is missing; tests as H2 plus the sections' own suites.
- [ ] Red first: each door is a row (a button with an icon and its label, no underline) in a vertical list; a list row
  is one line, cut with an ellipsis, with its full text in its accessible name and `title`; a list of six shows four
  and "See all", which opens six and "Show fewer"; a row that opens something has a rounded highlight on hover and
  `:focus-visible`. Keep each row's existing target and command.
- [ ] Implement; commit `feat(pwa): the overview card's doors and lists read as one-line rows`.

### Task H4: the panel, the hairlines, and the proof

**Files:** `overview.css` (and the column, float and sheet rules it already owns); browser files
`pwa/browser/overview-card.browser.test.ts`, `overview-phone.browser.test.ts`, `session-polish.browser.test.ts`.
- [ ] At a desk the card is a panel: rounded, a subtle edge, inset from the pane by the spacing scale (column and
  float); on a phone the sheet is the panel. A hairline between every section, replacing wave 219's single line.
- [ ] Browser proof in both skins at 390, 1100 and 1440: fold and open by click and keyboard; the fold survives a
  reload and a second session; the chat column's width does not change when a section folds; the chevron's visibility
  by pointer kind; four rows then See all. Contrast and review-contrast green; the gate ALL PASS.
- [ ] Fixture pictures for the operator, before and after, both skins, at 1440 (column) and 390 (sheet), with one
  section folded and one open: through the shots directory under the temp root, never committed or sent; the
  coordinator collects them. Commit the note.

## Later epic G: a programme-first left panel (sized, on its own approval)

The panel answers four questions (spec 2.6): who needs the operator, what is stalled, how close each programme is,
how much it has done. Every input already reaches the PWA:

| Row reads | Where the PWA has it today |
|---|---|
| open runs, their states and coordinators | fleet store `runs` (`stores/fleet.ts:138`), the live runs frame |
| stalled / moving / paused / needs | `programmeBoxes`' `boxState` and `motionState` (`fleet/programmeBoxes.ts:209-236`) over `runLastMove`, `stallQuietMs` (`stores/fleet.ts:156`) and the coord pause (`:177`), clocked by `useBoxClock` |
| what waits on the operator | `needsYou(...)` (`ledgers/needsYou.ts:39`) over the `waiting` frame (`stores/fleet.ts:243`, refreshed by `useWaitingRefetch`) |
| current wave, declared total, waves done, last move, stuck | `GET /api/programmes` → `ProgrammeRow` (`shared/api.ts:7288`: `currentWave`, `waveOf`, `waves.done`, `stuck`, `lastMoveAt`), read by `usePrograms` (`screens/usePrograms.ts:152`) |
| done against planned | today `progressWords` (`programmeBoxes.ts:332`: waves against declared total); the plan's work map (`shared/plan.ts`, `WorkMapView.counts`, `headline` in `ledgers/workMapWords.ts:79`) is per programme, `GET /api/programmes/:slug/plan` (open question 6) |
| repositories a programme touches | the projects of its runs' sessions (`fleetTree`'s `claimed`/`runs`) |

- **G1 (3 tasks): the model.** L1 `fleet/programmePanel.ts`: `programmePanel(input): { needsYou: PanelRow[];
  programmes: PanelRow[]; unprogrammed: FleetRow[] }`, one row per programme with `state`, `word`, `share | null`,
  `doneCount`, `repos`. Built from the readers above, never a second stall or needs rule. Tests per question, red first.
- **G2 (4 tasks): the panel.** A `programme` group mode beside `project` and `status` (`groupFleet.ts`, the
  `ccrc-fleet-group` toggle) in both skins' columns (`screens/FleetColumn.tsx`, `skins/instrument/ListColumn.tsx`), its
  rows reusing `ProgrammeBox`'s bar and kicker; Needs you first; sessions with no programme in a closed fold (the
  `NO_SESSIONS_FOLD_KEY` pattern in `foldState.ts`). See open question 7 on the default.
- **G3 (3 tasks): inside a programme and proof.** A row opens to its repositories and sessions; the Goals page stays
  the programme's page; browser files at 390 and 1440 in both skins.

---

## Deviations found

None yet. Record each as `D-TBD-<slug>` with what was measured, and report it to the coordinator for a number.

## The coordinator's rulings on the draft's open questions (2026-11-30)

1. **The width is the pane's, and the column starts at a pane of 1040 px** (`OVERVIEW_COLUMN_MIN = 1040`), which a 1440 px window gives in both skins: the operator asked for the card open "when there is sufficient screen space", and a 1440 laptop has it (a chat of about 720 px beside a 320 px card). Below 1040 and from 900, the card floats. Every figure of 1280 / 1279 in this plan reads 1040 / 1039; browser cases run at 900, 1280, 1440 and 1920 px windows and assert the decider's answer for the pane each gives.
2. **The phone sheet is the existing modal `Sheet`.** The composer is one pull down away; no design-system change in this work.
3. **The column runs full height beside the chat**; the header ends at the card's edge.
4. **The landing line keeps a one-line marker on the project card** ("N in the landing line"), opening the same view, so a line with no open session stays reachable; the marker still counts as live in the no-sessions split, so such a project stays out of the closed group. E3 changes accordingly.
5. **History is a door only**: the card's section 9 goes; the Overview doors keep History.
6. **The left panel's bar and count** (epic G): a server-side count on `ProgrammeRow` (done and planned tickets from the programme's plan for the bar; work runs closed with their PR merged for "merged"). Detailed when G is planned.
7. **The left panel's default** (epic G): `programme` is a new group mode and the default; project grouping stays one tap away.
