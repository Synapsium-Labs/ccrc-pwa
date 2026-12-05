# A dispatch cap that lowers itself on corroborated congestion (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** The fleet's run cap follows the box's health. The operator's setting, or the derived cap, becomes the
**ceiling**. An **effective cap** between 1 and the ceiling halves when two or more independent congestion signals agree
in one sample, and climbs back one step per clean window. It never stops a running worker. It ships in shadow: the lane
records each move it would make, and dispatch keeps using the ceiling until the operator sets its Shadow lanes row Live.

**Architecture:** One pure L1 module, `server/src/coord/adaptiveCap.ts`, takes one sample (the five signals' readings,
the demand, the ceiling and the time) and the stored state, and answers the signals that fired and the next state with
the move, if any. One L4 lane, `server/src/adaptiveCapLane.ts`, gathers the sample once a minute beside the pressure beat,
writes the one state row through its one writer, and records one feed line per move. `caps.ts#capNowOf` takes the stored
row, the row's arming and the time as one more input and stays the one place the cap is decided; `dispatch.ts#capNow`
stays its one reader. The one new fact the server reads, the test slots' wait, rides the agent's existing `pressure` op
as one additive field, read by one reader.

**Tech stack:** TypeScript (server, agent, shared, pwa), `node:sqlite` (one migration), vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §5.1 to §5.5 whole, §8 (wave 1, beside
section 4 and G), §9's row for the adaptive cap, and the Shadow lanes rows. Decisions C9, C10 and C11. Measured against
`main` `f9c958b251`.

**Needs nothing from Claude Code.** Every input is a fact the server or the agent already holds or reads from the box:
PSI and the session slice's headroom, `ccd`'s `lastend` files, the stall watch's own rows, the hook's turn markers as the
stall pass already reads them, and the test wrapper's wait files. Nothing reads a Claude Code file, flag or output.

## In short

- **Five signals, one sample a minute.** `memory`, `oom-end`, `stall-burst`, `provider-overload` and `test-queue`. A
  signal whose reading is unmeasured never fires and is named as unmeasured. One cause counts once: PSI and low headroom
  are one `memory`; a session counted under `oom-end` is not counted again under `stall-burst`.
- **Lower only on two or more.** `effective = max(1, min(effective - 1, ceil(effective / 2)))`, at most once per 15 min.
  One signal alone holds.
- **Climb back.** One step after 30 clean minutes while a coordinator waits for admission (at most one per 30 min); one
  step after 60 clean minutes with no demand (at most one per 60 min). Never above the ceiling, never below 1.
- **Ceiling moves.** At the ceiling, it follows a raised ceiling. A ceiling lowered under it drags it down.
- **Restart.** A stored row whose last move is under 60 minutes old stands; an older one reads as the ceiling.
- **One row, one writer, one lane.** `adaptive_cap_state` (migration 159, positional), written only by the lane's store
  member. The lane runs on its own lane-schedule row, every 60 s, beside the pressure beat and above the tick's fail-shut
  return.
- **Shadow first.** Row `cap-adaptive`, seeded `shadow`. In shadow `capNowOf` answers the ceiling as `cap` and carries
  the would-be effective cap beside it; live, `cap` is the effective cap.
- **What people see.** A coordinator's `cap-concurrency` refusal gains `source: 'adaptive'` and `signals` when the
  effective cap set the limit. The caps view shows the ceiling, the effective cap and the firing signals. Each move is
  one record-only feed line.
- **Never stops a worker.** The cap governs starts. The resume and send-back rules stay exactly as the
  `cap-counts-working` row sets them.

## What the code says, measured at `f9c958b251`

