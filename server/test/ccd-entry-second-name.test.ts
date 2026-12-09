// The rebrand's second command name (phase 3, PR B; spec 2026-11-29-overlord-rebrand-design.md §5, rule 1): `ovd` is a
// second name for `ccd`, placed by `ccd/ccrc-second-names place <bin>` as the RELATIVE symlink `ovd -> ccd` beside the
// installed direct entry. This file pins that `ovd` behaves exactly as `ccd`, byte for byte: the same argv under each
// name gives the same exit code, stdout and stderr, with nothing replaced in either.
//
// WHY A LINK AND NEVER A COPY. `~/.local/bin/ccd` is the Python launcher (`ccd/ccd-entry.py`), which finds the Bash body at
// `~/.local/libexec/ccrc/ccd` from its OWN location (`body_path`): its canonical path first, then the path the kernel
// handed it, then (the `one_hop` candidate this file exists for) that path read as a link ONE hop beside itself. When
// `~/.local/bin` or `~/.local` is itself a symlink, the canonical path of `ovd` carries no `.local/bin` and `argv[0]` ends
// in `ovd`, so only `one_hop` finds the body. `one_hop` reads no name: ANY link, under any name, whose one-hop target is
// the installed `~/.local/bin/ccd` finds the same body (as the canonical candidate already did for any name in the
// ordinary layout), and the digest check still runs on whatever body is found; one case below pins a link named
// otherwise. A COPY of the launcher named `ovd` finds nothing and refuses `entry-layout`.
//
// What was measured about names: the body is started as `bash -- <body path> <argv>`, so `$0` and every message that names
// it read the body's own path under either name, and the launcher's refusals say `ccd:` whatever name started it. No byte
// differs between the two names in any row, and the rows compare the full triple with nothing replaced.
//
// FIXTURE HOME ONLY: every launcher is a fixture install under the harness HOME, spawned through `spawnSyncGroup` with the
// harness's containment (`ghContainedEnv`, contained tmux and systemctl). No argv here reaches a removal: a protected
// verb is refused by its own usage or started over an echo body.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { ghContainedEnv, installDirectEntry, type DirectEntry } from './ccdWsHelpers.js';
import { inheritedEnv } from './gitEnvStrip.js';
import { spawnSyncGroup } from './spawnGroup.js';

const SECOND_NAMES = path.resolve(__dirname, '../../ccd/ccrc-second-names');

let h: PrHarness;
let de: DirectEntry;
beforeEach(() => { h = makePrHarness('ccrc-second-name-'); });
afterEach(() => { h.cleanup(); });

/** Every variable Bash startup consumes, removed so a CONTROL is clean by construction. */
const STARTUP_KEYS = ['BASH_ENV', 'ENV', 'SHELLOPTS', 'BASHOPTS', 'CDPATH', 'GLOBIGNORE'];
const cleanEnv = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(inheritedEnv())) {
    if (k.startsWith('BASH_FUNC_') || STARTUP_KEYS.includes(k)) continue;
    env[k] = v;
  }
  return env;
};
interface Ran { code: number; stdout: string; stderr: string }
const binDir = (): string => path.join(h.home, '.local', 'bin');
/** `file` executed by the kernel (the agent's own `execFile` shape), in a process group of its own. */
const exec = (file: string, args: readonly string[], env: Record<string, string> = {}): Ran => {
  const r = spawnSyncGroup(file, [...args], {
    cwd: h.home, encoding: 'utf8', timeout: 120_000,
    env: ghContainedEnv(h.home, { ...cleanEnv(), HOME: h.home, PATH: `${binDir()}:${process.env['PATH'] ?? ''}`, ...env },
      { systemd: true, tmux: true }),
  });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};
/** The same argv under both names, through `<dir>/ccd` and `<dir>/ovd`. */
const both = (dir: string, args: readonly string[], env: Record<string, string> = {}): { ccd: Ran; ovd: Ran } =>
  ({ ccd: exec(path.join(dir, 'ccd'), args, env), ovd: exec(path.join(dir, 'ovd'), args, env) });
