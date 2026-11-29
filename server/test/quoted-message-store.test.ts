// Overlord W2, request ids B (Task B3): `OperatorModelStore.quotedMessage`, the mail fetch's quote read, and the read-ledger line rules
// it relies on (`readLineFault`, `lastServedReadAt`). Fixture files only, neutral names.
import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { gateActorOf } from '../src/accounts/audit.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, readLineFault, type PrivacyIssuer } from '../src/operatorModel/store.js';
import type { ReadLine } from '../../shared/operatorMessages.js';
import { mkTmp } from './tmpHelpers.js';

const ACTOR = attributionIdentity({ attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }) })
  .operator(gateActorOf('Fixture browser', 'abcdef0123456789'));
const sha = (s: string): string => createHash('sha256').update(s, 'utf8').digest('hex');
const TEXT = 'a sentence only the operator wrote';

function issuer(): PrivacyIssuer {
  let last = 0;
  return { kind: 'ready', issue(hi) { last = Math.max(hi ?? 0, last) + 1; return { ok: true, id: last }; } };
}
interface Fixture { db: DatabaseSync; store: OperatorModelStore }
const opened: DatabaseSync[] = [];
function fixture(): Fixture {
  const db = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-quoted-')));
  opened.push(db);
  return { db, store: new OperatorModelStore(db, issuer()) };
}
afterEach(() => { for (const d of opened.splice(0)) if (d.isOpen) d.close(); });

const record = (f: Fixture, over: Partial<Parameters<OperatorModelStore['recordMessage']>[0]> = {}): number => {
  const r = f.store.recordMessage({ at: 1_000, sessionId: 'lane-a-project-a', term: 1, actor: ACTOR, text: TEXT, mark: false, composedKey: null, offRecord: false, ...over });
  if (!r.ok) throw new Error(`${r.error}: ${r.detail}`);
  return r.value.id;
};
const ledger = (f: Fixture) => f.db.prepare('SELECT door, caller, scope, count, outcome, generation, generationRead, turnState, at FROM read_ledger ORDER BY id').all() as
  { door: string; caller: string; scope: string; count: number; outcome: string; generation: number | null; generationRead: string; turnState: string | null; at: number }[];

describe('quotedMessage', () => {
  it('an on-record message answers its text, the store\'s own rehash of it and its time', () => {
    const f = fixture();
    const id = record(f);
    expect(f.store.quotedMessage(id, { at: 5_000, caller: 'operator' })).toEqual({
      kind: 'measured', value: { kind: 'on-record', text: TEXT, rehash: sha(TEXT), at: 1_000 },
    });
  });

  it('the rehash is of the stored text, not the stored column taken on trust', () => {
    const f = fixture();
    const id = record(f);
    f.db.prepare('UPDATE operator_messages SET text = ? WHERE id = ?').run('a different sentence', id);
    expect(f.store.quotedMessage(id, { at: 5_000, caller: 'operator' })).toMatchObject({ value: { kind: 'on-record', rehash: sha('a different sentence') } });
  });

  it('a message recorded off the record answers off-record with no text anywhere in the answer or the ledger', () => {
    const f = fixture();
    const id = record(f, { offRecord: true });
    const r = f.store.quotedMessage(id, { at: 5_000, caller: 'operator' });
    expect(r).toEqual({ kind: 'measured', value: { kind: 'off-record' } });
    expect(JSON.stringify(r)).not.toContain('operator wrote');
    expect(JSON.stringify(r)).not.toContain('"text"');
    expect(JSON.stringify(ledger(f))).not.toContain('operator wrote');
  });

  it('fails closed: a row whose offRecord column holds any value but 0 is off the record', () => {
    const f = fixture();
    const id = record(f);
    // The column's CHECK would refuse a 2 (a later build's value), so the fixture writes it with checks off.
    f.db.exec('PRAGMA ignore_check_constraints = ON');
    f.db.prepare('UPDATE operator_messages SET offRecord = 2 WHERE id = ?').run(id);
    f.db.exec('PRAGMA ignore_check_constraints = OFF');
    expect((f.db.prepare('SELECT offRecord AS o FROM operator_messages WHERE id = ?').get(id) as { o: number }).o).toBe(2);
    const r = f.store.quotedMessage(id, { at: 5_000, caller: 'operator' });
    expect(r).toEqual({ kind: 'measured', value: { kind: 'off-record' } });
    expect(JSON.stringify(r)).not.toContain('operator wrote');
  });

  it('the offRecord column cannot hold NULL (so there is no NULL row to read)', () => {
    const f = fixture();
    const id = record(f);
    expect(() => f.db.prepare('UPDATE operator_messages SET offRecord = NULL WHERE id = ?').run(id)).toThrow();
  });

  it('answers absent for an id with no row', () => {
    const f = fixture();
    record(f);
    expect(f.store.quotedMessage(404, { at: 5_000, caller: 'operator' })).toEqual({ kind: 'measured', value: 'absent' });
  });

  it.each(['operator', 'recipient'] as const)('writes exactly one read-ledger line per call for the caller %s: served, off-record, absent', (caller) => {
    const f = fixture();
    const on = record(f);
    const off = record(f, { offRecord: true });
    expect(ledger(f)).toEqual([]);
    f.store.quotedMessage(on, { at: 5_000, caller });
    f.store.quotedMessage(off, { at: 5_001, caller });
    f.store.quotedMessage(404, { at: 5_002, caller });
    // The console's line is the console's (not-a-session, no turn); a recipient's reads neither its generation nor its turn, so
    // both are unmeasured: the ledger's own checks keep not-a-session and a null turn for the console.
    const base = caller === 'operator'
      ? { door: 'mail-quote', caller, generation: null, generationRead: 'not-a-session', turnState: null }
      : { door: 'mail-quote', caller, generation: null, generationRead: 'unmeasured', turnState: 'unmeasured' };
    expect(ledger(f)).toEqual([
      { ...base, scope: `message:${on}`, count: 1, outcome: 'rows', at: 5_000 },
      { ...base, scope: `message:${off}`, count: 0, outcome: 'off-record', at: 5_001 },
      { ...base, scope: 'message:404', count: 0, outcome: 'absent', at: 5_002 },
    ]);
  });

  it('a closed store answers unmeasured', () => {
    const f = fixture();
    const id = record(f);
    f.db.close();
    expect(f.store.quotedMessage(id, { at: 5_000, caller: 'operator' })).toMatchObject({ kind: 'unmeasured' });
  });

  it('a ledger that cannot take its line makes the read unmeasured and serves nothing', () => {
    const f = fixture();
    const id = record(f);
    f.db.exec('ALTER TABLE read_ledger RENAME TO read_ledger_gone');
    const r = f.store.quotedMessage(id, { at: 5_000, caller: 'operator' });
    expect(r).toMatchObject({ kind: 'unmeasured' });
    expect(JSON.stringify(r)).not.toContain('operator wrote');
  });
});

