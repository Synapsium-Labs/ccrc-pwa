// Kit W2, Task 3 (plan docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md): the route value `kit`, the pin line, and the two
// deciders over them (`kitRouteFor`, `kitPinCheckOf`). D-9193: the kit rides the route and the pin, not the launch profile.
import { describe, expect, it } from 'vitest';
import type { KitEntry, KitLayer, KitPackage, KitPin, KitPinCheck, KitPinView, KitRouteValue, KitSource } from '../../shared/kit.js';
import { KIT_ROUTE_MAX_BYTES } from '../../shared/kit.js';
import { kitDigestOf, type KitStoreView } from '../src/kit/decideKit.js';
import { encodeKitRoute, kitPinCheckOf, kitPinComposeOf, kitRouteFieldOf, kitRouteFor, parseKitPinLine, parseKitRoute, type KitRouteInputs } from '../src/kit/kitRoute.js';
import { KIT_ROLE_LANES } from '../../shared/lane-arm.js';

const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const A: KitEntry = { name: 'pkg-a@market-a', version: '1.2.0', builtin: false };
const B: KitEntry = { name: 'pkg-b@market-a', version: '2.0.0-rc.1', builtin: false };
const route = (entries: KitEntry[], over: Partial<KitRouteValue> = {}): KitRouteValue =>
  ({ mode: 'shadow', role: 'reviewer', digest: kitDigestOf(entries), entries, ...over });
const D = kitDigestOf([CCRC, A]);

const pkg = (name: string, version: string): KitPackage => ({ name, version, source: 'market-a', kind: 'claude-code-plugin',
  parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } });
const store = (packages: KitPackage[], trusted = true): KitStoreView => ({
  packages: new Map(packages.map((p) => [p.name, p])),
  sources: new Map<string, KitSource>([['market-a', { name: 'market-a', kind: 'github', location: 'org/market-a', trusted }]]),
});
const layer = (scope: 'role' | 'project', key: string, packages: string[]): KitLayer => ({ scope, key, packages });
type Lane = ReturnType<KitRouteInputs['readLane']>;
interface Over { role?: KitRouteInputs['role']; lane?: Lane; layers?: KitLayer[]; store?: KitStoreView | null; liveArm?: boolean; rolesArm?: boolean; lanesAsked?: string[] }
/** The decider's inputs over plain values: the row and the store become readers that count how often they are asked. */
const inputs = (over: Over = {}, asked = { lane: 0, store: 0 }): KitRouteInputs => {
  const o = { role: 'reviewer' as const, lane: { stored: 'shadow', live: false } as Lane, layers: [] as KitLayer[], store: store([]) as KitStoreView | null, liveArm: false, rolesArm: false, lanesAsked: [] as string[], ...over };
  return { role: o.role, project: 'project-a', liveArm: o.liveArm, rolesArm: o.rolesArm,
    readLane: (l) => { asked.lane += 1; o.lanesAsked.push(l); return o.lane; },
    readStore: () => { asked.store += 1; return o.store === null ? null : { layers: o.layers, store: o.store }; } };
};

