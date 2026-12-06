import {
  isWatchNotice, rungDoneAt, stallFacts, stallInt, stallR1MarkQuiet, stallReactivatedAt, stallSpan, stallUtc, STALL_REPLY_PREFIX,
  STALL_WAIT_PREFIX, type StallFacts, type StallInput, type StallMailRow, type StallRunRow, type StallVerdict, type TurnMark,
  type stallMarkView,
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
 * neither does the turn that only reads it, with one bounded exception (D-9385): within one session, the prompt that follows
 * an interrupted turn restarts the clock once, in the safe direction, and that prompt is usually such a nudge.
 * The start is also floored at the newest quiet r1 the watch has done (D-9465, `producedLastCheckAt`): that floor is no
 * production, and only keeps first checks one back-off apart.
 *
 * The safe direction: any input it cannot measure answers `unmeasured`, never a zero, and the verdict then keeps today's
 * clock for that pass. This clock can only restart too often, with one recorded exception: a working turn the plumbing grammar
 * misreads as plumbing (its open `printf` feeder spellings, review 5146 F2, which the note records) restarts nothing, so a
 * first check can come sooner, a mail only. It never rings a worker on a fact it did not read.
 *
 * `producedConsulted` is the one gate on the verdict: live passes nothing where the marker ladder does not decide r1, or
 * where the ball is the coordinator's. Shadow's false-ring search alone looks past it, and only while a would-ring line
 * waits for its answer (review 5134 F2).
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

/** D-9465 `r1-floors-the-produced-start`: the newest quiet r1 the watch has DONE on the subject, whatever its episode key, 0
 *  when none. A reply moves the episode key but is no production, so without this floor a worker that answers every check
 *  with a plumbing `working` reply would draw a new r1 on the next sweep once its last production is older than the
 *  back-off (review 5125 F2). With it, each first check waits one back-off from the one before, as today's clock does from
 *  the reply. "Done" is `rungDoneAt`'s, its one owner (D-3572), asked per key: a live row, or a shadow row while the rung's
 *  delivery is still shadow. So a shadow r1 that sent nothing floors nothing once the watch is armed, and today's clock
 *  and this one both send the pending r1 at once (review 5134 F6). */
export function producedLastCheckAt(input: StallInput): number {
  const keys = new Set(input.notices.filter((n) => n.arm === 'quiet' && n.rung === 1).map((n) => n.key));
  let newest = 0;
  for (const key of keys) {
    const at = rungDoneAt(input, 'quiet', 1, key);
    if (at !== null && at > newest) newest = at;
  }
  return newest;
}

/** The produced clock's start, or `unmeasured` when the tip, the marker's `producedAt` (an older hook wrote none) or the
 *  dispatch time could not be read. `producedAt: 'none'` is measured and adds no term: the dispatch time then decides.
 *  The newest quiet r1 (`producedLastCheckAt`) is a floor, not a production: it only keeps first checks one back-off apart. */
export function producedStart(input: StallInput, mark: TurnMark, view: MarkView, tip: ProducedTip): number | 'unmeasured' {
  const dispatchedAt = input.subject.primary.dispatchedAt;
  if (tip.kind !== 'seen' || mark.producedAt === undefined || dispatchedAt === null) return 'unmeasured';
  return Math.max(
    dispatchedAt, stallReactivatedAt(input), tip.at, mark.producedAt === 'none' ? 0 : mark.producedAt,
    producedMail(input)?.at ?? 0, view.interrupted ? (view.stopAt ?? 0) : 0, producedLastCheckAt(input),
  );
}

/** How many episode keys `producedRingKeys` offers at most: the current one and the seven before it. A false ring is looked
 *  for on every sweep after a would-ring line, whoever holds the ball, so the first move of the key after the line is
 *  normally the newest or the next; the bound only caps the archive reads one pass makes. Eight or more moves between two
 *  sweeps lose that line (a residual the note records). */
export const PRODUCED_RING_KEYS_MAX = 8;

/** The episode keys a would-ring line may stand on, newest first (review 5125 F1, review 5134 F7): the current key, then the
 *  key the run had before each move of it, newest first, distinct, at most `PRODUCED_RING_KEYS_MAX`. Three things move
 *  the key (`stallFacts`: `capKeyMs`, then the re-activation): any mail of the worker's, a coordinator's `wait:` mail, and
 *  the run's re-activation. Each is taken away in turn, newest first, and the key read again, so the line is found by the
 *  episode it rang in, never by the key a later move made. A `wait:` mail from anyone else moves nothing, so taking it away
 *  offers no key of its own. */
export function producedRingKeys(input: StallInput): number[] {
  const workerId = input.subject.primary.sessionId;
  type Move = { readonly at: number; readonly order: number; readonly undo: (i: StallInput) => StallInput };
  const moves: Move[] = input.mail
    .filter((m) => m.fromId === workerId || m.subject.startsWith(STALL_WAIT_PREFIX))
    .map((m): Move => ({ at: m.at, order: m.id, undo: (i) => ({ ...i, mail: i.mail.filter((x) => x.id !== m.id) }) }));
  if (input.activation.kind === 'reactivated') {
    moves.push({ at: input.activation.at, order: Number.MAX_SAFE_INTEGER, undo: (i) => ({ ...i, activation: { kind: 'none' } }) });
  }
  moves.sort((a, b) => b.at - a.at || b.order - a.order);
  const keys = [stallFacts(input).episodeKeyMs];
  let before = input;
  for (const move of moves) {
    if (keys.length >= PRODUCED_RING_KEYS_MAX) break;
    before = move.undo(before);
    const k = stallFacts(before).episodeKeyMs;
    if (!keys.includes(k)) keys.push(k);
  }
  return keys;
}

/** Would the produced clock's ring have been false? Its would-ring line stands on the episode key it rang in (the newest of
 *  `producedRingKeys` that holds one: the produced clock was due while today's was not), r1 has not been sent on that key,
 *  and the produced clock is no longer due: the worker produced after the line and before today's r1, so it was not stuck.
 *  It needs no stored time: every production before the line was in that pass's reads, so the clock reads not due again
 *  only after a later production, a re-activation, or under the floor of a later r1 (D-9465). Two paths write the line
 *  although the worker produced nothing, known overcounts to fix before the row is armed Live (review 5146 F1): a
 *  re-activation with no worker mail and no tip move since the line (a coordinator advancing the run on its own reading,
 *  or re-submitting an older claim), and a coordinator's `wait:` mail that moved the key, after which today's r1 is done
 *  on the new key while the produced start reads unmeasured, and that r1's floor makes the old key's clock read not due.
 *  Where the start falls back instead (a restart line written over an interrupted turn carries the older `producedAt`; a
 *  clear starts a new session), the clock reads due and no false ring is written: that path undercounts.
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
 *  quiet start less the produced start), and only the would-ring line names it: on the false-ring pass the produced start
 *  has already moved past the worker's new production, so that pass cannot measure the lead (review 5125 F9). Ids, times and
 *  spans only (`stallInt`, `stallUtc`, `stallSpan`): never a command, a subject or transcript text. */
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
      body: `At ${at} the worker of run ${id} (episode ${stallInt(key)}) had produced since the produced clock would have sent r1, and before today's r1 was sent: it was not stuck.`,
      dedupeKey: `stall-produced-false:${id}:${stallInt(key)}`,
    },
  };
}
