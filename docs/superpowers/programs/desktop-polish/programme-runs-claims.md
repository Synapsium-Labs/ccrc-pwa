# Programme screen wave 2: the Runs & claims tab (task note)

Desktop polish wave 235. Plan: `docs/superpowers/plans/2026-12-05-programme-runs-claims.md`. Spec:
`2026-12-03-programme-work-map-design.md` (approved 2026-12-04), section 4 and section 5's look.

## State

- 2026-12-05: plan written and pushed as a draft for the coordinator's go.
- 2026-12-05: the coordinator's go, with rulings (plan section 10). Built: the Runs table with its Finished fold, the Claims
  panel with Break, Stored secrets at the tab's foot, and wave 1's carries. Mail is not in this wave.

## What was built

- **Runs** (`RunsPanel.tsx`, deciders in `runsTable.ts`): one table, newest run first, each work run's reviews indented
  beneath it, a review whose work run is not in the frame standing alone with "reviews #N". Columns: run, ticket, project,
  state, tip, suite, rounds, items, last activity. Each cell carries a small label when the row stacks, said to a screen
  reader at every width; the header row is drawn once the panel is at least 64rem wide (a container query). The facts
  today's row drew that are not columns ride the row's notes line, each through its existing reader, and a stuck row keeps
  Abandon on the row. Finished folds the closed runs, 20 drawn at a time, reading `find`'s next page of 50 when the drawn
  rows reach the end of what is held.
- **Suites**: one signals read per drawn work run, at most four in flight, Finished rows read only once drawn; Refresh reads
  them all again.
- **Claims** (`ClaimsPanel.tsx`, deciders in `claimsTable.ts`): one `GET /api/claims?project=` per distinct project of the
  programme's runs, live and closed, polled every 30 s; the rows whose run is one of this programme's, active first. Break
  opens a confirmation naming the holder, the first path and the run, calls the break door once, and re-reads after a
  success or a refusal; each refusal is one sentence (`BREAK_REFUSAL_TEXT`), the network failure and an unknown word
  included.
- **Two clients**, one per door: `projectClaims(project)` and `breakClaim(id)`.
- **The tone table** moved to `stateTone.ts`, with the three claim words added; `expiresIn` moved to `fleet/claimWords.ts`,
  so the Hot files strip and the Claims panel read one writer.

## Wave 1's carries

| Carry | Done |
|---|---|
| F1 `aria-controls` on the tabs | only the selected tab names its panel; wave 1's note corrected in place |
| F2 Refresh's test | the case now proves the goals, the plan, the closed runs and the tab's claims are read again |
| F3 width pins | the picker and the run pill keep the tap floor's width, pinned |
| F4 dead words | `PROVED_WORD` and `NOT_PROVED_WORD` removed; `WORK_TITLE` is now the tree's heading (C7) |
| F5 pressed-ground contrast | **taken differently, measured**: adding the done and attention inks to the gate's pressed list fails one theme (the done ink on the pressed ground, 4.38 against 4.5), and tokens are not this wave's to change. The cause was the run pill's label drawing tone inks straight on the ghost anchor's pressed ground, so the label now paints its own surface, as the gate's rule for a chip inside a pressed control says, and the gate is unchanged (no edit to the held file). Pinned in the Work map's stylesheet case |
| F6 the disabled fold head's hover | **left**: the hover is the design system's ghost variant, shared by every ghost button; a disabled-state hover rule belongs in the design system, not in one screen |
| F7 state door sentences | `not-configured` and `bad-request` have their own sentences |
| F8a carried-from line | at `--fs-xs` in the row's secondary ink |
| F8b repeated ticket rules | the four `.pw-ticket` rules that repeated the map's are removed |
| F8c the plan's rule name | wave 1's plan names `isActiveRun` |
| C7 | the tree has a level-2 "Work" heading after the goals panel; the no-match status region is mounted empty; Clear moves focus to the text box; a met checkpoint's exact time is in its evidence as a `<time>` |

## Measured

- **200 runs** (12 live, 4 of them reviews, 188 closed over four `find` pages), in Chrome over the production build, from the
  click to the first frame after the rows commit: the tab's mount 11 ms at 1280 and 12 ms at 390 (target 200 ms); opening
  Finished 20 ms at both (target 50 ms); each Show more 21 to 49 ms at 1280 and 24 to 47 ms at 390 (target 50 ms); no long
  task. The first build missed the 50 ms targets (Finished 87 ms, Show more up to 201 ms, long tasks up to 106 ms) because
  every settled suite read drew every row again; the rows are memoised now and each row is handed its own suite only.
- **Mutants**, on a scratch clone: 28, one per decision and guard this wave added; 27 killed. The survivor said Copied before
  the clipboard's promise settled, because the copy cases waited only for the final word; a case now holds the clipboard
  unanswered and proves the status stays empty, measured red against that mutant.
- **Red first, not everywhere.** The deciders and words were written red first, and every carry's case was measured red
  before its fix. The tab's own component cases and the two clients' cases were written after their code; the mutant run
  is what stands behind them.
- The contrast suite caught the new stylesheet missing from its audited list and three of its ink rules naming no ground;
  the sheet is listed and the rules now sit under the panel that sets the ground.
- One typecheck run and one browser run were killed by the test slice's memory cap and were re-run alone, clean.
- **The first fast run was red**, on four guards the local runs had not included, each a real miss and fixed in the next
  push:
  - The claims deciders' file, `claimsPanel.ts`, and the panel, `ClaimsPanel.tsx`, are one file on a case-insensitive
    disk. The deciders are now `claimsTable.ts`, beside `runsTable.ts`.
  - The new browser file served the shared build without the `dist = sharedDist()` line the build guard reads. It now
    has it.
  - The delegation census found `lease` in four new PWA files: the claim row's field, its column key and its class.
    That is a claim's lease, not the delegation broker's, so they are renamed to `expiry`; the column still reads
    "Lease".
  - The hibernation census still counted the abandon sheet's coordinator read in `ProgrammeRuns.tsx`, but the read
    moved into `RunsPanel.tsx` with the Runs table. The census row is split in two.
- **The Work map bars take the overview card's rounding** (a peer's packet, desktop polish wave 233): `percentDown(n, m)`
  floors `n × 100 / m`. The old code took `n / m × 100`, which drew the bar for 29 of 100 as 28%, because 0.29 × 100 is
  28.999…. The new case was red before the fix, because `percentDown` did not exist yet. The 28% bar was measured on main
  by the peer who sent the packet, not on this branch.

## For the ledger

- **Mail moves to a wave of its own** (the coordinator's ruling). No console read gives a programme's mail:
  `GET /api/mail?program=` is box-token only and carries no body. The coordinator files the follow-up.
- **A run's ticket is not on the wire.** `runs.ticketId` is stored but neither `RunSummary` nor `RunHit` carries it; the tab
  joins it from the plan read, which names only a ticket's current, last failed and done runs, and shows "—" with the
  reason where none names it. Follow-up: a ticket field on both wire shapes.
- **The closed runs read (`find`) carries no tip, items, review rounds or last move**, so a Finished row draws those as
  absent with the reason in its title. Follow-up: those fields on `RunHit`, if a Finished row should show them.
- **A live run's hand-off commit is drawn and called the hand-off**, never the live branch tip: no read carries the tip.
- **The console's break door was described as unnamed.** The Hot files strip's header and the claims client's comment said
  the break door is "deliberately unnamed everywhere"; the approved spec puts Break on the programme screen, so both
  comments are narrowed to what is still true (the strip offers no break).
