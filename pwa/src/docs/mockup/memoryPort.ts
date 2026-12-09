// The memory port's owner (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §7.2's files row, §4.2
// "Rate" and "One write request", §6.3 the batch; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task
// M2a.2). Ring L4 delivery: it owns the message channel, the worker's life, the 500 ms timer, the one batch in flight, the
// retry timer and the batch ids, and it decides nothing. Every decision is a call into `memoryWire.ts` (the cut and the
// tick's step, whether the hold takes a save, how an answer sorts and which save each of its rows settles, what the console
// has now seen of each key, the word the bar shows, whether anything is unsaved on leave, how long a retry waits, the id's
// spelling); this file feeds each the facts it measured and acts on the answer. The hold (the pending map and the queued
// parts, outside the one batch in flight) is bounded by that verdict over three running tallies (entries, content bytes, and
// the bytes of the save numbers held): a save it refuses is answered `too-fast` by its own number, the bar hears `too-fast`
// once a mount, and the saves already held still land. A save costs the console's thread the same however many numbers are held: it
// sets one entry in a map this file keeps, and the entry's numbers are a list that shares its tail. A settle is one message
// to the worker, which tells each number on its own thread. The page's
// messages never come here: the worker (`memoryPortWorker.ts`) stands on the port's far side and tells this thread only the
// saves it admitted, the refusal words it decided and that it closed the port.
//
// One deliberate departure from the plan's interface: there is no `now` dependency. Nothing on the main thread needs a clock
// (the worker keeps its own, for the rate window), and the timers are the platform's own `setInterval` and `setTimeout`.
//
// `openMemoryPort` is called once, when the frame element is mounted, so it alone decides "first load" (review 5050's A6): the
// frame's first `load` hands the page its end of the channel in the one `hello`, and any later `load` means the page
// navigated, so the port and the worker end. No `message` event is read on any window, and nothing a page sent reaches a
// log line: this file calls no `console` method.
import type { PageMemoryBatch, PageMemoryWhy } from '../../../../shared/pageMemory';
import { PAGE_MEMORY_FLUSH_MS } from '../../../../shared/pageMemory';
import { api } from '../../lib/api';
import type { MainToWorker, WorkerToMain } from './memoryPortWorker';
import {
  answersByEntry, barAfter, batchIdOf, changesOf, coalesceEntry, firstNote, holdAfterSend, holdVerdict, refusalRows, retryDelay,
  seenAfter, sortAnswer, tickStep, unsavedOnLeave,
  type AnswerRow, type HoldTally, type KeepOpening, type PageMemoryTarget, type PendingSave, type RetryReason,
} from './memoryWire';

/** The worker, by what the port owner uses of it (a `Worker` in the browser, a fake in a test). */
export interface MemoryPortWorker {
  postMessage(msg: MainToWorker, transfer: Transferable[]): void;
  postMessage(msg: MainToWorker): void;
  onmessage: ((e: { readonly data: unknown }) => void) | null;
  terminate(): void;
}

/** What a port reaches out to: the write call, the random draw for a batch id, and the worker's start. */
export interface MemoryPortDeps {
  readonly write: (target: PageMemoryTarget, batch: PageMemoryBatch) => Promise<{ readonly status: number | null; readonly body: unknown }>;
  readonly random: (bytes: Uint8Array) => Uint8Array;
  readonly spawn: () => MemoryPortWorker;
}

/** What the page's save bar shows, as kinds and reasons only: the sentences are M2b's. */
export type MemoryBarState =
  | { readonly kind: 'saved' }
  | { readonly kind: 'refused'; readonly why: PageMemoryWhy }
  | { readonly kind: 'waiting'; readonly reason: RetryReason }
  | { readonly kind: 'unsaved-on-leave' }
  | { readonly kind: 'closed-after-drops' };

/** One answer of verdicts, as the console's focus check needs it (design §5.5, §6.3 "Back to the page"): the revision the page stood
 *  at before the batch (`prev`) and after it (`revision`). */