| Fact | Where | What this plan does with it |
|---|---|---|
| The cap in force is `capNowOf(stored, mode, host)`: the override, else the derived cap, else the stored number | `server/src/coord/caps.ts#capNowOf` | Gains a fourth input, the adaptive row, its arming and the time. Its answer's `cap` becomes the ceiling in shadow and the effective cap live |
| Every reader asks `dispatch.ts#capNow(coord, hostMachine)`: dispatch, send-back, the admission wake, the caps view, the Overlord's board | `server/src/coord/dispatch.ts#capNow` | Stays the one reader. Its `coord` pick gains the row read and the lane-arm read |
| `capAutomaticNotice` compares `now.cap` with the stored number | `caps.ts#capAutomaticNotice` | Must compare the CEILING, or every live adaptive move reads as an automatic-cap change. Red case added |
| The refusal is built in two places, from one reading (`capsReadingOf`) | `dispatchDecide.ts#decideAdmit`, `advance.ts`'s `cap` row | Both spell two additive fields from the reading. `coordinator-skill.test.ts` harvests `decideAdmit`'s field names |
| The pressure lane asks the agent's `pressure` op every 10 s and holds PSI, headroom and the machine's size | `server/src/pressureLane.ts`, `server/src/pressure.ts`, `agent/src/server.ts` `case 'pressure'` | The op's reply gains one optional field, `testQueue`; the lane holds it with its time |
| The memory reading the wake gate takes: memory `full avg10` level and headroom, fresh within 5 min | `pressure.ts#memoryReadingOf`, `wakeBudget.ts#wakeMemoryGate` | The `memory` signal reads the same reading, at `PSI_WARN_FULL_PCT`, and the wake gate's configured headroom floor |
| `FleetSession.lastEnd` is the server's one reader of `$REG/<id>.lastend` | `server/src/registry.ts`, `shared/api.ts#parseLastEnd` | Read from the watcher's last listing (`lastFleet`), with the listing's time |
| Stall rows are `run_events` details `<live|shadow>:<arm>:<rung>:<key>`, arms include `frozen` and `dead` | `coord/stall.ts#parseStallDetail` | One new store read selects the window's rows with their run's `sessionId`; L1 parses them with `parseStallDetail` |
| The provider ladder judges every live session's marker inside the stall pass | `server/src/providerRetryLane.ts#measure`, `coord/providerRetry.ts` | The lane keeps, per pass, each judged session's account and `failAts`; the adaptive lane reads that snapshot. No second marker read |
| Admission demand is `runs.admissionWaitSince` | `store.ts#stampAdmissionWait`, `#admissionWaiters` | One new boolean read: any run in an idle state with `admissionWaitSince` set, woken or not |
| The test wrapper's queue: `~/.cc-sessions/test-slots/wait-<pid>`, written once when the run queues, removed when it takes a slot or exits | `ccd/ccrc-test` `_tacquire`, `_tstatus` | The agent reads the directory: live waiters by pid, the oldest by file time |
| Lane cadences live in one table | `server/src/laneSchedule.ts` | One new row, `adaptiveCap`, 60 s |
| The newest migration on `main` is 155 | `server/src/coord/schema.ts` | This plan takes 159 (the queue fills 156 to 158); positional, whoever lands later renumbers |

## Open questions (all thirteen ruled as recommended at the go, call 3320)

| # | Question | Options | Recommendation |
|---|---|---|---|
| Q1 | How the test-slot wait reaches the server | (a) one additive field on the existing `pressure` op's reply; (b) a new read-only agent frame | **(a)**: the op is already whitelisted, already on the lane's schedule, already answered by both the agent and the local arm. One reader (`readTestQueue`), absent reads `agent-older` and never fires |
| Q2 | How the agent tells a live waiter from a stale file | (a) `process.kill(pid, 0)` on the pid in the file name; (b) the wrapper's `flock` (needs a spawn the agent may not make) | **(a)**. Residual, said in the note: a reused pid reads as a live waiter. The wrapper removes its file on exit and on taking a slot, so a stale file needs a SIGKILL |
| Q3 | Where the clean clock (time of the last firing signal) lives | (a) in memory, set to the boot time at restart; (b) a stored column, a write a minute while signals fire | **(a)**: a restart then delays a raise by at most one window, the safe direction, and the row is written only on moves |
| Q4 | What "60 minutes old" measures at restart | (a) the row's last move (`movedAt`); (b) a per-sample stamp | **(a)**, as the spec words it. A cut held longer than 60 min by standing signals resets to the ceiling, and the next corroborated sample lowers it again (its cooldown, measured from the stored `lastLowerAt`, has passed) |
| Q5 | Whether shadow-mode stall rows count toward `stall-burst` | count both; live only | **Both**: a shadow row is the watch's observation; its mode only says whether mail went |
| Q6 | What `stall-burst` counts | distinct sessions; rows | **Distinct sessions**: one frozen worker climbs three rungs and is still one cause |
| Q7 | `provider-overload`'s window over `failAts` | (a) the list as the last stall pass read it; (b) the lane accumulates every failure it has seen for 15 min | **(a)**. Residual: a failure a later good turn cleared from `failAts` inside the window is not counted, the safe direction (fewer lowerings). Unmeasured when no stall pass finished in the last 5 min (the watch switched off, or its pass failing) |
| Q8 | What counts as demand | any idle run with `admissionWaitSince` set; only `admissionWaiters()` (never woken, or refused since) | **The first**: a woken coordinator that has not dispatched yet still waits |
| Q9 | Whether the adaptive cap applies under the operator's override | yes; automatic mode only | **Yes**: "Your setting, or the derived cap, becomes the ceiling" (§5.2) |
| Q10 | The `memory` signal's headroom floor | the wake gate's configured floor (`CCRC_WAKE_HEADROOM_MIN_GIB`, 0 is off); a fixed constant | **The wake gate's**: "as `wakeMemoryGate` reads it". The PSI half is the fixed `PSI_WARN_FULL_PCT`, as §5.2 says, whatever the wake gate's pressure setting |
| Q11 | The idle raise's rate | one step per 60 clean minutes; one step once | **One per 60 min**, measured from the later of the last signal and the last raise |
| Q12 | What Live does with a cut computed in shadow | takes the row as it stands; resets to the ceiling | **Takes it**, as §5.3 says; the row's Live confirm line names the effective cap it will put in force |
| Q13 | A malformed `adaptive` block on the caps view | drop the block only; drop the whole `capNow` | **Drop the block only**: the absence-permits rule; the console then shows what it showed before this field |

## Global constraints

- Rings: `adaptiveCap.ts` is L1, C5 (Coordination): pure, no clock, no `fs`, no store; time is an argument. The lane is
  L4. `shared/runCap.ts` and `shared/pressure.ts` stay L0 (import nothing but L0). The agent's reader is L3.
