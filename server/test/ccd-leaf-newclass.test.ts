// A fixture `.git` no longer keeps a whole temp root (temp-root cleanup spec §4.1, classes D and E; D-9258), and the
// stop's box half (spec §7, D-9259): a project admin record naming an entry D or E passed writes the latch, refuses the
// leaf, and while the latch stands D and E answer as before. The first describe block was the characterization of the
// answers before the change (commit 1); each case now pins the new answer. FIXTURE HOME only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-leaf-newclass-'); });
afterEach(() => { h.cleanup(); });

const ID = 'demo-soft-cove';
const rootOf = (): string => path.join(h.home, 'root');
const leafOf = (): string => path.join(rootOf(), ID);
const ask = (leaf: string, pre = ''): { rc: string; why: string } => {
  const [rc = '', why = ''] = h.sh(`${pre} _ws_leaf_checkouts "${leaf}"; rc=$?;`
    + ' printf \'%s\\x1f%s\' "$rc" "$_WS_CHECKOUTS_WHY"').split('\x1f');
  return { rc, why };
};
/** A `.git` FILE at `<leaf>/<rel>/.git` holding `gitdir: <spelling>`, whose target is not created. */
const gitfile = (rel: string, spelling: string): string => {
  const d = path.join(leafOf(), rel);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, '.git'), `gitdir: ${spelling}\n`);
  return d;
};

describe('the fixture shapes the kept roots hold now pass', () => {
  it('class D: a relative `gitdir: elsewhere` naming an absent place is the leaf’s own: 0', () => {
    gitfile('lift-in-check-x/vendor/pkg', 'elsewhere');
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('0');
  });

  it('class E: a DANGLING `.git` link is the leaf’s own: 0', () => {
    const d = path.join(leafOf(), 'repo-x', 'vendor', 'dangling-link');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(leafOf(), 'nowhere'), path.join(d, '.git'));
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('0');
  });

  it('class E: a `.git` link to a git directory INSIDE the leaf is the leaf’s own: 0', () => {
    const real = path.join(leafOf(), 'r');
    fs.mkdirSync(real, { recursive: true });
    h.git(real, 'init', '-q', '-b', 'main');
    const d = path.join(leafOf(), 'sticky', 'r');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(real, '.git'), path.join(d, '.git'));
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('0');
  });
});

describe('what still refuses or stays unmeasured', () => {
  it('a relative spelling that climbs with `..`, absent, refuses', () => {
    gitfile('x/side', '../demo2/.git/worktrees/side');
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
  });

  it('a relative spelling with a `.` segment, absent, refuses', () => {
    gitfile('x/side', './gone');
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
  });

  it('a `.git` link to a git directory OUTSIDE the leaf refuses', () => {
    const real = path.join(h.home, 'elsewhere');
    fs.mkdirSync(real, { recursive: true });
    h.git(real, 'init', '-q', '-b', 'main');
    const d = path.join(leafOf(), 'r');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(real, '.git'), path.join(d, '.git'));
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain('symbolic link');
  });

  it('a `.git` link to a FILE inside the leaf refuses: only a directory target is claimed', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    fs.writeFileSync(path.join(leafOf(), 'gitfile'), 'gitdir: /somewhere/else\n');
    const d = path.join(leafOf(), 'r');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(leafOf(), 'gitfile'), path.join(d, '.git'));
    const a = ask(leafOf());
    expect(a.rc, a.why).toBe('1');
  });
});

describe('the stop’s box half (spec §7)', () => {
  const LATCH = (): string => path.join(h.home, '.cc-sessions', 'leaf-newclass-stop');
  const remove = (): { rc: string; why: string } => {
    const [rc = '', why = ''] = h.sh(`_ws_leaf_remove "${rootOf()}" "${ID}"; rc=$?; printf '%s\\x1f%s' "$rc" "$_WS_LEAF_WHY"`).split('\x1f');
    return { rc, why };
  };
  /** A project whose worktree admin record names `<leaf>/<rel>/.git`, the contradiction the stop exists for. */
  const record = (rel: string): void => {
    const main = h.makeRepo('demo');
    const a = path.join(main, '.git', 'worktrees', 'w');
    fs.mkdirSync(a, { recursive: true });
    fs.writeFileSync(path.join(a, 'gitdir'), `${path.join(fs.realpathSync(rootOf()), ID, rel, '.git')}\n`);
  };

  it('CONTROL — no record names the entry: the leaf is removed, no latch', () => {
    gitfile('lift-in-check-x/vendor/pkg', 'elsewhere');
    h.makeRepo('demo');
    const a = remove();
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf())).toBe(false);
    expect(fs.existsSync(LATCH())).toBe(false);
  });

  it('a project admin record naming a class D entry: the latch is written, the leaf refused and standing', () => {
    gitfile('lift-in-check-x/vendor/pkg', 'elsewhere');
    record('lift-in-check-x/vendor/pkg');
    const a = remove();
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain('leaf-newclass-stop');
    expect(fs.existsSync(leafOf()), 'the leaf stands').toBe(true);
    expect(fs.readFileSync(LATCH(), 'utf8')).toContain('lift-in-check-x/vendor/pkg/.git');
  });

  it('while the latch stands, classes D and E answer as before: refused', () => {
    gitfile('lift-in-check-x/vendor/pkg', 'elsewhere');
    fs.mkdirSync(path.dirname(LATCH()), { recursive: true });
    fs.writeFileSync(LATCH(), '0 test\n');
    expect(ask(leafOf()).rc).toBe('1');
    fs.rmSync(path.join(leafOf(), 'lift-in-check-x'), { recursive: true });
    const d = path.join(leafOf(), 'dl');
    fs.mkdirSync(d, { recursive: true });
    fs.symlinkSync(path.join(leafOf(), 'nowhere'), path.join(d, '.git'));
    expect(ask(leafOf()).rc).toBe('1');
  });
});

describe('end to end: the temp root holding the fleet’s fixture is removed', () => {
  it('_ws_tmproot_remove takes a root whose only `.git` is `gitdir: elsewhere`', () => {
    const root = path.join(h.home, '.cc-tmp', ID);
    fs.mkdirSync(path.join(root, 'lift-in-check-x', 'vendor', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(root, 'lift-in-check-x', 'vendor', 'pkg', '.git'), 'gitdir: elsewhere\n');
    const [rc = '', why = ''] = h.sh(`_ws_tmproot_remove ${ID}; rc=$?; printf '%s\\x1f%s' "$rc" "$_WS_LEAF_WHY"`).split('\x1f');
    expect(rc, why).toBe('0');
    expect(fs.existsSync(root)).toBe(false);
  });
});
