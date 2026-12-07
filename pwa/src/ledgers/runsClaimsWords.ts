// The Runs & claims tab's words (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §3 and §4). Ring L1: pure. Every
// word the Runs and Claims panels draw is spelt here once, and the Break refusal table is here (`BREAK_REFUSAL_TEXT`), one plain
// sentence per refusal word the break door and the gate before it can answer, never a bare code.
import { elapsedShort } from '@overlord/ui';
import type { SuiteWord } from '../../../shared/api';
import { RUN_PAGE_WORDS } from '../fleet/runDetailWords';
import { ApiError } from '../lib/apiError';

export const RUNS_HEADING = 'Runs';
export const CLAIMS_HEADING = 'Claims';
export const RUN_COLUMNS = {
  run: 'Run', ticket: 'Ticket', project: 'Project', state: 'State', tip: 'Tip and branch', suite: 'Suite',
  rounds: 'Review rounds', items: 'Items', last: 'Last activity',
} as const;
export const CLAIM_COLUMNS = { claim: 'Claim', paths: 'Paths', run: 'Run', holder: 'Holder', expiry: 'Lease' } as const;

export const NO_RUN_OPEN = 'No run is open.';
export const NO_CLAIMS = "No claims for this programme's runs.";
export const CLAIMS_FAILED = 'Claims could not be read.';
export const TRY_AGAIN = 'Try again';
/** A field no read carries for this row. */
export const ABSENT = '—';

export const roundsWords = (rounds: number, cap: number): string => `${rounds} of ${cap} rounds`;
/** "4m ago" on the design system's coarse ladder, "just now" under a minute, a dash with no time; the exact time rides the
 *  cell's title and the row's notes. */
export function agoWords(at: number | null, now: number): string {
  if (at === null) return ABSENT;
  const short = elapsedShort(now - at);
  return short === null ? 'just now' : `${short} ago`;
}
export const reviewsWords = (runId: number): string => `reviews #${runId}`;

/** The hand-off commit, short: the seven characters every sha is drawn with. */
export const handoffWords = (sha: string): string => sha.slice(0, 7);
export const HANDOFF_TITLE =
  'The commit this run handed off at its last accepted wave-done, not the live tip of its branch: no read carries that.';
export const NO_HANDOFF = 'no hand-off yet';
export const CLOSED_TIP_TITLE = 'The closed runs read carries no hand-off commit, so no tip is drawn.';
export const CLOSED_ABSENT_TITLE = 'The closed runs read does not carry this.';
/** Why a run's Ticket cell is a dash, by the plan read's state (review 5045 F8; `runsTable.ts#runTicketsOf` decides which). The
 *  join reads each ticket's current run and its last failed run: the plan read carries no done run. */
export const NO_TICKET_TITLE = {
  reading: 'The plan has not been read yet, so no ticket is joined to this run.',
  absent: 'This server sends no plan read, so no ticket is joined to this run.',
  failed: 'The plan could not be read, so no ticket is joined to this run.',
  'no-plan': 'This programme has no plan, so no ticket is joined to this run.',
  none: 'The plan names no ticket whose current or last failed run this is.',
} as const;
export const COPY_WORD = 'Copy';
export const COPIED_WORD = 'Copied';
export const copyLabel = (runId: number): string => `Copy the hand-off commit of run ${runId}`;

export const suiteWords = (word: SuiteWord): string => `suite ${word}`;
export const SUITE_UNREAD_TITLE = 'The suite could not be read for this run.';
export const SUITE_NONE_TITLE = 'This run has sent no wave-done with a suite line yet.';

export const finishedHeading = (n: number, more: boolean): string => `Finished · ${n}${more ? '+' : ''}`;
export const showMoreWords = (n: number): string => `Show ${n} more`;
/** Show more's status (review 5045 F5): while the next page reads, then how many rows the press added. */
export const READING_MORE = 'Reading more finished runs…';
export const moreShownWords = (n: number): string => `${n} more finished ${n === 1 ? 'run' : 'runs'} shown`;
export const CLOSED_FAILED = 'Could not load closed waves. Try again.';

export const openRunLabel = (runId: number): string => `Open run ${runId}`;
/** A work run's kind word, where a review row names the run it reviews. */
export const WORK_KIND_WORD = 'work';
/** A live run's dispatch still in flight, before its elapsed time. */
export const DISPATCHING_WORD = 'dispatching…';
/** A stuck row's Abandon: the run page's own word, so the two read the same. */
export const ABANDON_WORD = RUN_PAGE_WORDS.abandon;
export const abandonLabel = (runId: number): string => `Abandon run ${runId}`;

// ── Break ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

export const BREAK_WORD = 'Break';
export const breakLabel = (claimId: number): string => `Break claim ${claimId}`;
export const breakQuestion = (claimId: number): string => `Break claim #${claimId}?`;
/** "worker-a holds pwa/a.ts and 2 more for run #412. Breaking it ends the claim now; the holder is not told." */
export function breakSentence(c: { heldBy: string; paths: readonly string[]; runId: number | null }): string {
  const more = c.paths.length > 1 ? ` and ${c.paths.length - 1} more` : '';
  const run = c.runId === null ? '' : ` for run #${c.runId}`;
  return `${c.heldBy} holds ${c.paths[0] ?? 'no path'}${more}${run}. Breaking it ends the claim now; the holder is not told.`;
}

/** The Claims panel's polite status once a break has settled (review 5045 F4, F7): the door's answer, or a 2xx the console could
 *  not read, which may mean the break landed (`api.breakClaim` answers `unreadable`, never "could not be sent"). */
export const claimBrokenWords = (claimId: number): string => `Claim #${claimId} broken`;
export const breakMaybeLandedWords = (claimId: number): string =>
  `The break of claim #${claimId} may have landed; the list is read again.`;

/** One sentence per refusal (plan §4). `claim-terminal` reads by the row's state; `ended` is its arm for any other state or
 *  none; `unsent` is no answer, or a word this build does not hold. */
export const BREAK_REFUSAL_TEXT = {
  lapsed: 'This claim had already lapsed, so there was nothing to break.',
  released: 'The holder released this claim before the break.',
  broken: 'This claim was already broken.',
  ended: 'This claim had already ended.',
  'unknown-claim': 'The server has no claim with this number.',
  'bad-request': "The server could not read this claim's number.",
  'not-configured': 'Coordination is not running on this server.',
  unauthenticated: 'Sign in again to break a claim.',
  'foreign-origin': "The break was refused because it did not come from this console's address.",
  unsent: 'The break could not be sent. Try again.',
} as const;

type RefusalKey = keyof typeof BREAK_REFUSAL_TEXT;
const DOOR_WORDS: readonly RefusalKey[] = ['unknown-claim', 'bad-request', 'not-configured', 'unauthenticated', 'foreign-origin'];
const TERMINAL_STATES: readonly RefusalKey[] = ['lapsed', 'released', 'broken'];

/** The sentence for a failed break: the refusal's word read off the `ApiError` body, anything else the fallback. */
export function breakRefusalOf(err: unknown): string {
  if (!(err instanceof ApiError) || typeof err.body !== 'object' || err.body === null) return BREAK_REFUSAL_TEXT.unsent;
  const { error, state } = err.body as { error?: unknown; state?: unknown };
  if (error === 'claim-terminal') {
    return BREAK_REFUSAL_TEXT[TERMINAL_STATES.find((s) => s === state) ?? 'ended'];
  }
  return BREAK_REFUSAL_TEXT[DOOR_WORDS.find((w) => w === error) ?? 'unsent'];
}
