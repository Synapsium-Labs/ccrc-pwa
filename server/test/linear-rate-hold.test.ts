// Linear-hierarchy wave 8, fix round 2 (review 5767's A5): the one rate service's hold. A caller that must know before it starts
// that every one of its calls may go (the one attached-issues capture) takes its worst case at once, all or none, as `take` does,
// and then spends it one call at a time through the hold's own taker: nothing else can spend the held calls meanwhile, a slot
// Linear closed still refuses them, and `release` gives back what was never drawn. The service is the real `rate.ts` one, built
// as every test builds it (`linearServicesFake`), on a fixed clock: each lane holds a quarter of its hour after a restart.
import { describe, expect, it } from 'vitest';
import { LINEAR_LANE_CALLS_PER_HOUR, LINEAR_RESTART_SHARE, type LinearRateAsk } from '../src/linear/rate.js';
import type { LinearSlotRef } from '../src/linear/store.js';
import { linearServicesFake } from './linearServicesFake.js';

const T0 = 1_800_000_000_000;
const SLOT_A: LinearSlotRef = { source: 'file', id: '00000000-0000-4000-8000-00000000000a' };
const SLOT_B: LinearSlotRef = { source: 'file', id: '00000000-0000-4000-8000-00000000000b' };
/** The sync lane of a slot after a restart: a quarter of its hour (50). */
const SYNC = LINEAR_LANE_CALLS_PER_HOUR.sync * LINEAR_RESTART_SHARE;
const one = (slot: LinearSlotRef = SLOT_A): LinearRateAsk => ({ lane: 'sync', slot, calls: 1 });
const service = (clock: { now: number } = { now: T0 }) => linearServicesFake({ clock: () => clock.now }).rate;

describe('the one rate service holds a caller\'s worst case (LinearRateService.hold)', () => {
  it('takes every call at once or none: a hold larger than the lane is refused whole, and takes nothing', () => {
    const rate = service();
    expect(rate.hold({ lane: 'sync', slot: SLOT_A, calls: SYNC + 1 })).toMatchObject({ ok: false, detail: 'workspace' });
    expect(rate.take({ lane: 'sync', slot: SLOT_A, calls: SYNC }).ok).toBe(true);
  });

  it('the held calls are the holder\'s: another caller who spends the rest of the lane cannot spend them', () => {
    const rate = service();
    const held = rate.hold({ lane: 'sync', slot: SLOT_A, calls: 2 });
    if (!held.ok) throw new Error('the hold was refused');
    expect(rate.take({ lane: 'sync', slot: SLOT_A, calls: SYNC - 2 }).ok).toBe(true);
    expect(rate.take(one())).toMatchObject({ ok: false, detail: 'workspace' });
    for (let i = 0; i < 2; i += 1) {
      const t = held.taker.take(one());
      expect(t.ok).toBe(true);
      if (t.ok) held.taker.settle(t.grant, { spent: 1, closeForS: null });
    }
    // Past the hold, its taker asks the lane as any caller does, and the lane is spent.
    expect(held.taker.take(one())).toMatchObject({ ok: false, detail: 'workspace' });
    held.release();
  });

  it('a slot Linear closed refuses a held call, whoever met the refusal, until its wait is over', () => {
    const rate = service();
    const held = rate.hold({ lane: 'sync', slot: SLOT_A, calls: 3 });
    if (!held.ok) throw new Error('the hold was refused');
    // The holder's own first call meets Linear's rate limit: the slot closes for its wait, and the next held call is refused.
    const first = held.taker.take(one());
    if (!first.ok) throw new Error('the first held call was refused');
    held.taker.settle(first.grant, { spent: 1, closeForS: 60 });
    expect(held.taker.take(one())).toEqual({ ok: false, detail: 'linear', retryAfterS: 60 });
    held.release();
    // Another caller's refusal closes the slot for a hold too.
    const clock = { now: T0 };
    const other = service(clock);
    const h2 = other.hold({ lane: 'sync', slot: SLOT_B, calls: 2 });
    if (!h2.ok) throw new Error('the hold was refused');
    const t = other.take({ lane: 'floor', slot: SLOT_B, calls: 1 });
    if (!t.ok) throw new Error('the floor take was refused');
    other.settle(t.grant, { spent: 1, closeForS: 30 });
    expect(h2.taker.take(one(SLOT_B))).toEqual({ ok: false, detail: 'linear', retryAfterS: 30 });
    clock.now += 30_000;
    expect(h2.taker.take(one(SLOT_B)).ok).toBe(true);
    h2.release();
  });

  it('a hold on a closed slot is refused, and takes nothing', () => {
    const rate = service();
    const t = rate.take(one());
    if (!t.ok) throw new Error('the take was refused');
    rate.settle(t.grant, { spent: 1, closeForS: 90 });
    expect(rate.hold({ lane: 'sync', slot: SLOT_A, calls: 2 })).toEqual({ ok: false, detail: 'linear', retryAfterS: 90 });
  });

  it('release gives back the calls never drawn, once; a drawn call that was never sent comes back through its own settle', () => {
    const rate = service();
    const held = rate.hold({ lane: 'sync', slot: SLOT_A, calls: 5 });
    if (!held.ok) throw new Error('the hold was refused');
    const sent = held.taker.take(one());
    const unsent = held.taker.take(one());
    if (!sent.ok || !unsent.ok) throw new Error('a held call was refused');
    held.taker.settle(sent.grant, { spent: 1, closeForS: null });
    held.taker.settle(unsent.grant, { spent: 0, closeForS: null });
    held.release();
    held.release();
    // One call was spent; the lane has every other one back, and not one more.
    expect(rate.take({ lane: 'sync', slot: SLOT_A, calls: SYNC - 1 }).ok).toBe(true);
    expect(rate.take(one())).toMatchObject({ ok: false, detail: 'workspace' });
  });

  it('its taker passes an ask for another slot or lane to the service as it is', () => {
    const rate = service();
    const held = rate.hold({ lane: 'sync', slot: SLOT_A, calls: 1 });
    if (!held.ok) throw new Error('the hold was refused');
    expect(rate.take({ lane: 'sync', slot: SLOT_B, calls: SYNC }).ok).toBe(true);
    expect(held.taker.take(one(SLOT_B))).toMatchObject({ ok: false, detail: 'workspace' });
    expect(held.taker.take({ lane: 'migration', slot: SLOT_A, calls: 1 }).ok).toBe(true);
    held.release();
  });
});
