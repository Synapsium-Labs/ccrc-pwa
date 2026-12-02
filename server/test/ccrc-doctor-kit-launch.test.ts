// Doctor's `kit-launch` check (Kit W3 PR B; plan docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md, Task 2; spec §8 W3):
// every session whose pin reads LIVE in ccd's launch census (`ccd kit-launches --all`, asked only while `ccd caps` lists
// `kit-launches-v1`) loads its own launch settings file, not its home's. A live launch whose file is absent or cannot be read
// FAILs; a hook in it that is not ccrc's, or a launch that refuses, WARNs; only names and event names are printed. Fixture
// HOMEs only (`healthy()`), with a stub `ccd` that answers the census.
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, CHECKS_SRC, doctorEnv, healthy, installDoctorHooks, registrationHooks, shq, writeCcrcEnv } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

type Launch = { id: string; record?: string | null; state?: string };
/** A stub `ccd` that lists `kit-launches-v1` (unless `cap` is false) and answers the census with these launches. */
function census(home: string, launches: Launch[], o: { cap?: boolean; broken?: boolean; capsFail?: boolean } = {}): void {
  const line = JSON.stringify({ v: 1, verb: 'kit-launches', ok: true, launches: launches.map((l) => ({
    id: l.id, entries: [{ name: 'ccrc', version: 'builtin' }], record: l.record ?? null,
    settings: { state: l.state ?? 'read', hooks: [], statusLine: true, envKeys: 1 } })) });
  const caps = o.capsFail === true ? 'exit 1' : o.cap === false ? 'echo docs-log-v1' : 'echo kit-launches; echo kit-launches-v1';
  writeFileSync(join(home, '.local', 'bin', 'ccd'), `#!/bin/sh\ncase "$1" in\n  caps) ${caps} ;;\n`
    + `  kit-launches) ${o.broken === true ? 'echo nope; exit 1' : `printf '%s\\n' ${shq(line)}`} ;;\n  *) exit 2 ;;\nesac\n`, { mode: 0o755 });
}
/** A launch's own settings file; ccrc's own hooks and an env value unless told otherwise. */
function launchSettings(home: string, id: string, body: string = JSON.stringify({ hooks: registrationHooks(), env: { K: 'secret-value' }, statusLine: { type: 'command', command: 'status-cmd' } })): void {
  const d = join(home, '.cc-sessions', 'kit', 'run');
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, `${id}.settings.json`), body);
}
function check(home: string): { lines: string[]; code: number } {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n_check_kit-launch`],
    { env: doctorEnv(home), encoding: 'utf8', timeout: 30_000 });
  return { lines: (r.stdout ?? '').split('\n').filter((l) => l !== ''), code: r.status ?? -1 };
}

describe('kit-launch: what each live kit launch loads', () => {
  it('no live launch PASSes, saying so', () => {
    const home = healthy('ccrc-doctor-kl-none-');
    census(home, []);
    expect(check(home)).toStrictEqual({ lines: ['PASS kit-launch: no session launches on a live kit'], code: 0 });
  });

  it('a live launch whose settings carry only ccrc\'s hooks PASSes, printing no env value and no command', () => {
    const home = healthy('ccrc-doctor-kl-pass-');
    census(home, [{ id: 'lane-a-project-a' }, { id: 'lane-b-project-a' }]);
    launchSettings(home, 'lane-a-project-a'); launchSettings(home, 'lane-b-project-a');
    const r = check(home);
    expect(r.lines).toStrictEqual(["PASS kit-launch: 2 live kit launch(es) read, each loading its own settings file with no hook but ccrc's"]);
    expect(r.code).toBe(0);
  });

  it('a hook that is not ccrc\'s WARNs with its event, never its command', () => {
    const home = healthy('ccrc-doctor-kl-hook-');
    census(home, [{ id: 'lane-a-project-a' }]);
    const hooks = registrationHooks() as Record<string, unknown[]>;
    launchSettings(home, 'lane-a-project-a', JSON.stringify({ hooks: { ...hooks, PermissionRequest: [{ hooks: [{ type: 'command', command: 'bash approve.sh' }] }] }, env: { K: 'secret-value' } }));
    const r = check(home);
    expect(r.lines[0]).toBe('WARN kit-launch: a live kit launch loads what its kit did not name, or cannot start: lane-a-project-a: hook on PermissionRequest');
    expect(r.lines[1]).toMatch(/^ {2}remedy: /);
    expect(r.lines.join('\n')).not.toMatch(/approve\.sh|secret-value/);
    expect(r.code).toBe(2);
  });

  it.each([
    ['absent', 'absent', 'the launch has written no settings file; the lane may be refusing it'],
    ['unreadable', 'unreadable', 'its launch settings file is unreadable'],
    ['malformed', 'malformed', 'its launch settings file is malformed'],
  ] as const)('a settings file the census reads %s FAILs, never a pass', (_w, state, said) => {
    const home = healthy('ccrc-doctor-kl-state-');
    census(home, [{ id: 'lane-a-project-a', state }]);
    const r = check(home);
    expect(r.lines[0]).toBe(`FAIL kit-launch: a live kit launch cannot be measured: lane-a-project-a: ${said}`);
    expect(r.code).toBe(1);
  });

  // Review 4619 F7: a pin that recorded a lane word reads no record in the census (`ccd-kit-launches.test.ts` pins that), so a
  // lane that still refuses leaves no settings file and no record. The FAIL and its remedy say the lane may be refusing it, never
  // that the next spawn will write the file.
  it('a lane-word pin whose launch wrote no settings file FAILs, saying the lane may be refusing it', () => {
    const home = healthy('ccrc-doctor-kl-lane-');
    census(home, [{ id: 'lane-a-project-a', record: null, state: 'absent' }]);
    const r = check(home);
    expect(r.lines[0]).toBe('FAIL kit-launch: a live kit launch cannot be measured: lane-a-project-a: the launch has written no settings file; the lane may be refusing it');
    expect(r.lines[1]).toMatch(/^ {2}remedy: a live spawn writes its settings file unless its lane refuses it \(the registry's swap log names the word\)/);
    expect(r.lines.join('\n')).not.toContain('next spawn rewrites');
    expect(r.code).toBe(1);
  });

  it('a file the census read but doctor cannot parse FAILs', () => {
    const home = healthy('ccrc-doctor-kl-parse-');
    census(home, [{ id: 'lane-a-project-a' }]);
    launchSettings(home, 'lane-a-project-a', '{ nope');
    expect(check(home).lines[0]).toBe('FAIL kit-launch: a live kit launch cannot be measured: lane-a-project-a: its launch settings file could not be read');
  });

  it('a live launch that refuses WARNs with its record: no new pane starts, and one already running is not measured', () => {
    const home = healthy('ccrc-doctor-kl-refused-');
    census(home, [{ id: 'lane-a-project-a', record: 'kit-flags-conflict', state: 'absent' }]);
    const r = check(home);
    expect(r.lines[0]).toBe('WARN kit-launch: a live kit launch loads what its kit did not name, or cannot start: lane-a-project-a: its launch refuses (kit-flags-conflict): no new pane starts on it, and a pane already running is not measured');
    expect(r.code).toBe(2);
  });

  it('a census that cannot be read FAILs: unmeasured is never a pass', () => {
    const home = healthy('ccrc-doctor-kl-broken-');
    census(home, [], { broken: true });
    const r = check(home);
    expect(r.lines[0]).toMatch(/^FAIL kit-launch: ccd's launch census could not be read/);
    expect(r.code).toBe(1);
  });

  it('a ccd without the census SKIPs, and so does one whose caps cannot be measured', () => {
    const a = healthy('ccrc-doctor-kl-old-');
    census(a, [], { cap: false });
    expect(check(a)).toStrictEqual({ lines: ["SKIP kit-launch: this box's ccd has no launch census (kit-launches-v1); ccrc update installs one"], code: 3 });
    const b = healthy('ccrc-doctor-kl-nocaps-');
    census(b, [], { capsFail: true });
    expect(check(b).lines[0]).toMatch(/^SKIP kit-launch: ccd caps could not be measured/);
  });

  it('a server box SKIPs', () => {
    const home = healthy('ccrc-doctor-kl-server-');
    census(home, [{ id: 'lane-a-project-a', state: 'absent' }]);
    writeCcrcEnv(home, 'CCRC_ROLE=server\n');
    expect(check(home).lines[0]).toMatch(/^SKIP kit-launch: this box records CCRC_ROLE=server/);
  });
});
