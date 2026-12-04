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
  (Q8), or one step per 60 clean minutes with no demand (Q11); it follows a moved ceiling, and drops to a lowered one. A
  cut whose last move is 60 minutes old goes back to the ceiling on the lane's first pass after boot and while any signal
  fires, never when it is clean, so idle recovery climbs one step an hour (D-9358). A row stamped in the future by a clock
  that stepped back counts from now. `adaptiveInForce` answers the block the caps view shows, and `null` for an absent,
  unreadable or 60-minute-old row.
- **The row (migration 158 by position, after #4211's 157).** `adaptive_cap_state` holds one row with one writer,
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
  a raise by at most one window, the safe direction. When the set of signals it could not measure changes, it says so
  in one log line (`unmeasured this sample, so they cannot fire: …`, then `every adaptive signal is measured again`), so
  a blind sample is visible although it reads as clean. A stall row whose run cannot be read, or names no run, makes
  `stall-burst` unmeasured for that sample, never a row with no session.
- **The provider snapshot (D-9338).** The provider ladder publishes the failure times its last pass read; the lane reads
  them as they stand.
- **The console.** The caps control shows one line under the cap: "Running at 4 of 8: memory, out-of-memory end" live,
  "Would run at 4 of 8 (shadow): …" in shadow, and "…, climbing back" once a raise has begun. The sentence above it and
  the box hold the setting (the operator's number or the automatic one), never a live cut, so a save never turns the
  lane's cut into the operator's own number; usage is still read against the cap in force.
- **The Shadow lanes row.** `cap-adaptive`, after `kit-gateway-oauth`, with no gate and no shadow log (its record is the
  feed). Its Live confirm adds one line: Live puts in force the effective cap the caps control shows now, a cut made in
  shadow included (Q12), and never stops a running worker.

## Departures from the plan's wording

- **The stall rows.** Task 5 planned a new store read of stall observations. The existing
  `CoordStore.stallObservationsSince` already answers the window's rows, or a failed read with its detail, so it is
  reused. Its rows carry a run id, not a session id, so the lane maps each run to its session.
- **The migration slot.** The plan placed the migration at 159 behind three in the queue. On this branch it stands at
  158, by position, after #4211's 157. Whichever branch lands later renumbers by position, as each entry's comment says.
- **The 60-minute age (D-9358).** `adaptiveInForce` answers `null` for any row whose last move is 60 minutes old or
  older. `adaptiveStep` resets such a cut to the ceiling only on the lane's first pass after boot and while a signal
  fires (Q4's cut held by standing signals); a clean cut is left to idle recovery, one step an hour (review 4949 R1).

## Residuals

- **A reused pid (Q2).** A slot file whose pid was reused by another process reads as a live waiter. The wrapper removes
  its file on exit and when it takes a slot, so a stale file needs a SIGKILL of the wrapper.
- **Failures a good turn cleared (Q7).** `provider-overload` reads the failure times as the ladder's last pass read them.
  A failure a later good turn cleared inside the window is not counted, which errs toward fewer lowerings. The signal
  reads unmeasured when no ladder pass finished in the last 5 minutes (the stall watch off, or its pass failing).
- **The sawtooth under unbroken congestion (Q4, accepted as ruled in review 4949 R2).** Two signals every minute at a
  ceiling of 8 cut the cap to 4, 2 and 1 at minutes 0, 15 and 30, where it holds. At minute 90 its last move is an hour
  old, so it goes back to the ceiling (about one sample at the ceiling in force, live), is cut to 4 at minute 91, and the
  cycle repeats about every 91 minutes, with 15 minutes at half each time. One signal alone that stands an hour after a
  cut leaves the cap at the ceiling for as long as it stands, since one signal never lowers. Section 9's measure counts
  these ceiling moves, so arming Live weighs them.
- **The hourly idle step.** A clean cut's age reaches an hour at the same sample its clean window does, so before each
  idle raise the cap in force can read the ceiling for up to one sample interval, until the raise writes the row.
- **An unmeasured signal reads as clean (spec 5.2).** A sample in which a signal cannot be measured lets the clean clock
  run on (review 4949 R3 keeps the spec's clean clock); the lane's log line names the unmeasured signals, so a blind box
  is visible.
- **A clock that stepped back.** Stamps in the future are taken as now, and so is a clean clock in the future: a
  backward step delays nothing past now. A forward jump of an hour or more ages a cut out early (the ceiling, today's
  cap), and the next corroborated sample lowers it again.

## Mutation proof

38 mutants, each swapped into a scratch checkout of the branch and run against its own test files through the test
wrapper; all 38 were killed. They cover every row of the plan's §5.5 table and the rows beyond it, among them:

- the policy: a lowering on one signal, memory's two halves read as two signals, the formula, the floor of 1, the
  oom-end exclusion from stall-burst, the cooldown removed and inverted, both clamps to a lowered ceiling, each
  unmeasured reading read as firing (memory, fleet, stall rows, test queue), the 60-minute age check, the raise at 29
  minutes, the idle raise without its wait, the follow at the ceiling, test-queue at 9 minutes, provider-overload on one
  account, stall-burst on one session;
- the cap in force: the `armed` gate removed, the automatic-cap notice comparing the cap in force, `capNow` ignoring the
  row, and each of the three `source`/`signals` spreads (the decision, the advance gate, the route) removed;
- the store: an unknown move word or signal read as a row, the demand read narrowed to unwoken runs;
- the lane: the feed line written twice, the row written only on a move, an unreadable row written over, the stall rows'
  sessions dropped, and the clean clock never reset (it survived at first; the lane's clean-clock case was added for it);
- the wire and the agent: an older agent's reply read as an empty queue, a dead waiter read as live, an unreadable slot
  directory read as empty.

One mutant was left out as equivalent: removing `max(1, …)` from the lowering formula, which the `effective <= 1` hold
makes unreachable (its own mutant, the hold removed, is killed).

## What shadow should measure (section 9)

Section 9 asks how many would-be lowerings a week shadow records, and how many matched a real out-of-memory end or stall
burst. Every move is one feed line, keyed `run-cap:adaptive:<movedAt>:<to>`, whose body names the signals. Count the
week's `lower` lines and, for each one, check the fleet's last-end records and the stall watch's rows in the 15 minutes
before it. Count too the `ceiling` lines that end `while … fire` (or `fires`): each is a cut that aged out while signals
still stood, the sawtooth in the residuals above. Live should wait until most lowerings matched a real incident and
those ceiling lines are rare.

## Fix round 1 (review 4949, call 3397)

- **R1/F1.** The age reset in `adaptiveStep` applies at restart and while signals fire, never to a clean cut (D-9358), so
  the idle raise is live through the lane. Policy and lane cases climb a no-demand cut one step an hour from 4 to 8, and
  the exact-hour edge is pinned at restart and under one signal (F9).
- **R2.** Accepted as ruled: its size is under Residuals, and section 9 counts the ceiling moves taken while signals fire.
- **R3.** The spec's clean clock stays; one log line names the unmeasured signals when they change.
- **R4/F3.** The run-read fold: a run read that fails, throws or finds no run makes `stall-burst` unmeasured.
- **F2.** `server/test/adaptive-cap-watcher.test.ts` builds a real watcher and stubs each reader's source at the member the
  watcher reads, so a reader wired to the wrong source writes the wrong row.
- **F4.** The console names the setting, not the cut, and the `cap-adaptive` notes name the automatic cap when no number
  was set.
- **F5.** A clock that stepped back: see Residuals.
- **F6.** This note's migration line, the plan's record of the held files edited, and the record below.
- **F7, F8.** The one-writer docstring says when the lane writes and which suites pin it; the store suite's title says
  what its rows are.
- **F6d, the record of edits made outside the file tools.** During the build: one `sed` on the plan (reported at
  plan-ready); a heredoc append by an implementer subagent; a `sed -i` on one import line by another; a no-op `sed -i` and a
  Python rewrite of its own new test by the lane's subagent; a `sed` on a scratch diff (not a tree file). And one of order:
  the #4211 merge was resolved in the tree before the refreshed peer packets, then aborted and redone in a scratch
  checkout, and applied after both holders' yes. Each was reported to the coordinator in mail at the time.