describe('the route value `kit`', () => {
  it('encodes v1:<mode>:<role>:<digest>:<name>=<version>,… in name order and round-trips', () => {
    const s = encodeKitRoute(route([B, CCRC, A]));
    expect(s).toBe(`v1:shadow:reviewer:${kitDigestOf([CCRC, A, B])}:ccrc=builtin,pkg-a@market-a=1.2.0,pkg-b@market-a=2.0.0-rc.1`);
    expect(parseKitRoute(s!)).toEqual(route([CCRC, A, B]));
  });

  it.each([
    ['a wrong tag', (s: string) => s.replace(/^v1:/, 'v2:')],
    ['a mode outside the two', (s: string) => s.replace(':shadow:', ':dark:')],
    ['a role FLEET_ROLES lacks', (s: string) => s.replace(':reviewer:', ':janitor:')],
    ['a digest that is not 64 hex', (s: string) => s.replace(D, D.slice(0, 63))],
    ['an upper-case digest', (s: string) => s.replace(D, D.toUpperCase())],
    ['unsorted entries', (s: string) => s.replace('ccrc=builtin,pkg-a@market-a=1.2.0', 'pkg-a@market-a=1.2.0,ccrc=builtin')],
    ['a duplicated entry', (s: string) => `${s},pkg-a@market-a=1.2.0`],
    ['an entry with no version', (s: string) => s.replace('=1.2.0', '')],
    ['a byte outside the name class', (s: string) => s.replace('pkg-a', 'pkg A')],
    ['a byte outside the version class', (s: string) => s.replace('1.2.0', '1.2/0')],
    ['no entries', (s: string) => s.slice(0, s.lastIndexOf(':') + 1)],
    ['no ccrc=builtin entry (every kit holds it, K12)', (s: string) => s.replace('ccrc=builtin,', '')],
    ['a sixth field', (s: string) => `${s}:x`],
  ])('the reader refuses %s', (_w, mutate) => {
    const s = encodeKitRoute(route([CCRC, A]))!;
    expect(parseKitRoute(s)).not.toBeNull();
    expect(parseKitRoute(mutate(s))).toBeNull();
  });

  it('the encoder answers null past the byte limit or for a name outside its class, and the reader refuses 1025 bytes', () => {
    const many = Array.from({ length: 50 }, (_, k): KitEntry => ({ name: `pkg-${String(k).padStart(2, '0')}@market-a`, version: '1.0.0', builtin: false }));
    expect(encodeKitRoute(route([CCRC, ...many]))).toBeNull();
    expect(encodeKitRoute(route([CCRC, { name: 'Pkg-A', version: '1', builtin: false }]))).toBeNull();
  });

  it('a name or a version of `.` or `..` is no entry: the encoder answers null and the reader refuses it (a plugin directory is built from them)', () => {
    for (const bad of [{ name: '.', version: '1' }, { name: '..', version: '1' }, { name: 'pkg-a', version: '.' }, { name: 'pkg-a', version: '..' }]) {
      expect(encodeKitRoute(route([CCRC, { ...bad, builtin: false }])), JSON.stringify(bad)).toBeNull();
    }
    for (const list of ['..=1,ccrc=builtin', '.=1,ccrc=builtin', 'ccrc=builtin,pkg-a=..', 'ccrc=builtin,pkg-a=.']) {
      expect(parseKitRoute(`v1:shadow:reviewer:${D}:${list}`), list).toBeNull();
    }
    // a dot run that is not one of the two is a name like any other
    expect(parseKitRoute(`v1:shadow:reviewer:${D}:...=1,ccrc=builtin,pkg-a=a..b`)).not.toBeNull();
    expect(encodeKitRoute(route([CCRC, { name: 'pkg-a', version: '...', builtin: false }]))).not.toBeNull();
  });

  it('the reader\'s byte guard refuses a value one entry past 1024 bytes whose every entry is of the grammar (review 4421 F1)', () => {
    // Sorted, unique, every name and version in its class: only the length is wrong, so only the byte guard can refuse it.
    const valueOf = (n: number): string => `v1:shadow:reviewer:${D}:${['ccrc=builtin',
      ...Array.from({ length: n }, (_, k) => `pkg-${String(k).padStart(2, '0')}@market-a=1.0.0`)].join(',')}`;
    let n = 1;
    while (valueOf(n).length <= KIT_ROUTE_MAX_BYTES) n += 1;
    expect(valueOf(n).length).toBeGreaterThan(KIT_ROUTE_MAX_BYTES);
    expect(parseKitRoute(valueOf(n - 1))).not.toBeNull();
    expect(parseKitRoute(valueOf(n))).toBeNull();
  });
});

