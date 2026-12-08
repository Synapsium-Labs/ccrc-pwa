// Programme limits (2026-12-07 spec §2.5), row E6 in the run-close lane: an open run nobody has moved warns its coordinator once
// per quiet stretch at `idleWarnDays` and closes at `idleCloseDays`, through the abandon arm, keeping its branch. Over a real store
// and the real `closeRun`; every other input is a scripted fake.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { abandonRefusal, closeRun, type CloseOutcome } from '../src/coord/close.js';
import { createRunVerdicts } from '../src/coord/runVerdicts.js';
import { createRunCloseMemory, runClosePass, type RunCloseLaneDeps } from '../src/coord/runCloseLane.js';
import type { ClaimantVerdict } from '../src/coord/reclaim.js';
import type { BranchFacts } from '../src/coord/runClose.js';
import type { RunWorkerTurn } from '../../shared/api.js';
import type { RunCloseChoice } from '../../shared/run-close.js';
import { DEFAULT_LIMITS } from '../../shared/programme-limits.js';
import type { Runner } from '../src/exec.js';
import { NotifyLog } from '../src/notifylog.js';
import { testDeps } from './helpers.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const DAY = 86_400_000;
const T0 = 1_800_000_000_000;
const ALIVE: ClaimantVerdict = { state: 'alive', why: 'live' };
const IDLE_TURN: RunWorkerTurn = { state: 'done', startedAt: T0 - 9 * DAY, endedAt: T0 - 9 * DAY };

interface Opts { choice?: RunCloseChoice; turn?: RunWorkerTurn | null | 'unmeasured'; busy?: number | null | 'unread'; openPr?: boolean | null }

const rig = async (o: Opts = {}) => {
  const home = mkTmp('ccrc-runclose-idle-');
  mkdirSync(path.join(home, '.cc-sessions'), { recursive: true });
  const ccd: string[][] = [];
  const run: Runner = async (_cmd, args) => { ccd.push(args); return { ran: true, code: 0, stdout: '', stderr: '' }; };
  const base = testDeps(home, run);
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  // The other groups are off, so only E6 reads.
  coord.setRunCloseChoice('never-started', 'off', 1);
  coord.setRunCloseChoice('claimant-gone', 'off', 1);
  coord.setRunCloseChoice('idle', o.choice ?? 'on', 1);
  const notifyLog = new NotifyLog(path.join(home, '.ccrc', 'notify.json'));
  await notifyLog.load();
  const verdicts = createRunVerdicts();
  const state = { clock: T0, turn: o.turn === undefined ? IDLE_TURN as RunWorkerTurn | null | 'unmeasured' : o.turn, busy: o.busy === undefined ? null : o.busy,
    openPr: o.openPr === undefined ? false as boolean | null : o.openPr };
  const memory = createRunCloseMemory();
  const deps = (): RunCloseLaneDeps => ({
    coord, verdicts, memory, notifyLog, now: () => state.clock,
    registryNames: async () => [],
    measure: async () => ALIVE,
    claimantBusyAt: () => state.busy,
    branchFacts: async (): Promise<BranchFacts> => ({ readAt: state.clock, openPr: state.openPr, unpushed: false }),
    childMark: async () => ({ kind: 'none' }),
    branchOpenPr: async () => state.openPr,
    workerTurn: () => state.turn,
    abandonRefusal: (id) => abandonRefusal(coord, id),
    serial: async (c, fn) => fn((runId, claimedBy, stillStuck, extra): Promise<CloseOutcome> =>
      closeRun({ coord: c, io: base.io, cfg: base.cfg, runCcd: base.runCcd }, runId, { intent: 'abandon' }, 'sweep', { claimedBy, stillStuck, ...extra })),
  });
  const pass = () => runClosePass(deps());
  /** A started work run of `programme-a` under `coord-a`, its worker `w-<id>`, with every act stamped `quietAgo` before T0. */
  const working = (quietAgo: number, wave = 1): number => {
    const r = coord.openRun({ program: 'programme-a', title: `T ${wave}`, project: 'demo', wave, waveOf: null, claimedBy: 'coord-a' });
    if (!('id' in r)) throw new Error(JSON.stringify(r));
    coord.db.prepare("UPDATE runs SET openedAt = ?, state = 'working', sessionId = ?, dispatchStartedAt = ?, branch = ? WHERE id = ?")
      .run(T0 - quietAgo, `w-${r.id}`, T0 - quietAgo, `ws/w-${r.id}`, r.id);
    coord.db.prepare('UPDATE run_events SET at = ? WHERE runId = ?').run(T0 - quietAgo, r.id);
    return r.id;
  };
  const stateOf = (id: number): string => (coord.run(id) as { run: { state: string } }).run.state;
  const detailOf = (id: number): string | null => (coord.db.prepare('SELECT closeDetail FROM runs WHERE id = ?').get(id) as { closeDetail: string | null }).closeDetail;
  const mail = () => coord.db.prepare('SELECT d.toId, m.subject, m.body, m.runId FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ORDER BY d.id')
    .all() as { toId: string; subject: string; body: string; runId: number | null }[];
  const feed = (): string[] => (coord.db.prepare('SELECT title FROM feed_events ORDER BY id').all() as { title: string }[]).map((r) => r.title);
  /** A run quiet since 5 days before T0, warned by a pass at T0, and the clock moved to its close day (T0 + 2 days). */
  const warnedToClose = async (wave = 1): Promise<number> => {
    const id = working(5 * DAY, wave);
    await pass();
    state.clock = T0 + 2 * DAY;
    return id;
  };
  return { coord, state, pass, working, warnedToClose, stateOf, detailOf, mail, feed, ccd };
};

