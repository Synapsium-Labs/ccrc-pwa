import {
  isWatchNotice, stallInt, stallR1MarkQuiet, stallReactivatedAt, stallSpan, stallUtc, STALL_REPLY_PREFIX,
  type StallFacts, type StallInput, type StallMailRow, type StallRunRow, type StallVerdict, type TurnMark, type stallMarkView,
} from './stall.js';

/**
 * THE PRODUCED CLOCK (collaboration design 2026-12-01 section 6.1; plan 2026-12-05-overlord-collab-produced-clock, task 4).
 * L1, context C5 (Coordination): pure decisions, no clock, no `fs`, no store, no IO. Time is an argument, and the module
 * imports `./stall.js` and nothing else. `stall.ts` never imports this file, so there is no cycle: the lane (L4) computes
 * what is here and hands the verdict one number as data.
 *
 * The stall watch's quiet clock for a run worker restarts on what the worker PRODUCED: its assignment, a move of its
 * branch tip, a main turn that did work (the marker's `producedAt`), a fix round, an interrupted turn's end, or mail it
 * sent that is not a stall-check reply. Mail TO the worker (a nudge, a brief, a landing notice) restarts nothing, and
 * neither does the turn that only reads it.
 *
 * The safe direction: any input it cannot measure answers `unmeasured`, never a zero, and the verdict then keeps today's
 * clock for that pass. This clock can only restart too often; it never rings a worker on a fact it did not read.
 *
 * `producedConsulted` is the one gate: the lane reads no tip and passes nothing where the marker ladder does not decide
 * r1, or where the ball is the coordinator's.
 */

/** The time the lane first saw the branch's current tip, or that it could not read it. */
export type ProducedTip = { readonly kind: 'seen'; readonly at: number } | { readonly kind: 'unmeasured' };

type MarkView = ReturnType<typeof stallMarkView>;

/** Is the produced clock consulted for this input at all? Exactly where `stallR1MarkQuiet` says the marker ladder decides
 *  r1, and the worker holds the ball. Wave 1's ladder, a working view, a view with no turn end and an unreadable marker
 *  answer null there. */
export function producedConsulted(input: StallInput, facts: StallFacts): boolean {
  return stallR1MarkQuiet(input, facts) !== null && facts.ball === 'worker';
}

/** The worker's newest mail on the subject's runs that is neither a watch notice nor a stall-check reply. A reply is the
 *  worker's mail for the ball and for `stallBackoff`'s streak, and is no production here. */
export function producedMail(input: StallInput): StallMailRow | null {
  const workerId = input.subject.primary.sessionId;
  let best: StallMailRow | null = null;
  for (const m of input.mail) {
    if (m.fromId !== workerId || isWatchNotice(m) || m.subject.startsWith(STALL_REPLY_PREFIX)) continue;
    if (best === null || m.id > best.id) best = m;
  }
  return best;
}

/** The produced clock's start, or `unmeasured` when the tip, the marker's `producedAt` (an older hook wrote none) or the
 *  dispatch time could not be read. `producedAt: 'none'` is measured and adds no term: the dispatch time then decides. */
export function producedStart(input: StallInput, mark: TurnMark, view: MarkView, tip: ProducedTip): number | 'unmeasured' {
  const dispatchedAt = input.subject.primary.dispatchedAt;
  if (tip.kind !== 'seen' || mark.producedAt === undefined || dispatchedAt === null) return 'unmeasured';
  return Math.max(
    dispatchedAt, stallReactivatedAt(input), tip.at, mark.producedAt === 'none' ? 0 : mark.producedAt,
    producedMail(input)?.at ?? 0, view.interrupted ? (view.stopAt ?? 0) : 0,
  );
}

/** Would the produced clock's ring have been false? Its would-ring line stands on this episode key (the produced clock was
 *  due while today's was not), r1 has not been sent, and the produced clock is no longer due: the worker produced after the
 *  line and before today's r1, so it was not stuck. It needs no stored time, because the produced start only moves forward
 *  and every production before the line was in that pass's reads.
 *  `ringed` is the line's presence (`hasNotice`); `r1Sent` is `rungDoneAt(input, 'quiet', 1, key) !== null`. */
export function producedFalseRing(f: { readonly ringed: boolean; readonly r1Sent: boolean; readonly producedFrom: number;
  readonly quietMs: number; readonly now: number }): boolean {
  return f.ringed && !f.r1Sent && f.now - f.producedFrom < f.quietMs;
}

/** A quiet r1 to the worker: the one verdict the shadow line is about. */
const isQuietR1 = (v: StallVerdict): boolean => v.act === 'notify' && v.arm === 'quiet' && v.rung === 1;

/** Whether shadow records the would-ring line: the verdict with the produced start is a quiet r1, and today's is not. */
export function producedWouldRing(today: StallVerdict, produced: StallVerdict): boolean {
  return isQuietR1(produced) && !isQuietR1(today);
}

/** One feed line: title, body and the key that makes it one line however often it is told. */
export interface ProducedNotice { readonly title: string; readonly body: string; readonly dedupeKey: string }

/** The two feed lines the shadow row records. `leadMs` is how much sooner the produced clock falls due than today's (today's
 *  quiet start less the produced start). Ids, times and spans only (`stallInt`, `stallUtc`, `stallSpan`): never a command, a
 *  subject or transcript text. */
export function producedNotices(run: StallRunRow, key: number, now: number, leadMs: number):
  { readonly wouldRing: ProducedNotice; readonly falseRing: ProducedNotice } {
  const id = stallInt(run.id);
  const at = stallUtc(now);
  const span = stallSpan(leadMs);
  return {
    wouldRing: {
      title: `stall: run ${id} would get its first check sooner on the produced clock`,
      body: `At ${at} the produced clock, which restarts only on what the worker produced, would send r1 for run ${id} (episode ${stallInt(key)}); today's clock is not due yet. It falls due ${span} sooner than today's. Shadow: nothing was sent.`,
      dedupeKey: `stall-produced:${id}:${stallInt(key)}`,
    },
    falseRing: {
      title: `stall: run ${id}'s first check on the produced clock would have been a false ring`,
      body: `At ${at} the worker of run ${id} (episode ${stallInt(key)}) had produced since the produced clock would have sent r1, and before today's r1 was sent: it was not stuck. The produced clock fell due ${span} sooner than today's.`,
      dedupeKey: `stall-produced-false:${id}:${stallInt(key)}`,
    },
  };
}
