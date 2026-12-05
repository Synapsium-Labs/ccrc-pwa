// The start lane's counts, back-off and two ceilings (Overlord spec §3.2.1, C86; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Task 5). Each case is over a row and a clock.
import { describe, it, expect } from 'vitest';
import { autoStartCounts, autoStartNextTryOf, autoStartRecordOf, type AutoStartCountsRow, type AutoStartVerdict } from '../src/coord/overlordAutoStart.js';
import type { AutoStartRowSeen } from '../src/coord/overlordConsent.js';
import { ATTEMPT_OUTCOMES, type AttemptOutcome } from '../../shared/overlord-designation.js';
import {
  AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_WINDOW_MS,
} from '../../shared/overlord-autostart.js';

const NOW = 1_000_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;
const row = (over: Partial<AutoStartCountsRow> = {}): AutoStartCountsRow => ({
  failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: 'd1', stopped: null, wentLiveAt: null, tryAgainConsumedAt: null, ...over,
});
const at = (r: AutoStartCountsRow, over: Partial<{ now: number; digest: string; tryAgainAt: number | null; liveNow: boolean }> = {}) =>
  autoStartCounts(r, { now: NOW, digest: 'd1', tryAgainAt: null, liveNow: false, ...over });

describe('autoStartNextTryOf', () => {
  it('is plus 5 minutes after the first failed start, plus 30 after the second, and none otherwise', () => {
    expect(autoStartNextTryOf(1, NOW)).toBe(NOW + AUTOSTART_BACKOFF_FIRST_MS);
    expect(autoStartNextTryOf(2, NOW)).toBe(NOW + AUTOSTART_BACKOFF_SECOND_MS);
    expect(autoStartNextTryOf(0, NOW)).toBeNull();
    expect(autoStartNextTryOf(3, NOW)).toBeNull();
  });
});

