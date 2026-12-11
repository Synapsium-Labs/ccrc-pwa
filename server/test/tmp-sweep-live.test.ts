// ccd-tmp-sweep's LIVE ARM and its enforcing size budget (fleet disk retention, DR-8, D-6620; spec 2026-10-23
// sections 2.1 and 2.1.1), driven against a FIXTURE HOME. The arm reaches into units the dead pass calls live, so
// every case has a fake claude (this file's own `exec -a` process) publishing the live uuid, exactly as
// tmp-sweep.test.ts does, and `CCD_TMP_SWEEP_CLAUDE_RE` names that fake alone: no real session can lend a case its
// uuid. Holders are asked of the REAL `ccd path-users --json` (a stub script that sources ccd's body), with real
// processes standing for a session's stragglers; the one case that needs ccd to fail swaps in a failing stub.
//
// TIME. `CCD_TMP_SWEEP_NOW` moves the sweep's clock (a test seam; the real script reads the wall clock). A file's
// ctime cannot be set, so the clock is put 30 days AHEAD of the wall and an entry's mtime/atime are set relative to
// that moved clock: its ctime then reads 30 days old, older than every floor under test, while mtime/atime say what
// the case needs. Size: `CCD_TMP_BUDGET_UNIT_BYTES` (test seam) is what one "GiB" is, so 20 and 15 "GiB" are 20 and
// 15 times 64 KiB and a fixture stays small. Pressure: `FAKE_DF_PCT` drives a stand-in `df`.
//
// Linux-only, for the script's own reason (it reads /proc; its timer never installs on the Darwin arm).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawn, spawnSync, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { makeCcdHarness, CCD, touchAtSh, type CcdHarness } from './ccdWsHelpers.js';
import { holdProc, type Held } from './pathUsersFixture.js';
import { fakeDf } from './tmpSweepHelpers.js';
import { parseTmpSweepCensus } from '../src/tmpSweep.js';

beforeEach((ctx) => { if (process.platform !== 'linux') ctx.skip(); });

const REPO = path.resolve(__dirname, '../..');
const SWEEP = path.join(REPO, 'ccd', 'ccd-tmp-sweep');
const TAG = `fakeclaude-${randomBytes(4).toString('hex')}`;
const FAKE_ARGV0 = `/opt/${TAG}`;
const UID_ = process.getuid?.() ?? 0;
const U = {
  live: '11111111-1111-4111-8111-111111111111',
  unmapped: '22222222-2222-4222-8222-222222222222',
  dead: '33333333-3333-4333-8333-333333333333',
};
const PROJ = '-home-fixture-worktrees-project-a-lane-a';
const DAY = 86_400;
const HOUR = 3_600;
const UNIT = 65_536;
const BUDGET = 20 * UNIT;
const TARGET = 15 * UNIT;
const KB = 1024;
const NOW0 = Math.floor(Date.now() / 1000) + 30 * DAY;

