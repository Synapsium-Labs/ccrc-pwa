// `_svc_domain`, the launchd domain every service call names (effortless install wave 11, final fix wave 1; D-9472).
//
// launchd makes a `gui/<uid>` domain only for a user logged in at the window server. A user reached over ssh (a Mac
// nobody sits at, or the install proof's fresh user reached through `sudo -iu`) has the `user/<uid>` domain, where
// Background agents run, and `launchctl bootstrap gui/<uid>` fails for them. The function keeps today's answer for
// everyone who has the gui domain and falls back only when it is absent:
//   - this user owns the console -> `gui/<uid>`, with NO launchctl call;
//   - else one `_svc_launchctl print gui/<uid>` probe: it succeeds -> `gui/<uid>` (a desktop user who does not own the
//     console), it fails -> `user/<uid>`; the answer is kept in a global for the shell.
// Both `ccd/ccd` and `ccd/ccrc` carry it, each with its own spelling by design, and the two copies are kept identical.
//
// The cases cut the function (and the two variables beside it) out of each script and run it in a bash of its own,
// pointing the console variable at a fixture file after the definitions and shadowing `_svc_launchctl` with a function
// that records its calls. Nothing here runs launchctl, ccd or ccrc.
import { describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASH, REPO } from './sweepFixture.js';
import { ghContainedEnv } from './ccdWsHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const FILES = ['ccd/ccd', 'ccd/ccrc'] as const;
const UID = process.getuid?.() ?? 0;
const AS_ROOT = UID === 0;

/** The text of `_svc_domain` from its first line to its closing brace line (or the one line it fits on). */
function functionText(file: string): string {
  const lines = readFileSync(join(REPO, file), 'utf8').split('\n');
  const at = lines.findIndex((l) => /^_svc_domain\(\) \{/.test(l));
  expect(at, `${file} defines _svc_domain`).toBeGreaterThanOrEqual(0);
  if (/\}\s*$/.test(lines[at]!)) return lines[at]!;
  const end = lines.findIndex((l, i) => i > at && /^\}/.test(l));
  expect(end, `${file}: _svc_domain has a closing brace line`).toBeGreaterThan(at);
  return lines.slice(at, end + 1).join('\n');
}

/** The line that sets `name` beside the function, or '' when the file has none (the old function). */
function varLine(file: string, name: string): string {
  return readFileSync(join(REPO, file), 'utf8').split('\n').find((l) => l.startsWith(`${name}=`)) ?? '';
}

function scratch(): string {
  return mkdtempSync(join(tmpdir(), 'ccrc-svc-domain-'));
}

interface Run { out: string; calls: string[] }

/** Define the function from `file`, point the console variable at `consolePath`, shadow `_svc_launchctl` (it records
 *  its argv to a log and answers `probeRc`), then run `body` (default: one call). */
function run(file: string, consolePath: string, probeRc: number, body = 'printf %s "$(_svc_domain)"'): Run {
  const dir = scratch();
  const log = join(dir, 'launchctl-calls');
  const script = [
    varLine(file, '_SVC_CONSOLE'),
    varLine(file, '_SVC_DOMAIN_PROBED'),
    functionText(file),
    '_SVC_CONSOLE="$1"',
    'LC_LOG="$2"; LC_RC="$3"',
    '_svc_launchctl() { printf "%s\\n" "$*" >> "$LC_LOG"; return "$LC_RC"; }',
    body,
  ].join('\n');
  const r = spawnSyncGroup(BASH, ['-c', script, 'svc-domain-under-test', consolePath, log, String(probeRc)], {
    env: { PATH: '/nonexistent', HOME: tmpdir() },
    encoding: 'utf8',
    timeout: 20_000,
  });
  expect(r.status, r.stderr).toBe(0);
  expect(r.stderr, 'the function writes nothing to stderr, even on an empty PATH').toBe('');
  const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter((l) => l !== '') : [];
  return { out: r.stdout, calls };
}

function myConsole(): string {
  const mine = join(scratch(), 'console');
  writeFileSync(mine, '');
  return mine;
}

