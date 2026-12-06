// `install.sh`'s survey, plan and consent (effortless install, wave 7: spec §2.1, §2.2, §2.4; contract = the plan's
// Step 1 made exact). The script is run as a person runs it on a bare machine: piped into bash with no terminal, with
// stdin closed, on a pty, and as a file. Every machine is a FIXTURE: a PATH holding only stubs and symlinks, an
// os-release sample, and a fixture root for the `/proc` and macOS probes (the two seams `CCRC_BOOTSTRAP_OS_RELEASE` and
// `CCRC_BOOTSTRAP_ROOT`). Package managers and sudo are RECORDERS, so "nothing was installed" is a missing file.
//
// Two load-bearing choices:
// - Every spawn outside the pty is `detached: true` (setsid): a test spawned from a tmux pane otherwise inherits a
//   controlling terminal, and the script's `/dev/tty` probe would reach the pane instead of failing.
// - TMPDIR, the recorders' directory and the release tree are OUTSIDE the fixture HOME, so "the HOME tree is
//   identical" is a real claim: only what the script wrote into HOME could change it.
import { describe, it, expect } from 'vitest';
import { spawnSync, type SpawnSyncOptionsWithStringEncoding, type SpawnSyncReturns } from 'node:child_process';
import {
  chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync,
} from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pty from 'node-pty';
import { mkTmp } from './tmpHelpers.js';
import { BASH32_FORBIDDEN, bash32Violations } from './bash32Helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const INSTALL_SH = join(REPO, 'install.sh');
const FIXTURES = join(here, 'fixtures', 'bootstrap');

const realPath = (name: string): string => {
  const p = spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
  if (p === '') throw new Error(`this box has no ${name} — the fixture needs it`);
  return p;
};
const BASH = realPath('bash');
// The digest tool is chosen by the HOST's platform, so this file collects on macOS too (no coreutils there): the
// fixture machine's `uname -s` says Linux on Linux rows, so install.sh asks for `sha256sum`, and on a Darwin host
// the fixture bin carries a `sha256sum` wrapper over the real `shasum -a 256`.
const IS_DARWIN_HOST = process.platform === 'darwin';
const REAL = {
  cat: realPath('cat'), tar: realPath('tar'), gzip: realPath('gzip'),
  sum: realPath(IS_DARWIN_HOST ? 'shasum' : 'sha256sum'),
  mktemp: realPath('mktemp'), mkdir: realPath('mkdir'), cp: realPath('cp'),
};
const q = (s: string): string => JSON.stringify(s);

type Pm = 'apt' | 'dnf' | 'pacman' | 'brew' | 'none';
type Tool = 'git' | 'tmux' | 'jq' | 'rsync' | 'curl' | 'flock' | 'python3' | 'venv' | 'diff' | 'gh' | 'timeout' | 'bash';

interface MachineOpts {
  os?: 'ubuntu-24.04' | 'ubuntu-20.04' | 'debian-12' | 'fedora-41' | 'fedora-39' | 'rocky-9' | 'arch' | 'macos';
  arch?: string;
  macVersion?: string;
  pm?: Pm;
  /** tools that are absent; `venv` = python3 present but without venv/ensurepip; `bash` = an old bash on darwin */
  missing?: Tool[];
  linger?: 'yes' | 'no' | 'absent';
  freeKb?: number;
  noBrew?: boolean;
  noClt?: boolean;
}

interface Machine {
  base: string; home: string; bin: string; rec: string; root: string; tmp: string; script: string; releases: string;
  env: NodeJS.ProcessEnv;
}

const ALL_TOOLS: Tool[] = ['git', 'tmux', 'jq', 'rsync', 'curl', 'flock', 'python3', 'diff', 'gh', 'timeout'];

const stub = (bin: string, name: string, body: string): void => {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
};
const recorder = (bin: string, name: string): void => stub(bin, name,
  `printf '%s\\n' "$*" >> "$CCRC_TEST_REC/${name}-argv"\nexit 0`);

/** One fixture machine: a HOME with a few files, a PATH of stubs, a fixture root, a release tree, a copy of install.sh
 *  in a directory with no `server/` (so it is release mode as a file too). */
