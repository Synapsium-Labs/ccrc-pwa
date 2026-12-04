// Overlord W2r PR 3, Tasks 2 to 4 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C95, §9.4 rules
// 10 and 11): the research lane's rows in the private store. Migration 5's four tables, the ask door's one write (the question,
// its egress count and its ledger line in one transaction), the retry dedupe, the mover through RESEARCH_MOVES, retention and
// the wipe form. Fixture files only: every path is under a `mkTmp` directory; the privacy journal is a double.
import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { OPERATOR_MODEL_MIGRATIONS, RESEARCH_TABLES } from '../src/operatorModel/schema.js';
import { defaultOperatorModelDbPath, openOperatorModelDb } from '../src/operatorModel/db.js';
import { OperatorModelStore, type PrivacyIssuer, type ResearchAskWrite } from '../src/operatorModel/store.js';
import { moveResearchQuestion, wipeResearchInTx } from '../src/operatorModel/researchStore.js';
import { researchRetentionCutoffs } from '../src/coord/researchRetention.js';
import { RESEARCH_ADDRESS_UNRESOLVED, RESEARCH_SHADOW } from '../../shared/research.js';
import type { ReadLine } from '../../shared/operatorMessages.js';
import { mkTmp } from './tmpHelpers.js';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;
const KEY = 'a'.repeat(32);
const issuer: PrivacyIssuer = { kind: 'ready', issue: (h) => ({ ok: true, id: (h ?? 0) + 1 }) };

interface Fixture { db: DatabaseSync; store: OperatorModelStore }
const opened: DatabaseSync[] = [];
function fixture(): Fixture {
  const db = openOperatorModelDb(defaultOperatorModelDbPath(mkTmp('ccrc-research-store-')));
  opened.push(db);
  return { db, store: new OperatorModelStore(db, issuer) };
}
afterEach(() => { for (const db of opened.splice(0)) if (db.isOpen) db.close(); });

