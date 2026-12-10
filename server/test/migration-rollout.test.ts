// Wave 9, Task 5 (D-9221, D-9222): the rollout lane (L4) on the migration rig. Linear is faked at the `call` port, `viaFleet` and
// `notice` are fakes, and the coordination serialiser is a real queue the tests can hold. Fixtures: project-a is ccrc's own project
// (measured as the release source owner-a/repo-a) on TEAMA in ws-a; ws-a also holds TEAMB, TEAMC and TEAMX, ws-b holds TEAMC and
// TEAMD. (Linear team keys have no hyphen, so the plan's TEAM-A reads TEAMA here.) Each test names its red assertion.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanMigRigs, DIRECTORY, fail, migRig, T, U, type FakeIssue, type MigRig } from './migrationRig.js';
import { seedSlot, WS } from './linearProxyRig.js';
import { LINEAR_SYNC_PROGRAMME, type MigrationState } from '../../shared/plan.js';
import { failedReportItemInput } from '../src/linear/migrationPolicy.js';
import { LINEAR_PROVENANCE_LINE, type LinearDirectoryEntries } from '../src/linear/ops.js';
import { MIGRATION_CALLS_PER_TICK, MIGRATION_OPEN_PAGES } from '../src/linear/migration.js';
import type { MoveRowStored } from '../src/coord/planStore.js';

afterEach(() => { cleanMigRigs(); vi.restoreAllMocks(); });

const A: string = WS.a.id;
const B: string = WS.b.id;
const KEYS = ['TEAMA', 'TEAMB', 'TEAMC', 'TEAMD', 'TEAMX'] as const;
const PILOT = { workspaceId: A, teamKey: 'TEAMA', project: 'project-a' };
const sleep = (ms: number): Promise<void> => new Promise((res) => { setTimeout(res, ms); });

const directory = (): LinearDirectoryEntries => ({
  ...DIRECTORY,
  states: [...DIRECTORY.states, ...KEYS.flatMap((k, i) => (['unstarted', 'started', 'completed', 'canceled'] as const)
    .map((type, j) => ({ id: U(400 + i * 4 + j), name: type, type, teamKey: k })))],
});
const teamOf = (key: string, w: 'a' | 'b') => ({ id: `${w === 'a' ? 'aaaaaaaa' : 'bbbbbbbb'}-2222-4000-8000-${String(KEYS.indexOf(key as (typeof KEYS)[number]) + 1).padStart(12, '0')}`, key, name: `Team ${key}` });

/** The coordination serialiser as a queue the test can hold, with the depth a write ran at. */
function fakeSerial() {
  let tail: Promise<unknown> = Promise.resolve();
  const s = { depth: 0 };
  const serial = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = tail.then(async () => { s.depth += 1; try { return await fn(); } finally { s.depth -= 1; } });
    tail = run.catch(() => undefined);
    return run;
  };
  const hold = (): { release: () => void } => {
    let release = (): void => undefined;
    const gate = new Promise<void>((res) => { release = res; });
    void serial(() => gate);
    return { release };
  };
  return { serial, hold, depth: () => s.depth };
}

