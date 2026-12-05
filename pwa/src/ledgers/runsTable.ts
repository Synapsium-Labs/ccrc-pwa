// The Runs panel's deciders (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §3). Ring L1: pure, no store, no
// component, no clock of its own.
//
// THE ORDER AND THE NESTING. Live rows newest first by run id (the order runs are opened); each work run's reviews beneath it,
// newest first. A review whose work run is not in the same list (closed, another programme's, or never named) stands as its own
// row at its place and names the run it reviews, so nothing is dropped. Finished rows are the closed runs `find` answered, newest
// close first, their reviews nested the same way; the fold starts open only when no run is live.
//
// EACH ROW'S FACTS, each from its one existing reader, or absent with the reason. No read carries a run's ticket (it is joined
// from the plan read: each ticket's current run and last failed run, `runTicketsOf`), a live branch tip (the hand-off commit is drawn, and called that), or, for a closed run, its items, rounds
// or hand-off commit (`find` is a slim read): those say so in their title rather than reading as zero.
import type { RunHit, RunSignals, RunSummary, SuiteWord } from '../../../shared/api';
import type { WorkMapView } from '../../../shared/plan';
import { closeWords } from '../fleet/closeWords';
import { reviewCapOf } from '../fleet/reviewCapWords';
import {
  RUN_WORD, crossingNote, itemTallyLabel, itemTallyTitle, runItems, runKindChip, runLastMove, runState, runStateWord, runWaitLine,
  type CrossingNote,
} from '../fleet/runWords';
import {
  ABSENT, CLOSED_ABSENT_TITLE, NO_TICKET_TITLE, SUITE_NONE_TITLE, SUITE_UNREAD_TITLE, roundsWords, suiteWords,
} from './runsClaimsWords';
import { toneOf, type Tone } from './stateTone';
import { heldViewOf, type WorkMapRead } from './workRead';

/** A row's run: a live one as the runs frame has it, or a closed one as `find` answered it. */
export type TableRun = { readonly live: true; readonly run: RunSummary } | { readonly live: false; readonly run: RunHit };

export interface TableRow {
  readonly row: TableRun;
  /** A review drawn beneath the work run it reviews. */
  readonly nested: boolean;
  /** A review standing alone: the run it reviews, which the row links; null on every other row. */
  readonly reviewsAlone: number | null;
}

export interface RunsTable {
  readonly live: readonly TableRow[];
  readonly finished: readonly TableRow[];
  readonly finishedStartsOpen: boolean;
}

type Nestable = { id: number; kind?: RunSummary['kind']; reviews?: number | null };

function nest<T extends Nestable>(runs: readonly T[], order: (a: T, b: T) => number): { run: T; nested: boolean; reviewsAlone: number | null }[] {
  const reviews = runs.filter((r) => r.kind === 'review');
  const parentIds = new Set(runs.filter((r) => r.kind !== 'review').map((r) => r.id));
  const top = runs.filter((r) => r.kind !== 'review' || r.reviews == null || !parentIds.has(r.reviews)).sort(order);
  const out: { run: T; nested: boolean; reviewsAlone: number | null }[] = [];
  for (const t of top) {
    out.push({ run: t, nested: false, reviewsAlone: t.kind === 'review' ? t.reviews ?? null : null });
    if (t.kind === 'review') continue;
    for (const r of reviews.filter((x) => x.reviews === t.id).sort((a, b) => b.id - a.id)) out.push({ run: r, nested: true, reviewsAlone: null });
  }
  return out;
}

export function runsTableOf(open: readonly RunSummary[], closed: readonly RunHit[]): RunsTable {
  const liveRows = nest(open, (a, b) => b.id - a.id)
    .map(({ run, nested, reviewsAlone }) => ({ row: { live: true as const, run }, nested, reviewsAlone }));
  const finished = nest(closed, (a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0) || b.id - a.id)
    .map(({ run, nested, reviewsAlone }) => ({ row: { live: false as const, run }, nested, reviewsAlone }));
  return { live: liveRows, finished, finishedStartsOpen: open.length === 0 };
}

/** One ticket a run worked, and its epic when the plan names one. */
export interface RunTicket { readonly key: string; readonly epic: string | null }

/** The plan read's run-to-ticket join (no read carries a run's ticket): each run to the tickets whose current run or last
 *  failed run it is, in plan order, each once. The no-plan fallback's rows are runs, not tickets, so it joins nothing. */
export function ticketsByRun(view: WorkMapView | null): ReadonlyMap<number, readonly RunTicket[]> {
  const out = new Map<number, RunTicket[]>();
  if (view === null || view.source === 'runs') return out;
  for (const item of view.items) {
    for (const runId of new Set([item.runId, item.lastFailedRunId])) {
      if (runId === null) continue;
      const list = out.get(runId) ?? [];
      if (!list.some((t) => t.key === item.key)) list.push({ key: item.key, epic: item.epic?.key ?? null });
      out.set(runId, list);
    }
  }
  return out;
}

/** Why a run's Ticket cell is a dash (review 5045 F8): the plan not read yet, a server that sends no plan read, a read that failed
 *  with no view held, a programme with no plan, or a plan that names no ticket for this run (`none`). */
export type TicketWhy = keyof typeof NO_TICKET_TITLE;

/** The tab's tickets: each run's, and why a run with none has none. */
export interface RunTickets {
  readonly byRun: ReadonlyMap<number, readonly RunTicket[]>;
  readonly why: TicketWhy;
}

const NO_TICKETS: ReadonlyMap<number, readonly RunTicket[]> = new Map();

