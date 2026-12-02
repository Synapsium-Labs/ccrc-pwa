// D-6624 (plan Task DR-12): the census lane's I/O. L4 delivery: it READS the tmp sweep's census through the fleet io and
// QUEUES the system mail; every decision (the parse, which rows are receipts, which sessions are owed a notice, the
// words) is `tmpSweep.ts`'s (L1). `TmpCensusBeat` owns the state and the holders it last named (moved out of `watch.ts` by
// the consolidation, GitHub #1279); the watcher owns one and runs `pass()` from its tick. The cadence is the `tmpCensus` row
// of `LANE_SCHEDULE`, run by `FleetWatcher.runLane` on the monotonic clock (D-7895).
//
// FAIL TOWARD KEEPING: a census that cannot be read or parsed mails nothing and names no holders; a mail that throws
// latches nothing, so the next pass tries again; the coord store's own subject check (`hasMailWithSubject`, every
// delivery state) is what makes a restart re-send nothing.
import path from 'node:path';
import type { DiskHolder } from '../../shared/disk.js';
import type { WatcherDeps } from './deps.js';
import { NODE_FILES } from '../../shared/agent-protocol.js';
import type { WatcherCoordPort } from './coord/ports.js';
import { queueSystemMail } from './coord/rundefsTx.js';
import { survivorOf } from './coord/rundefs.js';
import { readCoordinatorOfRun } from './coord/bindingReads.js';
import type { FleetIO } from './io.js';
import { openPoolReadDeadline } from './pools.js';
import { INVENTORY_BUDGET_MS, readNodeFile } from './update/inventory.js';
import {
  TMP_SWEEP_CENSUS_CAP_BYTES, parseTmpSweepCensus, tmpSweepBudget, tmpSweepHolders, tmpSweepInodeBudget, tmpSweepReceipts,
} from './tmpSweep.js';

export interface TmpSweepLaneDeps {
  readonly io: FleetIO;
  readonly ccrcDir: string;
  /** Absent in a coord-less server: the holders are still read, nothing is mailed. */
  readonly coord: WatcherCoordPort | undefined;
  /** Temp-root cleanup spec 2026-12-02 §4.6: has the fleet link been up since this process started (local mode: always)?
   *  Absent reads as yes. A read that fails before it is says nothing: it is the boot, not the census. */
  readonly linkSeen?: boolean;
  /** The wall clock the read warning's hourly cadence is kept on; absent, `Date.now()`. */
  readonly nowMs?: number;
}

/** What the lane remembers between passes. Nothing here is the proof a mail was sent (the coord store is). */
export interface TmpSweepLaneState {
  /** The highest census `seq` already handled. */
  mailed: number;
  /** Over-budget episode keys already told (or decided not to be told). */
  readonly noticed: Set<string>;
  /** Ids already logged as having no registry row, and whether a malformed census was already logged. */
  readonly logged: Set<string>;
  /** Per read failure reason, when it was last said and how many failed reads were not said since (spec §4.6). */
  readonly readWarned: Map<string, { atMs: number; unsaid: number }>;
}

export const newTmpSweepLaneState = (): TmpSweepLaneState =>
  ({ mailed: 0, noticed: new Set(), logged: new Set(), readWarned: new Map() });

/** A failed census read is said at most once in this long per reason, with how many failed since (spec §4.6). */
export const TMP_SWEEP_READ_WARN_MS = 3_600_000;

/** A failed read, said once an hour per reason with its count, and never before the fleet link has been up once. */
const warnRead = (deps: TmpSweepLaneDeps, state: TmpSweepLaneState, reason: string): void => {
  if (deps.linkSeen === false) return;
  const now = deps.nowMs ?? Date.now();
  const last = state.readWarned.get(reason);
  if (last !== undefined && now - last.atMs < TMP_SWEEP_READ_WARN_MS) { last.unsaid += 1; return; }
  const n = (last?.unsaid ?? 0) + 1;
  state.readWarned.set(reason, { atMs: now, unsaid: 0 });
  console.warn(`ccrc-server: tmp-sweep census: the census could not be read (${reason}): ${n} failed read${n === 1 ? '' : 's'} `
    + `since ${last === undefined ? 'the fleet link was first up' : 'the last warning'}`);
};

const warnOnce = (state: TmpSweepLaneState, key: string, msg: string): void => {
  if (state.logged.has(key)) return;
  state.logged.add(key);
  console.warn(`ccrc-server: tmp-sweep census: ${msg}`);
};

/** Queue one mail unless this exact (sender, recipient, subject) was ever queued. Throws what the store throws. */
function mailOnce(coord: WatcherCoordPort, toId: string, subject: string, body: string): void {
  if (coord.hasMailWithSubject('operator', null, toId, subject)) return;
  queueSystemMail(coord, null, { fromId: 'operator', toId, runId: null, kind: 'status', subject, body });
}

/** The coordinator of the run a session is the worker of: `id: null` when there is none to tell (a coordinating session has
 *  no run of its own, the run is ownerless, or the session claims it itself), `ok: false` when the session's runs or the run
 *  row cannot be read. The caller LATCHES the notice on an answer, so an unreadable read must defer, never read as "nobody to
 *  tell" (D-2545; `readCoordinatorOfRun`, not the collapsing `coordinatorOfRun`). */
