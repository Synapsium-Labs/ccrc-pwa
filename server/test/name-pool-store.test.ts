// The name pool's rows (delegated rulings design 2026-12-02 section 6.2; plan `2026-12-04-dr-name-pool.md` Task 3):
// `face_name_pool` and `face_name_pool_asks`, their one writer (`writeNamePool`, with its in-transaction form for the face door)
// and their readers. Fixture homes only.
import { describe, it, expect, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { openCoordDb, tx } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import {
  namePoolAsk, namePoolHeld, namePoolLastAnswer, namePoolOpenAsk, namePoolOpenAsks, namePoolUnused, writeNamePool, writeNamePoolInTx,
} from '../src/coord/namePoolStore.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const CREATE = /CREATE TABLE face_name_pool(?![A-Za-z0-9_])/;
/** This entry's slot, found by its DDL and never hard-coded: the slot is positional. */
const SLOT = MIGRATIONS.findIndex((m) => CREATE.test(m)) + 1;

const open = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-name-pool-'), '.ccrc', 'coord.db'));
const row = (name: string, title = 'the Calm') => {
  const joined = `${name} ${title}`;
  return { name, title, joined, folded: joined.toLowerCase() };
};
const ask = (db: DatabaseSync, character: 'orb' | 'dark-lord' = 'dark-lord', at = 10): number => {
  const r = writeNamePool(db, { op: 'open-ask', character, at });
  if (!r.ok || r.askId === undefined) throw new Error('no ask opened');
  return r.askId;
};

describe('the migration', () => {
  it('is one entry: the two tables, the duplicate key unique per character', () => {
    expect(SLOT).toBeGreaterThan(154);
    expect(MIGRATIONS[SLOT - 1]).toMatch(/CREATE TABLE face_name_pool_asks/);
    const db = open();
    const idx = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'face_name_pool_folded'").get() as { sql: string };
    expect(idx.sql).toMatch(/UNIQUE INDEX face_name_pool_folded ON face_name_pool \(character, folded\)/);
  });
});

describe('writeNamePool: the asks', () => {
  it('open-ask opens one ask per character, refusing a second while one is open', () => {
    const db = open();
    const a = ask(db, 'dark-lord', 10);
    expect(namePoolOpenAsk(db, 'dark-lord')).toEqual({ askId: a, askedAt: 10 });
    expect(writeNamePool(db, { op: 'open-ask', character: 'dark-lord', at: 11 })).toEqual({ ok: false, error: 'ask-open' });
    const b = ask(db, 'orb', 12);
    expect(b).not.toBe(a);
    expect(namePoolAsk(db, a)).toEqual({ askId: a, character: 'dark-lord', askedAt: 10, endedAt: null });
    expect(namePoolAsk(db, 999)).toBeNull();
    expect(namePoolOpenAsks(db)).toEqual([{ askId: a, character: 'dark-lord', askedAt: 10 }, { askId: b, character: 'orb', askedAt: 12 }]);
    writeNamePool(db, { op: 'expire-ask', askId: a, at: 13 });
    expect(namePoolOpenAsks(db), 'an ended ask is not open').toEqual([{ askId: b, character: 'orb', askedAt: 12 }]);
  });

  it('expire-ask ends an open ask, and only an open one', () => {
    const db = open();
    const a = ask(db);
    expect(writeNamePool(db, { op: 'expire-ask', askId: a, at: 20 })).toEqual({ ok: true });
    expect(namePoolOpenAsk(db, 'dark-lord')).toBeNull();
    expect(namePoolAsk(db, a)).toMatchObject({ endedAt: 20 });
    expect(db.prepare('SELECT ended FROM face_name_pool_asks WHERE askId = ?').get(a)).toEqual({ ended: 'expired' });
    expect(writeNamePool(db, { op: 'expire-ask', askId: a, at: 21 })).toEqual({ ok: false, error: 'not-open' });
    expect(namePoolLastAnswer(db, 'dark-lord'), 'an expired ask spends no hour').toBeNull();
  });
});

describe('writeNamePool: store-batch', () => {
  it('stores the rows and closes the ask answered, with its counts and why', () => {
    const db = open();
    const a = ask(db);
    expect(writeNamePool(db, {
      op: 'store-batch', askId: a, character: 'dark-lord', generation: 2, rows: [row('Skarvane'), row('Kelvane')], dropped: 1, why: null, at: 30,
    })).toEqual({ ok: true });
    expect(namePoolOpenAsk(db, 'dark-lord')).toBeNull();
    expect(namePoolLastAnswer(db, 'dark-lord')).toBe(30);
    expect(db.prepare('SELECT ended, stored, dropped, why, endedAt FROM face_name_pool_asks WHERE askId = ?').get(a))
      .toEqual({ ended: 'answered', stored: 2, dropped: 1, why: null, endedAt: 30 });
    expect(namePoolUnused(db, 'dark-lord').map((r) => [r.joined, r.listGeneration])).toEqual([['Skarvane the Calm', 2], ['Kelvane the Calm', 2]]);
    expect(namePoolHeld(db, 'dark-lord')).toEqual([
      { joined: 'Skarvane the Calm', folded: 'skarvane the calm' }, { joined: 'Kelvane the Calm', folded: 'kelvane the calm' },
    ]);
    expect(namePoolUnused(db, 'orb')).toEqual([]);
  });

  it('an unreadable list closes the ask with no rows, spends the hour and records the reason', () => {
    const db = open();
    const a = ask(db);
    expect(writeNamePool(db, {
      op: 'store-batch', askId: a, character: 'dark-lord', generation: 0, rows: [], dropped: 3, why: 'list-unreadable', at: 30,
    })).toEqual({ ok: true });
    expect(db.prepare('SELECT ended, stored, dropped, why FROM face_name_pool_asks WHERE askId = ?').get(a))
      .toEqual({ ended: 'answered', stored: 0, dropped: 3, why: 'list-unreadable' });
    expect(namePoolLastAnswer(db, 'dark-lord')).toBe(30);
  });

  it('refuses an ask that is not open, or not the character\'s', () => {
    const db = open();
    const a = ask(db);
    expect(writeNamePool(db, { op: 'store-batch', askId: a, character: 'orb', generation: 0, rows: [], dropped: 0, why: null, at: 30 }))
      .toEqual({ ok: false, error: 'not-open' });
    writeNamePool(db, { op: 'expire-ask', askId: a, at: 31 });
    expect(writeNamePool(db, { op: 'store-batch', askId: a, character: 'dark-lord', generation: 0, rows: [row('Skarvane')], dropped: 0, why: null, at: 32 }))
      .toEqual({ ok: false, error: 'not-open' });
    expect(namePoolUnused(db, 'dark-lord')).toEqual([]);
  });

  it('the rows and the ask\'s close commit together: a failing insert leaves the ask open and no row (C12)', () => {
    const db = open();
    const a = ask(db);
    // The same key twice in one batch: the unique index throws on the second insert.
    expect(() => writeNamePool(db, {
      op: 'store-batch', askId: a, character: 'dark-lord', generation: 0, rows: [row('Skarvane'), row('Skarvane')], dropped: 0, why: null, at: 30,
    })).toThrow();
    expect(namePoolOpenAsk(db, 'dark-lord')).toEqual({ askId: a, askedAt: 10 });
    expect(namePoolUnused(db, 'dark-lord')).toEqual([]);
  });
});

describe('writeNamePool: mark-used', () => {
  it('marks an unused row used once; a second time, or an id it does not hold, answers unknown', () => {
    const db = open();
    const a = ask(db);
    writeNamePool(db, { op: 'store-batch', askId: a, character: 'dark-lord', generation: 0, rows: [row('Skarvane'), row('Kelvane')], dropped: 0, why: null, at: 30 });
    const [first] = namePoolUnused(db, 'dark-lord');
    const mark = (id: number, at: number) => writeNamePool(db, { op: 'mark-used', id, character: 'dark-lord', generation: 0, at });
    expect(mark(first!.id, 40)).toEqual({ ok: true });
    expect(namePoolUnused(db, 'dark-lord').map((r) => r.joined)).toEqual(['Kelvane the Calm']);
    expect(mark(first!.id, 41)).toEqual({ ok: false, error: 'unknown' });
    expect(mark(999, 41)).toEqual({ ok: false, error: 'unknown' });
    expect(namePoolHeld(db, 'dark-lord'), 'a used name is still held').toHaveLength(2);
  });

  it('marks only a row of the character and the generation it names (review 4890 F7)', () => {
    const db = open();
    const a = ask(db);
    writeNamePool(db, { op: 'store-batch', askId: a, character: 'dark-lord', generation: 2, rows: [row('Skarvane')], dropped: 0, why: null, at: 30 });
    const [first] = namePoolUnused(db, 'dark-lord');
    expect(writeNamePool(db, { op: 'mark-used', id: first!.id, character: 'orb', generation: 2, at: 40 })).toEqual({ ok: false, error: 'unknown' });
    expect(writeNamePool(db, { op: 'mark-used', id: first!.id, character: 'dark-lord', generation: 3, at: 40 })).toEqual({ ok: false, error: 'unknown' });
    expect(namePoolUnused(db, 'dark-lord')).toHaveLength(1);
    expect(writeNamePool(db, { op: 'mark-used', id: first!.id, character: 'dark-lord', generation: 2, at: 40 })).toEqual({ ok: true });
    expect(namePoolUnused(db, 'dark-lord')).toHaveLength(0);
  });

  it('runs inside the caller\'s transaction', () => {
    const db = open();
    const a = ask(db);
    writeNamePool(db, { op: 'store-batch', askId: a, character: 'dark-lord', generation: 0, rows: [row('Skarvane')], dropped: 0, why: null, at: 30 });
    const [first] = namePoolUnused(db, 'dark-lord');
    expect(() => tx(db, () => {
      writeNamePoolInTx(db, { op: 'mark-used', id: first!.id, character: 'dark-lord', generation: 0, at: 40 });
      throw new Error('rolled back');
    })).toThrow();
    expect(namePoolUnused(db, 'dark-lord')).toHaveLength(1);
  });
});

describe('the readers drop a row of a character this build does not know', () => {
  it('an ask and a pool row of an unknown character read as absent', () => {
    const db = open();
    db.prepare("INSERT INTO face_name_pool_asks (character, askedAt) VALUES ('cat', 5)").run();
    db.prepare("INSERT INTO face_name_pool (character, name, title, joined, folded, askId, listGeneration, storedAt) VALUES ('cat', 'Tom', 'the Calm', 'Tom the Calm', 'tom the calm', 1, 0, 5)").run();
    expect(namePoolAsk(db, 1)).toBeNull();
    expect(namePoolOpenAsks(db)).toEqual([]);
    expect(namePoolUnused(db, 'orb')).toEqual([]);
    expect(namePoolHeld(db, 'orb')).toEqual([]);
  });
});
