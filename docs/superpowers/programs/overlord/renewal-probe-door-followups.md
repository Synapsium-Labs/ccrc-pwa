# The renewal probe door's follow-ups: task note

Wave 351 of the Overlord programme, run 5333, dispatched by call 4047. It extends the wave 350 task note
(`renewal-probe-race.md`), which stays as it is; this note says what changed since. The programme's coordinator folds what
the ledger should learn from both notes into the ledger. No deviation number was allocated or used.

The four items are the gaps the second review of #4502 found (none blocked landing; the coordinator ruled, call 4028, that
they come here).

## What changed

1. **F1, the route pin for the carded deadline.** The route passes the `carded` generation's deadline to the decider
   (`deadlineAt: g.deadlineAt`), and no route case read a card at or after it. The new case in
   `continuity-probe-route.test.ts` mints a renewal, moves the clock past the 45 s `carded` deadline, records a full read
   of the current card, and expects `probe-none-open`. With the field replaced by `null` it reads `probe-not-yet-open`
   (mutant M1 below).
2. **F2, one rule for "will this card read be fed".** `cardReadEventOf` (`renewalFeed.ts`, L1, beside `beforeDeadline`)
   answers the `card-read` event the lane feeds for a `carded` generation's card read, or null when there is no read or it
   was made at or after the deadline. The lane's `cardReadFeed` builds its event from it, and the probe door's `carded`
   window (`noRoundAnswer`) waits only when it answers a matching event. One predicate serves both with no ring bent: both
   callers and the predicate are in C3, the door and `renewalFeed.ts` are L1 and the lane is L4, so every import points
   inward. A new lane case pins the deadline side (a matching read made at the deadline is not fed, and the pass degrades
   the generation). The wave 350 note's sentence that the door judges the read "as `cardReadFeed` judges it" is now true
   by construction.
3. **F3, comments.** `shared/refusal.ts`'s doc comment on `PROBE_REFUSALS` and the probe route's comments in `routes.ts`
   now give Table 11.6's wording (as item A narrows it), name the card read as the third cause of the 502, and say the
   answer is decided from the generation, its start rounds and its card read.
4. **A, the probing window after a failed round.** `startRoundOpens` (`probeSchedule.ts`, L1) is the lane's own rule for
   when a `probing` generation's start round opens: no start round stands past the failed ones it counts, none of its
   rounds is open, and either none failed yet or the card was read again after the failed one was answered
   (`reReadAfter`). `probeSchedule`'s `probing` branch and the door's `probing` arm both call it. This is the "take the
   answer from `probeSchedule`'s own `probing` branch" option of the brief, done by lifting that branch's open rule into a
   function both call, rather than by calling `probeSchedule` whole (whose other inputs, compactions, context and idleness,
   the door does not read and would have to invent). So after a failed round the door answers `probe-none-open` until the
   card is read again, where it answered `probe-not-yet-open` on counts alone and a session that asked without re-reading
   waited out the client's 75 s for a round that opens only after that re-read. The route reads the card read for
   `probing` only after a failed round, as `cardReadOfStart`'s `at` (any full read by the conversation since its start,
   current card or not, exactly as the lane reads it); a failed read of it answers `unmeasured` (502). Table 11.6's
   `probe-not-yet-open` row is updated to match. So the door answers `probe-not-yet-open` when the schedule would open the
   start round, bar the lane's empty-try memo: an empty start round over the snapshot that already failed its reads is
   remembered, and later passes skip it until the probing deadline. The door does not read that memo (wave 354).

## Pins moved

- `continuity-probe-route.test.ts`: wave 350's case "answers probe-not-yet-open after a failed first round" is replaced by
  one that expects `probe-none-open` after a failed round with no re-read (and with a read at the instant the round was
  answered, which is not after it), then `probe-not-yet-open` after a re-read a second later, then a 502 when that card read
  fails, then `probe-none-open` at rest. Its first assertion was measured red on main ae25981bcf (main answered
  `probe-not-yet-open`).
- `continuity-probe-door.test.ts`: the `probing` arm's cases take rounds and a card read time in place of counts. The old
  pin `probing, 1 failed, 1 asked: not yet` is gone; the new case holds a failed round with no re-read, a read before it,
  a read at its answer, and an unmeasured read as `probe-none-open`, and a read after its answer as `probe-not-yet-open`.
- `sim/probeDoorSets.ts`: the probe schedule's mutants C2, C3, C4, C18 and C26 are re-anchored on the moved text, each
  with the meaning it had; every one is still killed (`sim/mutation-floors`).
- Unchanged, and why: `shared/injected-prompts.mjs` and its characterization (the first prompts' order, read the card and
  then ask for the probes, is still accurate); `start-doors-characterization` and `overlord-gate-doors` (they ask with no
  live continuity generation, where `probe-none-open` is still the answer); `ccrc-api-probe` (the client's wait on
  `probe-not-yet-open` is unchanged; only when the server answers it changed).

## Mutants

Run by hand in a scratch checkout of the wave's tip (`mutation-run.py` runs Python modules only), each against the door,
route, lane and schedule suites; every one was killed:

| Mutant | Killed by |
|---|---|
| M1 the route hands the decider no carded deadline (`deadlineAt: null`) | route: the F1 case. Door, lane and schedule stay green, as expected: only the route reads the field |
| M2 `cardReadEventOf` ignores the deadline | lane: the new deadline case; door: the carded card-read case; route: the F1 case |
| M3 `cardReadEventOf` matches any card (`hashMatches: true`) | lane: the older-hash case; door: the carded card-read case; route: the stale-card case |
| M4 `startRoundOpens` opens round 2 without a re-read | lane: the one-failed-round case; door and route: the A cases; schedule: the re-read cases (two) |
| M5 the route never reads the card for `probing` (`value: null`) | route: the A case |

M2, M3 and M4 are mutants of the shared rules, and each turns both the lane's and the door's tests red, as the brief asked.
