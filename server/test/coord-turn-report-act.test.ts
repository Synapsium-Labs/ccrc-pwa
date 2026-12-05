// Collaboration section 2, Task 5: the turn-end report's act, in one transaction, against a REAL store (no route), and the
// superseding write. Plan docs/superpowers/plans/2026-12-05-overlord-collab-turn-end-report.md, spec 2026-12-01 section 2.5.
// Every case builds its run through the store's own writers; the door (Task 6) has its own cases.
import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import { WAVE_DONE_SUBJECT } from '../../shared/api.js';
import { TURN_REPORT_LANE } from '../../shared/lane-arm.js';
import { SHAPE_ONLY_MASKER } from '../src/accounts/mask.js';
import { openCoordDb } from '../src/coord/db.js';
import type { TurnMarkRead } from '../src/coord/stall.js';
import { CoordStore, MAIL_TURN_REPORT_SUPERSEDED_ERROR } from '../src/coord/store.js';
import { turnReportAct, type TurnReportActInput } from '../src/coord/turnReportTx.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => { vi.restoreAllMocks(); removeTmpFixtures(); });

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

  // Review 5090 F5: the ask's states, read through the store and folded by `turnReportAskOpen`.
  const askIn = (s: CoordStore, run: number, state: string): void => {
    const id = s.insertAsk({ childId: WORKER, parentId: COORD, runId: run, askKey: `k-${state}`, askAt: 1, dialogId: 'd', question: 'q?',
      options: ['a'], now: 2 });
    s.db.prepare('UPDATE asks SET state = ? WHERE id = ?').run(state, id);
  };
  it('a released or an answering ask is a named wake', () => {
    for (const state of ['released', 'answering']) {
      const s = store(); live(s); const run = workingRun(s);
      askIn(s, run, state);
      expect(turnReportAct(s, input(5000), mask).verdict, state).toEqual({ act: 'quiet', why: 'named-wake' });
    }
  });
  it('an answered or a declined ask names no wake: the report sends', () => {
    for (const state of ['answered', 'declined']) {
      const s = store(); live(s); const run = workingRun(s);
      askIn(s, run, state);
      expect(turnReportAct(s, input(5000), mask).verdict, state).toEqual({ act: 'send' });
    }
  });
  it('an ask in a state this build cannot name is unmeasured, and nothing is written', () => {
    const s = store(); live(s); const run = workingRun(s);
    askIn(s, run, 'not-a-state');
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'quiet', why: 'unmeasured' });
    expect(details(s, run)).toEqual([]);
    expect(reports(s, run)).toEqual([]);
  });
  it('two open runs on the worker\'s one incarnation are not the runs, and nothing is written', () => {
    const s = store(); live(s);
    const a = workingRun(s, { program: 'prog-a' });
    const b = workingRun(s, { program: 'prog-b', coordinator: 'coord-b' });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'quiet', why: 'not-the-runs' });
    expect([...details(s, a), ...details(s, b), ...reports(s, a), ...reports(s, b)]).toEqual([]);
  });
});

describe('turnReportAct: the mail read takes the span\'s floor (review 5090 F1)', () => {
  it('reads from the span\'s start, so the worker\'s older mail on another run is not read', () => {
    const s = store(); live(s); const run = workingRun(s);
    s.db.prepare('UPDATE runs SET openedAt = 500 WHERE id = ?').run(run);
    const old = s.insertMail({ fromId: WORKER, fromUuid: 'u', toId: COORD, runId: null, kind: 'status', subject: 'old', body: 'b', artifacts: [] });
    s.db.prepare('UPDATE mail SET at = 100 WHERE id = ?').run(old.id);
    const floors: number[] = []; const read: number[] = [];
    const real = s.stallMailFor.bind(s);
    vi.spyOn(s, 'stallMailFor').mockImplementation((id, runs, floor) => {
      floors.push(floor);
      const r = real(id, runs, floor);
      if (r.ok) read.push(...r.mail.map((m) => m.id));
      return r;
    });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'send' });
    expect(floors).toEqual([4900]);
    expect(read).not.toContain(old.id);
  });
  it('with no previous Stop and no dispatch stamp the floor is the run\'s opening, never 0', () => {
    const s = store(); live(s); const run = workingRun(s);
    s.db.prepare('UPDATE runs SET openedAt = 500, dispatchedAt = NULL WHERE id = ?').run(run);
    const floors: number[] = [];
    const real = s.stallMailFor.bind(s);
    vi.spyOn(s, 'stallMailFor').mockImplementation((id, runs, floor) => { floors.push(floor); return real(id, runs, floor); });
    const base = input(5000);
    turnReportAct(s, { ...base, report: { ...base.report, sinceAt: null } }, mask);
    expect(floors).toEqual([500]);
  });
});

