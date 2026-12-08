// Programme limits (2026-12-07 spec): the pure deciders for review rounds, follow-up placement, parallel epics, and
// the limits record and mode parsers.
import { describe, it, expect } from 'vitest';
import { DEFAULT_LIMITS, limitsModeOf, type ProgrammeLimits } from '../../shared/programme-limits.js';
import {
  epicParallelVerdict, followUpVerdict, limitsOf, modeActs, parseLimits, reviewExtendVerdict, reviewOpenVerdict,
} from '../src/coord/programmeLimits.js';

const L: ProgrammeLimits = { ...DEFAULT_LIMITS };

describe('defaults', () => {
  it('are the spec values', () => {
    expect(DEFAULT_LIMITS).toEqual({ reviewSoft: 3, reviewHard: 5, parallelEpics: 3, idleWarnDays: 5, idleCloseDays: 7 });
  });
  it('limitsOf fills missing fields from the defaults', () => {
    expect(limitsOf(null)).toEqual(DEFAULT_LIMITS);
    expect(limitsOf({ parallelEpics: 2 })).toEqual({ ...DEFAULT_LIMITS, parallelEpics: 2 });
  });
});

describe('reviewOpenVerdict (soft 3, hard 5)', () => {
  it.each([0, 1, 2])('rounds %i opens', (rounds) => {
    expect(reviewOpenVerdict({ rounds, extensions: 0, limits: L })).toEqual({ ok: true });
  });
  it.each([3, 4])('rounds %i with no extension needs one', (rounds) => {
    expect(reviewOpenVerdict({ rounds, extensions: 0, limits: L })).toEqual({ ok: false, refused: 'review-extension-needed' });
  });
  it('rounds 3 with one extension opens', () => {
    expect(reviewOpenVerdict({ rounds: 3, extensions: 1, limits: L })).toEqual({ ok: true });
  });
  it('rounds 4 needs two extensions', () => {
    expect(reviewOpenVerdict({ rounds: 4, extensions: 1, limits: L })).toEqual({ ok: false, refused: 'review-extension-needed' });
    expect(reviewOpenVerdict({ rounds: 4, extensions: 2, limits: L })).toEqual({ ok: true });
  });
  it('rounds 5 is the ceiling whatever the extensions', () => {
    expect(reviewOpenVerdict({ rounds: 5, extensions: 9, limits: L })).toEqual({ ok: false, refused: 'review-ceiling' });
  });
});

describe('reviewExtendVerdict (soft 3, hard 5)', () => {
  it('hard lowered below a covered round: the ceiling, not cap-not-reached (final review M1)', () => {
    expect(reviewExtendVerdict({ rounds: 4, extensions: 2, limits: { ...L, reviewHard: 4 } })).toEqual({ ok: false, refused: 'review-ceiling' });
  });
  it('rounds 2: the cap is not reached', () => {
    expect(reviewExtendVerdict({ rounds: 2, extensions: 0, limits: L })).toEqual({ ok: false, refused: 'cap-not-reached' });
  });
  it('rounds 3, ext 0: extends to 1', () => {
    expect(reviewExtendVerdict({ rounds: 3, extensions: 0, limits: L })).toEqual({ ok: true, extensionsAfter: 1 });
  });
  it('rounds 3, ext 1: the next round is already covered', () => {
    expect(reviewExtendVerdict({ rounds: 3, extensions: 1, limits: L })).toEqual({ ok: false, refused: 'cap-not-reached' });
  });
  it('rounds 4, ext 1: extends to 2', () => {
    expect(reviewExtendVerdict({ rounds: 4, extensions: 1, limits: L })).toEqual({ ok: true, extensionsAfter: 2 });
  });
  it('rounds 5: the ceiling', () => {
    expect(reviewExtendVerdict({ rounds: 5, extensions: 2, limits: L })).toEqual({ ok: false, refused: 'review-ceiling' });
  });
});

