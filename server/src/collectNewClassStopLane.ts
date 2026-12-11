// Temp-root cleanup spec 2026-12-02 §7, THE STOP'S SERVER HALF: its pass. Ring L4, context C4 (Workspace Lifecycle). It
// reads the facts (the registry listing the collector's pass was handed, the server's latch, ccd's journal of the
// collector's acts) and acts on `collectNewClassStop.ts`'s answers only: it writes the latch through the store's one
// writer, raises or settles the one Waiting on you item, and sends one push for each raise through the notice funnel.
//
// ONCE ONLY, ACROSS A RESTART: the latch and the item are durable, so a stop whose item is open raises nothing; and the
// push's key names the item, read before the write (`hasNotice`), so a raise pushes once. A store that cannot answer the
// dedupe read costs the dedupe only: a repeat beats silence (the disk-lane stall's rule).
//
// `watch.ts` owns one and runs `pass()` at the head of the collector's pass. The Live door (`coord/routes.ts`) runs
// `clearCollectNewClassBoxLatch`, the box latch's clear (the operator's ruling of 2026-12-10), and never awaits it.
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { RunCcd, WatcherCoordPort } from './coord/ports.js';
import type { FleetIO } from './io.js';
import type { FleetState } from './fleetstate.js';
import { CCD_ARGV, ccdCan } from './ccdargv.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { isTempCleanupStopAction } from '../../shared/ledgers.js';
import {
  COLLECT_NEW_CLASS_ACT, COLLECT_NEW_CLASS_BOX_LATCH, COLLECT_NEW_CLASS_ROWS_MAX, COLLECT_NEW_CLASS_SETTLED,
  COLLECT_NEW_CLASS_WINDOW_MS, collectNewClassBoxClear, collectNewClassItemOf, collectNewClassMoves, collectNewClassPushOf,
  collectNewClassStop, type CollectNewClassBoxRead, type CollectNewClassRow,
} from './collectNewClassStop.js';
import { notify, type NoticeDeps } from './notice.js';

export interface CollectNewClassStopDeps extends NoticeDeps {
  readonly coord?: Pick<WatcherCoordPort, 'collectNewClassStopRead' | 'writeCollectNewClassStop' | 'lifecycleLaneRowsSince'
    | 'itemsFor' | 'moveItem' | 'raiseItem' | 'hasNotice' | 'recordFeedEvent'> | undefined;
}

export class CollectNewClassStopLane {
  constructor(private readonly deps: () => CollectNewClassStopDeps, private readonly now: () => number = Date.now) {}

  /** One pass over the registry listing the collector's pass was handed (null: not measured). Never throws. */
  pass(names: readonly string[] | null): void {
    const d = this.deps();
    const coord = d.coord;
    if (coord === undefined) return;
    const at = this.now();
    try {
      let rows: CollectNewClassRow[] | null;
      try { rows = coord.lifecycleLaneRowsSince(at - COLLECT_NEW_CLASS_WINDOW_MS, [COLLECT_NEW_CLASS_ACT], COLLECT_NEW_CLASS_ROWS_MAX); } catch { rows = null; }
      const box = names === null ? null : names.includes(COLLECT_NEW_CLASS_BOX_LATCH);
      const p = collectNewClassStop({ boxLatch: box, stored: coord.collectNewClassStopRead(), rows, nowMs: at });
      if (p.write !== null && coord.writeCollectNewClassStop({ kind: 'stop', cause: p.write }, at)) {
        console.warn(`ccrc-server: temp-root cleanup fell back to the strict rule: ${p.write}`);
      }
      const open = coord.itemsFor(OVERLORD_PROJECT, at).open.filter((i) => isTempCleanupStopAction(i.action ?? null)).map((i) => i.id);
      const moves = collectNewClassMoves(p.causes, open);
      for (const id of moves.settle) coord.moveItem(id, 'settle', 'ccrc', { note: COLLECT_NEW_CLASS_SETTLED }, at, { programmeHasOpenRun: false });
      if (!moves.raise || p.causes === null) return;
      const item = coord.raiseItem(collectNewClassItemOf(p.causes), at, 'ccrc');
      const push = collectNewClassPushOf(p.causes, item);
      let told = false;
      try { told = coord.hasNotice('coord', '', push.dedupeKey); } catch { /* send it: a repeat beats silence */ }
      if (told) return;
      notify(d, { kind: 'coord', sessionId: '', runId: null, title: push.title, body: push.body }, 'push',
        { tag: 'temp-cleanup-stop', dedupeKey: push.dedupeKey, url: push.url, lane: 'temp-cleanup stop', degraded: 'item raised, feed archive degraded' });
    } catch (err) {
      console.warn(`ccrc-server: temp-cleanup stop: pass failed (${err instanceof Error ? err.message : String(err)}) — the next pass retries`);
    }
  }
}

export interface CollectNewClassBoxClearDeps {
  readonly io: Pick<FleetIO, 'readFileB64Measured'>; readonly registryDir: string; readonly runCcd: RunCcd;
  readonly fleetState: Pick<FleetState, 'ccdVerbs'> | undefined;
}
/** The box latch's clear on a confirmed Live: its bytes read and hashed, L1's `collectNewClassBoxClear` asked, and
 *  `ws-collect --expect <digest> --newclass-stop` run, which removes that file only while its bytes still hash to the
 *  digest. It decides nothing and never throws: every way it does not clear is one `console.warn`, and the stop's next
 *  pass re-measures the latch from the registry listing, so the item stays until both are clear. */
export async function clearCollectNewClassBoxLatch(d: CollectNewClassBoxClearDeps): Promise<void> {
  try {
    const r = await d.io.readFileB64Measured(path.join(d.registryDir, COLLECT_NEW_CLASS_BOX_LATCH));
    const read: CollectNewClassBoxRead = r.ok
      ? { kind: 'bytes', digest: createHash('sha256').update(Buffer.from(r.dataB64, 'base64')).digest('hex') }
      : r.reason === 'absent' ? { kind: 'absent' } : { kind: 'unreadable', detail: r.reason };
    const next = collectNewClassBoxClear(read, ccdCan(d.fleetState, 'wsCollectNewClassStop'));
    if (next.kind === 'none') return;
    if (next.kind === 'cannot') { console.warn(`ccrc-server: temp-cleanup stop: the fleet box's stop stands: ${next.why}`); return; }
    const res = await d.runCcd(CCD_ARGV.wsCollectNewClassStop(next.digest));
    // D-6034: a call that never ran is told apart from a refusal; either way the stop stands and the next pass re-measures.
    if (res.ran === false) { console.warn(`ccrc-server: temp-cleanup stop: the fleet box's stop could not be asked (${res.stderr.trim().slice(0, 300)})`); return; }
    if (!res.ok) {
      console.warn(`ccrc-server: temp-cleanup stop: the fleet box's stop could not be cleared (${
        (res.stdout || res.stderr).trim().slice(0, 300)})`);
    }
  } catch (err) {
    console.warn(`ccrc-server: temp-cleanup stop: the fleet box's stop could not be cleared (${err instanceof Error ? err.message : String(err)})`);
  }
}
