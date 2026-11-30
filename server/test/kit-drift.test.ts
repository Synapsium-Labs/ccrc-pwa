import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FLEET_ROLE_NAMES, FLEET_ROLES, type FleetRole } from '../../shared/fleetRoles.js';
import {
  KIT_CCRC_PACKAGE, KIT_REFUSALS, type CcrcPackageState, type CensusHome, type CensusPartState, type CensusPlugin, type KitDecision, type KitEntry,
  type KitPackageParts, type KitPinView,
} from '../../shared/kit.js';
import { userSourceLoads } from '../src/kit/decideKit.js';
import { driftOf, OWN_HOOK_FINGERPRINT, type DriftSession } from '../src/kit/driftOf.js';

/** A ccrc package the census read (its skills are the census home's `ccrcSkills`): the state under which today's homeOnly holds. */
const READ_PKG: CcrcPackageState = { state: 'read', version: '0123456789ab', skills: [] };
const EMPTY: KitPackageParts ={ skills: [], agents: [], mcpServers: [], hookEvents: [] };
const plugin = (key: string): CensusPlugin => ({ key, version: '1.0.0', parts: EMPTY });
const READ_PARTS = { settings: 'read', settingsLocal: 'read', installedPlugins: 'read', marketplaces: 'read', skills: 'read', agents: 'read', userConfig: 'read' } as const;
const home = (account: string, over: Partial<CensusHome> = {}): CensusHome => ({
  account, state: 'read', detail: null, parts: READ_PARTS, enabledPlugins: {}, installedPlugins: [], marketplaces: [],
  skills: [], agents: [], mcpServers: [], hooks: [], ...over,
});
const withPart = (account: string, part: keyof typeof READ_PARTS, state: CensusPartState, over: Partial<CensusHome> = {}): CensusHome =>
  home(account, { parts: { ...READ_PARTS, [part]: state }, ...over });
const censusOf = (...homes: CensusHome[]): ReadonlyMap<string, CensusHome> => new Map(homes.map((h) => [h.account, h]));
const entry = (name: string): KitEntry => ({ name, version: '1.0.0', builtin: false });
const ccrcEntry: KitEntry = { name: KIT_CCRC_PACKAGE, version: 'builtin', builtin: true };
const kitOf = (...names: string[]): KitDecision =>
  ({ kind: 'kit', kit: { entries: [ccrcEntry, ...names.map(entry)], digest: 'd' } });
const session = (role: DriftSession['role'] = 'worker', account: string | null = 'acct-a'): DriftSession =>
  ({ sessionId: 'sess-1', account, project: 'project-a', role });
const enabled = (...keys: string[]): Record<string, boolean> => Object.fromEntries(keys.map((k) => [k, true]));

const userRole = FLEET_ROLE_NAMES.find((r) => userSourceLoads(FLEET_ROLES[r].launchProfile)) as FleetRole;

