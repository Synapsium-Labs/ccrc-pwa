// Kit W3 PR B (plan docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md, Task 3): the kit a hand run starts with,
// `kitHandRouteOf` (server/src/kit/handRoute.ts). It is a thin caller of the owners, `decideKit` and `encodeKitRoute`, never a
// second rule. The coordinator's condition on the plan was a test that holds its answer equal to `kitRouteFor`'s, with the row
// live and the arm advertised, for every role `kitRouteFor` mints. Since PR A (#3975) `kitRouteFor` mints every role that has a
// kit lane once the roles arm is advertised, plain among them, so the second block holds the shared composer, `kitComposedRouteOf`,
// equal to `kitRouteFor` for each of them, and the hand run's answer equal to `kitRouteFor`'s own plain answer (review 4587 A1's
// owed comparison, made at the conflict-sync on PR A's merge).
import { describe, expect, it } from 'vitest';
import { FLEET_ROLE_NAMES, type FleetRole } from '../../shared/fleetRoles.js';
import type { KitEntry, KitLayer, KitPackage, KitSource } from '../../shared/kit.js';
import { kitDigestOf, type KitStoreView } from '../src/kit/decideKit.js';
import { KIT_HAND_ROLE, kitComposedRouteOf, kitHandRouteOf } from '../src/kit/handRoute.js';
import { kitRouteFor, parseKitRoute, type KitRouteInputs } from '../src/kit/kitRoute.js';

const pkg = (name: string, version: string, hookEvents: string[] = []): KitPackage => ({ name, version, source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: [], agents: [], mcpServers: [], hookEvents } });
const store = (packages: KitPackage[], trusted = true): KitStoreView => ({
  packages: new Map(packages.map((p) => [p.name, p])),
  sources: new Map<string, KitSource>([['market-a', { name: 'market-a', kind: 'github', location: 'org/market-a', trusted }]]),
});
const layer = (scope: 'role' | 'project', key: string, packages: string[]): KitLayer => ({ scope, key, packages });
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const A: KitEntry = { name: 'pkg-a@market-a', version: '1.2.0', builtin: false };
const B: KitEntry = { name: 'pkg-b@market-a', version: '2.0.0', builtin: false };
const STORE = store([pkg(A.name, A.version), pkg(B.name, B.version), pkg('pkg-h@market-a', '1.0.0', ['Stop'])]);

describe('kitHandRouteOf', () => {
  it('answers the plain role\'s composed (live) kit: its role layer and the project\'s, with ccrc', () => {
    const d = kitHandRouteOf({ project: 'project-a', layers: [layer('role', 'plain', [A.name]), layer('project', 'project-a', [B.name]), layer('role', 'worker', ['pkg-h@market-a'])], store: STORE });
    expect(KIT_HAND_ROLE).toBe('plain');
    expect(d).toEqual({ kind: 'route', value: `v1:live:plain:${kitDigestOf([CCRC, A, B])}:ccrc=builtin,pkg-a@market-a=1.2.0,pkg-b@market-a=2.0.0` });
    expect(parseKitRoute((d as { value: string }).value)).toMatchObject({ mode: 'live', role: 'plain' });
  });

  it('another project\'s layer is not read; no layer at all is the ccrc package alone', () => {
    expect(kitHandRouteOf({ project: 'project-b', layers: [layer('project', 'project-a', [B.name])], store: STORE }))
      .toEqual({ kind: 'route', value: `v1:live:plain:${kitDigestOf([CCRC])}:ccrc=builtin` });
  });

  it('a refusal of the decider is answered whole (an unknown package, an untrusted source)', () => {
    expect(kitHandRouteOf({ project: 'project-a', layers: [layer('role', 'plain', ['pkg-z@market-a'])], store: STORE })).toEqual({ kind: 'refused', refusal: 'unknown-package' });
    expect(kitHandRouteOf({ project: 'project-a', layers: [layer('role', 'plain', [A.name])], store: store([pkg(A.name, A.version)], false) }))
      .toEqual({ kind: 'refused', refusal: 'untrusted-source' });
  });
});

describe('kitComposedRouteOf answers what kitRouteFor mints, for every role it mints, with the row live and the arm advertised', () => {
  const layers = [layer('role', 'reviewer', [A.name]), layer('role', 'plain', [B.name]), layer('role', 'worker', [A.name, B.name]),
    layer('role', 'overlord', ['pkg-h@market-a']), layer('project', 'project-a', [B.name])];
  /** `kitRouteFor`'s inputs with the row live and both arms advertised (`rolesArm`: every role's mint, PR A). */
  const live = (role: FleetRole, s: KitStoreView = STORE): KitRouteInputs => ({
    role, project: 'project-a', liveArm: true, rolesArm: true,
    readLane: () => ({ stored: 'live', live: true }), readStore: () => ({ layers, store: s }),
  } as KitRouteInputs);
  const minted = FLEET_ROLE_NAMES.filter((role) => kitRouteFor(live(role)).kind !== 'none');

  it('kitRouteFor mints the reviewer and the plain role at least, so the comparisons below are over something', () => {
    expect(minted).toEqual(expect.arrayContaining(['reviewer', 'plain']));
  });

  it.each(FLEET_ROLE_NAMES)('%s: equal to kitRouteFor wherever it mints, refusals included', (role) => {
    if (!minted.includes(role)) return;   // a role the mint does not cover yet answers `none` there: nothing is compared for it
    expect(kitComposedRouteOf(role, { project: 'project-a', layers, store: STORE })).toEqual(kitRouteFor(live(role)));
    const bad = store([pkg(A.name, A.version), pkg(B.name, B.version)], false);
    expect(kitComposedRouteOf(role, { project: 'project-a', layers, store: bad })).toEqual(kitRouteFor(live(role, bad)));
  });

  // The hand run is the dispatch composer's own plain answer: what a plain session the console creates is minted with.
  it('the hand run equals kitRouteFor\'s plain answer, refusals included', () => {
    expect(kitHandRouteOf({ project: 'project-a', layers, store: STORE })).toEqual(kitRouteFor(live('plain')));
    const bad = store([pkg(A.name, A.version), pkg(B.name, B.version)], false);
    expect(kitHandRouteOf({ project: 'project-a', layers, store: bad })).toEqual(kitRouteFor(live('plain', bad)));
  });
});
