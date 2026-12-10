// The Work map tree's deciders (desktop polish wave 234; spec 2026-12-03 §3.1 and §3.2): the join of the plan read's two parts
// into tree rows (`workTreeOf`), where it opens (`initialOpen`, `firstStarted`), the filter (`filterTree`), the goals panel's two
// progress figures (`progressOf`) and its project count (`projectCountOf`). Pure: every case hands its own views. Neutral names
// only (`prog-a`, `Epic A`): the repository is public.
import { describe, expect, it } from 'vitest';
import {
  WORK_GROUPS, type CheckpointView, type EpicView, type PlanView, type TicketView, type WorkEpicView, type WorkGroup, type WorkItemView,
  type WorkMapView, type WorkPhaseView, type WorkStatus,
} from '../../shared/plan';
import {
  STARTED_STATUSES, epicCarriedFrom, filterTree, firstStarted, initialOpen, isOpenRow, progressOf, projectCountOf, runFactsOf, workTreeOf, type RunFact,
  type TreeEpic, type WorkTree,
} from '../src/ledgers/workTree';
import type { RunSummary } from '../../shared/api';

const zero = (over: Partial<Record<WorkGroup, number>> = {}): Record<WorkGroup, number> =>
  Object.fromEntries(WORK_GROUPS.map((g) => [g, over[g] ?? 0])) as Record<WorkGroup, number>;
const GROUP_OF: Record<WorkStatus, WorkGroup> = {
  dropped: 'dropped', closed: 'closed', done: 'done', 'done-unverified': 'held', 'left-open': 'left-open', 'waiting-on-you': 'waiting-on-you',
  stuck: 'held', blocked: 'held', working: 'in-progress', 'state-unknown': 'in-progress', 'in-review': 'in-progress', merging: 'in-progress',
  queued: 'in-progress', 'not-started': 'not-started', failed: 'failed',
};
const EA = { key: 'epic-a', title: 'Epic A' };
const EB = { key: 'epic-b', title: 'Epic B' };
const EC = { key: 'epic-c', title: 'Epic C' };
const item = (key: string, status: WorkStatus, over: Partial<WorkItemView> = {}): WorkItemView => ({
  key, title: `Ticket ${key}`, status, group: GROUP_OF[status], reason: null, epic: EA, phases: [], runId: null, wave: null, doneAt: null,
  itemIds: [], lastFailedRunId: null, ...over,
});
const at = (key: string, number: number) => ({ key, number, carriedTo: null, carriedFrom: [] });
const phase = (key: string, number: number, over: Partial<WorkPhaseView> = {}): WorkPhaseView => ({
  key, number, title: `Phase ${number}`, summary: '', finish: null, counts: zero(), carried: 0, carriedOut: [], wholeEpics: [], items: [], ...over,
});
const wepic = (e: { key: string; title: string }, over: Partial<WorkEpicView> = {}): WorkEpicView => ({
  ...e, done: 0, total: 0, url: null, dropped: false, checkpointsMet: 0, checkpointsTotal: 0, checkpoints: [], items: [], ...over,
});
const cpw = (key: string, state: 'open' | 'met' = 'open', metAt: number | null = null) =>
  ({ key, title: `Checkpoint ${key}`, kind: 'acceptance' as const, state, metAt, evidence: null, url: null });
const view = (over: Partial<WorkMapView> = {}): WorkMapView => ({
  source: 'plan', end: null, verdicts: 'read', counts: zero(), items: [], phases: [], notInPhase: [], epics: [], initiatives: [],
  doneWhen: [], beforePlan: null, runs: null, ...over,
});
const ticket = (key: string, over: Partial<TicketView> = {}): TicketView => ({
  key, kind: 'work', title: `Ticket ${key}`, project: 'project-a', checkpoint: null, source: 'plan' as TicketView['source'], state: 'open',
  runId: null, identifier: null, url: null, sync: 'none', syncWord: null, ...over,
});
const cpv = (key: string): CheckpointView => ({ key, title: `Checkpoint ${key}`, kind: 'acceptance', state: 'open', proves: [], metAt: null, evidence: null, url: null, sync: 'none', syncWord: null });
const pepic = (e: { key: string; title: string }, over: Partial<EpicView> = {}): EpicView => ({
  ...e, summary: '', project: 'project-a', waves: [], state: 'active', url: null, sync: 'none', syncWord: null, checkpoints: [], tickets: [], ...over,
});
const plan = (epics: EpicView[]): PlanView => ({ program: 'prog-a', planned: true, initiatives: [], epics, doneWhen: [] });
const NO_RUNS: ReadonlyMap<number, RunFact> = new Map();

