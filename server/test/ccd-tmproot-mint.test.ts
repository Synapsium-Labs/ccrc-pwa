// Temp root cleanup PR 6 (spec 2026-12-02 §5.1, §5.6): the WRITER of incarnation roots. `ccd ws-add --child` mints
// `<inc>` (4 base36 characters from the box's random source), makes `~/.cc-tmp/<id>+<inc>` with `mkdir -m 0700` and no
// `-p`, drawing again on a clash, and writes `$REG/<id>.tmpinc` (its one writer: set once, never rewritten).
// `_child_tmpdir` composes TMPDIR from that field, so two sessions that share a name never share a root, and a
// respawn keeps the same one. A row with no `.tmpinc` (made before the change) keeps its flat root; a `.tmpinc` that
// names no minted root refuses (`tmproot-unminted`) and spawns with the box's TMPDIR. A root too long for a socket
// under it falls back the same way. The witness is `v=2 … inc=`. `_reg_purge` drops the field with the row.
// FIXTURE HOMES ONLY (`makeCcdHarness`); `WS_ADD_REAL_SPAWN` keeps `_spawn_start` real and records tmux.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CCD, ghContainedEnv, makeCcdHarness, WS_ADD_REAL_SPAWN, type CcdHarness } from './ccdWsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-tmproot-mint-'); h.makeRepo('demo'); });
afterEach(() => { h.cleanup(); });

const ID = 'demo-quiet-mesa';
const TIMEOUT_BIN = process.platform === 'darwin' ? 'gtimeout' : 'timeout';
const reg = (): string => path.join(h.home, '.cc-sessions');
const ccTmp = (): string => path.join(h.home, '.cc-tmp');
/** Status and both streams of a sourced snippet, bounded. */
const shStatus = (snippet: string, sunMax = '4096'): { status: number; out: string } => {
  try {
    const out = execFileSync(TIMEOUT_BIN, ['30', 'bash', '-c', `source "${CCD}"; exec 2>&1; ${snippet}`],
      { encoding: 'utf8', cwd: h.home,
        env: ghContainedEnv(h.home, { ...process.env, HOME: h.home, CCD_CHILD_TMPDIR_SUN_MAX: sunMax }, { systemd: true, tmux: true }) });
    return { status: 0, out };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string; stderr?: string };
    return { status: err.status ?? -1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
};
const wsAdd = (pre = ''): { status: number; out: string } =>
  shStatus(`${WS_ADD_REAL_SPAWN} ${pre} CCD_WS_SLUG=quiet-mesa cmd_ws_add --no-rc --child 7 demo`);
const tmpdirsOf = (): string[] => h.calls().filter((c) => c.startsWith('tmux new-session'))
  .map((c) => / TMPDIR='([^']*)'/.exec(c)?.[1] ?? '<none>');
const tmpEntries = (): string[] => (fs.existsSync(ccTmp()) ? fs.readdirSync(ccTmp()).sort() : []);

const INC_RE = /^[0-9a-z]{4}$/;
const incOf = (): string => { const v = h.reg(ID, 'tmpinc'); if (v === null || !INC_RE.test(v)) throw new Error(`no inc: ${v}`); return v; };
const rootOf = (inc: string): string => path.join(ccTmp(), `${ID}+${inc}`);
/** A draw that answers each of `incs` in turn (a counter file), then the real draw. */
const draws = (...incs: string[]): string => '_ws_slug_tail() { local n a; n=$(cat "$HOME/draws" 2>/dev/null || echo 0);'
  + ` echo $((n + 1)) > "$HOME/draws"; a=(${incs.join(' ')});`
  + ' if (( n < ${#a[@]} )); then _WS_TAIL=${a[n]}; else _WS_TAIL=$(LC_ALL=C tr -dc 0-9a-z < /dev/urandom | head -c 4); fi; };';
const purgeRow = (): void => { h.sh(`_reg_purge ${ID} >/dev/null 2>&1 || :`); };

