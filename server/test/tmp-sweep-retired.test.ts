// Temp-root cleanup PR 7 (spec docs/superpowers/specs/2026-12-02-temp-root-cleanup-design.md §4.4): ccd-tmp-sweep's dead
// pass and a RETIRED session's Claude Code scratch. Driven against a FIXTURE HOME and a fixture root; ccd is asked
// through a stub that sources ccd's body (as tmp-sweep-live.test.ts's does), so its answer is the real reader's.
//
// TIME. A file's ctime cannot be set, so `CCD_TMP_SWEEP_NOW` (the sweep's clock seam) is moved AHEAD of the wall: a unit
// written now reads `plusS` old by ctime, while its mtime stays inside the dead pass's 7 days of the real clock.
//
// Linux-only, for the script's own reason (it reads /proc; its timer never installs on the Darwin arm).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawn } from 'node:child_process';
import { spawnSyncGroup } from './spawnGroup.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { makeCcdHarness, CCD, type CcdHarness } from './ccdWsHelpers.js';
import { fakeDf } from './tmpSweepHelpers.js';

beforeEach((ctx) => { if (process.platform !== 'linux') ctx.skip(); });

const REPO = path.resolve(__dirname, '../..');
const SWEEP = path.join(REPO, 'ccd', 'ccd-tmp-sweep');
const TAG = `fakeclaude-${randomBytes(4).toString('hex')}`;
const PROJ = '-home-fixture-worktrees-project-a-lane-a';
const HOUR = 3_600;
const U = {
  retired: 'a1a1a1a1-a1a1-4a1a-8a1a-a1a1a1a1a1a1',
  plain: 'b2b2b2b2-b2b2-4b2b-8b2b-b2b2b2b2b2b2',
};

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-tmp-sweep-retired-'); });
afterEach(() => { h.cleanup(); });

const root = (): string => path.join(h.home, 'claude-9999');
const unit = (u: string): string => path.join(root(), PROJ, u);
const reg = (): string => path.join(h.home, '.cc-sessions');
const exists = (p: string): boolean => fs.existsSync(p);