/** Three phases: phase 1 finished (t-1 done), phase 2 holds t-2 working under checkpoint c-1 of epic A and t-3 carried on to
 *  phase 3; phase 3 holds t-3 and t-4 of epic B. t-5 is in no phase. Epic C holds nothing and no phase takes it. */
function phased(): { work: WorkMapView; plan: PlanView } {
  const items = [
    item('t-1', 'done', { phases: [at('p1', 1)], doneAt: 1 }),
    item('t-2', 'working', { runId: 12, wave: 4, phases: [at('p2', 2)] }),
    item('t-3', 'not-started', { epic: EB, lastFailedRunId: 9, phases: [{ ...at('p2', 2), carriedTo: { key: 'p3', number: 3 } }, { ...at('p3', 3), carriedFrom: [{ key: 'p2', number: 2 }] }] }),
    item('t-4', 'waiting-on-you', { epic: EB, itemIds: [7], phases: [at('p3', 3)] }),
    item('t-5', 'not-started', { epic: EA }),
    item('t-6', 'dropped', { epic: EA, phases: [at('p2', 2)] }),
  ];
  const work = view({
    counts: zero({ done: 1, 'in-progress': 1, 'waiting-on-you': 1, 'not-started': 2, dropped: 1 }),
    items,
    phases: [
      phase('p1', 1, { finish: { at: 1 }, counts: zero({ done: 1 }), items: ['t-1'] }),
      phase('p2', 2, { counts: zero({ 'in-progress': 1 }), carried: 1, carriedOut: ['t-3'], items: ['t-2', 't-3', 't-6'] }),
      phase('p3', 3, { counts: zero({ 'waiting-on-you': 1, 'not-started': 1 }), items: ['t-3', 't-4'] }),
    ],
    notInPhase: ['t-5'],
    epics: [
      wepic(EA, { done: 1, total: 3, checkpointsMet: 1, checkpointsTotal: 2, checkpoints: [cpw('c-1'), cpw('c-2', 'met', 5)], items: ['t-1', 't-2', 't-5', 't-6'] }),
      wepic(EB, { done: 0, total: 2, items: ['t-3', 't-4'] }),
      wepic(EC, {}),
    ],
  });
  const p = plan([
    pepic(EA, { project: 'project-a', checkpoints: [cpv('c-1'), cpv('c-2')], tickets: [ticket('t-1', { checkpoint: 'c-2' }), ticket('t-2', { checkpoint: 'c-1', identifier: 'ABC-12' }), ticket('t-5'), ticket('t-6')] }),
    pepic(EB, { project: 'project-b', waves: [4, 5], tickets: [ticket('t-3', { project: 'project-b' }), ticket('t-4', { project: 'project-c' })] }),
    pepic(EC, { project: 'project-a' }),
  ]);
  return { work, plan: p };
}

const keysOf = (e: TreeEpic) => e.groups.map((g) => [g.kind === 'checkpoint' ? g.checkpoint!.key : 'other', g.tickets.map((t) => t.key)]);

