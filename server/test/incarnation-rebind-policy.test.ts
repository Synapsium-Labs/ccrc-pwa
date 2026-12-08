// A renewed coordinator keeps its programme (D-TBD-coordinator-rebind-after-renewal): the policy (L1), the go-live predicate
// (L1) and the one rebind writer's own invariants (`programmeLifecycleStore.ts#rebindIncarnationInTx`), over a real coord.db.
import { describe, it, expect, afterEach } from 'vitest';
import path from 'node:path';
import { openCoordDb, tx } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import * as lifecycle from '../src/coord/programmeLifecycleStore.js';
import { decideIncarnationRebind, identityPathUuid } from '../src/coord/incarnationRebindPolicy.js';
import { provesConversation } from '../src/continuity/generationMachine.js';
import { GENERATION_STATES } from '../../shared/continuity.js';
import { RENEWAL_ITEM_SOON_LABEL } from '../src/continuity/renewalFeed.js';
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
  it('refuses an unmeasured registry and a missing row as two words, and moves nothing', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'unmeasured', detail: 'd' }, bound, proof: { kind: 'operator' } }))
      .toEqual({ kind: 'refuse', why: 'registry-unmeasurable', detail: 'd' });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'absent' }, bound, proof: { kind: 'operator' } }))
      .toMatchObject({ kind: 'refuse', why: 'not-in-registry' });
  });
  it('binds the registry\'s uuid: the operator\'s proof moves every stale binding of the session', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'measured', uuid: 'u-2' }, bound, proof: { kind: 'operator' } }))
      .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
  });
  it('leaves a current binding and a migration-seeded null binding alone', () => {
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'measured', uuid: 'u-1' }, bound, proof: { kind: 'operator' } }))
      .toEqual({ kind: 'none', why: 'current' });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'measured', uuid: 'u-2' }, bound: [{ slug: 'prog-a', uuid: null }],
      proof: { kind: 'operator' } })).toEqual({ kind: 'none', why: 'current' });
  });
  it('a proven generation: the registry must name its conversation, and only a binding on an earlier conversation moves', () => {
    const proof = (earlier: string[]) => ({ kind: 'proven-generation' as const, conversation: 'u-2', earlier });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'measured', uuid: 'u-3' }, bound, proof: proof(['u-1']) }))
      .toMatchObject({ kind: 'refuse', why: 'registry-names-another-conversation' });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'measured', uuid: 'u-2' }, bound, proof: proof([]) }))
      .toEqual({ kind: 'none', why: 'not-in-lineage' });
    expect(decideIncarnationRebind({ session: 'lane-a', registry: { kind: 'measured', uuid: 'u-2' }, bound, proof: proof(['u-0', 'u-1']) }))
      .toEqual({ kind: 'rebind', toUuid: 'u-2', moves: [{ slug: 'prog-a', fromUuid: 'u-1' }] });
  });
  it('identityPathUuid: only an opted-in door takes the measured uuid; a null binding and an empty measure stay', () => {
    expect(identityPathUuid('u-1', 'u-2', false)).toBe('u-1');
    expect(identityPathUuid('u-1', 'u-2', true)).toBe('u-2');
    expect(identityPathUuid(null, 'u-2', true)).toBeNull();
    expect(identityPathUuid('u-1', '', true)).toBe('u-1');
    expect(identityPathUuid('u-1', null, true)).toBe('u-1');
  });
});

describe('provesConversation (L1): only probing to active proves a renewed conversation', () => {
  it('is true for probing -> active and for no other pair', () => {
    const yes = GENERATION_STATES.flatMap((from) => GENERATION_STATES.filter((to) => provesConversation(from, to)).map((to) => `${from}->${to}`));
    expect(yes).toEqual(['probing->active']);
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
    const r = s.tickWithMail(id, null, 2, () => null, { registry: { kind: 'measured', uuid: 'u-2' } });
    expect(r).toMatchObject({ ok: true });
    expect('rebound' in r).toBe(false);
    expect(s.programmeLifecycleRow('prog-a')).toMatchObject({ coordinatorUuid: 'u-1' });
  });
});
