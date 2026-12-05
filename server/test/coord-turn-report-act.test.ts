// Collaboration section 2, Task 5: the turn-end report's act, in one transaction, against a REAL store (no route), and the
// superseding write. Plan docs/superpowers/plans/2026-12-05-overlord-collab-turn-end-report.md, spec 2026-12-01 section 2.5.
// Every case builds its run through the store's own writers; the door (Task 6) has its own cases.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { TURN_REPORT_LANE } from '../../shared/lane-arm.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import type { TurnMarkRead } from '../src/coord/stall.js';
import { CoordStore, MAIL_TURN_REPORT_SUPERSEDED_ERROR } from '../src/coord/store.js';
import { turnReportAct, type TurnReportActInput } from '../src/coord/turnReportTx.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(removeTmpFixtures);

const WORKER = 'worker-a';
const COORD = 'coord-a';
const MARKER_TEXT = 'zq-unique-reply-marker-7731';
const mask = (s: string): string => SHAPE_ONLY_MASKER.maskText(s);

const store = (): CoordStore => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-turn-report-act-'), '.ccrc', 'coord.db')));

const okMark = (stopAt: number, bgKinds: string[] = []): TurnMarkRead => ({
  ok: true, sessionId: 'u', state: 'done', event: 'Stop', at: stopAt, turnAt: stopAt - 10, stopAt,
  bg: 0, bgKinds, bgIds: [], err: null, restartAt: null, lostBg: 0, lostKinds: [], lostIds: [], crons: 0, graceUntil: null,
});

/** A dispatched, working run of `WORKER` for `COORD`; its assignment is fixed at 1_000. */
function workingRun(s: CoordStore, over: { worker?: string; coordinator?: string; program?: string } = {}): number {
  const r = s.openRun({ program: over.program ?? 'prog-a', title: 'turn report', project: 'project-a', wave: 1, waveOf: 1,
    claimedBy: over.coordinator ?? COORD }) as { id: number };
  s.dispatchRun({ runId: r.id, sessionId: over.worker ?? WORKER, workspace: 'ws-a', branch: 'ws/ws-a', resumed: false,
    clearedAt: null, items: [] });
  expect(s.advance(r.id, 'working', 'test').ok).toBe(true);
  s.db.prepare('UPDATE runs SET dispatchedAt = 1000 WHERE id = ?').run(r.id);
  return r.id;
}

const live = (s: CoordStore): void => { s.setLaneArm(TURN_REPORT_LANE, 'live', 5); };

function input(stopAt: number, over: Partial<TurnReportActInput> = {}, text = `${MARKER_TEXT} done`): TurnReportActInput {
  return {
    report: { word: 'text', text, truncated: false, stopAt, sinceAt: stopAt - 100, tools: 2, plumb: 0, toolsCut: false },
    workerId: WORKER, mark: { kind: 'none' }, marker: okMark(stopAt), at: stopAt + 1, ...over,
  };
}

const reports = (s: CoordStore, runId: number): { mailId: number; state: string; lastError: string | null; body: string }[] =>
  s.db.prepare("SELECT m.id AS mailId, d.state AS state, d.lastError AS lastError, m.body AS body FROM mail m JOIN mail_deliveries d ON d.mailId = m.id " +
    "WHERE m.runId = ? AND m.subject = 'turn-report' ORDER BY m.id").all(runId) as never;
const details = (s: CoordStore, runId: number): string[] =>
  (s.db.prepare("SELECT detail FROM run_events WHERE runId = ? AND detail LIKE 'turn-report%' ORDER BY id").all(runId) as { detail: string }[])
    .map((r) => r.detail);

describe('turnReportAct: once per turn end (C2)', () => {
  it('the same report acted on twice leaves one observation and one mail', () => {
    const s = store(); live(s); const run = workingRun(s);
    const first = turnReportAct(s, input(5000), mask);
    expect(first.verdict).toEqual({ act: 'send' });
    expect(first.observation).toMatchObject({ recorded: true });
    expect(first.mail).not.toBeNull();
    const second = turnReportAct(s, input(5000), mask);
    expect(second.verdict).toEqual({ act: 'quiet', why: 'observed' });
    expect(second.mail).toBeNull();
    expect(details(s, run)).toEqual(['turn-report:5000']);
    expect(reports(s, run)).toHaveLength(1);
  });

  it('shadow, the same report twice: one shadow observation, recorded once, under its own detail, and no mail', () => {
    const s = store(); const run = workingRun(s);
    const first = turnReportAct(s, input(5000), mask);
    expect(first.verdict).toEqual({ act: 'shadow' });
    expect(first.observation).toMatchObject({ recorded: true });
    expect(first.mail).toBeNull();
    const second = turnReportAct(s, input(5000), mask);
    expect(second.verdict).toEqual({ act: 'quiet', why: 'observed' });
    expect(second.observation).toBeNull();
    expect(details(s, run)).toEqual(['turn-report-shadow:5000']);
    expect(reports(s, run)).toEqual([]);
  });

  it('quiet answers write nothing: a run that is not the worker\'s, and an unreadable mark', () => {
    const s = store(); live(s); const run = workingRun(s);
    expect(turnReportAct(s, input(5000, { workerId: 'worker-b' }), mask).verdict).toEqual({ act: 'quiet', why: 'not-the-runs' });
    expect(turnReportAct(s, input(5000, { mark: { kind: 'unreadable' } }), mask).verdict).toEqual({ act: 'quiet', why: 'unmeasured' });
    expect(details(s, run)).toEqual([]);
    expect(reports(s, run)).toEqual([]);
  });
});