describe('workTreeOf: the join of the plan and the work map', () => {
  it('phases in order, each phase\'s epics in plan order, each epic\'s checkpoints with their tickets, then other tickets', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    expect(tree.phases.map((ph) => ph.phase.key)).toEqual(['p1', 'p2', 'p3']);
    expect(tree.phases.map((ph) => ph.epics.map((e) => e.key))).toEqual([['epic-a'], ['epic-a', 'epic-b'], ['epic-b']]);
    // c-2 (met) holds t-1 in phase 1; c-1 holds t-2 in phase 2; the dropped t-6 is never drawn.
    expect(keysOf(tree.phases[0]!.epics[0]!)).toEqual([['c-2', ['t-1']]]);
    expect(keysOf(tree.phases[1]!.epics[0]!)).toEqual([['c-1', ['t-2']]]);
    expect(keysOf(tree.phases[1]!.epics[1]!)).toEqual([['other', ['t-3']]]);
    expect(tree.phases[1]!.epics[1]!.groups[0]!.tickets[0]!.carriedOut).toBe(true);
    expect(tree.phases[2]!.epics[0]!.groups[0]!.tickets.map((t) => [t.key, t.carriedOut])).toEqual([['t-3', false], ['t-4', false]]);
  });

  it('tickets in no phase, and epics no phase holds, sit under Not in a phase', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    expect(tree.notInPhase.map((e) => e.key)).toEqual(['epic-a', 'epic-c']);
    expect(keysOf(tree.notInPhase[0]!)).toEqual([['other', ['t-5']]]);
    // An epic with no tickets keeps its row and has no Other tickets group.
    expect(tree.notInPhase[1]!.groups).toEqual([]);
    expect(tree.notInPhase[1]!.work?.total).toBe(0);
    expect(tree.topEpics).toEqual([]);
  });

  it('carries the plan\'s facts onto the rows: epic state, project and waves, ticket project, identifier and checkpoint', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    const b = tree.phases[2]!.epics[0]!;
    expect([b.plan?.project, b.plan?.waves, b.plan?.state]).toEqual(['project-b', [4, 5], 'active']);
    expect(b.groups[0]!.tickets.map((t) => t.ticket?.project)).toEqual(['project-b', 'project-c']);
    expect(tree.phases[1]!.epics[0]!.groups[0]!.tickets[0]!.ticket?.identifier).toBe('ABC-12');
  });

  it('a checkpoint that holds no ticket is drawn once, under the epic\'s first row', () => {
    const { work, plan: p } = phased();
    const noTickets = { ...work, epics: work.epics.map((e) => (e.key === 'epic-b' ? { ...e, checkpoints: [cpw('c-9')], checkpointsTotal: 1 } : e)) };
    const tree = workTreeOf(noTickets, p, NO_RUNS);
    expect(keysOf(tree.phases[1]!.epics[1]!)).toEqual([['c-9', []], ['other', ['t-3']]]);
    expect(keysOf(tree.phases[2]!.epics[0]!)).toEqual([['other', ['t-3', 't-4']]]);
  });

  it('a plan with no phases draws its epics as the top level, each with all its tickets', () => {
    const { work, plan: p } = phased();
    const flat = { ...work, phases: [], notInPhase: [] };
    const tree = workTreeOf(flat, p, NO_RUNS);
    expect(tree.phases).toEqual([]);
    expect(tree.notInPhase).toEqual([]);
    expect(tree.topEpics.map((e) => e.key)).toEqual(['epic-a', 'epic-b', 'epic-c']);
    expect(keysOf(tree.topEpics[0]!)).toEqual([['c-1', ['t-2']], ['c-2', ['t-1']], ['other', ['t-5']]]);
  });

  it('with no plan part (an older server\'s plan read) every ticket is an other ticket, and nothing throws', () => {
    const { work } = phased();
    const tree = workTreeOf(work, null, NO_RUNS);
    expect(keysOf(tree.phases[1]!.epics[0]!)).toEqual([['c-1', []], ['other', ['t-2']]].slice(1));
    expect(tree.phases[1]!.epics[0]!.plan).toBeNull();
  });

  it('a ticket with no epic sits in a group of its own at the end of its phase', () => {
    const w = view({ items: [item('t-1', 'working', { epic: null, phases: [at('p1', 1)] })], phases: [phase('p1', 1, { items: ['t-1'] })] });
    const tree = workTreeOf(w, null, NO_RUNS);
    expect(tree.phases[0]!.epics.map((e) => [e.key, e.title])).toEqual([[null, 'No epic']]);
  });

  it('the no-plan fallback has no tree', () => {
    const tree = workTreeOf(view({ source: 'runs', runs: { items: [item('r-1', 'done', { epic: null })], waves: null } }), null, NO_RUNS);
    expect(tree).toEqual({ phases: [], notInPhase: [], topEpics: [] });
    // Even a fallback that carries items and epics draws no tree: the tab draws the runs list instead.
    const full = view({ source: 'runs', items: [item('t-1', 'working')], epics: [wepic(EA, { total: 1, items: ['t-1'] })],
      runs: { items: [item('r-1', 'done', { epic: null })], waves: null } });
    expect(workTreeOf(full, null, NO_RUNS)).toEqual({ phases: [], notInPhase: [], topEpics: [] });
  });

  it('every row has a key of its own', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    const keys = [...rowsOf(tree)];
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain('phase:p2');
    expect(keys).toContain('epic:p2:epic-b');
    expect(keys).toContain('epic:~:epic-c');
    expect(keys).toContain('cp:p2:epic-a:c-1');
    expect(keys).toContain('other:p3:epic-b');
    expect(keys).toContain('ticket:p2:t-3');
    expect(keys).toContain('ticket:p3:t-3');
  });
});

