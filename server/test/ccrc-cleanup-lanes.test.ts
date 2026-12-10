// #4395: a FIRST install arms the cleanup lanes (`_inst_cleanup_arms`, before the spine), `--cleanup=shadow` leaves them in
// shadow, a re-install or an update changes none, and doctor's `cleanup-lanes` check WARNs with the path of each one still
// in shadow. Fixture HOMEs only: the step and the check run alone, sourced, as the pane-scope-stop suite runs its check.
// The whole verb's first-install arm and its re-run are pinned in ccrc-install-landing.test.ts ("running the WHOLE verb twice").
import { describe, expect, it } from 'vitest';
import { appendFileSync, existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, CHECKS_SRC, doctorEnv, healthy, installDoctorHooks, shq } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

/** The install's environment: the box's own PATH (the step needs mkdir and touch), the fixture's HOME. */
const installEnv = (home: string): NodeJS.ProcessEnv => ({ HOME: home, PATH: process.env.PATH ?? '/usr/bin:/bin', LC_ALL: 'C' });

/** The arming files, as `_cleanup_arm_paths` lists them for `home`. */
function armPaths(home: string): string[] {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n_cleanup_arm_paths`],
    { env: doctorEnv(home), encoding: 'utf8', timeout: 30_000 });
  return (r.stdout ?? '').split('\n').filter(Boolean);
}
const standing = (home: string): string[] => armPaths(home).filter((p) => existsSync(p));

function arm(home: string, mode: 'armed' | 'shadow', role = 'both'): { out: string; code: number } {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nINST_ROLE=${role}; _inst_cleanup_arms ${mode}`],
    { env: installEnv(home), encoding: 'utf8', timeout: 30_000 });
  return { out: `${r.stdout ?? ''}${r.stderr ?? ''}`, code: r.status ?? -1 };
}

describe('the install arms the cleanup lanes on a first install only (#4395)', () => {
  it('the list is the sixteen files: fifteen registry markers and the tmp sweep\'s live arm', () => {
    const home = mkTmp('ccrc-cleanup-list-');
    const paths = armPaths(home);
    expect(paths).toHaveLength(16);
    expect(paths.filter((p) => p.startsWith(join(home, '.cc-sessions') + '/'))).toHaveLength(15);
    expect(paths.at(-1)).toBe(join(home, '.ccrc', 'tmp-sweep-live-arm'));
  });

  it('a first install (no record, empty registry) creates every file, and says so', () => {
    const home = mkTmp('ccrc-cleanup-first-');
    const r = arm(home, 'armed');
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^install: cleanup: first install — armed 16 cleanup lane\(s\); ccrc doctor's cleanup-lanes check names any left in shadow$/m);
    expect(standing(home)).toEqual(armPaths(home));
  });

  it('--cleanup=shadow creates none', () => {
    const home = mkTmp('ccrc-cleanup-shadow-');
    const r = arm(home, 'shadow');
    expect(r.code, r.out).toBe(0);
    expect(r.out).toMatch(/^install: cleanup: every cleanup lane left in shadow \(--cleanup=shadow\)/m);
    expect(standing(home)).toEqual([]);
  });

  it('a re-install creates none and removes none: a completed-install record, or anything in the registry', () => {
    const recorded = mkTmp('ccrc-cleanup-record-');
    mkdirSync(join(recorded, '.ccrc'), { recursive: true });
    writeFileSync(join(recorded, '.ccrc', 'installed'), `${'a'.repeat(40)}\nunsigned\n`);
    expect(arm(recorded, 'armed').out).toMatch(/^install: cleanup: unchanged — not a first install/m);
    expect(standing(recorded)).toEqual([]);
    // An update clears the record before its staged install, so the registry is what holds there: an operator who
    // disarmed one lane keeps it disarmed, and no other file appears.
    const updated = mkTmp('ccrc-cleanup-update-');
    mkdirSync(join(updated, '.cc-sessions'), { recursive: true });
    writeFileSync(join(updated, '.cc-sessions', 'session-hook.sh'), '');
    writeFileSync(join(updated, '.cc-sessions', 'hibernate-live'), '');
    expect(arm(updated, 'armed').out).toMatch(/^install: cleanup: unchanged — not a first install/m);
    expect(standing(updated)).toEqual([join(updated, '.cc-sessions', 'hibernate-live')]);
  });

  it('a server-role box arms nothing', () => {
    const home = mkTmp('ccrc-cleanup-server-');
    expect(arm(home, 'armed', 'server').out).toMatch(/^install: cleanup: skipped — a server-role box hosts no sessions$/m);
    expect(standing(home)).toEqual([]);
  });

  it('the verb takes --cleanup=shadow, and refuses any other value before it writes anything', () => {
    const home = mkTmp('ccrc-cleanup-parse-');
    const run = (...args: string[]) => spawnSyncGroup(BASH, [CCRC_SRC, 'install', ...args],
      { env: installEnv(home), encoding: 'utf8', timeout: 30_000 });
    expect(run('--cleanup=shadow', '--help').status).toBe(0);
    const bad = run('--cleanup=live');
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('unknown --cleanup: live (expected shadow, or armed, the default)');
    expect(readdirSync(home)).toEqual([]);
  });
});

