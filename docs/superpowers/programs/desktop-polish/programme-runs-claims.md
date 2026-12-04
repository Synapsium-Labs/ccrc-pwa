# Programme screen wave 2: the Runs & claims tab (task note)

Desktop polish wave 235. Plan: `docs/superpowers/plans/2026-12-05-programme-runs-claims.md`. Spec:
`2026-12-03-programme-work-map-design.md` (approved 2026-12-04), section 4 and section 5's look.

## State

- 2026-12-05: plan written and pushed as a draft for the coordinator's go. Nothing is built.

## For the ledger

- **No console read gives a programme's mail.** `GET /api/mail?program=` is box-token only and carries no body; the plan
  proposes `GET /api/programmes/:slug/mail` (plan section 5) for a ruling before any of it is built.
- **A run's ticket is not on the wire.** `runs.ticketId` is stored but neither `RunSummary` nor `RunHit` carries it; the tab
  joins it from the plan read, which names only a ticket's current, last failed and done runs.
- **The closed runs read (`find`) carries no tip, items or review rounds**, so a Finished row draws those as absent with the
  reason in its title.
- **The console's break door was described as unnamed.** The Hot files strip's header and the claims client's comment said
  the break door is "deliberately unnamed everywhere"; the approved spec puts Break on the programme screen, so both
  comments are narrowed to what is still true (the strip offers no break).
