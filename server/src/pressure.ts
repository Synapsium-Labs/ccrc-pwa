// #1170. L1: the host-pressure decider. Pure: it takes what the pressure lane holds (the last reading that landed, the
// last ask that did not, a request still out) and the link's state, and answers `FleetHealth.psi`. The lane
// (`pressureLane.ts`) only asks and records; every decision is here.
//
// THE CLASSIFICATION. A link is STALLED when it is down, when the last ask went unanswered after the last reading
// landed, or when an ask has been out longer than `PRESSURE_INFLIGHT_STALL_MS`. A stalled link whose last reading
// (no older than `PRESSURE_EVIDENCE_MS`) showed `full` at or above `PSI_WARN_FULL_PCT` is `host-pressure`: the agent
// was alive and the host was stalling it, which is what a registry flap under a thrash looks like. Any other stall is
// `link-down`, exactly as before. An agent that predates the op, or a kernel with no PSI, is never a stall: it is
// `unmeasured`, and the link is judged by `linkUp` alone.
import {
  PSI_CRITICAL_FULL_PCT, PSI_WARN_FULL_PCT, readTestQueue, worstFull,
  type HostMachineReading, type HostPressureHealth, type HostPsi, type PressureLink, type TestQueueReading,
} from '../../shared/pressure.js';

/** The lane's clock: one read every ten seconds, so the last reading before a stall is at most that old. */
export const PRESSURE_SWEEP_MS = 10_000;
/** An ask out this long is a stall, though the request's own deadline (15 s) has not passed. */
export const PRESSURE_INFLIGHT_STALL_MS = 5_000;
/** A reading older than this explains nothing: the level reads `unmeasured`, and a stall is `link-down`. */
export const PRESSURE_EVIDENCE_MS = 5 * 60_000;

/** What the lane holds. */
export interface PressureState {
  /** The last reading that landed, with the session slice's headroom beside it when the agent sent one (D-8122). */
  last: { at: number; psi: HostPsi; headroomBytes?: number | null } | null;
  /** When the last ask went unanswered (a timeout, a disconnect, an error reply), or null. */
  unansweredAt: number | null;
  /** When the ask still out was sent, or null. */
  inflightSince: number | null;
  /** D-8920: the host's size from the last answer that carried one, or why there is none. Held apart
   *  from `last` on purpose: a size is not evidence that ages, so an unanswered ask, a stale PSI reading or an answer
   *  with no size leaves it standing (`machineAfter`). */
  machine: HostMachineReading;
  /** D-9334: the test slots' queue from the last answer that carried the field (or that proved an older agent), with the
   *  time that answer landed, or null before any. Held apart from `last` because the size-only reply carries it with no
   *  PSI; it ages by `PRESSURE_EVIDENCE_MS` like the PSI (`testQueueReadingOf`), and an ask that went unanswered leaves it
   *  standing (`testQueueAfter`). */
  testQueue: { at: number; reading: TestQueueReading } | null;
}

export const EMPTY_PRESSURE: PressureState = {
  last: null, unansweredAt: null, inflightSince: null, machine: { kind: 'unmeasured', why: 'no-reading' }, testQueue: null,
};

/** D-9334: the queue the lane holds after one answer, and THE ONE PLACE the answer's `testQueue` is read (through L0's
 *  `readTestQueue`, which keeps `agent-older` and `read-failed` apart).
 *  - An answer that carries the key (a PSI reply or the size-only one) is read and replaces what is held, a failed read
 *    included: it is the newest word the agent gave.
 *  - A PSI answer with no key is an agent that predates the field: `agent-older`.
 *  - An answer with no PSI and no key (a link failure, a rejected ask, an agent with no op) says nothing about the queue:
 *    the held reading stands and ages out, never refreshed.
 *  `answered` is the seam's `MeasuredPressure` (`io.ts`), taken structurally: this L1 module imports nothing outward. */
export function testQueueAfter(s: PressureState, answered: { readonly ok: boolean; readonly testQueue?: unknown }, at: number): PressureState['testQueue'] {
  if ('testQueue' in answered || answered.ok) return { at, reading: readTestQueue(answered) };
  return s.testQueue;
}

/** D-9334: the queue as the adaptive cap's `test-queue` signal reads it: the held reading while it is no older than
 *  `PRESSURE_EVIDENCE_MS`, else `unmeasured` with `no-reading`. An unmeasured queue never fires a signal. */
export function testQueueReadingOf(s: PressureState, now: number): TestQueueReading {
  return s.testQueue !== null && now - s.testQueue.at <= PRESSURE_EVIDENCE_MS ? s.testQueue.reading : { kind: 'unmeasured', why: 'no-reading' };
}

/** D-8920: the size the lane holds after one answer, and THE ONE READER of `MeasuredPressure.machine`.
 *  - A measured size replaces whatever is held.
 *  - An answer with none KEEPS a held size: the automatic run cap is derived from this, and a cap that fell back to the
 *    stored number whenever one ask was slow would move in the middle of an incident.
 *  - With no size held, the answer's reason replaces the held one, except `no-reading` (nothing answered: a link blip),
 *    which never erases a reason an answer gave (`agent-older`, `read-failed`).
 *  `undefined` is an answerer that knows no size, which is `agent-older`. */
