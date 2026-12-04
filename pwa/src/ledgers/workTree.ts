// The Work map tree (desktop polish wave 234; spec 2026-12-03 §3.1 and §3.2). Ring L1: pure, no store, no component. The tab
// (`WorkMapTab.tsx`, L4) draws what these decide and decides nothing.
//
// THE JOIN. The plan read answers two parts: `work` (`WorkMapView`, decided on the server by `workMapOf`: every status, count,
// carry and finish) and `plan` (`PlanView`: an epic's state, project and waves, a ticket's checkpoint, project, Linear identifier
// and sync). Neither alone draws the tree, so `workTreeOf` joins them by key; it re-derives none of `workMapOf`'s facts. With no
// plan part every ticket is an "other" ticket and every plan fact is absent; nothing throws.
//
// THE LEVELS. Phases in order; each phase's epics in plan order (an epic the phase takes whole is listed even with no ticket of
// it there); each epic's checkpoints with the tickets of this row under them, then the epic's tickets with no checkpoint under
// "Other tickets". Tickets in no phase, and epics no row holds, sit under "Not in a phase". A plan with no phases lists its epics
// at the top level. A dropped ticket is never drawn. A checkpoint is drawn where its tickets are; one that holds no ticket is
// drawn once, under its epic's first row, so every checkpoint appears and none twice for nothing.
//
// WHERE IT OPENS (spec §3.2 "it opens where the work is"): finished phases and done or dropped epics start folded; the phase and
// epic holding a started ticket start open, and the first started ticket is the one scrolled to and marked running; everything
// else starts open. The operator's own folds override that per row (`isOpenRow`, over `workTreeFolds.ts`).
//
// THE FILTER: a state (All, Open, Started, Waiting on you, Failed) and a text over keys and titles of epics, checkpoints and
// tickets. It keeps the matching rows and every level above each; a parent with no match below it is hidden. All with no text
// is not a filter at all and answers the tree it was given, so a memo keyed on it holds.
import type { EpicView, PlanView, TicketView, WorkEpicView, WorkItemView, WorkMapView, WorkPhaseView, WorkStatus } from '../../../shared/plan';
import { WORK_COUNTED_GROUPS } from '../../../shared/plan';
import type { RunSummary } from '../../../shared/api';
import { runState, runStateWord } from '../fleet/runWords';
import { NO_EPIC, type StateFilter } from './workTreeWords';

/** What the screen knows of one run, from the runs frame or the closed waves read: its wave, the state word it draws, and the
 *  word its tone is keyed by (`STATE_TONE`: a run state, or "stuck"). */
export interface RunFact { readonly wave: number | null; readonly state: string; readonly word: string }

/** The run facts of this programme's runs as the screen holds them: the word is the run row's own (`runStateWord`), the tone's
 *  key "stuck" when the server set a verdict and the run's state otherwise (an unknown state reads `unknown`, `runState`). */
export function runFactsOf(slug: string, runs: readonly RunSummary[]): ReadonlyMap<number, RunFact> {
  const out = new Map<number, RunFact>();
  for (const r of runs) {
    if (r.program !== slug) continue;
    const stuck = r.stuck !== undefined && r.stuck !== null;
    out.set(r.id, { wave: r.wave, state: stuck ? 'stuck' : runState(r), word: runStateWord(r) });
  }
  return out;
}
/** One run pill on a ticket row. `word` and `state` are null for a run the screen holds no fact of. */
export interface RunPill { readonly runId: number; readonly wave: number | null; readonly word: string | null; readonly state: string | null }

export interface TreeTicket {
  readonly kind: 'ticket';
  readonly rowKey: string;
  readonly key: string;
  readonly item: WorkItemView;
  /** The plan's ticket, or null with no plan part. */
  readonly ticket: TicketView | null;
  /** The phase this row sits in, or null outside one. */
  readonly phaseKey: string | null;
  /** Carried out of this phase (`WorkPhaseView.carriedOut`): drawn "carried", with its status now. */
  readonly carriedOut: boolean;
  readonly started: boolean;
  readonly pills: readonly RunPill[];
}
export type TreeCheckpoint = WorkEpicView['checkpoints'][number];
export interface TreeGroup {
  readonly kind: 'checkpoint' | 'other';
  readonly rowKey: string;
  /** The checkpoint, or null for "Other tickets". */
  readonly checkpoint: TreeCheckpoint | null;
  readonly tickets: readonly TreeTicket[];
}
export interface TreeEpic {
  readonly kind: 'epic';
  readonly rowKey: string;
  /** Null for the group of tickets with no epic. */
  readonly key: string | null;
  readonly title: string;
  readonly work: WorkEpicView | null;
  readonly plan: EpicView | null;
  readonly groups: readonly TreeGroup[];
}
export interface TreePhase { readonly kind: 'phase'; readonly rowKey: string; readonly phase: WorkPhaseView; readonly epics: readonly TreeEpic[] }
export interface WorkTree {
  readonly phases: readonly TreePhase[];
  readonly notInPhase: readonly TreeEpic[];
  /** A plan with no phases: its epics at the top level. */
  readonly topEpics: readonly TreeEpic[];
}