describe('turnReportAct: the span\'s start is the later of sinceAt and the assignment (review 5090 F4)', () => {
  const doneAt = (s: CoordStore, run: number, at: number): void => {
    const m = s.insertMail({ fromId: WORKER, fromUuid: 'u', toId: COORD, runId: run, kind: 'status', subject: WAVE_DONE_SUBJECT, body: 'b', artifacts: [] });
    s.db.prepare('UPDATE mail SET at = ? WHERE id = ?').run(at, m.id);
  };
  it('with no sinceAt, a wave-done dated before the dispatch is an earlier assignment\'s and does not quiet', () => {
    const s = store(); live(s); const run = workingRun(s);
    s.db.prepare('UPDATE runs SET openedAt = 100 WHERE id = ?').run(run);
    doneAt(s, run, 500);
    const base = input(5000);
    expect(turnReportAct(s, { ...base, report: { ...base.report, sinceAt: null } }, mask).verdict).toEqual({ act: 'send' });
    // CONTROL: the same wave-done dated after the dispatch (1_000) quiets.
    const s2 = store(); live(s2); const run2 = workingRun(s2);
    s2.db.prepare('UPDATE runs SET openedAt = 100 WHERE id = ?').run(run2);
    doneAt(s2, run2, 1500);
    expect(turnReportAct(s2, { ...base, report: { ...base.report, sinceAt: null } }, mask).verdict).toEqual({ act: 'quiet', why: 'done-sent' });
  });
  it('a reactivation after an earlier wave-done opens the span: the old done does not quiet', () => {
    const s = store(); live(s); const run = workingRun(s);
    s.db.prepare('UPDATE runs SET openedAt = 100 WHERE id = ?').run(run);
    doneAt(s, run, 2000);
    expect(s.advance(run, 'awaiting-review', 'test').ok).toBe(true);
    expect(s.advance(run, 'working', 'test').ok).toBe(true);
    s.db.prepare("UPDATE run_events SET at = 3000 WHERE runId = ? AND toState = 'working' AND fromState = 'awaiting-review'").run(run);
    const base = input(5000);
    expect(turnReportAct(s, { ...base, report: { ...base.report, sinceAt: 1500 } }, mask).verdict).toEqual({ act: 'send' });
    // CONTROL: with the reactivation before the done, the done is in the span.
    s.db.prepare("UPDATE run_events SET at = 1800 WHERE runId = ? AND toState = 'working' AND fromState = 'awaiting-review'").run(run);
    expect(turnReportAct(s, { ...input(5001), report: { ...input(5001).report, sinceAt: 1500 } }, mask).verdict)
      .toEqual({ act: 'quiet', why: 'done-sent' });
  });
});

