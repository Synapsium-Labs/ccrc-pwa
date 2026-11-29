import { describe, expect, it } from 'vitest';
import { FLEET_ROLE_NAMES } from '../../shared/fleetRoles.js';
import type { CensusHome, CensusLine, CensusPlugin, KitPackageParts } from '../../shared/kit.js';
import { compareVersions, seedOf, type SeedPlan } from '../src/kit/seedOf.js';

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
    // one of two read homes is exactly half (no majority); with the unreadable homes counted it would still fail,
    // so the other direction: two of three read homes is a majority even beside two unreadable homes.
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: { 'pkg-a@market-a': true } }),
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

  it('compareVersions: numeric parts, missing parts as zero, string order when a part is not an integer', () => {
    expect(compareVersions('1.10.0', '1.9.2')).toBe(1);
    expect(compareVersions('1.9.2', '1.10.0')).toBe(-1);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.0.0-beta', '1.0.0-alpha')).toBe(1);
    expect(compareVersions('abc', '1.0.0')).toBe(1);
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

  it('a home whose parts are unreadable contributes none; another home at the same version supplies them', () => {
    const parts: KitPackageParts = { skills: ['s-a'], agents: [], mcpServers: [], hookEvents: [] };
    const p = plan(census(
      home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', 'unreadable')] }),
      home('acct-b', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', parts)] }),
    ));
    expect(p.packages[0]?.parts).toEqual(parts);
  });

  it('when no home reads the parts, the package is still seeded with empty parts', () => {
    const p = plan(census(home('acct-a', { installedPlugins: [plugin('pkg-a@market-a', '1.0.0', 'unreadable')] })));
    expect(p.packages).toHaveLength(1);
    expect(p.packages[0]?.parts).toEqual(EMPTY);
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
    expect(p.majority).toEqual(['pkg-bare']);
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

  it('zero read homes is refused, with or without unreadable homes', () => {
    expect(seedOf(census())).toEqual({ kind: 'refused', refusal: 'no-homes-read' });
    expect(seedOf(census(unreadable('acct-a'), unreadable('acct-b')))).toEqual({ kind: 'refused', refusal: 'no-homes-read' });
  });
});
