// Retire turns the start consent off in every state (Overlord spec §3.2.1, C84; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Task 7), through `DELETE /api/overlord/designate` over the rig of
// `overlordConsentRig.ts`. Each case from a consent `on`: one `off` record, appended in a transaction of its own BEFORE the
// designation's retire, and the designation's answer as before, with `consent: 'off'` beside it. Then the unconfirmed consent
// (Retire records the operator's no), the no-op, and a body bound under a consent already off. One arm writes nothing: while the
// journal answers row-only and no consent row stands, the consent's writer writes no row (review 4831 F2), so the answer carries
// no consent field (review 4869 A2 and A4: pinned on a live designation and on the fresh box).
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { consentMoves, consentRig, consentRow, GEN, OPERATOR, type ConsentRig } from './overlordConsentRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const rigs: ConsentRig[] = [];
afterEach(async () => { for (const r of rigs.splice(0)) await r.close(); });
afterAll(() => removeTmpFixtures());
const rig = async (): Promise<ConsentRig> => { const r = await consentRig(); rigs.push(r); return r; };

const NOW = 1_800_000_000_000;
const A = 'overlord-quiet-otter';
const SET = { pools: ['pool-a'], untagged: false };
const ON = { state: 'on', model: 'opus', accountPools: SET, lanes: ['continuity'] };
const retire = (r: ConsentRig) => r.app.inject({ method: 'DELETE', url: '/api/overlord/designate' });
const turnOn = async (r: ConsentRig): Promise<void> => {
  expect((await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: ON })).statusCode).toBe(200);
};
const designate = (r: ConsentRig): void => {
  expect(r.coord.designatePending(r.journal, { sessionId: A, deadlineAt: NOW + 60_000, model: 'opus', accountPools: SET, actor: OPERATOR, at: NOW, opKey: 'op-d' }))
    .toEqual({ ok: true, changed: true });
};
/** The kinds the journal saw after `from`, in order. */
const kindsAfter = (r: ConsentRig, from: number): string[] => r.journal.seen.slice(from).map((m) => m.kind);

const STATES: Record<string, (r: ConsentRig) => void> = {
  'nothing bound, no row': () => {},
  'nothing bound, a retired row': (r) => { designate(r); r.coord.goLive(r.journal, A, GEN, NOW + 1); r.coord.retire(r.journal, { actor: OPERATOR, at: NOW + 2, opKey: 'op-r' }); },
  pending: (r) => designate(r),
  live: (r) => { designate(r); expect(r.coord.goLive(r.journal, A, GEN, NOW + 1)).toMatchObject({ ok: true }); },
  failed: (r) => { designate(r); expect(r.coord.failPending(A, 'create-failed', NOW + 1, true)).toMatchObject({ ok: true }); },
};

describe('Retire turns an on consent off, whatever the designation (Task 7)', () => {
  for (const [name, setUp] of Object.entries(STATES)) {
    it(`${name}: one off record before the designation's retire; the consent reads off`, async () => {
      const r = await rig();
      setUp(r);
      await turnOn(r);
      const from = r.journal.seen.length;
      const res = await retire(r);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ ok: true, consent: 'off' });
      const after = kindsAfter(r, from);
      expect(after[0]).toBe('authority-consent');
      expect(after.filter((k) => k === 'authority-consent')).toHaveLength(1);
      expect(consentMoves(r).at(-1)).toMatchObject({ state: 'off', modelClass: 'opus', accountSet: SET, lanes: ['continuity'] });
      expect(r.coord.consentRead()).toMatchObject({ word: 'off' });
      if (name === 'live') expect(after).toEqual(['authority-consent', 'authority-retire']);
    });
  }

  it('the designation\'s answer is as before, with the consent beside it (live: term raised, body stopped)', async () => {
    const r = await rig();
    STATES['live']!(r);
    await turnOn(r);
    expect((await retire(r)).json()).toEqual({ ok: true, changed: true, term: 2, stopped: [A], owed: [], consent: 'off' });
  });
});

