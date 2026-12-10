// Unreadable folders in a temp root (temp-root cleanup spec 2026-12-02 §4.1, "Unreadable folders"). A session can
// leave a directory it made unreadable (a mode-000 fixture of a permission test), and every walk of its root then
// stopped `unmeasured` ("could not read all of"), so the root stayed for ever. Two halves:
// - `_ws_leaf_remove` UNLOCKS the directories under its leaf that this uid owns (`u+rx`, owner bits only, never a
//   file) after its identity checks and before its checkout question, so the question sees the whole leaf;
// - the collector's audit reads such a directory as OPAQUE (`_WS_WALK_OPAQUE`) when this uid cannot SEARCH it: its own
//   entry and ctime count, nothing under it is walked and nothing is changed, and the removal helper asks again with full
//   sight in the slot. One it can search but not list stays unmeasured: a writer can still reach a name under it, and a
//   change there would never reach the opaque directory's own ctime, so the idle walk could not see it (D-TBD-trc-opaque-search).
// A directory another uid owns is never unlocked and stays unmeasured, as before. FIXTURE HOME only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { COL_ID, collectToken, collectVerb, docOf, makeOrphan, origOf } from './wsCollectFixture.js';
import { CHILD_ID, childReclaimVerb, evalOf, makeChild } from './childReclaimFixture.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-leaf-unreadable-'); });
afterEach(() => {
  try { execFileSync('chmod', ['-R', 'u+rwx', h.home], { stdio: 'ignore' }); } catch { /* the cleanup says */ }
  h.cleanup();
});

const ID = 'demo-quiet-basin';
const ROOT_USER = process.getuid?.() === 0;
const LINUX = process.platform === 'linux';
const UID = String(process.getuid?.() ?? '');
const rootOf = (): string => path.join(h.home, 'root');
const leafOf = (): string => path.join(rootOf(), ID);
const modeOf = (p: string): string => (fs.lstatSync(p).mode & 0o777).toString(8);

