# The adaptive dispatch cap

Wave 322 of the Overlord programme, run 4911, draft #4244. It builds section 5 of the collaboration design
(`docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md`), "A dispatch cap that lowers itself on corroborated
congestion", to the plan `docs/superpowers/plans/2026-12-04-overlord-collab-adaptive-cap.md`. All thirteen of the plan's
open questions were ruled as recommended at the go (call 3320). Its departures are D-9334 to D-9338, D-9358 and D-9364.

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
  that stepped back counts from now. `adaptiveInForce` answers the block the caps view shows, and `null` for an absent or
  unreadable row and while the lane is not keeping the row (no pass that did not throw within three samples, D-9364). It
  never reads the row's age: only the lane ages a row.
- **The row (migration 159 by position, after #4222's 158).** `adaptive_cap_state` holds one row with one writer,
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
  159, by position, after #4222's 158. Whichever branch lands later renumbers by position, as each entry's comment says.
- **The 60-minute age (D-9358, D-9364).** `adaptiveStep` resets a cut whose last move is 60 minutes old or older to the
  ceiling only on the lane's first pass after boot and while a signal fires (Q4's cut held by standing signals); a clean
  cut is left to idle recovery, one step an hour (review 4949 R1). `adaptiveInForce` no longer reads the row's age: it
  reads the stored row while the lane lives, and the ceiling when the lane's last pass is absent or more than three
  samples old (review 4979 F1, D-9364), so the stored row, its feed line and the cap in force agree while the lane passes
  at least once every three samples (see "A lane that is not running" under Residuals for when it does not).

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
- **A lane that is not running (D-9364).** The stored row is the cap in force only while the lane keeps it. From boot until
  its first pass (at most one sample, a minute) the cap in force is the ceiling, and so it is when the lane's last pass that
  did not throw is more than three samples old (a lane that died or keeps failing). The bound is the lane's liveness, never
  the row's age: while the lane passes at least once every three samples, a held cut stays in force until the idle raise
  climbs it, with no window at the ceiling between. Three things follow (review 5002 F4). A pass that comes more than three
  samples after the last one for any reason (a tick stuck for over three minutes, which stalls every lane below it too, or
  a forward wall-clock step of over three minutes) also reads the ceiling until that pass runs. When the lane passes again,
  the stored cut is back in force with no signal and no feed line: it was lowered on two signals earlier and never lifted
  (review 5002 measured a lane down for minutes 20 to 29 under a cut of 4: 4, then 8 from minute 23, then 4 again at
  minute 30). And neither switch, to the ceiling or back to the cut, writes a feed or log line, so the feed shows the cut
  standing throughout.
