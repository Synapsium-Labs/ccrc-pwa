// Doctor's `overlord-mods` check (Overlord W1 sandbox, Task 7; plan `w1-sandbox.md` question 6, W0-19 and W0b; spec
// §3.6's deny-set note: an installed mod can approve a call the launch profile denies, so doctor checks every account that
// can serve the Overlord). Every rostered home's settings (`settings.json`, and `settings.local.json` where present) and
// its installed plugins are read; an enabled plugin, an installed plugin or a hook that is not ccrc's is a mod. The level
// is the ruled one: FAIL only for an account that can serve the Overlord while a `profiledigest` stands, WARN on every
// other account and while none stands, and a clean home prints nothing of its own. Fixture HOMEs only (`healthy()`).
import { describe, expect, it } from 'vitest';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { launchRowOf } from '../src/continuity/launchProfile.js';
import {
  BASH, CCRC_SRC, CHECKS_SRC, UPSTREAM, doctorEnv, healthy, installDoctorHooks, plantHookRegistration, registrationHooks, shq,
  writeCcrcEnv, writeRoster, type RosterEntry,
} from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const LANE_A: RosterEntry = { id: 'lane-a', exec: { kind: 'generated' }, telemetry: 'anthropic' } as RosterEntry;
const LANE_B: RosterEntry = { id: 'lane-b', exec: { kind: 'generated' }, telemetry: 'anthropic' } as RosterEntry;

