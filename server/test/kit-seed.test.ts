import { describe, expect, it } from 'vitest';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import type { CensusHome, CensusLine, CensusPart, CensusPartState, CensusPlugin, KitPackageParts } from '../../shared/kit.js';
import { compareVersions, HOME_PLUGIN_PARTS, homePartsMeasured, seedExpectationMatches, seedExpectationOf, seedOf, type SeedPlan } from '../src/kit/seedOf.js';

const EMPTY: KitPackageParts = { skills: [], agents: [], mcpServers: [], hookEvents: [] };
const plugin = (key: string, version = '1.0.0', parts: CensusPlugin['parts'] = EMPTY): CensusPlugin => ({ key, version, parts });
const READ_PARTS = { settings: 'read', settingsLocal: 'read', installedPlugins: 'read', marketplaces: 'read', skills: 'read', agents: 'read', userConfig: 'read' } as const;
const home = (account: string, over: Partial<CensusHome> = {}): CensusHome => ({
  account, state: 'read', detail: null, parts: READ_PARTS, enabledPlugins: {}, installedPlugins: [], marketplaces: [],
  skills: [], agents: [], mcpServers: [], hooks: [], ...over,
});
const unreadable = (account: string): CensusHome => home(account, { state: 'unreadable', detail: 'unreadable' });
const census = (...homes: CensusHome[]): CensusLine => ({ v: 1, verb: 'kit-homes', ok: true, homes });
const market = { name: 'market-a', kind: 'github' as const, location: 'org/market-a' };
const plan = (c: CensusLine): SeedPlan => {
  const p = seedOf(c);
  if ('kind' in p) throw new Error('refused');
  return p;
};

