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
const shStatus = (snippet: string): { status: number; out: string } => {
  try {
    const out = execFileSync(TIMEOUT_BIN, ['30', 'bash', '-c', `source "${CCD}"; exec 2>&1; ${snippet}`],
      { encoding: 'utf8', cwd: h.home,
        env: ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }) });
    return { status: 0, out };
  } catch (e) {
    const err = e as { status?: number | null; stdout?: string; stderr?: string };
    return { status: err.status ?? -1, out: `${err.stdout ?? ''}${err.stderr ?? ''}` };
  }
};
const wsAdd = (pre = ''): { status: number; out: string } =>
  shStatus(`${WS_ADD_REAL_SPAWN} ${pre} CCD_WS_SLUG=quiet-mesa cmd_ws_add --no-rc --child 7 demo`);
const tmpdirsOf = (): string[] => h.calls().filter((c) => c.startsWith('tmux new-session'))
  .map((c) => /TMPDIR='([^']*)'/.exec(c)?.[1] ?? '<none>');
const tmpEntries = (): string[] => (fs.existsSync(ccTmp()) ? fs.readdirSync(ccTmp()).sort() : []);

describe('ws-add --child: the create act', () => {
  it('mints no incarnation: no `.tmpinc`, and the first pane\'s TMPDIR is the flat `~/.cc-tmp/<id>`', () => {
    const r = wsAdd();
    expect(r.status, r.out).toBe(0);
    expect(h.reg(ID, 'tmpinc')).toBeNull();
    expect(tmpdirsOf()).toEqual([path.join(ccTmp(), ID)]);
    expect(tmpEntries()).toEqual([ID]);
  });

  it('a name reused while an earlier session\'s root stands ADOPTS that root, its files and its witness', () => {
    fs.mkdirSync(path.join(ccTmp(), ID, 'old-run'), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(ccTmp(), ID, 'old-run', 'fixture'), 'an earlier session\'s file\n');
    fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
    const r = wsAdd();
    expect(r.status, r.out).toBe(0);
    expect(tmpdirsOf()).toEqual([path.join(ccTmp(), ID)]);
    expect(fs.existsSync(path.join(ccTmp(), ID, 'old-run', 'fixture')), 'the new session sees the old one\'s files').toBe(true);
  });
});
