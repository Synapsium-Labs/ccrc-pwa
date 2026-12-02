// Temp-root cleanup PR 7 (spec docs/superpowers/specs/2026-12-02-temp-root-cleanup-design.md §4.3): the orphan lane's
// location class for a linked worktree inside a STANDING child's temp root (`~/.cc-tmp/<id>/…`). The row is the root's
// owner, not the tree's. The ladder is otherwise unchanged. A tree under a ROWLESS root stays the collector's.
// Every case runs on a FIXTURE HOME (`makeCcdHarness`); the audit and the census are read-only.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccrc-orphan-tmproot-'); h.makeRepo('demo'); });
afterEach(() => { h.cleanup(); });

const real = (p: string): string => fs.realpathSync(p);
const hex = (p: string): string => Buffer.from(p).toString('hex');
const NOW = Math.floor(Date.now() / 1000);
/** Nobody holds anything, and the newest change under the tree is `days` old (the probes this suite is not about). */
const stubs = (days = 8): string => '_ws_cwd_users() { return 0; };'
  + ' _ws_path_users_many() { local i; _WS_PATH_USERS_RCS=(); _WS_PATH_USERS_PIDS_OF=(); _WS_PATH_USERS_WHY_OF=();'
  + ' for i in "$@"; do _WS_PATH_USERS_RCS+=(0); _WS_PATH_USERS_PIDS_OF+=(""); _WS_PATH_USERS_WHY_OF+=(""); done; return 0; };'
  + ` _ws_collect_idle() { _WS_IDLE_NEWEST_NS="${NOW - days * 86400}000000000"; _WS_IDLE_COUNT=7; _WS_IDLE_WHY=''; _WS_IDLE_DETAIL=''; return 0; };`;

interface Doc { class: string; verdict: string; refusal: string | null; detail: string; token: string | null; floorS: number | null }
const audit = (p: string, days = 8): Doc =>
  JSON.parse(h.sh(`${stubs(days)} _ws_orphan_audit ${hex(p)} || true`).trim().split('\n').pop()!) as Doc;
const censusClass = (p: string): string | undefined =>
  (JSON.parse(h.sh('_ws_orphan_census').trim()) as { rows: { pathHex: string; class: string }[] }).rows
    .find((r) => r.pathHex === hex(p))?.class;

const regDir = (): string => path.join(h.home, '.cc-sessions');
/** A standing child row `id`: its uuid, its run and its workdir (a workspace elsewhere, never the tree). */
const childRow = (id: string): void => {
  fs.writeFileSync(path.join(regDir(), `${id}.uuid`), '0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e\n');
  fs.writeFileSync(path.join(regDir(), `${id}.child`), 'run-a\n');
  fs.writeFileSync(path.join(regDir(), `${id}.workdir`), path.join(h.home, 'worktrees', 'demo', id));
};
/** A linked worktree of `demo` inside the temp root of `id`, on a branch at origin's tip. */
const rootTree = (id: string, name = 'review-a'): string => {
  const at = path.join(h.home, '.cc-tmp', id, name);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  h.git(path.join(h.home, 'projects', 'demo'), 'worktree', 'add', '-b', `rv/${id}-${name}`, at);
  return real(at);
};

describe('today: a tree under a temp root is out of the lane\'s scope (characterisation)', () => {
  it('under a ROWLESS root: class other, refused out-of-scope (the collector\'s, through the leaf)', () => {
    const t = rootTree('gone-b');
    expect(censusClass(t)).toBe('other');
    const d = audit(t);
    expect([d.class, d.refusal], d.detail).toEqual(['other', 'out-of-scope']);
  }, 60_000);

  it('under a top-level row\'s same-named folder (a row with no .child has no temp root): class other', () => {
    fs.writeFileSync(path.join(regDir(), 'plain-c.uuid'), '0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f\n');
    const t = rootTree('plain-c');
    expect(censusClass(t)).toBe('other');
    expect(audit(t).refusal).toBe('out-of-scope');
  }, 60_000);

  it('under a STANDING child\'s root: class other, refused out-of-scope', () => {
    childRow('child-a');
    const t = rootTree('child-a');
    expect(censusClass(t)).toBe('other');
    const d = audit(t);
    expect([d.class, d.refusal], d.detail).toEqual(['other', 'out-of-scope']);
  }, 60_000);
});
