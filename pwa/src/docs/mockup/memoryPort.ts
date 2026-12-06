// The memory port's owner (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §7.2's files row, §4.2
// "Rate" and "One write request", §6.3 the batch; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task
// M2a.2). Ring L4 delivery: it owns the message channel, the worker's life, the 500 ms timer, the one batch in flight, the
// retry timer and the batch ids, and it decides nothing. Every decision is a call into `memoryWire.ts` (the cut and the
// tick's step, how an answer sorts and which save each of its rows settles, what the console has now seen of each key, how
// long a retry waits, the id's spelling); this file feeds each the facts it measured and acts on the answer. The page's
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
  answersByN, batchIdOf, changesOf, coalesce, retryDelay, seenAfter, sortAnswer, tickStep,
  type KeepOpening, type PageMemoryTarget, type PendingSave, type RetryReason, type SaveAnswer,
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

export interface MemoryPort {
  close(): void;
  onBar(cb: (bar: MemoryBarState) => void): () => void;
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
  let seen: ReadonlyMap<string, number> = new Map(seed.values.map(([key, , rev]) => [key, rev]));
  let pending: ReadonlyMap<string, PendingSave> = new Map();
  let parts: readonly (readonly PendingSave[])[] = [];
  let flight: Flight | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let loaded = false;
  let closed = false;

  const bar = (state: MemoryBarState): void => {
    for (const cb of [...listeners]) cb(state);
  };
  const tell = (n: number, answer: SaveAnswer): void => worker.postMessage({ t: 'answer', n, answer });
  const refuseAll = (part: readonly PendingSave[], why: PageMemoryWhy): void => {
    for (const save of part) for (const n of save.ns) tell(n, { ok: false, why });
    bar({ kind: 'refused', why });
  };

  /** Try the batch once; an answer settles it, and a failed try waits and sends the same batch again. */
  const attempt = async (f: Flight): Promise<void> => {
    let status: number | null = null;
    let body: unknown = null;
    try {
      ({ status, body } = await deps.write(target, f.batch));
    } catch {
      // A write that rejected is read as no answer.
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
    const byN = answersByN(f.part, sorted.answer);
    if (byN === 'mismatch') return refuseAll(f.part, 'not-accepted');
    for (const [n, answer] of byN) tell(n, answer);
    seen = seenAfter(seen, f.part, sorted.answer);
    const refusal = [...byN.values()].find((a) => !a.ok);
    bar(refusal === undefined || refusal.ok ? { kind: 'saved' } : { kind: 'refused', why: refusal.why });
  };

  const tick = (): void => {
    if (closed) return;
    const step = tickStep({ inFlight: flight !== undefined, parts, pending, seen, frame: { epoch: seed.epoch, place } });
    if (step.kind === 'wait') return;
    parts = step.parts;
    pending = step.pending;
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
    if (flight !== undefined || parts.length > 0 || pending.size > 0) bar({ kind: 'unsaved-on-leave' });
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
    if (msg.t === 'save') pending = coalesce(pending, msg);
    else if (msg.t === 'note') bar({ kind: 'refused', why: msg.why });
    else if (msg.t === 'closed') {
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
  };
}
