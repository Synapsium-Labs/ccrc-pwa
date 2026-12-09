// Page memory's one writer (Docs interactive pages design §6.1, §6.4; plan M1.2): the two tables' reads and writes over a
// real `coord.db`, every verdict built by hand (the decisions are M1.3's, `page-memory-batch.test.ts`). A fixture HOME only.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PAGE_MEMORY_MAX_BOX_BYTES, PAGE_MEMORY_MAX_CHANGES, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_PAGES, PAGE_MEMORY_MAX_PROJECT_BYTES,
  PAGE_MEMORY_MAX_VALUE_BYTES, PAGE_MEMORY_RECENT_BATCHES,
  type PageMemoryAnswer, type PageMemoryBatch, type PageMemoryChange, type PageMemoryPlace,
} from '../../shared/pageMemory.js';
import { openCoordDb } from '../src/coord/db.js';
import {
  PAGE_MEMORY_MAX_KEPT_BYTES, parseBatch, verdictOfBatch, type AppliedVerdict, type PageMemoryRecentBatch,
} from '../src/coord/pageMemoryPolicy.js';
import {
  applyBatch, clearPages, listPages, mintHandle, pageCount, readPage, readRevision, readStored, readValues, roomLeft,
  type PageKey,
} from '../src/coord/pageMemoryStore.js';
import { mkTmp } from './tmpHelpers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_COORD = path.join(HERE, '..', '..', 'deploy', 'backup-coord.mjs');

const opened: DatabaseSync[] = [];
afterEach(() => { while (opened.length > 0) { try { opened.pop()!.close(); } catch { /* already closed */ } } });
function fresh(): { db: DatabaseSync; file: string } {
  const file = path.join(mkTmp('ccrc-page-memory-'), '.ccrc', 'coord.db');
  const db = openCoordDb(file);
  opened.push(db);
  return { db, file };
}

const page = (over: Partial<PageKey> = {}): PageKey =>
  ({ scope: 'project-a', view: ':default', section: 'specs', path: 'a.md', ...over });

/** What the policy decides a batch against: the store's room and its count of rows, as the doors read them. */
const roomOf = (db: DatabaseSync, key: PageKey): { page: number; project: number; box: number; pages: number } =>
  ({ ...roomLeft(db, key), pages: pageCount(db) });

type ApplyVerdict = Extract<AppliedVerdict, { kind: 'apply' }>;
const BATCH: PageMemoryRecentBatch = { id: 'a'.repeat(32), digest: '0123456789abcdef', revision: 1, prev: 0, codes: 's' };
/** The answer `BATCH` keeps, for a hand-built `retried` verdict. */
const ANSWER: PageMemoryAnswer = { ok: true, revision: 1, prev: 0, results: [{ key: 'k', ok: true, rev: 1 }] };

/** A hand-built `apply` verdict: one set of `key` landing at the page's next revision, as the policy would answer it. */
function setting(key: string, value: string, revision: number, over: Partial<ApplyVerdict> = {}): ApplyVerdict {
  return {
    kind: 'apply',
    answer: { ok: true, revision, prev: revision - 1, results: [{ key, ok: true, rev: revision }] },
    removals: [],
    sets: [{ key, value, bytes: Buffer.byteLength(key) + Buffer.byteLength(value) }],
    landed: true, anchor: null, defaultRef: null, recentBatches: [BATCH],
    ...over,
  };
}

/** A batch a hand-built verdict could have been decided for: one change per row of its answer, and the id it records last. */
function batchFor(v: AppliedVerdict): PageMemoryBatch {
  const id = v.kind === 'apply' ? (v.recentBatches?.[v.recentBatches.length - 1]?.id ?? BATCH.id) : BATCH.id;
  return { id, epoch: 0, place: { kind: 'folder' }, changes: v.answer.results.map((_, i) => ({ key: `k${i}`, seenRev: 0 })) };
}
/** `applyBatch` with that batch: the cases below build the verdict by hand, and the batch only has to match it. */
const apply = (db: DatabaseSync, key: PageKey, v: AppliedVerdict, by: string, now: number): void => applyBatch(db, key, batchFor(v), v, by, now);

describe('the handles (plan M1.2)', () => {
  it('two pages get two distinct 32-hex handles, a clear keeps a page\'s handle, and no later page takes one', () => {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 1), 'sess-a', 10);
    apply(db,page({ path: 'b.md' }), setting('k', '1', 1), 'sess-a', 10);
    const a = readPage(db, page())!.handle;
    const b = readPage(db, page({ path: 'b.md' }))!.handle;
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(b).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
    expect(clearPages(db, { handles: [a] })).toBe(1);
    expect(readPage(db, page())!.handle).toBe(a);
    apply(db,page({ path: 'c.md' }), setting('k', '1', 1), 'sess-a', 11);
    const c = readPage(db, page({ path: 'c.md' }))!.handle;
    expect([a, b]).not.toContain(c);
    expect(mintHandle()).toMatch(/^[0-9a-f]{32}$/);
    expect(mintHandle()).not.toBe(mintHandle());
  });

  it('the pages table declares design §6.1\'s primary key, never an implicit row number', () => {
    const { db } = fresh();
    const cols = db.prepare("SELECT name, pk FROM pragma_table_info('docs_page_memory_pages') WHERE pk > 0 ORDER BY pk").all() as { name: string; pk: number }[];
    expect(cols.map((c) => c.name)).toEqual(['scope', 'view', 'section', 'path']);
    const values = db.prepare("SELECT name FROM pragma_table_info('docs_page_memory') WHERE pk > 0 ORDER BY pk").all() as { name: string }[];
    expect(values.map((c) => c.name)).toEqual(['scope', 'view', 'section', 'path', 'key']);
  });
});

