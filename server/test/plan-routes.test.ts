// D-8181: the plan verbs' routes (`coord/planRoutes.ts`) over a real coord.db, on a bare Fastify instance: the box token, the
// identity pair, attribution, the caller check, the plan's own refusals and the shared mutex.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { rmSync } from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { planStorePort, type PlanStorePort } from '../src/coord/planStore.js';
import { registerPlanRoutes, type PlanRouteOpts } from '../src/coord/planRoutes.js';
import { answerMasked } from '../src/server.js';
import type { GateDecision } from '../src/auth/gate.js';
import type { PlanView, WorkAnswer, WorkMapView } from '../../shared/plan.js';
import type { RunVerdict } from '../src/coord/runVerdicts.js';
import { setLinking } from '../src/coord/linkingStore.js';
import { mkTmp } from './tmpHelpers.js';
import { NOT_DESIGNATED_READS } from './otherLanesFixture.js';
import { landingStoreOver } from './landingFixture.js';
import type { LandingOutcome } from '../src/coord/landingEntry.js';

const TOKEN = 'k'.repeat(64);
let dir: string;
let coord: CoordStore;
let plan: PlanStorePort;
let app: FastifyInstance;
/** The runs a session holds, for the follow-up verb's own-epic check. */
let runs: Record<string, { program: string; epicId: number | null }>;
let lock: Promise<unknown>;
let session: GateDecision;
let authEnabled: boolean;
/** The run verdicts reader the plan read's work map reads (WM2); empty reads `not-read`. */
let verdicts: Map<number, RunVerdict>;

const NO: GateDecision = { allow: false, verdict: 'no-session', reason: 'refused', device: null };
const serial: PlanRouteOpts['serial'] = (fn) => { const next = lock.then(fn, fn); lock = next.catch(() => undefined); return next; };

const build = async (extra: Partial<PlanRouteOpts> = {}): Promise<FastifyInstance> => {
  const a = Fastify();
  registerPlanRoutes(a, {
    coord, plan, serial, mailToken: () => TOKEN, attribute: async () => ({ ok: true }), otherLaneReads: NOT_DESIGNATED_READS,
    sessionAuth: () => session, authEnabled, readLinearStore: async () => ({ kind: 'unreadable', code: 'ENOENT' }),
    runOfSession: (id) => runs[id] ?? null, now: () => 1_000, runVerdicts: { all: () => verdicts }, ...extra,
  });
  await a.ready();
  return a;
};

beforeEach(async () => {
  dir = mkTmp('ccrc-plan-routes-');
  coord = new CoordStore(openCoordDb(path.join(dir, 'coord.db')));
  plan = planStorePort(coord.db);
  runs = {}; lock = Promise.resolve(); session = NO; authEnabled = false; verdicts = new Map();
  app = await build();
});
afterEach(async () => { await app.close(); coord.db.close(); rmSync(dir, { recursive: true, force: true }); });

const epic = (key: string, waves: number[], over: Record<string, unknown> = {}) => ({
  key, title: `Epic ${key}`, summary: 's', waves, checkpoints: [{ key: `${key}-c1`, title: 'c', kind: 'acceptance' }], ...over,
});
const send = (url: string, body: unknown, who = 'coord-a', token: string | null = TOKEN) =>
  app.inject({
    method: 'POST', url: `${url}?byId=${who}&byUuid=u-${who}`, payload: body as never,
    headers: token === null ? {} : { 'x-ccrc-mail-token': token },
  });
const put = (body: unknown, who = 'coord-a', slug = 'prog-a') => send(`/api/programmes/${slug}/plan`, body, who);
const view = (res: { json: () => unknown }): PlanView => (res.json() as { plan: PlanView }).plan;
const errorOf = (res: { json: () => unknown }): string => (res.json() as { error?: string }).error ?? '';
const FIRST = { home: 'project-a', epics: [epic('e1', [1]), epic('e2', [2])] };

describe('plan map route workspace wiring', () => {
  const map = (who: string) => send('/api/teams/aaa/plan/map', { entries: [] }, who);
  const holder = (project: string, workspace: string | null, owner: string) => {
    coord.db.prepare('INSERT INTO project_linking (project, teamKey, teamWorkspace, override) VALUES (?, ?, ?, ?)')
      .run(project, 'AAA', workspace, 'private');
    plan.setHierarchySettings(project, { initiatives: 'on', linearOwner: owner, ownsTeam: false }, 'test', 1);
  };
  const setup = async (waiting: string[]) => {
    let inSerial = false;
    const observed = { readInside: null as boolean | null, proposalInside: null as boolean | null };
    const readOpen = vi.fn(async (_team: string, workspaceId: string) => {
      observed.readInside = inSerial;
      return { ok: true as const, workspaceId, rows: [{ linearId: `issue-${workspaceId}`, identifier: 'AAA-1', title: workspaceId,
        description: '', team: 'AAA', state: 'unstarted', project: null, milestone: null, parent: null }], routes: null };
    });
    const storeProposal = vi.fn((_team: string, _caller: string, _body: unknown, _open: Awaited<ReturnType<typeof readOpen>>) => {
      observed.proposalInside = inSerial;
      return { ok: true as const, migrationId: 42, counts: { created: 0, moved: 0, closed: 0, left: 0, skipped: 0 } };
    });
    const waitingWorkspaces = vi.fn((_team: string) => waiting);
    await app.close();
    app = await build({ migration: { waitingWorkspaces, readOpen, storeProposal }, serial: (fn) => serial(async () => {
      inSerial = true;
      try { return await fn(); } finally { inSerial = false; }
    }) });
    return { readOpen, storeProposal, waitingWorkspaces, observed };
  };

  it('diagnoses no waiting map for the legacy unpinned owner, but not a stranger or an absent holder', async () => {
    const migration = await setup([]);
    const absent = await map('coord-a');
    expect([absent.statusCode, errorOf(absent)]).toEqual([403, 'not-linear-owner']);
    holder('project-a', null, 'coord-a');
    const owner = await map('coord-a');
    expect([owner.statusCode, errorOf(owner)]).toEqual([400, 'plan-bad-body']);
    expect(owner.json().detail).toContain('waiting for a map');
    holder('project-b', 'ws-b', 'coord-b');
    const mixed = await map('coord-a');
    expect([mixed.statusCode, errorOf(mixed)]).toEqual([400, 'plan-bad-body']);
    const stranger = await map('coord-c');
    expect([stranger.statusCode, errorOf(stranger)]).toEqual([403, 'not-linear-owner']);
    expect(migration.readOpen).not.toHaveBeenCalled();
    expect(migration.storeProposal).not.toHaveBeenCalled();
  });

  it('round 2: an unmeasured map owner cannot start the issue read', async () => {
    holder('project-a', null, 'coord-a');
    holder('project-b', 'ws-b', 'coord-b');
    const migration = await setup(['ws-b']);
    const result = await map('coord-b');
    expect([result.statusCode, errorOf(result)]).toEqual([503, 'unreachable']);
    expect(migration.readOpen).not.toHaveBeenCalled();
    expect(migration.storeProposal).not.toHaveBeenCalled();
  });

  it('reads the caller-owned workspace and passes its actual result to the proposal under the mutex', async () => {
    holder('project-a', 'ws-a', 'coord-a');
    holder('project-b', 'ws-b', 'coord-b');
    const migration = await setup(['ws-a', 'ws-b']);
    const res = await map('coord-b');
    expect(migration.readOpen).toHaveBeenCalledOnce();
    expect(migration.readOpen).toHaveBeenCalledWith('AAA', 'ws-b', { store: { kind: 'unreadable', code: 'ENOENT' }, routes: null });
    expect(migration.observed).toEqual({ readInside: false, proposalInside: true });
    expect(res.statusCode).toBe(200);
    expect(migration.storeProposal).toHaveBeenCalledOnce();
    const read = await migration.readOpen.mock.results[0]!.value;
    expect(migration.storeProposal).toHaveBeenCalledWith('AAA', 'coord-b', { entries: [] }, read);
    expect(migration.storeProposal.mock.calls[0]![3]).toBe(read);
    expect(read.rows[0]!.linearId).toBe('issue-ws-b');
  });

  it('refuses two waiting workspaces owned by the caller with actionable detail and no read', async () => {
    holder('project-a', 'ws-a', 'coord-a');
    holder('project-b', 'ws-b', 'coord-a');
    const migration = await setup(['ws-a', 'ws-b']);
    const res = await map('coord-a');
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'team-ambiguous']);
    const detail = (res.json() as { detail: string }).detail;
    expect(detail).toMatch(/workspace/i);
    expect(detail).toMatch(/operator/i);
    expect(migration.readOpen).not.toHaveBeenCalled();
    expect(migration.storeProposal).not.toHaveBeenCalled();
  });
});

