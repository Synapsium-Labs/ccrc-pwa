// `face_name_pool` and `face_name_pool_asks`: the name pool's rows (delegated rulings design 2026-12-02 sections 4.2 and 6.2;
// plan `docs/superpowers/plans/2026-12-04-dr-name-pool.md` Task 3). Ring L3, context C6: the tables' SQL, in
// `limitSamplesStore.ts`'s idiom: every function takes the store's `DatabaseSync` and is synchronous, and `CoordStore` keeps
// one-line delegates.
//
// ONE WRITER of both tables, `writeNamePool` (one transaction per op), with `writeNamePoolInTx` its body for a caller already in
// a transaction: the face door's `poolUsed` marks a name used in the same transaction as the rest of its body. The ops:
//   open-ask     a new ask for a character, refused `ask-open` while one is open
//   store-batch  the batch's rows and its ask's close as `answered`, with its counts and why, in ONE transaction (C12)
//   expire-ask   an open ask ended `expired`, which spends no hour
//   mark-used    an unused row of the named character, checked under the named generation, stamped used; `unknown` for any
//                other id, so a stale tab cannot burn another character's row or an older generation's (review 4890 F7)
// The decisions are `face/namePool.ts`'s (L1); this file only reads and writes. The ask's record holds counts and server words,
// never a name, and nothing here logs.
import type { DatabaseSync } from 'node:sqlite';
import { tx } from './tx.js';
import { isCharacter, type Character } from '../../../shared/face.js';
import type { NamePoolWhy, NamePoolWriteRefusal } from '../../../shared/namePool.js';
import type { PoolAskRow, PoolNameRow, PoolServedRow } from '../face/namePool.js';

export type NamePoolOp =
  | { readonly op: 'open-ask'; readonly character: Character; readonly at: number }
  | {
    readonly op: 'store-batch'; readonly askId: number; readonly character: Character; readonly generation: number;
    readonly rows: readonly PoolNameRow[]; readonly dropped: number; readonly why: NamePoolWhy | null;
    readonly at: number;
  }
  | { readonly op: 'expire-ask'; readonly askId: number; readonly at: number }
  | { readonly op: 'mark-used'; readonly id: number; readonly character: Character; readonly generation: number; readonly at: number };

/** What a write answered: done (an opened ask carries its id), or refused with the condition the writer found. */
export type NamePoolWrite =
  | { readonly ok: true; readonly askId?: number }
  | { readonly ok: false; readonly error: NamePoolWriteRefusal };

/** The one writer, one transaction per op. Throws when the database does (a failing insert rolls the whole op back). */
export function writeNamePool(db: DatabaseSync, op: NamePoolOp): NamePoolWrite {
  return tx(db, () => writeNamePoolInTx(db, op));
}

