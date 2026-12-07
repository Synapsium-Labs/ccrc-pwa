import { describe, expect, it } from 'vitest';
import { FLEET_ROLES, type FleetRole } from '../../shared/fleetRoles.js';
import { GATEWAY_SERVICES } from '../../shared/gateway.js';
import type { KitEntry, KitLayer, KitPackage, KitSource } from '../../shared/kit.js';
import { decideKit, kitDigestOf, layerRefusalOf, layerSeedRefusalOf, layerWidens, mayCarryHook, seededOf, userSourceLoads, type KitInputs, type KitStoreView } from '../src/kit/decideKit.js';

const pkg = (name: string, version: string, over: Partial<KitPackage> = {}): KitPackage => ({
  name, version, source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] }, ...over,
});
const source = (name: string, trusted: boolean): KitSource => ({ name, kind: 'github', location: `org/${name}`, trusted });
const store = (packages: KitPackage[], sources: KitSource[] = [source('market-a', true)]): KitStoreView => ({
  packages: new Map(packages.map((p) => [p.name, p])), sources: new Map(sources.map((s) => [s.name, s])),
});
const layer = (scope: 'role' | 'project', key: string, packages: string[]): KitLayer => ({ scope, key, packages });
const inputs = (over: Partial<KitInputs> & { role?: FleetRole } = {}): KitInputs => {
  const role = over.role ?? 'worker';
  return { role, profile: FLEET_ROLES[role].launchProfile, roleLayer: null, projectLayer: null, flowPackages: [],
    store: store([]), ...over };
};
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };

