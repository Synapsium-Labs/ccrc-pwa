// The restart's answer, written through `recordRestartOutcomeInTx` (auto-start PR 3 review S2): its two refusals, each pinned
// directly. A consent that moved since the pass read it refuses `consent-changed`, and a lane row the reader cannot parse refuses
// `unreadable`; neither writes anything, and neither touches the one item. Fixture homes and temp `coord.db` files only.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { consentRead } from '../src/coord/overlordConsentStore.js';
import { recordLaneBoot, recordRestartOutcomeInTx, type LaneItemPorts } from '../src/coord/overlordAutoStartStore.js';
import { consentKeyOf } from '../src/coord/overlordConsent.js';
import { tx } from '../src/coord/tx.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-autostart-restart-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openDb = (): DatabaseSync => {
  const dir = path.join(mkTmp('ccrc-autostart-restart-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  return db;
};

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

/** Ports that fail the case if the refusal reaches the item. */
const NO_ITEMS: LaneItemPorts = {
  raise: () => { throw new Error('a refused restart answer raised an item'); },
  settle: () => { throw new Error('a refused restart answer settled an item'); },
};
const restart = (db: DatabaseSync, consentSeen: string) =>
  tx(db, () => recordRestartOutcomeInTx(db, { consentSeen, ok: false, binding: null, at: NOW + 1 }, NO_ITEMS));

describe('recordRestartOutcomeInTx\'s refusals (review S2)', () => {
  it('refuses consent-changed when the consent key moved since the pass read it, and writes nothing', () => {
    const db = openDb();
    expect(recordLaneBoot(db, 4, NOW)).toEqual([]);
    seedConsentOn(db, 'op-1');
    const seenKey = consentKey(db);
    seedConsentOn(db, 'op-2');   // confirmed again: the key moved
    expect(consentKey(db)).not.toBe(seenKey);
    const before = rawRow(db);
    expect(restart(db, seenKey)).toMatchObject({ ok: false, reason: 'consent-changed' });
    expect(rawRow(db)).toEqual(before);
  });

  it('refuses unreadable over a lane row it cannot parse, and writes nothing', () => {
    const db = openDb();
    expect(recordLaneBoot(db, 4, NOW)).toEqual([]);
    seedConsentOn(db);
    db.exec("UPDATE overlord_autostart SET stopped = 'forever'");
    const before = rawRow(db);
    // the consent itself reads unmeasured over a row it cannot read, so ask with the key the writer will see: that reaches the
    // row's own refusal rather than the key's
    expect(restart(db, consentKey(db))).toMatchObject({ ok: false, reason: 'unreadable' });
    expect(rawRow(db)).toEqual(before);
  });
});