/** Place the link the way the installer does, by the real decider. */
const place = (dir: string): void => {
  const r = spawnSyncGroup(SECOND_NAMES, ['place', dir], {
    cwd: h.home, encoding: 'utf8', timeout: 60_000, env: ghContainedEnv(h.home, { ...cleanEnv(), HOME: h.home }),
  });
  expect(r.status, r.stderr).toBe(0);
  expect(r.stdout).toContain('second-names: ovd -> ccd placed');
  expect(fs.readlinkSync(path.join(dir, 'ovd')), 'a RELATIVE link').toBe('ccd');
};

/** A body that reports what it was started with (`$-` and its argv, NUL-terminated), so the LAUNCHER's classification is read. */
const ECHO_BODY = '#!/usr/bin/env bash\n{ printf "%s\\0" "$-"; printf "%s\\0" "$@"; } > "$HOME/argv-out"\n';
const echoed = (): { flags: string; argv: string[] } => {
  const parts = fs.readFileSync(path.join(h.home, 'argv-out'), 'utf8').split('\0');
  parts.pop();
  return { flags: parts[0] ?? '', argv: parts.slice(1) };
};
/** The body's dispatcher refusing a word that is no verb: its catch-all arm. */
const UNKNOWN_VERB = 'usage: ccd {start|';

