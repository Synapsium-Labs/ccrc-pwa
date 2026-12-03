// Kit W1, Task A5: the kit store in coord.db (migration 143) and its one writer, `server/src/kit/kitStore.ts`. Every case runs
// over a fresh `openCoordDb` in a tmp dir. Each rule has a case that goes red without it: the seed's one-time write, the
// before-row a layer write returns, trust on an absent source, the `unreadable` answers that never fold into a smaller store,
// the map keys that equal the row's own name, and the one-writer census over `server/src`.
import { describe, it, expect } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCoordDb } from '../src/coord/db.js';
import { applySeed, kitEvents, kitStoreView, setLayer, setSourceTrust } from '../src/kit/kitStore.js';
import type { SeedPlan } from '../src/kit/seedOf.js';
import type { KitPackage, KitSource } from '../../shared/kit.js';
import { mkTmp } from './tmpHelpers.js';

const openFresh = (): DatabaseSync => openCoordDb(path.join(mkTmp('ccrc-kit-store-'), '.ccrc', 'coord.db'));

const pkgA: KitPackage = {
  name: 'pkg-a@market-a', version: '1.0.0', source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: ['skill-one'], agents: ['agent-one'], mcpServers: ['mcp-one'], hookEvents: ['Stop'] },
};
const pkgB: KitPackage = {
  name: 'pkg-b@market-a', version: '2.1.0', source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] },
};
const srcA: KitSource = { name: 'market-a', kind: 'github', location: 'org-a/market-a', trusted: false };
const plan = (over: Partial<SeedPlan> = {}): SeedPlan => ({
  homesRead: 2, homesUnread: ['acct-b'], packages: [pkgA, pkgB], sources: [srcA],
  roleLayers: [{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }], majority: ['pkg-a@market-a'], leftOut: [], ...over,
});
const count = (db: DatabaseSync, table: string): number =>
  (db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;

describe('kitStoreView over an unseeded store', () => {
  it('reads empty maps, no layers and no seed time', () => {
    const db = openFresh();
    const r = kitStoreView(db);
    expect(r.kind).toBe('read');
    if (r.kind !== 'read') return;
    expect(r.value.packages.size).toBe(0);
    expect(r.value.sources.size).toBe(0);
    expect(r.value.layers).toEqual([]);
    expect(r.value.seededAt).toBeNull();
    db.close();
  });
});

describe('applySeed', () => {
  it('writes packages, sources and role layers, and one seed event, then reads them back', () => {
    const db = openFresh();
    expect(applySeed(db, plan(), 'actor-a', 1000)).toBe('seeded');
    const r = kitStoreView(db);
    expect(r.kind).toBe('read');
    if (r.kind !== 'read') return;
    expect([...r.value.packages.values()]).toEqual([pkgA, pkgB]);
    expect([...r.value.sources.values()]).toEqual([srcA]);
    expect(r.value.layers).toEqual([{ scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }]);
    expect(r.value.seededAt).toBe(1000);
    expect(kitEvents(db, 10)).toEqual([
      { at: 1000, actor: 'actor-a', act: 'seed', detail: { homesRead: 2, homesUnread: ['acct-b'], packages: 2 } },
    ]);
    // The seeded rows carry origin 'seed' and the actor and time they were written with.
    expect(db.prepare('SELECT origin, addedAt FROM kit_packages ORDER BY name').all()).toEqual([
      { origin: 'seed', addedAt: 1000 }, { origin: 'seed', addedAt: 1000 },
    ]);
    expect(db.prepare('SELECT origin, changedAt, changedBy FROM kit_sources').all()).toEqual([
      { origin: 'seed', changedAt: 1000, changedBy: 'actor-a' },
    ]);
    expect(db.prepare('SELECT updatedAt, updatedBy FROM kit_layers').all()).toEqual([{ updatedAt: 1000, updatedBy: 'actor-a' }]);
    db.close();
  });

  it('refuses a second seed as already-seeded and writes nothing, not even an event', () => {
    const db = openFresh();
    expect(applySeed(db, plan(), 'actor-a', 1000)).toBe('seeded');
    const other = plan({ packages: [{ ...pkgA, name: 'pkg-c@market-a' }], roleLayers: [] });
    expect(applySeed(db, other, 'actor-b', 2000)).toBe('already-seeded');
    expect(count(db, 'kit_packages')).toBe(2);
    expect(count(db, 'kit_events')).toBe(1);
    expect(db.prepare('SELECT name FROM kit_packages WHERE name = ?').get('pkg-c@market-a')).toBeUndefined();
    db.close();
  });

  it('refuses role-layers-exist when an operator stored a role layer first, and writes nothing (no package, no event, no other layer)', () => {
    const db = openFresh();
    setLayer(db, { scope: 'role', key: 'worker', packages: [] }, 'actor-op', 500);
    const eventsBefore = count(db, 'kit_events');
    expect(applySeed(db, plan(), 'actor-a', 1000)).toBe('role-layers-exist');
    expect(count(db, 'kit_packages')).toBe(0);
    expect(count(db, 'kit_sources')).toBe(0);
    expect(count(db, 'kit_events')).toBe(eventsBefore);
    expect(db.prepare("SELECT count(*) AS n FROM kit_events WHERE act = 'seed'").get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT scope, key, packages FROM kit_layers').all()).toEqual([{ scope: 'role', key: 'worker', packages: '[]' }]);
    db.close();
  });

  it('a project layer stored first does not block the seed, and already-seeded outranks role-layers-exist', () => {
    const db = openFresh();
    setLayer(db, { scope: 'project', key: 'project-a', packages: [] }, 'actor-op', 500);
    expect(applySeed(db, plan(), 'actor-a', 1000)).toBe('seeded');
    setLayer(db, { scope: 'role', key: 'reviewer', packages: [] }, 'actor-op', 1500);
    expect(applySeed(db, plan(), 'actor-b', 2000)).toBe('already-seeded');
    db.close();
  });

  it('a package whose parts were never measured is stored as the word unmeasured and reads back as it', () => {
    const db = openFresh();
    const unmeasured: KitPackage = { ...pkgA, name: 'pkg-u@market-a', parts: 'unmeasured' };
    expect(applySeed(db, plan({ packages: [pkgA, unmeasured] }), 'actor-a', 1000)).toBe('seeded');
    expect(db.prepare('SELECT parts FROM kit_packages WHERE name = ?').get('pkg-u@market-a')).toEqual({ parts: '"unmeasured"' });
    const r = kitStoreView(db);
    expect(r.kind === 'read' && r.value.packages.get('pkg-u@market-a')?.parts).toBe('unmeasured');
    expect(r.kind === 'read' && r.value.packages.get('pkg-a@market-a')?.parts).toEqual(pkgA.parts);
    db.close();
  });

  it('a seed of homes with no plugin is not seeded twice: the seed event alone refuses the second apply', () => {
    const db = openFresh();
    const empty = plan({ packages: [], roleLayers: [] });
    expect(applySeed(db, empty, 'actor-a', 1000)).toBe('seeded');
    expect(count(db, 'kit_packages')).toBe(0);
    expect(applySeed(db, empty, 'actor-b', 2000)).toBe('already-seeded');
    expect(count(db, 'kit_events')).toBe(1);
    expect(db.prepare("SELECT count(*) AS n FROM kit_events WHERE act = 'seed'").get()).toEqual({ n: 1 });
    db.close();
  });

  it('is one transaction: a failing write leaves no package, source, layer or event behind', () => {
    const db = openFresh();
    // The same package twice breaks the primary key part way through the plan's writes.
    const broken = plan({ packages: [pkgA, pkgA] });
    expect(() => applySeed(db, broken, 'actor-a', 1000)).toThrow();
    for (const t of ['kit_packages', 'kit_sources', 'kit_layers', 'kit_events']) expect(count(db, t)).toBe(0);
    expect(kitStoreView(db).kind).toBe('read');
    db.close();
  });

  it('does not overwrite an operator project layer that stands before the seed', () => {
    const db = openFresh();
    setLayer(db, { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, 'operator-a', 500);
    expect(applySeed(db, plan(), 'actor-a', 1000)).toBe('seeded');
    const r = kitStoreView(db);
    expect(r.kind === 'read' && r.value.layers).toEqual([
      { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a'] }, { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] },
    ]);
    db.close();
  });
});

describe('setLayer', () => {
  it('returns the row before (null the first time), stores the layer and records the event', () => {
    const db = openFresh();
    expect(setLayer(db, { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a'] }, 'operator-a', 10)).toEqual({ before: null });
    const second = setLayer(db, { scope: 'project', key: 'project-a', packages: ['pkg-b@market-a', 'pkg-a@market-a'] }, 'operator-b', 20);
    expect(second).toEqual({ before: { scope: 'project', key: 'project-a', packages: ['pkg-a@market-a'] } });
    const r = kitStoreView(db);
    expect(r.kind === 'read' && r.value.layers).toEqual([{ scope: 'project', key: 'project-a', packages: ['pkg-a@market-a', 'pkg-b@market-a'] }]);
    expect(db.prepare('SELECT updatedAt, updatedBy FROM kit_layers').all()).toEqual([{ updatedAt: 20, updatedBy: 'operator-b' }]);
    expect(kitEvents(db, 10)).toEqual([
      { at: 20, actor: 'operator-b', act: 'layer', detail: { scope: 'project', key: 'project-a', before: ['pkg-a@market-a'], after: ['pkg-a@market-a', 'pkg-b@market-a'] } },
      { at: 10, actor: 'operator-a', act: 'layer', detail: { scope: 'project', key: 'project-a', before: null, after: ['pkg-a@market-a'] } },
    ]);
    db.close();
  });

  it('stores an empty list rather than deleting the row, and tells it from no row', () => {
    const db = openFresh();
    setLayer(db, { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }, 'operator-a', 10);
    expect(setLayer(db, { scope: 'role', key: 'worker', packages: [] }, 'operator-a', 20))
      .toEqual({ before: { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] } });
    expect(count(db, 'kit_layers')).toBe(1);
    const again = setLayer(db, { scope: 'role', key: 'worker', packages: [] }, 'operator-a', 30);
    expect(again).toEqual({ before: { scope: 'role', key: 'worker', packages: [] } });
    db.close();
  });

  it('refuses to overwrite a stored layer row that no longer parses, and writes nothing', () => {
    const db = openFresh();
    setLayer(db, { scope: 'role', key: 'worker', packages: ['pkg-a@market-a'] }, 'operator-a', 10);
    db.prepare("UPDATE kit_layers SET packages = 'not json'").run();
    expect(() => setLayer(db, { scope: 'role', key: 'worker', packages: [] }, 'operator-a', 20)).toThrow(/kit_layers/);
    expect(count(db, 'kit_events')).toBe(1);
    db.close();
  });
});

describe('setSourceTrust', () => {
  it('answers absent for an unknown source and writes nothing', () => {
    const db = openFresh();
    expect(setSourceTrust(db, 'market-z', true, 'operator-a', 10)).toBe('absent');
    expect(count(db, 'kit_events')).toBe(0);
    db.close();
  });

  it('sets trust, marks the row as the operator\'s and records before and after', () => {
    const db = openFresh();
    applySeed(db, plan(), 'actor-a', 1000);
    expect(setSourceTrust(db, 'market-a', true, 'operator-a', 2000)).toBe('set');
    const r = kitStoreView(db);
    expect(r.kind === 'read' && r.value.sources.get('market-a')?.trusted).toBe(true);
    expect(db.prepare('SELECT origin, changedAt, changedBy FROM kit_sources').all()).toEqual([
      { origin: 'operator', changedAt: 2000, changedBy: 'operator-a' },
    ]);
    expect(kitEvents(db, 1)).toEqual([
      { at: 2000, actor: 'operator-a', act: 'trust', detail: { name: 'market-a', before: false, after: true } },
    ]);
    expect(setSourceTrust(db, 'market-a', false, 'operator-a', 3000)).toBe('set');
    const back = kitStoreView(db);
    expect(back.kind === 'read' && back.value.sources.get('market-a')?.trusted).toBe(false);
    db.close();
  });
});

describe('kitStoreView keys its maps by the row\'s own name', () => {
  it('every key equals the name of the value it holds', () => {
    const db = openFresh();
    applySeed(db, plan(), 'actor-a', 1000);
    const r = kitStoreView(db);
    expect(r.kind).toBe('read');
    if (r.kind !== 'read') return;
    expect(r.value.packages.size).toBe(2);
    for (const [k, p] of r.value.packages) expect(k).toBe(p.name);
    for (const [k, s] of r.value.sources) expect(k).toBe(s.name);
    db.close();
  });
});

describe('kitStoreView answers unreadable, never a store missing the row and never a throw', () => {
  const seeded = (): DatabaseSync => { const db = openFresh(); applySeed(db, plan(), 'actor-a', 1000); return db; };
  const unreadable = (db: DatabaseSync): string => {
    const r = kitStoreView(db);
    expect(r.kind).toBe('unreadable');
    return r.kind === 'unreadable' ? r.detail : '';
  };

  it('a package whose parts are not JSON, naming the table and the row', () => {
    const db = seeded();
    db.prepare("UPDATE kit_packages SET parts = '{oops' WHERE name = 'pkg-b@market-a'").run();
    const detail = unreadable(db);
    expect(detail).toContain('kit_packages');
    expect(detail).toContain('pkg-b@market-a');
    db.close();
  });

  it('a package whose parts are any other string than unmeasured is unreadable', () => {
    const db = seeded();
    db.prepare(`UPDATE kit_packages SET parts = '"empty"' WHERE name = 'pkg-a@market-a'`).run();
    expect(unreadable(db)).toContain('pkg-a@market-a');
    db.close();
  });

  it('a package whose parts are JSON of the wrong shape', () => {
    const db = seeded();
    db.prepare(`UPDATE kit_packages SET parts = '{"skills":["a"],"agents":[],"mcpServers":[]}' WHERE name = 'pkg-a@market-a'`).run();
    expect(unreadable(db)).toContain('pkg-a@market-a');
    db.prepare(`UPDATE kit_packages SET parts = '{"skills":[1],"agents":[],"mcpServers":[],"hookEvents":[]}' WHERE name = 'pkg-a@market-a'`).run();
    expect(unreadable(db)).toContain('pkg-a@market-a');
    db.close();
  });

  it('a package of an unknown kind', () => {
    const db = seeded();
    db.prepare("UPDATE kit_packages SET kind = 'sparkles' WHERE name = 'pkg-a@market-a'").run();
    expect(unreadable(db)).toContain('kit_packages');
    db.close();
  });

  it('a source of an unknown kind', () => {
    const db = seeded();
    db.prepare("UPDATE kit_sources SET kind = 'sparkles'").run();
    const detail = unreadable(db);
    expect(detail).toContain('kit_sources');
    expect(detail).toContain('market-a');
    db.close();
  });

  it('a source whose trusted value is outside 0 and 1 (a table rebuilt without its CHECK, as a hand-edited file may be)', () => {
    const db = seeded();
    db.exec(`DROP TABLE kit_sources; CREATE TABLE kit_sources (name TEXT PRIMARY KEY, kind TEXT NOT NULL, location TEXT NOT NULL,
      trusted INTEGER NOT NULL, origin TEXT NOT NULL, changedAt INTEGER NOT NULL, changedBy TEXT NOT NULL);
      INSERT INTO kit_sources VALUES ('market-a', 'github', 'org-a/market-a', 7, 'seed', 1, 'actor-a')`);
    const detail = unreadable(db);
    expect(detail).toContain('kit_sources');
    expect(detail).toContain('market-a');
    db.close();
  });

  it('a layer whose packages are not JSON, or not an array of strings', () => {
    const db = seeded();
    db.prepare("UPDATE kit_layers SET packages = '[1,2]'").run();
    const detail = unreadable(db);
    expect(detail).toContain('kit_layers');
    expect(detail).toContain('worker');
    db.prepare("UPDATE kit_layers SET packages = 'nope'").run();
    expect(unreadable(db)).toContain('kit_layers');
    db.prepare(`UPDATE kit_layers SET packages = '{"a":1}'`).run();
    expect(unreadable(db)).toContain('kit_layers');
    db.close();
  });

  it('a query that throws, such as a missing table on a file too old to have it', () => {
    const db = seeded();
    db.exec('DROP TABLE kit_layers');
    const detail = unreadable(db);
    expect(detail).toContain('kit_');
    db.close();
  });
});

describe('kitEvents', () => {
  it('reads the newest first and honours the limit', () => {
    const db = openFresh();
    applySeed(db, plan(), 'actor-a', 1);
    setLayer(db, { scope: 'role', key: 'worker', packages: [] }, 'operator-a', 2);
    setSourceTrust(db, 'market-a', true, 'operator-a', 3);
    expect(kitEvents(db, 10).map((e) => e.act)).toEqual(['trust', 'layer', 'seed']);
    expect(kitEvents(db, 2).map((e) => e.at)).toEqual([3, 2]);
    db.close();
  });
});

describe('the one writer of the kit tables', () => {
  const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  // `kit_service_sign_ins` (migration 153, Kit W5) has its own one writer, `kit/oauthStore.ts`, held by the census below.
  const WRITE = /(INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+kit_(?!service_sign_ins\b)/i;
  const SIGN_IN_WRITE = /(INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM|REPLACE\s+INTO)\s+kit_service_sign_ins\b/i;
  const tsFiles = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? tsFiles(p) : p.endsWith('.ts') ? [p] : [];
  });
  /** Every file naming a write to a kit table, by path under `server/src`. */
  const holders = (read: (f: string) => string, re: RegExp = WRITE): string[] =>
    tsFiles(srcRoot).filter((f) => re.test(read(f))).map((f) => path.relative(srcRoot, f).split(path.sep).join('/')).sort();

  it('holds every INSERT INTO, UPDATE and DELETE FROM of a kit_ table in kit/kitStore.ts', () => {
    expect(holders((f) => readFileSync(f, 'utf8'))).toEqual(['kit/kitStore.ts']);
  });

  it('is proven live: a planted write in another file is found', () => {
    const planted = (f: string): string => (f.endsWith('kit/decideKit.ts') ? 'db.exec("delete from kit_packages")' : readFileSync(f, 'utf8'));
    expect(holders(planted)).toEqual(['kit/decideKit.ts', 'kit/kitStore.ts']);
  });

  it('holds every write of kit_service_sign_ins in kit/oauthStore.ts (Kit W5), and that table only escapes the census above', () => {
    expect(holders((f) => readFileSync(f, 'utf8'), SIGN_IN_WRITE)).toEqual(['kit/oauthStore.ts']);
    // CONTROL: the exclusion is that one table's name, not a prefix of it: a write to another `kit_service_…` table is still kitStore's census's.
    expect(WRITE.test('INSERT INTO kit_service_sign_ins (service) VALUES (?)')).toBe(false);
    expect(WRITE.test('INSERT INTO kit_service_sign_ins_old (service) VALUES (?)')).toBe(true);
  });

  it('is proven live for kit_service_sign_ins: a planted write in another file is found', () => {
    const planted = (f: string): string =>
      (f.endsWith('kit/decideKit.ts') ? 'db.exec("delete from kit_service_sign_ins")' : readFileSync(f, 'utf8'));
    expect(holders(planted, SIGN_IN_WRITE)).toEqual(['kit/decideKit.ts', 'kit/oauthStore.ts']);
  });
});
