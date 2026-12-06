// ccd's direct-entry PAIR, published (reclaim-entry-safety, D-3696; Task 3 as
// tightened): `ccd/ccd-entry-install.py`, run by BOTH install lanes — `ccrc
// install`/`update` (`_inst_ccd_pair` in ccd/ccrc) and the fallback deploy
// (`install_ccd_pair` in deploy/deploy.sh, on the box) — renders the launcher,
// self-tests the STAGED launcher through the kernel, and publishes the body
// first and the launcher last, refusing a destination it would have to move a
// file INTO.
//
// FIXTURE HOMEs ONLY. Every case builds a shipped-tree copy at `<home>/ccrc`
// (where deploy.sh's remote command reads it) and asserts what is on disk
// afterwards — bytes, modes, inodes, link targets — never only what the helper
// printed. The ordering and the self-test are proved with an EXECUTABLE hook:
// a fixture copy of the template whose self-test branch, which runs between
// staging and publication, records or obstructs the live destinations.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { CCD, CCD_LIB, CCD_LIB_PIN_PLACEHOLDER, CCD_TRAIN_LIB, CCD_LEASE_LIB, CCD_POOLSET_LIB, CCD_LONGLIVED_LIB, CCD_DOOR_LIB, CCD_ALIASES_LIB, CCD_PRIVATENODE_LIB, CCD_REDACT, CCD_REDACT_CLI, CCD_DOOR_PROG, canonicalPython3, ghContainedEnv, installedCcdBody, seedAccountsSh } from './ccdWsHelpers.js';
import { itLinux } from './platformFixtures.js';
import { verifyMarker } from '../../shared/mark.mjs';

const REPO = path.resolve(__dirname, '..', '..');
const PYTHON = canonicalPython3();
/** What the publisher renders into the shebang (D-3698): the PATH-selected
 *  python3 when it resolves to the very interpreter that answered the probe —
 *  so an upgrade that repoints that path does not strand every ccd start —
 *  otherwise the canonical path. */
const PATH_PYTHON = (process.env['PATH'] ?? '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, 'python3'))
  .find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile(); } catch { return false; } }) ?? '';
const RENDERED = fs.realpathSync(PATH_PYTHON) === PYTHON ? PATH_PYTHON : PYTHON;
const DEPLOY = fs.readFileSync(path.join(REPO, 'deploy', 'deploy.sh'), 'utf8');

let home: string;
beforeEach(() => { home = mkTmp('ccrc-entry-install-'); });
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const tree = (): string => path.join(home, 'ccrc');
const entry = (): string => path.join(home, '.local', 'bin', 'ccd');
const body = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'ccd');
/** What the installer publishes for the tree's ccd source: its library pin placeholder rendered to the digest of the
 *  tree's library, THEN its line-2 placeholder swapped, in place, for the marker `markGenerated` writes, so the stamp covers
 *  the pin (install-time stamping; ccd-install-stamp.test.ts owns the stamp rule, this file the pin). */
const stampedTreeBody = (): Buffer =>
  Buffer.from(installedCcdBody(fs.readFileSync(path.join(tree(), 'ccd/ccd'), 'utf8'), fs.readFileSync(path.join(tree(), 'ccd/lib/disk-retention.sh')),
    { redact: fs.readFileSync(path.join(tree(), 'shared/redact.mjs')), cli: fs.readFileSync(path.join(tree(), 'shared/redact-cli.mjs')) },
    fs.readFileSync(path.join(tree(), 'ccd/lib/train-proof.sh')), fs.readFileSync(path.join(tree(), 'ccd/lib/delegation-lease.sh')), fs.readFileSync(path.join(tree(), 'ccd/lib/pool-set.sh')), fs.readFileSync(path.join(tree(), 'ccd/lib/long-lived.sh')), fs.readFileSync(path.join(tree(), 'ccd/lib/door.sh')), fs.readFileSync(path.join(tree(), 'ccd/door-process.mjs')), fs.readFileSync(path.join(tree(), 'ccd/lib/model-aliases.sh')), fs.readFileSync(path.join(tree(), 'ccd/lib/private-node.sh'))));
/** The library the body pins and loads (D-6913), where the publisher puts it: `lib/` beside the body. */
const lib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'disk-retention.sh');
/** The second library (D-7463), beside the first. */
const trainLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'train-proof.sh');
/** The third library (wave 5), beside the second. */
const leaseLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'delegation-lease.sh');
/** The fourth library (the Overlord's W1), beside the third. */
const poolsetLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'pool-set.sh');
/** The fifth library (the Overlord's ccd arms), beside the fourth. */
const longlivedLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'long-lived.sh');
/** The sixth library (the Overlord's door process), beside the fifth. */
const doorLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'door.sh');
/** The seventh library (the model-class Anthropic arm), beside the sixth. */
const aliasesLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'model-aliases.sh');
/** The eighth library (the private Node), beside the seventh. */
const privatenodeLib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'private-node.sh');
/** The door program (plan question 2), beside the body, not on PATH. */
const doorProg = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'door-process.mjs');
const sha = (p: string): string => createHash('sha256').update(fs.readFileSync(p)).digest('hex');

/** The template's self-test branch, extended by a fixture HOOK that runs
 *  exactly where the real self-test runs — after staging, before publication.
 *  It finds the real home from its own throwaway layout and acts on marker
 *  files there: `hook-record` writes what the LIVE pair is at that instant;
 *  `hook-obstruct-entry` / `hook-obstruct-body` turn that live destination
 *  into a directory, the shape publication must refuse. */
const HOOK = [
  '        _home = os.path.realpath(sys.argv[0]).split("/.local/.ccd-selftest.")[0]',
  '        def _digest(p):',
  '            try:',
  '                return hashlib.sha256(open(p, "rb").read()).hexdigest()',
  '            except OSError:',
  '                return "absent"',
  '        _e = os.path.join(_home, ".local", "bin", "ccd")',
  '        _b = os.path.join(_home, ".local", "libexec", "ccrc", "ccd")',
  '        if os.path.exists(os.path.join(_home, "hook-record")):',
  '            open(os.path.join(_home, "selftest-saw"), "w").write(_digest(_e) + " " + _digest(_b) + "\\n")',
  '        for _flag, _dest in (("hook-obstruct-entry", _e), ("hook-obstruct-body", _b)):',
  '            if os.path.exists(os.path.join(_home, _flag)):',
  '                os.remove(_dest)',
  '                os.mkdir(_dest)',
].join('\n');

/** A shipped-tree copy at `<home>/ccrc`: the body, the template and the helper.
 *  `template` rewrites the template's text (a hook, a broken self-test); `ccd`
 *  appends to the body; `installer` rewrites the helper's text (a fixture
 *  failure at a step no hook can reach); `lib` rewrites the library; `pin` rewrites the body's pin line (the committed one is
 *  the placeholder the installer renders, D-6913). */
function plantTree(o: {
  template?: (t: string) => string; ccd?: string; installer?: (t: string) => string; lib?: (t: string) => string; pin?: (line: string) => string;
  train?: (t: string) => string; trainPin?: (line: string) => string;
  lease?: (t: string) => string; leasePin?: (line: string) => string;
  poolset?: (t: string) => string; poolsetPin?: (line: string) => string;
  longlived?: (t: string) => string; longlivedPin?: (line: string) => string;
  door?: (t: string) => string; doorPin?: (line: string) => string;
  aliases?: (t: string) => string; aliasesPin?: (line: string) => string;
  privatenode?: (t: string) => string; privatenodePin?: (line: string) => string;
} = {}): void {
  const dir = path.join(tree(), 'ccd');
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  const libText = o.lib ? o.lib(fs.readFileSync(CCD_LIB, 'utf8')) : fs.readFileSync(CCD_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'disk-retention.sh'), libText);
  // The second library (D-7463), `train` rewriting it as `lib` rewrites the first.
  const trainText = o.train ? o.train(fs.readFileSync(CCD_TRAIN_LIB, 'utf8')) : fs.readFileSync(CCD_TRAIN_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'train-proof.sh'), trainText);
  // The third library (wave 5), `lease` rewriting it as `train` rewrites the second.
  const leaseText = o.lease ? o.lease(fs.readFileSync(CCD_LEASE_LIB, 'utf8')) : fs.readFileSync(CCD_LEASE_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'delegation-lease.sh'), leaseText);
  // The fourth library (the Overlord's W1), `poolset` rewriting it as `lease` rewrites the third.
  const poolsetText = o.poolset ? o.poolset(fs.readFileSync(CCD_POOLSET_LIB, 'utf8')) : fs.readFileSync(CCD_POOLSET_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'pool-set.sh'), poolsetText);
  // The fifth library (the Overlord's ccd arms), `longlived` rewriting it as `poolset` rewrites the fourth.
  const longlivedText = o.longlived ? o.longlived(fs.readFileSync(CCD_LONGLIVED_LIB, 'utf8')) : fs.readFileSync(CCD_LONGLIVED_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'long-lived.sh'), longlivedText);
  // The sixth library (the Overlord's door process), `door` rewriting it as `longlived` rewrites the fifth.
  const doorText = o.door ? o.door(fs.readFileSync(CCD_DOOR_LIB, 'utf8')) : fs.readFileSync(CCD_DOOR_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'door.sh'), doorText);
  // The seventh library (the model-class Anthropic arm), `aliases` rewriting it as `door` rewrites the sixth.
  const aliasesText = o.aliases ? o.aliases(fs.readFileSync(CCD_ALIASES_LIB, 'utf8')) : fs.readFileSync(CCD_ALIASES_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'model-aliases.sh'), aliasesText);
  // The eighth library (the private Node), `privatenode` rewriting it as `aliases` rewrites the seventh.
  const privatenodeText = o.privatenode ? o.privatenode(fs.readFileSync(CCD_PRIVATENODE_LIB, 'utf8')) : fs.readFileSync(CCD_PRIVATENODE_LIB, 'utf8');
  fs.writeFileSync(path.join(dir, 'lib', 'private-node.sh'), privatenodeText);
  // The docs redactor's two files (D-7077), which the installer publishes beside the library and pins in the body.
  fs.mkdirSync(path.join(tree(), 'shared'), { recursive: true });
  fs.copyFileSync(CCD_REDACT, path.join(tree(), 'shared', 'redact.mjs'));
  fs.copyFileSync(CCD_REDACT_CLI, path.join(tree(), 'shared', 'redact-cli.mjs'));
  // The door program, which the installer publishes beside the body and pins in it (`__CCD_DOOR_SHA256`).
  fs.copyFileSync(CCD_DOOR_PROG, path.join(dir, 'door-process.mjs'));
  let bodyText = fs.readFileSync(CCD, 'utf8') + (o.ccd ?? '');
  if (o.pin) bodyText = bodyText.replace(/^__CCD_LIB_SHA256=.*$/m, o.pin);
  if (o.trainPin) bodyText = bodyText.replace(/^__CCD_LIB_TRAIN_SHA256=.*$/m, o.trainPin);
  if (o.leasePin) bodyText = bodyText.replace(/^__CCD_LIB_LEASE_SHA256=.*$/m, o.leasePin);
  if (o.poolsetPin) bodyText = bodyText.replace(/^__CCD_LIB_POOLSET_SHA256=.*$/m, o.poolsetPin);
  if (o.longlivedPin) bodyText = bodyText.replace(/^__CCD_LIB_LONGLIVED_SHA256=.*$/m, o.longlivedPin);
  if (o.doorPin) bodyText = bodyText.replace(/^__CCD_LIB_DOOR_SHA256=.*$/m, o.doorPin);
  if (o.aliasesPin) bodyText = bodyText.replace(/^__CCD_LIB_ALIASES_SHA256=.*$/m, o.aliasesPin);
  if (o.privatenodePin) bodyText = bodyText.replace(/^__CCD_LIB_PRIVATENODE_SHA256=.*$/m, o.privatenodePin);
  fs.writeFileSync(path.join(dir, 'ccd'), bodyText, { mode: 0o755 });
  const tpl = fs.readFileSync(path.join(REPO, 'ccd', 'ccd-entry.py'), 'utf8');
  fs.writeFileSync(path.join(dir, 'ccd-entry.py'), o.template ? o.template(tpl) : tpl);
  const inst = fs.readFileSync(path.join(REPO, 'ccd', 'ccd-entry-install.py'), 'utf8');
  fs.writeFileSync(path.join(dir, 'ccd-entry-install.py'), o.installer ? o.installer(inst) : inst);
}
/** The helper with the LAUNCHER's post-rename re-measurement failing — the one
 *  exit-2 arm in which both halves moved. */
