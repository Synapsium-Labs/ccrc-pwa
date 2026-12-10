// A renewed coordinator keeps its programme (D-9495): the policy (L1), the go-live predicate
// (L1) and the one rebind writer's own invariants (`programmeLifecycleStore.ts#rebindIncarnationInTx`), over a real coord.db.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb, tx } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import * as lifecycle from '../src/coord/programmeLifecycleStore.js';
import { decideIncarnationRebind, identityPathUuid, STRANDED_ITEM_OF, STRANDED_ORIGINS, tickRebindVerdict, type GenerationLineage, type RebindProof, type RegistryRowRead } from '../src/coord/incarnationRebindPolicy.js';
import { renewalItemGenerationOf, renewalItemPrefix, strandedRaisesAt } from '../src/continuity/renewalFeed.js';
import { provesConversation } from '../src/continuity/generationMachine.js';
import { GENERATION_STATES } from '../../shared/continuity.js';
import { RENEWAL_ITEM_SOON_LABEL, STRANDED_ITEM_SOON_LABEL, strandedItemOf, strandedItemTitle, UNCHECKED_ITEM_SOON_LABEL, uncheckedItemTitle } from '../src/continuity/renewalFeed.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const OP = lifecycle.OPERATOR_UNMEASURED;
const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-rebind-policy-'), '.ccrc', 'coord.db')));
const mint = (s: CoordStore, slug: string, session: string, uuid: string | null): void => {
  tx(s.db, () => lifecycle.mintInTx(s.db, { slug, title: slug, state: 'active', actor: OP, why: 'fixture', coordinator: { session, uuid } }, 1));
};
const rebind = (s: CoordStore, program: string, fromUuid: string, toUuid: string) =>
  tx(s.db, () => lifecycle.rebindIncarnationInTx(s.db, { program, session: 'lane-a', fromUuid, toUuid, actor: OP, why: 'w', cause: { item: 1 } }, 5));