describe.each(FILES)('_svc_domain in %s: gui wherever the user has it, user/<uid> only when launchd has no gui domain (D-9472)', (file) => {
  it('S1 a console this user owns answers gui/<uid> and makes NO launchctl call, even if one would fail', () => {
    const r = run(file, myConsole(), 1);
    expect(r.out).toBe(`gui/${UID}`);
    expect(r.calls, 'the console owner path adds no launchctl hit').toEqual([]);
  });

  (AS_ROOT ? it.skip : it)('S2 not the console owner, and launchd answers gui/<uid>: gui/<uid> (a fast-user-switch session)', () => {
    // `/` is root's on Linux and on macOS.
    const r = run(file, '/', 0);
    expect(r.out).toBe(`gui/${UID}`);
    expect(r.calls).toEqual([`print gui/${UID}`]);
  });

  (AS_ROOT ? it.skip : it)('S3 not the console owner, and launchd has no gui domain: user/<uid> (the fallback)', () => {
    const r = run(file, '/', 1);
    expect(r.out).toBe(`user/${UID}`);
    expect(r.calls).toEqual([`print gui/${UID}`]);
  });

  it('S3b a console path that does not exist is not owned: it asks launchd, and answers by it', () => {
    const missing = join(scratch(), 'no-such-console');
    expect(run(file, missing, 1).out).toBe(`user/${UID}`);
    expect(run(file, missing, 0).out).toBe(`gui/${UID}`);
  });

  (AS_ROOT ? it.skip : it)('S4 the probe is asked once per shell: a second call in the same shell makes no launchctl call', () => {
    // Called bare (no `$(…)`), so the kept answer is the parent's. The two answers are written to a file.
    const dir = scratch();
    const outFile = join(dir, 'answers');
    const r = run(file, '/', 1, `_svc_domain > "${outFile}"; _svc_domain >> "${outFile}"`);
    expect(r.calls).toEqual([`print gui/${UID}`]);
    expect(readFileSync(outFile, 'utf8')).toBe(`user/${UID}user/${UID}`);
  });

  it('S5 the console path and the kept answer are variables set once beside the function; the console defaults to /dev/console and CCRC_SVC_CONSOLE, the harness seam, moves it', () => {
    const line = varLine(file, '_SVC_CONSOLE');
    expect(line).toBe('_SVC_CONSOLE="${CCRC_SVC_CONSOLE:-/dev/console}"');
    expect(varLine(file, '_SVC_DOMAIN_PROBED')).toBe('_SVC_DOMAIN_PROBED=');
    const read = (env: Record<string, string>): string => spawnSync(BASH, ['-c', `${line}\nprintf %s "$_SVC_CONSOLE"`], { env: { PATH: '/nonexistent', ...env }, encoding: 'utf8' }).stdout;
    expect(read({}), 'unset: the real console').toBe('/dev/console');
    expect(read({ CCRC_SVC_CONSOLE: '' }), 'empty: the real console').toBe('/dev/console');
    expect(read({ CCRC_SVC_CONSOLE: '/some/fixture' }), 'set: the fixture').toBe('/some/fixture');
  });

  it('S6 the console owner path forks nothing, and the one external command is the single probe after it', () => {
    const body = functionText(file);
    expect(body).not.toMatch(/\$\(|`|<\(|\|/);
    // No command other than shell builtins and the one probe: the usual forks are named and refused.
    expect(body).not.toMatch(/\b(id|stat|ls|test|grep|sed|awk|uname|command|env)\b\s+[-\w"$]/);
    expect(body.match(/_svc_launchctl/g)).toHaveLength(1);
    const lines = body.split('\n');
    const own = lines.findIndex((l) => /\[ -O "\$_SVC_CONSOLE" \]/.test(l));
    const probe = lines.findIndex((l) => /_svc_launchctl print "gui\/\$UID"/.test(l));
    expect(own, 'the console test is there').toBeGreaterThanOrEqual(0);
    expect(probe, 'the probe is there, after it').toBeGreaterThan(own);
    expect(lines[own], 'the owner returns before the probe').toMatch(/printf 'gui\/%s' "\$UID"; return 0; fi/);
  });
});

describe('_svc_domain: the harness seam', () => {
  it.each(FILES)('S8 %s: a contained harness env makes this user the console owner, so a simulated Mac takes the gui path with no probe', (file) => {
    const home = scratch();
    const env = ghContainedEnv(home, {});
    expect(env['CCRC_SVC_CONSOLE'], 'the contained env names a console under HOME').toBe(join(home, 'svc-console'));
    const script = [varLine(file, '_SVC_CONSOLE'), functionText(file), '_svc_launchctl() { echo probed; return 1; }', '_svc_domain'].join('\n');
    const r = spawnSync(BASH, ['-c', script], { env: { PATH: '/nonexistent', CCRC_SVC_CONSOLE: env['CCRC_SVC_CONSOLE']! }, encoding: 'utf8' });
    expect(r.stdout).toBe(`gui/${UID}`);
    // A case that names its own console keeps it.
    expect(ghContainedEnv(home, { CCRC_SVC_CONSOLE: '/' })['CCRC_SVC_CONSOLE']).toBe('/');
  });
});

describe('_svc_domain: the two copies are one function', () => {
  it('S7 ccd/ccd and ccd/ccrc spell the function and its two variables identically', () => {
    expect(functionText('ccd/ccd')).toBe(functionText('ccd/ccrc'));
    expect(varLine('ccd/ccd', '_SVC_CONSOLE')).toBe(varLine('ccd/ccrc', '_SVC_CONSOLE'));
    expect(varLine('ccd/ccd', '_SVC_DOMAIN_PROBED')).toBe(varLine('ccd/ccrc', '_SVC_DOMAIN_PROBED'));
  });
});
