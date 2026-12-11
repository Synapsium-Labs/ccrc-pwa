// D-9206, D-9208: the fleet-ticket lane (`coord/fleetTicketLane.ts#fleetTicketPass`) over a real coord.db and a real plan
// store, with stub ports: the landing line, the linking, the sessions, `ccd` and the team's migration state. No FleetWatcher.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { NO_PLAN_CHANGES, applyPlanChanges, planStorePort, type PlanStorePort } from '../src/coord/planStore.js';
import { FLEET_READS_PER_PASS, fleetTicketPass, type FleetTicketLaneDeps } from '../src/coord/fleetTicketLane.js';
import { FLEET_READ_FRESH_MS } from '../src/coord/fleetTicketPolicy.js';
import type { CcdResult } from '../src/coord/ports.js';
import type { PrState } from '../../shared/api.js';
import { PR_STATE_PR_CAP } from '../src/ccdargv.js';
import type { TeamRoutes } from '../src/linear/route.js';
import { mkTmp } from './tmpHelpers.js';

const ZERO = { stderr: '', killed: false as const, signal: null };
const ran = (stdout: string): CcdResult => ({ ran: true, ok: true, stdout, ...ZERO });
const HEAD = 'a'.repeat(40);
const prLine = (pr: number, state: 'open' | 'merged' | 'closed', title = `Title ${pr}`, branch = `feature/${pr}`): string =>
  `${JSON.stringify({
    number: pr, state, title, headRefName: branch, headRefOid: HEAD, baseRefName: 'main', isCrossRepository: false,
    mergedAt: state === 'merged' ? '2026-11-30T10:00:00Z' : null, mergeCommit: state === 'merged' ? 'b'.repeat(40) : null,
  })}\n`;

interface Entry { id: number; project: string; pr: number; runId: number | null; state: string; setBy: string; pinnedAt: number }
let dir: string;
let db: DatabaseSync;
let plan: PlanStorePort;
/** A team's migration in a workspace, applied: the team is migrated there (spec A6), by the store's own writers. */
function migrate(teamKey: string, workspaceId: string): number {
  const id = plan.insertMigration({ workspaceId, teamKey, project: 'project-a', now: 1 });
  plan.setMigration(id, ['proposing'], { state: 'applied', appliedAt: 1 }, 1);
  return id;
}
/** The applied migration put back: the team is not migrated any more. */
const putBack = (id: number): void => { plan.setMigration(id, ['applied'], { state: 'put-back', putBackAt: 2 }, 2); };
/** `project-a`'s team `AAA`, migrated in `ws-a` (each test's starting point). */
let seeded: number;
beforeEach(() => {
  dir = mkTmp('ccrc-pr-ticket-lane-');
  db = openCoordDb(path.join(dir, 'coord.db'));
  plan = planStorePort(db);
  db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
  plan.seedAutoTicketSetting(1000);
  seeded = migrate('AAA', 'ws-a');
});
afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

/** The Linear store's routes as the lane reads them: each team key in the named workspace. */
const routesOf = (teams: Record<string, string>): TeamRoutes => ({
  slots: [...new Set(Object.values(teams))].map((ws) => ({
    ref: { source: 'file' as const, id: ws }, workspaceId: ws, urlKey: ws, teamKeys: Object.keys(teams).filter((k) => teams[k] === ws),
  })),
  unreadableWorkspaces: new Set<string>(), unreadableLegacy: false,
});

function rig(over: Partial<FleetTicketLaneDeps> = {}) {
  const r = {
    clock: 10_000, entries: [] as Entry[], unreadable: false, sessions: [] as ReturnType<FleetTicketLaneDeps['sessions']>,
    coordinators: {} as Record<string, string>, calls: [] as string[], warns: [] as string[],
    answer: (pr: number): CcdResult => ran(prLine(pr, 'open')), routes: routesOf({ AAA: 'ws-a' }) as TeamRoutes | null,
    /** Called inside each routes read (the n-th of the rig, counting from 1; a pass reads twice), before it resolves. */
    routesReads: 0, onRoutesRead: null as null | ((n: number) => void),
  };
  const deps: FleetTicketLaneDeps = {
    plan,
    coord: {
      readLanding: (p: string) => (r.unreadable ? { ok: false, error: 'landing-db-unavailable' } : { ok: true, facts: { entries: r.entries.filter((e) => e.project === p) } }),
      linkingOf: () => ({ teamKey: 'AAA', mode: 'public', measured: { state: 'measured', slug: 'owner/repo' } }),
      programmeOf: (id: string) => (r.coordinators[id] === undefined ? null : { slug: r.coordinators[id]!, placeholder: null }),
    } as unknown as FleetTicketLaneDeps['coord'],
    sessions: () => r.sessions,
    runCcd: async (argv) => {
      const pr = Number(argv[argv.indexOf('--pr') + 1]);
      r.calls.push(`pr-state ${pr}`);
      return r.answer(pr);
    },
    fleetState: { ccdVerbs: [PR_STATE_PR_CAP] } as unknown as FleetTicketLaneDeps['fleetState'],
    teamRoutes: async () => { r.routesReads += 1; r.onRoutesRead?.(r.routesReads); return r.routes; },
    privateTrackerKeys: [], now: () => r.clock, warn: (l) => { r.warns.push(l); },
    ...over,
  };
  const memory = {};
  return { r, deps, pass: () => fleetTicketPass(deps, memory) };
}
const entry = (pr: number, over: Partial<Entry> = {}): Entry => ({ id: pr, project: 'project-a', pr, runId: null, state: 'pinned', setBy: 'lane-a', pinnedAt: 2000, ...over });
const tickets = () => db.prepare('SELECT t.state, t.source, t.title, t.program, t.epicId, f.pr, f.lastPhase, f.settledAt FROM plan_tickets t JOIN fleet_pr_tickets f ON f.ticketId = t.id ORDER BY f.pr').all() as
  unknown as { state: string; source: string; title: string; program: string | null; epicId: number; pr: number; lastPhase: string; settledAt: number | null }[];
