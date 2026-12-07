# Programme screen wave 1: the header, the tabs and the Work map

**Plan** · 2026-12-04 · Desktop polish wave 234 · Spec: `2026-12-03-programme-work-map-design.md` (approved 2026-12-04,
sections 2, 3.1, 3.2 and 5's look; section 6's wave 1).

## In short

The programme screen (`/programmes/:slug`) gets a header (name, slug, a programme picker, four counters, Refresh, Pause
or Resume) and three tabs: **Work map** (built here), **Runs & claims** and **Waiting on you** (each holding today's
section whole until its own wave). The Work map is one goals panel (spec, state, home project, project count, in short,
two progress bars, the definition of done with a proved tick per item) above a folding tree of phases, epics,
checkpoints and tickets that opens where the work is, remembers the operator's folds per programme in this browser and
filters by state and text. Every fact and action the screen has today stays reachable. Nothing on the server changes:
the screen joins the plan read's `plan` and `work`, which it already fetches.

```mermaid
flowchart TB
  H["Header: title, slug, picker, counters, Refresh, Pause or Resume"] --> T{"Tabs"}
  T --> W["Work map (default)"]
  T --> R["Runs & claims: today's Runs section and Stored secrets, moved whole"]
  T --> Y["Waiting on you: today's Waiting card, moved whole"]
  W --> G["Goals panel: spec, state, home, projects, in short, two bars, definition of done"]
  W --> F["Filter row: All, Open, Started, Waiting on you, Failed, text"]
  W --> P["Tree: phase, epic, checkpoint, ticket; Other tickets; Not in a phase"]
```
*Figure 1. The screen after this wave.*

## 1. Starting point (read before writing this plan)

No knowledge graph exists in this tree (the sweep's last pass is in backoff), so the code was read directly.

| What | Where it is today |
|---|---|
| The screen | `pwa/src/ledgers/ProgrammeScreen.tsx`: head (`pv-head`), then two columns: Goals card and Work card; Waiting card (with Stored secrets) and Runs |
| The plan read | `useWorkRead` (L4) over `workRead.ts` (L1): `api.plan(slug)` answers `{ plan: PlanView, work?: WorkAnswer }`; only `work` is kept today |
| The Work card | `WorkCard.tsx` (draws `WorkMapView`; epic strip, phase blocks, Done when fold) and its words `workMapWords.ts` (L1) |
| Goals | `GoalsPanel.tsx` (in short, verdict and Ratify, Changed since approval, the stored definition of done placed by `doneWhenPlacement`) |
| Runs | `ProgrammeRuns.tsx`: `useProgrammeRuns` (open runs, the programmes row through `usePrograms`, closed waves through `find`), `ProgrammeHeadFacts`, `ProgrammeRunsSection`, `HeadResumeSheet` (the coordinator resume) |
| Counter facts | open runs `openRunsOf` (`ledgerWords.ts`); active `isActiveRun` (`runWords.ts`, over `ACTIVE_RUN_STATES`; corrected in wave 235); stalled `isStuckRun` (`StuckBand.tsx`, the stuck band's predicate); waiting `programmeWaitingCount` (`ledgerWords.ts`, the chip's number); the cap `capInForce` (`capsWords.ts`) over `api.coordCaps()` |
| Pause door | `POST /api/programmes/:slug/state` (programme lifecycle W2: `pause` works while sign-in is dark, `resume` takes the step-up, both need a `why`). The console has **no client for it yet**; programme lifecycle W6 plans the programme page's controls |
| Lifecycle state | `ProgrammeRow.lifecycle` (`shared/programmeLifecycle.ts`), sent by `GET /api/programmes`; **no console reader yet** (W6 plans `pwa/src/screens/programmeLifecycleWords.ts` as its one reader) |
| Docs drawer | `useSessionDocsDrawer` + `DocsDrawerOpenerContext` + `DocsDrawer`, mounted only by `SessionScreen.tsx`; `useTabLink` opens a Docs address in the drawer when an opener is above it |
| Storage | the one port `lib/storage.ts`; every key listed in `pwa/test/w7-storage-keys.test.ts` |

**What the wire does not carry.** `WorkMapView` has each ticket's status, group, phases, carries, current `runId` and
`lastFailedRunId`, but not an epic's state, project or waves, a ticket's checkpoint, project, Linear identifier or sync,
nor a checkpoint's kind under its epic. `PlanView` (the same read's `plan`) carries all of those. No read names
**every** run that ever worked on a ticket: the only run facts per ticket are `runId` and `lastFailedRunId`. So a
ticket row draws a pill for each of those two (at most two), not a full history; a full per-ticket run list is a server
addition for a later wave and is filed as a follow-up, not built here.

