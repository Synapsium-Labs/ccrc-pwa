// Kit W1, Task A6: `ccd kit-homes --all`, the read-only census of what each rostered account home installs and enables.
// Every case runs the SHIPPED dispatcher in a fixture HOME (`runCcdDocs` contains it), never the live HOME. The verb prints
// ONE JSON line, the `CensusLine` of `shared/kit.ts`: names, versions, event names and fingerprints only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { makeCcdHarness, seedAccountsSh, ccdSource, ghContainedEnv, type CcdHarness } from './ccdWsHelpers.js';
import { parseOneLine, runCcdDocs } from './ccdDocsHelpers.js';
import { OWN_HOOK_FINGERPRINT } from '../src/kit/driftOf.js';
import { LAUNCH_HOOK_COMMAND } from '../src/continuity/launchProfile.js';
import { CENSUS_PARTS, type CensusHome, type CensusLine } from '../../shared/kit.js';

// Three fixture accounts: a full home, a home with a broken settings file and an unreadable skills directory, and a home
// whose directory does not exist.
const ROSTER = {
  version: 1,
  accounts: [
    { id: 'acct-a', label: 'acct-a', configDirSuffix: '.acct-a', exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' },
    { id: 'acct-b', label: 'acct-b', configDirSuffix: '.acct-b', exec: { kind: 'generated' }, homeAble: true, hue: 'violet', telemetry: 'anthropic' },
    { id: 'acct-c', label: 'acct-c', configDirSuffix: '.acct-c', exec: { kind: 'generated' }, homeAble: true, hue: 'blue', telemetry: 'anthropic' },
  ],
};

let h: CcdHarness;
const cleanups: (() => void)[] = [];
beforeEach(() => { h = makeCcdHarness('ccd-kit-homes-'); seedAccountsSh(h.home, ROSTER); });
afterEach(() => {
  for (const c of cleanups.splice(0)) c();
  h.cleanup();
});

const dirOf = (acct: string): string => path.join(h.home, `.${acct}`);
const put = (acct: string, rel: string, content: unknown): string => {
  const f = path.join(dirOf(acct), rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof content === 'string' ? content : JSON.stringify(content));
  return f;
};
const mkdir = (acct: string, rel: string): string => {
  const d = path.join(dirOf(acct), rel);
  fs.mkdirSync(d, { recursive: true });
  return d;
};
const census = (): { run: ReturnType<typeof runCcdDocs>; line: CensusLine } => {
  const run = runCcdDocs(h, ['kit-homes', '--all']);
  expect(run.code, run.stderr).toBe(0);
  return { run, line: parseOneLine(run) as unknown as CensusLine };
};
const homeOf = (line: CensusLine, acct: string): CensusHome => {
  const found = line.homes.find((x) => x.account === acct);
  expect(found, `${acct} is in the census`).toBeDefined();
  return found!;
};
const ALL_READ = Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'read'])) as Record<string, string>;