describe('followUpVerdict', () => {
  const run = (o: Partial<{ program: string; kind: 'work' | 'review'; epicId: number | null }> = {}) =>
    ({ program: 'p', kind: 'work' as const, epicId: 11, ...o });
  it.each([
    ['absent', 'absent' as const],
    ['not found', null],
    ['a review run', run({ kind: 'review' })],
    ["another programme's run", run({ program: 'q' })],
  ])('%s is needs-run', (_n, fromRun) => {
    const v = followUpVerdict({ slug: 'p', fromRun, namedEpic: null });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.refused).toBe('follow-up-needs-run');
  });
  it('a review run says so in the detail', () => {
    const v = followUpVerdict({ slug: 'p', fromRun: run({ kind: 'review' }), namedEpic: null });
    expect(!v.ok && v.detail).toMatch(/review run/);
  });
  it('the default placement takes the run epic', () => {
    expect(followUpVerdict({ slug: 'p', fromRun: run(), namedEpic: null })).toEqual({ ok: true, epicId: 11 });
  });
  it('a run with no epic and no epic named is needs-run', () => {
    expect(followUpVerdict({ slug: 'p', fromRun: run({ epicId: null }), namedEpic: null }))
      .toEqual({ ok: false, refused: 'follow-up-needs-run', detail: 'the run has no epic; name one' });
  });
  it('a named epic of the same programme is ok', () => {
    expect(followUpVerdict({ slug: 'p', fromRun: run(), namedEpic: { id: 12, program: 'p', state: 'active' } }))
      .toEqual({ ok: true, epicId: 12 });
  });
  it('a named done epic is ok', () => {
    expect(followUpVerdict({ slug: 'p', fromRun: run(), namedEpic: { id: 13, program: 'p', state: 'done' } }))
      .toEqual({ ok: true, epicId: 13 });
  });
  it.each([
    ['Upkeep', { id: 20, program: null, state: 'active' as const }],
    ['foreign', { id: 21, program: 'q', state: 'active' as const }],
    ['dropped', { id: 22, program: 'p', state: 'dropped' as const }],
  ])('a named %s epic is follow-up-epic', (_n, namedEpic) => {
    const v = followUpVerdict({ slug: 'p', fromRun: run(), namedEpic });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.refused).toBe('follow-up-epic');
  });
});

describe('epicParallelVerdict', () => {
  it('limit 3 with 2 in flight is ok', () => {
    expect(epicParallelVerdict({ epicId: 9, inFlight: [1, 2], limit: 3 })).toEqual({ ok: true });
  });
  it('limit 3 with 3 in flight refuses a new epic and echoes them', () => {
    expect(epicParallelVerdict({ epicId: 9, inFlight: [1, 2, 3], limit: 3 }))
      .toEqual({ ok: false, refused: 'epic-parallel-limit', inFlight: [1, 2, 3] });
  });
  it('an epic already in flight is ok at the limit', () => {
    expect(epicParallelVerdict({ epicId: 2, inFlight: [1, 2, 3], limit: 3 })).toEqual({ ok: true });
  });
  it('limit 1 with none in flight is ok', () => {
    expect(epicParallelVerdict({ epicId: 9, inFlight: [], limit: 1 })).toEqual({ ok: true });
  });
});

describe('parseLimits', () => {
  it('the defaults pass', () => {
    expect(parseLimits({ ...DEFAULT_LIMITS })).toEqual({ ok: true, limits: DEFAULT_LIMITS });
  });
  it.each([
    ['reviewSoft 0', { ...DEFAULT_LIMITS, reviewSoft: 0 }, 'reviewSoft'],
    ['reviewSoft above reviewHard', { ...DEFAULT_LIMITS, reviewSoft: 6, reviewHard: 5 }, 'reviewSoft'],
    ['reviewHard 11', { ...DEFAULT_LIMITS, reviewHard: 11 }, 'reviewHard'],
    ['idleWarnDays equal to idleCloseDays', { ...DEFAULT_LIMITS, idleWarnDays: 7 }, 'idleWarnDays'],
    ['idleCloseDays 31', { ...DEFAULT_LIMITS, idleCloseDays: 31 }, 'idleCloseDays'],
    ['an extra key', { ...DEFAULT_LIMITS, extra: 1 }, 'extra'],
    ['a missing key', { reviewSoft: 3, reviewHard: 5, parallelEpics: 3, idleWarnDays: 5 }, 'idleCloseDays'],
    ['2.5', { ...DEFAULT_LIMITS, parallelEpics: 2.5 }, 'parallelEpics'],
    ['"3"', { ...DEFAULT_LIMITS, parallelEpics: '3' }, 'parallelEpics'],
    ['parallelEpics 0', { ...DEFAULT_LIMITS, parallelEpics: 0 }, 'parallelEpics'],
  ])('%s fails naming the field', (_n, body, field) => {
    const v = parseLimits(body);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.detail).toContain(field);
  });
  it('a non-object fails', () => {
    expect(parseLimits(null).ok).toBe(false);
    expect(parseLimits([1]).ok).toBe(false);
  });
});

describe('the mode', () => {
  it('limitsModeOf reads unknowns as shadow', () => {
    expect(limitsModeOf('on')).toBe('on');
    expect(limitsModeOf('off')).toBe('off');
    expect(limitsModeOf('bogus')).toBe('shadow');
    expect(limitsModeOf(undefined)).toBe('shadow');
  });
  it('modeActs', () => {
    expect(modeActs('off')).toEqual({ refuse: false, record: false });
    expect(modeActs('shadow')).toEqual({ refuse: false, record: true });
    expect(modeActs('on')).toEqual({ refuse: true, record: true });
  });
});
