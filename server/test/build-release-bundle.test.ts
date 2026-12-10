// `deploy/build-release.sh --bundle <platform>` — the per-platform bundle mode (effortless install, wave 4).
//
// A bundle is the platform-free release set PLUS `server/node_modules` and `agent/node_modules` (built on the release
// machine with the pinned Node, so node-pty's N-API binary rides along) and a one-line `bundle.json`. Same fixture style
// as build-release.test.ts (a real one-commit git repo, the script copied in, `npm` stubbed, `curl`/`gh` poisoned); the
// helpers are copied rather than imported, because importing a .test.ts module would register its tests here too.
//
// The fixture writes its OWN `deploy/node-pin.conf`, with the running Node's version, so no test reads the real pin.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync, writeFileSync, existsSync, chmodSync, copyFileSync, readFileSync, readdirSync, statSync, rmSync, symlinkSync,
} from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { spawnSyncGroup } from './spawnGroup.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const SCRIPT = join(REPO, 'deploy', 'build-release.sh');

const realPath = (name: string): string => {
  const p = spawnSync('bash', ['-c', `command -v ${name}`], { encoding: 'utf8' }).stdout.trim();
  if (p === '') throw new Error(`this box has no ${name} — the fixture needs it`);
  return p;
};
const BASH = realPath('bash');
const TAR = realPath('tar');

const GIT_ENV = {
  GIT_AUTHOR_NAME: 'ccrc fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'ccrc fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null',
};