/** A session's pull request as the `pr` sweep read it; `createdAt` defaults to after the setting's `since` (1000 ms). */
const session = (id: string, pr: number, phase: PrState['phase'], project = 'project-a', createdAt: number | null = 5000) =>
  ({ id, project, branch: `ws/${id}`, pr: { phase, number: pr, title: `Session ${pr}` } as PrState, createdAt });
function declare(): number {
  applyPlanChanges(db, 'prog-a', {
    ...NO_PLAN_CHANGES(),
    epics: { insert: [{ key: 'e1', project: 'project-a', waves: [1], ordinal: 0, title: 'e1', summary: 's' }], update: [], drop: [] },
  }, 'coord-a', 10, { home: 'project-a', title: 'Prog A' });
  return (db.prepare("SELECT id FROM plan_epics WHERE key = 'e1'").get() as { id: number }).id;
}

describe('fleetTicketPass', () => {
  it('files one started Upkeep ticket for a run-less landing entry, and none the second pass', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    await pass();
    expect(tickets()).toMatchObject([{ state: 'started', source: 'fleet', pr: 7, title: 'Title 7' }]);
    await pass();
    expect(tickets()).toHaveLength(1);
  });

  it('settles the ticket done once the entry is landed', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    await pass();
    r.entries = [entry(7, { state: 'landed' })];
    await pass();
    expect(tickets()).toMatchObject([{ state: 'done' }]);
  });

  it('files a coordinator entry into its newest run epic (the live epic here)', async () => {
    const epic = declare();
    const { r, pass } = rig();
    r.coordinators = { 'lane-a': 'prog-a' };
    r.entries = [entry(8)];
    await pass();
    expect(tickets()).toMatchObject([{ program: 'prog-a', epicId: epic, state: 'started' }]);
  });

  it('files nothing for a coordinator\'s pull request in a project of another Linear workspace than its programme\'s epics (D-9206)', async () => {
    const epic = declare();
    db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-b', 'BBB')").run();
    const { r, pass } = rig();
    r.routes = routesOf({ AAA: 'ws-a', BBB: 'ws-b' });
    r.coordinators = { 'lane-a': 'prog-a' };
    r.entries = [entry(8, { project: 'project-b' })];
    await pass();
    await pass();
    expect(tickets()).toHaveLength(0);
    // the same two projects in one workspace: the pull request files into the programme's epic
    r.routes = routesOf({ AAA: 'ws-a', BBB: 'ws-a' });
    await pass();
    expect(tickets()).toMatchObject([{ program: 'prog-a', epicId: epic, pr: 8 }]);
  });

  it('files nothing for a coordinator\'s pull request while the Linear store cannot be read (D-9206)', async () => {
    declare();
    const { r, pass } = rig();
    r.routes = null;
    r.coordinators = { 'lane-a': 'prog-a' };
    r.entries = [entry(8)];
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  // D-9206 (review 4467 F2): the workspaces are re-measured after the pass's last awaited read, and the filing is decided and
  // written on them in one synchronous span. Each fixture's per-pull-request read rewrites a project's linking row before it
  // resolves, so a decision on the facts from before that read would file into a home now in another workspace.
  describe('a linking row that changes across the pass\'s awaited read', () => {
    const linking = (project: string, teamKey: string): void => {
      db.prepare('INSERT INTO project_linking (project, teamKey) VALUES (?, ?) ON CONFLICT(project) DO UPDATE SET teamKey = excluded.teamKey').run(project, teamKey);
    };
    const cases: [string, string, string, string][] = [
      // [name, the project whose row changes, its team key during the read, its team key after]
      ['the pull request\'s project moves to another workspace', 'project-b', 'BBB', 'CCC'],
      ['the epic\'s project moves to another workspace', 'project-a', 'BBB', 'AAA'],
    ];
    it.each(cases)('%s: no ticket in the stale home; a later pass with a matching home files once', async (_n, moved, during, after) => {
      const epic = declare(); // e1 in project-a
      linking('project-b', 'CCC');
      const { r, pass } = rig();
      r.routes = routesOf({ AAA: 'ws-a', CCC: 'ws-a', BBB: 'ws-b' });
      r.coordinators = { 'lane-a': 'prog-a' };
      r.entries = [entry(8, { project: 'project-b' })];
      r.answer = (pr) => { linking(moved, during); return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 8']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open')); // later reads change nothing
      linking(moved, after);
      await pass(); // the read stays cached (fresh): no read this pass
      expect(r.calls).toEqual(['pr-state 8']);
      expect(tickets()).toMatchObject([{ program: 'prog-a', epicId: epic, pr: 8 }]);
      await pass(); // the filed row's own re-read runs now; nothing files a second time
      expect(r.calls).toEqual(['pr-state 8', 'pr-state 8']);
      expect(tickets()).toHaveLength(1);
      expect(db.prepare('SELECT teamKey FROM project_linking WHERE project = ?').get(moved)).toEqual({ teamKey: after });
    });
  });

  // D-9206 (review 4478 F1): the facts an Upkeep filing rests on (the automatic-ticket setting, the project's override, and the
  // link its team's migration state was measured on) are read again in the filing span. Each fixture's per-pull-request read
  // changes one of them before it resolves, so a decision on the facts from before that read would file a started Upkeep ticket.
  describe('an Upkeep filing fact that changes across the pass\'s awaited read', () => {
    const set = (sql: string): void => { db.prepare(sql).run(); };
    const cases: [string, () => void, () => void][] = [
      // [name, the change made during the read, the change that makes the project eligible again]
      ['automatic tickets switched Off (the global row)', () => { plan.setAutoTicketDefault('off', 'op', 3000); }, () => { plan.setAutoTicketDefault('on', 'op', 4000); }],
      ['automatic tickets switched Off (the project\'s override)', () => set("UPDATE project_linking SET autoTickets = 'off' WHERE project = 'project-a'"), () => set("UPDATE project_linking SET autoTickets = NULL WHERE project = 'project-a'")],
      ['the project unlinked (its team key cleared)', () => set("UPDATE project_linking SET teamKey = NULL WHERE project = 'project-a'"), () => set("UPDATE project_linking SET teamKey = 'AAA' WHERE project = 'project-a'")],
      ['the project relinked to an unmigrated team in the same workspace', () => set("UPDATE project_linking SET teamKey = 'DDD' WHERE project = 'project-a'"), () => set("UPDATE project_linking SET teamKey = 'AAA' WHERE project = 'project-a'")],
    ];
    it.each(cases)('%s: no ticket that pass nor while the change stands; one once it is eligible again', async (_n, change, restore) => {
      const { r, pass } = rig();
      r.routes = routesOf({ AAA: 'ws-a', DDD: 'ws-a' });
      // `DDD` has no migration: not migrated
      r.entries = [entry(7)];
      r.answer = (pr) => { change(); return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open')); // later reads change nothing
      await pass();
      await pass();
      expect(tickets()).toHaveLength(0);
      restore();
      await pass();
      await pass();
      expect(tickets()).toMatchObject([{ program: null, pr: 7, state: 'started' }]);
    });
  });

  // D-9206 (review 4478 F2): the routes are read again after the pass's last per-pull-request read; a project they resolve
  // differently from the snapshot its earlier measurements used, or routes that cannot be read then, wait a pass. Each
  // fixture's per-pull-request read changes the routes before it resolves.
  describe('a route that changes across the pass\'s awaited read', () => {
    it('the pull request\'s team moves to another workspace: no ticket in the stale epic; once its home matches, one', async () => {
      const epic = declare(); // e1 in project-a (AAA)
      db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-b', 'CCC')").run();
      const { r, pass } = rig();
      r.routes = routesOf({ AAA: 'ws-a', CCC: 'ws-a' });
      r.coordinators = { 'lane-a': 'prog-a' };
      r.entries = [entry(8, { project: 'project-b' })];
      r.answer = (pr) => { r.routes = routesOf({ AAA: 'ws-a', CCC: 'ws-b' }); return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 8']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open')); // later reads change nothing
      await pass(); // measured on the new routes: no epic of the programme is in the pull request's workspace, so it waits
      expect(tickets()).toHaveLength(0);
      r.routes = routesOf({ AAA: 'ws-b', CCC: 'ws-b' }); // the epic's team follows: a measured matching home
      await pass();
      expect(r.calls).toEqual(['pr-state 8']); // the read stays cached (fresh) throughout
      expect(tickets()).toMatchObject([{ program: 'prog-a', epicId: epic, pr: 8 }]);
      await pass();
      expect(tickets()).toHaveLength(1);
    });

    it('the project\'s team moves to a workspace where it is not migrated: no Upkeep ticket that pass, and none after (A6)', async () => {
      const { r, pass } = rig();
      // `AAA` is migrated in `ws-a` only, so routed to `ws-b` it is not migrated
      r.entries = [entry(7)];
      r.answer = (pr) => { r.routes = routesOf({ AAA: 'ws-b' }); return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open'));
      await pass();
      await pass();
      expect(tickets()).toHaveLength(0);
    });

    it('the Linear store unreadable after the read: no Upkeep ticket that pass; one once it reads again', async () => {
      const { r, pass } = rig();
      r.entries = [entry(7)];
      r.answer = (pr) => { r.routes = null; return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open'));
      r.routes = routesOf({ AAA: 'ws-a' });
      await pass();
      expect(tickets()).toMatchObject([{ program: null, pr: 7, state: 'started' }]);
      await pass();
      expect(tickets()).toHaveLength(1);
    });
  });

  // D-9206 (review 4478, the run bindings): the landing line's run bindings and the run-bound session sets are read again in
  // the filing span. Each fixture's per-pull-request read binds a run before it resolves, so a decision on the facts from
  // before that read would file a fleet ticket for work a run owns.
  describe('a run binding made across the pass\'s awaited read', () => {
    it('a run-less landing entry bound to a run during the read: no fleet ticket that pass, nor later', async () => {
      const { r, pass } = rig();
      r.entries = [entry(7)];
      r.answer = (pr) => { r.entries = [entry(7, { runId: 42 })]; return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open')); // later reads change nothing
      await pass();
      await pass();
      expect(r.calls).toEqual(['pr-state 7']); // a run-bound entry is no new entry: no read spent on it
      expect(tickets()).toHaveLength(0);
    });

    const binds: [string, () => void][] = [
      ['an open run', () => {
        db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, sessionId) VALUES ('prog-a', 1, 2, 'project-a', 'working', 'coord-a', 5, 'work', 's1')").run();
      }],
      ['a ticketed work run', () => {
        const epicId = (db.prepare("SELECT id FROM plan_epics WHERE key = 'e1'").get() as { id: number }).id;
        const ticketId = Number(db.prepare("INSERT INTO plan_tickets (program, project, epicId, key, kind, title, body, source, state) VALUES ('prog-a', 'project-a', ?, 'k1', 'work', 't', '', 'plan', 'open')").run(epicId).lastInsertRowid);
        db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, sessionId, ticketId) VALUES ('prog-a', 1, 2, 'project-a', 'failed', 'coord-a', 5, 'work', 's1', ?)").run(ticketId);
      }],
    ];
    it.each(binds)('a session that becomes the worker of %s during the read: no fleet ticket for its pull request', async (_n, bindRun) => {
      declare();
      const { r, pass } = rig();
      r.sessions = [session('s1', 9, 'open')];
      r.entries = [entry(7)]; // its read is the pass's awaited per-pull-request read
      r.answer = (pr) => { bindRun(); return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets().map((t) => t.pr)).toEqual([7]);
      r.answer = (pr) => ran(prLine(pr, 'open'));
      await pass();
      await pass();
      expect(tickets().map((t) => t.pr)).toEqual([7]);
    });
  });

  // D-9206 (review 4489 F1): the filing span reads the landing line of every project that can file under the setting read in
  // the span, whatever the pass's start read. Each fixture starts Off and is switched On inside the pass's last awaited read
  // (the second routes read), so a project the start read skipped is decided On over its line read in the span.
  describe('automatic tickets switched On across the pass\'s awaited read', () => {
    it('a session\'s pull request whose landing entry is bound to a run: no fleet ticket; one once the binding is gone', async () => {
      plan.setAutoTicketDefault('off', 'op', 1500);
      const { r, pass } = rig();
      r.sessions = [session('s2', 9, 'open')];
      r.entries = [entry(9, { runId: 42 })];
      r.onRoutesRead = (n) => { if (n === 2) plan.setAutoTicketDefault('on', 'op', 3000); };
      await pass();
      expect(plan.autoTicketSetting()).toMatchObject({ value: 'on' });
      expect(tickets()).toHaveLength(0);
      await pass(); // On from the start now: the line still binds the pull request to a run
      expect(tickets()).toHaveLength(0);
      r.entries = []; // the run's entry left the line: the session's pull request is run-less work
      await pass();
      await pass();
      expect(tickets()).toMatchObject([{ program: null, pr: 9, state: 'started' }]);
    });

    it('a session\'s pull request in a project whose landing line cannot be read: no fleet ticket; one once it reads', async () => {
      plan.setAutoTicketDefault('off', 'op', 1500);
      const { r, pass } = rig();
      r.sessions = [session('s2', 9, 'open')];
      r.unreadable = true;
      r.onRoutesRead = (n) => { if (n === 2) plan.setAutoTicketDefault('on', 'op', 3000); };
      await pass();
      expect(plan.autoTicketSetting()).toMatchObject({ value: 'on' });
      expect(tickets()).toHaveLength(0);
      await pass(); // On from the start now: the line still cannot be read
      expect(tickets()).toHaveLength(0);
      r.unreadable = false;
      await pass();
      await pass();
      expect(tickets()).toMatchObject([{ program: null, pr: 9, state: 'started' }]);
    });
  });

  // D-9206 (review 4489 F2): the migrated-team verdict an Upkeep filing rests on is measured again in the filing span, by
  // production's decision (`hierarchyStateOfRow`) over the migrations and project rows read there. Each fixture changes the
  // store's migration or owner facts inside the per-pull-request read, under the same link and the same routes.
  describe('the migrated-team verdict changed across the pass\'s awaited read (same link, same routes)', () => {
    const cases: [string, () => void, () => void][] = [
      // [name, the change made during the read, the change that makes the team migrated again]
      ['the team\'s applied migration put back', () => putBack(seeded), () => { migrate('AAA', 'ws-a'); }],
      ['a newer migration of the team started', () => { plan.insertMigration({ workspaceId: 'ws-a', teamKey: 'AAA', project: 'project-a', now: 2 }); }, () => {
        const newer = plan.migrationsOf()[0]!.id; // newest first
        plan.setMigration(newer, ['proposing'], { state: 'applied', appliedAt: 3 }, 3);
      }],
    ];
    it.each(cases)('%s: no Upkeep ticket while the team is not migrated; one once it is', async (_n, change, restore) => {
      const { r, pass } = rig();
      r.entries = [entry(7)];
      r.answer = (pr) => { change(); return ran(prLine(pr, 'open')); };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open')); // later reads change nothing
      await pass();
      await pass();
      expect(tickets()).toHaveLength(0);
      restore();
      await pass();
      await pass();
      expect(tickets()).toMatchObject([{ program: null, pr: 7, state: 'started' }]);
    });

    it('another project takes the team\'s ownership, unmeasured over the routes: no Upkeep ticket; one once it gives it up', async () => {
      // `project-a` pinned to `ws-a`, which is readable; another workspace's key cannot be read, so an unpinned owner's own
      // routing is unmeasured (`teamOwnerProject`)
      db.prepare("UPDATE project_linking SET teamWorkspace = 'ws-a' WHERE project = 'project-a'").run();
      const { r, pass } = rig();
      r.routes = { ...routesOf({ AAA: 'ws-a' }), unreadableWorkspaces: new Set(['ws-x']) };
      r.entries = [entry(7)];
      r.answer = (pr) => {
        db.prepare("INSERT INTO project_linking (project, teamKey, ownsTeam) VALUES ('project-c', 'AAA', 1)").run();
        return ran(prLine(pr, 'open'));
      };
      await pass();
      expect(r.calls).toEqual(['pr-state 7']);
      expect(tickets()).toHaveLength(0);
      r.answer = (pr) => ran(prLine(pr, 'open'));
      await pass();
      await pass();
      expect(tickets()).toHaveLength(0);
      db.prepare("UPDATE project_linking SET ownsTeam = 0 WHERE project = 'project-c'").run();
      await pass();
      await pass();
      expect(tickets()).toMatchObject([{ program: null, pr: 7, state: 'started' }]);
    });
  });

  // D-9206 (review 4467 F1): with the store unreadable the team's migration state is unmeasured, so Upkeep waits too; it
  // never files open. The span measures it by production's decision (`hierarchyStateOfRow`) over the null routes.
  it('files no Upkeep ticket while the Linear store cannot be read, and files once it reads again (D-9206)', async () => {
    const { r, pass } = rig();
    r.routes = null;
    r.entries = [entry(7)];
    await pass();
    await pass();
    expect(tickets()).toHaveLength(0);
    r.routes = routesOf({ AAA: 'ws-a' });
    await pass();
    await pass();
    expect(tickets()).toMatchObject([{ program: null, pr: 7, state: 'started' }]);
  });

  it('files nothing for a session that holds an open run', async () => {
    declare();
    db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, sessionId) VALUES ('prog-a', 1, 2, 'project-a', 'working', 'coord-a', 5, 'work', 's1')").run();
    const { r, pass } = rig();
    r.sessions = [session('s1', 9, 'open')];
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  it('files nothing for the session of a ticketed work run that failed before its pull request reached the line (D-9206)', async () => {
    const epicId = declare();
    const ticketId = Number(db.prepare("INSERT INTO plan_tickets (program, project, epicId, key, kind, title, body, source, state) VALUES ('prog-a', 'project-a', ?, 'k1', 'work', 't', '', 'plan', 'open')").run(epicId).lastInsertRowid);
    db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, sessionId, ticketId) VALUES ('prog-a', 1, 2, 'project-a', 'failed', 'coord-a', 5, 'work', 's1', ?)").run(ticketId);
    const { r, pass } = rig();
    r.sessions = [session('s1', 9, 'open')];
    await pass();
    await pass();
    expect(tickets()).toHaveLength(0);
    expect(r.calls).toEqual([]);
  });

  it('files for a session without a run, reading draft as open', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'draft')];
    await pass();
    expect(tickets()).toMatchObject([{ pr: 9, title: 'Session 9' }]);
  });

  it('a session\'s pull request created before the setting began files nothing on any pass (D-9208)', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open', 'project-a', 500)];
    await pass();
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  it('a session\'s pull request created after the setting began files once, and spends no per-pull-request read (D-9208)', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open')];
    await pass();
    await pass();
    expect(tickets()).toMatchObject([{ pr: 9, title: 'Session 9' }]);
    expect(r.calls).toEqual([]);
  });

  it('a session\'s pull request with no creation time, or an unchecked read, waits and files once both are known (D-9208)', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open', 'project-a', null), session('s3', 10, 'unknown')];
    await pass();
    expect(tickets()).toHaveLength(0);
    r.sessions = [session('s2', 9, 'open'), session('s3', 10, 'open')];
    await pass();
    expect(tickets().map((t) => t.pr)).toEqual([9, 10]);
  });

  it('files nothing in a team that is not migrated (A6)', async () => {
    putBack(seeded);
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open')];
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  it('re-reads once when the session is gone, and a merged answer settles on the next pass', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open')];
    await pass();
    r.sessions = [];
    r.answer = (pr) => ran(prLine(pr, 'merged'));
    await pass();
    expect(r.calls).toEqual(['pr-state 9']);
    expect(tickets()).toMatchObject([{ state: 'started', lastPhase: 'merged' }]);
    await pass();
    expect(tickets()).toMatchObject([{ state: 'done' }]);
    expect(r.calls).toHaveLength(1);
  });

  it('a re-read that finds no such pull request reads closed, and the row settles dropped on the next pass (D-9206)', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open')];
    await pass();
    r.sessions = [];
    r.answer = (pr) => ran(`${JSON.stringify({ number: pr, state: 'absent' })}\n`);
    await pass();
    expect(tickets()).toMatchObject([{ state: 'started', lastPhase: 'closed' }]);
    await pass();
    expect(tickets()).toMatchObject([{ state: 'dropped' }]);
  });

  it('leaves the row and warns nothing when the re-read did not run', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'open')];
    await pass();
    r.sessions = [];
    r.answer = () => ({ ran: false, ok: false, reason: 'transport', detail: 'agent down', stdout: '', ...ZERO });
    await pass();
    expect(tickets()).toMatchObject([{ state: 'started', lastPhase: 'open' }]);
    expect(r.warns).toEqual([]);
  });

  it('does nothing and warns once when the setting row is gone', async () => {
    db.prepare('DELETE FROM linear_auto_ticket_settings').run();
    const { r, pass } = rig();
    r.entries = [entry(7)];
    await pass();
    await pass();
    expect(tickets()).toHaveLength(0);
    expect(r.warns).toHaveLength(1);
  });

  it('keeps a read only while its entry is a new run-less entry: cached while it waits, read again once it left and came back', async () => {
    putBack(seeded); // nothing is filed, so the entry stays new
    const { r, pass } = rig();
    r.entries = [entry(7)];
    await pass();
    await pass();
    expect(r.calls).toEqual(['pr-state 7']);
    r.entries = [];
    await pass();
    r.entries = [entry(7)];
    await pass();
    expect(r.calls).toEqual(['pr-state 7', 'pr-state 7']);
  });

  it('a cached read older than the fresh window is read again before filing: one that merged while it waited files nothing (D-9206)', async () => {
    putBack(seeded); // the filing waits, so the read stays cached
    const { r, pass } = rig();
    r.entries = [entry(7)];
    await pass();
    expect(r.calls).toEqual(['pr-state 7']);
    r.answer = (pr) => ran(prLine(pr, 'merged'));
    r.clock += FLEET_READ_FRESH_MS - 1;
    await pass();
    expect(r.calls).toEqual(['pr-state 7']); // still fresh: no read spent
    r.clock += 1;
    migrate('AAA', 'ws-a'); // the wait lifts once the read is stale
    await pass();
    expect(r.calls).toEqual(['pr-state 7', 'pr-state 7']);
    expect(tickets()).toHaveLength(0);
  });

  it('reads at most five rows a pass for seven new entries; the two unread wait, and file with their titles the next pass (D-9206)', async () => {
    const { r, pass } = rig();
    r.entries = [1, 2, 3, 4, 5, 6, 7].map((n) => entry(100 + n));
    await pass();
    expect(r.calls).toHaveLength(FLEET_READS_PER_PASS);
    expect(tickets().map((t) => t.pr)).toEqual([101, 102, 103, 104, 105]);
    await pass();
    expect(r.calls.slice(FLEET_READS_PER_PASS, FLEET_READS_PER_PASS + 2)).toEqual(['pr-state 106', 'pr-state 107']);
    expect(tickets()).toHaveLength(7);
    expect(tickets().filter((t) => t.title.startsWith('Pull request #'))).toHaveLength(0);
  });

  it('files nothing for a landing entry whose read did not run, and files it once a read answers (D-9206)', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    r.answer = () => ({ ran: false, ok: false, reason: 'transport', detail: 'agent down', stdout: '', ...ZERO });
    await pass();
    expect(tickets()).toHaveLength(0);
    r.answer = (pr) => ran(prLine(pr, 'open'));
    await pass();
    expect(tickets()).toMatchObject([{ pr: 7, title: 'Title 7' }]);
  });

  it('files nothing without the read capability (D-9206)', async () => {
    const { r, pass } = rig({ fleetState: { ccdVerbs: [] } as unknown as FleetTicketLaneDeps['fleetState'] });
    r.entries = [entry(7)];
    await pass();
    expect(r.calls).toEqual([]);
    expect(tickets()).toHaveLength(0);
  });

  it('files nothing for a landing entry its read answers merged (D-9206)', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    r.answer = (pr) => ran(prLine(pr, 'merged'));
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  it('files nothing while the author\'s programme cannot be read, then files into the programme once it can (D-9206)', async () => {
    const epic = declare();
    const { r, deps, pass } = rig();
    r.entries = [entry(8)];
    let broken = true;
    const real = deps.coord.programmeOf;
    deps.coord.programmeOf = ((id: string, p: null) => { if (broken) throw new Error('db busy'); return real(id, p); }) as typeof real;
    r.coordinators = { 'lane-a': 'prog-a' };
    await pass();
    expect(tickets()).toHaveLength(0);
    broken = false;
    await pass();
    expect(tickets()).toMatchObject([{ program: 'prog-a', epicId: epic }]);
  });
});

