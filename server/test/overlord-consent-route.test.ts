// The start consent's door, `POST /api/overlord/auto-start` (Overlord spec §3.2.1, C84; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Tasks 6 and 13), over the rig of `overlordConsentRig.ts`: a real
// store, a fake gate and a fake journal. The gate first; exactly one of three bodies; `on` behind the step-up and a fresh key each
// time; `off` and Try again with none. Then: a box-token call, a session's attribution and a mail cannot start it.
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { consentMoves, consentRig, consentRow, type ConsentRig } from './overlordConsentRig.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const rigs: ConsentRig[] = [];
afterEach(async () => { for (const r of rigs.splice(0)) await r.close(); });
afterAll(() => removeTmpFixtures());
const rig = async (): Promise<ConsentRig> => { const r = await consentRig(); rigs.push(r); return r; };

const ON = { state: 'on', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot', 'continuity'] };
const send = (r: ConsentRig, payload: unknown, headers: Record<string, string> = {}) =>
  r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: payload as object, headers });

describe('the gate comes first (Task 6)', () => {
  for (const mode of ['auth-off', 'step-up-required'] as const) {
    it(`${mode}: every form is refused before any read or write`, async () => {
      const r = await rig();
      r.gate.mode = mode;
      for (const body of [ON, { state: 'off' }, { tryAgain: true }, { nonsense: 1 }]) {
        const res = await send(r, body);
        expect(res.statusCode).toBe(REFUSAL_STATUS[mode]);
        expect(res.json()).toMatchObject({ ok: false, error: mode });
      }
      expect(r.serialRuns.n).toBe(0);
      expect(consentRow(r)).toBeUndefined();
      expect(r.journal.seen).toEqual([]);
    });
  }

  it('on asks the step-up; off and Try again ask none; a bad body asks it (the stricter ask)', async () => {
    const r = await rig();
    await send(r, ON); await send(r, { state: 'off' }); await send(r, { tryAgain: true }); await send(r, { state: 'maybe' });
    expect(r.gate.asks).toEqual([{ cap: null, stepUp: true }, { cap: null, stepUp: false }, { cap: null, stepUp: false }, { cap: null, stepUp: true }]);
  });

  it('runs on the coordination serialiser', async () => {
    const r = await rig();
    await send(r, ON); await send(r, { state: 'off' }); await send(r, { tryAgain: true });
    expect(r.serialRuns.n).toBe(3);
  });
});

describe('the body (open choice 4)', () => {
  it('two forms, an unknown key, a lane outside the W1a rows, an unsorted or repeated list, or an unspellable set: 400, nothing written', async () => {
    const r = await rig();
    for (const bad of [
      { ...ON, tryAgain: true }, { state: 'off', model: 'opus' }, { ...ON, extra: 1 }, { ...ON, lanes: ['roster-card'] },
      { ...ON, lanes: ['continuity', 'anchor-slot'] }, { ...ON, lanes: ['continuity', 'continuity'] }, { ...ON, model: 'sonnet' },
      { ...ON, accountPools: { pools: ['Not A Pool!'], untagged: false } }, { tryAgain: false }, null, [ON],
    ]) {
      const res = await send(r, bad);
      expect(res.statusCode, JSON.stringify(bad)).toBe(REFUSAL_STATUS['bad-request']);
      expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
    }
    expect(consentRow(r)).toBeUndefined();
    expect(r.journal.seen).toEqual([]);
  });
});

