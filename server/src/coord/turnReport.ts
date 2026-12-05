import { ACTIVE_RUN_STATES, REVIEW_DONE_SUBJECT, WAVE_DONE_SUBJECT } from '../../../shared/api.js';
import type { AskState, RunState } from '../../../shared/api.js';
import { isTurnEndWord, type TurnEndReport, type TurnEndWord } from '../../../shared/continuity-reports.js';
import { capUtf8 } from './redact.js';
import { STALL_EPOCH_MAX, STALL_RESUMING_KINDS, type StallMailRow, type TurnMarkRead } from './stall.js';
import { untrustedBlock } from './untrusted.js';

/**
 * THE TURN-END REPORT'S VERDICT AND BODY (collaboration section 2, spec 2026-12-01 sections 2.2 and 2.5; plan
 * `docs/superpowers/plans/2026-12-05-overlord-collab-turn-end-report.md`, Task 4). Ring L1, context Coordination: pure,
 * no I/O, no clock, no database handle. The act (a later task) reads the facts and composes the mail; this file only
 * decides and words.
 *
 * It carries the plan's departures D-9414 to D-9420:
 * - D-9414: the open ask and the pending timer are read as standing, never as "opened since the span started".
 * - D-9415: a run outside `ACTIVE_RUN_STATES` is the coordinator's ball, so the worker's turn end is `run-idle`.
 * - D-9416: a run with no coordinator (`claimedBy` null or empty) has nobody to tell.
 * - D-9417: no arm sends on an unmeasured fact; an arm whose fact is unmeasured answers `quiet` `unmeasured` there.
 * - D-9418: only `STALL_RESUMING_KINDS` in this Stop's marker name a wake; a shell does not (worker clause 17).
 * - D-9419: the body carries no phase line.
 * - D-9420: the worker's own next step rides inside the same fence as its reply.
 */

/** Why a turn end is not reported. One map, so the list below is derived from the type, never kept by hand. */
const TURN_REPORT_QUIET_MAP = {
  'not-the-runs': 'no open run binds the worker, or more than one does',
  'run-idle': 'the run is not in the active set: the ball is the coordinator\'s',
  'no-coordinator': 'the run has no coordinator to tell',
  observed: 'this Stop was already reported (live or shadow)',
  'done-sent': 'the worker sent a wave-done or review-done in the span',
  'named-wake': 'the worker named a wake: mail, an ask, a timer or a resuming background task',
  unmeasured: 'a fact the verdict reads could not be measured, so nothing is sent',
} as const;
export type TurnReportQuiet = keyof typeof TURN_REPORT_QUIET_MAP;
export const TURN_REPORT_QUIET_WORDS = Object.keys(TURN_REPORT_QUIET_MAP) as TurnReportQuiet[];

/** The words this module quotes, for the coordination kebab scan: a quiet word rides the verdict's `why` and a turn-end word
 *  is the hook's (L0), never a mail or run refusal. Derived from the two maps, never kept by hand. */
export const isTurnReportKebab = (word: string): boolean =>
  Object.prototype.hasOwnProperty.call(TURN_REPORT_QUIET_MAP, word) || isTurnEndWord(word);

/** What the one binding read answers. `none` and `ambiguous` are two answers, `unmeasured` a third: never one null. */
export type TurnReportBinding =
  | { readonly kind: 'run'; readonly run: { readonly id: number; readonly state: RunState; readonly claimedBy: string | null;
      readonly kind: string; readonly assignedAt: number | 'unmeasured' } }
  | { readonly kind: 'none' } | { readonly kind: 'ambiguous' } | { readonly kind: 'unmeasured' };

export interface TurnReportFacts {
  readonly report: Pick<TurnEndReport,'word' | 'text' | 'truncated' | 'stopAt' | 'sinceAt' | 'tools' | 'plumb' | 'toolsCut'>;
  readonly workerId: string;
  readonly binding: TurnReportBinding;
  /** The worker's mail rows on this run (any age; the verdict applies the span), or `'unmeasured'`. */
  readonly mail: readonly StallMailRow[] | 'unmeasured';
  /** A live or shadow observation for this `stopAt` exists. */
  readonly observed: boolean | 'unmeasured';
  readonly openAsk: boolean | 'unmeasured';
  readonly pendingTimer: boolean | 'unmeasured';
  readonly marker: TurnMarkRead;
  readonly lane: 'shadow' | 'live' | 'unmeasured';
}

