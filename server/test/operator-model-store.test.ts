// Overlord W1, the private store (plan w1-private-store.md, Task 2): `operator-model.db`, opened by the shared opener, and
// `OperatorModelStore`, the one owner of its SQL. Fixture files only: every path is under a `mkTmp` directory. The privacy
// journal is a double here (an issuer that counts its records); `privacy-journal.test.ts` binds the real one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { OPERATOR_MODEL_MIGRATIONS, OPERATOR_MODEL_SCHEMA_VERSION } from '../src/operatorModel/schema.js';
import { PrivateStoreUnmigratable, defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { openOperatorModelStore, OperatorModelStore, type PrivacyIssuer } from '../src/operatorModel/store.js';
import type { MessageActor, MessageEvent, MessageState, ReadLine } from '../../shared/operatorMessages.js';
import { EVENT_ACTORS, TABLE_1 } from './sim/operatorModelSets.js';
import { mkTmp } from './tmpHelpers.js';

const ACTOR = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
  .operator(gateActorOf('Fixture browser', 'abcdef0123456789'));
const sha = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');

/** A journal double: issues one above the larger of the store's highest and its own, and counts its records. */
function issuerDouble(): PrivacyIssuer & { records: number[] } {
  const records: number[] = [];
  return {
    kind: 'ready',
    records,
    issue(storeHighest) {
      const id = Math.max(storeHighest ?? 0, records.at(-1) ?? 0) + 1;
      records.push(id);
      return { ok: true, id };
    },
  };
}

interface Fixture { p: string; db: DatabaseSync; store: OperatorModelStore; journal: ReturnType<typeof issuerDouble> }
const opened: DatabaseSync[] = [];
function fixture(): Fixture {
  const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
  const db = openOperatorModelDb(p);
  opened.push(db);
  const journal = issuerDouble();
  return { p, db, store: new OperatorModelStore(db, journal), journal };
}
afterEach(() => { for (const db of opened.splice(0)) if (db.isOpen) db.close(); });

const record = (f: Fixture, over: Partial<Parameters<OperatorModelStore['recordMessage']>[0]> = {}) => f.store.recordMessage({
  at: 1_000, sessionId: 'lane-a-project-a', term: 1, actor: ACTOR, text: 'hello', mark: false, composedKey: null, offRecord: false, ...over,
});
const idOf = (r: ReturnType<OperatorModelStore['recordMessage']>): number => {
  if (!r.ok) throw new Error(`${r.error}: ${r.detail}`);
  return r.value.id;
};
const rawRow = (f: Fixture, id: number): Record<string, unknown> =>
  ({ ...(f.db.prepare('SELECT * FROM operator_messages WHERE id = ?').get(id) as Record<string, unknown>) });
const rowCount = (f: Fixture): number => (f.db.prepare('SELECT count(*) AS c FROM operator_messages').get() as { c: number }).c;

describe('operator-model.db: the shared opener at 0600', () => {
  it('a fresh open migrates to schema 5 (the chat\'s off-the-record column, its PR B replies, then the research rows) and creates the file at 0600 under a 0o022 umask, and its -wal and -shm too', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    const old = process.umask(0o022);
    let db: DatabaseSync;
    try { db = openOperatorModelDb(p); } finally { process.umask(old); }
    opened.push(db);
    expect(OPERATOR_MODEL_SCHEMA_VERSION).toBe(5);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(5);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'overlord_replies'").all()).toHaveLength(1);
    db.prepare("INSERT INTO read_ledger (at, door, caller, scope, count, outcome, generationRead) VALUES (1, 'board', 'operator', 's', 0, 'ok', 'not-a-session')").run();
    for (const f of [p, `${p}-wal`, `${p}-shm`]) expect(statSync(f).mode & 0o777, f).toBe(0o600);
    expect(path.basename(p)).toBe('operator-model.db');
  });

  it('a 0-byte file refuses PrivateStoreUnmigratable and is left 0 bytes', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, '');
    expect(() => openOperatorModelDb(p)).toThrow(PrivateStoreUnmigratable);
    expect(statSync(p).size).toBe(0);
  });

  it('a file at schema 2 with a row in it migrates to 5: the column is added, that row reads offRecord false, and the replies table is created', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    mkdirSync(path.dirname(p), { recursive: true });
    const old = new DatabaseSync(p);
    old.exec(OPERATOR_MODEL_MIGRATIONS[0]!);
    old.exec(OPERATOR_MODEL_MIGRATIONS[1]!);
    old.exec('PRAGMA user_version = 2');
    old.prepare("INSERT INTO operator_messages (id, at, sessionId, term, actor, sha256, text, cut, state) VALUES (7, 1, 'lane-a-project-a', 1, 'Fixture browser abcdef01', 'h', 'old words', 0, 'recorded')").run();
    old.close();
    const db = openOperatorModelDb(p);
    opened.push(db);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(5);
    expect(db.prepare("SELECT name FROM pragma_table_info('operator_messages') WHERE name = 'offRecord'").all()).toHaveLength(1);
    expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'overlord_replies'").all()).toHaveLength(1);
    const store = new OperatorModelStore(db, issuerDouble());
    expect(store.messageById(7)).toMatchObject({ kind: 'measured', value: { id: 7, text: 'old words', offRecord: false } });
    expect(() => db.prepare("UPDATE operator_messages SET offRecord = 2 WHERE id = 7").run()).toThrow();
  });

  it('a higher user_version opens with no migration, and its readers still answer', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    const a = openOperatorModelDb(p);
    a.exec('PRAGMA user_version = 9');
    a.close();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const b = openOperatorModelDb(p);
      opened.push(b);
      expect((b.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(9);
      const store = new OperatorModelStore(b, issuerDouble());
      expect(idOf(store.recordMessage({ at: 1, sessionId: 's', term: 1, actor: ACTOR, text: 'x', mark: false, composedKey: null, offRecord: true }))).toBe(1);
      expect(store.messagesPage(null, 10)).toMatchObject({ kind: 'measured', value: { more: false } });
    } finally { warn.mockRestore(); }
  });

  it('a higher user_version opens with no migration and one warning', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    const a = openOperatorModelDb(p);
    a.exec('PRAGMA user_version = 6');
    a.close();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const b = openOperatorModelDb(p);
      opened.push(b);
      expect((b.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(6);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toMatch(/^ccrc-server: operator-model\.db is at schema 6, this build knows 5/);
    } finally { warn.mockRestore(); }
  });
});

