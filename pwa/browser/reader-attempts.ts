// The worst case's attempts (wave 123, D-9511): whether one more fresh mount may be tried after a fallback.
//
// The worst case (`reader-frame.browser.test.ts`, "the worst case renders inside the watchdog") opens the largest document
// the gate admits and asks for `ready` inside the reader library's start watchdog. A loaded box can push the frame's start
// past that bound. That is the product's bound working as designed, and it is not what the case is there to catch. So the
// case may mount again, at most `READER_ATTEMPTS_MAX` times in all, but only on one outcome: the watchdog removed a frame
// whose start, by its own clock, had not finished. Any other way an attempt ends is red at once.
//
// The frame's start, as the library runs it: the frame loads and renders its document (the DOM, then the library's enhance,
// then its font wait: the reader's four faces, at most `READER_FONT_WAIT_MS`, then one zero timeout); at the iframe's `load`
// the page hands it its port (the hello); the frame posts `ready` the moment it holds the port and its render has settled,
// and the page takes it. A frame removed in the middle of a task never reports that task, so the frame beats while its main
// thread is free, and beats that stopped show it busy. Red at once, as finished or as a defect: a ready posted, or received by
// the page, before the watchdog (lost on its way); a frame free a second after the page handed over its port, still without it
// (the hand-over lost); and a frame that held its port and sat idle for a second before the watchdog, its font wait over or
// never begun, with no ready (the ready lost; call 4583). A repeat needs the start unfinished: no load yet, a task of the
// frame's running past the watchdog, its main thread busy at the watchdog, its font wait still running, the hand-over not yet
// made, or a shorter idle tail.
//
// The font wait is the bootstrap's own, and it starts at the bootstrap's ask, not at the frame's first ask (review 5626, F1). In
// pinax-lib 1.2.0 the enhance step's relayout asks for two faces first, early in the long task that builds the page; the
// bootstrap asks for its four (two of them italic) only after enhance returns, in one run, and starts its 1.5 s bound there. The
// frame's clock (`reader-frame.browser.test.ts`) tells the two apart by the italic face, which only the bootstrap asks for.

/** An attempt's clock, in ms after the library inserted the iframe (the moment it starts the watchdog). */
export interface ReaderAttemptClock {
  /** The watchdog's bound, `readerWatchdogMs` of the document's bytes. */
  readonly watchdogMs: number;
  /** When the iframe was removed: for a `timeout` fallback, the moment the watchdog fired. */
  readonly removedAt: number | null;
  /** The frame's document started. */
  readonly frameStartAt: number | null;
  /** The frame's `load` (null: never seen). */
  readonly frameLoadAt: number | null;
  /** The frame's beats, from its `load` to its ready, every `READER_BEAT_MS` while its main thread is free. */
  readonly beats: readonly number[];
  /** The page dispatched the iframe's `load`, where the library posts the frame its port (null: never seen). */
  readonly pageLoadAt: number | null;
  /** The frame received a hello it accepts, the one that hands it its port (null: never seen). */
  readonly helloAt: number | null;
  /** The frame's first font ask, by any caller (null: never seen). In pinax-lib 1.2.0 that is the enhance step's, not the start
   *  of the font wait; the rule does not read it, and the red prints it. */
  readonly fontsAskedAt: number | null;
  /** The bootstrap asked for its faces: its font wait began (null: never seen). */
  readonly bootFontsAskedAt: number | null;
  /** Every face of the bootstrap's ask had loaded or failed (null: never seen). */
  readonly bootFontsSettledAt: number | null;
  /** The frame posted `ready` on its port (null: never seen). */
  readonly readyPostedAt: number | null;
  /** The page's end of the port received the frame's `ready` (null: never seen). On the page's own clock, as the removal is. */
  readonly hostReadyAt: number | null;
  /** The end of each main-thread task of the frame's that ran over half a second. */
  readonly taskEnds: readonly number[];
  /** Each script error or unhandled rejection the frame's document raised. */
  readonly frameErrors: readonly string[];
}

export interface ReaderAttempt {
  /** What the case's wait saw: the reader up, its fallback note, or neither within the wait. */
  readonly outcome: 'ready' | 'fallback' | 'timeout';
  /** The reasons the page logged for its fallbacks (`ccrc: reader fell back (<reason>)`). */
  readonly reasons: readonly string[];
  /** Null when the insertion was not seen. */
  readonly clock: ReaderAttemptClock | null;
}

export type ReaderAttemptVerdict =
  | { readonly verdict: 'pass' }
  | { readonly verdict: 'repeat'; readonly why: string }
  | { readonly verdict: 'red'; readonly why: string };

export const READER_ATTEMPTS_MAX = 3;

/** How far before its bound a removal may read and still be the watchdog's: the insertion and the removal are each read in
 *  whole milliseconds of the page's clock, so two roundings, and the clock's own coarsening. A timer never fires early. */
const WATCHDOG_SLACK_MS = 2;

/** The frame's beat, from its load to its ready (the frame clock in `reader-frame.browser.test.ts` uses this value). */
export const READER_BEAT_MS = 50;