describe('decideKit', () => {
  it('empty layers give a kit of the built-in ccrc package alone', () => {
    const d = decideKit(inputs());
    expect(d.kind).toBe('kit');
    if (d.kind === 'kit') {
      expect(d.kit.entries).toEqual([CCRC]);
      expect(d.kit.digest).toBe(kitDigestOf([CCRC]));
    }
  });

  it('unions role, project and flow names, deduplicated and sorted, with the store version on each entry', () => {
    const d = decideKit(inputs({
      roleLayer: layer('role', 'worker', ['pkg-b@market-a', 'pkg-a@market-a']),
      projectLayer: layer('project', 'project-a', ['pkg-b@market-a', 'pkg-c@market-a']),
      flowPackages: ['pkg-d@market-a', 'pkg-a@market-a'],   // pkg-d is in the flow alone: dropping the flow union loses it
      store: store([pkg('pkg-a@market-a', '1.0.0'), pkg('pkg-b@market-a', '2.0.0'), pkg('pkg-c@market-a', '3.0.0'), pkg('pkg-d@market-a', '4.0.0')]),
    }));
    expect(d).toEqual({ kind: 'kit', kit: expect.objectContaining({ entries: [
      CCRC,
      { name: 'pkg-a@market-a', version: '1.0.0', builtin: false },
      { name: 'pkg-b@market-a', version: '2.0.0', builtin: false },
      { name: 'pkg-c@market-a', version: '3.0.0', builtin: false },
      { name: 'pkg-d@market-a', version: '4.0.0', builtin: false },
    ] }) });
  });

  it('a layer naming ccrc adds no second entry, and needs no store row', () => {
    const d = decideKit(inputs({ roleLayer: layer('role', 'worker', ['ccrc']) }));
    expect(d.kind === 'kit' && d.kit.entries).toEqual([CCRC]);
  });

  it('a name absent from the store is refused unknown-package, listing every one', () => {
    const d = decideKit(inputs({
      roleLayer: layer('role', 'worker', ['pkg-x@market-a', 'pkg-a@market-a']),
      projectLayer: layer('project', 'project-a', ['pkg-y@market-a']),
      store: store([pkg('pkg-a@market-a', '1.0.0')]),
    }));
    expect(d).toEqual({ kind: 'refused', refusal: 'unknown-package', packages: ['pkg-x@market-a', 'pkg-y@market-a'] });
  });

  it('a package whose source is untrusted is refused untrusted-source', () => {
    const d = decideKit(inputs({
      roleLayer: layer('role', 'worker', ['pkg-a@market-a']),
      store: store([pkg('pkg-a@market-a', '1.0.0')], [source('market-a', false)]),
    }));
    expect(d).toEqual({ kind: 'refused', refusal: 'untrusted-source', packages: ['pkg-a@market-a'] });
  });

  it('a package whose source is absent from the store is refused untrusted-source', () => {
    const d = decideKit(inputs({
      roleLayer: layer('role', 'worker', ['pkg-a@market-a']),
      store: store([pkg('pkg-a@market-a', '1.0.0')], []),
    }));
    expect(d).toEqual({ kind: 'refused', refusal: 'untrusted-source', packages: ['pkg-a@market-a'] });
  });

  it('unknown-package wins over untrusted-source', () => {
    const d = decideKit(inputs({
      roleLayer: layer('role', 'worker', ['pkg-a@market-a', 'pkg-x@market-a']),
      store: store([pkg('pkg-a@market-a', '1.0.0')], [source('market-a', false)]),
    }));
    expect(d).toMatchObject({ kind: 'refused', refusal: 'unknown-package' });
  });

  it('the Overlord refuses a package with a hook, while a worker takes the same package', () => {
    const hooked = pkg('pkg-h@market-a', '1.0.0', { parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['PreToolUse'] } });
    const base = { roleLayer: layer('role', 'x', ['pkg-h@market-a']), store: store([hooked]) };
    expect(decideKit(inputs({ role: 'overlord', ...base })))
      .toEqual({ kind: 'refused', refusal: 'overlord-hook', packages: ['pkg-h@market-a'] });
    expect(decideKit(inputs({ role: 'worker', ...base })).kind).toBe('kit');
  });

  it('the Overlord refuses a package whose parts were never measured (spec 10 fails closed), while a worker takes it', () => {
    const unmeasured = pkg('pkg-u@market-a', '1.0.0', { parts: 'unmeasured' });
    const base = { roleLayer: layer('role', 'x', ['pkg-u@market-a']), store: store([unmeasured]) };
    expect(decideKit(inputs({ role: 'overlord', ...base })))
      .toEqual({ kind: 'refused', refusal: 'overlord-hook', packages: ['pkg-u@market-a'] });
    expect(decideKit(inputs({ role: 'worker', ...base })).kind).toBe('kit');
  });

  it('the Overlord takes a package with no hook', () => {
    const d = decideKit(inputs({ role: 'overlord', roleLayer: layer('role', 'overlord', ['pkg-a@market-a']),
      store: store([pkg('pkg-a@market-a', '1.0.0', { parts: { skills: ['s'], agents: [], mcpServers: [], hookEvents: [] } })]) }));
    expect(d.kind).toBe('kit');
  });

  // Kit W4 Task 10 (open choice 4): the gateway service's package is built in, version `builtin`, with `builtin: false` (that flag is
  // ccrc's alone: the kit digest hashes it on both sides, and ccd's digest sets it for `ccrc=builtin` only).
  describe('a gateway service package (ccrc-linear)', () => {
    const SVC: KitEntry = { name: GATEWAY_SERVICES.linear.package, version: 'builtin', builtin: false };
    it('rides the kit as a built-in entry, from a role or a project layer, with no store row and nothing to trust', () => {
      const fromRole = decideKit(inputs({ roleLayer: layer('role', 'worker', [SVC.name]) }));
      expect(fromRole.kind === 'kit' && fromRole.kit.entries).toEqual([CCRC, SVC]);
      const both = decideKit(inputs({ roleLayer: layer('role', 'worker', [SVC.name]), projectLayer: layer('project', 'project-a', [SVC.name, 'pkg-a@market-a']),
        store: store([pkg('pkg-a@market-a', '1.0.0')]) }));
      expect(both.kind === 'kit' && both.kit.entries).toEqual([CCRC, SVC, { name: 'pkg-a@market-a', version: '1.0.0', builtin: false }]);
      expect(both.kind === 'kit' && both.kit.digest).toBe(kitDigestOf([CCRC, SVC, { name: 'pkg-a@market-a', version: '1.0.0', builtin: false }]));
    });
    it('the digest sees it: a kit with it differs from one without', () => {
      const a = decideKit(inputs({ roleLayer: layer('role', 'worker', [SVC.name]) }));
      const b = decideKit(inputs());
      expect(a.kind === 'kit' && b.kind === 'kit' && a.kit.digest !== b.kit.digest).toBe(true);
    });
    it('the Overlord takes it (it carries no hook), and a store row of its name is never read', () => {
      const hooked = pkg(SVC.name, '9.9.9', { parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['Stop'] } });
      const d = decideKit(inputs({ role: 'overlord', roleLayer: layer('role', 'overlord', [SVC.name]), store: store([hooked], []) }));
      expect(d.kind === 'kit' && d.kit.entries).toEqual([CCRC, SVC]);
    });
  });

  it('the project layer is opaque: its key does not change the result', () => {
    const a = decideKit(inputs({ projectLayer: layer('project', 'project-a', []) }));
    const b = decideKit(inputs({ projectLayer: layer('project', 'project-b', []) }));
    expect(a).toEqual(b);
  });
});

