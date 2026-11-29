// L1 policy, context C12 (Kit): `seedOf`, the store's starting point from a census of the account homes (Kit W1, Task A3).
// Pure: the census arrives as an argument. It reads what each home installs and enables today and answers the packages,
// the trusted sources and one layer per role, for the operator to trim later (K15: "listed as trusted at the seed, for
// the operator to review"). A package whose source no read home lists (or whose key has no `@`) is stored with an untrusted
// placeholder source and named by no seeded layer: it is listed in `leftOut` for the operator to trust and add. The Overlord's layer is empty: its profile drops the `user` source, and it takes no package
// with a hook (spec §10). An unreadable home is counted and named, never folded into the denominator (spec §4).
import { createHash } from 'node:crypto';
import { FLEET_ROLE_NAMES } from '../../../shared/fleetRoles.js';
import type { CensusHome, CensusLine, CensusPart, KitLayer, KitPackage, KitPackageParts, KitSource } from '../../../shared/kit.js';

export interface SeedPlan {
  homesRead: number;
  /** The accounts whose home the seed could not measure (unreadable, or a plugin part that did not read), sorted. */
  homesUnread: readonly string[];
  packages: readonly KitPackage[];
  sources: readonly KitSource[];
  roleLayers: readonly KitLayer[];
  /** The package names the role layers carry: enabled and installed in strictly more than half of the read homes, and whose
   *  source is trusted by the seed (a package of an untrusted source is in `leftOut` instead). */
  majority: readonly string[];
  /** The packages the majority rule would have put in a layer but whose source is untrusted (no read home lists its marketplace,
   *  or its key has no `@`), sorted by name. They stay in `packages`; no seeded layer names them, since `decideKit` would
   *  refuse every kit that did (`untrusted-source`). */
  leftOut: readonly { name: string; reason: 'untrusted-source' }[];
}
export type SeedRefusal = 'no-homes-read';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const INTEGER_PART = /^\d+$/;
const sortedUnique = (values: readonly string[]): string[] => [...new Set(values)].sort(compare);

/** Numeric releases sort above nonnumeric strings; equal numeric values use the full string as a tie-break. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.');
  const pb = b.split('.');
  const na = pa.every((p) => INTEGER_PART.test(p));
  const nb = pb.every((p) => INTEGER_PART.test(p));
  if (na !== nb) return na ? 1 : -1;
  if (!na) return compare(a, b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    // Compare normalized digit strings, not Number: a part may be arbitrarily large.
    const aa = (pa[i] ?? '0').replace(/^0+/, '') || '0';
    const bb = (pb[i] ?? '0').replace(/^0+/, '') || '0';
    if (aa.length !== bb.length) return aa.length < bb.length ? -1 : 1;
    const c = compare(aa, bb);
    if (c !== 0) return c;
  }
  return compare(a, b);
}

/** Preview identity: counts plus a digest of the seed's proposed store rows, not census or display metadata. */
export interface SeedExpectation { homesRead: number; homesUnread: number; digest: string }

export function seedExpectationOf(plan: SeedPlan): SeedExpectation {
  // Row-specific tuples fix field order independently of object insertion order. Like kitDigestOf in decideKit,
  // hash sorted JSON; this projection is different because it covers the seed's three row types and package parts.
  const rows = {
    packages: plan.packages.map((p) => [p.name, p.version, p.source, p.kind, p.parts === 'unmeasured' ? p.parts :
      [p.parts.skills, p.parts.agents, p.parts.mcpServers, p.parts.hookEvents]]).sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))),
    sources: plan.sources.map((s) => [s.name, s.kind, s.location, s.trusted]).sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))),
    roleLayers: plan.roleLayers.map((l) => [l.scope, l.key, sortedUnique(l.packages)]).sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))),
  };
  return { homesRead: plan.homesRead, homesUnread: plan.homesUnread.length,
    digest: createHash('sha256').update(JSON.stringify(rows)).digest('hex') };
}

export function seedExpectationMatches(expected: SeedExpectation, current: SeedExpectation): boolean {
  return expected.homesRead === current.homesRead && expected.homesUnread === current.homesUnread && expected.digest === current.digest;
}

/** The marketplace a plugin key names: the part after its last `@`. A key with no `@` names none (`''`) and is kept whole. */
const sourceOfKey = (key: string): string => {
  const at = key.lastIndexOf('@');
  return at < 0 ? '' : key.slice(at + 1);
};

/** The parts of a home the seed reads for plugins: what is enabled (both settings files) and what is installed. */
export const HOME_PLUGIN_PARTS: readonly CensusPart[] = ['settings', 'settingsLocal', 'installedPlugins'];