function* rowsOf(tree: WorkTree): Generator<string> {
  const epic = function* (e: TreeEpic): Generator<string> {
    yield e.rowKey;
    for (const g of e.groups) { yield g.rowKey; for (const t of g.tickets) yield t.rowKey; }
  };
  for (const p of tree.phases) { yield p.rowKey; for (const e of p.epics) yield* epic(e); }
  for (const e of tree.notInPhase) yield* epic(e);
  for (const e of tree.topEpics) yield* epic(e);
}

describe('where an epic was carried from (spec §3.2, review 4952 C4)', () => {
  it('an epic row in a phase names the phases its tickets there were carried from, in phase order, once each; elsewhere none', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    const inPhase = (k: string, e: string) => tree.phases.find((ph) => ph.phase.key === k)!.epics.find((x) => x.key === e)!;
    expect(epicCarriedFrom(inPhase('p3', 'epic-b'))).toEqual([{ key: 'p2', number: 2 }]);
    expect(epicCarriedFrom(inPhase('p2', 'epic-b'))).toEqual([]);
    expect(epicCarriedFrom(inPhase('p2', 'epic-a'))).toEqual([]);
    expect(epicCarriedFrom(tree.notInPhase[0]!)).toEqual([]);
    // Two tickets carried in from two phases, one of them twice: each phase once, by number.
    const w: WorkMapView = {
      ...work,
      items: [...work.items,
        item('t-7', 'not-started', { epic: EB, phases: [{ ...at('p3', 3), carriedFrom: [{ key: 'p2', number: 2 }, { key: 'p1', number: 1 }] }] })],
      phases: work.phases.map((ph) => (ph.key === 'p3' ? { ...ph, items: [...ph.items, 't-7'] } : ph)),
      epics: work.epics.map((e) => (e.key === EB.key ? { ...e, items: [...e.items, 't-7'] } : e)),
    };
    const pl: PlanView = { ...p, epics: p.epics.map((e) => (e.key === EB.key ? { ...e, tickets: [...e.tickets, ticket('t-7')] } : e)) };
    const t2 = workTreeOf(w, pl, NO_RUNS);
    expect(epicCarriedFrom(t2.phases[2]!.epics.find((x) => x.key === 'epic-b')!)).toEqual([{ key: 'p1', number: 1 }, { key: 'p2', number: 2 }]);
  });
});

