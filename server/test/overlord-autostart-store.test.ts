// The start lane's row and its one writer (Overlord spec §3.2.1, C83 and C86; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`
// Tasks 7 and 8): `overlord_autostart`'s reader (`autoStartRowRead`) over migration 156's columns, and the writers
// `recordStartPassInTx` and `consumeTryAgainInTx`. Fixture homes and temp `coord.db` files only.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { autoStartRowRead, clearTryAgainInTx, consentRead, consentRowRead } from '../src/coord/overlordConsentStore.js';
import { consumeTryAgainInTx, recordLaneBoot, recordStartPassInTx } from '../src/coord/overlordAutoStartStore.js';
import type { AutoStartVerdict } from '../src/coord/overlordAutoStart.js';
import { consentKeyOf } from '../src/coord/overlordConsent.js';
import { tx } from '../src/coord/tx.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const MIN = 60_000;

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-autostart-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-autostart-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

const NOTHING_COUNTED = {
  kind: 'row', lastBootEpoch: 4, heldOpKey: null, lanesSpent: [], lanesSpentFor: null,
  counts: { failedStarts: [], recoveries: [], backoffCount: 0, nextTryAt: null, digest: null, stopped: null, wentLiveAt: null, tryAgainConsumedAt: null },
  lastOutcome: null, cause: null, gate: null, probeAskedAt: null, attemptId: null, liveSessionId: null, liveGeneration: null,
} as const;

/** Seeds the row the way PR 1's boot writer makes it: only the boot columns. */
const seedBootRow = (db: DatabaseSync): void => { expect(recordLaneBoot(db, 4, NOW)).toEqual([]); };

