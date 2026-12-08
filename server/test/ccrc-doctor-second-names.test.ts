// Doctor's `second-names` check (the rebrand to Overlord, phase 3 PR B; spec 2026-11-29 §5, rules 1 and 4): each second
// name whose first name is installed in `$HOME/.local/bin` is the link `ccrc install` placed and reaches that same file.
// The verdicts are `ccd/ccrc-second-names`' (the one decider the install spine places with); the check only reports them.
// A FOREIGN file at an owed second name is reported first, because that name does not run ccrc's command; a name whose
// old name is not installed is owed nothing, whatever stands at it (an unreadable dangling link reads `unmeasured` and
// is refused instead). The names also join `CCRC_SESSION_COMMANDS`, the commands the `path` check asks a session to
// reach bare. The rebrand's text phase: doctor's remedies name ccrc as `overlord` only where the decider proves that
// name ours (`DR_CCRC`, the last describe), and as `ccrc` everywhere else.
//
// Fixture HOMEs only; the check runs alone, sourced from the checked-in files, as the pane-scope-stop suite runs its own,
// so `$CCRC_HERE` is this checkout's `ccd/` and the decider is the one this branch ships.
import { describe, expect, it } from 'vitest';
import { lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { APPROVAL_SIGNING_KEY_FILE, commandNames } from '../../shared/api.js';
import { DOCS_INDEX_READY } from './docsIndexFixtures.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, CHECKS_SRC, REPO, anyVerdictFor, ccrcIn, doctorEnv, healthy, installDoctorHooks, linkReal, runDoctor, shq, stubHealth } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

const DECIDER = join(REPO, 'ccd', 'ccrc-second-names');
/** What a remedy adds when the build stamp carries no release version (review 4656 F6): it says so and points at the
 *  command that shows the build, naming ccrc by the name these boxes prove, the old one. */
const NO_VERSION = '; the build stamp names no release version, so put the tag this box runs in the placeholder\'s place (ccrc version shows the build)';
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
/** The check, alone, sourced; `pre` runs after sourcing, then the names are asked as cmd_doctor asks them, then the
 *  check. */
function check(home: string, pre = ''): { line: string; remedy: string; code: number } {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n${pre}\n_dr_ask_names\n_check_second-names`],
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
      + '(it reinstalls the version this box runs, which places the name; without --to a converged box resolves nothing to install)' + NO_VERSION);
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
      + '(without --to a converged box resolves nothing to install)' + NO_VERSION;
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
    // A stamped version needs no pointer at where the tag is read.
    for (const b of [owed, foreign]) expect(check(b.home).remedy).not.toContain('names no release version');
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

describe('the remedy names ccrc by the proved name (rebrand phase 3, the text: DR_CCRC, from the decider\'s name verb)', () => {
  it('ours: with `overlord` our link, the foreign WARN about another name tells the operator to run overlord update', () => {
    const b = box('ccrc-doctor-sn-proved-ours-', ['ccrc', 'ccd']);
    symlinkSync('ccrc', join(b.bin, 'overlord'));
    writeFileSync(join(b.bin, 'ovd'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
    const r = check(b.home);
    expect(r.line).toMatch(/^WARN second-names: in \$HOME\/\.local\/bin, ovd: each is not a link ccrc placed/);
    expect(r.remedy).toContain(' then run: overlord update --to <the version this box runs> --downgrade --force (it reinstalls ');
    expect(r.remedy).toContain('(overlord version shows the build)');
    expect(r.remedy).not.toMatch(/\bccrc (update|version)\b/);
  });

  it('foreign: with something else at `overlord`, the remedy keeps ccrc, which this box has, and never the foreign name', () => {
    const b = box('ccrc-doctor-sn-proved-foreign-', ['ccrc', 'ccd']);
    writeFileSync(join(b.bin, 'overlord'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
    const r = check(b.home);
    expect(r.line).toMatch(/^WARN second-names: in \$HOME\/\.local\/bin, overlord: each is not a link ccrc placed/);
    expect(r.remedy).toContain(' then run: ccrc update --to <the version this box runs> --downgrade --force (it reinstalls ');
    expect(r.remedy).not.toMatch(/\boverlord (update|version)\b/);
  });

  it('absent: with `overlord` owed and not placed, the owed WARN keeps ccrc', () => {
    const b = box('ccrc-doctor-sn-proved-absent-', ['ccrc']);
    expect(check(b.home).remedy).toMatch(/^ {2}remedy: run: ccrc update --to <the version this box runs> --downgrade --force — /);
  });

  it('a tree whose decider does not answer leaves the old names (DR_CCRC and DR_CCD), and so does a box with every name ours but no decider', () => {
    const b = box('ccrc-doctor-sn-proved-nodecider-', ['ccrc', 'ccd']);
    place(b);
    const said = (here: string, ask: boolean): string => {
      const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nCCRC_HERE=${shq(here)}\n. ${shq(CHECKS_SRC)}\n${ask ? '_dr_ask_names\n' : ''}printf '%s %s\\n' "$DR_CCRC" "$DR_CCD"`],
        { env: doctorEnv(b.home), encoding: 'utf8', timeout: 30_000 });
      return r.stdout ?? '';
    };
    expect(said(join(REPO, 'ccd'), true)).toBe('overlord ovd\n');
    expect(said(join(b.home, 'nowhere'), true)).toBe('ccrc ccd\n');
    // Sourcing the table asks nothing (the doctor source-time guards): only cmd_doctor's ask moves the names.
    expect(said(join(REPO, 'ccd'), false)).toBe('ccrc ccd\n');
  });

  /** The two names after the ask, with `$CCRC_HERE` holding a planted decider whose whole body is `body`. */
  const plantedSays = (prefix: string, body: string): string => {
    const b = box(prefix, ['ccrc', 'ccd']);
    place(b);
    const here = join(b.home, 'planted');
    mkdirSync(here, { recursive: true });
    writeFileSync(join(here, 'ccrc-second-names'), `${body}\n`, { mode: 0o755 });
    const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nCCRC_HERE=${shq(here)}\n. ${shq(CHECKS_SRC)}\n_dr_ask_names\nprintf '%s %s\\n' "$DR_CCRC" "$DR_CCD"`],
      { env: doctorEnv(b.home), encoding: 'utf8', timeout: 30_000 });
    return r.stdout ?? '';
  };

  it('an answer that is not one plain name leaves the old names: capitalised, or two lines', () => {
    expect(plantedSays('ccrc-doctor-sn-proved-caps-', 'printf "OVERLORD\\n"'), 'capitalised').toBe('ccrc ccd\n');
    expect(plantedSays('ccrc-doctor-sn-proved-twolines-', 'printf "overlord\\novd\\n"'), 'two lines').toBe('ccrc ccd\n');
  });

  it('a decider that prints a name and then fails leaves the old names', () => {
    expect(plantedSays('ccrc-doctor-sn-proved-fails-', 'printf "overlord\\n"; exit 3')).toBe('ccrc ccd\n');
  });

  it('the remedy texts several checks share are built after the ask, so they print the proved name', () => {
    const b = box('ccrc-doctor-sn-proved-texts-', ['ccrc', 'ccd']);
    place(b);
    const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n_dr_ask_names\n_dr_ccd_caps_fix; printf '\\n'; _dr_session_not_these; printf '\\n'`],
      { env: doctorEnv(b.home), encoding: 'utf8', timeout: 30_000 });
    const [capsFix, notThese] = (r.stdout ?? '').split('\n');
    expect(capsFix).toBe('run $HOME/.local/bin/ccd caps by hand to see why; overlord update installs a ccd that answers');
    expect(notThese).toContain("$HOME/.profile, $HOME/.bashrc and 'overlord install' cannot do this");
  });

  /** A healthy box where `overlord` is ours: an installed `ccrc` and the relative link `ccrc install` places. */
  const oursHere = (prefix: string): string => {
    const home = healthy(prefix);
    const bin = join(home, '.local', 'bin');
    writeFileSync(join(bin, 'ccrc'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    symlinkSync('ccrc', join(bin, 'overlord'));
    return home;
  };
  /** One check run alone after the ask, as `cmd_doctor` runs it: its verdict line and the line after it. */
  const checkAsked = (home: string, name: string, pre = ''): { line: string; next: string } => {
    const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\n. ${shq(CHECKS_SRC)}\n${pre}\n_dr_ask_names\n_check_${name}`],
      { env: doctorEnv(home), encoding: 'utf8', timeout: 60_000 });
    const lines = (r.stdout ?? '').split('\n');
    const i = lines.findIndex((l) => /^(PASS|WARN|FAIL|SKIP) /.test(l));
    expect(i, `a verdict line: ${r.stdout}${r.stderr}`).toBeGreaterThanOrEqual(0);
    return { line: lines[i]!, next: lines[i + 1] ?? '' };
  };

  it('a check that prints a shared remedy text prints the proved name: the docs check over a ccd whose caps fail', () => {
    const home = oursHere('ccrc-doctor-sn-proved-print-');
    writeFileSync(join(home, '.local', 'bin', 'ccd'),
      `#!/bin/sh\ncase "$1" in\n  caps) exit 1 ;;\n  *) printf '%s\\n' '${JSON.stringify(DOCS_INDEX_READY)}' ;;\nesac\n`, { mode: 0o755 });
    const r = checkAsked(home, 'docs');
    expect(r.line).toMatch(/^WARN docs: .*ccd caps did not answer/);
    expect(r.next).toBe('  remedy: run $HOME/.local/bin/ccd caps by hand to see why; overlord update installs a ccd that answers');
  });

  it('a remedy run on another machine names the old command where overlord is ours here: the approval key beside sessions', () => {
    const home = oursHere('ccrc-doctor-sn-proved-aprkey-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', APPROVAL_SIGNING_KEY_FILE), 'key\n');
    mkdirSync(join(home, '.cc-sessions'), { recursive: true });
    writeFileSync(join(home, '.cc-sessions', 'project-a-quiet-basin.uuid'), 'u-1\n');
    const r = checkAsked(home, 'approval-key-colocated');
    expect(r.line).toMatch(/^WARN approval-key-colocated: /);
    expect(r.next).toContain('(ccrc install --role server / --role fleet)');
    expect(r.next).not.toMatch(/overlord|\bovd\b/);
  });

  it('a remedy run on another machine names the old commands where overlord is ours here: the fleet check\'s skip and soft warning', () => {
    const home = oursHere('ccrc-doctor-sn-proved-fleet-');
    stubHealth(home, '{"ok":false,"error":"unauthenticated","verdict":"no-session"}', 401);
    const skip = runDoctor(home).stdout.split('\n').find((l) => l.startsWith('SKIP fleet: ')) ?? '';
    expect(skip).toMatch(/compare by hand with 'ccrc version' on each$/);
    stubHealth(home, { mode: 'remote', connected: true, build: 'unknown', roster: 'agreed' });
    const lines = runDoctor(home).stdout.split('\n');
    const at = lines.findIndex((l) => l.startsWith('WARN fleet: '));
    expect(at, lines.join('\n')).toBeGreaterThanOrEqual(0);
    const remedy = lines[at + 1] ?? '';
    expect(remedy).toContain("run 'ccrc update' on the fleet host");
    expect(remedy).toContain("check 'ccrc version' there");
    expect(remedy).not.toMatch(/overlord|\bovd\b/);
  });

  it('a remedy run on another machine names the old commands even where overlord is ours here: the skew remedy', () => {
    const home = oursHere('ccrc-doctor-sn-proved-skew-');
    // On this box the ask proves overlord and ovd...
    const asked = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(ccrcIn(home))}\n. ${shq(join(home, 'ccrc', 'ccd', 'ccrc-doctor-checks'))}\n_dr_ask_names\nprintf '%s %s\\n' "$DR_CCRC" "$DR_CCD"`],
      { env: doctorEnv(home), encoding: 'utf8', timeout: 30_000 });
    expect(asked.stdout).toBe('overlord ovd\n');
    // ...and the remedy for the lagging box, the deploying machine and each box still says ccrc and ccd.
    stubHealth(home, { mode: 'remote', connected: true, build: 'skewed', roster: 'agreed' });
    const lines = runDoctor(home).stdout.split('\n');
    const at = lines.findIndex((l) => l.startsWith('FAIL fleet: the two boxes are running different builds'));
    expect(at).toBeGreaterThanOrEqual(0);
    const remedy = lines[at + 1] ?? '';
    expect(remedy).toContain("run 'ccrc rollout' from the deploying machine");
    expect(remedy).toContain("'ccrc update' on the lagging box");
    expect(remedy).toContain("the agent caches 'ccd caps' at boot");
    expect(remedy).toContain("'ccrc version' on each box");
    expect(remedy).not.toMatch(/overlord|\bovd\b/);
  });
});
