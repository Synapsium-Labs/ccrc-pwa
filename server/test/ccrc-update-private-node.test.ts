// `ccrc update`, `ccrc rollback`, the health gate's restore and `ccrc versions --prune` with the private Node
// (effortless install wave 5, plan step 4). Red-first tests: each case names the reason it is red on main.
//
// The staged tree is `fullTree` (the repository's own ccd/, shared/ and deploy/, so the staged spine is the REAL install),
// with two edits a case may ask for, followed by a fresh MANIFEST: the engines floor of `server/package.json` (a raised
// floor is how a release moves a tree off a Node that still has its major), and a recorder line at the top of the staged
// `ccd/ccrc` that logs the argv of an `install` run (the staged spine's argv is the interface `cmd_update` owns).
// The fixture private Nodes are `privateNodeFixture.ts`'s wrappers and every one a run needs is PRE-PLACED; `NO_DIST` makes
// any download fail by name, so "nothing was fetched" is the run succeeding.
//
// FIXTURE HOMEs only. Shared builders: `ccrc-updateFixture.ts` and `installTreeFixture.ts` (imported, not edited).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { assertNoRealTool } from './containedTools.js';
import { assertSpineFrontContained } from './codexLaneFixture.js';
import { join } from 'node:path';
import { scaled } from './timeScale.js';
import { itLinux } from './platformFixtures.js';
import { installBudgetMs } from './ccrc-installFixture.js';
import { installVersionedTree, keepDigest } from './installTreeFixture.js';
import {
  BASH, OLD_SHA, REPO, V1_SHA, V2_SHA, fileText, freshUpdateBox, fullTree, intentDoc, linkOf, localUrls, onKeptV1,
  packRelease, plantIntent, plantOldBox, replantDoctorStubs, rollbackRun, runUpdate, sourcedCcrc, stubTree, updateEnv,
  writeManifest, type Result,
} from './ccrc-updateFixture.js';
import {
  NO_DIST, PN_OLD_VERSION, PN_PIN_VERSION, ensurePnFiles, nodeRan, npmRan, plantPrivateNode, readDotNode,
  writeDotNode,
} from './privateNodeFixture.js';

/** The bounds of the cases that run a real update spine (effortless install wave 6, item 12c), taken from the install
 *  family's one formula (`installBudgetMs`, ccrc-installFixture.ts) as the update-phases cases take theirs. Measured through
 *  the test slice, seconds per case, medians of three runs (the middle run ran with the box at about eight times its load
 *  and is not a measurement; the medians are of the two quiet ones and the second quiet value sits beside it):
 *    one spine run, 12.6 to 13.3 s: F3 older spine 13.3; no node on PATH 12.9; doctor's remedy as printed 13.3; box with no
 *      private Node 13.0.                                          -> installBudgetMs(2), 45 s on Linux
 *    two spine runs, 23.0 to 26.1 s: the flag and a converged box 23.8 (23.0); the same major keeps the Node 26.1 (25.5).
 *                                                                  -> installBudgetMs(5), 90 s
 *    three spine runs, 34.4 to 36.0 s: rollback verified 36.0 (34.9), unsigned 35.2 (35.1); the health gate's restore 34.6
 *      (34.4).                                                     -> installBudgetMs(7), 120 s
 *  Hosted Linux runners take about 1.6 times the fleet box's figure (update-phases' note), and each bound is at least twice
 *  that, the same rule the update-phases bound states. The cases that run no spine (`--detach`, the two prune cases) keep
 *  their own bounds. */
const UPDATE_ONE_RUN_MS = installBudgetMs(2);
const UPDATE_TWO_RUNS_MS = installBudgetMs(5);
const UPDATE_THREE_RUNS_MS = installBudgetMs(7);

const ARGV_LOG = 'staged-spine-argv';
const NEWER = '22.99.0';
const RAISED_FLOOR = '22.22.0';

/** The staged tree of a release: `fullTree`, an optional raised engines floor, an optional recorder of the staged spine's
 *  install argv, and (`olderSpine`) a spine of a build that predates the flag: its `--private-node)` case arms are gone, so
 *  the capability probe finds none, and an install run with the flag refuses it as an unknown option. */