describe('autoStartRowRead over migration 156 (Task 7)', () => {
  it('a fresh database has no row', () => {
    expect(autoStartRowRead(openDb())).toEqual({ kind: 'absent' });
  });

  it('a row PR 1\'s boot writer made reads "nothing counted"', () => {
    const db = openDb();
    seedBootRow(db);
    expect(autoStartRowRead(db)).toEqual(NOTHING_COUNTED);
  });

  it('a row with every column set reads each value back', () => {
    const db = openDb();
    seedBootRow(db);
    db.prepare(
      'UPDATE overlord_autostart SET failedStarts = ?, recoveries = ?, backoffCount = 2, nextTryAt = 9, digest = ?, stopped = ?, lastOutcome = ?, '
      + 'cause = ?, gate = ?, probeAskedAt = 7, attemptId = ?, liveSessionId = ?, liveGeneration = ?, wentLiveAt = 5, tryAgainConsumedAt = 3',
    ).run('[1,2]', '[3]', 'd1', 'ceiling', 'waiting', 'waiting', 'auth-off', 'att-1', 'live-1', 'gen-1');
    expect(autoStartRowRead(db)).toEqual({
      ...NOTHING_COUNTED,
      counts: { failedStarts: [1, 2], recoveries: [3], backoffCount: 2, nextTryAt: 9, digest: 'd1', stopped: 'ceiling', wentLiveAt: 5, tryAgainConsumedAt: 3 },
      lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', probeAskedAt: 7, attemptId: 'att-1', liveSessionId: 'live-1', liveGeneration: 'gen-1',
    });
  });

  it('a database at 155 with a row PR 1 wrote migrates and reads "nothing counted"', () => {
    const dir = path.join(mkTmp('ccrc-autostart-155-'), '.ccrc');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'coord.db');
    copyFileSync(template, file);
    const first = openCoordDb(file);
    // Undo newest first, so the reopen replays 156 through 171. Undo 171's stop latch (temp-root cleanup), then 170's stored
    // checkpointed entry (overlord wave 358).
    first.exec('DROP TABLE collect_new_class_stop');
    first.exec('ALTER TABLE continuity_generations DROP COLUMN checkpointedAt;');
    // Undo 169's done-ticket word, then 168's rollout tables and starter column.
    first.exec('ALTER TABLE project_linking DROP COLUMN ticketDone;');
    first.exec('DROP TABLE linear_rollout_shares; DROP TABLE linear_rollout; ALTER TABLE linear_migrations DROP COLUMN startedBy;');
    // Undo 167 (the produced clock's tip table, collaboration 6.1 A); its `stall-produced` row is an INSERT OR IGNORE.
    first.exec('DROP TABLE run_tip_seen');
    // Undo 166's entry columns, index and Flows seed.
    first.exec(`DROP INDEX flow_outcomes_key_once; ALTER TABLE flow_outcomes DROP COLUMN clientKey;
      ALTER TABLE flow_outcomes DROP COLUMN entry; DELETE FROM lane_arm_settings WHERE lane = 'flows-engine'`);
    // Undo 165's work state table; its row may stay (`INSERT OR IGNORE`). 164's activity indexes stay (`IF NOT EXISTS`).
    first.exec('DROP TABLE work_state_entries');
    // Undo the research seed (163), page memory (162) and the start lane's failed item (161, auto-start PR 3).
    first.exec("DELETE FROM lane_arm_settings WHERE lane = 'overlord-research'");
    first.exec('DROP TABLE docs_page_memory; DROP TABLE docs_page_memory_pages;');
    first.exec('ALTER TABLE overlord_autostart DROP COLUMN failedItemId;');
    // Undo 160 (operator_items.effect) before 159 (the adaptive cap's table; its row is an INSERT OR IGNORE).
    first.exec('ALTER TABLE operator_items DROP COLUMN effect;');
    first.exec('DROP TABLE adaptive_cap_state');
    // Undo 158 (the ask list), 157 (the name pool) and 156 (the start lane's counts).
    first.exec('ALTER TABLE operator_items DROP COLUMN operatorClass; ALTER TABLE operator_items DROP COLUMN classProof; '
      + 'ALTER TABLE asks DROP COLUMN releaseClass; ALTER TABLE asks DROP COLUMN releaseClassProof;');
    first.exec("DELETE FROM lane_arm_settings WHERE lane = 'ask-class'");
    first.exec('DROP TABLE face_name_pool_asks; DROP TABLE face_name_pool;');
    for (const c of ['failedStarts', 'recoveries', 'backoffCount', 'nextTryAt', 'digest', 'stopped', 'lastOutcome', 'cause', 'gate', 'probeAskedAt',
      'attemptId', 'liveSessionId', 'liveGeneration', 'wentLiveAt', 'tryAgainConsumedAt']) first.exec(`ALTER TABLE overlord_autostart DROP COLUMN ${c}`);
    first.exec("INSERT INTO overlord_autostart (id, lastBootEpoch, heldOpKey, lanesSpent, updatedAt) VALUES (1, 4, NULL, '[]', 1)");
    first.exec('PRAGMA user_version = 155');
    first.close();
    const db = openCoordDb(file);
    opened.push(db);
    expect(autoStartRowRead(db)).toEqual(NOTHING_COUNTED);
  });

  // One row per column (departure D-9310, slug autostart-unreadable-row-holds): a malformed column reads `unreadable` naming it.
  it.each([
    ['failedStarts', "'not json'"],
    ['failedStarts', "'[1.5]'"],
    ['failedStarts', "'[-1]'"],
    ['recoveries', "'{\"a\":1}'"],
    ['recoveries', "'[\"x\"]'"],
    ['backoffCount', "'x'"],
    ['backoffCount', '-1'],
    ['nextTryAt', "'x'"],
    ['probeAskedAt', "'x'"],
    ['wentLiveAt', '1.5'],
    ['tryAgainConsumedAt', "'x'"],
    ['stopped', "'forever'"],
    ['lastOutcome', "'nope'"],
    ['cause', "'nope'"],
    ['gate', "'nope'"],
    ['digest', "x'00'"],
    ['attemptId', "x'00'"],
    ['liveSessionId', "x'00'"],
    ['liveGeneration', "x'00'"],
  ])('a malformed %s (%s) reads unreadable, naming the column', (column, value) => {
    const db = openDb();
    seedBootRow(db);
    db.exec(`UPDATE overlord_autostart SET ${column} = ${value}`);
    const read = autoStartRowRead(db);
    expect(read.kind).toBe('unreadable');
    expect(read.kind === 'unreadable' ? read.detail : '').toContain(column);
  });
});

const VERDICT_WAITING: AutoStartVerdict = { word: 'waiting', gate: 'auth-off', detail: 'sign-in is off', tryAgain: false, digest: 'd-1' };
const NO_FACTS = { now: NOW, lastAttempt: null, binding: null, body: null, probeAskedAt: null } as const;