describe('kitDigestOf', () => {
  const a: KitEntry = { name: 'pkg-a@market-a', version: '1.0.0', builtin: false };
  const b: KitEntry = { name: 'pkg-b@market-a', version: '2.0.0', builtin: false };
  it('is a sha256 hex, independent of the order of the entries', () => {
    expect(kitDigestOf([a, b, CCRC])).toMatch(/^[0-9a-f]{64}$/);
    expect(kitDigestOf([a, b, CCRC])).toBe(kitDigestOf([CCRC, b, a]));
  });
  it('changes when a version changes', () => {
    expect(kitDigestOf([a, b])).not.toBe(kitDigestOf([{ ...a, version: '1.0.1' }, b]));
  });
  it('does not reorder the caller array', () => {
    const arr = [b, a];
    kitDigestOf(arr);
    expect(arr).toEqual([b, a]);
  });
});

describe('userSourceLoads', () => {
  it('is false for the Overlord and the researcher (their surfaces name no user source) and true for every other role', () => {
    const closed: readonly FleetRole[] = ['overlord', 'researcher'];
    for (const role of closed) expect(userSourceLoads(FLEET_ROLES[role].launchProfile), role).toBe(false);
    for (const role of Object.keys(FLEET_ROLES) as FleetRole[]) {
      if (!closed.includes(role)) expect(userSourceLoads(FLEET_ROLES[role].launchProfile), role).toBe(true);
    }
  });
  it('is true for a surface whose sources name user', () => {
    const p = { ...FLEET_ROLES.overlord.launchProfile,
      surface: { ...FLEET_ROLES.overlord.launchProfile.surface!, settingSources: ['user', 'project'] as never } };
    expect(userSourceLoads(p)).toBe(true);
  });
});

describe('layerWidens (Kit W1 A8: a layer write that adds a package takes the step-up)', () => {
  it('is true when the new list names a package the stored row does not, and false when it only narrows or keeps', () => {
    const before = layer('role', 'worker', ['pkg-a@market-a', 'pkg-b@market-a']);
    expect(layerWidens(before, layer('role', 'worker', ['pkg-a@market-a', 'pkg-b@market-a', 'pkg-c@market-a']))).toBe(true);
    expect(layerWidens(before, layer('role', 'worker', ['pkg-c@market-a']))).toBe(true);   // swaps one for another: still names a new one
    expect(layerWidens(before, layer('role', 'worker', ['pkg-a@market-a']))).toBe(false);
    expect(layerWidens(before, layer('role', 'worker', ['pkg-b@market-a', 'pkg-a@market-a']))).toBe(false);
    expect(layerWidens(before, layer('role', 'worker', []))).toBe(false);
  });
  it('treats no stored row as an empty list: every named package is new, and an empty list widens nothing', () => {
    expect(layerWidens(null, layer('project', 'project-a', ['pkg-a@market-a']))).toBe(true);
    expect(layerWidens(null, layer('project', 'project-a', []))).toBe(false);
  });
});

describe('seededOf (Kit W1 A8: the one reading of "the store has been seeded")', () => {
  it('is true once a seed was recorded or any package stands, false for an untouched store', () => {
    expect(seededOf({ packages: new Map(), seededAt: null })).toBe(false);
    expect(seededOf({ packages: new Map(), seededAt: 5 })).toBe(true);   // a seed of homes with no plugin leaves no package row
    expect(seededOf({ packages: new Map([['pkg-a@market-a', pkg('pkg-a@market-a', '1.0.0')]]), seededAt: null })).toBe(true);
  });
});

