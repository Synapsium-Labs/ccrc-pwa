// Kit W2, Task 3 (plan docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md): the route value `kit`, the pin line, and the two
// deciders over them (`kitRouteFor`, `kitPinCheckOf`). D-9193: the kit rides the route and the pin, not the launch profile.
import { describe, expect, it } from 'vitest';
import type { KitEntry, KitLayer, KitPackage, KitPin, KitRouteValue, KitSource } from '../../shared/kit.js';
import { KIT_ROUTE_MAX_BYTES } from '../../shared/kit.js';
import { kitDigestOf, type KitStoreView } from '../src/kit/decideKit.js';
import { encodeKitRoute, kitPinCheckOf, kitRouteFor, parseKitPinLine, parseKitRoute, type KitRouteInputs } from '../src/kit/kitRoute.js';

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
const inputs = (over: Partial<KitRouteInputs> = {}): KitRouteInputs => ({
  role: 'reviewer', project: 'project-a', lane: { stored: 'shadow', live: false }, layers: [], store: store([]), ...over,
});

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
    const ok = encodeKitRoute(route([CCRC]))!;
    expect(parseKitRoute(ok + ','.repeat(0))).not.toBeNull();
    expect(parseKitRoute(`${ok},${'x'.repeat(KIT_ROUTE_MAX_BYTES - ok.length)}=1`)).toBeNull();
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
  it('mints nothing for a role off the lane, or while the kit-launch row cannot be read', () => {
    expect(kitRouteFor(inputs({ role: 'worker' }))).toEqual({ kind: 'none' });
    expect(kitRouteFor(inputs({ role: 'coordinator' }))).toEqual({ kind: 'none' });
    for (const stored of ['unknown', 'absent', 'unreadable'] as const) expect(kitRouteFor(inputs({ lane: { stored, live: false } })), stored).toEqual({ kind: 'none' });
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

  it('mints live only while the row reads live', () => {
    const d = kitRouteFor(inputs({ lane: { stored: 'live', live: true } }));
    expect(d.kind === 'route' && parseKitRoute(d.value)?.mode).toBe('live');
    const gated = kitRouteFor(inputs({ lane: { stored: 'live', live: false } }));
    expect(gated.kind === 'route' && parseKitRoute(gated.value)?.mode).toBe('shadow');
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
  it('reads a missing or unreadable route as route-unmeasured', () => {
    expect(kitPinCheckOf(pin([CCRC, A]), 'absent')).toBe('route-unmeasured');
    expect(kitPinCheckOf(pin([CCRC, A]), 'unreadable')).toBe('route-unmeasured');
  });
});
