// The Runs panel's deciders (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §3 and §6): the order and the nesting,
// the Finished fold, each row's facts with where each came from or why it is absent, the plan read's ticket join and the suite.
import { describe, expect, it } from 'vitest';
import type { RunHit, RunSignals, RunSummary } from '../../shared/api';
import type { WorkItemView, WorkMapView } from '../../shared/plan';
import { runRowFacts, runTicketsOf, runsTableOf, suiteReadOf, ticketsByRun, type SuiteRead } from '../src/ledgers/runsTable';
import { NO_TICKET_TITLE } from '../src/ledgers/runsClaimsWords';
import type { WorkMapRead } from '../src/ledgers/workRead';

const NOW = 1_800_000_000_000;

const live = (id: number, over: Partial<RunSummary> = {}): RunSummary => ({
  id, program: 'prog-a', programTitle: 'Programme A', kind: 'work', reviews: null, wave: id, waveOf: null, project: 'project-a',
  homeProject: 'project-a', branch: `ws/w${id}`, workspace: `w${id}`, state: 'working', claimedBy: 'prog-a-coord', sessionId: `w${id}`,
  handoffCommit: null, items: { done: 1, total: 3 }, reviewCap: { rounds: 1, cap: 3, askedAt: null, liftedAt: null, granted: 0, askHandledAt: null, coordLift: null },
  openedAt: NOW - 3_600_000, dispatchedAt: NOW - 3_000_000, closedAt: null, lastMoveAt: NOW - 240_000, stuck: null,
  ...over,
} as RunSummary);
const hit = (id: number, closedAt: number, over: Partial<RunHit> = {}): RunHit => ({
  id, program: 'prog-a', programTitle: 'Programme A', wave: id, waveOf: null, kind: 'work', reviews: null, state: 'done',
  project: 'project-a', workspace: `w${id}`, branch: `ws/w${id}`, claimedBy: 'prog-a-coord', openedAt: closedAt - 3_600_000, closedAt,
  runTitle: null, closedBy: 'coordinator', closeDetail: null, ...over,
});
const ids = (rows: readonly { row: { run: { id: number } }; nested: boolean; reviewsAlone: number | null }[]) =>
  rows.map((r) => `${r.nested ? '  ' : ''}${r.row.run.id}${r.reviewsAlone === null ? '' : `>${r.reviewsAlone}`}`);

describe('runsTableOf', () => {
  it('lists live runs newest first, each work run with its reviews beneath it, newest first', () => {
    const t = runsTableOf([live(10), live(12), live(13, { kind: 'review', reviews: 10 }), live(14, { kind: 'review', reviews: 10 }), live(11)], []);
    expect(ids(t.live)).toEqual(['12', '11', '10', '  14', '  13']);
  });

  it('stands a review whose work run is not live as its own row at its place, naming the run it reviews; nothing is dropped', () => {
    const t = runsTableOf([live(10), live(15, { kind: 'review', reviews: 7 }), live(16, { kind: 'review', reviews: null })], [hit(7, NOW - 1000)]);
    expect(ids(t.live)).toEqual(['16', '15>7', '10']);
    expect(ids(t.finished)).toEqual(['7']);
  });

  it('lists Finished newest close first with its reviews nested the same way, folded while a run is live', () => {
    const t = runsTableOf([live(20)], [hit(5, NOW - 5000), hit(6, NOW - 1000), hit(8, NOW - 3000, { kind: 'review', reviews: 5 }), hit(9, NOW - 3000)]);
    expect(ids(t.finished)).toEqual(['6', '9', '5', '  8']);
    expect(t.finishedStartsOpen).toBe(false);
  });

  it('opens Finished when no run is live, and answers empty lists for a programme with no runs', () => {
    expect(runsTableOf([], [hit(5, NOW)]).finishedStartsOpen).toBe(true);
    expect(runsTableOf([], [])).toEqual({ live: [], finished: [], finishedStartsOpen: true });
  });
});