describe('autoStartCounts', () => {
  it('an empty row counts nothing and waits for nothing', () => {
    expect(at(row())).toEqual({ stop: null, backoffUntil: null, recoveries: 0, failed: 0, tryAgain: false, cleared: false });
  });
  it('one failed start on the digest backs off till plus 5 minutes, and the back-off ends at its time', () => {
    const failedAt = NOW - MIN;
    const r = row({ failedStarts: [failedAt], backoffCount: 1, nextTryAt: autoStartNextTryOf(1, failedAt) });
    expect(at(r)).toMatchObject({ stop: null, backoffUntil: failedAt + 300_000, failed: 1 });
    expect(at(r, { now: failedAt + 300_000 }).backoffUntil).toBeNull();
  });
  it('two failed starts back off till plus 30 minutes', () => {
    const failedAt = NOW - MIN;
    const r = row({ failedStarts: [NOW - 10 * MIN, failedAt], backoffCount: 2, nextTryAt: autoStartNextTryOf(2, failedAt) });
    expect(at(r)).toMatchObject({ stop: null, backoffUntil: failedAt + 1_800_000, failed: 2 });
  });
  it('a third on the same digest stops the lane: third', () => {
    const r = row({ failedStarts: [NOW - 30 * MIN, NOW - 20 * MIN, NOW - 10 * MIN], backoffCount: 3 });
    // three in the window is also the ceiling's count, so the ceiling names it; the third is the one on its own digest below.
    expect(at(r).stop).toBe('ceiling');
    const old = row({ failedStarts: [NOW - 2 * AUTOSTART_WINDOW_MS, NOW - 30 * MIN, NOW - 10 * MIN], backoffCount: 3 });
    expect(at(old)).toMatchObject({ stop: 'third', failed: 2 });
  });
  it('three failed starts in 24 hours across three digests stop the lane: ceiling', () => {
    const r = row({ failedStarts: [NOW - 5 * 3_600_000, NOW - 3 * 3_600_000, NOW - 3_600_000], backoffCount: 1, digest: 'd0' });
    expect(at(r)).toMatchObject({ stop: 'ceiling', failed: 3 });
  });
  it('a changed digest lifts third, and never ceiling nor recoveries', () => {
    const third = row({ failedStarts: [NOW - 2 * AUTOSTART_WINDOW_MS], backoffCount: 3, stopped: 'third', nextTryAt: NOW + MIN });
    expect(at(third).stop).toBe('third');
    expect(at(third, { digest: 'd2' })).toMatchObject({ stop: null, backoffUntil: null });
    const ceiling = row({ failedStarts: [NOW - 2 * AUTOSTART_WINDOW_MS], stopped: 'ceiling' });
    expect(at(ceiling, { digest: 'd2' }).stop).toBe('ceiling');
    const recov = row({ stopped: 'recoveries' });
    expect(at(recov, { digest: 'd2' }).stop).toBe('recoveries');
  });
  it('six recoveries in the window count six', () => {
    const r = row({ recoveries: [1, 2, 3, 4, 5, 6].map((h) => NOW - h * 3_600_000) });
    expect(at(r)).toMatchObject({ recoveries: 6, stop: null });
  });
  it('the window slides: 24 hours and 1 ms ago no longer counts, exactly 24 hours ago still does', () => {
    const exact = row({ failedStarts: [NOW - AUTOSTART_WINDOW_MS], recoveries: [NOW - AUTOSTART_WINDOW_MS] });
    expect(at(exact)).toMatchObject({ failed: 1, recoveries: 1 });
    const past = row({ failedStarts: [NOW - AUTOSTART_WINDOW_MS - 1], recoveries: [NOW - AUTOSTART_WINDOW_MS - 1] });
    expect(at(past)).toMatchObject({ failed: 0, recoveries: 0 });
  });
  it('the 2-hour rule clears the back-off and the third derivation, never the 24-hour lists', () => {
    const failed = [NOW - 5 * 3_600_000, NOW - 4 * 3_600_000, NOW - 3 * 3_600_000];
    const r = row({ failedStarts: failed, backoffCount: 2, nextTryAt: NOW + MIN, wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS });
    const got = at(r, { liveNow: true });
    expect(got).toMatchObject({ cleared: true, backoffUntil: null, failed: 3, stop: 'ceiling' });
    expect(at(r, { liveNow: false })).toMatchObject({ cleared: false, backoffUntil: NOW + MIN });
    expect(at({ ...r, wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS + 1 }, { liveNow: true }).cleared).toBe(false);
    const thirdOnly = row({ failedStarts: [NOW - 2 * AUTOSTART_WINDOW_MS], backoffCount: 3, wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS });
    expect(at(thirdOnly, { liveNow: true }).stop).toBeNull();
    expect(at(thirdOnly, { liveNow: false }).stop).toBe('third');
  });
  it('an unconsumed Try again lifts everything once', () => {
    const r = row({
      failedStarts: [NOW - 3 * MIN, NOW - 2 * MIN, NOW - MIN], recoveries: [NOW - MIN], backoffCount: 3, stopped: 'ceiling', nextTryAt: NOW + MIN,
    });
    expect(at(r, { tryAgainAt: NOW - 1 })).toEqual({ stop: null, backoffUntil: null, recoveries: 0, failed: 0, tryAgain: true, cleared: false });
    for (const stopped of ['third', 'recoveries'] as const) expect(at({ ...r, stopped }, { tryAgainAt: NOW - 1 }).stop).toBeNull();
  });
  it('a consumed Try again lifts only entries at or before it, and the lane\'s own later failures count again', () => {
    const tap = NOW - 10 * MIN;
    const r = row({
      failedStarts: [tap - 2 * MIN, tap - MIN, tap, tap + MIN, tap + 2 * MIN], recoveries: [tap - MIN, tap, tap + MIN],
      backoffCount: 2, tryAgainConsumedAt: tap, stopped: 'ceiling',
    });
    const got = at(r);
    expect(got).toMatchObject({ failed: 2, recoveries: 1, tryAgain: false });
    // the stored stop is a stop: only the tap's consumption lifts it, and the consumer clears it with the lists
    expect(got.stop).toBe('ceiling');
    expect(at({ ...r, stopped: null }).stop).toBeNull();
    const three = row({ failedStarts: [tap, tap + MIN, tap + 2 * MIN, tap + 3 * MIN], tryAgainConsumedAt: tap });
    expect(at(three)).toMatchObject({ failed: 3, stop: 'ceiling' });
  });
  it('nothing but Try again lifts a stop: a later clock, a live body and the 2-hour rule leave ceiling and recoveries', () => {
    const r = row({ stopped: 'recoveries', wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS });
    expect(at(r, { liveNow: true, now: NOW + 10 * AUTOSTART_WINDOW_MS }).stop).toBe('recoveries');
    expect(at({ ...r, stopped: 'ceiling' }, { liveNow: true }).stop).toBe('ceiling');
  });
});