describe('turnReportAct: the facts it reads from the store', () => {
  it('an open ask and a pending timer are each a named wake', () => {
    const s = store(); live(s); const run = workingRun(s);
    s.insertAsk({ childId: WORKER, parentId: COORD, runId: run, askKey: 'k', askAt: 1, dialogId: 'd', question: 'q?', options: ['a'], now: 2 });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'quiet', why: 'named-wake' });
    const s2 = store(); live(s2); workingRun(s2);
    expect(s2.insertTimer({ setter: WORKER, setterIncarnation: 'i', setById: WORKER, setByUuid: 'u', role: 'worker', note: 'n', runId: null,
      programme: null, setAt: 10, dueAt: 10_000_000, setRestoreGeneration: null }).ok).toBe(true);
    expect(turnReportAct(s2, input(5000), mask).verdict).toEqual({ act: 'quiet', why: 'named-wake' });
  });
});

describe('turnReportAct: at most one report waits per run (D-9423)', () => {
  it('a newer turn rejects the still-queued older one; a third replaces two', () => {
    const s = store(); live(s); const run = workingRun(s);
    turnReportAct(s, input(5000), mask);
    turnReportAct(s, input(6000), mask);
    const two = reports(s, run);
    expect(two.map((r) => [r.state, r.lastError])).toEqual([['rejected', MAIL_TURN_REPORT_SUPERSEDED_ERROR], ['queued', null]]);
    expect(two[1]!.body).toContain('It replaces 1 earlier report still waiting.');
    turnReportAct(s, input(7000), mask);
    const three = reports(s, run);
    expect(three.map((r) => r.state)).toEqual(['rejected', 'rejected', 'queued']);
    expect(three[2]!.body).toContain('It replaces 2 earlier reports still waiting.');
  });

  it('an older report already delivered is untouched, and a later count starts after it', () => {
    const s = store(); live(s); const run = workingRun(s);
    turnReportAct(s, input(4000), mask); // Z
    turnReportAct(s, input(5000), mask); // A supersedes Z
    const a = s.db.prepare("SELECT d.id AS id FROM mail_deliveries d JOIN mail m ON m.id = d.mailId WHERE m.runId = ? ORDER BY m.id DESC LIMIT 1").get(run) as { id: number };
    s.markDelivered(a.id, 5500);
    turnReportAct(s, input(6000), mask); // B: both mails stand
    expect(reports(s, run).map((r) => r.state)).toEqual(['rejected', 'delivered', 'queued']);
    expect(reports(s, run)[2]!.body).not.toContain('It replaces');
    turnReportAct(s, input(7000), mask); // C supersedes B
    turnReportAct(s, input(8000), mask); // D replaces C (queued) and B (superseded since A), never Z
    const all = reports(s, run);
    expect(all.map((r) => r.state)).toEqual(['rejected', 'delivered', 'rejected', 'rejected', 'queued']);
    expect(all[4]!.body).toContain('It replaces 2 earlier reports still waiting.');
  });

  it('a superseded report is no abandoned park: health does not count it, and neither the revive nor a re-bind re-queues it', () => {
    const s = store(); live(s); const run = workingRun(s);
    turnReportAct(s, input(5000), mask);
    turnReportAct(s, input(6000), mask);
    expect(reports(s, run)[0]!.lastError).toBe(MAIL_TURN_REPORT_SUPERSEDED_ERROR);
    expect(s.runHealth([run], [COORD]).get(run)!.mailParked).toBe(0);
    const before = reports(s, run).length;
    expect(s.reviveParkedDeliveries([COORD]).revived).toEqual([]);
    s.bindSession(run, 'worker-c');
    expect(reports(s, run)).toHaveLength(before);
    const control = s.db.prepare("SELECT COUNT(*) AS n FROM mail_deliveries WHERE state = 'rejected' AND lastError = ?").get(MAIL_TURN_REPORT_SUPERSEDED_ERROR) as { n: number };
    expect(control.n, 'CONTROL: the fixture did park a report').toBe(1);
  });

  it('a run re-bound to another session: the old worker is not the run\'s, and the new worker\'s report supersedes the old queued one', () => {
    const s = store(); live(s); const run = workingRun(s);
    turnReportAct(s, input(5000), mask);
    s.bindSession(run, 'worker-b');
    expect(turnReportAct(s, input(5500), mask).verdict).toEqual({ act: 'quiet', why: 'not-the-runs' });
    const fresh = turnReportAct(s, input(6000, { workerId: 'worker-b' }), mask);
    expect(fresh.verdict).toEqual({ act: 'send' });
    const all = reports(s, run);
    expect(all.map((r) => r.state)).toEqual(['rejected', 'queued']);
    expect(all[1]!.body).toContain('worker worker-b');
  });
});

