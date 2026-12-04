// The start lane's counts, back-off and two ceilings (Overlord spec §3.2.1, C86; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Task 5). Each case is over a row and a clock.
import { describe, it, expect } from 'vitest';
import { autoStartCounts, autoStartNextTryOf, type AutoStartCountsRow } from '../src/coord/overlordAutoStart.js';
import {
  AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_WINDOW_MS,
} from '../../shared/overlord-autostart.js';

const NOW = 1_000_000_000_000;
const MIN = 60_000;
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