- One writer: `adaptive_cap_state` is written only by `CoordStore.setAdaptiveCap`, called only by the lane.
- One reader per wire field: `readTestQueue` (the pressure reply's `testQueue`), `readCapNow` (the caps view's
  `capNow.adaptive`). An older peer omits each field and the newer side reads it as unmeasured or absent.
- `FLEET_PROTO` is not bumped.
- Fail open to today: an unreadable row, an unknown lane-arm word, an absent block, each answers the ceiling.
- Red first, then mutation-proved with `../ccrc-coordinator/references/mutation-run.py`; every row in the mutation table
  below is a mutant that must die.
- Tests run through `ccrc test -- …` from the package directory.

## Files, rings and contexts

| File | Change | Ring, context |
|---|---|---|
| `shared/runCap.ts` | `CapSignal` (map-derived list), `CapAdaptiveNow`, optional `CoordCapNow.adaptive`, `readCapNow` reads it | L0, C5 |
| `shared/pressure.ts` | `TestQueueWire`, `TestQueueReading`, `readTestQueue` | L0, K |
| `shared/agent-protocol.ts` | `PressureOpReply` and `PressureOpSizeOnly` gain `testQueue?` | L0, K |
| `shared/lane-arm.ts` | `CAP_ADAPTIVE_LANE`, its place in `LANE_ARM_LANES`, its shadow log (`null`) and its text | L0, C5 |
| `agent/src/testQueue.ts` (new) | `measureTestQueue(home, seams)` | L3 |
| `agent/src/server.ts` | the `pressure` arm adds `testQueue` to both replies | L4 (agent) |
| `server/src/io.ts` | `MeasuredPressure.testQueue?`; the local arm measures it too | L3 |
| `server/src/pressure.ts` | `PressureState.testQueue`, `testQueueAfter`, `testQueueReadingOf` | L1 |
| `server/src/pressureLane.ts` | holds the reading; `testQueueReading()`; `noteAutomaticCap` unchanged in shape | L4 |
| `server/src/coord/adaptiveCap.ts` (new) | the policy | L1, C5 |
| `server/src/coord/caps.ts` | `capNowOf`'s fourth input; `capAutomaticNotice` reads the ceiling | L1, C5 |
| `server/src/coord/dispatch.ts` | `capNow` reads the row and its arming; `capsMeasured` passes the source | L4, C5 |
| `server/src/coord/dispatchDecide.ts` | `CapsReading.adaptive?`; `decideAdmit` spells the two fields | L1, C5 |
| `server/src/coord/advance.ts` | the `cap` row spells the two fields | L1, C5 |
| `server/src/coord/schema.ts` | migration 159: the table, and the lane-arm seed | L3, C5 |
| `server/src/coord/store.ts` | `adaptiveCapRead`, `setAdaptiveCap`, `admissionDemand`, `stallObservationsSince` | L3, C5 |
| `server/src/coord/ports.ts` | the watcher port's picks for the lane | L2, C5 |
| `server/src/providerRetryLane.ts` | the per-pass failure snapshot | L4, C5 |
| `server/src/adaptiveCapLane.ts` (new) | the lane | L4, C5 |
| `server/src/laneSchedule.ts` | row `adaptiveCap`, 60 s | L0 |
| `server/src/watch.ts` | owns the lane; calls it beside `sweepPressure` | L4 |
| `server/src/coord/admissionWakeLane.ts` | the wake reads the cap in force through the lane's last pass (`adaptiveLanePass`, D-9364) | L4, C5 |
| `server/src/coord/overlordBoardRoutes.ts` | the board reads the cap in force through the lane's last pass (`adaptiveLanePass`, D-9364) | L4, C5 |
| `pwa/src/fleet/capsWords.ts`, `pwa/src/fleet/CapsControl.tsx` | the ceiling, the effective cap and the signals | L1 / L4, C5 |
| `ccd/coordinator-skill/references/wave-lifecycle-2-dispatch.md` (the caps paragraph) | the two new fields, one sentence | skill |
| `docs/superpowers/programs/overlord/collab-adaptive-cap.md` (new) | the task note for the ledger | docs |
| tests | listed per task | |

## The migration

