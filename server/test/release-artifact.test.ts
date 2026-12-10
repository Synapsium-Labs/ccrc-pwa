// deploy/release-artifact.sh — the hand-over between the release workflow's
// two jobs (D-6649, D-6650, D-6657). `record` runs in the build job, which
// holds no write credential: it checks the built tarball against its
// SHA256SUMS and against the build.json inside it, and hands the digest on as
// a step output. `verify` runs in the publish job, which holds the write
// token: it checks the downloaded artifact against that digest and against
// its own SHA256SUMS without opening the tarball, and only then copies it
// where the attest step and the publish read it. The bundles' hand-over
// (effortless install, wave 4) adds `record --platform`, `verify --bundles`,
// `compose` and `check`: nine files cross, one directory per platform (the
// publish job downloads the three artifacts by exact name), the recorded
// digests riding their own artifact, so `verify --bundles` proves the transfer
// and the record's checks, not the build; `check` is the one final look at the
// composed SHA256SUMS before anything is pushed. Fixture: a two-commit repo
// with the script copied in, and tarballs made with the system tar from a
// directory holding a build.json in the builder's shape and a MANIFEST.
// Never touches the network.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';

removeTmpFixturesEachTest();

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const SCRIPT = join(REPO, 'deploy', 'release-artifact.sh');
const RELEASE_MAIN = join(REPO, 'deploy', 'release-main.sh');
const TAG = 'v0.0.9';
const NAME = `ccrc-${TAG}.tar.gz`;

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

/** `<home>/repo` with the script copied in and two commits; `parent` is the
 *  first, `head` the second. */