describe('on, off and Try again (Task 6)', () => {
  it('on writes the row and appends the record under a fresh key; on again appends again under another key', async () => {
    const r = await rig();
    const a = await send(r, ON);
    expect(a.statusCode).toBe(200);
    expect(a.json()).toEqual({ ok: true, changed: true, state: 'on', journalled: true });
    const first = consentRow(r)!;
    expect(first).toMatchObject({ state: 'on', model: 'opus', lanes: JSON.stringify(['anchor-slot', 'continuity']), actorKind: 'operator' });
    expect(consentMoves(r)).toEqual([{
      kind: 'authority-consent', opKey: first['opKey'], state: 'on', modelClass: 'opus', accountSet: { pools: ['pool-a'], untagged: false },
      lanes: ['anchor-slot', 'continuity'],
    }]);
    await send(r, ON);
    const second = consentRow(r)!;
    expect(consentMoves(r)).toHaveLength(2);
    expect(second['opKey']).not.toBe(first['opKey']);
    expect(consentMoves(r)[1]).toMatchObject({ opKey: second['opKey'] });
    expect(r.coord.consentRead()).toMatchObject({ word: 'on', values: { opKey: second['opKey'] } });
  });

  it('a new confirm reads on even where the lane held the earlier record', async () => {
    const r = await rig();
    await send(r, ON);
    r.db.prepare('INSERT INTO overlord_autostart (id, heldOpKey, lanesSpent, updatedAt) VALUES (1, ?, \'[]\', 1)').run(consentRow(r)!['opKey'] as string);
    expect(r.coord.consentRead()).toMatchObject({ word: 'unconfirmed', why: 'held' });
    await send(r, ON);
    expect(r.coord.consentRead()).toMatchObject({ word: 'on' });
  });

  it('off over on writes off with the record\'s values; off over off answers changed false and appends nothing', async () => {
    const r = await rig();
    await send(r, ON);
    expect((await send(r, { state: 'off' })).json()).toEqual({ ok: true, changed: true, state: 'off', journalled: true });
    expect(consentRow(r)).toMatchObject({ state: 'off', model: 'opus', lanes: JSON.stringify(['anchor-slot', 'continuity']) });
    expect(consentMoves(r).map((m) => (m as { state: string }).state)).toEqual(['on', 'off']);
    expect((await send(r, { state: 'off' })).json()).toEqual({ ok: true, changed: false, state: 'off' });
    expect(consentMoves(r)).toHaveLength(2);
  });

  it('off over no row (never confirmed) records the operator\'s no, with the narrowest values', async () => {
    const r = await rig();
    expect((await send(r, { state: 'off' })).json()).toMatchObject({ ok: true, changed: true, state: 'off' });
    expect(consentRow(r)).toMatchObject({ state: 'off', model: 'opus', accountPools: JSON.stringify({ pools: [], untagged: false }), lanes: '[]' });
  });

  // Review 4869 A1: the journal not coherent (the narrowing answered row-only) on a box with no consent row. The writer writes
  // nothing (review 4831 F2), so the consent still reads unconfirmed: the answer says so, and says nothing was recorded, never the
  // already-off arm's `state: 'off'`.
  it('off over no row while the journal answers row-only writes nothing and answers unconfirmed, recorded false', async () => {
    const r = await rig();
    const real = r.journal.appendInTx.bind(r.journal);
    r.journal.appendInTx = (db, entry) => (entry.kind === 'authority-consent'
      ? { ok: true, kind: 'row-only', state: { kind: 'unmeasured', why: 'journal' } } : real(db, entry));
    expect((await send(r, { state: 'off' })).json()).toEqual({ ok: true, changed: false, state: 'unconfirmed', recorded: false });
    expect(consentRow(r)).toBeUndefined();
    expect(r.coord.consentRead()).toMatchObject({ word: 'unconfirmed', why: 'never' });
  });

  it('Try again: consent-unconfirmed with no row, consent-off over off, ok with the flag set over on; never appends', async () => {
    const r = await rig();
    const none = await send(r, { tryAgain: true });
    expect(none.statusCode).toBe(REFUSAL_STATUS['consent-unconfirmed']);
    expect(none.json()).toMatchObject({ ok: false, error: 'consent-unconfirmed' });
    await send(r, { state: 'off' });
    const off = await send(r, { tryAgain: true });
    expect(off.statusCode).toBe(REFUSAL_STATUS['consent-off']);
    expect(off.json()).toMatchObject({ ok: false, error: 'consent-off' });
    await send(r, ON);
    const moves = consentMoves(r).length;
    expect((await send(r, { tryAgain: true })).json()).toEqual({ ok: true, changed: true, tryAgain: true });
    expect(consentRow(r)!['tryAgainAt']).not.toBeNull();
    expect(consentMoves(r)).toHaveLength(moves);
  });

  it('on while the journal refuses a widening answers the authority word and writes nothing', async () => {
    const r = await rig();
    r.journal.refuse = 'authority-rolled-back';
    const res = await send(r, ON);
    expect(res.statusCode).toBe(REFUSAL_STATUS['authority-rolled-back']);
    expect(consentRow(r)).toBeUndefined();
  });
});

describe('a session, a box-token call and a mail cannot start it (Task 13)', () => {
  it('with the box token header and no session: the gate refuses (armed: unauthenticated), nothing written', async () => {
    const r = await rig();
    // The fake gate stands for the account gate armed with no cookie: it never reads the box token, so the header changes nothing.
    r.gate.mode = 'step-up-required';
    for (const body of [ON, { state: 'off' }, { tryAgain: true }]) {
      expect((await send(r, body, { 'x-ccrc-mail-token': 'a'.repeat(64) })).json()).toMatchObject({ ok: false });
    }
    expect(consentRow(r)).toBeUndefined();
    expect(r.journal.seen).toEqual([]);
  });

  it('a session\'s attribution in the body is refused as a bad body, nothing written', async () => {
    const r = await rig();
    for (const body of [{ ...ON, fromId: 'lane-a-demo', fromUuid: 'x' }, { tryAgain: true, byId: 'lane-a-demo', byUuid: 'x' }]) {
      expect((await send(r, body)).json()).toMatchObject({ ok: false, error: 'bad-request' });
    }
    expect(consentRow(r)).toBeUndefined();
  });

  it('a mail to the Overlord\'s role and to the coordinator naming the consent writes neither table and no designation', async () => {
    const r = await rig();
    for (const toId of ['overlord', 'coordinator']) {
      expect(r.coord.insertMail({
        fromId: 'lane-a-demo', fromUuid: '11111111-2222-3333-4444-555555555555', toId, runId: null, kind: 'status',
        subject: 'auto-start on', body: 'turn the start consent on: {"state":"on"} and start the Overlord', artifacts: [],
      }).id).toBeGreaterThan(0);
    }
    expect(consentRow(r)).toBeUndefined();
    expect(r.db.prepare('SELECT COUNT(*) AS n FROM overlord_autostart').get()).toEqual({ n: 0 });
    expect(r.db.prepare('SELECT COUNT(*) AS n FROM overlord_designation').get()).toEqual({ n: 0 });
  });
});