const launcherPostFails = (t: string): string => {
  const at = '    file — not a link — of the staged mode and bytes."""\n';
  if (!t.includes(at)) throw new Error('the installer has no postcondition docstring to hook');
  return t.replace(at, `${at}    if label == 'launcher':\n        raise Refused('fixture: the launcher did not re-measure')\n`);
};
/** The helper with the LAUNCHER's report failing as a closed stdout fails it —
 *  AFTER its post-rename re-measurement passed. */
const launcherReportFails = (t: string): string => {
  const at = 'def say(msg):\n';
  if (!t.includes(at)) throw new Error('the installer has no say() to hook');
  return t.replace(at, `${at}    if msg.startswith('launcher published'):\n        raise BrokenPipeError(32, 'fixture: stdout closed')\n`);
};
const withHook = (t: string): string => {
  const at = "    if argv == [SELFTEST_ARGV]:\n";
  if (!t.includes(at)) throw new Error('the template has no self-test branch for the hook');
  return t.replace(at, `${at}${HOOK}\n`);
};

interface Ran { code: number; stdout: string; stderr: string }
const ran = (r: ReturnType<typeof spawnSync>): Ran =>
  ({ code: r.status ?? -1, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') });
const env = (pathPrefix = ''): NodeJS.ProcessEnv =>
  ({ HOME: home, PATH: `${pathPrefix}${process.env['PATH'] ?? '/usr/bin:/bin'}` });

/** The helper itself, under the canonical python3. */
const helper = (args: readonly string[], python = PYTHON): Ran =>
  ran(spawnSync(python, ['-IS', path.join(tree(), 'ccd', 'ccd-entry-install.py'), ...args],
    { encoding: 'utf8', cwd: home, env: env() }));

/** A command whose stdout is a pipe with its READER GONE: the read end is
 *  closed before the command starts, which is where `ccrc install | head`
 *  leaves it once `head` exits. Neither of the other shapes can show what a
 *  real one does: spawnSync's own pipe is read to the end, and a fixture that
 *  raises from `say` leaves nothing buffered for Python's shutdown flush to
 *  fail on again — the flush that turns a run's status into 120. The driver
 *  relays the command's stderr and prints its status on its own stdout. */
const CLOSED_STDOUT_DRIVER = [
  'import os, subprocess, sys',
  'r, w = os.pipe()',
  'os.close(r)',
  'p = subprocess.run(sys.argv[1:], stdin=subprocess.DEVNULL, stdout=w, stderr=subprocess.PIPE)',
  'os.close(w)',
  'sys.stderr.buffer.write(p.stderr)',
  'sys.stdout.write(str(p.returncode))',
].join('\n');
const closedStdout = (argv: readonly string[], e: NodeJS.ProcessEnv = env()): Ran => {
  const r = spawnSync(PYTHON, ['-IS', '-c', CLOSED_STDOUT_DRIVER, ...argv], { encoding: 'utf8', cwd: home, env: e });
  if (r.status !== 0 || !/^-?\d+$/.test(String(r.stdout))) throw new Error(`the closed-stdout driver failed: ${String(r.stdout)}${String(r.stderr)}`);
  return { code: Number(r.stdout), stdout: '', stderr: String(r.stderr ?? '') };
};
const helperArgv = (): string[] => [PYTHON, '-IS', path.join(tree(), 'ccd', 'ccd-entry-install.py'), 'install', tree(), home];

/** THE TWO LANES, each through its own shipped call site. */
const LANES: Record<string, (pathPrefix?: string) => Ran> = {
  // `_inst_ccd_pair`, sourced out of the repository's ccd/ccrc (its dispatch is
  // guarded by BASH_SOURCE, so sourcing runs nothing else) — its interpreter
  // resolution and its exit mapping included.
  'ccrc install/update': (pathPrefix = '') => ran(spawnSync('bash', ['-c', '. "$1"; _inst_ccd_pair "$2"', 'lane',
    path.join(REPO, 'ccd', 'ccrc'), tree()], { encoding: 'utf8', cwd: home,
    env: ghContainedEnv(home, env(pathPrefix), { systemd: true, tmux: true }) })),
  // `install_ccd_pair`'s body, with ssh replaced by a stub that runs the remote
  // command on THIS box with HOME = the fixture — the remote side's own
  // `python3`, `~/ccrc` and `$HOME`.
  'deploy.sh': (pathPrefix = '') => {
    const fn = /\ninstall_ccd_pair\(\) \{([\s\S]*?)\n\}/.exec(DEPLOY);
    if (!fn) throw new Error('deploy.sh has no install_ccd_pair()');
    const stub = path.join(home, 'stubbin');
    fs.mkdirSync(stub, { recursive: true });
    fs.writeFileSync(path.join(stub, 'fake-ssh'), '#!/bin/sh\nshift\nexec bash -c "$1"\n', { mode: 0o755 });
    return ran(spawnSync('bash', ['-c', `SSH=(fake-ssh); BOX=box; ${fn[1]}`],
      { encoding: 'utf8', cwd: home, env: ghContainedEnv(home, env(`${stub}:${pathPrefix}`), { systemd: true, tmux: true }) }));
  },
};

/** What a published pair must be, read from disk. */
function assertPair(): void {
  expect(fs.lstatSync(body()).isFile(), 'the body is a regular file, not a link').toBe(true);
  expect(fs.lstatSync(entry()).isFile(), 'the launcher is a regular file, not a link').toBe(true);
  expect(fs.statSync(body()).mode & 0o777).toBe(0o644);
  expect(fs.statSync(entry()).mode & 0o777).toBe(0o755);
  expect(fs.readFileSync(body()).equals(stampedTreeBody()), 'the body is the tree\'s ccd').toBe(true);
  expect(fs.lstatSync(lib()).isFile(), 'the library is a regular file, not a link').toBe(true);
  expect(fs.statSync(lib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(lib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/disk-retention.sh'))), 'the library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published library').toBe(sha(lib()));
  // The second library (D-7463), held to the same four facts.
  expect(fs.lstatSync(trainLib()).isFile(), 'the train-proof library is a regular file, not a link').toBe(true);
  expect(fs.statSync(trainLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(trainLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/train-proof.sh'))), 'the train-proof library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_TRAIN_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published train-proof library').toBe(sha(trainLib()));
  // The third library (wave 5), held to the same four facts.
  expect(fs.lstatSync(leaseLib()).isFile(), 'the delegation-lease library is a regular file, not a link').toBe(true);
  expect(fs.statSync(leaseLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(leaseLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/delegation-lease.sh'))), 'the delegation-lease library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_LEASE_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published delegation-lease library').toBe(sha(leaseLib()));
  // The fourth library (the Overlord's W1), held to the same four facts.
  expect(fs.lstatSync(poolsetLib()).isFile(), 'the pool-set library is a regular file, not a link').toBe(true);
  expect(fs.statSync(poolsetLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(poolsetLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/pool-set.sh'))), 'the pool-set library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_POOLSET_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published pool-set library').toBe(sha(poolsetLib()));
  // The fifth library (the Overlord's ccd arms), held to the same four facts.
  expect(fs.lstatSync(longlivedLib()).isFile(), 'the long-lived library is a regular file, not a link').toBe(true);
  expect(fs.statSync(longlivedLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(longlivedLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/long-lived.sh'))), 'the long-lived library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_LONGLIVED_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published long-lived library').toBe(sha(longlivedLib()));
  expect(fs.lstatSync(doorLib()).isFile(), 'the door library is a regular file, not a link').toBe(true);
  expect(fs.statSync(doorLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(doorLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/door.sh'))), 'the door library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_DOOR_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published door library').toBe(sha(doorLib()));
  expect(fs.lstatSync(aliasesLib()).isFile(), 'the model-aliases library is a regular file, not a link').toBe(true);
  expect(fs.statSync(aliasesLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(aliasesLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/model-aliases.sh'))), 'the model-aliases library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_ALIASES_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published model-aliases library').toBe(sha(aliasesLib()));
  expect(fs.lstatSync(privatenodeLib()).isFile(), 'the private-node library is a regular file, not a link').toBe(true);
  expect(fs.statSync(privatenodeLib()).mode & 0o777).toBe(0o644);
  expect(fs.readFileSync(privatenodeLib()).equals(fs.readFileSync(path.join(tree(), 'ccd/lib/private-node.sh'))), 'the private-node library is the tree\'s').toBe(true);
  expect(/^__CCD_LIB_PRIVATENODE_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the published body pins the published private-node library').toBe(sha(privatenodeLib()));
  const text = fs.readFileSync(entry(), 'utf8');
  expect(text.split('\n')[0]).toBe(`#!${RENDERED} -IS`);
  expect(/^BODY_SHA256 = '([0-9a-f]{64})'$/m.exec(text)?.[1], 'the launcher names the published body').toBe(sha(body()));
  // The kernel starts it, and it accepts its body.
  const st = ran(spawnSync(entry(), ['--ccrc-entry-self-test'], { encoding: 'utf8', env: ghContainedEnv(home, env(), { systemd: true, tmux: true }) }));
  expect(st.stdout, st.stderr).toBe('ccd-entry-self-test 3 1 1 1 1\n');
}
function assertNoLeftovers(): void {
  const left = spawnSync('find', [path.join(home, '.local'), '(', '-name', '.ccd*', '-o', '-name', '__pycache__', '-o', '-name', '*.pyc', ')'],
    { encoding: 'utf8' }).stdout.trim();
  expect(left, 'a staging file, a self-test layout or bytecode was left behind').toBe('');
}
const ident = (p: string): string => { const s = fs.statSync(p); return `${s.ino}:${s.mtimeMs}`; };

describe('the pair, through both lanes: fresh, converged, and re-run after drift', () => {
  for (const [lane, run] of Object.entries(LANES)) {
    it(`${lane}: a fresh box gets the pair, body first; a second run rewrites nothing`, () => {
      plantTree();
      const r = run();
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout.indexOf('body published'), r.stdout).toBeGreaterThan(-1);
      expect(r.stdout.indexOf('body published'), 'body before the launcher').toBeLessThan(r.stdout.indexOf('launcher published'));
      expect(r.stdout.indexOf('library published'), 'the library FIRST: a body that pins it must never stand without it').toBeGreaterThan(-1);
      expect(r.stdout.indexOf('library published')).toBeLessThan(r.stdout.indexOf('body published'));
      assertPair();
      assertNoLeftovers();
      const before = [ident(entry()), ident(body()), ident(lib())];
      const again = run();
      expect(again.code, again.stderr).toBe(0);
      expect(again.stdout).toContain('converged');
      expect([ident(entry()), ident(body()), ident(lib())], 'a converged re-run moved a file').toEqual(before);
    }, 60_000);
  }

  it('a library changed out of band is republished alone: the body and the launcher keep their inodes', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b] = [ident(entry()), ident(body())];
    fs.appendFileSync(lib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body())]).toEqual([e, b]);
    assertPair();
  }, 60_000);

  it('a library whose mode drifted is repaired in place, and reported', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = ident(lib());
    fs.chmodSync(lib(), 0o600);
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/lib\/disk-retention\.sh: mode repaired to 644/);
    expect(ident(lib())).toBe(before);
    assertPair();
  }, 60_000);

  it('the installer renders the library\'s digest into the body\'s pin BEFORE it stamps it, so the stamp covers the pin', () => {
    plantTree();
    expect(fs.readFileSync(path.join(tree(), 'ccd/ccd'), 'utf8')).toContain(`\n${CCD_LIB_PIN_PLACEHOLDER}\n`);
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_SHA256=.*$/gm), 'one pin line, the digest of the library it published').toEqual([`__CCD_LIB_SHA256=${sha(lib())}`]);
    expect(installed).not.toContain(CCD_LIB_PIN_PLACEHOLDER);
    expect(verifyMarker(installed), 'the stamp verifies over the rendered pin').toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_SHA256=.*$/m, CCD_LIB_PIN_PLACEHOLDER)), 'the stamp covers the pin').toBe('ccrc-edited');
    expect(installed.split('\n').length, 'rendered in place: the line numbers are the source\'s').toBe(fs.readFileSync(path.join(tree(), 'ccd/ccd'), 'utf8').split('\n').length);
    assertPair();
  }, 60_000);

  it('a changed library in the tree is rendered into the body it publishes, no source edit needed', () => {
    plantTree({ lib: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(/^__CCD_LIB_SHA256=([0-9a-f]{64})$/m.exec(fs.readFileSync(body(), 'utf8'))?.[1]).toBe(sha(lib()));
    assertPair();
  }, 60_000);

  for (const [what, pin] of [
    ['no pin line at all', (): string => '# no pin'],
    ['two pin placeholders', (): string => `${CCD_LIB_PIN_PLACEHOLDER}\n${CCD_LIB_PIN_PLACEHOLDER}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ pin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [lane, run] of Object.entries(LANES)) {
    it(`${lane}: a tree whose rendered pin does not match the library it publishes is refused before anything is created`, () => {
      // A body that carries a literal digest (of the library as it was), beside a library that has since changed.
      plantTree({ lib: (l) => `${l}# not what the body pins\n`, pin: () => `__CCD_LIB_SHA256=${createHash('sha256').update(fs.readFileSync(CCD_LIB)).digest('hex')}` });
      const r = run();
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())], 'neither the libexec directory nor the launcher was created').toEqual([false, false]);
    }, 60_000);
  }

  // The body hashes the library as bash reads it (NULs and trailing newlines dropped, one newline added back); this publisher
  // hashes the raw bytes. A file whose raw pin matches but whose bash reading does not would publish a ccd that refuses every
  // start, so anything but exactly one trailing newline and no NUL is refused before anything moves (D-6913).
  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a library with ${shape} is refused before anything is created, even when the body pins its raw bytes`, () => {
      plantTree({ lib: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())], 'neither the libexec directory nor the launcher was created').toEqual([false, false]);
    }, 60_000);
  }

  it('a body that cannot be renamed in after the library moved is exit 2, says only the library moved, and a re-run converges', () => {
    plantTree({ installer: (t) => {
      const at = '            os.replace(staged_body, body_dest)\n';
      if (!t.includes(at)) throw new Error('the installer has no body rename to hook');
      return t.replace(at, "            raise OSError(5, 'fixture: the body rename failed')\n");
    } });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the library moved');
    expect(r.stderr).toContain('the library was renamed into place');
    expect(fs.existsSync(lib())).toBe(true);
    expect(fs.existsSync(body())).toBe(false);
    plantTree();
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    assertPair();
  }, 60_000);

  it('migration from the old self-contained Bash entry: the legacy file is replaced by the launcher, the body appears', () => {
    plantTree();
    fs.mkdirSync(path.dirname(entry()), { recursive: true });
    fs.copyFileSync(CCD, entry());
    fs.chmodSync(entry(), 0o755);
    expect(fs.existsSync(body())).toBe(false);
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toMatch(/body published .*\(replaced: absent\)/);
    expect(r.stdout).toMatch(/launcher published .*\(replaced: file\)/);
    assertPair();
  }, 60_000);

  it('a body-only change republishes the body AND the launcher (which names its digest)', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const oldDigest = sha(body());
    plantTree({ ccd: '\n# a new verb\n' });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(sha(body())).not.toBe(oldDigest);
    assertPair();
  }, 60_000);

  it('a launcher-only render change republishes the launcher and leaves the body’s inode alone', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const bodyBefore = ident(body());
    plantTree({ template: (t) => `${t}\n# a launcher-only change\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).not.toContain('body published');
    expect(r.stdout).toContain('launcher published');
    expect(ident(body()), 'the body was rewritten for a launcher-only change').toBe(bodyBefore);
    assertPair();
  }, 60_000);

  it('a missing body, or a body that no longer matches its launcher’s digest, refuses every start — and a re-run converges', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    for (const [name, spoil, cls] of [
      ['missing', () => fs.rmSync(body()), 'body-absent'],
      ['changed out of band', () => fs.appendFileSync(body(), '\n# edited on the box\n'), 'body-digest'],
    ] as const) {
      spoil();
      const st = ran(spawnSync(entry(), ['--ccrc-entry-self-test'], { encoding: 'utf8', env: ghContainedEnv(home, env(), { systemd: true, tmux: true }) }));
      expect(st.code, name).toBe(125);
      expect(st.stderr, name).toContain(`ccd: refused (entry-${cls}):`);
      const launcherBefore = ident(entry());
      const r = helper(['install', tree(), home]);
      expect(r.code, `${name}: ${r.stderr}`).toBe(0);
      expect(ident(entry()), `${name}: the launcher was rewritten though its bytes were right`).toBe(launcherBefore);
      assertPair();
    }
  }, 60_000);
});

describe('destinations are inspected without following them — in both lanes, for both halves', () => {
  type Kind = 'link-to-file' | 'dangling-link' | 'link-to-dir' | 'dir';
  const KINDS: readonly Kind[] = ['link-to-file', 'dangling-link', 'link-to-dir', 'dir'];
  const replaces = (k: Kind): boolean => k === 'link-to-file' || k === 'dangling-link';

  for (const [lane, run] of Object.entries(LANES)) {
    for (const half of ['launcher', 'body'] as const) {
      for (const kind of KINDS) {
        it(`${lane}: the ${half}'s destination is a ${kind} → ${replaces(kind) ? 'the entry itself is replaced, its target untouched' : 'refused, nothing moved, nothing moved into it'}`, () => {
          // A converged v1 pair, then a v2 tree, so BOTH halves need publishing.
          plantTree();
          expect(helper(['install', tree(), home]).code).toBe(0);
          const v1 = { entry: fs.readFileSync(entry()), body: fs.readFileSync(body()) };
          plantTree({ ccd: '\n# v2\n' });
          const dest = half === 'launcher' ? entry() : body();
          const other = half === 'launcher' ? body() : entry();
          fs.rmSync(dest);
          const target = path.join(home, 'elsewhere', 'target');
          fs.mkdirSync(path.dirname(target), { recursive: true });
          if (kind === 'link-to-file') { fs.writeFileSync(target, 'TARGET\n'); fs.symlinkSync(target, dest); }
          if (kind === 'dangling-link') fs.symlinkSync(path.join(home, 'nowhere', 'missing'), dest);
          if (kind === 'link-to-dir') { fs.mkdirSync(target); fs.writeFileSync(path.join(target, 'kept'), 'k\n'); fs.symlinkSync(target, dest); }
          if (kind === 'dir') { fs.mkdirSync(dest); fs.writeFileSync(path.join(dest, 'kept'), 'k\n'); }
          const r = run();
          if (replaces(kind)) {
            expect(r.code, r.stderr).toBe(0);
            assertPair();
            if (kind === 'link-to-file') expect(fs.readFileSync(target, 'utf8'), 'the link\'s target was written through').toBe('TARGET\n');
            if (kind === 'dangling-link') expect(fs.existsSync(path.join(home, 'nowhere')), 'the dangling target was created').toBe(false);
          } else {
            expect(r.code, `${r.stdout}${r.stderr}`).not.toBe(0);
            expect(r.stderr).toMatch(kind === 'dir' ? /is a directory/ : /is a link to a directory/);
            const inside = kind === 'dir' ? dest : target;
            expect(fs.readdirSync(inside), 'something was moved into the directory').toEqual(['kept']);
            expect(fs.readFileSync(other).equals(half === 'launcher' ? v1.body : v1.entry), 'the other half moved').toBe(true);
            assertNoLeftovers();
          }
        }, 60_000);
      }
    }
  }
});

describe('every refusal comes before anything is created — a destination refusal on a fresh box', () => {
  // The destination-type half of "asks every refusal ... BEFORE it creates,
  // repairs or stages anything": on a FRESH box (no pair yet, no
  // ~/.local/libexec) whose ~/.local/bin/ccd is a directory, the refusal must
  // land before the installer creates the body's directory. Every other
  // destination case above starts from a converged pair, where that directory
  // already exists, so moving the `makedirs` ahead of the destination checks
  // left them green.
  for (const [lane, run] of [['helper', () => helper(['install', tree(), home])], ...Object.entries(LANES)] as const) {
    it(`${lane}: ~/.local/bin/ccd is a DIRECTORY and ~/.local/libexec is absent → refused, and ~/.local/libexec/ccrc is never created`, () => {
      plantTree();
      fs.mkdirSync(entry(), { recursive: true });
      fs.writeFileSync(path.join(entry(), 'kept'), 'k\n');
      const libexec = path.join(home, '.local', 'libexec');
      expect(fs.existsSync(libexec), 'the CONTROL: a fresh box has no ~/.local/libexec').toBe(false);
      const r = run();
      if (lane === 'helper') expect(r.code, `${r.stdout}${r.stderr}`).toBe(1);
      else expect(r.code, `${r.stdout}${r.stderr}`).not.toBe(0);
      expect(r.stderr).toMatch(/is a directory/);
      expect(fs.existsSync(path.join(libexec, 'ccrc')), '~/.local/libexec/ccrc was created before the refusal').toBe(false);
      expect(fs.existsSync(libexec), '~/.local/libexec was created before the refusal').toBe(false);
      expect(fs.readdirSync(entry()), 'something was moved into the directory').toEqual(['kept']);
      assertNoLeftovers();
    }, 60_000);
  }
});

describe('the pre-publication kernel self-test, and the order of publication, proved by an executable hook', () => {
  it('the self-test runs before EITHER live file moves: the hook sees the old pair', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const old = `${sha(entry())} ${sha(body())}\n`;
    plantTree({ template: withHook, ccd: '\n# v2\n' });
    fs.writeFileSync(path.join(home, 'hook-record'), '');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.readFileSync(path.join(home, 'selftest-saw'), 'utf8'), 'the live pair had moved before the self-test ran').toBe(old);
    assertPair();
  }, 60_000);

  it('a body that cannot be published moves NOTHING — the launcher is never published ahead of its body', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const launcherBefore = fs.readFileSync(entry());
    plantTree({ template: withHook, ccd: '\n# v2\n' });
    fs.writeFileSync(path.join(home, 'hook-obstruct-body'), '');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('is a directory');
    expect(fs.readFileSync(entry()).equals(launcherBefore), 'the launcher moved ahead of a body that never landed').toBe(true);
    assertNoLeftovers();
  }, 60_000);

  it('a launcher that cannot be published after its body did is exit 2 — it says the launcher did not move, never that the pair stands — and a re-run converges', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    plantTree({ template: withHook, ccd: '\n# v2\n' });
    fs.writeFileSync(path.join(home, 'hook-obstruct-entry'), '');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.stdout).toContain('body published');
    expect(r.stderr).toContain('refused after the body moved');
    expect(r.stderr, 'the launcher did not move, so the entry in front of the new body is not the one self-tested').toContain(
      `the launcher did not move, so what stands at ${entry()} is not proved to be the launcher this run self-tested beside this body`);
    expect(r.stderr, 'what stands there is a directory, so no start refuses by digest').not.toContain('every ccd start refuses by digest');
    expect(r.stderr).not.toContain('the pair stands as staged');
    expect(fs.readFileSync(body()).equals(stampedTreeBody()), 'the body is the new one').toBe(true);
    expect(fs.lstatSync(entry()).isDirectory(), 'the obstruction stands').toBe(true);
    // Both lanes say the same thing about it.
    expect(LANES['ccrc install/update']!().stderr).toMatch(/is a directory/);
    // Retry convergence: the obstruction gone, the next run publishes the launcher.
    fs.rmSync(path.join(home, 'hook-obstruct-entry'));
    fs.rmSync(entry(), { recursive: true });
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout).not.toContain('body published');
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('a launcher that moved and then failed its re-measurement is exit 2 too — whether the body moved with it or was already current, it says the launcher is unverified, never that starts refuse by digest', () => {
    const runners: ReadonlyArray<readonly [string, () => Ran]> = [['helper', () => helper(['install', tree(), home])], ...Object.entries(LANES)];
    for (const [what, change, moved] of [
      ['a body and launcher change', { ccd: '\n# v2\n' }, 'the body and the launcher'],
      ['a launcher-only change', { template: (t: string) => `${t}\n# a launcher-only change\n` }, 'the launcher'],
    ] as const) {
      for (const [lane, run] of runners) {
        plantTree();
        expect(helper(['install', tree(), home]).code).toBe(0);
        plantTree({ ...change, installer: launcherPostFails });
        const r = run();
        if (lane === 'helper') expect(r.code, `${what}: ${r.stderr}`).toBe(2);
        else expect(r.code, `${lane}, ${what}: ${r.stderr}`).not.toBe(0);
        expect(r.stderr, `${lane}, ${what}`).toContain(`refused after ${moved} moved: fixture: the launcher did not re-measure`);
        expect(r.stderr, `${lane}, ${what}`).toContain(`so what stands at ${entry()} is unverified until a re-run converges the pair`);
        expect(r.stderr, `${lane}, ${what}: the both-moved arm claims a digest refusal`).not.toContain('refuses by digest');
        if (lane === 'ccrc install/update') expect(r.stderr).toContain('run an unverified launcher');
        // A re-run with the shipped helper converges.
        plantTree(change);
        const again = helper(['install', tree(), home]);
        expect(again.code, again.stderr).toBe(0);
        assertPair();
        assertNoLeftovers();
      }
    }
  }, 120_000);

  it('a launcher that re-measured and whose report then failed is exit 2 — it says the launcher stands as self-tested, never that it did not re-measure, and the pair is in place', () => {
    for (const [what, change, moved] of [
      ['a body and launcher change', { ccd: '\n# v2\n' }, 'the body and the launcher'],
      ['a launcher-only change', { template: (t: string) => `${t}\n# a launcher-only change\n` }, 'the launcher'],
    ] as const) {
      plantTree();
      expect(helper(['install', tree(), home]).code).toBe(0);
      plantTree({ ...change, installer: launcherReportFails });
      const r = helper(['install', tree(), home]);
      expect(r.code, `${what}: ${r.stderr}`).toBe(2);
      expect(r.stderr, what).toContain(`refused after ${moved} moved: [Errno 32] fixture: stdout closed`);
      expect(r.stderr, what).toContain(
        `re-measured as the file just staged, so what stands at ${entry()} is the launcher this run self-tested`);
      expect(r.stderr, `${what}: the re-measurement passed`).not.toContain('did not re-measure');
      expect(r.stderr, what).not.toContain('refuses by digest');
      assertPair();
      // A re-run with the shipped helper finds the pair converged and moves nothing.
      plantTree(change);
      const again = helper(['install', tree(), home]);
      expect(again.code, again.stderr).toBe(0);
      expect(again.stdout).toContain('converged');
      assertPair();
      assertNoLeftovers();
    }
  }, 60_000);

  it('a staged launcher whose kernel self-test fails publishes nothing and leaves nothing behind', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = [fs.readFileSync(entry()), fs.readFileSync(body())];
    plantTree({ template: (t) => t.replace("        sys.stdout.write('ccd-entry-self-test %d %d %d %d %d\\n'",
      "        sys.stdout.write('ccd-entry-self-test-BROKEN %d %d %d %d %d\\n'"), ccd: '\n# v2\n' });
    expect(fs.readFileSync(path.join(tree(), 'ccd', 'ccd-entry.py'), 'utf8')).toContain('self-test-BROKEN');
    for (const [lane, run] of [['helper', () => helper(['install', tree(), home])], ...Object.entries(LANES)] as const) {
      const r = run();
      expect(r.code, lane).not.toBe(0);
      expect(r.stderr, lane).toContain('kernel self-test');
      expect([fs.readFileSync(entry()), fs.readFileSync(body())].every((b, i) => b.equals(before[i]!)), `${lane}: a file moved`).toBe(true);
      assertNoLeftovers();
    }
  }, 60_000);
});

describe('a REALLY closed stdout — a pipe whose reader is gone — leaves the status the run chose, never Python\'s shutdown-flush 120', () => {
  const ccrcLane = (): string[] => ['bash', '-c', '. "$1"; _inst_ccd_pair "$2"', 'lane', path.join(REPO, 'ccd', 'ccrc'), tree()];
  const ccrcEnv = (): NodeJS.ProcessEnv => ghContainedEnv(home, env(), { systemd: true, tmux: true });
  const startThrough = (): Ran => ran(spawnSync(entry(), ['--ccrc-entry-self-test'], { encoding: 'utf8', env: ccrcEnv() }));

  it('the CONTROL: under this driver a report Python still holds at exit fails its shutdown flush, and the status becomes 120', () => {
    const r = closedStdout([PYTHON, '-IS', '-c', 'print("a report")']);
    expect(r.code, r.stderr).toBe(120);
    expect(r.stderr).toContain('BrokenPipeError');
  }, 60_000);

  it('a launcher-only change whose report meets a closed stdout is exit 2 with the pair standing as staged — in the helper, and in the ccrc lane, which never says neither half moved', () => {
    const change = { template: (t: string) => `${t}\n# a launcher-only change\n` };
    for (const [lane, argv, e] of [['helper', helperArgv, env], ['ccrc install/update', ccrcLane, ccrcEnv]] as const) {
      plantTree();
      expect(helper(['install', tree(), home]).code).toBe(0);
      plantTree(change);
      const r = closedStdout(argv(), e());
      if (lane === 'helper') expect(r.code, r.stderr).toBe(2);
      else expect(r.code, r.stderr).not.toBe(0);
      expect(r.stderr, lane).toContain('refused after the launcher moved: [Errno 32] Broken pipe');
      expect(r.stderr, lane).toContain(
        `re-measured as the file just staged, so what stands at ${entry()} is the launcher this run self-tested and the pair stands as staged`);
      expect(r.stderr, `${lane}: the shutdown flush failed again`).not.toContain('Exception ignored');
      if (lane === 'ccrc install/update') {
        expect(r.stderr).toContain('unless it says the pair stands as staged');
        expect(r.stderr, 'the ccrc lane read a status it did not know').not.toContain('unexpected status');
        expect(r.stderr, 'the ccrc lane said nothing moved').not.toMatch(/neither \S+ nor \S+ moved/);
      }
      // The pair state: what was self-tested, in place.
      assertPair();
      const again = helper(['install', tree(), home]);
      expect(again.code, again.stderr).toBe(0);
      expect(again.stdout).toContain('converged');
      assertNoLeftovers();
    }
  }, 120_000);

  it('a body-and-launcher change whose body report meets a closed stdout is exit 2 — the launcher did not move, and the old one refuses the new body by digest — and a re-run converges', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const oldLauncher = fs.readFileSync(entry());
    plantTree({ ccd: '\n# v2\n' });
    const r = closedStdout(helperArgv());
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the body moved: [Errno 32] Broken pipe');
    expect(r.stderr).toContain(
      `the launcher did not move, so what stands at ${entry()} is not proved to be the launcher this run self-tested beside this body`);
    expect(r.stderr, 'the body arm claimed a pair that stands').not.toContain('the pair stands as staged');
    expect(r.stderr, 'the shutdown flush failed again').not.toContain('Exception ignored');
    // The pair state: the new body behind the old launcher, which refuses it.
    expect(fs.readFileSync(body()).equals(stampedTreeBody()), 'the body is the new one').toBe(true);
    expect(fs.readFileSync(entry()).equals(oldLauncher), 'the launcher moved').toBe(true);
    const st = startThrough();
    expect(st.code, st.stderr).toBe(125);
    expect(st.stderr).toContain('ccd: refused (entry-body-digest):');
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout).not.toContain('body published');
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('a body that moved behind a launcher ALREADY rendered for it, whose report then meets a closed stdout, is exit 2 with the pair standing as staged — never a digest refusal', () => {
    // A v2 pair, then the v1 body put back (what a rollback that moved its
    // body and failed before its launcher leaves): the next v2 run finds the
    // body different and the launcher already current.
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const v1Body = fs.readFileSync(body());
    plantTree({ ccd: '\n# v2\n' });
    expect(helper(['install', tree(), home]).code).toBe(0);
    fs.writeFileSync(body(), v1Body);
    const launcherBefore = ident(entry());
    expect(startThrough().code, 'the CONTROL: the v2 launcher refuses the v1 body').toBe(125);
    const r = closedStdout(helperArgv());
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the body moved: [Errno 32] Broken pipe');
    expect(r.stderr).toContain(
      `the body was renamed into place and re-measured as the file just staged, and the launcher at ${entry()} carries the bytes and mode this run self-tested beside it, so the pair stands as staged`);
    expect(r.stderr, 'the pair stands, so no start refuses by digest').not.toContain('refuses by digest');
    expect(r.stderr).not.toContain('did not move');
    expect(r.stderr, 'the shutdown flush failed again').not.toContain('Exception ignored');
    expect(ident(entry()), 'the launcher moved').toBe(launcherBefore);
    assertPair();
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout).toContain('converged');
  }, 60_000);

  it('a converged pair whose report meets a closed stdout is exit 1 — nothing moved — never 120', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = [ident(entry()), ident(body())];
    const r = closedStdout(helperArgv());
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('install: ccd: refused: [Errno 32] Broken pipe');
    expect(r.stderr, 'the shutdown flush failed again').not.toContain('Exception ignored');
    expect([ident(entry()), ident(body())], 'a file moved').toEqual(before);
    assertPair();
  }, 60_000);
});

describe('the interpreter must be able to be a shebang — refused before anything moves', () => {
  for (const [name, dirName, why] of [
    ['whitespace in its path', 'py dir', /contains whitespace or a line break/],
    ['a shebang longer than every supported kernel reads', `p${'y'.repeat(140)}`, /over the 127 every supported kernel reads/],
  ] as const) {
    it(`${name}: the helper, the ccrc lane and the deploy lane all refuse with the old pair untouched`, () => {
      plantTree();
      expect(helper(['install', tree(), home]).code).toBe(0);
      const before = [ident(entry()), ident(body())];
      plantTree({ ccd: '\n# v2\n' });
      const venv = path.join(home, dirName, 'v');
      const mk = spawnSync(PYTHON, ['-m', 'venv', '--copies', '--without-pip', venv], { encoding: 'utf8' });
      expect(mk.status, mk.stderr).toBe(0);
      const vpy = path.join(venv, 'bin', 'python3');
      expect(helper(['check'], vpy).stderr).toMatch(why);
      const r = helper(['install', tree(), home], vpy);
      expect(r.code).toBe(1);
      expect(r.stderr).toMatch(why);
      for (const [lane, run] of Object.entries(LANES)) {
        const l = run(`${path.join(venv, 'bin')}:`);
        expect(l.code, `${lane}: ${l.stdout}`).not.toBe(0);
        expect(l.stderr, lane).toMatch(why);
      }
      expect([ident(entry()), ident(body())], 'a file moved').toEqual(before);
      assertNoLeftovers();
    }, 120_000);
  }

  it('the template\'s placeholder census: a missing, a duplicated or a residual placeholder refuses before anything moves', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = [ident(entry()), ident(body())];
    for (const [name, edit, msg] of [
      ['missing digest placeholder', (t: string) => t.replace("'@CCRC_CCD_SHA256@'", "'0'"), /carries 0 copies of @CCRC_CCD_SHA256@/],
      ['duplicated python placeholder', (t: string) => `${t}\n# @CCRC_PYTHON3@\n`, /carries 2 copies of @CCRC_PYTHON3@/],
      ['a residual placeholder', (t: string) => `${t}\n# @CCRC_SOMETHING_ELSE@\n`, /still carries a placeholder/],
    ] as const) {
      plantTree({ template: edit, ccd: '\n# v2\n' });
      const r = helper(['install', tree(), home]);
      expect(r.code, name).toBe(1);
      expect(r.stderr, name).toMatch(msg);
      expect([ident(entry()), ident(body())], `${name}: a file moved`).toEqual(before);
    }
  }, 60_000);
});