describe('the run pills', () => {
  it('a ticket with no run has no pill', () => {
    const { work, plan: p } = phased();
    expect(workTreeOf(work, p, NO_RUNS).phases[2]!.epics[0]!.groups[0]!.tickets[1]!.pills).toEqual([]);
  });

  it('one pill for the current run and one for the last failed run, each toned by the run\'s state when the runs name it', () => {
    const { work, plan: p } = phased();
    const runs = new Map<number, RunFact>([[12, { wave: 4, state: 'working', word: 'working' }], [9, { wave: 3, state: 'failed', word: 'failed' }]]);
    const tree = workTreeOf(work, p, runs);
    expect(tree.phases[1]!.epics[0]!.groups[0]!.tickets[0]!.pills).toEqual([{ runId: 12, wave: 4, word: 'working', state: 'working' }]);
    expect(tree.phases[1]!.epics[1]!.groups[0]!.tickets[0]!.pills).toEqual([{ runId: 9, wave: 3, word: 'failed', state: 'failed' }]);
  });

  it('a run the frames do not name keeps the ticket\'s own wave and no state word; a last failed run reads failed', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    expect(tree.phases[1]!.epics[0]!.groups[0]!.tickets[0]!.pills).toEqual([{ runId: 12, wave: 4, word: null, state: null }]);
    expect(tree.phases[1]!.epics[1]!.groups[0]!.tickets[0]!.pills).toEqual([{ runId: 9, wave: null, word: 'failed', state: 'failed' }]);
  });

  it('a current run that is also the last failed run draws one pill', () => {
    const w = view({ items: [item('t-1', 'failed', { runId: 3, lastFailedRunId: 3 })], epics: [wepic(EA, { items: ['t-1'] })] });
    expect(workTreeOf(w, null, NO_RUNS).topEpics[0]!.groups[0]!.tickets[0]!.pills.map((x) => x.runId)).toEqual([3]);
  });

  it('the run facts are this programme\'s runs only: the row\'s own word, toned stuck when a verdict stands, else by the state', () => {
    const run = (id: number, over: Partial<RunSummary>): RunSummary =>
      ({ id, program: 'prog-a', programTitle: 'Prog A', wave: id, waveOf: null, project: 'project-a', state: 'working', kind: 'work', ...over }) as RunSummary;
    const facts = runFactsOf('prog-a', [
      run(1, {}),
      run(2, { stuck: { reason: 'silent', since: 1 } as unknown as RunSummary['stuck'] }),
      run(3, { state: 'not-a-state' as RunSummary['state'] }),
      run(4, { program: 'prog-b' }),
    ]);
    expect([...facts.keys()]).toEqual([1, 2, 3]);
    expect(facts.get(1)).toEqual({ wave: 1, state: 'working', word: 'working' });
    expect(facts.get(2)).toEqual({ wave: 2, state: 'stuck', word: 'stuck' });
    expect(facts.get(3)?.state).toBe('unknown');
  });
});

