// The readiness wire carries the start lane's cause, and C23's dead push waits while the lane recovers (Overlord spec §3.2.1, §6.4,
// C23, C86; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md` Task 10; D-9345, slug
// autostart-readiness-cause-at-serve). The deciders only (`overlordReadiness.ts`): `readinessStartOf` reads the lane's row,
// `servedReadiness` carries it on every one of the fourteen words and holds Restart, `readinessNotices` holds the dead push. The
// lane's own reads of the row, at serve time and on each pass, are in `overlord-readiness-lane.test.ts`.
import { describe, it, expect } from 'vitest';
import {
  readinessNotices, readinessStartOf, servedReadiness, startHoldsRestart, type ReadinessAnswer, type ReadinessNowRow,
} from '../src/coord/overlordReadiness.js';
import { READINESS_WORDS, type ReadinessStart, type ReadinessWord } from '../../shared/overlord-readiness.js';
import type { AutoStartRowSeen } from '../src/coord/overlordConsent.js';
import { laneRowOf } from './overlordStartPassRig.js';

const stored = (word: ReadinessWord, over: Partial<ReadinessNowRow> = {}): ReadinessNowRow => ({
  id: 5, sessionId: 'project-a-overlord', word, why: null, until: null, strandCause: null, restartable: word === 'dead', at: 2_000,
  readySince: null, readySessionId: null, leftReadyAt: null, episodeFirstId: null, pushedAt: null, ...over,
});
const FRESH = { lastPassMono: 1, nowMono: 2, nowWall: 3 };
/** The lane's clock and the consent's Try again, as `readinessStartOf` now takes them. */
const AT = { now: 10_000, tryAgainAt: null };

/** Each cause the lane can record, the row that records it, and the `start` the wire must carry for it. */
const CAUSES: readonly { name: string; row: AutoStartRowSeen; start: ReadinessStart | null }[] = [
  { name: 'no row yet', row: { kind: 'absent' }, start: null },
  { name: 'a row with no pass recorded', row: laneRowOf(), start: null },
  { name: 'consent-off', row: laneRowOf({ cause: 'consent-off', lastOutcome: 'consent-off' }), start: { cause: 'consent-off', gate: null, until: null, stop: null } },
  { name: 'unconfirmed', row: laneRowOf({ cause: 'unconfirmed', lastOutcome: 'unconfirmed' }), start: { cause: 'unconfirmed', gate: null, until: null, stop: null } },
  { name: 'waiting, with its gate', row: laneRowOf({ cause: 'waiting', lastOutcome: 'waiting', gate: 'auth-off' }), start: { cause: 'waiting', gate: 'auth-off', until: null, stop: null } },
  { name: 'recovering', row: laneRowOf({ cause: 'recovering', lastOutcome: 'restart' }), start: { cause: 'recovering', gate: null, until: null, stop: null, recoveries: 0 } },
  { name: 'backing-off, with until', row: laneRowOf({ cause: 'backing-off', lastOutcome: 'backing-off', nextTryAt: 9_000, backoffCount: 1 }), start: { cause: 'backing-off', gate: null, until: 9_000, stop: null } },
  { name: 'failed, with its stop', row: laneRowOf({ cause: 'failed', lastOutcome: 'failed', stopped: 'ceiling' }), start: { cause: 'failed', gate: null, until: null, stop: 'ceiling' } },
  { name: 'a row that cannot be read', row: { kind: 'unreadable', detail: 'backoffCount reads -1' }, start: { cause: 'unmeasured', detail: 'backoffCount reads -1' } },
];

describe('readinessStartOf: the lane\'s cause from its row', () => {
  for (const c of CAUSES) {
    it(`${c.name}`, () => { expect(readinessStartOf(c.row, AT)).toEqual(c.start); });
  }

  it('an unreadable row is unmeasured, never a wait; the gate, the wait and the stop ride only their own cause', () => {
    expect(readinessStartOf({ kind: 'unreadable', detail: 'x' }, AT)).not.toMatchObject({ cause: 'waiting' });
    expect(readinessStartOf(laneRowOf({ cause: 'recovering', gate: 'auth-off', nextTryAt: 5, stopped: 'third' }), AT))
      .toEqual({ cause: 'recovering', gate: null, until: null, stop: null, recoveries: 0 });
  });
});

