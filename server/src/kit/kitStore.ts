// L3 adapter, context C12 (Kit): the kit store in coord.db (migration in schema.ts; Kit W1, Task A5). Functions over the `DatabaseSync`
// that `CoordStore.db` carries, synchronous, one `tx()` per write, as `continuity/quizStore.ts` is. THE ONE WRITER of every
// kit table but `kit_service_sign_ins`, whose one writer is `oauthStore.ts`, and `kit-store.test.ts` scans `server/src` for any other statement that writes one:
// - `kit_packages`: `applySeed` alone (the seed's packages, origin 'seed');
// - `kit_sources`: `applySeed` (the seed's marketplaces, origin 'seed') and `setSourceTrust` (the operator's trust, origin 'operator');
// - `kit_layers`: `applySeed` (the seed's role layers) and `setLayer` (the operator's row; an empty list is stored, never deleted);
// - `kit_events`: the three writers above, each appending its own row in the transaction that wrote the fact it records.
// Reads: `kitStoreView` (the whole store, for the decider and the doors) and `kitEvents` (the newest events).
// Rules it keeps:
// - A STORED ROW THAT NO LONGER PARSES IS ITS OWN ANSWER. `kitStoreView` answers `unreadable`, naming the table and the row,
//   for bad JSON, an unknown kind, a trusted value outside 0 and 1, a layer scope outside the two words, and a `packages`
//   value that is not an array of strings; a query that throws (a table missing on a file too old to have it) is `unreadable`
//   too. It never answers a store without the row, and it never throws: the decider turns `unreadable` into `store-unreadable`.
// - A PACKAGE'S `parts` IS EITHER THE FOUR NAME LISTS OR THE JSON TEXT `"unmeasured"` (a selected-version sighting was unreadable);
//   unreadable parts never become empty lists, since the Overlord's no-hook rule fails closed on them (`mayCarryHook`).
// - THE MAPS ARE KEYED BY THE ROW'S OWN `name`, so a key always equals the value's `name`.
// - THE SEED RUNS ONCE: `applySeed` refuses `already-seeded`, writing nothing, when any `kit_packages` row exists or a 'seed' event
//   was recorded (the two readings `seededOf` counts, so a seed of homes with no plugin is not seeded twice). It then refuses
//   `role-layers-exist`, writing nothing, when an operator stored any role layer before it ran (a project layer does not block
//   it). It never overwrites a source an operator wrote before it ran (`ON CONFLICT DO NOTHING`).
// - `setLayer` never overwrites a row it cannot read: the event's `before` would be a lie, and a null `before` means "no row".
// - Census rows hold names, versions and sanitized source locations, not credentials, and no local path (ccd keeps a location only as an https/http/ssh/git/git+https/git+ssh URL, an scp source written with a user, or an owner/repo from a bare string source or a repo field; a path field's value and every other form is blank).
import type { DatabaseSync } from 'node:sqlite';
import { tx } from '../coord/tx.js';
import type { KitStoreView } from './decideKit.js';
import type { SeedPlan } from './seedOf.js';
import {
  KIT_LAYER_SCOPES, KIT_PACKAGE_KINDS, KIT_SOURCE_KINDS,
  type KitLayer, type KitLayerScope, type KitPackage, type KitPackageKind, type KitPackageParts, type KitSource, type KitSourceKind,
} from '../../../shared/kit.js';

/** A read that tells a failed read apart from an answer: `unreadable` names the table and row (or the query) that failed. */
export type KitRead<T> = { kind: 'read'; value: T } | { kind: 'unreadable'; detail: string };

/** One recorded event, as `kitEvents` reads it; `detail` is the parsed JSON of the row. */
export interface KitEventRow { at: number; actor: string; act: string; detail: unknown }

// ─── Parsing a stored row ─────────────────────────────────────────────────────────────────────────────────────────────

class RowUnreadable extends Error {}
const bad = (table: string, row: string, why: string): never => { throw new RowUnreadable(`${table} row '${row}': ${why}`); };

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function jsonOf(table: string, row: string, field: string, raw: unknown): unknown {
  if (typeof raw !== 'string') return bad(table, row, `${field} is not text`);
  try { return JSON.parse(raw) as unknown; } catch { return bad(table, row, `${field} is not JSON`); }
}