// Linear-hierarchy wave 9 (D-9206's limits, D-9208): `ccd pr-state --pr` now asks GitHub for the pull request's title, head
// branch and creation time and prints them last on its line. These lines are that form's exact shape, key order included; the
// older one is the line an older ccd prints, which must keep today's behaviour (additive wire, absence permits).
describe('a run-less landing entry, read through the line that carries the three facts', () => {
  const LINE_HEAD = (pr: number) => ({
    number: pr, state: 'open', reason: null, headRefOid: HEAD, baseRefName: 'main', isCrossRepository: false, mergedAt: null,
    mergeCommit: null, landedInTrain: false, trainUnproven: false, trainUnread: false, train: null, trainMergeCommit: null,
  });
  const ccdLine = (pr: number, title: string | null, headRefName: string | null, createdAt: string | null = '2026-11-30T09:00:00Z'): string =>
    `${JSON.stringify({ ...LINE_HEAD(pr), title, headRefName, createdAt })}\n`;
  const olderCcdLine = (pr: number): string => `${JSON.stringify(LINE_HEAD(pr))}\n`;
  const privately = (deps: FleetTicketLaneDeps): void => {
    deps.coord.linkingOf = (() => ({ teamKey: 'AAA', mode: 'private', measured: { state: 'measured', slug: 'owner/repo' } })) as unknown as typeof deps.coord.linkingOf;
  };

  it('public: files under the pull request\'s real title', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    r.answer = (pr) => ran(ccdLine(pr, 'Make the widget faster', 'ws/widget-speed'));
    await pass();
    expect(r.calls).toEqual(['pr-state 7']);
    expect(tickets()).toMatchObject([{ state: 'started', source: 'fleet', pr: 7, title: 'Make the widget faster' }]);
  });

  it('public: a title that fails the public-text check files under "Pull request #<n>"', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    r.answer = (pr) => ran(ccdLine(pr, 'AAA-12 make the widget faster', 'ws/widget-speed'));
    await pass();
    expect(tickets()).toMatchObject([{ pr: 7, title: 'Pull request #7' }]);
  });

  it('public: a null or blank title files under "Pull request #<n>"', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7), entry(8)];
    r.answer = (pr) => ran(ccdLine(pr, pr === 7 ? null : '   ', 'ws/widget-speed'));
    await pass();
    expect(tickets()).toMatchObject([{ pr: 7, title: 'Pull request #7' }, { pr: 8, title: 'Pull request #8' }]);
  });

  it('private: a head branch that names no issue files, under the real title', async () => {
    const { r, deps, pass } = rig();
    privately(deps);
    r.entries = [entry(7)];
    r.answer = (pr) => ran(ccdLine(pr, 'Make the widget faster', 'ws/widget-speed'));
    await pass();
    expect(tickets()).toMatchObject([{ state: 'started', source: 'fleet', pr: 7, title: 'Make the widget faster' }]);
  });

  it.each([['ws/aaa-12-widget-speed'], ['AAA-12'], ['aaa-12-widget']])(
    'private: a head branch that names an issue of the team\'s key (%s) files nothing, on any pass', async (branch) => {
      const { r, deps, pass } = rig();
      privately(deps);
      r.entries = [entry(7)];
      r.answer = (pr) => ran(ccdLine(pr, 'Make the widget faster', branch));
      await pass();
      r.clock += FLEET_READ_FRESH_MS + 1;
      await pass();
      expect(r.calls).toEqual(['pr-state 7', 'pr-state 7']);
      expect(tickets()).toHaveLength(0);
    });

  it('private: an empty head branch reads as none, so the entry waits and files nothing', async () => {
    const { r, deps, pass } = rig();
    privately(deps);
    r.entries = [entry(7)];
    r.answer = (pr) => ran(ccdLine(pr, 'Make the widget faster', ''));
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  it('an older ccd that omits the three facts keeps today\'s behaviour in public: files under "Pull request #<n>"', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    r.answer = (pr) => ran(olderCcdLine(pr));
    await pass();
    expect(tickets()).toMatchObject([{ pr: 7, title: 'Pull request #7' }]);
  });

  it('an older ccd that omits the three facts keeps today\'s behaviour in private: the entry is read and files nothing', async () => {
    const { r, deps, pass } = rig();
    privately(deps);
    r.entries = [entry(8)];
    r.answer = (pr) => ran(olderCcdLine(pr));
    await pass();
    expect(r.calls).toEqual(['pr-state 8']);
    expect(tickets()).toHaveLength(0);
  });

  it('a line whose createdAt is malformed still files: a landing sight is first seen at its pin, not at the creation time', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7)];
    r.answer = (pr) => ran(ccdLine(pr, 'Make the widget faster', 'ws/widget-speed', 'yesterday'));
    await pass();
    expect(tickets()).toMatchObject([{ pr: 7, title: 'Make the widget faster' }]);
  });

  // The case above cannot tell the two times apart: its malformed createdAt reads as null, and every other case's createdAt
  // is far after the setting's since. Here the creation time is valid and BEFORE since, the pin after it.
  it('a line whose valid createdAt is before the setting began still files when the entry was pinned after it', async () => {
    const { r, pass } = rig();
    r.entries = [entry(7, { pinnedAt: 2000 })];
    r.answer = (pr) => ran(ccdLine(pr, 'Make the widget faster', 'ws/widget-speed', '1970-01-01T00:00:00.500Z'));
    await pass();
    expect(tickets()).toMatchObject([{ state: 'started', source: 'fleet', pr: 7, title: 'Make the widget faster' }]);
  });
});