/** `<leaf>/locked`, mode 000, holding `inner`, mode 000, holding a file: no walk reads either until they are unlocked. */
const lockIn = (leaf: string, fileMode = 0o644): string => {
  const locked = path.join(leaf, 'locked');
  fs.mkdirSync(path.join(locked, 'inner'), { recursive: true });
  fs.writeFileSync(path.join(locked, 'inner', 'x'), 'x');
  fs.chmodSync(path.join(locked, 'inner', 'x'), fileMode);
  fs.chmodSync(path.join(locked, 'inner'), 0o000);
  fs.chmodSync(locked, 0o000);
  return locked;
};
/** A `.git` file naming an existing directory outside the leaf with no back-link: a checkout git records elsewhere. */
const foreignGit = (dir: string): void => {
  const elsewhere = path.join(h.home, 'elsewhere');
  fs.mkdirSync(elsewhere, { recursive: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.git'), `gitdir: ${elsewhere}\n`);
  fs.writeFileSync(path.join(dir, 'precious.txt'), 'another session’s work\n');
};
const remove = (pre = ''): { rc: string; why: string } => {
  const [rc = '', why = ''] = h.sh(`${pre} _ws_leaf_remove "${rootOf()}" "${ID}"; rc=$?;`
    + ' printf \'%s\\x1f%s\' "$rc" "$_WS_LEAF_WHY"').split('\x1f');
  return { rc, why };
};
const ask = (leaf: string, pre = ''): { rc: string; why: string } => {
  const [rc = '', why = ''] = h.sh(`${pre} _ws_leaf_checkouts "${leaf}"; rc=$?;`
    + ' printf \'%s\\x1f%s\' "$rc" "$_WS_CHECKOUTS_WHY"').split('\x1f');
  return { rc, why };
};
/** `_plat_timeout`, kept as `_real_plat_timeout`, and a wrapper: `body` runs first with the call's words in "$*". */
const wrapTimeout = (body: string): string =>
  'eval "$(declare -f _plat_timeout | sed \'1s/_plat_timeout/_real_plat_timeout/\')";'
  + ` _plat_timeout() { ${body} _real_plat_timeout "$@"; };`;
/** Records every bounded `find` whose words hold `needle` in `$HOME/finds`, then runs it. */
const recordFinds = (needle: string): string =>
  wrapTimeout(`[[ " $* " == *" find "*"${needle}"* ]] && printf '%s\\n' "$*" >> "$HOME/finds";`);
const finds = (): string[] => {
  const f = path.join(h.home, 'finds');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean) : [];
};

describe('_ws_leaf_remove unlocks this uid’s directories before its checkout question', () => {
  it.skipIf(ROOT_USER)('a leaf holding nested mode-000 directories of this uid is removed, proven', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    fs.writeFileSync(path.join(leafOf(), 'scratch.txt'), 's');
    lockIn(leafOf());
    const control = ask(leafOf());
    expect(control.rc, 'the CONTROL: the walk alone cannot read the leaf').toBe('2');
    expect(control.why).toContain('could not read all of');
    const a = remove();
    expect(a.rc, a.why).toBe('0');
    expect(fs.existsSync(leafOf()), 'the leaf').toBe(false);
  }, 60_000);

  it.skipIf(ROOT_USER)('the unlock is the directories’ owner read and search bits alone: a REFUSED leaf keeps its files’ modes and its directories’ write bits', () => {
    const locked = lockIn(leafOf(), 0o000);
    fs.mkdirSync(path.join(leafOf(), 'ro'));
    fs.chmodSync(path.join(leafOf(), 'ro'), 0o500);
    foreignGit(path.join(leafOf(), 'wt'));
    const a = remove();
    expect(a.rc, a.why).toBe('1');
    expect(a.why).toContain(`${fs.realpathSync(leafOf())}/wt/.git`);
    expect(modeOf(locked), 'unlocked: read and search, no write').toBe('500');
    expect(modeOf(path.join(locked, 'inner')), 'unlocked below it too, before it was entered').toBe('500');
    expect(modeOf(path.join(locked, 'inner', 'x')), 'a file is never touched before the question').toBe('0');
    expect(modeOf(path.join(leafOf(), 'ro')), 'a readable directory is not touched').toBe('500');
    expect(fs.readFileSync(path.join(leafOf(), 'wt', 'precious.txt'), 'utf8')).toContain('work');
  }, 60_000);

  it('the unlock is bounded: no link followed, one file system, directories this uid owns, owner bits only', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    const leaf = fs.realpathSync(leafOf());
    const a = remove(recordFinds('chmod u+rx'));
    expect(a.rc, a.why).toBe('0');
    expect(finds(), 'one unlock pass over the leaf').toHaveLength(1);
    expect(finds()[0]).toContain(`find -P ${leaf} -xdev -type d -user ${UID} ! -perm -u=rx -exec chmod u+rx {} ;`);
  }, 60_000);

  it('an unlock that does not finish in time is unmeasured, and nothing is removed', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    fs.writeFileSync(path.join(leafOf(), 'keep'), 'k');
    const a = remove(wrapTimeout('[[ " $* " == *" find "*" -exec chmod u+rx "* ]] && return 124;'));
    expect(a.rc, a.why).toBe('2');
    expect(a.why).toContain('could not be unlocked');
    expect(fs.existsSync(path.join(leafOf(), 'keep'))).toBe(true);
  }, 60_000);
});

describe('the collector’s opaque read (`_WS_WALK_OPAQUE`)', () => {
  it.skipIf(ROOT_USER)('the checkout question prunes a directory this uid cannot read, and changes nothing', () => {
    const locked = lockIn(leafOf());
    expect(ask(leafOf()).rc, 'the CONTROL: without the opaque read, unmeasured').toBe('2');
    const a = ask(leafOf(), '_WS_WALK_OPAQUE=1');
    expect(a.rc, a.why).toBe('0');
    expect(modeOf(locked), 'nothing was made readable').toBe('0');
  }, 60_000);

  it.skipIf(ROOT_USER)('what it can read it still asks: a foreign checkout beside the opaque directory refuses', () => {
    lockIn(leafOf());
    foreignGit(path.join(leafOf(), 'wt'));
    expect(ask(leafOf(), '_WS_WALK_OPAQUE=1').rc).toBe('1');
  }, 60_000);

  it.skipIf(ROOT_USER)('a directory this uid can search but not list is not opaque: the question stays unmeasured', () => {
    // A name under it is still reachable, so what stands there was never seen (D-TBD-trc-opaque-search).
    const listless = path.join(leafOf(), 'listless');
    fs.mkdirSync(path.join(listless, 'inner'), { recursive: true });
    fs.chmodSync(listless, 0o300);
    const a = ask(leafOf(), '_WS_WALK_OPAQUE=1');
    expect(a.rc, a.why).toBe('2');
    expect(a.why).toContain('could not read all of');
    expect(modeOf(listless), 'nothing was changed').toBe('300');
  }, 60_000);

  it('only a directory this uid owns is opaque: the walks name the uid', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    ask(leafOf(), `${recordFinds('-name .git')} _WS_WALK_OPAQUE=1`);
    expect(finds()).toHaveLength(1);
    expect(finds()[0]).toContain(`-mindepth 1 -type d -user ${UID} ! -perm -u=x -prune -o -name .git -print0`);
  }, 60_000);
});