// ── Task 8: the record ────────────────────────────────────────────────────────────────────────────────────────────────────────
type Seen = Extract<AutoStartRowSeen, { kind: 'row' }>;
const seen = (over: Omit<Partial<Seen>, 'counts'> & { counts?: Partial<AutoStartCountsRow> } = {}): Seen => ({
  kind: 'row', lastBootEpoch: 3, heldOpKey: null, lanesSpent: [], lanesSpentFor: null, lastOutcome: null, cause: null, gate: null,
  probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null, ...over, counts: row(over.counts),
});
const VERDICT: AutoStartVerdict = { word: 'waiting', gate: 'auth-off', detail: 'sign-in is off', tryAgain: false, digest: 'd1' };
const LIVE: AutoStartVerdict = { word: 'live', sessionId: 'overlord-x', tryAgain: false, digest: 'd1' };
const FACTS = { now: NOW, lastAttempt: null, binding: null, body: null, probeAskedAt: null } as const;
const attempt = (sessionId: string, atMs: number, outcome: AttemptOutcome = 'create-failed') => ({ sessionId, at: atMs, outcome });
const UP = { kind: 'up' } as const;

describe('autoStartRecordOf: the attempt (C86)', () => {
  it('folds a failing outcome of the lane\'s own attempt once: +5 min after the first, +30 after the second, `ceiling` on a third inside 24 hours', () => {
    let r = seen({ attemptId: 'a1' });
    let next = autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a1', NOW - 100) });
    expect(next).toMatchObject({ attemptId: null, counts: { failedStarts: [NOW - 100], backoffCount: 1, nextTryAt: NOW - 100 + 5 * MIN, stopped: null } });
    // the same attempt on the next pass folds nothing (its id is spent)
    r = seen({ attemptId: null, counts: next!.counts });
    expect(autoStartRecordOf({ ...r, ...next! }, VERDICT, { ...FACTS, lastAttempt: attempt('a1', NOW - 100) })).toBeNull();
    r = { ...r, ...next!, attemptId: 'a2' };
    next = autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a2', NOW) });
    expect(next).toMatchObject({ counts: { failedStarts: [NOW - 100, NOW], backoffCount: 2, nextTryAt: NOW + 30 * MIN, stopped: null } });
    r = { ...r, ...next!, attemptId: 'a3' };
    next = autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', NOW + 1) });
    // the third is also the third in 24 hours: the permanent `ceiling` is stored, never `third` (review 4891 F1)
    expect(next).toMatchObject({ counts: { backoffCount: 3, nextTryAt: null, stopped: 'ceiling' } });
  });

  it('three failed starts across digests inside 24 hours stop as `ceiling`', () => {
    const r = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [NOW - 2 * HOUR, NOW - HOUR], backoffCount: 2 } });
    const next = autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', NOW) });
    // a new digest restarts the back-off count at one, so only the window's ceiling can stop it
    expect(next).toMatchObject({ counts: { backoffCount: 1, stopped: 'ceiling', digest: 'd1' } });
  });

  it('a failed start that is a day old counts for nothing toward the ceiling', () => {
    const r = seen({ attemptId: 'a3', counts: { digest: 'old', failedStarts: [NOW - 2 * AUTOSTART_WINDOW_MS, NOW - HOUR] } });
    expect(autoStartRecordOf(r, VERDICT, { ...FACTS, lastAttempt: attempt('a3', NOW) })?.counts.stopped).toBeNull();
  });

  it('never folds another door\'s attempt, an attempt with no stored id, or a `retired` outcome', () => {
    expect(autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('other-door', NOW) })?.counts.failedStarts ?? []).toEqual([]);
    expect(autoStartRecordOf(seen({ attemptId: null }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', NOW) })?.counts.failedStarts ?? []).toEqual([]);
    const retired = autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', NOW, 'retired') });
    expect(retired?.counts.failedStarts ?? []).toEqual([]);
    expect(retired?.counts.backoffCount ?? 0).toBe(0);
  });

  it('`consent-off` is an attempt outcome (go-live failed a lane attempt, auto-start PR 3), and it folds nothing: it counts nowhere (C83)', () => {
    expect(ATTEMPT_OUTCOMES).toContain('consent-off');
    const next = autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', NOW, 'consent-off' as AttemptOutcome) });
    expect(next?.counts.failedStarts ?? []).toEqual([]);
    expect(next?.counts.backoffCount ?? 0).toBe(0);
    expect(next?.counts.nextTryAt ?? null).toBeNull();
  });

  it.each(['overlord-sandbox-unmet', 'create-failed', 'deadline-passed', 'authority-unrecorded'] as const)('%s is a failing outcome', (outcome) => {
    expect(autoStartRecordOf(seen({ attemptId: 'a1' }), VERDICT, { ...FACTS, lastAttempt: attempt('a1', NOW, outcome) })?.counts.backoffCount).toBe(1);
  });
});

