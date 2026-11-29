// The done-test lane (Overlord W2 done tests B, Task B3; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md §8,
// DT12). Ring: L4 delivery, context C5 Coordination. Its `doneTests` row of `LANE_SCHEDULE` runs one pass a minute, on the
// monotonic clock, and the watcher runs the boot pass once before the first pass.
//
// THE LANE DECIDES NOTHING. Each pass reads the open requests, asks the one reader (`doneTestRead.ts#readDoneTest`) and the
// deciders (`doneTests.ts#doneTestVerdict` with ask `lane`, then `laneMoveOf`), and moves a request only through the request
// record's one move writer (`planRequestMoveInTx`, then `applyRequestMoveInTx`, actor `server`, no act), each request in its own
// transaction and with `expectRevision` set to the revision it read, so a request that moved meanwhile is skipped until the
// next pass. It then re-measures every blocked request and every open parent through the move writer's own follow-on walk
// (`remeasureFollowOnsInTx`), so a failed read or a cascade the cap cut short is measured again within a minute (F11). A failure
// on one request is that request's, never the pass's. A log line carries ids, words and counts, never a request's text.
import { readDoneTest, type DoneTestReadPort } from './doneTestRead.js';
import { DONE_TEST_LANE_ACTOR_ID, doneTestVerdict, laneMoveOf } from './doneTests.js';
import {
  applyRequestMoveInTx, blockedRequests, openParents, openRequests, planRequestMoveInTx, remeasureFollowOnsInTx,
} from './overlordRequestStore.js';
import type { CoordStore } from './store.js';
import { tx } from './tx.js';

/** What the lane needs, declared by this consumer: the coordination database the request record lives in (the open store's
 *  handle, named through the store, so this file holds no handle of its own), and the reader's port over the same database
 *  (built once in `index.ts`). */
export interface DoneTestLanePort { readonly db: CoordStore['db']; readonly reads: DoneTestReadPort }

/** What one pass did, in counts: requests closed, skipped on a stale revision, waiting on an open child (the record's
 *  `has-open-children`: a parent closes on Table 5's `close-parent` once its last child closes, review 4306 F1), refused,
 *  unreadable tests, failed requests, and the server moves the re-measure made. A stale or waiting request writes no line of
 *  its own and does not make the summary line, so one that waits is not logged once a minute. */
export interface DoneTestPassReport {
  closed: number; stale: number; waiting: number; refused: number; unreadable: number; failed: number; remeasured: number;
}

const thrownClass = (err: unknown): string => {
  const name = err instanceof Error ? err.name : null;
  return name !== null && /^[A-Za-z][A-Za-z0-9]{0,63}$/.test(name) ? name : 'thrown';
};

/** The re-measure of every blocked request and every open parent, through the follow-on walk, in one transaction. */
function remeasure(port: DoneTestLanePort, now: number, report: DoneTestPassReport, log: (line: string) => void): void {
  try {
    tx(port.db, () => {
      const start = [
        ...blockedRequests(port.db).map((r) => ({ id: r.id, ask: 'dependency' as const })),
        ...openParents(port.db).map((r) => ({ id: r.id, ask: 'parent' as const })),
      ];
      for (const c of start) report.remeasured += remeasureFollowOnsInTx(port.db, [c], now).length;
    });
  } catch (err) {
    report.failed += 1;
    log(`ccrc-server: the done-test lane's re-measure failed: ${thrownClass(err)}`);
  }
}

/** The boot pass (§5.5): the re-measure once, before the first lane pass, for what moved while the server was down. */
export function runDoneTestBootPass(port: DoneTestLanePort, now: number, log: (line: string) => void): DoneTestPassReport {
  const report: DoneTestPassReport = { closed: 0, stale: 0, waiting: 0, refused: 0, unreadable: 0, failed: 0, remeasured: 0 };
  remeasure(port, now, report, log);
  if (report.remeasured > 0 || report.failed > 0) log(`ccrc-server: the done-test boot pass: remeasured=${report.remeasured} failed=${report.failed}`);
  return report;
}

/** One pass: every `in-progress` and `done-unverified` request judged with ask `lane` and moved by its verdict, then the
 *  re-measure. One summary line when anything moved or failed. */
export function runDoneTestPass(port: DoneTestLanePort, now: number, log: (line: string) => void): DoneTestPassReport {
  const report: DoneTestPassReport = { closed: 0, stale: 0, waiting: 0, refused: 0, unreadable: 0, failed: 0, remeasured: 0 };
  let open;
  try { open = openRequests(port.db); } catch (err) {
    log(`ccrc-server: the done-test lane could not read the open requests: ${thrownClass(err)}`);
    report.failed += 1;
    return report;
  }
  for (const r of open) {
    if (r.state !== 'in-progress' && r.state !== 'done-unverified') continue;
    // No done test at all (a parent `start-parent` moved, or a route that set none) is not an unreadable test: the request has
    // nothing for the lane to measure, so it is skipped and not counted (review 4306 A1).
    if (r.doneTest === null) continue;
    try {
      const { test, answers } = readDoneTest(port.reads, r);
      if (!test.ok) { report.unreadable += 1; continue; }   // counted in the pass's summary line, not one line a minute each
      const move = laneMoveOf(r.state, doneTestVerdict(test, answers.map((a) => a.answer), 'lane'));
      if (move === null) continue;
      tx(port.db, () => {
        const planned = planRequestMoveInTx(port.db, { id: r.id, move, actor: 'server', actorId: DONE_TEST_LANE_ACTOR_ID, at: now,
          expectRevision: r.revision, reason: null, promiseAt: null, set: {} });
        if (!planned.ok) {
          if (planned.why === 'stale-revision') report.stale += 1;
          else if (planned.why === 'has-open-children') report.waiting += 1;
          else { report.refused += 1; log(`ccrc-server: the done-test lane: request ${r.id} ${move} refused: ${planned.why}`); }
          return;
        }
        applyRequestMoveInTx(port.db, planned.plan, null);
        report.closed += 1;
      });
    } catch (err) {
      report.failed += 1;
      log(`ccrc-server: the done-test lane: request ${r.id} failed: ${thrownClass(err)}`);
    }
  }
  remeasure(port, now, report, log);
  if (report.closed + report.refused + report.unreadable + report.failed + report.remeasured > 0) {
    log(`ccrc-server: the done-test lane: closed=${report.closed} stale=${report.stale} waiting=${report.waiting} refused=${report.refused} `
      + `unreadable=${report.unreadable} failed=${report.failed} remeasured=${report.remeasured}`);
  }
  return report;
}
