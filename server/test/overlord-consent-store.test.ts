// The start consent's row and its one writer module (Overlord spec §3.2.1, C83 and C84; plan
// `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md` Task 5), over a coord db opened through the real migrations.
// A fake appender pins each write's record and its order against the row; a real journal and guard pin the fence.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { COORD_SCHEMA_VERSION, openCoordDb } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import type { AuthorityAppender } from '../src/coord/overlordDesignationStore.js';
import { OverlordAuthorityJournal, overlordAuthorityFileAt, type AuthorityAppend } from '../src/coord/overlordAuthorityJournal.js';
import { OverlordAuthorityGuard } from '../src/coord/overlordAuthorityGuard.js';
import type { OverlordAuthorityMove } from '../src/coord/overlordAuthority.js';
import { applyConsentRestoreInTx, consentRead, consentRowRead, requestTryAgain, setConsent } from '../src/coord/overlordConsentStore.js';
import type { ConsentValues, ConsentWrite } from '../src/coord/overlordConsent.js';
import { tx } from '../src/coord/tx.js';
import { attributionIdentity, serverActorOf } from '../src/auth/attributionIdentity.js';
import type { RecordedActor } from '../src/auth/callerIdentity.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const VALUES: ConsentValues = { opKey: 'op-consent-1', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot'] };
const ON: ConsentWrite = { act: 'write', state: 'on', values: VALUES };
const OFF: ConsentWrite = { act: 'write', state: 'off', values: { ...VALUES, opKey: 'op-consent-off' } };