describe('plan put', () => {
  it('a put by the claimant stores the plan and answers PlanView', async () => {
    const res = await put(FIRST);
    expect(res.statusCode).toBe(200);
    expect(view(res).epics.map((e) => [e.key, e.state, e.checkpoints.length])).toEqual([['e1', 'planned', 1], ['e2', 'planned', 1]]);
    expect(view(res).planned).toBe(true);
  });

  it('a programme with no run accepts its first put and records planBy', async () => {
    await put(FIRST);
    expect(plan.planOf('prog-a').planBy).toBe('coord-a');
    expect(plan.planOwnerOf('prog-a')).toBe('coord-a');
  });

  it('a put by another session is not-plan-owner', async () => {
    await put(FIRST);
    const res = await put({ ...FIRST, epics: [epic('e1', [1])] }, 'coord-b');
    expect([res.statusCode, errorOf(res)]).toEqual([403, 'not-plan-owner']);
    expect(plan.planOf('prog-a').epics).toHaveLength(2);
  });

  it('a put on a new slug with home inserts the programme row (active, that home, planRequired 1), and a later runs open keeps it', async () => {
    await put(FIRST);
    expect(coord.db.prepare("SELECT state, homeProject, planRequired FROM programs WHERE slug = 'prog-a'").get())
      .toEqual({ state: 'active', homeProject: 'project-a', planRequired: 1 });
    const r = coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a' });
    expect('id' in r).toBe(true);
    expect(coord.db.prepare("SELECT homeProject, planRequired FROM programs WHERE slug = 'prog-a'").get()).toEqual({ homeProject: 'project-a', planRequired: 1 });
  });

  it('a put on a new slug with no home is plan-bad-body and stores nothing', async () => {
    const res = await put({ epics: [epic('e1', [1])] });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'plan-bad-body']);
    expect(coord.db.prepare("SELECT count(*) AS n FROM programs WHERE slug = 'prog-a'").get()).toEqual({ n: 0 });
  });

  it('a put on linear-sync is reserved-programme', async () => {
    const res = await put(FIRST, 'coord-a', 'linear-sync');
    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ ok: false, refused: 'reserved-programme' });
  });

  it('a put after the programme ENDED is plan-closed; a close alone only proposes the end (programme lifecycle W2, D-8987)', async () => {
    await put(FIRST);
    expect((await send('/api/programmes/prog-a/plan/close', { outcome: 'done', evidence: ['every epic done'] })).statusCode).toBe(200);
    expect((await put(FIRST)).statusCode).toBe(200);
    coord.decideProgramme({ slug: 'prog-a', to: 'done', edge: 'ended', actor: { kind: 'operator', id: 'unmeasured' }, why: 'confirmed' }, Date.now());
    const res = await put(FIRST);
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'plan-closed']);
  });

  it('a tokenless call is 401 before anything is read', async () => {
    const res = await send('/api/programmes/prog-a/plan', FIRST, 'coord-a', null);
    expect(res.statusCode).toBe(401);
    expect(plan.planOf('prog-a').epics).toEqual([]);
  });

  it('a call with no identity pair in the query is bad-request', async () => {
    const res = await app.inject({ method: 'POST', url: '/api/programmes/prog-a/plan', payload: FIRST, headers: { 'x-ccrc-mail-token': TOKEN } });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'bad-request']);
  });
});

