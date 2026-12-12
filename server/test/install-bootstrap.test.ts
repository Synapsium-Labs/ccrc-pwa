// `install.sh`'s survey, plan and consent (effortless install, wave 7: spec §2.1, §2.2, §2.4; contract = the plan's
// Step 1 made exact). The script is run as a person runs it on a bare machine: piped into bash with no terminal, with
// stdin closed, on a pty, and as a file. Every machine is a FIXTURE: a PATH holding only stubs and symlinks, an
// os-release sample, and a fixture root for the `/proc` and macOS probes (the two seams `CCRC_BOOTSTRAP_OS_RELEASE` and
// `CCRC_BOOTSTRAP_ROOT`). Package managers and sudo are RECORDERS, so "nothing was installed" is a missing file.
//
// Two load-bearing choices:
// - Every spawn outside the pty is `detached: true` (setsid): a test spawned from a tmux pane otherwise inherits a
//   controlling terminal, and the script's `/dev/tty` probe would reach the pane instead of failing.
// - "Nothing changed" compares two trees before and after, the fixture HOME and the TMPDIR the script is given (the
//   release arm stages its download there, with `mktemp -d`). The recorders' directory and the release tree are
//   outside both. The claim is real, measured: a copy of install.sh that runs `mktemp -d` before the consent reds
//   every "nothing changed" row through the TMPDIR tree, and one that writes a file into HOME there reds them through
//   the HOME tree.
import { describe, it, expect } from 'vitest';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import {
  appendFileSync, chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, statSync,
  symlinkSync, writeFileSync,
} from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pty from 'node-pty';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';
import { BASH32_FORBIDDEN, bash32Violations } from './bash32Helpers.js';
import { PN_PIN_VERSION, writeDotNode } from './privateNodeFixture.js';
import {
  HEALTHY_SHA, REPO as DOCTOR_REPO, SIZING_OP_CLOSURE, containedPath, doctorEnv, ghStub, healthy, linkReal, unstub,
} from './ccrc-doctorFixture.js';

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
  // the bootstrap reads the completed-install record's inode (`ls -di`) before and after the staged install (D-9573)
  ls: realPath('ls'),
  // what the private Node's fetch (ccd/lib/private-node.sh) and the EXIT trap's cleanup run through PATH
  grep: realPath('grep'), sed: realPath('sed'), tr: realPath('tr'), rm: realPath('rm'), mv: realPath('mv'),
  // The apt step once ran `sudo env NAME=value apt-get …`, and this link was for that `env`. install.sh now runs plain
  // `sudo apt-get …` (a command-limited sudoers rule can list apt-get and not env), so nothing reads this link any more:
  // measured, a run of this file without it is green. Kept as fixture plumbing, linked into every machine's bin.
  env: realPath('env'),
};
const q = (s: string): string => JSON.stringify(s);
/** Every regular-expression metacharacter of `s`, the backslash included, escaped: the text matches itself and nothing else. */
const reEscape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
  /** the whole body of the `df` stub, instead of the one that reports `freeKb` */
  dfBody?: string;
  /** what `uname -s` answers, instead of Linux or Darwin */
  unameS?: string;
  noBrew?: boolean;
  noClt?: boolean;
  /** the `sudo` on PATH: `password` (default: `-n` fails, `-v` succeeds, a command is recorded and run), `passwordless`
   *  (`-n` succeeds too) or `none` (no sudo on PATH) */
  sudo?: 'passwordless' | 'password' | 'denied' | 'none';
  /** an `id` that answers `-u` with 0 */
  root?: boolean;
  /** an executable `~/.local/bin/claude` is already there */
  claude?: boolean;
  /** the package recorders also plant a present-tool stub for each package they are asked to install, so a later run
   *  of the script finds the tool (util-linux is flock, diffutils is diff) */
  installPlants?: boolean;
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

/** A package manager's recorder: its argv to `<name>-argv`, `<name> <verb>` to `events` (the order across recorders and
 *  installers), and, when asked to (CCRC_TEST_PLANT), a present-tool stub for each package an `install` names. */
const packageBody = (name: string): string => [
  `printf '%s\\n' "$*" >> "$CCRC_TEST_REC/${name}-argv"`,
  `printf '%s %s\\n' ${name} "$1" >> "$CCRC_TEST_REC/events"`,
  'case " $* " in *" install "*) ;; *) exit 0 ;; esac',
  '[ -n "${CCRC_TEST_PLANT:-}" ] || exit 0',
  'for a in "$@"; do',
  '  case "$a" in -*|install|http*|*\\(*) continue ;; util-linux) a=flock ;; diffutils) a=diff ;; python3-venv) continue ;; esac',
  '  cp "$CCRC_TEST_TOOL" "$CCRC_TEST_BIN/$a"',
  'done',
  'exit 0',
].join('\n');
/** The fixture `sudo` (see `MachineOpts.sudo`); a case plants a different one between two runs with this. */
const sudoStub = (bin: string, mode: 'passwordless' | 'password' | 'denied'): void => stub(bin, 'sudo', [
  'printf \'%s\\n\' "$*" >> "$CCRC_TEST_REC/sudo-calls"',
  'printf \'sudo %s\\n\' "$*" >> "$CCRC_TEST_REC/events"',
  `case "$1" in -n) exit ${mode === 'passwordless' ? 0 : 1} ;; -v) exit ${mode === 'denied' ? 1 : 0} ;; -k) exit 0 ;; esac`,
  'printf \'%s\\n\' "$*" >> "$CCRC_TEST_REC/sudo-argv"',
  'while :; do case "$1" in *=*) export "$1"; shift ;; *) break ;; esac; done',
  'exec "$@"',
].join('\n'));
/** Homebrew's `brew`: it answers `--prefix` and `shellenv` itself and records anything else like a package manager. */
const brewBody = (prefix: string): string => [
  `case "$1" in --prefix) echo ${q(prefix)}; exit 0 ;; shellenv) echo 'export PATH="${prefix}/bin:$PATH"'; exit 0 ;; esac`,
  packageBody('brew'),
].join('\n');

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
  for (const t of ['grep', 'sed', 'tr', 'rm', 'mv', 'env', 'ls'] as const) symlinkSync(REAL[t], join(bin, t));
  // macOS's digest tool, for a fixture whose `uname -s` says Darwin: it takes `-a 256` and digests with the real tool
  stub(bin, 'shasum', `[ "$1" = -a ] && shift 2\nexec ${q(REAL.sum)}${IS_DARWIN_HOST ? ' -a 256' : ''} "$@"`);
  // The finish: `ccrc setup` and `ccrc doctor` run from the placed `~/.local/bin/ccrc`, a recorder here. It appends
  // `<args>` to `order` (the payload's install appends its own line there) and the Node it saw to `node-seen`.
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  // A verb that is asked to (CCRC_TEST_READ_STDIN) counts the lines it can read from its stdin into `<verb>-stdin`.
  stub(join(home, '.local', 'bin'), 'ccrc', [
    'if [ -n "${CCRC_TEST_READ_STDIN:-}" ]; then n=0; while read -r x; do n=$((n + 1)); done; printf \'%s\\n\' "$n" > "$CCRC_TEST_REC/$1-stdin"; fi',
    'printf \'%s\\n\' "$*" >> "$CCRC_TEST_REC/order"',
    'printf \'%s %s\\n\' "$1" "${CCRC_TEST_BASH:-plain}" >> "$CCRC_TEST_REC/interp"',
    'printf \'%s %s %s\\n\' "$1" "${CCRC_NODE:-unset}" "${CCRC_NODE_PATH_PREFIX:-unset}" >> "$CCRC_TEST_REC/node-seen"',
    'case "$1" in setup) exit "${CCRC_TEST_SETUP_RC:-0}" ;; doctor) exit "${CCRC_TEST_DOCTOR_RC:-0}" ;; esac',
    'exit 0',
  ].join('\n'));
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
  const unameS = o.unameS ?? (darwin ? 'Darwin' : 'Linux');
  stub(bin, 'uname', `case "$1" in -s) echo ${unameS} ;; -m) echo ${arch} ;; *) echo ${unameS} ;; esac`);
  stub(bin, 'df', o.dfBody
    ?? `echo "Filesystem 1024-blocks Used Available Capacity Mounted on"\necho "/dev/fixture 100000000 1000 ${o.freeKb ?? 10485760} 1% /"`);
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
      stub(join(root, 'opt', 'homebrew', 'bin'), 'brew', brewBody(join(root, 'opt', 'homebrew')));
    }
  }

  // package managers: recorders (the ones that plant what they "install" do it only when asked)
  const toolSrc = join(base, 'tool-present');
  writeFileSync(toolSrc, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const pkgRecorder = (name: string): void => stub(bin, name, packageBody(name));
  if (pm === 'apt') pkgRecorder('apt-get');
  if (pm === 'dnf') pkgRecorder('dnf');
  if (pm === 'pacman') recorder(bin, 'pacman');
  if (pm === 'brew' && !o.noBrew) stub(bin, 'brew', brewBody(join(root, 'opt', 'homebrew')));
  // sudo: every call is logged to `sudo-calls` (the probes too); a command is recorded to `sudo-argv` and run, after
  // the `NAME=value` words `sudo` accepts before it are exported. `-n` is the passwordless probe, `-v` the grant.
  const sudoMode = o.sudo ?? 'password';
  if (sudoMode !== 'none') sudoStub(bin, sudoMode);
  if (o.root === true) stub(bin, 'id', 'case "$1" in -u) echo 0 ;; -un) echo user-a ;; *) exit 1 ;; esac');
  if (o.claude === true) stub(join(home, '.local', 'bin'), 'claude', 'exit 0');
  // the two vendor installers, served like any other URL: each records that it ran and places what it installs
  const claudeSrc = join(base, 'claude-src');
  writeFileSync(claudeSrc, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  writeFileSync(join(base, 'claude-installer.sh'), [
    'printf \'%s\\n\' ran >> "$CCRC_TEST_REC/claude-installer-ran"',
    'printf \'%s\\n\' claude-installer >> "$CCRC_TEST_REC/events"',
    'mkdir -p "$HOME/.local/bin"',
    `cp ${q(claudeSrc)} "$HOME/.local/bin/claude"`,
  ].join('\n') + '\n');
  const brewSrc = join(base, 'brew-src');
  writeFileSync(brewSrc, `${brewBody(join(root, 'opt', 'homebrew'))}\n`.replace(/^/, '#!/bin/sh\n'), { mode: 0o755 });
  writeFileSync(join(base, 'brew-installer.sh'), [
    'printf \'%s\\n\' "NONINTERACTIVE=${NONINTERACTIVE:-unset}" >> "$CCRC_TEST_REC/brew-installer-ran"',
    'printf \'%s\\n\' brew-installer >> "$CCRC_TEST_REC/events"',
    'mkdir -p "$CCRC_BOOTSTRAP_ROOT/opt/homebrew/bin"',
    `cp ${q(brewSrc)} "$CCRC_BOOTSTRAP_ROOT/opt/homebrew/bin/brew"`,
  ].join('\n') + '\n');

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
      CCRC_CLAUDE_INSTALLER_URL: `local://${join(base, 'claude-installer.sh')}`,
      CCRC_BREW_INSTALLER_URL: `local://${join(base, 'brew-installer.sh')}`,
      CCRC_TEST_BIN: bin, CCRC_TEST_TOOL: toolSrc,
      ...(o.installPlants === true ? { CCRC_TEST_PLANT: '1' } : {}),
    },
  };
}