function git(root: string, ...args: string[]): string {
  const r = spawnSync('git', ['-C', root, ...args], { env: { ...process.env, ...GIT_ENV }, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`fixture git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

const PLATFORMS = ['darwin-arm64', 'linux-amd64', 'linux-arm64'] as const;
/** The machine's own Go-named platform, computed the way the script must (uname words, not Node's names). */
const MACHINE: string = `${process.platform === 'darwin' ? 'darwin' : 'linux'}-${process.arch === 'arm64' ? 'arm64' : 'amd64'}`;
const OTHER: string = PLATFORMS.find((p) => p !== MACHINE)!;

const NODE_VERSION = process.versions.node;
const NODE_MAJOR = Number(NODE_VERSION.split('.')[0]);
const hex = (c: string): string => c.repeat(64);
const pinConf = (version: string): string => [
  '# fixture pin',
  `CCRC_NODE_VERSION=${version}`,
  `CCRC_NODE_SHA256_linux_x64=${hex('a')}`,
  `CCRC_NODE_SHA256_linux_arm64=${hex('b')}`,
  `CCRC_NODE_SHA256_darwin_arm64=${hex('c')}`,
  `CCRC_NODE_SHA256_darwin_x64=${hex('d')}`,
  '',
].join('\n');

const FIXTURE_FILES: Record<string, string> = {
  'install.sh': '#!/usr/bin/env bash\necho fixture install.sh\n',
  'ccd/ccrc': '#!/usr/bin/env bash\necho fixture ccrc\n',
  'ccd/ccd': '#!/usr/bin/env bash\n[ "${1:-}" = caps ] && { printf \'%s\\n\' start ws-add; exit 0; }\necho fixture ccd body\n',
  'shared/api.ts': '// fixture shared/api.ts\n',
  'shared/package.json': '{ "type": "module" }\n',
  'deploy/ccrc.service': '[Unit]\nDescription=fixture ccrc.service\n',
  'deploy/gen-accounts.mjs': "process.stdout.write('CCRC_ACCOUNTS=(lane-a)\\n');\n",
  'deploy/accounts.default.json': '{ "accounts": [] }\n',
  'server/package.json': '{ "name": "ccrc-server-fixture" }\n',
  'server/package-lock.json': '{ "name": "ccrc-server-fixture", "lockfileVersion": 3 }\n',
  'agent/package.json': '{ "name": "ccrc-agent-fixture" }\n',
  'agent/package-lock.json': '{ "name": "ccrc-agent-fixture", "lockfileVersion": 3 }\n',
  'pwa/package.json': '{ "name": "ccrc-pwa-fixture" }\n',
  'pwa/package-lock.json': '{ "name": "ccrc-pwa-fixture", "lockfileVersion": 3 }\n',
  'ui/package.json': '{ "name": "@ccrc/ui" }\n',
  'ui/package-lock.json': '{ "name": "@ccrc/ui", "lockfileVersion": 3 }\n',
};

/** `pin: null` writes no `deploy/node-pin.conf` at all; `pinBody` writes that text verbatim in its place. */
function fixtureRepo(home: string, opts: { tag?: string; pin?: string | null; pinBody?: string; files?: Record<string, string> } = {}): string {
  const root = join(home, 'repo');
  const files: Record<string, string> = { ...FIXTURE_FILES, ...(opts.files ?? {}) };
  if (opts.pin !== null) files['deploy/node-pin.conf'] = opts.pinBody ?? pinConf(opts.pin ?? NODE_VERSION);
  for (const [rel, body] of Object.entries(files)) {
    const dest = join(root, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, body, { mode: rel.endsWith('.sh') || rel === 'ccd/ccrc' || rel === 'ccd/ccd' ? 0o755 : 0o644 });
  }
  copyFileSync(SCRIPT, join(root, 'deploy', 'build-release.sh'));
  chmodSync(join(root, 'deploy', 'build-release.sh'), 0o755);
  git(root, 'init', '-q', '-b', 'fixture-branch');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'fixture tree');
  git(root, 'tag', opts.tag ?? 'v1.2.3');
  return root;
}

/** The files a real node-gyp build of node-pty leaves under `build/` (the fake `npm ci` plants every one): only the two
 *  node-pty loads at run time may ride a bundle, `Release/pty.node` and `Release/spawn-helper`. Paths relative to `build/`. */
const PTY_BUILD_KEPT = ['Release/pty.node', 'Release/spawn-helper'];
const PTY_BUILD_NOISE = [
  'config.gypi', 'Makefile', 'binding.Makefile', 'pty.target.mk', 'gyp-mac-tool',
  'Release/obj.target/pty/src/unix/pty.o', 'Release/.deps/Release/obj.target/pty/src/unix/pty.o.d',
];

/** `npm` records its call and fabricates what a build leaves. `npm ci --omit=dev` in a package plants the node-pty marker
 *  and a node-gyp build tree (see `PTY_BUILD_*`), unless `$HOME/no-pty` exists (the refusal case); with `$HOME/with-links`
 *  it also plants `node_modules/.bin` links: one to a file, one to a directory, one dangling. */
function plantStubBin(home: string): string {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'npm'), [
    '#!/bin/sh',
    'printf \'%s\\n\' "$PWD $*" >> "$HOME/npm-argv"',
    'case " $* " in',
    '  *" ci "*--omit=dev*)',
    '    mkdir -p node_modules/other',
    '    if [ ! -e "$HOME/no-pty" ]; then',
    '      mkdir -p node_modules/node-pty',
    '      echo \'{"name":"node-pty"}\' > node_modules/node-pty/package.json',
    '      b=node_modules/node-pty/build',
    '      mkdir -p "$b/Release/obj.target/pty/src/unix" "$b/Release/.deps/Release/obj.target/pty/src/unix" "$b/Release/obj.target/empty"',
    `      for f in ${[...PTY_BUILD_KEPT, ...PTY_BUILD_NOISE].join(' ')}; do`,
    '        echo "built by /home/builder with nodedir /home/builder/.cache/node-gyp" > "$b/$f"',
    '      done',
    '      chmod 755 "$b/Release/spawn-helper"',   // a compiled helper is executable (the macOS leg checks that)
    '      ( cd "$b" && find . -type f | sort ) >> "$HOME/pty-planted"',
    '    fi',
    '    if [ -e "$HOME/escape-link" ]; then',
    '      mkdir -p node_modules/.bin',
    '      ln -s "$(cat "$HOME/escape-link")" node_modules/.bin/esc',
    '    fi',
    '    if [ -e "$HOME/reenter-link" ]; then',
    '      mkdir -p node_modules/.bin',
    '      ln -s "$(cat "$HOME/reenter-link")" node_modules/.bin/re',
    '    fi',
    '    if [ -e "$HOME/newline-link" ]; then',
    '      mkdir -p node_modules/.bin',
    '      ln -s ../other "node_modules/.bin/a$(printf \'\\nb\')"',
    '    fi',
    '    if [ -e "$HOME/helper-mode-${PWD##*/}" ]; then',
    '      mkdir -p node_modules/node-pty/prebuilds/darwin-arm64',
    '      echo helper > node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper',
    '      chmod "$(cat "$HOME/helper-mode-${PWD##*/}")" node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper',
    '    fi',
    '    if [ -e "$HOME/escape-pair" ]; then',
    '      mkdir -p node_modules/.bin',
    '      echo secret > ../../outside',
    '      ln -s . node_modules/.bin/q',
    '      ln -s q/../../../../outside node_modules/.bin/p',
    '    fi',
    '    if [ -e "$HOME/with-links" ]; then',
    '      mkdir -p node_modules/other/bin node_modules/.bin',
    '      echo "#!/usr/bin/env node" > node_modules/other/bin/x.js',
    '      ln -s ../other/bin/x.js node_modules/.bin/x',
    '      ln -s ../other node_modules/.bin/dirlink',
    '      ln -s ../other/bin/missing.js node_modules/.bin/dangling',
    '    fi',
    '    exit 0 ;;',
    'esac',
    'if [ "$1" = "run" ] && [ "$2" = "build" ]; then',
    '  case "$PWD" in',
    '    */server) mkdir -p dist/server/src; echo "// fixture server build" > dist/server/src/index.js ;;',
    '    */pwa) mkdir -p ../server/dist-pwa; echo "<!doctype html>" > ../server/dist-pwa/index.html ;;',
    '    */agent) mkdir -p dist/agent/src; echo "// fixture agent build" > dist/agent/src/index.js ;;',
    '  esac',
    'fi',
    // The bundle path's PWA build: vite alone, through npm exec (no typecheck), lands the same index.html.
    'if [ "$1" = "exec" ] && [ "${PWD##*/}" = pwa ] && case " $* " in *" vite build "*) true ;; *) false ;; esac; then',
    '  mkdir -p ../server/dist-pwa; echo "<!doctype html>" > ../server/dist-pwa/index.html',
    'fi',
    'exit 0',
  ].join('\n'), { mode: 0o755 });
  for (const name of ['curl', 'gh']) {
    writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/${name}-poison"\nexit 97\n`, { mode: 0o755 });
  }
  return bin;
}

interface Result { code: number; stdout: string; stderr: string }

/** A `node` first on PATH that answers one `-p` expression with `answer` and runs the real Node for everything else. */
function plantNodeWrapper(bin: string, expr: string, answer: string): void {
  writeFileSync(join(bin, 'node'), [
    '#!/bin/sh',
    'case "$*" in',
    `  *${expr}*) echo '${answer}' ;;`,
    `  *) exec ${realPath('node')} "$@" ;;`,
    'esac',
  ].join('\n') + '\n', { mode: 0o755 });
}