function box(prefix: string, o: { registry?: boolean; env?: string[] } = {}): { home: string; reg: string } {
  const home = healthy(prefix);
  const reg = join(home, '.cc-sessions');
  if (o.registry ?? true) mkdirSync(reg, { recursive: true });
  if (o.env) appendFileSync(join(home, '.ccrc', 'ccrc.env'), o.env.map((l) => `${l}\n`).join(''));
  return { home, reg };
}
function check(home: string): { out: string; code: number } {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n_check_cleanup-lanes`],
    { env: doctorEnv(home), encoding: 'utf8', timeout: 30_000 });
  return { out: r.stdout ?? '', code: r.status ?? -1 };
}

describe('doctor\'s cleanup-lanes check: each lane still in shadow, by path (#4395)', () => {
  it('PASS when every file stands, a dangling link included', () => {
    const b = box('ccrc-doctor-cleanup-pass-');
    for (const p of armPaths(b.home)) writeFileSync(p, '');
    rmSync(join(b.reg, 'expire-lane-live'));
    symlinkSync(join(b.home, 'nowhere'), join(b.reg, 'expire-lane-live'));
    expect(check(b.home)).toEqual({ out: 'PASS cleanup-lanes: all 16 cleanup lanes are armed\n', code: 0 });
  });

  it('WARN names each absent file by its path, with the remedy, and writes nothing', () => {
    const b = box('ccrc-doctor-cleanup-warn-');
    for (const p of armPaths(b.home)) writeFileSync(p, '');
    rmSync(join(b.reg, 'expire-lane-live'));
    rmSync(join(b.home, '.ccrc', 'tmp-sweep-live-arm'));
    const r = check(b.home);
    expect(r.code).toBe(2);
    expect(r.out.split('\n')).toEqual([
      'WARN cleanup-lanes: 2 of 16 cleanup lanes are in shadow, recording what they would do and doing nothing: '
        + '~/.cc-sessions/expire-lane-live; ~/.ccrc/tmp-sweep-live-arm',
      '  remedy: touch each file named to arm its lane (the manual, \'Install (single box)\'), or leave it absent to keep that lane in shadow',
      '',
    ]);
    expect(existsSync(join(b.reg, 'expire-lane-live'))).toBe(false);
  });

  it('SKIP on a server-role box and with no registry', () => {
    expect(check(box('ccrc-doctor-cleanup-server-', { env: ['CCRC_ROLE=server'] }).home)).toEqual({
      out: 'SKIP cleanup-lanes: this box records CCRC_ROLE=server, so it runs no session and no cleanup lane\n', code: 3,
    });
    expect(check(box('ccrc-doctor-cleanup-noreg-', { registry: false }).home)).toEqual({
      out: 'SKIP cleanup-lanes: no session registry at ~/.cc-sessions, so no cleanup lane has anything to clean here\n', code: 3,
    });
  });
});