describe('plan close', () => {
  it('close abandoned with no why is dropped-needs-reason', async () => {
    await put(FIRST);
    const res = await send('/api/programmes/prog-a/plan/close', { outcome: 'abandoned' });
    expect([res.statusCode, errorOf(res)]).toEqual([400, 'dropped-needs-reason']);
  });

  it('close with a run working is plan-runs-open', async () => {
    await put(FIRST);
    coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a' });
    const res = await send('/api/programmes/prog-a/plan/close', { outcome: 'done' });
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'plan-runs-open']);
  });

  it('a plan close sent while a runs open waits on its child gate lands after the open, then answers plan-runs-open', async () => {
    await put(FIRST);
    let release!: () => void;
    const held = serial(() => new Promise<void>((r) => { release = r; }).then(() => {
      coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a' });
    }));
    const closing = send('/api/programmes/prog-a/plan/close', { outcome: 'done' });
    await new Promise((r) => setTimeout(r, 30));
    expect(plan.planEndOf('prog-a')).toBeNull();
    release();
    await held;
    const res = await closing;
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'plan-runs-open']);
    expect(plan.planEndOf('prog-a')).toBeNull();
  });

  it('programme lifecycle W2 (D-8987): close raises the end proposal with its own outcome, why and evidence, and ends nothing', async () => {
    await put(FIRST);
    const res = await send('/api/programmes/prog-a/plan/close', { outcome: 'abandoned', why: 'superseded', evidence: ['the objective moved elsewhere'] });
    expect(res.statusCode, res.body).toBe(200);
    expect(plan.planEndOf('prog-a')).toBeNull();
    expect(coord.programmeLifecycleRow('prog-a')!.state).toBe('active');
    const item = coord.openEndProposalOf('prog-a')!;
    expect(item).toMatchObject({ kind: 'decide', state: 'open', action: { verb: 'end-programme', outcome: 'abandoned' } });
    expect(item.why).toMatch(/^superseded\n/);
    expect(res.json()).toMatchObject({ ok: true, proposal: item.id });
    // One proposal at a time, and evidence is required.
    expect(errorOf(await send('/api/programmes/prog-a/plan/close', { outcome: 'done', evidence: ['x'] }))).toBe('already-asked');
    coord.withdrawProgrammeEnd(item, 'coord-a', Date.now());
    expect(errorOf(await send('/api/programmes/prog-a/plan/close', { outcome: 'done' }))).toBe('evidence-required');
  });
});

describe('plan met', () => {
  it('met with evidence {pr: 12} marks the checkpoint', async () => {
    await put(FIRST);
    const res = await send('/api/programmes/prog-a/plan/met', { checkpoint: 'e1-c1', evidence: { pr: 12 } });
    expect(res.statusCode).toBe(200);
    const cp = view(res).epics[0]!.checkpoints[0]!;
    expect([cp.state, cp.evidence]).toEqual(['met', { pr: 12 }]);
  });

  it('plan met on the last checkpoint after the last ticket is done closes the epic', async () => {
    await put({ home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 't', checkpoint: 'e1-c1' }] })] });
    const id = plan.planOf('prog-a').epics[0]!.tickets[0]!.id;
    plan.updateTicket(id, { state: 'done' }, 5);
    expect(view(await send('/api/programmes/prog-a/plan/met', { checkpoint: 'e1-c1', evidence: { path: 'docs/x.md' } })).epics[0]!.state).toBe('done');
  });

  it('an unknown checkpoint is 404 and evidence of two kinds is plan-bad-body', async () => {
    await put(FIRST);
    expect(errorOf(await send('/api/programmes/prog-a/plan/met', { checkpoint: 'nope', evidence: { pr: 1 } }))).toBe('unknown-checkpoint');
    expect(errorOf(await send('/api/programmes/prog-a/plan/met', { checkpoint: 'e1-c1', evidence: { pr: 1, itemId: 2 } }))).toBe('plan-bad-body');
  });
});