describe('the pin line', () => {
  const line = (over: Record<string, string> = {}): string => {
    const f = { mode: 'shadow', role: 'reviewer', digest: D, entries: 'ccrc=builtin,pkg-a@market-a=1.2.0', ccrc: '0123456789ab', at: '1796000000', record: 'ok', ...over };
    return `v=1 mode=${f.mode} role=${f.role} digest=${f.digest} entries=${f.entries} ccrc=${f.ccrc} at=${f.at} record=${f.record}`;
  };

  it('reads ccd\'s line whole', () => {
    expect(parseKitPinLine(line())).toEqual({ mode: 'shadow', role: 'reviewer', digest: D, entries: [CCRC, A], ccrcVersion: '0123456789ab',
      at: 1796000000, record: 'ok', recordDetail: null } satisfies KitPin);
  });

  it('reads a package-absent record with its package, and no staged ccrc package as null', () => {
    const p = parseKitPinLine(line({ ccrc: '-', record: 'package-absent:pkg-a@market-a' }));
    expect(p).toMatchObject({ ccrcVersion: null, record: 'package-absent', recordDetail: 'pkg-a@market-a' });
  });

  it.each(['kit-pin-unreadable', 'kit-pin-missing', 'kit-vocab-unavailable', 'kit-settings-unmergeable', 'kit-flags-conflict', 'home-instructions-dropped', 'home-instructions-dropped:workdir-outside-home'])(
    'reads the live arm\'s record %s (a detail only on package-absent and home-instructions-dropped)', (record) => {
      const word = record.split(':')[0]!;
      expect(parseKitPinLine(line({ mode: 'live', record }))).toMatchObject({ mode: 'live', record: word, recordDetail: record.includes(':') ? 'workdir-outside-home' : null });
      expect(parseKitPinLine(line({ record: `${word}:x` }))).toEqual(word === 'home-instructions-dropped' ? expect.objectContaining({ recordDetail: 'x' }) : null);
    });

  it.each([
    ['an unknown v', (l: string) => l.replace('v=1', 'v=2')],
    ['a key out of order', (l: string) => l.replace(/mode=(\S+) role=(\S+)/, 'role=$2 mode=$1')],
    ['a torn line', (l: string) => l.slice(0, l.indexOf(' at='))],
    ['a ccrc version that is not 12 hex', (l: string) => l.replace('0123456789ab', '0123')],
    ['an unknown record word', (l: string) => l.replace('record=ok', 'record=fine')],
    ['package-absent with no package', (l: string) => l.replace('record=ok', 'record=package-absent')],
    ['another word with a detail', (l: string) => l.replace('record=ok', 'record=lane-env-unreadable:x')],
    ['entries the route grammar refuses', (l: string) => l.replace('ccrc=builtin,', '')],
  ])('refuses %s', (_w, mutate) => {
    expect(parseKitPinLine(line())).not.toBeNull();
    expect(parseKitPinLine(mutate(line()))).toBeNull();
  });
});

describe('kitRouteFor', () => {
  it('mints nothing for a role off the lane, or while the role\'s row cannot be read', () => {
    expect(kitRouteFor(inputs({ role: 'worker' }))).toEqual({ kind: 'none' });   // rolesArm false
    expect(kitRouteFor(inputs({ role: 'coordinator' }))).toEqual({ kind: 'none' });
    for (const stored of ['unknown', 'absent', 'unreadable'] as const) expect(kitRouteFor(inputs({ lane: { stored, live: false } })), stored).toEqual({ kind: 'none' });
    expect(kitRouteFor(inputs({ lane: null }))).toEqual({ kind: 'none' });
  });

  it('asks for the row only for a role on the lane, and for the store only once the row admits a kit (review 4421 F8)', () => {
    const asked = { lane: 0, store: 0 };
    kitRouteFor(inputs({ role: 'coordinator', rolesArm: true }, asked));
    kitRouteFor(inputs({ role: 'worker' }, asked));   // a role with a row, but the box lacks kit-roles-v1
    expect(asked).toEqual({ lane: 0, store: 0 });
    kitRouteFor(inputs({ lane: { stored: 'absent', live: false } }, asked));
    expect(asked).toEqual({ lane: 1, store: 0 });
    kitRouteFor(inputs({}, asked));
    expect(asked).toEqual({ lane: 2, store: 1 });
  });

  it('refuses store-unreadable when the store cannot be read', () => {
    expect(kitRouteFor(inputs({ store: null }))).toEqual({ kind: 'refused', refusal: 'store-unreadable' });
  });

  it('mints a reviewer\'s kit in shadow: ccrc and the role and project layers, its digest decideKit\'s', () => {
    const d = kitRouteFor(inputs({
      layers: [layer('role', 'reviewer', ['pkg-a@market-a']), layer('project', 'project-a', ['pkg-b@market-a']), layer('project', 'project-b', ['pkg-c@market-a'])],
      store: store([pkg('pkg-a@market-a', '1.2.0'), pkg('pkg-b@market-a', '2.0.0-rc.1'), pkg('pkg-c@market-a', '9.0.0')]),
    }));
    expect(d.kind).toBe('route');
    if (d.kind !== 'route') return;
    expect(parseKitRoute(d.value)).toEqual(route([CCRC, A, B]));
  });

  it('mints live only while the row reads live AND the fleet box advertises kit-live-v1 (Kit W2 PR B)', () => {
    const modeOf = (d: ReturnType<typeof kitRouteFor>) => (d.kind === 'route' ? parseKitRoute(d.value)?.mode : d.kind);
    expect(modeOf(kitRouteFor(inputs({ lane: { stored: 'live', live: true }, liveArm: true })))).toBe('live');
    // The row live, the cap absent: shadow, never a live kit the box cannot launch.
    expect(modeOf(kitRouteFor(inputs({ lane: { stored: 'live', live: true }, liveArm: false })))).toBe('shadow');
    // The row in shadow, the cap standing: shadow.
    expect(modeOf(kitRouteFor(inputs({ lane: { stored: 'shadow', live: false }, liveArm: true })))).toBe('shadow');
    // A stored live the row's gate keeps shadow reads shadow too.
    expect(modeOf(kitRouteFor(inputs({ lane: { stored: 'live', live: false }, liveArm: true })))).toBe('shadow');
  });

  it('passes decideKit\'s refusal through, and refuses a kit too large to carry', () => {
    expect(kitRouteFor(inputs({ layers: [layer('role', 'reviewer', ['pkg-z@market-a'])] }))).toEqual({ kind: 'refused', refusal: 'unknown-package' });
    expect(kitRouteFor(inputs({ layers: [layer('role', 'reviewer', ['pkg-a@market-a'])], store: store([pkg('pkg-a@market-a', '1.0.0')], false) })))
      .toEqual({ kind: 'refused', refusal: 'untrusted-source' });
    const names = Array.from({ length: 50 }, (_, k) => `pkg-${String(k).padStart(2, '0')}@market-a`);
    expect(kitRouteFor(inputs({ layers: [layer('role', 'reviewer', names)], store: store(names.map((n) => pkg(n, '1.0.0'))) })))
      .toEqual({ kind: 'refused', refusal: 'too-large' });
  });
});

