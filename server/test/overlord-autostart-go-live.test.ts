// Go-live's consent re-check (Overlord spec §3.2.1, C83; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md`
// Task 6; D-9342, open choice 1 (a)). An attempt the start lane began (its pending actor is the consent actor's four columns)
// goes live only while the start consent reads `on`; otherwise it ends `consent-off` in go-live's own transaction, its stop owed,
// with no `authority-designate` or `authority-rebind` record and no term. The operator's attempt goes live whatever the consent
// reads. Over a coord db opened through the real migrations; a counting appender stands in for the authority journal.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { designatePending, goLive, rebindPending, type AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import type { OverlordAuthorityMove } from '../src/coord/overlordAuthority.js';
import { consentRead, setConsent } from '../src/coord/overlordConsentStore.js';
import type { ConsentValues } from '../src/coord/overlordConsent.js';
import { goLiveConsentVerdict } from '../src/coord/overlordAutoStart.js';
import { attributionIdentity, CONSENT_LANE, serverActorOf } from '../src/auth/attributionIdentity.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const A = 'overlord-quiet-otter';
const B = 'overlord-brisk-heron';
const GEN = '11111111-2222-3333-4444-555555555555';
const SET = { pools: ['pool-a'], untagged: false };
const VALUES: ConsentValues = { opKey: 'op-consent-1', model: 'opus', accountPools: SET, lanes: [] };

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-golive-consent-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const APPENDED = { ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend;

/** One db, a counting journal, the operator, and the consent actor minted while the consent reads `on`. */
function setup() {
  const dir = path.join(mkTmp('ccrc-golive-consent-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  const moves: OverlordAuthorityMove[] = [];
  const journal: AuthorityAppender = { appendInTx: (_db: DatabaseSync, m: OverlordAuthorityMove) => { moves.push(m); return APPENDED; } } as unknown as AuthorityAppender;
  const id = attributionIdentity({
    attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
    consent: () => ({ read: consentRead(db), authority: { kind: 'coherent' } }),
  });
  const operator = id.operator(gateActorOf('operator-a', '0123456789abcdef'));
  expect(setConsent(db, journal, { write: { act: 'write', state: 'on', values: VALUES }, actor: operator, at: NOW })).toMatchObject({ ok: true });
  const actor = id.consent();
  expect(actor).not.toBeNull();
  const off = (): void => {
    expect(setConsent(db, journal, { write: { act: 'write', state: 'off', values: { ...VALUES, opKey: 'op-off' } }, actor: operator, at: NOW }))
      .toMatchObject({ ok: true });
  };
  moves.length = 0;
  return { db, journal, moves, operator, actor: actor!, off };
}
const rowOf = (db: DatabaseSync): Record<string, unknown> => db.prepare('SELECT * FROM overlord_designation').get() as Record<string, unknown>;
const des = (s: ReturnType<typeof setup>, actor: RecordedActor, sessionId = A) =>
  designatePending(s.db, s.journal, { sessionId, deadlineAt: NOW + 60_000, model: 'opus', accountPools: SET, actor, at: NOW, opKey: `op-${sessionId}` });

describe('go-live re-reads the start consent for a lane attempt (D-9342)', () => {
  it('a lane designate with the consent switched off fails consent-off: no record, no term, its stop owed', () => {
    const s = setup();
    expect(des(s, s.actor)).toEqual({ ok: true, changed: true });
    s.off();
    const termBefore = rowOf(s.db)['term'];
    s.moves.length = 0;
    expect(goLive(s.db, s.journal, A, GEN, NOW + 1)).toEqual({ ok: true, changed: true, failed: 'consent-off' });
    expect(s.moves.filter((m) => m.kind === 'authority-designate')).toEqual([]);
    expect(rowOf(s.db)).toMatchObject({ pendingId: null, sessionId: null, attemptId: A, attemptOutcome: 'consent-off', term: termBefore });
    expect(JSON.parse(String(rowOf(s.db)['stopsOwed']))).toContain(A);
  });

  it('a lane designate with the consent unreadable (unmeasured) fails consent-off too', () => {
    const s = setup();
    expect(des(s, s.actor)).toEqual({ ok: true, changed: true });
    s.db.exec("UPDATE overlord_consent SET accountPools = 'sideways'");
    expect(consentRead(s.db).word).toBe('unmeasured');
    expect(goLive(s.db, s.journal, A, GEN, NOW + 1)).toEqual({ ok: true, changed: true, failed: 'consent-off' });
    expect(rowOf(s.db)).toMatchObject({ pendingId: null, attemptOutcome: 'consent-off' });
  });

  it('a lane designate with the consent still on goes live as today', () => {
    const s = setup();
    expect(des(s, s.actor)).toEqual({ ok: true, changed: true });
    expect(goLive(s.db, s.journal, A, GEN, NOW + 1)).toMatchObject({ ok: true, changed: true, previous: null });
    expect(s.moves.map((m) => m.kind)).toContain('authority-designate');
    expect(rowOf(s.db)).toMatchObject({ sessionId: A, pendingId: null });
  });

  it('the operator\'s attempt goes live whatever the consent reads (open choice 1)', () => {
    const s = setup();
    s.off();
    expect(des(s, s.operator)).toEqual({ ok: true, changed: true });
    expect(goLive(s.db, s.journal, A, GEN, NOW + 1)).toMatchObject({ ok: true, changed: true, previous: null });
    expect(rowOf(s.db)).toMatchObject({ sessionId: A });
  });

  it('a lane rebind with the consent off fails consent-off: the binding stands, no authority-rebind record, the new body owed', () => {
    const s = setup();
    expect(des(s, s.operator)).toEqual({ ok: true, changed: true });
    expect(goLive(s.db, s.journal, A, GEN, NOW + 1)).toMatchObject({ ok: true, changed: true });
    expect(rebindPending(s.db, { sessionId: B, deadlineAt: NOW + 60_000, actor: s.actor, at: NOW + 2 })).toEqual({ ok: true, changed: true });
    s.off();
    const termBefore = rowOf(s.db)['term'];
    s.moves.length = 0;
    expect(goLive(s.db, s.journal, B, GEN, NOW + 3)).toEqual({ ok: true, changed: true, failed: 'consent-off' });
    expect(s.moves.filter((m) => m.kind === 'authority-rebind')).toEqual([]);
    expect(rowOf(s.db)).toMatchObject({ sessionId: A, pendingId: null, attemptId: B, attemptOutcome: 'consent-off', term: termBefore });
    expect(JSON.parse(String(rowOf(s.db)['stopsOwed']))).toEqual([B]);
  });
});

describe('goLiveConsentVerdict (L1)', () => {
  const LANE = serverActorOf(CONSENT_LANE);
  const OPERATOR = { kind: 'operator', subject: 'device-a', issuer: 'account-gate', strength: 'operator' } as const;
  it('fails a lane attempt under every word but on', () => {
    for (const w of ['off', 'unconfirmed', 'unmeasured'] as const) expect(goLiveConsentVerdict({ ...LANE }, LANE, w)).toBe('fail');
    expect(goLiveConsentVerdict({ ...LANE }, LANE, 'on')).toBe('go');
  });
  it('lets the operator\'s attempt, another server lane\'s and an unread actor go, under every word', () => {
    const others = [OPERATOR, { ...LANE, subject: 'ccrc server: another-lane' }, { ...LANE, issuer: 'attribution' }, { ...LANE, strength: 'operator' },
      { ...LANE, kind: 'session' }, undefined];
    for (const a of others) for (const w of ['on', 'off', 'unconfirmed', 'unmeasured'] as const) {
      expect(goLiveConsentVerdict(a as never, LANE, w), `${JSON.stringify(a)} ${w}`).toBe('go');
    }
  });
});