function repo(home: string): { root: string; head: string; parent: string } {
  const root = join(home, 'repo');
  mkdirSync(join(root, 'deploy'), { recursive: true });
  copyFileSync(SCRIPT, join(root, 'deploy', 'release-artifact.sh'));
  chmodSync(join(root, 'deploy', 'release-artifact.sh'), 0o755);
  // The pin `record --platform` reads, and the install.sh `compose` copies: the real pin, so the fixture bundles agree with it.
  copyFileSync(join(REPO, 'deploy', 'node-pin.conf'), join(root, 'deploy', 'node-pin.conf'));
  writeFileSync(join(root, 'install.sh'), '#!/bin/sh\necho fixture install\n');
  writeFileSync(join(root, 'README'), 'fixture\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'first');
  const parent = git(root, 'rev-parse', 'HEAD');
  writeFileSync(join(root, 'README'), 'fixture, second\n');
  git(root, 'commit', '-q', '-am', 'second');
  return { root, head: git(root, 'rev-parse', 'HEAD'), parent };
}

/** build.json in build-release.sh's one-line shape. */
function buildJson(sha: string, version: string): string {
  return `{"sha":"${sha}","ref":"main","builtAt":"2026-10-23T00:00:00Z","dirty":false,"version":"${version}","ccdCaps":["start","pool-set"]}\n`;
}

let made = 0;
/** A gzip tarball at `file` of a directory holding `build.json` (when given)
 *  and a MANIFEST, so its members are `./build.json` and `./MANIFEST`. */
function tarball(home: string, file: string, json: string | null): void {
  const src = join(home, `tree-${made++}`);
  mkdirSync(src, { recursive: true });
  if (json !== null) writeFileSync(join(src, 'build.json'), json);
  writeFileSync(join(src, 'MANIFEST'), 'fixture manifest\n');
  mkdirSync(path.dirname(file), { recursive: true });
  const r = spawnSync('tar', ['-czf', file, '-C', src, '.'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`fixture tar failed: ${r.stderr}`);
}

function sha256(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

const sumsLine = (digest: string, name: string): string => `${digest}  ${name}\n`;

/** `<home>/<sub>` holding `ccrc-<tag>.tar.gz` (built with `json`) and a
 *  SHA256SUMS written by `sums` (default: the one exact line). */
function artifact(home: string, sub: string, opts: {
  tag?: string; json: string | null; sums?: (digest: string, name: string) => string;
}): { dir: string; digest: string } {
  const tag = opts.tag ?? TAG;
  const name = `ccrc-${tag}.tar.gz`;
  const dir = join(home, sub);
  tarball(home, join(dir, name), opts.json);
  const digest = sha256(join(dir, name));
  writeFileSync(join(dir, 'SHA256SUMS'), (opts.sums ?? sumsLine)(digest, name));
  return { dir, digest };
}

function run(root: string, args: string[], env: Record<string, string> = {}) {
  return spawnSync('bash', [join(root, 'deploy', 'release-artifact.sh'), ...args],
    { env: { ...process.env, ...GIT_ENV, GITHUB_OUTPUT: '', GITHUB_STEP_SUMMARY: '', ...env }, cwd: root, encoding: 'utf8' });
}

function record(root: string, dir: string, out: string, tag = TAG) {
  return run(root, ['record', '--tag', tag, '--dir', dir], { GITHUB_OUTPUT: out });
}

function verify(root: string, inDir: string, out: string, digest: string, tag = TAG) {
  return run(root, ['verify', '--tag', tag, '--digest', digest, '--in', inDir, '--out', out]);
}

/** An empty file for `GITHUB_OUTPUT`. */
function outputFile(home: string): string {
  const f = join(home, 'github-output');
  writeFileSync(f, '');
  return f;
}

/** W26-V11: a refused `verify` wrote nothing — `<out>` does not exist, or is
 *  empty, or (when the row planted something there first) holds exactly what
 *  the row planted. */
function expectNothingWritten(out: string, planted: string[] = []): void {
  if (planted.length === 0) {
    expect(!existsSync(out) || readdirSync(out).length === 0, `${out} must not exist or be empty`).toBe(true);
  } else {
    expect(readdirSync(out).sort()).toEqual([...planted].sort());
  }
}

function expectRefused(r: ReturnType<typeof run>, reason: string): void {
  expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
  expect(r.stderr).toContain(`release-artifact.sh: ${reason}`);
}

const SUMS_CASES: [string, (digest: string, name: string) => string][] = [
  ['a line for another digest', (_d, n) => sumsLine('0'.repeat(64), n)],
  ['two lines', (d, n) => sumsLine(d, n) + sumsLine(d, n)],
  ['no trailing newline', (d, n) => `${d}  ${n}`],
];

const sumsReason = (digest: string): string => `SHA256SUMS is not exactly one line for ${NAME} at ${digest}`;
const holdsReason = (names: string[]): string =>
  `the build's artifact holds ${[...names].sort().join(' ')} — expected exactly ${NAME} and SHA256SUMS`;

describe('release-artifact.sh: record, in the build job', () => {
  it('W26-A1: a good pair is recorded — one line printed, and the digest handed on as a step output', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'release-out', { json: buildJson(head, TAG) });
    const out = outputFile(home);
    const r = record(root, dir, out);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`release-artifact.sh: recorded ${NAME}, sha256 ${digest} (build.json: version ${TAG}, sha ${head})\n`);
    expect(readFileSync(out, 'utf8')).toBe(`digest=${digest}\n`);
  });

  it('W26-A2: a tarball named after another release tag is refused, and no digest is handed on', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = artifact(home, 'release-out', { tag: 'v0.1.0', json: buildJson(head, 'v0.1.0') });
    const out = outputFile(home);
    const r = record(root, dir, out);
    expectRefused(r, `no ${NAME} in ${dir} (it holds ccrc-v0.1.0.tar.gz) — the builder named the tarball after another release tag at HEAD`);
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it.each(SUMS_CASES)('W26-A3: a SHA256SUMS with %s is refused', (_label, sums) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'release-out', { json: buildJson(head, TAG), sums });
    const out = outputFile(home);
    expectRefused(record(root, dir, out), sumsReason(digest));
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it('W26-A5: a GITHUB_OUTPUT that cannot be written never fails the run', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = artifact(home, 'release-out', { json: buildJson(head, TAG) });
    const ro = join(home, 'read-only');
    mkdirSync(ro);
    chmodSync(ro, 0o555);
    try {
      const r = record(root, dir, join(ro, 'github-output'));
      expect(r.status, r.stderr).toBe(0);
      expect(r.stderr).toBe('');
      expect(existsSync(join(ro, 'github-output'))).toBe(false);
    } finally {
      chmodSync(ro, 0o755);
    }
  });

  it('W26-A7: a build.json naming another version is refused, and no digest is handed on', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = artifact(home, 'release-out', { json: buildJson(head, 'v0.0.8') });
    const out = outputFile(home);
    expectRefused(record(root, dir, out), `build.json says version v0.0.8, not ${TAG}`);
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it('W26-A8: a build.json built from another commit is refused', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head, parent } = repo(home);
    const { dir } = artifact(home, 'release-out', { json: buildJson(parent, TAG) });
    const out = outputFile(home);
    expectRefused(record(root, dir, out), `build.json was built from ${parent}, not HEAD ${head}`);
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it.each([
    ['a tarball with no ./build.json', (_head: string): string | null => null],
    ['a build.json with its keys reordered', (head: string): string | null =>
      `{"version":"${TAG}","sha":"${head}","ref":"main","builtAt":"2026-10-23T00:00:00Z","dirty":false}\n`],
    // The Overlord W1 pool set (Task 7): the builder always names its ccd caps, so a stamp without them, with none, or
    // with a token off the grammar is not the builder's shape.
    ['a build.json with no ccdCaps', (head: string): string | null =>
      `{"sha":"${head}","ref":"main","builtAt":"2026-10-23T00:00:00Z","dirty":false,"version":"${TAG}"}\n`],
    ['a build.json with an empty ccdCaps', (head: string): string | null =>
      `{"sha":"${head}","ref":"main","builtAt":"2026-10-23T00:00:00Z","dirty":false,"version":"${TAG}","ccdCaps":[]}\n`],
    ['a build.json whose ccdCaps holds a capital', (head: string): string | null =>
      `{"sha":"${head}","ref":"main","builtAt":"2026-10-23T00:00:00Z","dirty":false,"version":"${TAG}","ccdCaps":["Pool-set"]}\n`],
  ])('W26-A9: %s is refused', (_label, json) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = artifact(home, 'release-out', { json: json(head) });
    const out = outputFile(home);
    expectRefused(record(root, dir, out), `could not read build.json from ${NAME}, or it is not the builder's one-line shape`);
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it('W26-A9: a truncated tarball whose build.json is intact is refused on tar\'s exit status, not on the shape', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    // build.json first, then a MANIFEST of incompressible bytes, so cutting
    // the stream in half lands inside the MANIFEST: tar prints build.json
    // whole and then fails on the truncated gzip stream. The MANIFEST is
    // 256 KiB, not 64: bsdtar (libarchive, macOS) refuses to open a gzip
    // stream shorter than its first read ahead and prints nothing, while
    // GNU tar streams what it has. At 256 KiB the half that is kept is past
    // that first read under both tars, so the premise below holds on both.
    const src = join(home, 'tree-truncated');
    mkdirSync(src);
    writeFileSync(join(src, 'build.json'), buildJson(head, TAG));
    writeFileSync(join(src, 'MANIFEST'), randomBytes(256 * 1024));
    const dir = join(home, 'release-out');
    mkdirSync(dir);
    const full = join(home, 'full.tar.gz');
    const t = spawnSync('tar', ['-czf', full, '-C', src, './build.json', './MANIFEST'], { encoding: 'utf8' });
    if (t.status !== 0) throw new Error(`fixture tar failed: ${t.stderr}`);
    const bytes = readFileSync(full);
    writeFileSync(join(dir, NAME), bytes.subarray(0, Math.floor(bytes.length / 2)));
    writeFileSync(join(dir, 'SHA256SUMS'), sumsLine(sha256(join(dir, NAME)), NAME));
    // The fixture's own premise: the JSON comes out intact and tar exits non-zero.
    const probe = spawnSync('tar', ['-xzOf', join(dir, NAME), './build.json'], { encoding: 'utf8' });
    expect(probe.status, 'tar must exit non-zero on the truncated stream').not.toBe(0);
    expect(probe.stdout).toBe(buildJson(head, TAG));
    const out = outputFile(home);
    expectRefused(record(root, dir, out), `could not read build.json from ${NAME}, or it is not the builder's one-line shape`);
    expect(readFileSync(out, 'utf8')).toBe('');
  });
});

describe('release-artifact.sh: verify, in the publish job', () => {
  it('W26-V1: a good artifact is copied out, byte-identical, with a SHA256SUMS written from the recorded digest', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const out = join(home, 'release-out');
    const r = verify(root, dir, out, digest);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toBe(`release-artifact.sh: verified ${NAME} (sha256 ${digest}): the digest the build job recorded and its SHA256SUMS agree; the tarball was not opened\n`);
    expect(readdirSync(out).sort()).toEqual(['SHA256SUMS', NAME]);
    expect(readFileSync(join(out, NAME)).equals(readFileSync(join(dir, NAME)))).toBe(true);
    expect(readFileSync(join(out, 'SHA256SUMS'), 'utf8')).toBe(`${digest}  ${NAME}\n`);
  });

  it('W26-V2: a tarball that does not hash to the recorded digest is refused, naming both digests', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const other = createHash('sha256').update('another file\n').digest('hex');
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, other), `${NAME} hashes to ${digest}, not the ${other} the build job recorded`);
    expectNothingWritten(out);
  });

  it.each(SUMS_CASES)('W26-V3: a SHA256SUMS with %s is refused', (_label, sums) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG), sums });
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, digest), sumsReason(digest));
    expectNothingWritten(out);
  });

  it.each([
    ['a third file x', 'x', (p: string) => writeFileSync(p, 'x\n')],
    ['a dot file .x', '.x', (p: string) => writeFileSync(p, 'x\n')],
    ['a directory d', 'd', (p: string) => mkdirSync(p)],
  ])('W26-V4: an artifact holding %s is refused, listing every name', (_label, extra, plant) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    plant(join(dir, extra));
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, digest), holdsReason(['SHA256SUMS', NAME, extra]));
    expectNothingWritten(out);
  });

  it.each([NAME, 'SHA256SUMS'])('W26-V5: %s as a symlink to a good copy elsewhere is refused', (name) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const elsewhere = join(home, 'elsewhere');
    mkdirSync(elsewhere);
    copyFileSync(join(dir, name), join(elsewhere, name));
    unlinkSync(join(dir, name));
    symlinkSync(join(elsewhere, name), join(dir, name));
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, digest), `${name} in the build's artifact is not a regular file`);
    expectNothingWritten(out);
  });

  it.each([
    [NAME, ['SHA256SUMS']],
    ['SHA256SUMS', [NAME]],
  ])('W26-V6: an artifact missing %s is refused', (missing, left) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    unlinkSync(join(dir, missing));
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, digest), holdsReason(left));
    expectNothingWritten(out);
  });

  // Review 871's F8: the regular-file check names what it refuses. With it
  // gone the call is still refused, later and for another reason (the hash
  // of a directory fails; a directory is not the SHA256SUMS line), so this
  // row holds the reason.
  it.each([NAME, 'SHA256SUMS'])('W26-V13: %s as a directory is refused as not a regular file', (name) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    unlinkSync(join(dir, name));
    mkdirSync(join(dir, name));
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, digest), `${name} in the build's artifact is not a regular file`);
    expectNothingWritten(out);
  });

  // R44 (review 900 on wave 31; D-8386): the file-set check joins the names with spaces, so ONE file whose name holds a
  // space or a newline between the two expected names reads as the pair and passes it. The regular-file check is what
  // refuses it: the tarball that joined name stands for is not there. Nothing is accepted and nothing is written.
  it.each([
    ['a space', ' '],
    ['a newline', '\n'],
  ])('W26-V14: one file named SHA256SUMS, %s and the tarball\'s name passes the file set and is refused as not a regular file', (_label, sep) => {
    const home = mkTmp('ccrc-relart-');
    const { root } = repo(home);
    const dir = join(home, 'downloaded');
    mkdirSync(dir);
    writeFileSync(join(dir, `SHA256SUMS${sep}${NAME}`), 'x\n');
    expect(readdirSync(dir), 'the fixture is one file').toHaveLength(1);
    const digest = createHash('sha256').update('x\n').digest('hex');
    const out = join(home, 'release-out');
    expectRefused(verify(root, dir, out, digest), `${NAME} in the build's artifact is not a regular file`);
    expectNothingWritten(out);
  });

  it('W26-V12: the write side never opens the tarball — 64 KiB of bytes that are not gzip at all verify and are copied byte-identical', () => {
    const home = mkTmp('ccrc-relart-');
    const { root } = repo(home);
    const dir = join(home, 'downloaded');
    mkdirSync(dir);
    writeFileSync(join(dir, NAME), randomBytes(64 * 1024));
    const digest = sha256(join(dir, NAME));
    writeFileSync(join(dir, 'SHA256SUMS'), sumsLine(digest, NAME));
    const out = join(home, 'release-out');
    const r = verify(root, dir, out, digest);
    expect(r.status, r.stderr).toBe(0);
    expect(readFileSync(join(out, NAME)).equals(readFileSync(join(dir, NAME)))).toBe(true);
    expect(readFileSync(join(out, 'SHA256SUMS'), 'utf8')).toBe(sumsLine(digest, NAME));
  });

  it('W26-V10: an out directory that already holds a tarball is refused, and is left as it was', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const out = join(home, 'release-out');
    mkdirSync(out);
    writeFileSync(join(out, 'ccrc-v0.0.1.tar.gz'), 'stale\n');
    expectRefused(verify(root, dir, out, digest), `${out} already holds a tarball — the attest step would sign an artifact no release publishes`);
    expectNothingWritten(out, ['ccrc-v0.0.1.tar.gz']);
    expect(readFileSync(join(out, 'ccrc-v0.0.1.tar.gz'), 'utf8')).toBe('stale\n');
  });

  it('W26-V10: --out equal to --in is refused, and the artifact is left as it was', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const before = readFileSync(join(dir, 'SHA256SUMS'));
    const r = verify(root, dir, dir, digest);
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
    expect(r.stderr).toMatch(/^release-artifact\.sh: /m);
    expectNothingWritten(dir, ['SHA256SUMS', NAME]);
    expect(readFileSync(join(dir, 'SHA256SUMS')).equals(before)).toBe(true);
    expect(sha256(join(dir, NAME))).toBe(digest);
  });
});