## 2. Files

Deciders are pure (L1) and live in words or policy modules; components only draw (L4). No new package, font, colour
token or animation; `ui/src/styles/tokens.css` untouched.

| File | New / changed | Owns |
|---|---|---|
| `pwa/src/ledgers/workTree.ts` | **new**, L1 | `workTreeOf(plan, work, runs)`: the join of `PlanView` and `WorkMapView` into tree rows (phase, epic, checkpoint group, "Other tickets", "Not in a phase", a plan with no phases as an epic-level tree); **the open-where-the-work-is decider** `initialOpen(tree)`; **the filter** `filterTree(tree, filter)` (which rows match, which ancestors open); **the two progress figures** `progressOf(work)` (Tickets, Checkpoints met) |
| `pwa/src/ledgers/workTreeWords.ts` | **new**, L1 | every word of the tree, the filter row, the bars ("n/m (p%)"), "Definition of done, n of m proved", the run pill ("W225 #4753 done"), "met 4d ago", and the one **state-word to tone table** (section 5) |
| `pwa/src/ledgers/workTreeFolds.ts` | **new**, L1 + port | **the per-programme fold memory**: `foldsFor(slug)`, `rememberFold(slug, rowKey, open)` through `lib/storage.ts` under one key, `ccrc.programme-folds.v1` (a JSON map of slug to the rows the operator opened or closed); a stored row that no longer exists is ignored, a corrupt or unreadable store reads as nothing stored |
| `pwa/src/ledgers/programmeHeadWords.ts` | **new**, L1 | the four counters from the existing facts (`programmeCounters`): each one's number and tone, the picker's rows (title, slug, state word) |
| `pwa/src/screens/programmeLifecycleWords.ts` | **new**, L1 | the lifecycle's one reader in the console (the name and home lifecycle W6 planned): a row's `lifecycle` as a word, and whether Pause or Resume is offered; W6 extends it, never a second reader |
| `pwa/src/ledgers/ProgrammeHeader.tsx` | **new**, L4 | the header: title, slug, picker, counter pills, Refresh, Pause or Resume (with its why sheet) |
| `pwa/src/ledgers/WorkMapTab.tsx` | **new**, L4 | the Work map tab: the goals panel, the filter row, the tree; draws what `workTree.ts` decided |
| `pwa/src/ledgers/ProgrammeGoals.tsx` | **new**, L4 | the goals panel (section 4.1); renders `GoalsPanel`'s in short, verdict, Ratify and Changed since approval inside it |
| `pwa/src/ledgers/programmeWork.css` | **new** | the header, tabs, panel, bars, tree and pills; existing tokens only. `ledgers.css` is **held by a peer** (the collab ask list wave), so new rules go here and nothing in `ledgers.css` changes |
| `pwa/src/ledgers/ProgrammeScreen.tsx` | changed | composes header, tabs and tab bodies; provides the Docs drawer opener and mounts the drawer |
| `pwa/src/ledgers/workRead.ts`, `useWorkRead.ts` | changed | keep the last good `plan` beside the last good `work` (same five conditions, same freshness rule) |
| `pwa/src/ledgers/GoalsPanel.tsx` | changed | the stored definition of done draws only beside a verdict that offers Ratify (review 2240 F4 still holds: no list is ratified unseen); otherwise the numbered, proved list carries it |
| `pwa/src/ledgers/ProgrammeRuns.tsx` | changed | `useProgrammeRuns` also hands out the programmes answer it already reads (the picker's list and the lifecycle row); the coordinator's Resume reads "Resume coordinator", so it is never confused with the programme's Resume |
| `pwa/src/ledgers/WorkCard.tsx`, `workMapWords.ts` | changed | the card leaves the screen; its words that the tree reuses (status words, `headline`'s counted total, checkpoint facts) are exported from `workMapWords.ts`, not copied. `WorkCard.tsx` stays for the epic page if it draws one, else is deleted with its cases moved to the tree's tests in the same commit |
| `pwa/src/lib/api.ts` | changed, **held by a peer** | one client, `programmeState(slug, { edge: 'pause' \| 'resume', why })`. Held by the Docs reader build 2 worker: I send it the exact hunk as a peer packet before editing, per the rules |
| `pwa/test/w7-storage-keys.test.ts` | changed | the new key in the literal list |

## 3. The header (spec section 2)

| Element | Draws | Fact it reads (no second derivation) |
|---|---|---|
| Name | the programme's title, its slug in mono, the programme icon | `programmeTitle(slug, runs)`, as today |
| Picker | a `Popover` list of every programme: title, slug in mono, state word; picking navigates to its page | `GET /api/programmes` rows, already read by `useProgrammeRuns` through `usePrograms`; the state word from `programmeLifecycleWords.ts` |
| Active runs | "Active 2 / 6", hover: "2 of this programme's runs are active; the fleet's cap is 6, 4 in use" | this programme's open runs that `isActiveRun` counts (`runWords.ts`, over `ACTIVE_RUN_STATES`; corrected in wave 235); the cap `capInForce(api.coordCaps())`, read once on arrival. The cap is fleet-wide, which the hover says; no cap read, no "/ 6" |
| Open runs | "Open 3" | `openRunsOf(slug, runs).length` |
| Stalled | "Stalled 1", danger tone above zero | `isStuckRun` over the open runs, the stuck band's own predicate |
| Waiting on you | "Waiting 2", warning tone, danger when one of them blocks | `programmeWaitingCount` (the chip's number); blocking = an open item of this programme with `neededBy: 'blocking'` in the waiting frame |
| Refresh | re-reads Goals, the plan, the programmes row and the closed waves | the screen's existing `reread`s, one handler |
| Pause or Resume | Pause on an Active, Idle or Open programme; Resume on a Paused one; a small sheet asks the why the door requires; Resume goes through the account gate's step-up (`useStepUp`, as Ratify and Remove do) | `POST /api/programmes/:slug/state`; offered by `programmeLifecycleWords.ts` from the row's `lifecycle`; nothing drawn when the row has no lifecycle (an older server) |

Each counter is a pill (a button) that opens its tab: Active, Open and Stalled open Runs & claims; Waiting opens
Waiting on you. Filtering the tab by the counter is wave 3's (spec section 6); this wave opens the tab. Counters read
`—` before their frame has landed, never 0. Today's head facts (lamp word, needs-you marker, context line, wave counts,
coordinator line, pending-close lines, the coordinator's Resume) stay in the header under the counters.

**Tabs.** `role="tablist"` with three `tab` buttons and one `tabpanel`, arrow keys moving between tabs: **Work map**
(default), **Runs & claims** (count of open runs), **Waiting on you** (the waiting count, danger tone when one blocks).
The chosen tab is held by the screen for the visit (an address for it is wave 3's, with the counters' filters).
- **Runs & claims** holds, whole and unchanged: today's Runs section (open waves, reviews nested, stuck rows with
  Abandon, Closed waves) and Stored secrets with each Remove.
- **Waiting on you** holds, whole and unchanged: today's Waiting card (the count as a link to the one Waiting on you
  list filtered to this programme, or what the programme waits on).

## 4. The Work map tab

### 4.1 The goals panel (spec 3.1)

A panel with a header strip: "Goals" and the pinned spec as an in-app link. The screen provides the Docs drawer opener
(`useSessionDocsDrawer`, reused as it stands; it decides nothing session-specific) and mounts `DocsDrawer`, so a plain
click opens the spec in the drawer, and a modified click stays the browser's. Then: the state word, the home project, "n
projects" (distinct projects of the plan's epics and tickets), the in short, then two bars side by side:

- **Tickets**: done / counted, where counted is the headline's own total (`WORK_COUNTED_GROUPS`, which lives in
  `shared/plan.ts` beside the groups it lists, and which the tab imports from there) plus the left-open tickets, so
  dropped, closed and failed tickets are out of it. A ticket left open (marked done, its evidence not verified) is work
  the plan still owes, so it counts in the total and not in done (amended in fix round 1; see Deviations found).