interface LaneOpts { serial?: boolean }
async function lane(o: LaneOpts = {}) {
  const fleet = new Set<string>();
  const viaCalls: string[][] = [];
  const notices: { title: string; body: string }[] = [];
  const mutex = fakeSerial();
  const r: MigRig = await migRig({
    synced: false, directory: directory(),
    rollout: {
      viaFleet: (ids) => { viaCalls.push([...ids]); return new Set(ids.filter((i) => fleet.has(i))); },
      notice: ((e: { title: string; body: string }) => { notices.push({ title: e.title, body: e.body }); return { ok: true }; }) as never,
      releaseSource: { ok: true, owner: 'owner-a', repo: 'repo-a', from: 'env' },
    },
    ...(o.serial === false ? {} : { serial: mutex.serial }),
  });
  await seedSlot(r.ccrcDir, 'a', { teams: ['TEAMA', 'TEAMB', 'TEAMC', 'TEAMX'].map((k) => teamOf(k, 'a')) });
  await seedSlot(r.ccrcDir, 'b', { teams: ['TEAMC', 'TEAMD'].map((k) => teamOf(k, 'b')) });
  r.db.prepare("UPDATE project_linking SET teamKey = 'TEAMA', teamWorkspace = ?, linearOwner = 'coord-a' WHERE project = 'project-a'").run(A);
  r.db.prepare("UPDATE project_linking SET visibility = 'private', slug = 'Owner-A/Repo-A', template = 'absent', measuredAt = ? WHERE project = 'project-a'").run(T);
  const link = (project: string, team: string, ws: string | null, owner: string | null): void => {
    r.db.prepare('INSERT INTO project_linking (project, teamKey, override, teamWorkspace, linearOwner) VALUES (?, ?, ?, ?, ?)').run(project, team, 'private', ws, owner);
  };
  link('project-b', 'TEAMB', null, 'coord-b');
  link('project-c', 'TEAMC', A, 'coord-c');
  link('project-d', 'TEAMD', null, 'coord-d');
  const projectOf: Record<string, string> = { TEAMA: 'project-a', TEAMB: 'project-b', TEAMC: 'project-c', TEAMD: 'project-d' };

  const rows = () => r.plan.migrationsOf().sort((a, b) => a.id - b.id);
  const rolloutRows = () => rows().filter((m) => m.startedBy === 'rollout');
  const rowOf = (team: string, ws = A) => rows().filter((m) => m.teamKey === team && m.workspaceId === ws).pop();
  const setting = () => {
    const s = r.plan.rolloutSetting();
    if ('unreadable' in s) throw new Error('rollout row unreadable');
    return s;
  };
  const status = async () => {
    const s = await r.mig.rolloutStatus(await r.mig.routingFacts());
    if (s === null) throw new Error('no rollout');
    return s;
  };
  const seedRow = (x: { team: string; project: string; ws?: string; state?: MigrationState; done?: boolean | number; startedBy?: 'rollout' | null; report?: Record<string, unknown>; map?: boolean }): number => {
    const id = r.plan.insertMigration({ workspaceId: x.ws ?? A, teamKey: x.team, project: x.project, now: r.t.now, startedBy: x.startedBy ?? null });
    const state = x.state ?? 'applied';
    const done = x.done === undefined || x.done === false ? null : x.done === true ? r.t.now : x.done;
    r.db.prepare('UPDATE linear_migrations SET state = ?, appliedAt = ?, reportDoneAt = ?, report = ?, map = ? WHERE id = ?').run(
      state, state === 'applied' || state === 'put-back' ? r.t.now : null, done,
      x.report === undefined ? null : JSON.stringify({ skipped: [], waiting: [], movedSince: [], milestonesLeft: [], ...x.report }),
      x.map === true ? JSON.stringify({ entries: [], snapshot: {} }) : null, id);
    return id;
  };
  const seedPilot = (done = true): number => seedRow({ team: 'TEAMA', project: 'project-a', done });
  const share = (team: string, ws: string, open: number, unmarked: number, word: 'measured' | 'too-many' | 'unmeasured' = 'measured'): void => {
    r.plan.writeTeamShare({ workspaceId: ws, teamKey: team, open, unmarked, word, attempts: 0, retryAt: null, at: r.t.now });
  };
  const ownerItems = (team: string): number => r.coord.itemsFor(LINEAR_SYNC_PROGRAMME, r.t.now).open
    .filter((i) => i.action?.verb === 'linear-owner' && (i.action as { project?: string }).project === projectOf[team]).length;
  const summaries = () => r.db.prepare("SELECT id, title, how FROM operator_items WHERE title LIKE 'Linear rollout summary%'").all() as unknown as { id: number; title: string; how: string }[];

  /** A fake issue of a team, open or closed. */
  const issue = (team: string, n: number, over: Partial<FakeIssue> = {}): FakeIssue => {
    const i: FakeIssue = {
      id: U(1000 + KEYS.indexOf(team as (typeof KEYS)[number]) * 100 + n), identifier: `${team}-${n}`, title: `Issue ${n}`, description: `Body ${n}`,
      teamKey: team, stateType: 'unstarted', projectId: null, milestoneId: null, parentId: null, ...over,
    };
    r.issues.set(i.id, i);
    return i;
  };
  const stale = (i: FakeIssue) => ({ issue: i.id, identifier: i.identifier, class: 'stale' as const });
  /** The team's Linear owner sends its map (entries given), for a row that waits for one. */
  const propose = async (m: { teamKey: string; workspaceId: string; project: string | null }, entries: ReturnType<typeof stale>[] = []): Promise<void> => {
    const open = await r.mig.readOpen(m.teamKey, m.workspaceId);
    if (!open.ok) throw new Error(`readOpen: ${open.detail}`);
    const stored = r.mig.storeProposal(m.teamKey, `coord-${m.project!.slice(-1)}`, { entries }, open);
    if (!stored.ok) throw new Error(`storeProposal: ${stored.word} ${stored.detail}`);
  };
  const entriesFor: Record<string, ReturnType<typeof stale>[]> = {};
  const answerMaps = async (): Promise<void> => {
    for (const m of rolloutRows()) {
      if (m.state !== 'proposing' || m.map !== null) continue;
      try { await propose(m, entriesFor[m.teamKey] ?? []); } catch (err) { answerErrors.push(String(err)); /* the owner's read was refused: it answers on a later tick */ }
    }
  };
  const answerErrors: string[] = [];
  /** Ticks (the owners answering their maps unless `answer` is false) until `until()` holds. */
  const drive = async (until: () => boolean, max = 90, ms = 31_000, answer = true): Promise<number> => {
    for (let n = 0; n < max; n += 1) {
      if (until()) return n;
      await r.tick(ms);
      if (answer) await answerMaps();
    }
    if (!until()) throw new Error(`still not after ${max} ticks; status ${JSON.stringify(await status())}; owner answers refused: ${[...new Set(answerErrors)].join(' | ')}; rows ${rows().map((m) => `${m.id}:${m.teamKey}@${m.workspaceId === A ? 'a' : 'b'}:${m.state}${m.map === null ? '' : '+map'}${m.reportDoneAt === null ? '' : '+done'}`).join(' ')}`);
    return max;
  };
  /** `n` plain ticks, the owners answering. */
  const ticks = async (n: number, ms = 31_000): Promise<void> => {
    for (let k = 0; k < n; k += 1) { await r.tick(ms); await answerMaps(); }
  };
  const closers = (migrationId: number, team: string, ws: string, n: number, state = 'completed', from = 1): MoveRowStored[] => {
    const out: MoveRowStored[] = [];
    for (let k = from; k < from + n; k += 1) {
      const i = issue(team, 50 + k, { stateType: state });
      const m = r.plan.insertMove({ migrationId, subject: `issue:${i.id}`, kind: 'issue', linearId: i.id, identifier: i.identifier,
        before: { state: 'unstarted', team, project: null, parent: null, milestone: null, title: i.title, description: i.description }, after: { expect: { state: 'completed' }, close: 'finished' } });
      r.plan.setMove(m.id, { appliedAt: r.t.now });
      out.push(m);
    }
    void ws;
    return out;
  };
  const asksOf = (op: string, team: string) => r.asks.filter((a) => a.op === op && (a.input['team'] === team || a.teamKey === team));
  return { r, fleet, viaCalls, notices, mutex, rows, rolloutRows, rowOf, setting, status, seedRow, seedPilot, share, ownerItems, summaries, issue, stale, propose, entriesFor, answerMaps, drive, ticks, closers, asksOf, link, projectOf };
}