/** The started set (spec §3.2): the statuses where work is under way or waits on someone now. */
export const STARTED_STATUSES = ['working', 'in-review', 'merging', 'queued', 'stuck', 'blocked', 'state-unknown', 'waiting-on-you'] as const satisfies readonly WorkStatus[];
const isStarted = (s: WorkStatus): boolean => (STARTED_STATUSES as readonly string[]).includes(s);

const EMPTY: WorkTree = { phases: [], notInPhase: [], topEpics: [] };
/** The row-key segment of the "Not in a phase" group and of a top-level epic. */
const NOT_IN = '~';
const TOP = '-';

function pillsOf(it: WorkItemView, runs: ReadonlyMap<number, RunFact>): RunPill[] {
  const out: RunPill[] = [];
  if (it.runId !== null) {
    const f = runs.get(it.runId);
    out.push({ runId: it.runId, wave: f?.wave ?? it.wave, word: f?.word ?? null, state: f?.state ?? null });
  }
  if (it.lastFailedRunId !== null && it.lastFailedRunId !== it.runId) {
    const f = runs.get(it.lastFailedRunId);
    out.push({ runId: it.lastFailedRunId, wave: f?.wave ?? null, word: f?.word ?? 'failed', state: f?.state ?? 'failed' });
  }
  return out;
}

interface Join {
  readonly byKey: ReadonlyMap<string, WorkItemView>;
  readonly planEpic: ReadonlyMap<string, EpicView>;
  readonly planTicket: ReadonlyMap<string, TicketView>;
  readonly runs: ReadonlyMap<number, RunFact>;
  /** Checkpoints (`epic\u0000cp`) that hold a ticket somewhere in the view. */
  readonly held: ReadonlySet<string>;
  /** Epics that have had their first row placed, for the rule on checkpoints with no ticket. */
  readonly placed: Set<string>;
}

const cpOf = (j: Join, it: WorkItemView, epic: WorkEpicView | null): string | null => {
  const k = j.planTicket.get(it.key)?.checkpoint ?? null;
  return k !== null && epic !== null && epic.checkpoints.some((c) => c.key === k) ? k : null;
};

/** One epic's row for a slice of its tickets (a phase's, the not-in-phase group's, or all of them). */
function epicRow(j: Join, seg: string, epicKey: string | null, title: string, work: WorkEpicView | null, items: readonly WorkItemView[],
  phaseKey: string | null, carried: ReadonlySet<string>): TreeEpic {
  const ek = epicKey ?? '';
  const first = epicKey !== null && !j.placed.has(epicKey);
  if (epicKey !== null) j.placed.add(epicKey);
  const ticketRow = (it: WorkItemView): TreeTicket => ({
    kind: 'ticket', rowKey: `ticket:${seg}:${it.key}`, key: it.key, item: it, ticket: j.planTicket.get(it.key) ?? null, phaseKey,
    carriedOut: carried.has(it.key), started: isStarted(it.status) && !carried.has(it.key), pills: pillsOf(it, j.runs),
  });
  const groups: TreeGroup[] = [];
  for (const c of work?.checkpoints ?? []) {
    const mine = items.filter((it) => cpOf(j, it, work) === c.key);
    if (mine.length > 0 || (first && !j.held.has(`${ek}\u0000${c.key}`))) {
      groups.push({ kind: 'checkpoint', rowKey: `cp:${seg}:${ek}:${c.key}`, checkpoint: c, tickets: mine.map(ticketRow) });
    }
  }
  const other = items.filter((it) => cpOf(j, it, work) === null);
  if (other.length > 0) groups.push({ kind: 'other', rowKey: `other:${seg}:${ek}`, checkpoint: null, tickets: other.map(ticketRow) });
  return { kind: 'epic', rowKey: `epic:${seg}:${ek}`, key: epicKey, title, work, plan: epicKey === null ? null : (j.planEpic.get(epicKey) ?? null), groups };
}

/** A slice of tickets grouped into epic rows, in the view's epic order, the tickets with no epic last; `extra` names epics to
 *  list even with no ticket in the slice (a phase's whole epics, or the epics no row holds). */