/** acct-a: two plugins in one marketplace, a loose skill and agent, one user MCP server, ccrc's own hook and a foreign one. */
function plantFullHome(): { pkgA: string; pkgB: string } {
  const pkgA = path.join(dirOf('acct-a'), 'plugins', 'cache', 'market-a', 'pkg-a', '1.0.0');
  const pkgB = path.join(dirOf('acct-a'), 'plugins', 'cache', 'market-a', 'pkg-b', '2.1.0');
  fs.mkdirSync(path.join(pkgA, 'skills', 'skill-two'), { recursive: true });
  fs.mkdirSync(path.join(pkgA, 'skills', 'skill-one'), { recursive: true });
  fs.mkdirSync(path.join(pkgA, 'agents'), { recursive: true });
  fs.writeFileSync(path.join(pkgA, 'agents', 'agent-one.md'), '# agent\n');
  fs.writeFileSync(path.join(pkgA, 'agents', 'notes.txt'), 'not an agent\n');
  fs.writeFileSync(path.join(pkgA, '.mcp.json'), JSON.stringify({ mcpServers: { 'mcp-one': { command: 'run-it', args: ['--x'], env: { TOKEN: 'KITCANARY1' } } } }));
  fs.mkdirSync(path.join(pkgA, 'hooks'), { recursive: true });
  fs.writeFileSync(path.join(pkgA, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo KITCANARY1' }] }], PreToolUse: [] } }));
  fs.mkdirSync(pkgB, { recursive: true });
  put('acct-a', 'settings.json', {
    enabledPlugins: { 'pkg-a@market-a': true, 'pkg-b@market-a': false },
    hooks: {
      SessionStart: [{ hooks: [{ type: 'command', command: LAUNCH_HOOK_COMMAND, timeout: 600 }] }],
      Stop: [{ matcher: '*', hooks: [{ type: 'command', command: 'echo KITCANARY2 foreign' }] }],
    },
  });
  put('acct-a', 'settings.local.json', { enabledPlugins: { 'pkg-b@market-a': true } });
  put('acct-a', 'plugins/installed_plugins.json', {
    version: 2,
    plugins: {
      'pkg-a@market-a': [{ scope: 'user', installPath: pkgA, version: '1.0.0' }],
      'pkg-b@market-a': [{ scope: 'user', installPath: pkgB, version: '2.1.0' }],
    },
  });
  put('acct-a', 'plugins/known_marketplaces.json', {
    'market-a': { source: { source: 'github', repo: 'org-a/market-a' }, installLocation: path.join(dirOf('acct-a'), 'plugins', 'marketplaces', 'market-a') },
    'market-b': { source: { source: 'git', url: 'https://user:KITCANARY3@host.example/org-a/repo-a.git?token=abc#frag' } },
  });
  fs.mkdirSync(path.join(dirOf('acct-a'), 'skills', 'loose-skill'), { recursive: true });
  put('acct-a', 'agents/loose-agent.md', '# loose agent\n');
  put('acct-a', '.claude.json', { mcpServers: { 'mcp-user': { command: 'c', env: { K: 'v' } } }, oauthAccount: { emailAddress: 'KITCANARY4' } });
  return { pkgA, pkgB };
}

const SHA12 = /^[0-9a-f]{12}$/;

describe('ccd kit-homes: the census of a full home', () => {
  it('answers the CensusLine for a full home, deep-equal, with ccrc\'s hook fingerprinted and not decided', () => {
    plantFullHome();
    const { line } = census();
    expect(line.v).toBe(1);
    expect(line.verb).toBe('kit-homes');
    expect(line.ok).toBe(true);
    expect(line.homes.map((x) => x.account)).toEqual(['acct-a', 'acct-b', 'acct-c']);
    const a = homeOf(line, 'acct-a');
    const foreignFp = a.hooks.find((x) => x.event === 'Stop')!.fingerprint;
    expect(foreignFp).toMatch(SHA12);
    expect(foreignFp).not.toBe(OWN_HOOK_FINGERPRINT);
    expect(a).toEqual({
      account: 'acct-a', state: 'read', detail: null, parts: ALL_READ,
      enabledPlugins: { 'pkg-a@market-a': true, 'pkg-b@market-a': true },
      installedPlugins: [
        { key: 'pkg-a@market-a', version: '1.0.0', parts: { skills: ['skill-one', 'skill-two'], agents: ['agent-one'], mcpServers: ['mcp-one'], hookEvents: ['PreToolUse', 'Stop'] } },
        { key: 'pkg-b@market-a', version: '2.1.0', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } },
      ],
      marketplaces: [
        { name: 'market-a', kind: 'github', location: 'org-a/market-a' },
        { name: 'market-b', kind: 'git', location: 'https://host.example/org-a/repo-a.git' },
      ],
      skills: ['loose-skill'], ccrcSkills: [], agents: ['loose-agent'], mcpServers: ['mcp-user'],
      hooks: [{ event: 'SessionStart', fingerprint: OWN_HOOK_FINGERPRINT }, { event: 'Stop', fingerprint: foreignFp }],
      mcpSignIns: { state: 'absent', hosts: [] },
    });
  });

  /** Plants the installed ccrc package: `kit/ccrc/<v>/skills/<name>/` for each name, and `current` naming <v>. */
  const V12 = '0123456789ab';
  const plantPackage = (skills: string[], version = V12): void => {
    const root = path.join(h.home, '.cc-sessions', 'kit', 'ccrc');
    fs.mkdirSync(path.join(root, version, 'skills'), { recursive: true });
    for (const s of skills) fs.mkdirSync(path.join(root, version, 'skills', s), { recursive: true });
    fs.writeFileSync(path.join(root, 'current'), `${version}\n`);
  };

  it('ccrcSkills names the home\'s skills the installed ccrc package holds (graphify too, ccrc-overlord never), and no others', () => {
    plantPackage(['ccrc-worker', 'graphify']);
    // A staged tree no longer decides anything: `ccrc-history` has one here, the package does not name it.
    fs.mkdirSync(path.join(h.home, '.cc-sessions', 'history-skill'), { recursive: true });
    for (const s of ['ccrc-worker', 'graphify', 'ccrc-overlord', 'ccrc-history', 'mine']) mkdir('acct-a', `skills/${s}`);
    const { line } = census();
    const a = homeOf(line, 'acct-a');
    expect(a.skills).toEqual(['ccrc-history', 'ccrc-overlord', 'ccrc-worker', 'graphify', 'mine']);
    expect(a.ccrcSkills).toEqual(['ccrc-worker', 'graphify']);
    expect(line.ccrcPackage).toEqual({ state: 'read', version: V12, skills: ['ccrc-worker', 'graphify'] });
    // An unreadable home (its directory is missing) answers an empty list, never an absent field.
    expect(homeOf(line, 'acct-c').ccrcSkills).toEqual([]);
  });

  it('no kit/ccrc/current: ccrcPackage is absent and no home has a ccrc skill, however it is named', () => {
    for (const s of ['ccrc-worker', 'graphify']) mkdir('acct-a', `skills/${s}`);
    fs.mkdirSync(path.join(h.home, '.cc-sessions', 'worker-skill'), { recursive: true });
    const { line } = census();
    expect(line.ccrcPackage).toEqual({ state: 'absent' });
    expect(homeOf(line, 'acct-a').skills).toEqual(['ccrc-worker', 'graphify']);
    expect(homeOf(line, 'acct-a').ccrcSkills).toEqual([]);
  });

  it('a current that is not 12 lowercase hex reads unreadable, never absent, and no home has a ccrc skill', () => {
    plantPackage(['ccrc-worker']);
    for (const bad of ['not-a-version\n', '0123456789AB\n', '', '0123456789abcdef\n']) {
      fs.writeFileSync(path.join(h.home, '.cc-sessions', 'kit', 'ccrc', 'current'), bad);
      mkdir('acct-a', 'skills/ccrc-worker');
      const { line } = census();
      expect(line.ccrcPackage, JSON.stringify(bad)).toEqual({ state: 'unreadable' });
      expect(homeOf(line, 'acct-a').ccrcSkills).toEqual([]);
    }
  });

  it('a current naming a version whose skills directory is missing reads unreadable', () => {
    plantPackage(['ccrc-worker']);
    fs.writeFileSync(path.join(h.home, '.cc-sessions', 'kit', 'ccrc', 'current'), 'ffffffffffff\n');
    mkdir('acct-a', 'skills/ccrc-worker');
    const { line } = census();
    expect(line.ccrcPackage).toEqual({ state: 'unreadable' });
    expect(homeOf(line, 'acct-a').ccrcSkills).toEqual([]);
  });

  it('ccrc\'s own hook, planted as the installer registers it, prints the fingerprint the drift decider compares', () => {
    put('acct-a', 'settings.json', { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'bash "$HOME/.cc-sessions/session-hook.sh"', timeout: 600 }] }] } });
    expect(homeOf(census().line, 'acct-a').hooks).toEqual([{ event: 'SessionStart', fingerprint: OWN_HOOK_FINGERPRINT }]);
  });

  it('a flat hook entry (no matcher group) and a hook with no command are still listed, fingerprinted by their command bytes', () => {
    put('acct-a', 'settings.json', { hooks: { Stop: [{ type: 'command', command: LAUNCH_HOOK_COMMAND }, { hooks: [{ type: 'prompt', prompt: 'p' }] }] } });
    const hooks = homeOf(census().line, 'acct-a').hooks;
    expect(hooks).toHaveLength(2);
    expect(hooks[0]).toEqual({ event: 'Stop', fingerprint: OWN_HOOK_FINGERPRINT });
    expect(hooks[1]!.fingerprint).toMatch(SHA12);
    expect(hooks[1]!.fingerprint).not.toBe(OWN_HOOK_FINGERPRINT);
  });

  it('settings.local.json overrides settings.json in enabledPlugins, and hooks of both files are listed', () => {
    put('acct-a', 'settings.json', { enabledPlugins: { 'pkg-a@market-a': true, 'pkg-b@market-a': true } });
    put('acct-a', 'settings.local.json', { enabledPlugins: { 'pkg-a@market-a': false }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'x' }] }] } });
    const a = homeOf(census().line, 'acct-a');
    expect(a.enabledPlugins).toEqual({ 'pkg-a@market-a': false, 'pkg-b@market-a': true });
    expect(a.hooks.map((x) => x.event)).toEqual(['Stop']);
  });

  it('a home with nothing in it is read, with every part absent and every list empty (absent is not unreadable)', () => {
    fs.mkdirSync(dirOf('acct-a'), { recursive: true });
    const a = homeOf(census().line, 'acct-a');
    expect(a).toEqual({
      account: 'acct-a', state: 'read', detail: null, parts: Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'absent'])),
      enabledPlugins: {}, installedPlugins: [], marketplaces: [], skills: [], ccrcSkills: [], agents: [], mcpServers: [], hooks: [],
      mcpSignIns: { state: 'absent', hosts: [] },
    });
  });
});