function runRelease(root: string, home: string, args: string[] = [], pre?: (bin: string) => void, extraEnv: Record<string, string> = {}): Result {
  const bin = plantStubBin(home);
  pre?.(bin);
  const env = { ...process.env, ...GIT_ENV, HOME: home, PATH: `${bin}:${process.env.PATH ?? ''}`, ...extraEnv };
  const r = spawnSync(BASH, [join(root, 'deploy', 'build-release.sh'), ...args], { env, cwd: root, encoding: 'utf8' });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

function tarListing(tarball: string): string[] {
  const r = spawnSync(TAR, ['-tzf', tarball], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tar -tzf failed: ${r.stderr}`);
  return r.stdout.split('\n').map((l) => l.replace(/^\.\/?/, '')).filter((l) => l !== '' && !l.endsWith('/'));
}

function extract(tarball: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  const r = spawnSync(TAR, ['-xzf', tarball, '-C', dest], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`tar -xzf failed: ${r.stderr}`);
}

const sha256 = (p: string): string => createHash('sha256').update(readFileSync(p)).digest('hex');

function walkFiles(dir: string, prefix = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    const rel = prefix === '' ? e : `${prefix}/${e}`;
    if (statSync(p).isDirectory()) out.push(...walkFiles(p, rel));
    else out.push(rel);
  }
  return out;
}

/** One bundle build of a fresh fixture, for the cases that read its output. */
function bundleBuild(prefix: string): { home: string; root: string; out: string; r: Result; name: string } {
  const home = mkTmp(prefix);
  const root = fixtureRepo(home);
  const out = join(home, 'out');
  const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
  return { home, root, out, r, name: `ccrc-v1.2.3-${MACHINE}.tar.gz` };
}

describe('build-release.sh --bundle: refusals, before anything is written', () => {
  it('refuses a Node other than the pin, naming both versions', () => {
    const home = mkTmp('bundle-node-pin-');
    const [maj, min, pat] = NODE_VERSION.split('.').map(Number) as [number, number, number];
    const other = `${maj}.${min}.${pat + 1}`;
    const root = fixtureRepo(home, { pin: other });
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain(other);
    expect(r.stderr).toContain(NODE_VERSION);
    expect(existsSync(out), 'the out dir was created before the refusal').toBe(false);
    expect(existsSync(join(home, 'npm-argv')), 'npm ran before the refusal').toBe(false);
  });

  it('refuses a platform other than the machine\'s, naming both', () => {
    const home = mkTmp('bundle-other-platform-');
    const root = fixtureRepo(home);
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', OTHER, '--out', out]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain(OTHER);
    expect(r.stderr).toContain(MACHINE);
    expect(existsSync(out)).toBe(false);
    expect(existsSync(join(home, 'npm-argv')), 'npm ran before the refusal').toBe(false);
  });

  it('refuses an unknown platform word with exit 2 (a usage refusal)', () => {
    const home = mkTmp('bundle-unknown-platform-');
    const root = fixtureRepo(home);
    const r = runRelease(root, home, ['--bundle', 'linux-x64', '--out', join(home, 'out')]);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('linux-x64');
    expect(existsSync(join(home, 'npm-argv'))).toBe(false);
  });

  it('refuses --bundle with no value (exit 2)', () => {
    const home = mkTmp('bundle-no-value-');
    const root = fixtureRepo(home);
    const r = runRelease(root, home, ['--bundle']);
    expect(r.code).toBe(2);
    expect(r.stderr).toMatch(/--bundle needs/);
  });

  it('refuses when the staged npm ci leaves no node-pty, writing no artifact', () => {
    const home = mkTmp('bundle-no-pty-');
    const root = fixtureRepo(home);
    writeFileSync(join(home, 'no-pty'), '');
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('node-pty');
    expect(existsSync(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`))).toBe(false);
  });
});

