// The character's name, its rows (delegated rulings design 2026-12-02 section 4.4; plan `2026-12-03-dr-naming.md` Task 2):
// `face_names`, `face_settings.nameCardEndedAt`, their one writer each and their one reader. Fixture homes only.
import { describe, it, expect, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb, tx } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const CREATE = /CREATE TABLE face_names(?![A-Za-z0-9_])/;
/** This entry's slot, found by its DDL and never hard-coded: the slot is positional. */
const SLOT = MIGRATIONS.findIndex((m) => CREATE.test(m)) + 1;

const store = (): { coord: CoordStore; db: DatabaseSync } => {
  const db = openCoordDb(path.join(mkTmp('ccrc-face-names-'), '.ccrc', 'coord.db'));
  return { coord: new CoordStore(db), db };
};

describe('the rows', () => {
  it('a new database holds no name and an open card', () => {
    expect(store().coord.faceNames()).toEqual({ names: {}, nameCardEnded: false });
  });

  it('setFaceName writes one row per character with its actor, replaces it, and a clear deletes it', () => {
    const { coord, db } = store();
    coord.setFaceName('dark-lord', { kind: 'name', value: 'Skarvex' }, 'operator', 5);
    coord.setFaceName('orb', { kind: 'name', value: 'Lumirel' }, 'operator', 6);
    coord.setFaceName('dark-lord', { kind: 'name', value: 'Gloamrick' }, 'operator', 7);
    expect(coord.faceNames().names).toEqual({ 'dark-lord': 'Gloamrick', orb: 'Lumirel' });
    expect(db.prepare("SELECT name, updatedAt, actor FROM face_names WHERE character = 'dark-lord'").get())
      .toEqual({ name: 'Gloamrick', updatedAt: 7, actor: 'operator' });
    coord.setFaceName('dark-lord', { kind: 'clear' }, 'operator', 8);
    expect(coord.faceNames().names).toEqual({ orb: 'Lumirel' });
    expect(db.prepare("SELECT COUNT(*) AS n FROM face_names WHERE character = 'dark-lord'").get()).toEqual({ n: 0 });
  });

  it('the reader drops a row an older or newer build could have written: an unknown character, a name the parser refuses', () => {
    const { coord, db } = store();
    db.prepare("INSERT INTO face_names (character, name, updatedAt, actor) VALUES ('cat', 'Tom', 1, 'operator')").run();
    db.prepare("INSERT INTO face_names (character, name, updatedAt, actor) VALUES ('orb', 'Lu\"mirel', 1, 'operator')").run();
    db.prepare("INSERT INTO face_names (character, name, updatedAt, actor) VALUES ('dark-lord', 'Skarvex', 1, 'operator')").run();
    expect(coord.faceNames().names).toEqual({ 'dark-lord': 'Skarvex' });
  });

  it('endNameCard keeps its first stamp, so the card never returns', () => {
    const { coord, db } = store();
    coord.endNameCard(11);
    coord.endNameCard(22);
    expect(db.prepare('SELECT nameCardEndedAt FROM face_settings WHERE id = 1').get()).toEqual({ nameCardEndedAt: 11 });
    coord.setFaceName('orb', { kind: 'clear' }, 'operator', 30);
    expect(coord.faceNames().nameCardEnded).toBe(true);
  });

  it('endNameCard on a lost row puts back a row that reads as never chosen, with the card ended', () => {
    const { coord, db } = store();
    db.prepare('DELETE FROM face_settings').run();
    coord.endNameCard(9);
    expect(coord.faceSettings()).toEqual({ character: 'dark-lord', updatedAt: 0 });
    expect(coord.faceNames().nameCardEnded).toBe(true);
  });

  it('writeFace writes every field it carries in one transaction, and none when one write throws', () => {
    const { coord, db } = store();
    coord.writeFace({ character: 'orb', name: { character: 'orb', parsed: { kind: 'name', value: 'Lumirel' } }, nameCard: 'ended' },
      'operator', 40);
    expect(coord.faceSettings()).toEqual({ character: 'orb', updatedAt: 40 });
    expect(coord.faceNames()).toEqual({ names: { orb: 'Lumirel' }, nameCardEnded: true });
    db.exec('DROP TABLE face_names');
    expect(() => coord.writeFace({ character: 'dark-lord', name: { character: 'dark-lord', parsed: { kind: 'name', value: 'Skarvex' } } },
      'operator', 50)).toThrow();
    expect(coord.faceSettings()).toEqual({ character: 'orb', updatedAt: 40 });
  });
});

describe('the migration entry: a new table and one nullable column, nothing else', () => {
  it('one entry creates face_names and adds nameCardEndedAt, at the end of the list today', () => {
    expect(SLOT, 'no MIGRATIONS entry creates face_names').toBeGreaterThan(0);
    expect(MIGRATIONS.filter((m) => CREATE.test(m))).toHaveLength(1);
    expect(MIGRATIONS[SLOT - 1]!.trim()).toMatch(
      /^CREATE TABLE face_names \([^;]*\);\s*ALTER TABLE face_settings ADD COLUMN nameCardEndedAt INTEGER;$/);
  });

  it('a database at the version before migrates, keeping the character row and reading the card as open', () => {
    const p = path.join(mkTmp('ccrc-mig-face-names-'), '.ccrc', 'coord.db');
    mkdirSync(path.dirname(p), { recursive: true });
    const raw = new DatabaseSync(p);
    tx(raw, () => {
      for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!);
      raw.exec("UPDATE face_settings SET character = 'orb', updatedAt = 3 WHERE id = 1");
      raw.exec(`PRAGMA user_version = ${SLOT - 1}`);
    });
    raw.close();
    const db = openCoordDb(p);
    const coord = new CoordStore(db);
    expect(coord.faceSettings()).toEqual({ character: 'orb', updatedAt: 3 });
    expect(coord.faceNames()).toEqual({ names: {}, nameCardEnded: false });
    db.close();
  });
});