/** A gap between beats longer than this is the frame's main thread busy. Three beats. */
const BUSY_MS = 3 * READER_BEAT_MS;

/** How long a frame may sit free, without the port the page handed it or holding it with nothing left to wait on, before its
 *  hello or its ready reads as lost. About six times the slowest hand-over this wave measured, from the frame's load to its
 *  hello (161 ms, alone, 2026-12-09). */
export const READER_PORT_WAIT_MS = 1_000;

/** The library's font wait: its frame waits at most this for the reader's four faces before it settles (pinax-lib 1.2.0's
 *  bootstrap), from the bootstrap's own ask. A frame inside it is idle on its main thread and still owes its ready. */
export const READER_FONT_WAIT_MS = 1_500;

const ms = (n: number | null): string => (n === null ? 'not seen' : `${Math.round(n)} ms`);

/** The beats as text: how many, and the first and last. */
const beatsText = (b: readonly number[]): string => (b.length === 0 ? 'none' : `${b.length}, ${ms(b[0]!)} to ${ms(b.at(-1)!)}`);

function said(a: ReaderAttempt, k: number): string {
  const head = `attempt ${k}: ${a.outcome}${a.outcome === 'fallback' ? ` on ${JSON.stringify(a.reasons)}` : ''}`;
  const c = a.clock;
  if (c === null) return `${head}, no insertion seen`;
  return `${head}, frame start ${ms(c.frameStartAt)}, load ${ms(c.frameLoadAt)}, beats ${beatsText(c.beats)}, page load event `
    + `${ms(c.pageLoadAt)}, port ${ms(c.helloAt)}, fonts first asked ${ms(c.fontsAskedAt)}, the bootstrap's faces asked `
    + `${ms(c.bootFontsAskedAt)} and settled ${ms(c.bootFontsSettledAt)}, `
    + `ready posted ${ms(c.readyPostedAt)}, ready received ${ms(c.hostReadyAt)}, `
    + `long tasks ending ${JSON.stringify(c.taskEnds.map((e) => Math.round(e)))}, removed ${ms(c.removedAt)} (bound ${ms(c.watchdogMs)})`
    + `${c.frameErrors.length === 0 ? '' : `, script errors ${JSON.stringify(c.frameErrors)}`}`;
}

/** The parts of `c` that are missing or not numbers, by name; empty when every one this rule reads is there. */
function unreadable(c: ReaderAttemptClock | null): string[] {
  if (c === null) return ['the insertion'];
  const fine = (n: number | null): boolean => n === null || Number.isFinite(n);
  return [
    ...(Number.isFinite(c.watchdogMs) ? [] : ['the bound']),
    ...(c.removedAt !== null && Number.isFinite(c.removedAt) ? [] : ['the removal']),
    ...(c.frameStartAt !== null && Number.isFinite(c.frameStartAt) ? [] : ["the frame's start"]),
    ...(fine(c.frameLoadAt) ? [] : ["the frame's load"]),
    ...(c.beats.every((b) => Number.isFinite(b)) ? [] : ["the frame's beats"]),
    ...(fine(c.pageLoadAt) ? [] : ["the page's load event"]),
    ...(fine(c.helloAt) ? [] : ["the frame's port"]),
    ...(fine(c.fontsAskedAt) ? [] : ['the first font ask']),
    ...(fine(c.bootFontsAskedAt) ? [] : ["the bootstrap's font ask"]),
    ...(fine(c.bootFontsSettledAt) ? [] : ["the bootstrap's faces settled"]),
    ...(fine(c.readyPostedAt) ? [] : ['the ready post']),
    ...(fine(c.hostReadyAt) ? [] : ['the ready received']),
    ...(c.taskEnds.every((e) => Number.isFinite(e)) ? [] : ['a task end']),
  ];
}

/** From when the frame's main thread was free without a break up to `removed`: the earliest of its load and its beats from which
 *  no gap, the removal included, is over `BUSY_MS`. `removed` itself when the last gap is over it: busy at the watchdog. */
function idleFrom(load: number, beats: readonly number[], removed: number): number {
  const points = [load, ...beats.filter((b) => b > load && b < removed), removed];
  let from = removed;
  for (let i = points.length - 1; i > 0; i -= 1) {
    if (points[i]! - points[i - 1]! > BUSY_MS) break;
    from = points[i - 1]!;
  }
  return from;
}

/** The verdict on the latest of `attempts`, the earlier ones each a `repeat`. Every `why` ends with each attempt's reason and
 *  timings. Red at once: the wait saw neither ready nor the fallback; a reason other than the watchdog's (`timeout`) alone; a
 *  timing missing; a removal before the bound (the watchdog started before the insertion); a script error in the frame; a ready
 *  posted, or received by the page, before the removal; a hello lost; or a ready lost (see the file's head). Every other
 *  `timeout` had the frame's start unfinished, which the `why` says how it showed: a repeat, and the third red. */
