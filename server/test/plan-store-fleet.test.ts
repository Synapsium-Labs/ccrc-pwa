// D-9206, D-9208: the plan store's writes and reads for a pull request's automatic ticket (`fileFleetTicket`,
// `observeFleetPr`, `settleFleetTicket` and the four reads), over a real coord.db.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { rmSync } from 'node:fs';
import path from 'node:path';
import { openCoordDb } from '../src/coord/db.js';
import {
  NO_PLAN_CHANGES, applyPlanChanges, dueSyncs, fileFleetTicket, fleetPrOfTicket, fleetPrRows, markNoteGivenUp, markNoteSent,newestRunEpicOf, observeFleetPr, planStorePort,
  queueReviewNote, reviewsAwaitingNote, sessionsOfTicketedRuns, sessionsWithOpenRun, settleFleetTicket, ticketById, unsentNotesOf, updateTicket, upkeepEpicOf,
} from '../src/coord/planStore.js';
import { REVIEW_DONE_SUBJECT } from '../../shared/api.js';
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
  kind: 'file', project: 'project-a', pr, author: 'coord-a', sessionId: 's1', home: { kind: 'epic', program: 'prog-a', epicId, epicProject: 'project-a' },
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
    expect(fileFleetTicket(db, epicStep(e1!, 7, { home: { kind: 'epic', program: 'prog-b', epicId: e1!, epicProject: 'project-a' } }), 100)).toEqual({ ok: false, refused: 'epic-not-live' });
    expect(count('SELECT COUNT(*) n FROM fleet_pr_tickets')).toBe(0);
  });

  // D-9206 (review 4457 F2): the decider chose the epic by its project's workspace; an epic moved to another project since is
  // not filed into.
  it('answers ticket-workspace-mismatch when the epic\'s project is not the one the decider chose by, and writes nothing', () => {
    const [e1] = declare();
    expect(fileFleetTicket(db, epicStep(e1!, 7, { home: { kind: 'epic', program: 'prog-a', epicId: e1!, epicProject: 'project-b' } }), 100))
      .toEqual({ ok: false, refused: 'ticket-workspace-mismatch' });
    expect(count('SELECT COUNT(*) n FROM fleet_pr_tickets')).toBe(0);
    expect(count('SELECT COUNT(*) n FROM plan_tickets')).toBe(0);
    expect(epicRow(e1!).state).toBe('planned');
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

  it('done closes the ticket with {pr} evidence and stamps the row; a fleet ticket alone never closes its epic (D-9206)', () => {
    const { rowId, ticketId, epicId } = file();
    expect(settleFleetTicket(db, rowId, 'done', 200)).toEqual({ changed: true });
    const t = db.prepare('SELECT state, doneAt, doneEvidence FROM plan_tickets WHERE id = ?').get(ticketId) as { state: string; doneAt: number; doneEvidence: string };
    expect(t).toEqual({ state: 'done', doneAt: 200, doneEvidence: JSON.stringify({ pr: 7 }) });
    expect(db.prepare('SELECT settledAt FROM fleet_pr_tickets WHERE id = ?').get(rowId)).toEqual({ settledAt: 200 });
    expect(epicRow(epicId)).toMatchObject({ state: 'active', doneAt: null });
  });

  it('settles the epic when it also holds a done ticket that is not a fleet ticket (D-9206)', () => {
    const { rowId, epicId } = file();
    db.prepare("INSERT INTO plan_tickets (program, project, epicId, key, kind, title, body, source, state) VALUES ('prog-a', 'project-a', ?, 'k1', 'work', 't', '', 'plan', 'done')").run(epicId);
    settleFleetTicket(db, rowId, 'done', 200);
    expect(epicRow(epicId)).toMatchObject({ state: 'done', doneAt: 200 });
  });

  it('settles the epic when it also holds a met checkpoint (D-9206)', () => {
    const { rowId, epicId } = file();
    db.prepare("INSERT INTO plan_checkpoints (epicId, key, ordinal, title, kind, proves, state) VALUES (?, 'c1', 0, 'c', 'acceptance', '[]', 'met')").run(epicId);
    settleFleetTicket(db, rowId, 'done', 200);
    expect(epicRow(epicId)).toMatchObject({ state: 'done', doneAt: 200 });
  });

  it('a second fleet ticket done beside the first still closes nothing (D-9206)', () => {
    const { rowId, epicId } = file();
    const b = fileFleetTicket(db, epicStep(epicId, 8), 100);
    if (!b.ok) throw new Error('refused');
    settleFleetTicket(db, b.rowId, 'done', 150);
    settleFleetTicket(db, rowId, 'done', 200);
    expect(epicRow(epicId)).toMatchObject({ state: 'active', doneAt: null });
  });

  // D-9206 (review 4457 F1, F3): the rule lives in `settleEpicInTx`'s decider, so every writer of an epic's done shares it.
  const planTicket = (epicId: number, key: string, state: 'open' | 'done'): number =>
    Number(db.prepare("INSERT INTO plan_tickets (program, project, epicId, key, kind, title, body, source, state) VALUES ('prog-a', 'project-a', ?, ?, 'work', 't', '', 'plan', ?)")
      .run(epicId, key, state).lastInsertRowid);
  const retitle = (epicId: number, now: number): void => applyPlanChanges(db, 'prog-a', {
    ...NO_PLAN_CHANGES(), epics: { insert: [], update: [{ id: epicId, title: 'retitled' }], drop: [] },
  }, 'coord-a', now, null);

  it('(a) dropping the last open plan ticket (the ticket-move drop door\'s write) leaves an epic whose only done ticket is a fleet ticket active', () => {
    const { rowId, epicId } = file();
    const t = planTicket(epicId, 't1', 'open');
    settleFleetTicket(db, rowId, 'done', 200);
    expect(epicRow(epicId)).toMatchObject({ state: 'active', doneAt: null });
    updateTicket(db, t, { state: 'dropped', droppedWhy: 'cut' }, 300);
    expect(epicRow(epicId)).toMatchObject({ state: 'active', doneAt: null });
  });

  it('(b) a put that only retitles an empty epic a fleet filing activated leaves it active once the fleet ticket is done', () => {
    const { rowId, epicId } = file();
    settleFleetTicket(db, rowId, 'done', 200);
    retitle(epicId, 300);
    expect(epicRow(epicId)).toMatchObject({ state: 'active', doneAt: null });
  });

  it('(c) the same epic with a done plan ticket as well closes done on that put', () => {
    const { rowId, epicId } = file();
    settleFleetTicket(db, rowId, 'done', 200);
    planTicket(epicId, 't1', 'done');
    retitle(epicId, 300);
    expect(epicRow(epicId)).toMatchObject({ state: 'done', doneAt: 300 });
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

  it('sessionsOfTicketedRuns names the session of every work run that holds or held a ticket, in any state (D-9206)', () => {
    const [e1] = declare();
    const t = fileFleetTicket(db, epicStep(e1!, 1), 100);
    if (!t.ok) throw new Error('refused');
    insertRun('prog-a', 'failed', 's-failed', t.ticketId);
    insertRun('prog-a', 'awaiting-review', 's-review-wait', t.ticketId);
    insertRun('prog-a', 'done', 's-done', t.ticketId);
    insertRun('prog-a', 'working', 's-working', t.ticketId);
    insertRun('prog-a', 'failed', 's-bare', null);
    insertRun('prog-a', 'failed', 's-review', t.ticketId, 'review');
    insertRun('prog-a', 'failed', null, t.ticketId);
    const want = ['s-done', 's-failed', 's-review-wait', 's-working'];
    expect([...sessionsOfTicketedRuns(db)].sort()).toEqual(want);
    expect([...planStorePort(db).sessionsOfTicketedRuns()].sort()).toEqual(want);
  });

  it('is on the port, bound to one handle', () => {
    const port = planStorePort(db);
    const [e1] = declare();
    expect(port.fileFleetTicket(epicStep(e1!), 1).ok).toBe(true);
    expect(port.fleetPrRows()).toHaveLength(1);
  });
});

describe('a closed review\'s note (D-9208)', () => {
  const review = (program: string, reviews: number, state: string, closedAt: number | null): number =>
    Number(db.prepare('INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, reviews, closedAt) VALUES (?, 1, 2, ?, ?, ?, 5, ?, ?, ?)')
      .run(program, 'project-a', state, 'coord-a', 'review', reviews, closedAt).lastInsertRowid);
  const doneMail = (runId: number, body: string, subject = REVIEW_DONE_SUBJECT): void => {
    db.prepare("INSERT INTO mail (at, fromId, fromUuid, toId, runId, kind, subject, body) VALUES (1, 'r', 'u', 'coordinator', ?, 'artifact', ?, ?)").run(runId, subject, body);
  };
  /** A programme with one ticketed work run; returns the work run's id and the ticket's. */
  function work(): { runId: number; ticketId: number; epicId: number } {
    const [e1] = declare();
    const t = fileFleetTicket(db, epicStep(e1!, 3), 100);
    if (!t.ok) throw new Error('refused');
    const runId = insertRun('prog-a', 'awaiting-review', null, t.ticketId);
    return { runId, ticketId: t.ticketId, epicId: e1! };
  }

  it('lists a done review closed since `since`, skipping an earlier close, a failed review and a run with no ticket', () => {
    const w = work();
    const bare = insertRun('prog-a', 'awaiting-review', null, null);
    review('prog-a', w.runId, 'done', 50);
    review('prog-a', w.runId, 'failed', 200);
    review('prog-a', bare, 'done', 200);
    const ok = review('prog-a', w.runId, 'done', 300);
    doneMail(ok, `{"reviewedTip":"${'a'.repeat(40)}"}\nreport`);
    doneMail(ok, `{"reviewedTip":"${'b'.repeat(40)}"}\nnewest`);
    doneMail(ok, 'ignored', 'other-subject');
    const got = reviewsAwaitingNote(db, 100, 10);
    expect(got.map((g) => g.reviewRunId)).toEqual([ok]);
    expect(got[0]).toMatchObject({ workRunId: w.runId, ticketId: w.ticketId, round: 3 });
    expect(got[0]!.doneMail).toContain('newest');
  });

  it('numbers a second round 2, answers a null doneMail with none, and honours the limit', () => {
    const w = work();
    const r1 = review('prog-a', w.runId, 'done', 300);
    const r2 = review('prog-a', w.runId, 'done', 400);
    const got = reviewsAwaitingNote(db, 0, 10);
    expect(got.map((g) => [g.reviewRunId, g.round, g.doneMail])).toEqual([[r1, 1, null], [r2, 2, null]]);
    expect(reviewsAwaitingNote(db, 0, 1)).toHaveLength(1);
  });

  it('queues once per review run, marks the epic due and leaves it unsent and not given up; the queued review is no longer awaiting', () => {
    const w = work();
    const r1 = review('prog-a', w.runId, 'done', 300);
    db.prepare('DELETE FROM plan_sync_due').run();
    expect(queueReviewNote(db, { ticketId: w.ticketId, reviewRunId: r1, body: 'one' }, 500)).toEqual({ changed: true });
    expect(dueSyncs(db, 1e12)).toContain('prog-a');
    db.prepare('DELETE FROM plan_sync_due').run();
    expect(queueReviewNote(db, { ticketId: w.ticketId, reviewRunId: r1, body: 'two' }, 600)).toEqual({ changed: false });
    expect(dueSyncs(db, 1e12)).toEqual([]);
    expect(db.prepare('SELECT body, queuedAt, sentAt, givenUpWord, givenUpAt FROM plan_ticket_notes').all())
      .toEqual([{ body: 'one', queuedAt: 500, sentAt: null, givenUpWord: null, givenUpAt: null }]);
    expect(reviewsAwaitingNote(db, 0, 10)).toEqual([]);
  });

  it('markNoteGivenUp records the word once, excludes the note from the unsent list and never touches a sent note', () => {
    const w = work();
    const r1 = review('prog-a', w.runId, 'done', 300);
    const r2 = review('prog-a', w.runId, 'done', 400);
    queueReviewNote(db, { ticketId: w.ticketId, reviewRunId: r1, body: 'one' }, 500);
    queueReviewNote(db, { ticketId: w.ticketId, reviewRunId: r2, body: 'two' }, 500);
    const [a, b] = unsentNotesOf(db, [w.ticketId])[w.ticketId]!;
    expect(markNoteGivenUp(db, a!.id, 'not-found', 600)).toEqual({ changed: true });
    expect(markNoteGivenUp(db, a!.id, 'other', 700)).toEqual({ changed: false });
    expect(unsentNotesOf(db, [w.ticketId])[w.ticketId]!.map((n) => n.body)).toEqual(['two']);
    expect(db.prepare('SELECT givenUpWord, givenUpAt, sentAt FROM plan_ticket_notes WHERE id = ?').get(a!.id)).toEqual({ givenUpWord: 'not-found', givenUpAt: 600, sentAt: null });
    markNoteSent(db, b!.id, 800);
    expect(markNoteGivenUp(db, b!.id, 'not-found', 900)).toEqual({ changed: false });
  });

  it('lists unsent notes per ticket and markNoteSent settles one once', () => {
    const w = work();
    const r1 = review('prog-a', w.runId, 'done', 300);
    const r2 = review('prog-a', w.runId, 'done', 400);
    queueReviewNote(db, { ticketId: w.ticketId, reviewRunId: r1, body: 'one' }, 500);
    queueReviewNote(db, { ticketId: w.ticketId, reviewRunId: r2, body: 'two' }, 500);
    const unsent = unsentNotesOf(db, [w.ticketId, 99999]);
    expect(Object.keys(unsent)).toEqual([String(w.ticketId)]);
    expect(unsent[w.ticketId]!.map((n) => n.body)).toEqual(['one', 'two']);
    expect(unsentNotesOf(db, [])).toEqual({});
    expect(markNoteSent(db, unsent[w.ticketId]![0]!.id, 700)).toEqual({ changed: true });
    expect(markNoteSent(db, unsent[w.ticketId]![0]!.id, 800)).toEqual({ changed: false });
    expect(unsentNotesOf(db, [w.ticketId])[w.ticketId]!.map((n) => n.body)).toEqual(['two']);
  });
});