describe('recordMessage', () => {
  it('issues above a witnessed id even when the two local copies agree on an older id', () => {
    const dir = mkTmp('ccrc-opmodel-');
    let witnessed: number | null = null;
    const f = openOperatorModelStore(defaultOperatorModelDbPath(dir), dir, 1000,
      { witnessHighestIds: () => ({ message: witnessed }) });
    opened.push(f.db);
    const input = { at: 1001, sessionId: 'lane-a-project-a', term: 1, actor: ACTOR, text: 'fixture', mark: false, composedKey: null, offRecord: false };
    expect(idOf(f.store.recordMessage(input))).toBe(1);
    witnessed = 40;
    expect(idOf(f.store.recordMessage({ ...input, at: 1002 }))).toBe(41);
    witnessed = 2;
    expect(idOf(f.store.recordMessage({ ...input, at: 1003 }))).toBe(42);
  });
  it('records a row, recorded, with its hash and its actor, after one journal record', () => {
    const f = fixture();
    const r = record(f);
    expect(r).toEqual({ ok: true, value: { id: 1, cut: false, state: 'recorded', replay: false, offRecord: false } });
    expect(f.journal.records).toEqual([1]);
    expect(rawRow(f, 1)).toMatchObject({
      id: 1, at: 1_000, sessionId: 'lane-a-project-a', term: 1, actor: 'Fixture browser abcdef01', sha256: sha('hello'),
      sendKey: null, text: 'hello', cut: 0, state: 'recorded', queuedAt: null, deliveredAt: null, pickedUpAt: null,
      settledAt: null, settledBy: null, spentAt: null,
    });
  });

  it('the mark records the row settled by mark, stamped at its record', () => {
    const f = fixture();
    expect(record(f, { mark: true, at: 5 })).toEqual({ ok: true, value: { id: 1, cut: false, state: 'settled', replay: false, offRecord: false } });
    expect(rawRow(f, 1)).toMatchObject({ state: 'settled', settledAt: 5, settledBy: 'mark' });
  });

  it('a text over the cap is stored cut, and its hash is of the stored text', () => {
    const f = fixture();
    const r = record(f, { text: 'y'.repeat(20_000) });
    expect(r.ok && r.value.cut).toBe(true);
    const row = rawRow(f, 1);
    expect(row.cut).toBe(1);
    expect(row.sha256).toBe(sha(row.text as string));
    expect(Buffer.byteLength(row.text as string)).toBeLessThanOrEqual(16_384);
  });

  it('a send key recorded twice for one session answers one row: the second call replays the first id, with no second journal record', () => {
    const f = fixture();
    const first = record(f, { composedKey: 'key-0123456789abcdef' });
    const again = record(f, { composedKey: 'key-0123456789abcdef', at: 9_999 });
    expect(again).toEqual({ ok: true, value: { id: idOf(first), cut: false, state: 'recorded', replay: true, offRecord: false } });
    expect(rowCount(f)).toBe(1);
    expect(f.journal.records).toEqual([1]);
  });

  it('a replay answers the first record\'s current state', () => {
    const f = fixture();
    const id = idOf(record(f, { composedKey: 'key-0123456789abcdef' }));
    expect(f.store.moveMessage(id, 'queue', 'route', 2_000).ok).toBe(true);
    const again = record(f, { composedKey: 'key-0123456789abcdef' });
    expect(again.ok && again.value).toEqual({ id, cut: false, state: 'queued', replay: true, offRecord: false });
  });

  it('the same key for another session records a second row', () => {
    const f = fixture();
    record(f, { composedKey: 'key-0123456789abcdef' });
    const other = record(f, { composedKey: 'key-0123456789abcdef', sessionId: 'lane-b-project-a' });
    expect(other).toEqual({ ok: true, value: { id: 2, cut: false, state: 'recorded', replay: false, offRecord: false } });
    expect(rowCount(f)).toBe(2);
  });

  it('the same key with other text refuses send-key-reused and writes nothing', () => {
    const f = fixture();
    record(f, { composedKey: 'key-0123456789abcdef' });
    expect(record(f, { composedKey: 'key-0123456789abcdef', text: 'something else' }))
      .toEqual({ ok: false, error: 'refused', detail: 'send-key-reused' });
    expect(rowCount(f)).toBe(1);
    expect(f.journal.records).toEqual([1]);
  });

  it('offRecord true is stored, read back through messageById, and answered', () => {
    const f = fixture();
    const r = record(f, { offRecord: true });
    expect(r).toEqual({ ok: true, value: { id: 1, cut: false, state: 'recorded', replay: false, offRecord: true } });
    expect(rawRow(f, 1).offRecord).toBe(1);
    expect(f.store.messageById(1)).toMatchObject({ kind: 'measured', value: { id: 1, offRecord: true } });
    record(f);
    expect(f.store.messageById(2)).toMatchObject({ kind: 'measured', value: { id: 2, offRecord: false } });
  });

  it('a replay answers the prior row\'s offRecord, whatever the retry says', () => {
    const f = fixture();
    record(f, { composedKey: 'key-0123456789abcdef', offRecord: true });
    const again = record(f, { composedKey: 'key-0123456789abcdef', offRecord: false });
    expect(again).toEqual({ ok: true, value: { id: 1, cut: false, state: 'recorded', replay: true, offRecord: true } });
    expect(rawRow(f, 1).offRecord).toBe(1);
  });

  it('a null key never dedupes', () => {
    const f = fixture();
    record(f);
    record(f);
    expect(rowCount(f)).toBe(2);
  });

  it('refuses an actor the identity port did not mint, and writes nothing (slug record-message-takes-a-recorded-actor)', () => {
    const f = fixture();
    const forged = { kind: 'operator', subject: 'Fixture browser abcdef01', issuer: 'account-gate', strength: 'operator' };
    // A look-alike literal, a copy of a minted actor and the account gate's own actor (not yet through the port) all refuse.
    for (const actor of [forged, { ...ACTOR }, gateActorOf('Fixture browser', 'abcdef0123456789')]) {
      const r = record(f, { actor: actor as never });
      expect(r.ok).toBe(false);
      expect(!r.ok && r.error).toBe('refused');
    }
    expect(rowCount(f)).toBe(0);
    expect(f.journal.records).toEqual([]);
  });

  it('refuses an empty session id, and writes nothing', () => {
    const f = fixture();
    expect(record(f, { sessionId: '' })).toEqual({ ok: false, error: 'refused', detail: 'sessionId: empty' });
    expect(rowCount(f)).toBe(0);
    expect(f.journal.records).toEqual([]);
  });

  it('a journal that refused at the open answers journal-unreadable and records nothing', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    const db = openOperatorModelDb(p);
    opened.push(db);
    const store = new OperatorModelStore(db, { kind: 'refused', code: 'bad-digest', detail: 'record 3' });
    const r = store.recordMessage({ at: 1, sessionId: 's', term: 1, actor: ACTOR, text: 't', mark: false, composedKey: null, offRecord: false });
    expect(r).toEqual({ ok: false, error: 'journal-unreadable', detail: 'bad-digest: record 3' });
    expect((db.prepare('SELECT count(*) AS c FROM operator_messages').get() as { c: number }).c).toBe(0);
  });

  it('a journal append that fails rolls the row back and answers the journal\'s word', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    const db = openOperatorModelDb(p);
    opened.push(db);
    const store = new OperatorModelStore(db, { kind: 'ready', issue: () => ({ ok: false, error: 'journal-unwritable', detail: 'EROFS' }) });
    const r = store.recordMessage({ at: 1, sessionId: 's', term: 1, actor: ACTOR, text: 't', mark: false, composedKey: null, offRecord: false });
    expect(r).toEqual({ ok: false, error: 'journal-unwritable', detail: 'EROFS' });
    expect((db.prepare('SELECT count(*) AS c FROM operator_messages').get() as { c: number }).c).toBe(0);
  });

  it('the issuer is asked inside the insert\'s transaction', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-opmodel-'));
    const db = openOperatorModelDb(p);
    opened.push(db);
    const seen: boolean[] = [];
    const store = new OperatorModelStore(db, { kind: 'ready', issue: () => { seen.push(db.isTransaction); return { ok: true, id: 1 }; } });
    store.recordMessage({ at: 1, sessionId: 's', term: 1, actor: ACTOR, text: 't', mark: false, composedKey: null, offRecord: false });
    expect(seen).toEqual([true]);
  });
});