- **An unmeasured signal reads as clean (spec 5.2).** A sample in which a signal cannot be measured lets the clean clock
  run on (review 4949 R3 keeps the spec's clean clock); the lane's log line names the unmeasured signals, so a blind box
  is visible.
- **A clock that stepped back.** Stamps in the future are taken as now, and so is a clean clock in the future: a
  backward step delays nothing past now. The one stamp not clamped is the lane's own last pass (D-9364): it is read as
  fresh while it is in the future, so after a backward step of H a lane whose every later pass throws holds its cut for H
  plus three samples (the conservative direction, and tested as intended; any pass that does not throw re-stamps it within
  a minute; review 5002 R-1). A forward jump of an hour or more does not reset a clean cut (D-9358): it climbs one step
  early. It goes to the ceiling only when a signal fires at that pass, and the next corroborated sample lowers it again.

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
before it. Count too the `ceiling` lines that end `(the cut aged out while … fire)` (or `fires`): each is a cut that aged
out while signals still stood, the sawtooth in the residuals above. Lines that end `(the cut aged out at restart)` are
restarts, and a `ceiling` line with no such ending follows the operator's ceiling. Live should wait until most lowerings matched a real incident and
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

## Fix round 2 (review 4979, call 3454)

- **F1, repair (b), D-9364.** The lane keeps an in-process stamp of its last pass that did not throw (`lastPassAt`), set
  after the step, and `adaptiveInForce` answers the ceiling only when that stamp is absent or older than
  `ADAPTIVE_LANE_STALE_MS` (three samples). No extra write per pass. The stamp reaches `capNow` as an optional port
  (`adaptiveLanePass`) from the watcher, through the cap ports, the admission wake and the board. Lane cases walk `capNow`
  minute by minute across the old 60-minute boundary for the review's three shapes; under the old rule they measured
  lone signal `[[0,4],[60,8],[110,5]]`, cooldown-held pair `[[0,4],[60,8],[70,5]]` and restart `[[0,4],[50,8],[60,5]]`
  (minute, cap in force), and now `[[0,4],[110,5]]`, `[[0,4],[70,5]]` and `[[0,4],[60,5]]`. A dead-lane case returns the
  ceiling with no pass, no port, a stamp past three samples and a lane whose passes throw.
- **F2.** The lane reads only stall observation rows (`isStallObservation`), before any run read, so another event's run
  that cannot be read leaves `stall-burst` measured.
- **F3.** Only an age reset carries its cause (`(the cut aged out at restart)`, `(the cut aged out while memory fires)`,
  plural `fire`); a move that follows the operator's ceiling carries none. The key is unchanged.
- **F4.** The watcher test stubs the wake gate's floor at twice its default, lists the fleet at a time other than now (a
  stale listing reads unmeasured), has the test-queue stub answer only when asked at the sample's time, and drives the
  poll's `runLane` through a tick.
- **F5.** The held-files record in the plan lists `server/test/lane-arm-route.test.ts` (run 4881), and the fix round's
  `routes.ts` lines (run 4888's yes).
- **F6.** Both docstrings name the second writing hold (a row stamped in the future, re-stamped to now), and a lane case
  writes it.
- **F7.** The restart flag is set after the step call, so a pass whose inputs throw leaves the restart for the next (and,
  since review 5002 F1, after the row write too).
- **Mutants.** Each swapped in and run against its own files: the old age rule in `adaptiveInForce` (9 cases red), no
  pass stamp (7 red), the stall filter off, the cause on every ceiling move, the flag before the step, the second hold's
  re-stamp as identity, the floor read at its default, the listing at now, the test queue asked at time 0, and a poll
  that runs no pass: all killed, all reverted.
- **The board's pin (the coordinator's yes, after the round's fast run).** The round pinned the board's wiring of the stamp
  with a text read of `overlordBoardRoutes.ts`, a new literal source pin that the single-definition ratchet refuses (ARCH-06).
  It is now a behaviour case in `overlord-board.test.ts`: in a live cut of 2 under a ceiling of 8, the board's cap in force
  is 8 with no lane pass and 2 with a fresh one. Measured red with the stamp's path to the board removed (8, not 2), then
  reverted.

## Carries after the merge (review 5002, wave 341, run 5073)

#4244 landed with review 5002's four findings carried; the plan's "Carries" section records each one and what closed it.

- **F1.** The lane sets its restart flag after the row write, so a first pass whose write throws leaves the restart for
  the next pass.
- **F2.** A behaviour case beside the derived-cap wake case: a live cut of 2 under a ceiling of 16 with a fresh lane pass
  leaves a waiter waiting, and the same with no lane port wakes it.
- **F3, F4.** This note's opening paragraph, "What was built", the clock residual and "A lane that is not running", and the
  plan's Files table and D-9364 text.
- **Mutants.** Each applied by a file-tool edit, run against its own file alone through the test wrapper, then reverted:
  - the restart flag set before the row write (the order before this wave): the F1 lane case red (pass 2 left the cut at
    4, `lower`, not 8, `ceiling`); 29 of 29 green with the fix;
  - the admission wake's `capsMeasured` call without the lane port: the F2 case red (the waiter woken under the cut);
    36 of 36 green with the port.
