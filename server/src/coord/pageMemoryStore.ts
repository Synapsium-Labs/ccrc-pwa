// L3 adapter, context Coordination (C5): page memory's `coord.db` SQL (Docs interactive pages design
// `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §6.1; plan M1.2). This file is the ONE writer of both
// tables, `docs_page_memory_pages` (one row per page that ever kept a value) and `docs_page_memory` (one row per kept value);
// `single-definition/page-memory.test.ts` holds that, and the migration's own SQL in `schema.ts` is the one named exemption.
// Every function takes the store's `DatabaseSync` by argument, names it by `import type`, and is synchronous, as
// `docCommentsStore.ts` is; no route and no lane holds the handle.
//
// It decides nothing. A batch's verdict (design §6.3) is the policy's (`pageMemoryPolicy.ts`, L1): `applyBatch` writes the
// answer, the removals, the sets and the recorded batches exactly as the verdict gives them, in one transaction, and never
// rebuilds or re-keys an answer. Which pages a list shows while sign-in is dark, and which scope a project means, are the
// doors' decisions; this file's list and clear take what they are given.
import { randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  PAGE_MEMORY_MAX_BOX_BYTES, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_PROJECT_BYTES, type PageMemoryBatch, type PageMemoryRoom,
} from '../../../shared/pageMemory.js';
import { readRecentBatches, type AppliedVerdict, type PageMemoryRecentBatch, type PageRow } from './pageMemoryPolicy.js';
import { tx } from './tx.js';

export type { PageRow } from './pageMemoryPolicy.js';

/** A page's key (design §5.1): its scope, its view, its section and its path inside the section. */
export interface PageKey {
  readonly scope: string;
  readonly view: string;
  readonly section: string;
  readonly path: string;
}

/** One stored value as the verdict step reads it (design §6.3 step 4 and 6 read a key's revision and its bytes). */
export interface StoredValue { readonly rev: number; readonly bytes: number }

/** One page in the list: its handle and key, and its totals. Never a key or a value of the page (design §6.2, the list). */
export interface PageListRow {
  readonly handle: string;
  readonly scope: string;
  readonly view: string;
  readonly section: string;
  readonly path: string;
  readonly keys: number;
  readonly bytes: number;
  readonly savedAt: number | null;
}

/** Which pages a clear takes (design §6.2): some by handle, every page of one scope, or all of them. */
export type ClearForm = { readonly handles: readonly string[] } | { readonly scope: string } | { readonly all: true };

/** A page's key as the four bound parameters every statement below takes. */
const keyArgs = (k: PageKey): [string, string, string, string] => [k.scope, k.view, k.section, k.path];
const WHERE_PAGE = 'scope = ? AND view = ? AND section = ? AND path = ?';
/** An outside folder's scope starts with this; every such scope counts as one project (design §4.2). */
const FOLDER_PREFIX = 'folder:';
/** The first string past every `folder:` scope (`;` follows `:`), so the sum is a range over the scope index, not a scan. */
const FOLDER_PREFIX_END = 'folder;';

/** A new page's opaque handle (design §10 item 8): 128 bits from the server's cryptographic source, 32 lower-case hex. Names no
 *  path and no digest, and cannot be guessed. */
export function mintHandle(): string {
  return randomBytes(16).toString('hex');
}

interface PageRowSql {
  handle: string; revision: number; epoch: number; anchor: string | null; defaultRef: string | null;
  recentBatches: string; bytes: number; keys: number; savedAt: number | null;
}

/** The stored list of recent batches, read by the policy's one reader (`readRecentBatches`), which also reads the shape the
 *  first build wrote. A row that does not parse as kept answers throws: an empty list would let a retried batch be applied
 *  twice (design §6.3 step 2), so an unreadable row is never read as "nothing remembered". */
function parseRecent(text: string): PageMemoryRecentBatch[] {
  const kept = readRecentBatches(JSON.parse(text) as unknown);
  if (kept === null) throw new Error('page memory: a page row\'s recentBatches is not a list of kept answers');
  return kept;
}

/** The page's row, or null when it has none (a page that never kept a value). */
export function readPage(db: DatabaseSync, key: PageKey): PageRow | null {
  const r = db.prepare(
    `SELECT handle, revision, epoch, anchor, defaultRef, recentBatches, bytes, keys, savedAt FROM docs_page_memory_pages WHERE ${WHERE_PAGE}`,
  ).get(...keyArgs(key)) as PageRowSql | undefined;
  if (r === undefined) return null;
  return {
    handle: r.handle, revision: r.revision, epoch: r.epoch, anchor: r.anchor, defaultRef: r.defaultRef,
    recentBatches: parseRecent(r.recentBatches), bytes: r.bytes, keys: r.keys, savedAt: r.savedAt,
  };
}

