# Programme screen wave 2: the Runs & claims tab (task note)

Desktop polish wave 235. Plan: `docs/superpowers/plans/2026-12-05-programme-runs-claims.md`. Spec:
`2026-12-03-programme-work-map-design.md` (approved 2026-12-04), section 4 and section 5's look.

## State

- 2026-12-05: plan written and pushed as a draft for the coordinator's go.
- 2026-12-05: the coordinator's go, with rulings (plan section 10). Built: the Runs table with its Finished fold, the Claims
  panel with Break, Stored secrets at the tab's foot, and wave 1's carries. Mail is not in this wave.
- 2026-12-05: the first review, and its fix round (below): the pictures, the keyboard and announcement seams, the ticket
  reasons and the plan's stale lines.
- 2026-12-05: the second review, and its narrow fix round (below): every Show more press said again, the row memo held on the
  real screen, and the proofs the review found missing.
- 2026-12-05: the third review, and its small patch round (below): a press that draws held rows and then meets a failed page
  says what it drew, and the comparator's run and place are proved.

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
  click to the first frame after the rows commit. **These are prior measurements**, taken at the build's head before both fix
  rounds and not re-measured since; the timing case still runs with its bounds unchanged: the tab's mount 11 ms at 1280 and 12 ms at 390 (target 200 ms); opening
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
- **The memoisation is guarded, for the panel on its own**: a jsdom case counts each row's draws, proving Show more draws only
  the new rows and a clock tick draws again no Finished row whose words did not move, with the panel's props held fixed. A
  closed row reads the clock only in its "ago" words, so it is drawn again on a tick only when they change. The 200-run timing
  case keeps its generous bounds, for the queue's loaded runners. The second review found this guard could not see the real
  screen, where the memo did not hold once a plan was read (the second fix round, below).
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

## Fix round 2 (the second review)

A narrow round: a keyboard path still missed the agreed feedback, and the memo guard could not see the real screen. No layout,
door or scope was added. Each change has its case, measured red before the fix or under a mutant on a scratch clone.

- **Every Show more press is said again.** The status is one polite region that never moves; each thing it says is a fresh
  node keyed by its own number (the door's live region in `ConnectSheet.tsx` does the same), so a press that adds as many
  rows as the last one is still a change a screen reader announces. The cases look for a new node in the region after each
  press, never for words that were already there. A press that draws nothing is never counted: a page that fails after every
  held row was already drawn, or a fold closed while a press waits, drops the rows that press asked for and empties the status;
  a press while the page has failed with nothing more held does nothing (Try again reads it); and a re-read that holds fewer rows
  says no count rather than a negative one. (This round filed every failed page under "draws nothing", which held only when
  every held row was drawn before the press; the third fix round, below, corrects it.)
- **The browser keyboard case holds each later page** until it lets it go, so a press is seen waiting whatever the runner's
  load, and it proves each press said something new. Three presses wait on a page, and every press adds 20 rows but the last.
- **The row memo holds on the real screen.** The work read hands out one value per answer (`useWorkRead`), so the tickets
  derived from it keep their identity across the screen's other renders. A row compares its run rather than its rebuilt table
  entry, and a closed row ignores the fleet's sessions, the stall clock and Abandon, which it never reads. What is guarded now:
  on the screen with a plan read in, a list frame, a fleet frame and a runs frame that moves none of this programme's runs, and
  the clock, draw no unchanged Finished row again; the live row still moves with the clock; and Refresh brings a new ticket and
  a fresh suite read to a drawn Finished row. A run that does move, a new plan read, a suite that settles and the clock a live
  row reads still draw their rows. (Only the last two were guarded by a case in this round; the third fix round, below, adds
  the cases for a run and a place that move.)
- **The proofs the review found missing**: Break's settled focus with the opener still standing (the unreadable answer keeps
  the row, so only the "always" arm moves the focus); a drawn Finished row's own Refresh key; a second Copy before "Copied" is
  emptied, so the press-time reset decides.
- **The plan and note**: "stuck" for the last "stalled"; the three facts placed exactly ("For the ledger", below); the memo's
  scope as guarded; the timing numbers marked as prior measurements.
- **Mutants**, on a scratch clone at the round's code: 13, one per guard (the same-text node, the failed-page reset's status
  and rows, the closed fold, the press while failed, the count's floor, Break's settled focus, the closed suite key's epoch,
  the comparator's live arm, Copy's press-time reset, the work read's memo, a closed row's unread props, the entry compared by
  its run); all 13 killed on a failed assertion. The browser keyboard case also fails under the same-text mutant.
- **Carried by the coordinator, not this round**: Break pressed twice (P4), Cancel while a break is in flight (A2), the focus
  target when a review nests under an already drawn parent (A4), a failed Copy after a "Copied" (A5), Cancel before a
  refusal's re-read lands (A6), and the wide layout's picture and measurement (R1).

## Fix round 3 (the third review)