describe('where the tree opens', () => {
  it('finished phases and done or dropped epics start folded; the phase and epic holding a started ticket start open', () => {
    const { work, plan: p } = phased();
    const done = { ...p, epics: p.epics.map((e) => (e.key === 'epic-c' ? { ...e, state: 'done' as const } : e)) };
    const tree = workTreeOf(work, done, NO_RUNS);
    const open = initialOpen(tree);
    expect(open.get('phase:p1')).toBe(false);
    expect(open.get('phase:p2')).toBe(true);
    expect(open.get('phase:p3')).toBe(true);
    expect(open.get('epic:p2:epic-a')).toBe(true);
    expect(open.get('epic:~:epic-c')).toBe(false);
    expect(open.get('cp:p2:epic-a:c-1')).toBe(true);
  });

  it('a dropped epic starts folded, and an epic all of whose counted tickets are done does too when the plan part is absent', () => {
    const { work } = phased();
    const w = { ...work, epics: work.epics.map((e) => (e.key === 'epic-b' ? { ...e, dropped: true } : e.key === 'epic-a' ? { ...e, done: 3, total: 3 } : e)) };
    const open = initialOpen(workTreeOf(w, null, NO_RUNS));
    expect(open.get('epic:p2:epic-b')).toBe(false);
    expect(open.get('epic:~:epic-a')).toBe(false);
    // A dropped epic's row that holds a started ticket (t-4, waiting on you) still opens.
    expect(open.get('epic:p3:epic-b')).toBe(true);
    // ...unless it holds a started ticket in that row.
    expect(open.get('epic:p2:epic-a')).toBe(true);
  });

  it('the first started ticket, in tree order, is the one scrolled to and marked running', () => {
    const { work, plan: p } = phased();
    expect(firstStarted(workTreeOf(work, p, NO_RUNS))).toBe('ticket:p2:t-2');
    const calm = { ...work, items: work.items.map((i) => (i.key === 't-2' ? { ...i, status: 'not-started' as const, group: 'not-started' as const } : i)) };
    // t-4 is waiting on you: a started status (spec 3.2's started set includes it).
    expect(firstStarted(workTreeOf(calm, p, NO_RUNS))).toBe('ticket:p3:t-4');
    expect(STARTED_STATUSES).toEqual(['working', 'in-review', 'merging', 'queued', 'stuck', 'blocked', 'state-unknown', 'waiting-on-you']);
  });

  it('a finished phase holding a started ticket opens; an unfinished phase with nothing started opens too', () => {
    const { work, plan: p } = phased();
    const status = (key: string, s: WorkStatus) => ({ ...work, items: work.items.map((i) => (i.key === key ? { ...i, status: s, group: GROUP_OF[s] } : i)) });
    expect(initialOpen(workTreeOf(status('t-1', 'working'), p, NO_RUNS)).get('phase:p1')).toBe(true);
    // Phase 3 is unfinished; with t-4 no longer waiting on you nothing in it is started, and it still opens.
    expect(initialOpen(workTreeOf(status('t-4', 'not-started'), p, NO_RUNS)).get('phase:p3')).toBe(true);
  });

  it('an epic the plan marks dropped starts folded, as a done one does', () => {
    const { work, plan: p } = phased();
    const dropped = { ...p, epics: p.epics.map((e) => (e.key === 'epic-c' ? { ...e, state: 'dropped' as const } : e)) };
    expect(initialOpen(workTreeOf(work, dropped, NO_RUNS)).get('epic:~:epic-c')).toBe(false);
  });

  it('a started ticket carried on to a later phase is started only there: its earlier row is not marked or scrolled to', () => {
    const { work, plan: p } = phased();
    // t-3 is working now and carried from phase 2 to phase 3; t-2 is no longer started, so t-3's rows are the only started ones.
    const w = { ...work, items: work.items.map((i) => (i.key === 't-3' ? { ...i, status: 'working' as const, group: 'in-progress' as const }
      : i.key === 't-2' ? { ...i, status: 'not-started' as const, group: 'not-started' as const } : i)) };
    const tree = workTreeOf(w, p, NO_RUNS);
    const t3 = (ph: number) => tree.phases[ph]!.epics.find((e) => e.key === 'epic-b')!.groups.flatMap((g) => g.tickets).find((t) => t.key === 't-3')!;
    expect(t3(1).started).toBe(false);
    expect(t3(2).started).toBe(true);
    expect(firstStarted(tree)).toBe('ticket:p3:t-3');
  });

  it('a stored choice overrides the tree\'s own rule per row; a stored row the tree no longer holds is never asked for', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    const initial = initialOpen(tree);
    const stored = new Map([['phase:p1', true], ['phase:gone', false]]);
    expect(isOpenRow('phase:p1', initial, stored)).toBe(true);
    expect(isOpenRow('phase:p2', initial, stored)).toBe(true);
    expect(isOpenRow('epic:~:epic-c', initial, new Map([['epic:~:epic-c', true]]))).toBe(true);
    // A row no rule names (a new one) starts open.
    expect(isOpenRow('cp:new', initial, stored)).toBe(true);
  });
});

