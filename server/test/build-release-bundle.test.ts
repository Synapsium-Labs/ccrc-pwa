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
  mkdirSync, writeFileSync, existsSync, chmodSync, copyFileSync, readFileSync, readdirSync, statSync,
} from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';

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

function fixtureRepo(home: string, opts: { tag?: string; pin?: string; files?: Record<string, string> } = {}): string {
  const root = join(home, 'repo');
  const files = { ...FIXTURE_FILES, 'deploy/node-pin.conf': pinConf(opts.pin ?? NODE_VERSION), ...(opts.files ?? {}) };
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

/** `npm` records its call and fabricates what a build leaves. `npm ci --omit=dev` in a package plants the node-pty marker,
 *  unless `$HOME/no-pty` exists (the refusal case). */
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
    'exit 0',
  ].join('\n'), { mode: 0o755 });
  for (const name of ['curl', 'gh']) {
    writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$*" >> "$HOME/${name}-poison"\nexit 97\n`, { mode: 0o755 });
  }
  return bin;
}

interface Result { code: number; stdout: string; stderr: string }

function runRelease(root: string, home: string, args: string[] = []): Result {
  const bin = plantStubBin(home);
  const env = { ...process.env, ...GIT_ENV, HOME: home, PATH: `${bin}:${process.env.PATH ?? ''}` };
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
    expect(extra).toEqual(['agent/node_modules/node-pty/package.json', 'bundle.json', 'server/node_modules/node-pty/package.json']);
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
