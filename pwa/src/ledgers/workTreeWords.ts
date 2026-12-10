// The Work map tab's words (desktop polish wave 234; spec 2026-12-03 §3 and §5). Ring L1: pure, no store, no component. The
// words the old Work card wrote and the tab keeps (status words, the headline, the source line, the notes, a checkpoint's facts)
// stay in `workMapWords.ts`, spelt once; this file holds only what is new: the bars, the definition of done's heading, the tree
// rows' figures, the run pills and the filter row. The ONE state-to-tone table is `stateTone.ts`'s since wave 235.
import { elapsedShort } from '@overlord/ui';
import type { BindingState } from '../../../shared/plan';
import { isPlaceableInstant } from '../lib/format';
import { carriedWords, joinWords } from './workMapWords';

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** A share in whole percent, rounded down so it never reads 100 short of done, and computed on n × 100 so a whole share stays
 *  whole (29 of 100 is 29, where 0.29 × 100 floors to 28); null with nothing to count. The one rounding of every progress figure:
 *  the bars here and the overview card's goal rows (desktop polish wave 233). */
export function percentDown(n: number, m: number): number | null {
  if (m <= 0) return null;
  return Math.floor((Math.min(m, Math.max(0, n)) * 100) / m);
}

/** A progress bar's words and fill: "n/m (p%)", p by `percentDown`; "none yet" with no fill when there is nothing to count.
 *  `full` is the success tone's switch. */
export function barWords(n: number, m: number): { text: string; fill: number; full: boolean } {
  const p = percentDown(n, m);
  if (p === null) return { text: 'none yet', fill: 0, full: false };
  const fill = Math.min(1, Math.max(0, n / m));
  return { text: `${n}/${m} (${p}%)`, fill, full: n >= m };
}
export const TICKETS_WORD = 'Tickets';
export const CHECKPOINTS_MET_WORD = 'Checkpoints met';

/** "Definition of done, 4 of 6 proved". */
export const doneWhenHeading = (entries: readonly { proved: boolean }[]): string =>
  `Definition of done, ${entries.filter((e) => e.proved).length} of ${entries.length} proved`;

/** An epic row's figures, its whole epic as the old strip counted it: "4/9 done". */
export const epicFigures = (done: number, total: number): string => `${done}/${total} done`;
/** The waves an epic ran in, as a range: "W224–W226", "W12"; null for none. */
export function wavesWords(waves: readonly number[]): string | null {
  if (waves.length === 0) return null;
  const lo = Math.min(...waves);
  const hi = Math.max(...waves);
  return lo === hi ? `W${lo}` : `W${lo}–W${hi}`;
}
export const phaseEpicsWords = (n: number): string => plural(n, 'epic', 'epics');
export const projectsWords = (n: number): string => plural(n, 'project', 'projects');

/** Sync shown honestly (spec §3.2): a failed binding says why, a pending one says so; bound, none and unsynced say nothing. */
export function syncWords(sync: BindingState | 'none' | 'unsynced', syncWord: string | null): string | null {
  if (sync === 'failed') return syncWord === null || syncWord === '' ? 'sync failed' : `sync failed: ${syncWord}`;
  return sync === 'pending' ? 'sync pending' : null;
}

/** A run pill: "W225 #4753 done", its wave and its state each left out when not known. */
export const pillWords = (p: { runId: number; wave: number | null; word: string | null }): string =>
  [...(p.wave === null ? [] : [`W${p.wave}`]), `#${p.runId}`, ...(p.word === null ? [] : [p.word])].join(' ');

/** "met 4d ago", on the design system's coarse ladder; "met just now" under a minute. */
export const metAgoWords = (at: number, now: number): string => {
  const ago = elapsedShort(now - at);
  return ago === null ? 'met just now' : `met ${ago} ago`;
};
/** The exact time for a hover: "2026-11-30 09:05 UTC". */
export const exactWhen = (at: number): string =>
  (isPlaceableInstant(at) ? `${new Date(at).toISOString().slice(0, 16).replace('T', ' ')} UTC` : '—');

/** The filter row (spec §3.2), in order. */
export const FILTER_WORDS = { all: 'All', open: 'Open', started: 'Started', waiting: 'Waiting on you', failed: 'Failed' } as const;
export type StateFilter = keyof typeof FILTER_WORDS;
export const FILTER_LABEL = 'Filter the work';
export const FILTER_TEXT_LABEL = 'Filter by key or title';
export const NOTHING_MATCHES = 'Nothing matches this filter';
export const CLEAR_FILTER = 'Clear';

export const OTHER_TICKETS = 'Other tickets';
export const NO_EPIC = 'No epic';
export const RUNNING_MARK = 'running';
/** A met checkpoint's evidence disclosure. */
export const EVIDENCE_WORD = 'Evidence';
/** An epic row's line when its work was carried into this phase (spec §3.2): "carried from phase 2", "carried from phases 1 and 2",
 *  and a source phase dropped since by its key, as a ticket's own carry says it (`carriedWords.from`). Null when nothing was. */
export function epicCarriedWords(from: readonly { key: string; number: number | null }[]): string | null {
  if (from.length === 0) return null;
  if (from.length === 1) return `carried ${carriedWords.from(from[0]!)}`;
  return `carried from phases ${joinWords(from.map((f) => (f.number === null ? `${f.key} (dropped)` : f.number)))}`;
}
/** Why the goals panel draws the stored definition of done where the plan's numbered list would stand (review 4952 F2): the plan
 *  read has not answered yet, or it failed. A plan with no list, or an older server, draws the stored list with no note. */
export const STORED_DONE_WHEN_NOTE = {
  reading: 'Reading the plan. Until it answers, this is the definition of done as stored.',
  failed: 'The plan could not be read, so this is the definition of done as stored.',
} as const;
export const NOT_PROVED_SR = 'not proved';
export const PROVED_SR = 'proved';
/** The tab's body on a server that sends no work map. */
export const WORK_MAP_NEEDS_SERVER = 'The work map needs a newer server.';