// ── the bundles' hand-over (effortless install, wave 4) ─────────────────────
const PLATFORMS = ['darwin-arm64', 'linux-amd64', 'linux-arm64'] as const;
const PIN_VERSION = /^CCRC_NODE_VERSION=(.*)$/m.exec(readFileSync(join(REPO, 'deploy', 'node-pin.conf'), 'utf8'))?.[1] ?? '';
const PIN_MAJOR = Number(PIN_VERSION.split('.')[0]);
const bundleName = (p: string, tag = TAG): string => `ccrc-${tag}-${p}.tar.gz`;

function bundleJson(p: string, over: { node?: string; major?: number | string; napi?: number | string; core?: string } = {}): string {
  return `{"platform":"${p}","node":"${over.node ?? PIN_VERSION}","abi":{"nodeMajor":${over.major ?? PIN_MAJOR},"napi":${over.napi ?? 10}},"core":${over.core ?? 'null'}}\n`;
}

/** `<home>/<sub>` holding one platform's bundle, its `.sha256` and (unless `recorded` is false) its `.recorded`. */
function bundle(home: string, sub: string, p: string, opts: {
  tag?: string; build: string; json: string | null; sha?: (digest: string, name: string) => string | null; recorded?: boolean;
}): { dir: string; digest: string; name: string } {
  const tag = opts.tag ?? TAG;
  const name = bundleName(p, tag);
  const dir = join(home, sub);
  const src = join(home, `tree-${made++}`);
  mkdirSync(src, { recursive: true });
  writeFileSync(join(src, 'build.json'), opts.build);
  if (opts.json !== null) writeFileSync(join(src, 'bundle.json'), opts.json);
  writeFileSync(join(src, 'MANIFEST'), `fixture manifest ${p}\n`);
  mkdirSync(dir, { recursive: true });
  const r = spawnSync('tar', ['-czf', join(dir, name), '-C', src, '.'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`fixture tar failed: ${r.stderr}`);
  const digest = sha256(join(dir, name));
  const sha = (opts.sha ?? sumsLine)(digest, name);
  if (sha !== null) writeFileSync(join(dir, `${name}.sha256`), sha);
  if (opts.recorded !== false) writeFileSync(join(dir, `${name}.recorded`), sumsLine(digest, name));
  return { dir, digest, name };
}

const recordBundle = (root: string, dir: string, p: string, tag = TAG, env: Record<string, string> = {}) =>
  run(root, ['record', '--tag', tag, '--dir', dir, '--platform', p], env);

describe('release-artifact.sh: record --platform, in a bundle job', () => {
  it('B1: a well-formed bundle is recorded: one line printed, <name>.recorded written, no step output', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const out = outputFile(home);
    const { dir, digest, name } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: bundleJson('linux-amd64'), recorded: false });
    const r = recordBundle(root, dir, 'linux-amd64', TAG, { GITHUB_OUTPUT: out });
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.split('\n').filter(Boolean)).toHaveLength(1);
    expect(r.stdout).toContain(digest);
    expect(readFileSync(join(dir, `${name}.recorded`), 'utf8')).toBe(sumsLine(digest, name));
    expect(readFileSync(out, 'utf8')).toBe('');
  });

  it.each([
    ['a .sha256 for another digest', (_d: string, n: string): string | null => sumsLine('0'.repeat(64), n)],
    ['a .sha256 with no newline', (d: string, n: string): string | null => `${d}  ${n}`],
    ['no .sha256', (_d: string, _n: string): string | null => null],
  ])('B2: %s is refused and nothing is recorded', (_label, sha) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, name } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: bundleJson('linux-amd64'), sha, recorded: false });
    const r = recordBundle(root, dir, 'linux-amd64');
    expectRefused(r, `${name}.sha256 is not exactly one line for ${name}`);
    expect(existsSync(join(dir, `${name}.recorded`))).toBe(false);
  });

  it('B3: another tag\'s bundle is refused', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = bundle(home, 'release-out', 'linux-amd64', { tag: 'v0.1.0', build: buildJson(head, 'v0.1.0'), json: bundleJson('linux-amd64') });
    expectRefused(recordBundle(root, dir, 'linux-amd64'), `no ${bundleName('linux-amd64')} in ${dir} (it holds ccrc-v0.1.0-linux-amd64.tar.gz)`);
  });

  it('B4: two bundles in the directory are refused', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: bundleJson('linux-amd64') });
    bundle(home, 'release-out', 'linux-arm64', { build: buildJson(head, TAG), json: bundleJson('linux-arm64') });
    expectRefused(recordBundle(root, dir, 'linux-amd64'), `no ${bundleName('linux-amd64')} in ${dir} (it holds ${bundleName('linux-amd64')} ${bundleName('linux-arm64')})`);
  });

  it.each([
    ['another platform', (): string => bundleJson('linux-arm64'), 'bundle.json says platform linux-arm64, not linux-amd64'],
    ['another node version', (): string => bundleJson('linux-amd64', { node: '22.0.1' }), `bundle.json says Node 22.0.1, not the pin's ${PIN_VERSION}`],
    ['another node major', (): string => bundleJson('linux-amd64', { major: PIN_MAJOR + 1 }), `bundle.json says nodeMajor ${PIN_MAJOR + 1}, not the pin's ${PIN_MAJOR}`],
    ['core not null', (): string => bundleJson('linux-amd64', { core: '"x"' }), 'not the builder\'s one-line shape'],
    ['no core key', (): string => `{"platform":"linux-amd64","node":"${PIN_VERSION}","abi":{"nodeMajor":${PIN_MAJOR},"napi":10}}\n`, 'not the builder\'s one-line shape'],
    ['a non-integer napi', (): string => bundleJson('linux-amd64', { napi: '"ten"' }), 'not the builder\'s one-line shape'],
    ['a zero napi', (): string => bundleJson('linux-amd64', { napi: 0 }), 'not the builder\'s one-line shape'],
    ['a second line', (): string => bundleJson('linux-amd64') + 'extra\n','not the builder\'s one-line shape'],
  ])('B5: a bundle.json with %s is refused', (_label, json, reason) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, name } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: json(), recorded: false });
    expectRefused(recordBundle(root, dir, 'linux-amd64'), reason.startsWith('not the') ? `could not read bundle.json from ${bundleName('linux-amd64')}, or it is ${reason}` : reason);
    expect(existsSync(join(dir, `${name}.recorded`))).toBe(false);
  });

  it('B5: a bundle with no bundle.json is refused', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: null });
    expectRefused(recordBundle(root, dir, 'linux-amd64'), `could not read bundle.json from ${bundleName('linux-amd64')}`);
  });

  it('B6: a build.json from another commit is refused, as for the plain tarball', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head, parent } = repo(home);
    const { dir } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(parent, TAG), json: bundleJson('linux-amd64') });
    expectRefused(recordBundle(root, dir, 'linux-amd64'), `build.json was built from ${parent}, not HEAD ${head}`);
  });

  it('B7: an unknown platform word exits 2 (usage)', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: bundleJson('linux-amd64') });
    const r = recordBundle(root, dir, 'linux-x64');
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
  });

  // F8: `pin_version`'s failure path. The bundle itself is well-formed in every row, so the refusal is the pin's alone;
  // without it the run would go on with an empty pin and fail later, on another message.
  it.each([
    ['no pin file at all', null, (root: string) => `could not read ${root}/deploy/node-pin.conf`],
    ['an empty pin file', '', () => 'deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line'],
    ['no CCRC_NODE_VERSION line', 'CCRC_NODE_SHA256_linux_x64=' + '0'.repeat(64) + '\n', () => 'deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line'],
    ['two CCRC_NODE_VERSION lines', `CCRC_NODE_VERSION=${PIN_VERSION}\nCCRC_NODE_VERSION=${PIN_VERSION}\n`, () => 'deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line'],
    ['a version that is not X.Y.Z (two parts)', 'CCRC_NODE_VERSION=22.16\n', () => 'deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line'],
    ['a version with a v prefix', `CCRC_NODE_VERSION=v${PIN_VERSION}\n`, () => 'deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line'],
    ['a version with a suffix', `CCRC_NODE_VERSION=${PIN_VERSION}-rc1\n`, () => 'deploy/node-pin.conf has no single CCRC_NODE_VERSION=X.Y.Z line'],
  ])('B8: %s is refused by the pin, and nothing is recorded', (_label, pin, reason) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, name } = bundle(home, 'release-out', 'linux-amd64', { build: buildJson(head, TAG), json: bundleJson('linux-amd64'), recorded: false });
    const file = join(root, 'deploy', 'node-pin.conf');
    if (pin === null) unlinkSync(file); else writeFileSync(file, pin);
    expectRefused(recordBundle(root, dir, 'linux-amd64'), reason(root));
    expect(existsSync(join(dir, `${name}.recorded`))).toBe(false);
  });
});