describe('build-release.sh --bundle: the artifact', () => {
  it('holds exactly the platform-free set plus the two node_modules trees and bundle.json', () => {
    const b = bundleBuild('bundle-entries-');
    expect(b.r.code, b.r.stderr).toBe(0);
    // A build leaves untracked dists in its checkout, so the platform-free build gets a fresh fixture of its own.
    const home2 = mkTmp('bundle-entries-plain-');
    const root2 = fixtureRepo(home2);
    const plain = join(home2, 'plain-out');
    const p = runRelease(root2, home2, ['--out', plain]);
    expect(p.code, p.stderr).toBe(0);
    const base = tarListing(join(plain, 'ccrc-v1.2.3.tar.gz'));
    const bundled = tarListing(join(b.out, b.name));
    const extra = bundled.filter((e) => !base.includes(e)).sort();
    // node-pty's package.json and the two build/ files it loads at run time, per package; nothing else from the build.
    expect(extra).toEqual([
      'bundle.json',
      ...['agent', 'server'].flatMap((p) => [
        ...PTY_BUILD_KEPT.map((k) => `${p}/node_modules/node-pty/build/${k}`), `${p}/node_modules/node-pty/package.json`,
      ]),
    ].sort());
    // Every platform-free entry is still there, except those whose bytes legitimately differ (MANIFEST, build.json are
    // present in both by name).
    expect(bundled.filter((e) => base.includes(e)).sort()).toEqual([...base].sort());
    expect(bundled.filter((e) => e.startsWith('core/') || e === 'core'), 'no core/ entry').toEqual([]);
  });

  it('bundle.json is the one-line shape: platform, node = the pin, abi.nodeMajor, abi.napi, core null', () => {
    const b = bundleBuild('bundle-json-');
    expect(b.r.code, b.r.stderr).toBe(0);
    const dest = join(b.home, 'x');
    extract(join(b.out, b.name), dest);
    const raw = readFileSync(join(dest, 'bundle.json'), 'utf8');
    expect(raw).toBe(`{"platform":"${MACHINE}","node":"${NODE_VERSION}","abi":{"nodeMajor":${NODE_MAJOR},"napi":${process.versions.napi}},"core":null}\n`);
    expect(JSON.parse(raw)).toEqual({
      platform: MACHINE, node: NODE_VERSION, abi: { nodeMajor: NODE_MAJOR, napi: Number(process.versions.napi) }, core: null,
    });
  });

  it('the MANIFEST lists the node_modules files and bundle.json, and verifies', () => {
    const b = bundleBuild('bundle-manifest-');
    expect(b.r.code, b.r.stderr).toBe(0);
    const dest = join(b.home, 'x');
    extract(join(b.out, b.name), dest);
    const names = readFileSync(join(dest, 'MANIFEST'), 'utf8').split('\n').filter((l) => l !== '')
      .map((l) => /^[0-9a-f]{64} [ *](.+)$/.exec(l)![1]!);
    for (const n of ['bundle.json', 'server/node_modules/node-pty/package.json', 'agent/node_modules/node-pty/package.json']) {
      expect(names, `MANIFEST lacks ${n}`).toContain(n);
    }
    expect([...names].sort()).toEqual(walkFiles(dest).filter((f) => f !== 'MANIFEST').sort());
    const r = spawnSync(realPath('sha256sum'), ['-c', 'MANIFEST'], { cwd: dest, encoding: 'utf8' });
    expect(r.status, r.stdout + r.stderr).toBe(0);
  });

  it('names its outputs ccrc-<version>-<platform>.tar.gz and .sha256 — no SHA256SUMS, no platform-free tarball', () => {
    const b = bundleBuild('bundle-names-');
    expect(b.r.code, b.r.stderr).toBe(0);
    expect(readdirSync(b.out).sort()).toEqual([b.name, `${b.name}.sha256`]);
  });

  it('the .sha256 is exactly "<sha256 of the file>  <name>\\n"', () => {
    const b = bundleBuild('bundle-sha256-');
    expect(b.r.code, b.r.stderr).toBe(0);
    expect(readFileSync(join(b.out, `${b.name}.sha256`), 'utf8')).toBe(`${sha256(join(b.out, b.name))}  ${b.name}\n`);
  });

  it('npm ci --omit=dev ran in the STAGED server and agent, never in the build checkout', () => {
    const b = bundleBuild('bundle-npm-');
    expect(b.r.code, b.r.stderr).toBe(0);
    const omit = readFileSync(join(b.home, 'npm-argv'), 'utf8').split('\n').filter((l) => l.includes('--omit=dev'));
    expect(omit).toHaveLength(2);
    for (const l of omit) expect(l.startsWith(join(b.root, 'server')) || l.startsWith(join(b.root, 'agent'))).toBe(false);
    expect(omit.some((l) => /\/server ci /.test(l))).toBe(true);
    expect(omit.some((l) => /\/agent ci /.test(l))).toBe(true);
  });
});