describe('the pilot gates the lane', () => {
  it('an unrelated first done row does not unlock', async () => {
    const L = await lane();
    L.seedRow({ team: 'TEAMX', project: 'project-x', done: true });
    L.seedRow({ team: 'TEAMA', project: 'project-a', done: false });
    await L.ticks(6);
    expect(L.rolloutRows()).toHaveLength(0);
    expect((await L.status()).word).toBe('pilot-open');
  });

  it('the same key in another workspace does not unlock', async () => {
    const L = await lane();
    L.seedRow({ team: 'TEAMA', project: 'project-y', ws: B, done: true });
    L.seedRow({ team: 'TEAMA', project: 'project-a', done: false });
    await L.ticks(6);
    expect(L.rolloutRows()).toHaveLength(0);
    expect(L.setting().pilot).toEqual(PILOT);
  });

  it('reportDoneAt null holds, set starts', async () => {
    const L = await lane();
    const id = L.seedPilot(false);
    await L.ticks(5);
    expect(L.rolloutRows()).toHaveLength(0);
    L.r.db.prepare('UPDATE linear_migrations SET reportDoneAt = ? WHERE id = ?').run(L.r.t.now, id);
    await L.drive(() => L.rolloutRows().length > 0);
    expect(L.rolloutRows()[0]).toMatchObject({ teamKey: 'TEAMB', startedBy: 'rollout' });
  });

  it('a repeat pilot attempt holds until its new report is done', async () => {
    const L = await lane();
    const first = L.seedPilot(true);
    L.r.db.prepare("UPDATE linear_migrations SET state = 'put-back', putBackAt = ? WHERE id = ?").run(L.r.t.now, first);
    const second = L.seedRow({ team: 'TEAMA', project: 'project-a', done: false });
    await L.ticks(6);
    expect(L.rolloutRows()).toHaveLength(0);
    expect((await L.status()).word).toBe('pilot-open');
    L.r.db.prepare('UPDATE linear_migrations SET reportDoneAt = ? WHERE id = ?').run(L.r.t.now, second);
    await L.drive(() => L.rolloutRows().length > 0);
    expect(L.rolloutRows()).toHaveLength(1);
  });

  it('a relink after adoption holds relinked and starts nothing', async () => {
    const L = await lane();
    L.seedPilot(true);
    await L.drive(() => L.setting().pilot !== null, 5);
    L.r.db.prepare("UPDATE project_linking SET teamKey = 'TEAMC', teamWorkspace = ? WHERE project = 'project-a'").run(A);
    await L.ticks(8);
    expect((await L.status()).why).toBe('relinked');
    expect(L.rolloutRows()).toHaveLength(0);
  });

  it('a relink before the first boot to a done unrelated team fails closed', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMX', project: 'project-x', done: true });
    L.r.db.prepare("UPDATE project_linking SET teamKey = 'TEAMX', teamWorkspace = ? WHERE project = 'project-a'").run(A);
    await L.ticks(5);
    expect((await L.status()).why).toBe('history-contradicts');
    expect(L.setting().pilot).toBeNull();
    expect(L.rolloutRows()).toHaveLength(0);
  });

  it('does nothing while no serialiser is bound', async () => {
    const L = await lane({ serial: false });
    L.seedPilot(true);
    await L.ticks(6);
    expect(L.setting().pilot).toBeNull();
    expect(L.rolloutRows()).toHaveLength(0);
    expect(L.r.plan.teamSharesOf()).toEqual([]);
  });
});

// Review fix round 1, F1 (D-9223): the generic dismiss door refused a dismissed map or report item no longer, and the lane's
// approve or Done on it then answered not-open every tick, so the migration never settled. The dismiss goes through the same
// store move the door calls (`moveItem`), which asks `actionAdmits`.
describe('a dismiss of a migration item (review fix round 1, F1)', () => {
  const dismiss = (L: Awaited<ReturnType<typeof lane>>, id: number) => L.r.coord.moveItem(id, 'dismiss', 'operator', {}, L.r.t.now, { programmeHasOpenRun: false });
  it('a proposed map is not dismissed, and the lane approves it as normal', async () => {
    const L = await lane();
    L.seedPilot(true);
    await L.drive(() => L.rowOf('TEAMB')?.state === 'proposed' && L.rowOf('TEAMB')!.itemId !== null, 90, 31_000, true);
    const b = L.rowOf('TEAMB')!;
    expect(dismiss(L, b.itemId!)).toEqual({ ok: false, why: 'not-open' });
    expect(L.r.coord.itemById(b.itemId!)!.state).toBe('open');
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    expect(L.rowOf('TEAMB')).toMatchObject({ state: 'applied' });
    expect(L.r.coord.itemHistory(b.itemId!).some((e) => e.act === 'dismiss')).toBe(false);
  });

  it('a report is not dismissed, and the lane closes it with Done', async () => {
    const L = await lane();
    L.seedPilot(true);
    const id = L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', state: 'applied', done: false });
    const item = L.r.coord.raiseItem(failedReportItemInput(id, 'TEAMB', { created: 0, moved: 0, closed: 1, left: 0, skipped: 0 }, { word: 'linear-invalid', object: 'epic:e1' }), T, 'ccrc');
    L.r.db.prepare('UPDATE linear_migrations SET reportItemId = ? WHERE id = ?').run(item, id);
    expect(dismiss(L, item)).toEqual({ ok: false, why: 'not-open' });
    expect(L.r.coord.itemById(item)!.state).toBe('open');
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    expect(L.r.coord.itemById(item)!.state).toBe('done');
  });
});

