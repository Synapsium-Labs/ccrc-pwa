// The removal helper rescues a leaf's scratch repositories first (temp-root cleanup spec §4.1.1, D-9254). Before
// `_ws_leaf_remove` removes a temp root, each repository in it holding history on none of its own remotes is rescued
// into the project's attic through the G3 rescue (`_ws_nested_rescue`), at `refs/ccrc/attic/<id>/tmproot/<run>/<pathhex>/`.
// It runs only when the caller names the project (`_WS_LEAF_RESCUE`) and `$REG/nested-rescue-live` stands; otherwise
// the removal is today's. Unborn and clean, pushed repositories are skipped; a rescue that fails, or too many, keeps the
// leaf. The reclaim tail and the collector both name the project. FIXTURE HOME only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { inheritedEnv } from './gitEnvStrip.js';
import { CHILD_ID, CHILD_RUN, childReclaimVerb, evalOf, makeChild } from './childReclaimFixture.js';
import { COL_ID, COL_RUN, collectToken, collectVerb, makeOrphan } from './wsCollectFixture.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-leaf-rescue-'); });
afterEach(() => { h.cleanup(); });

const ID = 'demo-calm-cove';
const RUN = '41';
const hex = (s: string): string => Buffer.from(s).toString('hex');
const MARKER = (): string => path.join(h.home, '.cc-sessions', 'nested-rescue-live');
const arm = (): void => { fs.writeFileSync(MARKER(), ''); };
const rootOf = (): string => path.join(h.home, 'root');
const leafOf = (): string => path.join(rootOf(), ID);

/** A repository at `<leaf>/<rel>` with `commits` commits on no remote and one untracked file. */
const plant = (leaf: string, rel: string, commits = 2): { dir: string; tip: string } => {
  const dir = path.join(leaf, rel);
  fs.mkdirSync(dir, { recursive: true });
  h.git(dir, 'init', '-q', '-b', 'main');
  for (let i = 1; i <= commits; i++) {
    fs.writeFileSync(path.join(dir, `f${i}.txt`), `work ${i}\n`);
    h.git(dir, 'add', `f${i}.txt`);
    h.git(dir, 'commit', '-q', '-m', `work ${i}`);
  }
  fs.writeFileSync(path.join(dir, 'untracked.txt'), 'not committed\n');
  return { dir, tip: commits > 0 ? h.git(dir, 'rev-parse', 'HEAD') : '' };
};
const remove = (main: string | null, pre = ''): { rc: string; why: string } => {
  const env = main === null ? '' : `_WS_LEAF_RESCUE='${main} ${ID} ${RUN}'`;
  const [rc = '', why = ''] = h.sh(`${pre} ${env} _ws_leaf_remove "${rootOf()}" "${ID}"; rc=$?;`
    + ' printf \'%s\\x1f%s\' "$rc" "$_WS_LEAF_WHY"').split('\x1f');
  return { rc, why };
};
const attic = (main: string, id = ID): string[] =>
  h.git(main, 'for-each-ref', '--format=%(refname)', `refs/ccrc/attic/${id}/`).split('\n').filter(Boolean);