const identity = (read = { word: 'on', values: VALUES, tryAgainAt: null } as const) => attributionIdentity({
  attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
  consent: () => ({ read, authority: { kind: 'coherent' } }),
});
/** The operator's actor as the consent door takes it: the account gate's actor minted through the identity port. */
const OPERATOR = identity().operator(gateActorOf('operator-a', '0123456789abcdef'));

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-consent-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): { dir: string; db: DatabaseSync } => {
  const dir = path.join(mkTmp('ccrc-consent-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return { dir, db };
};

interface Seen { entry: OverlordAuthorityMove; rowAtAppend: Record<string, unknown> | undefined; inTx: boolean }
interface Fake extends AuthorityAppender { seen: Seen[]; answer: () => AuthorityAppend }
const APPENDED = { ok: true, kind: 'appended', record: {} } as unknown as AuthorityAppend;
function fake(db: DatabaseSync): Fake {
  const f: Fake = {
    seen: [], answer: () => APPENDED,
    appendInTx(_db, entry) {
      f.seen.push({ entry, inTx: db.isTransaction, rowAtAppend: db.prepare('SELECT * FROM overlord_consent').get() as Record<string, unknown> | undefined });
      return f.answer();
    },
  };
  return f;
}
const rowOf = (db: DatabaseSync): Record<string, unknown> | undefined =>
  db.prepare('SELECT * FROM overlord_consent').get() as Record<string, unknown> | undefined;

/** A real journal and guard over `dir`, told `verdict` at boot. */
function realJournal(dir: string, db: DatabaseSync) {
  let journal!: OverlordAuthorityJournal;
  const guard = new OverlordAuthorityGuard({ healTornTail: () => journal.healTornTail(db), measure: () => journal.measure(db) });
  journal = new OverlordAuthorityJournal(overlordAuthorityFileAt(dir), { clock: fakeTime({ wallMs: NOW }).ports.clock }, guard);
  guard.bootVerdict(journal.measure(db));
  return { journal, guard };
}

describe('setConsent (Task 5)', () => {
  it('appends the authority-consent record first, inside the transaction, then writes the row', () => {
    const { db } = openDb();
    const f = fake(db);
    expect(setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW })).toEqual({ ok: true, changed: true, journalled: true });
    expect(f.seen).toHaveLength(1);
    expect(f.seen[0]!.inTx).toBe(true);
    expect(f.seen[0]!.rowAtAppend).toBeUndefined();
    expect(f.seen[0]!.entry).toEqual({
      kind: 'authority-consent', opKey: 'op-consent-1', state: 'on', modelClass: 'opus',
      accountSet: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot'],
    });
    expect(rowOf(db)).toMatchObject({ state: 'on', opKey: 'op-consent-1', model: 'opus', tryAgainAt: null, actorKind: OPERATOR.kind });
    expect(consentRead(db)).toEqual({ word: 'on', values: VALUES, tryAgainAt: null });
  });

  it('the record of a second write is appended before the row moves (the row still reads the first record at the append)', () => {
    const { db } = openDb();
    const f = fake(db);
    setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW });
    setConsent(db, f, { write: OFF, actor: OPERATOR, at: NOW + 1 });
    expect(f.seen[1]!.rowAtAppend).toMatchObject({ state: 'on', opKey: 'op-consent-1' });
    expect(consentRead(db)).toMatchObject({ word: 'off', values: { opKey: 'op-consent-off' } });
  });

  it('a refused append writes nothing', () => {
    const { db } = openDb();
    const f = fake(db);
    f.answer = () => ({ ok: false, error: 'authority-rolled-back', detail: 'refused for the test' });
    expect(setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW })).toEqual({ ok: false, authority: 'authority-rolled-back', detail: 'refused for the test' });
    expect(rowOf(db)).toBeUndefined();
  });

  it('a row-only append (an off the journal could not take) over a row writes the row, journalled false', () => {
    const { db } = openDb();
    const f = fake(db);
    setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW });
    f.answer = () => ({ ok: true, kind: 'row-only', state: { kind: 'unmeasured', why: 'journal' } });
    expect(setConsent(db, f, { write: OFF, actor: OPERATOR, at: NOW + 1 })).toEqual({ ok: true, changed: true, journalled: false });
    expect(rowOf(db)).toMatchObject({ state: 'off' });
  });

  // Review 4831 F2: with no row, a row-only off would leave an authority row with no record and no head behind it, which the next
  // boot reads as rolled back (`missing`). It writes nothing instead, the same as Retire's keep arm.
  it('a row-only append with no row writes nothing: changed false, no row', () => {
    const { db } = openDb();
    const f = fake(db);
    f.answer = () => ({ ok: true, kind: 'row-only', state: { kind: 'unmeasured', why: 'journal' } });
    expect(setConsent(db, f, { write: OFF, actor: OPERATOR, at: NOW })).toEqual({ ok: true, changed: false });
    expect(rowOf(db)).toBeUndefined();
  });

  it('a new record clears the Try again flag', () => {
    const { db } = openDb();
    const f = fake(db);
    setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW });
    expect(requestTryAgain(db, { actor: OPERATOR, at: NOW + 5 })).toEqual({ ok: true });
    expect(consentRead(db)).toMatchObject({ word: 'on', tryAgainAt: NOW + 5 });
    setConsent(db, f, { write: { ...ON, values: { ...VALUES, opKey: 'op-consent-2' } }, actor: OPERATOR, at: NOW + 6 });
    expect(consentRead(db)).toMatchObject({ word: 'on', tryAgainAt: null, values: { opKey: 'op-consent-2' } });
  });

  it('takes only the account gate\'s operator: a console actor, a session actor, a server actor and the consent actor are refused', async () => {
    const { db } = openDb();
    const id = identity();
    const c = id.console(true, 'device-a');
    const s = await id.session('lane-a-demo', '11111111-2222-3333-4444-555555555555', 'byUuid');
    const others: RecordedActor[] = [];
    if (c.kind === 'signed-in') others.push(c.actor);
    if (s.ok) others.push(s.actor);
    others.push(serverActorOf('x'));
    const consentActor = id.consent();
    expect(consentActor).not.toBeNull();
    others.push(consentActor!);
    expect(others).toHaveLength(4);
    for (const actor of others) {
      const f = fake(db);
      expect(setConsent(db, f, { write: ON, actor, at: NOW })).toEqual({ ok: false, reason: 'actor' });
      expect(f.seen).toEqual([]);
      expect(requestTryAgain(db, { actor, at: NOW })).toEqual({ ok: false, reason: 'actor' });
      expect(() => tx(db, () => applyConsentRestoreInTx(db, actor, 'op-confirm', NOW))).toThrow(/account-gate operator/);
    }
    expect(rowOf(db)).toBeUndefined();
  });
});