/** The three platforms' nine files as the publish job downloads them by exact artifact name: one directory each,
 *  `<home>/downloaded/<platform>/`. `dir` is `<home>/downloaded`; `at(p)` is a platform's own directory. */
function nineFiles(home: string, head: string): { dir: string; at: (p: string) => string; digests: Record<string, string> } {
  const digests: Record<string, string> = {};
  const dir = join(home, 'downloaded');
  for (const p of PLATFORMS) {
    digests[p] = bundle(home, join('downloaded', p), p, { build: buildJson(head, TAG), json: bundleJson(p) }).digest;
  }
  return { dir, at: (p: string) => join(dir, p), digests };
}
const verifyBundles = (root: string, inDir: string, out: string, extra: string[] = []) =>
  run(root, ['verify', '--bundles', '--tag', TAG, '--in', inDir, '--out', out, ...extra]);

describe('release-artifact.sh: verify --bundles, in the publish job', () => {
  it('V1: the three directories of three files pass and exactly the three bundles are copied into --out, byte-identical', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, at, digests } = nineFiles(home, head);
    const out = join(home, 'release-out');
    const r = verifyBundles(root, dir, out);
    expect(r.status, r.stderr).toBe(0);
    expect(readdirSync(out).sort()).toEqual(PLATFORMS.map((p) => bundleName(p)));
    for (const p of PLATFORMS) {
      expect(readFileSync(join(out, bundleName(p))).equals(readFileSync(join(at(p), bundleName(p))))).toBe(true);
      expect(sha256(join(out, bundleName(p)))).toBe(digests[p]);
    }
  });

  it('V1: --out may already hold the platform-free tarball and its SHA256SUMS (what verify wrote first)', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = nineFiles(home, head);
    const out = join(home, 'release-out');
    mkdirSync(out);
    writeFileSync(join(out, NAME), 'x');
    writeFileSync(join(out, 'SHA256SUMS'), 'x');
    const r = verifyBundles(root, dir, out);
    expect(r.status, r.stderr).toBe(0);
    expect(readdirSync(out)).toHaveLength(5);
  });

  const refuse = (label: string, mutate: (dir: string, home: string, at: (p: string) => string) => void, reason: RegExp | string, plantOut = false) =>
    it(`V2: ${label} is refused, and --out is left untouched`, () => {
      const home = mkTmp('ccrc-relart-');
      const { root, head } = repo(home);
      const { dir, at } = nineFiles(home, head);
      mutate(dir, home, at);
      const out = join(home, 'release-out');
      if (plantOut) { mkdirSync(out); writeFileSync(join(out, bundleName('linux-amd64')), 'stale\n'); }
      const r = verifyBundles(root, dir, out);
      expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(1);
      if (typeof reason === 'string') expect(r.stderr).toContain(reason); else expect(r.stderr).toMatch(reason);
      if (plantOut) expect(readdirSync(out)).toEqual([bundleName('linux-amd64')]); else expectNothingWritten(out);
    });

  const DIRS = `the three directories ${PLATFORMS.join(' ')}`;
  const own = (p: string): string => [bundleName(p), `${bundleName(p)}.recorded`, `${bundleName(p)}.sha256`].join(' ');
  // The platform directory layer: --in holds exactly the three directories.
  refuse('an extra directory in --in', (dir) => mkdirSync(join(dir, 'stray')), `holds ${PLATFORMS.join(' ')} stray — expected exactly ${DIRS}`);
  refuse('an extra file in --in', (dir) => writeFileSync(join(dir, 'stray'), 'x\n'), `holds ${PLATFORMS.join(' ')} stray — expected exactly ${DIRS}`);
  refuse('a platform directory missing', (dir) => rmSync(join(dir, 'linux-arm64'), { recursive: true }), `holds darwin-arm64 linux-amd64 — expected exactly ${DIRS}`);
  refuse('the flat layout (the nine files directly in --in)', (dir, _h, at) => {
    for (const p of PLATFORMS) {
      for (const f of readdirSync(at(p))) renameSync(join(at(p), f), join(dir, f));
      rmdirSync(at(p));
    }
  }, /holds .*ccrc-v0\.0\.9-.* — expected exactly the three directories/);
  refuse('a platform directory that is a symlink', (dir, home, at) => {
    mkdirSync(join(home, 'elsewhere'));
    renameSync(at('linux-amd64'), join(home, 'elsewhere', 'linux-amd64'));
    symlinkSync(join(home, 'elsewhere', 'linux-amd64'), at('linux-amd64'));
  }, "linux-amd64 in the bundles' artifact is not a directory");
  refuse('a platform that is a file, not a directory', (_d, _h, at) => {
    rmSync(at('linux-amd64'), { recursive: true });
    writeFileSync(at('linux-amd64'), 'x\n');
  }, "linux-amd64 in the bundles' artifact is not a directory");
  // Inside a platform directory: exactly its own three files.
  for (const ext of ['', '.sha256', '.recorded']) {
    refuse(`a missing ${bundleName('linux-arm64')}${ext}`, (_d, _h, at) => unlinkSync(join(at('linux-arm64'), bundleName('linux-arm64') + ext)), /linux-arm64\/ in the bundles' artifact holds .* — expected exactly/);
  }
  refuse('an extra file in a platform directory', (_d, _h, at) => writeFileSync(join(at('linux-amd64'), 'extra'), 'x\n'),
    `linux-amd64/ in the bundles' artifact holds ${own('linux-amd64')} extra — expected exactly ${own('linux-amd64')}`);
  refuse('a file of another platform inside a platform directory', (_d, _h, at) => {
    copyFileSync(join(at('linux-arm64'), bundleName('linux-arm64')), join(at('linux-amd64'), bundleName('linux-arm64')));
  }, `linux-amd64/ in the bundles' artifact holds ${bundleName('linux-amd64')} ${bundleName('linux-amd64')}.recorded ${bundleName('linux-amd64')}.sha256 ${bundleName('linux-arm64')} — expected exactly ${own('linux-amd64')}`);
  refuse('a platform directory holding another platform\'s three files', (_d, _h, at) => {
    for (const f of readdirSync(at('linux-arm64'))) copyFileSync(join(at('linux-arm64'), f), join(at('linux-amd64'), f));
    for (const f of readdirSync(at('linux-amd64'))) if (f.includes('linux-amd64')) unlinkSync(join(at('linux-amd64'), f));
  }, /linux-amd64\/ in the bundles' artifact holds ccrc-v0\.0\.9-linux-arm64\.tar\.gz .* — expected exactly/);
  refuse('a subdirectory inside a platform directory', (_d, _h, at) => mkdirSync(join(at('darwin-arm64'), 'nested')), /darwin-arm64\/ in the bundles' artifact holds .*nested.* — expected exactly/);
  refuse('a bundle that is a symlink', (_d, home, at) => {
    const n = bundleName('linux-amd64');
    mkdirSync(join(home, 'elsewhere'));
    copyFileSync(join(at('linux-amd64'), n), join(home, 'elsewhere', n));
    unlinkSync(join(at('linux-amd64'), n));
    symlinkSync(join(home, 'elsewhere', n), join(at('linux-amd64'), n));
  }, `linux-amd64/${bundleName('linux-amd64')} in the bundles' artifact is not a regular file`);
  refuse('a .recorded that is a symlink', (_d, home, at) => {
    const n = `${bundleName('linux-amd64')}.recorded`;
    mkdirSync(join(home, 'elsewhere'));
    copyFileSync(join(at('linux-amd64'), n), join(home, 'elsewhere', n));
    unlinkSync(join(at('linux-amd64'), n));
    symlinkSync(join(home, 'elsewhere', n), join(at('linux-amd64'), n));
  }, `linux-amd64/${bundleName('linux-amd64')}.recorded in the bundles' artifact is not a regular file`);
  refuse('a bundle whose digest differs from its recorded line', (_d, _h, at) => {
    writeFileSync(join(at('linux-arm64'), bundleName('linux-arm64')), 'tampered after the record\n');
  }, `${bundleName('linux-arm64')} hashes to `);
  refuse('a .sha256 that differs from the .recorded', (_d, _h, at) => {
    writeFileSync(join(at('darwin-arm64'), `${bundleName('darwin-arm64')}.sha256`), `${'0'.repeat(64)}  ${bundleName('darwin-arm64')}\n`);
  }, `${bundleName('darwin-arm64')}.sha256 differs from ${bundleName('darwin-arm64')}.recorded`);
  refuse('a .recorded that is not one exact line', (_d, _h, at) => {
    writeFileSync(join(at('linux-amd64'), `${bundleName('linux-amd64')}.recorded`), 'garbage\n');
  }, `${bundleName('linux-amd64')}.recorded is not exactly one line`);
  refuse('an --out already holding a bundle name', () => {}, `already holds ${bundleName('linux-amd64')}`, true);

  it('V2: --digest given with --bundles exits 2 (usage)', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = nineFiles(home, head);
    const out = join(home, 'release-out');
    const r = verifyBundles(root, dir, out, ['--digest', '0'.repeat(64)]);
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expectNothingWritten(out);
  });
});

