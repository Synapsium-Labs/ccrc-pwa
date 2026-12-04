// The character choice (the Overlord face plan, Task 6): one `face_settings` row and `GET`/`POST /api/face`. Fixture homes
// only. The migration case is in `collect-lane-migration.test.ts`'s shape: a database at the version before, migrated, the
// seed read back.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildServer, type Deps } from '../src/server.js';
import { registerFaceRoutes } from '../src/face/routes.js';
import type { PoolListRead } from '../src/face/namePool.js';
import type { NameList } from '../../shared/private-names.mjs';
import { openCoordDb, tx } from '../src/coord/db.js';
import { MIGRATIONS } from '../src/coord/schema.js';
import { CoordStore } from '../src/coord/store.js';
import { DEFAULT_CHARACTER } from '../../shared/face.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const CREATE = /CREATE TABLE face_settings(?![A-Za-z0-9_])/;
const SLOT = MIGRATIONS.findIndex((m) => CREATE.test(m)) + 1;
// A server with no private store reads its list unreadable, so its answer leaves `pool` out (Q6; review 4890 F5: withheld
// names are answered like the pool's read failure, never as an empty pool), and these GETs expect no `pool` key.

const open = async (authEnabled = false): Promise<{ app: FastifyInstance; coord: CoordStore; db: DatabaseSync }> => {
  const home = mkTmp('ccrc-face-');
  const base = testDeps(home);
  const db = openCoordDb(path.join(home, '.ccrc', 'coord.db'));
  const coord = new CoordStore(db);
  const deps: Deps = { ...base, cfg: { ...base.cfg, authEnabled }, coord };
  const app = await buildServer(deps);
  await app.ready();
  return { app, coord, db };
};