describe('decideIncarnationRebind (L1)', () => {
  const bound = [{ slug: 'prog-a', uuid: 'u-1' }];
  const INC = { kind: 'measured' as const, incarnation: 'inc-1' };
  const LINEAGE = { kind: 'measured' as const, incarnation: 'inc-1', conversations: ['u-0', 'u-1'], unproven: [], otherRows: [] };
  const op = (o: Partial<Extract<RebindProof, { kind: 'operator' }>> = {}): RebindProof =>
    ({ kind: 'operator', program: 'prog-a', registryIncarnation: INC, itemLineage: LINEAGE, placeholderBound: false, ...o });
  const reg = (uuid: string) => ({ kind: 'measured' as const, uuid });
  it('refuses an unmeasured registry and a missing row as two words, and moves nothing', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound, proof: op() }))
      .toEqual({ kind: 'refuse', why: 'registry-unmeasurable', detail: 'd' });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'absent' }, bound, proof: op() }))
      .toMatchObject({ kind: 'refuse', why: 'not-in-registry' });
  });
  it('the operator\'s proof binds the registry\'s uuid, for the item\'s own programme only (review A2)', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: op() }))
      .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
    const two = [{ slug: 'prog-0', uuid: 'u-0' }, { slug: 'prog-a', uuid: 'u-1' }];
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: two, proof: op() }))
      .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: two, proof: op({ program: 'prog-z' }) }))
      .toEqual({ kind: 'none', why: 'not-bound' });
  });
  it('the operator\'s proof refuses unless the registry row is the incarnation the item is about (review A3)', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound,
      proof: op({ registryIncarnation: { kind: 'measured', incarnation: 'inc-2' } }) })).toMatchObject({ kind: 'refuse', why: 'incarnation-changed' });
    for (const side of ['registryIncarnation', 'itemLineage'] as const) {
      for (const read of [{ kind: 'absent' as const }, { kind: 'unmeasured' as const, detail: 'd' }]) {
        expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: op({ [side]: read }) }))
          .toMatchObject({ kind: 'refuse', why: 'incarnation-unmeasurable' });
      }
    }
  });
  it('the operator\'s proof moves only a binding on a conversation of the item\'s generation\'s row, else refuses not-in-lineage (review R1)', () => {
    // Both incarnations agree (the item is about the first generation of a recreated row), but the binding is the old row's.
    const recreated = op({ itemLineage: { kind: 'measured', incarnation: 'inc-1', conversations: ['u-2'], unproven: [], otherRows: ['u-1'] } });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: recreated }))
      .toMatchObject({ kind: 'refuse', why: 'not-in-lineage' });
    // Only the item's programme is asked, so another programme's binding on the old row is never the reason.
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound, proof: op() }))
      .toEqual({ kind: 'rebind', toUuid: 'u-3', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
  });
  it('a not-in-lineage refusal says another registry row only when another row records the conversation (review G1 (c))', () => {
    const lin = (unproven: string[], otherRows: string[]) =>
      op({ itemLineage: { kind: 'measured', incarnation: 'inc-1', conversations: ['u-2'], unproven, otherRows } });
    const detailOf = (proof: RebindProof): string => {
      const d = decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound, proof });
      if (d.kind !== 'refuse' || d.why !== 'not-in-lineage') throw new Error(`expected not-in-lineage, got ${JSON.stringify(d)}`);
      return d.detail;
    };
    expect(detailOf(lin([], ['u-1']))).toBe('prog-a is bound to a conversation of another registry row than lane-a\'s now: the session id was reused');
    const same = detailOf(lin(['u-1'], []));
    expect(same).toBe('prog-a is bound to an earlier conversation of lane-a\'s own registry row that never read its card, so it is not proven to be the same coordinator: Hand over on the programme moves it');
    const unrecorded = detailOf(lin([], []));
    expect(unrecorded).toBe('prog-a is bound to a conversation of lane-a that no generation of its row records, so it is not proven to be the same coordinator: Hand over on the programme moves it');
    for (const d of [same, unrecorded]) expect(d).not.toContain('another registry row');
  });
  it('the operator\'s proof refuses an item whose programme is an unfiled placeholder bound to the session, before any read (review F2)', () => {
    for (const registry of [reg('u-2'), { kind: 'unmeasured' as const, detail: 'd' }]) {
      expect(decideIncarnationRebind({ session: 'lane-a', registry, bound: [], proof: op({ placeholderBound: true }) }))
        .toMatchObject({ kind: 'refuse', why: 'programme-placeholder' });
    }
  });
  it('the operator\'s proof answers nothing to do before any refusal that only gates a move (review A2, A3, A4)', () => {
    const unreadable = { kind: 'unmeasured' as const, detail: 'd' };
    // Not bound: nothing to move, whatever the registry or the incarnations read.
    for (const registry of [reg('u-2'), unreadable, { kind: 'absent' as const }]) {
      expect(decideIncarnationRebind({ session: 'lane-a', registry, bound, proof: op({ program: 'prog-z', registryIncarnation: unreadable }) }))
        .toEqual({ kind: 'none', why: 'not-bound' });
    }
    // Already on the registry's conversation: current, whatever the incarnations read.
    for (const o of [{ itemLineage: { kind: 'absent' as const } }, { registryIncarnation: unreadable },
      { registryIncarnation: { kind: 'measured' as const, incarnation: 'inc-2' } }]) {
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-1'), bound, proof: op(o) })).toEqual({ kind: 'none', why: 'current' });
    }
  });
  it('leaves a current binding and a migration-seeded null binding alone', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-1'), bound, proof: op() })).toEqual({ kind: 'none', why: 'current' });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: [{ slug: 'prog-a', uuid: null }], proof: op() }))
      .toEqual({ kind: 'none', why: 'current' });
  });
  describe('a proven generation (review A1)', () => {
    const ROW: RegistryRowRead = { kind: 'measured', incarnation: 'inc-1', otherRows: [] };
    const lineage = (o: Partial<Extract<GenerationLineage, { kind: 'read' }>> = {}, registryRow: RegistryRowRead = ROW): RebindProof =>
      ({ kind: 'proven-generation', lineage: { kind: 'read', conversation: 'u-2', ownRead: true, incarnation: 'inc-1', earlier: ['u-1'], unproven: [], otherRows: [], ...o }, registryRow });
    it('moves only a binding on an earlier conversation of the same incarnation, to the conversation the registry names', () => {
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: ['u-0', 'u-1'] }) }))
        .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound, proof: lineage() }))
        .toMatchObject({ kind: 'refuse', why: 'registry-names-another-conversation' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: [], otherRows: ['u-1'] }) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage' });
    });
    it('a binding the confirmed renewal leaves behind is stranded, never moved; one of another row is not (review G1 (b))', () => {
      // Same row, never read its card (a walk cleared from shadow, a generation minted before the lane went live).
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: [], unproven: ['u-1'] }) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'unproven' }] });
      // No generation records it.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: [] }) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'unrecorded' }] });
      // One moves and one is left behind, in one decision.
      const two = [{ slug: 'prog-a', uuid: 'u-1' }, { slug: 'prog-b', uuid: 'u-0' }, { slug: 'prog-c', uuid: 'u-8' }];
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: two, proof: lineage({ unproven: ['u-0'], otherRows: ['u-8'] }) }))
        .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }], stranded: [{ slug: 'prog-b', uuid: 'u-0', origin: 'unproven' }] });
      // Not confirmed: the registry names another conversation, or cannot be read; nothing is stranded.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound, proof: lineage({ earlier: [], unproven: ['u-1'] }) }))
        .toMatchObject({ kind: 'refuse', why: 'registry-names-another-conversation' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound, proof: lineage({ earlier: [], unproven: ['u-1'] }) }))
        .toMatchObject({ kind: 'refuse', why: 'registry-unmeasurable' });
      // A healthy renewed coordinator, already on the conversation that went live, strands nothing.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: [{ slug: 'prog-a', uuid: 'u-2' }], proof: lineage({ earlier: [] }) }))
        .toEqual({ kind: 'none', why: 'current' });
    });
    it('a binding already on the registry\'s conversation is current before any refusal, though the generation that went live lags the registry (review H1)', () => {
      // The registry reads u-3 (a start report that never arrived), the active generation's conversation is u-2, and a same-id
      // Hand over bound the programme to u-3: nothing to move and nothing to refuse.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound: [{ slug: 'prog-a', uuid: 'u-3' }], proof: lineage({ earlier: ['u-1'] }) }))
        .toEqual({ kind: 'none', why: 'current' });
      // ...while a binding the lineage covers still refuses, as before.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound: [{ slug: 'prog-a', uuid: 'u-3' }, { slug: 'prog-b', uuid: 'u-1' }],
        proof: lineage({ earlier: ['u-1'] }) })).toMatchObject({ kind: 'refuse', why: 'registry-names-another-conversation' });
    });
    it('a conversation that read no card of its own, or a start with no incarnation, moves nothing; confirmed by the registry, what it leaves is stranded', () => {
      // Confirmed: the registry names the generation's conversation. Nothing moves, and the binding is stranded with its origin.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ ownRead: false }) }))
        .toEqual({ kind: 'none', why: 'own-card-unread', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'own-card-unread' }] });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ incarnation: null, earlier: [] }) }))
        .toEqual({ kind: 'none', why: 'no-lineage', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'no-incarnation' }] });
      // A binding of another row is never stranded where the row is known, read or not.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: [{ slug: 'prog-a', uuid: 'u-1' }, { slug: 'prog-b', uuid: 'u-0' }],
        proof: lineage({ ownRead: false, otherRows: ['u-0'] }) }))
        .toEqual({ kind: 'none', why: 'own-card-unread', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'own-card-unread' }] });
      // A binding no generation of this row records is not shown to be this row's: its origin is `unrecorded` (the neutral item).
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ ownRead: false, earlier: [] }) }))
        .toEqual({ kind: 'none', why: 'own-card-unread', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'unrecorded' }] });
      // Not confirmed: the registry's own refusal, and nothing stranded.
      for (const proof of [lineage({ ownRead: false }), lineage({ incarnation: null })]) {
        expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound, proof })).toEqual({ kind: 'refuse', why: 'registry-unmeasurable', detail: 'd' });
        expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'absent' }, bound, proof })).toMatchObject({ kind: 'refuse', why: 'not-in-registry' });
        expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-3'), bound, proof })).not.toHaveProperty('stranded');
      }
      // A binding on the conversation that went live is current, read or not.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound: [{ slug: 'prog-a', uuid: 'u-2' }], proof: lineage({ ownRead: false, incarnation: null }) }))
        .toEqual({ kind: 'none', why: 'current' });
    });
    it('no binding in the lineage is quiet before the registry is asked (the later passes\' retry, review A5)', () => {
      expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound, proof: lineage({ earlier: ['u-9'], otherRows: ['u-1'] }) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound: [{ slug: 'prog-a', uuid: 'u-2' }], proof: lineage() }))
        .toEqual({ kind: 'none', why: 'not-in-lineage' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound, proof: lineage() }))
        .toMatchObject({ kind: 'refuse', why: 'registry-unmeasurable' });
    });
    it('an unreadable lineage refuses in its own word, not as the registry\'s, and strands a binding off the measured registry', () => {
      const unreadable: RebindProof = { kind: 'proven-generation', lineage: { kind: 'unreadable', detail: 'd' }, registryRow: ROW };
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: unreadable }))
        .toEqual({ kind: 'refuse', why: 'lineage-unreadable', detail: 'd', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'lineage-unreadable' }] });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-1'), bound, proof: unreadable }))
        .toEqual({ kind: 'refuse', why: 'lineage-unreadable', detail: 'd' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'e' }, bound, proof: unreadable }))
        .toEqual({ kind: 'refuse', why: 'lineage-unreadable', detail: 'd' });
    });
    // The coordinator's security review's ruling: the Hand over item only for a binding shown to be of the row the registry holds now; a
    // neutral one otherwise; and never a conversation another row recorded, read by the registry row's CURRENT incarnation.
    it('a null incarnation or an unreadable lineage never strands a conversation that a generation of another row than the registry\'s current one recorded', () => {
      const other: RegistryRowRead = { kind: 'measured', incarnation: 'inc-1', otherRows: ['u-1'] };
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ incarnation: null, earlier: [] }, other) }))
        .toEqual({ kind: 'none', why: 'no-lineage' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound,
        proof: { kind: 'proven-generation', lineage: { kind: 'unreadable', detail: 'd' }, registryRow: other } }))
        .toEqual({ kind: 'refuse', why: 'lineage-unreadable', detail: 'd' });
      // The same exclusion on the read paths, whatever the generation's own incarnation says.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: [], unproven: ['u-1'] }, other) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage' });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ ownRead: false }, other) }))
        .toEqual({ kind: 'none', why: 'own-card-unread' });
    });
    it('nothing is stranded while the registry row\'s current incarnation is unmeasured: a later listed pass asks again', () => {
      const unmeasured: RegistryRowRead = { kind: 'unmeasured', detail: 'u' };
      for (const proof of [lineage({ incarnation: null, earlier: [] }, unmeasured), lineage({ ownRead: false }, unmeasured),
        lineage({ earlier: [], unproven: ['u-1'] }, unmeasured), lineage({ earlier: [] }, unmeasured)]) {
        expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof })).not.toHaveProperty('stranded');
      }
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound,
        proof: { kind: 'proven-generation', lineage: { kind: 'unreadable', detail: 'd' }, registryRow: unmeasured } }))
        .toEqual({ kind: 'refuse', why: 'lineage-unreadable', detail: 'd' });
      // A move is not held by it: only the stranding waits.
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({}, unmeasured) }))
        .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
    });
    it('a same-row origin only when the generation\'s row is the registry row\'s current one; otherwise the neutral origin', () => {
      const moved: RegistryRowRead = { kind: 'measured', incarnation: 'inc-9', otherRows: [] };
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: [], unproven: ['u-1'] }, moved) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'unrecorded' }] });
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ ownRead: false }, moved) }))
        .toEqual({ kind: 'none', why: 'own-card-unread', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'unrecorded' }] });
      const none: RegistryRowRead = { kind: 'measured', incarnation: null, otherRows: [] };
      expect(decideIncarnationRebind({ session: 'lane-a', registry: reg('u-2'), bound, proof: lineage({ earlier: [], unproven: ['u-1'] }, none) }))
        .toEqual({ kind: 'none', why: 'not-in-lineage', stranded: [{ slug: 'prog-a', uuid: 'u-1', origin: 'unrecorded' }] });
    });
    it('the Hand over item is only the same-row origins\'; the neutral item recommends no Hand over', () => {
      expect(Object.entries(STRANDED_ITEM_OF).filter(([, k]) => k === 'hand-over').map(([o]) => o).sort()).toEqual(['own-card-unread', 'unproven']);
      for (const origin of STRANDED_ORIGINS) {
        const item = strandedItemOf('prog-a', 'lane-a', 'u-1', origin);
        const text = [item.title, item.why, ...item.how].join(' ');
        if (STRANDED_ITEM_OF[origin] === 'hand-over') {
          expect(item).toMatchObject({ title: strandedItemTitle('prog-a', 'lane-a', 'u-1'), soonLabel: STRANDED_ITEM_SOON_LABEL });
          expect(text).toContain('Hand over');
        } else {
          expect(item).toMatchObject({ title: uncheckedItemTitle('prog-a', 'lane-a', 'u-1'), soonLabel: UNCHECKED_ITEM_SOON_LABEL });
          expect(text, origin).not.toMatch(/hand (it )?over|hand-over|handover/i);
          expect(text).toContain('prog-a');
          expect(text).toContain('lane-a');
          expect(text).toContain('could not check which workspace');
        }
      }
    });
  });
});