describe('setConsent over a real journal and guard (the fence)', () => {
  it('coherent: on appends one line and writes the row', () => {
    const { dir, db } = openDb();
    const { journal, guard } = realJournal(dir, db);
    expect(guard.state()).toEqual({ kind: 'coherent' });
    expect(setConsent(db, journal, { write: ON, actor: OPERATOR, at: NOW })).toEqual({ ok: true, changed: true, journalled: true });
    expect(guard.state()).toEqual({ kind: 'coherent' });
    expect(journal.measure(db)).toMatchObject({ kind: 'coherent' });
  });

  it('not coherent: on refuses and writes nothing; off over a row lands row-only', () => {
    for (const fail of ['rolled-back', 'unmeasured'] as const) {
      const { dir, db } = openDb();
      const { journal, guard } = realJournal(dir, db);
      expect(setConsent(db, journal, { write: ON, actor: OPERATOR, at: NOW }), fail).toEqual({ ok: true, changed: true, journalled: true });
      if (fail === 'rolled-back') guard.witnessRefused('witness-epoch');
      else guard.witnessUnmeasured('journal');
      expect(guard.state().kind, fail).not.toBe('coherent');
      const before = rowOf(db);
      const r = setConsent(db, journal, { write: { ...ON, values: { ...VALUES, opKey: 'op-consent-2' } }, actor: OPERATOR, at: NOW + 1 });
      expect(r, fail).toMatchObject({ ok: false });
      expect(['authority-rolled-back', 'authority-unmeasured'], fail).toContain((r as { authority: string }).authority);
      expect(rowOf(db), fail).toEqual(before);
      expect(setConsent(db, journal, { write: OFF, actor: OPERATOR, at: NOW + 2 }), fail).toEqual({ ok: true, changed: true, journalled: false });
      expect(rowOf(db), fail).toMatchObject({ state: 'off' });
    }
  });

  // Review 4831 F2: Retire's off on a box with no consent row while the guard is not coherent. Before the fix the row was
  // upserted with no record behind it, and the next measure read the authority tables as rolled back.
  it('not coherent, no row: off writes nothing, and the guard still reads coherent afterwards', () => {
    for (const fail of ['rolled-back', 'unmeasured'] as const) {
      const { dir, db } = openDb();
      const { journal, guard } = realJournal(dir, db);
      if (fail === 'rolled-back') guard.witnessRefused('witness-epoch');
      else guard.witnessUnmeasured('journal');
      expect(guard.state().kind, fail).not.toBe('coherent');
      expect(setConsent(db, journal, { write: OFF, actor: OPERATOR, at: NOW }), fail).toEqual({ ok: true, changed: false });
      expect(rowOf(db), fail).toBeUndefined();
      expect(journal.measure(db), fail).toMatchObject({ kind: 'coherent' });
      const next = realJournal(dir, db);
      expect(next.guard.state(), fail).toEqual({ kind: 'coherent' });
    }
  });
});

describe('requestTryAgain (Task 5, D-9289)', () => {
  it('sets only the flag over on, and appends nothing', () => {
    const { db } = openDb();
    const f = fake(db);
    setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW });
    const before = rowOf(db)!;
    expect(requestTryAgain(db, { actor: OPERATOR, at: NOW + 9 })).toEqual({ ok: true });
    expect(f.seen).toHaveLength(1);
    expect(rowOf(db)).toEqual({ ...before, tryAgainAt: NOW + 9, updatedAt: NOW + 9 });
  });

  it('refuses consent-off over off, and consent-unconfirmed with no row and over a held record', () => {
    const { db } = openDb();
    const f = fake(db);
    expect(requestTryAgain(db, { actor: OPERATOR, at: NOW })).toMatchObject({ ok: false, reason: 'consent-unconfirmed' });
    expect(rowOf(db)).toBeUndefined();
    setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW });
    db.prepare("INSERT INTO overlord_autostart (id, lastBootEpoch, heldOpKey, lanesSpent, lanesSpentFor, updatedAt) VALUES (1, 3, 'op-consent-1', '[]', NULL, 1)").run();
    expect(consentRead(db)).toMatchObject({ word: 'unconfirmed', why: 'held' });
    expect(requestTryAgain(db, { actor: OPERATOR, at: NOW })).toMatchObject({ ok: false, reason: 'consent-unconfirmed' });
    expect(rowOf(db)).toMatchObject({ tryAgainAt: null });
    setConsent(db, f, { write: OFF, actor: OPERATOR, at: NOW });
    expect(requestTryAgain(db, { actor: OPERATOR, at: NOW })).toMatchObject({ ok: false, reason: 'consent-off' });
    expect(rowOf(db)).toMatchObject({ tryAgainAt: null });
  });

  it('refuses unavailable over a row it cannot read', () => {
    const { db } = openDb();
    setConsent(db, fake(db), { write: ON, actor: OPERATOR, at: NOW });
    db.exec("UPDATE overlord_consent SET lanes = 'not json'");
    expect(requestTryAgain(db, { actor: OPERATOR, at: NOW })).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});

