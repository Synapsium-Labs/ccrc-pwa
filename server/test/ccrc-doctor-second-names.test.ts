// Doctor's `second-names` check (the rebrand to Overlord, phase 3 PR B; spec 2026-11-29 §5, rules 1 and 4): each second
// name whose first name is installed in `$HOME/.local/bin` is the link `ccrc install` placed and reaches that same file.
// The verdicts are `ccd/ccrc-second-names`' (the one decider the install spine places with); the check only reports them.
// A FOREIGN file at an owed second name is reported first, because that name does not run ccrc's command; a name whose
// old name is not installed is owed nothing, whatever stands at it. The
// names also join `CCRC_SESSION_COMMANDS`, the commands the `path` check asks a session to reach bare.
//
// Fixture HOMEs only; the check runs alone, sourced from the checked-in files, as the pane-scope-stop suite runs its own,
// so `$CCRC_HERE` is this checkout's `ccd/` and the decider is the one this branch ships.
import { describe, expect, it } from 'vitest';
import { lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { commandNames } from '../../shared/api.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, CHECKS_SRC, REPO, anyVerdictFor, doctorEnv, healthy, installDoctorHooks, linkReal, runDoctor, shq } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const DECIDER = join(REPO, 'ccd', 'ccrc-second-names');
const PAIRS = (['ccrc', 'ccd', 'api'] as const).map((c) => commandNames(c) as readonly [string, string]);

/** A fixture HOME whose `.local/bin` holds the named first names, each a small script, with the real `readlink` on
 *  doctor's contained PATH unless `readlink` is false. */
function box(prefix: string, olds: readonly string[], readlink = true): { home: string; bin: string } {
  const home = mkTmp(prefix);
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const o of olds) writeFileSync(join(bin, o), `#!/bin/sh\necho ${o}\n`, { mode: 0o755 });
  if (readlink) linkReal(home, 'readlink');
  return { home, bin };
}
/** The decider's `place`, under the fixture HOME's environment like every other spawn here, with `ln` linked in. */
const place = (b: { home: string; bin: string }): void => {
  linkReal(b.home, 'ln');
  const r = spawnSyncGroup(BASH, [DECIDER, 'place', b.bin], { env: doctorEnv(b.home), encoding: 'utf8', timeout: 30_000 });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
};
/** The check, alone, sourced; `pre` runs after sourcing and before the check. */
function check(home: string, pre = ''): { line: string; remedy: string; code: number } {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n${pre}\n_check_second-names`],
    { env: doctorEnv(home), encoding: 'utf8', timeout: 30_000 });
  const lines = (r.stdout ?? '').split('\n');
  const i = lines.findIndex((l) => /^(PASS|WARN|FAIL|SKIP) second-names: /.test(l));
  expect(i, `a second-names line: ${r.stdout}${r.stderr}`).toBeGreaterThanOrEqual(0);
  return { line: lines[i]!, remedy: lines[i + 1] ?? '', code: r.status ?? -1 };
}

describe('second-names: overlord, ovd and overlord-api reach ccrc, ccd and the client (rebrand phase 3 PR B)', () => {
  it('is in the check table, and the names join the commands a session calls bare, in commandNames\' order', () => {
    const r = spawnSyncGroup(BASH, ['-c', `. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\nprintf '%s\\n' "\${CCRC_DOCTOR_CHECKS[@]}"; printf '=%s\\n' "\${CCRC_SESSION_COMMANDS[@]}"`],
      { env: doctorEnv(mkTmp('ccrc-doctor-sn-table-')), encoding: 'utf8', timeout: 30_000 });
    const out = (r.stdout ?? '').split('\n');
    expect(out).toContain('second-names');
    expect(out.filter((l) => l.startsWith('=')).map((l) => l.slice(1)))
      .toEqual([...PAIRS.map((p) => p[0]), ...PAIRS.map((p) => p[1])]);
  });

  it('PASS when the decider placed every link: each reaches its old name\'s file', () => {
    const b = box('ccrc-doctor-sn-pass-', PAIRS.map((p) => p[0]));
    place(b);
    for (const [old, name] of PAIRS) {
      expect(lstatSync(join(b.bin, name)).isSymbolicLink()).toBe(true);
      expect(readlinkSync(join(b.bin, name))).toBe(old);   // relative, never a path and never a copy
    }
    expect(check(b.home)).toEqual({
      line: 'PASS second-names: overlord reaches ccrc, ovd reaches ccd, overlord-api reaches ccrc-api: each a link to the installed file, so both names run one file',
      remedy: '', code: 0,
    });
  });

  it('PASS on a server-shaped box with no client: the client\'s second name is not owed', () => {
    const b = box('ccrc-doctor-sn-server-', ['ccrc', 'ccd']);
    place(b);
    expect(check(b.home).line).toBe('PASS second-names: overlord reaches ccrc, ovd reaches ccd: each a link to the installed file, so both names run one file');
    // F7: a file of the operator's own at that unowed name changes nothing: no WARN, and it is left as it is.
    writeFileSync(join(b.bin, 'overlord-api'), '#!/bin/sh\necho mine\n', { mode: 0o755 });
    expect(check(b.home).line).toBe('PASS second-names: overlord reaches ccrc, ovd reaches ccd: each a link to the installed file, so both names run one file');
    expect(readFileSync(join(b.bin, 'overlord-api'), 'utf8')).toBe('#!/bin/sh\necho mine\n');
  });

  it('an absolute link to the installed file is ours too', () => {
    const b = box('ccrc-doctor-sn-abs-', ['ccd']);
    symlinkSync(join(b.bin, 'ccd'), join(b.bin, 'ovd'));
    expect(check(b.home).line).toMatch(/^PASS second-names: ovd reaches ccd: /);
  });

  it('WARN, first, on a FOREIGN file at a second name: it is left untouched and named, with its own remedy', () => {
    const b = box('ccrc-doctor-sn-foreign-', ['ccrc', 'ccd', 'ccrc-api']);
    writeFileSync(join(b.bin, 'ovd'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
    // `overlord` is still owed too: the foreign verdict is the one reported.
    const r = check(b.home);
    expect(r.code).toBe(2);
    expect(r.line).toBe('WARN second-names: in $HOME/.local/bin, ovd: each is not a link ccrc placed, so it does not run ccrc\'s command; '
      + 'install refused to replace it and left it untouched (the old names are untouched)');
    // A reinstall of the running version, `--to` it with `--downgrade --force`: install only degrades over a refused
    // name, so a box reads converged, a plain update does nothing there, and on a managed box an update without `--to`
    // resolves no target (ccrc-update-phases pins the printed form getting past that). This box has no build stamp, so
    // the version is the placeholder; the stamped case below prints the version.
    expect(r.remedy).toBe(`  remedy: inspect it (ls -l "${b.bin}/ovd"); if it is not yours to keep, move it aside, then run: ccrc update --to <the version this box runs> --downgrade --force `
      + '(it reinstalls the version this box runs, which places the name; without --to a converged box resolves nothing to install)');
    expect(readFileSync(join(b.bin, 'ovd'), 'utf8')).toBe('#!/bin/sh\necho somebody else\n');
    // A link that names something else is foreign as well, and two foreign names share the one sentence ("each").
    const c = box('ccrc-doctor-sn-foreign-link-', ['ccrc', 'ccd']);
    symlinkSync('/usr/bin/env', join(c.bin, 'overlord'));
    writeFileSync(join(c.bin, 'ovd'), '#!/bin/sh\n', { mode: 0o755 });
    expect(check(c.home).line).toMatch(/^WARN second-names: in \$HOME\/\.local\/bin, overlord, ovd: each is not a link ccrc placed, so it does not run ccrc's command; install refused/);
  });

  it('WARN when a second name is owed (not placed yet) or stale (its own link reaching nothing), each said apart, with the reinstall as the remedy', () => {
    const remedy = '  remedy: run: ccrc update --to <the version this box runs> --downgrade --force — it reinstalls the version this box runs, '
      + 'whose install places each owed second name as a link to its installed old name and removes a link of its own that reaches nothing '
      + '(without --to a converged box resolves nothing to install)';
    const b = box('ccrc-doctor-sn-owed-', ['ccrc', 'ccd']);
    expect(check(b.home)).toEqual({
      line: 'WARN second-names: in $HOME/.local/bin, overlord, ovd: each is not in place yet as a link to its old name (the old names are untouched)',
      remedy, code: 2,
    });
    const one = box('ccrc-doctor-sn-owed-one-', ['ccd']);
    expect(check(one.home).line).toBe('WARN second-names: in $HOME/.local/bin, ovd: each is not in place yet as a link to its old name (the old names are untouched)');
    const s = box('ccrc-doctor-sn-stale-', ['ccrc']);
    symlinkSync('ccd', join(s.bin, 'ovd'));
    expect(check(s.home)).toEqual({
      line: 'WARN second-names: in $HOME/.local/bin, overlord: each is not in place yet as a link to its old name; '
        + 'ovd: each is a link ccrc placed that reaches nothing, because its old name is not installed (the old names are untouched)',
      remedy, code: 2,
    });
  });

  it('the remedy names the version this box runs, read from its build stamp, in both the foreign and the owed WARN', () => {
    const stamp = '{"sha":"abc0000000000000000000000000000000000000","ref":"release","builtAt":"2026-12-01T00:00:00Z","dirty":false,"version":"v2.3.4"}\n';
    const owed = box('ccrc-doctor-sn-ver-owed-', ['ccd']);
    const foreign = box('ccrc-doctor-sn-ver-foreign-', ['ccd']);
    writeFileSync(join(foreign.bin, 'ovd'), '#!/bin/sh\n', { mode: 0o755 });
    for (const b of [owed, foreign]) {
      mkdirSync(join(b.home, '.ccrc'), { recursive: true });
      writeFileSync(join(b.home, '.ccrc', 'build.json'), stamp);
      linkReal(b.home, 'jq');
    }
    expect(check(owed.home).remedy).toMatch(/^ {2}remedy: run: ccrc update --to v2\.3\.4 --downgrade --force — it reinstalls the version this box runs, /);
    expect(check(foreign.home).remedy).toMatch(/ then run: ccrc update --to v2\.3\.4 --downgrade --force \(it reinstalls the version this box runs, /);
  });

  it('PASS, saying so, when no old name is installed at all', () => {
    expect(check(box('ccrc-doctor-sn-none-', []).home)).toEqual({
      line: 'PASS second-names: none of ccrc, ccd and ccrc-api is installed in $HOME/.local/bin, so no second name is owed', remedy: '', code: 0,
    });
  });

  it('a full doctor run on the healthy fixture PASSes it (its ccd and the ovd link beside it), so no skip count moves', () => {
    const home = healthy('ccrc-doctor-sn-full-');
    expect(anyVerdictFor(runDoctor(home).stdout, 'second-names'))
      .toBe('PASS second-names: ovd reaches ccd: each a link to the installed file, so both names run one file');
  });

  it('a link that reaches its old name needs no readlink; a DANGLING one does, and unread it is SKIP, never foreign', () => {
    // doctorEnv's PATH holds fixture directories only, and these boxes link no readlink into them.
    const b = box('ccrc-doctor-sn-noread-', ['ccd'], false);
    symlinkSync('ccd', join(b.bin, 'ovd'));
    expect(check(b.home).line).toMatch(/^PASS second-names: ovd reaches ccd: /);
    const d = box('ccrc-doctor-sn-unread-', [], false);
    symlinkSync('ccd', join(d.bin, 'ovd'));
    const r = check(d.home);
    expect(r.line).toBe('SKIP second-names: the link at ovd in $HOME/.local/bin could not be read (is readlink on PATH?), so whether it is ccrc\'s is unmeasured');
    expect(r.code).toBe(3);
  });

  it('SKIP when the decider is not beside ccrc', () => {
    const b = box('ccrc-doctor-sn-skip-', ['ccd']);
    const r = check(b.home, `CCRC_HERE=${shq(join(b.home, 'nowhere'))}`);
    expect(r.line).toBe('SKIP second-names: this tree carries no ccrc-second-names, so the second command names could not be measured');
    expect(r.code).toBe(3);
  });
});
