// Page memory's one writer (Docs interactive pages design §6.1, §6.4; plan M1.2): the two tables' reads and writes over a
// real `coord.db`, every verdict built by hand (the decisions are M1.3's, `page-memory-batch.test.ts`). A fixture HOME only.
import { describe, it, expect, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PAGE_MEMORY_MAX_BOX_BYTES, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_PROJECT_BYTES,
} from '../../shared/pageMemory.js';
import { openCoordDb } from '../src/coord/db.js';
import type { BatchVerdict, PageMemoryRecentBatch } from '../src/coord/pageMemoryPolicy.js';
import {
  applyBatch, clearPages, listPages, mintHandle, readPage, readRevision, readStored, readValues, roomLeft,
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

type ApplyVerdict = Extract<BatchVerdict, { kind: 'apply' }>;
const BATCH: PageMemoryRecentBatch = { id: 'a'.repeat(32), answer: { ok: true, revision: 1, prev: 0, results: [{ key: 'k', ok: true, rev: 1 }] } };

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

describe('the handles (plan M1.2)', () => {
  it('two pages get two distinct 32-hex handles, a clear keeps a page\'s handle, and no later page takes one', () => {
    const { db } = fresh();
    applyBatch(db, page(), setting('k', '1', 1), 'sess-a', 10);
    applyBatch(db, page({ path: 'b.md' }), setting('k', '1', 1), 'sess-a', 10);
    const a = readPage(db, page())!.handle;
    const b = readPage(db, page({ path: 'b.md' }))!.handle;
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(b).toMatch(/^[0-9a-f]{32}$/);
    expect(a).not.toBe(b);
    expect(clearPages(db, { handles: [a] })).toBe(1);
    expect(readPage(db, page())!.handle).toBe(a);
    applyBatch(db, page({ path: 'c.md' }), setting('k', '1', 1), 'sess-a', 11);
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
    applyBatch(db, page(), setting('k', '"v"', 1, { anchor: null, defaultRef: 'refs/heads/main' }), 'sess-a', 10);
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
    applyBatch(db, page(), setting('k', '1', 1), 's', 10);
    applyBatch(db, page(), { kind: 'retried', answer: BATCH.answer }, 's', 20);
    expect(readPage(db, page())).toMatchObject({ revision: 1, savedAt: 10 });
    expect(readValues(db, page())).toEqual([{ key: 'k', value: '1', rev: 1, bytes: 2 }]);
  });

  it('creates the row only when something landed, at revision 0 and epoch 0 before the batch raises it', () => {
    const { db } = fresh();
    applyBatch(db, page(), setting('k', '1', 0, { landed: false, sets: [], recentBatches: [BATCH] }), 's', 10);
    expect(readPage(db, page())).toBeNull();
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory_pages').get()).toEqual({ c: 0 });
    applyBatch(db, page(), setting('k', '1', 1), 's', 11);
    expect(readPage(db, page())).toMatchObject({ revision: 1, epoch: 0, savedAt: 11, bytes: 2, keys: 1, anchor: null, defaultRef: null });
  });

  it('stores recentBatches exactly as the verdict gives them, and parses them back', () => {
    const { db } = fresh();
    const batches: PageMemoryRecentBatch[] = [
      BATCH,
      { id: 'b'.repeat(32), answer: { ok: true, revision: 1, prev: 1, results: [{ ok: false, why: 'looks-secret' }, { key: 'x', ok: true, rev: 0 }] } },
    ];
    applyBatch(db, page(), setting('k', '1', 1, { recentBatches: batches }), 's', 10);
    expect(db.prepare('SELECT recentBatches FROM docs_page_memory_pages').get()).toEqual({ recentBatches: JSON.stringify(batches) });
    expect(readPage(db, page())!.recentBatches).toEqual(batches);
  });

  it('records anchor and default ref only on a row that has none', () => {
    const { db } = fresh();
    applyBatch(db, page(), setting('k', '1', 1, { anchor: 'c'.repeat(40), defaultRef: 'refs/heads/main' }), 's', 10);
    applyBatch(db, page(), setting('j', '2', 2, { anchor: 'd'.repeat(40), defaultRef: 'refs/heads/other' }), 's', 11);
    expect(readPage(db, page())).toMatchObject({ anchor: 'c'.repeat(40), defaultRef: 'refs/heads/main' });
    applyBatch(db, page({ path: 'n.md' }), setting('j', '2', 1), 's', 11);
    applyBatch(db, page({ path: 'n.md' }), setting('i', '3', 2, { anchor: 'e'.repeat(40) }), 's', 12);
    expect(readPage(db, page({ path: 'n.md' }))).toMatchObject({ anchor: 'e'.repeat(40), defaultRef: null });
  });

  it('removes, replaces and totals: revision, bytes and keys follow the values table, savedAt moves only on a landing', () => {
    const { db } = fresh();
    applyBatch(db, page(), { ...setting('a', '"xx"', 1), sets: [
      { key: 'a', value: '"xx"', bytes: 5 }, { key: 'b', value: '1', bytes: 2 }, { key: 'c', value: '[]', bytes: 3 },
    ] }, 'sess-a', 10);
    expect(readPage(db, page())).toMatchObject({ revision: 1, bytes: 10, keys: 3, savedAt: 10 });
    applyBatch(db, page(), { ...setting('a', '"y"', 2, { removals: ['b'] }), sets: [{ key: 'a', value: '"y"', bytes: 4 }] }, 'sess-b', 20);
    expect(readValues(db, page())).toEqual([
      { key: 'a', value: '"y"', rev: 2, bytes: 4 },
      { key: 'c', value: '[]', rev: 1, bytes: 3 },
    ]);
    expect(readPage(db, page())).toMatchObject({ revision: 2, bytes: 7, keys: 2, savedAt: 20 });
    expect(db.prepare("SELECT savedBy FROM docs_page_memory WHERE key = 'a'").get()).toEqual({ savedBy: 'sess-b' });
    // A batch on an existing row that lands nothing: the revision is the answer's, savedAt stays, the list is recorded.
    const second: PageMemoryRecentBatch = { id: 'e'.repeat(32), answer: { ok: true, revision: 2, prev: 2, results: [] } };
    applyBatch(db, page(), { ...setting('a', '1', 2, { landed: false, sets: [], recentBatches: [BATCH, second] }) }, 'sess-c', 30);
    expect(readPage(db, page())).toMatchObject({ revision: 2, bytes: 7, keys: 2, savedAt: 20 });
    expect(readPage(db, page())!.recentBatches).toEqual([BATCH, second]);
  });

  it('a transaction that throws leaves nothing behind', () => {
    const { db } = fresh();
    expect(() => applyBatch(db, page(), setting('k', '1', 1, { recentBatches: undefined as never }), 's', 10)).toThrow();
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory_pages').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT count(*) AS c FROM docs_page_memory').get()).toEqual({ c: 0 });
  });
});

