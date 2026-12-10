// The Work map tree's fold memory (desktop polish wave 234; spec 2026-12-03 §3.2: "the operator's own folds are remembered per
// programme in this browser"). Ring L1 over the one storage port (`lib/storage.ts`, D-7190): one key, a JSON map of programme
// slug to the rows the operator opened (true) or folded (false). The tree's own rule (`workTree.ts#initialOpen`) opens where the
// work is; a stored choice overrides it per row, and a stored row the tree no longer holds is simply never asked for.
//
// Per browser, not per account, as the fleet's folds are (`fleet/foldState.ts`). An absent, corrupt or unreadable store reads
// as nothing stored, so the failure mode is the tree's own default, never a tree the operator cannot see; junk is filtered out
// and washes out on the next write. A write the store refuses answers false: the screen keeps the fold for the visit.
import { readKey, writeKey, type StorageSource } from '../lib/storage';
import { isRecord } from '../lib/wire';

export const FOLDS_KEY = 'ccrc.programme-folds.v1';

type Stored = Record<string, Record<string, boolean>>;

/** Every programme's stored folds, filtered entry by entry. A prototype-free object, so a slug such as "constructor" is a key. */
function readAll(from?: StorageSource): Stored {
  const out: Stored = Object.create(null) as Stored;
  try {
    const raw = readKey(FOLDS_KEY, from);
    if (raw === null || raw === '') return out;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || Array.isArray(parsed)) return out;
    for (const [slug, rows] of Object.entries(parsed)) {
      if (!isRecord(rows) || Array.isArray(rows)) continue;
      const kept: Record<string, boolean> = Object.create(null) as Record<string, boolean>;
      for (const [row, open] of Object.entries(rows)) if (typeof open === 'boolean') kept[row] = open;
      if (Object.keys(kept).length > 0) out[slug] = kept;
    }
    return out;
  } catch {
    return out;
  }
}

/** One programme's stored folds: row key to open. Empty when nothing usable is stored. */
export function foldsFor(slug: string, from?: StorageSource): ReadonlyMap<string, boolean> {
  const all = readAll(from);
  return new Map(Object.hasOwn(all, slug) ? Object.entries(all[slug]!) : []);
}

/** Remember the operator's toggle of one row; false when the store refused it (the fold still holds for the visit). */
export function rememberFold(slug: string, rowKey: string, open: boolean, from?: StorageSource): boolean {
  const all = readAll(from);
  const rows: Record<string, boolean> = Object.hasOwn(all, slug) ? all[slug]! : (Object.create(null) as Record<string, boolean>);
  rows[rowKey] = open;
  all[slug] = rows;
  return writeKey(FOLDS_KEY, JSON.stringify(all), from);
}