/** This page's values, ordered by key. All four page-key columns are in the filter: another page of the same scope never
 *  appears (the read never answers another page's values, design §6.2). */
export function readValues(db: DatabaseSync, key: PageKey): { key: string; value: string; rev: number; bytes: number }[] {
  return db.prepare(`SELECT key, value, rev, bytes FROM docs_page_memory WHERE ${WHERE_PAGE} ORDER BY key`)
    .all(...keyArgs(key)) as { key: string; value: string; rev: number; bytes: number }[];
}

/** Each key this page holds, with the revision it was written at and its bytes: what the batch verdict compares against. */
export function readStored(db: DatabaseSync, key: PageKey): Map<string, StoredValue> {
  const out = new Map<string, StoredValue>();
  for (const r of db.prepare(`SELECT key, rev, bytes FROM docs_page_memory WHERE ${WHERE_PAGE}`).all(...keyArgs(key)) as
    { key: string; rev: number; bytes: number }[]) out.set(r.key, { rev: r.rev, bytes: r.bytes });
  return out;
}

/** The page's revision and epoch, or null when it has no row: the cheap read of the focus check (design §6.2). */
export function readRevision(db: DatabaseSync, key: PageKey): { revision: number; epoch: number } | null {
  const r = db.prepare(`SELECT revision, epoch FROM docs_page_memory_pages WHERE ${WHERE_PAGE}`)
    .get(...keyArgs(key)) as { revision: number; epoch: number } | undefined;
  return r === undefined ? null : { revision: r.revision, epoch: r.epoch };
}

/** The bytes LEFT before each ceiling (design §4.2): this page's, this project's, the box's. The totals are the pages' own
 *  `bytes` columns, which `applyBatch` keeps equal to their values' sum. An outside folder's project is every `folder:` scope
 *  together; any other scope is its own project. */
export function roomLeft(db: DatabaseSync, key: PageKey): PageMemoryRoom {
  const sum = (sql: string, ...args: string[]): number =>
    (db.prepare(`SELECT COALESCE(SUM(bytes), 0) AS n FROM docs_page_memory_pages ${sql}`).get(...args) as { n: number }).n;
  const page = sum(`WHERE ${WHERE_PAGE}`, ...keyArgs(key));
  const project = key.scope.startsWith(FOLDER_PREFIX)
    ? sum('WHERE scope >= ? AND scope < ?', FOLDER_PREFIX, FOLDER_PREFIX_END)
    : sum('WHERE scope = ?', key.scope);
  return {
    page: PAGE_MEMORY_MAX_PAGE_BYTES - page,
    project: PAGE_MEMORY_MAX_PROJECT_BYTES - project,
    box: PAGE_MEMORY_MAX_BOX_BYTES - sum(''),
  };
}

/** How many page rows the box holds now: the store's own count, which the policy reads against `PAGE_MEMORY_MAX_PAGES`. */
export function pageCount(db: DatabaseSync): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM docs_page_memory_pages').get() as { n: number }).n;
}

/** Insert a page's row at revision 0 and epoch 0 with a fresh handle (design §6.1: the first batch that lands creates it). A
 *  clash on the handle's UNIQUE index, 2^-128 likely, is retried once with another; any other failure is thrown. */
function insertPage(db: DatabaseSync, key: PageKey): void {
  const sql = 'INSERT INTO docs_page_memory_pages (scope, view, section, path, handle, revision, epoch, recentBatches, bytes, keys) '
    + "VALUES (?, ?, ?, ?, ?, 0, 0, '[]', 0, 0)";
  try {
    db.prepare(sql).run(...keyArgs(key), mintHandle());
  } catch (err) {
    if (!/UNIQUE constraint failed: docs_page_memory_pages\.handle/.test(String((err as Error).message))) throw err;
    db.prepare(sql).run(...keyArgs(key), mintHandle());
  }
}

/** Apply a batch's verdict (design §6.3 step 7) in one transaction, exactly as given. A retried batch (`retried`)
 *  writes nothing. An `apply` on a page with no row and nothing landed writes nothing either (the batch is answered, not
 *  recorded); one that landed creates the row first. `batch` is the batch the verdict was decided for, and it is read for one
 *  thing only: the verdict answers one row per change of it, or this throws before anything is written (a verdict of another
 *  batch is never applied). Its keys are never read: the kept answers are the verdict's, which hold no key at all (the brief's
 *  corrections 1 and 3, mutant M1-M29; D-9433). A `reused` verdict never reaches here: the door refuses it first. */
