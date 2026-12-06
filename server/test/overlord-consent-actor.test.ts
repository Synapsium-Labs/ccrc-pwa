// The start consent's actor at the designation writers (Overlord spec §3.2.1, C83; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Task 10, D-9293). Designate and rebind accept a STANDING consent
// actor and record its four columns; each refuses it, writing nothing, once the consent is off, after Retire, while held, and
// once a new confirm replaced the record it was minted from, because the writer reads the consent again in its own
// transaction. Retire, the class, the set and Confirm the restore's writer refuse it. Over a coord db opened through the real
// migrations; a fake appender stands in for the authority journal.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { tx } from '../src/coord/tx.js';
import {
  applyDesignationRestoreInTx, designatePending, failPending, goLive, rebindPending, retire, setAccountSet, setModelClass, type AuthorityAppender,
} from '../src/coord/overlordDesignationStore.js';
import type { AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import { consentRead, setConsent } from '../src/coord/overlordConsentStore.js';
import type { ConsentValues } from '../src/coord/overlordConsent.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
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
  template = path.join(mkTmp('ccrc-consent-actor-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const APPENDED = { ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend;
const journal: AuthorityAppender = { appendInTx: () => APPENDED };

/** One db, the identity port over its consent (the guard coherent), the operator, and the consent actor minted now. */
function setup() {
  const dir = path.join(mkTmp('ccrc-consent-actor-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  const id = attributionIdentity({
    attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
    consent: () => ({ read: consentRead(db), authority: { kind: 'coherent' } }),
  });
  const operator = id.operator(gateActorOf('operator-a', '0123456789abcdef'));
  const confirm = (values: ConsentValues = VALUES): void => {
    expect(setConsent(db, journal, { write: { act: 'write', state: 'on', values }, actor: operator, at: NOW })).toMatchObject({ ok: true });
  };
  const withdraw = (): void => {
    expect(setConsent(db, journal, { write: { act: 'write', state: 'off', values: { ...VALUES, opKey: 'op-off' } }, actor: operator, at: NOW }))
      .toMatchObject({ ok: true });
  };
  confirm();
  const actor = id.consent();
  expect(actor).not.toBeNull();
  return { db, id, operator, actor: actor!, confirm, withdraw };
}
const rowOf = (db: DatabaseSync): Record<string, unknown> | undefined =>
  db.prepare('SELECT * FROM overlord_designation').get() as Record<string, unknown> | undefined;
const des = (db: DatabaseSync, actor: RecordedActor, over: Partial<Parameters<typeof designatePending>[2]> = {}) =>
  designatePending(db, journal, { sessionId: A, deadlineAt: NOW + 60_000, model: 'opus', accountPools: SET, actor, at: NOW, opKey: 'op-d', ...over });
/** A live binding of A, made by the operator, for rebind. */
const liveA = (db: DatabaseSync, operator: RecordedActor): void => {
  expect(des(db, operator)).toEqual({ ok: true, changed: true });
  expect(goLive(db, journal, A, GEN, NOW + 1)).toMatchObject({ ok: true, changed: true });
};

describe('designate and rebind accept a standing consent actor (Task 10)', () => {
  it('designate records the consent actor\'s four columns', () => {
    const { db, actor } = setup();
    expect(des(db, actor)).toEqual({ ok: true, changed: true });
    expect(rowOf(db)).toMatchObject({
      pendingId: A, pendingActor: 'ccrc server: overlord-start', pendingActorKind: 'server', pendingActorIssuer: 'server', pendingActorStrength: 'attributed',
      actor: 'ccrc server: overlord-start', actorKind: 'server',
    });
  });

  it('rebind records the consent actor\'s four columns', () => {
    const { db, operator, actor } = setup();
    liveA(db, operator);
    expect(rebindPending(db, { sessionId: B, deadlineAt: NOW + 60_000, actor, at: NOW + 2 })).toEqual({ ok: true, changed: true });
    expect(rowOf(db)).toMatchObject({ sessionId: A, pendingId: B, pendingKind: 'rebind', pendingActor: 'ccrc server: overlord-start', pendingActorKind: 'server' });
  });

  it('designate under it, on a row never designated, carries the record\'s class and set exactly: a wider class or set is refused', () => {
    const { db, actor } = setup();
    expect(des(db, actor, { model: 'fable' })).toEqual({ ok: false, reason: 'actor' });
    expect(des(db, actor, { accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } })).toEqual({ ok: false, reason: 'actor' });
    expect(des(db, actor, { accountPools: { pools: ['pool-a'], untagged: true } })).toEqual({ ok: false, reason: 'actor' });
    expect(rowOf(db)).toBeUndefined();
    expect(des(db, actor, { accountPools: { pools: ['pool-a', 'pool-a'], untagged: false } })).toEqual({ ok: true, changed: true });
  });
});

// Fix round 1 of review 4831 (F1, the coordinator's ruling: follow C83). Under the consent actor a designate is admitted with
// exactly the values C83 names: the confirmed consent's class and set on a row never designated (no row, or a row no designate
// ever made live), and otherwise the row's current class and set, which the operator set. No third value is admitted.
describe('designate under the consent actor follows C83: the row\'s class and set once a designate went live', () => {
  const ROW_SET = { pools: ['pool-b'], untagged: false };
  /** A row the operator designated at `fable` and `pool-b` (unlike the consent's `opus` and `pool-a`), made live, then retired. */
  const designatedRow = (s: ReturnType<typeof setup>): void => {
    expect(des(s.db, s.operator, { model: 'fable', accountPools: ROW_SET })).toEqual({ ok: true, changed: true });
    expect(goLive(s.db, journal, A, GEN, NOW + 1)).toMatchObject({ ok: true, changed: true });
    expect(retire(s.db, journal, { actor: s.operator, at: NOW + 2, opKey: 'op-retire' })).toMatchObject({ ok: true, changed: true });
  };

  it('a designated row whose class and set differ from the consent is admitted at the row\'s values', () => {
    const s = setup();
    designatedRow(s);
    expect(des(s.db, s.actor, { sessionId: B, model: 'fable', accountPools: ROW_SET })).toEqual({ ok: true, changed: true });
    expect(rowOf(s.db)).toMatchObject({ pendingId: B, model: 'fable', accountPools: JSON.stringify(ROW_SET), pendingActorKind: 'server' });
  });

  it('the same row is refused at the consent\'s values, writing nothing', () => {
    const s = setup();
    designatedRow(s);
    const before = rowOf(s.db);
    expect(des(s.db, s.actor, { sessionId: B, model: 'opus', accountPools: SET })).toEqual({ ok: false, reason: 'actor' });
    expect(des(s.db, s.actor, { sessionId: B, model: 'opus', accountPools: ROW_SET })).toEqual({ ok: false, reason: 'actor' });
    expect(des(s.db, s.actor, { sessionId: B, model: 'fable', accountPools: SET })).toEqual({ ok: false, reason: 'actor' });
    expect(rowOf(s.db)).toEqual(before);
  });

  it('any third value is refused, writing nothing', () => {
    const s = setup();
    designatedRow(s);
    const before = rowOf(s.db);
    for (const accountPools of [{ pools: ['pool-c'], untagged: false }, { pools: ['pool-b'], untagged: true },
      { pools: ['pool-a', 'pool-b'], untagged: false }, { pools: [], untagged: false }]) {
      expect(des(s.db, s.actor, { sessionId: B, model: 'fable', accountPools }), JSON.stringify(accountPools)).toEqual({ ok: false, reason: 'actor' });
    }
    expect(rowOf(s.db)).toEqual(before);
  });

  it('a row whose designate never went live is never designated: the consent\'s values, not the row\'s', () => {
    const s = setup();
    expect(des(s.db, s.operator, { model: 'fable', accountPools: ROW_SET })).toEqual({ ok: true, changed: true });
    expect(failPending(s.db, A, 'create-failed', NOW + 1, false)).toMatchObject({ ok: true, changed: true });
    expect(rowOf(s.db)).toMatchObject({ designatedTerm: 0, model: 'fable' });
    const before = rowOf(s.db);
    expect(des(s.db, s.actor, { sessionId: B, model: 'fable', accountPools: ROW_SET })).toEqual({ ok: false, reason: 'actor' });
    expect(rowOf(s.db)).toEqual(before);
    expect(des(s.db, s.actor, { sessionId: B, model: 'opus', accountPools: SET })).toEqual({ ok: true, changed: true });
  });
});

// Review 4869 A5 (auto-start PR 4, Task 15): on the `designatedTerm` 0 row the admitted values are the consent's, so the row's own
// set under opus, the consent's set under fable and any third set are each refused, with the row unchanged.
describe('A5: on the designatedTerm 0 row only the consent\'s class and set are admitted', () => {
  const ROW_SET = { pools: ['pool-b'], untagged: false };
  it('opus with the row\'s set, fable with the consent\'s set and a third set are each refused, the row unchanged', () => {
    const s = setup();
    expect(des(s.db, s.operator, { model: 'fable', accountPools: ROW_SET })).toEqual({ ok: true, changed: true });
    expect(failPending(s.db, A, 'create-failed', NOW + 1, false)).toMatchObject({ ok: true, changed: true });
    expect(rowOf(s.db)).toMatchObject({ designatedTerm: 0, model: 'fable' });
    const before = rowOf(s.db);
    const tries = [
      { model: 'opus' as const, accountPools: ROW_SET }, { model: 'fable' as const, accountPools: SET },
      { model: 'opus' as const, accountPools: { pools: ['pool-c'], untagged: false } }, { model: 'fable' as const, accountPools: ROW_SET },
    ];
    for (const t of tries) expect(des(s.db, s.actor, { sessionId: B, ...t }), JSON.stringify(t)).toEqual({ ok: false, reason: 'actor' });
    expect(rowOf(s.db)).toEqual(before);
  });
});

// Review 4869 A6 (Task 15): a designate admitted under the consent actor writes the ADMITTED SOURCE's values (the consent's, or the
// row's own), never the caller's list as given, so a reordered or repeated list cannot rewrite the stored order.
describe('A6: a designate under the consent actor writes the admitted source\'s set in its own order', () => {
  const TWO = { pools: ['pool-b', 'pool-a'], untagged: false };
  const sourceSetOf = (db: DatabaseSync): unknown => JSON.parse(String(rowOf(db)?.['accountPools']));
  /** A journal that remembers each set record's target, to see what the writer recorded as well as what it stored. */
  const recording = (): { journal: AuthorityAppender; sets: unknown[] } => {
    const sets: unknown[] = [];
    return { sets, journal: { appendInTx: (_db, entry) => { if (entry.kind === 'authority-account-set') sets.push(entry.to); return APPENDED; } } };
  };

  it('over the consent\'s values, a reordered list writes the consent\'s order', () => {
    const s = setup();
    s.confirm({ ...VALUES, opKey: 'op-two', accountPools: TWO });
    const actor = s.id.consent()!;
    const rec = recording();
    expect(designatePending(s.db, rec.journal, { sessionId: A, deadlineAt: NOW + 60_000, model: 'opus', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false }, actor, at: NOW, opKey: 'op-d' }))
      .toEqual({ ok: true, changed: true });
    expect(sourceSetOf(s.db)).toEqual(TWO);
    expect(rec.sets).toEqual([TWO]);
  });

  it('over the consent\'s values, a list with a repeat writes the consent\'s list', () => {
    const s = setup();
    s.confirm({ ...VALUES, opKey: 'op-two', accountPools: TWO });
    const actor = s.id.consent()!;
    const rec = recording();
    expect(designatePending(s.db, rec.journal, { sessionId: A, deadlineAt: NOW + 60_000, model: 'opus', accountPools: { pools: ['pool-b', 'pool-a', 'pool-b'], untagged: false }, actor, at: NOW, opKey: 'op-d' }))
      .toEqual({ ok: true, changed: true });
    expect(sourceSetOf(s.db)).toEqual(TWO);
    expect(rec.sets).toEqual([TWO]);
  });

  it('over a live row, a reordered list writes the row\'s own order', () => {
    const s = setup();
    expect(des(s.db, s.operator, { model: 'fable', accountPools: TWO })).toEqual({ ok: true, changed: true });
    expect(goLive(s.db, journal, A, GEN, NOW + 1)).toMatchObject({ ok: true, changed: true });
    expect(retire(s.db, journal, { actor: s.operator, at: NOW + 2, opKey: 'op-retire' })).toMatchObject({ ok: true, changed: true });
    expect(des(s.db, s.actor, { sessionId: B, model: 'fable', accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } })).toEqual({ ok: true, changed: true });
    expect(sourceSetOf(s.db)).toEqual(TWO);
  });

  it('the operator\'s own designate still writes the list as the operator gave it', () => {
    const s = setup();
    expect(des(s.db, s.operator, { accountPools: { pools: ['pool-a', 'pool-b'], untagged: false } })).toEqual({ ok: true, changed: true });
    expect(sourceSetOf(s.db)).toEqual({ pools: ['pool-a', 'pool-b'], untagged: false });
  });
});