function machine(o: MachineOpts = {}): Machine {
  const os = o.os ?? 'ubuntu-24.04';
  const darwin = os === 'macos';
  const arch = o.arch ?? 'x86_64';
  const pm: Pm = o.pm ?? (darwin ? 'brew' : os.startsWith('fedora') || os === 'rocky-9' ? 'dnf' : os === 'arch' ? 'pacman' : 'apt');
  const missing = new Set<Tool>(o.missing ?? []);
  const base = mkTmp('install-bootstrap-');
  const dirs = ['home', 'bin', 'rec', 'root', 'tmp', 'dist', 'releases'].map((d) => join(base, d));
  const [home, bin, rec, root, tmp, dist, releases] = dirs as [string, string, string, string, string, string, string];
  for (const d of dirs) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, '.bashrc'), '# user a\n');
  mkdirSync(join(home, 'notes'));
  writeFileSync(join(home, 'notes', 'x.txt'), 'keep me\n');

  // the release machinery: real extract/verify chain, a stub curl serving local:// from disk, recording into rec
  const bashVersion = missing.has('bash') ? '3.2.57(1)-release' : '5.2.15(1)-release';
  stub(bin, 'bash', `if [ "$1" = --version ]; then echo "GNU bash, version ${bashVersion} (fixture)"; exit 0; fi\nexec ${q(BASH)} "$@"`);
  symlinkSync(REAL.tar, join(bin, 'tar'));
  symlinkSync(REAL.gzip, join(bin, 'gzip'));
  if (IS_DARWIN_HOST) stub(bin, 'sha256sum', `exec ${q(REAL.sum)} -a 256 "$@"`);
  else symlinkSync(REAL.sum, join(bin, 'sha256sum'));
  symlinkSync(REAL.mktemp, join(bin, 'mktemp'));
  symlinkSync(REAL.mkdir, join(bin, 'mkdir'));
  symlinkSync(REAL.cp, join(bin, 'cp'));
  if (!missing.has('curl')) {
    stub(bin, 'curl', [
      'dest=""; url=""',
      'while [ $# -gt 0 ]; do',
      '  case "$1" in',
      '    -o) dest="$2"; shift 2 ;;',
      '    --connect-timeout|--speed-limit|--speed-time|--max-time|--max-filesize) shift 2 ;;',
      '    -*) shift ;;',
      '    *) url="$1"; shift ;;',
      '  esac',
      'done',
      'printf \'%s\\n\' "$url" >> "$CCRC_TEST_REC/curl-argv"',
      'src="${url#local://}"',
      'if [ ! -f "$src" ]; then echo "curl: (22) The requested URL returned error: 404" >&2; exit 22; fi',
      'cp "$src" "$dest"',
    ].join('\n'));
  }

  // probes
  stub(bin, 'uname', `case "$1" in -s) echo ${darwin ? 'Darwin' : 'Linux'} ;; -m) echo ${arch} ;; *) echo ${darwin ? 'Darwin' : 'Linux'} ;; esac`);
  stub(bin, 'df', `echo "Filesystem 1024-blocks Used Available Capacity Mounted on"\necho "/dev/fixture 100000000 1000 ${o.freeKb ?? 10485760} 1% /"`);
  if (darwin) {
    stub(bin, 'sw_vers', `echo ${o.macVersion ?? '15.1'}`);
    stub(bin, 'sysctl', 'case "$2" in hw.memsize) echo 17179869184 ;; hw.ncpu) echo 8 ;; *) exit 1 ;; esac');
  } else {
    mkdirSync(join(root, 'proc'), { recursive: true });
    writeFileSync(join(root, 'proc', 'meminfo'), 'MemTotal:       16384000 kB\nMemFree:         1000 kB\n');
    writeFileSync(join(root, 'proc', 'cpuinfo'),
      [0, 1, 2, 3].map((i) => `processor\t: ${i}\nmodel name\t: fixture\n`).join('\n'));
    const linger = o.linger ?? 'yes';
    if (linger !== 'absent') stub(bin, 'loginctl', `echo Linger=${linger}`);
  }
  if (darwin) {
    if (!o.noClt) mkdirSync(join(root, 'Library', 'Developer', 'CommandLineTools'), { recursive: true });
    if (!o.noBrew) {
      mkdirSync(join(root, 'opt', 'homebrew', 'bin'), { recursive: true });
      writeFileSync(join(root, 'opt', 'homebrew', 'bin', 'brew'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
  }

  // package managers and sudo: recorders
  if (pm === 'apt') recorder(bin, 'apt-get');
  if (pm === 'dnf') recorder(bin, 'dnf');
  if (pm === 'pacman') recorder(bin, 'pacman');
  if (pm === 'brew' && !o.noBrew) recorder(bin, 'brew');
  recorder(bin, 'sudo');

  // present tools
  for (const t of ALL_TOOLS) {
    if (missing.has(t) || t === 'curl') continue;
    if (t === 'python3') continue;
    stub(bin, t, 'exit 0');
  }
  if (!missing.has('python3')) {
    stub(bin, 'python3', missing.has('venv') ? 'exit 1' : 'exit 0');
  }

  const script = join(dist, 'install.sh');
  copyFileSync(INSTALL_SH, script);
  chmodSync(script, 0o755);

  const osRelease = darwin ? '/nonexistent' : join(FIXTURES, `${os}.os-release`);
  return {
    base, home, bin, rec, root, tmp, script, releases,
    env: {
      HOME: home, PATH: bin, TMPDIR: tmp, USER: 'user-a',
      CCRC_BOOTSTRAP_OS_RELEASE: osRelease, CCRC_BOOTSTRAP_ROOT: root, CCRC_TEST_REC: rec,
      CCRC_RELEASE_BASE_URL: `local://${releases}`,
    },
  };
}

/** A fixture release, laid out as GitHub's `latest/download` is: a tarball whose `ccd/ccrc` records its argv. */
function fixtureRelease(m: Machine): void {
  const payload = join(m.base, 'payload');
  mkdirSync(join(payload, 'ccd'), { recursive: true });
  writeFileSync(join(payload, 'ccd', 'ccrc'),
    '#!/bin/sh\nprintf \'%s\\n\' "$0" "$@" > "$CCRC_TEST_REC/ccrc-argv"\nexit 0\n', { mode: 0o755 });
  const relDir = join(m.releases, 'latest', 'download');
  mkdirSync(relDir, { recursive: true });
  const name = 'ccrc-v9.9.9.tar.gz';
  const t = spawnSync('tar', ['-czf', join(relDir, name), '-C', payload, '.'], { encoding: 'utf8' });
  if (t.status !== 0) throw new Error(`fixture tar failed: ${t.stderr}`);
  const digest = IS_DARWIN_HOST ? `${q(REAL.sum)} -a 256` : q(REAL.sum);
  const s = spawnSync('bash', ['-c', `${digest} '${name}' > SHA256SUMS`], { cwd: relDir, encoding: 'utf8' });
  if (s.status !== 0) throw new Error(`fixture digest failed: ${s.stderr}`);
}

interface Result { code: number; stdout: string; stderr: string }

/** `spawnSync` with `detached: true` (setsid, so no controlling terminal; measured under a pty). Node honours it for
 *  `spawnSync` but its types omit it, hence the one widening here. */
function spawnDetached(args: string[], env: NodeJS.ProcessEnv): SpawnSyncReturns<string> {
  const opts = { env, encoding: 'utf8', timeout: 30_000, detached: true, stdio: ['ignore', 'pipe', 'pipe'] };
  return spawnSync(BASH, args, opts as SpawnSyncOptionsWithStringEncoding);
}

/** Detached (no controlling terminal), stdin from /dev/null, bounded. */
function runShell(m: Machine, command: string, extraEnv: NodeJS.ProcessEnv = {}): Result {
  const r = spawnDetached(['-c', command], { ...m.env, ...extraEnv });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** `install.sh` as a file (BASH_SOURCE set, release mode: no `server/` beside it). */
const runFile = (m: Machine, args: string[] = []): Result =>
  runShell(m, `bash ${q(m.script)} ${args.map(q).join(' ')}`);
/** `cat install.sh | bash [-s -- args]`: the pipe shape. */
const runPipe = (m: Machine, args: string[] = []): Result =>
  runShell(m, `${q(REAL.cat)} ${q(m.script)} | bash${args.length > 0 ? ` -s -- ${args.map(q).join(' ')}` : ''}`);
/** `bash install.sh [args] <&-`: stdin closed for the child. */
const runClosedStdin = (m: Machine, args: string[] = []): Result =>
  runShell(m, `bash ${q(m.script)} ${args.map(q).join(' ')} <&-`);

/** The script on a pty, answering its question with `answer`. A pty merges the two streams. */
function runPty(m: Machine, answer: string): Promise<Result & { asked: boolean }> {
  return new Promise((resolve) => {
    const p = pty.spawn(BASH, ['-c', `${q(REAL.cat)} ${q(m.script)} | bash`], {
      name: 'xterm-color', cols: 200, rows: 40, cwd: m.home, env: m.env as Record<string, string>,
    });
    let out = '';
    let asked = false;
    let done = false;
    const finish = (code: number): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { p.kill(); } catch { /* already gone */ }
      resolve({ code, stdout: out, stderr: '', asked });
    };
    const timer = setTimeout(() => finish(-1), 25_000);
    p.onData((d) => {
      out += d;
      if (!asked && out.includes('proceed with this plan? [y/N]')) {
        asked = true;
        p.write(`${answer}\r`);
      }
    });
    p.onExit(({ exitCode }) => finish(exitCode));
  });
}

/** Paths and contents of a tree, for the identical-before-and-after claim. */
function snapshot(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(dir, rel)).sort()) {
    const r = join(rel, name);
    const full = join(dir, r);
    if (statSync(full).isDirectory()) { out.push(`d ${r}`, ...snapshot(dir, r)); } else { out.push(`f ${r} ${readFileSync(full, 'utf8')}`); }
  }
  return out;
}