/** A consent row that reads `on` (written raw: the consent's own writer is not under test here). */
function seedConsentOn(db: DatabaseSync, opKey = 'op-1'): void {
  db.prepare(
    "INSERT INTO overlord_consent (id, state, opKey, model, accountPools, lanes, tryAgainAt, actor, actorKind, actorIssuer, actorStrength, updatedAt) "
    + "VALUES (1, 'on', ?, 'opus', '{\"pools\":[],\"untagged\":true}', '[]', NULL, 'op', 'operator', 'gate', 'x', 1) "
    + "ON CONFLICT(id) DO UPDATE SET state = 'on', opKey = excluded.opKey, tryAgainAt = NULL",
  ).run(opKey);
}
const consentKey = (db: DatabaseSync): string => consentKeyOf(consentRead(db));
const rawRow = (db: DatabaseSync): Record<string, unknown> => db.prepare('SELECT * FROM overlord_autostart WHERE id = 1').get() as Record<string, unknown>;
type Facts = { [K in keyof typeof NO_FACTS]?: unknown };
const record = (db: DatabaseSync, over: { consentSeen?: string; verdict?: AutoStartVerdict; facts?: Facts; at?: number } = {}) =>
  tx(db, () => recordStartPassInTx(db, {
    consentSeen: over.consentSeen ?? consentKey(db), verdict: over.verdict ?? VERDICT_WAITING,
    facts: { ...NO_FACTS, ...over.facts } as never, at: over.at ?? NOW,
  }));

describe('recordStartPassInTx (Task 8)', () => {
  it('writes the pass columns and the verdict\'s digest, keeping the boot columns, and answers changed', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    expect(record(db, { facts: { probeAskedAt: NOW - 5 } })).toEqual({ ok: true, changed: true, line: 'waiting (auth-off)' });
    expect(autoStartRowRead(db)).toMatchObject({
      kind: 'row', lastBootEpoch: 4, lastOutcome: 'waiting', cause: 'waiting', gate: 'auth-off', probeAskedAt: NOW - 5, counts: { digest: 'd-1' },
    });
    expect(rawRow(db)['updatedAt']).toBe(NOW);
  });

  it('with no row, inserts one', () => {
    const db = openDb();
    seedConsentOn(db);
    expect(record(db)).toEqual({ ok: true, changed: true, line: 'waiting (auth-off)' });
    expect(autoStartRowRead(db)).toMatchObject({ kind: 'row', lastBootEpoch: null, lastOutcome: 'waiting' });
  });

  it('a pass with no change writes nothing: updatedAt stays', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    record(db, { at: NOW });
    expect(record(db, { at: NOW + 99 })).toEqual({ ok: true, changed: false, line: null });
    expect(rawRow(db)['updatedAt']).toBe(NOW);
  });

  it('refuses consent-changed when the consent was switched off or confirmed again since the pass read it, and writes nothing', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db, 'op-1');
    const seenKey = consentKey(db);
    const before = rawRow(db);
    db.exec("UPDATE overlord_consent SET state = 'off'");
    expect(record(db, { consentSeen: seenKey })).toMatchObject({ ok: false, reason: 'consent-changed' });
    seedConsentOn(db, 'op-2');
    expect(record(db, { consentSeen: seenKey })).toMatchObject({ ok: false, reason: 'consent-changed' });
    expect(rawRow(db)).toEqual(before);
  });

  it('refuses unreadable over a row it cannot read, and writes nothing', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    db.exec("UPDATE overlord_autostart SET stopped = 'forever'");
    // the consent itself reads unmeasured over a row it cannot read, so the pass sees that key and the writer refuses on the key first;
    // asking with the key the writer will see reaches the row's own refusal
    const key = consentKey(db);
    expect(record(db, { consentSeen: key })).toMatchObject({ ok: false, reason: 'unreadable' });
  });

  it('throws outside a transaction', () => {
    const db = openDb();
    expect(() => recordStartPassInTx(db, { consentSeen: '', verdict: VERDICT_WAITING, facts: NO_FACTS, at: NOW })).toThrow(/tx/);
  });

  it('folds a failing outcome of the lane\'s own attempt ONCE, and the next one 30 minutes on', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    db.exec("UPDATE overlord_autostart SET attemptId = 'a1', digest = 'd-1'");
    const attempt = (id: string, at: number) => ({ sessionId: id, at, outcome: 'create-failed' });
    record(db, { facts: { lastAttempt: attempt('a1', NOW - MIN) } });
    expect(autoStartRowRead(db)).toMatchObject({ attemptId: null, counts: { failedStarts: [NOW - MIN], backoffCount: 1, nextTryAt: NOW - MIN + 5 * MIN } });
    // the same lastAttempt on the next pass folds nothing
    expect(record(db, { facts: { lastAttempt: attempt('a1', NOW - MIN) } })).toEqual({ ok: true, changed: false, line: null });
    db.exec("UPDATE overlord_autostart SET attemptId = 'a2'");
    // a write of the counts alone, under the same word and gate, is worth no line (review 4897 A2)
    expect(record(db, { facts: { lastAttempt: attempt('a2', NOW) } })).toEqual({ ok: true, changed: true, line: null });
    expect(autoStartRowRead(db)).toMatchObject({ counts: { failedStarts: [NOW - MIN, NOW], backoffCount: 2, nextTryAt: NOW + 30 * MIN } });
  });

  it('a fold that stores `ceiling` over a stored `third` answers a line naming the ceiling (review 4897 A2)', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    const failed: AutoStartVerdict = { word: 'failed', stop: 'third', tryAgain: false, digest: 'd-1' };
    db.exec(`UPDATE overlord_autostart SET attemptId = 'a3', digest = 'd-1', stopped = 'third', backoffCount = 3, lastOutcome = 'failed', cause = 'failed', `
      + `failedStarts = '[${NOW - 40 * MIN},${NOW - 30 * MIN}]'`);
    expect(record(db, { verdict: failed, facts: { lastAttempt: { sessionId: 'a3', at: NOW, outcome: 'create-failed' } } }))
      .toEqual({ ok: true, changed: true, line: 'failed (ceiling)' });
    expect(autoStartRowRead(db)).toMatchObject({ counts: { stopped: 'ceiling' } });
  });

  it('another door\'s attempt is never folded', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    db.exec("UPDATE overlord_autostart SET attemptId = 'a1'");
    record(db, { facts: { lastAttempt: { sessionId: 'other-door', at: NOW, outcome: 'create-failed' } } });
    expect(autoStartRowRead(db)).toMatchObject({ attemptId: 'a1', counts: { failedStarts: [], backoffCount: 0 } });
  });
});