describe('driftOf: measured rows', () => {
  it('same: the home loads exactly the kit\'s packages, and the built-in never reads missing', () => {
    const h = home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: enabled('pkg-a@market-a') });
    const row = driftOf(session(userRole), censusOf(h), () => kitOf('pkg-a@market-a'), true);
    expect(row).toMatchObject({ state: 'same', why: null, loadsNow: ['pkg-a@market-a'], missing: [], extra: [], userSourceLoads: true, role: userRole });
    expect(row.kit.map((e) => e.name)).toEqual([KIT_CCRC_PACKAGE, 'pkg-a@market-a']);
  });

  it('the built-in ccrc is never missing, even when the home loads nothing and the kit holds only it', () => {
    const row = driftOf(session(userRole), censusOf(home('acct-a')), () => kitOf(), true);
    expect(row.state).toBe('same');
    expect(row.missing).toEqual([]);
  });

  it('differs: missing and extra are both filled, and both lists are sorted', () => {
    const h = home('acct-a', {
      installedPlugins: [plugin('pkg-z@market-a'), plugin('pkg-e@market-a'), plugin('pkg-a@market-a')],
      enabledPlugins: enabled('pkg-z@market-a', 'pkg-e@market-a', 'pkg-a@market-a'),
    });
    const row = driftOf(session(userRole), censusOf(h), () => kitOf('pkg-a@market-a', 'pkg-y@market-a', 'pkg-b@market-a'), true);
    expect(row.state).toBe('differs');
    expect(row.loadsNow).toEqual(['pkg-a@market-a', 'pkg-e@market-a', 'pkg-z@market-a']);
    expect(row.missing).toEqual(['pkg-b@market-a', 'pkg-y@market-a']);
    expect(row.extra).toEqual(['pkg-e@market-a', 'pkg-z@market-a']);
  });

  it('only an extra differs; only a missing differs', () => {
    const extraOnly = home('acct-a', { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: enabled('pkg-a@market-a') });
    expect(driftOf(session(userRole), censusOf(extraOnly), () => kitOf(), true)).toMatchObject({ state: 'differs', missing: [], extra: ['pkg-a@market-a'] });
    expect(driftOf(session(userRole), censusOf(home('acct-a')), () => kitOf('pkg-a@market-a'), true)).toMatchObject({ state: 'differs', missing: ['pkg-a@market-a'], extra: [] });
  });

  it('loadsNow is the plugins installed AND enabled true: installed-but-off and enabled-but-absent do not load', () => {
    const h = home('acct-a', {
      installedPlugins: [plugin('pkg-a@market-a'), plugin('pkg-b@market-a')],
      enabledPlugins: { 'pkg-a@market-a': false, 'pkg-b@market-a': true, 'pkg-c@market-a': true },
    });
    const row = driftOf(session(userRole), censusOf(h), () => kitOf(), true);
    expect(row.loadsNow).toEqual(['pkg-b@market-a']);
  });

  it('the role gets its own kit: kitFor is asked for the session\'s role', () => {
    const asked: FleetRole[] = [];
    driftOf(session(userRole), censusOf(home('acct-a')), (r) => { asked.push(r); return kitOf(); }, true);
    expect(asked).toEqual([userRole]);
  });

  it('overlord: the user source is off, so it loads nothing from the home, whatever the home holds', () => {
    expect(userSourceLoads(FLEET_ROLES.overlord.launchProfile)).toBe(false);
    const h = home('acct-a', {
      installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: enabled('pkg-a@market-a'),
      skills: ['skill-a'], agents: ['agent-a'], mcpServers: ['mcp-a'], hooks: [{ event: 'Stop', fingerprint: 'abc' }],
    });
    const row = driftOf(session('overlord'), censusOf(h), () => kitOf(), true);
    expect(row).toMatchObject({
      state: 'same', loadsNow: [], missing: [], extra: [], userSourceLoads: false, role: 'overlord',
      homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 },
    });
    // a kit package the Overlord would get reads missing: nothing loads from its home.
    expect(driftOf(session('overlord'), censusOf(h), () => kitOf('pkg-a@market-a'), true))
      .toMatchObject({ state: 'differs', missing: ['pkg-a@market-a'], extra: [] });
  });

  it('overlord: a home whose parts did not read is still measured, since its launch never reads them', () => {
    const h = withPart('acct-a', 'settings', 'unreadable');
    expect(driftOf(session('overlord'), censusOf(h), () => kitOf(), true)).toMatchObject({ state: 'same', why: null });
    const h2 = home('acct-a', { state: 'unreadable', detail: 'unreadable', parts: { ...READ_PARTS, skills: 'unreadable', agents: 'malformed', userConfig: 'unreadable' } });
    expect(driftOf(session('overlord'), censusOf(h2), () => kitOf(), true)).toMatchObject({ state: 'same', why: null });
  });

  it('overlord: an account absent from the census is still account-not-in-census', () => {
    expect(driftOf(session('overlord', 'acct-x'), censusOf(home('acct-a')), () => kitOf(), true))
      .toMatchObject({ state: 'unmeasured', why: 'account-not-in-census' });
  });
});

