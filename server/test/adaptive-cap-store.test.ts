// The adaptive cap's row and its reads (collaboration design 2026-12-01 section 5.3; plan
// `2026-12-04-overlord-collab-adaptive-cap.md` Task 5): `adaptive_cap_state` has one writer, `CoordStore.setAdaptiveCap`,
// and its reader tells three conditions apart (absent, a row, unreadable), never a throw and never one `null`.
// `admissionDemand` is the lane's demand read, wider than `admissionWaiters` (a woken run still waits, plan Q8).
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import type { AdaptiveState } from '../src/coord/adaptiveCap.js';
import { mkTmp } from './tmpHelpers.js';
import { ALL, rel } from './single-definition/helpers.js';
import { sqlWrites } from './single-definition/sqlStatements.js';

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-adaptive-cap-store-'), '.ccrc', 'coord.db')));

const ROW: AdaptiveState = {
  effective: 4, ceiling: 8, movedAt: 1_000, move: 'lower', signals: ['memory', 'oom-end'], lastLowerAt: 1_000, lastRaiseAt: null,
};

describe('adaptive_cap_state: the one row, its reader and its one writer', () => {
  it('a fresh database has no row: absent, the cap at the ceiling', () => {
    expect(store().adaptiveCapRead()).toEqual({ kind: 'absent' });
  });

  it('a written row reads back whole, and a second write replaces it (one row, id 1)', () => {
    const s = store();
    s.setAdaptiveCap(ROW);
    expect(s.adaptiveCapRead()).toEqual({ kind: 'row', row: ROW });
    const raised: AdaptiveState = { ...ROW, effective: 5, movedAt: 9_000, move: 'raise', signals: [], lastRaiseAt: 9_000 };
    s.setAdaptiveCap(raised);
    expect(s.adaptiveCapRead()).toEqual({ kind: 'row', row: raised });
    expect(s.db.prepare('SELECT count(*) AS n FROM adaptive_cap_state').get()).toEqual({ n: 1 });
  });

  it('a value its writer never writes reads unreadable, never a row: an unknown move word, an unknown signal, a negative time, a time that is not a number', () => {
    for (const bad of [
      "UPDATE adaptive_cap_state SET move = 'sideways'",
      "UPDATE adaptive_cap_state SET signals = 'memory,load-average'",
      "UPDATE adaptive_cap_state SET lastLowerAt = -5",
      "UPDATE adaptive_cap_state SET movedAt = 'soon'",
    ]) {
      const s = store();
      s.setAdaptiveCap(ROW);
      s.db.exec(bad);
      expect({ bad, kind: s.adaptiveCapRead().kind }).toEqual({ bad, kind: 'unreadable' });
    }
  });

  it('a read the driver cannot make is unreadable with its detail, never a throw', () => {
    const s = store();
    s.db.exec('DROP TABLE adaptive_cap_state');
    const r = s.adaptiveCapRead();
    expect(r.kind).toBe('unreadable');
    expect(r.kind === 'unreadable' ? r.detail : '').toMatch(/adaptive_cap_state/);
  });

  it('the table refuses an effective cap or a ceiling below 1, whoever writes it', () => {
    const s = store();
    expect(() => s.setAdaptiveCap({ ...ROW, effective: 0 })).toThrow();
    expect(() => s.setAdaptiveCap({ ...ROW, ceiling: 0 })).toThrow();
  });

  it('the migration seeds the cap-adaptive Shadow lanes row shadow, and nothing else in the table', () => {
    const s = store();
    expect(s.laneArmSetting('cap-adaptive')).toMatchObject({ kind: 'row', choice: 'shadow', updatedAt: 0 });
    const entry = MIGRATIONS.find((m) => m.includes('CREATE TABLE adaptive_cap_state'))!;
    expect(entry).toMatch(/INSERT OR IGNORE INTO lane_arm_settings \(lane, choice, updatedAt\) VALUES \('cap-adaptive', 'shadow', 0\);/);
    expect(entry).not.toMatch(/INSERT[^;]*adaptive_cap_state/);
  });

  it('ONE WRITER: every SQL write of adaptive_cap_state is CoordStore.setAdaptiveCap', () => {
    const writers = [...new Set(sqlWrites(ALL.filter((f) => !rel(f).startsWith('pwa/')), ['adaptive_cap_state']).map((w) => w.writer))];
    expect(writers).toEqual(['server/src/coord/store.ts#CoordStore.setAdaptiveCap']);
  });
});

describe('admissionDemand: any run still waiting on the cap, woken or not (plan Q8)', () => {
  it('no stamped run is no demand; a stamped planned run is demand, and stays demand once woken; a cleared one is not', () => {
    const s = store();
    expect(s.admissionDemand()).toBe(false);
    const o = s.openRun({ program: 'prog-a', title: 'prog-a', project: 'project-a', wave: 1, waveOf: 1, claimedBy: 'coord-a' });
    if (!('id' in o)) throw new Error('fixture openRun refused');
    expect(s.admissionDemand()).toBe(false);
    s.stampAdmissionWait(o.id, 1_000);
    expect(s.admissionDemand()).toBe(true);
    expect(s.markAdmissionWoken(o.id, 2_000)).toBe(true);
    expect(s.admissionWaiters()).toEqual([]);
    expect(s.admissionDemand()).toBe(true);
    s.clearAdmissionWait(o.id);
    expect(s.admissionDemand()).toBe(false);
  });
});