describe('the consent actor is void, read again in the writer\'s transaction (D-9293)', () => {
  const voids: Record<string, (s: ReturnType<typeof setup>) => void> = {
    'the consent off': (s) => s.withdraw(),
    'after Retire (the consent written off, as Retire writes it)': (s) => {
      expect(retire(s.db, journal, { actor: s.operator, at: NOW + 1, opKey: 'op-retire' })).toMatchObject({ ok: true });
      s.withdraw();
    },
    'held by the lane': (s) => {
      s.db.prepare("INSERT INTO overlord_autostart (id, lastBootEpoch, heldOpKey, lanesSpent, lanesSpentFor, updatedAt) VALUES (1, 3, 'op-consent-1', '[]', NULL, 1)").run();
    },
    'a new confirm (another record)': (s) => s.confirm({ ...VALUES, opKey: 'op-consent-2' }),
  };
  for (const [name, voidIt] of Object.entries(voids)) {
    it(`designate refuses it, writing nothing: ${name}`, () => {
      const s = setup();
      voidIt(s);
      const before = rowOf(s.db);
      expect(des(s.db, s.actor)).toEqual({ ok: false, reason: 'actor' });
      expect(rowOf(s.db)).toEqual(before);
    });
    it(`rebind refuses it, writing nothing: ${name}`, () => {
      const s = setup();
      liveA(s.db, s.operator);
      voidIt(s);
      if (rowOf(s.db)?.['sessionId'] === null) liveA(s.db, s.operator);
      const before = rowOf(s.db);
      expect(rebindPending(s.db, { sessionId: B, deadlineAt: NOW + 60_000, actor: s.actor, at: NOW + 2 })).toEqual({ ok: false, reason: 'actor' });
      expect(rowOf(s.db)).toEqual(before);
    });
  }
});

describe('every other designation writer refuses the consent actor', () => {
  it('retire, the class, the set and Confirm the restore\'s writer', () => {
    const { db, operator, actor } = setup();
    liveA(db, operator);
    const before = rowOf(db);
    expect(retire(db, journal, { actor, at: NOW + 2, opKey: 'op-r' })).toEqual({ ok: false, reason: 'actor' });
    expect(setModelClass(db, journal, { model: 'opus', actor, at: NOW + 2, opKey: 'op-m' })).toEqual({ ok: false, reason: 'actor' });
    expect(setAccountSet(db, journal, { accountPools: SET, actor, at: NOW + 2, opKey: 'op-s' })).toEqual({ ok: false, reason: 'actor' });
    expect(() => tx(db, () => applyDesignationRestoreInTx(db, {
      binding: { kind: 'kept' }, term: 1, model: 'opus', accountPools: SET, pastIdsJoin: [],
    } as unknown as Parameters<typeof applyDesignationRestoreInTx>[1], actor, NOW + 2))).toThrow(/account-gate operator/);
    expect(rowOf(db)).toEqual(before);
  });
});