function epicRows(j: Join, view: WorkMapView, seg: string, keys: readonly string[], phaseKey: string | null,
  carried: ReadonlySet<string>, extra: ReadonlySet<string>): TreeEpic[] {
  const items = keys.map((k) => j.byKey.get(k)).filter((it): it is WorkItemView => it !== undefined && it.group !== 'dropped');
  const out: TreeEpic[] = [];
  for (const e of view.epics) {
    const mine = items.filter((it) => it.epic?.key === e.key);
    if (mine.length > 0 || extra.has(e.key)) out.push(epicRow(j, seg, e.key, e.title, e, mine, phaseKey, carried));
  }
  const known = new Set(view.epics.map((e) => e.key));
  const loose = items.filter((it) => it.epic === null || !known.has(it.epic.key));
  if (loose.length > 0) out.push(epicRow(j, seg, null, NO_EPIC, null, loose, phaseKey, carried));
  return out;
}

/** The tree (spec §3.2). The no-plan fallback (`source: 'runs'`) has none: the tab draws the runs list instead. */
export function workTreeOf(view: WorkMapView, plan: PlanView | null, runs: ReadonlyMap<number, RunFact>): WorkTree {
  if (view.source === 'runs') return EMPTY;
  const planEpic = new Map((plan?.epics ?? []).map((e) => [e.key, e]));
  const planTicket = new Map((plan?.epics ?? []).flatMap((e) => e.tickets.map((t) => [t.key, t] as const)));
  const byKey = new Map(view.items.map((i) => [i.key, i]));
  const held = new Set<string>();
  for (const it of view.items) {
    if (it.group === 'dropped' || it.epic === null) continue;
    const cp = planTicket.get(it.key)?.checkpoint;
    if (cp !== null && cp !== undefined) held.add(`${it.epic.key}\u0000${cp}`);
  }
  const j: Join = { byKey, planEpic, planTicket, runs, held, placed: new Set() };
  const none: ReadonlySet<string> = new Set();
  if (view.phases.length === 0) {
    const all = view.epics.map((e) => epicRow(j, TOP, e.key, e.title, e,
      e.items.map((k) => byKey.get(k)).filter((it): it is WorkItemView => it !== undefined && it.group !== 'dropped'), null, none));
    const loose = view.items.filter((it) => it.group !== 'dropped' && it.epic === null);
    return { phases: [], notInPhase: [], topEpics: loose.length > 0 ? [...all, epicRow(j, TOP, null, NO_EPIC, null, loose, null, none)] : all };
  }
  const phases = view.phases.map((p): TreePhase => ({
    kind: 'phase', rowKey: `phase:${p.key}`, phase: p,
    epics: epicRows(j, view, p.key, p.items, p.key, new Set(p.carriedOut), new Set(p.wholeEpics)),
  }));
  const unplaced = new Set(view.epics.filter((e) => !j.placed.has(e.key)).map((e) => e.key));
  return { phases, notInPhase: epicRows(j, view, NOT_IN, view.notInPhase, null, none, unplaced), topEpics: [] };
}

// ── Where it opens ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const epicHolds = (e: TreeEpic): boolean => e.groups.some((g) => g.tickets.some((t) => t.started));
/** Done or dropped: the plan's state when the plan part is there, else the work map's figures. */
const epicFinished = (e: TreeEpic): boolean =>
  e.plan !== null ? e.plan.state === 'done' || e.plan.state === 'dropped'
    : e.work !== null && (e.work.dropped || (e.work.total > 0 && e.work.done === e.work.total));

function* epicsOf(tree: WorkTree): Generator<TreeEpic> {
  for (const p of tree.phases) yield* p.epics;
  yield* tree.notInPhase;
  yield* tree.topEpics;
}

/** The tree's own rule for each folding row: phases and epics as the spec says; checkpoints and groups start open. */
export function initialOpen(tree: WorkTree): ReadonlyMap<string, boolean> {
  const open = new Map<string, boolean>();
  for (const p of tree.phases) open.set(p.rowKey, p.epics.some(epicHolds) || p.phase.finish === null);
  for (const e of epicsOf(tree)) {
    open.set(e.rowKey, epicHolds(e) || !epicFinished(e));
    for (const g of e.groups) open.set(g.rowKey, true);
  }
  return open;
}

/** The phases an epic row's tickets were carried into this phase from (spec §3.2's "carried from" line): each ticket's recorded
 *  `carriedFrom` in the phase it sits in, once per phase, in phase order (a phase dropped since, with no number, last by key).
 *  Empty outside a phase and where nothing was carried in. */
export function epicCarriedFrom(e: TreeEpic): { key: string; number: number | null }[] {
  const from = new Map<string, { key: string; number: number | null }>();
  for (const g of e.groups) {
    // A ticket outside every phase (`phaseKey` null) matches no phase of its own, so it adds nothing.
    for (const t of g.tickets) for (const f of t.item.phases.find((p) => p.key === t.phaseKey)?.carriedFrom ?? []) if (!from.has(f.key)) from.set(f.key, f);
  }
  return [...from.values()].sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.key.localeCompare(b.key));
}

