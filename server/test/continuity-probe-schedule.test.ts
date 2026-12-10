// The probe schedule, PR B (Overlord W1a, spec §3.3.5 C41 and §3.3.9 C52; the plan is
// `docs/superpowers/plans/2026-11-10-overlord/w1a-probes.md`, Tasks 5 and 6). The cases live in `./sim/probeDoorSets.ts`,
// where `sim/mutation-floors.test.ts` runs them against every mutant too; here they run against the real module.
import { describe, expect, it } from 'vitest';
import * as schedule from '../src/continuity/probeSchedule.js';
import {
  compactionWindowStartCases, ctxSinceCompactionCases, emptyTryKeyCases, probeFailedUnfixedOfCases, probeScheduleCases, roundSnapshotOfCases, roundsOfCases,
  spotFactsOfCases,
} from './sim/probeDoorSets.js';

describe('roundsOf: rows grouped into rounds, a round graded when every row is', () => {
  for (const [name, run] of Object.entries(roundsOfCases(schedule))) it(name, run);
});
describe('compactionWindowStart: the later of the entry and the newest snapshot round', () => {
  for (const [name, run] of Object.entries(compactionWindowStartCases(schedule))) it(name, run);
});
describe('probeFailedUnfixedOf: two failed compaction rounds in a row', () => {
  for (const [name, run] of Object.entries(probeFailedUnfixedOfCases(schedule))) it(name, run);
});
describe('probeSchedule: when a round opens and which one feeds the machine', () => {
  for (const [name, run] of Object.entries(probeScheduleCases(schedule))) it(name, run);
});
describe('spotFactsOf: only this generation\'s rows', () => {
  for (const [name, run] of Object.entries(spotFactsOfCases(schedule))) it(name, run);
});
describe('roundSnapshotOf: the snapshot a round is drawn from (review 2063 F2)', () => {
  for (const [name, run] of Object.entries(roundSnapshotOfCases(schedule))) it(name, run);
});
describe('emptyTryKey: what an empty try is remembered by (review 2063 F4)', () => {
  for (const [name, run] of Object.entries(emptyTryKeyCases(schedule))) it(name, run);
});
describe('ctxSinceCompaction: the context only from a reading newer than the compaction (review 2068 F1)', () => {
  for (const [name, run] of Object.entries(ctxSinceCompactionCases(schedule))) it(name, run);
});

// Wave 350, the start probe race and the empty start round (plain cases, outside the simulator's sets).
describe('startNoticeOf and emptyRoundFeed (wave 350)', () => {
  const round = (over: Partial<schedule.RoundSummary>): schedule.RoundSummary =>
    ({ roundId: 'r-1', kind: 'start', askedAt: 1_000, answeredAt: null, verdict: null, depthTokens: null, ...over });
  const P = schedule.START_NOTICE_AFTER_MS;

  it('a probing start round unanswered for a lane period is due, not a moment before; answered, of another kind or state, never', () => {
    expect(P).toBe(30_000);
    expect(schedule.startNoticeOf('probing', [round({})], 1_000 + P - 1)).toBeNull();
    expect(schedule.startNoticeOf('probing', [round({})], 1_000 + P)).toBe('r-1');
    expect(schedule.startNoticeOf('probing', [round({ answeredAt: 2_000, verdict: 'failed' }), round({ roundId: 'r-2', askedAt: 5_000 })], 5_000 + P)).toBe('r-2');
    expect(schedule.startNoticeOf('probing', [round({ answeredAt: 2_000, verdict: 'passed' })], 1_000 + P)).toBeNull();
    expect(schedule.startNoticeOf('probing', [round({ kind: 'spot' })], 1_000 + P)).toBeNull();
    for (const s of ['active', 'carded', 'degraded', 'draining'] as const) expect(schedule.startNoticeOf(s, [round({})], 1_000 + P), s).toBeNull();
  });

  it('wave 356: a degraded generation\'s start round of its stay is announced too; one asked before the stay never is', () => {
    expect(schedule.startNoticeOf('degraded', [round({ askedAt: 5_000 })], 5_000 + P, 5_000)).toBe('r-1');
    expect(schedule.startNoticeOf('degraded', [round({ askedAt: 5_000 })], 5_000 + P - 1, 5_000)).toBeNull();
    expect(schedule.startNoticeOf('degraded', [round({ askedAt: 4_999 })], 5_000 + P, 5_000)).toBeNull();
    expect(schedule.startNoticeOf('degraded', [round({ askedAt: 5_000, answeredAt: 6_000, verdict: 'failed' })], 5_000 + P, 5_000)).toBeNull();
    // The stay does not narrow `probing`'s notice.
    expect(schedule.startNoticeOf('probing', [round({ askedAt: 1_000 })], 1_000 + P, 5_000)).toBe('r-1');
  });

  it('wave 356: a passed start round is `probes` passed, and in degraded with its proof, the late proof', () => {
    const proof = { readAt: 10, passedAt: 20 };
    expect(schedule.startPassedEvent('probing', proof)).toEqual({ kind: 'probes', passed: true });
    expect(schedule.startPassedEvent('probing', undefined)).toEqual({ kind: 'probes', passed: true });
    expect(schedule.startPassedEvent('degraded', proof)).toEqual({ kind: 'late-proof', readAt: 10, passedAt: 20 });
    expect(schedule.startPassedEvent('degraded', undefined)).toEqual({ kind: 'probes', passed: true });
  });

  it('an empty start round over a measured snapshot feeds passed; unmeasured, or any other kind, feeds nothing', () => {
    expect(schedule.emptyRoundFeed('start', false)).toEqual({ kind: 'pass' });
    expect(schedule.emptyRoundFeed('start', true)).toEqual({ kind: 'wait-unmeasured' });
    for (const k of ['compaction', 'spot'] as const) for (const u of [false, true]) expect(schedule.emptyRoundFeed(k, u), `${k} ${u}`).toEqual({ kind: 'not-asked' });
  });
});