describe('tickRebindVerdict (L1, review A4): the tick stands only when its rebind moved all it asked or had nothing to do', () => {
  it('stands on nothing to do and on every write written', () => {
    expect(tickRebindVerdict({ kind: 'none', why: 'current' }, [])).toEqual({ kind: 'stand' });
    expect(tickRebindVerdict({ kind: 'none', why: 'not-bound' }, [])).toEqual({ kind: 'stand' });
    expect(tickRebindVerdict({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] },
      [{ slug: 'prog-a', result: { ok: true } }])).toEqual({ kind: 'stand' });
  });
  it('refuses on any policy refusal and on any write the writer refused, naming it', () => {
    expect(tickRebindVerdict({ kind: 'refuse', why: 'incarnation-changed', detail: 'd' }, []))
      .toEqual({ kind: 'refuse', code: 'rebind-refused', why: 'incarnation-changed', detail: 'd' });
    expect(tickRebindVerdict({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] },
      [{ slug: 'prog-a', result: { ok: false, kind: 'owns-another-programme', by: 'prog-b' } }]))
      .toEqual({ kind: 'refuse', code: 'rebind-refused', why: 'owns-another-programme', detail: 'prog-a was not rebound (owns-another-programme prog-b)' });
  });
  it('a placeholder\'s refusal answers its own route word, so the console has its own sentence for it (reviews F2, G2)', () => {
    expect(tickRebindVerdict({ kind: 'refuse', why: 'programme-placeholder', detail: 'd' }, []))
      .toEqual({ kind: 'refuse', code: 'rebind-placeholder', why: 'programme-placeholder', detail: 'd' });
  });
});