const ask = (over: Partial<ResearchAskWrite> = {}): ResearchAskWrite => ({
  at: NOW, generation: 3, opKey: KEY, mode: 'shadow', state: 'recorded',
  question: { ask: 'What is the latest zlib release?', fields: [{ name: 'latest', type: 'version' }], seeds: [] },
  verdicts: { refused: null, seed: null, addresses: RESEARCH_ADDRESS_UNRESOLVED }, egress: null, ...over,
});
const line = (over: Partial<ReadLine> = {}): ReadLine => ({
  at: NOW, door: 'research', caller: 'overlord', scope: 'ask', count: 0, outcome: RESEARCH_SHADOW, generation: 3,
  generationRead: 'measured', turnState: 'working', ...over,
});
const count = (f: Fixture, table: string): number => (f.db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;
const columns = (f: Fixture, table: string): string[] =>
  (f.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
const ok = <T>(r: { ok: true; value: T } | { ok: false; error: string; detail: string }): T => {
  if (!r.ok) throw new Error(`${r.error}: ${r.detail}`);
  return r.value;
};

describe('migration 5: the research tables', () => {
  it('a fresh store has the four tables with their columns, and RESEARCH_TABLES is the migration\'s list', () => {
    const f = fixture();
    expect((f.db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(5);
    expect(columns(f, 'research_questions')).toEqual(['id', 'at', 'generation', 'opKey', 'mode', 'ask', 'fields', 'seeds', 'verdicts', 'state', 'cause', 'settledAt', 'fetches', 'searches']);
    expect(columns(f, 'research_pages')).toEqual(['id', 'questionId', 'at', 'url', 'host', 'status', 'reason', 'sha256', 'text', 'cut']);
    expect(columns(f, 'research_records')).toEqual(['id', 'questionId', 'at', 'attempt', 'record', 'verdict']);
    expect(columns(f, 'egress_refusals')).toEqual(['id', 'at', 'door', 'throttled']);
    const created = [...OPERATOR_MODEL_MIGRATIONS[4]!.matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]);
    expect(created).toEqual([...RESEARCH_TABLES]);
    expect(OPERATOR_MODEL_MIGRATIONS[4]).not.toMatch(/CHECK/);
  });

  it('a store at schema 4 reaches 5 with its rows kept', () => {
    const p = defaultOperatorModelDbPath(mkTmp('ccrc-research-store-old-'));
    const old = openOperatorModelDb(p);
    old.exec(`DROP TABLE ${RESEARCH_TABLES.join('; DROP TABLE ')}; PRAGMA user_version = 4`);
    old.prepare('INSERT INTO read_ledger (at, door, caller, scope, count, outcome, generation, generationRead, turnState) VALUES (1, ?, ?, ?, 0, ?, 1, ?, ?)')
      .run('board', 'overlord', 'all', 'rows', 'measured', 'working');
    old.close();
    const db = openOperatorModelDb(p);
    opened.push(db);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(5);
    expect((db.prepare('SELECT count(*) AS c FROM read_ledger').get() as { c: number }).c).toBe(1);
    expect((db.prepare('SELECT count(*) AS c FROM research_questions').get() as { c: number }).c).toBe(0);
  });
});

describe('recordResearchAsk: the question, its count and its line in one transaction', () => {
  it('does not reissue question IDs when retention and a wipe empty the same database', () => {
    const f = fixture();
    const write = () => ok(f.store.recordResearchAsk(ask({ opKey: null }), line())).id;
    const first = write();
    ok(f.store.deleteResearchThrough(researchRetentionCutoffs(NOW + 181 * DAY, { ok: true, days: 180 })));
    expect(count(f, 'research_questions')).toBe(0);
    const second = write();
    expect(second).toBeGreaterThan(first);
    wipeResearchInTx(f.db);
    expect(count(f, 'research_questions')).toBe(0);
    expect(write()).toBeGreaterThan(second);
  });

  it('records the question masked as given, its verdicts and state, and the line; answers the id', () => {
    const f = fixture();
    const r = ok(f.store.recordResearchAsk(ask(), line()));
    expect(r).toEqual({ id: 1, replay: false });
    const row = f.db.prepare('SELECT * FROM research_questions WHERE id = 1').get() as Record<string, unknown>;
    expect(row).toMatchObject({ at: NOW, generation: 3, opKey: KEY, mode: 'shadow', state: 'recorded', ask: 'What is the latest zlib release?', cause: null, settledAt: null, fetches: 0, searches: null });
    expect(JSON.parse(String(row.verdicts))).toEqual({ refused: null, seed: null, addresses: 'unresolved' });
    expect(JSON.parse(String(row.fields))).toEqual([{ name: 'latest', type: 'version' }]);
    expect(count(f, 'egress_refusals')).toBe(0);
    expect(f.db.prepare('SELECT door, outcome, count FROM read_ledger').all()).toEqual([{ door: 'research', outcome: RESEARCH_SHADOW, count: 0 }]);
  });

  it('a refused question counts one egress refusal; a throttled one is recorded throttled and does not count', () => {
    const f = fixture();
    ok(f.store.recordResearchAsk(ask({ state: 'refused', egress: { door: 'research', throttled: false } }), line()));
    ok(f.store.recordResearchAsk(ask({ opKey: 'b'.repeat(32), state: 'refused', egress: { door: 'research', throttled: true } }), line()));
    expect(f.db.prepare('SELECT door, throttled FROM egress_refusals ORDER BY id').all()).toEqual([{ door: 'research', throttled: 0 }, { door: 'research', throttled: 1 }]);
    expect(f.store.egressRefusalsSince(NOW - 1)).toEqual({ kind: 'measured', value: [{ at: NOW, throttled: false }, { at: NOW, throttled: true }] });
    expect(f.store.egressRefusalsSince(NOW)).toEqual({ kind: 'measured', value: [] });
  });

  it('a retry with the same generation and operation key answers the first id: no second row, no second count', () => {
    const f = fixture();
    const first = ok(f.store.recordResearchAsk(ask({ state: 'refused', egress: { door: 'research', throttled: false } }), line()));
    const again = ok(f.store.recordResearchAsk(ask({ state: 'refused', egress: { door: 'research', throttled: false } }), line()));
    expect(again).toEqual({ id: first.id, replay: true });
    expect(count(f, 'research_questions')).toBe(1);
    expect(count(f, 'egress_refusals')).toBe(1);
    // Another generation, or no key, is a new question.
    expect(ok(f.store.recordResearchAsk(ask({ generation: 4 }), line({ generation: 4 }))).replay).toBe(false);
    expect(ok(f.store.recordResearchAsk(ask({ opKey: null }), line())).replay).toBe(false);
    expect(ok(f.store.recordResearchAsk(ask({ opKey: null }), line())).replay).toBe(false);
    expect(count(f, 'research_questions')).toBe(4);
  });

  it('the store\'s own unique key stands under the writer: a second row with the same generation and operation key is refused by SQLite', () => {
    const f = fixture();
    const insert = (opKey: string | null): void => {
      f.db.prepare(`INSERT INTO research_questions (at, generation, opKey, mode, ask, fields, seeds, verdicts, state)
        VALUES (1, '3', ?, 'shadow', 'a', '[]', '[]', '{}', 'recorded')`).run(opKey);
    };
    insert(KEY);
    expect(() => insert(KEY)).toThrow(/UNIQUE/);
    insert(null);
    insert(null);
    expect(count(f, 'research_questions')).toBe(3);
  });

  it('a line the ledger refuses rolls the whole write back: no question stands without its line', () => {
    const f = fixture();
    const r = f.store.recordResearchAsk(ask({ state: 'refused', egress: { door: 'research', throttled: false } }), line({ turnState: null }));
    expect(r).toMatchObject({ ok: false, error: 'refused' });
    expect(count(f, 'research_questions')).toBe(0);
    expect(count(f, 'egress_refusals')).toBe(0);
    expect(count(f, 'read_ledger')).toBe(0);
  });

  it('a write SQLite refuses answers write-failed and leaves nothing', () => {
    const f = fixture();
    f.db.exec('CREATE TRIGGER no_lines BEFORE INSERT ON read_ledger BEGIN SELECT RAISE(ABORT, \'disk\'); END');
    expect(f.store.recordResearchAsk(ask(), line())).toMatchObject({ ok: false, error: 'write-failed' });
    expect(count(f, 'research_questions')).toBe(0);
  });

  it('refuses an ask outside its shape before any write', () => {
    const f = fixture();
    expect(f.store.recordResearchAsk(ask({ state: 'answered' as never }), line())).toMatchObject({ ok: false, error: 'refused' });
    expect(f.store.recordResearchAsk(ask({ opKey: 'not-a-key' }), line())).toMatchObject({ ok: false, error: 'refused' });
    expect(f.store.recordResearchAsk(ask({ mode: 'loud' as never }), line())).toMatchObject({ ok: false, error: 'refused' });
    expect(f.store.recordResearchAsk(ask({ egress: { door: 'relay' as never, throttled: false } }), line())).toMatchObject({ ok: false, error: 'refused' });
    expect(count(f, 'research_questions')).toBe(0);
  });
});

describe('moveResearchQuestion: only through RESEARCH_MOVES', () => {
  it('a move of the table changes the row, a refused one changes nothing and answers what it found', () => {
    const f = fixture();
    const id = ok(f.store.recordResearchAsk(ask({ mode: 'live', state: 'queued' }), line())).id;
    expect(ok(f.store.moveResearchQuestion(id, 'answered', null, NOW + 1))).toMatchObject({ changed: false, state: 'queued', why: 'not-a-move' });
    expect(ok(f.store.moveResearchQuestion(id, 'running', null, NOW + 1))).toEqual({ changed: true, state: 'running' });
    expect(ok(f.store.moveResearchQuestion(id, 'failed', null, NOW + 2))).toMatchObject({ changed: false, why: 'cause-missing' });
    expect(ok(f.store.moveResearchQuestion(id, 'failed', 'deadline', NOW + 3))).toEqual({ changed: true, state: 'failed' });
    expect(f.db.prepare('SELECT state, cause, settledAt FROM research_questions WHERE id = ?').get(id)).toEqual({ state: 'failed', cause: 'deadline', settledAt: NOW + 3 });
    expect(ok(f.store.moveResearchQuestion(id, 'withdrawn', null, NOW + 4))).toMatchObject({ changed: false, state: 'failed', why: 'terminal' });
    expect(ok(f.store.moveResearchQuestion(999, 'running', null, NOW))).toMatchObject({ changed: false, state: 'absent' });
  });

  it('a raced move changes no row: the UPDATE re-checks the state from the table', () => {
    const f = fixture();
    const id = ok(f.store.recordResearchAsk(ask({ mode: 'live', state: 'queued' }), line())).id;
    // Another writer moves it to withdrawn between the mover's read and its UPDATE: a handle that does so just before the UPDATE
    // is prepared.
    const racing = new Proxy(f.db, {
      get(t, p) {
        if (p === 'prepare') {
          return (sql: string) => {
            if (sql.startsWith('UPDATE research_questions')) t.prepare("UPDATE research_questions SET state = 'withdrawn' WHERE id = ?").run(id);
            return t.prepare(sql);
          };
        }
        const v = Reflect.get(t, p) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      },
    });
    const r = moveResearchQuestion(racing, id, 'running', null, NOW);
    expect(f.db.prepare('SELECT state FROM research_questions WHERE id = ?').get(id)).toEqual({ state: 'withdrawn' });
    expect(r).toEqual({ changed: false, state: 'queued', why: 'raced' });
  });
});

describe('retention and the wipe form (§9.4 rules 10 and 11)', () => {
  const seed = (f: Fixture, at: number, key: string): number => {
    const id = ok(f.store.recordResearchAsk(ask({ at, opKey: key, state: 'refused', egress: { door: 'research', throttled: false } }), line({ at }))).id;
    f.db.prepare('INSERT INTO research_pages (questionId, at, url, host, status) VALUES (?, ?, ?, ?, ?)').run(id, at, 'https://docs.example.org/', 'docs.example.org', 'served');
    f.db.prepare('INSERT INTO research_records (questionId, at, attempt, record, verdict) VALUES (?, ?, 1, ?, ?)').run(id, at, '{}', 'ok');
    return id;
  };

  it('questions past the setting go with their pages and records; pages past seven days go alone; newer rows stay', () => {
    const f = fixture();
    const old = seed(f, NOW - 200 * DAY, '1'.repeat(32));
    const mid = seed(f, NOW - 10 * DAY, '2'.repeat(32));
    const fresh = seed(f, NOW - DAY / 2, '3'.repeat(32));
    const gone = ok(f.store.deleteResearchThrough(researchRetentionCutoffs(NOW, { ok: true, days: 180 })));
    expect(gone).toEqual({ questions: 1, pages: 2, records: 1, refusals: 2 });
    expect((f.db.prepare('SELECT id FROM research_questions ORDER BY id').all() as { id: number }[]).map((r) => r.id)).toEqual([mid, fresh]);
    expect((f.db.prepare('SELECT questionId FROM research_pages').all() as { questionId: number }[]).map((r) => r.questionId)).toEqual([fresh]);
    expect((f.db.prepare('SELECT questionId FROM research_records ORDER BY questionId').all() as { questionId: number }[]).map((r) => r.questionId)).toEqual([mid, fresh]);
    expect(old).toBe(1);
    expect(count(f, 'egress_refusals')).toBe(1);
  });

  it('an unreadable setting deletes no question and no record, and still the old pages', () => {
    const f = fixture();
    seed(f, NOW - 400 * DAY, '1'.repeat(32));
    const gone = ok(f.store.deleteResearchThrough(researchRetentionCutoffs(NOW, { ok: false, detail: 'unreadable' })));
    expect(gone).toMatchObject({ questions: 0, records: 0, pages: 1 });
    expect(count(f, 'research_questions')).toBe(1);
    expect(count(f, 'research_records')).toBe(1);
  });

  it('the wipe form deletes every row of every research table in the caller\'s transaction, and nothing else', () => {
    const f = fixture();
    seed(f, NOW, '1'.repeat(32));
    for (const t of RESEARCH_TABLES) expect(count(f, t), t).toBeGreaterThan(0);
    f.db.exec('BEGIN IMMEDIATE');
    wipeResearchInTx(f.db);
    f.db.exec('COMMIT');
    for (const t of RESEARCH_TABLES) expect(count(f, t), t).toBe(0);
    expect(count(f, 'read_ledger')).toBe(1);
  });
});