describe('one team at a time', () => {
  it('approves its own map with the rollout note and one feed line, closes at once, and mails no follow-up', async () => {
    const L = await lane();
    L.seedPilot(true);
    await L.drive(() => L.rolloutRows().length > 0);
    const b = L.rolloutRows()[0]!;
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    const done = L.rowOf('TEAMB')!;
    expect(done.state).toBe('applied');
    const settledNote = (id: number): string | null | undefined => L.r.coord.itemHistory(id).find((e) => e.act === 'settle')?.note;
    expect(settledNote(done.itemId!)).toMatch(/^Approved by the automatic rollout: /);
    expect(settledNote(done.reportItemId!)).toMatch(/^Closed by the automatic rollout: /);
    expect(L.notices.filter((n) => n.body.startsWith('rollout approve TEAMB'))).toHaveLength(1);
    expect(L.notices.filter((n) => n.body.startsWith('rollout done TEAMB'))).toHaveLength(1);
    const mails = L.r.db.prepare('SELECT subject FROM mail WHERE toId = ?').all('coord-b') as { subject: string }[];
    expect(mails.filter((m) => m.subject.includes(`migration ${b.id}`) && m.subject.includes('follow-up'))).toHaveLength(0);
  });

  it('a terminal issue failure ends the team and the next team starts on the following ticks', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', done: true, report: { failed: [{ identifier: 'TEAMB-1', word: 'linear-invalid', at: T }] } });
    await L.drive(() => L.rowOf('TEAMC') !== undefined);
    expect(L.rolloutRows().map((m) => m.teamKey)).toEqual(['TEAMB', 'TEAMC']);
  });

  it('an uncertain write holds the lane: no TEAMC row appears', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', state: 'applying', report: { waitingWhy: { 'TEAMB-1': 'write-uncertain' } } });
    await L.ticks(6);
    expect(L.rolloutRows().map((m) => m.teamKey)).toEqual(['TEAMB']);
    expect(await L.status()).toMatchObject({ word: 'migrating', hold: 'write-uncertain', team: 'TEAMB' });
  });

  it('a failed cutover is never started again, is not managed, is listed failed-cutover, and keeps Put back', async () => {
    const L = await lane();
    L.seedPilot(true);
    const id = L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', state: 'failed', report: { failure: { word: 'linear-invalid', object: 'epic:e1', at: T } } });
    const landed = L.issue('TEAMB', 1, { stateType: 'canceled' });
    const mv = L.r.plan.insertMove({ migrationId: id, subject: `issue:${landed.id}`, kind: 'issue', linearId: landed.id, identifier: landed.identifier,
      before: { state: 'unstarted', team: 'TEAMB', project: null, parent: null, milestone: null, title: landed.title, description: landed.description }, after: { expect: { state: 'canceled' }, close: 'stale' } });
    L.r.plan.setMove(mv.id, { appliedAt: T });
    const item = L.r.coord.raiseItem(failedReportItemInput(id, 'TEAMB', { created: 0, moved: 0, closed: 1, left: 0, skipped: 0 }, { word: 'linear-invalid', object: 'epic:e1' }), T, 'ccrc');
    L.r.db.prepare('UPDATE linear_migrations SET reportItemId = ? WHERE id = ?').run(item, id);
    await L.drive(() => L.rowOf('TEAMC') !== undefined);
    expect(L.rows().filter((m) => m.teamKey === 'TEAMB')).toHaveLength(1);
    expect(L.r.plan.managedTeams().map((t) => t.teamKey)).not.toContain('TEAMB');
    await L.drive(() => L.summaries().length === 1, 120);
    expect(L.summaries()[0]!.how).toContain('TEAMB: failed cutover; migration');
    expect(L.summaries()[0]!.how).toContain('linear-invalid on epic:e1');
    const reportItemId = L.rowOf('TEAMB')!.reportItemId!;
    expect(L.r.mig.act(reportItemId, id, 'put-back', null)).toEqual({ ok: true });
    await L.drive(() => L.rowOf('TEAMB')!.state === 'put-back');
    expect(L.r.asks.filter((a) => a.pass === 'put-back' && a.op === 'issueUpdate' && a.target === 'TEAMB-1')).toHaveLength(1);
    expect(L.r.issues.get(landed.id)!.stateType).toBe('unstarted');
    expect(L.rows().filter((m) => m.teamKey === 'TEAMB')).toHaveLength(1);
  });

  it('a Put back asked of a done team during another team\'s apply runs once, after that apply, and holds the next start', async () => {
    const L = await lane();
    L.seedPilot(true);
    const b1 = L.issue('TEAMB', 1);
    const c1 = L.issue('TEAMC', 1);
    L.entriesFor['TEAMB'] = [L.stale(b1)];
    L.entriesFor['TEAMC'] = [L.stale(c1)];
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    const b = L.rowOf('TEAMB')!;
    expect(L.r.issues.get(b1.id)!.stateType).toBe('canceled');
    // C starts, its owner answers, the lane approves; then the runs cannot be read, so its apply cannot finish.
    await L.drive(() => L.rowOf('TEAMC')?.state === 'proposed');
    const runs = vi.spyOn(L.r.coord, 'runs').mockReturnValue({ ok: false } as never);
    await L.drive(() => L.rowOf('TEAMC')?.state === 'applying');
    expect(L.r.mig.act(b.reportItemId!, b.id, 'put-back', null)).toEqual({ ok: true });
    L.r.restart();
    for (let n = 0; n < 4; n += 1) await L.r.tick();
    const putBackOfB = (): number => L.r.asks.filter((a) => a.pass === 'put-back' && a.op === 'issueUpdate' && a.target === 'TEAMB-1').length;
    expect(putBackOfB()).toBe(0);
    expect(L.rowOf('TEAMD', B)).toBeUndefined();
    const d = await L.r.mig.workspaceOfProject('project-d');
    expect(L.r.mig.start('project-d', d)).toMatchObject({ ok: false, word: 'migration-in-flight' });
    runs.mockRestore();
    await L.drive(() => L.rowOf('TEAMD', B) !== undefined);
    expect(putBackOfB()).toBe(1);
    expect(L.rowOf('TEAMB')!.state).toBe('put-back');
    const lastC = Math.max(...L.r.asks.flatMap((a, i) => (a.op === 'issueUpdate' && a.pass === 'migration' && a.target === 'TEAMC-1' ? [i] : [])));
    const firstB = L.r.asks.findIndex((a) => a.pass === 'put-back' && a.op === 'issueUpdate' && a.target === 'TEAMB-1');
    expect(firstB).toBeGreaterThan(lastC);
  });

  it('off finishes the team in flight, reads and starts nothing, and On again resumes', async () => {
    const L = await lane();
    L.seedPilot(true);
    await L.drive(() => L.rowOf('TEAMB') !== undefined);
    L.r.plan.setRolloutChoice('off', 'test', L.r.t.now);
    const shareReads = (): number => L.r.opsOf('teamOpenIssues').filter((a) => a.input['team'] === 'TEAMC' || a.input['team'] === 'TEAMD').length;
    const before = shareReads();
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    await L.ticks(4);
    expect(L.rowOf('TEAMB')).toMatchObject({ state: 'applied' });
    expect(L.rowOf('TEAMC')).toBeUndefined();
    expect(L.rowOf('TEAMD', B)).toBeUndefined();
    expect(shareReads()).toBe(before);
    L.r.plan.setRolloutChoice('on', 'test', L.r.t.now);
    await L.drive(() => L.rowOf('TEAMC') !== undefined);
    expect(L.rowOf('TEAMC')).toMatchObject({ startedBy: 'rollout' });
  });
});