describe('turnReportAct: an unreadable read is unmeasured, never a send (review 5090 F3, D-9417)', () => {
  const nothingWritten = (s: CoordStore, run: number): void => {
    expect(details(s, run)).toEqual([]);
    expect(reports(s, run)).toEqual([]);
  };
  const quietUnmeasured = { act: 'quiet', why: 'unmeasured' };
  it('a mail read that answers not ok, or throws', () => {
    const s = store(); live(s); const run = workingRun(s);
    const spy = vi.spyOn(s, 'stallMailFor').mockReturnValue({ ok: false, kind: 'mail-unreadable', detail: 'x' });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual(quietUnmeasured);
    spy.mockImplementation(() => { throw new Error('read failed'); });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual(quietUnmeasured);
    nothingWritten(s, run);
    spy.mockRestore();
    expect(turnReportAct(s, input(5000), mask).verdict, 'CONTROL').toEqual({ act: 'send' });
  });
  it('a timer read that answers not ok', () => {
    const s = store(); live(s); const run = workingRun(s);
    const spy = vi.spyOn(s, 'pendingTimersOf').mockReturnValue({ ok: false, detail: 'x' });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual(quietUnmeasured);
    nothingWritten(s, run);
    spy.mockRestore();
    expect(turnReportAct(s, input(5000), mask).verdict, 'CONTROL').toEqual({ act: 'send' });
  });
  it('a lane read that answers unreadable', () => {
    const s = store(); live(s); const run = workingRun(s);
    const spy = vi.spyOn(s, 'laneArmSetting').mockReturnValue({ kind: 'unreadable', detail: 'x' });
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual(quietUnmeasured);
    nothingWritten(s, run);
    spy.mockRestore();
    expect(turnReportAct(s, input(5000), mask).verdict, 'CONTROL').toEqual({ act: 'send' });
  });
  it('a reactivation whose time the store cannot read', () => {
    const s = store(); live(s); const run = workingRun(s);
    expect(s.advance(run, 'awaiting-review', 'test').ok).toBe(true);
    expect(s.advance(run, 'working', 'test').ok).toBe(true);
    const real = s.runEvents.bind(s);
    const spy = vi.spyOn(s, 'runEvents').mockImplementation((id) => real(id).map((e) =>
      e.toState === 'working' && e.fromState === 'awaiting-review' ? { ...e, at: 1.5 } : e));
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual(quietUnmeasured);
    nothingWritten(s, run);
    spy.mockRestore();
    expect(turnReportAct(s, input(5000), mask).verdict, 'CONTROL').toEqual({ act: 'send' });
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

  // Review 5090 F2: the superseding write's run key, and its subject and sender filter.
  const stateOf = (s: CoordStore, mailId: number): string =>
    (s.db.prepare('SELECT state FROM mail_deliveries WHERE mailId = ?').get(mailId) as { state: string }).state;
  it('a report on one run leaves another run\'s queued report queued', () => {
    const s = store(); live(s);
    const a = workingRun(s, { program: 'prog-a' });
    const b = workingRun(s, { program: 'prog-b', worker: 'worker-b', coordinator: 'coord-b' });
    expect(turnReportAct(s, input(5000, { workerId: 'worker-b' }), mask).verdict).toEqual({ act: 'send' });
    turnReportAct(s, input(5000), mask);
    turnReportAct(s, input(6000), mask);
    expect(reports(s, b).map((r) => r.state)).toEqual(['queued']);
    expect(reports(s, a).map((r) => r.state)).toEqual(['rejected', 'queued']);
  });
  it('another queued system mail on the run, and a turn-report subject from another sender, stay queued', () => {
    const s = store(); live(s); const run = workingRun(s);
    const other = s.insertMail({ fromId: 'operator', fromUuid: '', toId: COORD, runId: run, kind: 'status', subject: 'stall-check', body: 'b', artifacts: [] });
    s.queueDelivery(other.id, COORD, 'e');
    const forged = s.insertMail({ fromId: 'coord-x', fromUuid: 'u', toId: COORD, runId: run, kind: 'status', subject: 'turn-report', body: 'b', artifacts: [] });
    s.queueDelivery(forged.id, COORD, 'e');
    expect(turnReportAct(s, input(5000), mask).verdict).toEqual({ act: 'send' });
    expect(stateOf(s, other.id)).toBe('queued');
    expect(stateOf(s, forged.id)).toBe('queued');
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

  // Review 5090 A2: the next step's three filters, each alone.
  it('a worker note keyed to another run, a note of another kind, and an empty next are no next step', () => {
    const cases: [string, (s: CoordStore, run: number) => void][] = [
      ['another run', (s, run) => { const other = workingRun(s, { program: 'prog-other', worker: 'worker-z', coordinator: 'coord-z' }); expect(other).not.toBe(run); note(s, WORKER, other, 'other-run-step'); }],
      ['another kind', (s, run) => { expect(s.appendNote({ identity: WORKER, sessionId: WORKER, generationId: null, key: { kind: 'run', id: run },
        kind: 'caution', waitsOn: 'nothing', next: 'caution-step', revises: null, closes: false, at: 10 }).ok).toBe(true); }],
      ['an empty next', (s, run) => note(s, WORKER, run, '')],
    ];
    for (const [label, plant] of cases) {
      const s = store(); live(s); const run = workingRun(s);
      plant(s, run);
      expect(turnReportAct(s, input(5000), mask).mail, label).not.toBeNull();
      expect(reports(s, run)[0]!.body, label).not.toContain('Next step');
    }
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
