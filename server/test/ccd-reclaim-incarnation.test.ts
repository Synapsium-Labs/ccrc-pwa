// Temp root cleanup PR 6 (spec 2026-12-02 §5.1, §5.2): the reclaim and expiry tail acts on the ROW'S OWN temp root,
// `~/.cc-tmp/<id>+<inc>` named by `$REG/<id>.tmpinc` (`_ws_tmproot_of`), never on the flat `~/.cc-tmp/<id>` an earlier
// session of the same name may have left; the rows rung measures that same root; and an earlier incarnation's root,
// rowless once its reclaim kept it, is collected as superseded while a later child of the name runs.
// FIXTURE HOMES ONLY (`makePrHarness`): the child is minted through the REAL `cmd_ws_add --child`, and every verb runs
// as a SOURCED function. Linux only where the in-use probe and the collector measure.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { WS_ADD } from './ccdWsHelpers.js';
import { CHILD_ID, childReclaimVerb, childTmpName, evalOf, makeChild } from './childReclaimFixture.js';
import { eventsOf } from './lifecycleHelpers.js';
import { IDLE_FLOOR_SEAM, docOf } from './wsCollectFixture.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-reclaim-incarnation-'); });
afterEach(() => { h.cleanup(); });

const LINUX = process.platform === 'linux';
const reg = (): string => path.join(h.home, '.cc-sessions');
const leafOf = (name: string): string => path.join(h.home, '.cc-tmp', name);
const witnessOf = (name: string): string => path.join(reg(), 'tmproots', name);
const NOBODY = '_ws_path_users() { _WS_PATH_USERS_PIDS=""; return 0; };';
const IN_USE = 'CCD_RECLAIM_TMPROOT_WAIT_S=0; _ws_path_users() { _WS_PATH_USERS_PIDS=4242; _WS_PATH_USERS_WHY="pid 4242 (a stub)"; return 1; };';

/** A minted child whose own root the real writer has witnessed (its first spawn's `_child_tmpdir`). */
function mintedChild(): string {
  makeChild(h, { minted: true });
  const tn = childTmpName(h);
  expect(tn, 'the CONTROL: ws-add minted an incarnation').toMatch(new RegExp(`^${CHILD_ID}\\+[0-9a-z]{4}$`));
  h.sh(`_child_tmpdir ${CHILD_ID} >/dev/null`);
  fs.writeFileSync(path.join(leafOf(tn), 'scratch.txt'), 'scratch\n');
  return tn;
}
const reclaim = (pre: string): Record<string, unknown> => {
  const r = childReclaimVerb(h, evalOf(h).token, { pre });
  expect(r.code, r.stdout + r.stderr).toBe(0);
  return JSON.parse(r.stdout) as Record<string, unknown>;
};