/** What ran of the recorders (every `<name>-argv` but curl's and the hand-off's own). */
const recorderRan = (m: Machine): string[] =>
  readdirSync(m.rec).filter((f) => f.endsWith('-argv') && f !== 'curl-argv' && f !== 'ccrc-argv');
const handedOff = (m: Machine): string[] =>
  readFileSync(join(m.rec, 'ccrc-argv'), 'utf8').split('\n').filter((l) => l !== '');

const SUPPORTED = 'supported: Ubuntu 22.04+, Debian 12+, Fedora 40+, RHEL-family 9+ (dnf), macOS 14+ (Apple silicon or Intel)';
const FULL_NAMES = 'git tmux jq rsync curl flock python3 python3-venv diff gh';
const APT_FULL = 'git tmux jq rsync curl util-linux python3 python3-venv diffutils gh';

describe('install.sh bootstrap: the pipe, closed stdin and the terminal', () => {
  it('cat install.sh | bash with no terminal: prints the plan, asks nothing, exits 2, changes nothing', () => {
    const m = machine();
    const before = snapshot(m.home);
    const r = runPipe(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/^install\.sh: survey: /m);
    expect(r.stdout).toMatch(/^install\.sh: plan: fetch and verify the release \(latest\), then hand off to ccrc install$/m);
    expect(r.stderr).toMatch(/^install\.sh: no terminal to ask on — run again with --yes to proceed without a terminal$/m);
    expect(snapshot(m.home)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
    expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
  });

  it('bash -s -- --yes proceeds to the hand-off', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runPipe(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/^install\.sh: --yes: proceeding with this plan$/m);
    expect(handedOff(m).slice(1)).toEqual(['install']);
  });

  it('stdin closed for the child, no --yes: the same as the pipe (exit 2, nothing changed)', () => {
    const m = machine();
    const before = snapshot(m.home);
    const r = runClosedStdin(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toMatch(/run again with --yes to proceed without a terminal/);
    expect(snapshot(m.home)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
  });

  it('stdin closed for the child, with --yes: proceeds to the hand-off', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runClosedStdin(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual(['install']);
  });

  it('on a terminal: asks once, y proceeds to the hand-off', async () => {
    const m = machine();
    fixtureRelease(m);
    const r = await runPty(m, 'y');
    expect(r.asked, `output: ${r.stdout}`).toBe(true);
    expect(r.code, `output: ${r.stdout}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual(['install']);
  }, 45_000);

  it('on a terminal: n declines, exit 1, nothing changed, no recorder ran', async () => {
    const m = machine();
    fixtureRelease(m);
    const before = snapshot(m.home);
    const r = await runPty(m, 'n');
    expect(r.asked, `output: ${r.stdout}`).toBe(true);
    expect(r.code, `output: ${r.stdout}`).toBe(1);
    expect(r.stdout).toContain('declined — nothing on this box was changed');
    expect(snapshot(m.home)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
    expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
  }, 45_000);

  it('the checkout, -h: still prints today\'s usage', () => {
    const m = machine();
    const r = spawnDetached([INSTALL_SH, '-h'], m.env);
    expect(r.status).toBe(0);
    expect(`${r.stdout}${r.stderr}`).toMatch(/^usage: bash install\.sh — build this checkout and run 'ccrc install' \(single box, localhost\)$/m);
  });
});

describe('install.sh bootstrap: the survey and the plan, per machine', () => {
  interface Row {
    label: string; opts: MachineOpts; survey: RegExp; missing: Tool[]; plan: string | null;
  }
  const rows: Row[] = [
    { label: 'Ubuntu 24.04 amd64 (apt), flock and venv missing', opts: { os: 'ubuntu-24.04', arch: 'x86_64', missing: ['flock', 'venv'] },
      survey: /^install\.sh: survey: .*24\.04.* \(linux-amd64\), package manager apt, 16000 MiB memory, 4 cores, 10240 MiB free on the home file system, linger yes$/m,
      missing: [], plan: 'util-linux python3-venv' },
    { label: 'Ubuntu 24.04 with nothing missing', opts: { os: 'ubuntu-24.04' },
      survey: /\(linux-amd64\), package manager apt, /, missing: [], plan: null },
    { label: 'Debian 12 arm64 (apt), jq and gh missing', opts: { os: 'debian-12', arch: 'aarch64', missing: ['jq', 'gh'] },
      survey: /^install\.sh: survey: .*12.* \(linux-arm64\), package manager apt, /m, missing: [], plan: 'jq gh' },
    { label: 'Fedora 41 (dnf), flock, venv and diff missing', opts: { os: 'fedora-41', missing: ['flock', 'venv', 'diff'] },
      survey: /^install\.sh: survey: .*41.* \(linux-amd64\), package manager dnf, /m, missing: [], plan: 'util-linux python3 diffutils' },
    { label: 'Rocky 9 (dnf), git and gh missing', opts: { os: 'rocky-9', missing: ['git', 'gh'] },
      survey: /^install\.sh: survey: .*9\.4.* \(linux-amd64\), package manager dnf, /m, missing: [], plan: 'git gh' },
    { label: 'macOS 15 arm64 (brew), old bash and no timeout', opts: { os: 'macos', arch: 'arm64', missing: ['bash', 'timeout'] },
      survey: /^install\.sh: survey: macOS 15\.1 \(darwin-arm64\), package manager brew, 16384 MiB memory, 8 cores, 10240 MiB free on the home file system, linger n\/a$/m,
      missing: [], plan: 'bash coreutils' },
    { label: 'macOS 15 x86_64 (brew), tmux and flock missing; rsync is the Command Line Tools\'', opts: { os: 'macos', arch: 'x86_64', missing: ['tmux', 'flock', 'rsync'] },
      survey: /\(darwin-amd64\), package manager brew, /, missing: [], plan: 'tmux flock' },
  ];
  for (const row of rows) {
    it(`${row.label}`, () => {
      const m = machine(row.opts);
      const r = runFile(m);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
      expect(r.stdout).toMatch(row.survey);
      const line = r.stdout.split('\n').find((l) => l.startsWith('install.sh: plan: install with '));
      if (row.plan === null) expect(line).toBeUndefined();
      else expect(line).toBe(`install.sh: plan: install with ${row.opts.os === 'macos' ? 'brew' : row.opts.os?.match(/^(fedora|rocky)/) ? 'dnf' : 'apt'}: ${row.plan}`);
      if (row.opts.os === 'macos') expect(r.stdout).not.toMatch(/plan: enable linger/);
      expect(r.stdout).toMatch(/^install\.sh: plan: leave alone: .* and any Node already on this machine$/m);
      expect(recorderRan(m)).toEqual([]);
    });
  }

  it('macOS without the Command Line Tools and Homebrew: both are in the plan', () => {
    const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, noClt: true });
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/^install\.sh: plan: install the Xcode Command Line Tools \(xcode-select --install\)$/m);
    expect(r.stdout).toMatch(/^install\.sh: plan: install Homebrew with its official installer$/m);
  });

  it('Arch Linux is refused by name with the tool names, no plan and no question', () => {
    const m = machine({ os: 'arch', pm: 'pacman' });
    const before = snapshot(m.home);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain(`install.sh: refused: Arch Linux (arch, package manager pacman) is not supported — ${SUPPORTED}`);
    expect(r.stderr).toContain(`install.sh: Overlord needs: ${FULL_NAMES}`);
    expect(r.stdout).not.toMatch(/plan:/);
    expect(`${r.stdout}${r.stderr}`).not.toMatch(/proceed with this plan|no terminal to ask on/);
    expect(snapshot(m.home)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
  });

  it('Ubuntu 20.04 is refused by name with the apt full list', () => {
    const m = machine({ os: 'ubuntu-20.04' });
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain(`install.sh: refused: Ubuntu 20.04 is not supported — ${SUPPORTED}`);
    expect(r.stderr).toContain(`install.sh: Overlord needs: ${APT_FULL}`);
    expect(r.stdout).not.toMatch(/plan:/);
  });

  it('Fedora 39 is refused by name with the dnf full list', () => {
    const r = runFile(machine({ os: 'fedora-39' }));
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain(`install.sh: refused: Fedora Linux 39 is not supported — ${SUPPORTED}`);
    expect(r.stderr).toContain('install.sh: Overlord needs: git tmux jq rsync curl util-linux python3 diffutils gh');
    expect(r.stdout).not.toMatch(/plan:/);
  });

  it('macOS 13 is refused by name with the brew full list', () => {
    const r = runFile(machine({ os: 'macos', arch: 'arm64', macVersion: '13.6' }));
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain(`install.sh: refused: macOS 13.6 is not supported — ${SUPPORTED}`);
    expect(r.stderr).toContain('install.sh: Overlord needs: git bash tmux flock jq coreutils gh');
    expect(r.stdout).not.toMatch(/plan:/);
  });

  it('a riscv64 processor is refused by name', () => {
    const m = machine({ os: 'ubuntu-24.04', arch: 'riscv64' });
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain('install.sh: refused: the processor riscv64 is not supported — ');
    expect(r.stderr).toMatch(/^install\.sh: Overlord needs: /m);
    expect(r.stdout).not.toMatch(/plan:/);
  });
});

describe('install.sh bootstrap: linger', () => {
  const LINGER_LINE = 'install.sh: plan: enable linger for user-a (sudo loginctl enable-linger user-a)';
  it('Linger=yes: survey says linger yes and no linger line', () => {
    const r = runFile(machine({ linger: 'yes' }));
    expect(r.stdout).toMatch(/, linger yes$/m);
    expect(r.stdout).not.toContain('plan: enable linger');
  });
  it('Linger=no: the plan names the sudo command', () => {
    const r = runFile(machine({ linger: 'no' }));
    expect(r.stdout).toMatch(/, linger no$/m);
    expect(r.stdout.split('\n')).toContain(LINGER_LINE);
  });
  it('no loginctl on PATH reads as linger no, and the plan lists it', () => {
    const r = runFile(machine({ linger: 'absent' }));
    expect(r.stdout).toMatch(/, linger no$/m);
    expect(r.stdout.split('\n')).toContain(LINGER_LINE);
  });
  it('darwin: linger n/a, no linger line', () => {
    const r = runFile(machine({ os: 'macos', arch: 'arm64' }));
    expect(r.stdout).toMatch(/, linger n\/a$/m);
    expect(r.stdout).not.toContain('plan: enable linger');
  });
});

describe('install.sh bootstrap: refusals and a missing package', () => {
  it('2 GiB free on the home file system: refused before any plan, nothing changed', () => {
    const m = machine({ freeKb: 2097152 });
    const before = snapshot(m.home);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain('install.sh: refused: 2048 MiB free on the home file system, and the install needs at least 3072 MiB — nothing on this box was changed');
    expect(r.stdout).not.toMatch(/plan:/);
    expect(snapshot(m.home)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
  });

  it('--yes with jq missing (no wave 8): exit 5, the administrator line, nothing installed, nothing fetched', () => {
    const m = machine({ missing: ['jq'] });
    fixtureRelease(m);
    const before = snapshot(m.home);
    const r = runFile(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
    expect(r.stderr).toContain('install.sh: waiting for an administrator to install the packages — run this, then run the install command again:');
    expect(r.stderr.split('\n')).toContain('  sudo apt-get update && sudo apt-get install -y jq');
    expect(recorderRan(m)).toEqual([]);
    expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
    expect(existsSync(join(m.rec, 'ccrc-argv'))).toBe(false);
    expect(snapshot(m.home)).toEqual(before);
  });
});

describe('install.sh bootstrap: flags and probes', () => {
  it('--role before --release, piped with --yes: the role reaches ccrc install, --yes does not', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runPipe(m, ['--role', 'fleet', '--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual(['install', '--role', 'fleet']);
  });

  it('--yes after --release is consumed, and any other argument there still passes through', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runFile(m, ['--release', '--yes', '--cleanup=shadow']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual(['install', '--cleanup=shadow']);
  });

  it('--role with no value is a usage error, before the survey', () => {
    const m = machine();
    const r = runFile(m, ['--role']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toMatch(/^install\.sh: --role needs a value$/m);
    expect(r.stdout).not.toMatch(/survey:/);
  });

  it('an unknown argument before --release exits 2, before the survey', () => {
    const r = runFile(machine(), ['--dry-run']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/^install\.sh: unknown argument: --dry-run$/m);
    expect(r.stdout).not.toMatch(/survey:/);
  });

  // The venv probe RUNS python3; on a Mac without the Command Line Tools that is Apple's shim, which opens a dialog
  // before anyone consented. The Linux row is the control: the same recorder does run there.
  const pythonRecorder = `printf '%s\\n' "$*" >> "$CCRC_TEST_REC/python3-argv"\nexit 0`;
  it('darwin: the survey never runs python3', () => {
    const m = machine({ os: 'macos', arch: 'arm64' });
    stub(m.bin, 'python3', pythonRecorder);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(existsSync(join(m.rec, 'python3-argv'))).toBe(false);
  });
  it('linux: the survey runs python3 for the venv probe (the control)', () => {
    const m = machine();
    stub(m.bin, 'python3', pythonRecorder);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(existsSync(join(m.rec, 'python3-argv'))).toBe(true);
  });

  // An empty value is already 0 in bash arithmetic; a word is not (under `set -u` it is an unbound variable), so the
  // row plants a word.
  it('a MemTotal line whose value is not a number reads as 0 MiB, never a crash', () => {
    const m = machine();
    writeFileSync(join(m.root, 'proc', 'meminfo'), 'MemTotal: unknown kB\nMemFree: 1000 kB\n');
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/, 0 MiB memory, /);
  });
});

describe('install.sh is held to the bash 3.2 subset', () => {
  it('today\'s install.sh has no bash 4.x-only construct', () => {
    expect(bash32Violations(readFileSync(INSTALL_SH, 'utf8'))).toEqual([]);
  });

  it('a declare -A planted in a copy of install.sh is named', () => {
    const text = readFileSync(INSTALL_SH, 'utf8');
    const lines = text.split('\n').length;
    expect(bash32Violations(`${text}\ndeclare -A seen=()\n`)).toEqual([`line ${lines + 1}: declare -A`]);
  });

  it('bash 3.2 syntax that looks alike is not flagged', () => {
    const ok = [
      'n=${#s}', 'x="${s%%"$m"*}"', "case $s in *'#'*) : ;; esac", 'echo "${BASH_REMATCH[1]}"', 'last="${s: -1}"',
      'v="${!name:-}"', 'printf -v "$name" %s "$default"', '[[ "$v" =~ ^[0-9]+$ ]] && :', 'local a="$1" b',
      'echo "${PASS[@]+"${PASS[@]}"}"', 'cmd >"$f"', 'echo "usage: use mapfile? no"', 'echo "${1}>"',
      'case $x in a) : ;; b) : ;; esac', 'x=${y:-}  # local -A in prose',
    ];
    for (const line of ok) expect(bash32Violations(line), line).toEqual([]);
  });

  for (const c of BASH32_FORBIDDEN) {
    it(`names ${c.name} on its line, and not in a comment`, () => {
      expect(bash32Violations(`echo ok\n${c.sample}\necho done`)).toContain(`line 2: ${c.name}`);
      expect(bash32Violations(`# ${c.sample}\n    # ${c.sample}`)).toEqual([]);
      expect(bash32Violations(`echo ok # ${c.sample}`)).toEqual([]);
    });
  }
});