- **Checkpoints met**: the sum of `checkpointsMet` over the sum of `checkpointsTotal` (dropped checkpoints are in neither
  already, F23).

Each reads "n/m (p%)", p rounded down so a bar never reads 100% short of done; the bar is the accent, the success tone
at 100%; with m = 0 it reads "none yet" and draws no fill. Then **"Definition of done, n of m proved"**, a numbered
list of the plan's `doneWhen`, each item with a tick in the success tone when `proved`, and "not proved" as text for a
screen reader otherwise. Below: Changed since approval, the verdict and Ratify, as `GoalsPanel` draws them today.

**The definition of done never disappears** (the coordinator's ruling on review finding F2, fix round 1). The tab tells the
goals panel where the list comes from: the plan's numbered list when it can be drawn, and otherwise the stored list,
drawn where it always was. The plan's list cannot be drawn while the plan read has not answered, when an older server
sends no work map, when the read failed with no view held, and when the plan holds no list. For the first and the third
the stored list carries the state in words ("Reading the plan…", "The plan could not be read…"). The ratification verdict
is drawn whenever one exists, as on main, including the verdict of a list whose writer is not recorded. While the plan's
list is drawn, the stored list still shows beside a verdict that offers Ratify, and only there.

The pinned spec opens plainly in the drawer; an arrival highlight at a goal is the Docs reader programme's, later.
**The documents slot.** Under the goals panel the tab keeps one named slot for a later programme documents panel (the
Docs reader programme's key specs and plans, collapsed, with a See all that opens the drawer). This wave draws nothing in
it and reads nothing for it.

### 4.2 The tree (spec 3.2)

`workTreeOf` builds it; the tab draws it. Levels: phases (plan order), each phase's epics (in plan order, holding that
phase's tickets of the epic), each epic's checkpoints with their tickets, then the epic's tickets with no checkpoint
under "Other tickets"; epics in no phase under "Not in a phase". A plan with no phases draws the epics as the top level
(the note "No phases declared: grouped by epic" stays). Dropped tickets are never drawn (as today).

| Row | Left | Right |
|---|---|---|
| Phase | "Phase 2 · title", its state (finished date, or the phase line), "carried" when it carried work on | "n epics" |
| Epic | key (mono), title, state pill, project, waves ("W224–W226"), sync word when failed or pending, and "carried from phase N" when its tickets in this phase were carried in (fix round 1) | small bar and "d/n done" (the epic's whole figures, as the strip counts them) |
| Checkpoint | key, title, state pill (met in the success tone), kind | "met 4d ago", exact time on hover (`title`); a met checkpoint's evidence (PR, item link, path) in a disclosure that opens on click |
| Ticket | key (mono), title, status pill, project; Linear identifier as a link when it has one; sync word | one pill per run the read names (current run, last failed run): "W225 #4753 done", toned by the run's state, a link to the run's page |

A run's state comes from the runs frame (open runs) or the closed waves read (`useProgrammeRuns`); a run in neither
reads "W225 #4753" with no state word and the neutral tone.

**It opens where the work is** (`initialOpen`): finished phases and done or dropped epics start folded; the phase and
epic holding a started ticket (status working, in review, merging, queued, stuck, blocked, state unknown, waiting on
you) start open and the first such ticket is scrolled into view once on arrival and marked running; everything else
starts open. The operator's own toggles override that per row and are remembered per programme in this browser
(`workTreeFolds.ts`); the stored map is read once per programme on arrival and written on each toggle.

**The filter row**: All, Open, Started, Waiting on you, Failed (a segmented group of `aria-pressed` buttons), and a
text box matching keys and titles (case-insensitive) of epics, checkpoints and tickets. A filter shows matching rows and
every level above each one, opened (without writing to the fold memory); while a filter is on, every fold head is
disabled (`aria-disabled`), so a tap neither folds a row nor writes the fold memory, and after Clear each row is as the
operator left it (fix round 1, review finding F4); a parent with no match below it is hidden; no
match at all reads "Nothing matches this filter" with a Clear button. Open = not done, closed, dropped or left open;
Started = the started set above; Failed = failed, or not started with a last failed run.

**Sync shown honestly**: an epic or ticket whose `sync` is `failed` shows "sync failed: <syncWord>", `pending` shows
"sync pending"; `bound`, `none` and `unsynced` show nothing.

Kept from the Work card: the headline and outstanding line above the tree, the source line ("From the plan · 3 phases
· read 1m ago"), the unreadable and failed-read notes over the last view, "Before the plan · N work runs", the
no-plan fallback (the work runs list, done and failed folded), the initiative links. The epic strip is replaced by the
tree's epic rows; "Open the epic" stays on each epic row (its page, `epicPath`).

## 5. Look

The console's own tokens and both skins (Refined and Instrument) in every theme: panels with a header strip, hairlines
between rows, tabular figures for counts. **One state-to-tone table** (`workTreeWords.ts#STATE_TONE`) maps every state
word drawn on this screen (ticket status, epic state, checkpoint state, run state) to one of five tones: neutral, accent
(working), success (done, met), warning (waiting on you, in review, stale), danger (failed, stuck, blocked). Each tone is
an existing status token pair already used for text on a tint; the contrast gate rules on each. Phone: 44 px tap
targets on every pill, tab, filter and fold row; tree rows wrap (long titles break anywhere), and no width from 320 up
scrolls sideways.

## 6. Edge inputs and their tests

Each is a test that goes red first, in the commit that touches its file.

| Input | Expected |
|---|---|
| No plan (`source: 'runs'`) | goals panel without bars' plan figures (Tickets reads the runs: "38 work runs done", no bar), the no-plan note and the runs list; no tree, no filter row |
| Plan with no phases | epics as the top level; "No phases declared: grouped by epic" |
| Epic with no tickets | the epic row reads "0/0 done" with no bar fill; no "Other tickets" group |
| Ticket with no run | no pill |
| A run on no ticket | counted in "Before the plan · N work runs", as today |
| A stored fold for a row that no longer exists | ignored; no error; the rest of the stored map still applies |
| Corrupt or unreadable fold store | reads as nothing stored; a toggle that cannot be saved still folds for the visit |
| Filter matching nothing | "Nothing matches this filter" and Clear |
| 200+ tickets | measured in the browser harness: a 240-ticket fixture (5 phases, 24 epics) at 1280 and 390, read with `performance.now()` around the act and a long-task observer. The targets are mount to settled under 200 ms and a fold toggle or one typed filter character under 50 ms; the assertions are bounded generously so the merge queue's loaded runners never flake (mount under 1000 ms, a toggle and a typed character under 250 ms, no long task over 200 ms), and the measured numbers, against the targets, go in the task note and the wave-done. Levers: `workTreeOf` and `filterTree` memoised per view and filter; a folded subtree renders no children |
| Long title at 390 | wraps; `scrollWidth <= clientWidth` on the page and the tree |
| `work` absent (older server) | no Work map body; the tab says the work map needs a newer server; the other tabs unaffected |
| Goals read failed | "Goals could not be read." in the panel; the tree still draws |
| No `lifecycle` on the row | no Pause or Resume, no state word; nothing else changes |
| Counters before frames | "—", never 0 |

## 7. Proof

- **Red first** per behaviour, in the commit that touches its file: each decider's cases above in its own unit test
  (`workTree`, `workTreeWords`, `workTreeFolds`, `programmeHeadWords`, `programmeLifecycleWords`), the screen's
  composition (tabs, moved sections, every action still reachable) in the screen test.
- **Mutants** on a scratch clone for each new decider (`workTreeOf`, `initialOpen`, `filterTree`, `progressOf`, the fold
  memory, `programmeCounters`, the lifecycle reader), with the mutation runner, kept under my temp root.
- **Pictures** before and after at 390, 768 and 1280, in both skins, in Phosphor and the light palette, of a fixture
  programme with three phases, a running ticket and a met checkpoint; kept under my temp root, never committed, and
  named as before and after pairs in the wave-done.
- **Guards**: the census suites (control, markup, literal, shape, role, mockup, fixture), contrast (ALL PASS), tap
  targets, storage keys, the skin-axis census; the server's scope and single-definition guards (they read PWA source as
  text); and every browser file that opens the programme screen (programme page, programme work page, epic page, item
  nav, one waiting page, phone bar, programme box, run tally, runs widths, console spacing, calls made).
- Tests through the supported runner, foreground, one at a time, two workers; a run killed for memory is re-run alone and
  reported.

## 8. Collisions

| Path | Holder | What I do |
|---|---|---|
| `pwa/src/ledgers/ledgers.css` | the collab ask list wave | not touched: new rules in `programmeWork.css` |
| `pwa/src/lib/api.ts` | the Docs reader build 2 worker | peer packet with the one-client hunk before editing |
| `pwa/test/tap-targets.test.tsx`, `control-census.test.ts`, `markup-census.test.ts` | the card trim wave (same programme) | read only; if a census needs a new row, a peer packet with the exact hunk |
| `pwa/test/ledger-links-programs.test.ts` | the Docs reader build 2 worker | not touched |
| The programme screen's own files | nobody (claimed by this wave) | — |
| Programme lifecycle W6 (not started) | its programme | this wave adds the lifecycle reader and the Pause or Resume door client under the names W6 planned; W6 extends them (End, Reopen, Repair, Hand over, History), never a second reader or client |
| The Docs reader's next builds | its programme | a later programme documents panel is drawn on the Work map tab, collapsed, in a slot under the goals panel (section 4.1); this wave names the slot and draws nothing in it, and no new file under `pwa/src/ledgers/` calls the Docs reader's programme documents read or its key-documents helper |

## 9. Decisions for the coordinator

1. **The pause door.** The spec's "the existing pause door" for the programme is the programme lifecycle `state` door
   (`pause`, `resume`), not the fleet-wide coordination pause (`POST /api/coord/pause`, which pauses every programme).
   Recommended: the lifecycle door, with its why sheet and Resume's step-up, built under W6's names (section 8).
   The alternative is to draw no Pause or Resume until W6.
2. **The definition of done.** The plan's proved list becomes the one shown; the stored list stays only beside a
   verdict that offers Ratify (review 2240 F4). Recommended as written.
3. **Run pills.** At most two per ticket (current, last failed) from today's wire; a full per-ticket run list is a
   follow-up for the server. Recommended as written.

**The coordinator's rulings (2026-12-04), folded in here and above.**
1. The pause door is the programme lifecycle state door, under the names lifecycle W6 planned (its one reader and one
   client), with the why sheet and Resume's step-up, drawn only when the row carries a lifecycle. The reader holds only
   what this wave needs: the state word, and whether Pause or Resume is offered; W6 adds the rest.
2. The definition of done: as written, amended in fix round 1 by the ruling on review finding F2 (section 4.1): the
   list never disappears, and the stored list stands in, with its reason, whenever the plan's list cannot be drawn.
3. Run pills: as written, at most two per ticket; the coordinator files the server's per-ticket run list as a follow-up.

And four corrections: pictures stay under the temp root, never committed (section 7); the Docs reader's later panel is
a slot under the goals panel, not a fourth tab (sections 4.1 and 8); the 200-ticket assertions are bounded generously
and the plan's own targets measured and reported (section 6); and if the Work card is deleted, its cases move to the
tree's tests in the same commit, with any of its facts the tree does not draw named here (the aim is none).

## Deviations found

Numbers are the coordinator's to mint; each entry below is described, not numbered.

- **Left-open tickets count in the Tickets total** (section 4.1, amended). The plan said they were out of it. The build
  counts them, because a ticket left open is work the plan still owes, and leaving it out would let the bar read full
  while the plan is not done. The headline's own figure is unchanged.
- **The counted groups live in `shared/plan.ts`** (`WORK_COUNTED_GROUPS`, beside the groups it lists), not as an export of
  `workMapWords.ts` as section 4.1 said. The tab imports the one list from there; nothing copies it.
- **The epic's checkpoint fraction ("◇ n of m") is no longer drawn.** The old card's epic chip drew it. The tree draws
  each checkpoint as its own row under its epic, with its state, so the fraction would count the same rows a second time.
  The goals panel's Checkpoints met bar carries the programme's total.
- **The definition of done's placement changed in fix round 1** (section 4.1), by the coordinator's ruling on review
  finding F2: the stored list stands in whenever the plan's list cannot be drawn, and the verdict of a list whose writer
  is not recorded is drawn again. The build had drawn the stored list only beside an offered Ratify.
- **Fold heads are disabled while a filter is on** (section 4.2, fix round 1, review finding F4). The plan said a filter
  opens rows without writing the fold memory, but a tap on a head still wrote it.