describe('the reads', () => {
  it('readValues and readStored answer exactly one page, though two pages of a scope hold values', () => {
    const { db } = fresh();
    applyBatch(db, page(), setting('k', '1', 1), 's', 10);
    applyBatch(db, page({ path: 'b.md' }), setting('other', '22', 1), 's', 10);
    applyBatch(db, page({ view: 'refs/heads/x' }), setting('third', '333', 1), 's', 10);
    expect(readValues(db, page())).toEqual([{ key: 'k', value: '1', rev: 1, bytes: 2 }]);
    expect([...readStored(db, page({ path: 'b.md' }))]).toEqual([['other', { rev: 1, bytes: 7 }]]);
    expect(readValues(db, page({ path: 'none.md' }))).toEqual([]);
  });

  it('readRevision answers revision and epoch, or null for a page with no row', () => {
    const { db } = fresh();
    expect(readRevision(db, page())).toBeNull();
    applyBatch(db, page(), setting('k', '1', 1), 's', 10);
    clearPages(db, { scope: 'project-a' });
    expect(readRevision(db, page())).toEqual({ revision: 2, epoch: 1 });
  });

  it('a row whose recentBatches does not parse throws, never an empty list', () => {
    const { db } = fresh();
    applyBatch(db, page(), setting('k', '1', 1), 's', 10);
    db.exec("UPDATE docs_page_memory_pages SET recentBatches = '{not json'");
    expect(() => readPage(db, page())).toThrow();
    db.exec("UPDATE docs_page_memory_pages SET recentBatches = '{}'");
    expect(() => readPage(db, page())).toThrow();
  });

  it('listPages answers every page row, ordered by scope, view, section, path, with no value or key', () => {
    const { db } = fresh();
    applyBatch(db, page({ scope: 'project-b' }), setting('k', '1', 1), 's', 10);
    applyBatch(db, page({ path: 'z.md' }), setting('k', '1', 1), 's', 11);
    applyBatch(db, page(), setting('k', '1', 1), 's', 12);
    const rows = listPages(db);
    expect(rows.map((r) => [r.scope, r.path])).toEqual([['project-a', 'a.md'], ['project-a', 'z.md'], ['project-b', 'a.md']]);
    expect(Object.keys(rows[0]!).sort()).toEqual(['bytes', 'handle', 'keys', 'path', 'savedAt', 'scope', 'section', 'view']);
    expect(rows[0]).toMatchObject({ keys: 1, bytes: 2, savedAt: 12 });
  });
});

describe('clearPages (design §6.1: a clear keeps the page row)', () => {
  function seeded(): DatabaseSync {
    const { db } = fresh();
    applyBatch(db, page(), setting('k', '1', 1, { anchor: 'c'.repeat(40), defaultRef: 'refs/heads/main' }), 's', 10);
    applyBatch(db, page({ path: 'b.md' }), setting('k', '1', 1), 's', 10);
    applyBatch(db, page({ scope: 'project-b' }), setting('k', '1', 1), 's', 10);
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
    applyBatch(db, key, setting('k', '1', 1), 's', 10);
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