// Review 5078 F2, D-9430: `recovering` alone carries the lane's own count of restarts and rebinds (`autoStartCounts`).
describe('readinessStartOf: the recoveries count', () => {
  const NOW = 1_000_000_000;
  const DAY = 24 * 60 * 60 * 1000;
  const rec = (recoveries: number[], over: Partial<Parameters<typeof laneRowOf>[0]> = {}) =>
    laneRowOf({ cause: 'recovering', lastOutcome: 'restart', recoveries, ...over });
  const countOf = (row: AutoStartRowSeen, tryAgainAt: number | null = null) =>
    (readinessStartOf(row, { now: NOW, tryAgainAt }) as { recoveries?: number }).recoveries;

  it('counts the lane\'s own list at now: exactly 24 hours old counts, 24 hours and 1 ms does not', () => {
    expect(countOf(rec([NOW - DAY]))).toBe(1);
    expect(countOf(rec([NOW - DAY - 1]))).toBe(0);
    expect(countOf(rec([NOW - DAY - 1, NOW - 5, NOW - 1_000]))).toBe(2);
  });
  it('after a consumed Try again only the later entries count', () => {
    expect(countOf(rec([NOW - 300, NOW - 200, NOW - 100], { tryAgainConsumedAt: NOW - 200 }))).toBe(1);
  });
  it('while a Try again waits the count is 0', () => {
    expect(countOf(rec([NOW - 300, NOW - 100]), NOW - 50)).toBe(0);
  });
  it('every other cause carries no recoveries key', () => {
    for (const c of CAUSES.filter((x) => x.name !== 'recovering')) {
      const s = readinessStartOf(c.row, { now: NOW, tryAgainAt: null });
      expect([c.name, s !== null && 'recoveries' in s]).toEqual([c.name, false]);
    }
    const other = laneRowOf({ cause: 'waiting', gate: 'auth-off', recoveries: [NOW - 5] });
    expect('recoveries' in (readinessStartOf(other, { now: NOW, tryAgainAt: null }) ?? {})).toBe(false);
  });
});

describe('the served wire carries start on every word (all fourteen)', () => {
  expect(READINESS_WORDS).toHaveLength(14);
  for (const word of READINESS_WORDS) {
    it(`${word}: start is the lane's cause, for each cause`, () => {
      for (const c of CAUSES) {
        const w = servedReadiness(stored(word), FRESH, readinessStartOf(c.row, AT));
        expect([c.name, w.word, w.start]).toEqual([c.name, word, c.start]);
      }
    });
  }

  it('the served doubts carry it too: boot, stale, and no stored row', () => {
    const start = readinessStartOf(laneRowOf({ cause: 'waiting', gate: 'auth-off' }), AT);
    expect(servedReadiness(stored('ready'), { lastPassMono: null, nowMono: 2, nowWall: 3 }, start)).toMatchObject({ why: 'boot', start });
    expect(servedReadiness(stored('ready'), { lastPassMono: 0, nowMono: 999_999, nowWall: 3 }, start)).toMatchObject({ why: 'stale', start });
    expect(servedReadiness('none', FRESH, start)).toMatchObject({ why: 'boot', start });
  });

  it('a caller that read no lane row is served the wire as before, without the key', () => {
    expect('start' in servedReadiness(stored('ready'), FRESH)).toBe(false);
  });
});

describe('C23\'s hold: while the lane recovers, no dead push and no Restart', () => {
  const dead: ReadinessAnswer = { word: 'dead', why: 'asleep', until: null, strandCause: null, restartable: true };
  const notices = (start: ReadinessStart | null) =>
    readinessNotices({ written: { answer: dead, episodeFirst: true, rowId: 7 }, records: [], count: { kind: 'measured', value: 2 }, holds: { kind: 'not-wired' }, start });
  const held = CAUSES.filter((c) => c.start !== null && 'gate' in c.start && (c.start.cause === 'recovering' || c.start.cause === 'backing-off'));

  it('the hold is recovering, and backing-off with a body bound; nothing else', () => {
    expect(held.map((c) => c.name)).toEqual(['recovering', 'backing-off, with until']);
    for (const c of CAUSES) {
      const s = readinessStartOf(c.row, AT);
      expect([c.name, startHoldsRestart(s, true)]).toEqual([c.name, held.includes(c)]);
    }
    expect(startHoldsRestart(readinessStartOf(laneRowOf({ cause: 'backing-off', nextTryAt: 9 }), AT), false)).toBe(false);
    expect(startHoldsRestart(readinessStartOf(laneRowOf({ cause: 'recovering' }), AT), false)).toBe(true);
  });

  for (const c of CAUSES) {
    const holds = held.includes(c);
    it(`${c.name}: ${holds ? 'no dead push, restartable false' : 'the dead push with Restart, restartable true'}`, () => {
      const start = readinessStartOf(c.row, AT);
      const pushes = notices(start).filter((n) => n.kind === 'dead-push');
      expect(pushes).toEqual(holds ? [] : [{ kind: 'dead-push', rowId: 7, withRestart: true }]);
      expect(servedReadiness(stored('dead', { restartable: true }), FRESH, start).restartable).toBe(!holds);
    });
  }
});
