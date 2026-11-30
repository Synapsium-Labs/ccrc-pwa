// D-9206, D-9208: the fleet-ticket lane (`coord/fleetTicketLane.ts#fleetTicketPass`) over a real coord.db and a real plan
// store, with stub ports: the landing line, the linking, the sessions, `ccd` and the team's migration state. No FleetWatcher.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import { NO_PLAN_CHANGES, applyPlanChanges, planStorePort, type PlanStorePort } from '../src/coord/planStore.js';
import { FLEET_READS_PER_PASS, fleetTicketPass, type FleetTicketLaneDeps } from '../src/coord/fleetTicketLane.js';
import type { CcdResult } from '../src/coord/ports.js';
import type { PrState } from '../../shared/api.js';
import type { HierarchyState } from '../../shared/plan.js';
import { PR_STATE_PR_CAP } from '../src/ccdargv.js';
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
beforeEach(() => {
  dir = mkTmp('ccrc-fleet-ticket-lane-');
  db = openCoordDb(path.join(dir, 'coord.db'));
  plan = planStorePort(db);
  db.prepare("INSERT INTO project_linking (project, teamKey) VALUES ('project-a', 'AAA')").run();
  plan.seedAutoTicketSetting(1000);
});
afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

function rig(over: Partial<FleetTicketLaneDeps> = {}) {
  const r = {
    clock: 10_000, entries: [] as Entry[], unreadable: false, sessions: [] as ReturnType<FleetTicketLaneDeps['sessions']>,
    coordinators: {} as Record<string, string>, state: 'migrated' as HierarchyState, calls: [] as string[], warns: [] as string[],
    answer: (pr: number): CcdResult => ran(prLine(pr, 'open')),
  };
  const deps: FleetTicketLaneDeps = {
    plan,
    coord: {
      readLanding: () => (r.unreadable ? { ok: false, error: 'landing-db-unavailable' } : { ok: true, facts: { entries: r.entries } }),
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
    projectState: async () => r.state,
    privateTrackerKeys: [], now: () => r.clock, warn: (l) => { r.warns.push(l); },
    ...over,
  };
  const memory = {};
  return { r, deps, pass: () => fleetTicketPass(deps, memory) };
}
const entry = (pr: number, over: Partial<Entry> = {}): Entry => ({ id: pr, project: 'project-a', pr, runId: null, state: 'pinned', setBy: 'lane-a', pinnedAt: 2000, ...over });
const tickets = () => db.prepare('SELECT t.state, t.source, t.title, t.program, t.epicId, f.pr, f.lastPhase, f.settledAt FROM plan_tickets t JOIN fleet_pr_tickets f ON f.ticketId = t.id ORDER BY f.pr').all() as
  unknown as { state: string; source: string; title: string; program: string | null; epicId: number; pr: number; lastPhase: string; settledAt: number | null }[];
const session = (id: string, pr: number, phase: PrState['phase'], project = 'project-a') =>
  ({ id, project, branch: `ws/${id}`, pr: { phase, number: pr, title: `Session ${pr}` } as PrState });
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

  it('files nothing for a session that holds an open run', async () => {
    declare();
    db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, sessionId) VALUES ('prog-a', 1, 2, 'project-a', 'working', 'coord-a', 5, 'work', 's1')").run();
    const { r, pass } = rig();
    r.sessions = [session('s1', 9, 'open')];
    await pass();
    expect(tickets()).toHaveLength(0);
  });

  it('files for a session without a run, reading draft as open', async () => {
    const { r, pass } = rig();
    r.sessions = [session('s2', 9, 'draft')];
    await pass();
    expect(tickets()).toMatchObject([{ pr: 9, title: 'Session 9' }]);
  });

  it('files nothing in a team that is not migrated (A6)', async () => {
    const { r, pass } = rig();
    r.state = 'not-migrated';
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
    const { r, pass } = rig();
    r.state = 'not-migrated'; // nothing is filed, so the entry stays new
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

  it('reads at most five rows a pass for seven new entries; the rest file with the fallback title', async () => {
    const { r, pass } = rig();
    r.entries = [1, 2, 3, 4, 5, 6, 7].map((n) => entry(100 + n));
    await pass();
    expect(r.calls).toHaveLength(FLEET_READS_PER_PASS);
    expect(tickets()).toHaveLength(7);
    expect(tickets().filter((t) => t.title.startsWith('Pull request #'))).toHaveLength(2);
  });
});
