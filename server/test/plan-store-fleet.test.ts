// D-9206, D-9208: the plan store's writes and reads for a pull request's automatic ticket (`fileFleetTicket`,
// `observeFleetPr`, `settleFleetTicket` and the four reads), over a real coord.db.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import {
  NO_PLAN_CHANGES, applyPlanChanges, dueSyncs, fileFleetTicket, fleetPrOfTicket, fleetPrRows, newestRunEpicOf, observeFleetPr, planStorePort,
  sessionsWithOpenRun, settleFleetTicket, ticketById, upkeepEpicOf,
} from '../src/coord/planStore.js';
import type { FleetTicketStep } from '../src/coord/fleetTicketPolicy.js';
import { fleetTicketKey } from '../../shared/plan.js';
import { mkTmp } from './tmpHelpers.js';

let dir: string;
let db: DatabaseSync;
beforeEach(() => {
  dir = mkTmp('ccrc-plan-store-fleet-');
  db = openCoordDb(path.join(dir, 'coord.db'));
});
afterEach(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

type FileStep = Extract<FleetTicketStep, { kind: 'file' }>;
const epicRow = (id: number) => db.prepare('SELECT * FROM plan_epics WHERE id = ?').get(id) as { state: string; openedAt: number | null; doneAt: number | null };
/** A programme with one epic `e1` (no tickets), declared as `plan put` would. */
function declare(program = 'prog-a', keys = ['e1']): number[] {
  applyPlanChanges(db, program, {
    ...NO_PLAN_CHANGES(),
    epics: { insert: keys.map((key, i) => ({ key, project: 'project-a', waves: [1], ordinal: i, title: key, summary: 's' })), update: [], drop: [] },
  }, 'coord-a', 10, { home: 'project-a', title: 'Prog A' });
  return keys.map((k) => (db.prepare('SELECT id FROM plan_epics WHERE program = ? AND key = ?').get(program, k) as { id: number }).id);
}
const epicStep = (epicId: number, pr = 7, over: Partial<FileStep> = {}): FileStep => ({
  kind: 'file', project: 'project-a', pr, author: 'coord-a', sessionId: 's1', home: { kind: 'epic', program: 'prog-a', epicId },
  title: `Pull request #${pr}`, body: `Pull request #${pr}`, ...over,
});
const upkeepStep = (pr: number): FileStep => ({ ...epicStep(0, pr), home: { kind: 'upkeep' } });
const count = (sql: string): number => (db.prepare(sql).get() as { n: number }).n;
const insertRun = (program: string, state: string, sessionId: string | null, ticketId: number | null, kind = 'work'): number =>
  Number(db.prepare('INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, sessionId, ticketId) VALUES (?, 1, 2, ?, ?, ?, 5, ?, ?, ?)')
    .run(program, 'project-a', state, 'coord-a', kind, sessionId, ticketId).lastInsertRowid);

describe('fileFleetTicket', () => {
  it('files a started fleet ticket and its row, activates a planned epic and marks the due key', () => {
    const [e1] = declare();
    expect(epicRow(e1!).state).toBe('planned');
    const r = fileFleetTicket(db, epicStep(e1!), 100);
    if (!r.ok) throw new Error('refused');
    const t = ticketById(db, r.ticketId)!;
    expect(t).toMatchObject({ program: 'prog-a', project: 'project-a', epicId: e1, checkpointId: null, key: fleetTicketKey(r.rowId), kind: 'work', source: 'fleet', state: 'started', runId: null });
    expect(db.prepare('SELECT * FROM fleet_pr_tickets WHERE id = ?').get(r.rowId)).toMatchObject({
      project: 'project-a', pr: 7, ticketId: r.ticketId, author: 'coord-a', sessionId: 's1', lastPhase: 'open', observedAt: 100, rereadAt: null, settledAt: null,
    });
    expect(epicRow(e1!)).toMatchObject({ state: 'active', openedAt: 100 });
    expect(dueSyncs(db, 1e12)).toContain('prog-a');
  });

  it('answers exists the second time for one key and leaves one ticket', () => {
    const [e1] = declare();
    expect(fileFleetTicket(db, epicStep(e1!), 100).ok).toBe(true);
    expect(fileFleetTicket(db, epicStep(e1!), 101)).toEqual({ ok: false, refused: 'exists' });
    expect(count("SELECT COUNT(*) n FROM plan_tickets WHERE source = 'fleet'")).toBe(1);
    expect(count('SELECT COUNT(*) n FROM fleet_pr_tickets')).toBe(1);
  });

  it('an upkeep home makes the Upkeep epic once and reuses it', () => {
    const a = fileFleetTicket(db, upkeepStep(1), 100);
    const b = fileFleetTicket(db, upkeepStep(2), 101);
    if (!a.ok || !b.ok) throw new Error('refused');
    const upkeep = upkeepEpicOf(db, 'project-a')!;
    expect(count('SELECT COUNT(*) n FROM plan_epics WHERE program IS NULL')).toBe(1);
    expect(ticketById(db, a.ticketId)).toMatchObject({ program: null, epicId: upkeep.id, source: 'fleet' });
    expect(ticketById(db, b.ticketId)!.epicId).toBe(upkeep.id);
  });

  it('answers epic-not-live for an epic that went done, and writes nothing', () => {
    const [e1] = declare();
    db.prepare("UPDATE plan_epics SET state = 'done', doneAt = 5 WHERE id = ?").run(e1);
    expect(fileFleetTicket(db, epicStep(e1!), 100)).toEqual({ ok: false, refused: 'epic-not-live' });
    expect(count('SELECT COUNT(*) n FROM fleet_pr_tickets')).toBe(0);
    expect(count('SELECT COUNT(*) n FROM plan_tickets')).toBe(0);
  });

  it('answers epic-not-live for an epic of another programme', () => {
    const [e1] = declare();
    expect(fileFleetTicket(db, epicStep(e1!, 7, { home: { kind: 'epic', program: 'prog-b', epicId: e1! } }), 100)).toEqual({ ok: false, refused: 'epic-not-live' });
    expect(count('SELECT COUNT(*) n FROM fleet_pr_tickets')).toBe(0);
  });

  it('answers plan-closed for an ended programme, and writes nothing', () => {
    const [e1] = declare();
    db.prepare("UPDATE programs SET state = 'done' WHERE slug = 'prog-a'").run();
    const r = fileFleetTicket(db, epicStep(e1!), 100);
    expect(r).toEqual({ ok: false, refused: 'plan-closed' });
    expect(count('SELECT COUNT(*) n FROM fleet_pr_tickets')).toBe(0);
  });
});

describe('settleFleetTicket and observeFleetPr', () => {
  const file = (pr = 7) => {
    const [e1] = declare();
    const r = fileFleetTicket(db, epicStep(e1!, pr), 100);
    if (!r.ok) throw new Error('refused');
    return { ...r, epicId: e1! };
  };

  it('done closes the ticket with {pr} evidence, stamps the row and settles the epic', () => {
    const { rowId, ticketId, epicId } = file();
    expect(settleFleetTicket(db, rowId, 'done', 200)).toEqual({ changed: true });
    const t = db.prepare('SELECT state, doneAt, doneEvidence FROM plan_tickets WHERE id = ?').get(ticketId) as { state: string; doneAt: number; doneEvidence: string };
    expect(t).toEqual({ state: 'done', doneAt: 200, doneEvidence: JSON.stringify({ pr: 7 }) });
    expect(db.prepare('SELECT settledAt FROM fleet_pr_tickets WHERE id = ?').get(rowId)).toEqual({ settledAt: 200 });
    expect(epicRow(epicId)).toMatchObject({ state: 'done', doneAt: 200 });
  });

  it('dropped writes droppedWhy', () => {
    const { rowId, ticketId } = file();
    expect(settleFleetTicket(db, rowId, 'dropped', 200)).toEqual({ changed: true });
    expect(db.prepare('SELECT state, droppedWhy FROM plan_tickets WHERE id = ?').get(ticketId)).toEqual({ state: 'dropped', droppedWhy: 'closed unmerged' });
  });

  it('changes nothing on a dropped ticket', () => {
    const { rowId, ticketId } = file();
    settleFleetTicket(db, rowId, 'dropped', 200);
    expect(settleFleetTicket(db, rowId, 'done', 300)).toEqual({ changed: false });
    expect(db.prepare('SELECT state, doneAt, droppedWhy FROM plan_tickets WHERE id = ?').get(ticketId)).toEqual({ state: 'dropped', doneAt: null, droppedWhy: 'closed unmerged' });
    expect(db.prepare('SELECT settledAt FROM fleet_pr_tickets WHERE id = ?').get(rowId)).toEqual({ settledAt: 200 });
  });

  it('observeFleetPr writes the phase and the time, and a null rereadAt keeps the stored one', () => {
    const { rowId } = file();
    expect(observeFleetPr(db, rowId, 'open', 150, 160)).toEqual({ changed: true });
    expect(observeFleetPr(db, rowId, 'merged', null, 170)).toEqual({ changed: true });
    expect(db.prepare('SELECT lastPhase, observedAt, rereadAt FROM fleet_pr_tickets WHERE id = ?').get(rowId)).toEqual({ lastPhase: 'merged', observedAt: 170, rereadAt: 150 });
    expect(observeFleetPr(db, 9999, 'open', null, 1)).toEqual({ changed: false });
  });
});

describe('the reads', () => {
  it('fleetPrRows answers unsettled rows with their ticket state', () => {
    const [e1] = declare();
    const a = fileFleetTicket(db, epicStep(e1!, 1), 100);
    const b = fileFleetTicket(db, epicStep(e1!, 2), 100);
    if (!a.ok || !b.ok) throw new Error('refused');
    settleFleetTicket(db, b.rowId, 'done', 200);
    expect(fleetPrRows(db)).toEqual([{ id: a.rowId, project: 'project-a', pr: 1, ticketState: 'started', lastPhase: 'open', rereadAt: null, settledAt: null }]);
  });

  it('fleetPrOfTicket maps a ticket to its pull request', () => {
    const [e1] = declare();
    const a = fileFleetTicket(db, epicStep(e1!, 4), 100);
    if (!a.ok) throw new Error('refused');
    expect(fleetPrOfTicket(db, [a.ticketId, 99999])).toEqual({ [a.ticketId]: { project: 'project-a', pr: 4 } });
    expect(fleetPrOfTicket(db, [])).toEqual({});
  });

  it('newestRunEpicOf picks the epic of the higher work run that holds a ticket', () => {
    const [e1, e2] = declare('prog-a', ['e1', 'e2']);
    const t1 = fileFleetTicket(db, epicStep(e1!, 1), 100);
    const t2 = fileFleetTicket(db, epicStep(e2!, 2), 100);
    if (!t1.ok || !t2.ok) throw new Error('refused');
    expect(newestRunEpicOf(db, 'prog-a')).toBeNull();
    insertRun('prog-a', 'done', null, t1.ticketId);
    insertRun('prog-a', 'working', null, t2.ticketId);
    insertRun('prog-a', 'working', null, null);
    insertRun('prog-a', 'working', null, t1.ticketId, 'review');
    expect(newestRunEpicOf(db, 'prog-a')).toBe(e2);
    expect(newestRunEpicOf(db, 'prog-z')).toBeNull();
  });

  it('sessionsWithOpenRun excludes done and failed runs and null sessions', () => {
    declare();
    insertRun('prog-a', 'working', 's-open', null);
    insertRun('prog-a', 'planned', 's-planned', null);
    insertRun('prog-a', 'done', 's-done', null);
    insertRun('prog-a', 'failed', 's-failed', null);
    insertRun('prog-a', 'working', null, null);
    expect([...sessionsWithOpenRun(db)].sort()).toEqual(['s-open', 's-planned']);
  });

  it('is on the port, bound to one handle', () => {
    const port = planStorePort(db);
    const [e1] = declare();
    expect(port.fileFleetTicket(epicStep(e1!), 1).ok).toBe(true);
    expect(port.fleetPrRows()).toHaveLength(1);
  });
});