describe('owners', () => {
  it('a team with no owner is not read, has one owner item, and the next team starts; its owner coming live starts it', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.drive(() => L.rowOf('TEAMC') !== undefined);
    expect(L.asksOf('teamOpenIssues', 'TEAMB')).toHaveLength(0);
    expect(L.ownerItems('TEAMB')).toBe(1);
    expect(L.rowOf('TEAMB')).toBeUndefined();
    L.r.db.prepare("UPDATE project_linking SET linearOwner = 'coord-b' WHERE project = 'project-b'").run();
    await L.drive(() => L.rowOf('TEAMB') !== undefined, 120);
    expect(L.rowOf('TEAMB')).toMatchObject({ startedBy: 'rollout' });
  });

  const ownerRows = (L: Awaited<ReturnType<typeof lane>>) => L.r.db.prepare("SELECT id, title, why, state FROM operator_items WHERE title LIKE 'Name a Linear owner%' ORDER BY id").all() as unknown as { id: number; title: string; why: string; state: string }[];
  const openOwnerItems = (L: Awaited<ReturnType<typeof lane>>) => L.r.coord.itemsFor(LINEAR_SYNC_PROGRAMME, L.r.t.now).open
    .filter((i) => i.action?.verb === 'linear-owner');

  it("F3: the rollout's owner item has its own words naming the team and its project, one open item however many ticks", async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.ticks(4);
    expect(ownerRows(L)).toHaveLength(1);
    expect(ownerRows(L)[0]!.title).toBe('Name a Linear owner so the rollout can migrate team TEAMB (project project-b)');
    expect(ownerRows(L)[0]!.why).toBe('The automatic rollout cannot start team TEAMB until its project project-b names a live Linear owner. The other teams go on without it.');
    expect(ownerRows(L)[0]!.why).not.toContain('outside ccrc');
    expect(L.ownerItems('TEAMB')).toBe(1);
    expect(openOwnerItems(L)).toEqual([
      expect.objectContaining({ operatorClass: 'O5', action: { verb: 'linear-owner', project: 'project-b' } }),
    ]);
  });

  it('review fix round 1, F3: the same team key in two workspaces is two projects and two open items, each with its own project', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-c'").run();
    L.link('project-c2', 'TEAMC', B, null);
    await L.ticks(4);
    const rows = ownerRows(L).filter((i) => i.title.includes('TEAMC'));
    expect(rows.map((i) => i.title).sort()).toEqual([
      'Name a Linear owner so the rollout can migrate team TEAMC (project project-c)',
      'Name a Linear owner so the rollout can migrate team TEAMC (project project-c2)',
    ]);
    const projects = openOwnerItems(L).map((i) => (i.action as { project?: string }).project).filter((p) => p === 'project-c' || p === 'project-c2').sort();
    expect(projects).toEqual(['project-c', 'project-c2']);
  });

  it('review fix round 1, F3: a settled item stands for nothing, so a team that is ownerless again raises a new open item', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.ticks(3);
    expect(ownerRows(L)).toHaveLength(1);
    L.r.coord.moveItem(ownerRows(L)[0]!.id, 'settle', 'ccrc', { note: 'an owner was named' }, L.r.t.now, { programmeHasOpenRun: false });
    expect(L.ownerItems('TEAMB')).toBe(0);
    await L.ticks(3);
    expect(ownerRows(L)).toHaveLength(2);
    expect(L.ownerItems('TEAMB')).toBe(1);
  });

  it('review fix round 1, F3: owner loss after a settled item: the owner is named, the migration starts, the owner goes away mid-flight, and a new open item is raised', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.ticks(3);
    expect(ownerRows(L)).toHaveLength(1);
    // An owner is named: the item settles and the team's migration starts (no map is sent, so it stays in flight).
    L.r.db.prepare("UPDATE project_linking SET linearOwner = 'coord-b' WHERE project = 'project-b'").run();
    L.r.coord.moveItem(ownerRows(L)[0]!.id, 'settle', 'ccrc', { note: 'an owner was named' }, L.r.t.now, { programmeHasOpenRun: false });
    await L.drive(() => L.rowOf('TEAMB') !== undefined, 120, 31_000, false);
    expect(L.rowOf('TEAMB')).toMatchObject({ startedBy: 'rollout' });
    expect(['applied', 'failed', 'put-back']).not.toContain(L.rowOf('TEAMB')!.state);
    expect(L.ownerItems('TEAMB')).toBe(0);
    // The owner goes away while the migration is in flight.
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.ticks(3);
    expect(ownerRows(L)).toHaveLength(2);
    expect(L.ownerItems('TEAMB')).toBe(1);
    expect(ownerRows(L)[1]!.title).toBe('Name a Linear owner so the rollout can migrate team TEAMB (project project-b)');
  });

  it('review fix round 1, F3: a dismissed item stands for nothing: the next tick while the team is still ownerless raises a new open item', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.ticks(3);
    L.r.coord.moveItem(ownerRows(L)[0]!.id, 'dismiss', 'operator', { note: 'later' }, L.r.t.now, { programmeHasOpenRun: false });
    expect(L.ownerItems('TEAMB')).toBe(0);
    await L.ticks(3);
    expect(ownerRows(L)).toHaveLength(2);
    expect(L.ownerItems('TEAMB')).toBe(1);
  });

  it("review fix round 1, F3: an open inbound-path owner item for the same project stands for the rollout's: one open notice per project", async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    L.r.mig.raiseOwnerItemOnce('project-b', L.r.t.now);
    await L.ticks(4);
    expect(ownerRows(L)).toHaveLength(1);
    expect(L.ownerItems('TEAMB')).toBe(1);
  });

  it('waiting for an owner while nobody can start: no row, one owner item, waiting-owner, the one summary lists it, completedAt stays null', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.ticks(3);
    expect(L.rows().filter((m) => m.teamKey === 'TEAMB')).toHaveLength(0);
    expect(L.ownerItems('TEAMB')).toBe(1);
    expect((await L.status()).word).toBe('waiting-owner');
    expect(L.summaries()).toHaveLength(1);
    expect(L.summaries()[0]!.how).toContain('TEAMB: waiting for an owner');
    expect(L.setting().completedAt).toBeNull();
  });

  it('the owner item is raised while another team is in flight; the owner returning starts the team and completion is written from fresh facts', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', state: 'proposing' });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    for (let n = 0; n < 2; n += 1) await L.r.tick();
    expect(L.ownerItems('TEAMB')).toBe(1);
    expect(L.rows().filter((m) => m.teamKey === 'TEAMB')).toHaveLength(0);
    L.r.db.prepare("UPDATE linear_migrations SET state = 'applied', appliedAt = ?, reportDoneAt = ? WHERE teamKey = 'TEAMC'").run(L.r.t.now, L.r.t.now);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = 'coord-b' WHERE project = 'project-b'").run();
    await L.drive(() => L.setting().completedAt !== null, 120);
    expect(L.rowOf('TEAMB')).toMatchObject({ state: 'applied' });
    expect(L.setting().completedAt).not.toBeNull();
    expect(L.summaries()).toHaveLength(1);
  });
});