describe('build-release.sh --bundle: one row per pin and Node-measurement refusal', () => {
  // Each row names the refusal's OWN words, so the guard's deletion is red even where a later check would also refuse.
  const pinRows: Array<{ name: string; make: (home: string) => string; says: RegExp }> = [
    { name: 'no pin file', make: (h) => fixtureRepo(h, { pin: null }), says: /no Node pin at .*node-pin\.conf/ },
    {
      name: 'no CCRC_NODE_VERSION line', make: (h) => fixtureRepo(h, { pinBody: '# only a comment\nCCRC_NODE_SHA256_linux_x64=x\n' }),
      says: /must hold exactly one CCRC_NODE_VERSION line/,
    },
    {
      name: 'two CCRC_NODE_VERSION lines', make: (h) => fixtureRepo(h, { pinBody: `CCRC_NODE_VERSION=${NODE_VERSION}\nCCRC_NODE_VERSION=${NODE_VERSION}\n` }),
      says: /must hold exactly one CCRC_NODE_VERSION line/,
    },
    { name: 'a version that is not X.Y.Z (two parts)', make: (h) => fixtureRepo(h, { pin: '20.1' }), says: /CCRC_NODE_VERSION is not X\.Y\.Z: '20\.1'/ },
    { name: 'a version with a v prefix', make: (h) => fixtureRepo(h, { pin: `v${NODE_VERSION}` }), says: /CCRC_NODE_VERSION is not X\.Y\.Z: 'v/ },
    { name: 'an empty version', make: (h) => fixtureRepo(h, { pin: '' }), says: /CCRC_NODE_VERSION is not X\.Y\.Z: ''/ },
  ];
  for (const row of pinRows) {
    it(`refuses ${row.name}, writing and building nothing`, () => {
      const home = mkTmp('bundle-pin-row-');
      const repo = row.make(home);
      const out = join(home, 'out');
      const r = runRelease(repo, home, ['--bundle', MACHINE, '--out', out]);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(row.says);
      expect(existsSync(out), 'the out dir was created before the refusal').toBe(false);
      expect(existsSync(join(home, 'npm-argv')), 'npm ran before the refusal').toBe(false);
    });
  }

  const measureRows: Array<{ name: string; expr: string; answer: string; says: RegExp }> = [
    { name: 'a non-integer N-API level', expr: 'versions.napi', answer: 'notanumber', says: /N-API level \('notanumber'\) as integers/ },
    { name: 'a non-integer Node major', expr: 'split', answer: 'x', says: /major \('x'\)/ },
  ];
  for (const row of measureRows) {
    it(`refuses ${row.name}, writing no artifact`, () => {
      const home = mkTmp('bundle-measure-row-');
      const root = fixtureRepo(home);
      const out = join(home, 'out');
      const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out], (bin) => plantNodeWrapper(bin, row.expr, row.answer));
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(row.says);
      expect(existsSync(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`))).toBe(false);
      expect(existsSync(join(out, 'ccrc-v1.2.3-' + MACHINE + '.tar.gz.sha256'))).toBe(false);
    });
  }
});

describe('build-release.sh --bundle: nothing of the build box rides the tarball', () => {
  /** Every name a node-gyp build leaves that records the build box: a file or directory anywhere in the listing. */
  const BUILD_BOX = /(^|\/)(config\.gypi|Makefile|binding\.Makefile|[^/]*\.mk|obj\.target|\.deps|gyp-[^/]*-tool)(\/|$)/;

  it('keeps node-pty build/ to Release/pty.node and Release/spawn-helper, in both packages', () => {
    const b = bundleBuild('bundle-prune-');
    expect(b.r.code, b.r.stderr).toBe(0);
    const raw = spawnSync(TAR, ['-tzf', join(b.out, b.name)], { encoding: 'utf8' });
    expect(raw.status, raw.stderr).toBe(0);
    const all = raw.stdout.split('\n').map((l) => l.replace(/^\.\//, '').replace(/\/$/, '')).filter((l) => l !== '' && l !== '.');
    expect(all.filter((e) => BUILD_BOX.test(e)), 'a build-box file or directory is in the bundle').toEqual([]);
    for (const pkg of ['server', 'agent']) {
      const under = all.filter((e) => e.startsWith(`${pkg}/node_modules/node-pty/build`)).sort();
      expect(under).toEqual([
        `${pkg}/node_modules/node-pty/build`, `${pkg}/node_modules/node-pty/build/Release`,
        ...PTY_BUILD_KEPT.map((k) => `${pkg}/node_modules/node-pty/build/${k}`),
      ].sort());
    }
    // The fake npm really planted the noise before the prune, in both packages (it logs what it left).
    const planted = readFileSync(join(b.home, 'pty-planted'), 'utf8').split('\n').filter((l) => l !== '');
    for (const n of [...PTY_BUILD_KEPT, ...PTY_BUILD_NOISE]) expect(planted.filter((l) => l === `./${n}`), `${n} planted once per package`).toHaveLength(2);
  });

  it('keeps pty.node when the stage path holds glob characters (the keep-rules are literal)', () => {
    const home = mkTmp('bundle-glob-');
    const root = fixtureRepo(home);
    const tmp = join(home, 't[x]*?');
    mkdirSync(tmp);
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out], undefined, { TMPDIR: tmp });
    expect(r.code, r.stderr).toBe(0);
    const listing = tarListing(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`));
    for (const pkg of ['server', 'agent']) {
      for (const k of PTY_BUILD_KEPT) expect(listing, `${pkg} lost ${k}`).toContain(`${pkg}/node_modules/node-pty/build/${k}`);
    }
  });
});

describe('build-release.sh --bundle: node-pty spawn-helper must be executable where the platform loads it', () => {
  const fn = /^br_pty_helpers\(\) \{[\s\S]*?\n\}/m.exec(readFileSync(SCRIPT, 'utf8'));
  const helper = (tree: string, pkg: string, dir: string): string => join(tree, pkg, 'node_modules/node-pty', dir, 'spawn-helper');
  const mode = (p: string): number => statSync(p).mode & 0o777;

  /** A tree whose two packages hold node-pty's helpers for both darwin arches (as the real package ships them), with the
   *  given modes for the bundle platform's helper in each package; the other arch's helper is always 0644. */
  function tree(agentMode: number, serverMode: number): string {
    const top = join(mkTmp('bundle-pty-helpers-'), 'tree');
    for (const [pkg, m] of [['agent', agentMode], ['server', serverMode]] as const) {
      for (const [dir, md] of [['prebuilds/darwin-arm64', m], ['prebuilds/darwin-x64', 0o644]] as const) {
        const f = helper(top, pkg, dir);
        mkdirSync(path.dirname(f), { recursive: true });
        writeFileSync(f, 'helper\n');
        chmodSync(f, md);
      }
    }
    return top;
  }
  function run(top: string, platform: string): { code: number; stderr: string } {
    expect(fn, 'build-release.sh has no br_pty_helpers').toBeTruthy();
    const r = spawnSyncGroup(BASH, ['-c', `${fn![0]}\nbr_pty_helpers "$1" "$2"`, 'x', top, platform], { encoding: 'utf8', timeout: 30_000 });
    return { code: r.status ?? -1, stderr: r.stderr ?? '' };
  }

  it('a darwin bundle: sets the agent helper executable, leaves the server\'s and the other arch\'s alone, and passes', () => {
    const top = tree(0o644, 0o755);
    const r = run(top, 'darwin-arm64');
    expect(r.code, r.stderr).toBe(0);
    expect(mode(helper(top, 'agent', 'prebuilds/darwin-arm64')) & 0o111, 'the agent helper is not executable').toBe(0o111);
    expect(mode(helper(top, 'server', 'prebuilds/darwin-arm64'))).toBe(0o755);
    expect(mode(helper(top, 'agent', 'prebuilds/darwin-x64')), 'the other arch\'s helper was touched').toBe(0o644);
  });

  it('a darwin bundle: refuses, naming the file, when the server helper is not executable (its postinstall owns that bit)', () => {
    const top = tree(0o755, 0o644);
    const r = run(top, 'darwin-arm64');
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('server/node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper');
    expect(mode(helper(top, 'server', 'prebuilds/darwin-arm64')), 'the server helper was chmodded').toBe(0o644);
  });

  it('a darwin bundle: refuses a build/Release helper that is not executable', () => {
    const top = tree(0o755, 0o755);
    const f = helper(top, 'agent', 'build/Release');
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, 'helper\n');
    chmodSync(f, 0o644);
    const r = run(top, 'darwin-arm64');
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('agent/node_modules/node-pty/build/Release/spawn-helper');
  });

  it('a Linux bundle: passes and changes no mode, though node-pty carries 0644 darwin helpers', () => {
    const top = tree(0o644, 0o644);
    const r = run(top, 'linux-amd64');
    expect(r.code, r.stderr).toBe(0);
    for (const pkg of ['agent', 'server']) {
      for (const dir of ['prebuilds/darwin-arm64', 'prebuilds/darwin-x64']) expect(mode(helper(top, pkg, dir)), `${pkg} ${dir}`).toBe(0o644);
    }
  });
});