interface ReleaseOpts {
  /** the platforms that get a bundle line in SHA256SUMS and a bundle tarball; default the three a bundle is built for */
  bundles?: string[];
  /** platforms whose bundle line appears twice */
  duplicate?: string[];
  /** bundle bytes changed after the digest was taken */
  tamperBundle?: boolean;
  /** the fixture Node tarball's bytes changed after the pin's digest was taken */
  tamperNode?: boolean;
  /** the payload of an older release: no private-node library, no pin */
  noPrivateNode?: boolean;
}
const NODE_PLAT: Record<string, string> = {
  'linux-amd64': 'linux-x64', 'linux-arm64': 'linux-arm64', 'darwin-arm64': 'darwin-arm64', 'darwin-amd64': 'darwin-x64',
};
const LINE1 = 'ccrc-v9.9.9.tar.gz';
const bundleName = (plat: string): string => `ccrc-v9.9.9-${plat}.tar.gz`;
const digestOf = (file: string): string => {
  const r = spawnSync(REAL.sum, IS_DARWIN_HOST ? ['-a', '256', file] : [file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`fixture digest failed: ${r.stderr}`);
  return r.stdout.split(' ')[0]!;
};
const tarUp = (out: string, cwd: string): void => {
  const t = spawnSync('tar', ['-czf', out, '-C', cwd, '.'], { encoding: 'utf8' });
  if (t.status !== 0) throw new Error(`fixture tar failed: ${t.stderr}`);
};

/** A fixture release, laid out as GitHub's `latest/download` is: line 1 the platform-free tarball, then the platform
 *  bundles. Every tarball's `ccd/ccrc` is a recorder: it appends `install …` to `order`, the Node it saw to `node-seen`,
 *  the asset it came from to `asset`, and exits `$CCRC_TEST_INSTALL_RC`. A newer tree also carries a COPY of the real
 *  private-node library and a pin naming a fixture Node (served from a local dist directory through
 *  `CCRC_NODE_DIST_URL`, which this sets on the machine's environment). */
function fixtureRelease(m: Machine, opts: ReleaseOpts = {}): void {
  const nodeVer = PN_PIN_VERSION;
  const distDir = join(m.base, 'nodedist', `v${nodeVer}`);
  mkdirSync(distDir, { recursive: true });
  const pinLines = [`CCRC_NODE_VERSION=${nodeVer}`];
  for (const nplat of Object.values(NODE_PLAT)) {
    const src = join(m.base, 'nodesrc', nplat);
    mkdirSync(join(src, `node-v${nodeVer}-${nplat}`, 'bin'), { recursive: true });
    writeFileSync(join(src, `node-v${nodeVer}-${nplat}`, 'bin', 'node'), [
      '#!/bin/sh', `if [ "\${1:-}" = --version ]; then echo "v${nodeVer}"; exit 0; fi`, `exec '${process.execPath}' "$@"`,
    ].join('\n') + '\n', { mode: 0o755 });
    const tgz = join(distDir, `node-v${nodeVer}-${nplat}.tar.gz`);
    tarUp(tgz, src);
    pinLines.push(`CCRC_NODE_SHA256_${nplat.replace('-', '_')}=${digestOf(tgz)}`);
    if (opts.tamperNode) appendFileSync(tgz, 'bytes added after the pin took its digest');
  }
  m.env['CCRC_NODE_DIST_URL'] = `local://${join(m.base, 'nodedist')}`;

  const payloadOf = (label: string, asset: string): string => {
    const payload = join(m.base, `payload-${label}`);
    mkdirSync(join(payload, 'ccd', 'lib'), { recursive: true });
    mkdirSync(join(payload, 'deploy'), { recursive: true });
    // It models `cmd_install`'s two facts the bootstrap meets: `--private-node` is refused (exit 2) on a box whose
    // completed-install record exists (`-e` or a symlink), and a successful install (exit 0 or 3) writes that record.
    writeFileSync(join(payload, 'ccd', 'ccrc'), [
      '#!/bin/sh',
      'printf \'%s\\n\' "$0" "$@" > "$CCRC_TEST_REC/ccrc-argv"',
      'if [ -n "${CCRC_TEST_READ_STDIN:-}" ]; then n=0; while read -r x; do n=$((n + 1)); done; printf \'%s\\n\' "$n" > "$CCRC_TEST_REC/install-stdin"; fi',
      'marker="$HOME/.ccrc/installed"',
      'for a in "$@"; do',
      '  if [ "$a" = --private-node ] && { [ -e "$marker" ] || [ -L "$marker" ]; }; then',
      '    echo "ccrc: --private-node is for a fresh install only; this box is installed" >&2; exit 2',
      '  fi',
      'done',
      'printf \'%s\\n\' "$*" >> "$CCRC_TEST_REC/order"',
      'printf \'%s\\n\' "$PATH" > "$CCRC_TEST_REC/install-path"',
      'printf \'%s\\n\' ccrc-install >> "$CCRC_TEST_REC/events"',
      'printf \'%s %s\\n\' "$1" "${CCRC_TEST_BASH:-plain}" >> "$CCRC_TEST_REC/interp"',
      'printf \'%s %s %s\\n\' "$1" "${CCRC_NODE:-unset}" "${CCRC_NODE_PATH_PREFIX:-unset}" >> "$CCRC_TEST_REC/node-seen"',
      'read -r a < "${0%/*}/../ASSET"; printf \'%s\\n\' "$a" > "$CCRC_TEST_REC/asset"',
      'rc="${CCRC_TEST_INSTALL_RC:-0}"',
      // An OLDER tree (D-9573) writes the record the way every real tree does, to a temp file moved onto the name (a new
      // inode each time), and does so whatever it exits; CCRC_TEST_RECORD_MV models that. CCRC_TEST_INSTALL_STEP is the
      // step marker's line, as a tree from update management W4 on leaves it after a death (`~/.ccrc/install-step`).
      'if [ -n "${CCRC_TEST_INSTALL_STEP:-}" ]; then mkdir -p "$HOME/.ccrc"; printf \'%s\\n\' "$CCRC_TEST_INSTALL_STEP" > "$HOME/.ccrc/install-step"; fi',
      'if [ -n "${CCRC_TEST_LS_HEAL:-}" ]; then : > "$CCRC_TEST_REC/ls-ok"; fi',
      'if [ -n "${CCRC_TEST_RECORD_MV:-}" ]; then mkdir -p "$HOME/.ccrc"; printf \'%s\\n\' "${CCRC_TEST_INSTALLED_BODY:-fixture}" > "$marker.tmp.$$"; mv -f "$marker.tmp.$$" "$marker"',
      'elif [ "$rc" = 0 ] || [ "$rc" = 3 ]; then mkdir -p "$HOME/.ccrc"; printf \'%s\\n\' "${CCRC_TEST_INSTALLED_BODY:-fixture}" > "$marker"; fi',
      'exit "$rc"',
    ].join('\n') + '\n', { mode: 0o755 });
    writeFileSync(join(payload, 'ASSET'), `${asset}\n`);
    if (opts.noPrivateNode !== true) {
      // the finish verb's file: an older release has none
      writeFileSync(join(payload, 'ccd', 'ccrc-setup'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      copyFileSync(join(REPO, 'ccd', 'lib', 'private-node.sh'), join(payload, 'ccd', 'lib', 'private-node.sh'));
      writeFileSync(join(payload, 'deploy', 'node-pin.conf'), `${pinLines.join('\n')}\n`);
    }
    return payload;
  };

  const relDir = join(m.releases, 'latest', 'download');
  mkdirSync(relDir, { recursive: true });
  tarUp(join(relDir, LINE1), payloadOf('line1', LINE1));
  const sums = [`${digestOf(join(relDir, LINE1))}  ${LINE1}`];
  for (const plat of opts.bundles ?? ['linux-amd64', 'linux-arm64', 'darwin-arm64']) {
    const file = join(relDir, bundleName(plat));
    tarUp(file, payloadOf(plat, bundleName(plat)));
    const line = `${digestOf(file)}  ${bundleName(plat)}`;
    sums.push(line);
    if (opts.duplicate?.includes(plat)) sums.push(line);
    if (opts.tamperBundle) appendFileSync(file, 'bytes added after the sums were written');
  }
  writeFileSync(join(relDir, 'SHA256SUMS'), `${sums.join('\n')}\n`);
}

interface Result { code: number; stdout: string; stderr: string }

/** Bash through `spawnSyncGroup` (#896): it spawns with `detached: true` (setsid, so no controlling terminal; measured
 *  under a pty) and kills the whole group on a timeout, so a stub install.sh started is never left running. */
function spawnDetached(args: string[], env: NodeJS.ProcessEnv): SpawnSyncReturns<string> {
  return spawnSyncGroup(BASH, args, { env, encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Detached (no controlling terminal), stdin from /dev/null, bounded. */
function runShell(m: Machine, command: string, extraEnv: NodeJS.ProcessEnv = {}): Result {
  const r = spawnDetached(['-c', command], { ...m.env, ...extraEnv });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** `install.sh` as a file (BASH_SOURCE set, release mode: no `server/` beside it). */
const runFile = (m: Machine, args: string[] = [], extraEnv: NodeJS.ProcessEnv = {}): Result =>
  runShell(m, `bash ${q(m.script)} ${args.map(q).join(' ')}`, extraEnv);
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
/** The two trees a "nothing changed" claim compares: the fixture HOME and the script's TMPDIR. */
const trees = (m: Machine): { home: string[]; tmp: string[] } => ({ home: snapshot(m.home), tmp: snapshot(m.tmp) });

/** Every command in the fixture bin but `bash` (the interpreter the run itself starts) logs its own name to
 *  `<rec>/stub-ran` before it does anything else; a symlink becomes a stub that logs, then runs its target. */
function traceStubs(m: Machine): void {
  const log = 'printf \'%s\\n\' "${0##*/}" >> "$CCRC_TEST_REC/stub-ran"';
  for (const name of readdirSync(m.bin)) {
    if (name === 'bash') continue;
    const p = join(m.bin, name);
    if (lstatSync(p).isSymbolicLink()) {
      const target = readlinkSync(p);
      rmSync(p);
      stub(m.bin, name, `${log}\nexec ${q(target)} "$@"`);
    } else {
      const body = readFileSync(p, 'utf8').replace(/^#!\/bin\/sh\n/, '');
      stub(m.bin, name, `${log}\n${body}`);
    }
  }
}

/** What ran of the recorders (every `<name>-argv` but curl's and the hand-off's own). */
const recorderRan = (m: Machine): string[] =>
  readdirSync(m.rec).filter((f) => f.endsWith('-argv') && f !== 'curl-argv' && f !== 'ccrc-argv');
const handedOff = (m: Machine): string[] =>
  readFileSync(join(m.rec, 'ccrc-argv'), 'utf8').split('\n').filter((l) => l !== '');
const recLines = (m: Machine, file: string): string[] => (existsSync(join(m.rec, file))
  ? readFileSync(join(m.rec, file), 'utf8').split('\n').filter((l) => l !== '') : []);
/** What ran of ccrc, in order: the staged install's line, then the placed ccrc's `setup` and `doctor`. */
const order = (m: Machine): string[] => recLines(m, 'order');
/** `<verb> <CCRC_NODE> <CCRC_NODE_PATH_PREFIX>` per call, as each saw its environment. */
const nodeSeen = (m: Machine): string[] => recLines(m, 'node-seen');
const PRIVATE_INSTALL = ['install', '--private-node'];
const nodeBin = (m: Machine): string => join(m.home, '.ccrc', 'node', PN_PIN_VERSION, 'bin', 'node');

const SUPPORTED = 'supported: Ubuntu 22.04+, Debian 12+, Fedora 40+, RHEL-family 9+ (dnf), macOS 14+ (Apple silicon or Intel)';
/** The package table's tool names: the list for a manager it has no column for (pacman, zypper, apk, none). */
const FULL_NAMES = 'git tmux jq rsync curl flock python3 venv diff gh';
const GH_REPO = 'https://cli.github.com/packages/rpm/gh-cli.repo';
const GH_REPO_PLAN = `install.sh: plan: add the repository gh comes from: install dnf's config-manager plugin, then add ${GH_REPO}`;
const APT_FULL = 'git tmux jq rsync curl util-linux python3 python3-venv diffutils gh';

describe('install.sh bootstrap: the pipe, closed stdin and the terminal', () => {
  it('cat install.sh | bash with no terminal: prints the plan, asks nothing, exits 2, changes nothing', () => {
    const m = machine();
    const before = trees(m);
    const r = runPipe(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/^install\.sh: survey: /m);
    expect(r.stdout).toMatch(/^install\.sh: plan: fetch and verify the release \(latest\), then run ccrc install, ccrc setup and a final ccrc doctor$/m);
    expect(r.stderr).toMatch(/^install\.sh: no terminal to ask on — run again with --yes to proceed without a terminal$/m);
    expect(trees(m)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
    expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
  });

  // `:` is a special builtin: in POSIX mode a failed redirection on one ends the shell before the sentence is printed.
  it('in bash\'s POSIX mode (POSIXLY_CORRECT) with no terminal: still the sentence and exit 2', () => {
    const m = machine();
    const r = runShell(m, `${q(REAL.cat)} ${q(m.script)} | bash`, { POSIXLY_CORRECT: 'y' });
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toMatch(/^install\.sh: no terminal to ask on — run again with --yes to proceed without a terminal$/m);
  });

  it('bash -s -- --yes proceeds to the hand-off', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runPipe(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(r.stdout).toMatch(/^install\.sh: --yes: proceeding with this plan$/m);
    expect(handedOff(m).slice(1)).toEqual(PRIVATE_INSTALL);
    expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
  });

  it('stdin closed for the child, no --yes: the same as the pipe (exit 2, nothing changed)', () => {
    const m = machine();
    const before = trees(m);
    const r = runClosedStdin(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stderr).toMatch(/run again with --yes to proceed without a terminal/);
    expect(trees(m)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
  });

  it('stdin closed for the child, with --yes: proceeds to the hand-off', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runClosedStdin(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual(PRIVATE_INSTALL);
  });

  it('on a terminal: asks once, y proceeds to the hand-off', async () => {
    const m = machine();
    fixtureRelease(m);
    const r = await runPty(m, 'y');
    expect(r.asked, `output: ${r.stdout}`).toBe(true);
    expect(r.code, `output: ${r.stdout}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual(PRIVATE_INSTALL);
    // the answer was y, not --yes: the finish gets no --yes, and a terminal for its questions
    expect(order(m)).toEqual(['install --private-node', 'setup', 'doctor']);
  }, 45_000);

  it('on a terminal: n declines, exit 1, nothing changed, no recorder ran', async () => {
    const m = machine();
    fixtureRelease(m);
    const before = trees(m);
    const r = await runPty(m, 'n');
    expect(r.asked, `output: ${r.stdout}`).toBe(true);
    expect(r.code, `output: ${r.stdout}`).toBe(1);
    expect(r.stdout).toContain('declined — nothing on this box was changed');
    expect(trees(m)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
    expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
  }, 45_000);

  it('-h describes both modes and lists --yes, --release and --role, in the checkout and piped', () => {
    const m = machine();
    for (const r of [spawnDetached([INSTALL_SH, '-h'], m.env), spawnDetached(['-c', `${q(REAL.cat)} ${q(m.script)} | bash -s -- --help`], m.env)]) {
      expect(r.status).toBe(0);
      const out = `${r.stdout}${r.stderr}`;
      expect(out).toMatch(/^usage: bash install\.sh \[--role <role>\] — build this checkout and run 'ccrc install' \(checkout mode, single box, localhost\)$/m);
      expect(out).toMatch(/^ {7}curl -fsSL <install\.sh URL> \| bash -s -- \[--yes\] \[--role <role>\]$/m);
      expect(out).toMatch(/^ {9}release mode: survey this machine, print the plan, ask once, then fetch and verify a release/m);
      // A plain-text match, so the flag needs no escaping: a line that starts with two spaces and the flag, then spaces,
      // then a word. The split is on the line ends a multiline ^ uses.
      const lines = out.split(/[\n\r\p{Zl}\p{Zp}]/u);
      for (const flag of ['--yes', '--release [tag]', '--role <role>']) {
        expect(lines.some((l) => l.startsWith(`  ${flag}`) && /^ +\S/.test(l.slice(2 + flag.length))), `${flag} in:\n${out}`).toBe(true);
      }
      expect(out).not.toMatch(/survey:/);
    }
  });
});

describe('install.sh bootstrap: the survey and the plan, per machine', () => {
  interface Row {
    label: string; opts: MachineOpts; survey: RegExp; plan: string | null;
    /** the repository step the plan prints right before its install line (RHEL family, gh missing) */
    repo?: string;
  }
  const rows: Row[] = [
    { label: 'Ubuntu 24.04 amd64 (apt), flock and venv missing', opts: { os: 'ubuntu-24.04', arch: 'x86_64', missing: ['flock', 'venv'] },
      survey: /^install\.sh: survey: .*24\.04.* \(linux-amd64\), package manager apt, 16000 MiB memory, 4 cores, 10240 MiB free on the home file system, linger yes$/m,
      plan: 'util-linux python3-venv' },
    { label: 'Ubuntu 24.04 with nothing missing', opts: { os: 'ubuntu-24.04' },
      survey: /\(linux-amd64\), package manager apt, /, plan: null },
    { label: 'Debian 12 arm64 (apt), jq and gh missing', opts: { os: 'debian-12', arch: 'aarch64', missing: ['jq', 'gh'] },
      survey: /^install\.sh: survey: .*12.* \(linux-arm64\), package manager apt, /m, plan: 'jq gh' },
    { label: 'Fedora 41 (dnf), flock, venv and diff missing', opts: { os: 'fedora-41', missing: ['flock', 'venv', 'diff'] },
      survey: /^install\.sh: survey: .*41.* \(linux-amd64\), package manager dnf, /m, plan: 'util-linux python3 diffutils' },
    { label: 'Fedora 41 (dnf), gh missing: Fedora\'s repositories carry gh, so no repository step', opts: { os: 'fedora-41', missing: ['gh'] },
      survey: /\(linux-amd64\), package manager dnf, /, plan: 'gh' },
    { label: 'Rocky 9 (dnf), git and gh missing: GitHub\'s rpm repository first, then the dnf line with gh', opts: { os: 'rocky-9', missing: ['git', 'gh'] },
      survey: /^install\.sh: survey: .*9\.4.* \(linux-amd64\), package manager dnf, /m, plan: 'git gh', repo: GH_REPO_PLAN },
    { label: 'Rocky 9 (dnf), git missing, gh present: no repository step', opts: { os: 'rocky-9', missing: ['git'] },
      survey: /\(linux-amd64\), package manager dnf, /, plan: 'git' },
    { label: 'macOS 15 arm64 (brew), old bash and no timeout', opts: { os: 'macos', arch: 'arm64', missing: ['bash', 'timeout'] },
      survey: /^install\.sh: survey: macOS 15\.1 \(darwin-arm64\), package manager brew, 16384 MiB memory, 8 cores, 10240 MiB free on the home file system, linger n\/a$/m,
      plan: 'bash coreutils' },
    { label: 'macOS 15 x86_64 (brew), tmux and flock missing; rsync is the Command Line Tools\'', opts: { os: 'macos', arch: 'x86_64', missing: ['tmux', 'flock', 'rsync'] },
      survey: /\(darwin-amd64\), package manager brew, /, plan: 'tmux flock' },
  ];
  for (const row of rows) {
    it(`${row.label}`, () => {
      const m = machine(row.opts);
      const r = runFile(m);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
      expect(r.stdout).toMatch(row.survey);
      const lines = r.stdout.split('\n');
      const at = lines.findIndex((l) => l.startsWith('install.sh: plan: install with '));
      const line = at < 0 ? undefined : lines[at];
      if (row.plan === null) expect(line).toBeUndefined();
      else expect(line).toBe(`install.sh: plan: install with ${row.opts.os === 'macos' ? 'brew' : row.opts.os?.match(/^(fedora|rocky)/) ? 'dnf' : 'apt'}: ${row.plan}`);
      expect(lines.filter((l) => l.startsWith('install.sh: plan: add the repository')), 'repository steps')
        .toEqual(row.repo === undefined ? [] : [row.repo]);
      if (row.repo !== undefined) expect(lines[at - 1], 'the repository step comes right before the install line').toBe(row.repo);
      if (row.opts.os === 'macos') expect(r.stdout).not.toMatch(/plan: enable linger/);
      expect(r.stdout).toMatch(/^install\.sh: plan: leave alone: .* and any Node already on this machine$/m);
      expect(recorderRan(m)).toEqual([]);
    });
  }

  // Spec §2.4: nothing is installed that the plan did not list, and --yes consents to the printed plan, profile included.
  describe('everything the run does is in the plan', () => {
    const planOf = (m: Machine, extraEnv: NodeJS.ProcessEnv = {}): string[] => {
      const r = runFile(m, [], extraEnv);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
      return r.stdout.split('\n').filter((l) => l.startsWith('install.sh: plan: '));
    };
    it('the private Node, Claude Code (absent), the profile file, ~/projects and the three verbs', () => {
      const plan = planOf(machine(), { SHELL: '/bin/bash' });
      expect(plan).toContain('install.sh: plan: fetch the private Node the release pins into ~/.ccrc/node');
      expect(plan).toContain('install.sh: plan: install Claude Code with its official installer (~/.local/bin/claude is not there)');
      expect(plan).toContain("install.sh: plan: add Overlord's PATH to ~/.profile (a new terminal reads it)");
      expect(plan).toContain('install.sh: plan: create ~/projects');
      expect(plan).toContain('install.sh: plan: fetch and verify the release (latest), then run ccrc install, ccrc setup and a final ccrc doctor');
    });
    it('an installed box (C1): the plan does not promise a private Node fetch, it says the box keeps its Node', () => {
      const m = machine();
      mkdirSync(join(m.home, '.ccrc'), { recursive: true });
      writeFileSync(join(m.home, '.ccrc', 'installed'), 'sha-a\n');
      const plan = planOf(m);
      expect(plan.some((l) => l.includes('fetch the private Node'))).toBe(false);
      expect(plan).toContain('install.sh: plan: leave alone: the Node this box runs (an installed box opts in to the private Node with: ccrc update --private-node)');
    });
    it('Claude Code present is left alone, and an existing ~/projects is not planned', () => {
      const m = machine({ claude: true });
      mkdirSync(join(m.home, 'projects'));
      const plan = planOf(m);
      expect(plan).toContain('install.sh: plan: leave alone: Claude Code (~/.local/bin/claude is already there)');
      expect(plan.some((l) => l.includes('official installer'))).toBe(false);
      expect(plan.some((l) => l.includes('~/projects'))).toBe(false);
    });
    it('zsh names ~/.zprofile; an existing ~/.bash_profile is the bash file', () => {
      expect(planOf(machine(), { SHELL: '/bin/zsh' })).toContain("install.sh: plan: add Overlord's PATH to ~/.zprofile (a new terminal reads it)");
      const m = machine();
      writeFileSync(join(m.home, '.bash_profile'), '# mine\n');
      expect(planOf(m, { SHELL: '/bin/bash' })).toContain("install.sh: plan: add Overlord's PATH to ~/.bash_profile (a new terminal reads it)");
    });
    it('darwin names ~/.bash_profile for bash', () => {
      expect(planOf(machine({ os: 'macos', arch: 'arm64' }), { SHELL: '/bin/bash' }))
        .toContain("install.sh: plan: add Overlord's PATH to ~/.bash_profile (a new terminal reads it)");
    });
    it('the file the plan names is the file step 7 writes', () => {
      for (const [shell, file] of [['/bin/zsh', '.zprofile'], ['/bin/bash', '.profile'], ['/usr/bin/fish', '.profile']] as const) {
        const m = machine();
        fixtureRelease(m);
        const plan = runFile(m, [], { SHELL: shell }).stdout;
        expect(plan).toContain(`plan: add Overlord's PATH to ~/${file} `);
        expect(runFile(m, ['--yes'], { SHELL: shell }).code).toBe(0);
        expect(existsSync(join(m.home, file))).toBe(true);
      }
    });
  });

  it('macOS without the Command Line Tools and Homebrew: both are in the plan', () => {
    const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, noClt: true });
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/^install\.sh: plan: install the Xcode Command Line Tools \(xcode-select --install\)$/m);
    expect(r.stdout).toMatch(/^install\.sh: plan: install Homebrew with its official installer$/m);
  });

  it('Arch Linux is refused by name with the tool names, no plan and no question', () => {
    const m = machine({ os: 'arch', pm: 'pacman' });
    const before = trees(m);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain(`install.sh: refused: Arch Linux (arch, package manager pacman) is not supported — ${SUPPORTED}`);
    expect(r.stderr).toContain(`install.sh: Overlord needs: ${FULL_NAMES}`);
    expect(r.stdout).not.toMatch(/plan:/);
    expect(`${r.stdout}${r.stderr}`).not.toMatch(/proceed with this plan|no terminal to ask on/);
    expect(trees(m)).toEqual(before);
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

  it('an operating system that is neither Linux nor macOS is refused by name with the tool names', () => {
    const m = machine({ unameS: 'FreeBSD' });
    const before = trees(m);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stdout).toMatch(/^install\.sh: survey: .* \(FreeBSD-amd64\), package manager none, /m);
    expect(r.stderr).toContain(`install.sh: refused: the operating system FreeBSD is not supported — ${SUPPORTED}`);
    expect(r.stderr).toContain(`install.sh: Overlord needs: ${FULL_NAMES}`);
    expect(r.stdout).not.toMatch(/plan:/);
    expect(trees(m)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
  });
});

describe('install.sh bootstrap: linger', () => {
  const LINGER_LINE = "install.sh: plan: enable linger for user-a (sudo loginctl enable-linger 'user-a')";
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

  // With USER unset the survey asks `id -un`. Its loginctl answers yes for user-b alone, so "linger yes" proves the
  // name id gave reached loginctl; a second run without id falls back to the literal command in the plan.
  const withoutUser = (m: Machine): NodeJS.ProcessEnv => {
    const env = { ...m.env };
    delete env['USER'];
    return env;
  };
  it('USER unset: the survey asks id -un, and loginctl is asked about that user', () => {
    const m = machine({ linger: 'absent' });
    stub(m.bin, 'id', 'if [ "$1" = -un ]; then echo user-b; else exit 1; fi');
    stub(m.bin, 'loginctl', 'if [ "$2" = user-b ]; then echo Linger=yes; else echo Linger=no; fi');
    const r = spawnDetached([m.script], withoutUser(m));
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/, linger yes$/m);
    expect(r.stdout).not.toContain('plan: enable linger');
  });
  it('USER unset and no id: linger reads no, and the plan names the user as $(id -un), double-quoted in the command so it expands when pasted', () => {
    const m = machine({ linger: 'yes' });
    const r = spawnDetached([m.script], withoutUser(m));
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/, linger no$/m);
    expect(r.stdout.split('\n')).toContain('install.sh: plan: enable linger for $(id -un) (sudo loginctl enable-linger "$(id -un)")');
  });
});

describe('install.sh bootstrap: refusals and a missing package', () => {
  it('2 GiB free on the home file system: refused before any plan, nothing changed', () => {
    const m = machine({ freeKb: 2097152 });
    const before = trees(m);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain('install.sh: refused: 2048 MiB free on the home file system, and the install needs at least 3072 MiB — nothing on this box was changed');
    expect(r.stdout).not.toMatch(/plan:/);
    expect(trees(m)).toEqual(before);
    expect(recorderRan(m)).toEqual([]);
  });

  it('--yes with jq missing and no passwordless sudo: exit 5 with the administrator line, no package command ran; the Node, Claude Code and the profile are in place, the asset was fetched (it is not kept, D-9568), ccrc install did not run', () => {
    const m = machine({ missing: ['jq'] });
    fixtureRelease(m);
    const r = runFile(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
    expect(r.stderr).toContain('install.sh: waiting for an administrator to install the packages — run this, then run the install command again:');
    expect(r.stderr.split('\n')).toContain('  sudo apt-get update && sudo apt-get install -y jq');
    expect(recorderRan(m)).toEqual([]);
    expect(existsSync(nodeBin(m))).toBe(true);
    expect(recLines(m, 'claude-installer-ran')).toEqual(['ran']);
    expect(existsSync(join(m.home, '.local', 'bin', 'claude'))).toBe(true);
    expect(recLines(m, 'curl-argv').some((u) => u.endsWith(`/${bundleName('linux-amd64')}`))).toBe(true);
    expect(readFileSync(join(m.home, '.profile'), 'utf8')).toContain('# added by the Overlord installer');
    expect(existsSync(join(m.rec, 'ccrc-argv'))).toBe(false);
    expect(order(m)).toEqual([]);
  });

  const adminLines = (stderr: string): string[] => stderr.split('\n').filter((l) => l.startsWith('  '));
  it('--yes on Rocky 9 with gh missing: exit 5 prints the repository step, then the dnf line with gh', () => {
    const m = machine({ os: 'rocky-9', missing: ['jq', 'gh'] });
    fixtureRelease(m);
    const r = runFile(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
    expect(adminLines(r.stderr)).toEqual([
      "  sudo dnf install -y 'dnf-command(config-manager)'",
      `  sudo dnf config-manager --add-repo ${GH_REPO}`,
      '  sudo dnf install -y jq gh',
    ]);
    expect(recorderRan(m)).toEqual([]);
  });

  it('--yes on Fedora 41 with gh missing: exit 5 prints the dnf line alone', () => {
    const m = machine({ os: 'fedora-41', missing: ['gh'] });
    fixtureRelease(m);
    const r = runFile(m, ['--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
    expect(adminLines(r.stderr)).toEqual(['  sudo dnf install -y gh']);
    expect(r.stdout).not.toMatch(/add the repository/);
  });

  // The refusal is "less than 3 GiB": 3145728 KiB is enough, one KiB less is not.
  it('exactly 3 GiB free on the home file system is enough: no refusal, the plan is printed', () => {
    const r = runFile(machine({ freeKb: 3145728 }));
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(r.stdout).toMatch(/, 3072 MiB free on the home file system, /);
    expect(r.stderr).not.toMatch(/refused/);
    expect(r.stdout).toMatch(/^install\.sh: plan: fetch and verify the release/m);
  });
  it('one KiB under 3 GiB is refused', () => {
    const r = runFile(machine({ freeKb: 3145727 }));
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toContain('install.sh: refused: 3071 MiB free on the home file system, and the install needs at least 3072 MiB');
    expect(r.stdout).not.toMatch(/plan:/);
  });

  // `df` output the survey cannot read leaves the free space unmeasured: the survey says so, and the disk refusal,
  // which needs a number, does not fire.
  for (const [label, body] of [
    ['one line only', 'echo "df: cannot read table of mounted file systems"'],
    ['a word where the number is', 'echo "Filesystem 1024-blocks Used Available Capacity Mounted on"\necho "/dev/fixture 100000000 1000 lots 1% /"'],
    ['no output at all', 'exit 1'],
  ] as const) {
    it(`unparsable df output (${label}): free space reads unknown, no disk refusal`, () => {
      const r = runFile(machine({ dfBody: body }));
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
      expect(r.stdout).toMatch(/, unknown MiB free on the home file system, /);
      expect(r.stderr).not.toMatch(/refused/);
      expect(r.stdout).toMatch(/^install\.sh: plan: fetch and verify the release/m);
    });
  }
});

describe('install.sh bootstrap: flags and probes', () => {
  it('--role before --release, piped with --yes: the role reaches ccrc install, --yes does not', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runPipe(m, ['--role', 'fleet', '--yes']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual([...PRIVATE_INSTALL, '--role', 'fleet']);
  });

  it('--yes after --release is consumed, and any other argument there still passes through', () => {
    const m = machine();
    fixtureRelease(m);
    const r = runFile(m, ['--release', '--yes', '--cleanup=shadow']);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(handedOff(m).slice(1)).toEqual([...PRIVATE_INSTALL, '--cleanup=shadow']);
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
  // The probe runs BEFORE consent, as the person, in whatever directory they ran the script from. `python3 -c` puts the
  // current directory first on the import path, so a `venv.py` planted there would run (and could answer yes, which keeps
  // `python3-venv` out of the privileged list). `-I` (isolated mode: no current directory on the path, no user site, no
  // PYTHON* variables) closes it. Two pins: the argv, which always runs, and the real interpreter, which needs one.
  it('linux: the venv probe runs python3 in isolated mode (-I first, then -c, then the import)', () => {
    const m = machine();
    stub(m.bin, 'python3', pythonRecorder);
    const r = runFile(m);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(recLines(m, 'python3-argv')).toEqual(['-I -c import venv, ensurepip']);
  });
  const REAL_PYTHON3 = ((): string | null => {
    const p = spawnSync('bash', ['-c', 'command -v python3'], { encoding: 'utf8' }).stdout.trim();
    return p === '' ? null : p;
  })();
  // Skipped on a box with no python3 of its own (there is no real interpreter to put on the fixture PATH) and on macOS
  // (a Mac without the developer tools has Apple's shim as python3, and running it opens the install dialog this very
  // script avoids before consent). The argv pin above still runs there.
  // A positive control keeps the case from passing for nothing: the fixture `python3` is a wrapper that records its
  // arguments and then execs the real interpreter, and the real interpreter is run once under the fixture's own
  // environment first, so an unrunnable shim (no import, no proof file, whatever install.sh does) skips the claim loudly.
  it.skipIf(REAL_PYTHON3 === null || process.platform === 'darwin')('linux: a venv.py planted in the run directory is never imported by the survey', () => {
    const m = machine();
    const alive = spawnSync(REAL_PYTHON3!, ['-I', '-c', 'import sys'], { env: { HOME: m.home, PATH: m.bin }, encoding: 'utf8' });
    expect(alive.status, `the real python3 does not run from the fixture PATH: ${alive.stderr}`).toBe(0);
    rmSync(join(m.bin, 'python3'));
    stub(m.bin, 'python3', `printf '%s\\n' "$*" >> "$CCRC_TEST_REC/python3-argv"\nexec ${q(REAL_PYTHON3!)} "$@"`);
    const runDir = join(m.base, 'run-dir');
    mkdirSync(runDir, { recursive: true });
    const proof = join(m.rec, 'planted-venv-ran');
    writeFileSync(join(runDir, 'venv.py'), `open(${JSON.stringify(proof)}, 'w').write('ran')\n`);
    const r = runShell(m, `cd ${q(runDir)} && bash ${q(m.script)}`);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    // (which flags it was given is the argv pin's claim, above; here it is only that the probe ran, once, through the wrapper)
    expect(recLines(m, 'python3-argv'), 'the survey never ran the real interpreter through the fixture PATH').toHaveLength(1);
    expect(existsSync(proof), 'the survey imported a venv.py from the run directory').toBe(false);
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

describe('install.sh bootstrap: a truncated download runs nothing', () => {
  // `curl … | bash` runs what arrived. Everything before the release arm only defines functions and sets variables,
  // and the survey, the consent and every act sit inside the one `if [ "$MODE" = release ]; then … fi`, which bash
  // parses whole before it runs any of it. So a download cut anywhere before that `fi` runs nothing: no stub, no
  // fetch, no change to HOME or TMPDIR. `--yes` and a fixture release are given, so a cut that did run the arm would
  // be seen fetching and handing off. The control traces the whole script: the trace sees its stubs run.
  const text = readFileSync(INSTALL_SH, 'utf8');
  const lines = text.split('\n');
  const armStart = lines.indexOf('if [ "$MODE" = release ]; then');
  const armEnd = lines.indexOf('fi', armStart);
  const cutAtLine = (n: number): string => `${lines.slice(0, n).join('\n')}\n`;
  const midLine = (n: number): string => {
    const head = lines.slice(0, n).join('\n');
    const line = lines[n] ?? '';
    return `${head}\n${line.slice(0, Math.max(1, Math.floor(line.length / 2)))}`;
  };

  function runCut(body: string): { m: Machine; r: Result; before: { home: string[]; tmp: string[] } } {
    const m = machine();
    fixtureRelease(m);
    traceStubs(m);
    writeFileSync(m.script, body);
    const before = trees(m);
    const r = runPipe(m, ['--yes']);
    return { m, r, before };
  }

  it('the arm is where this test expects it', () => {
    expect(armStart).toBeGreaterThan(100);
    expect(armEnd).toBeGreaterThan(armStart + 50);
    // The first bare `fi` after the arm's start must be the arm's OWN: the checkout arm's preflight comment follows it.
    // A bare `fi` inside the arm would shorten armEnd, and every cut above would then miss the tail of the arm.
    expect(lines.slice(armEnd + 1, armEnd + 4).some((l) => l.startsWith('# ── macOS PREFLIGHT'))).toBe(true);
  });

  it('CONTROL: the whole script, traced, runs its stubs, fetches and hands off', () => {
    const { m, r } = runCut(text);
    expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
    expect(existsSync(join(m.rec, 'stub-ran'))).toBe(true);
    expect(existsSync(join(m.rec, 'curl-argv'))).toBe(true);
    expect(handedOff(m).slice(1)).toEqual(PRIVATE_INSTALL);
  });

  const cuts: Array<[string, () => string]> = [
    ['after 10 lines', () => cutAtLine(10)],
    ['half way to the release arm', () => cutAtLine(Math.floor(armStart / 2))],
    ['in the middle of a line before the arm', () => midLine(Math.floor(armStart / 2) + 3)],
    ['just before the release arm', () => cutAtLine(armStart)],
    ['just inside the release arm', () => cutAtLine(armStart + 1)],
    ['in the middle of the release arm', () => cutAtLine(Math.floor((armStart + armEnd) / 2))],
    ['in the middle of a line inside the arm', () => midLine(Math.floor((armStart + armEnd) / 2) + 2)],
    ['one line before the arm\'s fi', () => cutAtLine(armEnd)],
  ];
  for (const [label, body] of cuts) {
    it(`cut ${label}: no stub ran, nothing fetched, HOME and TMPDIR unchanged`, () => {
      const { m, r, before } = runCut(body());
      expect(r.stdout, `stderr: ${r.stderr}`).not.toMatch(/survey:/);
      expect(existsSync(join(m.rec, 'stub-ran')), `stub-ran: ${existsSync(join(m.rec, 'stub-ran')) ? readFileSync(join(m.rec, 'stub-ran'), 'utf8') : ''}`).toBe(false);
      expect(recorderRan(m)).toEqual([]);
      expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
      expect(existsSync(join(m.rec, 'ccrc-argv'))).toBe(false);
      expect(trees(m)).toEqual(before);
    });
  }
});

describe('install.sh bootstrap: the asset, the private Node, the install and the finish', () => {
  const BUNDLE_LINE = (plat: string): RegExp => new RegExp(
    `^install\\.sh: asset: ccrc-v9\\.9\\.9-${plat}\\.tar\\.gz \\(the ${plat} bundle; this box runs the private Node\\)$`, 'm');
  const LINE1_LINE = (why: string): RegExp => new RegExp(
    `^install\\.sh: asset: ccrc-v9\\.9\\.9\\.tar\\.gz \\(the platform-free tarball: ${why}\\)$`, 'm');
  const curlUrls = (m: Machine): string[] => recLines(m, 'curl-argv');
  const stagingLeft = (m: Machine): string[] => readdirSync(m.tmp).filter((f) => f.startsWith('ccrc.'));

  describe('the asset', () => {
    it('linux-amd64 takes its bundle: fetched, verified, and the bundle\'s ccrc is the one that ran', () => {
      const m = machine({ os: 'ubuntu-24.04', arch: 'x86_64' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toMatch(BUNDLE_LINE('linux-amd64'));
      expect(recLines(m, 'asset')).toEqual([bundleName('linux-amd64')]);
      const urls = curlUrls(m);
      expect(urls.some((u) => u.endsWith(`/${bundleName('linux-amd64')}`))).toBe(true);
      expect(urls.some((u) => u.endsWith(`/${LINE1}`))).toBe(false);
    });

    it('linux-arm64 takes its own bundle', () => {
      const m = machine({ os: 'ubuntu-24.04', arch: 'aarch64' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toMatch(BUNDLE_LINE('linux-arm64'));
      expect(recLines(m, 'asset')).toEqual([bundleName('linux-arm64')]);
    });

    it('darwin-amd64 has no bundle built for it: line 1 is used, and the sentence says why', () => {
      const m = machine({ os: 'macos', arch: 'x86_64' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toMatch(LINE1_LINE('no bundle is built for darwin-amd64'));
      expect(recLines(m, 'asset')).toEqual([LINE1]);
      expect(handedOff(m).slice(1)).toEqual(PRIVATE_INSTALL);
    });

    it('linux-amd64 with no bundle line in SHA256SUMS: line 1, "no bundle for linux-amd64 in this release"', () => {
      const m = machine();
      fixtureRelease(m, { bundles: [] });
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toMatch(LINE1_LINE('no bundle for linux-amd64 in this release'));
      expect(recLines(m, 'asset')).toEqual([LINE1]);
    });

    it('linux-amd64 with TWO lines for the bundle: line 1', () => {
      const m = machine();
      fixtureRelease(m, { duplicate: ['linux-amd64'] });
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toMatch(LINE1_LINE('no bundle for linux-amd64 in this release'));
      expect(recLines(m, 'asset')).toEqual([LINE1]);
    });
  });

  describe('a tampered download', () => {
    it('a bundle that is not its SHA256SUMS line: exit 1, named, nothing extracted, nothing run, no private Node', () => {
      const m = machine();
      fixtureRelease(m, { tamperBundle: true });
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toContain(`install.sh: checksum verification FAILED for ${bundleName('linux-amd64')} — refusing to extract or install`);
      expect(existsSync(join(m.rec, 'ccrc-argv')), 'the staged ccrc ran').toBe(false);
      expect(order(m)).toEqual([]);
      expect(existsSync(join(m.home, '.ccrc'))).toBe(false);
      expect(stagingLeft(m)).toEqual([]);
    });

    it('a Node tarball that is not the pin\'s digest: refused by name, nothing placed, no partial left, no install', () => {
      const m = machine();
      fixtureRelease(m, { tamperNode: true });
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toMatch(/^private node: refused: node-v[0-9.]+-linux-x64\.tar\.gz has sha256 /m);
      expect(r.stderr).toContain(`node-v${PN_PIN_VERSION}-linux-x64.tar.gz`);
      expect(existsSync(join(m.home, '.ccrc', 'node', PN_PIN_VERSION))).toBe(false);
      const store = join(m.home, '.ccrc', 'node');
      expect(existsSync(store) ? readdirSync(store) : []).toEqual([]);
      expect(order(m), 'ccrc install ran').toEqual([]);
      expect(stagingLeft(m)).toEqual([]);
    });
  });

  describe('the private Node', () => {
    it('is fetched against the pin, and the install, the setup and the doctor all see it', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(existsSync(nodeBin(m))).toBe(true);
      const prefix = `${join(m.home, '.ccrc', 'node', PN_PIN_VERSION, 'bin')}:`;
      expect(nodeSeen(m)).toEqual([
        `install ${nodeBin(m)} ${prefix}`, `setup ${nodeBin(m)} ${prefix}`, `doctor ${nodeBin(m)} ${prefix}`,
      ]);
    });

    it('an older release whose tree predates the private Node: the sentence, install without --private-node, no store', () => {
      const m = machine();
      fixtureRelease(m, { noPrivateNode: true });
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toMatch(/^install\.sh: this release predates the private Node, so ccrc install uses this box's own Node$/m);
      expect(handedOff(m).slice(1)).toEqual(['install']);
      // M6: that older tree has no `ccd/ccrc-setup` either, so the finish verb is skipped with one line and the doctor runs
      expect(r.stdout).toMatch(/^install\.sh: this release has no setup step \(an older release\), so going on to the final doctor$/m);
      expect(order(m)).toEqual(['install', 'doctor']);
      expect(existsSync(join(m.home, '.ccrc', 'node'))).toBe(false);
    });

    // C1: `cmd_install` refuses `--private-node` on a box with a completed-install record, so a re-run after a finished
    // install (or a box installed before this wave) must not fetch a Node it never opted into or pass the flag.
    it('a box that already has ~/.ccrc/installed: no Node fetch, install without --private-node, one line saying why', () => {
      const m = machine();
      fixtureRelease(m);
      mkdirSync(join(m.home, '.ccrc'), { recursive: true });
      writeFileSync(join(m.home, '.ccrc', 'installed'), 'sha-a\n');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'curl-argv').filter((u) => u.includes('/nodedist/')), 'the Node was fetched').toEqual([]);
      expect(existsSync(join(m.home, '.ccrc', 'node'))).toBe(false);
      expect(handedOff(m).slice(1)).toEqual(['install']);
      expect(order(m)).toEqual(['install', 'setup --yes', 'doctor']);
      expect(r.stdout).toMatch(/^install\.sh: this box is already installed, so it keeps the Node it runs; it opts in to the private Node with: ccrc update --private-node$/m);
      expect(nodeSeen(m)[0]).toBe('install unset unset');
    });

    it('an installed marker that is a dangling symlink counts too (the same -e or -L test as the verb)', () => {
      const m = machine();
      fixtureRelease(m);
      mkdirSync(join(m.home, '.ccrc'), { recursive: true });
      symlinkSync(join(m.home, 'nowhere'), join(m.home, '.ccrc', 'installed'));
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(handedOff(m).slice(1)).toEqual(['install']);
      expect(existsSync(join(m.rec, 'curl-argv')) && recLines(m, 'curl-argv').some((u) => u.includes('/nodedist/'))).toBe(false);
    });
  });

  describe('the hand-off and the finish', () => {
    for (const rc of [0, 3]) {
      it(`install exits ${rc}: the setup and then the final doctor run, in that order`, () => {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: String(rc) });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
        expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
      });
    }

    for (const rc of [1, 2]) {
      it(`install exits ${rc}: no setup, no doctor, the bootstrap exits 1 and says which exit it saw`, () => {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: String(rc) });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
        expect(r.stderr).toContain(`install.sh: ccrc install exited ${rc} — stopping before the setup and the final doctor`);
        expect(order(m)).toEqual(['install --private-node']);
        expect(stagingLeft(m), 'the staging directory outlived a failed install').toEqual([]);
      });
    }

    // D-9573 (review 5731, F1): a release from before the install's own exit 3 ends a completed install under a failing
    // doctor with the doctor's raw 1. The bootstrap tells that from a dead install the way `cmd_update` does (D-3114): the
    // completed-install record written BY THIS RUN (a new file identity: every tree writes it by temp file and `mv`) is the
    // evidence, and a step marker naming `_inst_installed` (the floor write died after the record) overrides it.
    // Review 5760 N1: the go-on line says only what the arm proves (the record, so the spine completed), never the tree's
    // age or a doctor verdict: a tree of this wave whose closing doctor dies by its own exit or a signal reaches it too.
    describe('an exit other than 0 and 3: the completed-install record this run wrote tells a finished install from a dead one', () => {
      const WENT_ON = /^install\.sh: ccrc install exited \d+ but wrote its completed-install record in this run, so its spine completed — going on to the setup and the final doctor$/m;
      const stopped = (rc: number): string => `install.sh: ccrc install exited ${rc} — stopping before the setup and the final doctor`;

      for (const [irc, drc] of [[1, 0], [1, 4], [5, 4]] as const) {
        it(`a fresh box, install exits ${irc} and writes the record in this run: setup, then the final doctor, whose exit (${drc}) is the bootstrap's`, () => {
          const m = machine();
          fixtureRelease(m);
          const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: String(irc), CCRC_TEST_RECORD_MV: '1', CCRC_TEST_DOCTOR_RC: String(drc) });
          expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(drc);
          expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
          expect(r.stdout).toMatch(WENT_ON);
          expect(r.stderr).not.toContain('stopping before the setup');
        });
      }

      it('a re-run on an installed box, the record written again in this run (a new inode): it goes on too', () => {
        const m = machine();
        fixtureRelease(m);
        mkdirSync(join(m.home, '.ccrc'), { recursive: true });
        writeFileSync(join(m.home, '.ccrc', 'installed'), 'sha-a\n');
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1', CCRC_TEST_RECORD_MV: '1', CCRC_TEST_DOCTOR_RC: '4' });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(4);
        expect(order(m)).toEqual(['install', 'setup --yes', 'doctor']);
        expect(r.stdout).toMatch(WENT_ON);
      });

      it('the record written in this run and a step marker naming some other step: it goes on', () => {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1', CCRC_TEST_RECORD_MV: '1', CCRC_TEST_INSTALL_STEP: '_inst_caps', CCRC_TEST_DOCTOR_RC: '4' });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(4);
        expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
      });

      // An identity that cannot be read, either time, never counts as "written" (the `unreadable` arm of
      // `_bs_record_written`). The fixture's `ls` is replaced by one that misbehaves until the staged install has run (the
      // install stub makes `<rec>/ls-ok` when CCRC_TEST_LS_HEAL is set) and then reads for real, so the BEFORE read is
      // unreadable and the AFTER read is a good number: without the guard the new inode would read as a write.
      for (const [how, body] of [
        ['ls fails', 'exit 1'],
        ['ls prints a non-numeric first field', 'echo "ls?: not-a-number x"; exit 0'],
      ] as const) {
        it(`the identity unreadable before the install (${how}) and readable after, the record written anew: stop, exit 1`, () => {
          const m = machine();
          fixtureRelease(m);
          rmSync(join(m.bin, 'ls'));
          stub(m.bin, 'ls', `if [ -e "$CCRC_TEST_REC/ls-ok" ]; then exec ${q(REAL.ls)} "$@"; fi\n${body}`);
          mkdirSync(join(m.home, '.ccrc'), { recursive: true });
          writeFileSync(join(m.home, '.ccrc', 'installed'), 'sha-a\n');
          const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1', CCRC_TEST_RECORD_MV: '1', CCRC_TEST_LS_HEAL: '1', CCRC_TEST_DOCTOR_RC: '4' });
          expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
          expect(r.stderr).toContain(stopped(1));
          expect(r.stdout).not.toMatch(WENT_ON);
          expect(order(m)).toEqual(['install']);
        });
      }

      // The mirror (the `*:unreadable` arm): the identity reads before the install and cannot be read after it, so a record
      // the install wrote anew (a new inode) is not proof. The fixture's `ls` behaves until the install has run (it makes
      // `<rec>/ls-ok`), then fails.
      it('the identity readable before the install and unreadable after, the record written anew: stop, exit 1', () => {
        const m = machine();
        fixtureRelease(m);
        rmSync(join(m.bin, 'ls'));
        stub(m.bin, 'ls', `if [ ! -e "$CCRC_TEST_REC/ls-ok" ]; then exec ${q(REAL.ls)} "$@"; fi\nexit 1`);
        mkdirSync(join(m.home, '.ccrc'), { recursive: true });
        writeFileSync(join(m.home, '.ccrc', 'installed'), 'sha-a\n');
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1', CCRC_TEST_RECORD_MV: '1', CCRC_TEST_LS_HEAL: '1', CCRC_TEST_DOCTOR_RC: '4' });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
        expect(r.stderr).toContain(stopped(1));
        expect(r.stdout).not.toMatch(WENT_ON);
        expect(order(m)).toEqual(['install']);
      });

      it('install exits 1 and no record stands after it: stop, exit 1, no setup, no doctor', () => {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1' });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
        expect(r.stderr).toContain(stopped(1));
        expect(r.stdout).not.toMatch(WENT_ON);
        expect(order(m)).toEqual(['install --private-node']);
        expect(existsSync(join(m.home, '.ccrc', 'installed'))).toBe(false);
      });

      it('install exits 1, a record from an earlier install stands and this run did not write it: stop, exit 1', () => {
        const m = machine();
        fixtureRelease(m);
        mkdirSync(join(m.home, '.ccrc'), { recursive: true });
        writeFileSync(join(m.home, '.ccrc', 'installed'), 'sha-a\n');
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1', CCRC_TEST_DOCTOR_RC: '4' });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
        expect(r.stderr).toContain(stopped(1));
        expect(r.stdout).not.toMatch(WENT_ON);
        expect(order(m)).toEqual(['install']);
        expect(readFileSync(join(m.home, '.ccrc', 'installed'), 'utf8'), 'the bootstrap must not touch the record').toBe('sha-a\n');
      });

      it('the record written in this run and the step marker naming _inst_installed (the floor write died): stop, exit 1', () => {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { CCRC_TEST_INSTALL_RC: '1', CCRC_TEST_RECORD_MV: '1', CCRC_TEST_INSTALL_STEP: '_inst_installed', CCRC_TEST_DOCTOR_RC: '4' });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
        expect(r.stderr).toContain(stopped(1));
        expect(r.stdout).not.toMatch(WENT_ON);
        expect(order(m)).toEqual(['install --private-node']);
      });
    });

    for (const rc of [0, 1, 7]) {
      it(`the bootstrap exits with the final doctor's exit (${rc})`, () => {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { CCRC_TEST_DOCTOR_RC: String(rc) });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(rc);
        expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
      });
    }

    it('a setup that exits 1 does not stop the doctor, and the bootstrap says so', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runFile(m, ['--yes'], { CCRC_TEST_SETUP_RC: '1' });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(`${r.stdout}${r.stderr}`).toContain('install.sh: ccrc setup exited 1 — the final doctor says what is left');
      expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
    });

    it('the staging directory is removed after a successful run', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(stagingLeft(m)).toEqual([]);
    });
  });
});

describe('install.sh bootstrap: the privilege half (one grant, packages, linger, Homebrew, Claude Code, the profile)', () => {
  const sudoCalls = (m: Machine): string[] => recLines(m, 'sudo-calls');
  const sudoArgv = (m: Machine): string[] => recLines(m, 'sudo-argv');
  const FULL = ['install --private-node', 'setup --yes', 'doctor'];
  const profileOf = (m: Machine, name = '.profile'): string => readFileSync(join(m.home, name), 'utf8');
  const BLOCK = '# added by the Overlord installer\nexport PATH="$HOME/.local/bin:$PATH"\n';

  describe('the grant', () => {
    it('on a terminal with a password sudo: sudo -v once, the packages and linger through it, then install, setup, doctor', async () => {
      const m = machine({ missing: ['jq'], linger: 'no', sudo: 'password' });
      fixtureRelease(m);
      const r = await runPty(m, 'y');
      expect(r.code, `output: ${r.stdout}`).toBe(0);
      expect(sudoCalls(m).filter((l) => l === '-v'), `sudo calls: ${sudoCalls(m).join(' | ')}`).toHaveLength(1);
      expect(r.stdout).toContain('install.sh: the packages and linger need an administrator — sudo asks for your password once');
      expect(recLines(m, 'apt-get-argv')).toEqual(['update', 'install -y jq']);
      expect(sudoArgv(m)).toContain('loginctl enable-linger user-a');
      expect(sudoArgv(m)).toContain('apt-get install -y jq');
      expect(order(m)).toEqual(['install --private-node', 'setup', 'doctor']);
    }, 45_000);

    it('on a terminal where sudo -v fails: one line, mode none, and with a package missing exit 5', async () => {
      const m = machine({ missing: ['jq'], sudo: 'denied' });
      fixtureRelease(m);
      const r = await runPty(m, 'y');
      expect(r.code, `output: ${r.stdout}`).toBe(5);
      expect(r.stdout).toContain('install.sh: sudo gave no grant — going on without one');
      expect(sudoCalls(m).filter((l) => l === '-v')).toHaveLength(1);
      expect(existsSync(join(m.rec, 'apt-get-argv'))).toBe(false);
      expect(order(m)).toEqual([]);
    }, 45_000);

    for (const sudo of ['passwordless', 'password', 'none'] as const) {
      it(`nothing missing and linger on (sudo ${sudo}): no sudo call of any kind, not even a probe`, () => {
        const m = machine({ sudo });
        fixtureRelease(m);
        const r = runFile(m, ['--yes']);
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
        expect(existsSync(join(m.rec, 'sudo-calls'))).toBe(false);
        expect(existsSync(join(m.rec, 'sudo-argv'))).toBe(false);
        expect(order(m)).toEqual(FULL);
      });
    }

    it('--yes with a passwordless sudo: flock is installed through it (no -v), and the run finishes', () => {
      const m = machine({ missing: ['flock'], sudo: 'passwordless' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'apt-get-argv')).toEqual(['update', 'install -y util-linux']);
      expect(sudoArgv(m)).toContain('apt-get install -y util-linux');
      expect(sudoArgv(m)).toContain('apt-get update');
      expect(sudoCalls(m)).not.toContain('-v');
      expect(order(m)).toEqual(FULL);
    });

    it('the grant ends before Claude Code\'s installer and the install: sudo -k after the last privileged command', () => {
      const m = machine({ missing: ['jq'], linger: 'no', sudo: 'passwordless' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      const ev = recLines(m, 'events');
      const k = ev.indexOf('sudo -k');
      expect(k, `events: ${ev.join(' | ')}`).toBeGreaterThan(-1);
      const privileged = ev.map((l, i) => (l.startsWith('sudo ') && l !== 'sudo -k' && l !== 'sudo -n true' ? i : -1)).filter((i) => i >= 0);
      expect(privileged.length).toBeGreaterThan(0);
      expect(Math.max(...privileged)).toBeLessThan(k);
      expect(k).toBeLessThan(ev.indexOf('claude-installer'));
      expect(ev.indexOf('claude-installer')).toBeLessThan(ev.indexOf('ccrc-install'));
      expect(ev.filter((l) => l === 'sudo -k')).toHaveLength(1);
    });

    it('root and a run that needs no grant make no sudo -k either', () => {
      const m = machine({ missing: ['jq'], root: true });
      fixtureRelease(m);
      expect(runFile(m, ['--yes']).code).toBe(0);
      expect(existsSync(join(m.rec, 'sudo-calls'))).toBe(false);
    });

    it('root: the package commands run without sudo, and no sudo call is made', () => {
      const m = machine({ missing: ['jq'], root: true });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toContain('install.sh: running: apt-get install -y jq');
      expect(recLines(m, 'apt-get-argv')).toEqual(['update', 'install -y jq']);
      expect(existsSync(join(m.rec, 'sudo-calls'))).toBe(false);
      expect(order(m)).toEqual(FULL);
    });

    // M8: with no sudo word the echoed command had two spaces after "running:"
    it('root with linger off: the echoed linger command has no doubled space', () => {
      const m = machine({ linger: 'no', root: true });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout.split('\n')).toContain('install.sh: running: loginctl enable-linger user-a');
      expect(r.stdout).not.toContain('running:  ');
    });

    it('dnf with the repository steps: each step and the install line run through sudo, in order', () => {
      const m = machine({ os: 'rocky-9', missing: ['gh'], sudo: 'passwordless' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'dnf-argv')).toEqual([
        'install -y dnf-command(config-manager)', `config-manager --add-repo ${GH_REPO}`, 'install -y gh',
      ]);
    });

    it('a failed package command: exit 1 naming it, and nothing after the package step ran', () => {
      const m = machine({ missing: ['jq'], sudo: 'passwordless' });
      fixtureRelease(m);
      stub(m.bin, 'apt-get', 'exit 100');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toContain('install.sh: apt-get failed (exit 100) — nothing after the package step ran');
      expect(existsSync(join(m.rec, 'curl-argv'))).toBe(false);
      expect(order(m)).toEqual([]);
      // M2: the failed run leaves no cached grant behind
      expect(sudoCalls(m), `sudo calls: ${sudoCalls(m).join(' | ')}`).toContain('-k');
      expect(recLines(m, 'events').filter((l) => l === 'sudo -k')).toHaveLength(1);
    });

    it('a linger command that fails prints one line and the install goes on', () => {
      const m = machine({ linger: 'no', sudo: 'passwordless' });
      fixtureRelease(m);
      stub(m.bin, 'loginctl', 'if [ "$1" = enable-linger ]; then exit 1; fi\necho Linger=no');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(`${r.stdout}${r.stderr}`).toMatch(/enable-linger user-a failed/);
      expect(order(m)).toEqual(FULL);
    });
  });

  describe('no sudo', () => {
    it('--yes with a password sudo only: nothing runs but the probe; exit 5 with the commands', () => {
      const m = machine({ missing: ['jq'], sudo: 'password' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(sudoCalls(m)).toEqual(['-n true']);
      expect(existsSync(join(m.rec, 'apt-get-argv'))).toBe(false);
    });

    it('the stop lists the linger command too when linger is off', () => {
      const m = machine({ missing: ['jq'], linger: 'no', sudo: 'none' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(r.stderr.split('\n')).toContain("  sudo loginctl enable-linger 'user-a'");
    });

    // A2: the linger commands a person pastes quote the user name: a directory-service name can carry a backslash, which an
    // unquoted paste loses. A real name prints single-quoted, an embedded single quote written as '\''. Each row checks the
    // three printed forms: the plan line, the administrator stop's line and, with nothing else missing, the closing line.
    for (const [name, quoted] of [['DOMAIN\\user-a', "'DOMAIN\\user-a'"], ["o'brien", "'o'\\''brien'"]] as const) {
      it(`a user name that needs quoting (${name}): the plan, the administrator stop and the closing line print it single-quoted`, () => {
        const stopped = machine({ missing: ['jq'], linger: 'no', sudo: 'none' });
        fixtureRelease(stopped);
        const stop = runFile(stopped, ['--yes'], { USER: name });
        expect(stop.code, `stdout: ${stop.stdout}\nstderr: ${stop.stderr}`).toBe(5);
        expect(stop.stdout.split('\n')).toContain(`install.sh: plan: enable linger for ${name} (sudo loginctl enable-linger ${quoted})`);
        expect(stop.stderr.split('\n')).toContain(`  sudo loginctl enable-linger ${quoted}`);
        const only = machine({ linger: 'no', sudo: 'none' });
        fixtureRelease(only);
        const closing = runFile(only, ['--yes'], { USER: name });
        expect(closing.code, `stdout: ${closing.stdout}\nstderr: ${closing.stderr}`).toBe(0);
        expect(closing.stdout.split('\n')).toContain(
          `install.sh: linger is off, so your sessions stop when you log out until an administrator runs: sudo loginctl enable-linger ${quoted}`);
      });
    }

    it('a package missing, then a re-run with sudo available finishes without fetching the Node or Claude Code again', () => {
      const m = machine({ missing: ['jq'], sudo: 'none', installPlants: true });
      fixtureRelease(m);
      const first = runFile(m, ['--yes']);
      expect(first.code, `stdout: ${first.stdout}\nstderr: ${first.stderr}`).toBe(5);
      sudoStub(m.bin, 'passwordless');
      const second = runFile(m, ['--yes']);
      expect(second.code, `stdout: ${second.stdout}\nstderr: ${second.stderr}`).toBe(0);
      expect(recLines(m, 'apt-get-argv')).toEqual(['update', 'install -y jq']);
      expect(order(m)).toEqual(FULL);
      expect(recLines(m, 'curl-argv').filter((u) => u.includes('/nodedist/')), 'the Node was downloaded twice').toHaveLength(1);
      expect(recLines(m, 'claude-installer-ran')).toEqual(['ran']);
      expect(profileOf(m)).toBe(BLOCK);
    });

    it('nothing missing, linger off: install, setup and doctor run, the linger line is printed, exit 0', () => {
      const m = machine({ linger: 'no', sudo: 'none' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toContain("install.sh: linger is off, so your sessions stop when you log out until an administrator runs: sudo loginctl enable-linger 'user-a'");
      expect(order(m)).toEqual(FULL);
    });

    it('a missing curl with no sudo: the administrator stop, not a curl complaint', () => {
      const m = machine({ missing: ['curl'], sudo: 'none' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(r.stderr.split('\n')).toContain('  sudo apt-get update && sudo apt-get install -y curl');
    });
  });

  describe('Homebrew', () => {
    it('the install and the setup run under the prefix\'s bash, with the prefix first on PATH', () => {
      const m = machine({ os: 'macos', arch: 'arm64', missing: ['bash'] });
      fixtureRelease(m);
      const prefixBin = join(m.root, 'opt', 'homebrew', 'bin');
      stub(prefixBin, 'bash', `if [ "$1" = --version ]; then echo "GNU bash, version 5.2.26(1)-release"; exit 0; fi\nexport CCRC_TEST_BASH=brew\nexec ${q(BASH)} "$@"`);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'interp')).toEqual(['install brew', 'setup brew', 'doctor brew']);
      expect(recLines(m, 'install-path')[0]!.startsWith(`${prefixBin}:`)).toBe(true);
    });

    it('absent: its installer runs with NONINTERACTIVE=1 before brew install, and brew never runs under sudo', () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, missing: ['tmux'], sudo: 'passwordless' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'brew-installer-ran')).toEqual(['NONINTERACTIVE=1']);
      expect(recLines(m, 'events').filter((l) => l === 'brew-installer' || l === 'brew install')).toEqual(['brew-installer', 'brew install']);
      expect(recLines(m, 'brew-argv')).toEqual(['install tmux']);
      expect(sudoArgv(m).filter((l) => l.includes('brew'))).toEqual([]);
      expect(order(m)).toEqual(FULL);
    });

    // D-9470: on macOS `brew install` needs no privilege (brew refuses root), so only Homebrew's own installer needs the grant.
    it('present, bash and coreutils missing, --yes with a password-only sudo: no sudo call, brew install runs as the person and the run finishes', () => {
      const m = machine({ os: 'macos', arch: 'arm64', missing: ['bash', 'timeout'], sudo: 'password' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(existsSync(join(m.rec, 'sudo-calls')), 'a sudo call was made').toBe(false);
      expect(recLines(m, 'brew-argv')).toEqual(['install bash coreutils']);
      expect(sudoArgv(m).filter((l) => l.includes('brew'))).toEqual([]);
      const ev = recLines(m, 'events');
      expect(ev.indexOf('brew install')).toBeGreaterThan(-1);
      expect(ev.indexOf('brew install'), `events: ${ev.join(' | ')}`).toBeLessThan(ev.indexOf('claude-installer'));
      expect(ev.indexOf('claude-installer')).toBeLessThan(ev.indexOf('ccrc-install'));
      expect(order(m)).toEqual(FULL);
    });

    it('present, a package missing, run as root: brew install is not run (brew refuses root), exit 5 printing the line for a non-root user', () => {
      const m = machine({ os: 'macos', arch: 'arm64', missing: ['tmux'], root: true });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(existsSync(join(m.rec, 'brew-argv'))).toBe(false);
      expect(r.stderr.split('\n')).toContain('  brew install tmux');
      expect(order(m)).toEqual([]);
    });

    it('present, a failed brew install: exit 1 naming it, nothing after it ran', () => {
      const m = machine({ os: 'macos', arch: 'arm64', missing: ['tmux'] });
      fixtureRelease(m);
      stub(join(m.root, 'opt', 'homebrew', 'bin'), 'brew', 'case "$1" in --prefix) echo "$CCRC_BOOTSTRAP_ROOT/opt/homebrew"; exit 0 ;; shellenv) exit 0 ;; esac\nexit 7');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toContain('install.sh: brew failed (exit 7)');
      expect(order(m)).toEqual([]);
    });

    it('absent with no passwordless sudo: exit 5 with the Homebrew installer line, then the brew install line', () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, missing: ['tmux'], sudo: 'password' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      const lines = r.stderr.split('\n');
      const inst = lines.findIndex((l) => l.includes('raw.githubusercontent.com/Homebrew/install/HEAD/install.sh'));
      expect(inst).toBeGreaterThan(-1);
      expect(lines.indexOf('  brew install tmux')).toBeGreaterThan(inst);
      expect(existsSync(join(m.rec, 'brew-installer-ran'))).toBe(false);
      expect(existsSync(join(m.rec, 'brew-argv'))).toBe(false);
    });

    it('absent with a passwordless sudo: the installer runs inside the grant, sudo -k comes after it, brew install after -k', () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, missing: ['tmux'], sudo: 'passwordless' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      const ev = recLines(m, 'events');
      const at = (w: string): number => ev.indexOf(w);
      expect(at('brew-installer'), `events: ${ev.join(' | ')}`).toBeGreaterThan(-1);
      expect(at('sudo -k')).toBeGreaterThan(at('brew-installer'));
      expect(at('brew install')).toBeGreaterThan(at('sudo -k'));
      expect(recLines(m, 'brew-argv')).toEqual(['install tmux']);
    });

    it('on a terminal the grant sentence says what needs the administrator: Homebrew\'s installer', async () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, sudo: 'password' });
      fixtureRelease(m);
      const r = await runPty(m, 'y');
      expect(r.code, `output: ${r.stdout}`).toBe(0);
      expect(r.stdout).toContain("install.sh: Homebrew's installer needs an administrator — sudo asks for your password once");
      expect(r.stdout).not.toContain('the packages and linger need an administrator');
    }, 45_000);

    it('absent with no sudo: exit 5 prints the Homebrew installer line, and nothing ran', () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, sudo: 'none' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(r.stderr).toContain('raw.githubusercontent.com/Homebrew/install/HEAD/install.sh');
      expect(existsSync(join(m.rec, 'brew-installer-ran'))).toBe(false);
    });

    // F1: a Mac with Homebrew and without the Command Line Tools stops right after consent with the one line the person
    // runs, before anything is fetched or written (no curl, no sudo, no recorder, no writes under HOME). A missing
    // formula is not in the stop: the re-run installs it, as the person.
    for (const missing of [[], ['tmux']] as const) {
      it(`present, the Command Line Tools absent, --yes${missing.length > 0 ? ', tmux missing' : ''}: exit 5 printing xcode-select --install alone, before anything is fetched or written`, () => {
        const m = machine({ os: 'macos', arch: 'arm64', noClt: true, missing: [...missing], sudo: 'password' });
        fixtureRelease(m);
        const before = trees(m);
        const r = runFile(m, ['--yes']);
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
        expect(r.stderr).toContain('run this, then run the install command again:');
        expect(r.stderr.split('\n').filter((l) => l.startsWith('  ')), 'the lines the person runs').toEqual(['  xcode-select --install']);
        // nothing fetched: no SHA256SUMS, no asset, no Node, no installer of Claude Code or of Homebrew
        expect(existsSync(join(m.rec, 'curl-argv')), 'curl ran').toBe(false);
        expect(existsSync(join(m.rec, 'claude-installer-ran'))).toBe(false);
        expect(existsSync(join(m.rec, 'brew-installer-ran'))).toBe(false);
        // nothing ran: not brew, not sudo, not the staged install
        expect(recorderRan(m), 'a recorder ran').toEqual([]);
        expect(existsSync(join(m.rec, 'sudo-calls')), 'a sudo call was made').toBe(false);
        expect(order(m)).toEqual([]);
        // nothing written: no ~/.ccrc, no profile file, no ~/projects, no Claude Code; the temp trees read as before
        expect(existsSync(join(m.home, '.ccrc'))).toBe(false);
        expect(existsSync(join(m.home, 'projects'))).toBe(false);
        for (const f of ['.profile', '.bash_profile', '.bash_login', '.zprofile']) expect(existsSync(join(m.home, f)), f).toBe(false);
        expect(existsSync(join(m.home, '.local', 'bin', 'claude'))).toBe(false);
        expect(trees(m)).toEqual(before);
      });
    }

    // The control of F1: with Homebrew ABSENT the Tools are not a stop of their own (Homebrew's installer installs them), so
    // the run goes on to the grant and Homebrew's installer exactly as before. Green on both sides of the F1 fix; it reds
    // when the stop forgets that Homebrew must be present.
    it('absent and the Command Line Tools absent, a passwordless sudo: no Tools stop, Homebrew\'s installer runs and the run finishes', () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, noClt: true, sudo: 'passwordless' });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stderr).not.toContain('xcode-select --install');
      expect(recLines(m, 'brew-installer-ran')).toEqual(['NONINTERACTIVE=1']);
      expect(order(m)).toEqual(FULL);
    });

    // A1: Homebrew's installer leaves `brew` off PATH (on Apple silicon it lives in /opt/homebrew/bin), so a person who pastes
    // the stop's lines as printed needs Homebrew's own next step between the installer and `brew install`: the shellenv line
    // of the prefix this machine's Homebrew has, with no fixture root in it, and literal `$(` and `)`.
    const stopLines = (stderr: string): string[] => stderr.split('\n').filter((l) => l.startsWith('  '));
    const BREW_INSTALLER_LINE = '  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';
    for (const [arch, prefix] of [['arm64', '/opt/homebrew'], ['x86_64', '/usr/local']] as const) {
      it(`absent, no grant, tmux missing (${arch}): the stop prints the installer line, Homebrew's shellenv line for ${prefix}, then brew install`, () => {
        const m = machine({ os: 'macos', arch, noBrew: true, missing: ['tmux'], sudo: 'password' });
        fixtureRelease(m);
        const r = runFile(m, ['--yes']);
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
        expect(stopLines(r.stderr)).toEqual([BREW_INSTALLER_LINE, `  eval "$(${prefix}/bin/brew shellenv)"`, '  brew install tmux']);
      });
    }

    // Present at a prefix but not on PATH: the line names the prefix whose own brew exists, not the architecture's. An Intel
    // Homebrew on an Apple-silicon Mac is the case that tells the two apart. Its shellenv puts nothing on PATH, so brew is
    // still off PATH when the stop is reached (curl is missing, which is what reaches the stop with Homebrew present; macOS
    // ships curl, so only a fixture gets here). On that missing-curl path the stop still lists `brew install` for formulas
    // `_bs_brew_install` already ran. That comes with D-9470, not from before it: this branch runs `brew install` before the
    // curl check, where the merge base's stop ran right after consent with nothing installed. The pinned
    // `'  brew install tmux'` line is not an intent. The case pins a fixture-only path: on a real Mac `_bs_brew_env` has
    // already evaluated Homebrew's shellenv before the missing-curl stop, so brew is on the script's PATH there and no line
    // prints, and the no-sudo stop sees Homebrew absent. The stub's `shellenv` prints nothing, which is what lets the case
    // reach the arm.
    it('present at /usr/local only and off PATH on an arm64 Mac: the line names /usr/local, the prefix whose brew exists', () => {
      const m = machine({ os: 'macos', arch: 'arm64', noBrew: true, missing: ['tmux', 'curl'], sudo: 'none' });
      const intel = join(m.root, 'usr', 'local', 'bin');
      mkdirSync(intel, { recursive: true });
      stub(intel, 'brew', 'case "$1" in --prefix) echo "$CCRC_BOOTSTRAP_ROOT/usr/local"; exit 0 ;; shellenv) exit 0 ;; esac\nexit 0');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(stopLines(r.stderr)).toEqual(['  eval "$(/usr/local/bin/brew shellenv)"', '  brew install tmux']);
    });

    // The mirror: an Apple-silicon prefix on an amd64 machine. The architecture's fallback would say /usr/local, so only the
    // arm of `_bs_brew_prefix_printed` that finds `/opt/homebrew/bin/brew` can print /opt/homebrew here. The same missing-curl
    // path as above, with the same stale `brew install` line (D-9470's, as above; not an intent). It pins a fixture-only
    // path too: on a real Mac `_bs_brew_env` has already evaluated Homebrew's shellenv before the missing-curl stop, so brew
    // is on the script's PATH there and no line prints, and the no-sudo stop sees Homebrew absent. The stub's `shellenv`
    // prints nothing, which is what lets the case reach the arm.
    it('present at /opt/homebrew only and off PATH on an amd64 Mac: the line names /opt/homebrew, the prefix whose brew exists', () => {
      const m = machine({ os: 'macos', arch: 'x86_64', noBrew: true, missing: ['tmux', 'curl'], sudo: 'none' });
      const apple = join(m.root, 'opt', 'homebrew', 'bin');
      mkdirSync(apple, { recursive: true });
      stub(apple, 'brew', 'case "$1" in --prefix) echo "$CCRC_BOOTSTRAP_ROOT/opt/homebrew"; exit 0 ;; shellenv) exit 0 ;; esac\nexit 0');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(stopLines(r.stderr)).toEqual(['  eval "$(/opt/homebrew/bin/brew shellenv)"', '  brew install tmux']);
    });

    // The control of A1: with brew on PATH nothing is added. Green on both sides of the A1 fix; it reds when the line is
    // printed whether or not brew is on PATH. On the missing-curl path (only a fixture reaches it: macOS ships curl) the
    // stop still lists `brew install` for formulas `_bs_brew_install` already ran. That comes with D-9470, not from before
    // it, as the first case above says, so the pinned `'  brew install tmux'` line is not an intent.
    it('present and on PATH (curl missing, tmux missing): the stop adds no shellenv line', () => {
      const m = machine({ os: 'macos', arch: 'arm64', missing: ['tmux', 'curl'], sudo: 'none' });
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(5);
      expect(stopLines(r.stderr)).toEqual(['  brew install tmux']);
    });
  });

  describe('Claude Code', () => {
    it('absent: its installer is fetched and run once, and says so', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'claude-installer-ran')).toEqual(['ran']);
      expect(existsSync(join(m.home, '.local', 'bin', 'claude'))).toBe(true);
    });

    it('present: left alone, one line, nothing fetched for it', () => {
      const m = machine({ claude: true });
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout).toContain('install.sh: Claude Code is already installed — leaving it alone');
      expect(existsSync(join(m.rec, 'claude-installer-ran'))).toBe(false);
      expect(recLines(m, 'curl-argv').some((u) => u.includes('claude-installer'))).toBe(false);
    });

    it('an installer that cannot be fetched: exit 1 naming it, ccrc install does not run', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runFile(m, ['--yes'], { CCRC_CLAUDE_INSTALLER_URL: `local://${join(m.base, 'no-such-installer.sh')}` });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toMatch(/^install\.sh: download failed: .*\(the Claude Code installer\)$/m);
      expect(order(m)).toEqual([]);
    });

    it('an installer that exits 0 and places nothing: exit 1 saying so, ccrc install does not run', () => {
      const m = machine();
      fixtureRelease(m);
      writeFileSync(join(m.base, 'claude-installer.sh'), 'exit 0\n');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toContain('install.sh: the Claude Code installer placed no ~/.local/bin/claude — stopping before ccrc install');
      expect(order(m)).toEqual([]);
    });

    it('an installer that fails: exit 1 naming it, ccrc install does not run', () => {
      const m = machine();
      fixtureRelease(m);
      writeFileSync(join(m.base, 'claude-installer.sh'), 'exit 3\n');
      const r = runFile(m, ['--yes']);
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      expect(r.stderr).toMatch(/install\.sh: .*Claude Code.*failed/);
      expect(order(m)).toEqual([]);
    });
  });

  describe('the profile line', () => {
    it('Linux bash: ~/.profile gets the block once, a second run changes nothing, and a login bash finds ccrc', () => {
      const m = machine();
      fixtureRelease(m);
      const first = runFile(m, ['--yes'], { SHELL: '/bin/bash' });
      expect(first.code, `stdout: ${first.stdout}\nstderr: ${first.stderr}`).toBe(0);
      expect(first.stdout).toContain("install.sh: added Overlord's PATH to ~/.profile (a new terminal reads it)");
      expect(profileOf(m)).toBe(BLOCK);
      expect(existsSync(join(m.home, 'projects'))).toBe(true);
      const second = runFile(m, ['--yes'], { SHELL: '/bin/bash' });
      expect(second.code, `stdout: ${second.stdout}\nstderr: ${second.stderr}`).toBe(0);
      expect(profileOf(m)).toBe(BLOCK);
      expect(second.stdout).not.toMatch(/install\.sh: added Overlord's PATH/);
      const login = spawnSync(BASH, ['-lc', 'command -v ccrc'], { env: { HOME: m.home, SHELL: '/bin/bash', PATH: '/usr/bin:/bin' }, encoding: 'utf8' });
      expect(login.stdout.trim()).toBe(join(m.home, '.local', 'bin', 'ccrc'));
    });

    it('no SHELL at all reads as bash', () => {
      const m = machine();
      fixtureRelease(m);
      expect(runFile(m, ['--yes']).code).toBe(0);
      expect(profileOf(m)).toBe(BLOCK);
    });

    it('an existing ~/.bash_profile takes the block, ~/.profile is not made', () => {
      const m = machine();
      fixtureRelease(m);
      writeFileSync(join(m.home, '.bash_profile'), '# mine\n');
      expect(runFile(m, ['--yes'], { SHELL: '/bin/bash' }).code).toBe(0);
      expect(profileOf(m, '.bash_profile')).toBe(`# mine\n${BLOCK}`);
      expect(existsSync(join(m.home, '.profile'))).toBe(false);
    });

    it('an existing ~/.bash_login (and no ~/.bash_profile) takes the block', () => {
      const m = machine();
      fixtureRelease(m);
      writeFileSync(join(m.home, '.bash_login'), '# mine');
      expect(runFile(m, ['--yes'], { SHELL: '/bin/bash' }).code).toBe(0);
      expect(profileOf(m, '.bash_login')).toBe(`# mine\n${BLOCK}`);
    });

    it('zsh: ~/.zprofile', () => {
      const m = machine();
      fixtureRelease(m);
      expect(runFile(m, ['--yes'], { SHELL: '/bin/zsh' }).code).toBe(0);
      expect(profileOf(m, '.zprofile')).toBe(BLOCK);
      expect(existsSync(join(m.home, '.profile'))).toBe(false);
    });

    it('another shell: ~/.profile', () => {
      const m = machine();
      fixtureRelease(m);
      expect(runFile(m, ['--yes'], { SHELL: '/usr/bin/fish' }).code).toBe(0);
      expect(profileOf(m)).toBe(BLOCK);
    });

    // M3: a login shell that may not read ~/.profile is told so, in the plan and in the run.
    it('fish: still ~/.profile, and the plan and the run say plainly that fish may not read it', () => {
      const m = machine();
      fixtureRelease(m);
      const sentence = 'install.sh: fish may not read ~/.profile, so add ~/.local/bin to its PATH yourself';
      const plan = runFile(m, [], { SHELL: '/usr/bin/fish' });
      expect(plan.code).toBe(2);
      expect(plan.stdout).toContain(`plan: add Overlord's PATH to ~/.profile (fish may not read it; add ~/.local/bin to its PATH yourself)`);
      const r = runFile(m, ['--yes'], { SHELL: '/usr/bin/fish' });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(r.stdout.split('\n')).toContain(sentence);
      expect(profileOf(m)).toBe(BLOCK);
    });

    it('sh, dash and ksh read ~/.profile: no such sentence', () => {
      for (const sh of ['/bin/sh', '/bin/dash', '/bin/ksh']) {
        const m = machine();
        fixtureRelease(m);
        const r = runFile(m, ['--yes'], { SHELL: sh });
        expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
        expect(r.stdout).not.toContain('may not read');
        expect(profileOf(m)).toBe(BLOCK);
      }
    });

    // I2: a login bash that finds no ~/.bash_profile or ~/.bash_login reads ~/.profile; creating ~/.bash_profile on a Mac
    // would shadow an existing ~/.profile.
    it('darwin bash with only ~/.profile: the block goes there, ~/.bash_profile is not made', () => {
      const m = machine({ os: 'macos', arch: 'arm64' });
      fixtureRelease(m);
      writeFileSync(join(m.home, '.profile'), '# mine\n');
      const plan = runFile(m, [], { SHELL: '/bin/bash' });
      expect(plan.stdout).toContain("plan: add Overlord's PATH to ~/.profile (a new terminal reads it)");
      expect(runFile(m, ['--yes'], { SHELL: '/bin/bash' }).code).toBe(0);
      expect(profileOf(m)).toBe(`# mine\n${`# added by the Overlord installer\neval "$(${join(m.root, 'opt', 'homebrew')}/bin/brew shellenv)"\nexport PATH="$HOME/.local/bin:$PATH"\n`}`);
      expect(existsSync(join(m.home, '.bash_profile'))).toBe(false);
    });

    // M4: a profile that cannot be written is told about, never an abort under `set -e`.
    it('an unwritable ~/.profile: one line naming the file and the lines to add, and the run goes on to exit 0', () => {
      const m = machine();
      fixtureRelease(m);
      mkdirSync(join(m.home, '.profile'));          // a directory cannot be appended to, whoever runs the test
      const r = runFile(m, ['--yes'], { SHELL: '/bin/bash' });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      const out = `${r.stdout}${r.stderr}`;
      expect(out).toContain('install.sh: could not write ~/.profile — add these lines to it yourself: export PATH="$HOME/.local/bin:$PATH"');
      expect(order(m)).toEqual(['install --private-node', 'setup --yes', 'doctor']);
    });

    it('a read-only ~/.profile file: the same line, the run goes on', () => {
      const m = machine();
      fixtureRelease(m);
      writeFileSync(join(m.home, '.profile'), '# mine\n', { mode: 0o444 });
      const r = runFile(m, ['--yes'], { SHELL: '/bin/bash' });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      // root ignores the mode (the directory case above holds the claim there)
      if (process.getuid?.() !== 0) expect(`${r.stdout}${r.stderr}`).toContain('install.sh: could not write ~/.profile — add these lines to it yourself');
    });

    it('darwin: ~/.bash_profile, the Homebrew shellenv line first', () => {
      const m = machine({ os: 'macos', arch: 'arm64' });
      fixtureRelease(m);
      expect(runFile(m, ['--yes'], { SHELL: '/bin/bash' }).code).toBe(0);
      expect(profileOf(m, '.bash_profile')).toBe(
        `# added by the Overlord installer\neval "$(${join(m.root, 'opt', 'homebrew')}/bin/brew shellenv)"\nexport PATH="$HOME/.local/bin:$PATH"\n`);
    });

    it('a marker already there: only the missing lines are appended, never a duplicate', () => {
      const m = machine({ os: 'macos', arch: 'arm64' });
      fixtureRelease(m);
      writeFileSync(join(m.home, '.bash_profile'), BLOCK);
      expect(runFile(m, ['--yes'], { SHELL: '/bin/bash' }).code).toBe(0);
      expect(profileOf(m, '.bash_profile')).toBe(`${BLOCK}eval "$(${join(m.root, 'opt', 'homebrew')}/bin/brew shellenv)"\n`);
    });

    it('no profile is touched before consent', () => {
      const m = machine();
      fixtureRelease(m);
      const before = trees(m);
      expect(runFile(m).code).toBe(2);
      expect(trees(m)).toEqual(before);
    });
  });

  describe('carried from the fetch half', () => {
    it('the "verified" line does not claim a hand-off the private Node fetch has not reached', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runFile(m, ['--yes']);
      const lines = r.stdout.split('\n');
      const handing = lines.findIndex((l) => l.includes("handing off to the staged 'ccrc install'"));
      const node = lines.findIndex((l) => l.includes('the private Node') && l.includes('is in place'));
      expect(node).toBeGreaterThan(-1);
      expect(handing, 'the hand-off line').toBeGreaterThan(node);
      expect(lines.filter((l) => l.startsWith('install.sh: verified ')).join('\n')).not.toContain('handing off');
    });

    it('with no terminal the setup\'s stdin is /dev/null, not the rest of a piped script', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runShell(m, `${q(REAL.cat)} ${q(m.script)} | bash -s -- --yes`, { CCRC_TEST_READ_STDIN: '1' });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'setup-stdin')).toEqual(['0']);
    });

    // M5: the staged install and the final doctor take the same stdin rule as the finish verb
    it('with no terminal the staged install and the final doctor read nothing from a piped script either', () => {
      const m = machine();
      fixtureRelease(m);
      const r = runShell(m, `${q(REAL.cat)} ${q(m.script)} | bash -s -- --yes`, { CCRC_TEST_READ_STDIN: '1' });
      expect(r.code, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(0);
      expect(recLines(m, 'install-stdin'), 'install').toEqual(['0']);
      expect(recLines(m, 'setup-stdin'), 'setup').toEqual(['0']);
      expect(recLines(m, 'doctor-stdin'), 'doctor').toEqual(['0']);
    });
  });
});

