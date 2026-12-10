// Overlord wave 311 (switch items, run 4796): the L0 vocabulary in `shared/ledgers.ts` — the `lane-arm` action, its column
// reader, what moves it admits (call 3091: no tick, like every action item), and the act body's confirm key.
import { describe, it, expect } from 'vitest';
import {
  LANE_ARM_ITEM_TAP, actionAdmits, isLaneArmItemAction, laneArmItemAction, parseItemAction, parseItemActBody, closeRefusedAction,
} from '../../shared/ledgers.js';
import { LANE_ARM_LANES } from '../../shared/lane-arm.js';

describe('the lane-arm action', () => {
  it('round-trips through the column for every row and both targets', () => {
    for (const lane of LANE_ARM_LANES) {
      for (const target of ['live', 'shadow'] as const) {
        const a = laneArmItemAction(lane, target);
        expect(parseItemAction(JSON.stringify(a))).toEqual({ verb: 'lane-arm', lane, target });
        expect(isLaneArmItemAction(a)).toBe(true);
      }
    }
  });

  it('a row or a target this build does not know reads as no action', () => {
    expect(parseItemAction(JSON.stringify({ verb: 'lane-arm', lane: 'no-such-lane', target: 'live' }))).toBeNull();
    expect(parseItemAction(JSON.stringify({ verb: 'lane-arm', lane: 'kit-launch', target: 'on' }))).toBeNull();
    expect(parseItemAction(JSON.stringify({ verb: 'lane-arm', lane: 'kit-launch' }))).toBeNull();
    expect(isLaneArmItemAction(null)).toBe(false);
    expect(isLaneArmItemAction(closeRefusedAction(1, ['abandon']))).toBe(false);
  });

  it('admits no tick, confirm or return (call 3091): only the tap closes it; dismiss stays as for any action item', () => {
    const a = laneArmItemAction('kit-launch', 'live');
    for (const act of ['tick', 'confirm', 'return'] as const) expect(actionAdmits(a, act), act).toBe(false);
    for (const act of ['act', 'withdraw', 'settle', 'dismiss'] as const) expect(actionAdmits(a, act), act).toBe(true);
  });

  it('the tap\'s words, once', () => {
    expect(LANE_ARM_ITEM_TAP).toEqual({ live: 'Set live', shadow: 'Set to shadow' });
  });
});

describe('the act body\'s confirm key', () => {
  const sw = laneArmItemAction('kit-launch', 'live');
  it('rides a switch item only, as a text of 1 to 200 characters', () => {
    expect(parseItemActBody(undefined, sw)).toEqual({ ok: true, reason: null, programme: null, confirm: null });
    expect(parseItemActBody({ confirm: 'kit-launch:shadow:0' }, sw)).toEqual({ ok: true, reason: null, programme: null, confirm: 'kit-launch:shadow:0' });
    for (const confirm of ['', 'x'.repeat(201), 3]) expect(parseItemActBody({ confirm }, sw).ok, String(confirm)).toBe(false);
    expect(parseItemActBody({ confirm: 'k' }, closeRefusedAction(1, ['abandon'])).ok).toBe(false);
    expect(parseItemActBody({ confirm: 'k' }, null).ok).toBe(false);
  });

  it('a switch item takes no reason and no programme', () => {
    expect(parseItemActBody({ reason: 'r' }, sw).ok).toBe(false);
    expect(parseItemActBody({ programme: 'done' }, sw).ok).toBe(false);
    expect(parseItemActBody({ other: 1 }, sw).ok).toBe(false);
  });
});
