// The overview card's goal rows, decided once (desktop polish wave 233; spec 2026-11-29 §2.8, "Programme lists its goals";
// plan 2026-12-05-overview-card-goals.md). Ring L1: pure, no store, no route, no component; `useProgrammeGoals` (L4) reads the
// plan read and the pinned spec, and `GoalRows` draws what this module answers.
//
// THE FIGURES ARE THE SERVER'S. A goal is a plan epic (`WorkMapView.epics`, in plan order). Its done and total are the ones
// `workMapOf` decided, the same the Work map draws: dropped, closed, left-open and failed tickets are apart from both. A dropped
// epic is not drawn, and a programme with no plan (the `runs` fallback) has no goals. The percentage is `percentDown`'s, the one
// rounding. The plan read's states map onto three draws: rows, quiet (nothing beyond the coordination line: reading, an older
// server, no goal) and failed (the read failed or came back unreadable with no view held), never one value for two of them.
import type { WorkMapView } from '../../../shared/plan';
import { percentDown } from '../ledgers/workTreeWords';
import { heldViewOf, type WorkMapRead } from '../ledgers/workRead';
import { OVERVIEW_ROWS } from './overviewWords';

/** One goal row: the epic's key (the link's fragment), its title, the server's done and total, and the rounded percentage
 *  (null with nothing to count). */
export interface GoalRow {
  readonly key: string;
  readonly title: string;
  readonly done: number;
  readonly total: number;
  readonly percent: number | null;
}

/** What the section draws under its coordination line. */
export type GoalSection =
  | { readonly kind: 'rows'; readonly rows: readonly GoalRow[] }
  | { readonly kind: 'quiet' }
  | { readonly kind: 'failed' };

/** The goal rows of a work map view: its epics in plan order, dropped ones out; none for a programme with no plan. */
export function goalRowsOf(view: WorkMapView): GoalRow[] {
  if (view.source === 'runs') return [];
  return view.epics.filter((e) => !e.dropped)
    .map((e) => ({ key: e.key, title: e.title, done: e.done, total: e.total, percent: percentDown(e.done, e.total) }));
}

const QUIET: GoalSection = { kind: 'quiet' };
const FAILED: GoalSection = { kind: 'failed' };

/** What the section draws for a state of the plan read: the rows of the view, or of the view held under a failed or unreadable
 *  read (as the Work map keeps its last view); quiet while reading, for an older server and with no goal; failed with no view. */
export function goalSectionOf(read: WorkMapRead): GoalSection {
  if (read.state !== 'card') return QUIET;
  const view = heldViewOf(read.answer);
  if (view === null) return FAILED;
  const rows = goalRowsOf(view);
  return rows.length === 0 ? QUIET : { kind: 'rows', rows };
}

/** The rows drawn (the first `OVERVIEW_ROWS`) and how many more the See all link leads to on the programme's Work map. */
export function goalListOf(rows: readonly GoalRow[]): { shown: readonly GoalRow[]; more: number } {
  const shown = rows.slice(0, OVERVIEW_ROWS);
  return { shown, more: rows.length - shown.length };
}

/** The row's percentage, or "none yet" with nothing to count. */
export const goalPercentWords = (r: GoalRow): string => (r.percent === null ? 'none yet' : `${r.percent}%`);

/** The counts the row says on hover: "17 of 22 tickets done", or "no tickets yet". */
export const goalCountsWords = (r: GoalRow): string =>
  r.percent === null ? 'no tickets yet' : `${r.done} of ${r.total} ${r.total === 1 ? 'ticket' : 'tickets'} done`;

/** The row's accessible name: "Readable session chats, 77%, 17 of 22 tickets done", or "<title>, no tickets yet". */
export const goalRowName = (r: GoalRow): string =>
  r.percent === null ? `${r.title}, ${goalCountsWords(r)}` : `${r.title}, ${goalPercentWords(r)}, ${goalCountsWords(r)}`;

/** The bar's fill, 0 to 1: the drawn percentage's, so the bar never says more than the number beside it. */
export const goalFill = (r: GoalRow): number => (r.percent ?? 0) / 100;

/** The list's name. */
export const goalsListLabel = (programmeTitle: string): string => `Goals of ${programmeTitle}`;

/** The See all link's name, its visible words first: where it goes and how many goals wait there. */
export const seeAllGoalsName = (total: number): string => `See all ${total} goals on the Work map`;

/** The line drawn when the plan read failed with no view held. */
export const GOALS_FAILED = 'The plan could not be read.';
