// What the programme page does with each answer of the plan read, decided once (programme work map WM4, D-8823; spec 2026-11-16
// §5.1: "the programme page, not the card, keeps the view it last drew and says the read failed"; review 2268 F15). Ring L1: pure,
// no store, no route, no component; `useWorkRead` (L4) holds the state and calls these.
//
// FIVE CONDITIONS, NONE FOLDED INTO ANOTHER: nothing read yet (no card), a view, an absent `work` (an older server: no card), an
// unreadable `work` (the server's own word, over the last view) and a failed read (the refusal's word, over the last view). A
// failed read and an unreadable work KEEP the last view and the time of the last good read, so the source line never calls an old
// view fresh; a good read replaces both. An absent `work` drops the held view: an older server draws no card.
import type { RunSummary } from '../../../shared/api';
import type { WaitingView } from '../../../shared/ledgers';
import type { PlanView, WorkMapView, WorkUnreadable } from '../../../shared/plan';
import { isOneOf, isRecord } from '../lib/wire';
import { UNREADABLE_WORDS, type WorkCardAnswer } from './workMapWords';

/** What the last read came to, beside the programme it was for and the view the page last drew. */
export interface WorkRead {
  readonly slug: string;
  /** The last `WorkMapView` a good read drew for this programme, or null when none has been. */
  readonly last: WorkMapView | null;
  /** The plan part of the read that drew `last` (desktop polish wave 234: the tree joins the two), or null when that read's plan
   *  could not be walked. Kept and dropped with `last`, by the same rule. */
  readonly plan: PlanView | null;
  /** When that view was read; the source line's clock. Meaningless while `last` is null. */
  readonly at: number;
  readonly outcome:
    | { readonly kind: 'view' }
    | { readonly kind: 'absent' }
    | { readonly kind: 'unreadable'; readonly why: WorkUnreadable }
    | { readonly kind: 'failed'; readonly word: string };
}

/** One event of the read: an answer that arrived, or the word a failed read gave. */
export type WorkReadEvent = { readonly answer: unknown } | { readonly failed: string };


/** The word of a refused or odd answer: its `error` when it has one. */
const WORD_UNREADABLE_ANSWER = 'unreadable answer';
const wordOf = (answer: unknown): string =>
  isRecord(answer) && typeof answer.error === 'string' && answer.error !== '' ? answer.error : WORD_UNREADABLE_ANSWER;

/** A view the card can draw, as far as the card dereferences it: `counts` is an object, every list the card walks is a list, and `end`,
 *  `beforePlan` and `runs` are each null or an object (`runs` with its `items` a list), the three it reads a member of when they are not
 *  null. It does not look inside a row, a phase or an epic: those are the server's typed records. An answer that fails this (a partial
 *  object from a newer or broken server) is a failed read, never a render that throws (review 2922 F3; review 2956 F1). */
const VIEW_LISTS = ['items', 'phases', 'notInPhase', 'epics', 'initiatives', 'doneWhen'] as const;
const isNullOrRecord = (v: unknown): boolean => v === null || isRecord(v);
const isViewShape = (v: unknown): v is WorkMapView =>
  isRecord(v) && isRecord(v.counts) && VIEW_LISTS.every((k) => Array.isArray(v[k]))
  && isNullOrRecord(v.end) && isNullOrRecord(v.beforePlan) && (v.runs === null || (isRecord(v.runs) && Array.isArray(v.runs.items)));

/** A plan part the tree can walk, as far as it dereferences one: `epics` a list of records each with a `tickets` and a
 *  `checkpoints` list, and `doneWhen` a list. Anything else is no plan: the tree then draws from the work map alone. */
const isPlanShape = (v: unknown): v is PlanView =>
  isRecord(v) && Array.isArray(v.doneWhen) && Array.isArray(v.epics)
  && v.epics.every((e) => isRecord(e) && Array.isArray(e.tickets) && Array.isArray(e.checkpoints));

