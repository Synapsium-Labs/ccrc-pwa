// L1 policy, context C12 (Kit): `seedOf`, the store's starting point from a census of the account homes (Kit W1, Task A3).
// Pure: the census arrives as an argument. It reads what each home installs and enables today and answers the packages,
// the trusted sources and one layer per role, for the operator to trim later (K15: "listed as trusted at the seed, for
// the operator to review"). The Overlord's layer is empty: its profile drops the `user` source, and it takes no package
// with a hook (spec §10). An unreadable home is counted and named, never folded into the denominator (spec §4).
import { FLEET_ROLE_NAMES } from '../../../shared/fleetRoles.js';
import type { CensusHome, CensusLine, CensusPart, CensusPlugin, KitLayer, KitPackage, KitPackageParts, KitSource } from '../../../shared/kit.js';

export interface SeedPlan {
  homesRead: number;
  /** The accounts whose home the seed could not measure (unreadable, or a plugin part that did not read), sorted. */
  homesUnread: readonly string[];
  packages: readonly KitPackage[];
  sources: readonly KitSource[];
  roleLayers: readonly KitLayer[];
  /** The package names the role layers carry: enabled and installed in strictly more than half of the read homes. */
  majority: readonly string[];
}
export type SeedRefusal = 'no-homes-read';

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const INTEGER_PART = /^\d+$/;

/** Dot-separated integer parts compare numerically; a version with any other part falls back to string order. */
// Not semver-aware: a pre-release such as 1.0.0-beta sorts above 1.0.0. Rolling a version properly is later work.
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.');
  const pb = b.split('.');
  if (!pa.every((p) => INTEGER_PART.test(p)) || !pb.every((p) => INTEGER_PART.test(p))) return compare(a, b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = Number(pa[i] ?? '0') - Number(pb[i] ?? '0');
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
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

  // The best sighting of each plugin key: the highest version, its parts from a home that holds that version (a home
  // whose parts are unreadable yields to one whose parts read).
  const best = new Map<string, Seen>();
  const enabledIn = new Map<string, number>();
  for (const home of read) {
    const installed = new Map<string, CensusPlugin>();
    for (const p of home.installedPlugins) installed.set(p.key, p);
    for (const [key, p] of installed) {
      const cur = best.get(key);
      const c = cur === undefined ? 1 : compareVersions(p.version, cur.version);
      if (cur === undefined || c > 0 || (c === 0 && cur.parts === 'unreadable' && p.parts !== 'unreadable')) {
        best.set(key, { version: p.version, parts: p.parts });
      }
      if (home.enabledPlugins[key] === true) enabledIn.set(key, (enabledIn.get(key) ?? 0) + 1);
    }
  }

  const packages: KitPackage[] = [...best.entries()].map(([name, seen]) => ({
    name, version: seen.version, source: sourceOfKey(name), kind: 'claude-code-plugin' as const,
    // Every sighting unreadable: the package's hooks were never measured, so it is `unmeasured`, never empty parts (spec §10).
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

  const majority = [...enabledIn.entries()].filter(([, n]) => n * 2 > read.length).map(([name]) => name).sort(compare);
  const roleLayers: KitLayer[] = FLEET_ROLE_NAMES.map((role) => ({
    scope: 'role' as const, key: role, packages: role === 'overlord' ? [] : majority,
  }));

  return { homesRead: read.length, homesUnread, packages, sources, roleLayers, majority };
}