describe('the ranking reads', () => {
  it('a team refused every time is deferred and retried only when due, ends unmeasured after four attempts, and starts last in its workspace', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.override.current = (ask) => (ask.op === 'teamOpenIssues' && ask.input['team'] === 'TEAMB' ? fail('unreachable') : undefined);
    let shareReads = 0;
    L.r.watch.current = (ask) => { if (ask.op === 'teamOpenIssues' && ask.input['team'] === 'TEAMB' && L.rowOf('TEAMB') === undefined) shareReads += 1; };
    await L.drive(() => L.rolloutRows().length === 3, 600);
    expect(L.rolloutRows().map((r) => r.teamKey)).toEqual(['TEAMC', 'TEAMD', 'TEAMB']);
    expect(L.r.plan.teamSharesOf().find((s) => s.teamKey === 'TEAMB')).toMatchObject({ word: 'unmeasured', attempts: 4 });
    expect(shareReads).toBe(4);
  });

  it('a 429 on every share read waits at least its Retry-After each time and still starts the team after four attempts', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.override.current = (ask) => (ask.op === 'teamOpenIssues' && ask.input['team'] === 'TEAMB' ? { ok: false, word: 'rate-limited', retryAfterS: 600, from: 'linear' } : undefined);
    const waits: number[] = [];
    let seen = 0;
    await L.drive(() => {
      const s = L.r.plan.teamSharesOf().find((x) => x.teamKey === 'TEAMB');
      if (s !== undefined && s.attempts > seen) { seen = s.attempts; if (s.retryAt !== null) waits.push(s.retryAt - s.at); }
      return L.rolloutRows().length === 3;
    }, 900);
    expect(waits).toHaveLength(3);
    expect(waits.every((w) => w >= 600_000)).toBe(true);
    expect(L.rolloutRows().map((r) => r.teamKey)).toEqual(['TEAMC', 'TEAMD', 'TEAMB']);
  });

  it('a capped team is too-many, ranks after a measured one and is started; a read is bounded per tick', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.r.override.current = (ask) => (ask.op === 'teamOpenIssues' && ask.input['team'] === 'TEAMB'
      ? { ok: true, value: { nodes: [], next: 'more' }, created: null } : undefined);
    await L.r.tick(); await L.r.tick();   // adopt, then the first read
    expect(L.asksOf('teamOpenIssues', 'TEAMB').length).toBeLessThanOrEqual(MIGRATION_CALLS_PER_TICK);
    await L.drive(() => L.r.plan.teamSharesOf().some((s) => s.teamKey === 'TEAMB'), 20);
    expect(L.asksOf('teamOpenIssues', 'TEAMB')).toHaveLength(MIGRATION_OPEN_PAGES);
    expect(L.r.plan.teamSharesOf().find((s) => s.teamKey === 'TEAMB')).toMatchObject({ word: 'too-many' });
    L.r.override.current = null;
    await L.drive(() => L.rolloutRows().length === 2);
    expect(L.rolloutRows().map((r) => r.teamKey)).toEqual(['TEAMC', 'TEAMB']);
  });

  it('a share counts the open issues without a fleet footer and not named by the journal, and the lowest share starts first', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.issue('TEAMB', 1, { description: `Body\n\n${LINEAR_PROVENANCE_LINE}` });
    L.issue('TEAMB', 2);
    L.issue('TEAMB', 3);
    L.issue('TEAMB', 4);
    L.fleet.add('TEAMB-2');
    L.issue('TEAMC', 1, { description: `Body\n\n${LINEAR_PROVENANCE_LINE}` });
    await L.drive(() => L.rolloutRows().length === 1);
    expect(L.r.plan.teamSharesOf().find((s) => s.teamKey === 'TEAMB')).toMatchObject({ word: 'measured', open: 4, unmarked: 2 });
    expect(L.r.plan.teamSharesOf().find((s) => s.teamKey === 'TEAMC')).toMatchObject({ word: 'measured', open: 1, unmarked: 0 });
    expect(L.rolloutRows()[0]!.teamKey).toBe('TEAMC');
    expect(L.viaCalls.flat()).toContain('TEAMB-3');
  });
});

