// The overview card's goal rows, decided (desktop polish wave 233; spec 2026-11-29 §2.8, "Programme lists its goals"): one row
// per plan epic in plan order, dropped epics out, the server's done and total, one rounding; what the section draws for each
// state of the plan read; the row's words. Pure: every case hands its own views. Neutral names only: the repository is public.
import { describe, expect, it } from 'vitest';
import { WORK_GROUPS, type WorkEpicView, type WorkGroup, type WorkMapView } from '../../shared/plan';
import {
  GOALS_FAILED, goalCountsWords, goalFill, goalListOf, goalPercentWords, goalRowName, goalRowsOf, goalSectionOf, goalsListLabel,
  seeAllGoalsName, type GoalRow,
} from '../src/inspector/goalRowsWords';
import type { WorkMapRead } from '../src/ledgers/workRead';

const zero = (): Record<WorkGroup, number> => Object.fromEntries(WORK_GROUPS.map((g) => [g, 0])) as Record<WorkGroup, number>;
const epic = (key: string, done: number, total: number, over: Partial<WorkEpicView> = {}): WorkEpicView => ({
  key, title: `Epic ${key}`, done, total, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [], ...over,
});
const view = (epics: WorkEpicView[], over: Partial<WorkMapView> = {}): WorkMapView => ({
  source: 'plan', end: null, verdicts: 'read', counts: zero(), items: [], phases: [], notInPhase: [], epics, initiatives: [],
  doneWhen: [], beforePlan: null, runs: null, ...over,
});
const card = (answer: Extract<WorkMapRead, { state: 'card' }>['answer']): WorkMapRead => ({ state: 'card', answer, readAt: 1, plan: null });
const row = (over: Partial<GoalRow> = {}): GoalRow => ({ key: 'a', title: 'Readable session chats', done: 17, total: 22, percent: 77, ...over });

describe('goalRowsOf: the plan epics, in plan order, dropped ones out', () => {
  it('one row per epic in the order the plan gives, with the server figures and the one rounding', () => {
    const rows = goalRowsOf(view([epic('b', 17, 22), epic('a', 5, 5), epic('c', 0, 0)]));
    expect(rows).toEqual([
      { key: 'b', title: 'Epic b', done: 17, total: 22, percent: 77 },
      { key: 'a', title: 'Epic a', done: 5, total: 5, percent: 100 },
      { key: 'c', title: 'Epic c', done: 0, total: 0, percent: null },
    ]);
  });

  it('a dropped epic is not drawn', () => {
    expect(goalRowsOf(view([epic('a', 1, 2), epic('d', 3, 4, { dropped: true })])).map((r) => r.key)).toEqual(['a']);
  });

  it('100% only when done equals total', () => {
    expect(goalRowsOf(view([epic('a', 199, 200)]))[0]!.percent).toBe(99);
    expect(goalRowsOf(view([epic('a', 200, 200)]))[0]!.percent).toBe(100);
  });

  it('a programme with no plan (the runs fallback) has no goals, whatever epics it lists', () => {
    expect(goalRowsOf(view([epic('a', 1, 2)], { source: 'runs' }))).toEqual([]);
  });

  it('an ended plan and a declared-empty one still list their goals', () => {
    expect(goalRowsOf(view([epic('a', 1, 2)], { source: 'ended', end: { outcome: 'abandoned', why: null, at: 1 } }))).toHaveLength(1);
    expect(goalRowsOf(view([epic('a', 0, 0)], { source: 'declared-empty' }))).toHaveLength(1);
  });
});

