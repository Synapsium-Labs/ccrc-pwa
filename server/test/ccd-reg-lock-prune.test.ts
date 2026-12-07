// #4407: per-id lock files in `$REG` (`.reap-<id>.lock`, `.prstate-<id>.lock`, `.shed-<id>.lock`,
// `.<id>.compactions.lock`) were never removed, so a busy box kept one per id it ever saw. Two droppers, one rule
// (`_reg_lock_drop`): a file goes only when no registry file of its id stands, nobody holds it (`flock -n`), and the
// descriptor this process locked is still the inode at the name.
//   - `_ws_reap_lock_run` drops an id's locks once a reap, reclaim or expiry ends with no row (never a collection's);
//   - `ccd reg-lock-prune` (run by `ccd-tmp-sweep`) drops those a week old or more, for ids with no row.
// FIXTURE HOME ONLY (`makeCcdHarness`): every lock, row and tombstone lives under the harness's HOME, and ccd runs as
// sourced functions. A held lock is held by the snippet's own shell on a descriptor of its own: `flock` locks an open
// file description, so ccd's second open of the file in the same process is refused as a stranger's would be.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ghContainedEnv, makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';

const ID = 'demo-quiet-basin';
const LOCKS = (id: string): string[] => [`.reap-${id}.lock`, `.prstate-${id}.lock`, `.shed-${id}.lock`, `.${id}.compactions.lock`];
const WEEK_AND_A_DAY = 8 * 86_400_000;

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-reg-lock-prune-'); });
afterEach(() => { fs.rmSync(h.home, { recursive: true, force: true }); });

const reg = (): string => path.join(h.home, '.cc-sessions');
const at = (n: string): string => path.join(reg(), n);
const plant = (names: string[], old = true): void => {
  const t = new Date(Date.now() - (old ? WEEK_AND_A_DAY : 0));
  for (const n of names) { fs.writeFileSync(at(n), ''); fs.utimesSync(at(n), t, t); }
};
const standing = (names: string[]): string[] => names.filter((n) => fs.existsSync(at(n)));
const row = (id: string): void => { fs.writeFileSync(at(`${id}.uuid`), `u-${id}`); };
const prune = (args = '', pre = ''): string => h.sh(`${pre} cmd_reg_lock_prune ${args}; echo "[rc=$?]"`);

describe('ccd reg-lock-prune: old lock files of ids with no row (#4407)', () => {
  it('drops every per-id kind of an id with no row, a week old, held by nobody', () => {
    plant(LOCKS(ID));
    expect(prune()).toBe('reg-lock-prune: removed 4 lock file(s) of ids with no row; kept 0 (a row stands, held, or changed)\n[rc=0]');
    expect(standing(LOCKS(ID))).toEqual([]);
  });

  it('keeps the locks of an id whose row stands, by any registry file (a dot-free field)', () => {
    plant(LOCKS(ID));
    row(ID);
    expect(prune()).toContain('removed 0 lock file(s)');
    expect(standing(LOCKS(ID))).toEqual(LOCKS(ID));
  });

  it('keeps the locks of an id that only a private compaction family still names', () => {
    plant(LOCKS(ID));
    fs.writeFileSync(at(`.${ID}.compactions.lock-init.abc123`), '');
    prune();
    expect(standing(LOCKS(ID))).toEqual(LOCKS(ID));
  });

  it('keeps a lock younger than a week', () => {
    plant(LOCKS(ID), false);
    expect(prune()).toContain('removed 0 lock file(s)');
    expect(standing(LOCKS(ID))).toEqual(LOCKS(ID));
  });

  it('keeps a lock someone holds, and drops its unheld siblings', () => {
    plant(LOCKS(ID));
    const held = `.reap-${ID}.lock`;
    expect(prune('', `exec {hfd}<"$REG/${held}"; flock -n "$hfd" || echo NOT-HELD;`))
      .toBe('reg-lock-prune: removed 3 lock file(s) of ids with no row; kept 1 (a row stands, held, or changed)\n[rc=0]');
    expect(standing(LOCKS(ID))).toEqual([held]);
  });

  it('never touches a box-wide lock, another dotfile, a link, or a lock that names no project-slug id', () => {
    const other = ['.carry.lock', '.inflight.lock', '.tmux-server.lock', '.ws-add-demo.lock', '.reap-nodash.lock', '.x.json'];
    plant(other);
    fs.symlinkSync(at('.carry.lock'), at(`.reap-${ID}-link.lock`));
    prune();
    expect(standing(other)).toEqual(other);
    expect(fs.lstatSync(at(`.reap-${ID}-link.lock`)).isSymbolicLink()).toBe(true);
  });

  it('--dry-run removes nothing and says what it would remove', () => {
    plant(LOCKS(ID));
    expect(prune('--dry-run')).toContain('dry run: would remove 4 lock file(s)');
    expect(standing(LOCKS(ID))).toEqual(LOCKS(ID));
  });

  it('refuses any other argument', () => {
    expect(h.sh('( cmd_reg_lock_prune --days 1 ) 2>&1; echo "[rc=$?]"')).toMatch(/usage: ccd reg-lock-prune \[--dry-run\][\s\S]*\[rc=1\]$/);
  });
});