**Slot 159, positional.** `main` ends at 155 and the queue fills 156 to 158 (#4219, #4211 and #4222 among them). The
migration is written as the next entry of `MIGRATIONS`; whoever lands later renumbers by position, as `schema.ts`'s
header for 155 says, and re-pins the version tests (`coord-db.test.ts` and the suites that pin
`COORD_SCHEMA_VERSION`).

```sql
CREATE TABLE adaptive_cap_state (
  id          INTEGER PRIMARY KEY CHECK (id = 1),
  effective   INTEGER NOT NULL CHECK (effective >= 1),
  ceiling     INTEGER NOT NULL CHECK (ceiling >= 1),   -- the ceiling the move was decided against
  movedAt     INTEGER NOT NULL,
  move        TEXT    NOT NULL,                        -- lower | raise | idle-raise | ceiling
  signals     TEXT    NOT NULL,                        -- comma list of CapSignal, '' for a raise
  lastLowerAt INTEGER,
  lastRaiseAt INTEGER
);
INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('cap-adaptive', 'shadow', 0);
```

No seed row: absent is "at the ceiling, never moved". A downgrade below 159 leaves the table unread and the cap at the
ceiling, which is today's behaviour.

## The agent read and its old-peer behaviour

- **The field.** The `pressure` op's reply, both forms (with PSI and size-only), gains
  `testQueue?: { waiting: number; oldestSince: number | null } | null`.
  - `waiting`: the `wait-<pid>` files in `<home>/.cc-sessions/test-slots/` whose pid answers `kill(pid, 0)` (alive,
    or `EPERM`).
  - `oldestSince`: the oldest such file's modification time in epoch ms, or `null` when none waits.
  - A missing directory is `{ waiting: 0, oldestSince: null }`: measured, nobody waits.
  - Any other read failure is `null`: unmeasured.
- **The server's one reader**, `shared/pressure.ts#readTestQueue`: absent is `unmeasured: agent-older`, `null` is
  `unmeasured: read-failed`, a malformed value is `unmeasured: read-failed`, a valid one is `measured`.
- **An older agent** omits the field. The server reads `agent-older`, and `test-queue` never fires: the other four
  signals still work, and two of them are needed to lower.
- **An older server** ignores the field (an unknown key on a reply).
- **The local arm** (`io.ts`'s `localIO.pressureMeasured`) calls the same `measureTestQueue` on the server's own home,
  so a single-box install reads its own queue.
- No spawn, no write: a `readdir`, a `stat` per file and a signal-0 probe per pid.

## Tasks

Each task is red first: write the test, run it and see it fail for the stated reason, then the code, then green.

### Task 1: The vocabulary (L0)

- [ ] `shared/runCap.ts`: `CapSignal` from `CAP_SIGNAL_MAP` (`memory`, `oom-end`, `stall-burst`, `provider-overload`,
  `test-queue`) and `CAP_SIGNALS`; `CapAdaptiveNow = { mode: 'shadow' | 'live'; ceiling: number; effective: number;
  signals: readonly CapSignal[]; movedAt: number | null }`; `CoordCapNow.adaptive?`.
- [ ] `readCapNow` reads `adaptive`: a valid block is kept, an absent one is absent, a malformed one is dropped and the
  rest of the answer stands (Q13).
- [ ] `shared/pressure.ts`: `TestQueueWire`, `TestQueueReading` (`measured { waiting, oldestSince }` or
  `unmeasured { why }`), `readTestQueue`.
- [ ] `shared/agent-protocol.ts`: the optional field on both reply types.
- [ ] `shared/lane-arm.ts`: `CAP_ADAPTIVE_LANE = 'cap-adaptive'`, appended to `LANE_ARM_LANES`, `null` in
  `LANE_ARM_SHADOW_LOGS`, its legend, shadow note and live note in `LANE_ARM_TEXT`, gate `null`.
- **Tests:** `server/test/run-cap-wire.test.ts` (or the existing `readCapNow` suite), `server/test/test-queue-wire.test.ts`.
  Red: a valid block read, a malformed `signals` entry dropping the block and keeping `cap`, an absent field, a
  `testQueue` of each shape.

### Task 2: The agent's reader (L3)

- [ ] `agent/src/testQueue.ts`: `measureTestQueue(home, seams)` with seams `readdir`, `stat`, `alive(pid)`.
- [ ] `agent/src/server.ts`: the `pressure` arm adds `testQueue: measureTestQueue(ctx.cfg.home, …)` to both replies;
  a throw inside it is `null`, never a failed op.
- **Tests:** `agent/test/test-queue.test.ts`: two live waiters and one dead pid (one counted out); the oldest by file
  time; an empty and a missing directory (`waiting: 0`); an unreadable directory (`null`); a name that is not
  `wait-<digits>` ignored; `slot-*` and `*.who` ignored. `agent/test/pressure-op.test.ts`: the field on both replies.

### Task 3: The server holds the reading

- [ ] `server/src/io.ts`: `MeasuredPressure` gains `testQueue?`; the agent arm passes the reply's field through
  untouched (the reader is L0's); the local arm measures it.
- [ ] `server/src/pressure.ts`: `PressureState.testQueue: { at; reading } | null`; `testQueueAfter` (the one place the
  reply's field is read, through `readTestQueue`); `testQueueReadingOf(s, now)`: older than `PRESSURE_EVIDENCE_MS` is
  `unmeasured: no-reading`.
- [ ] `server/src/pressureLane.ts`: records it on every answer; `testQueueReading()`.
- **Tests:** `server/test/pressure.test.ts` and `pressure-lane.test.ts`: an older agent's reply (no field) reads
  `agent-older`; a stale reading reads unmeasured; an unanswered ask keeps the last reading until it ages out.

### Task 4: The policy (L1), `server/src/coord/adaptiveCap.ts`

- [ ] Constants: `ADAPTIVE_SAMPLE_MS` 60 s, `ADAPTIVE_WINDOW_MS` 15 min, `ADAPTIVE_COOLDOWN_MS` 15 min,
  `ADAPTIVE_RAISE_CLEAN_MS` 30 min, `ADAPTIVE_IDLE_CLEAN_MS` 60 min, `ADAPTIVE_RESTART_MAX_AGE_MS` 60 min,
  `ADAPTIVE_TEST_WAIT_MS` 10 min, `ADAPTIVE_EVIDENCE_MS` 5 min (how old a listing or a stall pass may be),
  `ADAPTIVE_LANE_STALE_MS` 3 min (how old the lane's last pass may be while its row is in force, D-9364).
- [ ] `signalsOf(sample, now) → { fired: CapSignal[]; unmeasured: CapSignal[] }`, each signal once, in `CAP_SIGNALS`
  order:
  - `memory`: the memory reading's level is `warn` or `critical`, or its headroom is below the floor (floor 0 is off).
    Unmeasured only when both halves are.
  - `oom-end`: some session's `lastEnd.cause` is `oom` and `now - lastEnd.at <= ADAPTIVE_WINDOW_MS`. Unmeasured when
    there is no listing or it is older than `ADAPTIVE_EVIDENCE_MS`.
  - `stall-burst`: two or more distinct sessions with a `frozen` or `dead` row in the window, leaving out every session
    `oom-end` counted. Unmeasured when the store read failed.
  - `provider-overload`: two or more distinct accounts with a `failAts` entry in the window. Unmeasured when no stall
    pass snapshot is younger than `ADAPTIVE_EVIDENCE_MS`.
  - `test-queue`: measured, and `now - oldestSince >= ADAPTIVE_TEST_WAIT_MS`.
- [ ] `adaptiveStep(state, { fired, demand, ceiling, cleanSince, now, restart }) → { next, move, aged? }`:
  - normalise to the ceiling first (at the old ceiling: follow; above the new one: drop to it; a `ceiling` move);
  - a cut whose last move is `ADAPTIVE_RESTART_MAX_AGE_MS` old, at `restart` (the lane's first pass after boot) or while
    any signal fires: back to the ceiling, a `ceiling` move marked `aged` (D-9358); a clean cut is never reset by age;
  - two or more fired and `now - lastLowerAt >= COOLDOWN` and `effective > 1`: lower by the formula;
  - none fired, `effective < ceiling`, demand, `now - cleanSince >= 30 min` and `now - lastRaiseAt >= 30 min`: plus one;
  - none fired, `effective < ceiling`, no demand, `now - cleanSince >= 60 min` and `now - lastRaiseAt >= 60 min`: plus
    one (`idle-raise`);
  - otherwise hold (`move: null`).
- [ ] `adaptiveInForce(read, ceiling, armed, now, lanePassAt) → CapAdaptiveNow | null`: an absent or unreadable row is
  `null` (the ceiling); so is any row while the lane keeps none (`lanePassAt`, the end of its last pass, is `null` or more
  than `ADAPTIVE_LANE_STALE_MS` old: a lane that died or has not run since boot). While the lane lives the row stands
  whatever its age: only the lane ages a cut, in `adaptiveStep` (D-9364). The effective cap is clamped to the ceiling,
  and a row that sat at its own ceiling reads as the new ceiling (§5.2's "it follows").
- [ ] `adaptiveMoveNotice(from, next, mode, aged) → { title, body, dedupeKey }`: `run cap lowered 8 → 4 (memory, oom-end)`,
  `raised`, `back to the ceiling`; an age reset adds its cause, `(the cut aged out at restart)` or `(the cut aged out
  while memory fires)`, and a follow of the operator's ceiling adds none (review 4979 F3); in shadow `would lower …`; key
  `run-cap:adaptive:<movedAt>:<to>`.
- **Tests:** `server/test/adaptive-cap-policy.test.ts`, every §5.5 case (table below) plus the raise, idle, floor and
  formula cases; and the purity scan the caps policy suite carries, applied to this file.

### Task 5: The row and the reads (store, migration 159)

- [ ] Migration 159 as above, with its header naming the slot as positional.
- [ ] `CoordStore.adaptiveCapRead(): { kind: 'absent' } | { kind: 'row'; … } | { kind: 'unreadable' }`.
- [ ] `CoordStore.setAdaptiveCap(row)`: one `INSERT … ON CONFLICT(id) DO UPDATE`, the one writer.
- [ ] `CoordStore.admissionDemand(): boolean` (Q8).
- [ ] `CoordStore.stallObservationsSince(since)`: `run_events` joined to `runs` for `sessionId`, `at >= since`, detail
  starting `live:` or `shadow:`; parsing stays L1's (`parseStallDetail`), so the store filters by time only.
- **Tests:** `server/test/adaptive-cap-store.test.ts`; `coord-db.test.ts` and the version pins re-pinned to 159; a
  `single-definition` scan: `adaptive_cap_state` is written in `store.ts` alone, and `setAdaptiveCap(` is called from
  `adaptiveCapLane.ts` alone.

### Task 6: `capNowOf` takes the row

- [ ] `capNowOf(stored, mode, host, adaptive: { read; armed; now; lanePassAt })`: the ceiling is today's answer;
  `adaptiveInForce` decides the block; `cap` is the effective cap only when `armed` and the block stands, otherwise the
  ceiling. `capNow` takes the lane's last pass as an optional port beside the host's (`adaptiveLanePass`, D-9364), which the
  cap ports, the admission wake and the board read from the watcher; absent, the cap is the ceiling.
- [ ] `dispatch.ts#capNow`: reads `adaptiveCapRead()` and `laneArmViewOf(CAP_ADAPTIVE_LANE, …)` (only an exact `live`
  with its gate open arms it, as `capCountsWorkingArmed` reads its row) and the time; still synchronous, still no I/O
  beyond the store.
- [ ] `capAutomaticNotice` compares the ceiling, never `now.cap`.
- **Tests:** `coord-caps-policy.test.ts`: shadow answers the ceiling with the block; live answers the effective cap; an
  unreadable row answers the ceiling; an adaptive move never triggers `capAutomaticNotice`. `coord-caps-route.test.ts`:
  the caps view carries the block.

### Task 7: The refusal's two fields

- [ ] `CapsReading.adaptive?: { signals }`, set by `capsMeasured` when the cap in force is the effective cap and it is
  below the ceiling.
- [ ] `decideAdmit` and `advance.ts`'s `cap` row spell `source: 'adaptive'` and `signals` when it is set; absent
  otherwise. `dispatch.ts`'s refused member and `advance.ts`'s reject type gain both, optional.
- [ ] The caps paragraph of `ccd/coordinator-skill/references/wave-lifecycle-2-dispatch.md` ("**Caps count ACTIVE runs,**") names
  `source` and `signals`, and says the admission wake still mails when a slot frees. `coordinator-skill.test.ts`
  harvests the field names from `decideAdmit`'s frame and pins them as `['limit', 'running']`: the pin becomes
  `['limit', 'running', 'signals', 'source']`, and the harvest then requires the paragraph to name all four.
- **Tests:** `dispatch-decide.test.ts`, `advance.test.ts`, `coordinator-skill.test.ts` (updated pin). The §5.5 case
  "Effective cap below the running count": a live row at 2 with 4 runs working refuses a new dispatch with
  `limit: 2, source: 'adaptive'`, and no `ccd` verb is composed (the fake io records none).

### Task 8: The provider snapshot

- [ ] `ProviderRetryLane`: in `measure`, for each session with a readable marker, its account (`s.wrapper`) and its
  `failAts`; `end()` publishes `{ at: now, failures }`; `failureSnapshot()` reads it. An unarmed or stopped ladder still
  measures (the snapshot is a reading, not an act).
- **Tests:** `provider-retry-lane.test.ts`: two accounts' failures in one pass; a session with an unreadable marker left
  out; no pass yet is `null`.

### Task 9: The lane

- [ ] `laneSchedule.ts`: row `adaptiveCap`, `ADAPTIVE_SAMPLE_MS`, mono clock, flight `none`.
- [ ] `server/src/adaptiveCapLane.ts`: one pass gathers the sample (the pressure lane's memory reading with the wake
  gate's floor, `lastFleet` with its time, `stallObservationsSince(now - 15 min)`, the provider snapshot, the
  test-queue reading, `admissionDemand()`, the ceiling from `capNowOf` with the adaptive input absent), asks
  `signalsOf` and `adaptiveStep`, and on a move writes the row, then the feed line (record-only, once per key through
  `hasNotice`), then one `console.warn('ccrc-server: run cap: …')`. The clean clock is in memory and starts at the boot
  time (Q3). The pass is synchronous after its reads and never throws past its own catch. Only stall observation rows
  (`isStallObservation`) are mapped to their runs (review 4979 F2). A pass that does not throw stamps its time in memory
  (`lastPassAt`), which the cap in force reads (D-9364).
- [ ] `watch.ts`: owns the lane; `void this.runLane('adaptiveCap', …)` beside `sweepPressure`, above the fail-shut return.
- **Tests:** `adaptive-cap-lane.test.ts` with a fake store and fake readings: a pair of signals writes one row and one
  feed line; a restart replays nothing twice; in shadow the row is written and dispatch still uses the ceiling;
  `lane-schedule` census row.

### Task 10: The caps view in the console

- [ ] `capsWords.ts`: `capAdaptiveWords(view)`: live `Running at 4 of 8: memory, out-of-memory end`; shadow
  `Would run at 4 of 8 (shadow)`; `null` with no block or at the ceiling with no signals.
- [ ] `CapsControl.tsx` renders the line under the cap.
- **Tests:** `pwa/test/caps-words.test.ts`, `pwa/test/caps-control.test.tsx`.

### Task 11: The Shadow lanes row

- [ ] The seed in migration 159 (Task 5) and the row in `shared/lane-arm.ts` (Task 1).
- [ ] Its Live confirm line names the effective cap Live puts in force (Q12), through `LANE_ARM_CONFIRM_EXTRA` if a
  static line serves, or a sentence in the live note if it must not carry a number.
- **Tests:** `lane-arm-route.test.ts`, `pwa/test/shadow-lanes-section.test.tsx` (row count and order).

### Task 12: Censuses and the note

- [ ] Rings data: `adaptiveCap.ts` L1 C5, `adaptiveCapLane.ts` L4 C5, `agent/src/testQueue.ts` L3.
- [ ] The kebab census of `server/src/coord` (`mail-routes.test.ts`) learns the signal words and the move words, derived
  from their lists.
- [ ] The consolidation census: the lane is a new fact's one owner, not a second mechanism beside one; the note says
  why the pressure lane is not grown to hold it (the pressure lane holds readings, this lane decides and writes).
- [ ] `docs/superpowers/programs/overlord/collab-adaptive-cap.md`: what was built, the residuals (Q2, Q7), the shadow
  measures §9 asks for (would-be lowerings a week and how many matched a real out-of-memory end or stall burst, read
  from the feed lines), and the line "needs nothing from Claude Code".

## §5.5's red cases, mapped

| §5.5 case | Test | Mutant that must die |
|---|---|---|
| Memory pressure alone: hold | policy: `memory` alone | `fired.length >= 2` changed to `>= 1` |
| PSI and low headroom together, nothing else: one signal, hold | policy: both halves of `memory` | `memory` split into two entries (PSI and headroom pushed separately) |
| Memory pressure and an out-of-memory end: halve | policy: `memory` + `oom-end` at 8 gives 4 | the formula (`ceil(e / 2)` to `e - 1`; `max(1, …)` removed) |
| An out-of-memory end whose session also reads `dead`: one signal | policy: oom + dead on one session, nothing else: hold | the `oom-end` exclusion in `stall-burst` removed |
| A second pair 5 min later: hold | policy: two lowerings 5 min apart | `ADAPTIVE_COOLDOWN_MS` check removed or inverted |
| Effective cap below the running count: starts refused, nothing stopped | dispatch: live row at 2, 4 running | `capNow` ignoring the live row; the `source` spread removed |
| Ceiling lowered under the effective cap: drops to it | policy and `capNowOf`: ceiling 8 → 3 with effective 6 | the clamp to the ceiling removed |
| Pressure reading unmeasured: that signal does not fire | policy: `unmeasured` memory + `oom-end` holds | unmeasured read as firing |
| Server restarts after 2 hours: starts at the ceiling | `adaptiveStep` at `restart` with `movedAt` 2 h old; until the lane's first pass `adaptiveInForce` reads the ceiling (D-9364) | the restart arm removed; the lane check removed |
| Row is `shadow`: feed line only; dispatch uses the ceiling | `capNowOf` shadow, lane shadow | the `armed` gate removed |

Beyond §5.5, each with its mutant: the raise with demand after 30 clean min (and not at 29); the idle raise after 60
(and not with demand at 31 if a raise came 10 min ago); the follow at the ceiling; the floor of 1; `test-queue` at 10
min and not at 9; `provider-overload` on two accounts and not on one; `capAutomaticNotice` silent on an adaptive move;
an older agent's reply never firing `test-queue`.

## Claims and contested paths

Read from the claims list on 2026-12-04, before the go:

| Path | Held by (run) | What I do |
|---|---|---|
| `shared/lane-arm.ts`, `server/src/coord/routes.ts`, `pwa/src/fleet/ShadowLanesSection.tsx`, `server/test/lane-arm-route.test.ts` | the ask-list worker (run 4881, #4222) | Peer packet before the edit: one appended lane and its text; `routes.ts` is not needed if the caps view's shape carries the block (Task 6) |
| `server/src/coord/store.ts` | the auto-start PR 2 worker (run 4875, #4219) | Peer packet: four new members in a new section |
| `server/src/coord/schema.ts` | the Linear hierarchy rollout worker (run 4498) | Peer packet: one appended migration |
| `server/src/coord/laneArm.ts`, `server/test/lane-arm-parity.test.ts` | the Flows engine B worker (run 4888, #4232) | Not edited unless the row needs it; a packet if it does |
| everything else in the Files table | free | Claimed at the go, all at once |

What the build edited in held files, each after its holder's yes (recorded after the review, review 4949 F6):

| Path | Holder (run) | What was applied |
|---|---|---|
| `server/src/coord/routes.ts` | run 4881 | Three lines: the `cap-concurrency` refusal's `source` and `signals` spread on the dispatch door (Task 6 needed it after all) |
| `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` | run 4912 | One word in the ring-context table's C5 row: `adaptiveCapLane.ts` |
| `server/test/overlord-autostart-store.test.ts`, `server/test/overlord-consent-store.test.ts` | run 4865, then 4881 at the #4211 land-sync | The rewind fixtures drop `adaptive_cap_state` |
| `server/test/continuity-generations-store.test.ts` | run 4888 | The full lanes pin lists `cap-adaptive` |
| `server/test/lane-arm-route.test.ts` | run 4881 | Two lines: the `cap-adaptive` row in the lanes pin (review 4979 F5) |
| `server/src/coord/schema.ts` and its three re-pinning suites | run 4498 | The migration entry, renumbered by position at each land-sync (156, 157, 158, 159) |
| `server/src/coord/store.ts` | runs 4875, then 4915 | The four members; in fix round 1, the one-writer docstring (fix round 2's docstring edit was made under this run's own claim) |
| `shared/lane-arm.ts` | runs 4881, then 4888 | The `cap-adaptive` row; in fix round 1, its two notes name the automatic cap |
| `server/src/coord/routes.ts` | run 4888 (fix round 2) | Four lines: the cap ports carry `adaptiveLanePass`, and the caps view, the measured view and the caps write pass it to `capNow` (D-9364) |

## Suites

- `server`: the new suites, `coord-caps-policy`, `coord-caps-route`, `dispatch-decide`, `advance`, `coordinator-skill`,
  `pressure`, `pressure-lane`, `provider-retry-lane`, `coord-db`, the lane-arm suites, `single-definition`, the rings
  and lane-schedule censuses, then the whole server suite once.
- `agent`: `test-queue`, `pressure-op`, then the whole agent suite.
- `pwa`: `caps-words`, `caps-control`, `shadow-lanes-section`, then the whole pwa suite.
- Typechecks of all three and `shared`.

## Not in this wave

- Arming: the row stays `shadow`; the operator arms it from the Shadow lanes card once §9's measure holds.
- A load-average signal, an account's own usage limit and the stall watch's `failed` arm (left out on purpose, §5.2).
- Any change to the `cap-counts-working` row's resume and send-back rules.

## Carries (review 5002, wave 341, run 5073)

#4244 landed with four findings of review 5002 carried. Each is closed on this wave's branch:

| Finding | What it was | What closed it |
|---|---|---|
| F1 | The lane's restart flag was spent before the row write, so a first pass after boot whose write threw lost the restart, and an hour-old clean cut stood in force until the idle raise. | `adaptiveCapLane.ts` sets the flag after the write. Lane case "a first pass whose row write throws leaves the restart for the next pass (review 5002 F1)": red against the old order (pass 2 left the cut at 4, `lower`), green with the fix. |
| F2 | The admission wake's lane port (`adaptiveLanePass`) had no test that went red when the wake dropped it. | A behaviour case in `run-cap-derived.test.ts`: a live cut of 2 under a ceiling of 16 with a fresh pass leaves a waiter waiting; with no port it wakes. Red with the port dropped from the wake's `capsMeasured` call, green with it. |
| F3 | The task note and this plan said things D-9364 made false, or left them out: `adaptiveInForce` and a 60-minute-old row, the departures list, the forward clock jump, the lane stamp that is not clamped, and two edited files missing from the Files table. | The note's "What was built", opening paragraph and clock residual are rewritten; the Files table gains `admissionWakeLane.ts` and `overlordBoardRoutes.ts`. |
| F4 | "The stored row, its feed line and the cap in force agree" held only while the lane passes at least once every three samples. | That condition is now in D-9364's text above and in the note, with the late pass, the cut's silent return and the missing feed line spelled out. |

## Deviations found

Departures from the spec's wording, numbered at the go (call 3320):

- **D-9334** — `adaptive-cap-test-queue-rides-pressure-op`: §5.2 calls `test-queue` "an agent read of the test slots directory". It
  is that read, carried as one optional field of the existing `pressure` op's reply (Q1) rather than a frame of its own.
- **D-9335** — `adaptive-cap-lane-own-schedule-row`: §5.2 says "a new lane on the pressure lane's schedule". The lane runs beside
  the pressure beat in the same place of the tick, on its own lane-schedule row of 60 s, because the pressure beat's
  10 s clock is ten times the sample rate §5.2 sets.
- **D-9336** — `adaptive-cap-clean-clock-in-memory`: the time of the last firing signal is not stored; a restart starts the clean
  clock at the boot (Q3).
- **D-9337** — `adaptive-cap-test-queue-pid-liveness`: a waiter is live when its pid answers; the wrapper's lock is not read (Q2).
- **D-9338** — `adaptive-cap-provider-failats-as-read`: `provider-overload` counts the `failAts` the last stall pass read, with no
  accumulation of its own (Q7).
- **D-9358** — `adaptive-cap-age-reset-restart-or-signals`: §5.2's restart rule ("used when it is less than 60 minutes old") is
  applied by `adaptiveStep` on the lane's first pass after boot and while any signal fires (Q4's cut held by standing
  signals), never to a clean cut, so idle recovery climbs one step an hour as §5.2 says (review 4949 R1, call 3397).
  As first written, `adaptiveInForce` kept the age rule on every read; D-9364 replaces that half, so the age rule is the
  step's alone.
- **D-9364** — `adaptive-cap-in-force-while-lane-lives`: the cap in force reads the stored row, never the row's age, while
  the lane is alive (review 4979 F1, repair (b), call 3454). The lane keeps an in-process stamp of its last pass that did
  not throw (`lastPassAt`), and `adaptiveInForce` answers the ceiling only when that stamp is absent or older than
  `ADAPTIVE_LANE_STALE_MS` (three samples): a lane that died, keeps failing or has not run since boot. The restart arm
  keeps D-9358's rule for the stored row. So, while the lane passes at least once every three samples, a clean cut held
  past its hour stays in force until the idle raise climbs it, and the stored row, its feed line and the cap in force agree
  (a pass that comes later than that reads the ceiling until it runs, and the cut then returns with no signal and no feed
  line; neither switch writes a line: the task note's Residuals, review 5002 F4): before this, a cut whose clean clock started after its last
  move read the ceiling for up to about an hour and then stepped down to cut+1 with no signal (the review measured 8 from
  minute 60 to 109 for a lone signal at minute 50, and three such shapes). It writes nothing more per pass. The stamp
  reaches `capNow` as a port beside the host's (`adaptiveLanePass`), from the watcher; a reader with no port reads the
  ceiling.
