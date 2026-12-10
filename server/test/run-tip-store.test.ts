// `run_tip_seen` and its store (collaboration 6.1 A, the produced clock; plan
// `docs/superpowers/plans/2026-12-05-overlord-collab-produced-clock.md`, Task 5): one row per run holding the last branch
// tip a sweep measured and when it first saw that tip. One door, `noteRunTip`; the test reads the row itself.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openCoordDb } from '../src/coord/db.js';
import { noteRunTip } from '../src/coord/runTipStore.js';
import { mkTmp } from './tmpHelpers.js';

const fresh = (): string => path.join(mkTmp('ccrc-run-tip-'), '.ccrc', 'coord.db');
const runTipSeen = (db: DatabaseSync, runId: number): { tip: string; seenAt: number } | null => {
  const row = db.prepare('SELECT tip, seenAt FROM run_tip_seen WHERE runId = ?').get(runId) as { tip: string; seenAt: number } | undefined;
  return row === undefined ? null : { tip: row.tip, seenAt: row.seenAt };
};

describe('run_tip_seen', () => {
  it('the first sighting inserts (tip, now) and a run never seen reads null', () => {
    const db = openCoordDb(fresh());
    expect(runTipSeen(db, 7)).toBeNull();
    expect(noteRunTip(db, 7, 'aaa', 1000)).toEqual({ changed: true, seenAt: 1000 });
    expect(runTipSeen(db, 7)).toEqual({ tip: 'aaa', seenAt: 1000 });
    expect(runTipSeen(db, 8)).toBeNull();
    db.close();
  });

  it('the same tip writes nothing and answers the stored seenAt', () => {
    const db = openCoordDb(fresh());
    noteRunTip(db, 7, 'aaa', 1000);
    expect(noteRunTip(db, 7, 'aaa', 5000)).toEqual({ changed: false, seenAt: 1000 });
    expect(runTipSeen(db, 7)).toEqual({ tip: 'aaa', seenAt: 1000 });
    db.close();
  });

  it('a different tip updates both the tip and the time', () => {
    const db = openCoordDb(fresh());
    noteRunTip(db, 7, 'aaa', 1000);
    expect(noteRunTip(db, 7, 'bbb', 6000)).toEqual({ changed: true, seenAt: 6000 });
    expect(runTipSeen(db, 7)).toEqual({ tip: 'bbb', seenAt: 6000 });
    db.close();
  });

  it('survives a restart: a second open of the same file reads the row', () => {
    const file = fresh();
    const first = openCoordDb(file);
    noteRunTip(first, 7, 'aaa', 1000);
    first.close();
    const second = openCoordDb(file);
    expect(runTipSeen(second, 7)).toEqual({ tip: 'aaa', seenAt: 1000 });
    expect(noteRunTip(second, 7, 'aaa', 9000)).toEqual({ changed: false, seenAt: 1000 });
    second.close();
  });
});