/** `install.sh --yes` as a file, for a run that may be ended by a signal: the exit is `{ code, signal }` (a SIGKILLed run
 *  has no status). `install.sh` runs detached, so `kill -KILL 0` from a stub reaches exactly this run's own group. */
function runFileSignal(m: Machine, extraEnv: NodeJS.ProcessEnv = {}): Result & { signal: string | null } {
  const r = spawnDetached(['-c', `bash ${q(m.script)} --yes`], { ...m.env, ...extraEnv });
  return { code: r.status ?? -1, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

describe('install.sh bootstrap: the re-run and the real final doctor', () => {
  const nodeUrls = (m: Machine): string[] => recLines(m, 'curl-argv').filter((u) => u.includes('/nodedist/'));
  const assetUrls = (m: Machine): string[] => recLines(m, 'curl-argv').filter((u) => u.endsWith(`/${bundleName('linux-amd64')}`));
  const BLOCK = '# added by the Overlord installer\nexport PATH="$HOME/.local/bin:$PATH"\n';

  it('rerun after interrupt converges', () => {
    const m = machine({ missing: ['jq'], sudo: 'passwordless', installPlants: true });
    fixtureRelease(m);
    // The two interrupts. Each kills THIS run's whole process group with SIGKILL, once (a marker file gates it).
    // apt-get: records and plants jq like every package recorder, then kills the run.
    const aptReal = join(m.bin, 'apt-get-real');
    writeFileSync(aptReal, readFileSync(join(m.bin, 'apt-get'), 'utf8'), { mode: 0o755 });
    stub(m.bin, 'apt-get', [
      '"$CCRC_TEST_BIN/apt-get-real" "$@"',
      'case " $* " in *" install "*)',
      '  if [ ! -e "$CCRC_TEST_REC/killed-after-packages" ]; then : > "$CCRC_TEST_REC/killed-after-packages"; kill -KILL 0; fi ;;',
      'esac',
      'exit 0',
    ].join('\n'));
    // curl: on the first request for the Node tarball, writes part of it where `-o` points, then kills the run.
    const curlBody = readFileSync(join(m.bin, 'curl'), 'utf8');
    const afterLog = 'printf \'%s\\n\' "$url" >> "$CCRC_TEST_REC/curl-argv"\n';
    expect(curlBody).toContain(afterLog);
    writeFileSync(join(m.bin, 'curl'), curlBody.replace(afterLog, `${afterLog}${[
      'case "$url" in */nodedist/*.tar.gz)',
      '  if [ ! -e "$CCRC_TEST_REC/killed-in-node-download" ]; then',
      '    : > "$CCRC_TEST_REC/killed-in-node-download"; head -c 100 "${url#local://}" > "$dest"; kill -KILL 0',
      '  fi ;;',
      'esac',
    ].join('\n')}\n`), { mode: 0o755 });

    // Run 1: killed right after the package step. The staging of a SIGKILLed run (here and in run 2) is left in TMPDIR:
    // SIGKILL skips the EXIT trap, so nothing is asserted about those two directories.
    const one = runFileSignal(m);
    expect(one.signal, `stdout: ${one.stdout}\nstderr: ${one.stderr}`).toBe('SIGKILL');
    expect(recLines(m, 'apt-get-argv')).toEqual(['update', 'install -y jq']);
    expect(existsSync(join(m.bin, 'jq')), 'the package step got as far as planting jq').toBe(true);
    expect(order(m)).toEqual([]);
    expect(existsSync(join(m.home, '.ccrc', 'node'))).toBe(false);
    // M1: a re-run reuses only the Node and Claude Code; the release asset is downloaded again on every run that reaches
    // step 4 (staging is per run, nothing of it survives). Run 1 died in the package step, before it.
    expect(assetUrls(m), 'run 1 died before the asset').toHaveLength(0);

    // Run 2: jq is there; killed in the middle of the Node download, which leaves a partial with a dead pid.
    const two = runFileSignal(m);
    expect(two.signal, `stdout: ${two.stdout}\nstderr: ${two.stderr}`).toBe('SIGKILL');
    expect(recLines(m, 'apt-get-argv'), 'run 2 ran no package command').toEqual(['update', 'install -y jq']);
    const nodeRoot = join(m.home, '.ccrc', 'node');
    const partials = (): string[] => (existsSync(nodeRoot) ? readdirSync(nodeRoot).filter((n) => n.includes('.partial.')) : []);
    expect(partials(), 'the killed download left a partial').toHaveLength(1);
    expect(partials()[0]).toMatch(new RegExp(`^${reEscape(PN_PIN_VERSION)}\\.partial\\.\\d+\\.\\d+$`));
    expect(nodeUrls(m)).toHaveLength(1);
    expect(assetUrls(m), 'run 2 fetched the asset once').toHaveLength(1);
    expect(order(m)).toEqual([]);
    expect(existsSync(nodeBin(m))).toBe(false);

    // Run 3: the re-run finishes.
    const stagingBefore = readdirSync(m.tmp);
    const three = runFileSignal(m);
    expect(three.code, `stdout: ${three.stdout}\nstderr: ${three.stderr}`).toBe(0);
    expect(three.signal).toBeNull();
    expect(order(m), 'install, the finish verb and doctor, once each, in order').toEqual(['install --private-node', 'setup --yes', 'doctor']);
    expect(recLines(m, 'apt-get-argv'), 'no package command ran again').toEqual(['update', 'install -y jq']);
    expect(nodeUrls(m), 'cut off once, downloaded once more').toHaveLength(2);
    expect(assetUrls(m), 'run 3 fetched the asset again').toHaveLength(2);
    expect(partials(), 'the stale partial was cleaned up and this run left none').toEqual([]);
    const node = spawnSync(nodeBin(m), ['--version'], { encoding: 'utf8' });
    expect(node.stdout.trim()).toBe(`v${PN_PIN_VERSION}`);
    expect(readFileSync(join(m.home, '.profile'), 'utf8')).toBe(BLOCK);
    expect(readFileSync(join(m.home, '.profile'), 'utf8').split('\n').filter((l) => l === '# added by the Overlord installer')).toHaveLength(1);
    // this run's own staging is gone (its EXIT trap ran); the two killed runs' are the only ones left
    expect(readdirSync(m.tmp).filter((n) => !stagingBefore.includes(n)), 'run 3 left no staging behind').toEqual([]);
    expect(recLines(m, 'claude-installer-ran')).toEqual(['ran']);

    // Run 4: the finished box. Run 3's install wrote the completed-install record, so (C1) this run passes no
    // `--private-node` (the verb refuses it on an installed box); the Node is not fetched again, Claude Code's installer
    // does not run, the profile is untouched.
    expect(existsSync(join(m.home, '.ccrc', 'installed'))).toBe(true);
    const profile = readFileSync(join(m.home, '.profile'));
    const four = runFileSignal(m);
    expect(four.code, `stdout: ${four.stdout}\nstderr: ${four.stderr}`).toBe(0);
    expect(order(m).slice(-3), 'run 4: install without --private-node, the finish verb, the doctor').toEqual(['install', 'setup --yes', 'doctor']);
    expect(assetUrls(m), 'run 4 fetched the asset again').toHaveLength(3);
    expect(nodeUrls(m)).toHaveLength(2);
    expect(recLines(m, 'claude-installer-ran')).toEqual(['ran']);
    expect(readFileSync(join(m.home, '.profile')).equals(profile)).toBe(true);
    expect(recLines(m, 'apt-get-argv')).toEqual(['update', 'install -y jq']);
  }, 60_000);

  // Every other case keeps the doctor a recorder. This one runs the REAL `ccrc doctor` as the bootstrap's final step, on a
  // box the bootstrap just finished: `healthy()` (the doctor suites' shared fixture) with the pieces the bootstrap itself
  // makes taken out or planted the way its install would have left them.
  it('the final doctor is the real one: a finished box shows two WARN lines (gh not signed in, linger off) and no FAIL', () => {
    const home = healthy('install-bootstrap-real-doctor-');
    const m = machine({ sudo: 'none', linger: 'absent' });   // its own HOME is replaced by `home` below
    m.home = home;
    fixtureRelease(m);                                        // pins PN_PIN_VERSION; the bootstrap fetches that Node itself
    // The box: no Node on PATH, `gh` not signed in, linger off. ONE `loginctl` (the doctor fixture's, `show-user` answered
    // from `$HOME/fixture-linger`, ignoring `-p Linger`) serves the survey's call and the doctor's.
    unstub(home, 'node');
    writeFileSync(join(home, 'fixture-linger'), 'no\n');
    ghStub(home, ['You are not logged into any GitHub hosts. To log in, run: gh auth login'], 1);
    // What `ccrc install` leaves that the doctor measures (the staged install here is a recorder): the tree names the private
    // Node and carries the pin the node check compares majors with, and a fresh box has its sized layer, written by the real
    // writer (`deploy/sizing-op.mjs write`, which `_inst_sizing` runs) from this machine.
    mkdirSync(join(home, 'ccrc', 'deploy'), { recursive: true });
    copyFileSync(join(DOCTOR_REPO, 'deploy', 'node-pin.conf'), join(home, 'ccrc', 'deploy', 'node-pin.conf'));
    writeDotNode(join(home, 'ccrc'), PN_PIN_VERSION);
    for (const t of ['sed', 'grep']) linkReal(home, t);       // the private-Node library reads the pin through them
    expect(SIZING_OP_CLOSURE).toContain('deploy/sizing-op.mjs');
    const sized = spawnSync(process.execPath, [join(home, 'ccrc', 'deploy', 'sizing-op.mjs'), 'write', join(home, '.ccrc', 'sized.env')], { encoding: 'utf8' });
    expect(sized.status, sized.stderr).toBe(0);

    // `~/.local/bin/ccrc`: records `install`'s sibling verbs and runs the REAL doctor for `doctor`, on the doctor fixture's own
    // contained PATH (so it measures the box the suites measure, not the bootstrap's stub directory).
    const doctorPath = containedPath(home);
    writeFileSync(join(home, '.local', 'bin', 'ccrc'), [
      '#!/bin/sh',
      'printf \'%s\\n\' "$*" >> "$CCRC_TEST_REC/order"',
      'case "$1" in',
      `  doctor) PATH=${q(doctorPath)}; export PATH; exec ${q(BASH)} "$HOME/ccrc/ccd/ccrc" doctor ;;`,
      'esac',
      'exit 0',
    ].join('\n') + '\n', { mode: 0o755 });

    // …and the second name the real install places beside an installed `ccrc` (`ln -sn ccrc overlord`): without it the
    // doctor's `second-names` check would WARN that the name is owed, which is the recorder's gap, not the box's.
    symlinkSync('ccrc', join(home, '.local', 'bin', 'overlord'));

    // ONE PATH for both sides: the bootstrap's stubs first, then the doctor fixture's. Where both stub a command, the
    // bootstrap's wins on the bootstrap's own calls (`curl` serves `local://` URLs, `jq`/`gh`/`git` etc. only have to be
    // present for the survey); that changes neither side's answer, because the doctor itself runs on the contained PATH set
    // above, in which its own stubs (`stubCurl`, the real `jq`, the `gh` that is signed out) are the only ones.
    // This is a FRESH install: `healthy()` carries a completed-install record, which the bootstrap would read as an installed
    // box (no private Node fetch, C1), so it is taken out; the payload's install writes it again, as `cmd_install` does.
    rmSync(join(home, '.ccrc', 'installed'));
    const env: NodeJS.ProcessEnv = {
      ...m.env, ...doctorEnv(home), HOME: home, PATH: `${m.bin}:${doctorPath}`, TMPDIR: m.tmp, USER: 'user-a',
      CCRC_TEST_INSTALLED_BODY: HEALTHY_SHA,
    };
    const r = spawnDetached(['-c', `bash ${q(m.script)} --yes`], env);
    const out = r.stdout ?? '';
    expect(r.status, `stdout: ${out}\nstderr: ${r.stderr}`).toBe(0);
    expect(recLines(m, 'order'), 'the finish verb, then the real doctor').toEqual(['install --private-node', 'setup --yes', 'doctor']);
    expect(out, 'the doctor ended with its own summary').toMatch(/^summary: \d+ checks \(\d+ skipped\), \d+ verdicts — \d+ passed, 2 warned, 0 failed$/m);
    const verdicts = out.split('\n').filter((l) => /^(WARN|FAIL) /.test(l));
    expect(verdicts.map((l) => l.replace(/:.*$/, ''))).toEqual(['WARN gh_auth', 'WARN linger']);
    expect(out.split('\n').filter((l) => /^FAIL /.test(l))).toEqual([]);
    expect(out.split('\n').filter((l) => /node.*not on PATH|not on PATH.*node|node.*not found/i.test(l))).toEqual([]);
  }, 120_000);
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
      // A `)` that closes `$(…)`, also after `${x}`, and a closing backtick are no command start, nor is a `!` or a
      // `time` that is an argument.
      'echo "$(dirname ${x}) mapfile -t l"', 'echo $(date) mapfile', 'y=$(f ${x}) readarray', 'echo `date` mapfile',
      'echo "`date` coproc"', 'echo ! mapfile', 'echo time mapfile', "x='a) mapfile' y", 'f() { :; }',
    ];
    for (const line of ok) expect(bash32Violations(line), line).toEqual([]);
  });

  for (const c of BASH32_FORBIDDEN) {
    it(`names ${c.name} on its line, and not in a comment`, () => {
      expect(bash32Violations(`echo ok\n${c.sample}\necho done`)).toContain(`line 2: ${c.name}`);
      expect(bash32Violations(`# ${c.sample}\n    # ${c.sample}`)).toEqual([]);
      expect(bash32Violations(`echo ok # ${c.sample}`)).toEqual([]);
    });

    // Each construct shares its line with what puts it in command position: a one-line case arm (after `in`, after
    // `;;`, and the arm-per-line shape install.sh writes), a `!`, a `time`, an opening backtick.
    const positions = [
      `case $x in a) ${c.sample} ;; esac`,
      `case $x in a) : ;; b|c) ${c.sample} ;; esac`,
      `case $x in (a) ${c.sample} ;; esac`,
      `case $x in "\${x}") ${c.sample} ;; esac`,
      `    apt:flock|dnf:flock) ${c.sample} ;;`,
      `! ${c.sample}`,
      `if ! ${c.sample}; then :; fi`,
      `time ${c.sample}`,
      `time -p ${c.sample}`,
      `x=\`${c.sample}\``,
      `echo "\`${c.sample}\`"`,
    ];
    for (const line of positions) {
      it(`names ${c.name} in ${JSON.stringify(line)}`, () => {
        expect(bash32Violations(`echo ok\n${line}`)).toContain(`line 2: ${c.name}`);
      });
    }
  }
});