describe('applyConsentRestoreInTx (Task 16, D-9295)', () => {
  it('writes the row off under the Confirm record\'s key, keeping the last values, and appends nothing', () => {
    const { db } = openDb();
    const f = fake(db);
    setConsent(db, f, { write: ON, actor: OPERATOR, at: NOW });
    tx(db, () => applyConsentRestoreInTx(db, OPERATOR, 'op-confirm', NOW + 1));
    expect(f.seen).toHaveLength(1);
    expect(consentRowRead(db)).toEqual({ kind: 'row', state: 'off', values: { ...VALUES, opKey: 'op-confirm' }, tryAgainAt: null });
  });

  it('with no row, writes off with the narrowest values', () => {
    const { db } = openDb();
    tx(db, () => applyConsentRestoreInTx(db, OPERATOR, 'op-confirm', NOW));
    expect(consentRowRead(db)).toEqual({
      kind: 'row', state: 'off', values: { opKey: 'op-confirm', model: 'opus', accountPools: { pools: [], untagged: false }, lanes: [] }, tryAgainAt: null,
    });
  });
});

describe('the migrations from a database at the face-names version (review 4869 A9)', () => {
  it('a database at version 154 migrates through the consent tables to the newest, with every start-lane column', () => {
    const { dir, db } = openDb();
    // Rewind to the face-names version, newest first. Undo 171's stop latch (temp-root cleanup), then 170's stored
    // checkpointed entry (overlord wave 358).
    db.exec('DROP TABLE collect_new_class_stop');
    db.exec('ALTER TABLE continuity_generations DROP COLUMN checkpointedAt;');
    // Undo 169's done-ticket word, then 168's rollout tables and starter column.
    db.exec('ALTER TABLE project_linking DROP COLUMN ticketDone;');
    db.exec('DROP TABLE linear_rollout_shares; DROP TABLE linear_rollout; ALTER TABLE linear_migrations DROP COLUMN startedBy;');
    // Undo the produced clock's tip table (167, collaboration 6.1 A); its `stall-produced` row may stay (INSERT OR IGNORE).
    db.exec('DROP TABLE run_tip_seen;');
    // Then undo the flow entry columns, their index and the flows-engine row (166, Kit wave 15).
    db.exec(`DROP INDEX flow_outcomes_key_once; ALTER TABLE flow_outcomes DROP COLUMN clientKey;
      ALTER TABLE flow_outcomes DROP COLUMN entry; DELETE FROM lane_arm_settings WHERE lane = 'flows-engine'`);
    // Undo 165's work state table; its row may stay (`INSERT OR IGNORE`). 164's activity indexes stay (`IF NOT EXISTS`).
    db.exec('DROP TABLE work_state_entries;');
    // Undo the research seed (163) before page memory (162). The failed item (161) goes with overlord_autostart below.
    db.exec("DELETE FROM lane_arm_settings WHERE lane = 'overlord-research'");
    db.exec('DROP TABLE docs_page_memory; DROP TABLE docs_page_memory_pages;');
    // Undo the item's effect (160) before the adaptive cap's table (159); its seed can stay (INSERT OR IGNORE).
    db.exec('ALTER TABLE operator_items DROP COLUMN effect;');
    db.exec('DROP TABLE adaptive_cap_state;');
    // Then undo the ask list (158), the name pool (157) and the two consent tables (155, including 156's columns).
    db.exec('ALTER TABLE operator_items DROP COLUMN operatorClass; ALTER TABLE operator_items DROP COLUMN classProof; '
      + 'ALTER TABLE asks DROP COLUMN releaseClass; ALTER TABLE asks DROP COLUMN releaseClassProof;');
    db.exec("DELETE FROM lane_arm_settings WHERE lane = 'ask-class'");
    db.exec('DROP TABLE face_name_pool_asks; DROP TABLE face_name_pool;');
    db.exec('DROP TABLE overlord_autostart; DROP TABLE overlord_consent;');
    db.exec('PRAGMA user_version = 154');
    db.close();
    expect(MIGRATIONS.findIndex((m) => m.includes('CREATE TABLE overlord_consent'))).toBe(154);
    const again = openCoordDb(path.join(dir, 'coord.db'));
    opened.push(again);
    expect((again.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(COORD_SCHEMA_VERSION);
    const tables = (again.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name);
    expect(tables).toEqual(expect.arrayContaining(['face_names', 'overlord_consent', 'overlord_autostart']));
    const columns = (again.prepare('PRAGMA table_info(overlord_autostart)').all() as { name: string }[]).map((c) => c.name);
    expect(columns).toEqual(expect.arrayContaining([
      'id', 'lastBootEpoch', 'heldOpKey', 'lanesSpent', 'lanesSpentFor', 'updatedAt',
      'failedStarts', 'recoveries', 'backoffCount', 'nextTryAt', 'digest', 'stopped', 'lastOutcome', 'cause', 'gate', 'probeAskedAt',
      'attemptId', 'liveSessionId', 'liveGeneration', 'wentLiveAt', 'tryAgainConsumedAt', 'failedItemId',
    ]));
    expect(columns).toHaveLength(22);
  });
});