describe('backup carries the tables (design §6.4)', () => {
  it('a snapshot taken as the update\'s backup holds both tables\' rows, and each page keeps its handle', () => {
    const { db, file } = fresh();
    apply(db,page(), setting('k', '"v"', 1, { anchor: null, defaultRef: 'refs/heads/main' }), 'sess-a', 10);
    const handle = readPage(db, page())!.handle;
    const dest = path.join(mkTmp('ccrc-page-memory-snap-'), 'coord.db');
    const r = spawnSync(process.execPath, ['--no-warnings', BACKUP_COORD, file, dest], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    expect(existsSync(dest)).toBe(true);
    const copy = new DatabaseSync(dest);
    opened.push(copy);
    expect(copy.prepare('SELECT handle, revision, defaultRef FROM docs_page_memory_pages').all()).toEqual([{ handle, revision: 1, defaultRef: 'refs/heads/main' }]);
    expect(copy.prepare('SELECT key, value, savedBy FROM docs_page_memory').all()).toEqual([{ key: 'k', value: '"v"', savedBy: 'sess-a' }]);
  });
});

describe('applyBatch (one transaction, the verdict applied as given)', () => {
  it('writes nothing for a retried batch', () => {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 1), 's', 10);
    apply(db,page(), { kind: 'retried', answer: ANSWER }, 's', 20);
    expect(readPage(db, page())).toMatchObject({ revision: 1, savedAt: 10 });
    expect(readValues(db, page())).toEqual([{ key: 'k', value: '1', rev: 1, bytes: 2 }]);
  });

  it('creates the row only when something landed, at revision 0 and epoch 0 before the batch raises it', () => {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 0, { landed: false, sets: [], recentBatches: [BATCH] }), 's', 10);
    expect(readPage(db, page())).toBeNull();
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory_pages').get()).toEqual({ c: 0 });
    apply(db,page(), setting('k', '1', 1), 's', 11);
    expect(readPage(db, page())).toMatchObject({ revision: 1, epoch: 0, savedAt: 11, bytes: 2, keys: 1, anchor: null, defaultRef: null });
  });

  it('stores recentBatches exactly as the verdict gives them, and parses them back', () => {
    const { db } = fresh();
    const batches: PageMemoryRecentBatch[] = [BATCH, { id: 'b'.repeat(32), digest: null, revision: 1, prev: 1, codes: 'kr' }];
    apply(db,page(), setting('k', '1', 1, { recentBatches: batches }), 's', 10);
    expect(db.prepare('SELECT recentBatches FROM docs_page_memory_pages').get()).toEqual({ recentBatches: JSON.stringify(batches) });
    expect(readPage(db, page())!.recentBatches).toEqual(batches);
  });

  it('records anchor and default ref only on a row that has none', () => {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 1, { anchor: 'c'.repeat(40), defaultRef: 'refs/heads/main' }), 's', 10);
    apply(db,page(), setting('j', '2', 2, { anchor: 'd'.repeat(40), defaultRef: 'refs/heads/other' }), 's', 11);
    expect(readPage(db, page())).toMatchObject({ anchor: 'c'.repeat(40), defaultRef: 'refs/heads/main' });
    apply(db,page({ path: 'n.md' }), setting('j', '2', 1), 's', 11);
    apply(db,page({ path: 'n.md' }), setting('i', '3', 2, { anchor: 'e'.repeat(40) }), 's', 12);
    expect(readPage(db, page({ path: 'n.md' }))).toMatchObject({ anchor: 'e'.repeat(40), defaultRef: null });
  });

  it('removes, replaces and totals: revision, bytes and keys follow the values table, savedAt moves only on a landing', () => {
    const { db } = fresh();
    apply(db,page(), { ...setting('a', '"xx"', 1), sets: [
      { key: 'a', value: '"xx"', bytes: 5 }, { key: 'b', value: '1', bytes: 2 }, { key: 'c', value: '[]', bytes: 3 },
    ] }, 'sess-a', 10);
    expect(readPage(db, page())).toMatchObject({ revision: 1, bytes: 10, keys: 3, savedAt: 10 });
    apply(db,page(), { ...setting('a', '"y"', 2, { removals: ['b'] }), sets: [{ key: 'a', value: '"y"', bytes: 4 }] }, 'sess-b', 20);
    expect(readValues(db, page())).toEqual([
      { key: 'a', value: '"y"', rev: 2, bytes: 4 },
      { key: 'c', value: '[]', rev: 1, bytes: 3 },
    ]);
    expect(readPage(db, page())).toMatchObject({ revision: 2, bytes: 7, keys: 2, savedAt: 20 });
    expect(db.prepare("SELECT savedBy FROM docs_page_memory WHERE key = 'a'").get()).toEqual({ savedBy: 'sess-b' });
    // A batch on an existing row that lands nothing: the revision is the answer's, savedAt stays, the list is recorded.
    const second: PageMemoryRecentBatch = { id: 'e'.repeat(32), digest: 'fedcba9876543210', revision: 2, prev: 2, codes: '' };
    apply(db,page(), { ...setting('a', '1', 2, { landed: false, sets: [], recentBatches: [BATCH, second] }) }, 'sess-c', 30);
    expect(readPage(db, page())).toMatchObject({ revision: 2, bytes: 7, keys: 2, savedAt: 20 });
    expect(readPage(db, page())!.recentBatches).toEqual([BATCH, second]);
  });

  it('a transaction that throws leaves nothing behind', () => {
    const { db } = fresh();
    expect(() => apply(db, page(), setting('k', '1', 1, { recentBatches: undefined as never }), 's', 10)).toThrow();
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory_pages').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory').get()).toEqual({ c: 0 });
  });

  it('a verdict that does not answer one row per change of the batch is refused before anything is written', () => {
    const { db } = fresh();
    const v = setting('k', '1', 1);
    const two = { ...batchFor(v), changes: [{ key: 'k', seenRev: 0 }, { key: 'j', seenRev: 0 }] };
    expect(() => applyBatch(db, page(), two, v, 's', 10)).toThrow(/not this batch's/);
    expect(() => applyBatch(db, page(), { ...two, changes: [] }, { kind: 'retried', answer: ANSWER }, 's', 10)).toThrow(/not this batch's/);
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory_pages').get()).toEqual({ c: 0 });
  });
});

