// The start consent's wire (Overlord auto-start PR 4, plan `docs/superpowers/plans/2026-12-05-overlord-auto-start-pr4.md` Tasks 1 to 3;
// D-9424, D-9428, D-9429). Three halves: the designate body's `lanes` parser (L0), the four pure deciders of
// `overlordConsent.ts` (the cases of `sim/consentWireSets.ts` run against the real module), and the designation read's `consent`
// answer over the rig of `overlordConsentRig.ts` (a real store, a fake gate and journal, fixture db only).
import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { parseDesignateBody } from '../../shared/overlord-designation.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import type { ConsentAnswer } from '../../shared/overlord-consent.js';
import * as consentModule from '../src/coord/overlordConsent.js';
import { consentWireOf } from '../src/coord/overlordConsent.js';
import { consentRig, GEN, OPERATOR, type ConsentRig } from './overlordConsentRig.js';
import {
  consentProposalOfCases, consentStartValuesOfCases, consentStartsWithOfCases, consentWireOfCases,
} from './sim/consentWireSets.js';
import { SET_AB } from './sim/designationSets.js';
import { removeTmpFixtures } from './tmpHelpers.js';

const POOLS = { pools: ['pool-a'], untagged: false };

describe('DesignateBody.lanes (Task 1, D-9429)', () => {
  it('an absent lanes parses as absent, never []', () => {
    const p = parseDesignateBody({ model: 'opus', accountPools: POOLS });
    expect(p).toEqual({ model: 'opus', accountPools: POOLS });
    expect(p !== null && 'lanes' in p).toBe(false);
  });
  it('a canonical lanes list parses, and an empty one is a list of its own', () => {
    expect(parseDesignateBody({ model: 'opus', accountPools: POOLS, lanes: ['anchor-slot', 'continuity'] })).toEqual({ model: 'opus', accountPools: POOLS, lanes: ['anchor-slot', 'continuity'] });
    expect(parseDesignateBody({ model: 'opus', accountPools: POOLS, lanes: [] })).toEqual({ model: 'opus', accountPools: POOLS, lanes: [] });
  });
  it('a non-canonical lanes list is refused: unsorted, repeated, unknown, not a list', () => {
    for (const lanes of [['continuity', 'anchor-slot'], ['continuity', 'continuity'], ['roster-card'], 'continuity', null, [1]]) {
      expect(parseDesignateBody({ model: 'opus', accountPools: POOLS, lanes }), JSON.stringify(lanes)).toBeNull();
    }
  });
  it('another key beside lanes is refused', () => {
    expect(parseDesignateBody({ model: 'opus', accountPools: POOLS, lanes: [], extra: 1 })).toBeNull();
    expect(parseDesignateBody({ model: 'opus', accountPools: POOLS, extra: 1 })).toBeNull();
  });
});

describe('the consent deciders (Task 2)', () => {
  const groups = {
    consentStartValuesOf: consentStartValuesOfCases, consentWireOf: consentWireOfCases,
    consentProposalOf: consentProposalOfCases, consentStartsWithOf: consentStartsWithOfCases,
  };
  for (const [name, cases] of Object.entries(groups)) {
    describe(name, () => {
      for (const [title, run] of Object.entries(cases(consentModule))) it(title, async () => { await run(); });
    });
  }
});

// ── the route (Task 3) ──────────────────────────────────────────────────────────────────────────────────────────────────

const rigs: ConsentRig[] = [];
afterEach(async () => { for (const r of rigs.splice(0)) await r.close(); });
afterAll(() => removeTmpFixtures());
const rig = async (): Promise<ConsentRig> => { const r = await consentRig(); rigs.push(r); return r; };