describe('driftOf: homeOnly', () => {
  const rich = home('acct-a', {
    skills: ['skill-b', 'skill-a'], agents: ['agent-a'], mcpServers: ['mcp-b', 'mcp-a'],
    hooks: [
      { event: 'Stop', fingerprint: OWN_HOOK_FINGERPRINT }, { event: 'Stop', fingerprint: 'b' },
      { event: 'PreToolUse', fingerprint: 'c' },
    ],
  });

  it('lists the home\'s own skills, agents and MCP servers (sorted) and counts only the hooks that are not ccrc\'s', () => {
    const row = driftOf(session(userRole), censusOf(rich), () => kitOf(), true, READ_PKG);
    expect(row.homeOnly).toEqual({ skills: ['skill-a', 'skill-b'], agents: ['agent-a'], mcpServers: ['mcp-a', 'mcp-b'], foreignHooks: 2 });
  });

  it('homeOnly never changes the state: a home with its own skills and hooks and the kit\'s plugins is the same', () => {
    expect(driftOf(session(userRole), censusOf(rich), () => kitOf(), true).state).toBe('same');
  });

  it('OWN_HOOK_FINGERPRINT is 12 hex of the installer\'s command, and a hook with any other fingerprint is foreign', () => {
    expect(OWN_HOOK_FINGERPRINT).toMatch(/^[0-9a-f]{12}$/);
    expect(OWN_HOOK_FINGERPRINT).toBe(createHash('sha256').update('bash "$HOME/.cc-sessions/session-hook.sh"').digest('hex').slice(0, 12));
    const h = home('acct-a', { hooks: [{ event: 'Stop', fingerprint: OWN_HOOK_FINGERPRINT.toUpperCase() }, { event: 'Stop', fingerprint: '' }] });
    expect(driftOf(session(userRole), censusOf(h), () => kitOf(), true).homeOnly.foreignHooks).toBe(2);
  });

  describe('ccrc\'s own skills (K12: the ccrc package\'s, never the home\'s)', () => {
    const FIVE = ['ccrc-coordinator', 'ccrc-worker', 'ccrc-reviewer', 'ccrc-history', 'ccrc-linear'];
    const realistic = (over: Partial<CensusHome> = {}): CensusHome => home('acct-a', { skills: [...FIVE, 'skill-op'], ...over });

    it('a realistic home reads plain same, with the operator\'s one skill as the only home-only skill', () => {
      const row = driftOf(session(userRole), censusOf(realistic({ ccrcSkills: FIVE })), () => kitOf(), true, READ_PKG);
      expect(row.state).toBe('same');
      expect(row.homeOnly.skills).toEqual(['skill-op']);
      expect(row.ccrcPackage).toBe('read');
    });

    it('a home whose census sends no ccrcSkills, under a package that was read, reads every skill as home-only, and the row is measured', () => {
      const row = driftOf(session(userRole), censusOf(realistic()), () => kitOf(), true, READ_PKG);
      expect(row.state).toBe('same');
      expect(row.why).toBeNull();
      expect(row.homeOnly.skills).toEqual([...FIVE, 'skill-op'].sort());
    });

    // Review 4421 F4: an absent or unreadable ccrc package answers no ccrc skills, which must never read as "every ccrc skill is
    // home-only". The row says why instead.
    it.each([
      ['absent', { state: 'absent' }],
      ['unreadable', { state: 'unreadable' }],
      ['unmeasured', undefined],
    ] as const)('a ccrc package that is %s leaves the skills out of homeOnly and names why, though the home holds ccrc\'s skills', (word, pkg) => {
      const row = driftOf(session(userRole), censusOf(realistic()), () => kitOf(), true, pkg);
      expect(row.state).toBe('same');
      expect(row.ccrcPackage).toBe(word);
      expect(row.homeOnly.skills).toEqual([]);
      const rich2 = home('acct-a', { skills: [...FIVE, 'skill-op'], agents: ['agent-a'], mcpServers: ['mcp-a'], hooks: [{ event: 'Stop', fingerprint: 'b' }] });
      expect(driftOf(session(userRole), censusOf(rich2), () => kitOf(), true, pkg).homeOnly)
        .toEqual({ skills: [], agents: ['agent-a'], mcpServers: ['mcp-a'], foreignHooks: 1 });
    });

    it('an unmeasured row carries the package state too', () => {
      expect(driftOf(session(userRole, 'acct-x'), censusOf(), () => kitOf(), true, { state: 'unreadable' }).ccrcPackage).toBe('unreadable');
      expect(driftOf(session('unmeasured'), censusOf(), () => kitOf(), true, READ_PKG).ccrcPackage).toBe('read');
    });
  });

  describe('a live pin that holds loads nothing from the home', () => {
    const pinOf = (mode: 'shadow' | 'live', check: Extract<KitPinView, { state: 'pinned' }>['check']): KitPinView => ({
      state: 'pinned', check,
      pin: { mode, role: userRole, digest: 'a'.repeat(64), entries: [ccrcEntry], ccrcVersion: null, at: 1, record: 'ok', recordDetail: null },
    });
    const h = home('acct-a', {
      installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: enabled('pkg-a@market-a'),
      skills: ['skill-a'], agents: ['agent-a'], mcpServers: ['mcp-a'], hooks: [{ event: 'Stop', fingerprint: 'b' }],
    });
    const rowFor = (pin: KitPinView | undefined) => driftOf(session(userRole), censusOf(h), () => kitOf(), true, READ_PKG, pin);

    it('userSourceLoads is false, and loadsNow and homeOnly are empty', () => {
      expect(rowFor(pinOf('live', 'holds'))).toMatchObject({
        userSourceLoads: false, loadsNow: [], extra: [], state: 'same', homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 },
      });
    });

    it('a live pin that holds loads its kit: the kit\'s packages are loadsNow, none missing, the row reads same', () => {
      const withPkg = kitOf('pkg-b@market-a');
      const row = driftOf(session(userRole), censusOf(h), () => withPkg, true, READ_PKG, pinOf('live', 'holds'));
      expect(row).toMatchObject({ userSourceLoads: false, loadsNow: ['pkg-b@market-a'], missing: [], extra: [], state: 'same' });
    });

    it.each([
      ['a live pin whose check does not hold', pinOf('live', 'digest-differs')],
      ['a shadow pin that holds', pinOf('shadow', 'holds')],
      ['no pin view', undefined],
      ['no pin', { state: 'none' } as KitPinView],
      ['an unreadable pin', { state: 'unreadable', detail: 'd' } as KitPinView],
    ])('%s behaves as today', (_n, pin) => {
      expect(rowFor(pin)).toEqual(rowFor(undefined));
      expect(rowFor(pin)).toMatchObject({
        userSourceLoads: true, loadsNow: ['pkg-a@market-a'], homeOnly: { skills: ['skill-a'], agents: ['agent-a'], mcpServers: ['mcp-a'], foreignHooks: 1 },
      });
    });
  });

  it('a home with only ccrc\'s own hooks has no foreign hooks', () => {
    const h = home('acct-a', { hooks: [{ event: 'Stop', fingerprint: OWN_HOOK_FINGERPRINT }] });
    expect(driftOf(session(userRole), censusOf(h), () => kitOf(), true).homeOnly.foreignHooks).toBe(0);
  });
});