describe('the fix pass of the final review: layouts, mode repair, postcondition, the interpreter path', () => {
  it('a symlinked ~/.local, or ~/.local/bin, gets a pair whose launcher finds its body when started by its installed path (D-3699)', () => {
    for (const linked of ['.local', '.local/bin']) {
      fs.rmSync(path.join(home, '.local'), { recursive: true, force: true });
      const real = path.join(home, `real-${linked.replace('/', '-')}`);
      fs.rmSync(real, { recursive: true, force: true });
      fs.mkdirSync(real, { recursive: true });
      if (linked === '.local') fs.symlinkSync(real, path.join(home, '.local'));
      else { fs.mkdirSync(path.join(home, '.local'), { recursive: true }); fs.symlinkSync(real, path.join(home, '.local', 'bin')); }
      plantTree();
      const r = helper(['install', tree(), home]);
      expect(r.code, `${linked}: ${r.stderr}`).toBe(0);
      assertPair();
    }
  }, 60_000);

  it('a ~/.local/bin that resolves to ANOTHER .local/bin — where the launcher would look for a different body — is refused before anything moves (D-3699)', () => {
    const other = path.join(home, 'elsewhere', '.local', 'bin');
    fs.mkdirSync(other, { recursive: true });
    fs.mkdirSync(path.join(home, '.local'), { recursive: true });
    fs.symlinkSync(other, path.join(home, '.local', 'bin'));
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stdout).toBe(1);
    expect(r.stderr).toContain('would look for its body at');
    expect(fs.existsSync(body()), 'the body was published for a launcher that could not find it').toBe(false);
    expect(fs.readdirSync(other), 'the launcher was published').toEqual([]);
    // The refusal comes before anything is CREATED, not only before anything
    // moves (review 217, F3): `makedirs` runs after every layout and
    // destination refusal.
    expect(fs.existsSync(path.dirname(body())), 'the refused layout created ~/.local/libexec/ccrc').toBe(false);
  }, 60_000);

  it('a half whose bytes are right and whose MODE is not is repaired in place — same inode, same mtime — and reported', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    for (const [p, want] of [[entry(), 0o755], [body(), 0o644]] as const) {
      fs.chmodSync(p, 0o600);
      const before = ident(p);
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout).toContain(`${p}: mode repaired to ${want.toString(8)}`);
      expect(fs.statSync(p).mode & 0o777).toBe(want);
      expect(ident(p), 'the file was rewritten to repair a mode').toBe(before);
    }
    assertPair();
  }, 60_000);

  it('a rename that does not land the staged bytes is caught at the exact destination: exit 2, named — the postcondition, not a hope', () => {
    // The publisher's own `install`, run in-process with `os.replace`
    // replaced by one that renames and then tampers with what landed — the
    // one way to make a publication land wrong without a race.
    for (const which of ['body', 'launcher'] as const) {
      fs.rmSync(path.join(home, '.local'), { recursive: true, force: true });
      plantTree();
      const suffix = which === 'body' ? '/libexec/ccrc/ccd' : '/bin/ccd';
      const driver = [
        'import importlib.util, os, sys',
        `spec = importlib.util.spec_from_file_location("cei", ${JSON.stringify(path.join(tree(), 'ccd', 'ccd-entry-install.py'))})`,
        'm = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)',
        'real = os.replace',
        'def landed_wrong(src, dst):',
        '    real(src, dst)',
        `    if dst.endswith(${JSON.stringify(suffix)}):`,
        '        open(dst, "ab").write(b"# tampered\\n")',
        'm.os.replace = landed_wrong',
        `sys.exit(m.main(["install", ${JSON.stringify(tree())}, ${JSON.stringify(home)}]))`,
      ].join('\n');
      const r = ran(spawnSync(PYTHON, ['-IS', '-c', driver], { encoding: 'utf8', cwd: home, env: env() }));
      expect(r.code, `${which}: ${r.stdout}${r.stderr}`).toBe(2);
      expect(r.stderr).toContain(`after publishing the ${which},`);
      expect(r.stderr).toContain('is not the regular file of mode');
      // The state it left: the half that landed wrong is unverified, and a
      // body that landed wrong never had a launcher published after it.
      expect(r.stderr, which).toContain(which === 'body'
        ? `so what stands at ${body()} is unverified until a re-run converges the pair; the launcher did not move`
        : `so what stands at ${entry()} is unverified until a re-run converges the pair`);
      expect(r.stderr, which).not.toContain('the pair stands as staged');
    }
  }, 60_000);

  it('the shebang names the PATH-selected python3 when it is the very interpreter probed, else the canonical one (D-3698)', () => {
    // A python3 on PATH that is a LINK to the real interpreter: rendered as the
    // link, which an upgrade repoints. A python3 on PATH that is a SCRIPT shim:
    // not the interpreter that answered, so the canonical path is rendered.
    //
    // The link's directory is its OWN short temp root, not a directory under
    // `home`: the link's absolute path IS the rendered shebang, and on macOS
    // `os.tmpdir()` resolves to a ~56-byte `/private/var/folders/…/T`, so a
    // link under `home` made the line 128 bytes and the publisher refused it,
    // as it must (the 127-byte refusal is pinned by its own row above). Under
    // a short root the line is about 80 bytes there; `mkTmp` removes it.
    for (const [shape, plant, want] of [
      ['a link to the interpreter', (d: string) => fs.symlinkSync(PYTHON, path.join(d, 'python3')), (d: string) => path.join(d, 'python3')],
      ['a shim script', (d: string) => fs.writeFileSync(path.join(d, 'python3'), `#!/bin/sh\nexec '${PYTHON}' "$@"\n`, { mode: 0o755 }), () => PYTHON],
    ] as const) {
      fs.rmSync(path.join(home, '.local'), { recursive: true, force: true });
      const d = mkTmp('py-');
      plant(d);
      plantTree();
      const r = LANES['deploy.sh']!(`${d}:`);
      expect(r.code, `${shape}: ${r.stderr}`).toBe(0);
      expect(fs.readFileSync(entry(), 'utf8').split('\n')[0], shape).toBe(`#!${want(d)} -IS`);
      const st = ran(spawnSync(entry(), ['--ccrc-entry-self-test'], { encoding: 'utf8', env: ghContainedEnv(home, env(), { systemd: true, tmux: true }) }));
      expect(st.stdout, `${shape}: ${st.stderr}`).toBe('ccd-entry-self-test 3 1 1 1 1\n');
    }
  }, 60_000);
});

