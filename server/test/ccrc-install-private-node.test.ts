// `ccrc install` and the private Node (effortless install wave 5, plan steps 3 and 4). Red-first tests for the install
// half: a box with no Node at all installs onto a private one, a box that does not opt in keeps what it runs, the
// `.node` record is in place before the flip, and the shim, the units and the kit file name the shim.
//
// The fixture private Node is `privateNodeFixture.ts`'s wrapper (a v22.x that is the host's Node underneath). Every Node
// the cases need is PRE-PLACED in `~/.ccrc/node`, and `NO_DIST` points the fetcher at a URL nothing answers, so a run
// that tried a download would fail by name: "nothing was fetched" is the run succeeding. (The install fixture's `curl`
// is a poison by design, and the fetcher itself is `private-node.test.ts`'s subject.)
//
// FIXTURE HOMEs only. Shared runner and box builders: `ccrc-installFixture.ts` (imported, not edited).
import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  freshBox, runInstall, pathWithout, treeRoot, versionDir, itInstalls, installBudgetMs, realPath, read, unitDir,
} from './ccrc-installFixture.js';
import {
  PN_PIN_VERSION, NO_DIST, plantPrivateNode, ensurePnFiles, nodeRan, npmRan, readDotNode, writeDotNode, nodeDir,
} from './privateNodeFixture.js';

/** A release-shaped stamp in the fixture checkout, so a run names its version directory (`v7.7.7`) instead of a random
 *  `unstamped-…` one: the cases that look at one version directory across two installs need a name they can predict. */
const NAME = 'v7.7.7';
function nameTheTree(home: string): void {
  writeFileSync(join(treeRoot(home), 'build.json'),
    `{"sha":"${'7'.repeat(40)}","ref":"release","builtAt":"2026-12-01T00:00:00Z","dirty":false,"version":"${NAME}"}\n`);
}

/** A box whose checkout carries the private-Node files (a held fixture list may not list them yet) and the pin's Node,
 *  pre-placed. */
function pnBox(prefix: string, opts: { place?: boolean } = {}): string {
  const home = freshBox(prefix);
  ensurePnFiles(treeRoot(home));
  nameTheTree(home);
  if (opts.place ?? true) plantPrivateNode(home, PN_PIN_VERSION);
  return home;
}

/** `pathWithout(home, 'node')` (every tool the verb shells out to, minus Node) plus the handful of coreutils the private-Node
 *  library and the fetcher's preflight read through (`sed` is the pin reader's), which that held list does not carry. A
 *  box with no Node still has them: the absence under test is Node alone. */
function noNodePath(home: string): string {
  const path = pathWithout(home, 'node');
  const d = join(home, 'no-node-bin');
  for (const b of ['sed', 'tar', 'tr', 'cut', 'sort', 'uniq', 'find', 'xargs', 'ls', 'wc', 'tail', 'id', 'uname', 'touch', 'dirname', 'sha256sum', 'shasum', 'od']) {
    if (existsSync(join(d, b))) continue;
    try { symlinkSync(realPath(b), join(d, b)); } catch { /* the tool is not on this platform */ }
  }
  return path;
}

const SHIM = (home: string): string => join(home, '.local', 'libexec', 'ccrc', 'ccrc-node');