describe('ws-add --child: the create act mints the incarnation', () => {
  it('writes `.tmpinc` (4 base36), makes `~/.cc-tmp/<id>+<inc>` at 0700, and the first pane\'s TMPDIR is that root', () => {
    const r = wsAdd();
    expect(r.status, r.out).toBe(0);
    const inc = incOf();
    expect(tmpdirsOf()).toEqual([rootOf(inc)]);
    expect(tmpEntries()).toEqual([`${ID}+${inc}`]);
    expect(fs.statSync(rootOf(inc)).mode & 0o777).toBe(0o700);
    expect(fs.readFileSync(path.join(reg(), 'tmproots', `${ID}+${inc}`), 'utf8'), 'the witness is v=2, at the incarnation\'s name')
      .toMatch(new RegExp(`^v=2 id=${ID} inc=${inc} run=7 dev=\\d+ ino=\\d+ btime=(?:[1-9]\\d*|-) uid=\\d+ at=\\d{13}\\n$`));
  });

  it('a name reused while an earlier session\'s root stands gets a root of its own, and the old one is untouched', () => {
    fs.mkdirSync(path.join(ccTmp(), ID, 'old-run'), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(ccTmp(), ID, 'old-run', 'fixture'), 'an earlier session\'s file\n');
    fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
    const r = wsAdd();
    expect(r.status, r.out).toBe(0);
    const inc = incOf();
    expect(tmpdirsOf()).toEqual([rootOf(inc)]);
    expect(fs.readdirSync(rootOf(inc)), 'the new session sees none of the old one\'s files').toEqual([]);
    expect(fs.existsSync(path.join(ccTmp(), ID, 'old-run', 'fixture'))).toBe(true);
  });

  it('two children of one name, one after the other, get two roots; the first stands beside the second', () => {
    expect(wsAdd().status).toBe(0);
    const first = incOf();
    purgeRow();
    expect(h.reg(ID, 'tmpinc'), '_reg_purge drops `.tmpinc` with the row').toBeNull();
    fs.rmSync(path.join(h.home, 'worktrees', 'demo', 'quiet-mesa'), { recursive: true, force: true });
    h.sh(`git -C '${path.join(h.home, 'projects', 'demo')}' worktree prune; git -C '${path.join(h.home, 'projects', 'demo')}' branch -D ws/quiet-mesa >/dev/null 2>&1 || :`);
    const r = wsAdd(draws(first, 'zz00'));
    expect(r.status, r.out).toBe(0);
    expect(incOf(), 'the clash with the first root draws again').toBe('zz00');
    expect(tmpEntries()).toEqual([`${ID}+${first}`, `${ID}+zz00`].sort());
  });

  it('a clash draws again, and never adopts what stands at the drawn name', () => {
    fs.mkdirSync(rootOf('aaaa'), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(rootOf('aaaa'), 'planted'), 'x');
    const r = wsAdd(draws('aaaa', 'bbbb'));
    expect(r.status, r.out).toBe(0);
    expect(incOf()).toBe('bbbb');
    expect(tmpdirsOf()).toEqual([rootOf('bbbb')]);
  });

  it('a mint that cannot make a root writes `unminted`, warns, and the pane spawns with the box\'s TMPDIR', () => {
    fs.writeFileSync(ccTmp(), 'not a directory\n');
    const r = wsAdd();
    expect(r.status, r.out).toBe(0);
    expect(h.reg(ID, 'tmpinc')).toBe('unminted');
    expect(r.out).toContain(`no temp root could be made for ${ID}`);
    expect(r.out).toContain('tmproot-unminted');
    expect(tmpdirsOf()).toEqual(['<none>']);
  });

  it('a draw that is not 4 base36 characters mints nothing', () => {
    const r = wsAdd('_ws_slug_tail() { _WS_TAIL=AB12; };');
    expect(r.status, r.out).toBe(0);
    expect(h.reg(ID, 'tmpinc')).toBe('unminted');
    expect(tmpEntries()).toEqual([]);
  });

  it('eight clashes in a row mint nothing', () => {
    fs.mkdirSync(rootOf('aaaa'), { recursive: true, mode: 0o700 });
    const r = wsAdd('_ws_slug_tail() { _WS_TAIL=aaaa; };');
    expect(r.status, r.out).toBe(0);
    expect(h.reg(ID, 'tmpinc')).toBe('unminted');
  });
});