// ── review 216: refusals change nothing, a converged pair is self-tested, and
// the shebang names only what was compared ─────────────────────────────────
describe('a refused run changes nothing, and nothing is called converged without its kernel self-test (review 216 F4, F11, F12)', () => {
  const modeOf = (p: string): number => fs.statSync(p).mode & 0o777;
  const snap = (p: string): string => `${ident(p)}:${modeOf(p).toString(8)}:${sha(p)}`;

  it('F4 a destination refusal leaves a mode-drifted half exactly as it was — mode, bytes and inode — and the ccrc lane claims only what it proves', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    fs.chmodSync(entry(), 0o600);
    const before = snap(entry());
    fs.rmSync(body());
    fs.mkdirSync(body());
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('is a directory');
    expect(snap(entry()), 'a refused run repaired a live file’s mode').toBe(before);
    expect(r.stdout).not.toContain('mode repaired');
    const l = LANES['ccrc install/update']!();
    expect(l.code).not.toBe(0);
    expect(snap(entry()), 'the ccrc lane changed it').toBe(before);
    expect(l.stderr).toContain('neither $HOME/.local/bin/ccd nor $HOME/.local/libexec/ccrc/ccd moved');
    expect(l.stderr, 'exit 1 proves nothing moved — not that nothing changed').not.toMatch(/libexec\/ccrc\/ccd was changed/);
    assertNoLeftovers();
  }, 60_000);

  it('F4 a failing kernel self-test leaves a mode-drifted half exactly as it was', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    fs.chmodSync(body(), 0o600);
    const before = [snap(body()), snap(entry())];
    plantTree({ template: (t) => t.replace("        sys.stdout.write('ccd-entry-self-test %d %d %d %d %d\\n'",
      "        sys.stdout.write('ccd-entry-self-test-BROKEN %d %d %d %d %d\\n'") });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toContain('kernel self-test');
    expect([snap(body()), snap(entry())], 'a run whose self-test failed changed a live file').toEqual(before);
    assertNoLeftovers();
  }, 60_000);

  it('F4 a converged pair is reported converged only after the kernel self-test ran on it', () => {
    plantTree({ template: withHook });
    expect(helper(['install', tree(), home]).code).toBe(0);
    fs.writeFileSync(path.join(home, 'hook-record'), '');
    fs.rmSync(path.join(home, 'selftest-saw'), { force: true });
    const before = [snap(entry()), snap(body())];
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('converged');
    expect(fs.existsSync(path.join(home, 'selftest-saw')), 'converged without running the self-test').toBe(true);
    expect(fs.readFileSync(path.join(home, 'selftest-saw'), 'utf8')).toBe(`${sha(entry())} ${sha(body())}\n`);
    expect([snap(entry()), snap(body())], 'a converged run rewrote nothing').toEqual(before);
    assertNoLeftovers();
  }, 60_000);

  it('F11 a PATH entry whose `..` follows a link: the shebang names a spelling that resolves to the probed interpreter, never the lexically folded one', () => {
    // <T>/lnk -> <T>/real/sub, so <T>/lnk/../bin/python3 is <T>/real/bin/python3,
    // a link to the probed interpreter; folding `lnk/..` away lexically names
    // <T>/bin/python3 instead — an unprobed shim.
    const t = mkTmp('py-');
    fs.mkdirSync(path.join(t, 'real', 'sub'), { recursive: true });
    fs.mkdirSync(path.join(t, 'real', 'bin'));
    fs.symlinkSync(PYTHON, path.join(t, 'real', 'bin', 'python3'));
    fs.symlinkSync(path.join(t, 'real', 'sub'), path.join(t, 'lnk'));
    fs.mkdirSync(path.join(t, 'bin'));
    fs.writeFileSync(path.join(t, 'bin', 'python3'), `#!/bin/sh\nexec '${PYTHON}' "$@"\n`, { mode: 0o755 });
    const entryDir = `${t}/lnk/../bin`;
    // `realpathSync.native` (realpath(3)) resolves `..` AFTER the link, as the kernel and Python's
    // os.path.realpath do; the JS `realpathSync` folds it lexically first.
    expect(fs.realpathSync.native(`${entryDir}/python3`), 'the CONTROL: the PATH entry resolves to the probed interpreter').toBe(PYTHON);
    plantTree();
    const r = LANES['deploy.sh']!(`${entryDir}:`);
    expect(r.code, r.stderr).toBe(0);
    const shebang = /^#!(\S+) -IS$/.exec(fs.readFileSync(entry(), 'utf8').split('\n')[0]!)?.[1];
    expect(shebang).toBeTruthy();
    expect(fs.realpathSync.native(shebang!), `the shebang ${shebang} names a different file from the one probed`).toBe(PYTHON);
    expect(shebang, 'the shim the lexical fold names').not.toBe(path.join(t, 'bin', 'python3'));
  }, 60_000);

  // PLATFORM-ONLY: the input cannot exist on macOS. APFS refuses to create a
  // directory whose name is not valid UTF-8 (EILSEQ), so no Darwin interpreter
  // path can carry the byte this row plants, and there is no Darwin arm to
  // contrast. The refusal it pins (`check_shebang_path`'s encodability test)
  // is the same code on both platforms; only the fixture is Linux-only.
  itLinux('F12 an interpreter path no shebang can encode is refused by check and by install, with the old pair untouched (Linux: APFS refuses a non-UTF-8 name)', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = [ident(entry()), ident(body())];
    plantTree({ ccd: '\n# v2\n' });
    // A directory whose name is not UTF-8, reached through a plain-named link,
    // so the venv's interpreter resolves to a path Python can only hold with
    // surrogateescape.
    const raw = Buffer.concat([Buffer.from(path.join(home, 'py')), Buffer.from([0xff])]);
    fs.mkdirSync(raw);
    fs.symlinkSync(raw, path.join(home, 'pylink'));
    const venv = path.join(home, 'pylink', 'v');
    const mk = spawnSync(PYTHON, ['-m', 'venv', '--copies', '--without-pip', venv], { encoding: 'utf8' });
    expect(mk.status, mk.stderr).toBe(0);
    const vpy = path.join(venv, 'bin', 'python3');
    const c = helper(['check'], vpy);
    expect(c.code, `check: ${c.stdout}${c.stderr}`).toBe(1);
    expect(c.stderr).toMatch(/cannot be encoded into a shebang/);
    const r = helper(['install', tree(), home], vpy);
    expect(r.code, r.stderr).toBe(1);
    expect(r.stderr).toMatch(/cannot be encoded into a shebang/);
    expect([ident(entry()), ident(body())], 'a file moved').toEqual(before);
    assertNoLeftovers();
  }, 120_000);
});