describe('a reap, reclaim or expiry that ends with no row drops its id’s locks (#4407)', () => {
  /** `_ws_reap_lock_run <act>` around a body that only answers 0, as each verb's locked body does once done. */
  const runAs = (act: string): string => h.sh(`_ws_reap_lock_run ${act} ws-${act} ${ID} busy true; echo "[rc=$?]"`);

  it.each(['reap', 'reclaim', 'expire'])('%s: no row — every lock of the id goes, however young', (act) => {
    plant(LOCKS(ID), false);
    expect(runAs(act)).toBe('[rc=0]');
    expect(standing(LOCKS(ID))).toEqual([]);
  });

  it('CONTROL: a row still stands (the verb refused) — every lock stays', () => {
    plant(LOCKS(ID), false);
    row(ID);
    runAs('reap');
    expect(standing(LOCKS(ID))).toEqual(LOCKS(ID));
  });

  it('CONTROL: a lock the run’s own shell still holds on another descriptor stays; its siblings go', () => {
    plant(LOCKS(ID), false);
    h.sh(`exec {hfd}<"$REG/.shed-${ID}.lock"; flock -n "$hfd"; _ws_reap_lock_run reap ws-reap ${ID} busy true`);
    expect(standing(LOCKS(ID))).toEqual([`.shed-${ID}.lock`]);
  });

  it('CONTROL: a collection never drops (its id has no row by definition)', () => {
    plant(LOCKS(ID), false);
    runAs('collect');
    expect(standing(LOCKS(ID))).toEqual(LOCKS(ID));
  });
});

describe('ccd-tmp-sweep runs the prune once a pass (#4407)', () => {
  const SWEEP = path.resolve(__dirname, '../../ccd/ccd-tmp-sweep');
  const sweep = (stubBody: string): { code: number | null; out: string } => {
    const stub = path.join(h.home, 'ccd-stub');
    fs.writeFileSync(stub, `#!/bin/bash\n${stubBody}\n`, { mode: 0o755 });
    // A temp root that does not exist: the pass ends at its first check, after the prune.
    const env = ghContainedEnv(h.home, { ...h.env(), CCD_TMP_SWEEP_CCD: stub, CCD_TMP_SWEEP_ROOT: path.join(h.home, 'no-root') },
      { systemd: true, tmux: true, net: true });
    const r = spawnSync('bash', [SWEEP], { encoding: 'utf8', env });
    return { code: r.status, out: r.stdout };
  };

  it('relays the verb’s line, even when the temp root is absent', () => {
    const r = sweep('[ "$1" = reg-lock-prune ] && [ $# -eq 1 ] && echo "reg-lock-prune: removed 2 lock file(s)"');
    expect(r).toEqual({ code: 0, out: 'tmp-sweep: reg-lock-prune: removed 2 lock file(s)\n' });
  });

  it('a ccd without the verb (or a failing one) changes nothing about the pass', () => {
    expect(sweep('echo noise; exit 2')).toEqual({ code: 0, out: '' });
  });
});