describe.skipIf(!LINUX)('the collector’s idle walk reads an unreadable directory of this uid as opaque', () => {
  const walk = (leaf: string, pre = ''): { rc: string; count: string; why: string } => {
    const [rc = '', count = '', why = ''] = h.sh(`${pre} _ws_collect_idle '${leaf}'; rc=$?;`
      + ' printf \'%s\\x1f%s\\x1f%s\' "$rc" "$_WS_IDLE_COUNT" "$_WS_IDLE_WHY"').split('\x1f');
    return { rc, count, why };
  };
  it.skipIf(ROOT_USER)('its own entry counts, nothing under it is walked, and nothing is changed', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    const locked = lockIn(leafOf());
    expect(walk(leafOf()), 'the CONTROL: without the opaque read, unreadable').toMatchObject({ rc: '2', why: 'unreadable' });
    expect(walk(leafOf(), '_WS_WALK_OPAQUE=1'), 'the leaf and locked').toMatchObject({ rc: '0', count: '2' });
    expect(modeOf(locked)).toBe('0');
  }, 60_000);

  it.skipIf(ROOT_USER)('a directory this uid can search but not list is not opaque: a write under it would be unseen, so unreadable', () => {
    // `echo > listless/inner/f` needs search alone and stamps no ctime on `listless` (D-TBD-trc-opaque-search).
    const listless = path.join(leafOf(), 'listless');
    fs.mkdirSync(path.join(listless, 'inner'), { recursive: true });
    fs.chmodSync(listless, 0o100);
    expect(walk(leafOf(), '_WS_WALK_OPAQUE=1')).toMatchObject({ rc: '2', why: 'unreadable' });
    expect(modeOf(listless)).toBe('100');
  }, 60_000);

  it('the walk names the uid', () => {
    fs.mkdirSync(leafOf(), { recursive: true });
    walk(leafOf(), `${recordFinds('%C@')} _WS_WALK_OPAQUE=1`);
    expect(finds()).toHaveLength(1);
    expect(finds()[0]).toContain(`-xdev -type d -user ${UID} ! -perm -u=x -prune -printf %C@\\n -o -printf %C@\\n`);
  }, 60_000);
});

describe.skipIf(!LINUX || ROOT_USER)('the collector takes a root holding an unreadable directory of this uid', () => {
  it('the audit mints a token without changing a mode, and the verb removes the leaf', () => {
    const o = makeOrphan(h);
    const locked = lockIn(o.leaf);
    const token = collectToken(h);
    expect(modeOf(locked), 'the audit changes no mode').toBe('0');
    const v = collectVerb(h, token);
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(docOf(v.stdout)).toMatchObject({ collected: COL_ID });
    expect(fs.existsSync(o.leaf)).toBe(false);
  }, 120_000);

  it('a foreign checkout hidden in the opaque directory is seen in the slot: moved back, containment-unproven', () => {
    const o = makeOrphan(h);
    const locked = path.join(o.leaf, 'locked');
    foreignGit(path.join(locked, 'wt'));
    fs.chmodSync(locked, 0o000);
    const v = collectVerb(h, collectToken(h));
    expect(docOf(v.stdout)['refused'], v.stdout + v.stderr).toBe('containment-unproven');
    expect(fs.readFileSync(path.join(origOf(h), 'locked', 'wt', 'precious.txt'), 'utf8')).toContain('work');
  }, 120_000);

  it('the token binds the opaque directory: a mode change after the audit is another consent, nothing moved', () => {
    const o = makeOrphan(h);
    const locked = lockIn(o.leaf);
    const token = collectToken(h);
    fs.chmodSync(locked, 0o400);   // still unsearchable, so still opaque: only its ctime moved
    const v = collectVerb(h, token);
    expect(docOf(v.stdout)['refused'], v.stdout + v.stderr).toBe('state-changed');
    expect(fs.existsSync(path.join(o.leaf, 'locked')), 'nothing moved').toBe(true);
  }, 120_000);
});

describe.skipIf(process.platform === 'darwin' || ROOT_USER)('the reclaim tail removes a temp root holding an unreadable directory', () => {
  it('a reclaimed child’s temp root with nested mode-000 directories is gone', () => {
    makeChild(h);
    const root = path.join(h.home, '.cc-tmp', CHILD_ID);
    fs.mkdirSync(root, { recursive: true });
    lockIn(root);
    const a = evalOf(h);
    expect(a.verdict, a.detail).toBe('reclaimable');
    const v = childReclaimVerb(h, a.token);
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(fs.existsSync(root), 'the temp root').toBe(false);
  }, 120_000);
});
