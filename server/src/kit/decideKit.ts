// L1 policy, context C12 (Kit): `decideKit`, the kit one session launches with, from its role and project layers, the
// store's packages and sources, and the role's launch profile (Kit W1, Task A2). Pure: every input arrives as an argument.
// Layers only add (K2); every kit holds the built-in `ccrc` package (K12); the Overlord takes no package with a hook (§10).
import { createHash } from 'node:crypto';
import type { FleetRole, LaunchProfile } from '../../../shared/fleetRoles.js';
import {
  KIT_CCRC_PACKAGE, type Kit, type KitDecision, type KitEntry, type KitLayer, type KitPackage, type KitRefusal, type KitSource,
} from '../../../shared/kit.js';

/** What the store holds, read whole: the decider never reads a file. */
export interface KitStoreView {
  packages: ReadonlyMap<string, KitPackage>;
  sources: ReadonlyMap<string, KitSource>;
}

export interface KitInputs {
  role: FleetRole;
  profile: LaunchProfile;
  roleLayer: KitLayer | null;
  /** The project layer's key is opaque here: the caller chose which project's layer to pass. */
  projectLayer: KitLayer | null;
  /** Always `[]` in this wave (Kit's wave 7 fills it); an input now so the signature does not change. */
  flowPackages: readonly string[];
  store: KitStoreView;
}

const byName = (a: { name: string }, b: { name: string }): number => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const refused = (refusal: KitRefusal, packages: readonly string[]): KitDecision =>
  ({ kind: 'refused', refusal, packages: [...packages].sort(compare) });

/** sha256 hex of the entries' JSON, sorted by name (names are unique after the union), so the digest ignores their order. */
export function kitDigestOf(entries: readonly KitEntry[]): string {
  return createHash('sha256').update(JSON.stringify([...entries].sort(byName))).digest('hex');
}

/** True when the profile's launch reads the home's `user` settings source: no surface, or a surface whose settingSources names it. */
export function userSourceLoads(profile: LaunchProfile): boolean {
  return profile.surface === null || (profile.surface.settingSources as readonly string[]).includes('user');
}

export function decideKit(i: KitInputs): KitDecision {
  const names = new Set<string>([...(i.roleLayer?.packages ?? []), ...(i.projectLayer?.packages ?? []), ...i.flowPackages]);
  names.delete(KIT_CCRC_PACKAGE);

  const known = new Map<string, KitPackage>();
  const unknown: string[] = [];
  for (const name of names) {
    const p = i.store.packages.get(name);
    if (p === undefined) unknown.push(name); else known.set(name, p);
  }
  if (unknown.length > 0) return refused('unknown-package', unknown);

  const untrusted = [...known.values()].filter((p) => i.store.sources.get(p.source)?.trusted !== true).map((p) => p.name);
  if (untrusted.length > 0) return refused('untrusted-source', untrusted);

  if (i.role === 'overlord') {
    const hooked = [...known.values()].filter((p) => p.parts.hookEvents.length > 0).map((p) => p.name);
    if (hooked.length > 0) return refused('overlord-hook', hooked);
  }

  const entries: KitEntry[] = [
    { name: KIT_CCRC_PACKAGE, version: 'builtin', builtin: true },
    ...[...known.values()].map((p): KitEntry => ({ name: p.name, version: p.version, builtin: false })),
  ].sort(byName);
  const kit: Kit = { entries, digest: kitDigestOf(entries) };
  return { kind: 'kit', kit };
}