describe('renewalItemGenerationOf: the generation a renewal item is about, read back from the server\'s title', () => {
  it('reads n from either prefix, and nothing from another session\'s or a malformed title', () => {
    expect(renewalItemGenerationOf('lane-a', `${renewalItemPrefix('lane-a', 2)}: probes failed twice`)).toBe(2);
    expect(renewalItemGenerationOf('lane-a', `${renewalItemPrefix('lane-a', 17, 'kill-failed')}: x`)).toBe(17);
    expect(renewalItemGenerationOf('lane-ab', `${renewalItemPrefix('lane-a', 2)}: x`)).toBeNull();
    expect(renewalItemGenerationOf('lane-a', `${renewalItemPrefix('lane-ab', 2)}: x`)).toBeNull();
    expect(renewalItemGenerationOf('lane-a', 'Renewal of lane-a (generation 02) degraded: x')).toBeNull();
    expect(renewalItemGenerationOf('lane-a', 'Renewal of lane-a (generation 2) went sideways: x')).toBeNull();
  });
});

describe('identityPathUuid (L1)', () => {
  it('identityPathUuid: only an opted-in door takes the measured uuid; a null binding and an empty measure stay', () => {
    expect(identityPathUuid('u-1', 'u-2', false)).toBe('u-1');
    expect(identityPathUuid('u-1', 'u-2', true)).toBe('u-2');
    expect(identityPathUuid(null, 'u-2', true)).toBeNull();
    expect(identityPathUuid('u-1', '', true)).toBe('u-1');
    expect(identityPathUuid('u-1', null, true)).toBe('u-1');
  });
});

