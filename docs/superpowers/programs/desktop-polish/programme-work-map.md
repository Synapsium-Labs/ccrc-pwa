# Programme screen wave 1: header, tabs and Work map (task note)

Desktop polish wave 234. Plan: `docs/superpowers/plans/2026-12-04-programme-work-map.md`. Spec:
`2026-12-03-programme-work-map-design.md` (approved 2026-12-04), sections 2, 3.1, 3.2 and 5's look.

## State

- 2026-12-04: plan written and pushed as a draft for the coordinator's go.
- 2026-12-04: go given, with three rulings and four corrections, folded into the plan's section 9. Building.

## For the ledger

- **No console client existed for the programme lifecycle `state` door, and no console reader of a programme's
  `lifecycle`.** The plan adds both under the names programme lifecycle W6 planned (`programmeLifecycleWords.ts`, one
  client in `lib/api.ts`), for W6 to extend. Pending the coordinator's ruling on which pause door the header uses.
- **The plan read names at most two runs per ticket** (`runId`, `lastFailedRunId`). The spec's "one pill per run that
  worked on it" needs a per-ticket run list from the server; a follow-up, not this wave.
- **`WorkMapView` alone cannot draw the spec's tree** (no epic state, project or waves, no ticket checkpoint, project,
  identifier or sync); the tree joins it with the same read's `PlanView`, which the page already receives.

## Pictures

Before and after pictures are kept outside the repository and named in the wave-done; none is committed.