const item = (key: string, over: Partial<WorkItemView> = {}): WorkItemView => ({
  key, title: key, status: 'working', group: 'in-progress', reason: null, epic: null, phases: [], runId: null, wave: null, doneAt: null,
  itemIds: [], lastFailedRunId: null, ...over,
});
const view = (items: WorkItemView[], source: WorkMapView['source'] = 'plan'): WorkMapView => ({ source, items } as unknown as WorkMapView);

describe('ticketsByRun', () => {
  it('joins each run to the tickets whose current or last failed run it is, with each ticket’s epic', () => {
    const m = ticketsByRun(view([
      item('T-1', { runId: 10, epic: { key: 'E-1', title: 'Epic one' } }), item('T-2', { runId: 10 }), item('T-3', { lastFailedRunId: 10, runId: 12 }),
    ]));
    expect(m.get(10)).toEqual([{ key: 'T-1', epic: 'E-1' }, { key: 'T-2', epic: null }, { key: 'T-3', epic: null }]);
    expect(m.get(12)).toEqual([{ key: 'T-3', epic: null }]);
    expect(m.get(99)).toBeUndefined();
  });

  it('answers nothing with no view, and nothing on the no-plan fallback, whose rows are runs, not tickets', () => {
    expect(ticketsByRun(null).size).toBe(0);
    expect(ticketsByRun(view([item('W1', { runId: 10 })], 'runs')).size).toBe(0);
  });
});

// Why a run's Ticket cell is a dash, by the plan read's state (review 5045 F8): one reason per state, never one for all.
describe('runTicketsOf', () => {
  const card = (answer: unknown): WorkMapRead => ({ state: 'card', answer, readAt: 0, plan: null } as unknown as WorkMapRead);
  const plan = view([item('T-1', { runId: 10 })]);

  it('says the plan is not read yet, that the server sends no plan read, and that the read failed with no view held', () => {
    expect(runTicketsOf({ state: 'reading' })).toEqual({ byRun: new Map(), why: 'reading' });
    expect(runTicketsOf({ state: 'absent' })).toEqual({ byRun: new Map(), why: 'absent' });
    expect(runTicketsOf(card({ readFailed: 'network', last: null }))).toEqual({ byRun: new Map(), why: 'failed' });
    expect(runTicketsOf(card({ unreadable: 'shape', last: null }))).toEqual({ byRun: new Map(), why: 'failed' });
  });

  it('says the programme has no plan on the fallback whose rows are runs', () => {
    expect(runTicketsOf(card(view([item('W1', { runId: 10 })], 'runs'))).why).toBe('no-plan');
  });

  it('joins a read plan, and a failed re-read over a held view still joins that view; a run the plan does not name reads none', () => {
    for (const read of [card(plan), card({ readFailed: 'network', last: plan })]) {
      const t = runTicketsOf(read);
      expect(t.why).toBe('none');
      expect(t.byRun.get(10)).toEqual([{ key: 'T-1', epic: null }]);
    }
  });

  it('has one sentence per reason', () => {
    expect(Object.keys(NO_TICKET_TITLE).sort()).toEqual(['absent', 'failed', 'no-plan', 'none', 'reading']);
    expect(new Set(Object.values(NO_TICKET_TITLE)).size).toBe(5);
  });
});

const signals = (suite: RunSignals['signals']): { ok: true; signals: RunSignals } => ({ ok: true, signals: { runId: 1, signals: suite } as RunSignals });

describe('suiteReadOf', () => {
  it('reads the suite word, or none for a run whose wave-done carried no readable suite line', () => {
    expect(suiteReadOf(signals({ suite: { ok: true, value: 'green' }, failure: { ok: false, why: 'absent' } }))).toBe('green');
    expect(suiteReadOf(signals({ suite: { ok: false, why: 'absent' }, failure: { ok: false, why: 'absent' } }))).toBe('none');
    expect(suiteReadOf(signals(null))).toBe('none');
  });
  it('reads an answer it cannot read as failed', () => {
    expect(suiteReadOf({ ok: true } as never)).toBe('failed');
    expect(suiteReadOf(null as never)).toBe('failed');
  });
});