describe('`_child_tmpdir` composes the root from the row, the same on every spawn', () => {
  const tmpdir = (sunMax = '4096'): string => shStatus(`_child_tmpdir ${ID}; echo " [rc=$?]"`, sunMax).out.trim();
  const seedRow = (inc?: string): void => {
    h.sh(`_reg_set ${ID} child 7`);
    if (inc !== undefined) h.sh(`_reg_set ${ID} tmpinc ${inc}`);
  };

  it('a row with `.tmpinc`: `<id>+<inc>`, and a respawn (ensure, swap, restore all spawn through it) answers the same root', () => {
    seedRow('k3p9');
    fs.mkdirSync(rootOf('k3p9'), { recursive: true, mode: 0o700 });
    expect(tmpdir()).toBe(`${rootOf('k3p9')} [rc=0]`);
    expect(tmpdir()).toBe(`${rootOf('k3p9')} [rc=0]`);
    expect(tmpEntries()).toEqual([`${ID}+k3p9`]);
  });

  it('a respawn whose root was removed makes it again, at the same name, its own', () => {
    seedRow('k3p9');
    expect(tmpdir()).toBe(`${rootOf('k3p9')} [rc=0]`);
    expect(fs.statSync(rootOf('k3p9')).mode & 0o777).toBe(0o700);
  });

  it('a row made before incarnations (no `.tmpinc`) keeps its flat root for life, and its witness stays v=1', () => {
    seedRow();
    expect(tmpdir()).toBe(`${path.join(ccTmp(), ID)} [rc=0]`);
    expect(fs.readFileSync(path.join(reg(), 'tmproots', ID), 'utf8')).toMatch(/^v=1 id=demo-quiet-mesa run=7 /);
  });

  it('`unminted` (or any `.tmpinc` that names no root) refuses: tmproot-unminted, and nothing is made', () => {
    for (const bad of ['unminted', 'AB12', 'a1b2c']) {
      seedRow(bad);
      const out = tmpdir();
      expect(out, bad).toContain('[rc=2]');
      expect(out, bad).toContain('tmproot-unminted');
      expect(tmpEntries(), bad).toEqual([]);
    }
  });

  it('the socket-path limit: a root that fits with its 40 bytes is used; one byte over falls back to the box\'s TMPDIR', () => {
    seedRow('k3p9');
    const fits = Buffer.byteLength(rootOf('k3p9')) + 40;
    expect(tmpdir(String(fits))).toBe(`${rootOf('k3p9')} [rc=0]`);
    const over = tmpdir(String(fits - 1));
    expect(over).toContain('[rc=2]');
    expect(over).toContain(`passes the ${fits - 1}-byte socket path limit`);
  });

  it('the shipped limit is 108 bytes (no seam): a fixture HOME is past 68, so an incarnation root falls back, and a flat root is never moved for it', () => {
    expect(Buffer.byteLength(rootOf('k3p9')) + 40, 'the CONTROL: this fixture HOME is long').toBeGreaterThan(108);
    seedRow('k3p9');
    expect(tmpdir('')).toContain('passes the 108-byte socket path limit');
    h.sh(`rm -f "$REG/${ID}.tmpinc"`);
    expect(tmpdir(''), 'the flat root still answers').toBe(`${path.join(ccTmp(), ID)} [rc=0]`);
  });
  it.each(['0', '-1', '1e3', 'a[$(touch pwned)]', '108x'])('a seam that is no whole number (%j) is ignored: the limit stays 108', (v) => {
    seedRow('k3p9');
    expect(tmpdir(v)).toContain('passes the 108-byte socket path limit');
    expect(fs.existsSync(path.join(h.home, 'pwned'))).toBe(false);
  });
});

describe('`.tmpinc` has one writer', () => {
  it('cmd_ws_add is the one line that writes it, and nothing rewrites it', () => {
    const src = fs.readFileSync(CCD, 'utf8').split('\n').filter((l) => !/^\s*#/.test(l));
    const writers = src.filter((l) => /tmpinc/.test(l) && /_reg_set|>\s*"?\$REG\/\$\{?id\}?\.tmpinc/.test(l));
    expect(writers).toHaveLength(1);
    expect(writers[0]).toContain('_reg_set "$id" tmpinc "$lc_inc"');
  });
});