describe('strandedRaisesAt (L1): a binding left behind raises its item only once the walk the pass reads has ended', () => {
  it('is true for active and degraded and for no other state', () => {
    expect(GENERATION_STATES.filter((s) => strandedRaisesAt(s)).sort()).toEqual(['active', 'degraded']);
  });
});

describe('provesConversation (L1): probing to active, and the late proof out of degraded, prove a renewed conversation', () => {
  it('is true for probing -> active and degraded -> active, and for no other pair', () => {
    const yes = GENERATION_STATES.flatMap((from) => GENERATION_STATES.filter((to) => provesConversation(from, to)).map((to) => `${from}->${to}`));
    expect(yes.sort()).toEqual(['degraded->active', 'probing->active']);
  });
});

describe('rebindIncarnationInTx: the one rebind writer\'s invariants', () => {
  it('moves the binding, writes one coordinator event naming the old uuid and the cause, and the old conversation owns nothing', () => {
    const s = store();
    mint(s, 'prog-a', 'lane-a', 'u-1');
    expect(rebind(s, 'prog-a', 'u-1', 'u-2')).toEqual({ ok: true, changed: true });
    expect(s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinator: 'lane-a', coordinatorUuid: 'u-2' });
    const ev = s.db.prepare("SELECT session, sessionUuid, detail FROM programme_events WHERE program = 'prog-a' AND edge = 'coordinator' ORDER BY id DESC LIMIT 1")
      .get() as { session: string; sessionUuid: string; detail: string };
    expect(ev).toMatchObject({ session: 'lane-a', sessionUuid: 'u-2' });
    expect(JSON.parse(ev.detail)).toEqual({ item: 1, fromUuid: 'u-1', from: 'lane-a', to: 'lane-a' });
    expect(s.claimsProgramme('lane-a', 'prog-a', 'u-1')).toBe(false);
  });
  it('compare-and-set: a binding no longer on (session, fromUuid) is `binding-moved`, and nothing is written', () => {
    const s = store();
    mint(s, 'prog-a', 'lane-b', 'u-1');
    expect(rebind(s, 'prog-a', 'u-1', 'u-2')).toEqual({ ok: false, kind: 'binding-moved', by: 'prog-a' });
    mint(s, 'prog-c', 'lane-a', 'u-9');
    expect(rebind(s, 'prog-c', 'u-1', 'u-2')).toEqual({ ok: false, kind: 'binding-moved', by: 'prog-c' });
    expect(s.programmeLifecycleRow('prog-c')).toMatchObject({ coordinatorUuid: 'u-9' });
  });
  it('the heir rung: a new conversation that already owns another live programme is refused, naming it', () => {
    const s = store();
    mint(s, 'prog-a', 'lane-a', 'u-1');
    mint(s, 'prog-b', 'lane-a', 'u-2');
    expect(rebind(s, 'prog-a', 'u-1', 'u-2')).toEqual({ ok: false, kind: 'owns-another-programme', by: 'prog-b' });
    expect(s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-1' });
  });
  it('the heir rung: a session that claims an open run in a programme it does not own (a conflict\'s party) is refused, naming it', () => {
    const s = store();
    mint(s, 'prog-a', 'lane-a', 'u-1');
    mint(s, 'prog-x', 'lane-b', 'u-b');
    s.db.prepare("INSERT INTO runs (program, wave, project, state, claimedBy, openedAt, kind) VALUES ('prog-x', 1, 'project-a', 'working', 'lane-a', 1, 'work')").run();
    expect(rebind(s, 'prog-a', 'u-1', 'u-2')).toEqual({ ok: false, kind: 'owns-another-programme', by: 'prog-x' });
    expect(s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-1' });
  });
  it('the new conversation\'s unfiled placeholder is withdrawn first, so the one-per-coordinator index never fires', () => {
    const s = store();
    mint(s, 'prog-a', 'lane-a', 'u-1');
    tx(s.db, () => lifecycle.mintInTx(s.db, { slug: 'p-abc', title: 'p-abc', state: 'active', placeholder: 'unfiled', actor: OP, why: 'spawn',
      coordinator: { session: 'lane-a', uuid: 'u-2' } }, 1));
    expect(rebind(s, 'prog-a', 'u-1', 'u-2')).toEqual({ ok: true, changed: true });
    expect(s.programmeLifecycleRow('p-abc')).toMatchObject({ placeholder: 'withdrawn', coordinator: null });
  });
});

describe('CoordStore#tickWithMail: the in-transaction guard on the item\'s origin', () => {
  it('a look-alike item raised by its coordinator, handed the renewal reading anyway, moves nothing', () => {
    const s = store();
    mint(s, 'prog-a', 'lane-a', 'u-1');
    const id = s.raiseItem({ program: 'prog-a', runId: null, raisedBy: 'lane-a', kind: 'do', title: 'Renewal of lane-a (generation 2) degraded: x',
      why: 'w', how: ['h'], options: null, neededBy: 'soon', soonLabel: RENEWAL_ITEM_SOON_LABEL, secretSlot: null }, 1, 'coordinator');
    const INC = { kind: 'measured' as const, incarnation: 'inc-1' };
    const r = s.tickWithMail(id, null, 2, () => null, { registry: { kind: 'measured', uuid: 'u-2' }, registryIncarnation: INC, actor: OP });
    expect(r).toMatchObject({ ok: true });
    expect('rebound' in r).toBe(false);
    expect(s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-1' });
  });
});
