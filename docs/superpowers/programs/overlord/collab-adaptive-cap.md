# The adaptive dispatch cap

Wave 322 of the Overlord programme, run 4911, draft #4244. It builds section 5 of the collaboration design
(`docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md`), "A dispatch cap that lowers itself on corroborated
congestion", to the plan `docs/superpowers/plans/2026-12-04-overlord-collab-adaptive-cap.md`. All thirteen of the plan's
open questions were ruled as recommended at the go (call 3320). Its departures are D-9334 to D-9338.

This piece needs nothing from Claude Code: every signal is read from a mechanism the product owns (the pressure lane, the
fleet listing, the stall watch's rows, the provider ladder's pass, the test wrapper's slot files), and the cap is decided
and enforced by the server.

## What was built

- **The vocabulary (L0).** `shared/runCap.ts` gains the five signal words (`memory`, `oom-end`, `stall-burst`,
  `provider-overload`, `test-queue`), the four move words, and the caps view's optional `capNow.adaptive` block, read by
  `readCapNow` alone: a malformed block is dropped and the rest of the answer stands (Q13). `shared/pressure.ts` gains
  the test queue's wire shape and its one reader, `readTestQueue`.
- **The test queue reading (D-9334, D-9337).** The agent's existing `pressure` op reply carries one more field,
  `testQueue` (`agent/src/testQueue.ts`): how many live waiters stand in the test wrapper's slot directory and since
  when the oldest has waited. A waiter is live when its pid answers `kill(pid, 0)`. An older agent omits the field, and
  the server reads that as unmeasured, so `test-queue` never fires from an old peer. The local arm answers the same.
  The pressure lane holds the reading beside its memory reading.
- **The policy (L1, `server/src/coord/adaptiveCap.ts`).** `signalsOf` names the signals a sample fires and the ones it
  could not measure; `adaptiveStep` lowers the cap to `max(1, min(e - 1, ceil(e / 2)))` when two or more distinct
  signals fire, at most once per 15 minutes; it raises one step after 30 clean minutes while a run waits on the cap
  (Q8), or one step per 60 clean minutes with no demand (Q11); it follows a moved ceiling, and drops to a lowered one.
  `adaptiveInForce` answers the block the caps view shows, and `null` for an absent, unreadable or 60-minute-old row.
- **The row (migration 157 by position).** `adaptive_cap_state` holds one row with one writer,
  `CoordStore.setAdaptiveCap`, called only by the lane. Its reader tells absent, a row and unreadable apart. The
  migration seeds the `cap-adaptive` Shadow lanes row as `shadow`.
- **The cap in force.** `capNowOf` takes the row, the arming and the moment. The value it answered before is now the
  ceiling (the operator's override or the derived cap, Q9), and a live row moves the cap in force beneath it. The
  automatic-cap notice compares the ceiling, so an adaptive move is never recorded as an automatic one.
- **The refusal.** A `cap-concurrency` refusal at a live effective cap also carries `source` (`adaptive`) and `signals`,
  on the dispatch door and the advance door alike. The coordinator skill's dispatch reference says what they mean.
  Nothing running is stopped.
- **The lane (D-9335, D-9336).** `server/src/adaptiveCapLane.ts`, on its own schedule row (`adaptiveCap`, every 60 s),
  gathers the sample, asks the policy, writes the row on a change, and records each move once in the feed, keyed by
  its time and value, with one server log line. The clean clock is in memory and starts at boot (Q3): a restart delays
  a raise by at most one window, the safe direction.
- **The provider snapshot (D-9338).** The provider ladder publishes the failure times its last pass read; the lane reads
  them as they stand.
- **The console.** The caps control shows one line under the cap: "Running at 4 of 8: memory, out-of-memory end" live,
  "Would run at 4 of 8 (shadow): …" in shadow, and "…, climbing back" once a raise has begun.
- **The Shadow lanes row.** `cap-adaptive`, after `kit-gateway-oauth`, with no gate and no shadow log (its record is the
  feed). Its Live confirm adds one line: Live puts in force the effective cap the caps control shows now, a cut made in
  shadow included (Q12), and never stops a running worker.

## Departures from the plan's wording

- **The stall rows.** Task 5 planned a new store read of stall observations. The existing
  `CoordStore.stallObservationsSince` already answers the window's rows, or a failed read with its detail, so it is
  reused. Its rows carry a run id, not a session id, so the lane maps each run to its session.
- **The migration slot.** The plan placed the migration at 159 behind three in the queue. On this branch it stands at
  157, by position, after #4219's 156. Whichever branch lands later renumbers by position, as each entry's comment says.
- **The 60-minute age, read as ruled (Q4).** `adaptiveInForce` answers `null` for any row whose last move is 60 minutes
  old or older. So a cut that nothing moves for an hour reads as the ceiling, and the next corroborated sample lowers it
  again. With no demand, the cap is back at the ceiling an hour after its last move, sooner than the one-step idle raise
  would take it there.

## Residuals

- **A reused pid (Q2).** A slot file whose pid was reused by another process reads as a live waiter. The wrapper removes
  its file on exit and when it takes a slot, so a stale file needs a SIGKILL of the wrapper.
- **Failures a good turn cleared (Q7).** `provider-overload` reads the failure times as the ladder's last pass read them.
  A failure a later good turn cleared inside the window is not counted, which errs toward fewer lowerings. The signal
  reads unmeasured when no ladder pass finished in the last 5 minutes (the stall watch off, or its pass failing).

## What shadow should measure (section 9)

Section 9 asks how many would-be lowerings a week shadow records, and how many matched a real out-of-memory end or stall
burst. Every move is one feed line, keyed `run-cap:adaptive:<movedAt>:<to>`, whose body names the signals. Count the
week's `lower` lines and, for each one, check the fleet's last-end records and the stall watch's rows in the 15 minutes
before it. Live should wait until most lowerings matched a real incident.