describe('seedOf', () => {
  const threeRead = census(
    home('acct-a', { installedPlugins: [plugin('pkg-a@market-a'), plugin('pkg-b@market-a')], enabledPlugins: { 'pkg-a@market-a': true, 'pkg-b@market-a': true }, marketplaces: [market] }),
    home('acct-b', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true }, marketplaces: [market] }),
    home('acct-c', { installedPlugins: [plugin('pkg-a@market-a'), plugin('pkg-b@market-a')], enabledPlugins: { 'pkg-a@market-a': false }, marketplaces: [market] }),
    unreadable('acct-d'),
  );

  it('seeds every installed package, and the layers carry only those enabled in more than half of the read homes', () => {
    const p = plan(threeRead);
    expect(p.homesRead).toBe(3);
    expect(p.homesUnread).toEqual(['acct-d']);
    expect(p.packages.map((x) => x.name)).toEqual(['pkg-a@market-a', 'pkg-b@market-a']);
    // two of three read homes (the unreadable one is not in the denominator): a majority; pkg-b is in one: store only.
    expect(p.majority).toEqual(['pkg-a@market-a']);
  });

  it('a package enabled in exactly half of the read homes is not a majority', () => {
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true } }),
      home('acct-b', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': false } }),
    ));
    expect(p.majority).toEqual([]);
  });

  it('an unreadable home is never folded into the denominator', () => {
    // Two of three read homes enable the package: a majority, even beside two unreadable homes. Counted in the
    // denominator they would make it two of five, and the majority would be lost.
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true }, marketplaces: [market] }),
      home('acct-b', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true } }),
      home('acct-c', { installedPlugins: [plugin('pkg-a@market-a')] }),
      unreadable('acct-d'), unreadable('acct-e'),
    ));
    expect(p.majority).toEqual(['pkg-a@market-a']);
    expect(p.homesUnread).toEqual(['acct-d', 'acct-e']);
  });

  it('enabled but not installed does not count toward a majority', () => {
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true } }),
      home('acct-b', { enabledPlugins: { 'pkg-a@market-a': true } }),
      home('acct-c', { enabledPlugins: { 'pkg-a@market-a': true } }),
    ));
    expect(p.majority).toEqual([]);
  });

  it('the highest version wins by numeric compare of its dot parts', () => {
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.9.2')] }),
      home('acct-b', { installedPlugins: [plugin('pkg-a@market-a', '1.10.0')] }),
    ));
    expect(p.packages[0]?.version).toBe('1.10.0');
  });

  it('orders numeric releases above other strings, exactly and with a string tie-break', () => {
    expect(compareVersions('1.10.0', '1.9.2')).toBe(1);
    expect(compareVersions('1.9.2', '1.10.0')).toBe(-1);
    expect(compareVersions('1.2', '1.2.0')).toBe(-1);
    expect(compareVersions('1.0.0-beta', '1.0.0-alpha')).toBe(1);
    expect(compareVersions('abc', '1.0.0')).toBe(-1);
    expect(compareVersions('9007199254740993', '9007199254740992')).toBe(1);
    expect(compareVersions('0'.repeat(400) + '2', '9'.repeat(399))).toBe(-1);
    expect(compareVersions('01', '1')).toBe(-1);
    expect(compareVersions('1', '1')).toBe(0);
  });

  it('selects the same highest version regardless of mixed-version sighting order', () => {
    for (const versions of [['2', '10', '1x'], ['1x', '10', '2'], ['10', '2', '1x']]) {
      const p = plan(census(...versions.map((v, i) => home(`acct-${i}`, { installedPlugins: [plugin('same@market-a', v)] }))));
      expect(p.packages.find((x) => x.name === 'same@market-a')?.version).toBe('10');
    }
  });

  it('unions measured parts at the exact selected version, never from lower versions', () => {
    const a: KitPackageParts = { skills: ['b'], agents: ['a'], mcpServers: ['server-b'], hookEvents: [] };
    const b: KitPackageParts = { skills: ['a'], agents: ['b'], mcpServers: ['server-a'], hookEvents: ['PreToolUse'] };
    const old: KitPackageParts = { skills: ['old'], agents: [], mcpServers: [], hookEvents: ['Old'] };
    const homes = [home('acct-a', { installedPlugins: [plugin('pkg@market-a', '2', a)] }),
      home('acct-b', { installedPlugins: [plugin('pkg@market-a', '2', b)] }),
      home('acct-c', { installedPlugins: [plugin('pkg@market-a', '1', old)] })];
    const parts = { skills: ['a', 'b'], agents: ['a', 'b'], mcpServers: ['server-a', 'server-b'], hookEvents: ['PreToolUse'] };
    expect(plan(census(...homes)).packages[0]?.parts).toEqual(parts);
    expect(plan(census(home('acct-a', { installedPlugins: [plugin('pkg@market-a', '2', b)] }),
      home('acct-b', { installedPlugins: [plugin('pkg@market-a', '2', a)] }), homes[2]!)).packages[0]?.parts).toEqual(parts);
  });

  it('does not combine numeric-equal but differently spelled versions', () => {
    const a: KitPackageParts = { ...EMPTY, hookEvents: ['Old'] };
    const p = plan(census(home('acct-a', { installedPlugins: [plugin('pkg@market-a', '1', a)] }),
      home('acct-b', { installedPlugins: [plugin('pkg@market-a', '1.0', EMPTY)] })));
    expect(p.packages[0]).toMatchObject({ version: '1.0', parts: EMPTY });
  });

  it('a package takes its parts from the home that holds the highest version', () => {
    const newer: KitPackageParts = { skills: ['s-new'], agents: [], mcpServers: [], hookEvents: ['PreToolUse'] };
    const older: KitPackageParts = { skills: ['s-old'], agents: [], mcpServers: [], hookEvents: [] };
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', older)] }),
      home('acct-b', { installedPlugins: [plugin('pkg-a@market-a', '2.0.0', newer)] }),
    ));
    expect(p.packages[0]?.parts).toEqual(newer);
  });

  it('an unreadable sibling at the selected version makes even readable hook-free parts unmeasured', () => {
    const parts: KitPackageParts = { skills: ['s-a'], agents: [], mcpServers: [], hookEvents: [] };
    for (const reverse of [false, true]) {
      const homes = [home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', 'unreadable')] }),
        home('acct-b', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', parts)] })];
      if (reverse) {
        homes[0] = home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', parts)] });
        homes[1] = home('acct-b', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', 'unreadable')] });
      }
      expect(plan(census(...homes)).packages[0]?.parts).toBe('unmeasured');
    }
  });

  it('when no home reads the parts, the package is still seeded, with parts unmeasured and never empty (spec 10 fails closed)', () => {
    const p = plan(census(home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', 'unreadable')] })));
    expect(p.packages).toHaveLength(1);
    expect(p.packages[0]?.parts).toBe('unmeasured');
    // An unreadable lower version cannot contaminate the selected version.
    const q = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', 'unreadable')] }),
      home('acct-b', { installedPlugins: [plugin('pkg-a@market-a', '2.0.0', EMPTY)] }),
    ));
    expect(q.packages[0]?.parts).toEqual(EMPTY);
  });

  it('a package comes from the marketplace after its last @, and every listed marketplace is a trusted source', () => {
    const p = plan(census(home('acct-a', {
      installedPlugins: [plugin('pkg-a@market-a')], marketplaces: [market, { name: 'market-b', kind: 'git', location: 'https://example.test/b.git' }],
    })));
    expect(p.packages[0]?.source).toBe('market-a');
    expect(p.sources).toEqual([
      { name: 'market-a', kind: 'github', location: 'org/market-a', trusted: true },
      { name: 'market-b', kind: 'git', location: 'https://example.test/b.git', trusted: true },
    ]);
  });

  it('a marketplace listed only by an unreadable home is not a source', () => {
    const p = plan(census(home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], marketplaces: [market] }),
      home('acct-d', { state: 'unreadable', marketplaces: [{ name: 'market-z', kind: 'github', location: 'org/z' }], installedPlugins: [plugin('pkg-z@market-z')] })));
    expect(p.sources.map((s) => s.name)).toEqual(['market-a']);
    expect(p.packages.map((x) => x.name)).toEqual(['pkg-a@market-a']);
  });

  it('a package whose marketplace no read home lists gets an untrusted source of kind other', () => {
    const p = plan(census(home('acct-a', { installedPlugins: [plugin('pkg-a@market-x')] })));
    expect(p.sources).toEqual([{ name: 'market-x', kind: 'other', location: '', trusted: false }]);
  });

  it('a key with no @ is kept whole as a package with source empty, untrusted and of kind other', () => {
    const p = plan(census(home('acct-a', { installedPlugins: [plugin('pkg-bare')], enabledPlugins: { 'pkg-bare': true } })));
    expect(p.packages).toEqual([{ name: 'pkg-bare', version: '1.0.0', source: '', kind: 'claude-code-plugin', parts: EMPTY }]);
    expect(p.sources).toEqual([{ name: '', kind: 'other', location: '', trusted: false }]);
    expect(p.majority).toEqual([]);   // an untrusted source: left out of every layer (C2)
    expect(p.leftOut).toEqual([{ name: 'pkg-bare', reason: 'untrusted-source' }]);
  });

  it('every role but the overlord gets a role layer of the majority, the overlord an empty one, in role order', () => {
    const p = plan(threeRead);
    expect(p.roleLayers.map((l) => l.key)).toEqual([...FLEET_ROLE_NAMES]);
    for (const l of p.roleLayers) {
      expect(l.scope).toBe('role');
      expect(l.packages).toEqual(l.key === 'overlord' ? [] : ['pkg-a@market-a']);
    }
    expect(FLEET_ROLE_NAMES).toContain('overlord');
  });

  it('is deterministic: packages, sources, layers and unread accounts are sorted whatever the census order', () => {
    const homes = [
      home('acct-b', { installedPlugins: [plugin('pkg-b@market-b'), plugin('pkg-a@market-a')], marketplaces: [{ name: 'market-b', kind: 'github', location: 'org/b' }, market],
        enabledPlugins: { 'pkg-b@market-b': true, 'pkg-a@market-a': true } }),
      unreadable('acct-z'), unreadable('acct-d'),
    ];
    const p = plan(census(...homes));
    expect(p.packages.map((x) => x.name)).toEqual(['pkg-a@market-a', 'pkg-b@market-b']);
    expect(p.sources.map((s) => s.name)).toEqual(['market-a', 'market-b']);
    expect(p.majority).toEqual(['pkg-a@market-a', 'pkg-b@market-b']);
    expect(p.roleLayers.find((l) => l.key === 'worker')?.packages).toEqual(['pkg-a@market-a', 'pkg-b@market-b']);
    expect(p.homesUnread).toEqual(['acct-d', 'acct-z']);
    expect(plan(census(...[...homes].reverse()))).toEqual(p);
  });

  it('leaves a package of an untrusted source out of every layer and lists it in leftOut, keeping it in packages', () => {
    const both = { enabledPlugins: { 'r@gone': true, bare: true, 'pkg-a@market-a': true } };
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true }, marketplaces: [market] }),
      home('acct-b', { installedPlugins: [plugin('r@gone'), plugin('bare'), plugin('pkg-a@market-a')], ...both, marketplaces: [market] }),
      home('acct-c', { installedPlugins: [plugin('r@gone'), plugin('bare'), plugin('pkg-a@market-a')], ...both, marketplaces: [market] }),
    ));
    expect(p.leftOut).toEqual([{ name: 'bare', reason: 'untrusted-source' }, { name: 'r@gone', reason: 'untrusted-source' }]);
    expect(p.majority).toEqual(['pkg-a@market-a']);
    for (const l of p.roleLayers) expect(l.packages.filter((n) => n === 'bare' || n === 'r@gone')).toEqual([]);
    expect(p.packages.map((x) => x.name)).toEqual(['bare', 'pkg-a@market-a', 'r@gone']);
    // a package no majority enabled is not listed: leftOut names only what a layer would otherwise have carried.
    expect(plan(census(home('acct-a', { installedPlugins: [plugin('r@gone')] }))).leftOut).toEqual([]);
    // the digest covers the written rows, so it follows the layers: an untrusted package changes none of them.
    expect(seedExpectationOf(p).digest).toBe(seedExpectationOf({ ...p, leftOut: [] }).digest);
  });

  it('seed expectation is stable across row order and ignores non-row plan details', () => {
    const p = plan(threeRead);
    const expected = seedExpectationOf(p);
    expect(expected).toMatchObject({ homesRead: 3, homesUnread: 1 });
    expect(expected.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(seedExpectationOf({ ...p, packages: [...p.packages].reverse(), sources: [...p.sources].reverse(),
      roleLayers: [...p.roleLayers].reverse(), majority: ['irrelevant'], homesUnread: ['other'] })).toEqual(expected);
    expect(seedExpectationMatches(expected, seedExpectationOf(p))).toBe(true);
  });

  it('seed expectation changes for each written row kind and for counts', () => {
    const p = plan(threeRead);
    const expected = seedExpectationOf(p);
    const pkg = p.packages[0]!;
    const variants: SeedPlan[] = [
      { ...p, packages: [{ ...pkg, version: 'new' }, ...p.packages.slice(1)] },
      { ...p, packages: [{ ...pkg, parts: { ...EMPTY, hookEvents: ['PreToolUse'] } }, ...p.packages.slice(1)] },
      { ...p, sources: [{ ...p.sources[0]!, trusted: false }, ...p.sources.slice(1)] },
      { ...p, sources: [...p.sources, { name: 'untrusted', kind: 'other', location: '', trusted: false }] },
      { ...p, roleLayers: [{ ...p.roleLayers[0]!, packages: ['different'] }, ...p.roleLayers.slice(1)] },
    ];
    for (const changed of variants) {
      const actual = seedExpectationOf(changed);
      expect(actual.digest).not.toBe(expected.digest);
      expect(seedExpectationMatches(expected, actual)).toBe(false);
    }
    expect(seedExpectationMatches(expected, { ...expected, homesRead: 4 })).toBe(false);
    expect(seedExpectationMatches(expected, { ...expected, homesUnread: 2 })).toBe(false);
    expect(seedExpectationMatches(expected, { ...expected, digest: '0'.repeat(64) })).toBe(false);
  });

  it('zero read homes is refused, with or without unreadable homes', () => {
    expect(seedOf(census())).toEqual({ kind: 'refused', refusal: 'no-homes-read' });
    expect(seedOf(census(unreadable('acct-a'), unreadable('acct-b')))).toEqual({ kind: 'refused', refusal: 'no-homes-read' });
  });

  describe('a read home whose plugin parts did not read is unmeasured, never an empty home', () => {
    const enabling = (account: string): CensusHome => home(account, {
      installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true }, marketplaces: [market],
    });
    // One home enables the package and the other reads but has one failed part. Measured alone, the first is one of one
    // (a majority); were the broken home counted as a voter it would be one of two (not a majority).
    const withBroken = (part: CensusPart, state: CensusPartState): CensusLine => census(
      enabling('acct-a'), home('acct-b', { parts: { ...READ_PARTS, [part]: state } }),
    );
    it.each<[CensusPart, CensusPartState]>([
      ['installedPlugins', 'unreadable'], ['installedPlugins', 'malformed'], ['settings', 'malformed'], ['settings', 'unreadable'],
      ['settingsLocal', 'unreadable'], ['marketplaces', 'unreadable'],
    ])('%s %s: named in homesUnread and not in the denominator', (part, state) => {
      const p = plan(withBroken(part, state));
      expect(p.homesUnread).toEqual(['acct-b']);
      expect(p.homesRead).toBe(1);
      expect(p.majority).toEqual(['pkg-a@market-a']);
    });

    it('two broken homes beside two enabling homes: two of two is a majority, two of four would not be', () => {
      const p = plan(census(enabling('acct-a'), enabling('acct-b'),
        home('acct-c', { parts: { ...READ_PARTS, installedPlugins: 'unreadable' } }),
        home('acct-d', { parts: { ...READ_PARTS, settings: 'malformed' } })));
      expect(p.homesRead).toBe(2);
      expect(p.homesUnread).toEqual(['acct-c', 'acct-d']);
      expect(p.majority).toEqual(['pkg-a@market-a']);
    });

    it('an unreadable marketplaces part does not turn a real source into an untrusted other', () => {
      const p = plan(census(enabling('acct-a'),
        home('acct-b', { parts: { ...READ_PARTS, marketplaces: 'unreadable' }, installedPlugins: [plugin('pkg-b@market-q')] })));
      expect(p.packages.map((x) => x.name)).toEqual(['pkg-a@market-a']);
      expect(p.sources.map((s) => s.name)).toEqual(['market-a']);
    });

    it('a part that reads absent still counts as measured', () => {
      const p = plan(census(
        enabling('acct-a'),
        home('acct-b', { parts: { ...READ_PARTS, settingsLocal: 'absent', marketplaces: 'absent' } }),
      ));
      expect(p.homesRead).toBe(2);
      expect(p.homesUnread).toEqual([]);
      expect(p.majority).toEqual([]);
    });

    it('a part that is not a plugin part does not unmeasure the home', () => {
      const p = plan(census(enabling('acct-a'), home('acct-b', { parts: { ...READ_PARTS, skills: 'unreadable', agents: 'malformed', userConfig: 'unreadable' } })));
      expect(p.homesRead).toBe(2);
    });

    it('every home unmeasured is still refused as no-homes-read', () => {
      expect(seedOf(census(home('acct-a', { parts: { ...READ_PARTS, installedPlugins: 'unreadable' } }), unreadable('acct-b'))))
        .toEqual({ kind: 'refused', refusal: 'no-homes-read' });
    });
  });

  describe('homePartsMeasured', () => {
    it('is true for a read home whose named parts are read or absent', () => {
      expect(homePartsMeasured(home('acct-a'), HOME_PLUGIN_PARTS)).toBe(true);
      expect(homePartsMeasured(home('acct-a', { parts: { ...READ_PARTS, settingsLocal: 'absent' } }), HOME_PLUGIN_PARTS)).toBe(true);
    });
    it('is false for an unreadable home whatever its parts say', () => {
      expect(homePartsMeasured(unreadable('acct-a'), HOME_PLUGIN_PARTS)).toBe(false);
      expect(homePartsMeasured(unreadable('acct-a'), [])).toBe(false);
    });
    it('is false when a named part is unreadable or malformed, true when only an unnamed part is', () => {
      const h = home('acct-a', { parts: { ...READ_PARTS, installedPlugins: 'malformed', marketplaces: 'unreadable' } });
      expect(homePartsMeasured(h, ['installedPlugins'])).toBe(false);
      expect(homePartsMeasured(h, ['marketplaces'])).toBe(false);
      expect(homePartsMeasured(h, ['settings', 'settingsLocal'])).toBe(true);
      expect(homePartsMeasured(h, [])).toBe(true);
    });
    it('HOME_PLUGIN_PARTS names the two settings files and the installed plugins', () => {
      expect([...HOME_PLUGIN_PARTS]).toEqual(['settings', 'settingsLocal', 'installedPlugins']);
    });
  });
});
