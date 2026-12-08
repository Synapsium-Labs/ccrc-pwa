// #4537: `renewedBindingOf`, the L1 decider of the renewal carry. A binding moves only to the live generation of the identity
// whose earlier generation started under the stored uuid, in the bound session; every other case is left with its reason.
// Pure: no store, no clock. Neutral names only.
import { describe, it, expect } from 'vitest';
import { RENEWED_BINDING_LEAVES, renewedBindingOf, type GenerationFact } from '../src/coord/renewedBinding.js';
import { RENEWAL_CARRY_WHY } from '../src/coord/programmeLifecycleStore.js';

const COORD = 'lane-a-project-a';
const OTHER = 'lane-b-project-b';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';

const g = (over: Partial<GenerationFact>): GenerationFact => ({ identity: COORD, sessionId: COORD, term: 1, n: 1, live: false, uuid: U1, ...over });
const bound = { coordinator: COORD, coordinatorUuid: U1 };
const chain = [g({}), g({ n: 2, live: true, uuid: U2 })];

describe('renewedBindingOf', () => {
  it('rebinds an earlier generation\'s uuid to the same identity\'s live generation, across a term too', () => {
    expect(renewedBindingOf(bound, chain)).toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 1, toN: 2 });
    expect(renewedBindingOf(bound, [g({ n: 4 }), g({ term: 2, n: 1, live: true, uuid: U2 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 4, toN: 1 });
  });

  it('a seeded binding, an unread record and a binding already on the live generation are left', () => {
    expect(renewedBindingOf({ coordinator: COORD, coordinatorUuid: null }, chain)).toEqual({ kind: 'leave', why: 'no-uuid' });
    expect(renewedBindingOf(bound, 'unread')).toEqual({ kind: 'leave', why: 'unread' });
    expect(renewedBindingOf(bound, [g({ live: true })])).toEqual({ kind: 'leave', why: 'bound-to-live' });
  });

  it('no recorded generation of the bound session under the stored uuid: a name match alone is left', () => {
    expect(renewedBindingOf(bound, [g({ n: 2, live: true, uuid: U2 })])).toEqual({ kind: 'leave', why: 'no-earlier-generation' });
    // Another session's generation carries the stored uuid: it never counts.
    expect(renewedBindingOf(bound, [g({ sessionId: OTHER, identity: OTHER }), g({ n: 2, live: true, uuid: U2 })]))
      .toEqual({ kind: 'leave', why: 'no-earlier-generation' });
  });

  it('the live generation must be the stored one\'s identity, and later in its line', () => {
    // The same session under another identity (the Overlord's).
    expect(renewedBindingOf(bound, [g({ identity: 'overlord' }), g({ n: 2, live: true, uuid: U2 })]))
      .toEqual({ kind: 'leave', why: 'no-live-generation' });
    expect(renewedBindingOf(bound, [g({})])).toEqual({ kind: 'leave', why: 'no-live-generation' });
    expect(renewedBindingOf(bound, [g({ n: 3 }), g({ n: 2, live: true, uuid: U2 })])).toEqual({ kind: 'leave', why: 'no-live-generation' });
  });

  it('a record that is not one line is left ambiguous', () => {
    expect(renewedBindingOf(bound, [g({}), g({ n: 2 }), g({ n: 3, live: true, uuid: U2 })])).toEqual({ kind: 'leave', why: 'ambiguous' });
    expect(renewedBindingOf(bound, [g({}), g({ n: 2, live: true, uuid: U2 }), g({ term: 2, n: 1, live: true, uuid: U3 })]))
      .toEqual({ kind: 'leave', why: 'ambiguous' });
  });

  it('the leave words are the type\'s, each reachable above', () => {
    expect([...RENEWED_BINDING_LEAVES].sort()).toEqual(['ambiguous', 'bound-to-live', 'no-earlier-generation', 'no-live-generation', 'no-uuid', 'unread']);
  });

  it('the carry\'s why is the one `renewed-coordinator-binding.test.ts` spells, so that file can run on main', () => {
    expect(RENEWAL_CARRY_WHY).toBe('renewed: the continuity record shows this incarnation continues the bound one');
  });
});
