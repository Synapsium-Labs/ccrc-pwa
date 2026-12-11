# Wave 359, the hung renewal act and the deadlines judged after it

This wave measures and reports options; it builds no fix. It reads the chain between one generations pass and the answer of
its `renew` call, pins how late today's lane judges each timed state's deadline behind a hung call, says what the
simulation's G6 credits against that, and lays out three options with their costs. The fix, if any, is a later wave on the
coordinator's ruling.

**In short.** A hung renew holds the generations lane for at least the call's own bound over the agent link: **300 s**
when the agent kills ccd at its exec bound and answers, **305 s** at worst (the runner's 300 s row for `hibernate --roll`
and the client's 5 s slack, when the agent's answer does not come). That is a floor, not a ceiling: before the
call starts, the renew waits for the coordination serialiser and then the session's queue, both unbounded FIFOs, and it
holds the serialiser while it waits for the queue and while the call runs. In local mode nothing bounds the call at all.
Every timed state on any other generation whose deadline falls in that window is judged by the first pass after the call
returns: today, **305 s and one tick past its deadline** behind the worst-case call (300 s and a tick when the agent
answers), whatever the state's own seconds (carded's 45 s alike). The
renewal's own `clearing` (90 s) is judged 216 s late. The simulation's G6 credits at most 40 s per span, so a seed that
hung for the live bound would fail it.

## 1. The bound chain (T1)

Each link, with the symbol that holds it. Times are remote mode unless the row says local.

