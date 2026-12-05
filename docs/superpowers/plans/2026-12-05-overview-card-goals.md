# The overview card's Programme section lists its goals

**Plan** · 2026-12-05 · Desktop polish wave 233 · Spec: `2026-11-29-session-overview-card-design.md` (approved), section 2.8,
the bullet "Programme lists its goals" only.

## In short

Unfolded, the card's Programme section keeps the coordination line and adds, under it, one row per plan epic of the
session's programme: the epic's title, a small bar and a percentage ("Readable session chats 77%"), with the done and
total ticket counts on hover and in the row's accessible name. A row is an ordinary in-app link to the programme's pinned
spec at that goal (`#<epic key>`): in the Docs drawer under the session screen, on the Docs page elsewhere. The Goals door
goes from the card and from the code. Nothing on the server changes and no new route or client call is added: the rows
come from the plan read the programme screen's Work map already draws from, and the link from the pinned spec the left
panel's programme box already links.

```mermaid
flowchart TB
  S["Session screen: the session's programme (sessionProgramme)"] --> V["Header view: programme slug and title"]
  V --> P["Programme section"]
  P --> C["Coordination line (unchanged)"]
  P --> H["useProgrammeGoals(slug)"]
  H --> R["useWorkRead: GET plan read, refreshed by planKey (existing)"]
  H --> K["programmeSpecHref over the waiting frame's goals (existing)"]
  R --> D["goalSectionOf: rows, quiet or failed (new, L1)"]
  K --> L["goalHref: spec address, the epic key as fragment (new, L1)"]
  D --> G["Goal rows: title, bar, percentage; See all past four"]
  L --> G
```
*Figure 1. Where each part of a goal row comes from.*

## 1. Starting point (read on main at 5bf5f142c5)

No knowledge graph exists in this workspace; the shared one predates `pwa/src/inspector/`, so every file below was read.

| What | Where | What it does today |
|---|---|---|
| Programme section | `pwa/src/inspector/ProgrammeSection.tsx` | draws the header view's coordination line (`SessionCoordination`) with the Goals door last on it (`view.goals`), or the door alone before the first fleet frame |
| Goals door | `pwa/src/session/SessionDetails.tsx#GoalsDoor` | a glyph door to `/programmes/<slug>`, named "Goals: <title>"; drawn only by the line above |
| The door's fact | `pwa/src/session/sessionHeaderView.ts`, field `goals` | built from the `programme` input (`programmeIsOpenable`, `programmePath`) |
| Whether the section shows | `pwa/src/inspector/overviewWords.ts#programmeSectionShows` | a coordination clause, or the Goals door |
| The session's programme | `pwa/src/screens/SessionScreen.tsx` | `sessionProgramme(live, fleetRuns)` and `programmeTitle`, passed to the view as `programme` |
| The plan read | `api.plan(slug)` (`GET /api/programmes/:slug/plan`), held by `pwa/src/ledgers/useWorkRead.ts`, decided by `pwa/src/ledgers/workRead.ts` | the programme screen's Work map; `work.epics` carries each epic's `done`, `total` and `dropped`, decided once on the server (`workMapOf`) |
| An epic's figures | `WorkEpicView` (`shared/plan.ts`) | `total` counts what the headline counts (dropped, closed, left-open and failed tickets apart); a dropped epic is listed only while it holds a live ticket, with `dropped: true` |
| The percentage | `pwa/src/ledgers/workTreeWords.ts#barWords` | "n/m (p%)", p rounded down so a bar never reads 100% short of done; "none yet" with nothing to count |
| The pinned spec's address | `pwa/src/ledgers/ledgerLinks.ts#programmeSpecHref` over the fleet store's waiting frame (`s.waiting.goals`, which carries every pinned programme) and `heardRuns` | the left panel's programme box draws its Spec link this way (`ProgrammeBox.tsx`, `BoxSpec`) |
| In-app links | `pwa/src/lib/useTabLink.ts` | under the session screen a Docs address opens the drawer; elsewhere it moves the tab |
| Arrival at a fragment | native Docs reader wave 97 (merged) | the reader frame scrolls to and marks the place a fragment names, in the drawer and on the page; the plain view names nothing and opens at the top |

### 1.1 The read, and why it is the existing one

The card fetches no new kind of data. The rows' figures are `WorkMapView.epics`, the same answer of the same read the
Work map tab draws its epic rows from, held by the same hook (`useWorkRead`) and decided by the same module
(`workRead.ts`, through `workMapReadOf` and `heldViewOf`). The pinned spec's address is `programmeSpecHref` over the
waiting frame the store already holds, exactly as the programme box asks it. No new route, client function, decider of
an epic's done or total, or second reader of the spec path is added.

One thing is new and is said plainly: **the session screen issues the plan read**, which today only the programme screen
and the epic screen do. While a session in a programme is open with its card's Programme section mounted, the console asks
`GET /api/programmes/<slug>/plan` once on arrival and again when `planKey` moves (the programme's runs and items in the
frames the store already holds), as the programme screen does. A session in no programme asks nothing. The alternative,
carrying epic figures on a pushed frame, is a server change for every session and is not this wave's.