/** True iff the home read and every named part is `read` or `absent` (a file that is not there is measured: nothing set). */
export function homePartsMeasured(home: CensusHome, parts: readonly CensusPart[]): boolean {
  return home.state === 'read' && parts.every((p) => home.parts[p] === 'read' || home.parts[p] === 'absent');
}

interface Seen { version: string; parts: KitPackageParts | 'unreadable' }

/** All sightings at the selected version contribute; any unreadable sighting may conceal a hook. */
function unionParts(a: Seen['parts'], b: Seen['parts']): Seen['parts'] {
  if (a === 'unreadable' || b === 'unreadable') return 'unreadable';
  return {
    skills: sortedUnique([...a.skills, ...b.skills]), agents: sortedUnique([...a.agents, ...b.agents]),
    mcpServers: sortedUnique([...a.mcpServers, ...b.mcpServers]), hookEvents: sortedUnique([...a.hookEvents, ...b.hookEvents]),
  };
}

/** The homes the seed measures and the accounts whose home it could not, from one census: the ONE count of both, which the seed
 *  and the doors' census-changed check share (Kit W1 A8). Unmeasured is never empty: a home with a part that did not read is not
 *  a home that installs and enables nothing. */
export function seedHomesOf(census: CensusLine): { read: readonly CensusHome[]; homesUnread: readonly string[] } {
  const homes: readonly CensusHome[] = [...census.homes].sort((a, b) => compare(a.account, b.account));
  const seedParts: readonly CensusPart[] = [...HOME_PLUGIN_PARTS, 'marketplaces'];
  return {
    read: homes.filter((h) => homePartsMeasured(h, seedParts)),
    homesUnread: homes.filter((h) => !homePartsMeasured(h, seedParts)).map((h) => h.account).sort(compare),
  };
}

export function seedOf(census: CensusLine): SeedPlan | { kind: 'refused'; refusal: SeedRefusal } {
  const { read, homesUnread } = seedHomesOf(census);
  if (read.length === 0) return { kind: 'refused', refusal: 'no-homes-read' };

  // Pick the highest exact version, combining every sighting of that version and no lower version.
  const best = new Map<string, Seen>();
  const enabledIn = new Map<string, number>();
  for (const home of read) {
    const installed = new Set<string>();
    for (const p of home.installedPlugins) {
      installed.add(p.key);
      const cur = best.get(p.key);
      const c = cur === undefined ? 1 : compareVersions(p.version, cur.version);
      if (cur === undefined || c > 0) best.set(p.key, { version: p.version, parts: p.parts });
      else if (c === 0) best.set(p.key, { version: cur.version, parts: unionParts(cur.parts, p.parts) });
    }
    for (const key of installed) {
      if (home.enabledPlugins[key] === true) enabledIn.set(key, (enabledIn.get(key) ?? 0) + 1);
    }
  }

  const packages: KitPackage[] = [...best.entries()].map(([name, seen]) => ({
    name, version: seen.version, source: sourceOfKey(name), kind: 'claude-code-plugin' as const,
    // Any selected-version sighting unreadable: a hook may be concealed, so fail closed (spec §10).
    parts: seen.parts === 'unreadable' ? 'unmeasured' as const : seen.parts,
  })).sort((a, b) => compare(a.name, b.name));

  const sourceByName = new Map<string, KitSource>();
  for (const home of read) {
    for (const m of home.marketplaces) {
      if (!sourceByName.has(m.name)) sourceByName.set(m.name, { name: m.name, kind: m.kind, location: m.location, trusted: true });
    }
  }
  for (const p of packages) {
    if (!sourceByName.has(p.source)) sourceByName.set(p.source, { name: p.source, kind: 'other', location: '', trusted: false });
  }
  const sources = [...sourceByName.values()].sort((a, b) => compare(a.name, b.name));

  const wanted = [...enabledIn.entries()].filter(([, n]) => n * 2 > read.length).map(([name]) => name).sort(compare);
  const trustedSource = (name: string): boolean => sourceByName.get(sourceOfKey(name))?.trusted === true;
  const majority = wanted.filter(trustedSource);
  const leftOut = wanted.filter((name) => !trustedSource(name)).map((name) => ({ name, reason: 'untrusted-source' as const }));
  const roleLayers: KitLayer[] = FLEET_ROLE_NAMES.map((role) => ({
    scope: 'role' as const, key: role, packages: role === 'overlord' ? [] : majority,
  }));

  return { homesRead: read.length, homesUnread, packages, sources, roleLayers, majority, leftOut };
}