/** `<home>/release-out` as the publish job holds it before compose: the platform-free tarball with its one-line
 *  SHA256SUMS, and the three bundles. */
function composeDir(home: string, head: string): { dir: string; line1: string } {
  const { dir } = artifact(home, 'release-out', { json: buildJson(head, TAG) });
  for (const p of PLATFORMS) bundle(home, 'release-out', p, { build: buildJson(head, TAG), json: bundleJson(p) });
  for (const p of PLATFORMS) {
    unlinkSync(join(dir, `${bundleName(p)}.sha256`));
    unlinkSync(join(dir, `${bundleName(p)}.recorded`));
  }
  return { dir, line1: readFileSync(join(dir, 'SHA256SUMS'), 'utf8') };
}
const compose = (root: string, dir: string) => run(root, ['compose', '--tag', TAG, '--dir', dir]);

describe('release-artifact.sh: compose, in the publish job', () => {
  it('C1: SHA256SUMS becomes five lines in order, line 1 byte-identical, and install.sh is copied from the checkout', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, line1 } = composeDir(home, head);
    const r = compose(root, dir);
    expect(r.status, r.stderr).toBe(0);
    const want = line1
      + PLATFORMS.map((p) => sumsLine(sha256(join(dir, bundleName(p))), bundleName(p))).join('')
      + sumsLine(sha256(join(root, 'install.sh')), 'install.sh');
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')).toBe(want);
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8').split('\n')).toHaveLength(6);
    expect(readFileSync(join(dir, 'install.sh')).equals(readFileSync(join(root, 'install.sh')))).toBe(true);
    expect(readdirSync(dir).sort()).toEqual(['SHA256SUMS', NAME, ...PLATFORMS.map((p) => bundleName(p)), 'install.sh'].sort());
  });

  it('C2: a missing bundle is refused, naming it', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, line1 } = composeDir(home, head);
    unlinkSync(join(dir, bundleName('linux-arm64')));
    expectRefused(compose(root, dir), `no ${bundleName('linux-arm64')} in ${dir}`);
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')).toBe(line1);
    expect(existsSync(join(dir, 'install.sh'))).toBe(false);
  });

  it('C3: compose run twice is refused as a duplicate, and SHA256SUMS stays as the first run wrote it', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = composeDir(home, head);
    expect(compose(root, dir).status).toBe(0);
    const after = readFileSync(join(dir, 'SHA256SUMS'));
    expectRefused(compose(root, dir), 'SHA256SUMS already holds more than one line');
    expect(readFileSync(join(dir, 'SHA256SUMS')).equals(after)).toBe(true);
  });

  it('C3: an extra ccrc-<tag>-<other>.tar.gz is refused as unexpected', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, line1 } = composeDir(home, head);
    writeFileSync(join(dir, `ccrc-${TAG}-linux-riscv64.tar.gz`), 'x');
    expectRefused(compose(root, dir), `unexpected ccrc-${TAG}-linux-riscv64.tar.gz in ${dir}`);
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')).toBe(line1);
  });

  it('C4: an existing install.sh that differs is refused; an identical one is accepted', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, line1 } = composeDir(home, head);
    writeFileSync(join(dir, 'install.sh'), 'another script\n');
    expectRefused(compose(root, dir), `install.sh in ${dir} differs from the checkout's`);
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')).toBe(line1);
    copyFileSync(join(root, 'install.sh'), join(dir, 'install.sh'));
    expect(compose(root, dir).status).toBe(0);
  });

  it('C5: a SHA256SUMS that is not the one line for the tarball is refused, and left as it was', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir } = composeDir(home, head);
    writeFileSync(join(dir, 'SHA256SUMS'), sumsLine('0'.repeat(64), NAME));
    expectRefused(compose(root, dir), `SHA256SUMS is not exactly one line for ${NAME}`);
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')).toBe(sumsLine('0'.repeat(64), NAME));
  });
});