function coordinatorOf(coord: WatcherCoordPort, sessionId: string): { ok: true; id: string | null } | { ok: false; detail: string } {
  const open = coord.bindingsOf(sessionId).worker();
  if (!open.ok) return { ok: false, detail: open.detail };
  const run = survivorOf(open.siblings);
  if (run === null) return { ok: true, id: null };
  const read = readCoordinatorOfRun(coord, run.id);
  if (!read.ok) return read;
  return { ok: true, id: read.id !== null && read.id !== sessionId ? read.id : null };
}

/**
 * One pass. `known` is the registry's session ids from this tick, or `null` when the registry could not be read: with
 * `null` nothing is mailed and nothing is latched (the holders are still answered, because a full disk is exactly when
 * the registry read fails). Answers the holders the health block carries; never rejects.
 */
export async function runTmpSweepCensusLane(
  deps: TmpSweepLaneDeps, state: TmpSweepLaneState, known: ReadonlySet<string> | null,
): Promise<{ holders: DiskHolder[] }> {
  const deadline = openPoolReadDeadline(INVENTORY_BUDGET_MS);
  let census;
  try {
    const read = await readNodeFile(deps.io, path.join(deps.ccrcDir, NODE_FILES.tmpSweep), deadline, TMP_SWEEP_CENSUS_CAP_BYTES);
    if (!read.ok) {
      if (read.reason !== 'absent') warnRead(deps, state, read.reason);
      return { holders: [] };
    }
    census = parseTmpSweepCensus(read.content);
  } catch {
    return { holders: [] };
  } finally {
    deadline?.close();
  }
  if (census === null) {
    warnOnce(state, 'malformed', 'the census file is malformed; it is read as unmeasured');
    return { holders: [] };
  }
  const holders = tmpSweepHolders(census);
  const coord = deps.coord;
  if (coord === undefined || known === null) return { holders };
  try {
    const receipts = tmpSweepReceipts(census, state.mailed);
    for (const m of receipts.mails) {
      if (!known.has(m.toId)) { warnOnce(state, `unknown:${m.toId}`, `${m.toId} has no registry row; its receipts are not mailed`); continue; }
      mailOnce(coord, m.toId, m.subject, m.body);
    }
    state.mailed = receipts.mailed;
    for (const n of [...tmpSweepBudget(census, state.noticed), ...tmpSweepInodeBudget(census, state.noticed)]) {
      if (!known.has(n.sessionId)) {
        warnOnce(state, `unknown:${n.sessionId}`, `${n.sessionId} has no registry row; its budget notice is not mailed`);
        continue;
      }
      mailOnce(coord, n.sessionId, n.subject, n.body);
      const claimant = coordinatorOf(coord, n.sessionId);
      if (!claimant.ok) {
        // Not latched: the session's own notice is already queued (and `mailOnce` will not queue it twice), so the next pass
        // only retries the coordinator copy.
        warnOnce(state, `coordinator:${n.key}`, `the coordinator of ${n.sessionId} cannot be read (${claimant.detail}); its copy waits for the next pass`);
        continue;
      }
      if (claimant.id !== null && known.has(claimant.id)) mailOnce(coord, claimant.id, n.subject, n.coordinatorBody);
      state.noticed.add(n.key);
    }
  } catch (err) {
    console.warn(`ccrc-server: tmp-sweep census: mail failed (${err instanceof Error ? err.message : String(err)}); the next pass retries`);
  }
  return { holders };
}

/** The census lane's clock (D-6624, spec §2.1): declared in `laneSchedule.ts` with the watcher's other cadences (D-7895). */
export { TMP_SWEEP_CENSUS_MS } from './laneSchedule.js';

/** The census lane's pass: its memory and the holders it last named. Its clock is the `tmpCensus` row (the first pass is at once). */
export class TmpCensusBeat {
  private readonly state = newTmpSweepLaneState();
  private named: DiskHolder[] = [];

  /** Whether the fleet link has been up since this process started (spec §4.6): local mode is, from the start. */
  private linkSeen = false;

  constructor(private readonly deps: () => Pick<WatcherDeps, 'io' | 'cfg' | 'coord' | 'fleetState'>) {}

  /** The five largest sessions as the last pass named them: `disk.holders`. Empty until a census reads. */
  holders(): readonly DiskHolder[] { return this.named; }

  /** One pass; the caller holds the cadence (the `tmpCensus` row). `known` is the registry ids of the last good listing,
   *  `null` until one lands. Reached through the watcher's `sweepTmpSweepCensus` for the reason `sweepReadiness` is public:
   *  `tick()` dispatches it with `void`. */
  async pass(known: ReadonlySet<string> | null): Promise<void> {
    const { io, cfg, coord, fleetState } = this.deps();
    // Asked BEFORE the read: a read begun while the link was down is the boot's, even if the link comes up during it.
    this.linkSeen ||= cfg.fleetMode !== 'remote' || fleetState?.connected === true;
    this.named = (await runTmpSweepCensusLane({ io, ccrcDir: cfg.ccrcDir, coord, linkSeen: this.linkSeen }, this.state, known)).holders;
  }
}