describe('readLineFault and the recipient\'s line', () => {
  const line = (over: Partial<ReadLine>): ReadLine => ({ at: 1, caller: 'recipient', door: 'mail-quote', scope: 'message:1', count: 1, outcome: 'rows',
    generation: null, generationRead: 'unmeasured', turnState: 'unmeasured', ...over });

  it('accepts a recipient line whose generation and turn are unmeasured', () => {
    expect(readLineFault(line({}))).toBeNull();
  });
  it('refuses a recipient line with no turn: a null turn is the console\'s alone', () => {
    expect(readLineFault(line({ turnState: null }))).toContain('turnState');
  });
  it('refuses a recipient line that claims not-a-session: that is the console\'s alone', () => {
    expect(readLineFault(line({ generationRead: 'not-a-session' }))).toContain('generationRead');
  });
  it('leaves an overlord line as it was: a measured generation and a turn are accepted, not-a-session and no turn are refused', () => {
    expect(readLineFault(line({ caller: 'overlord', door: 'messages', generation: 2, generationRead: 'measured', turnState: 'working' }))).toBeNull();
    expect(readLineFault(line({ caller: 'overlord', door: 'messages', generationRead: 'not-a-session', turnState: null }))).not.toBeNull();
  });

  it('lastServedReadAt never counts a recipient\'s line, and still counts an overlord\'s', () => {
    const f = fixture();
    // A recipient line written through the store's own quote read, as the fetch writes it.
    const id = record(f);
    expect(f.store.quotedMessage(id, { at: 9_000, caller: 'recipient' })).toMatchObject({ kind: 'measured' });
    expect(ledger(f).map((l) => l.caller)).toEqual(['recipient']);
    // generation null: it cannot match `generation = ?`, whichever generation is asked.
    expect(f.store.lastServedReadAt(0, 0)).toEqual({ kind: 'measured', value: 'none' });
    expect(f.store.lastServedReadAt(1, 0)).toEqual({ kind: 'measured', value: 'none' });
    const w = f.store.recordRead({ at: 8_000, caller: 'overlord', door: 'messages', scope: 'all', count: 1, outcome: 'rows',
      generation: 1, generationRead: 'measured', turnState: 'working' });
    expect(w.ok).toBe(true);
    expect(f.store.lastServedReadAt(1, 0)).toEqual({ kind: 'measured', value: 8_000 });
  });
});