describe('ovd is a second name for ccd, byte for byte', () => {
  it('place puts the relative link `ovd -> ccd` beside the installed launcher, and both names reach one file', () => {
    de = installDirectEntry(h.home);
    place(binDir());
    expect(fs.lstatSync(path.join(binDir(), 'ovd')).isSymbolicLink()).toBe(true);
    expect(fs.realpathSync(path.join(binDir(), 'ovd'))).toBe(fs.realpathSync(de.entry));
  }, 60_000);

  it('a protected verb refuses identically under both names, on the real body', () => {
    de = installDirectEntry(h.home);
    place(binDir());
    for (const argv of [['ws-reclaim'], ['ws-expire'], ['docs-folder'], ['ws-audit', '--session', 'x', '--expire']]) {
      const { ccd, ovd } = both(binDir(), argv);
      expect(ovd, argv.join(' ')).toEqual(ccd);
      expect(ccd.code, `${argv.join(' ')}: ${ccd.stderr.slice(0, 300)}`).not.toBe(125);
      expect(ccd.stderr, argv.join(' ')).not.toContain('refused (entry-');
    }
  }, 120_000);

  it('a protected verb starts under -p under ovd as under ccd, and an inherited BASH_ENV is dropped by both', () => {
    de = installDirectEntry(h.home, { body: ECHO_BODY });
    place(binDir());
    const marker = path.join(h.home, 'bash-env-ran');
    const rc = path.join(h.home, 'bash-env.sh');
    fs.writeFileSync(rc, `: > '${marker}'\n`);
    for (const name of ['ccd', 'ovd']) {
      const exe = path.join(binDir(), name);
      // CONTROL: an ordinary argv starts without -p, and Bash startup honours the inherited BASH_ENV.
      expect(exec(exe, ['caps'], { BASH_ENV: rc }).code, name).toBe(0);
      expect(echoed().flags.includes('p'), `${name} ordinary: flags ${echoed().flags}`).toBe(false);
      expect(fs.existsSync(marker), `${name}: the control must consume BASH_ENV`).toBe(true);
      fs.rmSync(marker);
      // A protected argv starts under -p, argv exact, and drops BASH_ENV.
      const argv = ['ws-lease-mark', '--lease', 'x'];
      expect(exec(exe, argv, { BASH_ENV: rc, BASHOPTS: 'nocasematch' }).code, name).toBe(0);
      expect(echoed().argv, name).toEqual(argv);
      expect(echoed().flags.includes('p'), `${name} protected: flags ${echoed().flags}`).toBe(true);
      expect(fs.existsSync(marker), `${name}: a protected start consumed BASH_ENV`).toBe(false);
      // A case variant starts protected too, under the second name as under the first.
      expect(exec(exe, ['WS-RM', 'demo-x'], { BASHOPTS: 'nocasematch' }).code, name).toBe(0);
      expect(echoed().flags.includes('p'), `${name} case variant: flags ${echoed().flags}`).toBe(true);
    }
  }, 120_000);

  it('an ordinary verb that is no verb hits the usage arm identically under both names', () => {
    de = installDirectEntry(h.home);
    place(binDir());
    const { ccd, ovd } = both(binDir(), ['no-such-verb-word']);
    expect(ccd.code).toBe(1);
    expect(ccd.stderr + ccd.stdout).toContain(UNKNOWN_VERB);
    expect(ovd).toEqual(ccd);
  }, 60_000);

  it('a launcher refusal (the body changed after install, entry-body-digest) is identical under both names', () => {
    de = installDirectEntry(h.home);
    place(binDir());
    fs.appendFileSync(de.body, '\n# changed after install\n');
    const { ccd, ovd } = both(binDir(), ['no-such-verb-word']);
    expect(ccd.code).toBe(125);
    expect(ccd.stderr).toContain('ccd: refused (entry-body-digest)');
    expect(ovd).toEqual(ccd);
  }, 60_000);

  it('a symlinked ~/.local/bin: both names find the body and behave identically (D-3699; one_hop)', () => {
    de = installDirectEntry(h.home);
    // Move the launcher into a real directory elsewhere and link ~/.local/bin to it: the canonical path of the launcher
    // then carries no `.local/bin`, and only the path the kernel was handed names the body.
    const real = path.join(h.home, 'real-bin');
    fs.mkdirSync(real);
    fs.renameSync(de.entry, path.join(real, 'ccd'));
    fs.rmSync(binDir(), { recursive: true });
    fs.symlinkSync(real, binDir());
    place(binDir());
    expect(fs.readlinkSync(path.join(real, 'ovd'))).toBe('ccd');
    // The linked directory's canonical path names no `.local/bin`, which is the layout under test.
    expect(fs.realpathSync(path.join(binDir(), 'ovd')).endsWith('/.local/bin/ccd')).toBe(false);
    for (const argv of [['no-such-verb-word'], ['ws-reclaim']]) {
      const { ccd, ovd } = both(binDir(), argv);
      expect(ccd.stderr, `${argv.join(' ')}: ccd must find the body`).not.toContain('refused (entry-layout)');
      expect(ovd.stderr, `${argv.join(' ')}: ovd must find the body`).not.toContain('refused (entry-layout)');
      expect(ovd, argv.join(' ')).toEqual(ccd);
    }
    const usage = both(binDir(), ['no-such-verb-word']);
    expect(usage.ovd.stderr + usage.ovd.stdout).toContain(UNKNOWN_VERB);
  }, 120_000);

  it('one_hop reads no name: a link called otherwise, one hop from ~/.local/bin/ccd, runs the same body as ccd (symlinked ~/.local/bin)', () => {
    de = installDirectEntry(h.home);
    const real = path.join(h.home, 'real-bin');
    fs.mkdirSync(real);
    fs.renameSync(de.entry, path.join(real, 'ccd'));
    fs.rmSync(binDir(), { recursive: true });
    fs.symlinkSync(real, binDir());
    fs.symlinkSync('ccd', path.join(real, 'some-other-name'));
    expect(fs.realpathSync(path.join(binDir(), 'some-other-name')).endsWith('/.local/bin/ccd')).toBe(false);
    for (const argv of [['no-such-verb-word'], ['ws-reclaim']]) {
      const ccd = exec(path.join(binDir(), 'ccd'), argv);
      const other = exec(path.join(binDir(), 'some-other-name'), argv);
      expect(other.stderr, `${argv.join(' ')}: the other name must find the body`).not.toContain('refused (entry-layout)');
      expect(other, argv.join(' ')).toEqual(ccd);
    }
  }, 120_000);

  it('a COPY of the launcher named ovd refuses entry-layout: the reason the installer places a link and never a copy', () => {
    de = installDirectEntry(h.home);
    fs.copyFileSync(de.entry, path.join(binDir(), 'ovd'));
    fs.chmodSync(path.join(binDir(), 'ovd'), 0o755);
    const r = exec(path.join(binDir(), 'ovd'), ['no-such-verb-word']);
    expect(r.code).toBe(125);
    expect(r.stderr).toContain('ccd: refused (entry-layout)');
    expect(exec(de.entry, ['no-such-verb-word']).code, 'CONTROL: the real name runs').toBe(1);
  }, 60_000);
});