/** The first started ticket in tree order: scrolled into view once on arrival and marked running. */
export function firstStarted(tree: WorkTree): string | null {
  for (const e of epicsOf(tree)) for (const g of e.groups) for (const t of g.tickets) if (t.started) return t.rowKey;
  return null;
}

/** Whether a row draws open: the operator's stored choice for it, else the tree's rule, else open (a row no rule names). */
export const isOpenRow = (rowKey: string, initial: ReadonlyMap<string, boolean>, stored: ReadonlyMap<string, boolean>): boolean =>
  stored.get(rowKey) ?? initial.get(rowKey) ?? true;

// ── The filter ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const ENDED: readonly WorkStatus[] = ['done', 'closed', 'dropped', 'left-open'];
const STATE_TEST: Readonly<Record<StateFilter, (it: WorkItemView) => boolean>> = {
  all: () => true,
  open: (it) => !ENDED.includes(it.status),
  started: (it) => isStarted(it.status),
  waiting: (it) => it.status === 'waiting-on-you',
  failed: (it) => it.status === 'failed' || (it.status === 'not-started' && it.lastFailedRunId !== null),
};

export interface TreeFilter { readonly state: StateFilter; readonly text: string }

/** The tree a filter keeps; `active` false for All with no text (the tree comes back as given), `empty` when nothing matches. */
export function filterTree(tree: WorkTree, filter: TreeFilter): { tree: WorkTree; active: boolean; empty: boolean } {
  const text = filter.text.trim().toLowerCase();
  if (filter.state === 'all' && text === '') return { tree, active: false, empty: false };
  const passes = STATE_TEST[filter.state];
  const says = (...words: (string | null | undefined)[]): boolean => text === '' || words.some((w) => w != null && w.toLowerCase().includes(text));
  const keepEpic = (e: TreeEpic): TreeEpic | null => {
    const epicSays = text !== '' && says(e.key, e.title);
    const groups: TreeGroup[] = [];
    for (const g of e.groups) {
      const groupSays = epicSays || (g.checkpoint !== null && text !== '' && says(g.checkpoint.key, g.checkpoint.title));
      const tickets = g.tickets.filter((t) => passes(t.item) && (groupSays || says(t.key, t.item.title)));
      // With All, a matching checkpoint keeps its row though it holds no ticket.
      if (tickets.length > 0 || (groupSays && filter.state === 'all' && g.tickets.length === 0)) groups.push({ ...g, tickets });
    }
    if (groups.length > 0) return { ...e, groups };
    return epicSays && filter.state === 'all' ? { ...e, groups: [] } : null;
  };
  const keep = (epics: readonly TreeEpic[]): TreeEpic[] => epics.map(keepEpic).filter((e): e is TreeEpic => e !== null);
  const phases = tree.phases.map((p) => ({ ...p, epics: keep(p.epics) })).filter((p) => p.epics.length > 0);
  const out: WorkTree = { phases, notInPhase: keep(tree.notInPhase), topEpics: keep(tree.topEpics) };
  return { tree: out, active: true, empty: out.phases.length === 0 && out.notInPhase.length === 0 && out.topEpics.length === 0 };
}

// ── The goals panel's figures ──────────────────────────────────────────────────────────────────────────────────────────────

/** The two bars (spec §3.1): Tickets is done over what the headline counts (`WORK_COUNTED_GROUPS`), so the bar agrees with it,
 *  plus an ended plan's left-open work, which the headline writes apart but the bar must still show, so a closed plan's bar is
 *  never all done (the old card's D-8806 `bar-shows-left-open`); null for the no-plan fallback, which counts runs. Checkpoints met
 *  sums the epics' own figures (dropped checkpoints are in neither already), a dropped epic's left out. */
export function progressOf(view: WorkMapView): { tickets: { done: number; total: number } | null; checkpoints: { met: number; total: number } } {
  const live = view.epics.filter((e) => !e.dropped);
  const counted = WORK_COUNTED_GROUPS.reduce((n, g) => n + view.counts[g], 0) + view.counts['left-open'];
  return {
    tickets: view.source === 'runs' ? null : { done: view.counts.done, total: counted },
    checkpoints: { met: live.reduce((n, e) => n + e.checkpointsMet, 0), total: live.reduce((n, e) => n + e.checkpointsTotal, 0) },
  };
}

/** "n projects": the distinct projects of the plan's epics and tickets, dropped ones left out; null with no plan part. */
export function projectCountOf(plan: PlanView | null): number | null {
  if (plan === null) return null;
  const projects = new Set<string>();
  for (const e of plan.epics) {
    if (e.state === 'dropped') continue;
    if (e.project !== '') projects.add(e.project);
    for (const t of e.tickets) if (t.state !== 'dropped' && t.project !== '') projects.add(t.project);
  }
  return projects.size;
}