describe('the other consent states (Task 7)', () => {
  it('unconfirmed with nothing bound appends off: Retire records the operator\'s no', async () => {
    const r = await rig();
    expect(r.coord.consentRead()).toMatchObject({ word: 'unconfirmed', why: 'never' });
    expect((await retire(r)).json()).toEqual({ ok: true, changed: false, consent: 'off' });
    expect(consentMoves(r)).toHaveLength(1);
    expect(consentRow(r)).toMatchObject({ state: 'off' });
  });

  it('held (unconfirmed after a foreign boot) appends off too', async () => {
    const r = await rig();
    await turnOn(r);
    r.db.prepare('INSERT INTO overlord_autostart (id, heldOpKey, lanesSpent, updatedAt) VALUES (1, ?, \'[]\', 1)').run(consentRow(r)!['opKey'] as string);
    const from = consentMoves(r).length;
    await retire(r);
    expect(consentMoves(r).slice(from).map((m) => (m as { state: string }).state)).toEqual(['off']);
  });

  it('already off, nothing bound or pending: the no-op, writing nothing and appending nothing', async () => {
    const r = await rig();
    await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: { state: 'off' } });
    const row = consentRow(r);
    const seen = r.journal.seen.length;
    expect((await retire(r)).json()).toEqual({ ok: true, changed: false });
    expect(r.journal.seen).toHaveLength(seen);
    expect(consentRow(r)).toEqual(row);
  });

  it('already off with a body bound: retires the body and appends no consent record', async () => {
    const r = await rig();
    await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: { state: 'off' } });
    STATES['live']!(r);
    const from = r.journal.seen.length;
    const res = await retire(r);
    expect(res.json()).toMatchObject({ ok: true, changed: true });
    expect(res.json()).not.toHaveProperty('consent');
    expect(kindsAfter(r, from)).toEqual(['authority-retire']);
  });

  it('a refused consent write still lets the retire go on, and the answer names it', async () => {
    const r = await rig();
    await turnOn(r);
    STATES['live']!(r);
    const real = r.journal.appendInTx.bind(r.journal);
    r.journal.appendInTx = (db, entry) => (entry.kind === 'authority-consent'
      ? { ok: false, error: 'journal-append', detail: 'refused for the test' } : real(db, entry));
    const res = await retire(r);
    expect(res.json()).toMatchObject({ ok: true, changed: true, consent: { refused: 'journal-append' } });
    expect(r.coord.designationRead()).toMatchObject({ kind: 'not-designated' });
  });

  // Review 4831 F2: the journal not coherent (a narrowing answered row-only) on a box with no consent row. The consent write
  // writes nothing, as the keep arm does, so the answer carries no consent field and no row appears.
  it('a row-only consent write with no consent row writes nothing: the answer is the keep arm\'s', async () => {
    const r = await rig();
    STATES['live']!(r);
    const real = r.journal.appendInTx.bind(r.journal);
    r.journal.appendInTx = (db, entry) => (entry.kind === 'authority-consent'
      ? { ok: true, kind: 'row-only', state: { kind: 'unmeasured', why: 'journal' } } : real(db, entry));
    const res = await retire(r);
    expect(res.json()).toMatchObject({ ok: true, changed: true });
    expect(res.json()).not.toHaveProperty('consent');
    expect(consentRow(r)).toBeUndefined();
    expect(r.coord.designationRead()).toMatchObject({ kind: 'not-designated' });
  });

  // Review 4869 A4: the same arm on the fresh box F2 described, nothing bound and no designation row: the answer is the no-op's,
  // with no consent field, and neither table gains a row.
  it('a row-only consent write on the fresh box (nothing bound, no row) answers changed false, no consent field, no row', async () => {
    const r = await rig();
    STATES['nothing bound, no row']!(r);
    const real = r.journal.appendInTx.bind(r.journal);
    r.journal.appendInTx = (db, entry) => (entry.kind === 'authority-consent'
      ? { ok: true, kind: 'row-only', state: { kind: 'unmeasured', why: 'journal' } } : real(db, entry));
    const res = await retire(r);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true, changed: false });
    expect(consentRow(r)).toBeUndefined();
    expect(r.coord.designationRead()).toEqual({ kind: 'not-designated', row: null });
  });
});