describe('consumeTryAgainInTx and clearTryAgainInTx (Task 8, D-9313)', () => {
  const seedTryAgain = (db: DatabaseSync): void => {
    seedBootRow(db);
    seedConsentOn(db);
    db.prepare('UPDATE overlord_consent SET tryAgainAt = ?').run(NOW - 10);
    db.exec("UPDATE overlord_autostart SET backoffCount = 2, nextTryAt = 99, stopped = 'ceiling', failedStarts = '[1,2,3]'");
  };

  it('nothing to consume when no Try again stands', () => {
    const db = openDb();
    seedBootRow(db);
    seedConsentOn(db);
    const before = rawRow(db);
    expect(tx(db, () => consumeTryAgainInTx(db, NOW))).toEqual({ consumed: false });
    expect(rawRow(db)).toEqual(before);
  });

  it('sets tryAgainConsumedAt, clears the count, the wait and the stop (never the lists), and clears the flag in the same transaction', () => {
    const db = openDb();
    seedTryAgain(db);
    expect(tx(db, () => consumeTryAgainInTx(db, NOW))).toEqual({ consumed: true, at: NOW - 10 });
    expect(autoStartRowRead(db)).toMatchObject({
      counts: { tryAgainConsumedAt: NOW - 10, backoffCount: 0, nextTryAt: null, stopped: null, failedStarts: [1, 2, 3] },
    });
    expect(rawRow(db)['updatedAt']).toBe(NOW);
    expect(consentRowRead(db)).toMatchObject({ kind: 'row', tryAgainAt: null });
  });

  it('a throw after it rolls both writes back', () => {
    const db = openDb();
    seedTryAgain(db);
    const lane = rawRow(db);
    const consent = db.prepare('SELECT * FROM overlord_consent').get();
    expect(() => tx(db, () => { consumeTryAgainInTx(db, NOW); throw new Error('boom'); })).toThrow('boom');
    expect(rawRow(db)).toEqual(lane);
    expect(db.prepare('SELECT * FROM overlord_consent').get()).toEqual(consent);
  });

  it('throws outside a transaction', () => {
    const db = openDb();
    seedTryAgain(db);
    expect(() => consumeTryAgainInTx(db, NOW)).toThrow(/tx/);
  });

  it('clearTryAgainInTx changes tryAgainAt only', () => {
    const db = openDb();
    seedTryAgain(db);
    const before = db.prepare('SELECT * FROM overlord_consent').get() as Record<string, unknown>;
    tx(db, () => clearTryAgainInTx(db));
    expect(db.prepare('SELECT * FROM overlord_consent').get()).toEqual({ ...before, tryAgainAt: null });
  });

  it('clearTryAgainInTx throws outside a transaction', () => {
    const db = openDb();
    seedTryAgain(db);
    expect(() => clearTryAgainInTx(db)).toThrow(/tx/);
  });
});