function partsOf(table: string, row: string, raw: unknown): KitPackageParts | 'unmeasured' {
  const v = jsonOf(table, row, 'parts', raw);
  if (v === 'unmeasured') return 'unmeasured';
  const o = (typeof v === 'object' && v !== null && !Array.isArray(v) ? v : bad(table, row, 'parts is not an object')) as Record<string, unknown>;
  const field = (k: keyof KitPackageParts): string[] => {
    const x = o[k];
    return isStrings(x) ? x : bad(table, row, `parts.${k} is not an array of strings`);
  };
  return { skills: field('skills'), agents: field('agents'), mcpServers: field('mcpServers'), hookEvents: field('hookEvents') };
}

function namesOf(table: string, row: string, raw: unknown): string[] {
  const v = jsonOf(table, row, 'packages', raw);
  return isStrings(v) ? v : bad(table, row, 'packages is not an array of strings');
}

const text = (table: string, row: string, field: string, v: unknown): string =>
  (typeof v === 'string' ? v : bad(table, row, `${field} is not text`));

function packageOf(r: Record<string, unknown>): KitPackage {
  const name = text('kit_packages', String(r['name']), 'name', r['name']);
  const kind = r['kind'];
  if (!(KIT_PACKAGE_KINDS as readonly unknown[]).includes(kind)) bad('kit_packages', name, `kind '${String(kind)}' is unknown`);
  return {
    name, version: text('kit_packages', name, 'version', r['version']), source: text('kit_packages', name, 'source', r['source']),
    kind: kind as KitPackageKind, parts: partsOf('kit_packages', name, r['parts']),
  };
}

function sourceOf(r: Record<string, unknown>): KitSource {
  const name = text('kit_sources', String(r['name']), 'name', r['name']);
  const kind = r['kind'];
  if (!(KIT_SOURCE_KINDS as readonly unknown[]).includes(kind)) bad('kit_sources', name, `kind '${String(kind)}' is unknown`);
  const trusted = r['trusted'];
  if (trusted !== 0 && trusted !== 1) bad('kit_sources', name, `trusted ${String(trusted)} is not 0 or 1`);
  return { name, kind: kind as KitSourceKind, location: text('kit_sources', name, 'location', r['location']), trusted: trusted === 1 };
}

function layerOf(r: Record<string, unknown>): KitLayer {
  const key = text('kit_layers', String(r['key']), 'key', r['key']);
  const scope = r['scope'];
  const row = `${String(scope)}/${key}`;
  if (!(KIT_LAYER_SCOPES as readonly unknown[]).includes(scope)) bad('kit_layers', row, `scope '${String(scope)}' is unknown`);
  return { scope: scope as KitLayerScope, key, packages: namesOf('kit_layers', row, r['packages']) };
}

// ─── Reads ────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function kitStoreView(db: DatabaseSync): KitRead<KitStoreView & { layers: readonly KitLayer[]; seededAt: number | null }> {
  try {
    const packages = new Map<string, KitPackage>();
    for (const r of db.prepare('SELECT name, version, source, kind, parts FROM kit_packages ORDER BY name').all()) {
      const p = packageOf(r);
      packages.set(p.name, p);
    }
    const sources = new Map<string, KitSource>();
    for (const r of db.prepare('SELECT name, kind, location, trusted FROM kit_sources ORDER BY name').all()) {
      const s = sourceOf(r);
      sources.set(s.name, s);
    }
    const layers = db.prepare('SELECT scope, key, packages FROM kit_layers ORDER BY scope, key').all().map((r) => layerOf(r));
    const seed = db.prepare("SELECT max(at) AS at FROM kit_events WHERE act = 'seed'").get() as { at: number | null } | undefined;
    return { kind: 'read', value: { packages, sources, layers, seededAt: seed?.at ?? null } };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { kind: 'unreadable', detail: err instanceof RowUnreadable ? message : `kit store query failed: ${message}` };
  }
}

export function kitEvents(db: DatabaseSync, limit: number): readonly KitEventRow[] {
  const n = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  return db.prepare('SELECT at, actor, act, detail FROM kit_events ORDER BY id DESC LIMIT ?').all(n).map((r) => {
    const raw = String(r['detail']);
    let detail: unknown = raw;
    try { detail = JSON.parse(raw) as unknown; } catch { /* kept as the stored text: the writers only ever write JSON */ }
    return { at: Number(r['at']), actor: String(r['actor']), act: String(r['act']), detail };
  });
}

// ─── Writes ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const sortedUnique = (names: readonly string[]): string[] => [...new Set(names)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

function appendEvent(db: DatabaseSync, at: number, actor: string, act: 'seed' | 'layer' | 'trust', detail: unknown): void {
  db.prepare('INSERT INTO kit_events (at, actor, act, detail) VALUES (?, ?, ?, ?)').run(at, actor, act, JSON.stringify(detail));
}