export function machineAfter(held: HostMachineReading, answered: HostMachineReading | undefined): HostMachineReading {
  const got: HostMachineReading = answered ?? { kind: 'unmeasured', why: 'agent-older' };
  if (got.kind === 'measured') return got;
  if (held.kind === 'measured') return held;
  return got.why === 'no-reading' ? held : got;
}

/** D-8920: the host's size as the run cap's decider takes it (`coord/caps.ts#deriveCap`). No freshness
 *  rule, unlike `memoryReadingOf`: see `PressureState.machine`. */
export function machineReadingOf(s: PressureState): HostMachineReading {
  return s.machine;
}

/** D-8920: whether the lane asks now. Every `PRESSURE_SWEEP_MS`, as before, with ONE exception: while no
 *  answer has said anything about the host's size (`no-reading`: the first ask went out before the agent link was
 *  ready, or was rejected), it asks again on the next tick. Until a size lands the run cap is the stored number, so a
 *  server that waited out the ten seconds after every restart would enforce a cap nobody derived for that long. An
 *  answered reason (`agent-older`, `read-failed`) waits the full interval: asking faster changes nothing. */
export function pressureAskDue(s: PressureState, lastSweep: number, at: number): boolean {
  if (lastSweep === 0) return true;
  if (s.machine.kind === 'unmeasured' && s.machine.why === 'no-reading') return true;
  return at - lastSweep >= PRESSURE_SWEEP_MS;
}

/** The level one reading carries. */
export function pressureLevelOf(psi: HostPsi): 'ok' | 'warn' | 'critical' {
  const w = worstFull(psi);
  return w >= PSI_CRITICAL_FULL_PCT ? 'critical' : w >= PSI_WARN_FULL_PCT ? 'warn' : 'ok';
}

/** Is the link stalled, by what the lane holds and whether it is up? */
export function linkStalled(s: PressureState, linkUp: boolean, now: number): boolean {
  if (!linkUp) return true;
  if (s.unansweredAt !== null && (s.last === null || s.unansweredAt >= s.last.at)) return true;
  return s.inflightSince !== null && now - s.inflightSince >= PRESSURE_INFLIGHT_STALL_MS;
}

/** The link's classification (see the header). */
export function pressureLink(s: PressureState, linkUp: boolean, now: number): PressureLink {
  if (!linkStalled(s, linkUp, now)) return 'answering';
  const ev = evidence(s, now);
  return ev !== null && worstFull(ev.psi) >= PSI_WARN_FULL_PCT ? 'host-pressure' : 'link-down';
}

/** The last reading when it is young enough to say anything, else null. */
const evidence = (s: PressureState, now: number): PressureState['last'] =>
  s.last !== null && now - s.last.at <= PRESSURE_EVIDENCE_MS ? s.last : null;

/** `FleetHealth.psi`: the last reading, its level (`unmeasured` when there is none or it is too old to say anything),
 *  and the link's classification. */
export function pressureBlock(s: PressureState, linkUp: boolean, now: number): HostPressureHealth {
  const fresh = evidence(s, now);
  return {
    at: s.last?.at ?? null,
    level: fresh === null ? 'unmeasured' : pressureLevelOf(fresh.psi),
    link: pressureLink(s, linkUp, now),
    memory: s.last?.psi.memory ?? null,
    io: s.last?.psi.io ?? null,
  };
}

/** D-8122: the MEMORY level one reading carries: memory's `full avg10` alone, at the same two thresholds. The automatic
 *  wakes' gate reads this, not `pressureLevelOf` (the worst of memory and io over avg10 and avg60, the banner's level):
 *  the gate is a memory gate, and it reads what the update sweep's pacing reads on the box (`_upd_sweep_over`, memory
 *  `full avg10`), so the two agree at the same setting and release as soon as the 10-second window eases. */
export function memoryLevelOf(psi: HostPsi): 'ok' | 'warn' | 'critical' {
  const w = psi.memory.full.avg10;
  return w >= PSI_CRITICAL_FULL_PCT ? 'critical' : w >= PSI_WARN_FULL_PCT ? 'warn' : 'ok';
}

/** D-8122: what the automatic wakes' memory gate (`coord/wakeBudget.ts` `wakeMemoryGate`) reads: the memory level
 *  (`memoryLevelOf`) of the last reading young enough to say anything (`unmeasured` otherwise), and that reading's headroom (`null` when it carried
 *  none, or there is no fresh reading). The same freshness rule as `pressureBlock`, so the gate and `FleetHealth.psi`
 *  never disagree about whether there is a reading. */
export function memoryReadingOf(s: PressureState, now: number): { level: 'ok' | 'warn' | 'critical' | 'unmeasured'; headroomBytes: number | null } {
  const fresh = evidence(s, now);
  return fresh === null ? { level: 'unmeasured', headroomBytes: null } : { level: memoryLevelOf(fresh.psi), headroomBytes: fresh.headroomBytes ?? null };
}