describe('the character choice: one row, two routes', () => {
  it('a new database reads the default, the Dark Lord, though the seed row says orb', async () => {
    const { app, coord, db } = await open();
    const res = await app.inject({ method: 'GET', url: '/api/face' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ character: DEFAULT_CHARACTER, updatedAt: 0, names: {}, nameCardEnded: false });
    expect(DEFAULT_CHARACTER).toBe('dark-lord');
    expect(coord.faceSettings()).toEqual({ character: 'dark-lord', updatedAt: 0 });
    // The seed still holds the word of its day: the reader, not the row, makes the default reach someone who never chose.
    expect(db.prepare('SELECT character FROM face_settings WHERE id = 1').get()).toEqual({ character: 'orb' });
    await app.close();
  });

  it('a stored choice of the Orb stays the Orb: only someone who never chose sees the new default', async () => {
    const { app, coord } = await open();
    const post = await app.inject({ method: 'POST', url: '/api/face', payload: { character: 'orb' } });
    expect(post.statusCode).toBe(200);
    expect((post.json() as { character: string }).character).toBe('orb');
    expect(coord.faceSettings().character).toBe('orb');
    const get = await app.inject({ method: 'GET', url: '/api/face' });
    expect((get.json() as { character: string }).character).toBe('orb');
    await app.close();
  });

  it('a POST is read back by a GET', async () => {
    const { app } = await open();
    const post = await app.inject({ method: 'POST', url: '/api/face', payload: { character: 'dark-lord' } });
    expect(post.statusCode).toBe(200);
    const body = post.json() as { character: string; updatedAt: number };
    expect(body.character).toBe('dark-lord');
    expect(body.updatedAt).toBeGreaterThan(0);
    const get = await app.inject({ method: 'GET', url: '/api/face' });
    expect(get.json()).toEqual(body);
    await app.close();
  });

  it('an unknown word is refused bad-request and changes nothing', async () => {
    const { app } = await open();
    for (const payload of [{ character: 'cat' }, {}, { character: 7 }]) {
      const res = await app.inject({ method: 'POST', url: '/api/face', payload });
      expect(res.statusCode).toBe(400);
      expect((res.json() as { error: string }).error).toBe('bad-request');
    }
    const get = await app.inject({ method: 'GET', url: '/api/face' });
    expect(get.json()).toEqual({ character: DEFAULT_CHARACTER, updatedAt: 0, names: {}, nameCardEnded: false });
    await app.close();
  });

  it('a word a newer build wrote reads as the default', async () => {
    const { app, db, coord } = await open();
    db.prepare("UPDATE face_settings SET character = 'cat', updatedAt = 5 WHERE id = 1").run();
    expect(coord.faceSettings().character).toBe(DEFAULT_CHARACTER);
    const get = await app.inject({ method: 'GET', url: '/api/face' });
    expect((get.json() as { character: string }).character).toBe(DEFAULT_CHARACTER);
    await app.close();
  });

  it('a lost row reads the default and a write puts it back', async () => {
    const { app, db, coord } = await open();
    db.prepare('DELETE FROM face_settings').run();
    expect(coord.faceSettings()).toEqual({ character: DEFAULT_CHARACTER, updatedAt: 0 });
    coord.setFaceCharacter('orb', 9);
    expect(coord.faceSettings()).toEqual({ character: 'orb', updatedAt: 9 });
    await app.close();
  });

  it('armed, both routes need a session', async () => {
    const { app } = await open(true);
    expect((await app.inject({ method: 'GET', url: '/api/face' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/face', payload: { character: 'orb' } })).statusCode).toBe(401);
    await app.close();
  });
});

describe('the character name: the widened face door (delegated rulings PR 1, plan Task 3)', () => {
  const post = (app: FastifyInstance, payload: unknown) => app.inject({ method: 'POST', url: '/api/face', payload: payload as object });

  it('a name is saved, answered and read back, and an empty value clears it', async () => {
    const { app } = await open();
    const res = await post(app, { name: { character: 'dark-lord', value: "  Zz'Alpha the Unrebased " } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ names: { 'dark-lord': "Zz'Alpha the Unrebased" }, nameCardEnded: false });
    expect((await app.inject({ method: 'GET', url: '/api/face' })).json())
      .toMatchObject({ names: { 'dark-lord': "Zz'Alpha the Unrebased" } });
    const cleared = await post(app, { name: { character: 'dark-lord', value: '' } });
    expect(cleared.json()).toMatchObject({ names: {} });
    await app.close();
  });

  it('switching character keeps each one name', async () => {
    const { app } = await open();
    await post(app, { name: { character: 'dark-lord', value: 'Skarvex the Unrebased' } });
    await post(app, { character: 'orb', name: { character: 'orb', value: 'Lumirel the Unclouded' } });
    const back = await post(app, { character: 'dark-lord' });
    expect(back.json()).toMatchObject({
      character: 'dark-lord', names: { 'dark-lord': 'Skarvex the Unrebased', orb: 'Lumirel the Unclouded' },
    });
    await app.close();
  });

  it('the card never returns: once ended, it stays ended through a cleared name and a second end', async () => {
    const { app, db } = await open();
    const saved = await post(app, { name: { character: 'dark-lord', value: 'Skarvex' }, nameCard: 'ended' });
    expect(saved.json()).toMatchObject({ names: { 'dark-lord': 'Skarvex' }, nameCardEnded: true });
    const first = (db.prepare('SELECT nameCardEndedAt FROM face_settings WHERE id = 1').get() as { nameCardEndedAt: number }).nameCardEndedAt;
    await post(app, { name: { character: 'dark-lord', value: '' } });
    await post(app, { nameCard: 'ended' });
    expect((await app.inject({ method: 'GET', url: '/api/face' })).json()).toEqual(
      expect.objectContaining({ names: {}, nameCardEnded: true }));
    expect(db.prepare('SELECT nameCardEndedAt FROM face_settings WHERE id = 1').get()).toEqual({ nameCardEndedAt: first });
    await app.close();
  });

  it('a body with all three fields writes all three: the character, its name and the card end (review 4849 F5)', async () => {
    const { app } = await open();
    const res = await post(app, { character: 'orb', name: { character: 'orb', value: 'Lumirel the Unclouded' }, nameCard: 'ended' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ character: 'orb', names: { orb: 'Lumirel the Unclouded' }, nameCardEnded: true });
    expect((await app.inject({ method: 'GET', url: '/api/face' })).json())
      .toMatchObject({ character: 'orb', names: { orb: 'Lumirel the Unclouded' }, nameCardEnded: true });
    await app.close();
  });

  it('"Not now" ends the card alone', async () => {
    const { app } = await open();
    expect((await post(app, { nameCard: 'ended' })).json()).toMatchObject({ names: {}, nameCardEnded: true });
    await app.close();
  });

  it('every refusal is bad-request naming its field, and a refused body writes nothing, its valid fields included', async () => {
    const { app } = await open();
    const cases: [unknown, string][] = [
      [{ name: { character: 'cat', value: 'Skarvex' } }, 'name'],
      [{ name: { character: 'orb', value: 'Sk"arvex' } }, 'name'],
      [{ name: { character: 'orb', value: 'a'.repeat(41) } }, 'name'],
      [{ name: { character: 'orb', value: 7 } }, 'name'],
      [{ name: 'Skarvex' }, 'name'],
      [{ nameCard: 'open' }, 'nameCard'],
      [{ character: 'orb', name: { character: 'orb', value: '<b>' } }, 'name'],
      [{ name: { character: 'orb', value: 'Lumirel' }, nameCard: true }, 'nameCard'],
      [{ unknown: 1 }, 'character'],
    ];
    for (const [payload, detail] of cases) {
      const res = await post(app, payload);
      expect(res.statusCode, JSON.stringify(payload)).toBe(400);
      expect(res.json(), JSON.stringify(payload)).toMatchObject({ error: 'bad-request', detail });
    }
    expect((await app.inject({ method: 'GET', url: '/api/face' })).json())
      .toEqual({ character: DEFAULT_CHARACTER, updatedAt: 0, names: {}, nameCardEnded: false });
    await app.close();
  });

  it('armed, a name write needs a session too', async () => {
    const { app } = await open(true);
    expect((await post(app, { name: { character: 'orb', value: 'Lumirel' } })).statusCode).toBe(401);
    await app.close();
  });
});

describe('the name pool on the face door (delegated rulings PR 13, plan Task 8)', () => {
  type Pool = Record<string, { names: { id: number; name: string }[]; empty: boolean }>;
  const EMPTY: Pool = { 'dark-lord': { names: [], empty: true }, orb: { names: [], empty: true } };
  /** The face routes alone, on a bare app, with the list read this case names. */
  const bare = async (list: () => PoolListRead = () => ({ state: 'none' })) => {
    const home = mkTmp('ccrc-face-pool-');
    const db = openCoordDb(path.join(home, '.ccrc', 'coord.db'));
    const coord = new CoordStore(db);
    const app = Fastify({ logger: false });
    registerFaceRoutes(app, { coord, list, now: () => 50 });
    await app.ready();
    return { app, coord, db };
  };
  /** Two names stored for the Dark Lord under `generation`, through the pool's one writer. */
  const seed = (coord: CoordStore, generation = 0): number[] => {
    const a = coord.writeNamePool({ op: 'open-ask', character: 'dark-lord', at: 10 });
    if (!a.ok || a.askId === undefined) throw new Error('no ask');
    const rows = ['Skarvane', 'Kelvane'].map((name) => ({ name, title: 'the Dread', joined: `${name} the Dread`, folded: `${name} the dread`.toLowerCase() }));
    expect(coord.writeNamePool({ op: 'store-batch', askId: a.askId, character: 'dark-lord', generation, rows, dropped: 0, why: null, at: 20 }).ok).toBe(true);
    return coord.namePoolUnused('dark-lord').map((r) => r.id);
  };
  const get = async (app: FastifyInstance) => (await app.inject({ method: 'GET', url: '/api/face' })).json() as { pool?: Pool };

  it('GET answers pool: each character\'s served unused names with their ids, and empty', async () => {
    const { app, coord } = await bare();
    expect((await get(app)).pool).toEqual(EMPTY);
    const [a, b] = seed(coord);
    expect((await get(app)).pool).toEqual({
      'dark-lord': { names: [{ id: a, name: 'Skarvane the Dread' }, { id: b, name: 'Kelvane the Dread' }], empty: false },
      orb: { names: [], empty: true },
    });
    await app.close();
  });

  const used = (id: number, character = 'dark-lord') => ({ id, character });

  it('a used name is never served again, and the POST answers the pool without it', async () => {
    const { app, coord } = await bare();
    const [a, b] = seed(coord);
    const res = await app.inject({ method: 'POST', url: '/api/face', payload: { poolUsed: used(a!) } });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { pool: Pool }).pool['dark-lord']).toEqual({ names: [{ id: b, name: 'Kelvane the Dread' }], empty: false });
    expect((await get(app)).pool!['dark-lord']!.names.map((n) => n.id)).toEqual([b]);
    await app.close();
  });

  it('poolUsed is written in the same transaction as the rest of the body', async () => {
    const { app, coord } = await bare();
    const [a] = seed(coord);
    const res = await app.inject({ method: 'POST', url: '/api/face', payload: { name: { character: 'dark-lord', value: 'Skarvane the Dread' }, poolUsed: used(a!) } });
    expect(res.json()).toMatchObject({ names: { 'dark-lord': 'Skarvane the Dread' } });
    expect(coord.namePoolUnused('dark-lord').map((r) => r.id)).not.toContain(a);
    await app.close();
  });

  it('an id the pool does not hold unused answers unknown-pool-name and writes nothing of the body', async () => {
    const { app, coord } = await bare();
    const [a] = seed(coord);
    expect((await app.inject({ method: 'POST', url: '/api/face', payload: { poolUsed: used(a!) } })).statusCode).toBe(200);
    for (const id of [a!, 999]) {
      const res = await app.inject({ method: 'POST', url: '/api/face', payload: { character: 'orb', name: { character: 'orb', value: 'Lumirel' }, poolUsed: used(id) } });
      expect(res.statusCode, String(id)).toBe(409);
      expect(res.json(), String(id)).toMatchObject({ error: 'unknown-pool-name' });
    }
    expect(coord.faceSettings().character).toBe('dark-lord');
    expect(coord.faceNames().names).toEqual({});
    await app.close();
  });

  it('the used mark is scoped to the character and the list in force: a stale tab burns no other row (review 4890 F7)', async () => {
    let list: PoolListRead = { state: 'none' };
    const { app, coord } = await bare(() => list);
    const [a, b] = seed(coord, 0);
    const mark = async (body: unknown) => app.inject({ method: 'POST', url: '/api/face', payload: { poolUsed: body } });
    // Another character's mark of a Dark Lord row, a mark under a generation no longer in force, and one while the list
    // cannot be read: each refused, and both rows stay unused.
    const other = await mark(used(a!, 'orb'));
    expect(other.statusCode).toBe(409);
    expect(other.json()).toMatchObject({ error: 'unknown-pool-name' });
    list = { state: 'list', list: { entries: [] } as unknown as NameList, generation: 3 };
    expect((await mark(used(a!))).statusCode).toBe(409);
    list = { state: 'unreadable' };
    expect((await mark(used(b!))).statusCode).toBe(409);
    expect(coord.namePoolUnused('dark-lord').map((r) => r.id)).toEqual([a, b]);
    list = { state: 'none' };
    expect((await mark(used(b!))).statusCode).toBe(200);
    expect(coord.namePoolUnused('dark-lord').map((r) => r.id)).toEqual([a]);
    await app.close();
  });

  // Review 4898 F3: a list read that throws is read as unreadable, so the mark is refused as the unreadable list's is, never a 500.
  it('a list read that throws refuses the used mark unknown-pool-name and leaves the row unused', async () => {
    const { app, coord } = await bare(() => { throw new Error('list read failed'); });
    const [a] = seed(coord, 0);
    const res = await app.inject({ method: 'POST', url: '/api/face', payload: { poolUsed: used(a!) } });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: 'unknown-pool-name' });
    expect(coord.namePoolUnused('dark-lord').map((r) => r.id)).toContain(a);
    await app.close();
  });

  it('only names checked under the list in force are served', async () => {
    let list: PoolListRead = { state: 'none' };
    const { app, coord } = await bare(() => list);
    seed(coord, 0);
    expect((await get(app)).pool!['dark-lord']!.names).toHaveLength(2);
    list = { state: 'list', list: { entries: [] } as unknown as NameList, generation: 3 };
    expect((await get(app)).pool!['dark-lord']).toEqual({ names: [], empty: true });
    await app.close();
  });

  it('names withheld while the list is unreadable leave pool out with one log line, never an empty pool (review 4890 F5)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { app, coord } = await bare(() => ({ state: 'unreadable' }));
      seed(coord, 0);
      const body = await get(app);
      expect(body).toEqual({ character: DEFAULT_CHARACTER, updatedAt: 0, names: {}, nameCardEnded: false });
      expect(warn.mock.calls.map((c) => String(c[0]))).toEqual([
        'ccrc-server: the face door withholds the name pool: the private-name list cannot be read',
      ]);
      await app.close();
    } finally { warn.mockRestore(); }
  });

  it('a pool that cannot be read leaves pool out, and the rest of the answer stands (absence reads an empty pool)', async () => {
    const { app, db } = await bare();
    db.exec('ALTER TABLE face_name_pool RENAME TO face_name_pool_away');
    try {
      const body = await get(app);
      expect(body).toEqual({ character: DEFAULT_CHARACTER, updatedAt: 0, names: {}, nameCardEnded: false });
    } finally { db.exec('ALTER TABLE face_name_pool_away RENAME TO face_name_pool'); }
    await app.close();
  });
});