/** A healthy box with three rostered homes (`.claude`, `.lane-a`, `.lane-b`), each registering ccrc's hook and nothing else. */
function box(prefix: string): string {
  const home = healthy(prefix);
  writeRoster(home, [UPSTREAM, LANE_A, LANE_B]);
  plantHookRegistration(home, '.lane-a');
  plantHookRegistration(home, '.lane-b');
  return home;
}
function settings(home: string, suffix: string, file = 'settings.json'): Record<string, any> {
  try { return JSON.parse(readFileSync(join(home, suffix, file), 'utf8')) as Record<string, any>; } catch { return {}; }
}
function edit(home: string, suffix: string, f: (s: Record<string, any>) => void, file = 'settings.json'): void {
  const s = settings(home, suffix, file);
  f(s);
  writeFileSync(join(home, suffix, file), JSON.stringify(s));
}
/** A registry row designated as the Overlord: `profiledigest` standing, its account `wrapper`, and optionally a pool set. */
function designate(home: string, wrapper: string, o: { poolset?: boolean } = {}): void {
  const reg = join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  writeFileSync(join(reg, `${wrapper}-overlord.wrapper`), `${wrapper}\n`);
  writeFileSync(join(reg, `${wrapper}-overlord.profiledigest`), `${'a'.repeat(64)}\n`);
  if (o.poolset) writeFileSync(join(reg, `${wrapper}-overlord.poolset`), 'pool-a\n');
}
function check(home: string): { lines: string[]; code: number } {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n_check_overlord-mods`],
    { env: doctorEnv(home), encoding: 'utf8', timeout: 30_000 });
  return { lines: (r.stdout ?? '').split('\n').filter((l) => l !== ''), code: r.status ?? -1 };
}
const verdicts = (r: { lines: string[] }): string[] => r.lines.filter((l) => /^(PASS|WARN|FAIL|SKIP) overlord-mods: /.test(l));

describe('overlord-mods: what a mod is', () => {
  it('a clean box PASSes, naming the homes it read, with no remedy line', () => {
    const r = check(box('ccrc-doctor-om-clean-'));
    expect(r.lines).toStrictEqual(["PASS overlord-mods: 3/3 rostered homes carry no plugin and no hook but ccrc's"]);
    expect(r.code).toBe(0);
  });
  it.each([
    ['an enabled plugin', (h: string) => edit(h, '.lane-a', (s) => { s.enabledPlugins = { 'their-plugin@market': true, 'off@market': false }; }), 'plugin their-plugin@market'],
    ['an installed plugin', (h: string) => { mkdirSync(join(h, '.lane-a', 'plugins'), { recursive: true }); writeFileSync(join(h, '.lane-a', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'kept@market': [] } })); }, 'installed plugin kept@market'],
    ['a foreign hook on PermissionRequest', (h: string) => edit(h, '.lane-a', (s) => { s.hooks.PermissionRequest = [{ hooks: [{ type: 'command', command: 'bash "$HOME/bin/approve.sh"' }] }]; }), 'hook on PermissionRequest'],
    ['a foreign hook on PreToolUse, beside ccrc\'s own', (h: string) => edit(h, '.lane-a', (s) => { s.hooks.PreToolUse[0].hooks.push({ type: 'command', command: 'bash "$HOME/bin/approve.sh"' }); }), 'hook on PreToolUse'],
    ['a hook in settings.local.json', (h: string) => edit(h, '.lane-a', (s) => { s.hooks = { Stop: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] }; }, 'settings.local.json'), 'hook on Stop'],
  ] as const)('%s is a WARN while no profiledigest stands, naming the account and the mod, never the command', (_n, plant, said) => {
    const home = box('ccrc-doctor-om-warn-');
    plant(home);
    const r = check(home);
    expect(verdicts(r)).toHaveLength(1);
    expect(verdicts(r)[0]).toMatch(/^WARN overlord-mods: /);
    expect(verdicts(r)[0]).toContain(`lane-a: ${said}`);
    expect(r.lines.join('\n')).not.toContain('approve.sh');
    expect(r.lines[1]).toMatch(/^ {2}remedy: .*disable or remove/);
    expect(r.code).toBe(2);
  });
  it("ccrc's own hook on every event passes (the delegation-hooks reader, one definition)", () => {
    const r = check(box('ccrc-doctor-om-own-'));
    expect(verdicts(r)[0]).toMatch(/^PASS /);
  });
  it('a flat hook entry with no hooks array is seen (fix round 1 F6)', () => {
    const home = box('ccrc-doctor-om-flat-');
    edit(home, '.lane-a', (s) => { s.hooks.Notification = [{ type: 'command', command: 'bash "$HOME/bin/approve.sh"' }]; });
    const r = check(home);
    expect(verdicts(r)[0]).toMatch(/^WARN /);
    expect(verdicts(r)[0]).toContain('lane-a: hook on Notification');
    expect(r.lines.join('\n')).not.toContain('approve.sh');
  });
  it('an empty settings file reads could not be read, never a pass (fix round 1 F6)', () => {
    const home = box('ccrc-doctor-om-empty-');
    writeFileSync(join(home, '.lane-a', 'settings.local.json'), '');
    const r = check(home);
    expect(verdicts(r)[0]).toMatch(/^WARN /);
    expect(verdicts(r)[0]).toContain('lane-a: settings.local.json could not be read');
  });
  it('an unreadable settings file is its own line, never a pass', () => {
    const home = box('ccrc-doctor-om-unread-');
    writeFileSync(join(home, '.lane-a', 'settings.json'), '{ not json');
    const r = check(home);
    expect(verdicts(r)[0]).toMatch(/^WARN /);
    expect(verdicts(r)[0]).toContain('lane-a: settings.json could not be read');
  });
  it('an unreadable installed-plugins file is its own line, never a pass', () => {
    const home = box('ccrc-doctor-om-unread-plugins-');
    mkdirSync(join(home, '.lane-a', 'plugins'), { recursive: true });
    const f = join(home, '.lane-a', 'plugins', 'installed_plugins.json');
    writeFileSync(f, '{}');
    chmodSync(f, 0o000);
    try {
      const r = check(home);
      expect(verdicts(r)[0]).toContain('lane-a: plugins/installed_plugins.json could not be read');
    } finally { chmodSync(f, 0o600); }
  });
});

describe('overlord-mods: the scope (ruled, fix round 2)', () => {
  const plugin = (h: string, suffix: string): void => edit(h, suffix, (s) => { s.enabledPlugins = { 'p@m': true }; });
  it('FAILs on the designated account while a profiledigest stands, and WARNs on the others', () => {
    const home = box('ccrc-doctor-om-fail-');
    plugin(home, '.lane-a'); plugin(home, '.lane-b');
    designate(home, 'lane-a');
    const r = check(home);
    const v = verdicts(r);
    expect(v).toHaveLength(2);
    expect(v[0]).toMatch(/^FAIL overlord-mods: .*lane-a: plugin p@m/);
    expect(v[0]).not.toContain('lane-b');
    expect(v[1]).toMatch(/^WARN overlord-mods: .*lane-b: plugin p@m/);
    expect(r.code).toBe(1);
  });
  it('a clean designated account passes while another account carries a mod (a WARN)', () => {
    const home = box('ccrc-doctor-om-clean-des-');
    plugin(home, '.lane-b');
    designate(home, 'lane-a');
    const r = check(home);
    expect(verdicts(r).map((l) => l.split(':')[0])).toStrictEqual(['WARN overlord-mods']);
    expect(r.code).toBe(2);
  });
  /** A `ccd` whose `pool-answer --account` serves `lane-a` only, recording each ask. */
  const poolAnswers = (home: string): string => {
    const log = join(home, 'pool-asks');
    writeFileSync(join(home, '.local', 'bin', 'ccd'), `#!/bin/sh\necho "$*" >> ${shq(log)}\n`
      + 'case "$5" in lane-a) v=serve ;; *) v=mismatch ;; esac\n'
      + 'echo "pool-answer side=set:pool-a verdict=$v pool-side=set pool-state=named:pool-a crossing=none account=$5"\n', { mode: 0o755 });
    return log;
  };
  it('a designated row with a pool set FAILs only the accounts ccd pool-answer says serve it (fix round 1 F6)', () => {
    const home = box('ccrc-doctor-om-poolset-');
    plugin(home, '.lane-a'); plugin(home, '.lane-b');
    designate(home, 'lane-b', { poolset: true });
    const log = poolAnswers(home);
    const r = check(home);
    const v = verdicts(r);
    expect(v).toHaveLength(2);
    expect(v[0]).toMatch(/^FAIL overlord-mods: .*lane-a: plugin p@m/);
    expect(v[0]).not.toContain('lane-b');
    expect(v[1]).toMatch(/^WARN overlord-mods: .*lane-b: plugin p@m/);
    // Only the pool asks: the check also asks `ccd caps` once, for the launch census (Kit W3 PR B), which this stub does not list.
    expect(readFileSync(log, 'utf8').split('\n').filter((l) => l.startsWith('pool-answer')).sort())
      .toStrictEqual(['claude', 'lane-a', 'lane-b'].map((a) => `pool-answer --session lane-b-overlord --account ${a}`));
  });
  it('a pool-answer that is neither serve nor mismatch (an unreadable projection, an older ccd) reads every account', () => {
    const home = box('ccrc-doctor-om-poolset-unmeas-');
    plugin(home, '.lane-b');
    designate(home, 'lane-a', { poolset: true });
    writeFileSync(join(home, '.local', 'bin', 'ccd'), '#!/bin/sh\necho "usage: ccd pool-answer --session <id>" >&2; exit 2\n', { mode: 0o755 });
    const r = check(home);
    expect(verdicts(r)[0]).toMatch(/^FAIL overlord-mods: .*lane-b: plugin p@m/);
  });
  it('an unreadable settings file on the designated account FAILs', () => {
    const home = box('ccrc-doctor-om-unread-des-');
    writeFileSync(join(home, '.lane-a', 'settings.json'), '[');
    designate(home, 'lane-a');
    expect(verdicts(check(home))[0]).toMatch(/^FAIL overlord-mods: .*lane-a: settings.json could not be read/);
  });
  it('a server box SKIPs', () => {
    const home = box('ccrc-doctor-om-server-');
    plugin(home, '.lane-a');
    writeCcrcEnv(home, 'CCRC_ROLE=server\n');
    const r = check(home);
    expect(verdicts(r)[0]).toMatch(/^SKIP overlord-mods: this box records CCRC_ROLE=server/);
    expect(r.code).toBe(3);
  });
});