export interface MemoryAnswered { readonly prev: number; readonly revision: number }

export interface MemoryPort {
  close(): void;
  onBar(cb: (bar: MemoryBarState) => void): () => void;
  /** Called once for each answer of verdicts that settled a batch (a refusing verdict included): never for a retry, a
   *  not-accepted answer or a mismatch, and never after close. Returns the unsubscribe, as `onBar` does. */
  onAnswered(cb: (a: MemoryAnswered) => void): () => void;
  /** Resolves once no write of this port is on its way: at once when none is, else when the one write sent answers or fails,
   *  which the console's write call bounds with its own deadline. Closing does not recall a write already sent, so the view waits
   *  on this before it reads the page again, and a save that was on its way is in what it reads (M2b review 2, carry 5). A batch
   *  waiting to be tried again is not on its way: closing drops it. Never rejects. */
  settled(): Promise<void>;
}

/** A module worker over `memoryPortWorker.ts`. Throws where there is no `Worker` (jsdom, an old browser). */
export function defaultSpawn(): MemoryPortWorker {
  return new Worker(new URL('./memoryPortWorker.ts', import.meta.url), { type: 'module' }) as unknown as MemoryPortWorker;
}

/** The port's real dependencies: the console's write call, the platform's random bytes and the module worker. */
export function memoryPortDeps(): MemoryPortDeps {
  return { write: api.writePageMemory, random: (b) => {
      crypto.getRandomValues(b as Uint8Array<ArrayBuffer>);
      return b;
    },
    spawn: defaultSpawn };
}

/** The one batch in flight: the batch as first built (a retry sends this very object), the part of the set it carries and how
 *  many times it has been tried again. */
interface Flight {
  readonly batch: PageMemoryBatch;
  readonly part: readonly PendingSave[];
  retries: number;
}