describe('plan tickets and epics', () => {
  it('a ticket-add by the coordinator joins the epic', async () => {
    await put(FIRST);
    const res = await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 't1', kind: 'task', title: 'Do it', checkpoint: 'e1-c1' });
    expect(res.statusCode).toBe(200);
    expect(view(res).epics[0]!.tickets.map((t) => [t.key, t.state, t.checkpoint, t.source])).toEqual([['t1', 'open', 'e1-c1', 'plan']]);
  });

  it('ticket-add by a worker into another epic is not-plan-owner; a follow-up into its own epic is filed', async () => {
    await put(FIRST);
    const e1 = plan.planOf('prog-a').epics[0]!.id;
    runs['worker-1'] = { program: 'prog-a', epicId: e1 };
    const other = await send('/api/programmes/prog-a/plan/tickets', { epic: 'e2', key: 'f1', kind: 'follow-up', title: 'later' }, 'worker-1');
    expect([other.statusCode, errorOf(other)]).toEqual([403, 'not-plan-owner']);
    const notFollowUp = await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 'f1', kind: 'work', title: 'later' }, 'worker-1');
    expect(errorOf(notFollowUp)).toBe('not-plan-owner');
    const own = await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 'f1', kind: 'follow-up', title: 'later' }, 'worker-1');
    expect(own.statusCode).toBe(200);
    expect(view(own).epics[0]!.tickets[0]).toMatchObject({ key: 'f1', source: 'worker' });
  });

  it('a worker\'s follow-up mails the programme\'s coordinator once; the coordinator\'s own ticket-add mails nobody (D-8186, carry 5)', async () => {
    await put(FIRST);
    const e1 = plan.planOf('prog-a').epics[0]!.id;
    runs['worker-1'] = { program: 'prog-a', epicId: e1 };
    const mails = () => coord.db.prepare("SELECT toId, subject, body FROM mail WHERE subject LIKE 'follow-up ticket %'").all() as { toId: string; subject: string; body: string }[];
    expect((await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 't1', kind: 'task', title: 'Do it' })).statusCode).toBe(200);
    expect(mails()).toEqual([]);
    expect((await send('/api/programmes/prog-a/plan/tickets', { epic: 'e1', key: 'f1', kind: 'follow-up', title: 'later' }, 'worker-1')).statusCode).toBe(200);
    const sent = mails();
    expect(sent.map((m) => [m.toId, m.subject])).toEqual([['coord-a', 'follow-up ticket f1 filed in prog-a']]);
    expect(sent[0]!.body).toContain('worker-1 filed a follow-up ticket');
    expect(sent[0]!.body).toContain('f1, "later", in epic e1');
    expect(sent[0]!.body).toContain('plan ticket-move');
  });

  it('ticket-move moves an open ticket to another epic, and with drop and no why is dropped-needs-reason', async () => {
    await put({ home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 't' }] }), epic('e2', [2])] });
    const none = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', drop: {} });
    expect([none.statusCode, errorOf(none)]).toEqual([400, 'dropped-needs-reason']);
    const moved = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', epic: 'e2' });
    expect(view(moved).epics.map((e) => e.tickets.length)).toEqual([0, 1]);
    const dropped = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', drop: { why: 'not needed' } });
    expect(view(dropped).epics[1]!.tickets[0]!.state).toBe('dropped');
    expect(errorOf(await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 'zz', epic: 'e1' }))).toBe('unknown-ticket');
  });

  it('epic-drop needs a why, drops the epic with its open checkpoints and tickets', async () => {
    await put({ home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 't' }] }), epic('e2', [2])] });
    expect(errorOf(await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e1' }))).toBe('dropped-needs-reason');
    const res = await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e1', why: 'out of scope' });
    const e1 = view(res).epics[0]!;
    expect([e1.state, e1.checkpoints[0]!.state, e1.tickets[0]!.state]).toEqual(['dropped', 'dropped', 'dropped']);
    expect(errorOf(await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'nope', why: 'x' }))).toBe('unknown-epic');
  });

  describe('a ticket a run holds stays where the run put it', () => {
    const TWO = { home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 't' }] }), epic('e2', [2])] };
    /** Opens a planned run on wave 1 holding t1 (`open`, runId set: what `runs open` leaves until dispatch). */
    const hold = (): number => {
      const e1 = plan.planOf('prog-a').epics[0]!;
      const r = coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a',
        ticket: { kind: 'existing', id: e1.tickets[0]!.id, epicId: e1.id, reproject: null } });
      if (!('id' in r)) throw new Error('open refused');
      expect(plan.planOf('prog-a').epics[0]!.tickets[0]).toMatchObject({ state: 'open', runId: r.id });
      return r.id;
    };

    it('ticket-move and its drop refuse a ticket a planned run holds, plan-runs-open, and change nothing', async () => {
      await put(TWO);
      hold();
      const moved = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', epic: 'e2' });
      expect([moved.statusCode, errorOf(moved)]).toEqual([409, 'plan-runs-open']);
      const dropped = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', drop: { why: 'cut' } });
      expect([dropped.statusCode, errorOf(dropped)]).toEqual([409, 'plan-runs-open']);
      expect(plan.planOf('prog-a').epics.map((e) => e.tickets.map((t) => [t.key, t.state]))).toEqual([[['t1', 'open']], []]);
    });

    /** A pull request's ticket as the fleet files it (D-9207): source `fleet`, `started`, no run. */
    const fleetify = (key: string): void => {
      coord.db.prepare("UPDATE plan_tickets SET source = 'fleet', state = 'started', runId = NULL WHERE key = ?").run(key);
    };

    it('a started fleet ticket moves to another epic; its drop is plan-bad-body; a started run ticket still answers plan-runs-open', async () => {
      await put(TWO);
      fleetify('t1');
      const dropped = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', drop: { why: 'cut' } });
      expect([dropped.statusCode, errorOf(dropped)]).toEqual([400, 'plan-bad-body']);
      const moved = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', epic: 'e2' });
      expect(moved.statusCode).toBe(200);
      expect(view(moved).epics.map((e) => e.tickets.map((t) => [t.key, t.state, t.source]))).toEqual([[], [['t1', 'started', 'fleet']]]);
      // a started ticket a run holds is still held
      coord.db.prepare("UPDATE plan_tickets SET source = 'plan', runId = 3 WHERE key = 't1'").run();
      const held = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', epic: 'e1' });
      expect([held.statusCode, errorOf(held)]).toEqual([409, 'plan-runs-open']);
    });

    it('epic-drop drops a started fleet ticket with its epic', async () => {
      await put(TWO);
      fleetify('t1');
      const res = await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e1', why: 'cut' });
      expect(res.statusCode).toBe(200);
      expect(view(res).epics[0]!.tickets[0]!.state).toBe('dropped');
    });

    it('a done ticket still answers plan-bad-body', async () => {
      await put(TWO);
      plan.updateTicket(plan.planOf('prog-a').epics[0]!.tickets[0]!.id, { state: 'done' }, 5);
      expect(errorOf(await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', epic: 'e2' }))).toBe('plan-bad-body');
    });

    it('epic-drop refuses an epic whose ticket a planned run holds, or a started one, plan-runs-open, and drops nothing', async () => {
      await put(TWO);
      const runId = hold();
      const held = await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e1', why: 'cut' });
      expect([held.statusCode, errorOf(held)]).toEqual([409, 'plan-runs-open']);
      coord.db.prepare("UPDATE plan_tickets SET state = 'started' WHERE runId = ?").run(runId);
      const started = await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e1', why: 'cut' });
      expect([started.statusCode, errorOf(started)]).toEqual([409, 'plan-runs-open']);
      expect(plan.planOf('prog-a').epics[0]!.state).toBe('planned');
    });

    /** The final review's probe: e1 spans waves 1 and 2 with an unmet checkpoint, and its wave-1 run went dispatched, closing,
     *  done. The run's ticket is `done` with its runId still set and the epic stays `active`: nothing holds the ticket now. */
    const finishedWaveOne = async (): Promise<void> => {
      await put({ home: 'project-a', epics: [epic('e1', [1, 2], { tickets: [{ key: 't1', kind: 'work', title: 't' }] }), epic('e2', [3])] });
      const runId = hold();
      for (const to of ['dispatched', 'closing', 'done'] as const) expect(coord.advance(runId, to, 'test').ok, to).toBe(true);
      const e1 = plan.planOf('prog-a').epics[0]!;
      expect([e1.state, e1.checkpoints[0]!.state, e1.tickets[0]!.state, e1.tickets[0]!.runId]).toEqual(['active', 'open', 'done', runId]);
    };

    it('a ticket whose run has finished is not held: ticket-move answers plan-bad-body (a done ticket), not plan-runs-open', async () => {
      await finishedWaveOne();
      const moved = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', epic: 'e2' });
      expect([moved.statusCode, errorOf(moved)]).toEqual([400, 'plan-bad-body']);
      const dropped = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', drop: { why: 'cut' } });
      expect([dropped.statusCode, errorOf(dropped)]).toEqual([400, 'plan-bad-body']);
    });

    it('an epic whose only run has finished drops by epic-drop', async () => {
      await finishedWaveOne();
      const res = await send('/api/programmes/prog-a/plan/epics/drop', { epic: 'e1', why: 'cut' });
      expect(res.statusCode).toBe(200);
      expect(view(res).epics[0]!.state).toBe('dropped');
    });

    it('a put naming droppedWhy on an epic whose finished run left its ticket done drops it', async () => {
      await finishedWaveOne();
      const res = await put({ home: 'project-a', epics: [epic('e1', [1, 2], { droppedWhy: 'cut' }), epic('e2', [3])] });
      expect(res.statusCode).toBe(200);
      expect(view(res).epics[0]!.state).toBe('dropped');
    });

    it('a put naming droppedWhy refuses an epic whose ticket a planned run holds, or a started one, plan-runs-open, and drops nothing', async () => {
      await put(TWO);
      const runId = hold();
      const dropPut = { home: 'project-a', epics: [epic('e1', [1], { droppedWhy: 'cut' }), epic('e2', [2])] };
      const held = await put(dropPut);
      expect([held.statusCode, errorOf(held)]).toEqual([409, 'plan-runs-open']);
      expect(coord.advance(runId, 'dispatched', 'test').ok).toBe(true);
      expect(plan.planOf('prog-a').epics[0]!.tickets[0]!.state).toBe('started');
      const started = await put(dropPut);
      expect([started.statusCode, errorOf(started)]).toEqual([409, 'plan-runs-open']);
      expect(plan.planOf('prog-a').epics[0]!.state).not.toBe('dropped');
    });

    it('a put naming droppedWhy drops the epic with its open checkpoints and tickets, as epic-drop does', async () => {
      await put(TWO);
      const res = await put({ home: 'project-a', epics: [epic('e1', [1], { droppedWhy: 'cut' }), epic('e2', [2])] });
      expect(res.statusCode).toBe(200);
      const e1 = view(res).epics[0]!;
      expect([e1.state, e1.checkpoints[0]!.state, e1.tickets[0]!.state]).toEqual(['dropped', 'dropped', 'dropped']);
    });
  });

  it('text that leaves for Linear is masked where it is stored', async () => {
    const secret = `sk-${'a'.repeat(40)}`;
    await put({ home: 'project-a', epics: [epic('e1', [1], { title: `has ${secret}` })] });
    expect(plan.planOf('prog-a').epics[0]!.title).not.toContain(secret);
  });
});