function stagedTree(home: string, version: string, sha: string,
  opts: { floor?: string; recordArgv?: boolean; olderSpine?: boolean } = {}): string {
  const tree = fullTree(home, { version, sha });
  ensurePnFiles(tree);
  rmSync(join(tree, 'MANIFEST'));
  if (opts.floor !== undefined) {
    const p = join(tree, 'server', 'package.json');
    const j = JSON.parse(fileText(p)) as { engines?: Record<string, string> };
    j.engines = { ...j.engines, node: `>=${opts.floor}` };
    writeFileSync(p, `${JSON.stringify(j, null, 2)}\n`);
  }
  if (opts.recordArgv === true || opts.olderSpine === true) {
    const p = join(tree, 'ccd', 'ccrc');
    const body = fileText(p);
    const nl = body.indexOf('\n') + 1;
    const record = `if [ "\${1:-}" = install ]; then printf '%s\\n' "$*" >> "$HOME/${ARGV_LOG}"; fi\n`;
    const refuse = opts.olderSpine === true
      ? 'case " $* " in *" --private-node "*) echo "ccrc: unknown option --private-node" >&2; exit 2 ;; esac\n'
      : '';
    const rest = opts.olderSpine === true ? body.slice(nl).replaceAll('--private-node)', '--private-nodX)') : body.slice(nl);
    writeFileSync(p, `${body.slice(0, nl)}${record}${refuse}${rest}`);
  }
  writeManifest(tree);
  return tree;
}

const spineArgv = (home: string): string[] => (existsSync(join(home, ARGV_LOG))
  ? readFileSync(join(home, ARGV_LOG), 'utf8').split('\n').filter((l) => l !== '') : []);
const storeVersions = (home: string): string[] => (existsSync(join(home, '.ccrc', 'node'))
  ? readdirSync(join(home, '.ccrc', 'node')).sort() : []);
const genAccounts = (home: string): string[] => nodeRan(home).filter((l) => l.includes('gen-accounts.mjs'));
/** The caller's environment naming a NEWER Node. It lives outside the store (`newer-node/`), so the prune that closes every
 *  update does not remove the Node a later step of the same case still runs. */
const newerBin = (home: string): string => join(home, 'newer-node', NEWER, 'bin');
const newerEnv = (home: string): NodeJS.ProcessEnv => ({
  CCRC_NODE: join(newerBin(home), 'node'), CCRC_NODE_PATH_PREFIX: `${newerBin(home)}:`,
});

/** A box on a kept v1.0.0 whose tree runs the private Node `PN_OLD_VERSION` (its `.node`, digest re-recorded so it still
 *  reads kept). `pin` also places the pin's Node (the one a raised floor moves a tree to); `newer` places a Node a caller's
 *  environment may name. The store holds exactly what is planted. */
function boxOnPrivateNode(prefix: string, opts: { pin: boolean; newer?: boolean }): { home: string; v1: string } {
  const home = onKeptV1(prefix);
  const v1 = join(home, 'ccrc-versions', 'v1.0.0');
  plantPrivateNode(home, PN_OLD_VERSION);
  if (opts.pin) plantPrivateNode(home, PN_PIN_VERSION);
  if (opts.newer === true) plantPrivateNode(home, NEWER, 'newer-node');
  writeDotNode(v1, PN_OLD_VERSION);
  keepDigest(v1, home);
  return { home, v1 };
}