/** THE ONE WRITER of `kit_packages` and the seed's `kit_sources` / `kit_layers` rows; refuses 'already-seeded' when any
 *  `kit_packages` row exists or a 'seed' event was recorded (the same two readings as `seededOf`), and then writes nothing. Then,
 *  after that, it refuses 'role-layers-exist' when any role layer is stored (the operator's, since the seed has not run), and
 *  writes nothing. Packages, sources, role layers and the 'seed' event are ONE transaction.
 *  A source an operator wrote before the seed stands (`ON CONFLICT DO NOTHING`); a project layer never blocks the seed. */
export function applySeed(db: DatabaseSync, plan: SeedPlan, actor: string, at: number): 'seeded' | 'already-seeded' | 'role-layers-exist' {
  return tx(db, () => {
    const held = db.prepare(
      "SELECT 1 AS held WHERE EXISTS (SELECT 1 FROM kit_packages) OR EXISTS (SELECT 1 FROM kit_events WHERE act = 'seed')",
    ).get();
    if (held !== undefined) return 'already-seeded';
    // Checked after already-seeded, in this transaction: a role layer the operator stored first would keep the seed's own out
    // (ON CONFLICT DO NOTHING) while the preview's digest covered it, so the seed refuses and writes nothing.
    if (db.prepare("SELECT 1 AS held FROM kit_layers WHERE scope = 'role' LIMIT 1").get() !== undefined) return 'role-layers-exist';
    const putPackage = db.prepare('INSERT INTO kit_packages (name, version, source, kind, parts, origin, addedAt) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const p of plan.packages) putPackage.run(p.name, p.version, p.source, p.kind, JSON.stringify(p.parts), 'seed', at);
    const putSource = db.prepare(
      'INSERT INTO kit_sources (name, kind, location, trusted, origin, changedAt, changedBy) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(name) DO NOTHING',
    );
    for (const s of plan.sources) putSource.run(s.name, s.kind, s.location, s.trusted ? 1 : 0, 'seed', at, actor);
    const putLayer = db.prepare(
      'INSERT INTO kit_layers (scope, key, packages, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?) ON CONFLICT(scope, key) DO NOTHING',
    );
    for (const l of plan.roleLayers) putLayer.run(l.scope, l.key, JSON.stringify(sortedUnique(l.packages)), at, actor);
    appendEvent(db, at, actor, 'seed', { homesRead: plan.homesRead, homesUnread: plan.homesUnread, packages: plan.packages.length });
    return 'seeded';
  });
}

/** THE ONE WRITER of an operator's `kit_layers` row (an empty list is stored, not deleted). Returns the row before, or null
 *  when there was none. The names are stored sorted and unique, as `KitLayer` says. A stored row that does not parse throws,
 *  naming it: the event's `before` would otherwise be null, and null means "no row". */
export function setLayer(db: DatabaseSync, layer: KitLayer, actor: string, at: number): { before: KitLayer | null } {
  return tx(db, () => {
    const raw = db.prepare('SELECT scope, key, packages FROM kit_layers WHERE scope = ? AND key = ?').get(layer.scope, layer.key);
    const before = raw === undefined ? null : layerOf(raw);
    const after = sortedUnique(layer.packages);
    db.prepare(
      'INSERT INTO kit_layers (scope, key, packages, updatedAt, updatedBy) VALUES (?, ?, ?, ?, ?) '
      + 'ON CONFLICT(scope, key) DO UPDATE SET packages = excluded.packages, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy',
    ).run(layer.scope, layer.key, JSON.stringify(after), at, actor);
    appendEvent(db, at, actor, 'layer', { scope: layer.scope, key: layer.key, before: before === null ? null : before.packages, after });
    return { before };
  });
}

/** THE ONE WRITER of an operator's trust change; 'absent' (and nothing written) for an unknown source. */
export function setSourceTrust(db: DatabaseSync, name: string, trusted: boolean, actor: string, at: number): 'set' | 'absent' {
  return tx(db, () => {
    const raw = db.prepare('SELECT name, kind, location, trusted FROM kit_sources WHERE name = ?').get(name);
    if (raw === undefined) return 'absent';
    const before = sourceOf(raw);
    db.prepare("UPDATE kit_sources SET trusted = ?, origin = 'operator', changedAt = ?, changedBy = ? WHERE name = ?")
      .run(trusted ? 1 : 0, at, actor, name);
    appendEvent(db, at, actor, 'trust', { name, before: before.trusted, after: trusted });
    return 'set';
  });
}