describe('ccd kit-homes: one part\'s failure never stops the others', () => {
  it('a non-JSON settings.json is settings: malformed, and the home\'s plugins and the other homes still list', () => {
    plantFullHome();
    const pkg = path.join(dirOf('acct-b'), 'plugins', 'cache', 'market-a', 'pkg-a', '1.0.0');
    fs.mkdirSync(path.join(pkg, 'skills', 'skill-one'), { recursive: true });
    put('acct-b', 'settings.json', 'this is { not json');
    put('acct-b', 'plugins/installed_plugins.json', { version: 2, plugins: { 'pkg-a@market-a': [{ scope: 'user', installPath: pkg, version: '1.0.0' }] } });
    const { line } = census();
    const b = homeOf(line, 'acct-b');
    expect(b.state).toBe('read');
    expect(b.parts.settings).toBe('malformed');
    expect(b.parts.installedPlugins).toBe('read');
    expect(b.parts.settingsLocal).toBe('absent');
    expect(b.enabledPlugins).toEqual({});
    expect(b.installedPlugins).toEqual([{ key: 'pkg-a@market-a', version: '1.0.0', parts: { skills: ['skill-one'], agents: [], mcpServers: [], hookEvents: [] } }]);
    expect(homeOf(line, 'acct-a').parts.settings).toBe('read');
  });

  it.each([
    ['settings.json', 'settings', '{"enabledPlugins":null}'],
    ['settings.json', 'settings', '{"enabledPlugins":false}'],
    ['settings.json', 'settings', '{"hooks":null}'],
    ['settings.json', 'settings', '{"hooks":{"Stop":[{"command":null}]}}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"plugins":{"p@m":{"version":null}}}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"plugins":{"p@m":{"installPath":null}}}'],
    ['plugins/installed_plugins.json', 'installedPlugins', 'null'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"plugins":null}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"version":null}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"version":"wrong"}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"version":2,"pkg-a@market-a":[]}'],
    ['.claude.json', 'userConfig', '{"mcpServers":null}'],
    ['.claude.json', 'userConfig', 'null'],
    ['settings.json', 'settings', '[1,2]'],
    ['settings.json', 'settings', '{"enabledPlugins":[true]}'],
    ['settings.json', 'settings', '{"enabledPlugins":{"odd@market-a":"yes"}}'],
    ['settings.json', 'settings', '{"enabledPlugins":{"odd@market-a":[]}}'],
    ['settings.local.json', 'settingsLocal', '{"enabledPlugins":{"odd@market-a":null}}'],
    ['settings.local.json', 'settingsLocal', '{"enabledPlugins":{"odd@market-a":1}}'],
    ['settings.json', 'settings', '{"hooks":{"Stop":"x"}}'],
    ['settings.local.json', 'settingsLocal', '"text"'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"plugins":[]}'],
    ['plugins/known_marketplaces.json', 'marketplaces', '{"m":{"source":null}}'],
    ['plugins/known_marketplaces.json', 'marketplaces', '{"m":{"source":{"source":"git","url":null}}}'],
    ['plugins/known_marketplaces.json', 'marketplaces', '{"m":{"source":{"source":false}}}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"plugins":{"p@m":[null]}}'],
    ['plugins/known_marketplaces.json', 'marketplaces', '[]'],
    ['plugins/known_marketplaces.json', 'marketplaces', '{"market-a":"x"}'],
    ['.claude.json', 'userConfig', '{"mcpServers":[1]}'],
    // Exactly ONE JSON document per file: two, or none, is malformed (I1: two documents used to make the home vanish).
    ['settings.json', 'settings', '{} {}'],
    ['settings.local.json', 'settingsLocal', '{"enabledPlugins":{}}\n{"enabledPlugins":{}}'],
    ['plugins/installed_plugins.json', 'installedPlugins', '{"plugins":{}} {"plugins":{}}'],
    ['plugins/known_marketplaces.json', 'marketplaces', '{} {}'],
    ['.claude.json', 'userConfig', '{"mcpServers":{}} {"mcpServers":{}}'],
    ['settings.json', 'settings', ''],
  ] as const)('%s holding %s is %s: malformed (JSON of the wrong shape, as well as no JSON)', (file, part, text) => {
    put('acct-a', file, text);
    const a = homeOf(census().line, 'acct-a');
    expect(a.parts[part]).toBe('malformed');
    expect(a.state).toBe('read');
  });

  it('a file holding two JSON documents leaves its home in the census, with its other parts read', () => {
    fs.mkdirSync(path.join(dirOf('acct-a'), 'skills', 'skill-x'), { recursive: true });
    put('acct-a', 'settings.json', '{} {}');
    const { line } = census();
    expect(line.homes.map((x) => x.account)).toEqual(['acct-a', 'acct-b', 'acct-c']);
    const a = homeOf(line, 'acct-a');
    expect(a).toMatchObject({ state: 'read', skills: ['skill-x'] });
    expect(a.parts).toMatchObject({ settings: 'malformed', skills: 'read' });
  });

  // Linux only: the forced failure is Linux's per-argument limit (E2BIG); macOS has none, so the assembly succeeds there. The
  // fallback's own code path is platform-neutral.
  it.skipIf(process.platform !== 'linux')('a home the census cannot assemble is that account\'s own answer, unreadable with census-failed, never silence', () => {
    // 5000 skill names of 40 characters make one jq argument past the kernel's per-argument limit: the assembly fails.
    const skills = path.join(dirOf('acct-b'), 'skills');
    fs.mkdirSync(skills, { recursive: true });
    for (let i = 0; i < 5000; i++) fs.mkdirSync(path.join(skills, `skill-${String(i).padStart(5, '0')}-${'x'.repeat(28)}`));
    plantFullHome();
    const { line } = census();
    expect(line.homes.map((x) => x.account)).toEqual(['acct-a', 'acct-b', 'acct-c']);
    expect(homeOf(line, 'acct-b')).toEqual({
      account: 'acct-b', state: 'unreadable', detail: 'census-failed', parts: Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'unreadable'])),
      enabledPlugins: {}, installedPlugins: [], marketplaces: [], skills: [], ccrcSkills: [], agents: [], mcpServers: [], hooks: [],
      mcpSignIns: { state: 'unreadable', hosts: [] },
    });
    expect(homeOf(line, 'acct-a').state).toBe('read');
  }, 60_000);

  it('a skills directory with no permissions is skills: unreadable, and agents still read', () => {
    fs.mkdirSync(path.join(dirOf('acct-b'), 'skills', 'hidden-skill'), { recursive: true });
    put('acct-b', 'agents/agent-b.md', '# a\n');
    const skills = path.join(dirOf('acct-b'), 'skills');
    fs.chmodSync(skills, 0o000);
    cleanups.push(() => { fs.chmodSync(skills, 0o755); });
    const b = homeOf(census().line, 'acct-b');
    expect(b.parts.skills).toBe('unreadable');
    expect(b.skills).toEqual([]);
    expect(b.parts.agents).toBe('read');
    expect(b.agents).toEqual(['agent-b']);
  });

  it('a plugins directory with no permissions makes both plugin parts unreadable, never absent', () => {
    put('acct-b', 'plugins/installed_plugins.json', { plugins: {} });
    const plugins = path.join(dirOf('acct-b'), 'plugins');
    fs.chmodSync(plugins, 0o000);
    cleanups.push(() => { fs.chmodSync(plugins, 0o755); });
    const b = homeOf(census().line, 'acct-b');
    expect(b.parts.installedPlugins).toBe('unreadable');
    expect(b.parts.marketplaces).toBe('unreadable');
  });

  it('a plugin whose install path is gone lists with parts: unreadable, and its neighbours still list', () => {
    plantFullHome();
    put('acct-a', 'plugins/installed_plugins.json', {
      plugins: {
        'gone@market-a': [{ scope: 'user', installPath: path.join(dirOf('acct-a'), 'plugins', 'cache', 'no-such-dir'), version: '3.0.0' }],
        'pkg-b@market-a': [{ scope: 'user', installPath: path.join(dirOf('acct-a'), 'plugins', 'cache', 'market-a', 'pkg-b', '2.1.0'), version: '2.1.0' }],
      },
    });
    const a = homeOf(census().line, 'acct-a');
    expect(a.parts.installedPlugins).toBe('read');
    expect(a.installedPlugins).toEqual([
      { key: 'gone@market-a', version: '3.0.0', parts: 'unreadable' },
      { key: 'pkg-b@market-a', version: '2.1.0', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } },
    ]);
  });

  it('refuses install paths outside the owning plugin root, including symlink escapes and the root itself', () => {
    const outside = mkdir('acct-a', 'outside');
    put('acct-a', 'outside/hooks/hooks.json', { hooks: { Stop: [] } });
    const plugins = mkdir('acct-a', 'plugins');
    fs.symlinkSync(outside, path.join(plugins, 'escape'));
    const inside = mkdir('acct-a', 'plugins/cache/good');
    put('acct-a', 'plugins/installed_plugins.json', { plugins: {
      'outside@market-a': { installPath: outside }, 'escape@market-a': { installPath: path.join(plugins, 'escape') },
      'root@market-a': { installPath: plugins }, 'good@market-a': { installPath: inside },
    } });
    const parts = homeOf(census().line, 'acct-a').installedPlugins;
    expect(parts.map((p) => [p.key, p.parts])).toEqual([
      ['escape@market-a', 'unreadable'], ['good@market-a', { skills: [], agents: [], mcpServers: [], hookEvents: [] }],
      ['outside@market-a', 'unreadable'], ['root@market-a', 'unreadable'],
    ]);
  });

  it('refuses a plugins root linked outside the owning config directory', () => {
    const outside = mkdir('acct-b', 'outside/plugins');
    const pkg = path.join(outside, 'cache', 'pkg');
    fs.mkdirSync(pkg, { recursive: true });
    const config = mkdir('acct-a', '.');
    fs.symlinkSync(outside, path.join(config, 'plugins'));
    fs.writeFileSync(path.join(outside, 'installed_plugins.json'), JSON.stringify({ plugins: { 'pkg@market-a': { installPath: pkg } } }));
    expect(homeOf(census().line, 'acct-a').installedPlugins).toEqual([{ key: 'pkg@market-a', version: '', parts: 'unreadable' }]);
  });

  it.skipIf(process.platform !== 'linux')('an oversized plugin part is unreadable, never silently dropped', () => {
    const pkg = mkdir('acct-a', 'plugins/cache/large');
    for (let i = 0; i < 1000; i++) fs.mkdirSync(path.join(pkg, 'skills', `skill-${i}-${'x'.repeat(145)}`), { recursive: true });
    put('acct-a', 'plugins/installed_plugins.json', { plugins: { 'large@market-a': { installPath: pkg } } });
    const a = homeOf(census().line, 'acct-a');
    expect(a.parts.installedPlugins === 'unreadable' || a.installedPlugins[0]?.parts === 'unreadable').toBe(true);
  }, 60_000);

  it('an empty install list does not list a plugin', () => {
    put('acct-a', 'plugins/installed_plugins.json', { plugins: { 'pkg-a@market-a': [] } });
    const a = homeOf(census().line, 'acct-a');
    expect(a.parts.installedPlugins).toBe('read');
    expect(a.installedPlugins).toEqual([]);
  });

  it('the older installed_plugins shape (one object per key) reads too', () => {
    const pkg = path.join(dirOf('acct-a'), 'plugins', 'cache', 'pkg-a');
    fs.mkdirSync(pkg, { recursive: true });
    put('acct-a', 'plugins/installed_plugins.json', { version: 1, plugins: { 'pkg-a@market-a': { version: '0.9.0', installPath: pkg } } });
    expect(homeOf(census().line, 'acct-a').installedPlugins).toEqual([
      { key: 'pkg-a@market-a', version: '0.9.0', parts: { skills: [], agents: [], mcpServers: [], hookEvents: [] } },
    ]);
  });

  it('an absent home is state: unreadable with a word for a detail, every part unreadable, and the others still read', () => {
    plantFullHome();
    const c = homeOf(census().line, 'acct-c');
    expect(c).toEqual({
      account: 'acct-c', state: 'unreadable', detail: 'config-dir-missing', parts: Object.fromEntries(CENSUS_PARTS.map((p) => [p, 'unreadable'])),
      enabledPlugins: {}, installedPlugins: [], marketplaces: [], skills: [], ccrcSkills: [], agents: [], mcpServers: [], hooks: [],
      mcpSignIns: { state: 'unreadable', hosts: [] },
    });
    expect(homeOf(census().line, 'acct-a').state).toBe('read');
  });

  it('a config directory with no permissions is state: unreadable, config-dir-unreadable', () => {
    const d = mkdir('acct-b', '.');
    fs.chmodSync(d, 0o000);
    cleanups.push(() => { fs.chmodSync(d, 0o755); });
    expect(homeOf(census().line, 'acct-b')).toMatchObject({ state: 'unreadable', detail: 'config-dir-unreadable' });
  });
});

