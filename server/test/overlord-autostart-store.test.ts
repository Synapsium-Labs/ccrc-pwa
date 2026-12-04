// The start lane's row and its one writer (Overlord spec §3.2.1, C83 and C86; plan `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`
// Tasks 7 and 8): `overlord_autostart`'s reader (`autoStartRowRead`) over migration 156's columns, and the writers
// `recordStartPassInTx` and `consumeTryAgainInTx`. Fixture homes and temp `coord.db` files only.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { autoStartRowRead } from '../src/coord/overlordConsentStore.js';
import { recordLaneBoot } from '../src/coord/overlordAutoStartStore.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;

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
