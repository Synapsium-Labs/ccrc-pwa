// The start lane's digest (Overlord spec §3.2.1, C86 "unchanged inputs, on a stable measure"; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Task 4).
import { describe, it, expect } from 'vitest';
import { autoStartDigestOf } from '../src/coord/overlordAutoStart.js';
import { overlordMembers } from '../src/coord/overlordDesignation.js';
import type { LaneArmRowView } from '../../shared/lane-arm.js';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE } from '../../shared/lane-arm.js';
import type { PoolSet } from '../../shared/poolset.js';
import { afacts, laneView, limit, ROSTER, SET_A, SET_AB } from './sim/designationSets.js';

type Input = Parameters<typeof autoStartDigestOf>[0];
const LIMITS = { 'lane-a': limit(), 'lane-b': limit(), 'lane-c': limit(), 'lane-d': limit(), 'lane-pay': limit(), 'lane-off': limit({ disabled: true }) };
const lanes = (read: 'live' | 'shadow' = 'live'): readonly LaneArmRowView[] => ([CONTINUITY_LANE, LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE] as const).map((l) => laneView(l, read));
const membersOf = (set: PoolSet, limits = LIMITS, roster = ROSTER) => overlordMembers(set, afacts(limits, { roster }));
const base = (over: Partial<Input> = {}): Input => ({
  builds: { server: 'srv-1', fleet: 'flt-1' }, profileDigest: 'prof-1', members: membersOf(SET_AB), lanes: lanes(), consentOpKey: 'op-1', ...over,
});
const digest = (over: Partial<Input> = {}): string => autoStartDigestOf(base(over));

describe('autoStartDigestOf', () => {
  it('is a stable string over the same inputs', () => {
    expect(digest()).toBe(digest());
    expect(digest()).toContain('autostart-digest-v1');
  });
  it('each input changed alone changes it', () => {
    const d = digest();
    expect(digest({ builds: { server: 'srv-2', fleet: 'flt-1' } })).not.toBe(d);
    expect(digest({ builds: { server: 'srv-1', fleet: 'flt-2' } })).not.toBe(d);
    expect(digest({ builds: { server: null, fleet: 'flt-1' } })).not.toBe(d);
    expect(digest({ profileDigest: 'prof-2' })).not.toBe(d);
    expect(digest({ members: membersOf(SET_A) })).not.toBe(d);
    expect(digest({ lanes: lanes('shadow') })).not.toBe(d);
    expect(digest({ lanes: lanes().slice(0, 2) })).not.toBe(d);
    expect(digest({ consentOpKey: 'op-2' })).not.toBe(d);
  });
  it('an account going unservable, signing out or coming back does not change it (a flapping account never resets the count)', () => {
    const d = digest();
    const dead = membersOf(SET_AB, { ...LIMITS, 'lane-a': limit({ authDead: true }) });
    expect(digest({ members: dead })).toBe(d);
    const hot = membersOf(SET_AB, { ...LIMITS, 'lane-b': limit({ five: 100, seven: 100 }) });
    expect(digest({ members: hot })).toBe(d);
    expect(digest({ members: membersOf(SET_AB) })).toBe(d);
  });
  it('an account that is switched off leaves the membership', () => {
    expect(membersOf(SET_AB, { ...LIMITS, 'lane-a': limit({ disabled: true }) })).toEqual(['lane-b', 'lane-c']);
  });
  it('the set\'s pool order and the roster\'s order do not change it', () => {
    const d = digest();
    expect(digest({ members: membersOf({ pools: ['pool-a', 'pool-b'], untagged: false }) })).toBe(d);
    const reordered = { ...ROSTER, accounts: [...ROSTER.accounts].reverse() };
    expect(digest({ members: membersOf(SET_AB, LIMITS, reordered) })).toBe(d);
  });
  it('the members are the roster\'s enabled, home-able Anthropic accounts the set admits, in roster order', () => {
    expect(membersOf(SET_AB)).toEqual(['lane-a', 'lane-b', 'lane-c']);
    expect(membersOf({ pools: ['pool-b'], untagged: true })).toEqual(['lane-b', 'lane-d']);
  });
});