describe('plan verbs judge a ticket by its own project', () => {
  const T = 'KEY-9 leak';
  const modes = () => {
    setLinking(coord.db, 'project-a', { teamKey: 'KEY', override: 'private' }, 'x', 1);
    setLinking(coord.db, 'project-b', { teamKey: 'KEY', override: 'public' }, 'x', 1);
  };
  const withTicket = (over: Record<string, unknown>) => ({ home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 'clean', ...over }] })] });

  it('a put that leaves project out on an existing public-project ticket still judges the text by that project', async () => {
    modes();
    expect((await put(withTicket({ project: 'project-b' }))).statusCode).toBe(200);
    const res = await put(withTicket({ title: T }));
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'linear-text-public']);
    expect(plan.planOf('prog-a').epics[0]!.tickets[0]!.title).toBe('clean');
  });

  it('ticket-move to a public project re-judges the stored title and body', async () => {
    modes();
    expect((await put(withTicket({ title: T }))).statusCode).toBe(200);
    const res = await send('/api/programmes/prog-a/plan/tickets/move', { ticket: 't1', project: 'project-b' });
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'linear-text-public']);
    expect(plan.planOf('prog-a').epics[0]!.tickets[0]!.project).toBe('project-a');
  });

  it('close on a programme with no home judges the why by the plan\'s projects', async () => {
    modes();
    await put(withTicket({ project: 'project-b' }));
    coord.db.prepare('UPDATE programs SET homeProject = NULL WHERE slug = ?').run('prog-a');
    const res = await send('/api/programmes/prog-a/plan/close', { outcome: 'done', why: T });
    expect([res.statusCode, errorOf(res)]).toEqual([409, 'linear-text-public']);
  });
});

describe('plan show', () => {
  it('answers a cookie and a token alike, 401 for neither, and is a masked route', async () => {
    authEnabled = true;
    await app.close();
    app = await build();
    await put(FIRST);
    const url = '/api/programmes/prog-a/plan';
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url, headers: { 'x-ccrc-mail-token': TOKEN } })).statusCode).toBe(200);
    session = { allow: true, verdict: 'ok', reason: 'session', device: 'dev' };
    const res = await app.inject({ method: 'GET', url });
    expect(res.statusCode).toBe(200);
    expect(view(res).epics).toHaveLength(2);
    expect(answerMasked('GET', '/api/programmes/:slug/plan')).toBe(true);
  });

  it('an unplanned programme answers planned false', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/programmes/prog-z/plan' });
    expect(view(res)).toMatchObject({ program: 'prog-z', planned: false, epics: [] });
  });
});