/** The writer's body, for a caller already inside a transaction (the face door's `writeFace`). */
export function writeNamePoolInTx(db: DatabaseSync, op: NamePoolOp): NamePoolWrite {
  switch (op.op) {
    case 'open-ask': {
      if (namePoolOpenAsk(db, op.character) !== null) return { ok: false, error: 'ask-open' };
      const r = db.prepare('INSERT INTO face_name_pool_asks (character, askedAt) VALUES (?, ?)').run(op.character, op.at);
      return { ok: true, askId: Number(r.lastInsertRowid) };
    }
    case 'store-batch': {
      const closed = db.prepare("UPDATE face_name_pool_asks SET endedAt = ?, ended = 'answered', stored = ?, dropped = ?, why = ? " +
        'WHERE askId = ? AND character = ? AND endedAt IS NULL').run(op.at, op.rows.length, op.dropped, op.why, op.askId, op.character);
      if (Number(closed.changes) !== 1) return { ok: false, error: 'not-open' };
      const ins = db.prepare('INSERT INTO face_name_pool (character, name, title, joined, folded, askId, listGeneration, storedAt) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of op.rows) ins.run(op.character, r.name, r.title, r.joined, r.folded, op.askId, op.generation, op.at);
      return { ok: true };
    }
    case 'expire-ask': {
      const r = db.prepare("UPDATE face_name_pool_asks SET endedAt = ?, ended = 'expired' WHERE askId = ? AND endedAt IS NULL")
        .run(op.at, op.askId);
      return Number(r.changes) === 1 ? { ok: true } : { ok: false, error: 'not-open' };
    }
    case 'mark-used': {
      const r = db.prepare('UPDATE face_name_pool SET usedAt = ? WHERE id = ? AND character = ? AND listGeneration = ? AND usedAt IS NULL')
        .run(op.at, op.id, op.character, op.generation);
      return Number(r.changes) === 1 ? { ok: true } : { ok: false, error: 'unknown' };
    }
  }
}

/** One ask by its id, or null when the store holds none (or one of a character this build does not know). */
export function namePoolAsk(db: DatabaseSync, askId: number): PoolAskRow | null {
  const r = db.prepare('SELECT askId, character, askedAt, endedAt FROM face_name_pool_asks WHERE askId = ?').get(askId) as
    { askId: number; character: unknown; askedAt: number; endedAt: number | null } | undefined;
  if (r === undefined || !isCharacter(r.character)) return null;
  return { askId: r.askId, character: r.character, askedAt: r.askedAt, endedAt: r.endedAt };
}

/** The character's open ask, or null. */
export function namePoolOpenAsk(db: DatabaseSync, character: Character): { askId: number; askedAt: number } | null {
  const r = db.prepare('SELECT askId, askedAt FROM face_name_pool_asks WHERE character = ? AND endedAt IS NULL ORDER BY askId LIMIT 1')
    .get(character) as { askId: number; askedAt: number } | undefined;
  return r === undefined ? null : { askId: r.askId, askedAt: r.askedAt };
}

/** Every open ask, oldest first: the inbox's asks source and the ask lane read it (an ask of a character this build does not
 *  know is dropped). */
export function namePoolOpenAsks(db: DatabaseSync): { askId: number; character: Character; askedAt: number }[] {
  const rows = db.prepare('SELECT askId, character, askedAt FROM face_name_pool_asks WHERE endedAt IS NULL ORDER BY askId').all() as
    { askId: number; character: unknown; askedAt: number }[];
  const out: { askId: number; character: Character; askedAt: number }[] = [];
  for (const r of rows) if (isCharacter(r.character)) out.push({ askId: r.askId, character: r.character, askedAt: r.askedAt });
  return out;
}

/** When the character's newest batch was answered (an expired ask spends no hour), or null. */
export function namePoolLastAnswer(db: DatabaseSync, character: Character): number | null {
  const r = db.prepare("SELECT MAX(endedAt) AS at FROM face_name_pool_asks WHERE character = ? AND ended = 'answered'")
    .get(character) as { at: number | null };
  return r.at;
}

/** Every name the character's pool has held, used or not, oldest first: the read serves `joined`, the duplicate check reads
 *  `folded`. */
export function namePoolHeld(db: DatabaseSync, character: Character): { joined: string; folded: string }[] {
  return (db.prepare('SELECT joined, folded FROM face_name_pool WHERE character = ? ORDER BY id').all(character) as
    { joined: string; folded: string }[]).map((r) => ({ joined: r.joined, folded: r.folded }));
}

/** The character's unused rows, oldest first, with the generation each was checked under: `namePoolServed` (L1) decides
 *  which the face door serves. */
export function namePoolUnused(db: DatabaseSync, character: Character): PoolServedRow[] {
  return (db.prepare('SELECT id, joined, listGeneration FROM face_name_pool WHERE character = ? AND usedAt IS NULL ORDER BY id')
    .all(character) as { id: number; joined: string; listGeneration: number }[])
    .map((r) => ({ id: r.id, joined: r.joined, listGeneration: r.listGeneration }));
}
