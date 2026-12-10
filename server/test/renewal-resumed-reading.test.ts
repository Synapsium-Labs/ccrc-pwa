// Overlord wave 357, fix A: a first generation started by a resume reads its gauge. The start report's `resumed` is its own
// reading, measured whenever the generation's start report was read (every minted row carries it), and apart from the model
// class: a first generation has no predecessor's model, so before this fix the one folded reading was unmeasured, the whole
// gauge went unmeasured and `resumed-long` could not fire. The model class blinds `resumed-other-class` alone.
// A real coord.db; nothing here reaches the fleet.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { genExpectOf, type GenRow, type MintInput } from '../src/continuity/continuityStore.js';
import { renewalInputsOf, type GenReadings } from '../src/continuity/generationsLane.js';
import { renewalDue, renewalHeadroom } from '../src/continuity/renewalDue.js';
import { RESUMED_LONG_FRACTION } from '../../shared/continuity.js';
import type { UsageRead } from '../src/usage.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const NOW = 1_800_000_000_000;
const ID = 'lane-a-project-a';
const WINDOW = 400_000;
/** The coordinator's hard cap at a 400k window: half of it. */
const CAP = WINDOW / 2;

let reports = 0;
function startOf(s: CoordStore, source: string): number {
  reports += 1;
  const r = s.insertStart({ sessionId: ID, reportId: `r-res-${reports}`, uuid: '11111111-2222-4333-8444-555555555555', source,
    model: 'claude-opus-5-5', rowIncarnation: null, reportedAt: NOW, receivedAt: NOW });
  if (!r.ok) throw new Error('start not recorded');
  return r.id;
}
const mintIn = (startId: number, over: Partial<MintInput>): MintInput => ({
  identity: ID, sessionId: ID, role: 'coordinator', term: 1, rowIncarnation: null, startId, startReportedAt: NOW,
  resumed: false, model: 'claude-opus-5-5', lane: 'lane-a', host: null, outcome: 'woken', mono: 1_000, proc: 'p1', now: NOW, ...over,
});
const liveRow = (s: CoordStore): GenRow => {
  const r = s.liveGenerations();
  if (!r.ok || r.rows.length !== 1) throw new Error('one live generation expected');
  return r.rows[0]!;
};

/** Mint generations in order on one identity, each from a start of `sources[i]`; the last is returned live. */
function minted(sources: readonly ('startup' | 'resume')[], over: Partial<MintInput> = {}): GenRow {
  const s = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-resumed-'), '.ccrc', 'coord.db')));
  let prev: GenRow | null = null;
  for (const source of sources) {
    const w = s.mintGeneration(mintIn(startOf(s, source), { resumed: source === 'resume', ...over }), prev === null ? null : genExpectOf(prev), false);
    if (!w.ok) throw new Error(`mint ${w.kind}`);
    prev = liveRow(s);
  }
  return prev!;
}

const usage = (ctxTokens: number): UsageRead => ({ kind: 'reading', uuid: null, usage: {
  ts: 1, model: 'claude-opus-5-5', class: null, effort: null, ctxPct: null, ctxTokens, ctxWindow: WINDOW, cost: null, cacheExpiresAt: null, stale: false,
} });
const readings = (ctxTokens: number): GenReadings => ({
  usage: usage(ctxTokens), compactions: { kind: 'absent' }, turn: { ok: false, reason: 'absent' } as never,
  behind: { kind: 'measured', value: false },
});
const inputs = (g: GenRow, ctxTokens: number) =>
  renewalInputsOf(g, readings(ctxTokens), { kind: 'unmeasured', why: 'no wave' }, NOW, { kind: 'measured', value: false });

describe('wave 357, fix A: resumed is its own reading, apart from the model class', { timeout: 60_000 }, () => {
  it('a first generation from a resume start: no predecessor model, yet resumed is measured and the gauge reads resumed-long', () => {
    const g = minted(['resume']);
    expect(g).toMatchObject({ n: 1, resumed: true, prevModel: null });
    const i = inputs(g, 98_000);
    expect(i.startResumed).toEqual({ kind: 'measured', value: true });
    expect(renewalHeadroom(i)).toEqual({ kind: 'measured', fraction: 98_000 / (CAP * RESUMED_LONG_FRACTION), row: 'resumed-long' });
  });

  it('resumed-long on that generation fires just past its threshold, and not at or below it', () => {
    const g = minted(['resume']);
    const at = CAP * RESUMED_LONG_FRACTION;
    expect(renewalDue(inputs(g, at - 1)).due).toBe(false);
    expect(renewalDue(inputs(g, at)).due).toBe(false);
    expect(renewalDue(inputs(g, at + 1))).toMatchObject({ due: true, cls: 'hard', why: 'resumed-long' });
  });

  it('the model class stays apart: unmeasured with no predecessor model, so only resumed-other-class is blind', () => {
    const g = minted(['resume']);
    const i = inputs(g, 1_000);
    expect(i.startOtherClass).toEqual({ kind: 'unmeasured', why: 'previous model unknown' });
    const d = renewalDue(i);
    expect(d.blind).not.toContain('resumed-long');
    // A later resume with both models known measures the class; a start that did not resume measures it false.
    expect(inputs(minted(['startup', 'resume']), 1_000).startOtherClass).toEqual({ kind: 'measured', value: false });
    expect(inputs(minted(['startup', 'resume'], { model: null }), 1_000).startOtherClass).toEqual({ kind: 'unmeasured', why: 'model unknown' });
    expect(inputs(minted(['startup']), 1_000)).toMatchObject({
      startResumed: { kind: 'measured', value: false }, startOtherClass: { kind: 'measured', value: false },
    });
  });
});