describe('driftOf: unmeasured', () => {
  const unmeasuredShape = {
    state: 'unmeasured', kit: [], loadsNow: [], missing: [], extra: [],
    homeOnly: { skills: [], agents: [], mcpServers: [], foreignHooks: 0 },
  };
  const rich = home('acct-a', {
    installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: enabled('pkg-a@market-a'), skills: ['skill-a'], hooks: [{ event: 'Stop', fingerprint: 'a' }],
  });

  it('not-seeded: nothing else is asked, whatever the role, account or home', () => {
    let asked = false;
    const row = driftOf(session('unmeasured', 'acct-x'), censusOf(), () => { asked = true; return kitOf(); }, false);
    expect(row).toMatchObject({ ...unmeasuredShape, why: 'not-seeded' });
    expect(asked).toBe(false);
  });

  it('role-unmeasured: the row names the role as unmeasured and loads nothing', () => {
    const row = driftOf(session('unmeasured'), censusOf(rich), () => kitOf(), true);
    expect(row).toMatchObject({ ...unmeasuredShape, why: 'role-unmeasured', role: 'unmeasured', userSourceLoads: false });
  });

  it('role-unmeasured comes before account-not-in-census', () => {
    expect(driftOf(session('unmeasured', 'acct-x'), censusOf(), () => kitOf(), true).why).toBe('role-unmeasured');
  });

  it('account-unmeasured: a session whose registry could not read its wrapper is its own word, never an account the census lacks', () => {
    const row = driftOf(session(userRole, null), censusOf(rich), () => kitOf(), true);
    expect(row).toMatchObject({ ...unmeasuredShape, why: 'account-unmeasured', account: null, role: userRole });
  });

  it('account-unmeasured comes after role-unmeasured and before account-not-in-census and kit-refused', () => {
    expect(driftOf(session('unmeasured', null), censusOf(rich), () => kitOf(), true).why).toBe('role-unmeasured');
    const refused: KitDecision = { kind: 'refused', refusal: 'unknown-package', packages: ['pkg-q@market-a'] };
    expect(driftOf(session(userRole, null), censusOf(), () => refused, true).why).toBe('account-unmeasured');
    // an empty-string account is a (wrong) account: it reads as one the census lacks, which is the fold the null removes
    expect(driftOf(session(userRole, ''), censusOf(rich), () => kitOf(), true).why).toBe('account-not-in-census');
  });

  it('account-not-in-census: an account the census did not list', () => {
    const row = driftOf(session(userRole, 'acct-x'), censusOf(rich), () => kitOf(), true);
    expect(row).toMatchObject({ ...unmeasuredShape, why: 'account-not-in-census', role: userRole });
  });

  it('account-not-in-census comes before kit-refused', () => {
    const refused: KitDecision = { kind: 'refused', refusal: 'unknown-package', packages: ['pkg-q@market-a'] };
    expect(driftOf(session(userRole, 'acct-x'), censusOf(rich), () => refused, true).why).toBe('account-not-in-census');
  });

  it('home-unread: the home itself is unreadable', () => {
    const h = home('acct-a', { state: 'unreadable', detail: 'unreadable' });
    expect(driftOf(session(userRole), censusOf(h), () => kitOf(), true)).toMatchObject({ ...unmeasuredShape, why: 'home-unread' });
  });

  for (const part of ['settings', 'settingsLocal', 'installedPlugins', 'skills', 'agents', 'userConfig'] as const) {
    for (const bad of ['unreadable', 'malformed'] as const) {
      it(`home-unread: the home's ${part} part is ${bad}`, () => {
        const h = withPart('acct-a', part, bad, { installedPlugins: [plugin('pkg-a@market-a')], enabledPlugins: enabled('pkg-a@market-a') });
        expect(driftOf(session(userRole), censusOf(h), () => kitOf('pkg-a@market-a'), true)).toMatchObject({ ...unmeasuredShape, why: 'home-unread' });
      });
    }
  }

  it('a part that is absent is measured: nothing is set there, and the row reads', () => {
    for (const part of ['settings', 'settingsLocal', 'installedPlugins', 'skills', 'agents', 'userConfig'] as const) {
      expect(driftOf(session(userRole), censusOf(withPart('acct-a', part, 'absent')), () => kitOf(), true)).toMatchObject({ state: 'same', why: null });
    }
  });

  it('the marketplaces part does not matter to a row: it reports nothing from it', () => {
    expect(driftOf(session(userRole), censusOf(withPart('acct-a', 'marketplaces', 'unreadable')), () => kitOf(), true).why).toBeNull();
  });

  it('home-unread comes before kit-refused', () => {
    const refused: KitDecision = { kind: 'refused', refusal: 'unknown-package', packages: [] };
    const h = home('acct-a', { state: 'unreadable', detail: 'unreadable' });
    expect(driftOf(session(userRole), censusOf(h), () => refused, true).why).toBe('home-unread');
  });

  for (const refusal of KIT_REFUSALS) {
    it(`kit-refused:${refusal}: the decider's refusal word is carried, with no guessed set`, () => {
      const refused: KitDecision = { kind: 'refused', refusal, packages: ['pkg-q@market-a'] };
      const row = driftOf(session(userRole), censusOf(rich), () => refused, true);
      expect(row).toMatchObject({ ...unmeasuredShape, why: `kit-refused:${refusal}`, userSourceLoads: true });
    });
  }

  it('an unmeasured row keeps its identity: session, account, project', () => {
    const row = driftOf(session(userRole, 'acct-x'), censusOf(), () => kitOf(), true);
    expect(row).toMatchObject({ sessionId: 'sess-1', account: 'acct-x', project: 'project-a' });
  });
});