export type TurnReportVerdict =
  | { readonly act: 'send' | 'shadow' }
  | { readonly act: 'quiet'; readonly why: TurnReportQuiet };

const quiet = (why: TurnReportQuiet): TurnReportVerdict => ({ act: 'quiet', why });

/** X5c's rule on its two inputs: the later of the previous Stop (`sinceAt`, null when unknown) and the run's assignment. */
function spanStartOf(sinceAt: number | null, assignedAt: number | 'unmeasured'): number | 'unmeasured' {
  return assignedAt === 'unmeasured' ? 'unmeasured' : Math.max(sinceAt ?? -Infinity, assignedAt);
}

/** X5c: the span opens at the later of the previous Stop (`sinceAt`, absent when unknown) and the run's assignment. */
export function turnReportSpanStart(f: TurnReportFacts): number | 'unmeasured' {
  if (f.binding.kind !== 'run') return 'unmeasured';
  return spanStartOf(f.report.sinceAt, f.binding.run.assignedAt);
}

/**
 * The floor the act's mail read takes (review 5090 F1): the span's start, and never earlier than the run's opening, so a
 * Stop never scans the worker's whole mail history. It loses nothing the verdict reads: arm 5 keeps only mail on this run at
 * or after the span's start, and the read takes the run's own mail at any age through its run clause, so the floor only
 * bounds the worker's mail on other runs, which the verdict drops. `'unmeasured'` when the assignment is: the act then makes
 * no read, and the verdict answers quiet there anyway.
 */
export function turnReportMailFloor(sinceAt: number | null, assignedAt: number | 'unmeasured', openedAt: number): number | 'unmeasured' {
  const start = spanStartOf(sinceAt, assignedAt);
  return start === 'unmeasured' ? 'unmeasured' : Math.max(start, openedAt);
}

/**
 * Whether the worker's newest ask stands as a named wake, from its state (review 5090 F5; D-9414, D-9417). `held`,
 * `released` and `answering` are open. The stall watch's hold counts `held` and `answering` only (`stall.ts`, the ask hold);
 * this one adds `released`, because a released ask is lapsed to the operator and is still answered (D-5289), so the worker
 * that asked it is still waiting on it. `answered`, `declined` and `stale` are closed, no ask is not open, and `unknown` (a
 * state this build cannot name) is unmeasured. A table keyed by the type, so a new state is a compile error here.
 */
const ASK_OPEN: Readonly<Record<AskState, boolean | 'unmeasured'>> = {
  held: true, released: true, answering: true, answered: false, declined: false, stale: false, unknown: 'unmeasured',
};
export function turnReportAskOpen(state: AskState | null): boolean | 'unmeasured' {
  return state === null ? false : ASK_OPEN[state];
}

const isDoneMail = (m: StallMailRow): boolean =>
  m.kind === 'status' && (m.subject === WAVE_DONE_SUBJECT || m.subject === REVIEW_DONE_SUBJECT);

/** The first matching arm answers; see the plan's Task 4 for the seven. */
export function turnReportVerdict(f: TurnReportFacts): TurnReportVerdict {
  // 1. not-the-runs
  const b = f.binding;
  if (b.kind === 'unmeasured') return quiet('unmeasured');
  if (b.kind !== 'run') return quiet('not-the-runs');
  const run = b.run;
  // 2. run-idle. `unknown` is in the active set (it holds a dispatch slot) but is a state the store could not name, so it
  // is unmeasured here, never a send (D-9417).
  if (run.state === 'unknown') return quiet('unmeasured');
  if (!(ACTIVE_RUN_STATES as readonly string[]).includes(run.state)) return quiet('run-idle');
  // 3. no-coordinator
  if (!run.claimedBy) return quiet('no-coordinator');   // null or empty: no claimant to tell
  // 4. observed
  if (f.observed === 'unmeasured') return quiet('unmeasured');
  if (f.observed) return quiet('observed');
  // 5. done-sent (reads the span, the mail)
  const start = turnReportSpanStart(f);
  if (start === 'unmeasured' || f.mail === 'unmeasured') return quiet('unmeasured');
  const inSpan = f.mail.filter((m) => m.fromId === f.workerId && m.runId === run.id && m.at >= start);
  if (inSpan.some(isDoneMail)) return quiet('done-sent');
  // 6. named-wake: a measured wake answers at once; otherwise any unmeasured fact answers unmeasured.
  if (inSpan.length > 0 || f.openAsk === true || f.pendingTimer === true) return quiet('named-wake');
  const m = f.marker;
  if (m.ok && m.stopAt === f.report.stopAt && m.bgKinds.some((k) => STALL_RESUMING_KINDS.includes(k))) return quiet('named-wake');
  // The marker rule: not ok is unmeasured, except `foreign`, which is a marker for another session and is ignored; an ok
  // marker for another Stop is ignored too.
  const markerUnmeasured = !m.ok && m.reason !== 'foreign';
  if (f.openAsk === 'unmeasured' || f.pendingTimer === 'unmeasured' || markerUnmeasured) return quiet('unmeasured');
  // 7. send or shadow
  if (f.lane === 'unmeasured') return quiet('unmeasured');
  return { act: f.lane === 'live' ? 'send' : 'shadow' };
}

