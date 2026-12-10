// The start lane's one write per pass and its one `failed` item (Overlord spec §3.2.1, C83 to C86; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md` Task 5): `overlordAutoStartStore.ts#recordActIntentInTx` through
// `CoordStore.recordActIntent` over a migrated fixture coord db, with the real item writers. D-9340 the second decision over the
// counts just recorded, D-9341 the intent in the record's own write, D-9344 the item raised and settled in the lane's transaction.
// Fixture homes and temp `coord.db` files only.
import { describe, it, expect, afterEach, afterAll, beforeAll } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { consentRead } from '../src/coord/overlordConsentStore.js';
import { AUTOSTART_FAILED_ITEM_SETTLED, recordActIntentInTx, recordLaneBoot } from '../src/coord/overlordAutoStartStore.js';
import { AUTOSTART_FAILED_ITEM_WORDS, type AutoStartVerdict } from '../src/coord/overlordAutoStart.js';
import { consentKeyOf } from '../src/coord/overlordConsent.js';
import { tx } from '../src/coord/tx.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const NOW = 1_800_000_000_000;
const NEW_ID = 'overlord-new';

let template = '';
const opened: DatabaseSync[] = [];
beforeAll(() => {
  template = path.join(mkTmp('ccrc-autostart-item-template-'), 'coord.db');
  openCoordDb(template).close();
});
afterEach(() => { for (const d of opened.splice(0)) { try { d.close(); } catch { /* already closed */ } } });
afterAll(() => removeTmpFixtures());

const openStore = (): CoordStore => {
  const dir = path.join(mkTmp('ccrc-autostart-item-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  copyFileSync(template, path.join(dir, 'coord.db'));
  const db = openCoordDb(path.join(dir, 'coord.db'));
  opened.push(db);
  const coord = new CoordStore(db);
  expect(recordLaneBoot(db, 4, NOW)).toEqual([]);
  return coord;
};

/** A consent row that reads `on` (written raw: the consent's own writer is not under test here). */
function seedConsentOn(db: DatabaseSync, opKey = 'op-1'): void {
  db.prepare(
    "INSERT INTO overlord_consent (id, state, opKey, model, accountPools, lanes, tryAgainAt, actor, actorKind, actorIssuer, actorStrength, updatedAt) "
    + "VALUES (1, 'on', ?, 'opus', '{\"pools\":[],\"untagged\":true}', '[]', NULL, 'op', 'operator', 'gate', 'x', 1) "
    + "ON CONFLICT(id) DO UPDATE SET state = 'on', opKey = excluded.opKey, tryAgainAt = NULL",
  ).run(opKey);
}
const keyOf = (db: DatabaseSync): string => consentKeyOf(consentRead(db));
const rawRow = (db: DatabaseSync): Record<string, unknown> => db.prepare('SELECT * FROM overlord_autostart WHERE id = 1').get() as Record<string, unknown>;
const items = (db: DatabaseSync): Array<{ id: number; state: string; title: string; program: string; kind: string }> =>
  db.prepare('SELECT id, state, title, program, kind FROM operator_items ORDER BY id').all() as never;

const START: AutoStartVerdict = {
  word: 'start', wrapper: 'lane-a', acctorder: 'lane-a', poolset: 'pool-a', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false },
  tryAgain: false, digest: 'd1',
} as AutoStartVerdict;
const FAILED_CEILING: AutoStartVerdict = { word: 'failed', stop: 'ceiling', tryAgain: false, digest: 'd1' } as AutoStartVerdict;
const LIVE: AutoStartVerdict = { word: 'live', sessionId: 'overlord-x', tryAgain: false, digest: 'd1' } as AutoStartVerdict;
const FACTS = { now: NOW, lastAttempt: null, binding: null, body: null, probeAskedAt: null } as const;
const LIVE_FACTS = { ...FACTS, binding: { sessionId: 'overlord-x', generation: 'g1' }, body: { kind: 'up' } } as const;

const pass = (coord: CoordStore, verdict: AutoStartVerdict, over: { consentSeen?: string; facts?: object; at?: number } = {}) =>
  coord.recordActIntent({
    consentSeen: over.consentSeen ?? keyOf(coord.db), verdict, facts: { ...FACTS, ...over.facts } as never, at: over.at ?? NOW, newId: NEW_ID,
  });

describe('recordActIntentInTx: the record, the second decision and the intent in one write (D-9340, D-9341)', () => {
  it('a consent that moved since the pass read it refuses consent-changed and writes nothing, no item either', () => {
    const coord = openStore();
    seedConsentOn(coord.db, 'op-1');
    const seenKey = keyOf(coord.db);
    seedConsentOn(coord.db, 'op-2');
    const before = rawRow(coord.db);
    expect(pass(coord, FAILED_CEILING, { consentSeen: seenKey })).toMatchObject({ ok: false, reason: 'consent-changed' });
    expect(rawRow(coord.db)).toEqual(before);
    expect(items(coord.db)).toEqual([]);
  });

  it('a start over clean counts acts, and the new body\'s id is written with the record before the act', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    const r = pass(coord, START);
    expect(r).toMatchObject({ ok: true, changed: true, act: { act: 'act', verdict: { word: 'start' } } });
    expect(rawRow(coord.db)).toMatchObject({ lastOutcome: 'start', attemptId: NEW_ID, updatedAt: NOW });
  });

  it('a start over counts that now hold a stop answers none and writes no intent', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    coord.db.prepare("UPDATE overlord_autostart SET digest = 'd1', stopped = 'ceiling'").run();
    const r = pass(coord, START);
    expect(r).toMatchObject({ ok: true, act: { act: 'none', why: 'stopped' } });
    expect(rawRow(coord.db).attemptId).toBeNull();
  });

  it('a malformed item column reads unreadable and writes nothing', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    coord.db.prepare("UPDATE overlord_autostart SET failedItemId = 'seven'").run();
    const before = rawRow(coord.db);
    expect(pass(coord, START)).toMatchObject({ ok: false, reason: 'unreadable' });
    expect(rawRow(coord.db)).toEqual(before);
  });
});