describe('moveMessage: the one writer, by Table 1', () => {
  const STAMP_COLS = ['queuedAt', 'deliveredAt', 'pickedUpAt', 'settledAt', 'spentAt'] as const;
  const STAMP_OF: Record<MessageEvent, (typeof STAMP_COLS)[number] | null> = {
    queue: 'queuedAt', deliver: 'deliveredAt', 'pick-up': 'pickedUpAt', settle: 'settledAt', spend: 'spentAt', unsettle: null,
  };
  /** A row put in `state` straight through SQL, as a fixture: the store's own writer is what is under test. */
  const rowIn = (f: Fixture, state: MessageState): number => {
    const id = idOf(record(f));
    const settled = state === 'settled' ? { settledAt: 50, settledBy: 'acknowledge' } : { settledAt: null, settledBy: null };
    f.db.prepare('UPDATE operator_messages SET state = ?, settledAt = ?, settledBy = ? WHERE id = ?')
      .run(state, settled.settledAt, settled.settledBy, id);
    return id;
  };

  it('every accepted move writes the state and the event\'s stamp and nothing else; unsettle also clears the settlement pair', () => {
    for (const state of Object.keys(TABLE_1) as MessageState[]) {
      for (const [event, target] of Object.entries(TABLE_1[state]) as [MessageEvent, MessageState | 'stage'][]) {
        const f = fixture();
        const id = rowIn(f, state);
        const before = rawRow(f, id);
        const actor = EVENT_ACTORS[event][0]! as MessageActor;
        const r = f.store.moveMessage(id, event, actor, 777);
        const label = `${state} × ${event}`;
        expect(r.ok, label).toBe(true);
        const after = rawRow(f, id);
        const expected: Record<string, unknown> = { ...before, state: target === 'stage' ? 'recorded' : target };
        const stamp = STAMP_OF[event];
        if (stamp !== null && before[stamp] === null) expected[stamp] = 777;
        if (event === 'settle') expected.settledBy = actor === 'route' ? 'mark' : actor;
        if (event === 'unsettle') { expected.settledAt = null; expected.settledBy = null; }
        expect(after, label).toEqual(expected);
      }
    }
  });

  it('refuses a time that is not a non-negative safe integer, as recordMessage does, and writes nothing (F9)', () => {
    const f = fixture();
    const id = idOf(record(f));
    const before = rawRow(f, id);
    for (const at of [Number.NaN, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(f.store.moveMessage(id, 'queue', 'route', at), String(at))
        .toEqual({ ok: false, error: 'refused', detail: 'at: not a non-negative safe integer' });
    }
    expect(rawRow(f, id)).toEqual(before);
  });

  it('settle after unsettle stamps both settlement columns again', () => {
    const f = fixture();
    const id = rowIn(f, 'settled');
    expect(f.store.moveMessage(id, 'unsettle', 'boot-pass', 60).ok).toBe(true);
    expect(rawRow(f, id)).toMatchObject({ state: 'recorded', settledAt: null, settledBy: null });
    expect(f.store.moveMessage(id, 'settle', 'acknowledge', 70)).toEqual({ ok: true, value: { changed: true, state: 'settled', from: 'recorded' } });
    expect(rawRow(f, id)).toMatchObject({ state: 'settled', settledAt: 70, settledBy: 'acknowledge' });
  });

  it('unsettle returns the row to the furthest stage its stamps prove', () => {
    const f = fixture();
    const id = idOf(record(f));
    f.store.moveMessage(id, 'deliver', 'mail-lane', 10);
    f.store.moveMessage(id, 'settle', 'acknowledge', 20);
    expect(f.store.moveMessage(id, 'unsettle', 'boot-pass', 30)).toEqual({ ok: true, value: { changed: true, state: 'delivered', from: 'settled' } });
  });

  it('deliver on picked-up stamps deliveredAt and keeps the state', () => {
    const f = fixture();
    const id = idOf(record(f));
    f.store.moveMessage(id, 'pick-up', 'hook', 10);
    expect(f.store.moveMessage(id, 'deliver', 'mail-lane', 20)).toEqual({ ok: true, value: { changed: true, state: 'picked-up', from: 'picked-up' } });
    expect(rawRow(f, id)).toMatchObject({ state: 'picked-up', pickedUpAt: 10, deliveredAt: 20 });
    expect(f.store.moveMessage(id, 'deliver', 'mail-lane', 30)).toEqual({ ok: true, value: { changed: false, state: 'picked-up', from: 'picked-up' } });
    expect(rawRow(f, id)).toMatchObject({ deliveredAt: 20 });
  });

  it('a refused move changes no byte and says why; a move of an absent id is refused', () => {
    const f = fixture();
    const id = idOf(record(f));
    f.store.moveMessage(id, 'deliver', 'mail-lane', 10);
    const before = rawRow(f, id);
    const refused = f.store.moveMessage(id, 'queue', 'route', 20);
    expect(refused.ok).toBe(false);
    expect(!refused.ok && refused.error).toBe('refused');
    expect(!refused.ok && refused.detail).toMatch(/^move: queue by route on delivered$/);
    expect(rawRow(f, id)).toEqual(before);
    const wrongActor = f.store.moveMessage(id, 'settle', 'hook', 20);
    expect(!wrongActor.ok && wrongActor.detail).toMatch(/^actor:/);
    expect(f.store.moveMessage(999, 'queue', 'route', 1)).toEqual({ ok: false, error: 'refused', detail: 'absent: no message 999' });
  });

  it('a row whose state this build does not know reads as unknown and is never moved', () => {
    const f = fixture();
    const id = idOf(record(f));
    f.db.prepare("UPDATE operator_messages SET state = 'archived', settledBy = NULL WHERE id = ?").run(id);
    expect(f.store.messageById(id)).toMatchObject({ kind: 'measured', value: { state: 'unknown' } });
    const r = f.store.moveMessage(id, 'settle', 'acknowledge', 5);
    expect(!r.ok && r.detail).toMatch(/^unknown-state:/);
  });
});

describe('the readers', () => {
  it('unnudged answers a recorded row and a mark-settled row with no stamps, and no row with any of the three stamps', () => {
    const f = fixture();
    const plain = idOf(record(f));
    const marked = idOf(record(f, { mark: true }));
    const queued = idOf(record(f));
    f.store.moveMessage(queued, 'queue', 'route', 1);
    const delivered = idOf(record(f));
    f.store.moveMessage(delivered, 'deliver', 'mail-lane', 1);
    const picked = idOf(record(f));
    f.store.moveMessage(picked, 'pick-up', 'hook', 1);
    const acked = idOf(record(f));
    f.store.moveMessage(acked, 'settle', 'acknowledge', 1);
    // A mark-settled row the lane delivered (or the hook picked up) with no queue stamp: `deliver` may skip `queue`.
    const markedDelivered = idOf(record(f, { mark: true }));
    f.store.moveMessage(markedDelivered, 'deliver', 'mail-lane', 1);
    const markedPicked = idOf(record(f, { mark: true }));
    f.store.moveMessage(markedPicked, 'pick-up', 'hook', 1);
    expect(rawRow(f, markedDelivered)).toMatchObject({ state: 'settled', queuedAt: null, deliveredAt: 1 });
    const r = f.store.unnudged();
    expect(r.kind === 'measured' && r.value.map((x) => x.id)).toEqual([plain, marked]);
  });

  it('unsettledMessages: every row before settled, in id order', () => {
    const f = fixture();
    const a = idOf(record(f));
    idOf(record(f, { mark: true }));
    const c = idOf(record(f));
    f.store.moveMessage(c, 'deliver', 'mail-lane', 1);
    const r = f.store.unsettledMessages();
    expect(r.kind === 'measured' && r.value.map((x) => [x.id, x.state])).toEqual([[a, 'recorded'], [c, 'delivered']]);
  });

  it('messageSessionOf answers the session and no text', () => {
    const f = fixture();
    const id = idOf(record(f, { text: 'a private sentence' }));
    expect(f.store.messageSessionOf(id)).toEqual({ kind: 'measured', value: { sessionId: 'lane-a-project-a' } });
    expect(f.store.messageSessionOf(id + 1)).toEqual({ kind: 'measured', value: 'absent' });
  });

  it('messageById, messagesSince, lastOperatorMessage, highestMessageId and settledRows', () => {
    const f = fixture();
    expect(f.store.lastOperatorMessage()).toEqual({ kind: 'measured', value: 'none' });
    expect(f.store.highestMessageId()).toEqual({ kind: 'measured', value: 'none' });
    record(f, { at: 100 });
    record(f, { at: 200, mark: true });
    record(f, { at: 300 });
    expect(f.store.messagesSince(200)).toEqual({ kind: 'measured', value: 2 });
    expect(f.store.lastOperatorMessage()).toEqual({ kind: 'measured', value: { id: 3, at: 300 } });
    expect(f.store.highestMessageId()).toEqual({ kind: 'measured', value: 3 });
    const s = f.store.settledRows();
    expect(s.kind === 'measured' && s.value.map((x) => x.id)).toEqual([2]);
    expect(f.store.messageById(1)).toMatchObject({ kind: 'measured', value: { id: 1, text: 'hello', state: 'recorded', cut: false } });
    expect(f.store.messageById(9)).toEqual({ kind: 'measured', value: 'absent' });
  });

  it('every reader answers unmeasured, and every writer not-open, on a closed handle', () => {
    const f = fixture();
    record(f);
    f.db.close();
    for (const r of [f.store.messageById(1), f.store.messageSessionOf(1), f.store.unsettledMessages(), f.store.messagesSince(0),
      f.store.lastOperatorMessage(), f.store.highestMessageId(), f.store.settledRows(), f.store.unnudged()]) {
      expect(r.kind).toBe('unmeasured');
    }
    expect(record(f)).toMatchObject({ ok: false, error: 'not-open' });
    expect(f.store.moveMessage(1, 'queue', 'route', 1)).toMatchObject({ ok: false, error: 'not-open' });
    expect(f.store.recordRead(LINE)).toMatchObject({ ok: false, error: 'not-open' });
  });
});

describe('messagesPage: the chat thread door\'s words reader', () => {
  const ids = (r: ReturnType<OperatorModelStore['messagesPage']>): number[] => {
    if (r.kind !== 'measured') throw new Error(r.why);
    return r.value.rows.map((x) => x.id);
  };
  it('answers an empty store as no rows and no more', () => {
    const f = fixture();
    expect(f.store.messagesPage(null, 10)).toEqual({ kind: 'measured', value: { rows: [], more: false } });
  });
  it('answers every row oldest first when the page holds them all, with their text and offRecord', () => {
    const f = fixture();
    record(f, { text: 'one' });
    record(f, { text: 'two', offRecord: true, sessionId: 'lane-b-project-a' });
    const r = f.store.messagesPage(null, 10);
    expect(ids(r)).toEqual([1, 2]);
    expect(r).toMatchObject({ value: { more: false, rows: [{ text: 'one', offRecord: false }, { text: 'two', offRecord: true }] } });
  });
  it('answers the newest rows below beforeId, oldest first, with more true exactly while an older row exists', () => {
    const f = fixture();
    for (let i = 0; i < 5; i += 1) record(f, { at: 100 + i });
    const first = f.store.messagesPage(null, 2);
    expect(ids(first)).toEqual([4, 5]);
    expect(first).toMatchObject({ value: { more: true } });
    const second = f.store.messagesPage(4, 2);
    expect(ids(second)).toEqual([2, 3]);
    expect(second).toMatchObject({ value: { more: true } });
    const third = f.store.messagesPage(2, 2);
    expect(ids(third)).toEqual([1]);
    expect(third).toMatchObject({ value: { more: false } });
    // an exact page: the oldest returned is the first row, so there is no more
    expect(f.store.messagesPage(null, 5)).toMatchObject({ value: { more: false } });
    expect(f.store.messagesPage(null, 4)).toMatchObject({ value: { more: true } });
  });
  it('answers no rows and no more below the first id', () => {
    const f = fixture();
    record(f);
    expect(f.store.messagesPage(1, 10)).toEqual({ kind: 'measured', value: { rows: [], more: false } });
  });
  it('is unmeasured, with a reason, for a bad limit or a bad beforeId', () => {
    const f = fixture();
    record(f);
    for (const limit of [0, -1, 501, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) {
      const r = f.store.messagesPage(null, limit);
      expect(r.kind, `limit ${limit}`).toBe('unmeasured');
      expect(r.kind === 'unmeasured' && r.why).toMatch(/limit/);
    }
    expect(f.store.messagesPage(null, 500).kind).toBe('measured');
    expect(f.store.messagesPage(null, 1).kind).toBe('measured');
    for (const before of [0, -3, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) {
      const r = f.store.messagesPage(before, 10);
      expect(r.kind, `before ${before}`).toBe('unmeasured');
      expect(r.kind === 'unmeasured' && r.why).toMatch(/beforeId/);
    }
  });
  it('is unmeasured on a closed store, never an empty page', () => {
    const f = fixture();
    record(f);
    f.db.close();
    expect(f.store.messagesPage(null, 10).kind).toBe('unmeasured');
  });
});

const LINE: ReadLine = {
  at: 1, door: 'board', caller: 'overlord', scope: 'board', count: 3, outcome: 'ok', generation: 2, generationRead: 'measured',
  turnState: 'working',
};

describe('recordRead: the one writer of the read ledger', () => {
  it('writes a session\'s line and a console\'s line', () => {
    const f = fixture();
    expect(f.store.recordRead(LINE)).toEqual({ ok: true, value: { id: 1 } });
    expect(f.store.recordRead({ ...LINE, caller: 'operator', generation: null, generationRead: 'not-a-session', turnState: null }))
      .toEqual({ ok: true, value: { id: 2 } });
    expect(f.store.recordRead({ ...LINE, caller: 'reader', generation: null, generationRead: 'unmeasured', turnState: 'stale' }))
      .toEqual({ ok: true, value: { id: 3 } });
  });

  it('refuses each CHECK violation, and an unknown door, caller or turn word, before SQLite does', () => {
    const f = fixture();
    const bad: [string, Partial<Record<keyof ReadLine, unknown>>][] = [
      ['generation without measured', { generationRead: 'unmeasured' }],
      ['measured without generation', { generation: null }],
      ['operator with a turn', { caller: 'operator', generation: null, generationRead: 'not-a-session' }],
      ['session without a turn', { turnState: null }],
      ['operator not not-a-session', { caller: 'operator', turnState: null }],
      ['not-a-session for a session', { generation: null, generationRead: 'not-a-session' }],
      ['unknown door', { door: 'model' }],
      ['unknown caller', { caller: 'coordinator' }],
      ['unknown turn word', { turnState: 'idle' }],
      ['unknown generation word', { generationRead: 'guessed' }],
      ['negative count', { count: -1 }],
      ['empty scope', { scope: '' }],
      ['long scope', { scope: 's'.repeat(201) }],
      ['outcome not kebab', { outcome: 'Not Kebab' }],
      ['long outcome', { outcome: 'a'.repeat(41) }],
    ];
    const prepare = vi.spyOn(f.db, 'prepare');
    for (const [name, over] of bad) {
      const r = f.store.recordRead({ ...LINE, ...over } as ReadLine);
      expect(r.ok, name).toBe(false);
      expect(!r.ok && r.error, name).toBe('refused');
    }
    expect(prepare).not.toHaveBeenCalled();
    prepare.mockRestore();
    expect((f.db.prepare('SELECT count(*) AS c FROM read_ledger').get() as { c: number }).c).toBe(0);
  });
});

describe('readsBetween: the count closed-book reads (Overlord W1 door process B1)', () => {
  it('counts the named callers\' served lines in the closed span, never the operator\'s or an outside line', () => {
    const f = fixture();
    const served = { ...LINE, outcome: 'rows' };
    const reader = { ...served, caller: 'reader' as const, generation: null, generationRead: 'unmeasured' as const, turnState: 'stale' as const };
    const operator = { ...served, caller: 'operator' as const, generation: null, generationRead: 'not-a-session' as const, turnState: null };
    f.store.recordRead({ ...served, at: 99 });
    f.store.recordRead({ ...served, at: 100 });
    f.store.recordRead({ ...reader, at: 150 });
    f.store.recordRead({ ...operator, at: 150 });
    f.store.recordRead({ ...served, at: 200 });
    f.store.recordRead({ ...served, at: 201 });
    expect(f.store.readsBetween(['overlord', 'reader'], 100, 200)).toEqual({ kind: 'measured', value: 3 });
    expect(f.store.readsBetween(['overlord'], 100, 200)).toEqual({ kind: 'measured', value: 2 });
    expect(f.store.readsBetween(['overlord', 'reader'], 202, 300)).toEqual({ kind: 'measured', value: 0 });
  });
  it('leaves out the inbox\'s lines, and every line whose outcome is not the served one, so the inbox read that tells the Overlord a round is open never opens its book (the inbox plan, question 6)', () => {
    const f = fixture();
    const served = { ...LINE, outcome: 'rows' };
    f.store.recordRead({ ...served, at: 100, door: 'inbox' });
    f.store.recordRead({ ...served, at: 101, door: 'messages' });
    f.store.recordRead({ ...served, at: 102, door: 'board' });
    f.store.recordRead({ ...served, at: 103, door: 'history' });
    f.store.recordRead({ ...served, at: 104, door: 'sequence' });
    f.store.recordRead({ ...LINE, at: 105, door: 'messages', outcome: 'absent' });
    f.store.recordRead({ ...LINE, at: 106, door: 'board', outcome: 'unmeasured' });
    f.store.recordRead({ ...LINE, at: 107, door: 'board', outcome: 'read-ceiling', count: 0 });
    expect(f.store.readsBetween(['overlord', 'reader'], 0, 1000)).toEqual({ kind: 'measured', value: 4 });
  });
  it('is unmeasured, never zero, for a closed store, an empty or unknown caller list and a bad bound', () => {
    const f = fixture();
    expect(f.store.readsBetween([], 0, 1).kind).toBe('unmeasured');
    expect(f.store.readsBetween(['nobody' as never], 0, 1).kind).toBe('unmeasured');
    expect(f.store.readsBetween(['overlord'], -1, 1).kind).toBe('unmeasured');
    expect(f.store.readsBetween(['overlord'], 0, 1.5).kind).toBe('unmeasured');
    f.db.close();
    expect(f.store.readsBetween(['overlord'], 0, 1).kind).toBe('unmeasured');
  });
});

// The inbox plan, Task 2 (question 6, 20): the read ceiling's counter, and the two text-free readers.
const SERVED: ReadLine = { ...LINE, outcome: 'rows' };
const OPERATOR_LINE: ReadLine = { ...SERVED, caller: 'operator', generation: null, generationRead: 'not-a-session', turnState: null };

describe('servedReadsSince: the read ceiling\'s counter', () => {
  it('counts the door\'s served lines inside the window by every caller but the console, with the oldest one\'s time, and leaves out the console, other outcomes, other doors and the window\'s edge', () => {
    const f = fixture();
    f.store.recordRead({ ...SERVED, at: 1_000 });                                  // at the edge: not counted
    f.store.recordRead({ ...SERVED, at: 1_001 });
    f.store.recordRead({ ...SERVED, at: 1_500, caller: 'reader', generation: null, generationRead: 'unmeasured', turnState: 'stale' });
    f.store.recordRead({ ...OPERATOR_LINE, at: 1_200 });                           // the console: not counted
    f.store.recordRead({ ...SERVED, at: 1_300, outcome: 'unmeasured' });           // another outcome
    f.store.recordRead({ ...SERVED, at: 1_400, door: 'messages' });                // another door
    f.store.recordRead({ ...SERVED, at: 2_000 });
    expect(f.store.servedReadsSince('board', 1_000, 'overlord')).toEqual({ kind: 'measured', value: { count: 3, oldestAt: 1_001, lastRefusalAt: 'none' } });
  });
  it('answers the newest read-ceiling line\'s time for the door, in or out of the window', () => {
    const f = fixture();
    f.store.recordRead({ ...SERVED, at: 5_000 });
    f.store.recordRead({ ...SERVED, at: 100, outcome: 'read-ceiling', count: 0 });
    f.store.recordRead({ ...SERVED, at: 300, outcome: 'read-ceiling', count: 0 });
    f.store.recordRead({ ...SERVED, at: 900, outcome: 'read-ceiling', count: 0, door: 'messages' });
    expect(f.store.servedReadsSince('board', 4_000, 'overlord')).toEqual({ kind: 'measured', value: { count: 1, oldestAt: 5_000, lastRefusalAt: 300 } });
  });
  it('answers none and a zero count with no line, and unmeasured on a closed handle', () => {
    const f = fixture();
    expect(f.store.servedReadsSince('inbox', 0, 'overlord')).toEqual({ kind: 'measured', value: { count: 0, oldestAt: 'none', lastRefusalAt: 'none' } });
    expect(f.store.servedReadsSince('chat', 0, 'operator')).toEqual({ kind: 'measured', value: { count: 0, oldestAt: 'none', lastRefusalAt: 'none' } });
    f.db.close();
    expect(f.store.servedReadsSince('inbox', 0, 'overlord').kind).toBe('unmeasured');
    expect(f.store.servedReadsSince('chat', 0, 'operator').kind).toBe('unmeasured');
  });
  it('for the console counts only the console\'s served lines of the door and only the console\'s refusal line, so neither side spends the other\'s ceiling', () => {
    const f = fixture();
    f.store.recordRead({ ...OPERATOR_LINE, door: 'chat', at: 1_100 });
    f.store.recordRead({ ...OPERATOR_LINE, door: 'chat', at: 1_200 });
    f.store.recordRead({ ...OPERATOR_LINE, door: 'chat', at: 1_300, outcome: 'unmeasured' });   // another outcome
    f.store.recordRead({ ...OPERATOR_LINE, door: 'chat-history', at: 1_400 });                  // another door
    f.store.recordRead({ ...OPERATOR_LINE, door: 'chat', at: 400, outcome: 'read-ceiling', count: 0 });
    f.store.recordRead({ ...SERVED, door: 'chat', at: 1_500 });                                 // the Overlord's
    f.store.recordRead({ ...SERVED, door: 'chat', at: 1_600, caller: 'reader', generation: null, generationRead: 'unmeasured', turnState: 'stale' });
    f.store.recordRead({ ...SERVED, door: 'chat', at: 900, outcome: 'read-ceiling', count: 0 }); // the Overlord's refusal
    expect(f.store.servedReadsSince('chat', 1_000, 'operator'))
      .toEqual({ kind: 'measured', value: { count: 2, oldestAt: 1_100, lastRefusalAt: 400 } });
    expect(f.store.servedReadsSince('chat', 1_000, 'overlord'))
      .toEqual({ kind: 'measured', value: { count: 2, oldestAt: 1_500, lastRefusalAt: 900 } });
  });
  it('is unmeasured for a caller word that is neither', () => {
    const f = fixture();
    expect(f.store.servedReadsSince('chat', 0, 'reader' as never).kind).toBe('unmeasured');
  });
});

describe('unsettledFacts and messageFactsById: the text-free readers', () => {
  it('answer every fact of every unsettled row in id order, never trimmed, and no text or sha256 key', () => {
    const f = fixture();
    const a = idOf(record(f, { at: 100, term: 2, text: 'a private sentence' }));
    idOf(record(f, { at: 200, mark: true }));
    const c = idOf(record(f, { at: 300, text: 'x'.repeat(20_000) }));
    f.store.moveMessage(c, 'deliver', 'mail-lane', 1);
    const r = f.store.unsettledFacts();
    expect(r).toEqual({ kind: 'measured', value: [
      { id: a, at: 100, term: 2, state: 'recorded', cut: false },
      { id: c, at: 300, term: 1, state: 'delivered', cut: true },
    ] });
    for (const row of r.kind === 'measured' ? r.value : []) {
      expect(Object.keys(row).sort()).toEqual(['at', 'cut', 'id', 'state', 'term']);
    }
    expect(JSON.stringify(r)).not.toContain('private sentence');
  });
  it('keep a row whose state this build does not know, as an unknown fact, and leave settled and spent rows out (review 3389 F5)', () => {
    const f = fixture();
    const a = idOf(record(f, { at: 100 }));
    const b = idOf(record(f, { at: 200, text: 'a private sentence' }));
    const c = idOf(record(f, { at: 300 }));
    f.store.moveMessage(c, 'settle', 'acknowledge', 310);
    f.db.prepare("UPDATE operator_messages SET state = 'a-later-word' WHERE id = ?").run(b);   // a newer build's state, synthetic
    const r = f.store.unsettledFacts();
    expect(r).toEqual({ kind: 'measured', value: [
      { id: a, at: 100, term: 1, state: 'recorded', cut: false },
      { id: b, at: 200, term: 1, state: 'unknown', cut: false },
    ] });
    expect(JSON.stringify(r)).not.toContain('private sentence');
    expect(JSON.stringify(r)).not.toContain('a-later-word');
  });
  it('messageFactsById answers one message\'s facts, or absent', () => {
    const f = fixture();
    const id = idOf(record(f, { at: 50, text: 'a private sentence' }));
    f.store.moveMessage(id, 'settle', 'acknowledge', 60);
    const r = f.store.messageFactsById(id);
    expect(r).toEqual({ kind: 'measured', value: { id, at: 50, term: 1, state: 'settled', cut: false } });
    expect(Object.keys(r.kind === 'measured' && r.value !== 'absent' ? r.value : {}).sort()).toEqual(['at', 'cut', 'id', 'state', 'term']);
    expect(f.store.messageFactsById(id + 9)).toEqual({ kind: 'measured', value: 'absent' });
  });
  it('answer unmeasured on a closed handle', () => {
    const f = fixture();
    record(f);
    f.db.close();
    expect(f.store.unsettledFacts().kind).toBe('unmeasured');
    expect(f.store.messageFactsById(1).kind).toBe('unmeasured');
  });
});

describe('lastServedReadAt: the Overlord\'s proof of its current generation', () => {
  it('an empty inbox read (outcome rows, count 0) counts as served (call 1319, point 4)', () => {
    const f = fixture();
    f.store.recordRead({ ...SERVED, at: 1_500, generation: 7, door: 'inbox', count: 0 });
    expect(f.store.lastServedReadAt(7, 1_000)).toEqual({ kind: 'measured', value: 1_500 });
  });
  it('answers the newest served line of the generation after sinceMs, from any door, leaving out everything else', () => {
    const f = fixture();
    f.store.recordRead({ ...SERVED, at: 1_000, generation: 5 });                                   // at sinceMs: left out
    f.store.recordRead({ ...SERVED, at: 900, generation: 5 });                                     // before: left out
    f.store.recordRead({ ...SERVED, at: 1_100, generation: 5, door: 'inbox' });
    f.store.recordRead({ ...SERVED, at: 1_200, generation: 5, door: 'messages' });
    f.store.recordRead({ ...OPERATOR_LINE, at: 1_900, generation: 5 });                            // the console: left out
    f.store.recordRead({ ...SERVED, at: 1_800, generation: 5, outcome: 'refused' });               // another outcome
    f.store.recordRead({ ...SERVED, at: 1_850, generation: 5, outcome: 'unmeasured' });
    f.store.recordRead({ ...SERVED, at: 1_950, generation: 6 });                                   // another generation
    expect(f.store.lastServedReadAt(5, 1_000)).toEqual({ kind: 'measured', value: 1_200 });
    expect(f.store.lastServedReadAt(6, 1_000)).toEqual({ kind: 'measured', value: 1_950 });
  });

  it('a served line from a reader caller of the generation counts', () => {
    const f = fixture();
    f.store.recordRead({ ...SERVED, at: 2_000, generation: 5, caller: 'reader' });
    expect(f.store.lastServedReadAt(5, 0)).toEqual({ kind: 'measured', value: 2_000 });
  });

  it('answers none when nothing qualifies', () => {
    const f = fixture();
    expect(f.store.lastServedReadAt(5, 0)).toEqual({ kind: 'measured', value: 'none' });
    f.store.recordRead({ ...SERVED, at: 1_000, generation: 5 });
    expect(f.store.lastServedReadAt(5, 1_000)).toEqual({ kind: 'measured', value: 'none' });
    expect(f.store.lastServedReadAt(4, 0)).toEqual({ kind: 'measured', value: 'none' });
  });

  it('a bad argument answers unmeasured, and so does a closed handle', () => {
    const f = fixture();
    expect(f.store.lastServedReadAt(-1, 0).kind).toBe('unmeasured');
    expect(f.store.lastServedReadAt(1.5, 0).kind).toBe('unmeasured');
    expect(f.store.lastServedReadAt(1, -5).kind).toBe('unmeasured');
    expect(f.store.lastServedReadAt(Number.NaN, 0).kind).toBe('unmeasured');
    f.db.close();
    expect(f.store.lastServedReadAt(1, 0).kind).toBe('unmeasured');
  });
});