describe('layerSeedRefusalOf (a role layer waits for the seed; a project layer does not)', () => {
  const unseeded = { packages: new Map<string, KitPackage>(), seededAt: null };
  const recorded = { packages: new Map<string, KitPackage>(), seededAt: 5 };
  const withPackage = { packages: new Map([['pkg-a@market-a', pkg('pkg-a@market-a', '1.0.0')]]), seededAt: null };
  it('refuses a role layer only while unseeded', () => {
    expect(layerSeedRefusalOf(layer('role', 'worker', []), unseeded)).toBe('seed-first');
    expect(layerSeedRefusalOf(layer('project', 'project-a', []), unseeded)).toBeNull();
    expect(layerSeedRefusalOf(layer('role', 'worker', []), recorded)).toBeNull();
    expect(layerSeedRefusalOf(layer('role', 'worker', []), withPackage)).toBeNull();
  });
});

describe('layerRefusalOf (Kit W1 A8: what a layer write may name, decided before any write)', () => {
  const hooked = pkg('pkg-h@market-a', '1.0.0', { parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['Stop'] } });
  const st = store([pkg('pkg-a@market-a', '1.0.0'), hooked]);
  it('is null for names the store holds', () => {
    expect(layerRefusalOf(layer('role', 'worker', ['pkg-a@market-a', 'pkg-h@market-a']), st)).toBeNull();
    expect(layerRefusalOf(layer('role', 'worker', []), st)).toBeNull();
  });
  it('refuses a package whose parts were never measured in the Overlord role layer alone, as it refuses a hook', () => {
    const unmeasured = pkg('pkg-u@market-a', '1.0.0', { parts: 'unmeasured' });
    const sv = store([pkg('pkg-a@market-a', '1.0.0'), unmeasured]);
    expect(layerRefusalOf(layer('role', 'overlord', ['pkg-a@market-a', 'pkg-u@market-a']), sv))
      .toEqual({ word: 'overlord-hook', packages: ['pkg-u@market-a'] });
    expect(layerRefusalOf(layer('role', 'worker', ['pkg-u@market-a']), sv)).toBeNull();
  });
  it('mayCarryHook: unmeasured parts or any hook event; empty measured parts do not', () => {
    expect(mayCarryHook(pkg('p', '1', { parts: 'unmeasured' }))).toBe(true);
    expect(mayCarryHook(pkg('p', '1', { parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['Stop'] } }))).toBe(true);
    expect(mayCarryHook(pkg('p', '1'))).toBe(false);
  });
  it('names the packages the store does not hold, the built-in ccrc among them (it is built in, never a layer entry)', () => {
    expect(layerRefusalOf(layer('project', 'project-a', ['pkg-z@market-a', 'ccrc', 'pkg-a@market-a']), st))
      .toEqual({ word: 'unknown-package', packages: ['ccrc', 'pkg-z@market-a'] });
  });
  it('accepts a gateway service package, held by no store, in any layer, the Overlord role layer included', () => {
    expect(layerRefusalOf(layer('role', 'worker', ['ccrc-linear']), st)).toBeNull();
    expect(layerRefusalOf(layer('project', 'project-a', ['ccrc-linear']), st)).toBeNull();
    expect(layerRefusalOf(layer('role', 'overlord', ['ccrc-linear']), st)).toBeNull();
    expect(layerRefusalOf(layer('role', 'worker', ['ccrc-linear', 'pkg-z@market-a']), st)).toEqual({ word: 'unknown-package', packages: ['pkg-z@market-a'] });
  });
  it('refuses a package with a hook in the Overlord role layer alone (spec §10)', () => {
    expect(layerRefusalOf(layer('role', 'overlord', ['pkg-a@market-a', 'pkg-h@market-a']), st))
      .toEqual({ word: 'overlord-hook', packages: ['pkg-h@market-a'] });
    expect(layerRefusalOf(layer('role', 'overlord', ['pkg-a@market-a']), st)).toBeNull();
    expect(layerRefusalOf(layer('role', 'worker', ['pkg-h@market-a']), st)).toBeNull();
    expect(layerRefusalOf(layer('project', 'overlord', ['pkg-h@market-a']), st)).toBeNull();
  });
});