describe('kitPinCheckOf', () => {
  const pin = (entries: KitEntry[], over: Partial<KitPin> = {}): KitPin => ({ mode: 'shadow', role: 'reviewer', digest: kitDigestOf(entries), entries,
    ccrcVersion: '0123456789ab', at: 1, record: 'ok', recordDetail: null, ...over });

  it('holds when the pin hashes to its digest and equals the route', () => {
    expect(kitPinCheckOf(pin([CCRC, A]), route([CCRC, A]))).toBe('holds');
  });
  it('reads an edited pin as digest-differs, before anything else', () => {
    expect(kitPinCheckOf(pin([CCRC, A], { entries: [CCRC, B] }), route([CCRC, A]))).toBe('digest-differs');
    expect(kitPinCheckOf(pin([CCRC, A], { entries: [CCRC, B] }), 'absent')).toBe('digest-differs');
  });
  it('reads a route that changed after the mint as route-differs', () => {
    expect(kitPinCheckOf(pin([CCRC, A]), route([CCRC, B]))).toBe('route-differs');
    expect(kitPinCheckOf(pin([CCRC, A]), route([CCRC, A], { mode: 'live' }))).toBe('route-differs');
  });
  it('reads a missing route as route-absent (ccd: no mismatch) and an unreadable one as route-unmeasured', () => {
    expect(kitPinCheckOf(pin([CCRC, A]), 'absent')).toBe('route-absent');
    expect(kitPinCheckOf(pin([CCRC, A]), 'unreadable')).toBe('route-unmeasured');
  });
  it('reads a route that was read but is not of the grammar as route-differs (ccd: any other route is a mismatch)', () => {
    expect(kitPinCheckOf(pin([CCRC, A]), 'malformed')).toBe('route-differs');
    expect(kitPinCheckOf(pin([CCRC, A], { entries: [CCRC, B] }), 'malformed')).toBe('digest-differs');
  });
});

