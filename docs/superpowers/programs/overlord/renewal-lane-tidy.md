# Renewal lane tidy (overlord wave 354)

The minor findings two reviews left on #4518 (the probe door follow-ups) and #4533 (the degraded item repeat), and the
retirement of the generation machine's unsent `renew-now` event. Only A3 changes what a route answers; C removes dead
code; the rest is wording, tests and mutants. No deviation number was needed.

## Items

- **A1** `probeSchedule.ts` (the comment above `startRoundOpens`), `probeDoor.ts` (the `probing` window) and
  `renewal-probe-door-followups.md` (item 4) now say the door answers `probe-not-yet-open` when the schedule would open the
  start round, bar the lane's empty-try memo, which the door does not read. Wording only.
- **A2** `continuity-probe-door.test.ts`: a new case with a spot round open, no start round standing and `probeRounds` 0
  answers `probe-none-open` (and `probe-not-yet-open` once that round is answered). Measured red with the open-round clause
  deleted from `startRoundOpens`: 1 failed, 47 passed. The old case's comment now says the stands clause decides it.
- **A3** `routes.ts#noRoundFactsOf`: for `probing` with `probeRounds` above 0, the card is not read once the start round
  for the step stands (`starts[probeRounds]`); the facts carry the same "not read" unmeasured value the `probeRounds` 0
  arm uses. Red first in `continuity-probe-route.test.ts`, the new case "a second start round answered and not yet fed":
  with a failing card read it answered 502 `unmeasured` on main, and answers 409 `probe-none-open` with the card read never
  asked after.
- **A4** `continuity-generations-lane.test.ts`, "…and the deadline degrades the generation": asserts the state is
  `degraded`, not only "not probing".
- **A5** `continuity-probe-route.test.ts`, the carded deadline case: its comment says "after", as the case reads 1 s past
  the deadline.
- **A6** `sim/renewalActSets.ts`: `cardReadEventCases` and the set `renewalFeed.ts#cardReadEventOf` with four mutants
  (K1 the deadline dropped, K2 current ignored, K3 current inverted, K4 a read at the deadline fed), floor 1 in
  `mutation-floors.json`. The cases also run against the real module in `continuity-renewal-feed.test.ts`.
- **A7** `probeDoor.ts`, `NoRoundCounts.probeRounds`: "of this carded generation".
- **B1** The spec's Table 3.3.11a `degraded` row and `renewal-degraded-item-repeat.md`: an earlier stay's item stands
  while it waits (open or checking), and once it is closed (answered, dismissed or withdrawn) during that stay; exit 6's
  second item is "of a generation that is not proven", from the renew answer's own act. `renewalActs.ts`: the header
  says "once per stay", and the doc above `raiseDegraded` "one item of each kind per stay".
- **B2** `renewal-degraded-item-repeat.md`, known edges: `closedAt` and `enteredAt` are both unclamped wall clocks, so a
  clock that steps back past an earlier item's close makes it stand and the new stay raises none. No code change.
- **B3** `continuity-renewal-acts.test.ts` (d2): the comment says only the step's raise reaches `raiseItem`, and the case
  counts the throw (1). `continuity-renewal-feed.test.ts` runs `raiseActCases` (and `cardReadEventCases`) against the
  real modules beside the other seven; the header of `sim/renewalActSets.ts` now says so.
- **C** `generationMachine.ts`: the `renew-now` event and its handlers in `active` and `degraded` are removed. A grep of
  `server/src`, `shared` and `pwa/src` found no sender (only the type and the two handlers). The operator's Renew now
  reaches the machine as a hard `due` through `renewalDue`'s `operator` row, as before. `sim/renewalDeciderSets.ts`:
  `GEN_EVENTS` drops the event (the exhaustive count is now 1152 x 17), the "Renew now from active" rule goes (the
  `active` due rule already covers a hard due), the `degraded` rule reads a hard due only, and the three chains that sent
  `renew-now` send `due` with class `hard`, so every behaviour they pinned stays pinned. No mutant or floor named the
  removed lines. The note's sentences that named the machine event are aligned; the spec names only the operator's
  Renew now, which stays.

## Measured

Each suite alone through the fleet test wrapper, on this branch:

- The probe door, probe route, generations lane, renewal acts, renewal feed and generation machine suites, with the anchors
  and citations guards: 8 files, 323 tests passed.
- The generation machine, the generation day and the Renew now door suites (the decider sets for `generationStep` run in
  the first two): 3 files, 71 tests passed.
- The mutation floors check, filtered to every set of `renewalFeed.ts`, `renewalActs.ts`, `generationMachine.ts`,
  `probeSchedule.ts` and `probeDoor.ts` (the files this wave touched), with the same-deciders and merge-base checks: 23
  passed, every mutant killed, `cardReadEventOf`'s four included.
- Red first: A3's route case on main's route (502 `unmeasured`); A2's door case with the open-round clause deleted.

## For the ledger

- Follow-up, unchanged: an index for the items read by title prefix (the schema file was held by another wave).