describe('the lane\'s one failed item (D-9344)', () => {
  it('a stop newly stored raises one `do` item in the same write and keeps its id; a second pass raises no second', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    expect(pass(coord, FAILED_CEILING)).toMatchObject({ ok: true, changed: true });
    const raised = items(coord.db);
    expect(raised).toEqual([{ id: raised[0]?.id, state: 'open', title: AUTOSTART_FAILED_ITEM_WORDS.ceiling.title, program: OVERLORD_PROJECT, kind: 'do' }]);
    expect(rawRow(coord.db)).toMatchObject({ stopped: 'ceiling', failedItemId: raised[0]?.id });
    pass(coord, FAILED_CEILING, { at: NOW + 60_000 });
    expect(items(coord.db)).toHaveLength(1);
  });

  it('a raise that throws rolls the record back with it: the row stays as it was', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    const before = rawRow(coord.db);
    const boom = { raise: () => { throw new Error('the item table refused'); }, settle: () => undefined };
    expect(() => tx(coord.db, () => recordActIntentInTx(coord.db, {
      consentSeen: keyOf(coord.db), verdict: FAILED_CEILING, facts: FACTS as never, at: NOW, newId: NEW_ID,
    }, boom))).toThrow(/refused/);
    expect(rawRow(coord.db)).toEqual(before);
    expect(items(coord.db)).toEqual([]);
  });

  it('the lane\'s own go-live over a stored `third` settles the item and clears its id', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    coord.db.prepare("UPDATE overlord_autostart SET digest = 'd1'").run();
    pass(coord, { ...FAILED_CEILING, stop: 'third' } as AutoStartVerdict);
    const [raised] = items(coord.db);
    expect(raised?.state).toBe('open');
    coord.db.prepare("UPDATE overlord_autostart SET attemptId = 'overlord-x'").run();
    expect(pass(coord, LIVE, { facts: LIVE_FACTS, at: NOW + 60_000 })).toMatchObject({ ok: true, changed: true });
    expect(items(coord.db)).toEqual([expect.objectContaining({ id: raised?.id, state: 'done' })]);
    expect(rawRow(coord.db)).toMatchObject({ stopped: null, failedItemId: null, attemptId: null });
    const note = coord.db.prepare("SELECT note FROM operator_item_events WHERE itemId = ? AND act = 'settle'").get(raised?.id) as { note: string } | undefined;
    expect(note?.note).toBe(AUTOSTART_FAILED_ITEM_SETTLED);
  });

  it('another door\'s go-live leaves the item open: the stop stands', () => {
    const coord = openStore();
    seedConsentOn(coord.db);
    coord.db.prepare("UPDATE overlord_autostart SET digest = 'd1'").run();
    pass(coord, { ...FAILED_CEILING, stop: 'third' } as AutoStartVerdict);
    coord.db.prepare("UPDATE overlord_autostart SET attemptId = 'overlord-mine'").run();
    pass(coord, LIVE, { facts: LIVE_FACTS, at: NOW + 60_000 });
    expect(items(coord.db)).toEqual([expect.objectContaining({ state: 'open' })]);
    expect(rawRow(coord.db)).toMatchObject({ stopped: 'third' });
  });
});

describe('Try again consumed under the pass\'s key (C86)', () => {
  it('consumes only while the consent reads on under the key the pass read', () => {
    const coord = openStore();
    seedConsentOn(coord.db, 'op-1');
    coord.db.prepare('UPDATE overlord_consent SET tryAgainAt = ?').run(NOW - 10);
    const seenKey = keyOf(coord.db);
    seedConsentOn(coord.db, 'op-2');
    coord.db.prepare('UPDATE overlord_consent SET tryAgainAt = ?').run(NOW - 10);
    expect(coord.consumeTryAgainUnderKey({ consentSeen: seenKey, at: NOW })).toEqual({ consumed: false, why: 'consent-changed' });
    expect(coord.consumeTryAgainUnderKey({ consentSeen: keyOf(coord.db), at: NOW })).toEqual({ consumed: true, at: NOW - 10 });
    expect(coord.consumeTryAgainUnderKey({ consentSeen: keyOf(coord.db), at: NOW })).toEqual({ consumed: false, why: 'no-flag' });
  });
});