describe('the closed review\'s note (D-9208)', () => {
  const TIP = 'abcdef012345'.padEnd(40, '9');
  /** A programme with one ticketed work run and one review run of it closed `done` at `closedAt`, its done mail naming `TIP`. */
  function closedReview(closedAt: number): void {
    const epicId = declare();
    db.prepare("INSERT INTO plan_tickets (program, project, epicId, key, kind, title, body, source, state) VALUES ('prog-a', 'project-a', ?, 'k1', 'work', 't', '', 'plan', 'started')").run(epicId);
    const ticketId = (db.prepare("SELECT id FROM plan_tickets WHERE key = 'k1'").get() as { id: number }).id;
    const work = Number(db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, ticketId) VALUES ('prog-a', 1, 2, 'project-a', 'awaiting-review', 'coord-a', 5, 'work', ?)").run(ticketId).lastInsertRowid);
    const rev = Number(db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, reviews, closedAt) VALUES ('prog-a', 1, 2, 'project-a', 'done', 'coord-a', 5, 'review', ?, ?)").run(work, closedAt).lastInsertRowid);
    db.prepare("INSERT INTO mail (at, fromId, fromUuid, toId, runId, kind, subject, body) VALUES (1, 'r', 'u', 'coordinator', ?, 'artifact', 'review-done', ?)")
      .run(rev, `${JSON.stringify({ reviewedTip: TIP })}\nreport`);
  }
  const notes = () => db.prepare('SELECT body, sentAt FROM plan_ticket_notes').all() as unknown as { body: string; sentAt: number | null }[];

  it('queues one note naming the round and the first 12 characters of the tip, and none the second pass', async () => {
    closedReview(2000);
    const { pass } = rig();
    await pass();
    expect(notes()).toEqual([{ body: `Review round 1 read ${TIP.slice(0, 12)} and closed done.`, sentAt: null }]);
    await pass();
    expect(notes()).toHaveLength(1);
  });

  it('queues nothing for a review closed before the setting\'s since', async () => {
    closedReview(500);
    const { pass } = rig();
    await pass();
    expect(notes()).toEqual([]);
  });

  it('queues no note while the setting is unreadable', async () => {
    closedReview(2000);
    db.prepare('DELETE FROM linear_auto_ticket_settings').run();
    const { pass } = rig();
    await pass();
    expect(notes()).toEqual([]);
  });

  it('queues a note while the switch is Off (Off stops new pull-request tickets only)', async () => {
    closedReview(2000);
    plan.setAutoTicketDefault('off', 'op', 1500);
    const { pass } = rig();
    await pass();
    expect(notes()).toHaveLength(1);
  });

  it('still queues a note when the fleet part throws (its reads fail)', async () => {
    closedReview(2000);
    const bad = { ...plan, fleetPrRows: () => { throw new Error('boom'); } } as PlanStorePort;
    const { r, pass } = rig({ plan: bad });
    await pass();
    expect(r.warns.some((w) => w.startsWith('ccrc-server: fleet tickets: the pull-request part'))).toBe(true);
    expect(notes()).toHaveLength(1);
  });

  it('warns and goes on when one item fails', async () => {
    closedReview(2000);
    const bad = { ...plan, queueReviewNote: () => { throw new Error('boom'); } } as PlanStorePort;
    const { r, pass } = rig({ plan: bad });
    await pass();
    expect(r.warns.some((w) => w.startsWith('ccrc-server: fleet tickets: the note of review'))).toBe(true);
  });
});
