// Temp-root cleanup PR 7 (spec docs/superpowers/specs/2026-12-02-temp-root-cleanup-design.md §4.4): ccd-tmp-sweep's dead
// pass and a RETIRED session's Claude Code scratch. Driven against a FIXTURE HOME and a fixture root; ccd is asked
// through a stub that sources ccd's body (as tmp-sweep-live.test.ts's does), so its answer is the real reader's.
//
// TIME. A file's ctime cannot be set, so `CCD_TMP_SWEEP_NOW` (the sweep's clock seam) is moved AHEAD of the wall: a unit
// written now reads `plusS` old by ctime, while its mtime stays inside the dead pass's 7 days of the real clock.
//
// Linux-only, for the script's own reason (it reads /proc; its timer never installs on the Darwin arm).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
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
  const r = spawnSync('bash', [SWEEP, ...(o.args ?? [])], {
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

describe('today: the dead pass keeps a tombstoned uuid\'s unit for 7 days of mtime (characterisation)', () => {
  it('a unit written within 7 days is recent, tombstone or not, 7 hours on', () => {
    fs.mkdirSync(root(), { recursive: true });
    scratch(U.retired); scratch(U.plain); tombstone('child-a', U.retired); arm();
    const r = sweep({ plusS: 7 * HOUR });
    expect(r.code, r.err).toBe(0);
    expect(exists(unit(U.retired))).toBe(true);
    expect(exists(unit(U.plain))).toBe(true);
    expect(r.out).toMatch(/skipped 0 live, 0 in-use, 2 recent, 0 unreadable/);
  }, 120_000);
});
