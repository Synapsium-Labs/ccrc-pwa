# Overview card goals (desktop polish wave 233)

Task note for the plan `docs/superpowers/plans/2026-12-05-overview-card-goals.md`. Spec:
`2026-11-29-session-overview-card-design.md`, section 2.8, "Programme lists its goals".

## State

- Go given, with the order of plan section 7. Built and proved: the goal rows' deciders (`goalRows.ts`), the one rounding
  (`percentDown.ts`), the link address (`goalHref`), the read (`useProgrammeGoals.ts`) and the rows (`GoalRows.tsx`), each
  with its tests, red first.
- Waiting for wave 232 to land: the header view's `programme`, the Programme section drawing the rows, the Goals door out
  with every reader, the row CSS, the census rows, the browser cases and the pictures.

## For the ledger

- **The card's one new read.** The session screen now asks the programme's plan read (`GET /api/programmes/:slug/plan`, the
  same read and hook as the programme screen's Work map), and this is the only new read the card makes. It is asked only
  while the card's Programme section is open and the session has a programme: once on arrival or unfold, and once more each
  time the plan key moves (the programme's runs or items). A folded section asks nothing. No new route or client call.
- The Goals door leaves the card and the code; the goal rows replace it. Past four rows, "See all" links the programme
  screen, which opens on its Work map tab.
- The Work map's bars read 29 of 100 as 28% (a floor of `n / m × 100`). `percentDown` rounds on `n × 100 / m`; the bars move
  onto it by a peer packet to the words file's holder (wave 235); until that lands, or if it is declined, the rounding lives
  in this wave's own module and the bars move onto it, so main ends with one rounding.