export interface TurnReportBodyInput {
  readonly runId: number;
  readonly workerId: string;
  readonly stopAt: number;
  readonly word: TurnEndWord;
  readonly text: string | null;
  readonly truncated: boolean;
  /** The worker's own next-step note, when the act found one. */
  readonly nextStep: string | null;
  readonly tools: number | null;
  readonly plumb: number | null;
  readonly toolsCut: boolean;
  /** How many earlier, still-queued reports this one replaces. */
  readonly superseded: number;
}

/** The reply's cut, in UTF-8 bytes (spec 2.2). */
const REPLY_CAP_BYTES = 4096;

const plural = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/**
 * The mail. Everything the worker wrote (the reply, the next step) goes through `mask` first, then into ONE
 * `untrustedBlock`; the lines outside it are the server's own words. `mask` is applied before the cut and the fence, so a
 * token straddling the cut never leaks its head.
 */
export function turnReportBody(input: TurnReportBodyInput, mask: (s: string) => string): { subject: 'turn-report'; kind: 'status'; body: string } {
  const counts = input.tools === null || input.plumb === null
    ? 'tools unmeasured'
    : `tools ${input.tools}, of which plumbing ${input.plumb}${input.toolsCut ? ' (cut)' : ''}`;
  const head = [
    `Turn report for run #${input.runId}, worker ${input.workerId}.`,
    // `stopAt` narrows as any safe integer, and `toISOString` throws past the date range, so an epoch past the markers' bound
    // (`STALL_EPOCH_MAX`) is written as the number it is (review 5090 A6): a report is never lost to its own date.
    `The turn ended at ${input.stopAt <= STALL_EPOCH_MAX ? new Date(input.stopAt).toISOString() : `epoch ${input.stopAt}`}.`,
    `Counts: ${counts}.`,
  ];
  if (input.superseded > 0) {
    head.push(`It replaces ${input.superseded} earlier ${plural(input.superseded, 'report', 'reports')} still waiting.`);
  }
  let reply: string;
  if (input.word === 'no-text') reply = 'The turn ended with no text.';
  else if (input.word === 'start-not-in-tail' || input.text === null) reply = "The turn's text could not be read.";
  else {
    // Mask first, then cut: a token straddling the cut must never leave its head behind.
    const masked = mask(input.text);
    const total = Buffer.byteLength(masked, 'utf8');
    reply = total > REPLY_CAP_BYTES ? capUtf8(masked, REPLY_CAP_BYTES) : masked;
    if (total > REPLY_CAP_BYTES) head.push(`The reply was cut at ${REPLY_CAP_BYTES} of ${total} bytes.`);
    else if (input.truncated) head.push('The reply was cut by the hook before it was sent here.');
  }
  const inside = input.nextStep === null ? reply : `${reply}\n\nNext step (the worker's own note): ${mask(input.nextStep)}`;
  // The reply is already cut, so the block's own cap is its whole length: the next step is never cut off by a long reply.
  return { subject: 'turn-report', kind: 'status', body: `${head.join('\n')}\n\n${untrustedBlock(inside, Buffer.byteLength(inside, 'utf8'))}` };
}