describe('ccrc update --private-node: the flag and the staged spine\'s argv', () => {
  it('a box with no .node ends with one, the spine\'s argv carries the flag, and a converged box is moved by it alone (it implies --force)', () => {
    // RED on main: `update` has no `--private-node` (a usage refusal, exit 2), so no run happens at all.
    const home = freshUpdateBox('ccrc-update-pn-flag-');
    plantOldBox(home, { version: 'v0.9.0' });
    plantPrivateNode(home, PN_PIN_VERSION);
    packRelease(home, stagedTree(home, 'v1.0.0', V1_SHA, { recordArgv: true }), { tag: 'v1.0.0', latest: false });
    // The control, and "an installed box with no private Node keeps its Node": the same release without the flag.
    const plain = runUpdate(home, ['--to', 'v1.0.0'], { ...NO_DIST });
    expect(plain.code, `stderr: ${plain.stderr}\nstdout: ${plain.stdout}`).toBe(0);
    expect(spineArgv(home)).toHaveLength(1);
    expect(spineArgv(home)[0]).not.toContain('--private-node');
    expect(readDotNode(join(home, 'ccrc')), 'a plain update wrote a .node').toBeNull();
    expect(npmRan(home), 'a plain update ran the private npm').toEqual([]);
    // (The update's closing GC pruned the pre-placed Node, which no kept tree names: place it again for the next run.)
    plantPrivateNode(home, PN_PIN_VERSION);
    // Now the box is converged on v1.0.0; the flag alone must move it.
    const r = runUpdate(home, ['--to', 'v1.0.0', '--private-node'], { ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    const argv = spineArgv(home);
    expect(argv, 'the converged box was left alone: --private-node did not imply --force').toHaveLength(2);
    expect(argv[1]).toMatch(/(^| )install( .*)? --private-node( |$)/);
    expect(readDotNode(join(home, 'ccrc'))).toBe(PN_PIN_VERSION);
    const ran = npmRan(home);
    expect(ran.length, 'npm ci never ran on the private Node').toBeGreaterThan(0);
    expect(ran.every((c) => c.node === PN_PIN_VERSION)).toBe(true);
  }, UPDATE_TWO_RUNS_MS);

  it('a staged build that cannot take the flag is run without it, with one line saying so (review carry F3)', () => {
    // RED on main: the update refuses its own `--private-node` argument. (Once the flag exists the older spine, which
    // refuses an unknown option, is what a careless pass-through would break on.)
    const home = freshUpdateBox('ccrc-update-pn-older-');
    plantOldBox(home, { version: 'v0.9.0' });
    plantPrivateNode(home, PN_PIN_VERSION);
    packRelease(home, stagedTree(home, 'v1.0.0', V1_SHA, { olderSpine: true }), { tag: 'v1.0.0', latest: false });
    const r = runUpdate(home, ['--to', 'v1.0.0', '--private-node'], { ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    const said = `${r.stdout}\n${r.stderr}`.split('\n').filter((l) => l.includes('--private-node'));
    expect(said, 'exactly one line says the staged build cannot take the flag').toHaveLength(1);
    expect(said[0]).toMatch(/staged|release|build/i);
    expect(spineArgv(home)).toHaveLength(1);
    expect(spineArgv(home)[0]).not.toContain('--private-node');
    expect(readDotNode(join(home, 'ccrc'))).toBeNull();
    expect(npmRan(home)).toEqual([]);
  }, UPDATE_ONE_RUN_MS);

  itLinux('--detach carries the flag to the detached run', () => {
    // RED on main: `--private-node` is refused before the re-exec.
    const home = freshUpdateBox('ccrc-update-pn-detach-');
    plantOldBox(home, { version: 'v1.0.0' });
    const tree = stubTree(home, { version: 'v2.0.0' });
    packRelease(home, tree, { tag: 'v2.0.0' });
    const r = runUpdate(home, ['--detach', '--to', 'v2.0.0', '--private-node']);
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    const argv = readFileSync(join(home, 'systemd-run-argv'), 'utf8').trim();
    expect(argv).toMatch(/ccrc-detach update --to v2\.0\.0 .*--private-node( |$)/);
  }, scaled(60_000));
});

describe('ccrc update: which Node a new tree runs', () => {
  it('the same major at or above the floor keeps the tree\'s Node: .node unchanged, nothing fetched, and a converged box is not moved by the derived flag', () => {
    // RED on main: no `.node` is carried to the new tree at all (the new tree runs the system Node).
    const { home } = boxOnPrivateNode('ccrc-update-pn-keep-', { pin: false });
    packRelease(home, stagedTree(home, 'v2.0.0', V2_SHA, { recordArgv: true }), { tag: 'v2.0.0' });
    const r = runUpdate(home, [], { ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    const v2 = join(home, 'ccrc-versions', 'v2.0.0');
    expect(readDotNode(v2)).toBe(PN_OLD_VERSION);
    expect(storeVersions(home), 'a Node was fetched or placed').toEqual([PN_OLD_VERSION]);
    // The spine's argv carries the flag the tree's own `.node` implies.
    expect(spineArgv(home)).toHaveLength(1);
    expect(spineArgv(home)[0]).toMatch(/(^| )--private-node( |$)/);
    expect(npmRan(home).every((c) => c.node === PN_OLD_VERSION)).toBe(true);
    // A derived opt-in is not an explicit flag: the converged box stays where it is.
    const again = runUpdate(home, [], { ...NO_DIST });
    expect(again.code, `stderr: ${again.stderr}\nstdout: ${again.stdout}`).toBe(0);
    expect(spineArgv(home), 'the derived flag implied --force').toHaveLength(1);
  }, UPDATE_TWO_RUNS_MS);

  for (const form of ['verified', 'unsigned'] as const) {
    it(`a raised floor moves the new tree to the pin; a rollback returns to the old tree's Node and its spine runs on it, whatever the caller's CCRC_NODE (${form} flip-back form, review carry F4)`, () => {
      // RED on main: the new tree has no `.node`; and the kept tree's spine inherits the caller's CCRC_NODE.
      const { home, v1 } = boxOnPrivateNode(`ccrc-update-pn-roll-${form}-`, { pin: true, newer: true });
      packRelease(home, stagedTree(home, 'v2.0.0', V2_SHA, { floor: RAISED_FLOOR }), { tag: 'v2.0.0' });
      const up = runUpdate(home, [], { ...NO_DIST });
      expect(up.code, `stderr: ${up.stderr}\nstdout: ${up.stdout}`).toBe(0);
      const v2 = join(home, 'ccrc-versions', 'v2.0.0');
      expect(readDotNode(v2), 'a raised floor did not move the tree to the pin').toBe(PN_PIN_VERSION);
      expect(readDotNode(join(home, 'ccrc'))).toBe(PN_PIN_VERSION);
      const built = npmRan(home).filter((c) => c.cwd.includes('/v2.0.0/'));
      expect(built.length, 'npm ci of the new tree never ran on the private Node').toBeGreaterThan(0);
      expect(built.every((c) => c.node === PN_PIN_VERSION), JSON.stringify(built)).toBe(true);
      // The rollback, from a shell whose environment names a NEWER Node.
      if (form === 'unsigned') writeFileSync(join(v1, '.ccrc-installed'), `${V1_SHA}\nunsigned\n`);
      rmSync(join(home, 'private-node-ran'), { force: true });
      const back = rollbackRun(home, [], { ...NO_DIST, ...newerEnv(home) });
      expect(back.code, `stderr: ${back.stderr}\nstdout: ${back.stdout}`).toBe(0);
      expect(linkOf(home)).toBe(v1);
      expect(readDotNode(join(home, 'ccrc')), 'the rollback did not return to the old tree\'s Node').toBe(PN_OLD_VERSION);
      const ga = genAccounts(home);
      expect(ga.length, `the kept tree's spine never ran its accounts generator through a private Node\n${nodeRan(home).join('\n')}`).toBeGreaterThan(0);
      expect(ga.every((l) => l.startsWith(`${PN_OLD_VERSION} `)), `the kept spine ran on another Node:\n${ga.join('\n')}`).toBe(true);
      expect(storeVersions(home), 'a Node was fetched').toEqual([PN_OLD_VERSION, PN_PIN_VERSION]);
    }, UPDATE_THREE_RUNS_MS);
  }

  it('the health gate\'s restore returns to the old tree\'s Node with no download, and its spine runs on it', () => {
    // RED on main: as the rollback case, for the automatic restore's flip back.
    const { home, v1 } = boxOnPrivateNode('ccrc-update-pn-gate-', { pin: true, newer: true });
    packRelease(home, stagedTree(home, 'v2.0.0', V2_SHA, { floor: RAISED_FLOOR }), { tag: 'v2.0.0' });
    writeFileSync(join(home, 'fixture-health-deny'), 'v2.0.0\n');
    const r = runUpdate(home, [], { ...NO_DIST, ...newerEnv(home) });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(4);
    expect(r.stdout).toContain('update: arm 1: v1.0.0 is kept at $HOME/ccrc-versions/v1.0.0 — flipping back to it (no download)');
    expect(linkOf(home)).toBe(v1);
    expect(readDotNode(join(home, 'ccrc'))).toBe(PN_OLD_VERSION);
    const urls = localUrls(home);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => !u.startsWith(`local://${home}/releases/latest/download/`)), 'a download beyond the update\'s own').toEqual([]);
    expect(storeVersions(home), 'a Node was fetched').toEqual([PN_OLD_VERSION, PN_PIN_VERSION]);
    // The staged spine's early steps run on the caller's Node (a CCRC_NODE already in the environment wins, and the tree's
    // own Node is chosen at its `_inst_tree`, after the accounts step). The restore's spine is the kept tree's own: its
    // accounts generator, the last one that ran, runs on the old tree's Node, not the caller's.
    const ga = genAccounts(home);
    expect(ga.length, nodeRan(home).join('\n')).toBeGreaterThan(1);
    expect(ga[ga.length - 1], `the restore's spine did not run on the old tree's Node:\n${ga.join('\n')}`).toMatch(new RegExp(`^${PN_OLD_VERSION.replaceAll('.', '\\.')} `));
  }, UPDATE_THREE_RUNS_MS);
});

describe('ccrc versions --prune and the install arm of the GC keep every Node a kept tree names', () => {
  const REMOVED = '22.18.0'; // named by a tree the prune removes
  const NAMELESS = '22.17.2'; // named by no tree at all

  /** v3 (pointed at), v2 (previous) and v1 (prunable), each with its own `.node` and its Node in the store, plus a Node no
   *  tree names. A tree's `.node` goes in BEFORE its digest is re-recorded, so every tree still reads kept. */
  function prunableBox(prefix: string): string {
    const home = freshUpdateBox(prefix);
    const named: Array<[string, string]> = [['v3.0.0', PN_PIN_VERSION], ['v2.0.0', PN_OLD_VERSION], ['v1.0.0', REMOVED]];
    named.forEach(([n, node], i) => {
      const root = installVersionedTree(home, n, { link: i === 0, stamp: { sha: 'b'.repeat(40), version: n } });
      writeDotNode(root, node);
      keepDigest(root, home);
    });
    for (const v of [PN_PIN_VERSION, PN_OLD_VERSION, REMOVED, NAMELESS]) plantPrivateNode(home, v);
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'previous'), `v2.0.0\n${'c'.repeat(40)}\n`);
    writeFileSync(join(home, 'fixture-unit-state'), 'inactive\n');
    return home;
  }

  const KEPT = [PN_OLD_VERSION, PN_PIN_VERSION].sort();

  it('`versions --prune` removes a Node no kept tree names, and the Node of a tree it removes, and keeps the rest', () => {
    // RED on main: `--prune` removes trees only; the store keeps every Node forever.
    const home = prunableBox('ccrc-versions-pn-prune-');
    const env = { ...updateEnv(home), CCRC_VERSIONS_KEEP: '0' };
    replantDoctorStubs(home);
    const r = spawnSync(BASH, [join(REPO, 'ccd', 'ccrc'), 'versions', '--prune'], { env, encoding: 'utf8' });
    expect(r.status, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(readdirSync(join(home, 'ccrc-versions')).sort(), 'the prune removed the wrong trees').toEqual(['v2.0.0', 'v3.0.0']);
    expect(storeVersions(home)).toEqual(KEPT);
  });

  it('the install arm of the automatic GC does the same', () => {
    // RED on main: as above, through `_ver_gc install auto`.
    const home = prunableBox('ccrc-versions-pn-gc-');
    const a: Result = sourcedCcrc(home, 'CCRC_VERSIONS_KEEP=0; _ver_gc install auto; echo "rc=$?"');
    expect(a.stdout, a.stderr).toContain('rc=0');
    expect(readdirSync(join(home, 'ccrc-versions')).sort()).toEqual(['v2.0.0', 'v3.0.0']);
    expect(storeVersions(home)).toEqual(KEPT);
  });
});

/** `path` with every `node` taken out (review 5250 F2): each directory on it that holds one is replaced by a directory of
 *  links to everything else in it, in the same place. */
function pathWithNoNode(home: string, path: string): string {
  return path.split(':').map((dir, i) => {
    if (dir === '' || !existsSync(join(dir, 'node'))) return dir;
    const mirror = join(home, 'path-no-node', String(i));
    mkdirSync(mirror, { recursive: true });
    for (const f of readdirSync(dir)) {
      if (f !== 'node' && !existsSync(join(mirror, f))) symlinkSync(join(dir, f), join(mirror, f));
    }
    return mirror;
  }).join(':');
}

/** `runUpdate` for a box with no `node` anywhere on PATH (review 5250 F2): the same environment, guards and spawn, with the
 *  fixture's own `~/.local/bin/node` stub removed once the environment is built (`updateEnv` plants it on every call, so
 *  `runUpdate` cannot leave it out; it is the provenance verifier's seam, and a release with no bundle runs no verifier)
 *  and every other `node` taken off PATH. The fixture private Node then runs the host's Node by its path. */
function runUpdateNoNode(home: string, args: string[], extra: NodeJS.ProcessEnv): Result {
  mkdirSync(join(home, 'tmp'), { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...updateEnv(home), TMPDIR: join(home, 'tmp'), CCRC_RELEASE_BASE_URL: `local://${home}/releases`, ...extra,
  };
  replantDoctorStubs(home);
  rmSync(join(home, '.local', 'bin', 'node'), { force: true });
  env.PATH = pathWithNoNode(home, env.PATH ?? '');
  const still = spawnSync(BASH, ['-c', 'command -v node'], { env: { PATH: env.PATH }, encoding: 'utf8' });
  expect(still.status, `a node is still on PATH: ${still.stdout}`).not.toBe(0);
  assertSpineFrontContained(env, home);
  assertNoRealTool(env, home);
  const r = spawnSync(BASH, [join(REPO, 'ccd', 'ccrc'), 'update', ...args], { env, encoding: 'utf8' });
  return { code: r.status ?? -1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

describe('ccrc update --private-node on a box whose only Node is gone (review 5250 F2)', () => {
  it('with no node on PATH and a tree .node naming a Node not on disk, the update places the pin\'s Node first (the install\'s own preflight) and completes onto it', () => {
    // RED on febcf8f089: the update's tool probe asks `command -v node` before anything places a Node, and dies "node is
    // required by 'ccrc update'": doctor's remedy for this box could not run on it. The pin's Node is in the store already
    // (`NO_DIST` answers nothing), so the preflight's fetch finds it placed; the download itself is the fetcher's suite's.
    // The release has no provenance bundle (`--allow-unsigned`), so no verifier runs and the fixture's `node` stub, the
    // verifier's seam, is not needed: `runUpdateNoNode` deletes it once the environment is built, and the fixture private
    // Node then runs the host's Node directly.
    const home = freshUpdateBox('ccrc-update-pn-nonode-');
    plantOldBox(home, { version: 'v0.9.0' });
    writeDotNode(join(home, 'ccrc'), PN_OLD_VERSION);
    plantPrivateNode(home, PN_PIN_VERSION);
    packRelease(home, stagedTree(home, 'v1.0.0', V1_SHA), { tag: 'v1.0.0', latest: false, bundle: false });
    const r = runUpdateNoNode(home, ['--to', 'v1.0.0', '--private-node', '--allow-unsigned'],
      { ...NO_DIST, CCRC_NODE: '', CCRC_NODE_PATH_PREFIX: '' });
    expect(`${r.stdout}\n${r.stderr}`).not.toMatch(/node is required/);
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(readDotNode(join(home, 'ccrc'))).toBe(PN_PIN_VERSION);
    expect(nodeRan(home).length, 'the private Node never ran').toBeGreaterThan(0);
    expect(storeVersions(home)).toEqual([PN_PIN_VERSION]);
  }, UPDATE_ONE_RUN_MS);
});

describe('doctor\'s remedy for a private Node gone from disk, run as printed (review 5297 F1)', () => {
  itLinux('on a managed box that is converged, the remedy doctor prints reinstalls the running version and ends with the tree\'s Node on disk', () => {
    // RED on a440307cde: doctor printed `ccrc update --private-node --force`, with no target. A managed box at rest reads
    // `desired none` from its control plane, so that run dies "name one with --to" at target resolution and the tree's
    // `.node` still names a Node that is not on disk. The remedy is read from doctor's own node check (`_check_node`, run
    // from the box's tree), not written here, so the case runs whatever doctor prints. The staged release carries the box's
    // own sha and the completed-install record names it, so the box is converged: only the remedy's own words move it.
    // Managed means a projection in force, which any role reads; the role stays the install's default (`both`), so the
    // real spine never asks a fleet box's agent token, and the projection is issued at the real clock, not a frozen one.
    const home = freshUpdateBox('ccrc-update-pn-remedy-');
    plantOldBox(home, { version: 'v1.0.0' });
    writeFileSync(join(home, '.ccrc', 'installed'), `${OLD_SHA}\n`);
    const issued = Math.floor(Date.now() / 1000) - 60;
    plantIntent(home, intentDoc({ issued: String(issued), desired: 'none', desiredStable: 'none' }));
    writeDotNode(join(home, 'ccrc'), PN_OLD_VERSION);
    plantPrivateNode(home, PN_PIN_VERSION);
    mkdirSync(join(home, 'ccrc', 'ccd'), { recursive: true });   // doctor finds its tree as its own directory's parent
    packRelease(home, stagedTree(home, 'v1.0.0', OLD_SHA), { tag: 'v1.0.0', latest: false });
    const doc = sourcedCcrc(home,
      `CCRC_HERE="$HOME/ccrc/ccd"; . "${join(REPO, 'ccd', 'ccrc-doctor-checks')}"; _check_node`);
    expect(doc.stdout, doc.stderr).toMatch(/^FAIL node: .*not on disk/m);
    const remedy = /^ {2}remedy: place the tree's Node again: ccrc update( .*)$/m.exec(doc.stdout);
    expect(remedy, `doctor printed no update remedy: ${doc.stdout}`).not.toBeNull();
    const args = (remedy?.[1] ?? '').trim().split(/ +/);
    const r = runUpdate(home, args, { ...NO_DIST });
    expect(r.stderr).not.toMatch(/name one with --to/);
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(readDotNode(join(home, 'ccrc'))).toBe(PN_PIN_VERSION);
    // (No `existsSync` of the pin's `bin/node` here: this case plants it above, so it is true before the update runs. The
    // evidence is `.node` above, which named PN_OLD_VERSION, a Node that is on no disk, and names the pin's Node only
    // after the update; that a fetch places a Node is the fetcher's own suite's, `private-node.test.ts`.)
    expect(args.join(' '), 'the remedy names the version this box runs').toContain('--to v1.0.0');
  }, UPDATE_ONE_RUN_MS);
});

describe('ccrc update: an installed box with no private Node keeps its Node (plan step 4; review 5250 F6)', () => {
  it('after the update spine ~/.ccrc/node does not exist, no tree has a .node, and the server unit resolves through env node', () => {
    // A characterization of D8 and D12 on the update path, as the plan words it (green on febcf8f089, whose update writes
    // no record on a box that did not ask): it reds when an update without the flag, on a box with no `.node`, leaves a
    // private-Node record or a unit that runs anything but the PATH node.
    const home = freshUpdateBox('ccrc-update-pn-keeps-');
    plantOldBox(home, { version: 'v0.9.0' });
    packRelease(home, stagedTree(home, 'v1.0.0', V1_SHA), { tag: 'v1.0.0', latest: false });
    const r = runUpdate(home, ['--to', 'v1.0.0'], { ...NO_DIST, CCRC_NODE: '', CCRC_NODE_PATH_PREFIX: '' });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(existsSync(join(home, '.ccrc', 'node')), '~/.ccrc/node was made').toBe(false);
    const trees = readdirSync(join(home, 'ccrc-versions'));
    expect(trees.length).toBeGreaterThan(0);
    for (const t of trees) expect(readDotNode(join(home, 'ccrc-versions', t)), `${t} has a .node`).toBeNull();
    expect(readDotNode(join(home, 'ccrc'))).toBeNull();
    if (process.platform !== 'darwin') {
      expect(fileText(join(home, '.config', 'systemd', 'user', 'ccrc.service')))
        .toMatch(/^ExecStart=%h\/\.local\/libexec\/ccrc\/ccrc-node \S+\/server\/dist\/server\/src\/index\.js$/m);
    }
    // The shim the unit names: with no `.node` it answers the node `env node` finds on PATH, never one in the store.
    const shim = join(home, '.local', 'libexec', 'ccrc', 'ccrc-node');
    const env = { HOME: home, PATH: process.env.PATH ?? '' };
    const which = spawnSync('/bin/sh', [shim, '--ccrc-which'], { env, encoding: 'utf8' });
    const onPath = spawnSync('/bin/sh', ['-c', 'command -v node'], { env, encoding: 'utf8' });
    expect(which.status, which.stderr).toBe(0);
    expect(which.stdout.trim()).toBe(onPath.stdout.trim());
    expect(which.stdout).not.toContain(join(home, '.ccrc', 'node'));
  }, UPDATE_ONE_RUN_MS);
});