describe('the filter', () => {
  const tickets = (tree: WorkTree): string[] => [...rowsOf(tree)].filter((k) => k.startsWith('ticket:'));

  it('All with no text changes nothing and is not active', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    const f = filterTree(tree, { state: 'all', text: '' });
    expect(f).toEqual({ tree, active: false, empty: false });
    expect(f.tree).toBe(tree);
    expect(filterTree(tree, { state: 'all', text: '   ' }).active).toBe(false);
  });

  it('Open, Started, Waiting on you and Failed each keep their tickets and every level above them', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    expect(tickets(filterTree(tree, { state: 'open', text: '' }).tree)).toEqual(['ticket:p2:t-2', 'ticket:p2:t-3', 'ticket:p3:t-3', 'ticket:p3:t-4', 'ticket:~:t-5']);
    expect(tickets(filterTree(tree, { state: 'started', text: '' }).tree)).toEqual(['ticket:p2:t-2', 'ticket:p3:t-4']);
    expect(tickets(filterTree(tree, { state: 'waiting', text: '' }).tree)).toEqual(['ticket:p3:t-4']);
    // Failed: not started with a last failed run (t-3), in each phase that holds it.
    const failed = filterTree(tree, { state: 'failed', text: '' }).tree;
    expect(tickets(failed)).toEqual(['ticket:p2:t-3', 'ticket:p3:t-3']);
    // A parent with no match below it is hidden.
    expect(failed.phases.map((ph) => ph.phase.key)).toEqual(['p2', 'p3']);
    expect(failed.notInPhase).toEqual([]);
  });

  it('Failed keeps a failed ticket as well as a not-started one with a failed run, and Open drops a closed and a left-open ticket as it drops a done one (review 4952 F6)', () => {
    const { work, plan: p } = phased();
    const extra = [
      item('t-7', 'failed', { epic: EB, phases: [at('p3', 3)] }),
      item('t-8', 'closed', { epic: EB, phases: [at('p3', 3)] }),
      item('t-9', 'left-open', { epic: EB, phases: [at('p3', 3)] }),
    ];
    const w: WorkMapView = {
      ...work,
      items: [...work.items, ...extra],
      phases: work.phases.map((ph) => (ph.key === 'p3' ? { ...ph, items: [...ph.items, 't-7', 't-8', 't-9'] } : ph)),
      epics: work.epics.map((e) => (e.key === EB.key ? { ...e, items: [...e.items, 't-7', 't-8', 't-9'] } : e)),
    };
    const pl: PlanView = { ...p, epics: p.epics.map((e) => (e.key === EB.key ? { ...e, tickets: [...e.tickets, ticket('t-7'), ticket('t-8'), ticket('t-9')] } : e)) };
    const tree = workTreeOf(w, pl, NO_RUNS);
    expect(tickets(tree)).toEqual(expect.arrayContaining(['ticket:p3:t-7', 'ticket:p3:t-8', 'ticket:p3:t-9']));
    expect(tickets(filterTree(tree, { state: 'failed', text: '' }).tree)).toEqual(['ticket:p2:t-3', 'ticket:p3:t-3', 'ticket:p3:t-7']);
    const open = tickets(filterTree(tree, { state: 'open', text: '' }).tree);
    expect(open).toEqual(['ticket:p2:t-2', 'ticket:p2:t-3', 'ticket:p3:t-3', 'ticket:p3:t-4', 'ticket:p3:t-7', 'ticket:~:t-5']);
    expect(open).not.toContain('ticket:p3:t-8');
    expect(open).not.toContain('ticket:p3:t-9');
  });

  it('text matches keys and titles of epics, checkpoints and tickets, case-insensitively', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf(work, p, NO_RUNS);
    expect(tickets(filterTree(tree, { state: 'all', text: 'T-4' }).tree)).toEqual(['ticket:p3:t-4']);
    expect(tickets(filterTree(tree, { state: 'all', text: 'ticket t-5' }).tree)).toEqual(['ticket:~:t-5']);
    // A matching checkpoint keeps its tickets; a matching epic keeps its whole row, an empty one included.
    expect(tickets(filterTree(tree, { state: 'all', text: 'checkpoint c-1' }).tree)).toEqual(['ticket:p2:t-2']);
    const epicC = filterTree(tree, { state: 'all', text: 'epic c' });
    expect(epicC.tree.notInPhase.map((e) => e.key)).toEqual(['epic-c']);
    expect(epicC.empty).toBe(false);
    // The text and a state filter together keep only what passes both.
    expect(tickets(filterTree(tree, { state: 'started', text: 'epic b' }).tree)).toEqual(['ticket:p3:t-4']);
  });

  it('with All, a checkpoint that holds no ticket keeps its row when its title matches; a state filter drops it', () => {
    const { work, plan: p } = phased();
    const w = { ...work, epics: work.epics.map((e) => (e.key === 'epic-a' ? { ...e, checkpoints: [...e.checkpoints, cpw('c-3')] } : e)) };
    const pl = { ...p, epics: p.epics.map((e) => (e.key === 'epic-a' ? { ...e, checkpoints: [...e.checkpoints, cpv('c-3')] } : e)) };
    const tree = workTreeOf(w, pl, NO_RUNS);
    const kept = filterTree(tree, { state: 'all', text: 'checkpoint c-3' });
    const groups = [...kept.tree.phases.flatMap((ph) => ph.epics), ...kept.tree.notInPhase].flatMap((e) => e.groups);
    expect(groups.map((g) => [g.checkpoint?.key, g.tickets.length])).toEqual([['c-3', 0]]);
    expect(kept.empty).toBe(false);
    expect(filterTree(tree, { state: 'open', text: 'checkpoint c-3' }).empty).toBe(true);
  });

  it('nothing matching reads as empty', () => {
    const { work, plan: p } = phased();
    const f = filterTree(workTreeOf(work, p, NO_RUNS), { state: 'all', text: 'no such thing' });
    expect(f.active).toBe(true);
    expect(f.empty).toBe(true);
    expect(f.tree).toEqual({ phases: [], notInPhase: [], topEpics: [] });
  });

  it('a top-level epic tree filters the same way', () => {
    const { work, plan: p } = phased();
    const tree = workTreeOf({ ...work, phases: [], notInPhase: [] }, p, NO_RUNS);
    expect(filterTree(tree, { state: 'waiting', text: '' }).tree.topEpics.map((e) => e.key)).toEqual(['epic-b']);
  });
});