export function readerAttemptVerdict(attempts: readonly ReaderAttempt[]): ReaderAttemptVerdict {
  const a = attempts.at(-1);
  if (a === undefined) throw new Error('readerAttemptVerdict: no attempt to judge');
  const all = attempts.map((x, i) => said(x, i + 1)).join('; ');
  const red = (why: string): ReaderAttemptVerdict => ({ verdict: 'red', why: `${why}; ${all}` });
  if (a.outcome === 'ready') return { verdict: 'pass' };
  if (a.outcome === 'timeout') return red('neither ready nor the fallback within the wait');
  if (a.reasons.length !== 1 || a.reasons[0] !== 'timeout') return red(`the fallback was not the watchdog's alone (${JSON.stringify(a.reasons)})`);
  const missing = unreadable(a.clock);
  if (missing.length > 0 || a.clock === null || a.clock.removedAt === null) return red(`the attempt's timings are unreadable (${missing.join(', ')})`);
  const c = a.clock;
  const removed = c.removedAt as number;
  if (removed < c.watchdogMs - WATCHDOG_SLACK_MS) {
    return red(`the watchdog fired ${ms(removed)} after the insertion, before its bound of ${ms(c.watchdogMs)}`);
  }
  if (c.frameErrors.length > 0) return red(`the frame raised a script error (${JSON.stringify(c.frameErrors)})`);
  if (c.readyPostedAt !== null && c.readyPostedAt < removed) {
    return red(`the frame posted ready at ${ms(c.readyPostedAt)}, before the watchdog removed it at ${ms(removed)}`);
  }
  if (c.hostReadyAt !== null && c.hostReadyAt < removed) {
    return red(`the page received the frame's ready at ${ms(c.hostReadyAt)}, before the watchdog removed it at ${ms(removed)}`);
  }
  const before = (n: number | null): number | null => (n !== null && n < removed ? n : null);
  const loaded = before(c.frameLoadAt);
  const port = before(c.helloAt);
  const handed = before(c.pageLoadAt);
  const beats = c.beats.filter((b) => b < removed);
  const lastBeat = beats.at(-1) ?? null;
  if (port === null && handed !== null && lastBeat !== null && lastBeat - handed >= READER_PORT_WAIT_MS) {
    return red(`the page handed the frame its port at ${ms(handed)} (the iframe's load), and the frame, free at ${ms(lastBeat)} (a beat), `
      + `had not received it by the watchdog at ${ms(removed)}: the hand-over was lost`);
  }
  const lateTask = c.taskEnds.find((e) => e >= removed);
  // The frame's free run up to the watchdog (from its load: no beat comes before it), and where the bootstrap's font wait stood.
  const free = loaded === null ? removed : idleFrom(loaded, beats, removed);
  const busy = loaded !== null && free === removed;
  const asked = before(c.bootFontsAskedAt);
  const fontsEnd = asked === null ? null : Math.min(before(c.bootFontsSettledAt) ?? Number.POSITIVE_INFINITY, asked + READER_FONT_WAIT_MS);
  const fontsRunning = fontsEnd !== null && fontsEnd >= removed;
  // Holding its port, free, and with nothing left to wait on: from the latest of these to the watchdog.
  const owed = port === null || busy || lateTask !== undefined || fontsRunning ? null : Math.max(port, free, fontsEnd ?? port);
  if (owed !== null && removed - owed >= READER_PORT_WAIT_MS) {
    return red(`the frame held its port from ${ms(port)} and sat idle from ${ms(owed)} to the watchdog at ${ms(removed)} `
      + `(${fontsEnd === null ? 'its font wait never begun' : `its font wait over at ${ms(fontsEnd)}`}), and posted no ready: the ready was lost`);
  }
  const lastFree = loaded === null ? null : Math.max(loaded, lastBeat ?? loaded);
  const evidence = [
    ...(c.frameLoadAt === null ? ['no load seen'] : loaded === null ? [`its load at ${ms(c.frameLoadAt)}`] : []),
    ...(lateTask === undefined ? [] : [`a task of its ending at ${ms(lateTask)}`]),
    ...(busy && lastFree !== null ? [`its main thread busy from ${ms(lastFree)} to the watchdog`] : []),
    ...(port !== null && fontsRunning ? [`its port at ${ms(port)}, its font wait running since ${ms(asked)}`] : []),
    ...(owed !== null ? [`its port at ${ms(port)}, idle ${ms(removed - owed)} before the watchdog`] : []),
    ...(port === null && loaded !== null && handed === null ? ["the page's hand-over not seen (the iframe's load event)"] : []),
    ...(port === null && loaded !== null && handed !== null ? [`the page's hand-over at ${ms(handed)}, its last beat ${ms(lastBeat)}`] : []),
    ...(c.readyPostedAt === null ? [] : [`its ready posted at ${ms(c.readyPostedAt)}`]),
  ];
  if (attempts.length >= READER_ATTEMPTS_MAX) {
    return red(`${attempts.length} attempts, each removed by the watchdog with the frame's start unfinished`);
  }
  return { verdict: 'repeat', why: `the watchdog fired at ${ms(removed)} with the frame's start unfinished (${evidence.join(', ')}); ${all}` };
}