| # | Link | What it does | Bound | Source |
|---|---|---|---|---|
| 1 | The tick | The watcher ticks every 2 s and starts the generations sweep on every tick, never awaited. | 2 s grain | `server/src/watch.ts#FleetWatcher` (`intervalMs` 2000), `#sweepGenerations` |
| 2 | The lane row | One flight at a time: `flight: 'skip'`, cadence `RENEWAL_LANE_PERIOD_MS` (30 s) on the monotonic clock, stamped at the flight's start. **No `staleAfterMs`**, so a flight is never abandoned: no pass starts while the previous flight's acts run, however long. | none | `server/src/laneSchedule.ts#LANE_SCHEDULE` (`generations`), `server/src/laneRunner.ts#LaneRunner` |
| 3 | One flight | The gather's reads, then `generationsPass` (synchronous: it reads the clock once, judges every live generation's deadline against it and plans acts), then the planned acts in order, then the Overlord's attempt action, the start lane's pass and the precompact retractions, all awaited inside the flight. | sum of the rest | `watch.ts#sweepGenerations` |
| 4 | One round | Every live generation of every long-lived role is judged in the one pass, and its acts are run **serially** by `runRenewalActs`, in plan order. Nothing caps how many generations step into `clearing` in one pass: the permit waits a coordinator only while the Overlord renews (`overlord-first`), so k coordinators due together make k renew calls in one round, one after another. | k × the renew's hold | `server/src/continuity/renewalActs.ts#runRenewalActs`, `server/src/continuity/renewalFeed.ts#renewalPermit` |
| 5 | Before the call | Try 2 on: the receipt read (the store, synchronous). The Overlord only: `beforeRenew`, the write-set step, **on the coordination serialiser**: the account facts read, then two route writes (`ccd route --set`, the flat 90 s row each). The claim row, then the seal (synchronous store work). | Overlord: serialiser wait + the facts read + 2 × 95 s | `renewalActs.ts#renew`, `server/src/coord/overlordRoutes.ts#overlordLanePortOf` |
| 6 | The serialiser | `around` runs the call as `serial(() => queue.run(id, call))`: the coordination mutex first (once `buildServer` has handed the watcher the serialiser; in the boot window before that, `serial` is null and the call runs on the session's queue only). It is a FIFO promise chain with no bound of its own; every coordination door's transaction, the stop-done and hibernation lanes' acts (each a plain `hibernate` or `stop` at 90 s + 5 s), the dispatch route (its `ensure`; it leaves the mutex for its spawn wait), the admission wake, and the Overlord's start pass and drains queue there. | Σ of the holders queued ahead; **no constant bounds it** | `server/src/continuity/renewalWiring.ts#renewalHostOf`, `server/src/coord/routes.ts#CoordMutex` |
| 7 | The session's queue | Then, **still holding the serialiser**, the session's own FIFO. A send in flight holds it for its tmux calls (10 s + 5 s each over the link) and its poll budgets. The automatic roll's step 2 holds it for a whole `hibernate --roll` call (305 s) and does **not** hold the serialiser (D-7541), so a roll of the same session queued ahead doubles the wait. | 0 to 305 s and more | `server/src/inject/queue.ts#KeyedQueue`, `server/src/sleepLane.ts#sleepAct` |
| 8 | The call, remote | `CCD_ARGV.hibernate(id, dec, null, 'fresh')`: the runner keys `hibernate --roll` to `CCD_ROLL_TIMEOUT_MS` (300 s); the agent clamps any exec at `MAX_EXEC_TIMEOUT_MS` (300 s), and its `execFile` sends ccd SIGTERM there. When ccd dies and its pipes close, the agent answers at about 300 s (`ran: true`, `killed`), which the adapter reads as `unreachable` (its default exit branch). When that answer does not come (ccd outlives the SIGTERM, or a child of it holds its pipes open, since `execFile` answers on close), the server's request gives up at the bound plus `CLIENT_TIMEOUT_SLACK_MS` (5 s) and answers `ran: false` (`timeout`), also `unreachable`. | **300 s; 305 s at worst** | `server/src/remote/runner.ts#timeoutMsFor`, `#createRunner`; `agent/src/server.ts#clampTimeout`; `server/src/continuity/ccdSessionHost.ts#ccdSessionHost` |
| 8L | The call, local | `realRunner` passes no `timeout` to `execFile`. A hung ccd holds the lane, the serialiser and the session's queue until it exits. | **unbounded** | `server/src/exec.ts#realRunner` |
| 9 | After the answer | The answer's extra acts and the step's acts: the item (store), the hold-off (store), a `precompact` route write (95 s), a delivery (tmux). Then the next planned act of the round. | per act | `renewalActs.ts#renew`, `#act` |
| 10 | After the acts | `runOverlordAttempt` (a drain or an expire, on the serialiser, ccd stops at 95 s each), `runOverlordStartPass` (on the serialiser), and one `precompact=allow` route write per retracted session (95 s each). | per act | `watch.ts#sweepGenerations` |
| 11 | The gather | Before the pass: per judged generation, usage, compaction and turn-marker reads (each an agent read, 15 s request bound), the drain read (`rowAtAct`, the live word over tmux), the process start, the registry re-read near the clearing deadline. | 15 s per read | `server/src/continuity/renewalWiring.ts#renewalActsOf` (`drainOf`), `server/src/remote/client.ts` (`DEFAULT_REQUEST_TIMEOUT_MS`) |

The other host acts of a round, with their bounds: the first prompt and the card re-nudge go through `sendPrompt` on the
session's queue (not the serialiser), each tmux call 10 s + 5 s over the link and unbounded locally; the usage read is in the
gather, not the acts (`contextUsage` is not read by the acts); the `precompact` route set is `ccd route --set` at the flat
90 s + 5 s; the Overlord's `beforeRenew` is two route writes on the serialiser.

**The sum.** From the moment a renew act starts, one hung renew holds the lane for

    T_hold = W_serialiser + W_queue + C
           = (Σ holders ahead on the coordination mutex) + (the session queue's holder, 0 to 305 s) + (300 s, 305 s at worst)

so **at least 300 s** (305 s at worst), about **600 to 610 s** with a roll of the same session queued ahead, and more by
whatever holds the mutex.
No constant in the tree bounds `W_serialiser`. In local mode `C` itself is unbounded. The flight that carries it also holds
the lane for the round's other acts (k renews make k × `T_hold`) and the tail in rows 9 and 10.

A deadline whose time falls just after the pass that starts the hung call is judged at the first tick after the flight
ends: `late = T_hold + (the rest of the flight after the call) + up to one tick (2 s)`.

### Found on the way: the renewal's call holds the coordination serialiser

`renewalHostOf` runs the renewal's ccd call inside the coordination serialiser around the per-session queue, and says it
does so "as the automatic roll's act does". The roll's act no longer does: D-7541 moved the roll's `hibernate --roll` call
off the serialiser (step 2 of `sleepAct` runs on the session's queue only), and the runner's comment on
`CCD_ROLL_TIMEOUT_MS` says "the roll's call is not held on the serialiser". The renewal's call is the same verb under the
same 300 s row, and it is held there. So a hung renewal stalls every coordination write (mail, runs, claims, dispatch, the
operator's doors that take the serialiser) for `T_hold` too, not only the lane. This is not a departure from the brief and
is not numbered here; it is reported for the coordinator to rule on (option D in section 4).

## 2. Today's lane, pinned (T2)

`server/test/continuity-renewal-hung-act.test.ts` runs the real `generations` lane row (`LaneRunner` over `LANE_SCHEDULE`),
the real pass and the real acts on the fake clock, a tick every 2 s as the watcher ticks, with two coordinators: A, whose
renew hangs for 305 s and then answers, and B, placed in a timed state whose deadline falls 1 ms after the pass that starts
A's call (30 s after the first pass). It models the call's bound only (row 8), not the waits ahead of it (rows 6 and 7).
All rows are green on today's code. A mutant that lets the row's flights overlap (`flight: 'none'`) turns eight of nine red.

| State on B | Deadline | Judged late with no hang | Judged late behind the hung call | Step taken |
|---|---|---|---|---|
| `draining` | 120 s | 29.999 s (one lane period) | **305.999 s** | back to `active` |
| `checkpointed` | 180 s | 29.999 s | **305.999 s** | into `clearing` |
| `clearing` | 90 s | 29.999 s | **305.999 s** | `degraded` (its first half stood) |
| `carded` | 45 s | 29.999 s | **305.999 s** | `degraded` |
| `probing` | 165 s | 29.999 s | **305.999 s** | `degraded` |

The call starts at 30 s and answers at 335 s; the tick at 336 s finds the flight over and the lane due, so the lateness is
the call's 305 s plus 1 s of tick grain, less the 1 ms by which the deadline followed the pass. The hang is row 8's worst
case; when the agent kills ccd and answers at its own bound, every late figure is 5 s smaller (300.999 s, 211 s for A).

**The renewal's own generation (A).** Its `clearing` deadline is 120 s (entered at 30 s). Nothing judges it at 120 s, or at
any tick until the call returns: it reads `clearing`, try 1, for the whole hang. Then:

- **A timeout (`unreachable`).** The act feeds the answer itself at 336 s, 216 s past the deadline: its compare-and-set reads
  state, episode and try, and no deadline. `unreachable` is a failure after the first half, so the generation steps to
  `clearing` again with try 2 owed. The pass at the same tick then judges the deadline and degrades it. Try 2 is never made.
- **A late success (`started`, the start landing with it).** The act feeds the first half 215 s past the deadline; the next
  pass's start batch mints n=2 at `carded` and ends n=1 as `renewed`. The late success is honoured: no `degraded` step.

## 3. The simulation against the measured ceiling (T3)

G6 (`server/test/sim/generationDay.ts`, wave 357, #4625) widens each transient state's bound (its deadline and one lane
period) by the part of each act-held span past the deadline, each span's part capped at `HANG_MAX_S`, 40 s: the longest
hang the scenario draws (30 s to 40 s). So G6 credits **at most 40 s per span**, about 13 % of one call's live bound, and
none of the serialiser and queue waits, which the simulation does not model (its host has no serialiser; it waits only
behind a pending late start of the same session).

A seed whose hang reached the live bound would be red. With `carded` entered at 0, acts from 30 s to 335 s and the state
judged at 336 s, G6 allows 45 + 30 + 40 = 115 s and the state ran 336 s, so G6 reports 221 s it cannot credit. The one
control added to `generation-day.test.ts`'s G6 widening case pins exactly that: the 305 s span is green at 115 s and red at
336 s. No simulation code changed.

Raising `HANG_MAX_S` to 305 would make the scenario able to draw the live hang, and would widen every short state's bound
to more than six minutes, which leaves G6 nearly vacuous for `carded`. That is option C's simulation cost.

## 4. Options, with costs (T4)

No pick: the coordinator rules. "Live duration" means the renew durations measured on a live fleet, asked of the operator separately and
not read here.

### A. Judge deadlines apart from the acts

**What.** Split the lane into two rows: the pass (gather and `generationsPass`) on its own 30 s beat, and the acts in a
flight of their own. The pass hands what it plans to an in-memory act queue that one acts flight drains in order; a pass
that runs while acts are in flight plans and judges as usual. The deciders do not change.

**Where, by ring.** L1 unchanged: `generationMachine.ts`, `renewalFeed.ts` (`renewalFeed`, `renewOwed`, `actsOfStep`) keep
every decision. If acts planned twice must be coalesced (the same act for the same generation planned by two passes before
the queue drains), that rule is a small L1 decider beside `actsOfStep`. L4: a second `LANE_SCHEDULE` row and the queue in
`watch.ts#sweepGenerations` (delivery: when to run, never what), `renewalActs.ts` unchanged in substance.

**The race, and what closes it.** The pass can now judge `clearing`'s deadline while that generation's renew is in flight.
It sees the try's claim unanswered (`unansweredClaimAt`), which the feed already reads as an unknown half at the deadline:
the pass degrades, or goes back on a measured kept process (wave 356). When the late answer arrives, the act's re-read finds
the generation no longer `clearing` at that episode and try, says "the generation moved on", records the answer on the claim
and feeds nothing; and its `stepGeneration` is a compare-and-set on `(term, n, state, shadowState, walk)`, so a write
against a row the pass moved to another state is refused. That key holds no episode and no try: a pass that stepped
`clearing` to `clearing` (a retry) would pass it, and only the act's own re-read of `enteredAt` and `attempts`, with no
await between it and the write, keeps the late answer out. A split that puts an await there needs the episode and the try
in the compare-and-set. A late success still renews: its start reaches the next pass's start batch, and
`degraded` takes `started` like `clearing` does. The claim row (`claimRenewCall`, claimed before the call) keeps a pass from
owing the same try twice while it runs. The first prompt and the hold-off already re-read their generation before acting
(wave 357), so a queue lag makes them skip, not misfire. The handover ask and the spot-probe notice do not: they are mail the
store keeps from queuing twice, so a lagging queue could still send one to a generation the pass has since moved on; A
needs them to re-read too, or the coalescing rule to drop them.

**What it opens.** Order between a pass and the acts of an earlier pass is no longer "acts finish before the next judgement":
a step written by the pass can land between an act's re-read and its write, which the compare-and-set refuses, so the act
logs "not written" more often. An unanswered claim at the deadline now reads as an unknown half in the normal case, not only
after a crash, so a slow success past `clearing`'s 90 s degrades first and recovers on its start (an operator item may be
raised and then settled by the late proof, wave 356). It does not shorten the serialiser stall (section 1's finding).

**Test cost.** Medium. The two-row split and the queue need lane-schedule pins and a characterization of the queue order. The
T2 rows above are the move's intended behaviour change: they go from 305.999 s to about one lane period, in a commit of their
own. The simulation's G6 can then drop the act-held widening, or keep it at zero, which makes G6 stricter. The sim's
host needs no change.

**What a live duration changes.** If live renews take seconds, A buys little but removes a tail risk. If they take tens of
seconds or more, A is what keeps `carded` (45 s) and the Overlord's probes inside their deadlines while any renewal runs.

### B. A tighter bound for the renewal's call

**What.** Give `hibernate --roll --fresh` its own bound below 305 s, ideally inside `clearing`'s 90 s, so one hung call holds
the lane for less.

**What `--roll`'s ensure needs.** The roll is the sleep and then `cmd_ensure` inside the same verb; ensure's startup-gate wait
is bounded by `SPAWN_SETTLE_S`, 240 s wall-clock, which is why the roll's row is the agent's 300 s ceiling. A `--fresh` start
is a new conversation, not a large resume, so it usually settles in seconds, but nothing in the tree measures that.

**Two ways, and what a cut-short roll leaves.** (B1) A runner row keyed on `--fresh` (a row in `server/src/remote/runner.ts`
and its budget test). The agent's `execFile` then kills ccd at the shorter bound: past the kill phase, the old conversation
has ended and the new pane may be spawning under supervision (ccd claims and supervises before the wait, so an exceeded wait
is a report, not an orphan), or the session is left asleep with no pane. The lane reads `unreachable` (a failure after the
first half), owes try 2, and reads the receipt before it: a start that lands meanwhile ends the retry. A kill inside ccd's
own critical sections (the registry writes, the markers) is not measured here. (B2) A ccd-side settle bound on the verb
(a new flag, a capability token, `CCD_ARGV.hibernate`'s argv, the runner row), so ccd stops waiting and answers with its own
exit code instead of being killed: cleaner, and a ccd and wire change. Local mode needs a bound in the local runner as well
(row 8L); today it has none for any verb.

**The race.** B changes no order: the lane still judges nothing during the call, only for less time. It narrows the window and
the serialiser stall, closes neither.

**Test cost.** B1 small (a runner row and its budget pin); B2 medium (ccd verb tests in fixture HOMEs, the capability, the
argv census). T2's rows move from 305 s to the new bound plus a tick, a deliberate change.

**What a live duration changes.** B is only safe if the live fresh-roll durations sit well below the new bound; a bound cut
under a slow but healthy roll turns renewals into retries and degraded generations. The live numbers decide its value.

### C. Accept the limit at the real number, and say it

**What.** No code change. The spec's bullet states the measured number and the simulation's cap is left as a scenario
choice, with its relation to the live bound written beside it.

**Cost.** None in code. The behaviour stays: any renewal that takes long delays every other generation's deadline by as long,
`carded`'s 45 s becomes a five-minute-plus window behind a hung call, and the serialiser stall stands. G6 stays a 40 s model
of a 305 s fact unless `HANG_MAX_S` is raised (section 3).

**What a live duration changes.** If live renews are short and hangs rare, C is honest and cheap. If not, C documents a
deadline the lane does not keep.

### D. (Found on the way) Take the renewal's call off the coordination serialiser

**What.** Do for the renewal what D-7541 did for the roll: re-read under the serialiser and the queue, make the call on the
session's queue only, re-read after. The renewal's re-reads already exist in the act (`reread` after the answer), and its
claim row makes the call idempotent per try.

**Cost.** Small to medium: `renewalWiring.ts#renewalHostOf`'s `around` and the act's step order; the stop-and-done
serialiser's reason for wrapping (that no door interleaves between the read and the act) must be re-argued for the renewal,
as D-7541 argued it for the roll. It shortens every coordination write's stall to the serialiser holders' own bounds; it does
not change the lane's hold, so it pairs with A or B rather than replacing them.

## 5. Departures and rulings

- **Ruling: the T2 suite is a new file** (`server/test/continuity-renewal-hung-act.test.ts`), beside the renewal-acts suite,
  not a block inside it: it needs a two-coordinator world, the lane runner and a hanging host, which the existing fixture does
  not carry. Cost if wrong: one more file in the continuity family.
- **Ruling: the hang models the call's worst bound only** (row 8, 305 s: the agent's answer did not come), derived from
  `timeoutMsFor` so a change to the runner row
  moves the test. The client slack (5 s) is restated in the test because the runner keeps it module-private. The waits ahead
  of the call (rows 6 and 7) are summed in section 1, not simulated. Cost if wrong: the pinned lateness is the floor, which
  the note says.
- **A slip.** Four replacements in section 6 of this note (the 300 s and 305 s wording of the ledger and spec text) were made
  with a script, not the file tools. They are text only and are in the diff.
- A fresh-context check of this note against the code (before the push) found no wrong claim; it sharpened row 8 (the agent
  answers at 300 s when it can kill ccd; 305 s is the case where that answer does not come), and added the boot window of
  row 6, the facts read of row 5 and option A's compare-and-set key.
- No deviation number was used. The four-number block issued for this wave is unspent, and the note does not name
  it, because a tracked mention of an undefined number would raise the ledger's floor.

## 6. For the ledger and the spec

**Ledger.** Wave 359 measured the hung-act window: one hung renew holds the generations lane for at least 300 s (the agent's exec
bound on the `--roll` row; 305 s with the client's slack when the agent's answer does not come), plus the coordination serialiser and session queue waits ahead of it, unbounded in
code, and the local runner sets no bound at all. Behind it every other generation's deadline is judged up to 305 s and a tick late
(pinned at the worst case); the renewal's own `clearing` is judged after the call returns (216 s late on a timeout). Found: the renewal's call
is held on the coordination serialiser, unlike the roll's since D-7541. Options A to D in this note; no pick.

**Spec, §3.3.11's bullet "A deadline is judged late by the time acts hold the lane"** (proposed text for the coordinator's
ledger PR):

> - **A deadline is judged late by the time acts hold the lane** (overlord waves 357 and 359; a known limit). The lane runs
>   its acts one after another and judges deadlines only on a pass, so a hung host act delays every deadline judged after it.
>   One renewal's call is bounded at 300 s over the agent link (the runner's row for `hibernate --roll`, which the agent
>   enforces), 305 s with the client's slack when the agent's answer does not come; before it, it waits for the coordination serialiser and the session's queue, which no constant bounds, and in
>   local mode nothing bounds the call. Measured on today's lane, a deadline that falls during such a call is judged up to
>   305 s and one tick late, whatever the state's own seconds. The generation-day simulation's G6 allows one lane period past a state's
>   deadline plus the part of each act-held span past it, each span's part capped at the scenario's longest hang (40 s), so
>   it does not model the live bound. Whether the lane judges deadlines apart from its acts, bounds the renewal's call more
>   tightly, or accepts the limit is the coordinator's ruling (`renewal-hung-act-deadline`).

## 7. Tests run

- `server/test/continuity-renewal-hung-act.test.ts`: 9 green; with the `generations` row mutated to `flight: 'none'`, 8 red.
- `server/test/sim/generation-day.test.ts`: the G6 widening control with the 305 s span.
- The continuity suites touched, `single-definition`, `typecheck-tests` and the server typecheck: see the PR's run.
