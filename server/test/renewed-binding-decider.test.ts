// #4537: `renewedBindingOf`, the L1 decider of the renewal carry. A binding moves only to the live generation of the identity
// whose earlier generation started under the stored uuid, in the bound session, on the same registry row; every other case is
// left with its reason. Pure: no store, no clock. Neutral names only.
import { describe, it, expect } from 'vitest';
import { RENEWED_BINDING_LEAVES, isRenewedBindingLeave, renewedBindingOf, type GenerationFact } from '../src/coord/renewedBinding.js';
import { RENEWAL_CARRY_WHY } from '../src/coord/programmeLifecycleStore.js';

const COORD = 'lane-a-project-a';
const OTHER = 'lane-b-project-b';
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
/** Two registry row incarnations of the same session id: the row, and the row created again after a remove. */
const R1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const R2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const g = (over: Partial<GenerationFact>): GenerationFact =>
  ({ identity: COORD, sessionId: COORD, term: 1, n: 1, live: false, uuid: U1, rowIncarnation: null, ...over });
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

  it('a resume keeps the uuid and mints a generation: the stored uuid on two ended generations of one identity carries from the newest (F2)', () => {
    // An account swap or a wake: generation 2 began under the same uuid as generation 1, and the renewal is generation 3.
    expect(renewedBindingOf(bound, [g({}), g({ n: 2 }), g({ n: 3, live: true, uuid: U2 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 2, toN: 3 });
    // The order the rows arrive in does not choose `from`.
    expect(renewedBindingOf(bound, [g({ n: 3, live: true, uuid: U2 }), g({ n: 2 }), g({})]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 2, toN: 3 });
  });

  it('a record that is not one line is left ambiguous', () => {
    // Two live generations of the identity.
    expect(renewedBindingOf(bound, [g({}), g({ n: 2, live: true, uuid: U2 }), g({ term: 2, n: 1, live: true, uuid: U3 })]))
      .toEqual({ kind: 'leave', why: 'ambiguous' });
    // The stored uuid under two identities in the bound session.
    expect(renewedBindingOf(bound, [g({}), g({ identity: 'overlord' }), g({ n: 2, live: true, uuid: U2 })]))
      .toEqual({ kind: 'leave', why: 'ambiguous' });
    // The stored uuid under two row incarnations.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2, rowIncarnation: R2 }), g({ n: 3, live: true, uuid: U2, rowIncarnation: R2 })]))
      .toEqual({ kind: 'leave', why: 'ambiguous' });
  });

  it('a seat carries, a reused name does not: from, to and every generation between share one row incarnation (F1)', () => {
    // The same row: a renewal, a crash respawn under a new uuid, all one seat.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 1, toN: 2 });
    // The row was created again (a workspace removed and added under the same id): left.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2, live: true, uuid: U2, rowIncarnation: R2 })]))
      .toEqual({ kind: 'leave', why: 'row-changed' });
    // A generation between them on another row: left too.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2, uuid: U3, rowIncarnation: R2 }), g({ n: 3, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'leave', why: 'row-changed' });
    // A generation outside the span on another row does not block.
    expect(renewedBindingOf(bound, [g({ n: 1, uuid: U3, rowIncarnation: R2 }), g({ n: 2, rowIncarnation: R1 }), g({ n: 3, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 2, toN: 3 });
  });

  it('a null on the newest generation under the stored uuid does not hide an older recorded row (fix round 2, R2-F1)', () => {
    // Generation 1 on R1; generation 2 a resume under the same uuid whose pane carried no row incarnation; generation 3, the
    // live one, on a re-created row R2: the stored uuid's own recorded row and the live one differ, so it is left.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2 }), g({ n: 3, live: true, uuid: U2, rowIncarnation: R2 })]))
      .toEqual({ kind: 'leave', why: 'row-changed' });
    // The same chain on one row keeps carrying: a respawn, a swap or a wake of the same seat.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2 }), g({ n: 3, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 2, toN: 3 });
  });

  it('the span starts at the stored uuid\'s first generation, not at its newest (wave 357, fix D)', () => {
    // Generation 1 under the stored uuid with no row; 2 under another uuid on R1, ended; 3 under the stored uuid again with no
    // row (a resume); 4, the live one, under that other uuid on R2. From generation 3 alone the chain reads one row; from the
    // stored uuid's first generation it holds R1 and R2.
    const V = U2;
    expect(renewedBindingOf(bound, [g({}), g({ n: 2, uuid: V, rowIncarnation: R1 }), g({ n: 3 }),
      g({ n: 4, live: true, uuid: V, rowIncarnation: R2 })]))
      .toEqual({ kind: 'leave', why: 'row-changed' });
  });

  it('the span counts the bound identity only: another identity\'s generation on another row between them does not block (R2-F3)', () => {
    // The Overlord's generation in the same session, on another row, between the coordinator's two on one row.
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ identity: 'overlord', n: 2, uuid: U3, rowIncarnation: R2 }),
      g({ n: 3, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 1, toN: 3 });
  });

  it('a null row incarnation never blocks a carry: a generation with no row recorded agrees with any recorded row', () => {
    expect(renewedBindingOf(bound, [g({}), g({ n: 2, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 1, toN: 2 });
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2, live: true, uuid: U2 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 1, toN: 2 });
    expect(renewedBindingOf(bound, [g({ rowIncarnation: R1 }), g({ n: 2, uuid: U3 }), g({ n: 3, live: true, uuid: U2, rowIncarnation: R1 })]))
      .toEqual({ kind: 'rebind', from: U1, to: U2, identity: COORD, fromN: 1, toN: 3 });
  });

  it('the leave words are the type\'s, each reachable above, and the scan\'s guard admits each', () => {
    expect([...RENEWED_BINDING_LEAVES].sort())
      .toEqual(['ambiguous', 'bound-to-live', 'no-earlier-generation', 'no-live-generation', 'no-uuid', 'row-changed', 'unread']);
    for (const w of RENEWED_BINDING_LEAVES) expect(isRenewedBindingLeave(w)).toBe(true);
    expect(isRenewedBindingLeave('rebind')).toBe(false);
  });

  it('the carry\'s why is the one `renewed-coordinator-binding.test.ts` spells, so that file can run on main', () => {
    expect(RENEWAL_CARRY_WHY).toBe('renewed: the continuity record shows this incarnation continues the bound one');
  });
});