A small patch round: one announcement gap and one comparator proof. No layout, route, fetch or Mail panel was added, and the
working comparator is unchanged. Each change has its case, measured red before the fix or under a mutant on a scratch clone.

- **A press that draws held rows and then meets a failed page says what it drew.** A press can draw rows already held and ask
  for the next page in the same act (50 held, 40 drawn: it draws 10 and asks for 10 more). If that page fails, the 10 rows stay
  drawn and their count is said as a fresh node in the one polite region, beside the failed page's own alert and Try again.
  Only the part the press could not fill is dropped, so the page Try again reads draws nothing until the next press. A press
  that drew nothing before its page failed still empties the reading status with no count. A case on the real screen proves it,
  with a page the case rejects itself: a fresh status node, the 50 rows kept, and 50 rows still after Try again's page lands.
- **The comparator's other direction is proved.** With every other input held, a live run that moves and a Finished run that
  moves each draw their new state, and a review whose work run leaves the list stands alone and links that run, though the
  review is the same object.
- **The Row comment says what the memo covers**: unrelated frames and ticks draw no unchanged Finished row; a new plan answer is
  a new ticket map, so it draws every drawn row once; and a runs frame that moves one of this programme's runs reads the plan
  again, so it can do the same.
- **Mutants**, on a scratch clone at the round's code: the partial-announcement guard, the dropped unfilled part, the failed
  arm's status when the press drew nothing, the run's identity, and both place flags; all five killed on a failed assertion.
  Dropping only the nesting flag, or only the reviews-link flag, survives and cannot be killed: for one run the two flags decide
  each other (a review nested under its work run has no reviews link, and the same review standing alone has one), so either
  flag alone still draws the row again. Those two are reported as surviving, not as kills; the run-identity removal and the
  joint removal of both flags are the separate kills. Closing the gap would change the comparator, which the coordinator ruled
  out for this round.
- **An ordering edge, kept out of this patch (the coordinator's ruling) and not fixed**: a press made after an answer has drawn
  but before that answer's effects run can be taken by those effects before the press's own rows draw. The rows then draw, but
  their count is not said. The sequence was seen twice in jsdom, with real timers, while the new screen case was being built;
  neither sighting is a mutant kill:
  - The case pressed as soon as Try again's alert left, while that page was still landing. The landing render committed with 80
    rows held and 50 drawn, and its effect ran only once the press had already set its start. That effect found no new rows and
    said nothing. The press's own render then drew 70 rows with nothing said. Seen with a temporary log in the effect, on this
    round's code before the case had its settle step.
  - In a run of both files on the scratch clone, the case's first press, made as soon as the first 20 rows were seen, was taken
    the same way by the first page's effects. That run had the partial-announcement mutant in, which does not touch that press.
  - The scheduling needed to see it: the case presses directly after a wait that saw the answer's rows, before that answer's
    effects have run. The case now lets each answer's effects run first, and it still proves the fresh count, the kept rows,
    the failure alert and Try again with nothing carried.
  - Unmeasured: whether a real browser reaches it, and whether 92c2c51e58 or main's code shows it under the same scheduling.
    The press-consuming effect has the same shape there; only this round's failed-page arm changed.
- **Carried by the coordinator, not this round**: focus after a press that adds no rows on a shrinking re-read (R3-A1); the
  Finished rows above the first page dropped, with nothing said, when the closed runs are read again (pre-existing); the stale
  location comment on `StuckRow`, which still names the programme page; and the earlier carries above.

## For the ledger

- **Mail moves to a wave of its own** (the coordinator's ruling). No console read gives a programme's mail:
  `GET /api/mail?program=` is box-token only and carries no body. The coordinator files the follow-up.
- **A run's ticket is not on the wire.** `runs.ticketId` is stored but neither `RunSummary` nor `RunHit` carries it; the tab
  joins it from the plan read, which names only a ticket's current run and its last failed run (it carries no done run, so
  the first version of this note over-stated the join), and shows "—" with the reason where none names it, one reason per
  state of the plan read. Follow-up: a ticket field on both wire shapes.
- **Three facts are not drawn on the row, deliberately**: the dispatch age and the workspace in the row's title are on the
  run's page, one tap away on the row's link. A stuck run's "holds a workspace" or "holds a session" marker is not on the
  run's page (the first version of this note said it was): it was the stuck band's own row (`StuckRow`), which the programme
  page drew for a stuck run before this wave, and it stays on the Runs screen's stuck band. The run's page draws the facts it
  is made from, the workspace and the worker, so nothing became unreachable.
- **The closed runs read (`find`) carries no tip, items, review rounds or last move**, so a Finished row draws those as
  absent with the reason in its title. Follow-up: those fields on `RunHit`, if a Finished row should show them.
- **A live run's hand-off commit is drawn and called the hand-off**, never the live branch tip: no read carries the tip.
- **The console's break door was described as unnamed.** The Hot files strip's header and the claims client's comment said
  the break door is "deliberately unnamed everywhere"; the approved spec puts Break on the programme screen, so both
  comments are narrowed to what is still true (the strip offers no break).