describe('goalSectionOf: what the section draws for each state of the plan read', () => {
  it('keeps reading distinct from an older server with no work map', () => {
    expect(goalSectionOf({ state: 'reading' })).toEqual({ kind: 'quiet', why: 'reading' });
    expect(goalSectionOf({ state: 'absent' })).toEqual({ kind: 'quiet', why: 'absent' });
  });

  it('a view with goals: its rows', () => {
    expect(goalSectionOf(card(view([epic('a', 1, 2)])))).toEqual({ kind: 'rows', rows: [{ key: 'a', title: 'Epic a', done: 1, total: 2, percent: 50 }] });
  });

  it('keeps a plan without live goals distinct from the runs fallback without a plan', () => {
    expect(goalSectionOf(card(view([])))).toEqual({ kind: 'quiet', why: 'no-goals' });
    expect(goalSectionOf(card(view([epic('a', 1, 2, { dropped: true })])))).toEqual({ kind: 'quiet', why: 'no-goals' });
    expect(goalSectionOf(card(view([epic('a', 1, 2)], { source: 'runs' })))).toEqual({ kind: 'quiet', why: 'no-plan' });
  });

  it('a failed or unreadable read with no view held: the failed line', () => {
    expect(goalSectionOf(card({ readFailed: 'timeout', last: null }))).toEqual({ kind: 'failed' });
    expect(goalSectionOf(card({ readFailed: 'timeout' }))).toEqual({ kind: 'failed' });
    expect(goalSectionOf(card({ unreadable: 'run-unreadable', last: null }))).toEqual({ kind: 'failed' });
  });

  it('a failed or unreadable read over a held view: the held rows, as the Work map keeps its last view', () => {
    const held = view([epic('a', 1, 4)]);
    expect(goalSectionOf(card({ readFailed: 'timeout', last: held }))).toEqual({ kind: 'rows', rows: goalRowsOf(held) });
    expect(goalSectionOf(card({ unreadable: 'read-failed', last: held }))).toEqual({ kind: 'rows', rows: goalRowsOf(held) });
  });
});

describe('goalListOf: four rows, then See all to the Work map', () => {
  it('four rows or fewer: all of them, nothing more', () => {
    const rows = [row({ key: 'a' }), row({ key: 'b' }), row({ key: 'c' }), row({ key: 'd' })];
    expect(goalListOf(rows)).toEqual({ shown: rows, more: 0 });
  });

  it('thirty rows: the first four and twenty-six more', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row({ key: `k${i}` }));
    const list = goalListOf(rows);
    expect(list.shown.map((r) => r.key)).toEqual(['k0', 'k1', 'k2', 'k3']);
    expect(list.more).toBe(26);
  });

  it('the See all link says where it goes and how many goals there are, its visible words first', () => {
    expect(seeAllGoalsName(30)).toBe('See all 30 goals on the Work map');
  });
});

describe('the row words', () => {
  it('the percentage, or none yet with nothing to count', () => {
    expect(goalPercentWords(row())).toBe('77%');
    expect(goalPercentWords(row({ done: 0, total: 0, percent: null }))).toBe('none yet');
  });

  it('the counts on hover', () => {
    expect(goalCountsWords(row())).toBe('17 of 22 tickets done');
    expect(goalCountsWords(row({ done: 1, total: 1, percent: 100 }))).toBe('1 of 1 ticket done');
    expect(goalCountsWords(row({ done: 0, total: 0, percent: null }))).toBe('no tickets yet');
  });

  it('the accessible name: title, percentage and counts; or title and no tickets yet', () => {
    expect(goalRowName(row())).toBe('Readable session chats, 77%, 17 of 22 tickets done');
    expect(goalRowName(row({ done: 0, total: 0, percent: null }))).toBe('Readable session chats, no tickets yet');
  });

  it('the bar fill agrees with the percentage drawn beside it', () => {
    expect(goalFill(row())).toBe(0.77);
    expect(goalFill(row({ done: 0, total: 0, percent: null }))).toBe(0);
    expect(goalFill(row({ done: 5, total: 5, percent: 100 }))).toBe(1);
  });

  it('the list name and the failed line', () => {
    expect(goalsListLabel('Programme A')).toBe('Goals of Programme A');
    expect(GOALS_FAILED).toBe('The plan could not be read.');
  });
});