describe('build-release.sh --bundle: the bundle arm reaches br_pty_helpers (I2)', () => {
  /** A darwin-arm64 bundle built for real on this Linux box: a fake `uname` answers Darwin/arm64 and a `shasum` shim
   *  stands in for the BSD digest tool the script picks on Darwin. The fake `npm ci` plants node-pty's darwin-arm64
   *  helper in each package with the given modes (agent, server). */
  function darwinBuild(agentMode: string, serverMode: string): { r: Result; out: string; home: string } {
    const home = mkTmp('bundle-pty-arm-');
    const root = fixtureRepo(home);
    writeFileSync(join(home, 'helper-mode-agent'), agentMode);
    writeFileSync(join(home, 'helper-mode-server'), serverMode);
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', 'darwin-arm64', '--out', out], (bin) => {
      writeFileSync(join(bin, 'uname'), '#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) echo Darwin ;; esac\n', { mode: 0o755 });
      writeFileSync(join(bin, 'shasum'), `#!/bin/sh\nshift 2\nexec ${realPath('sha256sum')} "$@"\n`, { mode: 0o755 });
    });
    return { r, out, home };
  }

  it('the darwin bundle sets the agent helper executable in the tarball, and refuses a server helper that is not', () => {
    const ok = darwinBuild('644', '755');
    expect(ok.r.code, ok.r.stderr).toBe(0);
    const dest = join(ok.home, 'x');
    extract(join(ok.out, 'ccrc-v1.2.3-darwin-arm64.tar.gz'), dest);
    expect(statSync(join(dest, 'agent/node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper')).mode & 0o111, 'agent helper not executable').not.toBe(0);
    const bad = darwinBuild('755', '644');
    expect(bad.r.code).toBe(1);
    expect(bad.r.stderr).toContain('spawn-helper is not executable: server/node_modules/node-pty/prebuilds/darwin-arm64/spawn-helper');
    expect(existsSync(join(bad.out, 'ccrc-v1.2.3-darwin-arm64.tar.gz'))).toBe(false);
  });

  it('the bundle arm calls br_pty_helpers before it writes bundle.json', () => {
    const src = readFileSync(SCRIPT, 'utf8');
    const call = src.indexOf('br_pty_helpers "$TOP" "$BUNDLE"');
    const write = src.indexOf('> "$TOP/bundle.json"');
    expect(call, 'the call is gone').toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(call);
  });
});