describe.skipIf(!LINUX)('the tail acts on the row\'s own temp root', () => {
  it('removes `<id>+<inc>` and its v=2 witness, and never touches a flat root of the same name', () => {
    const tn = mintedChild();
    fs.mkdirSync(path.join(leafOf(CHILD_ID), 'old'), { recursive: true });
    fs.writeFileSync(path.join(leafOf(CHILD_ID), 'old', 'f'), 'an earlier session\'s\n');
    expect(reclaim(NOBODY)).toMatchObject({ reclaimed: CHILD_ID, tmpRootKept: null });
    expect(fs.existsSync(leafOf(tn)), 'the row\'s root').toBe(false);
    expect(fs.existsSync(witnessOf(tn)), 'its witness').toBe(false);
    expect(fs.existsSync(path.join(leafOf(CHILD_ID), 'old', 'f')), 'the flat root an earlier session left').toBe(true);
    expect(h.reg(CHILD_ID, 'tmpinc'), '_reg_purge drops the field with the row').toBeNull();
  }, 90_000);

  it('a root kept in use is named, `<id>+<inc>`, on the done row, and keeps its witness', () => {
    const tn = mintedChild();
    const before = fs.readFileSync(witnessOf(tn), 'utf8');
    expect(reclaim(IN_USE)).toMatchObject({ reclaimed: CHILD_ID, tmpRootKept: 'in-use' });
    const done = eventsOf(h.home, 'reclaim').find((e) => e['outcome'] === 'done')!;
    expect(String(done['detail'])).toContain(`temp root ${leafOf(tn)} kept (in-use)`);
    expect((done['meas'] as Record<string, unknown>)['tmpInc'], 'the server names the kept root by it').toBe(tn.split('+')[1]);
    expect(fs.readFileSync(witnessOf(tn), 'utf8')).toBe(before);
  }, 90_000);

  it('a `.tmpinc` that names no root: the rows rung cannot measure the leaf, so the reclaim is refused unmeasured', () => {
    makeChild(h, { minted: true });
    fs.rmSync(path.join(reg(), `${CHILD_ID}.tmpinc`));
    fs.mkdirSync(path.join(reg(), `${CHILD_ID}.tmpinc`));
    const a = evalOf(h);
    expect(a.verdict).toBe('unmeasured');
    expect(a.detail).toContain(`${CHILD_ID}.tmpinc names no temp root`);
  }, 90_000);

  it('a tail that cannot name the row\'s root (its `.tmpinc` turned unreadable after the rungs) keeps it unmeasured, and says so', () => {
    const tn = mintedChild();
    // Only the tail's own read fails: the rungs before it read the field as ccd wrote it.
    const TAIL_CANNOT_NAME = 'eval "_orig_of() $(declare -f _ws_tmproot_of | tail -n +2)";'
      + ' _ws_tmproot_of() { [[ "${FUNCNAME[1]-}" != _ws_reclaim_tail ]] || return 2; _orig_of "$@"; };';
    expect(reclaim(`${NOBODY} ${TAIL_CANNOT_NAME}`)).toMatchObject({ reclaimed: CHILD_ID, tmpRootKept: 'unmeasured' });
    expect(fs.existsSync(leafOf(tn)), 'the root nobody named stands').toBe(true);
    const done = eventsOf(h.home, 'reclaim').find((e) => e['outcome'] === 'done')!;
    expect(String(done['detail'])).toContain(`temp root of ${CHILD_ID}, unnamed, kept (unmeasured)`);
    expect(String(done['detail'])).toContain('does not name a temp root ccd minted');
    expect((done['meas'] as Record<string, unknown>)['tmpInc'], 'no root named: the server guesses no path').toBe('-');
  }, 90_000);

  it('the rows rung measures the row\'s own root: a session\'s tree inside it holds the reclaim', () => {
    const tn = mintedChild();
    const inner = path.join(leafOf(tn), 'nested-wt');
    fs.mkdirSync(inner, { recursive: true });
    fs.writeFileSync(path.join(reg(), 'demo-other-row.workdir'), `${inner}\n`);
    fs.writeFileSync(path.join(reg(), 'demo-other-row.uuid'), 'u\n');
    const a = evalOf(h);
    expect(a.verdict, a.detail).not.toBe('reclaimable');
    expect(a.detail).toContain('demo-other-row');
  }, 90_000);
});

describe.skipIf(!LINUX)('two children of one name, one after the other', () => {
  it('the first\'s root, kept at its reclaim and rowless, is collected as superseded while the second runs', () => {
    const first = mintedChild();
    expect(reclaim(IN_USE)).toMatchObject({ tmpRootKept: 'in-use' });
    expect(h.reg(CHILD_ID, 'uuid'), 'the first row is gone').toBeNull();
    // The second child of the name: the same slug, minted again by the real ws-add, for another run.
    h.sh(`${WS_ADD} CCD_WS_SLUG=quiet-basin cmd_ws_add --child 8 demo`);
    const second = childTmpName(h);
    expect(second, 'its own root').not.toBe(first);
    const a = h.run(`${IDLE_FLOOR_SEAM} cmd_ws_audit --session '${first}' --collect`);
    const doc = JSON.parse(a.stdout.trim().split('\n').pop() || '{}') as Record<string, unknown>;
    expect(doc['verdict'], a.stdout + a.stderr).toBe('collectable');
    const v = h.run(`${IDLE_FLOOR_SEAM} cmd_ws_collect --expect ${String(doc['token'])} --session '${first}'`);
    expect(v.code, v.stdout + v.stderr).toBe(0);
    expect(docOf(v.stdout)).toMatchObject({ collected: first });
    expect(fs.existsSync(leafOf(first))).toBe(false);
    expect(fs.existsSync(leafOf(second)), 'the second child\'s root stands').toBe(true);
  }, 120_000);
});
