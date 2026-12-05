# Programme screen wave 2: the Runs & claims tab (task note)

Desktop polish wave 235. Plan: `docs/superpowers/plans/2026-12-05-programme-runs-claims.md`. Spec:
`2026-12-03-programme-work-map-design.md` (approved 2026-12-04), section 4 and section 5's look.

## State

- 2026-12-05: plan written and pushed as a draft for the coordinator's go.
- 2026-12-05: the coordinator's go, with rulings (plan section 10). Built: the Runs table with its Finished fold, the Claims
  panel with Break, Stored secrets at the tab's foot, and wave 1's carries. Mail is not in this wave.
- 2026-12-05: the first review, and its fix round (below): the pictures, the keyboard and announcement seams, the ticket
  reasons and the plan's stale lines.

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
  included. After the first fix round: a success says "Claim #N broken" in a polite status and the row leaves the list (the
  project read carries no broken rows), a 2xx the console cannot read says the break may have landed, and the focus goes
  to the panel's heading in both, and after a refusal that took the row away.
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
| F6 the disabled fold head's hover | **taken in the first fix round.** It was left at first on a wrong reason: the design system's ghost button lifts and presses only when it is enabled, and this head lifts because the screen made it `aria-disabled` to keep it in the tab order. So the rule is the screen's own: on the head's `aria-disabled` state, no hover or press ground and no press scale (the hover half under `@media (hover: hover)`, as the hover census requires), pinned in the Work map's look case |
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

## Fix round 1 (the first review)

The review found no defect of the shipped contract and asked for the proof the brief named and the keyboard and announcement
seams. Each change below has its case, measured red before the fix or under a mutant on a scratch clone.

- **Pictures**: before (main) and after (this branch), at 390, 768 and 1280, both skins and both palettes, of a fixture
  programme with live and finished runs, a review nested under its work run, an active and a lapsed claim, and the Break
  sheet open. Kept under my temp root, never committed, named in the wave-done.
- **Refresh re-reads every suite**: the screen's Refresh case counts the signals reads before and after the epoch moves.
- **The memoisation is guarded**: a jsdom case counts each row's draws, proving Show more draws only the new rows and a
  clock tick draws again no Finished row whose words did not move. A closed row reads the clock only in its "ago" words, so
  it is drawn again on a tick only when they change. The 200-run timing case keeps its generous bounds, for the queue's
  loaded runners; the measured numbers above stand.
- **Break**: a polite status says "Claim #N broken", the focus goes to the panel's heading, and so it does when the sheet
  closes after a refusal took the row away. The break client tells a 2xx it cannot read ("the break may have landed; the
  list is read again") from a request that never left.
- **Show more** is never disabled, so it keeps the focus while a page reads; its status says it is reading, then how many
  rows the press added, and the press that draws the last rows moves the focus to the first new row. A browser case
  presses it with the keyboard past every page boundary.
- **Live regions**: the Work map's no-match status, Copy's status and the two new statuses collapse out of flow with no size
  when empty and stay in the accessibility tree, never `display: none`; Copied is emptied after it is said.
- **The Ticket dash says why**: the plan not read yet, no plan read on this server, the read failed, no plan, or the plan
  names no ticket for this run.
- **The disabled fold head** no longer lifts (wave 1's F6, above).
- **Advisories**: the Claims panel waits for the runs before saying it has none; the row's words moved to the words file and
  the unread `NOTES_LABEL` is gone; the screen suite's shared setup answers the claims and signals reads, so the failed
  closed-runs case checks the whole screen for alerts again.
- **Mutants**, on a scratch clone at the round's code: 17, one per new guard (the comparator and the memo, Show more's
  enabled state, focus and status, the epoch in the suite keys, Copied's clearing, the three live-region rules, the heading's
  focus, the break status, the unreadable answer in the client and the panel, the ticket reasons in the decider and the
  panel, the runs-heard gate, the fold head's rule); all 17 killed on a failed assertion. The browser keyboard case fails
  under both the disabled Show more and the missing focus move.
- **Carried by the coordinator, not this round**: the clock's re-render cost while a dispatch is pending; suite reads not
  aborted on leaving the tab; a claim past its lease but unswept recorded broken; the refusal table's hand-kept completeness
  list; the measured path-lines assertion.

## For the ledger

- **Mail moves to a wave of its own** (the coordinator's ruling). No console read gives a programme's mail:
  `GET /api/mail?program=` is box-token only and carries no body. The coordinator files the follow-up.
- **A run's ticket is not on the wire.** `runs.ticketId` is stored but neither `RunSummary` nor `RunHit` carries it; the tab
  joins it from the plan read, which names only a ticket's current run and its last failed run (it carries no done run, so
  the first version of this note over-stated the join), and shows "—" with the reason where none names it, one reason per
  state of the plan read. Follow-up: a ticket field on both wire shapes.
- **Three facts left the row for the run's page, deliberately**: a stuck row's "holds a workspace" marker, the dispatch
  age, and the workspace in the row's title. The run's page, one tap away on the row's link, keeps all three.
- **The closed runs read (`find`) carries no tip, items, review rounds or last move**, so a Finished row draws those as
  absent with the reason in its title. Follow-up: those fields on `RunHit`, if a Finished row should show them.
- **A live run's hand-off commit is drawn and called the hand-off**, never the live branch tip: no read carries the tip.
- **The console's break door was described as unnamed.** The Hot files strip's header and the claims client's comment said
  the break door is "deliberately unnamed everywhere"; the approved spec puts Break on the programme screen, so both
  comments are narrowed to what is still true (the strip offers no break).