describe('build-release.sh: MANIFEST covers the symlinks', () => {
  function linkBuild(prefix: string): { home: string; dest: string } {
    const home = mkTmp(prefix);
    const root = fixtureRepo(home);
    writeFileSync(join(home, 'with-links'), '');
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
    expect(r.code, r.stderr).toBe(0);
    const dest = join(home, 'x');
    extract(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`), dest);
    return { home, dest };
  }
  const manifestLines = (dest: string): string[] => readFileSync(join(dest, 'MANIFEST'), 'utf8').split('\n').filter((l) => l !== '');

  it('gives a link to a regular file an ordinary line, and records every link with its target in MANIFEST.links', () => {
    const { dest } = linkBuild('bundle-links-');
    const lines = manifestLines(dest);
    for (const l of lines) expect(l, 'a MANIFEST line off the "<sha256>  <path>" shape').toMatch(/^[0-9a-f]{64} {2}\S.*$/);
    const targetSha = sha256(join(dest, 'server/node_modules/other/bin/x.js'));
    for (const pkg of ['server', 'agent']) {
      expect(lines).toContain(`${targetSha}  ${pkg}/node_modules/.bin/x`);
      // A link to a directory or to nothing has no digest: it is in MANIFEST.links only.
      expect(lines.filter((l) => l.endsWith(`${pkg}/node_modules/.bin/dirlink`) || l.endsWith(`${pkg}/node_modules/.bin/dangling`))).toEqual([]);
    }
    const links = readFileSync(join(dest, 'MANIFEST.links'), 'utf8');
    expect(links).toBe([
      'agent/node_modules/.bin/dangling -> ../other/bin/missing.js',
      'agent/node_modules/.bin/dirlink -> ../other',
      'agent/node_modules/.bin/x -> ../other/bin/x.js',
      'server/node_modules/.bin/dangling -> ../other/bin/missing.js',
      'server/node_modules/.bin/dirlink -> ../other',
      'server/node_modules/.bin/x -> ../other/bin/x.js',
      '',
    ].join('\n'));
    // MANIFEST hashes the links file, so it cannot change unseen.
    expect(lines).toContain(`${sha256(join(dest, 'MANIFEST.links'))}  MANIFEST.links`);
  });

  it('a box\'s sha256sum -c MANIFEST passes, and fails on a removed link, on one retargeted to other content', () => {
    const { dest } = linkBuild('bundle-links-verify-');
    const sum = realPath('sha256sum');
    const check = (): number | null => spawnSync(sum, ['-c', 'MANIFEST'], { cwd: dest, encoding: 'utf8' }).status;
    expect(check()).toBe(0);
    const link = join(dest, 'server/node_modules/.bin/x');
    rmSync(link);
    expect(check(), 'a missing link passed').not.toBe(0);
    writeFileSync(join(dest, 'server/node_modules/other/bin/y.js'), 'different content\n');
    symlinkSync('../other/bin/y.js', link);
    expect(check(), 'a link to other content passed').not.toBe(0);
  });

  // `node_modules/.bin` sits three directories below the tree root: three `..` land on the root, four leave the tree.
  const escapes: Array<{ name: string; target: string; refused: boolean }> = [
    { name: 'an absolute target', target: '/etc/hostname', refused: true },
    { name: 'a target climbing out of the tree', target: '../../../../etc/hostname', refused: true },
    { name: 'a target climbing exactly to the root (inside)', target: '../../../install.sh', refused: false },
  ];
  for (const e of escapes) {
    it(`${e.refused ? 'refuses' : 'accepts'} a symlink with ${e.name}`, () => {
      const home = mkTmp('bundle-link-escape-');
      const root = fixtureRepo(home);
      writeFileSync(join(home, 'escape-link'), e.target);
      const out = join(home, 'out');
      const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
      if (e.refused) {
        expect(r.code).toBe(1);
        expect(r.stderr).toContain(`agent/node_modules/.bin/esc -> ${e.target}`); // agent sorts first
        expect(r.stderr).toContain('points outside');
        expect(existsSync(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`))).toBe(false);
      } else {
        expect(r.code, r.stderr).toBe(0);
      }
    });
  }

  it('refuses a pair of links that reaches a file beside the tree through a link in the middle of a target', () => {
    // `q -> .` and `p -> q/../outside`: a lexical walk reads p as `outside` at the root; physically `q/..` is the
    // directory above the link's own, so p resolves to a build-box file, which MANIFEST would hash.
    const home = mkTmp('bundle-link-pair-');
    const root = fixtureRepo(home);
    writeFileSync(join(home, 'escape-pair'), '');
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('agent/node_modules/.bin/p -> q/../../../../outside');
    expect(r.stderr).toContain('points outside');
    expect(existsSync(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`))).toBe(false);
  });

  it('refuses a link that climbs out of the root and back in by the root directory\'s own name (I1)', () => {
    // The stage root is a directory named `tree`; `../../../../tree/x` from node_modules/.bin leaves it and re-enters it by
    // name. Physically that is inside, but the target TEXT names `tree/` beside the root, which a box that unpacks the
    // tarball under another directory name resolves to a different place or to nothing.
    const home = mkTmp('bundle-link-reenter-');
    const root = fixtureRepo(home);
    writeFileSync(join(home, 'reenter-link'), '../../../../tree/x');
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('agent/node_modules/.bin/re -> ../../../../tree/x');
    expect(r.stderr).toContain('points outside');
    expect(existsSync(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`))).toBe(false);
  });

  it('refuses a link whose NAME holds a newline, by name (N4)', () => {
    const home = mkTmp('bundle-link-newline-');
    const root = fixtureRepo(home);
    writeFileSync(join(home, 'newline-link'), '');
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--bundle', MACHINE, '--out', out]);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('newline in a path name');
    expect(existsSync(join(out, `ccrc-v1.2.3-${MACHINE}.tar.gz`))).toBe(false);
  });

  describe('br_link_inside refuses a lexical climb out of the root', () => {
    it('refuses a climb out and back in by the root\'s name, at any depth, and accepts a lexically inside one', () => {
      const base = mkTmp('bundle-link-fn2-');
      const top = join(base, 'tree');
      mkdirSync(join(top, 'a', 'b'), { recursive: true });
      symlinkSync('../../tree/x', join(top, 'a', 'l1'));        // out of the root from depth 1, back in by name
      symlinkSync('../../../tree/x', join(top, 'a', 'b', 'l2')); // out from depth 2
      symlinkSync('../x', join(top, 'a', 'l3'));                 // stays inside
      const fn2 = /^br_link_inside\(\) \{[\s\S]*?\n\}/m.exec(readFileSync(SCRIPT, 'utf8'));
      expect(fn2, 'build-release.sh has no br_link_inside').toBeTruthy();
      const ask = (link: string): boolean => spawnSyncGroup(BASH,
        ['-c', `${fn2![0]}\ncd "$1" && br_link_inside "$2" "$(readlink "$2")"`, 'x', top, link], { encoding: 'utf8', timeout: 30_000 }).status === 0;
      expect(ask('a/l1')).toBe(false);
      expect(ask('a/b/l2')).toBe(false);
      expect(ask('a/l3')).toBe(true);
    });
  });

  describe('br_link_inside judges a target the way the kernel resolves it', () => {
    const fn = /^br_link_inside\(\) \{[\s\S]*?\n\}/m.exec(readFileSync(SCRIPT, 'utf8'));
    /** A tree `top/` with a regular file `outside` beside it, the links `links` (path below top -> target), and the
     *  directories `dirs`; asks the function about `link`, from inside `top/`. True when it answers "inside". */
    function inside(links: Record<string, string>, link: string, dirs: string[] = ['d']): boolean {
      expect(fn, 'build-release.sh has no br_link_inside').toBeTruthy();
      const base = mkTmp('bundle-link-fn-');
      const top = join(base, 'top');
      mkdirSync(top);
      writeFileSync(join(base, 'outside'), 'build box file\n');
      for (const d of dirs) mkdirSync(join(top, d), { recursive: true });
      for (const [p, target] of Object.entries(links)) symlinkSync(target, join(top, p));
      const r = spawnSyncGroup(BASH, ['-c', `${fn![0]}\ncd "$1" && br_link_inside "$2" "$(readlink "$2")"`, 'x', top, link],
        { encoding: 'utf8', timeout: 30_000 });
      return r.status === 0;
    }

    it('refuses the two-link pair: q -> . and p -> q/../outside (a file beside the tree)', () => {
      expect(inside({ q: '.', p: 'q/../outside' }, 'p')).toBe(false);
    });
    it('accepts a link through a middle link that stays inside', () => {
      expect(inside({ q: 'd', p: 'q/../x' }, 'p')).toBe(true);
    });
    it('follows a link to a link that leaves the tree, and refuses a loop of links', () => {
      expect(inside({ l1: 'l2', l2: '../outside' }, 'l1')).toBe(false);
      expect(inside({ a: 'b', b: 'a' }, 'a')).toBe(false);
    });
    it('refuses an absolute target and a climb past the root', () => {
      expect(inside({ p: '/etc/hostname' }, 'p')).toBe(false);
      expect(inside({ p: '../outside' }, 'p')).toBe(false);
    });
    it('accepts a link to a directory, to the root itself and to a dangling name in an existing directory', () => {
      expect(inside({ p: 'd' }, 'p')).toBe(true);
      expect(inside({ 'd/p': '..' }, 'd/p')).toBe(true);
      expect(inside({ 'd/p': '../d/missing.js' }, 'd/p')).toBe(true);
    });
    it('refuses a dangling link whose directory does not exist (it cannot be shown to stay inside)', () => {
      expect(inside({ p: 'nodir/missing.js' }, 'p')).toBe(false);
    });
  });

  it('a tree with no links has no MANIFEST.links, and the MANIFEST is exactly one sha256 line per file, C-sorted', () => {
    const home = mkTmp('bundle-nolinks-');
    const root = fixtureRepo(home);
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--out', out]);
    expect(r.code, r.stderr).toBe(0);
    const dest = join(home, 'x');
    extract(join(out, 'ccrc-v1.2.3.tar.gz'), dest);
    expect(existsSync(join(dest, 'MANIFEST.links'))).toBe(false);
    const names = walkFiles(dest).filter((f) => f !== 'MANIFEST').sort();
    expect(readFileSync(join(dest, 'MANIFEST'), 'utf8')).toBe(names.map((n) => `${sha256(join(dest, n))}  ${n}\n`).join(''));
  });
});