describe('ccd kit-homes: a plugin manifest that declares hooks or MCP servers inline (spec 10 fails closed)', () => {
  /** acct-a with one plugin whose install directory holds the given manifest text (or none when `manifest` is null). */
  const plantPlugin = (manifest: string | null): void => {
    const pkg = mkdir('acct-a', 'plugins/cache/market-a/pkg-a/1.0.0');
    if (manifest !== null) {
      fs.mkdirSync(path.join(pkg, '.claude-plugin'), { recursive: true });
      fs.writeFileSync(path.join(pkg, '.claude-plugin', 'plugin.json'), manifest);
    }
    put('acct-a', 'plugins/installed_plugins.json', { version: 2, plugins: { 'pkg-a@market-a': [{ scope: 'user', installPath: pkg, version: '1.0.0' }] } });
  };
  const partsOf = (): unknown => homeOf(census().line, 'acct-a').installedPlugins[0]?.parts;

  it('an inline hooks object contributes its event names, merged with hooks/hooks.json and sorted, and an inline mcpServers its server names', () => {
    plantPlugin(JSON.stringify({ name: 'pkg-a', hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'echo KITCANARY7' }] }] }, mcpServers: { 'mcp-inline': { command: 'c', env: { T: 'KITCANARY7' } } } }));
    const pkg = path.join(dirOf('acct-a'), 'plugins/cache/market-a/pkg-a/1.0.0');
    fs.mkdirSync(path.join(pkg, 'hooks'), { recursive: true });
    fs.writeFileSync(path.join(pkg, 'hooks', 'hooks.json'), JSON.stringify({ hooks: { Stop: [] } }));
    const { run, line } = census();
    expect(homeOf(line, 'acct-a').installedPlugins[0]?.parts).toEqual({ skills: [], agents: [], mcpServers: ['mcp-inline'], hookEvents: ['Stop', 'UserPromptSubmit'] });
    expect(run.stdout).not.toContain('KITCANARY');
  });

  it('a hooks or mcpServers value that is not an inline object (a path, an array, a scalar) makes the plugin\'s parts unreadable', () => {
    for (const manifest of [{ hooks: './hooks/extra.json' }, { hooks: ['./a.json'] }, { mcpServers: './.mcp.json' }, { mcpServers: false }, { hooks: 7 }]) {
      plantPlugin(JSON.stringify(manifest));
      expect(partsOf(), JSON.stringify(manifest)).toBe('unreadable');
    }
  });

  it('a manifest that is not one JSON object makes the parts unreadable, and its text never prints', () => {
    for (const manifest of ['{oops KITCANARY7', '[]', '"KITCANARY7"', '{} {}']) {
      plantPlugin(manifest);
      const { run, line } = census();
      expect(homeOf(line, 'acct-a').installedPlugins[0]?.parts, manifest).toBe('unreadable');
      expect(run.stdout).not.toContain('KITCANARY');
    }
  });

  it.each([
    ['hooks/hooks.json', 'null'],
    ['hooks/hooks.json', '{"hooks":null}'],
    ['hooks/hooks.json', '{"Stop":[]}'],
    ['hooks/hooks.json', '{"hooks":{},"Stop":[]}'],
    ['hooks/hooks.json', '{"hooks":{"Stop":"wrong"}}'],
    ['hooks/hooks.json', '{"hooks":{"Stop":[null]}}'],
    ['hooks/hooks.json', '{"hooks":{"Stop":[{"hooks":null}]}}'],
    ['.mcp.json', '{"mcpServers":null}'],
  ])('wrong-shaped %s makes plugin parts unreadable', (file, text) => {
    plantPlugin(null);
    put('acct-a', `plugins/cache/market-a/pkg-a/1.0.0/${file}`, text);
    expect(partsOf()).toBe('unreadable');
  });

  it('a manifest hook event of the wrong shape is unreadable', () => {
    for (const hooks of [{ Stop: 'wrong' }, { Stop: [null] }, { Stop: [{ hooks: null }] }]) {
      plantPlugin(JSON.stringify({ hooks }));
      expect(partsOf()).toBe('unreadable');
    }
  });

  it.each([{ skills: './sk' }, { agents: './extra/' }, { commands: ['./c.md'] }, { skills: [] }, { commands: null }])(
    'a manifest that declares skills, agents or commands, which the census does not follow, makes the parts unreadable: %j', (manifest) => {
      plantPlugin(JSON.stringify({ name: 'pkg-a', ...manifest }));
      expect(partsOf()).toBe('unreadable');
    },
  );

  it.each(['hooks', 'mcpServers'])('a present null %s makes the plugin parts unreadable', (field) => {
    plantPlugin(JSON.stringify({ [field]: null }));
    expect(partsOf()).toBe('unreadable');
  });

  it('an absent manifest, absent declarations, and empty objects leave the parts measured', () => {
    const none = { skills: [], agents: [], mcpServers: [], hookEvents: [] };
    plantPlugin(null);
    expect(partsOf()).toEqual(none);
    plantPlugin(JSON.stringify({ name: 'pkg-a', version: '1.0.0' }));
    expect(partsOf()).toEqual(none);
    plantPlugin(JSON.stringify({ hooks: {}, mcpServers: {} }));
    expect(partsOf()).toEqual(none);
  });
});

describe('ccd kit-homes: hooks/hooks.json may carry a description beside hooks', () => {
  it('a plugin whose hooks/hooks.json holds description and hooks reads its hook events', () => {
    const pkg = mkdir('acct-a', 'plugins/cache/market-a/pkg-a/1.0.0');
    fs.mkdirSync(path.join(pkg, 'hooks'), { recursive: true });
    fs.writeFileSync(path.join(pkg, 'hooks', 'hooks.json'), JSON.stringify({ description: 'pkg-a hooks', hooks: { Stop: [] } }));
    put('acct-a', 'plugins/installed_plugins.json', { version: 2, plugins: { 'pkg-a@market-a': [{ scope: 'user', installPath: pkg, version: '1.0.0' }] } });
    expect(homeOf(census().line, 'acct-a').installedPlugins[0]?.parts).toEqual({ skills: [], agents: [], mcpServers: [], hookEvents: ['Stop'] });
  });
});