// F10: `check` is the one final check every publish path runs before its first push or upload.
describe('release-artifact.sh: check, the final look before a publish', () => {
  const check = (root: string, dir: string, tag = TAG) => run(root, ['check', '--tag', tag, '--dir', dir]);
  const FIVE = [NAME, ...PLATFORMS.map((p) => bundleName(p)), 'install.sh'];
  /** What a composed SHA256SUMS is for the files now in `dir`: five lines, each file's own digest. */
  const sumsFor = (dir: string): string => FIVE.map((n) => sumsLine(sha256(join(dir, n)), n)).join('');
  /** The publish job's `dir` after compose, and the checkout beside it. */
  function composed(home: string): { root: string; dir: string } {
    const { root, head } = repo(home);
    const { dir } = composeDir(home, head);
    const c = compose(root, dir);
    expect(c.status, c.stderr).toBe(0);
    return { root, dir };
  }
  const snapshot = (dir: string): string => readdirSync(dir).sort().map((n) => `${n}:${sha256(join(dir, n))}`).join('\n');
  const FIVE_LINES = 'is not the five composed lines';

  it('K1: a composed directory passes, and nothing in it is written', () => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    const before = snapshot(dir);
    const r = check(root, dir);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout).toContain(`checked ${TAG}`);
    expect(snapshot(dir)).toBe(before);
    expect(readFileSync(join(dir, 'SHA256SUMS'), 'utf8')).toBe(sumsFor(dir));
  });

  it.each([
    ['the platform-free tarball (line 1)', NAME],
    ['a bundle', bundleName('linux-arm64')],
    ['install.sh', 'install.sh'],
  ])('K2: %s changed after compose is refused — a release must not name a file its line does not describe', (_label, victim) => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    writeFileSync(join(dir, victim), `${readFileSync(join(dir, victim), 'latin1')}changed after compose\n`, 'latin1');
    expectRefused(check(root, dir), `${victim} does not match its SHA256SUMS line`);
  });

  it.each([
    ['the platform-free tarball', NAME],
    ['a bundle', bundleName('darwin-arm64')],
    ['install.sh', 'install.sh'],
  ])('K3: %s missing, as a directory, or as a symlink to a good copy is refused', (_label, victim) => {
    const home = mkTmp('ccrc-relart-');
    const { root, dir } = composed(home);
    const good = join(home, 'elsewhere');
    copyFileSync(join(dir, victim), good);
    unlinkSync(join(dir, victim));
    expectRefused(check(root, dir), `${victim} is missing from ${dir}`);
    mkdirSync(join(dir, victim));
    expectRefused(check(root, dir), `${victim} is missing from ${dir}`);
    rmdirSync(join(dir, victim));
    symlinkSync(good, join(dir, victim));
    expectRefused(check(root, dir), `${victim} is missing from ${dir}`);
  });

  it.each([
    ['a sixth line (compose ran twice)', (d: string) => `${sumsFor(d)}${sumsLine(sha256(join(d, 'install.sh')), 'install.sh')}`],
    ['only line 1 (compose never ran)', (d: string) => sumsFor(d).split('\n')[0]! + '\n'],
    ['no trailing newline', (d: string) => sumsFor(d).slice(0, -1)],
    ['a blank line after line 1', (d: string) => { const l = sumsFor(d).split('\n'); return [l[0], '', ...l.slice(1)].join('\n'); }],
    ['CRLF line ends', (d: string) => sumsFor(d).replace(/\n/g, '\r\n')],
    ['an uppercase digest', (d: string) => { const t = sumsFor(d); return t.slice(0, 64).toUpperCase() + t.slice(64); }],
    ['one space between digest and name', (d: string) => {
      const l = sumsFor(d).split('\n');
      const [digest, name] = l[0]!.split('  ');
      return [`${digest} ${name}`, ...l.slice(1)].join('\n');
    }],
    ['the bundles in the wrong order', (d: string) => { const l = sumsFor(d).split('\n'); return `${[l[0], l[2], l[1], l[3], l[4]].join('\n')}\n`; }],
    ['install.sh before the bundles', (d: string) => { const l = sumsFor(d).split('\n'); return `${[l[0], l[4], l[1], l[2], l[3]].join('\n')}\n`; }],
    ['a line for another name', (d: string) => sumsFor(d).replace('install.sh', 'install.txt')],
    ['an empty file', () => ''],
  ])('K4: a SHA256SUMS with %s is not the five composed lines', (_label, spoil) => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    writeFileSync(join(dir, 'SHA256SUMS'), spoil(dir));
    expectRefused(check(root, dir), `SHA256SUMS ${FIVE_LINES} in ${dir}`);
  });

  it.each([
    ['after the last newline', (t: string) => Buffer.concat([Buffer.from(t), Buffer.from([0])])],
    ['at the start of line 3 (the lines read as valid once it is dropped)', (t: string) => {
      const at = t.split('\n').slice(0, 2).join('\n').length + 1;
      return Buffer.concat([Buffer.from(t.slice(0, at)), Buffer.from([0]), Buffer.from(t.slice(at))]);
    }],
  ])('K4: a SHA256SUMS with a NUL byte %s is not the five composed lines', (_label, spoil) => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    writeFileSync(join(dir, 'SHA256SUMS'), spoil(sumsFor(dir)));
    expectRefused(check(root, dir), `SHA256SUMS ${FIVE_LINES} in ${dir}`);
  });

  it('K4: a digest that is well-formed but not the file\'s is a mismatch, named by its file', () => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    writeFileSync(join(dir, 'SHA256SUMS'), sumsFor(dir).replace(/^[0-9a-f]{64}/, '0'.repeat(64)));
    expectRefused(check(root, dir), `${NAME} does not match its SHA256SUMS line`);
  });

  it('K5: SHA256SUMS missing, or a symlink to a good copy, is refused', () => {
    const home = mkTmp('ccrc-relart-');
    const { root, dir } = composed(home);
    copyFileSync(join(dir, 'SHA256SUMS'), join(home, 'good-sums'));
    unlinkSync(join(dir, 'SHA256SUMS'));
    expectRefused(check(root, dir), `no SHA256SUMS in ${dir}`);
    symlinkSync(join(home, 'good-sums'), join(dir, 'SHA256SUMS'));
    expectRefused(check(root, dir), `no SHA256SUMS in ${dir}`);
  });

  it('K6: it never opens a tarball — five files that are not gzip at all pass when their lines say so', () => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    for (const n of FIVE.slice(0, 4)) writeFileSync(join(dir, n), randomBytes(64 * 1024));
    writeFileSync(join(dir, 'SHA256SUMS'), sumsFor(dir));
    const r = check(root, dir);
    expect(r.status, r.stderr).toBe(0);
  });

  it('K7: files beside the five (the attestations the publish copies in) are not its business', () => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    writeFileSync(join(dir, `${NAME}.sigstore.json`), '{}\n');
    expect(check(root, dir).status).toBe(0);
  });

  it.each([['vnext'], ['v1.2']])('K8: --tag %s is refused as not a release tag', (tag) => {
    const { root, dir } = composed(mkTmp('ccrc-relart-'));
    expectRefused(check(root, dir, tag), `${tag} is not a release tag`);
  });

  it.each([
    ['without --dir', ['check', '--tag', TAG]],
    ['without --tag', ['check', '--dir', 'x']],
    ['with --platform', ['check', '--tag', TAG, '--dir', 'x', '--platform', 'linux-amd64']],
    ['with --digest', ['check', '--tag', TAG, '--dir', 'x', '--digest', '0'.repeat(64)]],
    ['with --out', ['check', '--tag', TAG, '--dir', 'x', '--out', 'y']],
  ])('K9: check %s exits 2 (usage)', (_label, args) => {
    const { root } = repo(mkTmp('ccrc-relart-'));
    const r = run(root, args);
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
  });
});

