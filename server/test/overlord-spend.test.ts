// What runs cost and what the Overlord's own session costs (Overlord W2 home requests A, plan `w2-home-requests.md` Task 2, HQ8,
// HQ9): the one summation, `spendOfRuns`; `overlordSpendOf`; and the readiness answer's `spend`, read through its one reader
// (`shared/overlordSpend.ts#readinessSpendOf`). The deciders' cases are `./spendCases.ts`, shared with the mutation floors.
import { describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import * as spend from '../src/coord/spend.js';
import { registerOverlordRoutes, type OverlordRouteDeps } from '../src/coord/overlordRoutes.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { OVERLORD_SPEND_UNMEASURED, readinessSpendOf } from '../../shared/overlordSpend.js';
import type { ReadinessWire } from '../../shared/overlord-readiness.js';
import type { DesignationRead } from '../../shared/overlord-designation.js';
import type { LiveSpendReading } from '../../shared/portfolio.js';
import { OVERLORD_SPEND_CASES, SPEND_OF_RUNS_CASES } from './spendCases.js';

describe('spendOfRuns: one summation for programmes and requests (HQ8)', () => {
  for (const c of SPEND_OF_RUNS_CASES) it(c.name, () => c.run(spend));
});

describe("overlordSpendOf: the Overlord's own spend (HQ9)", () => {
  for (const c of OVERLORD_SPEND_CASES) it(c.name, () => c.run(spend));
});

describe('GET /api/overlord/readiness carries the Overlord spend beside the word (additive)', () => {
  const identity = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) });
  const WIRE: ReadinessWire = { word: 'ready', since: 5, why: null, until: null, questionsGo: 'operator', restartable: false, strandCause: null };
  const BOUND = { kind: 'designated', sessionId: 'lane-a-overlord', term: 1, row: {} } as unknown as DesignationRead;
  const FRESH: LiveSpendReading = { kind: 'reading', cost: 2.5, class: 'opus', readAt: 100, sidecarUuid: 'c-1', conversationUuid: 'c-1',
    turn: { kind: 'read', turnAt: 50, background: 0 } };
  const door = (o: { designation: DesignationRead; liveSpend?: (sid: string) => LiveSpendReading; reads: { n: number } }) => {
    const app = Fastify();
    registerOverlordRoutes(app, {
      identity, coord: { designationRead: () => o.designation }, facts: {},
      readiness: () => { o.reads.n += 1; return { ok: true, wire: WIRE }; },
      ...(o.liveSpend === undefined ? {} : { liveSpend: o.liveSpend }),
    } as unknown as OverlordRouteDeps);
    return app;
  };
  const get = async (app: ReturnType<typeof Fastify>) => (await app.inject({ method: 'GET', url: '/api/overlord/readiness' })).json() as Record<string, unknown>;

  it('a bound session with a fresh reading: every readiness field unchanged, spend measured, the lane read once', async () => {
    const reads = { n: 0 }, asked: string[] = [];
    const body = await get(door({ designation: BOUND, liveSpend: (sid) => { asked.push(sid); return FRESH; }, reads }));
    expect(body).toEqual({ ...WIRE, spend: { kind: 'measured', cost: 2.5, byClass: { opus: 2.5 }, at: 100, scope: 'generation' } });
    expect(reads.n).toBe(1);
    expect(asked).toEqual(['lane-a-overlord']);
    expect(readinessSpendOf(body)).toEqual(body.spend);
  });

  it('nobody bound: spend unbound, and no session reading is asked', async () => {
    const asked: string[] = [];
    const body = await get(door({ designation: { kind: 'not-designated', row: null }, liveSpend: (sid) => { asked.push(sid); return FRESH; }, reads: { n: 0 } }));
    expect(body.spend).toEqual({ kind: 'unmeasured', why: 'unbound' });
    expect(asked).toEqual([]);
  });

  it('no usage read wired (an older composition, a script): the answer is the readiness wire alone, and the reader says absent', async () => {
    const body = await get(door({ designation: BOUND, reads: { n: 0 } }));
    expect(body).toEqual({ ...WIRE });
    expect(readinessSpendOf(body)).toBe('absent');
  });
});

describe('readinessSpendOf: the one reader of the readiness answer spend', () => {
  it('an older server omits the field: absent, never zero', () => {
    expect(readinessSpendOf({})).toBe('absent');
    expect(readinessSpendOf({ spend: undefined })).toBe('absent');
  });

  it('reads a measured figure and every unmeasured word back', () => {
    const m = { kind: 'measured', cost: 4.5, byClass: { opus: 4.5 }, at: 10, scope: 'generation' } as const;
    expect(readinessSpendOf({ spend: m })).toEqual(m);
    for (const why of OVERLORD_SPEND_UNMEASURED) expect(readinessSpendOf({ spend: { kind: 'unmeasured', why } })).toEqual({ kind: 'unmeasured', why });
  });

  it('a shape this build cannot read is unreadable, never zero and never absent', () => {
    for (const spendValue of [
      null, 3, 'x', { kind: 'measured' }, { kind: 'measured', cost: '4', byClass: {}, at: 1, scope: 'generation' },
      { kind: 'measured', cost: 4, byClass: { opus: 'x' }, at: 1, scope: 'generation' },
      { kind: 'measured', cost: 4, byClass: {}, at: 1, scope: 'all-time' }, { kind: 'unmeasured', why: 'later-word' }, { kind: 'other' },
      { kind: 'measured', cost: Number.NaN, byClass: {}, at: 1, scope: 'generation' }, { kind: 'measured', cost: 4, byClass: [], at: 1, scope: 'generation' },
    ]) expect(readinessSpendOf({ spend: spendValue }), JSON.stringify(spendValue)).toBe('unreadable');
  });
});