// Programme work map WM2 (D-8779; spec 2026-11-16 §5.1 and §7, D19): the plan read carries `work`, the map `workMapOf` decides
// over every read behind it; a failing read answers its word in `work` and still serves `plan` (F15).
describe('plan show carries the work map', () => {
  const PLAN = { home: 'project-a', epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 't' }, { key: 't2', kind: 'work', title: 'u' }] }), epic('e2', [2])] };
  const read = () => app.inject({ method: 'GET', url: '/api/programmes/prog-a/plan' });
  const workOf = (res: { json: () => unknown }): WorkAnswer => (res.json() as { work: WorkAnswer }).work;
  const mapOf = (res: { json: () => unknown }): WorkMapView => {
    const w = workOf(res);
    if ('unreadable' in w) throw new Error(`work unreadable: ${w.unreadable}`);
    return w;
  };
  const holdT1 = (): number => {
    const e1 = plan.planOf('prog-a').epics[0]!;
    const r = coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a',
      ticket: { kind: 'existing', id: e1.tickets[0]!.id, epicId: e1.id, reproject: null } });
    if (!('id' in r)) throw new Error('open refused');
    return r.id;
  };

  it('the plan read carries work beside plan', async () => {
    await put(PLAN);
    const runId = holdT1();
    expect(coord.advance(runId, 'dispatched', 'test').ok).toBe(true);
    const res = await read();
    expect(res.statusCode).toBe(200);
    expect(view(res).epics.map((e) => e.key)).toEqual(['e1', 'e2']);
    const w = mapOf(res);
    expect([w.source, w.verdicts, w.items.map((i) => [i.key, i.status, i.runId])]).toEqual(['plan', 'not-read', [['t1', 'working', runId], ['t2', 'not-started', null]]]);
    expect(w.epics.map((e) => [e.key, e.done, e.total])).toEqual([['e1', 0, 2], ['e2', 0, 0]]);
    // the run names its ticket through the store read's join, so it is no run from before the plan (D12)
    expect(w.beforePlan).toBe(null);
  });

  it('a stuck verdict from the reader reads stuck', async () => {
    await put(PLAN);
    const runId = holdT1();
    expect(coord.advance(runId, 'dispatched', 'test').ok).toBe(true);
    verdicts = new Map([[runId, { stuck: { reason: 'silent', since: 1 } as unknown as RunVerdict['stuck'], blockedBy: null, coordinatorGone: false }]]);
    const w = mapOf(await read());
    expect([w.verdicts, w.items[0]!.status]).toEqual(['read', 'stuck']);
  });

  it('a run that finished its ticket is its evidence: the ticket reads done', async () => {
    await put(PLAN);
    const runId = holdT1();
    for (const to of ['dispatched', 'closing', 'done'] as const) expect(coord.advance(runId, to, 'test').ok, to).toBe(true);
    const w = mapOf(await read());
    expect(w.items.map((i) => [i.key, i.status])).toEqual([['t1', 'done'], ['t2', 'not-started']]);
    coord.db.prepare("UPDATE runs SET state = 'failed' WHERE id = ?").run(runId);
    const later = mapOf(await read());
    expect([later.items[0]!.status, later.items[0]!.reason]).toEqual(['done-unverified', `run ${runId} is failed, not done`]);
  });

  it('a programme with no plan reads the runs fallback', async () => {
    const r = coord.openRun({ program: 'prog-a', title: 'Wave one', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a' });
    if (!('id' in r)) throw new Error('open refused');
    const w = mapOf(await read());
    expect([w.source, w.runs?.items.map((i) => [i.runId, i.status, i.title])]).toEqual(['runs', [[r.id, 'queued', 'Wave one']]]);
  });

  it('a failing read answers work unreadable and still serves plan', async () => {
    await put(PLAN);
    const failed = vi.spyOn(coord, 'programmeWorkRuns').mockReturnValue({ ok: false, kind: 'run-unreadable', detail: 'x' });
    const res = await read();
    expect([res.statusCode, view(res).epics.length, workOf(res)]).toEqual([200, 2, { unreadable: 'run-unreadable' }]);
    failed.mockImplementation(() => { throw new Error('disk'); });
    const thrown = await read();
    expect([thrown.statusCode, view(thrown).epics.length, workOf(thrown)]).toEqual([200, 2, { unreadable: 'read-failed' }]);
    failed.mockRestore();
    expect('unreadable' in workOf(await read())).toBe(false);
  });

  // Review 2795 F5: the route's gathering, one case per read it hands the decider, each red under the route mutant the review
  // names (the task note lists them: RM-5 to RM-12).
  const ticketId = (key: string): number => plan.planOf('prog-a').epics.flatMap((e) => e.tickets).find((t) => t.key === key)!.id;
  const step = (id: number, ...to: Parameters<CoordStore['advance']>[1][]): void => {
    for (const s of to) expect(coord.advance(id, s, 'test').ok, s).toBe(true);
  };
  const raise = (runId: number | null): number => {
    const id = coord.raiseItem({ program: 'prog-a', runId, raisedBy: 'coord-a', kind: 'do', title: 'an item', why: 'w', how: [], options: null,
      recommended: null, recommendedWhy: null, neededBy: 'soon', soonLabel: null, secretSlot: null }, 0);
    coord.db.prepare('UPDATE operator_items SET heldUntil = NULL WHERE id = ?').run(id);
    return id;
  };

  it('an ended plan reads ended, its open tickets left open', async () => {
    await put(PLAN);
    plan.closePlan('prog-a', 'done', null, 900);
    const w = mapOf(await read());
    expect([w.source, w.end, w.items.map((i) => i.status)]).toEqual(['ended', { outcome: 'done', why: null, at: 900 }, ['left-open', 'left-open']]);
  });

  it('an open item on a ticket\'s run, and one on its operator-act checkpoint, make it waiting on you', async () => {
    await put(PLAN);
    const runId = holdT1();
    step(runId, 'dispatched');
    const onRun = raise(runId);
    coord.db.prepare("UPDATE plan_checkpoints SET kind = 'operator-act', itemId = ? WHERE key = 'e1-c1'").run(raise(null));
    const onCheckpoint = (coord.db.prepare("SELECT itemId FROM plan_checkpoints WHERE key = 'e1-c1'").get() as { itemId: number }).itemId;
    coord.db.prepare("UPDATE plan_tickets SET checkpointId = (SELECT id FROM plan_checkpoints WHERE key = 'e1-c1') WHERE key = 't2'").run();
    const w = mapOf(await read());
    expect(w.items.map((i) => [i.key, i.status, i.itemIds])).toEqual([['t1', 'waiting-on-you', [onRun]], ['t2', 'waiting-on-you', [onCheckpoint]]]);
  });

  it('an item carries its run\'s last move as the runs\' last-moves read stamps it', async () => {
    await put(PLAN);
    step(holdT1(), 'dispatched');
    const t1 = mapOf(await read()).items[0]!;
    expect(Object.hasOwn(t1, 'lastMoveAt')).toBe(true);
    // A last-moves read that fails leaves the field off: unmeasured, never "no move" (review 2795 F3).
    const failed = vi.spyOn(coord, 'runLastMoves').mockReturnValue({ ok: false, detail: 'locked' });
    const unread = mapOf(await read()).items[0]!;
    failed.mockRestore();
    expect([Object.hasOwn(unread, 'lastMoveAt'), unread.status]).toEqual([false, 'working']);
  });

  it('evidence naming a run that did another declared ticket does not hold: the run\'s own ticket is read', async () => {
    await put(PLAN);
    const runId = holdT1();
    step(runId, 'dispatched', 'closing', 'done');
    plan.markTicketDone(ticketId('t2'), { runId }, 900);
    const w = mapOf(await read());
    expect(w.items.map((i) => [i.key, i.status, i.reason])).toEqual([['t1', 'done', null], ['t2', 'done-unverified', `run ${runId} did ticket t1`]]);
  });

  it('an evidence run that cannot be read answers work run-unreadable and still serves plan', async () => {
    await put(PLAN);
    const runId = holdT1();
    step(runId, 'dispatched', 'closing', 'done');
    const failed = vi.spyOn(coord, 'run').mockReturnValue({ ok: false, kind: 'run-unreadable', detail: 'x' } as never);
    const res = await read();
    failed.mockRestore();
    expect([res.statusCode, view(res).epics.length, workOf(res)]).toEqual([200, 2, { unreadable: 'run-unreadable' }]);
  });

  it('a pull request the landing line holds landed verifies, and the run that carried it folds in (review 2795 F2)', async () => {
    // This case needs a landing line: the store over the same fresh database, with the landing journal beside it.
    await app.close(); coord.db.close();
    const dbPath = path.join(dir, 'coord.db');
    coord = landingStoreOver(openCoordDb(dbPath), dbPath); plan = planStorePort(coord.db); app = await build();
    await put(PLAN);
    const e1 = plan.planOf('prog-a').epics[0]!;
    const r = coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a',
      ticket: { kind: 'new', epicId: e1.id, project: 'project-a', title: 'w' } });
    if (!('id' in r)) throw new Error('open refused');
    coord.setSession(r.id, 'project-a-ws12');
    step(r.id, 'dispatched', 'working', 'awaiting-review');
    const HEAD = 'a'.repeat(40);
    expect(coord.advanceLanding({ runId: r.id, to: 'merging', causedBy: 'coordinator', landing: { kind: 'pin', head: HEAD, pr: 12, mode: 'off', handoffCommit: 'c'.repeat(40) } }).ok).toBe(true);
    const merged: LandingOutcome = { word: 'merged', head: HEAD, base: 'd'.repeat(40), mergedAt: '2026-11-11T10:00:00Z', mergeCommit: 'e'.repeat(40), train: null };
    expect(coord.advanceLanding({ kind: 'land', project: 'project-a', pr: 12, by: 'reader', at: 5000, outcome: merged, expect: null }).ok).toBe(true);
    step(r.id, 'closing', 'done');
    plan.markTicketDone(ticketId('t2'), { pr: 12 }, 900);
    const w = mapOf(await read());
    expect([w.items.map((i) => [i.key, i.status]), w.counts.done, w.epics[0]!.total]).toEqual([[['t1', 'not-started'], ['t2', 'done']], 1, 2]);
  });

  // Review 2815: the route's gathering again, one case per finding, each red under the route mutant the finding names.
  const openRunOf = (program: string, extra: Record<string, unknown>): number => {
    const r = coord.openRun({ program, title: 'w', project: 'project-a', wave: 1, waveOf: 1, claimedBy: `coord-${program.slice(-1)}`, homeProject: 'project-a', ...extra } as never);
    if (!('id' in r)) throw new Error(`open refused: ${JSON.stringify(r)}`);
    return r.id;
  };

  it('an operator-act checkpoint whose item was answered no longer makes its ticket wait on you (review 2815 F1)', async () => {
    await put(PLAN);
    const itemId = raise(null);
    coord.db.prepare("UPDATE plan_checkpoints SET kind = 'operator-act', itemId = ? WHERE key = 'e1-c1'").run(itemId);
    coord.db.prepare("UPDATE plan_tickets SET checkpointId = (SELECT id FROM plan_checkpoints WHERE key = 'e1-c1') WHERE key = 't2'").run();
    const waiting = mapOf(await read()).items[1]!;
    expect([waiting.key, waiting.status, waiting.itemIds]).toEqual(['t2', 'waiting-on-you', [itemId]]);
    // The plan store clears nothing when the item is answered: the checkpoint still names it.
    const ctx = { programmeHasOpenRun: false };
    expect(coord.moveItem(itemId, 'tick', 'operator', { answer: 'done' }, 1_000, ctx).ok).toBe(true);
    expect(coord.moveItem(itemId, 'confirm', 'coordinator', {}, 1_000, ctx).ok).toBe(true);
    expect(coord.itemById(itemId)!.state).toBe('done');
    expect((coord.db.prepare("SELECT itemId FROM plan_checkpoints WHERE key = 'e1-c1'").get() as { itemId: number }).itemId).toBe(itemId);
    const after = mapOf(await read()).items[1]!;
    expect([after.key, after.status, after.itemIds]).toEqual(['t2', 'not-started', []]);
  });

  it('evidence naming a done work run of another programme does not hold (review 2815 F2)', async () => {
    await put(PLAN);
    const foreign = openRunOf('prog-b', {});
    step(foreign, 'dispatched', 'closing', 'done');
    plan.markTicketDone(ticketId('t1'), { runId: foreign }, 900);
    const t1 = mapOf(await read()).items[0]!;
    expect([t1.key, t1.status, t1.reason]).toEqual(['t1', 'done-unverified', `run ${foreign} is not a work run of this programme`]);
  });

  it('evidence naming a done review run of this programme does not hold (review 2815 F2)', async () => {
    await put(PLAN);
    const e1 = plan.planOf('prog-a').epics[0]!;
    const work = openRunOf('prog-a', { ticket: { kind: 'existing', id: e1.tickets[1]!.id, epicId: e1.id, reproject: null } });
    step(work, 'dispatched', 'closing', 'done');
    const review = openRunOf('prog-a', { kind: 'review', reviews: work });
    coord.db.prepare("UPDATE runs SET state = 'done' WHERE id = ?").run(review);
    plan.markTicketDone(ticketId('t1'), { runId: review }, 900);
    const t1 = mapOf(await read()).items[0]!;
    expect([t1.key, t1.status, t1.reason]).toEqual(['t1', 'done-unverified', `run ${review} is not a work run of this programme`]);
  });

  it('an item\'s doneAt is the time its done mark stored, and a phase finishes at its last done ticket (review 2815 F3)', async () => {
    await put({ ...PLAN, phases: [{ key: 'p1', title: 'Phase p1', summary: 'the p1 phase', refs: [{ kind: 'ticket', key: 't2' }] }] });
    const e1 = plan.planOf('prog-a').epics[0]!;
    const run = openRunOf('prog-a', { ticket: { kind: 'new', epicId: e1.id, project: 'project-a', title: 'w' } });
    step(run, 'dispatched', 'closing', 'done');
    plan.markTicketDone(ticketId('t2'), { runId: run }, 900);
    const w = mapOf(await read());
    const t2 = w.items.find((i) => i.key === 't2')!;
    expect([t2.status, t2.doneAt, w.phases.map((p) => [p.key, p.finish])]).toEqual(['done', 900, [['p1', { at: 900 }]]]);
  });

  it('a pull request is tied to its runs through its own ticket\'s project, not the programme\'s home (review 2815 M2)', async () => {
    await app.close(); coord.db.close();
    const dbPath = path.join(dir, 'coord.db');
    coord = landingStoreOver(openCoordDb(dbPath), dbPath); plan = planStorePort(coord.db); app = await build();
    // t2 is a project-b ticket: its pull request, and the run that carried it, are on project-b's landing line alone.
    await put({ ...PLAN, epics: [epic('e1', [1], { tickets: [{ key: 't1', kind: 'work', title: 't' }, { key: 't2', kind: 'work', title: 'u', project: 'project-b' }] }), epic('e2', [2])] });
    const e1 = plan.planOf('prog-a').epics[0]!;
    const r = openRunOf('prog-a', { project: 'project-b', ticket: { kind: 'new', epicId: e1.id, project: 'project-b', title: 'w' } });
    coord.setSession(r, 'project-b-ws12');
    step(r, 'dispatched', 'working', 'awaiting-review');
    const HEAD = 'a'.repeat(40);
    expect(coord.advanceLanding({ runId: r, to: 'merging', causedBy: 'coordinator', landing: { kind: 'pin', head: HEAD, pr: 12, mode: 'off', handoffCommit: 'c'.repeat(40) } }).ok).toBe(true);
    const merged: LandingOutcome = { word: 'merged', head: HEAD, base: 'd'.repeat(40), mergedAt: '2026-11-11T10:00:00Z', mergeCommit: 'e'.repeat(40), train: null };
    expect(coord.advanceLanding({ kind: 'land', project: 'project-b', pr: 12, by: 'reader', at: 5000, outcome: merged, expect: null }).ok).toBe(true);
    step(r, 'closing', 'done');
    plan.markTicketDone(ticketId('t2'), { pr: 12 }, 900);
    const w = mapOf(await read());
    // the carrier's auto ticket folds into t2, so the map lists the two declared tickets and no third
    expect([w.items.map((i) => [i.key, i.status]), w.epics[0]!.total]).toEqual([[['t1', 'not-started'], ['t2', 'done']], 2]);
  });

  it('stored evidence that reads as neither kind is done-unverified with its reason, and the map is served (review 2815 M5)', async () => {
    await put(PLAN);
    plan.markTicketDone(ticketId('t2'), { pr: 12 }, 900);
    coord.db.prepare("UPDATE plan_tickets SET doneEvidence = '{\"x\":1}' WHERE key = 't2'").run();
    const res = await read();
    expect(res.statusCode).toBe(200);
    const t2 = mapOf(res).items[1]!;
    expect([t2.key, t2.status, t2.reason]).toEqual(['t2', 'done-unverified', 'the stored evidence cannot be read']);
  });

  // Review 2815 M3: `CoordStore.programmeWorkRuns` joins a run to the key of the ticket it holds for every run of a programme in one statement,
  // and `ticketOfRun` (the plan store's one-row read) joins the same fact for one run. The batch is kept as the batch twin of the one-row read
  // (wm2.md 2.2); this case is what keeps the two from drifting: for every run of a seeded programme they name the same key.
  it('the work runs\' ticket keys agree with ticketOfRun, run by run (review 2815 M3)', async () => {
    await put(PLAN);
    const e1 = plan.planOf('prog-a').epics[0]!;
    const e2 = plan.planOf('prog-a').epics[1]!;
    const onExisting = coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 1, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a',
      ticket: { kind: 'existing', id: e1.tickets[0]!.id, epicId: e1.id, reproject: null } });
    const onNew = coord.openRun({ program: 'prog-a', title: 'w', project: 'project-a', wave: 2, waveOf: 2, claimedBy: 'coord-a', homeProject: 'project-a',
      ticket: { kind: 'new', epicId: e2.id, project: 'project-a', title: 'w' } });
    if (!('id' in onExisting) || !('id' in onNew)) throw new Error('open refused');
    const read = coord.programmeWorkRuns('prog-a');
    if (!read.ok) throw new Error('read failed');
    expect(read.runs.map((r) => r.id)).toEqual([onExisting.id, onNew.id]);
    const keys = read.runs.map((r) => r.ticketKey);
    expect(keys[0]).toBe('t1');
    expect(keys[1]).not.toBeNull();
    expect(keys).toEqual(read.runs.map((r) => plan.ticketOfRun(r.id)?.key ?? null));
  });

  // Review 2815 M4 (red-first: the route drops the store's detail for these two reads without a `ccrc-server:` warning).
  const warned = (spy: { mock: { calls: unknown[][] } }): string[] =>
    spy.mock.calls.map((c) => String(c[0])).filter((m) => m.startsWith('ccrc-server:'));

  it('a work-runs read that fails warns once with the store\'s detail, and the answer stays run-unreadable (review 2815 M4)', async () => {
    await put(PLAN);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = vi.spyOn(coord, 'programmeWorkRuns').mockReturnValue({ ok: false, kind: 'run-unreadable', detail: 'detail-work-runs' });
    try {
      const res = await read();
      expect([res.statusCode, view(res).epics.length, workOf(res)]).toEqual([200, 2, { unreadable: 'run-unreadable' }]);
      const lines = warned(warn);
      expect(lines.length).toBe(1);
      expect(lines[0]).toContain('detail-work-runs');
    } finally { failed.mockRestore(); warn.mockRestore(); }
  });

  it('an evidence run that cannot be read warns once with the store\'s detail, and the answer stays run-unreadable (review 2815 M4)', async () => {
    await put(PLAN);
    const runId = holdT1();
    step(runId, 'dispatched', 'closing', 'done');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const failed = vi.spyOn(coord, 'run').mockReturnValue({ ok: false, kind: 'run-unreadable', detail: 'detail-evidence-run' } as never);
    try {
      const res = await read();
      expect([res.statusCode, view(res).epics.length, workOf(res)]).toEqual([200, 2, { unreadable: 'run-unreadable' }]);
      const lines = warned(warn);
      expect(lines.length).toBe(1);
      expect(lines[0]).toContain('detail-evidence-run');
    } finally { failed.mockRestore(); warn.mockRestore(); }
  });
});