export function openMemoryPort(frame: HTMLIFrameElement, opening: KeepOpening, deps: MemoryPortDeps): MemoryPort {
  const { seed, target, place } = opening;
  const channel = new MessageChannel();
  const worker = deps.spawn();
  const listeners = new Set<(bar: MemoryBarState) => void>();
  const answeredListeners = new Set<(a: MemoryAnswered) => void>();
  let seen: ReadonlyMap<string, number> = new Map(seed.values.map(([key, , rev]) => [key, rev]));
  // The pending map is mutable and each save sets its one entry: nothing is copied per save. The hold's three tallies run: a
  // save adds to them through `holdVerdict`, a part leaving takes its entries' tally out (`holdAfterSend`), and nothing walks
  // the hold to count it.
  let pending = new Map<string, PendingSave>();
  let parts: readonly (readonly PendingSave[])[] = [];
  let hold: HoldTally = { changes: 0, bytes: 0, numbers: 0 };
  const noted = new Set<PageMemoryWhy>();
  let flight: Flight | undefined;
  // The one write on its way, as a promise that never rejects; null when none is (`settled`).
  let writing: Promise<void> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let loaded = false;
  let closed = false;

  const bar = (state: MemoryBarState): void => {
    for (const cb of [...listeners]) cb(state);
  };
  /** One message to the worker for a whole settle: it tells each number on its own thread. */
  const tell = (rows: readonly AnswerRow[]): void => worker.postMessage({ t: 'answers', rows });
  const refuseAll = (part: readonly PendingSave[], why: PageMemoryWhy): void => {
    tell(refusalRows(part, why));
    bar({ kind: 'refused', why });
  };

  /** Try the batch once; an answer settles it, and a failed try waits and sends the same batch again. */
  const attempt = async (f: Flight): Promise<void> => {
    let status: number | null = null;
    let body: unknown = null;
    let done!: () => void;
    const thisWrite = new Promise<void>((resolve) => { done = resolve; });
    writing = thisWrite;
    try {
      ({ status, body } = await deps.write(target, f.batch));
    } catch {
      // A write that rejected is read as no answer.
    } finally {
      if (writing === thisWrite) writing = null;
      done();
    }
    if (closed) return;
    const sorted = sortAnswer(status, body);
    if (sorted.kind === 'retry') {
      bar({ kind: 'waiting', reason: sorted.reason });
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        void attempt(f);
      }, retryDelay(f.retries));
      f.retries += 1;
      return;
    }
    flight = undefined;
    if (sorted.kind === 'not-accepted') return refuseAll(f.part, 'not-accepted');
    const rows = answersByEntry(f.part, sorted.answer);
    if (rows === 'mismatch') return refuseAll(f.part, 'not-accepted');
    tell(rows);
    seen = seenAfter(seen, f.part, sorted.answer);
    // The console's own batch moved the revision from `prev` to `revision`: the view's focus check must not read that as another hand.
    for (const cb of [...answeredListeners]) cb({ prev: sorted.answer.prev, revision: sorted.answer.revision });
    bar(barAfter(rows.map((r) => r.answer)));
  };

  const tick = (): void => {
    if (closed) return;
    const step = tickStep({ inFlight: flight !== undefined, parts, pending, seen, frame: { epoch: seed.epoch, place } });
    if (step.kind === 'wait') return;
    parts = step.parts;
    pending = step.pending;
    hold = holdAfterSend(hold, step.part);
    const batch: PageMemoryBatch = {
      id: batchIdOf(deps.random(new Uint8Array(16))), epoch: seed.epoch, place, changes: changesOf(step.part, seen),
    };
    flight = { batch, part: step.part, retries: 0 };
    void attempt(flight);
  };
  const timer = setInterval(tick, PAGE_MEMORY_FLUSH_MS);

  /** End everything: the timers, the load listener, the worker and the port. Later answers and messages are ignored. */
  const shutdown = (): void => {
    closed = true;
    clearInterval(timer);
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    frame.removeEventListener('load', onLoad);
    worker.terminate();
    channel.port1.close();
  };
  const close = (): void => {
    if (closed) return;
    if (unsavedOnLeave({ inFlight: flight !== undefined, parts: parts.length, pending: pending.size })) bar({ kind: 'unsaved-on-leave' });
    shutdown();
  };

  const onLoad = (): void => {
    if (loaded) return close();
    loaded = true;
    frame.contentWindow?.postMessage({ t: 'hello', v: 1 }, '*', [channel.port2]);
  };

  worker.onmessage = (e) => {
    if (closed) return;
    const msg = e.data as WorkerToMain;
    if (msg.t === 'save') {
      const held = pending.get(msg.key);
      const verdict = holdVerdict(hold, held, msg);
      if (verdict.take) {
        pending.set(msg.key, coalesceEntry(held, msg));
        hold = verdict.hold;
        return;
      }
      // The hold is full: answer this save by its own number. The bar hears `too-fast` once a mount, whichever side refuses first.
      tell([{ ns: [msg.n], answer: { ok: false, why: 'too-fast' } }]);
      if (firstNote(noted, 'too-fast')) {
        noted.add('too-fast');
        bar({ kind: 'refused', why: 'too-fast' });
      }
    } else if (msg.t === 'note') {
      // A word the worker refused a save with itself reaches the bar once a mount: the worker's note and the hold's refusal ask
      // the same first-note set, so `too-fast` is heard once whichever side refuses first. Two paths never ask the set and reach
      // the bar every time: the refuse-all path (`refuseAll`, a part refused whole) and the answer path (`barAfter`, the
      // server's words).
      if (firstNote(noted, msg.why)) {
        noted.add(msg.why);
        bar({ kind: 'refused', why: msg.why });
      }
    } else if (msg.t === 'closed') {
      bar({ kind: 'closed-after-drops' });
      shutdown();
    }
  };
  worker.postMessage({ t: 'start', nonce: seed.nonce, port: channel.port1 }, [channel.port1]);
  frame.addEventListener('load', onLoad);

  return {
    close,
    onBar: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    onAnswered: (cb) => {
      answeredListeners.add(cb);
      return () => {
        answeredListeners.delete(cb);
      };
    },
    settled: () => writing ?? Promise.resolve(),
  };
}