describe('E6 armed', () => {
  it('a run quiet for 5 days gets one warning mail, and a second pass sends none', async () => {
    const r = await rig();
    const id = r.working(5 * DAY);
    await r.pass();
    expect(r.mail()).toEqual([expect.objectContaining({ toId: 'coord-a', subject: `run idle: ${id} programme-a`, runId: id })]);
    r.state.clock += 60_000;
    await r.pass();
    expect(r.mail()).toHaveLength(1);
    expect(r.stateOf(id)).toBe('working');
  });

  it('a mail from the worker resets the stretch, and 5 days later there is a new warning', async () => {
    const r = await rig();
    const id = r.working(5 * DAY);
    await r.pass();
    r.coord.insertMail({ fromId: `w-${id}`, fromUuid: `w-${id}`, toId: 'coord-a', runId: id, kind: 'status', subject: 's', body: 'b', artifacts: [] });
    r.coord.db.prepare('UPDATE mail SET at = ? WHERE fromId = ?').run(T0 + DAY, `w-${id}`);
    r.state.clock = T0 + 2 * DAY;
    await r.pass();
    expect(r.mail().filter((m) => m.subject.startsWith('run idle:'))).toHaveLength(1);
    r.state.clock = T0 + 6 * DAY;
    await r.pass();
    expect(r.mail().filter((m) => m.subject.startsWith('run idle:'))).toHaveLength(2);
    expect(r.stateOf(id)).toBe('working');
  });

  it('at 7 days the run closes failed with detail expired:idle and its coordinator is told', async () => {
    const r = await rig();
    const id = await r.warnedToClose();
    const out = await r.pass();
    expect(out.closed).toEqual([id]);
    expect(r.stateOf(id)).toBe('failed');
    expect(r.detailOf(id)).toBe('expired:idle');
    expect(r.mail().map((m) => m.subject)).toContain(`run closed (idle): ${id} programme-a`);
  });

  it('a run with an open PR closes, and the close mail names the PR and its branch', async () => {
    const r = await rig({ openPr: true });
    const id = await r.warnedToClose();
    await r.pass();
    expect(r.stateOf(id)).toBe('failed');
    const closeMail = r.mail().find((m) => m.subject.startsWith('run closed (idle):'))!;
    expect(closeMail.body).toMatch(/open pull request/);
    expect(closeMail.body).toContain(`ws/w-${id}`);
  });

  it('a live, alive session with an idle turn still closes', async () => {
    const r = await rig();
    const id = await r.warnedToClose();
    await r.pass();
    expect(r.stateOf(id)).toBe('failed');
  });

  it('a running turn holds', async () => {
    const r = await rig({ turn: { state: 'working', startedAt: T0 - DAY, endedAt: null } });
    const id = r.working(8 * DAY);
    await r.pass();
    expect(r.stateOf(id)).toBe('working');
    expect(r.mail()).toEqual([]);
  });

  it('a coordinator busy since the last pass holds', async () => {
    const r = await rig({ busy: T0 - 1_000 });
    const id = r.working(8 * DAY);
    await r.pass();
    expect(r.stateOf(id)).toBe('working');
  });

  it('a worker turn that cannot be measured holds', async () => {
    const r = await rig({ turn: 'unmeasured' });
    const id = r.working(8 * DAY);
    await r.pass();
    expect(r.stateOf(id)).toBe('working');
  });

  it('a merging run is never a candidate', async () => {
    const r = await rig();
    const id = r.working(30 * DAY);
    r.coord.db.prepare("UPDATE runs SET state = 'merging' WHERE id = ?").run(id);
    await r.pass();
    expect(r.stateOf(id)).toBe('merging');
    expect(r.mail()).toEqual([]);
  });

  it('a never-started run is E1\'s, not E6\'s', async () => {
    const r = await rig();
    r.coord.setRunCloseChoice('never-started', 'shadow', 2);
    const res = r.coord.openRun({ program: 'programme-a', title: 'T', project: 'demo', wave: 1, waveOf: null, claimedBy: 'coord-a' });
    const id = (res as { id: number }).id;
    r.coord.db.prepare('UPDATE runs SET openedAt = ? WHERE id = ?').run(T0 - 30 * DAY, id);
    r.coord.db.prepare('UPDATE run_events SET at = ? WHERE runId = ?').run(T0 - 30 * DAY, id);
    await r.pass();
    expect(r.stateOf(id)).toBe('planned');
    expect(r.mail().filter((m) => m.subject.startsWith('run '))).toEqual([]);
  });

  it('a programme with idleCloseDays 10 does not close at 7', async () => {
    const r = await rig();
    r.coord.setProgrammeLimits('programme-a', { ...DEFAULT_LIMITS, idleCloseDays: 10 }, 'op', 1);
    const id = r.working(7 * DAY);
    await r.pass();
    expect(r.stateOf(id)).toBe('working');
  });

  it('no branch-delete act appears in the ccd log', async () => {
    const r = await rig({ openPr: true });
    await r.warnedToClose();
    await r.pass();
    expect(r.ccd.filter((a) => a.some((x) => /branch|ws-rm|delete|release/.test(x)))).toEqual([]);
  });
});