describe('the summary and the re-reads', () => {
  it('a team that becomes ready during collection starts on the next tick, before any further re-read', async () => {
    const L = await lane();
    L.seedPilot(true);
    const cId = L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    L.closers(cId, 'TEAMC', A, 8);
    L.share('TEAMB', A, 0, 0);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = NULL WHERE project = 'project-b'").run();
    await L.r.tick(); await L.r.tick();
    const reads = (): number => L.r.opsOf('issueOwned').length;
    const before = reads();
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(8);
    L.r.db.prepare("UPDATE project_linking SET linearOwner = 'coord-b' WHERE project = 'project-b'").run();
    await L.r.tick();
    expect(L.rowOf('TEAMB')).toMatchObject({ startedBy: 'rollout' });
    expect(reads()).toBe(before);
  });

  it('repeated 429 on re-reads: after the attempts the result is unknown, and the summary is raised once', async () => {
    const L = await lane();
    L.seedPilot(true);
    const cId = L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    const [mv] = L.closers(cId, 'TEAMC', A, 1);
    L.r.override.current = (ask) => (ask.op === 'issueOwned' ? { ok: false, word: 'rate-limited', retryAfterS: 1, from: 'linear' } : undefined);
    await L.drive(() => L.summaries().length === 1, 20);
    for (let n = 0; n < 3; n += 1) await L.r.tick();
    const report = L.r.plan.migrationById(cId)!.report!;
    expect(report.reread).toEqual({ [mv!.identifier!]: 'unknown' });
    expect(report.rereadTries).toEqual({ [mv!.identifier!]: 3 });
    expect(L.summaries()).toHaveLength(1);
    expect(L.summaries()[0]!.how).toContain('not known after re-reading');
  });

  it('a re-read that shows a closed issue is closed and one that shows it open is reopened, never unknown', async () => {
    const L = await lane();
    L.seedPilot(true);
    const cId = L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    const [one] = L.closers(cId, 'TEAMC', A, 1, 'completed');
    const [two] = L.closers(cId, 'TEAMC', A, 1, 'unstarted', 10);
    await L.drive(() => L.summaries().length === 1, 20);
    const report = L.r.plan.migrationById(cId)!.report!;
    expect(report.reread![one!.identifier!]).toBe('closed');
    expect(report.reread![two!.identifier!]).toBe('reopened');
  });

  it('unresolved, then resolved after the summary: completion is written from fresh facts, once, with no second summary', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.r.db.prepare('UPDATE project_linking SET teamWorkspace = ? WHERE project = ?').run(A, 'project-d');   // TEAMD is not in ws-a
    await L.drive(() => L.summaries().length === 1, 12);
    const [summary] = L.summaries();
    expect(summary!.how).toContain('TEAMD: unresolved');
    expect(L.r.coord.itemById(summary!.id)).toMatchObject({
      operatorClass: 'O8', classProof: expect.stringContaining('2026-11-30'), action: null, effect: null,
    });
    expect(L.setting().completedAt).toBeNull();
    L.r.db.prepare('UPDATE project_linking SET teamWorkspace = ? WHERE project = ?').run(B, 'project-d');
    await L.drive(() => L.setting().completedAt !== null, 120);
    expect(L.rowOf('TEAMD', B)).toMatchObject({ state: 'applied', startedBy: 'rollout' });
    expect(L.summaries()).toHaveLength(1);
    expect(L.notices.filter((n) => n.body.startsWith('rollout complete'))).toHaveLength(1);
    const at = L.setting().completedAt;
    for (let n = 0; n < 3; n += 1) await L.r.tick();
    expect(L.setting().completedAt).toBe(at);
  });

  it('the summary says edited by hand for a migrated team whose stored share is above 0.2 and for no team at or below it (D-9494)', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    L.share('TEAMB', A, 10, 3);
    L.share('TEAMC', A, 10, 2);
    await L.drive(() => L.summaries().length === 1, 20);
    const how = L.summaries()[0]!.how;
    expect(how).toMatch(/TEAMB: [^"\n]*edited by hand/);
    expect(how).not.toMatch(/TEAMC: [^"\n]*edited by hand/);
    expect(how.split('edited by hand')).toHaveLength(2);
  });

  it('the summary counts a team\'s moved issues from the drift events since its apply that name a move field', async () => {
    const L = await lane();
    L.seedPilot(true);
    const bId = L.seedRow({ team: 'TEAMB', project: 'project-b', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMC', project: 'project-c', startedBy: 'rollout', done: true });
    L.seedRow({ team: 'TEAMD', project: 'project-d', ws: B, startedBy: 'rollout', done: true });
    L.r.db.prepare('UPDATE linear_migrations SET reportItemId = ? WHERE id = ?').run(4242, bId);
    for (const [n, binding] of [[1, 77], [2, 78]] as const) {
      const i = L.issue('TEAMB', n);
      const mv = L.r.plan.insertMove({ migrationId: bId, subject: `issue:${i.id}`, kind: 'issue', linearId: i.id, identifier: i.identifier,
        before: { state: 'unstarted', team: 'TEAMB', project: null, parent: null, milestone: null, title: 'T', description: 'D' }, after: { expect: {}, bindingId: binding, ticketId: n } });
      L.r.plan.setMove(mv.id, { appliedAt: L.r.t.now });
    }
    L.r.plan.recordDrift({ bindingId: 77, at: L.r.t.now + 5, field: 'projectId', value: 'p', actor: 'person', restored: false });
    L.r.plan.recordDrift({ bindingId: 78, at: L.r.t.now + 5, field: 'title', value: 't', actor: 'person', restored: false });
    await L.drive(() => L.summaries().length === 1, 20);
    expect(L.summaries()[0]!.how).toContain(`migration ${bId}, 1 moved since by hand`);
    // Review fix round 1, F5: the summary takes the reader to the report's Put back; a team with no report item gets no link.
    const how = JSON.parse(L.summaries()[0]!.how) as string[];
    expect(how.find((l) => l.startsWith('TEAMB:'))).toContain('Put back from item 4242');
    expect(how.find((l) => l.startsWith('TEAMC:'))).not.toContain('Put back');
  });
});

describe('the lane\'s own discipline', () => {
  it('never calls return or put-back', async () => {
    const L = await lane();
    L.seedPilot(true);
    const calls: string[] = [];
    const real = L.r.mig.act.bind(L.r.mig);
    vi.spyOn(L.r.mig, 'act').mockImplementation((itemId, id, act, note, routes, by) => { calls.push(`${by ?? 'operator'}:${act}`); return real(itemId, id, act, note, routes, by); });
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((c) => c.startsWith('rollout:')).every((c) => c === 'rollout:approve' || c === 'rollout:done')).toBe(true);
  });

  it('every write the lane makes runs inside the coordination serialiser', async () => {
    const L = await lane();
    const depth: Record<string, number[]> = {};
    let armed = false;
    const note = (k: string): void => { if (armed) (depth[k] ??= []).push(L.mutex.depth()); };
    for (const name of ['insertMigration', 'adoptRolloutPilot', 'writeTeamShare', 'recordRolloutSummaryInTx'] as const) {
      const real = (L.r.plan[name] as (...a: never[]) => unknown).bind(L.r.plan);
      (L.r.plan as unknown as Record<string, unknown>)[name] = (...a: never[]) => { note(name); return real(...a); };
    }
    const realMove = L.r.coord.moveItemWithMail.bind(L.r.coord);
    vi.spyOn(L.r.coord, 'moveItemWithMail').mockImplementation(((...a: Parameters<typeof realMove>) => { note('moveItemWithMail'); return realMove(...a); }) as never);
    L.seedPilot(true);
    armed = true;
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    for (const k of ['insertMigration', 'adoptRolloutPilot', 'writeTeamShare', 'moveItemWithMail']) {
      expect(depth[k]?.length ?? 0, k).toBeGreaterThan(0);
      expect(depth[k]!.every((d) => d >= 1), `${k} at ${depth[k]}`).toBe(true);
    }
  });

  it('an act waits for the serialiser, and reads the routing inside it', async () => {
    const L = await lane();
    L.seedPilot(true);
    L.share('TEAMB', A, 2, 0);
    L.share('TEAMC', A, 2, 1);
    await L.drive(() => L.setting().pilot !== null, 4);
    const hold = L.mutex.hold();
    const p = L.r.tick();
    await sleep(25);
    expect(L.rolloutRows()).toHaveLength(0);
    // The routing changes while the lane waits: ws-a no longer holds TEAMB (the slot's teams are read from its record).
    await seedSlot(L.r.ccrcDir, 'a', { teams: ['TEAMA', 'TEAMC', 'TEAMX'].map((k) => teamOf(k, 'a')) });
    hold.release();
    await p;
    expect(L.rolloutRows().map((m) => m.teamKey)).toEqual(['TEAMC']);
  });
});

describe('production interleave', () => {
  it('survives an owner leaving, a routing change, an operator approval, restarts, a queued Put back and refused re-reads', async () => {
    const L = await lane();
    const { r } = L;
    const marked = { description: `Body\n\n${LINEAR_PROVENANCE_LINE}` };   // every share is 0, so the order is by key
    const b1 = L.issue('TEAMB', 1, marked);
    const c1 = L.issue('TEAMC', 1, marked);
    const c2 = L.issue('TEAMC', 2, marked);
    L.entriesFor['TEAMB'] = [L.stale(b1)];
    L.entriesFor['TEAMC'] = [L.stale(c1), L.stale(c2)];
    const settles: number[] = [];
    const realMove = r.coord.moveItemWithMail.bind(r.coord);
    vi.spyOn(r.coord, 'moveItemWithMail').mockImplementation(((itemId: number, act: string, ...rest: never[]) => {
      if (act === 'settle') settles.push(itemId);
      return (realMove as (...a: unknown[]) => unknown)(itemId, act, ...rest);
    }) as never);

    // 1. the pilot is adopted and done
    L.seedPilot(true);
    await L.drive(() => L.setting().pilot !== null, 4);
    expect(L.setting().pilot).toEqual(PILOT);
    // 2. TEAMB starts; its owner leaves, so it holds owner-missing
    await L.drive(() => L.rowOf('TEAMB') !== undefined, 90, 31_000, false);
    r.presence.current = (id) => (id === 'coord-b' ? 'dead' : 'alive');
    await r.tick();
    expect(await L.status()).toMatchObject({ word: 'migrating', hold: 'owner-missing', team: 'TEAMB' });
    // 3. the owner returns and sends its map
    r.presence.current = () => 'alive';
    await r.tick();
    expect(await L.status()).toMatchObject({ hold: 'map-waiting' });
    await L.answerMaps();
    const b = L.rowOf('TEAMB')!;
    expect(b.state).toBe('proposed');
    // 4. a routing change pins TEAMC's project to ws-b
    r.db.prepare('UPDATE project_linking SET teamWorkspace = ? WHERE project = ?').run(B, 'project-c');
    // 5. the operator approves TEAMB's map first, so the lane's approve is a no-op
    expect(r.mig.act(b.itemId!, b.id, 'approve', null)).toEqual({ ok: true });
    // 6. a restart
    r.restart();
    // 7. the lane marks TEAMB done; the first post-pilot evidence is not completion
    await L.drive(() => L.rowOf('TEAMB')?.reportDoneAt != null);
    expect(L.rowOf('TEAMB')).toMatchObject({ state: 'applied' });
    expect(L.setting().summaryItemId).toBeNull();
    expect(L.setting().completedAt).toBeNull();
    expect(L.rows().filter((m) => m.teamKey === 'TEAMB')).toHaveLength(1);
    // 8. TEAMC (now ws-b) applies; Put back is asked for TEAMB meanwhile
    await L.drive(() => L.rowOf('TEAMC', B)?.state === 'proposed');
    const runs = vi.spyOn(r.coord, 'runs').mockReturnValue({ ok: false } as never);
    await L.drive(() => L.rowOf('TEAMC', B)?.state === 'applying');
    const bNow = L.rowOf('TEAMB')!;
    expect(r.mig.act(bNow.reportItemId!, bNow.id, 'put-back', null)).toEqual({ ok: true });
    // 9. a restart
    r.restart();
    runs.mockRestore();
    // 10. every re-read of TEAMC's closed issues is refused (from here on)
    r.override.current = (ask) => (ask.op === 'issueOwned' && (ask.input['id'] === c1.id || ask.input['id'] === c2.id) && r.stateOf(L.rowOf('TEAMC', B)!.id) === 'applied' ? fail('unreachable') : undefined);
    // 11. TEAMD migrates
    await L.drive(() => L.rowOf('TEAMD', B)?.reportDoneAt != null, 140);
    // 12. the summary
    await L.drive(() => L.summaries().length === 1, 60);
    for (let n = 0; n < 3; n += 1) await r.tick();

    const startedRows = L.rolloutRows();
    expect(startedRows.map((m) => `${m.teamKey}@${m.workspaceId === A ? 'a' : 'b'}`)).toEqual(['TEAMB@a', 'TEAMC@b', 'TEAMD@b']);
    const mapItems = startedRows.map((m) => m.itemId!);
    for (const id of mapItems) expect(settles.filter((s) => s === id), `map item ${id}`).toHaveLength(1);
    expect(r.asks.filter((a) => a.pass === 'put-back' && a.op === 'issueUpdate' && a.target === 'TEAMB-1')).toHaveLength(1);
    const c = L.rowOf('TEAMC', B)!;
    expect(c.report!.reread).toEqual({ 'TEAMC-1': 'unknown', 'TEAMC-2': 'unknown' });
    expect(L.summaries()).toHaveLength(1);
    expect(L.rowOf('TEAMB')!.state).toBe('put-back');
    expect(L.setting().completedAt).toBeNull();
    expect(L.setting().summaryItemId).not.toBeNull();
  });
});