describe('the goals panel\'s figures', () => {
  it('Tickets counts what the headline counts; Checkpoints met sums the epics, a dropped epic\'s left out', () => {
    const { work } = phased();
    expect(progressOf(work)).toEqual({ tickets: { done: 1, total: 5 }, checkpoints: { met: 1, total: 2 } });
    const dropped = { ...work, epics: [...work.epics, wepic({ key: 'epic-d', title: 'Epic D' }, { dropped: true, checkpointsMet: 1, checkpointsTotal: 4 })] };
    expect(progressOf(dropped).checkpoints).toEqual({ met: 1, total: 2 });
  });

  it('an ended plan\'s left-open work is in the Tickets total, so a closed plan\'s bar is never all done (D-8806)', () => {
    const ended = view({ source: 'ended', end: { outcome: 'abandoned', why: null, at: 1 }, counts: zero({ done: 1, 'left-open': 2, closed: 4, dropped: 3 }) });
    expect(progressOf(ended).tickets).toEqual({ done: 1, total: 3 });
  });

  it('the no-plan fallback has no Tickets figure', () => {
    expect(progressOf(view({ source: 'runs', counts: zero({ done: 38 }) })).tickets).toBeNull();
  });

  it('the project count is the distinct projects of the plan\'s epics and tickets, dropped ones left out', () => {
    const { plan: p } = phased();
    expect(projectCountOf(p)).toBe(3);
    const withDropped = plan([...p.epics, pepic({ key: 'epic-d', title: 'D' }, { project: 'project-z', state: 'dropped' })]);
    expect(projectCountOf(withDropped)).toBe(3);
    // A dropped ticket's project is left out too, though its epic is live.
    const droppedTicket = plan(p.epics.map((e) => (e.key === 'epic-a' ? { ...e, tickets: [...e.tickets, ticket('t-9', { project: 'project-z', state: 'dropped' })] } : e)));
    expect(projectCountOf(droppedTicket)).toBe(3);
    expect(projectCountOf(null)).toBeNull();
  });
});