// The fail-closed arms of the helpers, each planted with a PATH shim directory inside the fixture HOME: a `base64` that fails,
// and a `jq` that fails only on one assembly's own arguments and otherwise runs the real jq found before the shim.
describe('ccd kit-homes: a failing tool inside a helper reads unreadable, never a half answer', () => {
  const realJq = ((): string => {
    for (const d of (process.env['PATH'] ?? '').split(':')) { const p = path.join(d, 'jq'); if (d !== '' && fs.existsSync(p)) return p; }
    throw new Error('jq is not on PATH');
  })();
  /** A shim directory with the named tools, the census run with it first on PATH. */
  const runWith = (tools: Record<string, string>): CensusLine => {
    const shim = path.join(h.home, 'shim-bin');
    fs.mkdirSync(shim, { recursive: true });
    for (const [name, body] of Object.entries(tools)) fs.writeFileSync(path.join(shim, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    const run = runCcdDocs(h, ['kit-homes', '--all'], { PATH: `${shim}:${process.env['PATH'] ?? ''}` });
    expect(run.code, run.stderr).toBe(0);
    return parseOneLine(run) as unknown as CensusLine;
  };
  /** A jq that fails when its arguments, joined by spaces, equal `args` or hold `has`, and otherwise is the real one. */
  const jqFailing = (cond: string): string => `${cond}\nexec ${JSON.stringify(realJq)} "$@"`;
  /** The home itself still read (a crash of the whole home answers `unreadable` with `census-failed`, which a part-level arm must beat). */
  const stillRead = (a: CensusHome): void => { expect(a.state).toBe('read'); expect(a.detail).toBeNull(); expect(a.parts.userConfig).toBe('absent'); };
  const plantHook = (): void => { put('acct-a', 'settings.json', { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo foreign' }] }] } }); };

  it('a control run with the shim directory holds no failure: the hook reads', () => {
    plantHook();
    const a = homeOf(runWith({ jq: jqFailing('case "$*" in *NEVER-MATCHES*) exit 1;; esac') }), 'acct-a');
    expect(a.parts.settings).toBe('read');
    expect(a.hooks).toHaveLength(1);
  });

  it('a failed per-hook fingerprint (base64 fails) makes the settings file unreadable, with no hooks', () => {
    plantHook();
    const a = homeOf(runWith({ base64: 'exit 1' }), 'acct-a');
    stillRead(a);
    expect(a.parts.settings).toBe('unreadable');
    expect(a.hooks).toEqual([]);
  });

  it('a failed final assembly of the settings value (jq --argjson hooks fails) makes the settings file unreadable', () => {
    plantHook();
    const a = homeOf(runWith({ jq: jqFailing('case "$*" in *--argjson\\ hooks*) exit 1;; esac') }), 'acct-a');
    stillRead(a);
    expect(a.parts.settings).toBe('unreadable');
    expect(a.hooks).toEqual([]);
    expect(a.enabledPlugins).toEqual({});
  });

  it('a failed final assembly of the plugin list (its closing jq -sc .) makes the installed plugins unreadable', () => {
    const pkg = mkdir('acct-a', 'plugins/cache/market-a/pkg-a/1.0.0');
    put('acct-a', 'plugins/installed_plugins.json', { version: 2, plugins: { 'pkg-a@market-a': [{ scope: 'user', installPath: pkg, version: '1.0.0' }] } });
    const a = homeOf(runWith({ jq: jqFailing('[ "$*" = "-sc ." ] && exit 1') }), 'acct-a');
    stillRead(a);
    expect(a.parts.installedPlugins).toBe('unreadable');
    expect(a.installedPlugins).toEqual([]);
  });
});

describe('ccd kit-homes: the default home keeps its user config beside it', () => {
  const DEFAULT_ROSTER = {
    version: 1,
    accounts: [{ id: 'acct-d', label: 'acct-d', configDirSuffix: '.claude', exec: { kind: 'upstream' }, homeAble: true, hue: 'cyan', telemetry: 'anthropic' }],
  };

  it('an account on $HOME/.claude reads its MCP server names from $HOME/.claude.json, not from inside the directory', () => {
    seedAccountsSh(h.home, DEFAULT_ROSTER);
    fs.mkdirSync(path.join(h.home, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(h.home, '.claude.json'), JSON.stringify({ mcpServers: { 'mcp-default': { command: 'c' } }, userID: 'KITCANARY4' }));
    // A decoy at the config-directory spelling: the default home never reads it.
    fs.writeFileSync(path.join(h.home, '.claude', '.claude.json'), JSON.stringify({ mcpServers: { 'mcp-decoy': {} } }));
    const { run, line } = census();
    const d = homeOf(line, 'acct-d');
    expect(d.parts.userConfig).toBe('read');
    expect(d.mcpServers).toEqual(['mcp-default']);
    expect(run.stdout).not.toContain('KITCANARY');
  });

  it('the default home with no $HOME/.claude.json is userConfig: absent, and a non-default home still reads inside its own directory', () => {
    seedAccountsSh(h.home, DEFAULT_ROSTER);
    fs.mkdirSync(path.join(h.home, '.claude'), { recursive: true });
    expect(homeOf(census().line, 'acct-d').parts.userConfig).toBe('absent');
    seedAccountsSh(h.home, ROSTER);
    fs.writeFileSync(path.join(h.home, '.claude.json'), JSON.stringify({ mcpServers: { 'mcp-top': {} } }));
    put('acct-a', '.claude.json', { mcpServers: { 'mcp-own': {} } });
    expect(homeOf(census().line, 'acct-a').mcpServers).toEqual(['mcp-own']);
  });
});

describe('ccd kit-homes: what never leaves ccd', () => {
  it('prints none of the five canaries: an MCP server\'s env, a foreign hook\'s command, a URL\'s password, the account block and the secret directory', () => {
    plantFullHome();
    const secrets = path.join(h.home, '.cc-secrets');
    fs.mkdirSync(secrets, { recursive: true });
    fs.writeFileSync(path.join(secrets, 'acct-a.env'), 'TOKEN=KITCANARY5\n');
    const { run } = census();
    expect(run.stdout).not.toContain('KITCANARY');
    expect(run.stderr).not.toContain('KITCANARY');
    // The controls: the same walk did read the files the canaries sit in.
    expect(run.stdout).toContain('mcp-one');
    expect(run.stdout).toContain('market-b');
    expect(run.stdout).toContain('mcp-user');
  });

  it('a marketplace location loses its userinfo, query and fragment', () => {
    put('acct-a', 'plugins/known_marketplaces.json', {
      m1: { source: { source: 'git', url: 'https://u:p@KITCANARY8@host.example/o/r.git' } },
      m2: { source: { source: 'url', url: 'https://host.example/m.json?sig=KITCANARY3#top' } },
      m3: { source: { source: 'git', url: 'https://u:pa#ss@host.example/o/r.git' } },
      m4: { source: { source: 'directory', path: '/srv/market-a' } },
      m5: { source: { source: 'git', url: 'git@host.example:o/r.git' } },
      m7: { source: { source: 'git', url: 'KITCANARY6@host.example:o/r.git' } },
      m6: { source: { source: 'somethingnew', url: 'https://tok@host.example/x' } },
      m8: { source: { source: 'git', url: 'ssh://git@host.example:22/org-a/r.git' } },
    });
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITCANARY');
    expect(homeOf(line, 'acct-a').marketplaces).toEqual([
      { name: 'm1', kind: 'git', location: 'https://host.example/o/r.git' },
      { name: 'm2', kind: 'url', location: 'https://host.example/m.json' },
      // An unencoded `#` ends the authority, so `u:pa` is the host and port: no host, blank (it was kept before the F1 rule).
      { name: 'm3', kind: 'git', location: '' },
      { name: 'm4', kind: 'directory', location: '' },
      { name: 'm5', kind: 'git', location: 'host.example:o/r.git' },
      { name: 'm6', kind: 'other', location: 'https://host.example/x' },
      { name: 'm7', kind: 'git', location: 'host.example:o/r.git' },
      { name: 'm8', kind: 'git', location: 'ssh://host.example:22/org-a/r.git' },
    ]);
  });

  it('never exposes credentials in ambiguous URL spellings', () => {
    const urls = ['https:/u:KITCANARY9@host.example/x', ' https://u:KITCANARY9@host.example/x',
      '\thttps://u:KITCANARY9@host.example/x', 'https:u:KITCANARY9@host.example/x',
      'user:KITCANARY9@host.example/path', 'https:\\\\u:KITCANARY9@host.example/x',
      'https:///u:KITCANARY9@host.example/x'];
    put('acct-a', 'plugins/known_marketplaces.json', Object.fromEntries(urls.map((url, i) => [`m${i}`, { source: { source: 'git', url } }])));
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITCANARY9');
    expect(homeOf(line, 'acct-a').marketplaces.map((m) => m.location)).toEqual(urls.map(() => ''));
  });

  it('text after a ? or # is never read as userinfo or host and never survives', () => {
    const urls = ['https://h?@x/KITCANARY11', 'https://h#@x/KITCANARY11', 'https://h?q=1@x/KITCANARY11', 'https://u:p@host.example/a/b?token=1#f'];
    put('acct-a', 'plugins/known_marketplaces.json', Object.fromEntries(urls.map((url, i) => [`m${i}`, { source: { source: 'git', url } }])));
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITCANARY11');
    expect(line).not.toContain('KITCANARY11');
    expect(homeOf(line, 'acct-a').marketplaces.map((m) => m.location)).toEqual(['', '', '', 'https://host.example/a/b']);
  });

  it('a scheme url with an at sign after the end of its authority is blank, and one inside the authority keeps its host', () => {
    const blank = ['https://KITCANARY12#@host.example/x', 'https://u:1234#KITCANARY12@host.example/x', 'https://TOKEN?@host.example/KITCANARY12',
      'https://user:12/KITCANARY12@host.example/o/r.git', 'https://user:/KITCANARY12@host.example/x', 'u@h?x:/KITCANARY12/K'];
    const keep: [string, string][] = [['https://u:p@host.example/a/b?token=1#f', 'https://host.example/a/b'],
      ['ssh://git@host.example:22/org-a/r.git', 'ssh://host.example:22/org-a/r.git']];
    const all = [...blank, ...keep.map(([u]) => u)];
    put('acct-a', 'plugins/known_marketplaces.json', Object.fromEntries(all.map((url, i) => [`m${i}`, { source: { source: 'git', url } }])));
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITCANARY12');
    expect(homeOf(line, 'acct-a').marketplaces.map((m) => m.location)).toEqual([...blank.map(() => ''), ...keep.map(([, e]) => e)]);
  });

  it('a directory marketplace retains only its name, not its relative location', () => {
    put('acct-a', 'plugins/known_marketplaces.json', { m1: { source: { source: 'directory', path: 'team@mirror/catalog' } } });
    expect(homeOf(census().line, 'acct-a').marketplaces).toEqual([{ name: 'm1', kind: 'directory', location: '' }]);
  });

  it.each([
    ['a file-kind source path', { source: 'file', path: '/KITCANARY6/mk/marketplace.json' }],
    ['a git url that is an absolute path', { source: 'git', url: '/KITCANARY6/r.git' }],
    ['a git file: url', { source: 'git', url: 'file:///KITCANARY6/r.git' }],
    ['a FILE: url in capitals', { source: 'git', url: 'FILE:///KITCANARY6/r.git' }],
    ['a compound git+file: url', { source: 'git', url: 'git+file:///KITCANARY6/r.git' }],
    ['a url starting ~', { source: 'url', url: '~/KITCANARY6' }],
    ['a url starting .', { source: 'url', url: './KITCANARY6/mk' }],
    ['a bare string source', '/KITCANARY6/mk'],
    // The scheme allowlist: a scheme off the named list is blank, whatever follows it.
    ['a file://localhost url (non-empty authority)', { source: 'git', url: 'file://localhost/KITCANARY6/r.git' }],
    ['a git+file://host url (compound, non-empty authority)', { source: 'git', url: 'git+file://host/KITCANARY6/r.git' }],
    ['a drive path spelled as a scheme url', { source: 'git', url: 'C://KITCANARY6/mk' }],
    ['a file+git scheme url', { source: 'git', url: 'file+git://host/KITCANARY6/r.git' }],
    // The host rule: a scheme url with no host after its userinfo is no remote url.
    ['an https url with an empty host after userinfo', { source: 'url', url: 'https://@/KITCANARY9/mk' }],
    ['an https url with an empty authority', { source: 'url', url: 'https:///KITCANARY9/mk' }],
    ['an ssh url with a user and an empty host', { source: 'url', url: 'ssh://u@/KITCANARY9/mk' }],
    // A real host: a host character (a letter or digit; a lone `[` is no host) before an optional :port. A bare port, a dot, a colon is no host.
    ['an https url with a user and a bare port', { source: 'url', url: 'https://u@:1/KITCANARY10/mk' }],
    ['an https url with a bare port', { source: 'url', url: 'https://:1/KITCANARY10/mk' }],
    ['an ssh url with a user and a lone colon', { source: 'url', url: 'ssh://u@:/KITCANARY10/mk' }],
    ['an https url whose host is a lone dot', { source: 'url', url: 'https://./KITCANARY10/mk' }],
    ['an https url with an at sign and a lone colon', { source: 'url', url: 'https://@:/KITCANARY10/mk' }],
    ['an https url whose host is a lone bracket', { source: 'url', url: 'https://[/KITCANARY10/mk' }],
    ['an https url with a user and a lone bracket host', { source: 'url', url: 'https://u@[/KITCANARY10/mk' }],
    ['a bare https scheme with nothing after it', { source: 'url', url: 'https://' }],
    // The host class and the port arm: a host holds no `:` beyond its port, a port is digits only.
    ['an https url whose port is letters', { source: 'url', url: 'https://h:abc/KITCANARY11/mk' }],
    ['an https url with two colons after the host', { source: 'url', url: 'https://h:1:2/KITCANARY11/mk' }],
    // The path-field blank: a location read from a path field is a path, whatever it looks like.
    ['a file source path that is a two-segment relative path', { source: 'file', path: 'KITCANARY6/secret' }],
    ['a file source path written as an https url', { source: 'file', path: 'https://host.example/KITCANARY6' }],
    ['a file source path written as an scp source', { source: 'file', path: 'user@host.example:KITCANARY6' }],
    // The owner/repo restriction: a git url field is never read as owner/repo.
    ['a git url that is a two-segment relative path', { source: 'git', url: 'KITCANARY6/secret' }],
    ['a url-kind url that is a two-segment relative path', { source: 'url', url: 'KITCANARY6/secret' }],
    // The dot guard: a bare string or a repo field starting with a dot is a path, not owner/repo.
    ['a bare string ./ path', './KITCANARY6'],
    ['a bare string ../ path', '../KITCANARY6'],
    ['a repo field ../ path', { source: 'github', repo: '../KITCANARY6' }],
    ['a repo field ./ path', { source: 'github', repo: './KITCANARY6' }],
  ] as const)('a local path is reported by name only, never its location: %s', (_label, source) => {
    put('acct-a', 'plugins/known_marketplaces.json', { m1: { source }, m2: { source: { source: 'git', url: 'https://host.example/org-a/r.git' } } });
    const { run, line } = census();
    for (const token of ['KITCANARY6', 'KITCANARY9', 'KITCANARY10', 'KITCANARY11']) {
      expect(run.stdout).not.toContain(token);
      expect(line).not.toContain(token);
    }
    const m = homeOf(line, 'acct-a').marketplaces;
    expect(m[0]!.name).toBe('m1');
    expect(m[0]!.location).toBe('');
    expect(m[1]).toEqual({ name: 'm2', kind: 'git', location: 'https://host.example/org-a/r.git' });
  });

  it.each([
    ['a several-plus compound scheme', 'git+ssh+file:///KITCANARY7/r.git'],
    ['a three-segment relative path', 'mk/KITCANARY7/marketplace.json'],
    ['a userless host:path', 'host.example:KITCANARY7/r'],
    ['a $HOME path', '$HOME/KITCANARY7'],
    ['a drive path', 'C:/Users/KITCANARY7/mk'],
  ] as const)('a location that is not a URL, an scp source or owner/repo fails closed: %s', (_label, url) => {
    put('acct-a', 'plugins/known_marketplaces.json', { m1: { source: { source: 'git', url } }, m2: { source: { source: 'github', repo: 'org-a/repo-a' } } });
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITCANARY7');
    const m = homeOf(line, 'acct-a').marketplaces;
    expect(m[0]!.location).toBe('');
    expect(m[1]).toEqual({ name: 'm2', kind: 'github', location: 'org-a/repo-a' });
  });

  it('a bare string source and a repo field keep a plain owner/repo, a scheme in any case keeps its url', () => {
    put('acct-a', 'plugins/known_marketplaces.json', {
      m1: { source: 'org-a/market-a' },
      m2: { source: { source: 'github', repo: 'org-a/market-b' } },
      m3: { source: { source: 'git', url: 'HTTPS://u:p@host.example/o/r.git' } },
      m4: { source: { source: 'git', url: 'git+ssh://git@host.example/o/r.git' } },
      m5: { source: { source: 'git', url: 'http://host.example/o/r.git' } },
      m6: { source: { source: 'git', url: 'git://host.example/o/r.git' } },
      m7: { source: { source: 'git', url: 'ssh://git@host.example/o/r.git' } },
      m8: { source: { source: 'git', url: 'git+https://host.example/o/r.git' } },
    });
    expect(homeOf(census().line, 'acct-a').marketplaces.map((m) => m.location)).toEqual([
      'org-a/market-a', 'org-a/market-b', 'HTTPS://host.example/o/r.git', 'git+ssh://host.example/o/r.git',
      'http://host.example/o/r.git', 'git://host.example/o/r.git', 'ssh://host.example/o/r.git', 'git+https://host.example/o/r.git']);
  });

  it('an scp-form location loses any userinfo before its @, a bare token included', () => {
    put('acct-a', 'plugins/known_marketplaces.json', { m1: { source: { source: 'git', url: 'KITCANARY6@host.example:org/repo' } } });
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITCANARY');
    expect(homeOf(line, 'acct-a').marketplaces).toEqual([{ name: 'm1', kind: 'git', location: 'host.example:org/repo' }]);
  });

  it('only a string leaves as a location or a version: an object value is malformed and its text never prints', () => {
    put('acct-a', 'plugins/known_marketplaces.json', { m1: { source: { source: 'git', url: { tok: 'KITOBJ1' } } } });
    put('acct-a', 'plugins/installed_plugins.json', { plugins: { 'pkg-a@market-a': [{ scope: 'user', version: { tok: 'KITOBJ2' }, installPath: '/nowhere' }] } });
    put('acct-b', 'plugins/known_marketplaces.json', { m2: { source: { source: 'github', repo: 7 } } });
    const { run, line } = census();
    expect(run.stdout).not.toContain('KITOBJ');
    const a = homeOf(line, 'acct-a');
    expect(a.parts).toMatchObject({ marketplaces: 'malformed', installedPlugins: 'malformed' });
    expect(a.marketplaces).toEqual([]);
    expect(a.installedPlugins).toEqual([]);
    expect(homeOf(line, 'acct-b').parts.marketplaces).toBe('malformed');
  });

  it('with several installs of one plugin the user-scope entry is read, else the first', () => {
    put('acct-a', 'plugins/installed_plugins.json', {
      version: 2,
      plugins: {
        'pkg-a@market-a': [{ scope: 'project', version: '9.9.9' }, { scope: 'user', version: '1.0.0' }, { scope: 'local', version: '5.0.0' }],
        'pkg-b@market-a': [{ scope: 'project', version: '3.0.0' }, { scope: 'local', version: '4.0.0' }],
      },
    });
    expect(homeOf(census().line, 'acct-a').installedPlugins.map((p) => [p.key, p.version])).toEqual([
      ['pkg-a@market-a', '1.0.0'], ['pkg-b@market-a', '3.0.0'],
    ]);
  });

  it('reads nothing of .claude.json but the MCP server names', () => {
    put('acct-a', '.claude.json', { mcpServers: { zeta: {}, alpha: {} }, projects: { '/p': { allowedTools: ['KITCANARY4'] } }, userID: 'KITCANARY4' });
    const { run, line } = census();
    expect(homeOf(line, 'acct-a').mcpServers).toEqual(['alpha', 'zeta']);
    expect(run.stdout).not.toContain('KITCANARY');
  });
});

// Kit W5 Task 9 (open choice 9, ruled): `mcpSignIns`, the one part read from a login file. Only the hosts on ccd's own
// remote-service list (`KIT_REMOTE_HOSTS`) whose entry holds a non-empty access token come out: never a token, a refresh token,
// a client secret, another host or a URL path. Every value planted here is made by the test, so a scan of the whole output for
// it cannot pass by accident.
describe('ccd kit-homes: mcpSignIns, the hosts a home is signed in to', () => {
  const fresh = (tag: string): string => `fixture-${tag}-${randomBytes(12).toString('hex')}`;
  const CRED = '.credentials.json';
  /** One `mcpOAuth` entry as Claude Code writes it, with values made fresh for this test. */
  const entry = (serverUrl: string, accessToken: string): Record<string, unknown> => ({
    serverName: 'svc-a', serverUrl, accessToken, refreshToken: fresh('refresh'), expiresAt: 1796000000000,
    clientId: fresh('client-id'), clientSecret: fresh('client-secret'),
  });
  const signInsOf = (acct = 'acct-a'): unknown => homeOf(census().line, acct).mcpSignIns;

  it('an Atlassian entry with a token is read with its host; an empty token, a missing token and a non-string token are not signed in', () => {
    put('acct-a', CRED, { mcpOAuth: { 'atlassian|k1': entry('https://mcp.atlassian.com/v1/sse', fresh('access')) } });
    put('acct-b', CRED, { mcpOAuth: {
      'atlassian|k2': entry('https://mcp.atlassian.com/v1/sse', ''),
      'figma|k3': { serverUrl: 'https://mcp.figma.com/mcp' },
      'figma|k4': { serverUrl: 'https://mcp.figma.com/mcp', accessToken: 42 },
    } });
    const { line } = census();
    expect(homeOf(line, 'acct-a').mcpSignIns).toEqual({ state: 'read', hosts: ['mcp.atlassian.com'] });
    expect(homeOf(line, 'acct-b').mcpSignIns).toEqual({ state: 'read', hosts: [] });
    // acct-c has no config directory at all: the home is unreadable, and so is its sign-in part.
    expect(homeOf(line, 'acct-c').mcpSignIns).toEqual({ state: 'unreadable', hosts: [] });
  });

  it('no file is absent; a file with no mcpOAuth, or a null one, is read with no hosts', () => {
    fs.mkdirSync(dirOf('acct-a'), { recursive: true });
    put('acct-b', CRED, { claudeAiOauth: { accessToken: fresh('access'), refreshToken: fresh('refresh') } });
    const { line } = census();
    expect(homeOf(line, 'acct-a').mcpSignIns).toEqual({ state: 'absent', hosts: [] });
    expect(homeOf(line, 'acct-b').mcpSignIns).toEqual({ state: 'read', hosts: [] });
    put('acct-b', CRED, { mcpOAuth: null });
    expect(signInsOf('acct-b')).toEqual({ state: 'read', hosts: [] });
  });

  it.each([
    ['not JSON', '{'],
    ['an array', '[]'],
    ['a string', '"x"'],
    ['a null document', 'null'],
    ['two documents', '{} {}'],
    ['an empty file', ''],
    ['mcpOAuth a string', JSON.stringify({ mcpOAuth: 'x' })],
    ['mcpOAuth an array', JSON.stringify({ mcpOAuth: [] })],
    ['an entry that is a string', JSON.stringify({ mcpOAuth: { 'atlassian|k1': 'x' } })],
    ['an entry that is null', JSON.stringify({ mcpOAuth: { 'atlassian|k1': null } })],
  ])('a file that is %s is malformed, with no hosts', (_name, text) => {
    put('acct-a', CRED, text);
    expect(signInsOf()).toEqual({ state: 'malformed', hosts: [] });
  });

  it('a file that cannot be read is unreadable, and the home\'s other parts still read', () => {
    const f = put('acct-a', CRED, { mcpOAuth: { 'atlassian|k1': entry('https://mcp.atlassian.com/v1/sse', fresh('access')) } });
    put('acct-a', 'agents/agent-a.md', '# a\n');
    fs.chmodSync(f, 0o000);
    cleanups.push(() => { fs.chmodSync(f, 0o600); });
    const a = homeOf(census().line, 'acct-a');
    expect(a.mcpSignIns).toEqual({ state: 'unreadable', hosts: [] });
    expect(a.agents).toEqual(['agent-a']);
  });

  it('a port and a path still give the host; http, userinfo, a look-alike host and a host off the list give nothing', () => {
    put('acct-a', CRED, { mcpOAuth: {
      a: entry('https://mcp.atlassian.com:443/v1/mcp', fresh('access')),
      b: entry('https://mcp.figma.com', fresh('access')),
      d: entry('https://mcp.atlassian.com.example.test/v1/sse', fresh('access')),
      f: entry('https://sub.mcp.figma.com/mcp', fresh('access')),
    } });
    // The `http://` entry and the userinfo entry each sit in a home of their own, with no other entry on a listed host, so
    // `hosts: []` there is red the moment the scheme rule or the no-userinfo rule loosens (review 4816 F2): in one home with
    // a valid Atlassian entry, the program's `unique` would hide a host either let through.
    put('acct-b', CRED, { mcpOAuth: { c: entry('http://mcp.atlassian.com/v1/sse', fresh('access')) } });
    // Userinfo before the host; the `@` is spliced in so the line holds no email-shaped text (topology-clean).
    put('acct-c', CRED, { mcpOAuth: { e: entry(`https://user${'@'}mcp.atlassian.com/v1/sse`, fresh('access')) } });
    const { line } = census();
    expect(homeOf(line, 'acct-a').mcpSignIns).toEqual({ state: 'read', hosts: ['mcp.atlassian.com', 'mcp.figma.com'] });
    expect(homeOf(line, 'acct-b').mcpSignIns, 'http://').toEqual({ state: 'read', hosts: [] });
    expect(homeOf(line, 'acct-c').mcpSignIns, 'userinfo').toEqual({ state: 'read', hosts: [] });
  });

  it('a host not on ccd\'s list never leaves the home: neither it nor its token is anywhere in stdout or stderr', () => {
    const offToken = fresh('access-off-list');
    put('acct-a', CRED, { mcpOAuth: {
      'atlassian|k1': entry('https://mcp.atlassian.com/v1/sse', fresh('access')),
      'private|k2': entry('https://private-host.example.test/mcp/path-segment', offToken),
    } });
    const { run, line } = census();
    // The scan first, so a leak is what fails here, not the shape assertion after it.
    for (const needle of ['private-host', 'example.test', 'path-segment', offToken, '/v1/sse']) {
      expect(run.stdout, needle).not.toContain(needle);
      expect(run.stderr, needle).not.toContain(needle);
    }
    expect(homeOf(line, 'acct-a').mcpSignIns).toEqual({ state: 'read', hosts: ['mcp.atlassian.com'] });
  });

  it('no token, refresh token, client id or client secret is anywhere in stdout or stderr, and the file is untouched', () => {
    const planted = {
      claudeAiOauth: { accessToken: fresh('access'), refreshToken: fresh('refresh'), expiresAt: 1796000000000, scopes: ['user:inference'] },
      mcpOAuth: {
        'atlassian|k1': entry('https://mcp.atlassian.com/v1/sse', fresh('access')),
        'figma|k2': entry('https://mcp.figma.com/mcp', fresh('access')),
        'private|k3': entry('https://private-host.example.test/mcp', fresh('access')),
      },
    };
    const f = put('acct-a', CRED, planted);
    const secrets: string[] = [];
    const collect = (v: unknown): void => {
      if (typeof v === 'string' && v.startsWith('fixture-')) secrets.push(v);
      else if (v !== null && typeof v === 'object') for (const x of Object.values(v)) collect(x);
    };
    collect(planted);
    expect(secrets.length).toBe(14);
    const bytes = fs.readFileSync(f);
    const before = fs.statSync(f);
    const { run, line } = census();
    // The scan first, so a leak is what fails here, not the shape assertion after it.
    for (const s of [...secrets, 'fixture-']) {
      expect(run.stdout, s).not.toContain(s);
      expect(run.stderr, s).not.toContain(s);
    }
    expect(homeOf(line, 'acct-a').mcpSignIns).toEqual({ state: 'read', hosts: ['mcp.atlassian.com', 'mcp.figma.com'] });
    const after = fs.statSync(f);
    expect(fs.readFileSync(f).equals(bytes)).toBe(true);
    expect(after.size).toBe(before.size);
    expect(after.mtimeMs).toBe(before.mtimeMs);
    expect(after.ctimeMs).toBe(before.ctimeMs);
    expect(after.mode).toBe(before.mode);
  });
});

describe('ccd kit-homes: the verb is read-only and takes exactly --all', () => {
  const snapshot = (dir: string): string[] => {
    const out: string[] = [];
    const walk = (d: string): void => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name);
        const st = fs.lstatSync(p);
        // The harness rewrites exactly this poison on each run; compare its bytes and mode, not its mtime.
        if (p === path.join(h.home, '.local', 'bin', 'gh')) out.push(`${p}\t${st.mode}\t${fs.readFileSync(p, 'base64')}`);
        else out.push(`${p}\t${st.mode}\t${st.size}\t${st.mtimeMs}`);
        if (e.isDirectory()) walk(p);
      }
    };
    walk(dir);
    return out.sort();
  };

  it('the snapshot detects writes under .local, including outside the harness bin', () => {
    const before = snapshot(h.home);
    const local = path.join(h.home, '.local', 'state');
    fs.mkdirSync(local, { recursive: true });
    fs.writeFileSync(path.join(local, 'changed'), 'x');
    expect(snapshot(h.home)).not.toEqual(before);
  });

  it('writes nothing anywhere under the fixture HOME (no file made, none changed)', () => {
    plantFullHome();
    // The harness's own create-if-absent stubs, planted exactly as `runCcdDocs` plants them, so the verb's first run is measured.
    ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true });
    const before = snapshot(h.home);
    census();
    expect(snapshot(h.home)).toEqual(before);
  });

  it.each([[[]], [['--list']], [['--all', 'x']], [['x', '--all']], [['--all', '--all']], [['-all']]] as const)(
    'ccd kit-homes %j is a usage die: rc 1 and an empty stdout', (args) => {
      const r = runCcdDocs(h, ['kit-homes', ...args]);
      expect(r.code).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toContain('usage: ccd kit-homes --all');
    },
  );

  it('ccd caps lists kit-homes and kit-homes-v1', () => {
    const r = runCcdDocs(h, ['caps']);
    expect(r.code, r.stderr).toBe(0);
    const words = r.stdout.split('\n');
    expect(words).toContain('kit-homes');
    expect(words).toContain('kit-homes-v1');
  });
});

// The body scan: the verb and its helpers, cut out of ccd/ccd as `ccd-limit-no-keys.test.ts` cuts bodies, hold no write and
// never name the secret directory. A function renamed or removed fails its "found" row, so the scan cannot go vacuous.
const GUARDED = ['cmd_kit_homes', '_kit_present', '_kit_json', '_kit_names', '_kit_settings', '_kit_plugin_parts', '_kit_plugins', '_kit_marketplaces', '_kit_home_unread', '_kit_ccrc_skills', '_kit_signins', '_kit_home'];
function body(src: string, name: string): string | null {
  const open = src.indexOf(`\n${name}() {`);
  if (open < 0) return null;
  const close = src.indexOf('\n}\n', open);
  return close < 0 ? null : src.slice(open, close + 3);
}
/** Code lines only: whole-line comments and trailing ` # …` comments are dropped, since they may name the forbidden words. */
const codeOf = (b: string): string => b.split('\n').filter((l) => !/^\s*#/.test(l)).map((l) => l.replace(/\s#\s.*$/, '')).join('\n');

describe('ccd kit-homes: the body scan', () => {
  const src = ccdSource();
  it.each(GUARDED)('%s is found, names no secret directory, redirects nowhere but /dev/null and runs no writer', (name) => {
    const b = body(src, name);
    expect(b, `${name} was not found in ccd/ccd`).not.toBeNull();
    expect(b!.length, `${name} is empty`).toBeGreaterThan(40);
    const code = codeOf(b!);
    expect(code).not.toMatch(/cc-secrets/);
    // A name is cut with parameter expansion, never a `basename` forked per file.
    if (name === '_kit_names') expect(code).not.toMatch(/\bbasename\b/);
    // Any `>` must be `>/dev/null` or `>&n` (a descriptor copy), never a file in a home.
    expect(code.replace(/\d?>\s*\/dev\/null/g, '').replace(/\d?>&\d/g, '')).not.toMatch(/>/);
    expect(code).not.toMatch(/(?<![\w-])(?:mv|cp|rm|touch|tee|mkdir|ln|chmod|dd|install|sed\s+-i)(?![\w-])/);
  });
});