describe('the migration is a new table and a seed, nothing else', () => {
  it('the entry creates face_settings once and seeds (1, orb, 0)', () => {
    expect(SLOT, 'no MIGRATIONS entry creates face_settings').toBeGreaterThanOrEqual(66);
    expect(MIGRATIONS.filter((m) => CREATE.test(m)).length).toBe(1);
    expect(MIGRATIONS[SLOT - 1]!.trim()).toMatch(
      /^CREATE TABLE face_settings \([^;]*\);\s*INSERT INTO face_settings \(id, character, updatedAt\)\s*VALUES \(1, 'orb', 0\);$/);
    const p = path.join(mkTmp('ccrc-mig-face-'), '.ccrc', 'coord.db');
    mkdirSync(path.dirname(p), { recursive: true });
    const raw = new DatabaseSync(p);
    tx(raw, () => {
      for (let v = 0; v < SLOT - 1; v++) raw.exec(MIGRATIONS[v]!);
      raw.exec(`PRAGMA user_version = ${SLOT - 1}`);
    });
    raw.close();
    const db = openCoordDb(p);
    expect(db.prepare('SELECT id, character, updatedAt FROM face_settings').all()).toEqual([{ id: 1, character: 'orb', updatedAt: 0 }]);
    db.close();
  });
});