describe('release-artifact.sh: refusals of the arguments', () => {
  const recordArgs = (dir: string): string[] => ['record', '--tag', TAG, '--dir', dir];
  const verifyArgs = (dir: string, out: string, digest: string): string[] =>
    ['verify', '--tag', TAG, '--digest', digest, '--in', dir, '--out', out];

  /** Replaces the value after `flag` in `args`. */
  const withValue = (args: string[], flag: string, value: string): string[] => {
    const i = args.indexOf(flag);
    return [...args.slice(0, i + 1), value, ...args.slice(i + 2)];
  };
  /** Drops `flag` and its value from `args`. */
  const without = (args: string[], flag: string): string[] => {
    const i = args.indexOf(flag);
    return [...args.slice(0, i), ...args.slice(i + 2)];
  };

  it.each([
    ['record', 'vnext'], ['record', 'v1.2'], ['verify', 'vnext'], ['verify', 'v1.2'],
  ])('W26-A4: %s --tag %s is refused as not a release tag', (verb, tag) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const out = join(home, 'release-out');
    const args = verb === 'record' ? recordArgs(dir) : verifyArgs(dir, out, digest);
    const r = run(root, withValue(args, '--tag', tag), verb === 'record' ? { GITHUB_OUTPUT: outputFile(home) } : {});
    expectRefused(r, `${tag} is not a release tag`);
    if (verb === 'record') expect(readFileSync(join(home, 'github-output'), 'utf8')).toBe('');
    else expectNothingWritten(out);
  });

  it.each([
    ['63 hex', (d: string) => d.slice(0, 63)],
    ['uppercase hex', (d: string) => d.toUpperCase()],
    ['empty', (_d: string) => ''],
  ])('W26-A4: verify --digest of %s is refused as not a sha256 digest', (_label, mangle) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const out = join(home, 'release-out');
    const bad = mangle(digest);
    expectRefused(run(root, withValue(verifyArgs(dir, out, digest), '--digest', bad)), `${bad} is not a sha256 digest`);
    expectNothingWritten(out);
  });

  it.each([
    ['record', '--tag'], ['record', '--dir'],
    ['verify', '--tag'], ['verify', '--digest'], ['verify', '--in'], ['verify', '--out'],
  ])('W26-A4: %s without %s exits 2', (verb, flag) => {
    const home = mkTmp('ccrc-relart-');
    const { root, head } = repo(home);
    const { dir, digest } = artifact(home, 'downloaded', { json: buildJson(head, TAG) });
    const out = join(home, 'release-out');
    const args = verb === 'record' ? recordArgs(dir) : verifyArgs(dir, out, digest);
    const r = run(root, without(args, flag), { GITHUB_OUTPUT: outputFile(home) });
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
    expect(readFileSync(join(home, 'github-output'), 'utf8')).toBe('');
    expectNothingWritten(out);
  });

  it.each([
    ['an unknown flag', ['record', '--tag', TAG, '--dir', 'x', '--bogus', 'y']],
    ['a flag of the other verb', ['record', '--tag', TAG, '--dir', 'x', '--digest', 'y']],
    ['a flag with no value', ['record', '--dir', 'x', '--tag']],
    ['no verb', ['--tag', TAG, '--dir', 'x']],
    ['an unknown verb', ['publish', '--tag', TAG]],
  ])('W26-A4: %s exits 2', (_label, args) => {
    const home = mkTmp('ccrc-relart-');
    const { root } = repo(home);
    const r = run(root, args);
    expect(r.status, `stdout: ${r.stdout}\nstderr: ${r.stderr}`).toBe(2);
  });
});