/** The state after an event. A state held for another programme is not carried into this one's read. */
export function workReadNext(prev: WorkRead | null, slug: string, event: WorkReadEvent, now: number): WorkRead {
  const held = prev !== null && prev.slug === slug ? prev : null;
  const last = held?.last ?? null;
  const plan = held?.plan ?? null;
  const at = held?.at ?? now;
  const failed = (word: string): WorkRead => ({ slug, last, plan, at, outcome: { kind: 'failed', word } });
  if ('failed' in event) return failed(event.failed);
  const answer = event.answer;
  if (!isRecord(answer) || answer.ok !== true) return failed(wordOf(answer));
  const work = answer.work;
  if (work === undefined) return { slug, last: null, plan: null, at: now, outcome: { kind: 'absent' } };
  if (isRecord(work) && isOneOf(UNREADABLE_WORDS, work.unreadable)) return { slug, last, plan, at, outcome: { kind: 'unreadable', why: work.unreadable } };
  if (isViewShape(work)) return { slug, last: work, plan: isPlanShape(answer.plan) ? answer.plan : null, at: now, outcome: { kind: 'view' } };
  return failed(WORD_UNREADABLE_ANSWER);
}

/** What the Work map tab draws (desktop polish wave 234): nothing read yet, an older server that sends no work map (the tab says
 *  so), or the map's answer with the time its view was read and the plan part beside it. Three values, never one null for two. */
export type WorkMapRead =
  | { readonly state: 'reading' }
  | { readonly state: 'absent' }
  | { readonly state: 'card'; readonly answer: WorkCardAnswer; readonly readAt: number; readonly plan: PlanView | null };
const READING: WorkMapRead = { state: 'reading' };
const ABSENT: WorkMapRead = { state: 'absent' };
export function workMapReadOf(read: WorkRead | null, slug: string): WorkMapRead {
  if (read === null || read.slug !== slug) return READING;
  if (read.outcome.kind === 'absent') return ABSENT;
  const card = workCardOf(read, slug);
  return card === null ? READING : { state: 'card', ...card, plan: read.plan };
}

/** The view a card answer draws: the answer itself, or the last view held under an unreadable or failed read's note (null when
 *  none is held). The one place that unwraps the two notes, for the tab and for the definition of done's source below. */
export function heldViewOf(answer: WorkCardAnswer): WorkMapView | null {
  return 'unreadable' in answer || 'readFailed' in answer ? (answer.last ?? null) : answer;
}

/** Where the goals panel's definition of done comes from (review 4952 F2): the plan's numbered list, drawn in the tree's goals
 *  panel with its proved ticks (`drawn`), or, when that list cannot be drawn, the stored list with the reason in words: the read
 *  has not answered yet (`reading`), an older server sends no work map (`absent`), the read failed or came back unreadable with no
 *  view held (`failed`), or the plan holds no list (`none`). A failed re-read over a held view still draws that view's list. */
export type DoneWhenSource = 'reading' | 'absent' | 'failed' | 'none' | 'drawn';
export function doneWhenSourceOf(read: WorkMapRead): DoneWhenSource {
  if (read.state !== 'card') return read.state;
  const view = heldViewOf(read.answer);
  if (view === null) return 'failed';
  return view.doneWhen.length > 0 ? 'drawn' : 'none';
}

/** What the page hands the card: its answer and the time the view it holds was read, or null when no card is drawn (nothing read
 *  yet, an absent `work`, or a state held for another programme). */
export function workCardOf(read: WorkRead | null, slug: string): { answer: WorkCardAnswer; readAt: number } | null {
  if (read === null || read.slug !== slug) return null;
  const o = read.outcome;
  switch (o.kind) {
    case 'absent': return null;
    case 'view': return read.last === null ? null : { answer: read.last, readAt: read.at };
    case 'unreadable': return { answer: { unreadable: o.why, last: read.last }, readAt: read.at };
    case 'failed': return { answer: { readFailed: o.word, last: read.last }, readAt: read.at };
  }
}

/** The key that moves when the plan's work may have: this programme's runs as `id:state:stuck` and its items as `id:state`, from the frames the
 *  store already holds (plan Task WM4). The items are the list's open ones and its cleared ones, so an item that closes moves the key. Sorted,
 *  so a frame that reorders the same rows moves nothing. Which items count is decided here, never by the screen (review 2922 A5). */
export function planKey(slug: string, runs: readonly RunSummary[], waiting: Pick<WaitingView, 'items' | 'cleared'> | null): string {
  const r = runs.filter((x) => x.program === slug).map((x) => `${x.id}:${x.state}:${x.stuck === undefined || x.stuck === null ? 0 : 1}`);
  const i = [...(waiting?.items ?? []), ...(waiting?.cleared ?? [])].filter((x) => x.program === slug).map((x) => `${x.id}:${x.state}`);
  return `${r.sort().join(',')}|${i.sort().join(',')}`;
}