/** A session unit written now: fresh by the dead pass's 7 days, `plusS` old by ctime under the moved clock. */
function scratch(u: string): string {
  fs.mkdirSync(path.join(unit(u), 'scratchpad'), { recursive: true });
  fs.writeFileSync(path.join(unit(u), 'scratchpad', 'work.txt'), `${u}\n`);
  return unit(u);
}
/** The tombstone the reap, reclaim and expire tails write for `id`, naming its Claude Code uuid. */
function tombstone(id: string, uuid: string): void {
  fs.mkdirSync(path.join(reg(), '.reaped'), { recursive: true });
  fs.writeFileSync(path.join(reg(), '.reaped', `${id}.json`), JSON.stringify({ id, project: 'project-a', uuid }));
}
const arm = (): void => {
  fs.mkdirSync(path.join(h.home, '.ccrc'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.ccrc', 'tmp-sweep-live-arm'), '');
};
/** `ccd` as a stub that sources ccd's body and answers the two verbs the sweep asks. */
function ccdStub(): string {
  const f = path.join(h.home, 'ccd-stub');
  fs.writeFileSync(f, '#!/bin/bash\nexec 2>/dev/null\nverb="$1"; shift; args=("$@"); set --\n. "$CCD_SRC" || exit 1\n'
    + 'case "$verb" in path-users) cmd_path_users "${args[@]}" ;; ws-audit) cmd_ws_audit "${args[@]}" ;; *) exit 2 ;; esac\n', { mode: 0o755 });
  return f;
}

interface Run { code: number | null; out: string; err: string }
function sweep(o: { plusS: number; env?: NodeJS.ProcessEnv; args?: string[] }): Run {
  const r = spawnSyncGroup('bash', [SWEEP, ...(o.args ?? [])], {
    encoding: 'utf8', timeout: 120_000,
    env: {
      ...h.env(), CCD_SRC: CCD, CCD_TMP_SWEEP_ROOT: root(), CCD_TMP_SWEEP_CLAUDE_RE: `/${TAG}$`,
      TMPDIR: fs.realpathSync(path.dirname(h.home)), CCD_TMP_SWEEP_DF: fakeDf(h.home),
      CCD_TMP_SWEEP_TMP_BASE: path.join(h.home, 'no-tmp-base'),
      CCD_TMP_SWEEP_NOW: String(Math.floor(Date.now() / 1000) + o.plusS), CCD_TMP_SWEEP_CCD: ccdStub(), ...o.env,
    },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

describe('a retired uuid\'s unit goes after 6 hours of ctime quiet (spec §4.4)', () => {
  const setup = (): void => {
    fs.mkdirSync(root(), { recursive: true });
    scratch(U.retired); scratch(U.plain); tombstone('child-a', U.retired); arm();
  };

  it('7 hours on, the tombstoned uuid\'s unit goes; a unit no tombstone names keeps the 7 days of mtime', () => {
    setup();
    const r = sweep({ plusS: 7 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(unit(U.retired))).toBe(false);
    expect(exists(unit(U.plain))).toBe(true);
    expect(r.out).toMatch(/removed 1 unit\(s\) \(1 session dir\(s\), 0 loose\).*skipped 0 live, 0 in-use, 1 recent, 0 unreadable/);
  }, 120_000);

  it('5 hours on, it is still recent', () => {
    setup();
    const r = sweep({ plusS: 5 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(unit(U.retired))).toBe(true);
    expect(r.out).toMatch(/skipped 0 live, 0 in-use, 2 recent/);
  }, 120_000);

  it('--dry-run names it and removes nothing', () => {
    setup();
    const r = sweep({ plusS: 7 * HOUR, args: ['--dry-run'] });
    expect(r.code, r.err).toBe(0);
    expect(r.out.split('\n').filter((l) => l.startsWith('would-remove '))).toEqual([expect.stringContaining(`./${PROJ}/${U.retired} `)]);
    expect(exists(unit(U.retired))).toBe(true);
  }, 120_000);

  it('an archived row that carries the uuid keeps today\'s rule (ws-restore resumes the same uuid)', () => {
    setup();
    fs.writeFileSync(path.join(reg(), 'top-a.uuid'), `${U.retired}\n`);
    fs.writeFileSync(path.join(reg(), 'top-a.archived'), '');
    const r = sweep({ plusS: 7 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(unit(U.retired))).toBe(true);
  }, 120_000);

  it('a process holding it keeps it (the holder probe is unchanged)', () => {
    setup();
    const p = spawn('sleep', ['60'], { cwd: path.join(unit(U.retired), 'scratchpad'), stdio: 'ignore', detached: true });
    try {
      for (let i = 0; i < 200 && !fs.existsSync(`/proc/${p.pid}/cwd`); i += 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      const r = sweep({ plusS: 7 * HOUR });
      expect(r.code, r.err).toBe(0);
      expect(exists(unit(U.retired))).toBe(true);
      expect(r.out).toMatch(/skipped 0 live, 1 in-use/);
    } finally { try { process.kill(-p.pid!, 'SIGKILL'); } catch { /* already gone */ } }
  }, 120_000);

  it('the rule rides the live arm\'s marker: without it the unit keeps today\'s rule', () => {
    setup();
    fs.unlinkSync(path.join(h.home, '.ccrc', 'tmp-sweep-live-arm'));
    const r = sweep({ plusS: 7 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(unit(U.retired))).toBe(true);
  }, 120_000);

  it('a ccd that cannot answer leaves every unit on today\'s rule', () => {
    setup();
    const fail = path.join(h.home, 'ccd-fail');
    fs.writeFileSync(fail, `#!/bin/sh\necho ${U.retired}\nexit 1\n`, { mode: 0o755 });
    const r = sweep({ plusS: 7 * HOUR, env: { CCD_TMP_SWEEP_CCD: fail } });
    expect(r.code, r.err).toBe(0);
    expect(exists(unit(U.retired))).toBe(true);
  }, 120_000);

  it('a unit the retired uuid names that is not a session folder (a loose entry) keeps today\'s rule', () => {
    setup();
    fs.writeFileSync(path.join(root(), U.retired), 'x\n');
    const r = sweep({ plusS: 7 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(path.join(root(), U.retired))).toBe(true);
  }, 120_000);
});