describe('E6 warns before it closes (final review I2)', () => {
  it('a run already 30 days idle when the group turns on is warned first, and closes two days after the warning', async () => {
    const r = await rig();
    const id = r.working(30 * DAY);
    await r.pass();
    expect(r.stateOf(id)).toBe('working');
    const warning = r.mail().find((m) => m.subject === `run idle: ${id} programme-a`)!;
    expect(warning.body).toContain(new Date(T0 + 2 * DAY).toISOString().slice(0, 10));
    r.state.clock = T0 + 2 * DAY - 60_000;
    await r.pass();
    expect(r.stateOf(id)).toBe('working');
    r.state.clock = T0 + 2 * DAY;
    await r.pass();
    expect(r.stateOf(id)).toBe('failed');
  });
});

describe('E6 in shadow and off', () => {
  it('in shadow, would-warn and would-close feed rows appear and no mail is sent', async () => {
    const r = await rig({ choice: 'shadow' });
    const warnId = r.working(5 * DAY, 1);
    const closeId = r.working(7 * DAY, 2);
    await r.pass();
    expect(r.feed()).toEqual(expect.arrayContaining([`Overlord would warn idle run ${warnId}`, `Overlord would close idle run ${closeId}`]));
    expect(r.mail()).toEqual([]);
    expect(r.stateOf(closeId)).toBe('working');
  });

  it('with the group off, nothing happens', async () => {
    const r = await rig({ choice: 'off' });
    const id = r.working(9 * DAY);
    await r.pass();
    expect(r.feed().filter((t) => t.includes('idle'))).toEqual([]);
    expect(r.mail()).toEqual([]);
    expect(r.stateOf(id)).toBe('working');
  });
});