describe('release-artifact.sh: source pins', () => {
  const src = (): string => readFileSync(SCRIPT, 'utf8');
  const fn = (name: string): string => new RegExp(`^${name}\\(\\) \\{\\n[\\s\\S]*?\\n\\}$`, 'm').exec(src())?.[0] ?? '';
  /** A command word: not part of a longer word, a path or a file name, so
   *  `ccrc-*.tar.gz` and `tarball` are not a `tar`. */
  const word = (w: string, flags = ''): RegExp => new RegExp(`(?<![\\w./-])${w}(?![\\w.-])`, flags);
  const code = (s: string): string => s.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

  it('W26-A6: runs under set -euo pipefail', () => { expect(src()).toMatch(/^set -euo pipefail$/m); });

  it('W26-A6: the SHAPE= line is release-main.sh\'s, byte for byte', () => {
    const shape = (s: string): string[] => s.split('\n').filter((l) => l.startsWith('SHAPE='));
    const mine = shape(src());
    expect(mine).toHaveLength(1);
    expect(mine).toEqual(shape(readFileSync(RELEASE_MAIN, 'utf8')));
  });

  it('W26-A6: no node, npm, gh, push, curl or token', () => {
    // The bundle.json key "node" is data, not a command; comments may say Node.
    const s = code(src()).replace(/"node"|node-pin\.conf/g, '');
    expect(s).not.toMatch(/\bnode\b/);
    expect(s).not.toMatch(/\bnpm\b/);
    expect(s).not.toMatch(/\bgh\s/);
    expect(s).not.toContain('git push');
    expect(s).not.toMatch(/\bcurl\b/);
    expect(s).not.toContain('GH_TOKEN');
  });

  it('W26-A6: exactly one tar call, inside read_member\'s body, and it carries -xzOf', () => {
    const calls = code(src()).split('\n').filter((l) => word('tar').test(l));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('-xzOf');
    const body = fn('read_member');
    expect(body.length, 'read_member\'s body was not found').toBeGreaterThan(20);
    expect(code(body)).toContain(calls[0]);
  });

  /** A use of `name`: ANY whole-word occurrence, wherever it stands. It does not try to tell a command position from
   *  the rest (after `if`, `elif`, `while`, `until`, a `case` arm's `)`, an assignment prefix such as `ok=1 name`, a
   *  quote, `eval` and so on): every such spelling is a use. It errs toward red: a word in a quoted message reads as a
   *  call too (comment lines are the only text it sets aside, through `code()`), so a message in a write-side function
   *  that says `record` or `tar` as a bare word fails here and gets reworded.
   *  What it still cannot see: a function defined in a sourced file (the file sources nothing today), a name built at
   *  run time or hidden in `eval` text (`"read_$x"`, `n=read_; $n"member"`), and an unpacker spelled in a way the list
   *  below does not hold (a language library or program it does not name). */
  const calls = (name: string): RegExp => word(name);
  /** Every function the file defines, name -> comment-free body: a multi-line one runs to the `}` in column 0, a
   *  one-line one is its own line. A definition in any spelling (`name() {`, `function name {`, `function name() {`)
   *  parses; and the number parsed must equal the number of definition-looking lines (any indentation), so a
   *  definition the parser cannot read (an indented one, an odd spelling) fails here and cannot hide a reader. */
  const functionsOf = (text: string): Map<string, string> => {
    const defs = new Map<string, string>();
    const lines = text.split('\n');
    let parsed = 0;
    for (let i = 0; i < lines.length; i++) {
      const m = /^(?:function\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:\(\))?|([A-Za-z_][A-Za-z0-9_]*)\s*\(\))\s*\{(.*)$/.exec(lines[i]!);
      if (m === null) continue;
      parsed++;
      const name = (m[1] ?? m[2])!;
      const rest = m[3]!;
      if (/\}\s*$/.test(rest) && rest.trim() !== '') { defs.set(name, code(rest)); continue; }
      const body: string[] = [rest];
      for (i++; i < lines.length && lines[i] !== '}'; i++) body.push(lines[i]!);
      defs.set(name, code(body.join('\n')));
    }
    const looking = lines.filter((l) => /^\s*(?:function\s+[A-Za-z_]\w*|[A-Za-z_]\w*\s*\(\))/.test(l)).length;
    expect(parsed, 'a function definition the parser did not read').toBe(looking);
    expect(defs.size, 'a function defined twice').toBe(parsed);
    return defs;
  };
  const functions = (): Map<string, string> => functionsOf(src());
  /** What no write-side function may run: an unpacker of any name (the reader set stays exact, on `tar` and its callers).
   *  Commands match as whole words. A Python `tarfile` and a Perl `Archive::Tar` match as bare substrings, because
   *  they stand after `import `, `-M` or a dot (`tarfile.open`), where a whole-word match would miss them. */
  const UNPACKERS: ReadonlyArray<readonly [string, RegExp]> = [
    ...['tar', 'gtar', 'bsdtar', 'gzip', 'gunzip', 'zcat', 'unzip', 'pax'].map((w) => [w, word(w)] as const),
    ['tarfile', /tarfile/],
    ['Archive::Tar', /Archive::Tar/],
  ];
  /** The functions `from` reaches, itself included, through calls by name. */
  const reachable = (defs: Map<string, string>, from: string): Set<string> => {
    const seen = new Set<string>([from]);
    const todo = [from];
    while (todo.length > 0) {
      const body = defs.get(todo.pop()!) ?? '';
      for (const name of defs.keys()) if (!seen.has(name) && calls(name).test(body)) { seen.add(name); todo.push(name); }
    }
    return seen;
  };
  /** The record side's helpers: everything that opens a tarball (a tar, or a call to one that does), computed from the
   *  file, plus the pin reader, which the write side has no business with either (F2, F8). */
  const readers = (defs: Map<string, string>): Set<string> => {
    const out = new Set<string>(['read_member', 'check_build_json', 'pin_version']);
    for (let grew = true; grew;) {
      grew = false;
      for (const [name, body] of defs) {
        // The two record verbs read by design, and a write-side verb that came to read is the finding, not a helper.
        if (out.has(name) || name === 'record' || name === 'record_bundle' || WRITE_SIDE.includes(name)) continue;
        if (calls('tar').test(body) || [...out].some((r) => calls(r).test(body))) { out.add(name); grew = true; }
      }
    }
    return out;
  };
  const WRITE_SIDE = ['verify', 'verify_bundles', 'compose', 'check_release'];

  it('W26-A6: the parser sees the functions it is pinned on, and the record side reads where the write side does not', () => {
    const defs = functions();
    for (const f of [...WRITE_SIDE, 'record', 'record_bundle', 'read_member', 'check_build_json', 'pin_version', 'digest_of', 'need_digest', 'names_in']) {
      expect((defs.get(f) ?? '').length, `${f}'s body was not found`).toBeGreaterThan(20);
    }
    expect(defs.size).toBeGreaterThanOrEqual(15);
    expect(reachable(defs, 'record_bundle')).toContain('read_member');
    expect(reachable(defs, 'record_bundle')).toContain('pin_version');
    expect(reachable(defs, 'record')).toContain('check_build_json');
    expect([...readers(defs)].sort()).toEqual(['check_build_json', 'pin_version', 'read_member']);
  });

  /** The pin's check, over any source text: what each write-side verb reaches that opens a tarball or uses a helper
   *  that does. The real file and the mutants below go through this one function. Empty means clean. */
  const violationsOf = (text: string): string[] => {
    const defs = functionsOf(text);
    const bad = readers(defs);
    const found: string[] = [];
    for (const verb of WRITE_SIDE) {
      for (const f of reachable(defs, verb)) {
        const body = defs.get(f) ?? '';
        if (bad.has(f)) found.push(`${verb} reaches ${f}, a record-side helper`);
        for (const [u, re] of UNPACKERS) if (re.test(body)) found.push(`${verb} reaches ${f}, which runs ${u}`);
        for (const r of bad) if (calls(r).test(body)) found.push(`${verb} reaches ${f}, which calls ${r}`);
      }
    }
    return found;
  };
  /** The source with `lines` put right after the line that opens function `name`, so they sit in that function's body. */
  const withLinesIn = (name: string, lines: string[]): string => {
    const all = src().split('\n');
    const at = all.indexOf(`${name}() {`);
    expect(at, `${name}'s opening line was not found`).toBeGreaterThanOrEqual(0);
    return [...all.slice(0, at + 1), ...lines, ...all.slice(at + 1)].join('\n');
  };

  it('W26-A6: only the record side reads inside a tarball: no function a write-side verb reaches opens one or calls a helper that does', () => {
    expect(violationsOf(src())).toEqual([]);
  });

  // Each row puts one line in a write-side body (or in a helper one reaches) and the pin must go red on it. The first
  // two are the review's measured misses: an `if` before the call. The rest are the other spellings a command can take.
  it.each([
    ['verify', 'an if before tar', ['  if tar -xzOf "$x" build.json >/dev/null; then :; fi'], 'verify reaches verify, which runs tar'],
    ['verify', 'an if before check_build_json', ['  if check_build_json "$in/$name" "$name" "$tag" >/dev/null; then :; fi'], 'verify reaches verify, which calls check_build_json'],
    ['verify', 'an elif before read_member', ['  if false; then :; elif read_member "$in/$name" build.json; then :; fi'], 'which calls read_member'],
    ['verify', 'a while before read_member', ['  while read_member "$in/$name" build.json; do :; done'], 'which calls read_member'],
    ['verify', 'an until before read_member', ['  until read_member "$in/$name" build.json; do :; done'], 'which calls read_member'],
    ['verify', 'an assignment prefix', ['  ok=1 read_member "$in/$name" build.json'], 'which calls read_member'],
    ['verify', 'a case arm', ['  case "$x" in', '    x) read_member "$in/$name" build.json;;', '  esac'], 'which calls read_member'],
    ['verify', 'a quoted eval', ['  eval "read_member $in/$name build.json"'], 'which calls read_member'],
    ['verify', 'pax', ['  pax -rz < "$in/$name"'], 'which runs pax'],
    ['verify', 'a Python tarfile', ["  python3 -c 'import tarfile'"], 'which runs tarfile'],
    ['verify', 'a Perl Archive::Tar', ['  perl -MArchive::Tar -e 1'], 'which runs Archive::Tar'],
    ['digest_of', 'a helper verify reaches', ['  if tar -xzOf "$1" build.json >/dev/null; then :; fi'], 'verify reaches digest_of, which runs tar'],
  ])('W26-A6 mutant: a line in %s (%s) is refused', (fnName, _label, lines, reason) => {
    // Only what the mutation adds counts, so a row means the same whatever the real file's own verdict is.
    const before = new Set(violationsOf(src()));
    const added = violationsOf(withLinesIn(fnName, lines)).filter((v) => !before.has(v));
    expect(added.length, 'the pin did not go red on the mutant').toBeGreaterThan(0);
    expect(added.join('\n')).toContain(reason);
  });

  it('W26-A6 mutant: the same words in a comment line are not uses', () => {
    const mutated = violationsOf(withLinesIn('verify', ['  # if tar -xzOf "$x" build.json; then read_member; fi; pax; tarfile; Archive::Tar']));
    expect(mutated).toEqual(violationsOf(src()));
  });

  it('W26-A6: no decoder anywhere in the file but read_member\'s one tar -xzOf line — so no helper the write side calls opens what it received', () => {
    const lines = src().split('\n');
    const reads = lines.filter((l) => l.includes('tar -xzOf'));
    expect(reads).toHaveLength(1);
    expect(fn('read_member')).toContain(reads[0]);
    const rest = code(lines.filter((l) => l !== reads[0]).join('\n')).replace(/"node"|node-pin\.conf/g, '');
    expect(rest.length).toBeGreaterThan(2000);
    for (const w of ['tar', 'gzip', 'gunzip', 'zcat', 'unzip', 'bsdtar', 'node']) {
      expect(rest, w).not.toMatch(word(w));
    }
  });
});