/** The plan read as the tab's tickets. A failed or unreadable re-read over a held view still joins that view. */
export function runTicketsOf(read: WorkMapRead): RunTickets {
  if (read.state !== 'card') return { byRun: NO_TICKETS, why: read.state };
  const view = heldViewOf(read.answer);
  if (view === null) return { byRun: NO_TICKETS, why: 'failed' };
  if (view.source === 'runs') return { byRun: NO_TICKETS, why: 'no-plan' };
  return { byRun: ticketsByRun(view), why: 'none' };
}

/** A run's suite as the tab holds it: not read yet, a read that failed, a run with no readable suite line, or the word. */
export type SuiteRead = 'reading' | 'failed' | 'none' | SuiteWord;

/** The signals read's answer as a suite: the word its last wave-done named, `none` when it named none (or no wave-done yet),
 *  `failed` for an answer this build cannot read. */
export function suiteReadOf(answer: { ok: true; signals: RunSignals } | null | undefined): SuiteRead {
  if (answer === null || answer === undefined || typeof answer.signals !== 'object' || answer.signals === null) return 'failed';
  const s = answer.signals.signals;
  if (s === null || s === undefined) return 'none';
  return s.suite?.ok === true ? s.suite.value : 'none';
}

/** A cell's words: what it says, and its title (the reason when absent), null when there is nothing to add. */
export interface Cell { readonly text: string; readonly title: string | null }

export interface RowFacts {
  readonly id: number;
  /** "W12". */
  readonly wave: string;
  /** The kind chip's word on a review run ("reviews #412"); null on a work run. */
  readonly kindWord: string | null;
  /** The run's own title; null when it has none (the screen already names the programme). */
  readonly name: string | null;
  readonly tickets: readonly RunTicket[];
  readonly project: string;
  readonly crossing: CrossingNote | null;
  readonly state: { readonly word: string; readonly tone: Tone };
  /** What a live run waits on (`runWaitLine`); null on a closed run or one that waits on nothing. */
  readonly wait: string | null;
  /** The run a live run waits behind, which the row links. */
  readonly blockedBy: number | null;
  readonly tip: { readonly kind: 'handoff'; readonly sha: string } | { readonly kind: 'none' } | { readonly kind: 'closed' };
  readonly branch: string | null;
  /** The suite: its words, or null to draw nothing, with the reason in the title when there is one. */
  readonly suite: { readonly text: string | null; readonly title: string | null };
  readonly rounds: Cell;
  readonly items: Cell;
  /** The last move of a live run, the close of a closed one. */
  readonly last: number | null;
}

const CLOSED_ABSENT: Cell = { text: ABSENT, title: CLOSED_ABSENT_TITLE };

/** The tone of a run's state word: a closed run someone ended reads neutral (an abandon is not a failure), a stuck run danger,
 *  a reviewed run waiting on its coordinator warning; otherwise its state's own tone. */
function stateOf(row: TableRun): { word: string; tone: Tone } {
  if (!row.live) {
    const closed = closeWords(row.run);
    return closed === null ? { word: RUN_WORD[runState(row.run)], tone: toneOf(runState(row.run)) } : { word: closed, tone: 'neutral' };
  }
  const word = runStateWord(row.run);
  if (closeWords(row.run) !== null) return { word, tone: 'neutral' };
  if (word === 'stuck') return { word, tone: toneOf('stuck') };
  if (word === 'reviewed') return { word, tone: toneOf('awaiting-review') };
  return { word, tone: toneOf(runState(row.run)) };
}

function suiteCell(read: SuiteRead | undefined): RowFacts['suite'] {
  if (read === undefined || read === 'reading') return { text: null, title: null };
  if (read === 'failed') return { text: null, title: SUITE_UNREAD_TITLE };
  if (read === 'none') return { text: null, title: SUITE_NONE_TITLE };
  return { text: suiteWords(read), title: null };
}

export function runRowFacts(
  row: TableRun, ctx: { tickets: ReadonlyMap<number, readonly RunTicket[]>; suites: ReadonlyMap<number, SuiteRead>; now: number },
): RowFacts {
  const { run } = row;
  const chip = runKindChip(run);
  const base = {
    id: run.id, wave: `W${run.wave}`, kindWord: chip === null ? null : chip.word,
    name: typeof run.runTitle === 'string' && run.runTitle.trim() !== '' ? run.runTitle : null,
    tickets: ctx.tickets.get(run.id) ?? [], project: run.project, state: stateOf(row), branch: run.branch,
    suite: suiteCell(ctx.suites.get(run.id)),
  };
  if (!row.live) {
    return { ...base, crossing: null, wait: null, blockedBy: null, tip: { kind: 'closed' }, rounds: CLOSED_ABSENT, items: CLOSED_ABSENT, last: row.run.closedAt };
  }
  const live = row.run;
  const cap = reviewCapOf(live);
  const items = runItems(live);
  return {
    ...base,
    crossing: crossingNote(live),
    wait: runWaitLine(live, ctx.now),
    blockedBy: live.blockedBy ?? null,
    tip: typeof live.handoffCommit === 'string' && live.handoffCommit !== '' ? { kind: 'handoff', sha: live.handoffCommit } : { kind: 'none' },
    rounds: live.kind === 'review' || cap === null || cap === 'unmeasured' ? { text: ABSENT, title: null } : { text: roundsWords(cap.rounds, cap.cap), title: null },
    items: { text: itemTallyLabel(items), title: itemTallyTitle(items) },
    last: runLastMove(live),
  };
}