describe('autoStartRecordOf: went live (D-9312, slug autostart-went-live-observed)', () => {
  const binding = { sessionId: 'overlord-x', generation: 'g1' };
  it('a new binding with the body up sets the mark and its time; the same binding next pass changes nothing', () => {
    const first = autoStartRecordOf(seen(), LIVE, { ...FACTS, body: UP, binding });
    expect(first).toMatchObject({ liveSessionId: 'overlord-x', liveGeneration: 'g1', counts: { wentLiveAt: NOW } });
    const again = seen({ liveSessionId: 'overlord-x', liveGeneration: 'g1', lastOutcome: 'live', cause: 'live', counts: { wentLiveAt: NOW, digest: 'd1' } });
    expect(autoStartRecordOf(again, LIVE, { ...FACTS, body: UP, binding, now: NOW + MIN })).toBeNull();
  });

  it('a new generation of the same session is a new go-live', () => {
    const r = seen({ liveSessionId: 'overlord-x', liveGeneration: 'g0', counts: { wentLiveAt: 5 } });
    expect(autoStartRecordOf(r, LIVE, { ...FACTS, body: UP, binding })?.counts.wentLiveAt).toBe(NOW);
  });

  it('no go-live is recorded while the body is not up, or nothing is bound', () => {
    expect(autoStartRecordOf(seen(), LIVE, { ...FACTS, body: null, binding })?.liveSessionId ?? null).toBeNull();
    expect(autoStartRecordOf(seen(), LIVE, { ...FACTS, body: UP, binding: null })?.liveSessionId ?? null).toBeNull();
  });

  it('another door\'s go-live does not clear a stop; the lane\'s own does', () => {
    const stopped = { stopped: 'third' as const, digest: 'd1' };
    expect(autoStartRecordOf(seen({ attemptId: 'a1', counts: stopped }), LIVE, { ...FACTS, body: UP, binding })?.counts.stopped).toBe('third');
    expect(autoStartRecordOf(seen({ attemptId: 'overlord-x', counts: stopped }), LIVE, { ...FACTS, body: UP, binding })?.counts.stopped).toBeNull();
  });
});

describe('autoStartRecordOf: the 2-hour rule and the pass columns', () => {
  it('after 2 hours live it clears backoffCount and nextTryAt, never the lists', () => {
    const r = seen({
      liveSessionId: 'overlord-x', liveGeneration: 'g1', lastOutcome: 'live', cause: 'live',
      counts: { digest: 'd1', wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS, backoffCount: 2, nextTryAt: NOW + MIN, failedStarts: [NOW - 5], recoveries: [NOW - 6] },
    });
    const next = autoStartRecordOf(r, LIVE, { ...FACTS, body: UP, binding: { sessionId: 'overlord-x', generation: 'g1' } });
    expect(next?.counts).toMatchObject({ backoffCount: 0, nextTryAt: null, failedStarts: [NOW - 5], recoveries: [NOW - 6] });
  });

  it('before 2 hours, or with the body not up, it clears nothing', () => {
    const counts = { digest: 'd1', wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS + 1, backoffCount: 2, nextTryAt: NOW + MIN };
    expect(autoStartRecordOf(seen({ counts }), LIVE, { ...FACTS, body: UP })?.counts.backoffCount ?? 2).toBe(2);
    const old = { ...counts, wentLiveAt: NOW - AUTOSTART_LIVE_CLEARS_MS };
    expect(autoStartRecordOf(seen({ counts: old }), LIVE, { ...FACTS, body: null })?.counts.backoffCount ?? 2).toBe(2);
  });

  it('records the verdict word, its cause and gate, the digest, and keeps the old digest and probe time when the pass has none', () => {
    const next = autoStartRecordOf(seen({ probeAskedAt: 9, counts: { digest: 'old' } }), { ...VERDICT, digest: null }, FACTS);
    expect(next).toMatchObject({ lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', probeAskedAt: 9, counts: { digest: 'old' } });
    const arm: AutoStartVerdict = { word: 'arm', lanes: ['anchor-slot'], markSpent: [], tryAgain: false, digest: 'd2' };
    expect(autoStartRecordOf(seen(), arm, { ...FACTS, probeAskedAt: 77 })).toMatchObject({ lastOutcome: 'arm', cause: 'waiting', gate: 'overlord-lanes-unarmed', probeAskedAt: 77, counts: { digest: 'd2' } });
    expect(autoStartRecordOf(seen(), LIVE, FACTS)).toMatchObject({ gate: null });
  });

  it('with no row it starts from the empty values, and an unchanged pass answers null', () => {
    expect(autoStartRecordOf(null, VERDICT, FACTS)).toMatchObject({ lastOutcome: 'waiting', counts: { failedStarts: [], backoffCount: 0, digest: 'd1' } });
    const settled = seen({ lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', counts: { digest: 'd1' } });
    expect(autoStartRecordOf(settled, VERDICT, FACTS)).toBeNull();
  });
});
