# Programme screen wave 1: header, tabs and Work map (task note)

Desktop polish wave 234. Plan: `docs/superpowers/plans/2026-12-04-programme-work-map.md`. Spec:
`2026-12-03-programme-work-map-design.md` (approved 2026-12-04), sections 2, 3.1, 3.2 and 5's look.

## State

- 2026-12-04: plan written and pushed as a draft for the coordinator's go.
- 2026-12-04: go given, with three rulings and four corrections, folded into the plan's section 9. Building.
- 2026-12-04: built. The header (name, slug, picker, state, four counters, Refresh, the lifecycle's Pause or Resume), the
  three tabs and the Work map tab are on the branch; the Work card became the tab (its cases moved to the tab's tests).

## What the tree does not draw from the old card

None. Every fact the Work card drew is in the tab: the segmented bar and Done when moved to the goals panel (as the two
bars and the numbered definition of done), the epic tag became the tree's epic level, and "Run #N" and "last run failed"
became the ticket's run pills.

## Findings

- **The spec link moved from the head to the goals panel's strip** (spec §3.1), so the head no longer draws it. The
  programme screen's tests follow it there.
- **ledgers.css keeps the old card's dead rules** (`wk-strip`, `wk-chip`, `wk-bar`, `wk-seg`, `wk-donewhen`, `wk-cps`).
  That stylesheet is another wave's claim, so the rules stay for a follow-up that removes them.
- **The contrast gate needs each new root to name its ground.** The new stylesheet's roots (`.ph-head`, `.ph-tabs`,
  `.ph-sheet`, `.ph-picker-rows`, `.pw-map`) each repeat their container's own ground beside their ink, and the goals
  panel's inks name `.pg-goals`, so every new ink is measured; the gate reads ALL PASS with them. The sheet is in the
  audit's sheet list.
- **The picker's rows are links that stand alone**, so they are the ghost button on an anchor, not a bare text link (the
  tap-target rule); that takes one row in the control census.
- **A process slip:** one edit to the programme screen's test file was made with a stream editor, not the file tools the
  brief asks for. The result was checked and the file has been edited only with the file tools since.
- **Red first was not strict for every piece.** The Tickets total counting left-open work, the run facts join and the new
  components had their tests written beside the code rather than before it; each decider's guard was then checked by a
  mutant on a scratch copy (below).

## Mutants

Run on a scratch clone of the branch, one exact edit at a time, each against the test files that own the decider.
43 mutants over the tree's join, where it opens, the filter, the two figures, the run facts, the project count, the fold
memory, the counters and picker, the lifecycle reader, the work read, the goals panel's rule, the header's door and the
tab's scroll. The first pass killed 31; 11 survived and one did not apply (a misspelt guard). The survivors were real gaps,
each now pinned and killed: the runs fallback drawing no tree even with items, a carried-out ticket not started (and not
scrolled to), a finished phase holding a started ticket opening, an unfinished phase opening, an epic the plan marks
dropped starting folded, a ticketless checkpoint kept by a matching title under All, a dropped ticket's project left out,
the current programme heading the picker, and the first started ticket scrolled once per programme, not on a re-read. One
survivor was equivalent: the header's check that the door took the change, which the step-up's contract already
guarantees (every refusal throws), so the check was removed rather than pinned.

The programme screen's test file does not load in the scratch clone (the clone's linked packages trip the dev server's
file allow-list on one stylesheet import), so the three work-read mutants were re-run in the work tree itself, each applied
and reverted with the file tools: two killed, and one equivalent (`workMapReadOf`'s own slug check repeats the one inside
`workCardOf`, so removing either changes nothing; kept, as it reads plainly).

## The 240-ticket numbers

Measured in the browser harness (5 phases, 24 epics, 240 tickets; Refined, light; from the act to the second frame after
it; a long-task observer running), on a loaded fleet box, two runs:

| Act | Target | 1280 wide | 390 wide | Bound asserted |
|---|---|---|---|---|
| Mount (the Work map tab opened) | 200 ms | 45.5 and 32.4 ms | 34.5 and 30.2 ms | 1000 ms |
| A fold toggle | 50 ms | 25.5 and 26.9 ms | 18.6 and 14.9 ms | 250 ms |
| One typed filter character | 50 ms | 49.4 and 35.6 ms | 27.8 and 25.2 ms | 250 ms |
| Longest task | none over 200 ms | 0 ms | 0 ms | 200 ms |

Every act is inside its target; the typed character at 1280 came within a millisecond of it once.

## Found by the browser leg

- **A caps answer with no cap in it threw inside the read's callback**, an unhandled rejection the page reported as an
  error (the browser fixtures answer the caps read with nothing). The header's Active counter now takes a malformed answer
  as it takes a failed read: no cap shown. Pinned by a screen case that is red on the old line (an unhandled rejection) and
  green on the new one.

## For the ledger

- **No console client existed for the programme lifecycle `state` door, and no console reader of a programme's
  `lifecycle`.** The plan adds both under the names programme lifecycle W6 planned (`programmeLifecycleWords.ts`, one
  client in `lib/api.ts`), for W6 to extend. The header uses that door, as ruled: Pause and Resume each ask a why, Resume
  takes the step-up, and no door is drawn when the row carries no lifecycle.
- **The plan read names at most two runs per ticket** (`runId`, `lastFailedRunId`). The spec's "one pill per run that
  worked on it" needs a per-ticket run list from the server; a follow-up, not this wave.
- **`WorkMapView` alone cannot draw the spec's tree** (no epic state, project or waves, no ticket checkpoint, project,
  identifier or sync); the tree joins it with the same read's `PlanView`, which the page already receives.

## Pictures

Before and after pictures are kept outside the repository and named in the wave-done; none is committed.