// ---- C5h: the docs redactor is part of the library half (D-7077, OA-C11 (a); D-7128; design note §4.3) ----
// The installer publishes `shared/redact.mjs` and `shared/redact-cli.mjs` into `shared/` beside the body, staged in their own
// slots (`.ccd.ccrc-stage.<pid>.1` and `.2`, so the second never unlinks the first), renamed before the library and the body,
// and renders each one's digest into the body from exactly one placeholder line.
describe('the second library, lib/train-proof.sh: published, pinned and refused exactly as the first (D-7463)', () => {
  it('a fresh install publishes it after the first library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/disk-retention.sh')).toBeGreaterThan(-1);
    expect(at('lib/train-proof.sh'), 'after the first library').toBeGreaterThan(at('lib/disk-retention.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/train-proof.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(trainLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(trainLib());
    fs.chmodSync(trainLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/train-proof\.sh: mode repaired to 644/);
    expect(ident(trainLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ train: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_TRAIN_SHA256=.*$/gm)).toEqual([`__CCD_LIB_TRAIN_SHA256=${sha(trainLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_TRAIN_SHA256=.*$/m, '__CCD_LIB_TRAIN_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, trainPin] of [
    ['no train pin line at all', (): string => '# no pin'],
    ['two train pin placeholders', (): string => '__CCD_LIB_TRAIN_SHA256=stamp-at-install\n__CCD_LIB_TRAIN_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_TRAIN_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ trainPin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/train-proof\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a train-proof library with ${shape} is refused before anything is created`, () => {
      plantTree({ train: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/train-proof.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the third library, lib/delegation-lease.sh: published, pinned and refused exactly as the second (wave 5)', () => {
  it('a fresh install publishes it after the second library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/train-proof.sh')).toBeGreaterThan(-1);
    expect(at('lib/delegation-lease.sh'), 'after the second library').toBeGreaterThan(at('lib/train-proof.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/delegation-lease.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(leaseLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(leaseLib());
    fs.chmodSync(leaseLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/delegation-lease\.sh: mode repaired to 644/);
    expect(ident(leaseLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ lease: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_LEASE_SHA256=.*$/gm)).toEqual([`__CCD_LIB_LEASE_SHA256=${sha(leaseLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_LEASE_SHA256=.*$/m, '__CCD_LIB_LEASE_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, leasePin] of [
    ['no lease pin line at all', (): string => '# no pin'],
    ['two lease pin placeholders', (): string => '__CCD_LIB_LEASE_SHA256=stamp-at-install\n__CCD_LIB_LEASE_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_LEASE_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ leasePin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/delegation-lease\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a delegation-lease library with ${shape} is refused before anything is created`, () => {
      plantTree({ lease: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/delegation-lease.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the fourth library, lib/pool-set.sh: published, pinned and refused exactly as the third (the Overlord W1)', () => {
  it('a fresh install publishes it after the third library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/delegation-lease.sh')).toBeGreaterThan(-1);
    expect(at('lib/pool-set.sh'), 'after the third library').toBeGreaterThan(at('lib/delegation-lease.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/pool-set.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(poolsetLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(poolsetLib());
    fs.chmodSync(poolsetLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/pool-set\.sh: mode repaired to 644/);
    expect(ident(poolsetLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ poolset: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_POOLSET_SHA256=.*$/gm)).toEqual([`__CCD_LIB_POOLSET_SHA256=${sha(poolsetLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_POOLSET_SHA256=.*$/m, '__CCD_LIB_POOLSET_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, poolsetPin] of [
    ['no pool-set pin line at all', (): string => '# no pin'],
    ['two pool-set pin placeholders', (): string => '__CCD_LIB_POOLSET_SHA256=stamp-at-install\n__CCD_LIB_POOLSET_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_POOLSET_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ poolsetPin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/pool-set\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a pool-set library with ${shape} is refused before anything is created`, () => {
      plantTree({ poolset: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/pool-set.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the fourth library\'s staging slot (.3) is swept, and the stage pattern admits exactly slots 1 to 3 (the Overlord W1)', () => {
  it('a slot-3 staging file a killed run left in lib/ is swept by the next run', () => {
    plantTree();
    fs.mkdirSync(path.dirname(poolsetLib()), { recursive: true });
    const left = path.join(path.dirname(poolsetLib()), '.ccd.ccrc-stage.4242.3');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);
});

describe('the fifth library, lib/long-lived.sh: published, pinned and refused exactly as the fourth (the Overlord W1 ccd arms)', () => {
  it('a fresh install publishes it after the fourth library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/pool-set.sh')).toBeGreaterThan(-1);
    expect(at('lib/long-lived.sh'), 'after the fourth library').toBeGreaterThan(at('lib/pool-set.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/long-lived.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(longlivedLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(longlivedLib());
    fs.chmodSync(longlivedLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/long-lived\.sh: mode repaired to 644/);
    expect(ident(longlivedLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ longlived: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_LONGLIVED_SHA256=.*$/gm)).toEqual([`__CCD_LIB_LONGLIVED_SHA256=${sha(longlivedLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_LONGLIVED_SHA256=.*$/m, '__CCD_LIB_LONGLIVED_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, longlivedPin] of [
    ['no long-lived pin line at all', (): string => '# no pin'],
    ['two long-lived pin placeholders', (): string => '__CCD_LIB_LONGLIVED_SHA256=stamp-at-install\n__CCD_LIB_LONGLIVED_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_LONGLIVED_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ longlivedPin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/long-lived\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a long-lived library with ${shape} is refused before anything is created`, () => {
      plantTree({ longlived: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/long-lived.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the fifth to eighth libraries\' staging slots (.4, .5, .6, .7) are swept, and the stage pattern admits exactly slots 1 to 7 (the Overlord W1 ccd arms, the door process, the model-aliases reader, the private Node)', () => {
  it('a slot-4 staging file a killed run left in lib/ is swept by the next run', () => {
    plantTree();
    fs.mkdirSync(path.dirname(longlivedLib()), { recursive: true });
    const left = path.join(path.dirname(longlivedLib()), '.ccd.ccrc-stage.4242.4');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);

  it('a slot-5 staging file a killed run left in lib/ is swept by the next run', () => {
    plantTree();
    fs.mkdirSync(path.dirname(doorLib()), { recursive: true });
    const left = path.join(path.dirname(doorLib()), '.ccd.ccrc-stage.4242.5');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);

  it('a slot-6 staging file a killed run left in lib/ is swept by the next run', () => {
    plantTree();
    fs.mkdirSync(path.dirname(aliasesLib()), { recursive: true });
    const left = path.join(path.dirname(aliasesLib()), '.ccd.ccrc-stage.4242.6');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);

  it('a slot-7 staging file a killed run left in lib/ is swept by the next run', () => {
    plantTree();
    fs.mkdirSync(path.dirname(privatenodeLib()), { recursive: true });
    const left = path.join(path.dirname(privatenodeLib()), '.ccd.ccrc-stage.4242.7');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);
});

describe('the sixth library, lib/door.sh: published, pinned and refused exactly as the fifth (the Overlord door process)', () => {
  it('a fresh install publishes it after the fifth library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/long-lived.sh')).toBeGreaterThan(-1);
    expect(at('lib/door.sh'), 'after the fifth library').toBeGreaterThan(at('lib/long-lived.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/door.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(doorLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(doorLib());
    fs.chmodSync(doorLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/door\.sh: mode repaired to 644/);
    expect(ident(doorLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ door: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_DOOR_SHA256=.*$/gm)).toEqual([`__CCD_LIB_DOOR_SHA256=${sha(doorLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_DOOR_SHA256=.*$/m, '__CCD_LIB_DOOR_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, doorPin] of [
    ['no door pin line at all', (): string => '# no pin'],
    ['two door pin placeholders', (): string => '__CCD_LIB_DOOR_SHA256=stamp-at-install\n__CCD_LIB_DOOR_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_DOOR_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ doorPin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/door\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a door library with ${shape} is refused before anything is created`, () => {
      plantTree({ door: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/door.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the seventh library, lib/model-aliases.sh: published, pinned and refused exactly as the sixth (the model-class Anthropic arm)', () => {
  it('a fresh install publishes it after the sixth library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/door.sh')).toBeGreaterThan(-1);
    expect(at('lib/model-aliases.sh'), 'after the sixth library').toBeGreaterThan(at('lib/door.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/model-aliases.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(aliasesLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(aliasesLib());
    fs.chmodSync(aliasesLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/model-aliases\.sh: mode repaired to 644/);
    expect(ident(aliasesLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ aliases: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_ALIASES_SHA256=.*$/gm)).toEqual([`__CCD_LIB_ALIASES_SHA256=${sha(aliasesLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_ALIASES_SHA256=.*$/m, '__CCD_LIB_ALIASES_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, aliasesPin] of [
    ['no aliases pin line at all', (): string => '# no pin'],
    ['two aliases pin placeholders', (): string => '__CCD_LIB_ALIASES_SHA256=stamp-at-install\n__CCD_LIB_ALIASES_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_ALIASES_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ aliasesPin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/model-aliases\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`an aliases library with ${shape} is refused before anything is created`, () => {
      plantTree({ aliases: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/model-aliases.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the eighth library, lib/private-node.sh: published, pinned and refused exactly as the seventh (the private Node)', () => {
  it('a fresh install publishes it after the seventh library and before the body', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('lib/model-aliases.sh')).toBeGreaterThan(-1);
    expect(at('lib/private-node.sh'), 'after the seventh library').toBeGreaterThan(at('lib/model-aliases.sh'));
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('lib/private-node.sh'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('changed out of band, it is republished alone; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const [e, b, l] = [ident(entry()), ident(body()), ident(lib())];
    fs.appendFileSync(privatenodeLib(), '\n# edited on the box\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(r.stdout).toContain('library published');
    expect(r.stdout).not.toContain('body published');
    expect([ident(entry()), ident(body()), ident(lib())]).toEqual([e, b, l]);
    assertPair();
    const before = ident(privatenodeLib());
    fs.chmodSync(privatenodeLib(), 0o600);
    const m = helper(['install', tree(), home]);
    expect(m.code, m.stderr).toBe(0);
    expect(m.stdout).toMatch(/lib\/private-node\.sh: mode repaired to 644/);
    expect(ident(privatenodeLib())).toBe(before);
    assertPair();
  }, 60_000);

  it('its digest is rendered into the body\'s one pin line before the stamp, and a changed file needs no source edit', () => {
    plantTree({ privatenode: (l) => `${l}# a library edit\n` });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    const installed = fs.readFileSync(body(), 'utf8');
    expect(installed.match(/^__CCD_LIB_PRIVATENODE_SHA256=.*$/gm)).toEqual([`__CCD_LIB_PRIVATENODE_SHA256=${sha(privatenodeLib())}`]);
    expect(verifyMarker(installed)).toBe('ccrc-unmodified');
    expect(verifyMarker(installed.replace(/^__CCD_LIB_PRIVATENODE_SHA256=.*$/m, '__CCD_LIB_PRIVATENODE_SHA256=stamp-at-install')), 'the stamp covers the pin').toBe('ccrc-edited');
    assertPair();
  }, 60_000);

  for (const [what, privatenodePin] of [
    ['no private-node pin line at all', (): string => '# no pin'],
    ['two private-node pin placeholders', (): string => '__CCD_LIB_PRIVATENODE_SHA256=stamp-at-install\n__CCD_LIB_PRIVATENODE_SHA256=stamp-at-install'],
    ['a literal digest of another file', (): string => `__CCD_LIB_PRIVATENODE_SHA256=${'0'.repeat(64)}`],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree({ privatenodePin });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/ccd\/lib\/private-node\.sh is not the library .* pins/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  for (const [shape, edit] of [
    ['no trailing newline', (l: string) => l.replace(/\n+$/, '')],
    ['two trailing newlines', (l: string) => `${l}\n`],
    ['a NUL byte', (l: string) => `\0${l}`],
  ] as const) {
    it(`a private-node library with ${shape} is refused before anything is created`, () => {
      plantTree({ privatenode: edit });
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('ccd/lib/private-node.sh must end in exactly one newline and contain no NUL byte');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }
});

describe('the door program, door-process.mjs: published beside the body at 644, pinned from its installed bytes, refused when its pin is not one line (the Overlord door process)', () => {
  const pinLine = /^__CCD_DOOR_SHA256=([0-9a-f]{64})$/m;
  const bodyRenameFails = (t: string): string => {
    const at = '            os.replace(staged_body, body_dest)\n';
    if (!t.includes(at)) throw new Error('the installer has no body rename to hook');
    return t.replace(at, "            raise OSError(5, 'fixture: the body rename failed')\n");
  };

  it('a fresh install publishes it at 644 beside the body, not on PATH, and the body pins the INSTALLED bytes in the same run', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.lstatSync(doorProg()).isFile(), 'a regular file, not a link').toBe(true);
    expect(fs.statSync(doorProg()).mode & 0o777).toBe(0o644);
    expect(fs.readFileSync(doorProg()).equals(fs.readFileSync(path.join(tree(), 'ccd/door-process.mjs'))), 'the tree\'s bytes').toBe(true);
    expect(pinLine.exec(fs.readFileSync(body(), 'utf8'))?.[1], 'the body pins the installed file').toBe(sha(doorProg()));
    expect(fs.existsSync(path.join(home, '.local', 'bin', 'door-process.mjs')), 'not a launcher').toBe(false);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('door-process.mjs')).toBeGreaterThan(-1);
    expect(at('body published'), 'before the body that pins it').toBeGreaterThan(at('door-process.mjs'));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('a converged re-run moves nothing', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = [ident(doorProg()), ident(body()), ident(entry())];
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout).toContain('converged');
    expect([ident(doorProg()), ident(body()), ident(entry())]).toEqual(before);
  }, 60_000);

  it('changed in the tree, it is republished alone and the body is re-pinned to it; mode drift is repaired in place', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    fs.appendFileSync(path.join(tree(), 'ccd', 'door-process.mjs'), '// an edit in the tree\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(pinLine.exec(fs.readFileSync(body(), 'utf8'))?.[1]).toBe(sha(doorProg()));
    fs.chmodSync(doorProg(), 0o600);
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    expect(fs.statSync(doorProg()).mode & 0o777).toBe(0o644);
  }, 60_000);

  for (const [what, edit] of [
    ['no __CCD_DOOR_SHA256 placeholder', (b: string) => b.replace(/^__CCD_DOOR_SHA256=stamp-at-install$/m, '# no pin')],
    ['two __CCD_DOOR_SHA256 placeholders', (b: string) => b.replace(/^__CCD_DOOR_SHA256=stamp-at-install$/m, '__CCD_DOOR_SHA256=stamp-at-install\n__CCD_DOOR_SHA256=stamp-at-install')],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree();
      const f = path.join(tree(), path.relative(REPO, CCD));
      fs.writeFileSync(f, edit(fs.readFileSync(f, 'utf8')));
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toContain('__CCD_DOOR_SHA256=stamp-at-install');
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  it('a tree without the program is refused before anything is created', () => {
    plantTree();
    fs.rmSync(path.join(tree(), 'ccd', 'door-process.mjs'));
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(1);
    expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
  }, 60_000);

  it('a run that fails between the program and the body names the program among what was renamed', () => {
    plantTree({ installer: bodyRenameFails });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the library moved');
    expect(r.stderr).toMatch(/these were renamed: [^\n]*door-process\.mjs[^\n]*\n/);
    expect(r.stderr).toContain('ccd-door-process.mjs');
    expect(fs.existsSync(body())).toBe(false);
  }, 60_000);

  it('a program staging file a killed run left beside the body is swept by the next run', () => {
    plantTree();
    fs.mkdirSync(path.dirname(doorProg()), { recursive: true });
    const left = path.join(path.dirname(doorProg()), '.ccd.ccrc-stage.4242.1');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);
});

describe('the name decider, ccrc-second-names: published beside the body at 644 when the tree carries it, never pinned, optional (rebrand phase 3, install-decider-beside-body)', () => {
  const decider = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'ccrc-second-names');
  const treeDecider = (): string => path.join(tree(), 'ccd', 'ccrc-second-names');
  const plantWithDecider = (o: Parameters<typeof plantTree>[0] = {}): void => {
    plantTree(o);
    fs.copyFileSync(path.join(REPO, 'ccd', 'ccrc-second-names'), treeDecider());
  };
  const bodyRenameFails = (t: string): string => {
    const at = '            os.replace(staged_body, body_dest)\n';
    if (!t.includes(at)) throw new Error('the installer has no body rename to hook');
    return t.replace(at, "            raise OSError(5, 'fixture: the body rename failed')\n");
  };
  /** `ccd ensure nobody` through the installed launcher, with the box's ovd placed as our link: its remedy names ccd. */
  const remedy = (): string => {
    seedAccountsSh(home);
    const placed = ran(spawnSync('bash', [path.join(REPO, 'ccd', 'ccrc-second-names'), 'place', path.join(home, '.local', 'bin')], { encoding: 'utf8', env: env() }));
    expect(placed.code, placed.stderr).toBe(0);
    expect(fs.lstatSync(path.join(home, '.local', 'bin', 'ovd')).isSymbolicLink(), 'ovd is placed').toBe(true);
    return ran(spawnSync(entry(), ['ensure', 'nobody'], { encoding: 'utf8', env: ghContainedEnv(home, env(), { systemd: true, tmux: true }) })).stderr;
  };

  it('a tree carrying it: published at 644 beside the body, the tree\'s bytes, not on PATH, before the body, and no pin names it', () => {
    plantWithDecider();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.lstatSync(decider()).isFile(), 'a regular file, not a link').toBe(true);
    expect(fs.statSync(decider()).mode & 0o777).toBe(0o644);
    expect(fs.readFileSync(decider()).equals(fs.readFileSync(treeDecider())), 'the tree\'s bytes').toBe(true);
    expect(fs.existsSync(path.join(home, '.local', 'bin', 'ccrc-second-names')), 'not a launcher').toBe(false);
    const said = r.stdout.split('\n').filter((l) => / published at /.test(l));
    const at = (n: string): number => said.findIndex((l) => l.includes(n));
    expect(at('ccrc-second-names'), r.stdout).toBeGreaterThan(-1);
    expect(at('body published'), 'before the body').toBeGreaterThan(at('ccrc-second-names'));
    expect(fs.readFileSync(body(), 'utf8'), 'the body pins it nowhere').not.toContain(sha(decider()));
    assertPair();
    assertNoLeftovers();
  }, 60_000);

  it('the installed body asks it: with ovd our link, the remedy names ovd', () => {
    plantWithDecider();
    expect(helper(['install', tree(), home]).code).toBe(0);
    expect(remedy()).toContain('(run ovd start first)');
  }, 60_000);

  it('a tree without it places none, and the installed body keeps the old name though ovd is ours', () => {
    plantTree();
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(decider())).toBe(false);
    expect(r.stdout).not.toContain('ccrc-second-names');
    expect(remedy()).toContain('(run ccd start first)');
  }, 60_000);

  it('a converged re-run moves nothing; changed in the tree it is republished without re-pinning the body; a tree that drops it leaves the one standing', () => {
    plantWithDecider();
    expect(helper(['install', tree(), home]).code).toBe(0);
    const before = [ident(decider()), ident(body()), ident(entry())];
    const again = helper(['install', tree(), home]);
    expect(again.code, again.stderr).toBe(0);
    expect(again.stdout).toContain('converged');
    expect([ident(decider()), ident(body()), ident(entry())]).toEqual(before);
    fs.appendFileSync(treeDecider(), '# an edit in the tree\n');
    const pinned = fs.readFileSync(body());
    const edited = helper(['install', tree(), home]);
    expect(edited.code, edited.stderr).toBe(0);
    expect(fs.readFileSync(decider()).equals(fs.readFileSync(treeDecider()))).toBe(true);
    expect(fs.readFileSync(body()).equals(pinned), 'the body is not re-pinned for it').toBe(true);
    fs.rmSync(treeDecider());
    const dropped = helper(['install', tree(), home]);
    expect(dropped.code, dropped.stderr).toBe(0);
    expect(fs.readFileSync(decider(), 'utf8')).toContain('# an edit in the tree');
  }, 60_000);

  it('a decider staging file a killed run left beside the body is swept by the next run, which places the decider', () => {
    plantWithDecider();
    fs.mkdirSync(path.dirname(decider()), { recursive: true });
    const left = path.join(path.dirname(decider()), '.ccd.ccrc-stage.4242.2');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    // The sweep alone would pass above (the stage pattern admits slots 1 to 6 in every directory), so the case also
    // measures what the slot was for: the decider stands, with the tree's bytes (review 4877 A3).
    expect(fs.existsSync(decider()), 'the decider was placed').toBe(true);
    expect(fs.readFileSync(decider()).equals(fs.readFileSync(treeDecider())), 'the tree\'s bytes').toBe(true);
    assertNoLeftovers();
  }, 60_000);

  it('a run that fails after the decider moved names it among what was renamed, and says the backup carries it as ccd-second-names (review 4877 A4)', () => {
    plantWithDecider({ installer: bodyRenameFails });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the library moved');
    expect(r.stderr).toMatch(/these were renamed: [^\n]*ccrc-second-names[^\n]*\n/);
    expect(r.stderr).toContain('and the name decider as ccd-second-names)');
    expect(fs.existsSync(body())).toBe(false);
  }, 60_000);
});

describe('the docs redactor half: published beside the body, pinned, staged in slots (D-7077, D-7128)', () => {
  const shared = (f: string): string => path.join(home, '.local', 'libexec', 'ccrc', 'shared', f);
  const pinOf = (name: string): string | undefined => new RegExp(`^${name}=([0-9a-f]{64})$`, 'm').exec(fs.readFileSync(body(), 'utf8'))?.[1];
  const bodyRenameFails = (t: string): string => {
    const at = '            os.replace(staged_body, body_dest)\n';
    if (!t.includes(at)) throw new Error('the installer has no body rename to hook');
    return t.replace(at, "            raise OSError(5, 'fixture: the body rename failed')\n");
  };

  for (const [lane, run] of Object.entries(LANES)) {
    it(`${lane}: a fresh install publishes both files with their own bytes, pins each, and a re-run rewrites nothing`, () => {
      plantTree();
      const r = run();
      expect(r.code, r.stderr).toBe(0);
      for (const f of ['redact.mjs', 'redact-cli.mjs']) {
        expect(fs.lstatSync(shared(f)).isFile(), `shared/${f} is a regular file`).toBe(true);
        expect(fs.statSync(shared(f)).mode & 0o777).toBe(0o644);
        expect(fs.readFileSync(shared(f)).equals(fs.readFileSync(path.join(tree(), 'shared', f))), `shared/${f} carries its own bytes`).toBe(true);
      }
      expect(pinOf('__CCD_REDACT_SHA256'), 'the body pins the published redact.mjs').toBe(sha(shared('redact.mjs')));
      expect(pinOf('__CCD_REDACT_CLI_SHA256'), 'the body pins the published redact-cli.mjs').toBe(sha(shared('redact-cli.mjs')));
      // One `library published` line per file of the half, in its rename order, all before the body.
      const said = r.stdout.split('\n').filter((l) => l.includes('library published at'));
      expect(said.map((l) => /published at \S*\/libexec\/ccrc\/(\S+) /.exec(l)?.[1])).toEqual(['shared/redact.mjs', 'shared/redact-cli.mjs', 'door-process.mjs', 'lib/disk-retention.sh', 'lib/train-proof.sh', 'lib/delegation-lease.sh', 'lib/pool-set.sh', 'lib/long-lived.sh', 'lib/door.sh', 'lib/model-aliases.sh', 'lib/private-node.sh']);
      expect(r.stdout.indexOf('library published')).toBeLessThan(r.stdout.indexOf('body published'));
      assertPair();
      assertNoLeftovers();
      const before = [ident(shared('redact.mjs')), ident(shared('redact-cli.mjs'))];
      const again = run();
      expect(again.code, again.stderr).toBe(0);
      expect(again.stdout).toContain('converged');
      expect([ident(shared('redact.mjs')), ident(shared('redact-cli.mjs'))], 'a converged re-run moved a shared file').toEqual(before);
    }, 60_000);
  }

  for (const [what, pin] of [
    ['no __CCD_REDACT_SHA256 placeholder', (b: string) => b.replace(/^__CCD_REDACT_SHA256=stamp-at-install$/m, '# no pin')],
    ['two __CCD_REDACT_SHA256 placeholders', (b: string) => b.replace(/^__CCD_REDACT_SHA256=stamp-at-install$/m, '__CCD_REDACT_SHA256=stamp-at-install\n__CCD_REDACT_SHA256=stamp-at-install')],
    ['no __CCD_REDACT_CLI_SHA256 placeholder', (b: string) => b.replace(/^__CCD_REDACT_CLI_SHA256=stamp-at-install$/m, '# no pin')],
    ['a committed digest in place of the __CCD_REDACT_CLI_SHA256 placeholder', (b: string) => b.replace(/^__CCD_REDACT_CLI_SHA256=stamp-at-install$/m, `__CCD_REDACT_CLI_SHA256=${'0'.repeat(64)}`)],
  ] as const) {
    it(`a body with ${what} is refused before anything is created`, () => {
      plantTree();
      const f = path.join(tree(), path.relative(REPO, CCD));
      fs.writeFileSync(f, pin(fs.readFileSync(f, 'utf8')));
      const r = helper(['install', tree(), home]);
      expect(r.code, r.stderr).toBe(1);
      expect(r.stderr).toMatch(/line\(s\), not exactly one: the body pins the redactor it is installed with/);
      expect([fs.existsSync(path.join(home, '.local', 'libexec')), fs.existsSync(entry())]).toEqual([false, false]);
    }, 60_000);
  }

  it('a slot staging file a killed run left in shared/ is swept by the next run (D-7128)', () => {
    plantTree();
    fs.mkdirSync(path.dirname(shared('x')), { recursive: true });
    const left = shared('.ccd.ccrc-stage.4242.1');
    fs.writeFileSync(left, 'left by a killed run\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(0);
    expect(fs.existsSync(left), 'the slot file was swept').toBe(false);
    assertNoLeftovers();
  }, 60_000);

  it('a fresh install whose body rename fails after the half moved names every file of the half, and never says the body was renamed into place', () => {
    plantTree({ installer: bodyRenameFails });
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the library moved');
    expect(r.stderr).toContain('the library was renamed into place');
    expect(r.stderr).toContain('; of the library half, these were renamed: shared/redact.mjs, shared/redact-cli.mjs, door-process.mjs, lib/disk-retention.sh, lib/train-proof.sh, lib/delegation-lease.sh, lib/pool-set.sh, lib/long-lived.sh, lib/door.sh, lib/model-aliases.sh, lib/private-node.sh\n');
    expect(r.stderr).not.toContain('the body was renamed into place');
    expect(fs.existsSync(body())).toBe(false);
  }, 60_000);

  it('the same with only a shared file differing (the library already in place): the clause names only that file', () => {
    plantTree();
    expect(helper(['install', tree(), home]).code).toBe(0);
    plantTree({ installer: bodyRenameFails });
    fs.appendFileSync(path.join(tree(), 'shared', 'redact-cli.mjs'), '// a CLI edit in the tree\n');
    const r = helper(['install', tree(), home]);
    expect(r.code, r.stderr).toBe(2);
    expect(r.stderr).toContain('refused after the library moved');
    expect(r.stderr).toContain('; of the library half, these were renamed: shared/redact-cli.mjs\n');
    expect(r.stderr).not.toContain('the body was renamed into place');
  }, 60_000);
});