**Can the Work map's figures be reused?** Yes, the figures themselves (`WorkEpicView.done`, `total`, `dropped`) and the
rounding (`barWords`' floor). Not the Work map's tree (`workTreeOf`): it joins phases, checkpoints and tickets the card
does not draw, and the card's rows are the plan's epics in plan order, which `work.epics` already is.

## 2. Files

| File | New or changed | Owns |
|---|---|---|
| `pwa/src/inspector/goalRows.ts` | new, L1 | **the epic rows** (`goalRowsOf`: `work.epics` in plan order, dropped epics out); **the section's state** (`goalSectionOf`: rows, quiet, or failed, from a `WorkMapRead`); **the row's words** (the accessible name, the hover counts, the failed line) |
| `pwa/src/ledgers/workTreeWords.ts` | changed (held by wave 235) | **the percentage and its rounding**: `percentDown(n, m)` (floor, null with nothing to count), which `barWords` then calls, so one rule rounds both |
| `pwa/src/ledgers/ledgerLinks.ts` | changed | **the link's address**: `goalHref(specHref, epicKey)`, the spec's Docs address plus `#` and the key encoded once; null without a spec address |
| `pwa/src/ledgers/useWorkRead.ts` | changed | takes `slug: string \| null`; null asks nothing and answers `reading` (a hook cannot be skipped, and a session may be in no programme) |
| `pwa/src/inspector/useProgrammeGoals.ts` | new, L4 | the hook the section calls: `useWorkRead(slug, planKey(...))`, one store selector for `planKey`'s runs and items and one for `programmeSpecHref`, then `goalSectionOf`; it decides nothing |
| `pwa/src/inspector/ProgrammeSection.tsx` | changed | draws the coordination line, then the goal rows (link rows with a spec address, text rows without), "See all" past four (`shownRows`); no Goals door |
| `pwa/src/session/sessionHeaderView.ts` | changed (held by wave 232) | `goals` goes; the view carries `programme: { slug, title } \| null` as given, which the section reads |
| `pwa/src/inspector/overviewWords.ts` | changed (held by wave 232) | `programmeSectionShows`: a coordination clause, or a programme (the rows may show) |
| `pwa/src/session/SessionDetails.tsx` | changed | `GoalsDoor` and `SessionCoordination`'s `goals` prop go |
| `pwa/src/session/chat.css` | changed (held by wave 232) | the `.chat-coord-goals` rules go |
| `pwa/src/inspector/overview.css` | changed (held by wave 232) | the goal row's layout: title cut with an ellipsis, the bar (in rem, no pixel inline size), the percentage; the tap floor on a touch screen; tokens only |

Deciders are pure (`goalRows.ts`, `ledgerLinks.ts`, `workTreeWords.ts`); `useProgrammeGoals` and the section only read
and draw. No new colour token, font, package or animation; `tokens.css` is untouched; no new storage key (the section's
fold is the existing `programme` key, open by default, and "See all" is per visit, as in Tasks).

## 3. The rows

- **Where:** under the coordination line, in the Programme section's body, as a list named "Goals of <programme title>".
- **One row per plan epic** in plan order (`work.epics`). An epic with `dropped: true` is not drawn. Done and total are
  the server's: dropped, closed, left-open and failed tickets are apart from both.
- **The row:** the title (one line, cut with an ellipsis), a small bar (the Work map's mini bar's look: track
  `--bg-raised` with `--edge-subtle`, fill `--status-done`, `aria-hidden`), and the percentage rounded down ("77%"). An
  epic with no counted ticket draws an empty bar and "none yet". A done epic reads "100%" only when done equals total.
- **The counts:** "10 of 13 tickets done" in the row's `title` (hover) and in its accessible name, which reads
  "Readable session chats, 77%, 10 of 13 tickets done" (an epic with none: "<title>, no tickets yet").
- **Bounded:** four rows, then "See all" and "Show fewer" (`shownRows`, `OVERVIEW_ROWS`), so thirty epics draw four rows
  and one door until opened.
- **At 390** (the phone's sheet): the title takes the free width and cuts; the bar and the percentage keep their size; no
  sideways scroll.
- **The Goals door goes**, with every place that reads or counts it: `sessionHeaderView`'s `goals` and its test, the door
  component and its CSS, `programmeSectionShows`, and the cases in the header, overview-section, skin-switch,
  refined-session, coordinator-badge and one-waiting-page suites that pin it (each turned to pin its absence, or the rows).
  The control census and the tap-target suite gain the goal row; no fold default or storage key changes.

## 4. The link

- `goalHref(programmeSpecHref(slug, waiting.goals, heardRuns), epic.key)`: the pinned spec's Docs address at the default
  branch (no `ref`, as every ledger link to a pinned spec), plus `#<epic key>`.
- Drawn through `useTabLink`, so under the session screen it opens in the Docs drawer and elsewhere moves the tab to the
  Docs page; a modified click keeps the browser's own behaviour.
- A spec with a `<!-- id:<epic key> -->` anchor under the goal's heading opens there and the reader marks the heading
  (wave 97). A spec without it opens at its top, quietly: the reader frame finds no target and does nothing else. The
  plain view names no anchors, so it opens at the top too.
- The anchors in a programme's own pinned spec are its coordinator's to add: this wave adds none. The proof uses a fixture
  spec with anchors on some goals and not others.

## 5. Edge inputs

| Input | What the section draws | Test |
|---|---|---|
| A session in no programme | as today: the coordination line if it works for someone, else no section; no plan read asked | jsdom: no request, no list |
| A programme with no plan (`work.source` is `runs`, whatever epics it lists; or a plan with no epic left after dropped ones) | the coordination line only | decider and jsdom |
| An older server (no `work`) | the coordination line only | decider |
| No pinned spec, or no home project | the rows, drawn as text: no link, no hover highlight, the same accessible name | decider (null address) and jsdom (no link role) |
| An epic with no tickets | empty bar, "none yet" | decider and jsdom |
| A 100% epic | full bar, "100%" | decider |
| 30 epics | four rows and "See all"; open, thirty; "Show fewer" folds back | jsdom; browser measures the section's height at 390 |
| A dropped epic | not drawn | decider |
| The read still reading | the coordination line only, no placeholder | decider |
| The read failed, no view held | the coordination line, then one quiet line: "The plan could not be read." | decider and jsdom |
| The read failed over a held view | the held rows, as the Work map keeps its last view | decider |
| A title of 200 characters | one line, cut, full title on hover and in the name | jsdom and browser at 390 |

## 6. Proof

- **Red first per behaviour,** in the commit that touches its file: each decider's case fails before its code, each
  drawn behaviour (rows, link, no door, text rows, See all, failed line) fails before the section changes.
- **Mutants** with the coordinator's mutation runner on a scratch clone, for `goalRowsOf`, `goalSectionOf`, `goalHref`
  and `percentDown`; every new guard red under at least one mutant; the counts reported.
- **Pictures** (kept out of the repository; paths in the wave-done): the card before and after at 390 and 1280, Refined
  and Instrument, light and dark, with a fixture programme of five epics (one dropped, one at 100%, one with no tickets,
  one with a long title).
- **Checks:** the control census and the tap targets (44 px by hit area on both axes on a touch screen, a test reading the
  width), the contrast gate over each new ink on its real ground (title and percentage on the card's ground), the shape
  and skin-axis censuses, the server's scope and single-definition guards (they read PWA source as text).
- **Browser files that open the card,** each run alone (the browser suite runs only in the merge queue):
  `overview-card`, `overview-phone`, `one-waiting-page`, `session-header`, `session-polish`, `session-panel-words`,
  `landing-line`, `helpers-rail`, `delegation-rows`, `lanes-row`, `instrument-desk`, `chat-width`; plus a new case in
  `overview-card` for the goal rows and their link, opening the fixture spec in the drawer at an anchored goal (marked) and
  at an unanchored one (top, no error).

## 7. Collisions

Two waves hold files this one needs.

| File | Held by | Need |
|---|---|---|
| `pwa/src/session/sessionHeaderView.ts`, `pwa/src/session/chat.css` | wave 232 | `goals` out, `programme` in; the door's CSS out |
| `pwa/src/inspector/overviewWords.ts`, `pwa/src/inspector/overview.css` | wave 232 | `programmeSectionShows`; the row's layout |
| `pwa/test/header.test.tsx`, `session-header-view.test.ts`, `overview-sections.test.tsx`, `overview-words.test.ts`, `tap-targets.test.tsx`, `skin-switch.test.tsx`, `refined-session.test.tsx`, `docs-tab-links.test.tsx`, `control-census.test.ts` | wave 232 | Goals door cases turned; goal row cases |
| `pwa/browser/overview-card.browser.test.ts`, `overview-phone.browser.test.ts`, `one-waiting-page.browser.test.ts` | wave 232 | the door's cases turned; the goal row case |
| `pwa/src/inspector/OverviewSections.tsx` | wave 232 | not needed: the section takes `view` as today |
| `pwa/src/ledgers/workTreeWords.ts`, `pwa/test/contrast.test.ts` | wave 235 | `percentDown`, one hunk; contrast needs no edit if the rows' rules sit in `overview.css`, which the gate already reads |

Free today: `goalRows.ts`, `useProgrammeGoals.ts` (new), `ProgrammeSection.tsx`, `SessionDetails.tsx`, `ledgerLinks.ts`,
`useWorkRead.ts`, `coordinator-badge.test.tsx`, and new unit test files.

**Proposed order** (the coordinator rules at go): build the deciders, the link, the hook and their tests now on the free
files; take `percentDown` by a peer packet to wave 235 or after it lands; take the rest after wave 232 lands, merged
from main, rather than by packets, because wave 232 touches the same header view and section files in a way a hunk
cannot be applied to blind.

## Deviations found

None yet.

## Where things stand

### Agreed

- The scope: section 2.8's "Programme lists its goals", and only that.

### Waiting on you

- Go, and the order in section 7: build after wave 232 lands, or by peer packets.
- That the session screen issuing the existing plan read (section 1.1) is acceptable.

### Later

- The anchors in each programme's pinned spec, by its coordinator.