let h: CcdHarness;
let procs: ChildProcess[] = [];
let held: Held[] = [];
beforeEach(() => { h = makeCcdHarness('ccrc-tmp-sweep-live-'); procs = []; held = []; });
afterEach(() => {
  for (const p of procs) { try { process.kill(-p.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  for (const p of held) p.stop();
  h.cleanup();
});

function pause(ms: number): void { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function waitFor(what: string, pred: () => boolean): void {
  for (let i = 0; i < 200; i += 1) { if (pred()) return; pause(25); }
  throw new Error(`fixture process never reached: ${what}`);
}
function cmdline(pid: number): string {
  try { return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'); } catch { return ''; }
}
function fakeClaude(extraArgs = ''): number {
  const p = spawn('bash', ['-c', `exec -a ${FAKE_ARGV0} bash -c 'sleep 60; :' ${extraArgs}`],
    { cwd: h.home, env: { ...h.env(), CCD_TMP_SWEEP_CLAUDE_RE: `/${TAG}$` }, stdio: 'ignore', detached: true });
  procs.push(p);
  waitFor('fake claude exec', () => cmdline(p.pid!).startsWith(FAKE_ARGV0));
  return p.pid!;
}
const hold = (o: Parameters<typeof holdProc>[0]): Held => { const p = holdProc(o); held.push(p); return p; };

const home = (): string => h.home;
const root = (): string => path.join(h.home, 'claude-9999');
const unit = (u = U.live): string => path.join(root(), PROJ, u);
const reg = (): string => path.join(h.home, '.cc-sessions');
const censusPath = (): string => path.join(h.home, '.ccrc', 'tmp-sweep.json');
const armPath = (): string => path.join(h.home, '.ccrc', 'tmp-sweep-live-arm');
const quarantine = (): string => path.join(root(), '.ccd-tmp-quarantine');

/** The live fixture: a fake claude publishing U.live, and a registry row (`ws-a`) mapping that uuid to an id. */
function liveSession(): number {
  fs.mkdirSync(path.join(h.home, '.ccrc'), { recursive: true });
  fs.mkdirSync(path.join(h.home, '.claude', 'sessions'), { recursive: true });
  fs.mkdirSync(path.join(unit(), 'scratchpad'), { recursive: true });
  fs.mkdirSync(path.join(unit(), 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(reg(), 'ws-a.uuid'), `${U.live}\n`);
  const pid = fakeClaude();
  fs.writeFileSync(path.join(h.home, '.claude', 'sessions', `${pid}.json`),
    JSON.stringify({ pid, sessionId: U.live, cwd: '/home/fixture' }, null, 2));
  return pid;
}

const setTimes = (p: string, whenS: number): void => {
  const st = fs.lstatSync(p);
  if (st.isDirectory()) for (const e of fs.readdirSync(p)) setTimes(path.join(p, e), whenS);
  if (st.isSymbolicLink()) fs.lutimesSync(p, whenS, whenS); else fs.utimesSync(p, whenS, whenS);
};
interface MkOpts { ageS: number; kb?: number; sub?: string; unitDir?: string; atimeAgeS?: number }
/** A top-level entry of a unit's `scratchpad/` (or `tasks/`): a directory holding one file of `kb` KiB (1 by
 *  default), mtime and atime `ageS` before the fixture clock. Returns its path. */
function mk(name: string, o: MkOpts): string {
  const d = path.join(o.unitDir ?? unit(), o.sub ?? 'scratchpad', name);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'data'), Buffer.alloc((o.kb ?? 1) * KB, 'x'));
  setTimes(d, NOW0 - o.ageS);
  if (o.atimeAgeS !== undefined) fs.utimesSync(path.join(d, 'data'), NOW0 - o.atimeAgeS, fs.statSync(path.join(d, 'data')).mtimeMs / 1000);
  return d;
}

const stubDir = (): string => path.join(h.home, 'stub');
/** `ccd`'s path-users entry as a stub: it sources ccd's body (as the suite's harness does) and answers the verb. The delay is
 *  the holder probe's alone: the dead pass's one ask before the live arm (`ws-audit --retired-uuids`, temp-root cleanup PR 7)
 *  answers at once, so "seconds into the pass" still means the probe's seconds. */
function ccdStub(fail = false, delayS = 0): string {
  fs.mkdirSync(stubDir(), { recursive: true });
  const f = path.join(stubDir(), fail ? 'ccd-fail' : delayS ? 'ccd-slow' : 'ccd-real');
  fs.writeFileSync(f, fail ? '#!/bin/sh\nexit 1\n'
    : `#!/bin/bash\n[ "$1" = path-users ] || exit 2\n${delayS ? `sleep ${delayS}\n` : ''}exec 2>/dev/null\nverb="$1"; shift; args=("$@"); set --\n. "$CCD_SRC" || exit 1\n[ "$verb" = path-users ] || exit 2\ncmd_path_users "\${args[@]}"\n`, { mode: 0o755 });
  return f;
}

interface Run { code: number | null; out: string; err: string }
interface Census {
  v: number; at: number; liveAt: number | null; pressure: boolean; arm: string; seq: number;
  roots: { arm: string; path: string; noatime: boolean }[];
  sessions: { id: string; uuid: string; bytes: number; scratchBytes: number; tasksBytes: number; entries: number;
    budget: { state: string; overSince: number | null; enforceAt: number | null; removedBytes: number; kept: { name: string; why: string }[] };
    inodes?: number | null; inodesAtLeast?: number; inodeTop?: { name: string; inodes: number }[];
    inodeBudget?: { state: string; overSince: number | null } }[];
  moved: { seq: number; id: string; uuid: string; name: string; kind: string; bytes: number; at: number; shadow: boolean;
    quarantine: string | null; from: string }[];
  counts: Record<string, number>;
}
function sweep(o: { plusS?: number; env?: NodeJS.ProcessEnv; args?: string[]; stub?: string } = {}): Run {
  const r = spawnSync('bash', [SWEEP, ...(o.args ?? [])], {
    encoding: 'utf8', timeout: 120_000,
    env: {
      ...h.env(), CCD_SRC: CCD, CCD_TMP_SWEEP_ROOT: root(), CCD_TMP_SWEEP_CLAUDE_RE: `/${TAG}$`,
      TMPDIR: fs.realpathSync(path.dirname(h.home)), CCD_TMP_SWEEP_DF: fakeDf(h.home),
      CCD_TMP_SWEEP_TMP_BASE: path.join(h.home, 'no-tmp-base'), CCD_TMP_SWEEP_NOW: String(NOW0 + (o.plusS ?? 0)),
      CCD_TMP_SWEEP_CCD: o.stub ?? ccdStub(), CCD_TMP_BUDGET_UNIT_BYTES: String(UNIT), ...o.env,
    },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const census = (): Census => JSON.parse(fs.readFileSync(censusPath(), 'utf8')) as Census;
const arm = (): void => { fs.writeFileSync(armPath(), ''); };
const exists = (p: string): boolean => fs.existsSync(p);
const kids = (p: string): string[] => (exists(p) ? fs.readdirSync(p).sort() : []);
/** The quarantine's entries as `<uuid>/<name-after-the-ns>`. */
const quarantined = (): string[] => kids(quarantine()).flatMap((u) => kids(path.join(quarantine(), u)).map((e) => `${u}/${e.replace(/^\d+\./, '')}`));

describe('the live arm, in shadow and armed', () => {
  it('a live unit\'s old scratchpad entry is listed as would-move in shadow, and stays', () => {
    liveSession();
    const old = mk('old', { ageS: 20 * DAY });
    mk('fresh', { ageS: 1 * DAY });
    const r = sweep();
    expect(r.code, r.err).toBe(0);
    expect(exists(old)).toBe(true);
    const c = census();
    expect(c.arm).toBe('shadow');
    expect(c.moved.map((m) => [m.name, m.kind, m.shadow, m.quarantine])).toEqual([['old', 'scratch', true, null]]);
    expect(c.moved[0]!.id).toBe('ws-a');
    expect(c.moved[0]!.from).toBe(`${PROJ}/${U.live}/scratchpad/old`);
    expect(r.out).toMatch(/live arm \(shadow\): .*wouldMove 1/);
    expect(quarantined()).toEqual([]);
  }, 120_000);

  it('the census the real sweep writes is read by parseTmpSweepCensus, with each session\'s five largest entries in `top`', () => {
    liveSession();
    for (let i = 1; i <= 6; i++) mk(`e${i}`, { ageS: 1 * DAY, kb: i * 16 });
    const r = sweep();
    expect(r.code, r.err).toBe(0);
    const got = parseTmpSweepCensus(fs.readFileSync(censusPath(), 'utf8'));
    expect(got).not.toBeNull();
    const top = got!.sessions[0]!.top;
    expect(top.map((t) => t.name)).toEqual(['e6', 'e5', 'e4', 'e3', 'e2']);
    expect(top[0]!.bytes).toBeGreaterThanOrEqual(top[1]!.bytes);
  }, 120_000);

  it('armed, it moves to the quarantine; a pass 24 h later deletes it', () => {
    liveSession();
    const old = mk('old', { ageS: 20 * DAY });
    arm();
    const r = sweep();
    expect(r.code, r.err).toBe(0);
    expect(exists(old), r.out + r.err).toBe(false);
    expect(quarantined()).toEqual([`${U.live}/old`]);
    expect(census().moved[0]).toMatchObject({ name: 'old', kind: 'scratch', shadow: false });
    expect(census().moved[0]!.quarantine).toContain(`${U.live}/`);
    const early = sweep({ plusS: 23 * HOUR });
    expect(early.code, early.err).toBe(0);
    expect(quarantined(), 'not yet: the grace is 24 h').toEqual([`${U.live}/old`]);
    const late = sweep({ plusS: 25 * HOUR });
    expect(late.code, late.err).toBe(0);
    expect(quarantined()).toEqual([]);
  }, 120_000);

  it('a quarantined entry held at the second pass stays', () => {
    liveSession();
    mk('old', { ageS: 20 * DAY });
    arm();
    sweep();
    const [q] = fs.readdirSync(path.join(quarantine(), U.live));
    hold({ cwd: path.join(quarantine(), U.live, q!) });
    const r = sweep({ plusS: 25 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(quarantined()).toEqual([`${U.live}/old`]);
    expect(census().counts['quarantineHeld']).toBe(1);
  }, 120_000);

  it('a file 1 day old deep under an old directory keeps the directory', () => {
    liveSession();
    const old = mk('old', { ageS: 20 * DAY });
    fs.mkdirSync(path.join(old, 'deep', 'er'), { recursive: true });
    fs.writeFileSync(path.join(old, 'deep', 'er', 'f'), 'x');
    setTimes(path.join(old, 'deep'), NOW0 - 20 * DAY);
    fs.utimesSync(path.join(old, 'deep', 'er', 'f'), NOW0 - DAY, NOW0 - DAY);
    arm();
    sweep();
    expect(exists(old)).toBe(true);
    expect(census().moved).toEqual([]);
  }, 120_000);

  it('a regular file read 2 days ago (atime) keeps it; on a noatime fixture atime is not read and the census says so', () => {
    liveSession();
    const e = mk('read-lately', { ageS: 20 * DAY, atimeAgeS: 2 * DAY });
    arm();
    sweep();
    expect(exists(e), 'atime keeps it').toBe(true);
    expect(census().roots[0]!.noatime).toBe(false);
    const mi = path.join(h.home, 'mountinfo');
    fs.writeFileSync(mi, '1 0 8:1 / / rw,noatime - ext4 /dev/fake rw\n');
    const r = sweep({ env: { CCD_TMP_SWEEP_MOUNTINFO: mi }, plusS: 7 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(e), 'on a noatime mount only mtime and ctime count').toBe(false);
    expect(census().roots[0]!.noatime).toBe(true);
  }, 120_000);

  it('a metadata change (ctime) is a touch: an entry whose mtime and atime are old but whose inode changed just now stays', () => {
    liveSession();
    const real = Math.floor(Date.now() / 1000);
    const e = path.join(unit(), 'scratchpad', 'chmodded');
    fs.mkdirSync(e, { recursive: true });
    fs.writeFileSync(path.join(e, 'data'), 'x');
    setTimes(e, real - 20 * DAY);
    arm();
    // The clock is the wall clock here, so the ctime the utimes call just set reads as now.
    sweep({ plusS: -30 * DAY });
    expect(exists(e)).toBe(true);
    expect(census().moved).toEqual([]);
  }, 120_000);

  it('a directory\'s own atime is never read', () => {
    liveSession();
    const e = mk('listed-lately', { ageS: 20 * DAY });
    fs.utimesSync(e, NOW0 - HOUR, NOW0 - 20 * DAY);
    arm();
    sweep();
    expect(exists(e)).toBe(false);
  }, 120_000);

  it('an entry held by a file mapping keeps it (through ccd path-users)', () => {
    liveSession();
    const e = mk('mapped', { ageS: 20 * DAY });
    hold({ cwd: h.home, script: 'exec python3 -c "import mmap,sys,time; f=open(sys.argv[1],\'r+b\'); m=mmap.mmap(f.fileno(),0); f.close(); time.sleep(60)" "$1"', args: [path.join(e, 'data')] });
    waitFor('the mapping', () => held.some((x) => fs.readdirSync(`/proc/${x.pid}/map_files`).length > 0));
    arm();
    sweep();
    expect(exists(e)).toBe(true);
    expect(census().counts['held']).toBeGreaterThanOrEqual(1);
  }, 120_000);

  it('an entry held by a working directory keeps it, and its idle neighbour moves', () => {
    liveSession();
    const a = mk('held', { ageS: 20 * DAY });
    const b = mk('idle', { ageS: 20 * DAY });
    hold({ cwd: a });
    arm();
    sweep();
    expect(exists(a)).toBe(true);
    expect(exists(b)).toBe(false);
  }, 120_000);

  it('`scratchpad/` itself, `tasks/` itself and the unit are never candidates', () => {
    liveSession();
    mk('only', { ageS: 20 * DAY });
    mk('out.output', { ageS: 20 * DAY, sub: 'tasks' });
    fs.writeFileSync(path.join(unit(), 'stray'), 'x');
    setTimes(unit(), NOW0 - 20 * DAY);
    arm();
    sweep();
    expect(quarantined().sort()).toEqual([`${U.live}/only`, `${U.live}/out.output`]);
    expect(exists(path.join(unit(), 'scratchpad'))).toBe(true);
    expect(exists(path.join(unit(), 'tasks'))).toBe(true);
    expect(exists(path.join(unit(), 'stray'))).toBe(true);
  }, 120_000);

  it('a live unit whose uuid no row holds is live-unmapped, untouched', () => {
    liveSession();
    fakeClaude(`--resume ${U.unmapped}`);
    const e = mk('old', { ageS: 20 * DAY, unitDir: unit(U.unmapped) });
    arm();
    sweep();
    expect(exists(e)).toBe(true);
    expect(census().counts['liveUnmapped']).toBe(1);
    expect(census().sessions.map((s) => s.uuid)).not.toContain(U.unmapped);
  }, 120_000);

  it('`ccd path-users` failing keeps every candidate', () => {
    liveSession();
    const e = mk('old', { ageS: 20 * DAY });
    arm();
    const r = sweep({ stub: ccdStub(true) });
    expect(r.code, r.err).toBe(0);
    expect(exists(e)).toBe(true);
    expect(census().counts['holdersUnmeasured']).toBe(1);
    expect(census().moved).toEqual([]);
  }, 120_000);

  it('a missing ccd keeps every candidate too', () => {
    liveSession();
    const e = mk('old', { ageS: 20 * DAY });
    arm();
    sweep({ stub: path.join(h.home, 'no-such-ccd') });
    expect(exists(e)).toBe(true);
  }, 120_000);

  it('the census has seq rising across passes and keeps 1,000 rows', () => {
    liveSession();
    mk('a', { ageS: 20 * DAY });
    sweep();
    mk('b', { ageS: 20 * DAY });
    sweep({ plusS: 7 * HOUR });
    expect(census().moved.map((m) => m.seq)).toEqual([1, 2, 3].slice(0, census().moved.length));
    const seqs = census().moved.map((m) => m.seq);
    expect(seqs).toEqual([...seqs].sort((x, y) => x - y));
    expect(new Set(seqs).size).toBe(seqs.length);
    const first = census();
    const rows = Array.from({ length: 1005 }, (_, i) => ({ ...first.moved[0]!, seq: first.seq + 1 + i, at: first.at }));
    fs.writeFileSync(censusPath(), JSON.stringify({ ...first, seq: first.seq + 1005, moved: rows }));
    sweep({ plusS: 14 * HOUR });
    const c = census();
    expect(c.moved.length).toBe(1000);
    expect(c.seq).toBeGreaterThan(first.seq + 1005);
    expect(c.moved.at(-1)!.seq).toBe(c.seq);
  }, 120_000);

  it('the live arm runs at most every 6 hours, and every pass under pressure', () => {
    liveSession();
    sweep();
    const at = census().liveAt;
    mk('later', { ageS: 20 * DAY });
    sweep({ plusS: 5 * HOUR });
    expect(census().liveAt, 'inside the cadence: no scan').toBe(at);
    expect(census().moved).toEqual([]);
    sweep({ plusS: 5 * HOUR + 60, env: { FAKE_DF_PCT: '93' } });
    expect(census().liveAt, 'under pressure every pass scans').not.toBe(at);
    expect(census().moved.map((m) => m.name)).toEqual(['later']);
  }, 120_000);

  it('under a fake df at 93%, the ages are the pressure ages', () => {
    liveSession();
    mk('four-days', { ageS: 4 * DAY });
    mk('two-days', { ageS: 2 * DAY });
    sweep();
    expect(census().moved).toEqual([]);
    sweep({ plusS: 7 * HOUR, env: { FAKE_DF_PCT: '93' } });
    expect(census().pressure).toBe(true);
    expect(census().moved.map((m) => m.name)).toEqual(['four-days']);
  }, 120_000);

  it('inodes alone at 93% are pressure (bytes at 10%): the sweep reads the inode table too', () => {
    liveSession();
    mk('four-days', { ageS: 4 * DAY });
    sweep({ plusS: 7 * HOUR, env: { FAKE_DF_IPCT: '91' } });
    expect(census().pressure, 'inodes at 91%').toBe(false);
    expect(census().moved).toEqual([]);
    sweep({ plusS: 7 * HOUR, env: { FAKE_DF_IPCT: '93' } });
    expect(census().pressure, 'inodes at 93%, bytes at 10%').toBe(true);
    expect(census().moved.map((m) => m.name)).toEqual(['four-days']);
  }, 120_000);

  it('pressure is read from the filesystem, not assumed: 91% is not pressure, and an unreadable df is not either', () => {
    liveSession();
    mk('four-days', { ageS: 4 * DAY });
    sweep({ env: { FAKE_DF_PCT: '91' } });
    expect(census().pressure).toBe(false);
    expect(census().moved).toEqual([]);
    const bad = path.join(h.home, 'bad-df');
    fs.writeFileSync(bad, '#!/bin/sh\necho garbage\n', { mode: 0o755 });
    sweep({ plusS: 7 * HOUR, env: { CCD_TMP_SWEEP_DF: bad } });
    expect(census().pressure).toBe(false);
  }, 120_000);

  it('the pause file stops the live arm as it stops today\'s', () => {
    liveSession();
    mk('old', { ageS: 20 * DAY });
    fs.writeFileSync(path.join(h.home, '.ccrc', 'tmp-sweep-paused'), '');
    arm();
    const r = sweep();
    expect(r.out).toMatch(/paused/);
    expect(exists(censusPath())).toBe(false);
    expect(quarantined()).toEqual([]);
  }, 120_000);

  it('--dry-run lists would-move rows and writes nothing', () => {
    liveSession();
    const e = mk('old', { ageS: 20 * DAY });
    arm();
    const r = sweep({ args: ['--dry-run'] });
    expect(r.out).toContain('would-move scratch ./');
    expect(exists(e)).toBe(true);
    expect(exists(censusPath())).toBe(false);
  }, 120_000);

  it('the dead pass leaves the quarantine alone, however old what is inside', () => {
    const pid = liveSession();
    mk('old', { ageS: 20 * DAY });
    arm();
    sweep();
    process.kill(pid, 'SIGKILL');
    fs.rmSync(path.join(h.home, '.claude', 'sessions', `${pid}.json`));
    setTimes(quarantine(), Math.floor(Date.now() / 1000) - 20 * DAY);   // every level of it, so the dead pass would call it stale
    const r = sweep({ plusS: HOUR });
    expect(r.code, r.err).toBe(0);
    expect(quarantined()).toEqual([`${U.live}/old`]);
  }, 120_000);

  it('the dead arm\'s age is the pressure age too, and only under measured pressure', () => {
    liveSession();
    const dead = path.join(unit(U.dead), 'scratchpad');
    fs.mkdirSync(dead, { recursive: true });
    fs.writeFileSync(path.join(dead, 'f'), 'x');
    setTimes(unit(U.dead), Math.floor(Date.now() / 1000) - 3 * DAY);
    const first = sweep();
    expect(first.code, first.err).toBe(0);
    expect(exists(unit(U.dead)), '3 days old is under the 7-day age').toBe(true);
    sweep({ env: { FAKE_DF_PCT: '93' } });
    expect(exists(unit(U.dead)), 'under pressure a dead unit goes at 2 days').toBe(false);
  }, 120_000);

  it('the roots: today\'s, /tmp/claude-<uid> when it differs, and a witnessed child leaf, each named in the census', () => {
    liveSession();
    const tmpRoot = path.join(h.home, 'tmp-base', `claude-${UID_}`);
    fs.mkdirSync(tmpRoot, { recursive: true });
    const leaf = path.join(h.home, '.cc-tmp', 'child-a', `claude-${UID_}`);
    fs.mkdirSync(leaf, { recursive: true });
    fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
    fs.writeFileSync(path.join(reg(), 'tmproots', 'child-a'), 'v=1 id=child-a\n');
    const unwitnessed = path.join(h.home, '.cc-tmp', 'child-b', `claude-${UID_}`);
    fs.mkdirSync(unwitnessed, { recursive: true });
    const tmpUnit = path.join(tmpRoot, PROJ, U.live);
    const e1 = mk('in-tmp', { ageS: 20 * DAY, unitDir: tmpUnit });
    const e2 = mk('in-leaf', { ageS: 20 * DAY, unitDir: path.join(leaf, PROJ, U.live) });
    const e3 = mk('in-unwitnessed', { ageS: 20 * DAY, unitDir: path.join(unwitnessed, PROJ, U.live) });
    arm();
    const r = sweep({ env: { CCD_TMP_SWEEP_TMP_BASE: path.join(h.home, 'tmp-base') } });
    expect(r.code, r.err).toBe(0);
    const c = census();
    expect(c.roots.map((x) => x.arm)).toEqual(['primary', 'tmp', 'child']);
    expect(exists(e1)).toBe(false);
    expect(exists(e2)).toBe(false);
    expect(exists(e3), 'a leaf with no witness is not a root').toBe(true);
    expect(fs.readdirSync(path.join(leaf, '.ccd-tmp-quarantine', U.live)).length).toBe(1);
  }, 120_000);

  it('a witnessed incarnation leaf `<id>+<inc>` is a child root as a flat one is (spec 2026-12-02 §5.5)', () => {
    liveSession();
    const leaf = path.join(h.home, '.cc-tmp', 'child-a+a1b2', `claude-${UID_}`);
    fs.mkdirSync(leaf, { recursive: true });
    fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
    fs.writeFileSync(path.join(reg(), 'tmproots', 'child-a+a1b2'), 'v=2 id=child-a inc=a1b2\n');
    const e = mk('in-leaf', { ageS: 20 * DAY, unitDir: path.join(leaf, PROJ, U.live) });
    arm();
    const r = sweep();
    expect(r.code, r.err).toBe(0);
    expect(census().roots.map((x) => x.arm)).toEqual(['primary', 'child']);
    expect(exists(e)).toBe(false);
  }, 120_000);

  it('pressure is per root: a leaf on a full filesystem shortens the ages for its own entries only', () => {
    liveSession();
    const leaf = path.join(h.home, '.cc-tmp', 'child-a', `claude-${UID_}`);
    fs.mkdirSync(leaf, { recursive: true });
    fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
    fs.writeFileSync(path.join(reg(), 'tmproots', 'child-a'), 'v=1 id=child-a\n');
    const inPrimary = mk('in-primary', { ageS: 4 * DAY });
    const inLeaf = mk('in-leaf', { ageS: 4 * DAY, unitDir: path.join(leaf, PROJ, U.live) });
    const df = path.join(h.home, 'split-df');
    fs.writeFileSync(df, '#!/bin/sh\ncase "$3" in *child-a*) p=93;; *) p=10;; esac\n'
      + 'echo "Filesystem 1024-blocks Used Available Capacity Mounted on"\n'
      + 'echo "fake 100000 $((p * 1000)) $((100000 - p * 1000)) ${p}% /"\n', { mode: 0o755 });
    arm();
    const r = sweep({ env: { CCD_TMP_SWEEP_DF: df } });
    expect(r.code, r.err).toBe(0);
    expect(census().pressure, 'one root under pressure').toBe(true);
    expect(exists(inLeaf), 'the pressured leaf takes the 3-day age').toBe(false);
    expect(exists(inPrimary), 'the other root keeps the 14-day age').toBe(true);
  }, 120_000);

  it('a root that is a link, or not ours, is not walked', () => {
    liveSession();
    const real = path.join(h.home, 'real-root');
    fs.mkdirSync(real, { recursive: true });
    fs.mkdirSync(path.join(h.home, 'tmp-base'), { recursive: true });
    fs.symlinkSync(real, path.join(h.home, 'tmp-base', `claude-${UID_}`));
    const e = mk('x', { ageS: 20 * DAY, unitDir: path.join(real, PROJ, U.live) });
    arm();
    sweep({ env: { CCD_TMP_SWEEP_TMP_BASE: path.join(h.home, 'tmp-base') } });
    expect(census().roots.map((x) => x.arm)).toEqual(['primary']);
    expect(exists(e)).toBe(true);
  }, 120_000);
});

describe('the size budget', () => {
  /** A session with entries of `kb` KiB each, ages in hours oldest first; returns their paths. */
  const sizes = (spec: [string, number, number][]): string[] => spec.map(([n, kb, ageH]) => mk(n, { ageS: ageH * HOUR, kb }));
  const session = (c: Census): Census['sessions'][number] => c.sessions.find((s) => s.uuid === U.live)!;

  it('over budget, first sighting: overSince and enforceAt are recorded, and nothing is moved (notice only)', () => {
    liveSession();
    const es = sizes([['a', 400, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]);
    arm();
    sweep();
    const b = session(census()).budget;
    expect(b.state).toBe('over');
    expect(b.overSince).toBeGreaterThan(0);
    expect(b.enforceAt).toBe(b.overSince! + 24 * HOUR * 1000);
    expect(es.every(exists)).toBe(true);
    expect(census().moved).toEqual([]);
  }, 120_000);

  it('still over 24 h later: the oldest unheld entries untouched for 48 h are moved oldest-first until under 15 GiB, and no further', () => {
    liveSession();
    const [a, b, c, d] = sizes([['a', 400, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string, string, string, string];
    arm();
    sweep();
    const r = sweep({ plusS: 25 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect([a, b, c, d].map(exists)).toEqual([false, false, true, true]);
    const c2 = census();
    expect(c2.moved.map((m) => [m.name, m.kind, m.shadow])).toEqual([['a', 'budget', false], ['b', 'budget', false]]);
    expect(session(c2).bytes).toBeLessThanOrEqual(TARGET);
    expect(c2.moved.every((m) => m.bytes >= 400 * KB)).toBe(true);
    expect(session(c2).budget.removedBytes).toBe(c2.moved[0]!.bytes + c2.moved[1]!.bytes);
    expect(session(c2).budget.state).toBe('enforced');
  }, 120_000);

  it('an entry touched within 48 h is never moved even while the session stays over; the census reads over-unremovable and lists it with why', () => {
    liveSession();
    const [a, r1, r2] = sizes([['a', 400, 5 * 24], ['recent-1', 700, 1], ['recent-2', 700, 2]]) as [string, string, string];
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect([a, r1, r2].map(exists)).toEqual([false, true, true]);
    const b = session(census()).budget;
    expect(b.state).toBe('over-unremovable');
    expect(b.kept).toEqual([{ name: 'recent-2', why: 'touched-within-48h' }, { name: 'recent-1', why: 'touched-within-48h' }]);
    expect(b.overSince, 'the episode stays open').not.toBeNull();
  }, 120_000);

  it('a held entry is skipped, and the next-oldest is taken', () => {
    liveSession();
    const [a, b, c, d] = sizes([['a', 400, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string, string, string, string];
    hold({ cwd: a });
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect([a, b, c, d].map(exists)).toEqual([true, false, false, true]);
    expect(session(census()).budget.kept).toEqual([{ name: 'a', why: 'held' }]);
  }, 120_000);

  it('under a fake df at 93%: enforceAt equals overSince (no grace), and entries move on the first sighting', () => {
    liveSession();
    // 52 to 58 hours old: past the budget\'s 48 h floor, inside the 3-day pressure age of the plain arm.
    const es = sizes([['a', 400, 58], ['b', 400, 56], ['c', 400, 54], ['d', 400, 52]]);
    arm();
    const r = sweep({ env: { FAKE_DF_PCT: '93' } });
    expect(r.code, r.err).toBe(0);
    const b = session(census()).budget;
    expect(b.enforceAt).toBe(b.overSince);
    expect(es.map(exists)).toEqual([false, false, true, true]);
    expect(census().moved.every((m) => m.kind === 'budget')).toBe(true);
  }, 120_000);

  it('pressure that starts after the first sighting ends the grace at once', () => {
    liveSession();
    const es = sizes([['a', 400, 58], ['b', 400, 56], ['c', 400, 54], ['d', 400, 52]]);
    arm();
    sweep();
    expect(es.every(exists)).toBe(true);
    sweep({ plusS: HOUR, env: { FAKE_DF_PCT: '93' } });
    expect(es.map(exists)).toEqual([false, false, true, true]);
  }, 120_000);

  it('a child leaf\'s scratch counts toward its session', () => {
    liveSession();
    const leaf = path.join(h.home, '.cc-tmp', 'child-a', `claude-${UID_}`);
    fs.mkdirSync(path.join(reg(), 'tmproots'), { recursive: true });
    fs.writeFileSync(path.join(reg(), 'tmproots', 'child-a'), 'v=1 id=child-a\n');
    mk('p1', { ageS: 3 * DAY, kb: 400 });
    mk('p2', { ageS: 3 * DAY, kb: 400 });
    mk('l1', { ageS: 3 * DAY, kb: 400, unitDir: path.join(leaf, PROJ, U.live) });
    mk('l2', { ageS: 3 * DAY, kb: 400, unitDir: path.join(leaf, PROJ, U.live) });
    sweep();
    const s = session(census());
    expect(s.bytes).toBeGreaterThan(BUDGET);
    expect(s.budget.state, 'neither root alone is over; together they are').toBe('over');
  }, 120_000);

  it('quarantined bytes do not count', () => {
    liveSession();
    sizes([['a', 400, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]);
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect(quarantined().length).toBe(2);
    sweep({ plusS: 32 * HOUR });
    const s = session(census());
    // directory blocks differ by filesystem (tmpfs counts none), so bound by the two surviving 400 KB files
    expect(s.bytes).toBeGreaterThanOrEqual(2 * 400 * KB);
    expect(s.bytes).toBeLessThan(3 * 400 * KB);
    expect(s.budget.state, 'the 2 kept entries are under the budget: the episode ended').toBe('ok');
  }, 120_000);

  /** The env every fixture git runs with: a fixed identity, and auto-maintenance and auto-gc off (see the case below). */
  const GIT_ENV = (): NodeJS.ProcessEnv => ({
    ...h.env(), GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@x',
    GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'maintenance.auto', GIT_CONFIG_VALUE_0: 'false', GIT_CONFIG_KEY_1: 'gc.auto', GIT_CONFIG_VALUE_1: '0',
  });

  // A fixture's commits must not start git's auto-maintenance: it runs DETACHED, so it outlives the commit and
  // creates and removes `.git/objects/maintenance.lock` while `setTimes` walks the entry (readdir names the lock,
  // the lstat after it finds it gone: ENOENT). Nothing in the fixture git env may leave it on.
  it('the fixture git env never starts auto-maintenance (a detached maintenance.lock would race setTimes)', () => {
    const r = path.join(h.home, 'no-maint');
    fs.mkdirSync(r);
    const trace = path.join(h.home, 'no-maint.trace');
    const env = { ...GIT_ENV(), GIT_TRACE: trace };
    execFileSync('git', ['-C', r, 'init', '-q'], { env, stdio: 'ignore' });
    fs.writeFileSync(path.join(r, 'w'), 'x');
    execFileSync('git', ['-C', r, 'add', '-A'], { env, stdio: 'ignore' });
    execFileSync('git', ['-C', r, 'commit', '-q', '-m', 'w'], { env, stdio: 'ignore' });
    const spawned = fs.readFileSync(trace, 'utf8').split('\n').filter((l) => /run_command: git (maintenance run|gc) --auto/.test(l));
    expect(spawned).toEqual([]);
  });

  it('an entry holding a repository with an unpushed commit is kept as git-work-unrescued (before DR-20)', () => {
    liveSession();
    const [a] = sizes([['repo', 200, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string];
    const gitEnv = GIT_ENV();
    execFileSync('git', ['-C', a, 'init', '-q'], { env: gitEnv });
    execFileSync('git', ['-C', a, 'add', '-A'], { env: gitEnv });
    execFileSync('git', ['-C', a, 'commit', '-q', '-m', 'work'], { env: gitEnv });
    setTimes(a, NOW0 - 6 * DAY);
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect(exists(a)).toBe(true);
    expect(session(census()).budget.kept[0]).toEqual({ name: 'repo', why: 'git-work-unrescued' });
    expect(census().moved.map((m) => m.name)).toEqual(['b', 'c']);
  }, 120_000);

  it('a repository whose work every remote has is taken like any entry', () => {
    liveSession();
    const [a] = sizes([['repo', 200, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string];
    const gitEnv = GIT_ENV();
    const remote = path.join(h.home, 'remote.git');
    execFileSync('git', ['init', '-q', '--bare', remote], { env: gitEnv });
    execFileSync('git', ['-C', a, 'init', '-q'], { env: gitEnv });
    execFileSync('git', ['-C', a, 'add', '-A'], { env: gitEnv });
    execFileSync('git', ['-C', a, 'commit', '-q', '-m', 'work'], { env: gitEnv });
    execFileSync('git', ['-C', a, 'remote', 'add', 'origin', remote], { env: gitEnv });
    execFileSync('git', ['-C', a, 'push', '-q', 'origin', 'HEAD'], { env: gitEnv });
    execFileSync('git', ['-C', a, 'fetch', '-q', 'origin'], { env: gitEnv });
    setTimes(a, NOW0 - 6 * DAY);
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect(exists(a)).toBe(false);
  }, 120_000);

  const git = (cwd: string, ...a: string[]): void => { execFileSync('git', ['-C', cwd, ...a], { env: GIT_ENV(), stdio: 'ignore' }); };
  /** Runs a touching wrapper once and requires that it stamped `file`'s atime within `[fromS, toS]` and left its mtime,
   *  then puts back the times the case arranged. Without it, a wrapper whose touch did nothing would pass the cases
   *  below, whose assertions a missing touch meets too. */
  function wrapperStamps(dir: string, file: string, fromS: number, toS: number): void {
    const before = fs.statSync(file);
    execFileSync(path.join(dir, 'git'), ['--version'], { env: GIT_ENV(), stdio: 'ignore' });
    const after = fs.statSync(file);
    expect(after.atimeMs / 1000, `the wrapper in ${dir} did not stamp the atime of ${file}`).toBeGreaterThanOrEqual(fromS);
    expect(after.atimeMs / 1000, `the wrapper in ${dir} did not stamp the atime of ${file}`).toBeLessThanOrEqual(toS);
    expect(after.mtimeMs, 'the wrapper touches the atime only').toBe(before.mtimeMs);
    fs.utimesSync(file, before.atimeMs / 1000, before.mtimeMs / 1000);
  }
  /** A `git` that first touches one file's atime to the sweep's own clock, as a relatime mount does for a real read. */
  function touchingGit(file: string, whenS: () => number): string {
    const dir = path.join(h.home, 'gitwrap');
    fs.mkdirSync(dir, { recursive: true });
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh\n${touchAtSh({ sh: `$(cat "${path.join(dir, 'at')}")` }, `"${file}"`, { only: 'atime' })}\nexec "${real}" "${'$'}@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'at'), String(whenS()));
    wrapperStamps(dir, file, whenS(), whenS());
    return dir;
  }
  /** Like touchingGit, but the stamp is `at` plus the wall seconds elapsed since `start` was written: a probe that
   *  runs late in a pass stamps a late time on the sweep's frozen clock, as a relatime read does. */
  function lateTouchingGit(file: string): { dir: string; startPass: (atS: number) => void } {
    const dir = path.join(h.home, 'gitwrap-late');
    fs.mkdirSync(dir, { recursive: true });
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh\n${touchAtSh({ sh: `$(( $(cat "${path.join(dir, 'at')}") + $(date +%s) - $(cat "${path.join(dir, 'start')}") ))` }, `"${file}"`, { only: 'atime' })}\nexec "${real}" "$@"\n`, { mode: 0o755 });
    const startPass = (atS: number): void => { fs.writeFileSync(path.join(dir, 'at'), String(atS)); fs.writeFileSync(path.join(dir, 'start'), String(Math.floor(Date.now() / 1000))); };
    startPass(NOW0 - DAY);
    wrapperStamps(dir, file, NOW0 - DAY, NOW0 - DAY + 60);
    return { dir, startPass };
  }
  const pathWith = (dir: string): string => `${dir}:${process.env.PATH ?? ''}`;

  it('more than 50 repositories in one entry: the cap is a reason to keep it, never a silent stop (git-work-unrescued)', () => {
    liveSession();
    const [a] = sizes([['repo', 200, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string];
    // a chain of nested repositories, so the order the walk finds them in is their depth: the 56th, past the cap of 50, holds the only unpushed commit
    let r = a;
    for (let i = 0; i < 60; i += 1) {
      r = path.join(r, `r${i}`); fs.mkdirSync(r); git(r, 'init', '-q');
      fs.appendFileSync(path.join(r, '.git', 'info', 'exclude'), 'r*/\n');
      if (i === 55) { fs.writeFileSync(path.join(r, 'w'), 'x'); git(r, 'add', '-A'); git(r, 'commit', '-q', '-m', 'w'); }
    }
    setTimes(a, NOW0 - 6 * DAY);
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect(exists(a)).toBe(true);
    expect(session(census()).budget.kept[0]).toEqual({ name: 'repo', why: 'git-work-unrescued' });
  }, 180_000);

  it('more than 50 clean repositories are kept all the same: a truncated answer is not a clean one', () => {
    liveSession();
    const [a] = sizes([['repo', 200, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string];
    for (let i = 0; i < 52; i += 1) { const r = path.join(a, `r${i}`); fs.mkdirSync(r); git(r, 'init', '-q'); }
    setTimes(a, NOW0 - 6 * DAY);
    arm();
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect(exists(a)).toBe(true);
    expect(session(census()).budget.kept[0]).toEqual({ name: 'repo', why: 'git-work-unrescued' });
  }, 180_000);

  /** One kept-entry case: the shape `build` makes inside entry `a` must hold the budget's hand (git-work-unrescued). */
  function keptShape(build: (a: string, root: string) => void, env?: Record<string, string>): void {
    liveSession();
    const [a] = sizes([['repo', 200, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string];
    build(a, path.dirname(a));
    setTimes(a, NOW0 - 6 * DAY);
    arm();
    sweep({ env });
    sweep({ plusS: 25 * HOUR, env });
    expect(exists(a)).toBe(true);
    expect(session(census()).budget.kept[0]).toEqual({ name: 'repo', why: 'git-work-unrescued' });
  }

  it('a bare repository holding the only copy of a commit is kept (git-work-unrescued)', () => {
    keptShape((a) => {
      const bare = path.join(a, 'work.git');
      execFileSync('git', ['init', '-q', '--bare', bare], { env: GIT_ENV() });
      const clone = fs.mkdtempSync(path.join(h.home, 'gone-clone-'));
      git(clone, 'init', '-q'); fs.writeFileSync(path.join(clone, 'w'), 'x'); git(clone, 'add', '-A'); git(clone, 'commit', '-q', '-m', 'w');
      git(clone, 'push', '-q', bare, 'HEAD');
      fs.rmSync(clone, { recursive: true, force: true });
    });
  }, 180_000);

  it('a commit only a reflog names is work on no remote: kept (git-work-unrescued)', () => {
    keptShape((a) => {
      git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'a');
      fs.writeFileSync(path.join(a, 'b'), 'b'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'b');
      git(a, 'reset', '-q', '--hard', 'HEAD~1');
      const remote = path.join(h.home, 'reflog-remote.git');
      execFileSync('git', ['init', '-q', '--bare', remote], { env: GIT_ENV() });
      git(a, 'remote', 'add', 'origin', remote); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
    });
  }, 180_000);

  it('a clone whose only remote is a sibling bare repository inside the swept root is kept (git-work-unrescued)', () => {
    keptShape((a) => {
      const sib = path.join(a, 'sibling.git');
      execFileSync('git', ['init', '-q', '--bare', sib], { env: GIT_ENV() });
      const clone = path.join(a, 'clone'); fs.mkdirSync(clone);
      git(clone, 'init', '-q'); fs.writeFileSync(path.join(clone, 'w'), 'x'); git(clone, 'add', '-A'); git(clone, 'commit', '-q', '-m', 'w');
      git(clone, 'remote', 'add', 'origin', sib); git(clone, 'push', '-q', 'origin', 'HEAD'); git(clone, 'fetch', '-q', 'origin');
    });
  }, 180_000);

  it('a clone whose only remote is a sibling bare repository outside the entry but inside the swept root is kept (git-work-unrescued)', () => {
    keptShape((a, sp) => {
      const sib = path.join(sp, 'zz-sib.git');
      execFileSync('git', ['init', '-q', '--bare', sib], { env: GIT_ENV() });
      git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'w');
      git(a, 'remote', 'add', 'origin', sib); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
    });
  }, 180_000);

  /** A git that answers one subcommand successfully but not cleanly (or not at all): the answer is unmeasured, so the entry stays. */
  function noisyGit(sub: string, how: 'warn' | 'fail'): Record<string, string> {
    const dir = path.join(h.home, `gitnoisy-${sub}-${how}`);
    fs.mkdirSync(dir, { recursive: true });
    const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
    const act = how === 'warn' ? 'echo "warning: noisy" >&2' : 'exit 1';
    fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh\nfor a in "$@"; do if [ "$a" = "${sub}" ] || [ "$a" = "--is-bare-repository" -a "${sub}" = "rev-parse" ]; then ${act}; fi; done\nexec "${real}" "$@"\n`, { mode: 0o755 });
    return { PATH: pathWith(dir) };
  }
  function pushedShape(a: string): void {
    const remote = path.join(h.home, 'noisy-remote.git');
    execFileSync('git', ['init', '-q', '--bare', remote], { env: GIT_ENV() });
    git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'work');
    git(a, 'remote', 'add', 'origin', remote); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
  }
  it.each([['status', 'warn'], ['rev-list', 'warn'], ['rev-parse', 'fail']] as const)(
    'a pushed repository whose git %s answers %s is unmeasured and kept (git-work-unrescued)', (sub, how) => {
      liveSession();
      const [a] = sizes([['repo', 200, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]) as [string];
      pushedShape(a);
      setTimes(a, NOW0 - 6 * DAY);
      const env = noisyGit(sub, how);
      arm();
      sweep({ env });
      sweep({ plusS: 25 * HOUR, env });
      expect(exists(a)).toBe(true);
      expect(session(census()).budget.kept[0]).toEqual({ name: 'repo', why: 'git-work-unrescued' });
    }, 180_000);

  it.each([['--assume-unchanged'], ['--skip-worktree']])(
    'a pushed clone with an edit hidden by update-index %s is kept (git-work-unrescued)', (flag) => {
      keptShape((a) => {
        const remote = path.join(h.home, 'hidden-remote.git');
        execFileSync('git', ['init', '-q', '--bare', remote], { env: GIT_ENV() });
        git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'work');
        git(a, 'remote', 'add', 'origin', remote); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
        const f = 'data';
        git(a, 'update-index', flag, f);
        fs.appendFileSync(path.join(a, f), 'edit status cannot see');
      });
    }, 180_000);

  it('a reflog-only commit with the logs directory linked (rev-list reads none) is kept (git-work-unrescued)', () => {
    keptShape((a) => {
      const remote = path.join(h.home, 'logs-remote.git');
      execFileSync('git', ['init', '-q', '--bare', remote], { env: GIT_ENV() });
      git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'a');
      fs.writeFileSync(path.join(a, 'b'), 'b'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'b');
      git(a, 'reset', '-q', '--hard', 'HEAD~1');
      git(a, 'remote', 'add', 'origin', remote); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
      fs.renameSync(path.join(a, '.git', 'logs'), path.join(a, '.git', 'logs.real'));
      fs.symlinkSync('logs.real', path.join(a, '.git', 'logs'));
    });
  }, 180_000);

  it('an untracked file is dirty work even when the repository sets status.showUntrackedFiles=no (git-work-unrescued)', () => {
    keptShape((a) => {
      const remote = path.join(h.home, 'quiet-remote.git');
      execFileSync('git', ['init', '-q', '--bare', remote], { env: GIT_ENV() });
      git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'work');
      git(a, 'remote', 'add', 'origin', remote); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
      git(a, 'config', 'status.showUntrackedFiles', 'no');
      fs.writeFileSync(path.join(a, 'untracked-work'), 'not in any commit');
    });
  }, 180_000);

  /** A repository entry whose work a remote has, beside a recent entry that cannot go: the repository is the only way under. */
  function pushedRepo(): string {
    const [a] = sizes([['repo', 400, 6 * 24], ['recent', 1000, 1]]) as [string];
    const remote = path.join(h.home, 'remote.git');
    execFileSync('git', ['init', '-q', '--bare', remote], { env: GIT_ENV() });
    git(a, 'init', '-q'); git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'work');
    git(a, 'remote', 'add', 'origin', remote); git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
    setTimes(a, NOW0 - 6 * DAY);
    return a;
  }

  it('the sweep\'s own git read refreshes an atime to the sweep\'s clock, and the entry is still taken', () => {
    liveSession();
    const a = pushedRepo();
    const wrap = touchingGit(path.join(a, 'data'), () => NOW0 + 25 * HOUR);
    arm();
    sweep({ env: { PATH: pathWith(wrap) } });
    const r = sweep({ plusS: 25 * HOUR, env: { PATH: pathWith(wrap) } });
    expect(r.code, r.err).toBe(0);
    expect(exists(a), r.out + r.err).toBe(false);
    expect(census().moved.map((m) => m.name)).toContain('repo');
  }, 180_000);

  it('an entry probed and kept is not made "touched" by the probe at the next pass', () => {
    liveSession();
    const a = pushedRepo();
    fs.writeFileSync(path.join(a, 'w'), 'unpushed');
    git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'local');
    setTimes(a, NOW0 - 6 * DAY);
    const wrap = touchingGit(path.join(a, 'data'), () => NOW0 + 25 * HOUR);
    arm();
    sweep({ env: { PATH: pathWith(wrap) } });
    sweep({ plusS: 25 * HOUR, env: { PATH: pathWith(wrap) } });
    expect(exists(a), 'the unpushed commit keeps it').toBe(true);
    git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
    fs.writeFileSync(path.join(wrap, 'at'), String(NOW0 + 40 * HOUR));
    const r = sweep({ plusS: 40 * HOUR, env: { PATH: pathWith(wrap) } });
    expect(r.code, r.err).toBe(0);
    expect(exists(a), r.out + r.err).toBe(false);
  }, 180_000);

  it('a probe that runs seconds into the pass is still the probe: its atime is not a touch at the next pass', () => {
    liveSession();
    const a = pushedRepo();
    fs.writeFileSync(path.join(a, 'w'), 'unpushed');
    git(a, 'add', '-A'); git(a, 'commit', '-q', '-m', 'local');
    setTimes(a, NOW0 - 6 * DAY);
    const late = lateTouchingGit(path.join(a, 'data'));
    const slow = ccdStub(false, 3);
    arm();
    late.startPass(NOW0); sweep({ stub: slow, env: { PATH: pathWith(late.dir) } });
    late.startPass(NOW0 + 25 * HOUR); sweep({ plusS: 25 * HOUR, stub: slow, env: { PATH: pathWith(late.dir) } });
    expect(exists(a), 'the unpushed commit keeps it').toBe(true);
    git(a, 'push', '-q', 'origin', 'HEAD'); git(a, 'fetch', '-q', 'origin');
    late.startPass(NOW0 + 40 * HOUR);
    const r = sweep({ plusS: 40 * HOUR, stub: slow, env: { PATH: pathWith(late.dir) } });
    expect(r.code, r.err).toBe(0);
    expect(exists(a), r.out + r.err).toBe(false);
  }, 240_000);

  it('a scan that spends its entry bound does not starve the pre-move re-walk: shadow and live agree', () => {
    liveSession();
    sizes([['a', 400, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]);
    const env = { CCD_TMP_SWEEP_WALK_ENTRIES: '10' };
    sweep({ env });
    sweep({ plusS: 25 * HOUR, env });
    const shadowRows = census().moved.filter((m) => m.shadow).map((m) => m.name);
    expect(shadowRows.length).toBeGreaterThan(0);
    arm();
    const r = sweep({ plusS: 32 * HOUR, env });
    expect(r.code, r.err).toBe(0);
    expect(census().moved.filter((m) => !m.shadow).map((m) => m.name)).toEqual(shadowRows);
  }, 180_000);

  it('under 15 GiB the episode ends; over 20 GiB again starts a new one', () => {
    liveSession();
    const es = sizes([['a', 400, 3 * 24], ['b', 400, 3 * 24], ['c', 400, 3 * 24], ['d', 400, 3 * 24]]);
    sweep();
    const first = session(census()).budget.overSince;
    expect(first).not.toBeNull();
    for (const e of es.slice(0, 3)) fs.rmSync(e, { recursive: true });
    sweep({ plusS: 7 * HOUR });
    expect(session(census()).budget).toMatchObject({ state: 'ok', overSince: null, enforceAt: null });
    sizes([['e', 400, 3 * 24], ['f', 400, 3 * 24], ['g', 400, 3 * 24]]);
    sweep({ plusS: 14 * HOUR });
    const again = session(census()).budget;
    expect(again.state).toBe('over');
    expect(again.overSince).toBeGreaterThan(first!);
  }, 120_000);

  it('between 15 and 20 GiB an open episode neither ends nor enforces', () => {
    liveSession();
    const es = sizes([['a', 400, 3 * 24], ['b', 400, 3 * 24], ['c', 400, 3 * 24], ['d', 400, 3 * 24]]);
    arm();
    sweep();
    fs.rmSync(es[0]!, { recursive: true });
    sweep({ plusS: 25 * HOUR });
    expect(es.slice(1).every(exists), 'under the budget: nothing is taken').toBe(true);
    expect(session(census()).budget.overSince, 'but above the target: still the same episode').not.toBeNull();
  }, 120_000);

  it('shadow: would-remove (budget) rows, nothing moved', () => {
    liveSession();
    const es = sizes([['a', 400, 6 * 24], ['b', 400, 5 * 24], ['c', 400, 4 * 24], ['d', 400, 3 * 24]]);
    sweep();
    sweep({ plusS: 25 * HOUR });
    expect(es.every(exists)).toBe(true);
    expect(census().moved.map((m) => [m.name, m.kind, m.shadow])).toEqual([['a', 'budget', true], ['b', 'budget', true]]);
    expect(quarantined()).toEqual([]);
    const s = session(census());
    expect(s.bytes, 'the census measures the disk, not the hypothetical one').toBeGreaterThanOrEqual(4 * 400 * KB);
    expect(s.entries).toBe(4);
    expect(s.budget.state, 'shadow is never "enforced"').toBe('over');
    expect(s.budget.overSince).not.toBeNull();
    expect(s.budget.removedBytes).toBe(0);
  }, 120_000);

  it('shadow: an over-budget session whose overage is 14-day-old entries still records overSince and its measured bytes', () => {
    liveSession();
    const es = sizes([['a', 400, 15 * 24], ['b', 400, 15 * 24], ['c', 400, 15 * 24], ['d', 400, 15 * 24]]);
    sweep();
    expect(es.every(exists)).toBe(true);
    expect(census().moved.map((m) => [m.kind, m.shadow])).toEqual(Array(4).fill(['scratch', true]));
    const s = session(census());
    expect(s.bytes).toBeGreaterThanOrEqual(4 * 400 * KB);
    expect(s.entries).toBe(4);
    expect(s.budget.overSince).not.toBeNull();
    expect(s.budget.state).toBe('over');
  }, 120_000);

  it('an age-rule move comes first: the budget counts what it left', () => {
    liveSession();
    const [a, b] = sizes([['stale-1', 500, 20 * 24], ['stale-2', 500, 20 * 24], ['x', 400, 3 * 24]]) as [string, string, string];
    arm();
    sweep();
    expect([a, b].map(exists)).toEqual([false, false]);
    expect(session(census()).budget.state, '1.4 MB before the age rule, 400 KB after').toBe('ok');
  }, 120_000);

  it('the knobs can only be raised: a lowered budget is ignored, a raised one is honoured', () => {
    liveSession();
    sizes([['a', 400, 3 * 24], ['b', 400, 3 * 24]]);
    sweep({ env: { CCD_TMP_BUDGET_GB: '5', CCD_TMP_BUDGET_TARGET_GB: '1' } });
    expect(session(census()).budget.state, '800 KB is under 20 units; a lowered 5 is read as 20').toBe('ok');
    sizes([['c', 400, 3 * 24], ['d', 400, 3 * 24]]);
    sweep({ plusS: 7 * HOUR, env: { CCD_TMP_BUDGET_GB: '40' } });
    expect(session(census()).budget.state, '1.6 MB is under a raised 40 units').toBe('ok');
    sweep({ plusS: 14 * HOUR });
    expect(session(census()).budget.state).toBe('over');
  }, 120_000);

  it('a budget knob that is not a positive integer refuses the pass', () => {
    liveSession();
    const r = sweep({ env: { CCD_TMP_BUDGET_GB: 'lots' } });
    expect(r.code).toBe(1);
    expect(r.err).toContain('invalid-budget');
  }, 120_000);

  it('a huge budget knob with the production unit cannot wrap negative: nothing moves, no episode opens', () => {
    liveSession();
    sizes([['a', 400, 3 * 24], ['b', 400, 3 * 24]]);
    arm();
    const r = sweep({ env: { CCD_TMP_BUDGET_GB: '9999999999', CCD_TMP_BUDGET_TARGET_GB: '9999999999', CCD_TMP_BUDGET_UNIT_BYTES: '1073741824' } });
    expect(r.code).toBe(1);
    expect(r.err).toContain('invalid-budget');
    expect(quarantined().length).toBe(0);
    const big = sweep({ env: { CCD_TMP_BUDGET_GB: '999999', CCD_TMP_BUDGET_TARGET_GB: '999999', CCD_TMP_BUDGET_UNIT_BYTES: '1073741824' } });
    expect(big.code).toBe(0);
    expect(session(census()).budget.state).toBe('ok');
    expect(quarantined().length).toBe(0);
  }, 120_000);

  it('a journal left by a pass that died before its census is folded into the next census', () => {
    liveSession();
    sweep();
    const row = { seq: 41, id: 'ws-a', uuid: U.live, name: 'x', kind: 'scratch', bytes: 1, at: census().at, shadow: false, quarantine: 'q', from: 'f', root: 'r' };
    fs.writeFileSync(`${censusPath()}.journal`, JSON.stringify(row) + '\n');
    sweep();
    const c = census();
    expect(c.moved.map((m) => m.seq)).toContain(41);
    expect(c.seq).toBeGreaterThanOrEqual(41);
    expect(fs.existsSync(`${censusPath()}.journal`)).toBe(false);
  }, 120_000);

  it('the census is replaced whole by a rename: no temp file is left beside it', () => {
    liveSession();
    sweep();
    expect(kids(path.join(h.home, '.ccrc')).filter((n) => n.includes('tmp-sweep.json'))).toEqual(['tmp-sweep.json']);
  }, 120_000);
});

describe('the inode budget (D-6920, #1411): measured and told, never enforced', () => {
  /** One "million" is this many inodes here, so the 1M default budget is 100 inodes and its 75% target is 75. */
  const IU = 100;
  const env = (o: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({ CCD_TMP_INODE_UNIT: String(IU), ...o });
  const session = (c: Census): Census['sessions'][number] => c.sessions.find((s) => s.uuid === U.live)!;
  /** A top-level entry of `n` empty files: n + 1 inodes (the directory itself counts). */
  function mkMany(name: string, n: number, ageS = 1 * DAY): string {
    const d = path.join(unit(), 'scratchpad', name);
    fs.mkdirSync(d, { recursive: true });
    for (let i = 0; i < n; i++) fs.writeFileSync(path.join(d, `f${i}`), '');
    setTimes(d, NOW0 - ageS);
    return d;
  }

  it('the census carries each session\'s exact inode count, with the entry directories counted', () => {
    liveSession();
    mkMany('a', 9); mkMany('b', 19);
    const r = sweep({ env: env() });
    expect(r.code, r.err).toBe(0);
    const s = session(census());
    expect(s.inodes).toBe(10 + 20);
    expect(s.inodesAtLeast).toBe(30);
    expect(s.inodeBudget).toMatchObject({ state: 'ok', overSince: null });
  }, 120_000);

  it('a hardlinked file is one inode however many names it has (st_nlink dedup), across a session\'s entries', () => {
    liveSession();
    const a = mkMany('a', 1);
    const b = mkMany('b', 0);
    for (let i = 0; i < 5; i++) fs.linkSync(path.join(a, 'f0'), path.join(a, `l${i}`));
    fs.linkSync(path.join(a, 'f0'), path.join(b, 'other'));
    sweep({ env: env() });
    expect(session(census()).inodes, 'a, b, and the one shared file').toBe(3);
  }, 120_000);

  it('the largest entries by inodes are named, biggest first, at most five', () => {
    liveSession();
    for (let i = 1; i <= 6; i++) mkMany(`e${i}`, i * 3);
    sweep({ env: env() });
    expect(session(census()).inodeTop).toEqual([
      { name: 'e6', inodes: 19 }, { name: 'e5', inodes: 16 }, { name: 'e4', inodes: 13 }, { name: 'e3', inodes: 10 }, { name: 'e2', inodes: 7 },
    ]);
  }, 120_000);

  it('over the inode budget: nothing at all is moved, armed, not even an entry past the 48 h floor that the overage takes in', () => {
    liveSession();
    const big = mkMany('big', 150, 1 * DAY);
    // 5 days: past the byte budget's 48 h floor, inside the 14-day age rule, and its 31 inodes sit inside the 82-inode
    // overage, so an inode rule that took entries the way the byte budget does would take this one first
    const old = mkMany('old', 30, 5 * DAY);
    arm();
    sweep({ env: env() });
    expect(exists(big)).toBe(true);
    expect(exists(old), 'nothing is removed for inodes').toBe(true);
    expect(quarantined()).toEqual([]);
    expect(census().moved).toEqual([]);
    const s = session(census());
    expect(s.inodes).toBe(151 + 31);
    expect(s.inodeBudget!.state).toBe('over');
    expect(s.inodeBudget!.overSince).toBeGreaterThan(0);
    expect(s.budget.state, 'the byte budget is untouched').toBe('ok');
  }, 120_000);

  it('exactly at the budget is not over; one more inode is', () => {
    liveSession();
    mkMany('a', 99);
    sweep({ env: env() });
    expect(session(census()).inodeBudget!.state).toBe('ok');
    fs.writeFileSync(path.join(unit(), 'scratchpad', 'a', 'extra'), '');
    sweep({ plusS: 7 * HOUR, env: env() });
    expect(session(census()).inodes).toBe(101);
    expect(session(census()).inodeBudget!.state).toBe('over');
  }, 120_000);

  it('a walk that cannot finish reports unmeasured, never a low number; its lower bound still says "at least"', () => {
    liveSession();
    mkMany('a', 60);
    const r = sweep({ env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '30' }) });
    expect(r.code, r.err).toBe(0);
    const s = session(census());
    expect(s.inodes, 'unmeasured').toBeNull();
    expect(s.inodesAtLeast).toBeGreaterThan(0);
    expect(s.inodesAtLeast).toBeLessThanOrEqual(30);
    expect(s.inodeBudget!.state).toBe('unmeasured');
  }, 120_000);

  it('an unfinished walk whose lower bound already passes the budget is over (the 27M-inode tree never finishes)', () => {
    liveSession();
    mkMany('a', 200);
    sweep({ env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '150' }) });
    const s = session(census());
    expect(s.inodes).toBeNull();
    expect(s.inodesAtLeast).toBeGreaterThan(100);
    expect(s.inodeBudget!.state).toBe('over');
    expect(s.inodeTop![0]!.name).toBe('a');
  }, 120_000);

  /** A second live session (`ws-b`): its own fake claude publishing U2, and a registry row. Its uuid sorts after U.live. */
  const U2 = '44444444-4444-4444-8444-444444444444';
  function secondSession(): void {
    fs.mkdirSync(path.join(unit(U2), 'scratchpad'), { recursive: true });
    fs.writeFileSync(path.join(reg(), 'ws-b.uuid'), `${U2}\n`);
    fakeClaude(`--resume ${U2}`);
  }
  const sessionOf = (c: Census, u: string): Census['sessions'][number] => c.sessions.find((s) => s.uuid === u)!;

  it('the shared walk counter does not starve the same sessions every pass: the next pass starts with the ones left unmeasured', () => {
    liveSession();
    secondSession();
    mkMany('a', 60);
    const b = path.join(unit(U2), 'scratchpad', 'b');
    fs.mkdirSync(b);
    for (let i = 0; i < 5; i++) fs.writeFileSync(path.join(b, `f${i}`), '');
    setTimes(b, NOW0 - DAY);
    const e = env({ CCD_TMP_SWEEP_WALK_ENTRIES: '40' });
    expect(sweep({ env: e }).code).toBe(0);
    const c1 = census() as Census & { walkFirst?: string[] };
    expect(sessionOf(c1, U2).inodes, 'the first pass spends the counter on ws-a').toBeNull();
    expect(c1.walkFirst, 'the never-started session first, then the one that ran the counter out').toEqual([U2, U.live]);
    expect(sweep({ plusS: 7 * HOUR, env: e }).code).toBe(0);
    const c2 = census() as Census & { walkFirst?: string[] };
    expect(sessionOf(c2, U2).inodes, 'the next pass walks ws-b first and finishes it').toBe(6);
    expect(sessionOf(c2, U.live).inodes).toBeNull();
    expect(c2.walkFirst).toEqual([U.live]);
  }, 120_000);

  it('a walk unmeasured three passes running with a lower bound that keeps growing is told once, as "at least"', () => {
    liveSession();
    mkMany('a', 200);
    // the lower bound stays under the 100-inode budget, so only the growth can open the episode
    sweep({ env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '30' }) });
    expect(session(census()).inodeBudget).toMatchObject({ state: 'unmeasured', overSince: null });
    sweep({ plusS: 7 * HOUR, env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '45' }) });
    expect(session(census()).inodeBudget, 'two passes are not yet three').toMatchObject({ state: 'unmeasured', overSince: null });
    sweep({ plusS: 14 * HOUR, env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '60' }) });
    const s = session(census());
    expect(s.inodes).toBeNull();
    expect(s.inodesAtLeast).toBeLessThan(100);
    expect(s.inodeBudget!.state).toBe('growing');
    const since = s.inodeBudget!.overSince;
    expect(since).toBeGreaterThan(0);
    sweep({ plusS: 21 * HOUR, env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '75' }) });
    expect(session(census()).inodeBudget, 'the same episode: told once').toMatchObject({ state: 'growing', overSince: since });
    const got = parseTmpSweepCensus(fs.readFileSync(censusPath(), 'utf8'));
    expect(got).not.toBeNull();
  }, 120_000);

  it('an unmeasured walk whose lower bound does not grow is not told', () => {
    liveSession();
    mkMany('a', 200);
    for (const [i, n] of [[0, '30'], [1, '45'], [2, '45'], [3, '45']] as const) sweep({ plusS: i * 7 * HOUR, env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: n }) });
    expect(session(census()).inodeBudget).toMatchObject({ state: 'unmeasured', overSince: null });
  }, 120_000);

  it('the episode ends only on a finished count under 75% of the budget; between the two it stays open, unmeasured never ends it', () => {
    liveSession();
    const a = mkMany('a', 150);
    sweep({ env: env() });
    const first = session(census()).inodeBudget!.overSince;
    expect(first).not.toBeNull();
    for (let i = 0; i < 70; i++) fs.rmSync(path.join(a, `f${i}`));
    sweep({ plusS: 7 * HOUR, env: env() });
    expect(session(census()).inodes).toBe(81);
    expect(session(census()).inodeBudget, 'between 75 and 100: same episode').toMatchObject({ state: 'over', overSince: first });
    sweep({ plusS: 14 * HOUR, env: env({ CCD_TMP_SWEEP_WALK_ENTRIES: '10' }) });
    expect(session(census()).inodeBudget, 'unmeasured does not end it').toMatchObject({ state: 'over', overSince: first });
    for (let i = 70; i < 100; i++) fs.rmSync(path.join(a, `f${i}`));
    sweep({ plusS: 21 * HOUR, env: env() });
    expect(session(census()).inodes).toBe(51);
    expect(session(census()).inodeBudget).toMatchObject({ state: 'ok', overSince: null });
  }, 120_000);

  it('the knob can only be raised: CCD_TMP_INODE_BUDGET_M of 2 doubles the budget, 0 is refused', () => {
    liveSession();
    mkMany('a', 150);
    sweep({ env: env({ CCD_TMP_INODE_BUDGET_M: '2' }) });
    expect(session(census()).inodeBudget!.state).toBe('ok');
    const bad = sweep({ env: env({ CCD_TMP_INODE_BUDGET_M: '0' }) });
    expect(bad.code).toBe(1);
    expect(bad.err).toMatch(/invalid-budget: CCD_TMP_INODE_BUDGET_M/);
  }, 120_000);
});