// Kit W3 PR B (plan 2026-12-01-kit-w3-launch-reads, Task 2): a designated row whose pin reads LIVE in ccd's launch census loads
// its kit, not its home, so `overlord-mods` reads its launch settings file and its packages instead of its account's home.
describe('overlord-mods: what a live kit launch loads (Kit W3 PR B)', () => {
  const plugin = (h: string, suffix: string): void => edit(h, suffix, (s) => { s.enabledPlugins = { 'p@m': true }; });
  const ID = 'lane-a-overlord';
  type Launch = { id: string; record?: string | null; entries?: { name: string; version: string }[]; state?: string };
  /** A `ccd` that lists `kit-launches-v1` (or not) and answers the census with these launches, recording each ask. */
  const census = (home: string, launches: Launch[], o: { cap?: boolean; broken?: boolean } = {}): string => {
    const log = join(home, 'ccd-asks');
    const line = JSON.stringify({ v: 1, verb: 'kit-launches', ok: true, launches: launches.map((l) => ({
      id: l.id, entries: l.entries ?? [{ name: 'ccrc', version: 'builtin' }], record: l.record ?? null,
      settings: { state: l.state ?? 'read', hooks: [], statusLine: true, envKeys: 0 } })) });
    writeFileSync(join(home, '.local', 'bin', 'ccd'), `#!/bin/sh\necho "$*" >> ${shq(log)}\ncase "$1" in\n`
      + `  caps) ${o.cap === false ? ':' : "echo kit-launches; echo kit-launches-v1"} ;;\n`
      + `  kit-launches) ${o.broken === true ? 'echo nope; exit 1' : `printf '%s\\n' ${shq(line)}`} ;;\n  *) exit 2 ;;\nesac\n`, { mode: 0o755 });
    return log;
  };
  /** The launch's own settings file, `$REG/kit/run/<id>.settings.json`; ccrc's own hooks unless told otherwise. */
  const launchSettings = (home: string, s: Record<string, unknown> = { hooks: registrationHooks(), env: { K: 'secret-value' } }): string => {
    const d = join(home, '.cc-sessions', 'kit', 'run');
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, `${ID}.settings.json`), JSON.stringify(s));
    return join(d, `${ID}.settings.json`);
  };

  it('a live Overlord whose launch is clean PASSes although its home carries a mod (the home does not load); the mod is a WARN', () => {
    const home = box('ccrc-doctor-om-kit-clean-');
    plugin(home, '.lane-a');
    designate(home, 'lane-a');
    census(home, [{ id: ID }]);
    launchSettings(home);
    const r = check(home);
    expect(verdicts(r)).toStrictEqual([expect.stringMatching(/^WARN overlord-mods: .*lane-a: plugin p@m/)]);
    expect(r.code).toBe(2);
  });

  it('with every home clean too, the PASS names the live launch it read', () => {
    const home = box('ccrc-doctor-om-kit-pass-');
    designate(home, 'lane-a');
    census(home, [{ id: ID }]);
    launchSettings(home);
    expect(check(home).lines).toStrictEqual([
      "PASS overlord-mods: 3/3 rostered homes carry no plugin and no hook but ccrc's; 1 live Overlord kit launch(es) load no plugin and no hook but ccrc's"]);
  });

  it("the Overlord's own profile, as PR A composes its launch (its surface hooks and status line kept), reads as ccrc's own and PASSes", () => {
    const home = box('ccrc-doctor-om-kit-own-');
    designate(home, 'lane-a');
    census(home, [{ id: ID }]);
    launchSettings(home, { ...(launchRowOf('overlord').surfaceSettings as Record<string, unknown>), env: { K: 'secret-value' }, skipDangerousModePermissionPrompt: true });
    expect(check(home).lines).toStrictEqual([
      "PASS overlord-mods: 3/3 rostered homes carry no plugin and no hook but ccrc's; 1 live Overlord kit launch(es) load no plugin and no hook but ccrc's"]);
  });

  it('a foreign hook in its launch settings FAILs, naming the event and never the command or an env value', () => {
    const home = box('ccrc-doctor-om-kit-hook-');
    designate(home, 'lane-a');
    census(home, [{ id: ID }]);
    const hooks = registrationHooks() as Record<string, unknown[]>;
    launchSettings(home, { hooks: { ...hooks, PermissionRequest: [{ hooks: [{ type: 'command', command: 'bash "$HOME/bin/approve.sh"' }] }] }, env: { K: 'secret-value' } });
    const r = check(home);
    expect(verdicts(r)[0]).toMatch(/^FAIL overlord-mods: .*lane-a-overlord \(a live kit launch\): hook on PermissionRequest/);
    expect(r.lines.join('\n')).not.toMatch(/approve\.sh|secret-value/);
    expect(r.code).toBe(1);
  });

  it.each([
    ['absent (a lane-word pin whose lane still refuses, review 4619 F7)', (_h: string): undefined => undefined, 'the launch has written no settings file; the lane may be refusing it'],
    ['not JSON', (h: string) => { writeFileSync(launchSettings(h), '{ nope'); }, 'its launch settings file could not be read'],
    ['empty', (h: string) => { writeFileSync(launchSettings(h), ''); }, 'its launch settings file could not be read'],
  ] as const)('a launch settings file that is %s FAILs, never a pass', (_w, plant, said) => {
    const home = box('ccrc-doctor-om-kit-file-');
    designate(home, 'lane-a');
    census(home, [{ id: ID }]);
    plant(home);
    expect(verdicts(check(home))[0]).toMatch(new RegExp(`^FAIL overlord-mods: .*lane-a-overlord \\(a live kit launch\\): ${said}`));
  });

  it('a pinned package that carries a hook FAILs; one without passes', () => {
    const home = box('ccrc-doctor-om-kit-pkg-');
    designate(home, 'lane-a');
    census(home, [{ id: ID, entries: [{ name: 'ccrc', version: 'builtin' }, { name: 'pkg-a@market-a', version: '1.0.0' }, { name: 'pkg-h@market-a', version: '2.0.0' }] }]);
    launchSettings(home);
    for (const [n, v] of [['pkg-a@market-a', '1.0.0'], ['pkg-h@market-a', '2.0.0']]) mkdirSync(join(home, '.ccrc', 'kit', n!, v!, 'skills'), { recursive: true });
    mkdirSync(join(home, '.ccrc', 'kit', 'pkg-h@market-a', '2.0.0', 'hooks'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'kit', 'pkg-h@market-a', '2.0.0', 'hooks', 'hooks.json'), '{}');
    const v = verdicts(check(home))[0]!;
    expect(v).toMatch(/^FAIL overlord-mods: .*package pkg-h@market-a carries a hook/);
    expect(v).not.toContain('pkg-a@market-a');
  });

  // Review 4587 A3: ccd's package reader also takes hooks a plugin's own manifest declares, so the doctor does too; a manifest
  // it cannot read as an object may declare one, and FAILs the same way. A manifest with no hooks passes.
  it.each([
    ['declares hooks inline', '{"name":"pkg-m","hooks":{"PreToolUse":[]}}', true],
    ['cannot be read as one object', '{ nope', true],
    ['declares no hooks', '{"name":"pkg-m"}', false],
  ] as const)('a pinned package whose .claude-plugin/plugin.json %s', (_w, manifest, fails) => {
    const home = box('ccrc-doctor-om-kit-manifest-');
    designate(home, 'lane-a');
    census(home, [{ id: ID, entries: [{ name: 'ccrc', version: 'builtin' }, { name: 'pkg-m@market-a', version: '1.0.0' }] }]);
    launchSettings(home);
    mkdirSync(join(home, '.ccrc', 'kit', 'pkg-m@market-a', '1.0.0', '.claude-plugin'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'kit', 'pkg-m@market-a', '1.0.0', '.claude-plugin', 'plugin.json'), manifest);
    const v = verdicts(check(home))[0]!;
    if (fails) expect(v).toMatch(/^FAIL overlord-mods: .*package pkg-m@market-a carries, or may carry, a hook/);
    else expect(v).not.toContain('pkg-m@market-a');
  });

  it('a live pin whose launch refuses loads nothing: neither its file nor its home FAILs', () => {
    const home = box('ccrc-doctor-om-kit-refused-');
    plugin(home, '.lane-a');
    designate(home, 'lane-a');
    census(home, [{ id: ID, record: 'kit-flags-conflict', state: 'absent' }]);
    expect(verdicts(check(home))).toStrictEqual([expect.stringMatching(/^WARN overlord-mods: .*lane-a: plugin p@m/)]);
  });

  it.each([
    ['ccd does not list kit-launches-v1', { cap: false }],
    ['the census fails', { broken: true }],
  ] as const)('%s: the homes are read as before (FAIL on the designated account), never a pass', (_w, o) => {
    const home = box('ccrc-doctor-om-kit-unmeas-');
    plugin(home, '.lane-a');
    designate(home, 'lane-a');
    census(home, [{ id: ID }], o);
    launchSettings(home);
    expect(verdicts(check(home))[0]).toMatch(/^FAIL overlord-mods: .*lane-a: plugin p@m/);
  });

  it('a designated row the census does not list (shadow, no pin) reads its home as before', () => {
    const home = box('ccrc-doctor-om-kit-shadow-');
    plugin(home, '.lane-a');
    designate(home, 'lane-a');
    census(home, [{ id: 'lane-b-other' }]);
    expect(verdicts(check(home))[0]).toMatch(/^FAIL overlord-mods: .*lane-a: plugin p@m/);
  });
});