const ON = { state: 'on', model: 'fable', accountPools: { pools: ['pool-b'], untagged: false }, lanes: ['anchor-slot', 'continuity'] };
const getDesignation = (r: ConsentRig) => r.app.inject({ method: 'GET', url: '/api/overlord/designation' });
const consentOf = async (r: ConsentRig): Promise<ConsentAnswer> => ((await getDesignation(r)).json() as { consent: ConsentAnswer }).consent;
const confirm = (r: ConsentRig, body: unknown = ON) => r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: body as object });
/** A live designation row, through the writers' own doors. */
function makeLive(r: ConsentRig, over: { model?: 'opus' | 'fable'; set?: typeof SET_AB } = {}): void {
  const sessionId = 'project-a-overlord';
  expect(r.coord.designatePending(r.journal, { sessionId, deadlineAt: 9e12, model: over.model ?? 'opus', accountPools: over.set ?? SET_AB, actor: OPERATOR, at: 1_000, opKey: 'op-live' })).toMatchObject({ ok: true });
  expect(r.coord.goLive(r.journal, sessionId, GEN, 1_100)).toMatchObject({ ok: true });
}
const PROPOSAL_A_B = { model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } };

describe('GET /api/overlord/designation answers the consent (Task 3, D-9424)', () => {
  it('no row, a fresh box: unconfirmed never, the proposal, and the proposal as what starts', async () => {
    const r = await rig();
    const res = await getDesignation(r);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ok: true, designation: null,
      consent: { read: { word: 'unconfirmed', why: 'never' }, proposal: PROPOSAL_A_B, startsWith: { ...PROPOSAL_A_B, from: 'proposal' } },
    });
  });

  it('a live row: the consent rides beside it and what starts is the row\'s own', async () => {
    const r = await rig();
    makeLive(r);
    const body = (await getDesignation(r)).json() as { designation: unknown; consent: ConsentAnswer };
    expect(body.designation).not.toBeNull();
    expect(body.consent).toEqual({
      read: { word: 'unconfirmed', why: 'never' }, proposal: PROPOSAL_A_B, startsWith: { model: 'opus', accountPools: SET_AB, from: 'row' },
    });
  });

  it('the consent on: its values without the key, no Try again waiting, and what starts is the consent\'s', async () => {
    const r = await rig();
    expect((await confirm(r)).statusCode).toBe(200);
    const c = await consentOf(r);
    expect(c.read).toEqual({ word: 'on', values: { model: 'fable', accountPools: ON.accountPools, lanes: ON.lanes }, tryAgainPending: false });
    expect(c.startsWith).toEqual({ model: 'fable', accountPools: ON.accountPools, from: 'consent' });
    expect(JSON.stringify(c)).not.toContain('opKey');
  });

  it('a Try again waiting reads pending', async () => {
    const r = await rig();
    await confirm(r);
    await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: { tryAgain: true } });
    expect((await consentOf(r)).read).toMatchObject({ word: 'on', tryAgainPending: true });
  });

  it('the consent off: its values, and the proposal is what would start', async () => {
    const r = await rig();
    await confirm(r);
    await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: { state: 'off' } });
    const c = await consentOf(r);
    expect(c.read).toMatchObject({ word: 'off', values: { model: 'fable' } });
    expect(c.startsWith).toEqual({ ...PROPOSAL_A_B, from: 'proposal' });
  });

  it('the consent held: unconfirmed with its values, and what starts is the consent\'s', async () => {
    const r = await rig();
    await confirm(r);
    const row = r.db.prepare('SELECT opKey FROM overlord_consent').get() as { opKey: string };
    r.db.prepare("INSERT INTO overlord_autostart (id, heldOpKey, lanesSpent, updatedAt) VALUES (1, ?, '[]', 1)").run(row.opKey);
    const c = await consentOf(r);
    expect(c.read).toEqual({ word: 'unconfirmed', why: 'held', values: { model: 'fable', accountPools: ON.accountPools, lanes: ON.lanes } });
    expect(c.startsWith).toMatchObject({ from: 'consent', model: 'fable' });
  });

  it('an unreadable consent reads unmeasured on both arms, and the designation still answers', async () => {
    const r = await rig();
    r.coord.consentRead = () => ({ word: 'unmeasured', detail: 'the consent row could not be read' });
    const noRow = (await getDesignation(r)).json() as { ok: boolean; designation: unknown; consent: ConsentAnswer };
    expect(noRow).toMatchObject({ ok: true, designation: null });
    expect(noRow.consent.read).toEqual({ word: 'unmeasured', detail: 'the consent row could not be read' });
    expect(noRow.consent.startsWith).toEqual({ ...PROPOSAL_A_B, from: 'proposal' });
    makeLive(r);
    const row = (await getDesignation(r)).json() as { designation: unknown; consent: ConsentAnswer };
    expect(row.designation).not.toBeNull();
    expect(row.consent.read).toMatchObject({ word: 'unmeasured' });
    expect(row.consent.startsWith).toMatchObject({ from: 'row' });
  });

  it('a consent read that throws is unmeasured too, never a refusal', async () => {
    const r = await rig();
    r.coord.consentRead = () => { throw new Error('SQLITE_BUSY: locked'); };
    const res = await getDesignation(r);
    expect(res.statusCode).toBe(200);
    expect((res.json() as { consent: ConsentAnswer }).consent.read).toMatchObject({ word: 'unmeasured', detail: expect.stringContaining('SQLITE_BUSY') });
  });

  // C16's residual. With no row the read never read the account facts before, so a throwing read must not newly refuse it: the
  // designation (none) and the consent still answer, with no proposal. With a row the counts need the facts and an existing case
  // (`overlord-designate-route.test.ts`, "an unreadable fact read is 503 unavailable, never an empty list") pins the refusal, so
  // that arm keeps refusing `unavailable` as today and carries no proposal because it carries no answer.
  it('account facts that throw answer proposal null with no row, the designation and the consent still answered', async () => {
    const r = await rig();
    r.coord.accountPoolEdges = () => { throw new Error('edges unreadable'); };
    const res = await getDesignation(r);
    expect(res.statusCode).toBe(200);
    const noRow = res.json() as { ok: boolean; designation: unknown; consent: ConsentAnswer };
    expect(noRow).toMatchObject({ ok: true, designation: null });
    expect(noRow.consent.read).toEqual({ word: 'unconfirmed', why: 'never' });
    expect(noRow.consent.proposal).toBeNull();
    expect(noRow.consent.startsWith).toBeNull();
  });

  it('account facts that throw with a row refuse unavailable as today, never an empty list', async () => {
    const r = await rig();
    makeLive(r);
    r.coord.accountPoolEdges = () => { throw new Error('edges unreadable'); };
    const res = await getDesignation(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['unavailable']);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable', detail: 'edges unreadable' });
  });

  it('reads the account facts once for the counts and the proposal', async () => {
    const r = await rig();
    makeLive(r);
    let reads = 0;
    const real = r.coord.accountPoolEdges.bind(r.coord);
    r.coord.accountPoolEdges = () => { reads += 1; return real(); };
    const body = (await getDesignation(r)).json() as { accounts: unknown; consent: ConsentAnswer };
    expect(body.accounts).toBeDefined();
    expect(body.consent.proposal).not.toBeNull();
    expect(reads).toBe(1);
  });

  it('an unreadable designation still refuses unavailable, as today', async () => {
    const r = await rig();
    r.coord.designationRead = () => ({ kind: 'unmeasured', why: 'the row could not be read' });
    const res = await getDesignation(r);
    expect(res.statusCode).toBe(REFUSAL_STATUS['unavailable']);
    expect(res.json()).toMatchObject({ ok: false, error: 'unavailable' });
  });

  it('ConsentWire round-trips through the answer: what the route sends is what consentWireOf makes of the store\'s read', async () => {
    const r = await rig();
    expect((await consentOf(r)).read).toEqual(JSON.parse(JSON.stringify(consentWireOf(r.coord.consentRead()))));
    await confirm(r);
    expect((await consentOf(r)).read).toEqual(JSON.parse(JSON.stringify(consentWireOf(r.coord.consentRead()))));
    await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: { tryAgain: true } });
    expect((await consentOf(r)).read).toEqual(JSON.parse(JSON.stringify(consentWireOf(r.coord.consentRead()))));
    await r.app.inject({ method: 'POST', url: '/api/overlord/auto-start', payload: { state: 'off' } });
    expect((await consentOf(r)).read).toEqual(JSON.parse(JSON.stringify(consentWireOf(r.coord.consentRead()))));
  });
});