// The PWA's typecheck runs once per release, in the platform-free build (bundles-fix-1). pwa's `npm run build` is
// `tsc --noEmit && vite build`, and its typecheck alone ran the macOS bundle leg out of heap; the release workflow's
// build job runs the full `npm run build` on the same commit and gates every bundle leg, so a bundle builds vite alone.
describe('build-release.sh: the PWA typecheck runs in the platform-free build, never in a bundle', () => {
  const npmLines = (home: string, root: string, pkg: string): string[] => readFileSync(join(home, 'npm-argv'), 'utf8')
    .split('\n').filter((l) => l.startsWith(`${join(root, pkg)} `)).map((l) => l.slice(join(root, pkg).length + 1));

  it('a bundle builds the PWA with vite alone: no npm run build in pwa, server and agent still build in full', () => {
    const b = bundleBuild('bundle-pwa-vite-');
    expect(b.r.code, b.r.stderr).toBe(0);
    const pwa = npmLines(b.home, b.root, 'pwa');
    expect(pwa, 'the bundle path ran pwa\'s npm run build, whose tsc --noEmit is the typecheck').not.toContain('run build');
    expect(pwa.some((l) => /\btsc\b/.test(l)), 'the bundle path ran a typecheck in pwa').toBe(false);
    expect(pwa).toContain('exec --no -- vite build');
    expect(npmLines(b.home, b.root, 'server')).toContain('run build');
    expect(npmLines(b.home, b.root, 'agent')).toContain('run build');
  });

  it('the platform-free tarball still runs pwa\'s full npm run build, typecheck included, and no vite-only build', () => {
    const home = mkTmp('plain-pwa-build-');
    const root = fixtureRepo(home);
    const r = runRelease(root, home, ['--out', join(home, 'out')]);
    expect(r.code, r.stderr).toBe(0);
    const pwa = npmLines(home, root, 'pwa');
    expect(pwa).toContain('run build');
    expect(pwa.some((l) => /\bvite\b/.test(l)), 'the tarball path built the PWA without its typecheck').toBe(false);
  });
});

describe('build-release.sh without --bundle: unchanged', () => {
  it('writes one SHA256SUMS line and no bundle.json', () => {
    const home = mkTmp('bundle-plain-');
    const root = fixtureRepo(home);
    const out = join(home, 'out');
    const r = runRelease(root, home, ['--out', out]);
    expect(r.code, r.stderr).toBe(0);
    expect(readFileSync(join(out, 'SHA256SUMS'), 'utf8')).toMatch(/^[0-9a-f]{64} {2}ccrc-v1\.2\.3\.tar\.gz\n$/);
    expect(tarListing(join(out, 'ccrc-v1.2.3.tar.gz'))).not.toContain('bundle.json');
    expect(readFileSync(join(home, 'npm-argv'), 'utf8')).not.toContain('--omit=dev');
  });
});