// Kit W2 fix round 1 (review 4464 F2, D-9198): ONE answer to "does this pin compose a launch", the same on both sides. ccd's
// `_kit_pin_read` is the rule: a live pin composes iff its entries hash to its digest, a STANDING route equals it (an absent
// route is no mismatch: the pin decides) and its first launch recorded ok; else it refuses with a word. A torn pin refuses
// `kit-pin-unreadable` unless a valid shadow route stands. `server/test/kit-pin-compose-parity.test.ts` holds this against ccd.
describe('kitPinComposeOf', () => {
  const live = (over: Partial<KitPin> = {}, check: KitPinCheck = 'holds'): KitPinView =>
    ({ state: 'pinned', check, pin: { mode: 'live', role: 'reviewer', digest: D, entries: [CCRC, A], ccrcVersion: '0123456789ab', at: 1, record: 'ok', recordDetail: null, ...over } });

  it('no pin is none; a shadow pin is shadow, whatever its check or record', () => {
    expect(kitPinComposeOf({ state: 'none' })).toEqual({ state: 'none' });
    expect(kitPinComposeOf({ ...live({ mode: 'shadow' }) })).toEqual({ state: 'shadow' });
    expect(kitPinComposeOf({ ...live({ mode: 'shadow', record: 'package-absent', recordDetail: 'pkg-b' }, 'digest-differs') })).toEqual({ state: 'shadow' });
  });
  it('a live pin that holds and recorded ok composes; so does one whose route is absent', () => {
    expect(kitPinComposeOf(live())).toEqual({ state: 'composes' });
    expect(kitPinComposeOf(live({}, 'route-absent'))).toEqual({ state: 'composes' });
  });
  it('a live pin whose first launch recorded a word is refused with that word, its detail after a colon', () => {
    expect(kitPinComposeOf(live({ record: 'package-absent', recordDetail: 'pkg-b@market-a' }))).toEqual({ state: 'refused', word: 'package-absent:pkg-b@market-a' });
    expect(kitPinComposeOf(live({ record: 'ccrc-package-absent' }, 'route-absent'))).toEqual({ state: 'refused', word: 'ccrc-package-absent' });
    expect(kitPinComposeOf(live({ record: 'kit-pin-missing' }))).toEqual({ state: 'refused', word: 'kit-pin-missing' });
  });
  it('home-instructions-dropped with its detail is no lane word and is refused with the whole word; the bare record composes', () => {
    expect(kitPinComposeOf(live({ record: 'home-instructions-dropped', recordDetail: 'workdir-outside-home' })))
      .toEqual({ state: 'refused', word: 'home-instructions-dropped:workdir-outside-home' });
    expect(kitPinComposeOf(live({ record: 'home-instructions-dropped' }))).toEqual({ state: 'composes' });
  });
  it('a live pin whose digest or route differs is refused kit-pin-mismatch, before its record is read', () => {
    expect(kitPinComposeOf(live({}, 'digest-differs'))).toEqual({ state: 'refused', word: 'kit-pin-mismatch' });
    expect(kitPinComposeOf(live({}, 'route-differs'))).toEqual({ state: 'refused', word: 'kit-pin-mismatch' });
    expect(kitPinComposeOf(live({ record: 'lane-env-unreadable' }, 'route-differs'))).toEqual({ state: 'refused', word: 'kit-pin-mismatch' });
  });
  it('a live pin whose route the server could not read is unmeasured, never composes, never reads the home', () => {
    expect(kitPinComposeOf(live({}, 'route-unmeasured'))).toEqual({ state: 'unmeasured' });
    // Refused for certain, but its word depends on the route it could not read: it says so rather than guess one.
    expect(kitPinComposeOf(live({ record: 'package-absent', recordDetail: 'pkg-b' }, 'route-unmeasured'))).toEqual({ state: 'unmeasured' });
  });
  it('a pin too torn to read: refused kit-pin-unreadable unless a valid shadow route stands; unmeasured when the route could not be read', () => {
    expect(kitPinComposeOf({ state: 'unreadable', detail: 'd', route: 'other' })).toEqual({ state: 'refused', word: 'kit-pin-unreadable' });
    expect(kitPinComposeOf({ state: 'unreadable', detail: 'd', route: 'shadow' })).toEqual({ state: 'shadow' });
    expect(kitPinComposeOf({ state: 'unreadable', detail: 'd', route: 'unmeasured' })).toEqual({ state: 'unmeasured' });
  });
  it('an unreadable view that says nothing of the route (pins not measured, an older server) makes no claim', () => {
    expect(kitPinComposeOf({ state: 'unreadable', detail: 'the pins of this listing were not measured' })).toEqual({ state: 'none' });
  });
});