describe('ccrc install --private-node: a box with no Node on PATH', () => {
  it('installs onto the private Node: npm ci runs on it, the tree names it, the units and the shim carry it', () => {
    // RED on main: `--private-node` is not a flag, and with no Node on PATH the install refuses ("node is required").
    const home = pnBox('ccrc-install-pn-nonode-');
    const r = runInstall(home, ['install', '--private-node'], { PATH: noNodePath(home), ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    // npm ran, on the private Node: its recorder (an `env node` shebang, so it can only start when the private bin was
    // first on PATH) names that Node, and the fixture's own `npm` stub never ran.
    const ran = npmRan(home);
    expect(ran.length, `the private npm never ran\n${r.stdout}`).toBeGreaterThan(0);
    expect(ran.every((c) => c.node === PN_PIN_VERSION), JSON.stringify(ran)).toBe(true);
    expect(ran.some((c) => c.cwd.endsWith('/server') && /^ci\b/.test(c.args))).toBe(true);
    expect(existsSync(join(home, 'npm-argv')), 'npm ci ran on the fixture stub, not on the private Node').toBe(false);
    // The tree and its link name the Node.
    expect(readDotNode(versionDir(home))).toBe(PN_PIN_VERSION);
    expect(readDotNode(join(home, 'ccrc'))).toBe(PN_PIN_VERSION);
    // Nothing was fetched: the Node was already in the store and the dist URL answers nothing.
    expect(existsSync(nodeDir(home, PN_PIN_VERSION))).toBe(true);
    // The sizing step (wave 2) ran its op on the private Node, so a first install with no Node on PATH is still sized
    // (wave 2's review, M5: CCRC_NODE had no writer, and the op degraded with exit 127).
    const sizing = nodeRan(home).filter((l) => l.includes('sizing-op.mjs'));
    expect(sizing.length, `the sizing op never ran on a private Node\n${nodeRan(home).join('\n')}`).toBeGreaterThan(0);
    expect(sizing.every((l) => l.startsWith(`${PN_PIN_VERSION} `)), sizing.join('\n')).toBe(true);
    expect(r.stdout).toMatch(/^install: sizing: written \S+ from this machine$/m);
    expect(r.stderr).not.toContain('install: sizing: could not write');
    // The shim is placed, executable by everyone who may run a unit.
    expect(statSync(SHIM(home)).mode & 0o777).toBe(0o755);
    // The installed unit names the shim, never `env node` (green on main for the unit's text: the shipped unit already
    // does; the case is red there for the run above).
    if (process.platform !== 'darwin') {
      const unit = read(unitDir(home, 'ccrc.service'));
      expect(unit).toMatch(/^ExecStart=%h\/\.local\/libexec\/ccrc\/ccrc-node \S+\/server\/dist\/server\/src\/index\.js$/m);
      expect(unit).not.toMatch(/^ExecStart=.*env node/m);
    }
    // One install, with no Node on PATH (every Node call goes through the wrapper): its own bound, not the one-install one.
  }, installBudgetMs(2));
});

describe('ccrc install --private-node: the install of a tree', () => {
  // ONE install, observed many ways (a `beforeAll`, not a describe-level run: the header of ccrc-installFixture.ts says
  // why a describe body must not install). `ln` is a recorder: at the flip (`_plat_ln_swap` stages `~/ccrc.new`) it
  // reads the incoming tree's `.node`, so "in place before the flip" is a measurement of the swap, not of the end state.
  let home = '';
  let run: ReturnType<typeof runInstall>;
  beforeAll(() => {
    home = pnBox('ccrc-install-pn-flip-');
    const ln = realPath('ln');
    run = runInstall(home, ['install', '--private-node'], { ...NO_DIST }, {
      stubs: {
        ln: '#!/bin/sh\n'
          // `_plat_ln_swap` stages the flip as `ln -sfn -- <target> ~/ccrc.new`: $3 is the target, $4 the staged link.
          + 'case "$4" in\n'
          + '  */ccrc.new)\n'
          + '    v=MISSING; [ -f "$3/.node" ] && IFS= read -r v < "$3/.node"\n'
          + '    printf \'%s %s\\n\' "$3" "$v" >> "$HOME/swap-saw" ;;\n'
          + 'esac\n'
          + `exec ${ln} "$@"\n`,
      },
    });
  }, installBudgetMs(1));

  it('ends 0 (the control: every case below reads this one run)', () => {
    expect(run.code, `stderr: ${run.stderr}\nstdout: ${run.stdout}`).toBe(0);
  });

  it('`.node` is written into the new tree BEFORE the flip: the swap sees the target already there', () => {
    // RED on main: no `.node` is ever written, so the recorder reads MISSING.
    const f = join(home, 'swap-saw');
    expect(existsSync(f), 'the flip was never observed (no `ln -sfn … ~/ccrc.new`)').toBe(true);
    const saw = read(f).split('\n').filter((l) => l !== '');
    expect(saw.length).toBeGreaterThan(0);
    for (const l of saw) expect(l.endsWith(` ${PN_PIN_VERSION}`), `at the swap: ${l}`).toBe(true);
  });

  it('the kit package\'s rendered .mcp.json names the shim by its absolute path', () => {
    // RED on main: the definition's `command` is the bare name `ccrc-node`, which only resolves with the shim's
    // directory on PATH; a Claude Code tool-server launch has no such PATH.
    const cur = read(join(home, '.cc-sessions', 'kit', 'ccrc', 'current')).trim();
    const mcp = JSON.parse(read(join(home, '.cc-sessions', 'kit', 'ccrc', cur, '.mcp.json'))) as {
      mcpServers: Record<string, { command: string }>;
    };
    expect(mcp.mcpServers['ccrc']?.command).toBe(SHIM(home));
  });
});

describe('ccrc install --private-node on an installed box: refused by name (review 5250 F5, coordinator call 3904)', () => {
  it('an installed box (its completed-install record) is refused with exit 2 and one line naming the update route; nothing is written', () => {
    // RED on febcf8f089: the flag is taken on any box, so this run installs, fetches nothing (the Node is pre-placed) and
    // switches the box onto the private Node: the install route the ruling removed (`update --private-node` is the one).
    const home = pnBox('ccrc-install-pn-installed-');
    mkdirSync(join(home, '.ccrc'), { recursive: true });
    writeFileSync(join(home, '.ccrc', 'installed'), `${'7'.repeat(40)}\n`);
    const r = runInstall(home, ['install', '--private-node'], { ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(2);
    const said = r.stderr.split('\n').filter((l) => l !== '');
    expect(said, r.stderr).toHaveLength(1);
    expect(said[0]).toMatch(/--private-node/);
    expect(said[0]).toMatch(/\bupdate --private-node\b/);
    expect(r.stdout, 'a step ran before the refusal').toBe('');
    expect(readDotNode(join(home, 'ccrc'))).toBeNull();
    expect(existsSync(join(home, 'ccrc-versions')), 'a tree was placed').toBe(false);
  }, installBudgetMs(1));
});

describe('ccrc install: no opt-in, no private Node', () => {
  itInstalls(1)('a plain install of a box with no private Node leaves none: no ~/.ccrc/node, no .node in any tree', () => {
    // A characterization of "an installed box keeps its Node" (green on main, and must stay green): the wave adds a
    // resolver at the top of ccrc, and none of it may write a record on a box that did not ask.
    const home = pnBox('ccrc-install-pn-plain-', { place: false });
    const r = runInstall(home, ['install'], { ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(existsSync(join(home, '.ccrc', 'node')), '~/.ccrc/node was made').toBe(false);
    expect(readDotNode(versionDir(home))).toBeNull();
    expect(readDotNode(join(home, 'ccrc'))).toBeNull();
  });

  itInstalls(1)('a stale .node a copy left in the target directory is removed when the box does not opt in', () => {
    // RED on main: nothing removes it, so the tree would run a private Node the box never chose. (A tree's `.node` is
    // the one record of which Node it runs; `rsync --delete` works inside the five subtrees only and never reaches it.)
    const home = pnBox('ccrc-install-pn-stale-', { place: false });
    const dest = join(home, 'ccrc-versions', NAME);
    mkdirSync(dest, { recursive: true });
    writeDotNode(dest, PN_PIN_VERSION);
    const r = runInstall(home, ['install'], { ...NO_DIST });
    expect(r.code, `stderr: ${r.stderr}\nstdout: ${r.stdout}`).toBe(0);
    expect(r.stdout).toContain(`placed ${NAME} at`);
    expect(readDotNode(dest), 'the stale .node is still in the new tree').toBeNull();
    expect(existsSync(join(home, '.ccrc', 'node'))).toBe(false);
  });
});

describe('ccrc install: an in-place reinstall (a green characterization, NOT red-first)', () => {
  // It passes on main today: the tree copy's `--delete` works inside the five subtrees only, so a `.node` and a
  // `bundle.json` at the version directory's top level survive a same-name reinstall. It pins that fact so a later
  // change to the copy cannot remove either file (plan step 4, last bullet).
  itInstalls(2)('keeps a top-level .node in the version directory, and drops a bundle.json the source does not carry (wave 6)', () => {
    const home = pnBox('ccrc-install-pn-inplace-');
    const first = runInstall(home, ['install'], { ...NO_DIST });
    expect(first.code, `stderr: ${first.stderr}\nstdout: ${first.stdout}`).toBe(0);
    const vdir = versionDir(home);
    writeDotNode(vdir, PN_PIN_VERSION);
    writeFileSync(join(vdir, 'bundle.json'), '{"fixture":"bundle"}\n');
    // The first run's closing GC pruned the pre-placed Node (no kept tree named it then, which is the prune's rule): place
    // it again, now that a tree names it, so the second run needs no download.
    plantPrivateNode(home, PN_PIN_VERSION);
    const second = runInstall(home, ['install'], { ...NO_DIST });
    expect(second.code, `stderr: ${second.stderr}\nstdout: ${second.stdout}`).toBe(0);
    expect(second.stdout).toMatch(new RegExp(`^install: tree: reinstalled ${NAME} in place`, 'm'));
    expect(readFileSync(join(vdir, '.node'), 'utf8')).toBe(`${PN_PIN_VERSION}\n`);
    // Wave 6 (the design's ruling): a source with no bundle.json removes a stale one, so a reinstall from the platform-free
    // tarball never leaves a bundle's record beside modules it did not bring. (The `.node` above stays.)
    expect(existsSync(join(vdir, 'bundle.json')), 'a stale bundle.json survived a source with none').toBe(false);
  });
});
