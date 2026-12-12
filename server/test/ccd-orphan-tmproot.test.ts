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

describe('a tree under a temp root no standing child owns stays out of the lane\'s scope', () => {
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
});

describe('tmproot: a tree under a STANDING child\'s temp root is the orphan lane\'s (§4.3)', () => {
  it('the census classes it tmproot; clean, on a remote and idle 7 days, its audit mints a token', () => {
    childRow('child-a');
    const t = rootTree('child-a');
    expect(censusClass(t)).toBe('tmproot');
    const d = audit(t);
    expect([d.class, d.verdict, d.refusal], d.detail).toEqual(['tmproot', 'token', null]);
    expect(d.token).toMatch(/^[0-9a-f]{64}$/);
    expect(d.floorS).toBe(604800);
  }, 60_000);

  it('the rest of the ladder is unchanged: dirty, recent, on no remote, and a row that names the tree each refuse', () => {
    childRow('child-a');
    const dirty = rootTree('child-a', 'dirty-a'); fs.writeFileSync(path.join(dirty, 'notes.md'), 'draft\n');
    expect(audit(dirty).refusal).toBe('dirty');
    const recent = rootTree('child-a', 'recent-a');
    expect(audit(recent, 2).refusal).toBe('changed-recently');
    const ahead = rootTree('child-a', 'ahead-a');
    fs.writeFileSync(path.join(ahead, 'w.txt'), 'w\n'); h.git(ahead, 'add', 'w.txt'); h.git(ahead, 'commit', '-m', 'wip');
    const a = audit(ahead);
    expect([a.class, a.refusal, a.token], a.detail).toEqual(['tmproot', 'head-not-on-remote', null]);
    const named = rootTree('child-a', 'named-a');
    fs.writeFileSync(path.join(regDir(), 'other-b.uuid'), 'u\n'); fs.writeFileSync(path.join(regDir(), 'other-b.workdir'), named);
    expect(audit(named).refusal).toBe('registered');
  }, 90_000);

  it('the root counts only while its row stands: once the row goes, the tree is out of scope again', () => {
    childRow('child-a');
    const t = rootTree('child-a');
    expect(audit(t).class).toBe('tmproot');
    for (const f of ['uuid', 'child', 'workdir']) fs.unlinkSync(path.join(regDir(), `child-a.${f}`));
    expect(audit(t).refusal).toBe('out-of-scope');
  }, 60_000);

  it('a ~/.cc-tmp that is a link to another volume still counts, by the physical spelling git lists', () => {
    childRow('child-a');
    const vol = path.join(h.home, 'vol', 'cc-tmp'); fs.mkdirSync(vol, { recursive: true });
    fs.symlinkSync(vol, path.join(h.home, '.cc-tmp'));
    const t = rootTree('child-a');
    expect(t.startsWith(real(vol))).toBe(true);
    expect(censusClass(t)).toBe('tmproot');
    expect(audit(t).class).toBe('tmproot');
  }, 60_000);

  it('a tree directly at the root\'s own path is not inside it', () => {
    childRow('child-d');
    fs.mkdirSync(path.join(h.home, '.cc-tmp'), { recursive: true });
    h.git(path.join(h.home, 'projects', 'demo'), 'worktree', 'add', '-b', 'rv/child-d', path.join(h.home, '.cc-tmp', 'child-d'));
    expect(audit(real(path.join(h.home, '.cc-tmp', 'child-d'))).refusal).toBe('out-of-scope');
  }, 60_000);
});

describe('tmproot follows the row\'s own temp root once roots have incarnations (temp-root cleanup PR 6, §5.2)', () => {
  const inc = (id: string, v: string): void => { fs.writeFileSync(path.join(regDir(), `${id}.tmpinc`), `${v}\n`); };
  it('a tree under the row\'s own incarnation root `<id>+<inc>` is tmproot', () => {
    childRow('child-d'); inc('child-d', 'a1b2');
    expect(censusClass(rootTree('child-d+a1b2'))).toBe('tmproot');
  }, 60_000);
  it('a tree under an incarnation root that is not the row\'s (superseded) stays other: the collector takes the root whole', () => {
    childRow('child-e'); inc('child-e', 'a1b2');
    expect(censusClass(rootTree('child-e+zz99'))).toBe('other');
  }, 60_000);
  it('a tree under the flat root of a row that has an incarnation (superseded) stays other', () => {
    childRow('child-f'); inc('child-f', 'a1b2');
    expect(censusClass(rootTree('child-f'))).toBe('other');
  }, 60_000);
  it('a row whose `.tmpinc` names no root: never tmproot', () => {
    childRow('child-g'); inc('child-g', 'unminted');
    expect(censusClass(rootTree('child-g'))).toBe('other');
  }, 60_000);
});