describe('runRowFacts', () => {
  const none = new Map<number, SuiteRead>();
  const ctx = { tickets: new Map(), suites: none, now: NOW };

  it('draws a live work run from its own fields: wave, state and tone, the hand-off commit, rounds, items and last move', () => {
    const f = runRowFacts({ live: true, run: live(412, { wave: 12, handoffCommit: 'a'.repeat(40) }) }, ctx);
    expect(f).toMatchObject({
      id: 412, wave: 'W12', kindWord: null, project: 'project-a', crossing: null,
      state: { word: 'working', tone: 'accent' }, tip: { kind: 'handoff', sha: 'a'.repeat(40) }, branch: 'ws/w412',
      rounds: { text: '1 of 3 rounds' }, items: { text: '1/3 settled' }, last: NOW - 240_000, tickets: [],
    });
    expect(f.suite.text).toBeNull();
  });

  it('says no hand-off yet before one, and draws no rounds on a review run', () => {
    const f = runRowFacts({ live: true, run: live(413, { kind: 'review', reviews: 412 }) }, ctx);
    expect(f.tip).toEqual({ kind: 'none' });
    expect(f.kindWord).toBe('reviews #412');
    expect(f.rounds.text).toBe('—');
  });

  it('reads a stuck run as stuck in danger, and a reviewed run waiting on its coordinator in warning', () => {
    expect(runRowFacts({ live: true, run: live(1, { stuck: { reason: 'owner-gone', since: NOW - 1 } as RunSummary['stuck'] }) }, ctx).state)
      .toEqual({ word: 'stuck', tone: 'danger' });
    expect(runRowFacts({ live: true, run: live(2, { state: 'awaiting-review', waitsOn: 'coordinator' }) }, ctx).state)
      .toEqual({ word: 'reviewed', tone: 'warning' });
  });

  it('draws a closed run with its close word, and the fields find does not carry as absent with the reason', () => {
    const f = runRowFacts({ live: false, run: hit(7, NOW - 60_000, { closedBy: 'operator', closeDetail: 'abandon:owner-gone', state: 'failed' }) }, ctx);
    expect(f.state).toEqual({ word: 'closed by you: owner gone', tone: 'neutral' });
    expect(f.tip).toEqual({ kind: 'closed' });
    expect(f.rounds).toEqual({ text: '—', title: 'The closed runs read does not carry this.' });
    expect(f.items).toEqual({ text: '—', title: 'The closed runs read does not carry this.' });
    expect(f.last).toBe(NOW - 60_000);
    expect(runRowFacts({ live: false, run: hit(8, NOW) }, ctx).state).toEqual({ word: 'done', tone: 'success' });
    expect(runRowFacts({ live: false, run: hit(9, NOW, { state: 'failed', closedBy: 'coordinator' }) }, ctx).state).toEqual({ word: 'failed', tone: 'danger' });
  });

  it('draws the suite word when read, nothing while reading, and nothing with its reason when the read failed or none was sent', () => {
    const suites = new Map<number, SuiteRead>([[1, 'red'], [2, 'reading'], [3, 'failed'], [4, 'none']]);
    const at = (id: number) => runRowFacts({ live: true, run: live(id) }, { ...ctx, suites }).suite;
    expect(at(1)).toEqual({ text: 'suite red', title: null });
    expect(at(2)).toEqual({ text: null, title: null });
    expect(at(3)).toEqual({ text: null, title: 'The suite could not be read for this run.' });
    expect(at(4)).toEqual({ text: null, title: 'This run has sent no wave-done with a suite line yet.' });
    expect(at(5)).toEqual({ text: null, title: null });
  });

  it('names a run by its own title only, never the programme’s, which the screen already says', () => {
    expect(runRowFacts({ live: true, run: live(3, { runTitle: 'The Runs tab' }) }, ctx).name).toBe('The Runs tab');
    expect(runRowFacts({ live: true, run: live(3, { runTitle: '  ' }) }, ctx).name).toBeNull();
    expect(runRowFacts({ live: false, run: hit(3, NOW) }, ctx).name).toBeNull();
  });

  it('carries the joined tickets', () => {
    const tickets = new Map([[3, [{ key: 'T-1', epic: 'E-1' }]]]);
    expect(runRowFacts({ live: true, run: live(3) }, { ...ctx, tickets }).tickets).toEqual([{ key: 'T-1', epic: 'E-1' }]);
  });
});