describe('_ws_leaf_remove rescues before it removes', () => {
  it('a clone with history on no remote: its commits and its WIP land under the attic, then the leaf goes', () => {
    const main = h.makeRepo('demo');
    const r = plant(leafOf(), 'scratch/r');
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf()), 'the leaf').toBe(false);
    const base = `refs/ccrc/attic/${ID}/tmproot/${RUN}/${hex('scratch/r')}`;
    expect(h.git(main, 'rev-parse', `${base}/refs/heads/main`), 'the branch tip').toBe(r.tip);
    expect(h.git(main, 'rev-parse', `${base}/head`)).toBe(r.tip);
    const wip = h.git(main, 'rev-parse', `${base}/wip`);
    expect(h.git(main, 'ls-tree', '-r', '--name-only', wip).split('\n'), 'the untracked file is in the WIP').toContain('untracked.txt');
  }, 90_000);

  it('two repositories with one base name land apart: the attic path is the path in the leaf', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'a/pkg', 1);
    plant(leafOf(), 'b/pkg', 1);
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    const heads = attic(main).filter((r) => r.endsWith('/head'));
    expect(heads.sort()).toEqual([
      `refs/ccrc/attic/${ID}/tmproot/${RUN}/${hex('a/pkg')}/head`,
      `refs/ccrc/attic/${ID}/tmproot/${RUN}/${hex('b/pkg')}/head`,
    ]);
  }, 90_000);

  it('an UNBORN repository holds no history: nothing is rescued, and the leaf goes', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'fixture', 0);
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf())).toBe(false);
    expect(attic(main)).toEqual([]);
  }, 60_000);

  it('a clean clone whose every commit is on its remote: nothing is rescued, and the leaf goes', () => {
    const main = h.makeRepo('demo');
    h.makeRepo('up');
    fs.mkdirSync(leafOf(), { recursive: true });
    execFileSync('git', ['clone', '-q', path.join(h.home, 'origins', 'up.git'), path.join(leafOf(), 'clone')],
      { env: { ...inheritedEnv(), HOME: h.home } });
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf())).toBe(false);
    expect(attic(main)).toEqual([]);
  }, 60_000);

  it('CONTROL — without the marker, or with no project named, the removal is today’s: no ref, the leaf goes', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'scratch/r');
    expect(remove(main).rc).toBe('0');
    expect(attic(main)).toEqual([]);
    plant(leafOf(), 'scratch/r');
    arm();
    expect(remove(null).rc).toBe('0');
    expect(attic(main)).toEqual([]);
    expect(fs.existsSync(leafOf())).toBe(false);
  }, 90_000);

  it('a rescue that cannot be done (a shallow clone with a local commit) KEEPS the leaf: rc 1, the repository named', () => {
    const main = h.makeRepo('demo');
    const up = path.join(h.home, 'up2');
    plant(path.dirname(up), path.basename(up), 2);
    fs.mkdirSync(leafOf(), { recursive: true });
    const sh = path.join(leafOf(), 'shallow');
    execFileSync('git', ['clone', '-q', '--depth', '1', `file://${up}`, sh], { env: { ...inheritedEnv(), HOME: h.home } });
    fs.writeFileSync(path.join(sh, 'local.txt'), 'local\n');
    h.git(sh, 'add', 'local.txt');
    h.git(sh, 'commit', '-q', '-m', 'local');
    arm();
    const a = remove(main);
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain(fs.realpathSync(sh));
    expect(fs.existsSync(path.join(sh, 'local.txt')), 'the leaf and its clone stand').toBe(true);
  }, 90_000);

  it('more repositories to rescue than WS_LEAF_RESCUE_MAX keeps the leaf, unmeasured: rc 2', () => {
    const main = h.makeRepo('demo');
    plant(leafOf(), 'one', 1);
    plant(leafOf(), 'two', 1);
    arm();
    const a = remove(main, 'WS_LEAF_RESCUE_MAX=1;');
    expect(a.rc, a.why).toBe('2');
    expect(a.why).toContain('more than 1 repositor');
    expect(fs.existsSync(path.join(leafOf(), 'two')), 'nothing was removed').toBe(true);
  }, 90_000);
});

describe.skipIf(process.platform === 'darwin')('the reclaim tail names the project (off Darwin, where the tail removes the root)', () => {
  it('a reclaimed child’s temp root: its scratch clone lands under the attic, and the root is gone', () => {
    const c = makeChild(h);
    const root = path.join(h.home, '.cc-tmp', CHILD_ID);
    const r = plant(root, 'scratch/r');
    arm();
    const a = evalOf(h);
    expect(a.verdict, a.detail).toBe('reclaimable');
    const v = childReclaimVerb(h, a.token);
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(fs.existsSync(root), 'the temp root').toBe(false);
    expect(h.git(c.main, 'rev-parse', `refs/ccrc/attic/${CHILD_ID}/tmproot/${CHILD_RUN}/${hex('scratch/r')}/head`)).toBe(r.tip);
  }, 120_000);
});

describe.skipIf(process.platform !== 'linux')('the collector names the project from the tombstone', () => {
  const tomb = (project: string, childOf: number): void => {
    const d = path.join(h.home, '.cc-sessions', '.reaped');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, `${COL_ID}.json`), JSON.stringify({ id: COL_ID, project, childOf }));
  };
  it('a tombstone naming the witness’s run: the leaf’s clone lands under the attic before the leaf goes', () => {
    const main = h.makeRepo('demo');
    const o = makeOrphan(h);
    const r = plant(o.leaf, 'scratch/r');
    tomb('demo', COL_RUN);
    arm();
    const v = collectVerb(h, collectToken(h));
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(fs.existsSync(o.leaf)).toBe(false);
    expect(h.git(main, 'rev-parse', `refs/ccrc/attic/${COL_ID}/tmproot/${COL_RUN}/${hex('scratch/r')}/head`)).toBe(r.tip);
  }, 120_000);

  it('a tombstone of ANOTHER run names no project: the removal is today’s, no ref', () => {
    const main = h.makeRepo('demo');
    const o = makeOrphan(h);
    plant(o.leaf, 'scratch/r');
    tomb('demo', COL_RUN + 1);
    arm();
    const v = collectVerb(h, collectToken(h));
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(attic(main, COL_ID)).toEqual([]);
  }, 120_000);
});