describe('the reads', () => {
  it('readValues and readStored answer exactly one page, though two pages of a scope hold values', () => {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 1), 's', 10);
    apply(db,page({ path: 'b.md' }), setting('other', '22', 1), 's', 10);
    apply(db,page({ view: 'refs/heads/x' }), setting('third', '333', 1), 's', 10);
    expect(readValues(db, page())).toEqual([{ key: 'k', value: '1', rev: 1, bytes: 2 }]);
    expect([...readStored(db, page({ path: 'b.md' }))]).toEqual([['other', { rev: 1, bytes: 7 }]]);
    expect(readValues(db, page({ path: 'none.md' }))).toEqual([]);
  });

  it('readRevision answers revision and epoch, or null for a page with no row', () => {
    const { db } = fresh();
    expect(readRevision(db, page())).toBeNull();
    apply(db,page(), setting('k', '1', 1), 's', 10);
    clearPages(db, { scope: 'project-a' });
    expect(readRevision(db, page())).toEqual({ revision: 2, epoch: 1 });
  });

  it('a row whose recentBatches does not parse throws, never an empty list', () => {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 1), 's', 10);
    db.exec("UPDATE docs_page_memory_pages SET recentBatches = '{not json'");
    expect(() => readPage(db, page())).toThrow();
    db.exec("UPDATE docs_page_memory_pages SET recentBatches = '{}'");
    expect(() => readPage(db, page())).toThrow();
    db.exec(`UPDATE docs_page_memory_pages SET recentBatches = '[{"id":"${'a'.repeat(32)}","codes":"s"}]'`); // a list, but no kept answer
    expect(() => readPage(db, page())).toThrow();
  });

  // The coordinator's ruling 5 on review 5086's I1: a row the merged first build wrote (each kept answer `{id, answer}`, with
  // key text) is still read, and the next write of the page stores the new shape. No migration.
  it('a row of the first build\'s kept answers is read, and the next write stores the keyless shape', () => {
    const { db } = fresh();
    apply(db, page(), setting('k', '1', 1), 's', 10);
    const old = [{ id: 'c'.repeat(32), answer: { ok: true, revision: 1, prev: 0, results: [{ key: 'old-key-text', ok: true, rev: 1 }] } }];
    db.prepare('UPDATE docs_page_memory_pages SET recentBatches = ?').run(JSON.stringify(old));
    const row = readPage(db, page())!;
    expect(row.recentBatches).toStrictEqual([{ id: 'c'.repeat(32), digest: null, revision: 1, prev: 0, codes: 's' }]);
    // A retry of that batch, with the same number of changes, is answered from it; nothing is written.
    const retry: PageMemoryBatch = { id: 'c'.repeat(32), epoch: 0, place: { kind: 'folder' }, changes: [{ key: 'old-key-text', value: '1', seenRev: 0 }] };
    const again = verdictOfBatch(':default', row, readStored(db, page()), retry, roomOf(db, page()), () => false);
    expect(again).toStrictEqual({ kind: 'retried', answer: { ok: true, revision: 1, prev: 0, results: [{ key: 'old-key-text', ok: true, rev: 1 }] } });
    // The next batch decided over the row writes the list again, in the new shape, and the old key text is gone.
    const next: PageMemoryBatch = { id: 'd'.repeat(32), epoch: 0, place: { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-main' }, changes: [{ key: 'j', value: '2', seenRev: 0 }] };
    const v = verdictOfBatch(':default', row, readStored(db, page()), next, roomOf(db, page()), () => false);
    if (v.kind === 'reused') throw new Error('reused');
    applyBatch(db, page(), next, v, 's', 11);
    const text = (db.prepare('SELECT recentBatches FROM docs_page_memory_pages').get() as { recentBatches: string }).recentBatches;
    expect(text).not.toContain('old-key-text');
    expect(text).not.toContain('"answer"');
    expect(readPage(db, page())!.recentBatches.map((r) => r.codes)).toEqual(['s', 's']);
  });

  // Review 5105's F1: the first build had no batch cap, so its row can keep an answer of more results than a batch may hold.
  // Written back as letters it would be over the column's bound, and every later read of the page would throw. It is dropped.
  it('a first-build row keeping an answer of one result past the cap: one more write, and the page still reads', () => {
    const { db } = fresh();
    apply(db, page(), setting('k', '1', 1), 's', 10);
    const over = { id: 'c'.repeat(32), answer: { ok: true, revision: 1, prev: 0, results: Array(PAGE_MEMORY_MAX_CHANGES + 1).fill({ key: 'old-key-text', ok: true, rev: 1 }) } };
    const small = { id: 'e'.repeat(32), answer: { ok: true, revision: 1, prev: 0, results: [{ key: 'old-key-text', ok: true, rev: 1 }] } };
    db.prepare('UPDATE docs_page_memory_pages SET recentBatches = ?').run(JSON.stringify([over, small]));
    const row = readPage(db, page())!;
    expect(row.recentBatches).toStrictEqual([{ id: 'e'.repeat(32), digest: null, revision: 1, prev: 0, codes: 's' }]);
    const next: PageMemoryBatch = { id: 'd'.repeat(32), epoch: 0, place: { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-main' }, changes: [{ key: 'j', value: '2', seenRev: 0 }] };
    const v = verdictOfBatch(':default', row, readStored(db, page()), next, roomOf(db, page()), () => false);
    if (v.kind === 'reused') throw new Error('reused');
    applyBatch(db, page(), next, v, 's', 11);
    const after = readPage(db, page())!;
    expect(after.recentBatches.map((r) => r.id)).toEqual(['e'.repeat(32), 'd'.repeat(32)]);
    expect(after.revision).toBe(2);
    const text = (db.prepare('SELECT recentBatches FROM docs_page_memory_pages').get() as { recentBatches: string }).recentBatches;
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEPT_BYTES);
    expect(text).not.toContain('old-key-text');
  });

  // Review 5105's F2: a batch refused for its epoch is not recorded, so the same stale send, repeated, leaves the page row as
  // it was (the store still runs its update on the row, writing back the same revision, the recounted totals and the kept
  // list serialised again: design §6.3 step 1, amended 2026-12-07), and the same id with the same changes then sent at the
  // page's epoch is a fresh batch that lands.
  it('one stale batch sent three times leaves the kept list as it was; the same send at the current epoch lands', () => {
    const { db } = fresh();
    const PLACE: PageMemoryPlace = { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-main' };
    const decideAndApply = (b: PageMemoryBatch): AppliedVerdict => {
      const v = verdictOfBatch(':default', readPage(db, page()), readStored(db, page()), b, roomOf(db, page()), () => false);
      if (v.kind === 'reused') throw new Error('reused');
      applyBatch(db, page(), b, v, 's', 20);
      return v;
    };
    for (let n = 1; n <= 3; n += 1) {
      decideAndApply({ id: n.toString(16).padStart(32, '0'), epoch: 0, place: PLACE, changes: [{ key: `k${n}`, value: String(n), seenRev: 0 }] });
    }
    clearPages(db, { scope: 'project-a' });
    for (let n = 4; n <= 5; n += 1) {
      decideAndApply({ id: n.toString(16).padStart(32, '0'), epoch: 1, place: PLACE, changes: [{ key: `k${n}`, value: String(n), seenRev: 0 }] });
    }
    const pageRow = (): unknown => db.prepare('SELECT * FROM docs_page_memory_pages').get();
    const before = pageRow();
    // Revision 6 now: three batches, the clear, two more; `k4` was written at 5.
    const stale: PageMemoryBatch = { id: 'f'.repeat(32), epoch: 0, place: PLACE, changes: [{ key: 'a', value: '1', seenRev: 0 }, { key: 'k4', seenRev: 5 }] };
    for (let i = 0; i < 3; i += 1) {
      const v = decideAndApply(stale);
      expect(v.answer.results).toStrictEqual([{ key: 'a', ok: false, why: 'cleared-elsewhere' }, { key: 'k4', ok: false, why: 'cleared-elsewhere' }]);
      expect(pageRow()).toStrictEqual(before);
    }
    const now = decideAndApply({ ...stale, epoch: 1 });
    expect(now.kind).toBe('apply');
    expect(now.answer).toStrictEqual({ ok: true, revision: 7, prev: 6, results: [{ key: 'a', ok: true, rev: 7 }, { key: 'k4', ok: true, rev: 0 }] });
    expect(readValues(db, page()).map((r) => r.key)).toEqual(['a', 'k5']);
    expect(readPage(db, page())!.recentBatches.map((r) => r.id.slice(-1))).toEqual(['4', '5', 'f']);
  });

  it('listPages answers every page row, ordered by scope, view, section, path, with no value or key', () => {
    const { db } = fresh();
    apply(db,page({ scope: 'project-b' }), setting('k', '1', 1), 's', 10);
    apply(db,page({ path: 'z.md' }), setting('k', '1', 1), 's', 11);
    apply(db,page(), setting('k', '1', 1), 's', 12);
    const rows = listPages(db);
    expect(rows.map((r) => [r.scope, r.path])).toEqual([['project-a', 'a.md'], ['project-a', 'z.md'], ['project-b', 'a.md']]);
    expect(Object.keys(rows[0]!).sort()).toEqual(['bytes', 'handle', 'keys', 'path', 'savedAt', 'scope', 'section', 'view']);
    expect(rows[0]).toMatchObject({ keys: 1, bytes: 2, savedAt: 12 });
  });
});

describe('clearPages (design §6.1: a clear keeps the page row)', () => {
  function seeded(): DatabaseSync {
    const { db } = fresh();
    apply(db,page(), setting('k', '1', 1, { anchor: 'c'.repeat(40), defaultRef: 'refs/heads/main' }), 's', 10);
    apply(db,page({ path: 'b.md' }), setting('k', '1', 1), 's', 10);
    apply(db,page({ scope: 'project-b' }), setting('k', '1', 1), 's', 10);
    return db;
  }

  it('by scope: values gone, revision and epoch raised, anchor, default ref and batches emptied, handle kept, count returned', () => {
    const db = seeded();
    const before = readPage(db, page())!;
    expect(clearPages(db, { scope: 'project-a' })).toBe(2);
    expect(readPage(db, page())).toEqual({
      handle: before.handle, revision: 2, epoch: 1, anchor: null, defaultRef: null, recentBatches: [], bytes: 0, keys: 0, savedAt: null,
    });
    expect(readValues(db, page())).toEqual([]);
    expect(readValues(db, page({ path: 'b.md' }))).toEqual([]);
    expect(readValues(db, page({ scope: 'project-b' }))).toHaveLength(1);
    expect(readPage(db, page({ scope: 'project-b' }))).toMatchObject({ revision: 1, epoch: 0 });
  });

  it('by handles: only those pages; an unknown handle matches nothing', () => {
    const db = seeded();
    const b = readPage(db, page({ path: 'b.md' }))!.handle;
    expect(clearPages(db, { handles: [b, 'f'.repeat(32)] })).toBe(1);
    expect(readValues(db, page())).toHaveLength(1);
    expect(readValues(db, page({ path: 'b.md' }))).toEqual([]);
    expect(clearPages(db, { handles: [] })).toBe(0);
    expect(clearPages(db, { handles: ['f'.repeat(32)] })).toBe(0);
  });

  it('all: every page, and a cleared page can be cleared again (its epoch keeps rising)', () => {
    const db = seeded();
    expect(clearPages(db, { all: true })).toBe(3);
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory').get()).toEqual({ c: 0 });
    expect(clearPages(db, { all: true })).toBe(3);
    expect(readRevision(db, page())).toEqual({ revision: 3, epoch: 2 });
  });
});

describe('roomLeft (design §4.2)', () => {
  /** A page row with a stated byte total, made by landing one value then setting the totals the policy's room reads. */
  function holding(db: DatabaseSync, key: PageKey, bytes: number): void {
    apply(db,key, setting('k', '1', 1), 's', 10);
    db.prepare('UPDATE docs_page_memory_pages SET bytes = ? WHERE scope = ? AND view = ? AND section = ? AND path = ?')
      .run(bytes, key.scope, key.view, key.section, key.path);
  }

  it('a page with no row has all its room; the page ceiling is this page\'s alone', () => {
    const { db } = fresh();
    expect(roomLeft(db, page())).toEqual({
      page: PAGE_MEMORY_MAX_PAGE_BYTES, project: PAGE_MEMORY_MAX_PROJECT_BYTES, box: PAGE_MEMORY_MAX_BOX_BYTES,
    });
    holding(db, page(), 1000);
    holding(db, page({ path: 'b.md' }), 300);
    expect(roomLeft(db, page())).toEqual({
      page: PAGE_MEMORY_MAX_PAGE_BYTES - 1000, project: PAGE_MEMORY_MAX_PROJECT_BYTES - 1300, box: PAGE_MEMORY_MAX_BOX_BYTES - 1300,
    });
  });

  it('the project ceiling counts one scope, the box counts every scope', () => {
    const { db } = fresh();
    holding(db, page(), 1000);
    holding(db, page({ scope: 'project-b' }), 500);
    expect(roomLeft(db, page())).toMatchObject({ project: PAGE_MEMORY_MAX_PROJECT_BYTES - 1000, box: PAGE_MEMORY_MAX_BOX_BYTES - 1500 });
    expect(roomLeft(db, page({ scope: 'project-b' }))).toMatchObject({ project: PAGE_MEMORY_MAX_PROJECT_BYTES - 500 });
  });

  it('outside folders count as one project, whatever their labels; a project of another name does not join them', () => {
    const { db } = fresh();
    const f1 = page({ scope: 'folder:docs-a@0123456789abcdef', view: '-' });
    const f2 = page({ scope: 'folder:docs-b@fedcba9876543210', view: '-' });
    holding(db, f1, 700);
    holding(db, f2, 200);
    holding(db, page({ scope: 'folderish' }), 90);
    expect(roomLeft(db, f1)).toMatchObject({ page: PAGE_MEMORY_MAX_PAGE_BYTES - 700, project: PAGE_MEMORY_MAX_PROJECT_BYTES - 900 });
    expect(roomLeft(db, f2).project).toBe(PAGE_MEMORY_MAX_PROJECT_BYTES - 900);
    expect(roomLeft(db, page({ scope: 'folderish' })).project).toBe(PAGE_MEMORY_MAX_PROJECT_BYTES - 90);
  });
});

// The brief's corrections 1 and 3 (the coordinator, run 5065): M1.3's own case asserts the verdict's keyless row; this one
// asserts what the STORE keeps. Each batch is decided by the real policy over what the store holds, applied with the batch,
// and then nothing the store holds (the page row with its recorded batches, and every value row) may carry the text of a
// key the probe refuses, whichever step refused the batch. The recorded answer holds the keyless row at the key's place.
// Mutant M1-M29 (the store rebuilds the stored answer with the batch's keys) reds every case here.
describe('a key that looks secret is never stored, whichever step refused it (brief corrections 1 and 3)', () => {
  const SECRET = 'sk-secret';
  const SECRET_KEY = 'sk-secret-key-7';
  const looksSecret = (t: string): boolean => t.includes(SECRET);
  const PLACE: PageMemoryPlace = { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-main' };
  const KEYLESS = { ok: false, why: 'looks-secret' };
  const bid = (n: number): string => n.toString(16).padStart(32, '0');
  const set = (key: string, value: unknown, seenRev = 0): PageMemoryChange => ({ key, value: JSON.stringify(value), seenRev });
  const rm = (key: string, seenRev: number): PageMemoryChange => ({ key, seenRev });
  const batchOf = (n: number, changes: readonly PageMemoryChange[], over: Partial<PageMemoryBatch> = {}): PageMemoryBatch =>
    ({ id: bid(n), epoch: 0, place: PLACE, changes, ...over });

  /** Decide `batch` with the real policy over what the store holds, and apply it with the batch, as the save door does. */
  function save(db: DatabaseSync, key: PageKey, batch: PageMemoryBatch): void {
    const verdict = verdictOfBatch(key.view, readPage(db, key), readStored(db, key), batch, roomOf(db, key), looksSecret);
    if (verdict.kind === 'reused') throw new Error('a reused id');
    applyBatch(db, key, batch, verdict, 'sess-a', 20);
  }
  /** A page that already has a row (so a refused batch is still recorded) and one value, `plain`, at revision 1. */
  function seeded(): { db: DatabaseSync; key: PageKey } {
    const { db } = fresh();
    const key = page();
    save(db, key, batchOf(1, [set('plain', 1)]));
    expect(readPage(db, key)!.revision).toBe(1);
    return { db, key };
  }
  /** Everything the store holds, as text. */
  const everything = (db: DatabaseSync): string => JSON.stringify([
    db.prepare('SELECT * FROM docs_page_memory_pages').all(), db.prepare('SELECT * FROM docs_page_memory').all(),
  ]);
  /** The store holds no text of the key, the batch's kept answer has the keyless letter at `at` (a batch of another epoch is
   *  not kept at all, review 5105's F2), and a retry of the batch is answered with the keyless row there (rebuilt from the
   *  kept answer; or, for a batch of another epoch, refused at step 1 again). */
  function expectNoKeyStored(db: DatabaseSync, key: PageKey, batch: PageMemoryBatch, at: number): void {
    expect(everything(db)).not.toContain(SECRET);
    const row = readPage(db, key)!;
    const recorded = row.recentBatches.find((r) => r.id === batch.id);
    if (batch.epoch === row.epoch) {
      expect(recorded, 'the batch was not recorded').toBeDefined();
      expect(recorded!.codes[at]).toBe('k');
    } else {
      expect(recorded, 'a batch of another epoch was recorded').toBeUndefined();
    }
    const again = verdictOfBatch(key.view, row, readStored(db, key), batch, roomOf(db, key), looksSecret);
    expect(again.kind).toBe(batch.epoch === row.epoch ? 'retried' : 'apply');
    const result = again.kind === 'reused' ? null : again.answer.results[at]!;
    expect(result).toStrictEqual(KEYLESS);
    expect('key' in result!).toBe(false);
  }

  const CASES: ReadonlyArray<readonly [string, PageMemoryBatch, number]> = [
    ['step 1, another epoch', batchOf(2, [set(SECRET_KEY, 1), set('plain', 2, 1)], { epoch: 5 }), 0],
    ['step 3, a place the row does not hold', batchOf(3, [set('plain', 2, 1), set(SECRET_KEY, 1)],
      { place: { ...PLACE, servedRef: 'refs/remotes/origin/other' } }), 1],
    ['step 4, a key seen at another revision beside it', batchOf(4, [set('plain', 2, 0), set(SECRET_KEY, 1)]), 1],
    ['step 5, a removal of the key', batchOf(5, [rm(SECRET_KEY, 0), set('plain', 2, 1)]), 0],
    ['step 6, a value of the key, beside one that lands', batchOf(6, [set(SECRET_KEY, 'v'), set('plain', 2, 1)]), 0],
    ['step 6, a value of the key, beside one too large', batchOf(7, [set('plain', 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES), 1),
      set(SECRET_KEY, 'v')]), 1],
  ];
  for (const [name, batch, at] of CASES) {
    // A batch of another epoch stores no answer (D-9457): its title says what is true of it, its retry refused again.
    const kept = batch.epoch === 0 ? 'the stored answer has the keyless row' : 'no answer is stored and its retry is refused again with the keyless row';
    it(`${name}: ${kept}, and nothing stored holds the key`, () => {
      const { db, key } = seeded();
      save(db, key, batch);
      expectNoKeyStored(db, key, batch, at);
    });
  }

  it('a secret-looking key in the batch that creates the page is not stored either', () => {
    const { db } = fresh();
    const key = page({ path: 'new.md' });
    const batch = batchOf(8, [set(SECRET_KEY, 1), set('plain', 1)]);
    save(db, key, batch);
    expectNoKeyStored(db, key, batch, 0);
    expect(readValues(db, key).map((v) => v.key)).toEqual(['plain']);
  });

  it('CONTROL: a plain key IS stored where this case looks, so the scan is not over an empty store', () => {
    const { db, key } = seeded();
    expect(everything(db)).toContain('plain');
    expect(readPage(db, key)!.recentBatches[0]!.codes).toBe('s');
  });
});

// Review 5086's I1, the coordinator's rulings 2, 3 and 6 (D-9433): the kept answers are bounded. The worst case is eight batches
// of the most changes a batch may hold, each refused (so each keeps one letter a change) on a row at the largest revision; the
// column is then exactly `PAGE_MEMORY_MAX_KEPT_BYTES`, never more. The review measured eight bodies under 1 MiB of removals,
// refused `changed-elsewhere`, leaving 8 642 889 bytes; the same attack now stays under the bound, and a body of one change
// more than a batch may hold is refused before anything is read.
describe('the kept answers are bounded (review 5086\'s I1)', () => {
  const PLACE: PageMemoryPlace = { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-main' };
  const bid = (n: number): string => n.toString(16).padStart(32, '0');
  const columnBytes = (db: DatabaseSync): number =>
    Buffer.byteLength((db.prepare('SELECT recentBatches FROM docs_page_memory_pages').get() as { recentBatches: string }).recentBatches);
  /** Decide and apply over the real store, as the save door does. */
  function save(db: DatabaseSync, key: PageKey, batch: PageMemoryBatch): void {
    const verdict = verdictOfBatch(key.view, readPage(db, key), readStored(db, key), batch, roomOf(db, key), () => false);
    if (verdict.kind === 'reused') throw new Error('a reused id');
    applyBatch(db, key, batch, verdict, 'sess-a', 20);
  }
  /** A page with one landed value (`plain`, revision 1), then raised to `revision`. */
  function seeded(revision: number): { db: DatabaseSync; key: PageKey } {
    const { db } = fresh();
    const key = page();
    save(db, key, { id: bid(1), epoch: 0, place: PLACE, changes: [{ key: 'plain', value: '1', seenRev: 0 }] });
    db.prepare('UPDATE docs_page_memory_pages SET revision = ?').run(revision);
    return { db, key };
  }
  /** `n` removals of distinct keys, each seen at revision 5, which the page never held: each is refused `changed-elsewhere`. */
  const removals = (n: number, width: number): PageMemoryChange[] =>
    Array.from({ length: n }, (_, i) => ({ key: i.toString(36).padStart(width, '0'), seenRev: 5 }));

  it('eight worst-case batches leave the column at exactly the bound, and a ninth keeps it there', () => {
    const { db, key } = seeded(Number.MAX_SAFE_INTEGER);
    for (let n = 2; n <= PAGE_MEMORY_RECENT_BATCHES + 2; n += 1) {
      save(db, key, { id: bid(n), epoch: 0, place: PLACE, changes: removals(PAGE_MEMORY_MAX_CHANGES, 3) });
      expect(columnBytes(db)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEPT_BYTES);
    }
    expect(columnBytes(db)).toBe(PAGE_MEMORY_MAX_KEPT_BYTES);
    expect(readPage(db, key)!.recentBatches.every((r) => r.codes === 'c'.repeat(PAGE_MEMORY_MAX_CHANGES))).toBe(true);
  });

  it('the review\'s attack, eight bodies of removals refused changed-elsewhere, stays under the bound; one change more is refused whole', () => {
    const { db, key } = seeded(1);
    for (let n = 2; n <= 9; n += 1) {
      const body = { id: bid(n), epoch: 0, place: PLACE, changes: removals(PAGE_MEMORY_MAX_CHANGES, 1 + (n % 3)) };
      expect(Buffer.byteLength(JSON.stringify(body))).toBeLessThan(1_048_576);
      const parsed = parseBatch(body);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) save(db, key, parsed.batch);
    }
    expect(readPage(db, key)).toMatchObject({ bytes: 6, keys: 1 });
    expect(columnBytes(db)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEPT_BYTES);
    expect(parseBatch({ id: bid(10), epoch: 0, place: PLACE, changes: removals(PAGE_MEMORY_MAX_CHANGES + 1, 3) })).toStrictEqual({
      ok: false, detail: 'the changes are more than one batch may hold',
    });
  });
});

// The box-wide page row cap (the coordinator's ruling of 2026-12-08): the store counts its rows, the policy decides on the count,
// and a refused batch writes nothing, so no row is made past the cap.
describe('the box keeps at most PAGE_MEMORY_MAX_PAGES page rows', () => {
  const PLACE: PageMemoryPlace = { kind: 'default', servedRef: 'refs/remotes/origin/main', servedVia: 'default:origin-main' };
  const bid = (n: number): string => n.toString(16).padStart(32, '0');
  const one = (n: number, key = 'k'): PageMemoryBatch => ({ id: bid(n), epoch: 0, place: PLACE, changes: [{ key, value: String(n), seenRev: 0 }] });
  /** Decide with the real policy over the store's own room and count, and apply, as the save door does. */
  function save(db: DatabaseSync, key: PageKey, batch: PageMemoryBatch): Extract<AppliedVerdict, { kind: 'apply' }> {
    const verdict = verdictOfBatch(key.view, readPage(db, key), readStored(db, key), batch, roomOf(db, key), () => false);
    if (verdict.kind !== 'apply') throw new Error(`expected apply, got ${verdict.kind}`);
    applyBatch(db, key, batch, verdict, 'sess-a', 20);
    return verdict;
  }
  /** A box holding `rows` rows, each made by one real batch (page `n` is the path `p<n>`). 4 096 of them take a few seconds. */
  function boxOf(rows: number): DatabaseSync {
    const { db } = fresh();
    for (let n = 1; n <= rows; n += 1) save(db, page({ path: `p${n}` }), one(n));
    return db;
  }

  it('pageCount is the store\'s own count of rows: zero on an empty box, one per page saved, and a Clear keeps every row it counted', () => {
    const { db } = fresh();
    expect(pageCount(db)).toBe(0);
    save(db, page(), one(1));
    save(db, page({ path: 'b.md' }), one(2));
    expect(pageCount(db)).toBe(2);
    // A Clear keeps its row: nothing frees a place.
    clearPages(db, { scope: 'project-a' });
    expect(pageCount(db)).toBe(2);
  });

  it('one row short of the cap a new page lands and takes the last place; at the cap a set on a new page writes nothing and a set on a page that has a row lands', () => {
    const db = boxOf(PAGE_MEMORY_MAX_PAGES - 1);
    expect(pageCount(db)).toBe(PAGE_MEMORY_MAX_PAGES - 1);
    expect(save(db, page({ path: 'last.md' }), one(PAGE_MEMORY_MAX_PAGES)).landed).toBe(true);
    expect(pageCount(db)).toBe(PAGE_MEMORY_MAX_PAGES);
    const fresher = page({ path: 'new.md' });
    const refused = save(db, fresher, one(PAGE_MEMORY_MAX_PAGES + 1));
    expect(refused.answer.results).toStrictEqual([{ key: 'k', ok: false, why: 'not-accepted' }]);
    expect(refused.landed).toBe(false);
    expect(readPage(db, fresher)).toBeNull();
    expect(pageCount(db)).toBe(PAGE_MEMORY_MAX_PAGES);
    // The same send again is answered the same: nothing was kept, and the decision is the same.
    expect(save(db, fresher, one(PAGE_MEMORY_MAX_PAGES + 1)).answer).toStrictEqual(refused.answer);
    expect(pageCount(db)).toBe(PAGE_MEMORY_MAX_PAGES);
    // A page that has a row is never refused by the cap.
    const existing = page({ path: 'p1' });
    const landed = save(db, existing, { id: bid(9000), epoch: 0, place: PLACE, changes: [{ key: 'more', value: '1', seenRev: 0 }] });
    expect(landed.answer.results).toStrictEqual([{ key: 'more', ok: true, rev: 2 }]);
    expect(readStored(db, existing).has('more')).toBe(true);
    expect(pageCount(db)).toBe(PAGE_MEMORY_MAX_PAGES);
  }, 60_000);
});