// Kit W3 (plan 2026-12-01-kit-w3-all-lanes.md, Tasks 2-3): one row per role, and every role but the reviewer waits for kit-roles-v1.
describe('kitRouteFor, one row per role (Kit W3)', () => {
  const ROW = { shadow: { stored: 'shadow', live: false }, live: { stored: 'live', live: true }, unreadable: { stored: 'unreadable', live: false } } as const;
  const modeOf = (d: ReturnType<typeof kitRouteFor>): string => (d.kind === 'route' ? parseKitRoute(d.value)!.mode : d.kind);

  it('maps each role to its own row', () => {
    expect(KIT_ROLE_LANES).toEqual({ reviewer: 'kit-launch', worker: 'kit-launch-worker', plain: 'kit-launch-plain', overlord: 'kit-launch-overlord' });
  });

  it.each(['reviewer', 'worker', 'plain', 'overlord'] as const)('%s: readLane is asked with the role\'s own lane name', (role) => {
    const lanesAsked: string[] = [];
    kitRouteFor(inputs({ role, rolesArm: true, lanesAsked }));
    expect(lanesAsked).toEqual([KIT_ROLE_LANES[role]]);
  });

  it.each(['coordinator', 'auditor', 'replay'] as const)('%s never mints, whatever the box and the rows say, and no row is asked', (role) => {
    const asked = { lane: 0, store: 0 };
    expect(kitRouteFor(inputs({ role, rolesArm: true, liveArm: true, lane: ROW.live }, asked))).toEqual({ kind: 'none' });
    expect(asked).toEqual({ lane: 0, store: 0 });
  });

  for (const role of ['reviewer', 'worker', 'plain', 'overlord'] as const) {
    for (const rolesArm of [false, true]) {
      for (const liveArm of [false, true]) {
        for (const row of ['shadow', 'live', 'unreadable'] as const) {
          const mints = row !== 'unreadable' && (role === 'reviewer' || rolesArm);
          const mode = row === 'live' && liveArm ? 'live' : 'shadow';
          it(`${role}, rolesArm ${rolesArm}, liveArm ${liveArm}, row ${row}: ${mints ? `mints ${mode}` : 'mints nothing'}`, () => {
            const d = kitRouteFor(inputs({ role, rolesArm, liveArm, lane: ROW[row] }));
            expect(modeOf(d)).toBe(mints ? mode : 'none');
            if (d.kind === 'route') expect(parseKitRoute(d.value)!.role).toBe(role);
          });
        }
      }
    }
  }

  // The Overlord takes no package with a hook (spec §10, open choice 5: fail closed, an unmeasured package included).
  describe('the Overlord hook rule', () => {
    const hooked: KitPackage = { ...pkg('pkg-a@market-a', '1.0.0'), parts: { skills: [], agents: [], mcpServers: [], hookEvents: ['PreToolUse'] } };
    const unmeasured: KitPackage = { ...pkg('pkg-a@market-a', '1.0.0'), parts: 'unmeasured' };
    const clean = pkg('pkg-a@market-a', '1.0.0');
    const mint = (role: 'overlord' | 'plain', p: KitPackage) =>
      kitRouteFor(inputs({ role, rolesArm: true, layers: [layer('role', role, [p.name])], store: store([p]) }));

    it.each([['a hook event', hooked], ['unmeasured parts', unmeasured]])('refuses overlord-hook for a role layer naming a package with %s', (_w, p) => {
      expect(mint('overlord', p)).toEqual({ kind: 'refused', refusal: 'overlord-hook' });
    });
    it('mints the same hooked and unmeasured packages in the plain role layer', () => {
      expect(mint('plain', hooked).kind).toBe('route');
      expect(mint('plain', unmeasured).kind).toBe('route');
    });
    it('mints an Overlord kit for a package with no hook', () => {
      expect(mint('overlord', clean).kind).toBe('route');
    });
  });
});

describe('kitRouteFieldOf (Kit W3)', () => {
  const CAPS = { kitRoute: true, routeArgv: true };
  it('none: nothing rides, nothing is omitted', () => {
    expect(kitRouteFieldOf({ kind: 'none' }, CAPS)).toEqual({ kit: null, omitted: null });
  });
  it('refused: nothing rides, the refusal is the omission, whatever the caps', () => {
    expect(kitRouteFieldOf({ kind: 'refused', refusal: 'store-unreadable' }, CAPS)).toEqual({ kit: null, omitted: 'store-unreadable' });
    expect(kitRouteFieldOf({ kind: 'refused', refusal: 'too-large' }, { kitRoute: false, routeArgv: false })).toEqual({ kit: null, omitted: 'too-large' });
  });
  it('a route with both caps rides', () => {
    expect(kitRouteFieldOf({ kind: 'route', value: 'v' }, CAPS)).toEqual({ kit: 'v', omitted: null });
  });
  it.each([[{ kitRoute: false, routeArgv: true }], [{ kitRoute: true, routeArgv: false }], [{ kitRoute: false, routeArgv: false }]])(
    'a route missing a cap (%j) is omitted as no-kit-route-cap', (caps) => {
      expect(kitRouteFieldOf({ kind: 'route', value: 'v' }, caps)).toEqual({ kit: null, omitted: 'no-kit-route-cap' });
    });
});