export function applyBatch(db: DatabaseSync, key: PageKey, batch: PageMemoryBatch, verdict: AppliedVerdict, savedBy: string, now: number): void {
  if (verdict.answer.results.length !== batch.changes.length) throw new Error('page memory: the verdict is not this batch\'s');
  if (verdict.kind === 'retried') return;
  tx(db, () => {
    const has = db.prepare(`SELECT 1 AS one FROM docs_page_memory_pages WHERE ${WHERE_PAGE}`).get(...keyArgs(key)) !== undefined;
    if (!has) {
      if (!verdict.landed) return;
      insertPage(db, key);
    }
    for (const k of verdict.removals) {
      db.prepare(`DELETE FROM docs_page_memory WHERE ${WHERE_PAGE} AND key = ?`).run(...keyArgs(key), k);
    }
    const upsert = db.prepare(
      'INSERT INTO docs_page_memory (scope, view, section, path, key, value, bytes, rev, savedAt, savedBy) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) '
      + 'ON CONFLICT (scope, view, section, path, key) DO UPDATE SET value = excluded.value, bytes = excluded.bytes, '
      + 'rev = excluded.rev, savedAt = excluded.savedAt, savedBy = excluded.savedBy',
    );
    for (const s of verdict.sets) upsert.run(...keyArgs(key), s.key, s.value, s.bytes, verdict.answer.revision, now, savedBy);
    db.prepare(
      'UPDATE docs_page_memory_pages SET revision = ?, '
      + `bytes = (SELECT COALESCE(SUM(bytes), 0) FROM docs_page_memory WHERE ${WHERE_PAGE}), `
      + `keys = (SELECT COUNT(*) FROM docs_page_memory WHERE ${WHERE_PAGE}), `
      + 'anchor = COALESCE(anchor, ?), defaultRef = COALESCE(defaultRef, ?), '
      + 'savedAt = CASE WHEN ? = 1 THEN ? ELSE savedAt END, recentBatches = ? '
      + `WHERE ${WHERE_PAGE}`,
    ).run(
      verdict.answer.revision, ...keyArgs(key), ...keyArgs(key), verdict.anchor, verdict.defaultRef,
      verdict.landed ? 1 : 0, now, JSON.stringify(verdict.recentBatches), ...keyArgs(key),
    );
  });
}

/** Every page row, ordered by its key, as the list needs it: no key or value of a page. Which of them a door shows (dark
 *  hides outside folders) and what scope means (a project or a folder's label) are the door's. */
export function listPages(db: DatabaseSync): PageListRow[] {
  return db.prepare(
    'SELECT handle, scope, view, section, path, keys, bytes, savedAt FROM docs_page_memory_pages ORDER BY scope, view, section, path',
  ).all() as unknown as PageListRow[];
}

/** Clear pages (design §6.1): in one transaction, each matched page loses its values and keeps its row, with its revision and
 *  epoch raised and its anchor, default ref, recorded batches, totals and last-saved time emptied. The handle stays. Returns
 *  the number of page rows cleared; an unknown handle matches nothing. */
export function clearPages(db: DatabaseSync, form: ClearForm): number {
  return tx(db, () => {
    let rows: PageKey[];
    if ('handles' in form) {
      // One lookup per handle, never one `IN (...)` list: a body at the limit can hold more handles than SQLite binds at once.
      const one = db.prepare('SELECT scope, view, section, path FROM docs_page_memory_pages WHERE handle = ?');
      rows = [...new Set(form.handles)].flatMap((h) => one.all(h) as unknown as PageKey[]);
    } else if ('scope' in form) {
      rows = db.prepare('SELECT scope, view, section, path FROM docs_page_memory_pages WHERE scope = ?').all(form.scope) as unknown as PageKey[];
    } else {
      rows = db.prepare('SELECT scope, view, section, path FROM docs_page_memory_pages').all() as unknown as PageKey[];
    }
    for (const r of rows) {
      db.prepare(`DELETE FROM docs_page_memory WHERE ${WHERE_PAGE}`).run(...keyArgs(r));
      db.prepare(
        'UPDATE docs_page_memory_pages SET revision = revision + 1, epoch = epoch + 1, anchor = NULL, defaultRef = NULL, '
        + `recentBatches = '[]', bytes = 0, keys = 0, savedAt = NULL WHERE ${WHERE_PAGE}`,
      ).run(...keyArgs(r));
    }
    return rows.length;
  });
}