describe('turnReportAct: the binding is the worker\'s incarnation', () => {
  it('a later occupant of the same session name holds the open run, and the earlier occupant\'s report is not the run\'s', () => {
    const s = store(); live(s);
    const minting = workingRun(s, { program: 'prog-old' });
    s.db.prepare("UPDATE runs SET sessionBornAt = 500, sessionBornFor = ?, dispatchStartedAt = 500, state = 'done' WHERE id = ?").run(WORKER, minting);
    const current = workingRun(s, { program: 'prog-new', coordinator: 'coord-b' });
    s.db.prepare('UPDATE runs SET sessionBornAt = 900, sessionBornFor = ? WHERE id = ?').run(WORKER, current);
    const acted = turnReportAct(s, input(5000, { mark: { kind: 'child', runId: minting } }), mask);
    expect(acted.verdict).toEqual({ act: 'quiet', why: 'not-the-runs' });
    // CONTROL: the occupant born at 900 is the run's worker.
    s.db.prepare('UPDATE runs SET sessionBornAt = 500, dispatchStartedAt = 500 WHERE id = ?').run(current);
    expect(turnReportAct(s, input(5000, { mark: { kind: 'child', runId: minting } }), mask).verdict).toEqual({ act: 'send' });
  });
});

describe('turnReportAct: the next step is the worker\'s own note (D-9420)', () => {
  const note = (s: CoordStore, identity: string, run: number, next: string): void => {
    const r = s.appendNote({ identity, sessionId: identity, generationId: null, key: { kind: 'run', id: run }, kind: 'thread',
      waitsOn: 'nothing', next, revises: null, closes: false, at: 10 });
    expect(r.ok).toBe(true);
  };

  it('the coordinator\'s own thread note on the run is not read', () => {
    const s = store(); live(s); const run = workingRun(s);
    note(s, COORD, run, 'coordinator-secret-plan');
    const acted = turnReportAct(s, input(5000), mask);
    const body = reports(s, run)[0]!.body;
    expect(acted.mail).not.toBeNull();
    expect(body).not.toContain('coordinator-secret-plan');
    expect(body).not.toContain('Next step');
  });

  it('the worker\'s own thread note on the run is the next step, masked and inside the fence', () => {
    const s = store(); live(s); const run = workingRun(s);
    note(s, WORKER, run, 'run the suite');
    turnReportAct(s, input(5000), mask);
    expect(reports(s, run)[0]!.body).toContain("Next step (the worker's own note): run the suite");
  });
});

describe('turnReportAct: the reply lives in the mail body only (C3), and the act is one transaction', () => {
  const textColumns = (s: CoordStore): { table: string; column: string }[] => {
    const tables = s.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
    return tables.flatMap((t) => (s.db.prepare(`PRAGMA table_info("${t.name}")`).all() as { name: string; type: string }[])
      .filter((c) => /TEXT|CHAR|CLOB|BLOB/i.test(c.type) || c.type === '').map((c) => ({ table: t.name, column: c.name })));
  };
  const holders = (s: CoordStore): string[] => textColumns(s).flatMap(({ table, column }) => {
    const n = s.db.prepare(`SELECT COUNT(*) AS n FROM "${table}" WHERE CAST("${column}" AS TEXT) LIKE ?`).get(`%${MARKER_TEXT}%`) as { n: number };
    return n.n > 0 ? [`${table}.${column}`] : [];
  });

  it('after a live send the reply is in the mail and its delivery\'s rendering of it, and in no other column of any table', () => {
    const s = store(); live(s); workingRun(s);
    expect(turnReportAct(s, input(5000), mask).mail).not.toBeNull();
    // `mail_deliveries.envelope` is the same mail rendered for its delivery (`renderEnvelope`), the body's own copy.
    expect(holders(s)).toEqual(['mail.body', 'mail_deliveries.envelope']);
  });

  it('after a shadow pass the reply is nowhere', () => {
    const s = store(); workingRun(s);
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'shadow' });
    expect(holders(s)).toEqual([]);
  });

  it('a throw after the observation leaves neither the observation nor the mail', () => {
    const s = store(); live(s); const run = workingRun(s);
    const boom = (): string => { throw new Error('mask failed'); };
    expect(() => turnReportAct(s, input(5000), boom)).toThrow('mask failed');
    expect(details(s, run)).toEqual([]);
    expect(reports(s, run)).toEqual([]);
    // CONTROL: the same report, acted on again with a working mask, sends.
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'send' });
  });
});
