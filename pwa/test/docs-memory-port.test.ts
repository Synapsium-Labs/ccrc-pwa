// The memory port, end to end (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2, §6.3, §7.2 and
// §8 rows T9 and T10; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2a.2, mutation rows M2-M4, M2-M5,
// M2-M16, M2-M17, M2-M23 and M2-M37). The REAL `startPortWorker` and the REAL `openMemoryPort` run against a real
// `MessageChannel`; only the worker's thread, the frame element and the network are faked. The test plays the page on the
// channel's other end: it posts `ready` and `save` and reads what the console answers.
//
// Timing: the 500 ms tick and the retry delays are vitest fake timers (setTimeout and setInterval only). A message on a real
// port is delivered by the event loop, not by a timer, so the test waits for it with `until`, which takes real turns of the
// loop (a real `setImmediate`, left unfaked) until its predicate holds. `vi.waitFor` is not used: with fake timers on it
// advances them, which would fire ticks the test has not asked for. A case that expects nothing takes `turns(n)` real turns.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PAGE_MEMORY_BATCH_ID_RE, PAGE_MEMORY_FLUSH_MS, PAGE_MEMORY_MAX_BODY_BYTES, PAGE_MEMORY_MAX_CHANGES, PAGE_MEMORY_MAX_KEYS,
  PAGE_MEMORY_MAX_KEY_CODE_POINTS, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_VALUE_BYTES, PAGE_MEMORY_RATE_MAX,
  PAGE_MEMORY_RATE_WINDOW_MS, admitPageMemoryKey, pageMemoryUtf8Bytes, type PageMemoryBatch, type PageMemoryPlace,
} from '../../shared/pageMemory';
import {
  MEMORY_HOLD_MAX_BYTES, MEMORY_HOLD_MAX_CHANGES, MEMORY_HOLD_MAX_NUMBER_BYTES, coalesceEntry, cutAtBodyLimit,
  type KeepOpening, type PageMemoryTarget,
} from '../src/docs/mockup/memoryWire';
import { startPortWorker, type MainToWorker, type PortWorkerScope, type WorkerToMain } from '../src/docs/mockup/memoryPortWorker';
import {
  openMemoryPort, type MemoryBarState, type MemoryPort, type MemoryPortDeps, type MemoryPortWorker,
} from '../src/docs/mockup/memoryPort';

const NONCE = '0123456789abcdef0123456789abcdef';
const PLACE: PageMemoryPlace = { kind: 'default', servedRef: 'abc123', servedVia: 'main' };
const PROJECT_TARGET: PageMemoryTarget = { kind: 'project', project: 'project-a', view: ':default', section: 'specs', path: 'x.md' };
const FOLDER_TARGET: PageMemoryTarget = { kind: 'folder', label: 'notes', section: 'specs', path: 'x.md' };

type Answer = { readonly status: number | null; readonly body: unknown };
type Response = Answer | 'reject';

// ===== The fakes =====

/** A worker thread that runs the real `startPortWorker` in this thread, with messages delivered in a later microtask. */
class FakeWorker implements MemoryPortWorker {
  onmessage: ((e: { readonly data: unknown }) => void) | null = null;
  terminated = false;
  terminateCalls = 0;
  startPort: MessagePort | undefined;
  /** Every message the port owner posted to this worker, in order. */
  posted: MainToWorker[] = [];
  private scope: PortWorkerScope;
  constructor(clock: () => number) {
    this.scope = {
      onmessage: null,
      postMessage: (msg: WorkerToMain) => {
        queueMicrotask(() => {
          if (!this.terminated) this.onmessage?.({ data: msg });
        });
      },
    };
    startPortWorker(this.scope, clock);
  }
  postMessage(msg: MainToWorker, _transfer?: Transferable[]): void {
    this.posted.push(msg);
    if (msg.t === 'start') this.startPort = msg.port;
    queueMicrotask(() => {
      if (!this.terminated) this.scope.onmessage?.({ data: msg });
    });
  }
  terminate(): void {
    this.terminateCalls += 1;
    this.terminated = true;
  }
}

interface World {
  readonly worker: FakeWorker;
  readonly port: MemoryPort;
  readonly bars: MemoryBarState[];
  readonly write: ReturnType<typeof vi.fn>;
  readonly frame: { fireLoad(): void; hello: ReturnType<typeof vi.fn>; removed: number };
  /** What the page received on its end of the channel. */
  readonly got: Record<string, unknown>[];
  /** The page's end of the channel, once the hello has arrived. */
  page(): MessagePort;
  clock: { now: number };
}

let live: World[] = [];

/** One real turn of the event loop (a real `setImmediate`: it is not among the faked timers). */
const turn = (): Promise<void> => new Promise((r) => setImmediate(r));
const turns = async (n: number): Promise<void> => {
  for (let i = 0; i < n; i += 1) await turn();
};
async function until(pred: () => boolean, what: string): Promise<void> {
  for (let i = 0; i < 2000; i += 1) {
    if (pred()) return;
    await turn();
  }
  throw new Error(`never happened: ${what}`);
}

function openWorld(
  opts: { target?: PageMemoryTarget; responses?: Response[]; seed?: KeepOpening['seed']; random?: MemoryPortDeps['random'] } = {},
): World {
  const clock = { now: 0 };
  const worker = new FakeWorker(() => clock.now);
  const bars: MemoryBarState[] = [];
  const responses = [...(opts.responses ?? [])];
  const write = vi.fn(async (_t: PageMemoryTarget, batch: PageMemoryBatch): Promise<Answer> => {
    const next = responses.shift();
    if (next === 'reject') throw new Error('network');
    if (next !== undefined) return next;
    return okAnswer(batch);
  });
  const deps: MemoryPortDeps = {
    write,
    random: opts.random ?? ((b) => {
      // A fresh id for every draw: counting up, so two batches never share one.
      idCounter += 1;
      let v = idCounter;
      for (let i = 0; i < b.length; i += 1) {
        b[i] = v & 0xff;
        v = Math.floor(v / 256);
      }
      return b;
    }),
    spawn: () => worker,
  };
  let loadListener: (() => void) | undefined;
  const frame = {
    hello: vi.fn(),
    removed: 0,
    fireLoad: () => loadListener?.(),
  };
  const fakeFrame = {
    addEventListener: (type: string, fn: () => void) => {
      if (type === 'load') loadListener = fn;
    },
    removeEventListener: (type: string) => {
      if (type === 'load') {
        loadListener = undefined;
        frame.removed += 1;
      }
    },
    contentWindow: { postMessage: frame.hello },
  } as unknown as HTMLIFrameElement;
  const opening: KeepOpening = {
    mode: 'keep',
    target: opts.target ?? PROJECT_TARGET,
    place: PLACE,
    seed: opts.seed ?? { nonce: NONCE, epoch: 7, revision: 0, values: [] },
  };
  const port = openMemoryPort(fakeFrame, opening, deps);
  port.onBar((b) => bars.push(b));
  const got: Record<string, unknown>[] = [];
  let pagePort: MessagePort | undefined;
  frame.hello.mockImplementation((_msg: unknown, _origin: string, transfer: MessagePort[]) => {
    pagePort = transfer[0];
    pagePort!.onmessage = (e: MessageEvent) => {
      got.push(e.data as Record<string, unknown>);
    };
  });
  const world: World = { worker, port, bars, write, frame, got, page: () => pagePort!, clock };
  live.push(world);
  return world;
}

let idCounter = 0;

/** An answer that accepts every change of a batch, revision 1 on each key. */
function okAnswer(batch: PageMemoryBatch, rev = 1): Answer {
  return {
    status: 200,
    body: { ok: true, revision: rev, prev: rev - 1, results: batch.changes.map((c) => ({ key: c.key, ok: true, rev })) },
  };
}

/** Load the frame, play the page's `ready`, and let the worker take it. */
async function handshake(w: World): Promise<void> {
  w.frame.fireLoad();
  await until(() => w.frame.hello.mock.calls.length === 1, 'hello');
  w.page().postMessage({ t: 'ready', v: 1, nonce: NONCE });
  await turns(4);
}
const send = (w: World, n: number, key: string, value?: string): void =>
  w.page().postMessage(value === undefined ? { t: 'save', v: 1, n, key } : { t: 'save', v: 1, n, key, value });
const answered = (w: World, tag: 'saved' | 'refused'): Record<string, unknown>[] => w.got.filter((m) => m.t === tag);
const tick = async (ms = PAGE_MEMORY_FLUSH_MS): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};
const batchAt = (w: World, i: number): PageMemoryBatch => w.write.mock.calls[i]![1] as PageMemoryBatch;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});
afterEach(() => {
  for (const w of live) {
    w.port.close();
    try {
      w.worker.startPort?.close();
      w.page().close();
    } catch {
      // The page's end may never have been handed over.
    }
  }
  live = [];
  vi.useRealTimers();
});

describe('the handshake', () => {
  it('hello once: the first load posts one hello with the port; a second load posts none and ends the port and the worker', async () => {
    const w = openWorld();
    w.frame.fireLoad();
    expect(w.frame.hello).toHaveBeenCalledTimes(1);
    const [msg, origin, transfer] = w.frame.hello.mock.calls[0]!;
    expect(msg).toEqual({ t: 'hello', v: 1 });
    expect(origin).toBe('*');
    expect(transfer).toHaveLength(1);
    w.page().postMessage({ t: 'ready', v: 1, nonce: NONCE });
    await turns(4);
    expect(w.worker.terminated).toBe(false);
    // A second load: the page navigated, so the old port is dead weight.
    w.frame.fireLoad();
    expect(w.frame.hello).toHaveBeenCalledTimes(1);
    expect(w.worker.terminated).toBe(true);
    send(w, 0, 'k', '1');
    await turns(4);
    await tick(2000);
    expect(w.write).not.toHaveBeenCalled();
    expect(w.got).toEqual([]);
  });
});

describe('one batch in flight', () => {
  it('sends the next batch only after the answer and not before the next tick, with the seen revisions of the answer', async () => {
    let release!: (a: Answer) => void;
    const held = new Promise<Answer>((r) => {
      release = r;
    });
    const w = openWorld();
    w.write.mockImplementationOnce(() => held);
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    // While the first batch waits for its answer: more saves, more ticks, no second request.
    send(w, 1, 'a', '2');
    send(w, 2, 'b', '3');
    await turns(4);
    await tick(1500);
    expect(w.write).toHaveBeenCalledTimes(1);
    release({
      status: 200,
      body: { ok: true, revision: 5, prev: 4, results: [{ key: 'a', ok: true, rev: 5 }] },
    });
    await tick(0);
    // The answer does not send the next batch at once.
    expect(w.write).toHaveBeenCalledTimes(1);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(2);
    expect(batchAt(w, 1).changes).toEqual([{ key: 'a', value: '2', seenRev: 5 }, { key: 'b', value: '3', seenRev: 0 }]);
    expect(batchAt(w, 1).id).not.toBe(batchAt(w, 0).id);
  });

  it('seeds the seen revisions from the opening', async () => {
    const w = openWorld({ seed: { nonce: NONCE, epoch: 7, revision: 9, values: [['a', '1', 9]] } });
    await handshake(w);
    send(w, 0, 'a', '2');
    await turns(4);
    await tick();
    expect(batchAt(w, 0).changes).toEqual([{ key: 'a', value: '2', seenRev: 9 }]);
    expect(batchAt(w, 0).epoch).toBe(7);
    expect(batchAt(w, 0).place).toEqual(PLACE);
  });
});

describe('no sooner than the next tick', () => {
  it('a set cut by the body limit sends its second part after the first part\'s answer and the next tick, each part settling only its own saves', async () => {
    const w = openWorld();
    await handshake(w);
    // Quote marks double twice over when the value's text is written into the batch, so a set that the hold bound takes whole
    // (30 values of about 30 000 bytes each) is about 1.8 MB of body and the cut has to split it.
    const big = JSON.stringify('"'.repeat(15_000));
    const count = 30;
    expect(count * (pageMemoryUtf8Bytes(big) + pageMemoryUtf8Bytes('key-00'))).toBeLessThan(MEMORY_HOLD_MAX_BYTES);
    for (let n = 0; n < count; n += 1) send(w, n, `key-${n}`, big);
    await turns(8);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const first = batchAt(w, 0).changes.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(count);
    await tick(0);
    await until(() => answered(w, 'saved').length === first, 'answer one reaches the frame');
    // Answer one settled part one's saves only.
    expect(answered(w, 'saved').map((m) => m.n)).toEqual(Array.from({ length: first }, (_, i) => i));
    // The answer came before the next tick: the second part waits for it.
    expect(w.write).toHaveBeenCalledTimes(1);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(2);
    expect(batchAt(w, 0).changes.length + batchAt(w, 1).changes.length).toBe(count);
    await until(() => answered(w, 'saved').length === count, 'answer two reaches the frame');
    expect(batchAt(w, 1).id).not.toBe(batchAt(w, 0).id);
  });
});

describe('the batch cap', () => {
  it('2 001 distinct keys become batches of at most the change cap each', async () => {
    const w = openWorld();
    await handshake(w);
    const total = PAGE_MEMORY_MAX_CHANGES + 1;
    const per = Math.ceil(total / 3);
    expect(per).toBeLessThan(PAGE_MEMORY_RATE_MAX);
    let n = 0;
    for (let group = 0; group < 3; group += 1) {
      for (let i = 0; i < per && n < total; i += 1, n += 1) send(w, n, `k${n}`, '1');
      await turns(8);
      w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    }
    await tick();
    for (let i = 0; i < 4 && answered(w, 'saved').length < total; i += 1) {
      await tick(0);
      await turns(6);
      await tick();
    }
    await until(() => answered(w, 'saved').length === total, 'every save answered');
    const sizes = w.write.mock.calls.map((c) => (c[1] as PageMemoryBatch).changes.length);
    expect(sizes.length).toBeGreaterThanOrEqual(2);
    for (const s of sizes) expect(s).toBeLessThanOrEqual(PAGE_MEMORY_MAX_CHANGES);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(total);
  });
});

describe('retry', () => {
  const rows: Array<[string, Response, Extract<MemoryBarState, { kind: 'waiting' }>['reason'], PageMemoryTarget]> = [
    ['a 401', { status: 401, body: { ok: false, error: 'unauthenticated' } }, 'expired', PROJECT_TARGET],
    ['a 501 auth-off', { status: 501, body: { ok: false, error: 'auth-off' } }, 'folder-dark', FOLDER_TARGET],
    ['a 503 folder-unmeasured', { status: 503, body: { ok: false, error: 'folder-unmeasured' } }, 'folder-unchecked', FOLDER_TARGET],
    ['a 500', { status: 500, body: null }, 'server-error', PROJECT_TARGET],
    ['no answer', 'reject', 'no-answer', PROJECT_TARGET],
  ];
  for (const [name, failure, reason, target] of rows) {
    it(`${name} keeps the batch and sends it again unchanged at 1 000 then 2 000 ms, answering its saves once`, async () => {
      const w = openWorld({ target });
      w.write.mockReset();
      let calls = 0;
      w.write.mockImplementation(async (_t: PageMemoryTarget, batch: PageMemoryBatch) => {
        calls += 1;
        if (calls <= 2) {
          if (failure === 'reject') throw new Error('network');
          return failure;
        }
        return okAnswer(batch);
      });
      await handshake(w);
      send(w, 0, 'a', '1');
      await turns(4);
      await tick();
      expect(w.write).toHaveBeenCalledTimes(1);
      await tick(999);
      expect(w.write).toHaveBeenCalledTimes(1);
      await tick(1);
      expect(w.write).toHaveBeenCalledTimes(2);
      await tick(1999);
      expect(w.write).toHaveBeenCalledTimes(2);
      await tick(1);
      expect(w.write).toHaveBeenCalledTimes(3);
      expect(w.write.mock.calls[0]![0]).toEqual(target);
      expect(batchAt(w, 1)).toEqual(batchAt(w, 0));
      expect(batchAt(w, 2)).toEqual(batchAt(w, 0));
      expect(batchAt(w, 1).id).toBe(batchAt(w, 0).id);
      expect(batchAt(w, 2).id).toBe(batchAt(w, 0).id);
      expect(w.bars.filter((b) => b.kind === 'waiting')).toEqual([{ kind: 'waiting', reason }, { kind: 'waiting', reason }]);
      // The batch's saves are answered once, when the batch is answered 200 and not before.
      await until(() => answered(w, 'saved').length === 1, 'the answer');
      expect(w.got).toEqual([{ t: 'saved', v: 1, n: 0, revision: 1 }]);
      expect(w.bars.at(-1)).toEqual({ kind: 'saved' });
    });
  }

  it('nothing else is sent while a batch waits to be tried again', async () => {
    const w = openWorld({ responses: [{ status: 500, body: null }, { status: 500, body: null }] });
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    send(w, 1, 'b', '1');
    await turns(4);
    await tick(500);
    expect(w.write).toHaveBeenCalledTimes(1);
    // The retry at 1 500 ms fails again and waits 2 000 ms more: the ticks between send nothing.
    await tick(500);
    expect(w.write).toHaveBeenCalledTimes(2);
    await tick(1900);
    expect(w.write).toHaveBeenCalledTimes(2);
    expect(batchAt(w, 1).changes.map((c) => c.key)).toEqual(['a']);
  });

  it('closing the page with a batch waiting drops it unanswered and sets unsaved-on-leave', async () => {
    const w = openWorld({ responses: [{ status: 500, body: null }, { status: 500, body: null }] });
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    w.port.close();
    expect(w.bars.at(-1)).toEqual({ kind: 'unsaved-on-leave' });
    expect(w.worker.terminated).toBe(true);
    await tick(5000);
    await turns(4);
    expect(w.write).toHaveBeenCalledTimes(1);
    expect(w.got).toEqual([]);
  });

  it('closing the page with a batch unsent drops it unanswered and sets unsaved-on-leave', async () => {
    const w = openWorld();
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    w.port.close();
    expect(w.bars.at(-1)).toEqual({ kind: 'unsaved-on-leave' });
    await tick(2000);
    await turns(4);
    expect(w.write).not.toHaveBeenCalled();
    expect(w.got).toEqual([]);
  });

  it('closing a quiet page sets no bar and closing twice changes nothing', async () => {
    const w = openWorld();
    await handshake(w);
    w.port.close();
    w.port.close();
    expect(w.bars).toEqual([]);
    expect(w.worker.terminateCalls).toBe(1);
  });
});

describe('settled: the write on its way (M2b review 2, carry 5)', () => {
  /** Whether `p` has resolved after a few real turns of the loop. */
  async function isDone(p: Promise<void>): Promise<boolean> {
    let done = false;
    void p.then(() => { done = true; });
    await turns(4);
    return done;
  }

  it('answers at once when no write is on its way: before any save, and once a write has answered', async () => {
    const w = openWorld();
    await handshake(w);
    expect(await isDone(w.port.settled())).toBe(true);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    await until(() => answered(w, 'saved').length === 1, 'the answer');
    expect(await isDone(w.port.settled())).toBe(true);
  });

  it('waits for a write sent before close, and answers when that write answers; close recalls nothing', async () => {
    let release!: (a: Answer) => void;
    const held = new Promise<Answer>((r) => { release = r; });
    const w = openWorld();
    w.write.mockImplementationOnce(() => held);
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const before = w.port.settled();
    expect(await isDone(before)).toBe(false);
    w.port.close();
    const after = w.port.settled();
    expect(await isDone(after)).toBe(false);
    release(okAnswer(batchAt(w, 0)));
    expect(await isDone(before)).toBe(true);
    expect(await isDone(after)).toBe(true);
    // The port is closed: the answer reaches neither the page nor the bar.
    expect(w.got).toEqual([]);
  });

  it('a write that rejects settles too', async () => {
    let fail!: (e: Error) => void;
    const held = new Promise<Answer>((_r, reject) => { fail = reject; });
    const w = openWorld();
    w.write.mockImplementationOnce(() => held);
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    w.port.close();
    const p = w.port.settled();
    expect(await isDone(p)).toBe(false);
    fail(new Error('network'));
    expect(await isDone(p)).toBe(true);
  });

  it('a batch waiting to be tried again is not on its way: closing drops it, and settled answers at once', async () => {
    const w = openWorld({ responses: [{ status: 500, body: null }] });
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    await until(() => w.bars.some((b) => b.kind === 'waiting'), 'the wait');
    w.port.close();
    expect(await isDone(w.port.settled())).toBe(true);
  });
});

describe('not-accepted', () => {
  const bodies: Array<[string, Answer]> = [
    ['a 400 bad-batch', { status: 400, body: { ok: false, error: 'bad-batch' } }],
    ['a 400 bad-query', { status: 400, body: { ok: false, failure: 'bad-query', why: 'body' } }],
  ];
  for (const [name, answer] of bodies) {
    it(`${name} settles every save of the batch not-accepted and the next batch goes at a later tick`, async () => {
      const w = openWorld({ responses: [answer] });
      await handshake(w);
      send(w, 0, 'a', '1');
      send(w, 1, 'b', '1');
      await turns(4);
      await tick();
      await until(() => answered(w, 'refused').length === 2, 'both saves refused');
      expect(answered(w, 'refused')).toEqual([
        { t: 'refused', v: 1, n: 0, why: 'not-accepted' }, { t: 'refused', v: 1, n: 1, why: 'not-accepted' },
      ]);
      expect(w.bars.at(-1)).toEqual({ kind: 'refused', why: 'not-accepted' });
      send(w, 2, 'c', '1');
      await turns(4);
      expect(w.write).toHaveBeenCalledTimes(1);
      await tick();
      expect(w.write).toHaveBeenCalledTimes(2);
      expect(batchAt(w, 1).changes.map((c) => c.key)).toEqual(['c']);
    });
  }
});

describe('answers reach the frame', () => {
  it('a 200 answer\'s rows go to the frame by n, a coalesced earlier n answered as its key was', async () => {
    const w = openWorld({
      responses: [{
        status: 200,
        body: {
          ok: true, revision: 9, prev: 8,
          results: [{ key: 'a', ok: true, rev: 4 }, { key: 'b', ok: false, why: 'page-full' }, { ok: false, why: 'looks-secret' }],
        },
      }],
    });
    await handshake(w);
    send(w, 0, 'a', '1');
    send(w, 1, 'a', '2');
    send(w, 2, 'b', '1');
    send(w, 3, 'c', '1');
    await turns(4);
    await tick();
    expect(batchAt(w, 0).changes.map((c) => c.key)).toEqual(['a', 'b', 'c']);
    await until(() => w.got.length === 4, 'four answers');
    const byN = (n: number): unknown => w.got.find((m) => m.n === n);
    expect(byN(0)).toEqual({ t: 'saved', v: 1, n: 0, revision: 4 });
    expect(byN(1)).toEqual({ t: 'saved', v: 1, n: 1, revision: 4 });
    expect(byN(2)).toEqual({ t: 'refused', v: 1, n: 2, why: 'page-full' });
    expect(byN(3)).toEqual({ t: 'refused', v: 1, n: 3, why: 'looks-secret' });
    expect(w.bars.at(-1)).toEqual({ kind: 'refused', why: 'page-full' });
  });

  it('a settled part is ONE answers message to the worker, its rows in the part\'s sent order', async () => {
    const w = openWorld({
      responses: [{
        status: 200,
        body: {
          ok: true, revision: 9, prev: 8,
          results: [{ key: 'a', ok: true, rev: 4 }, { key: 'b', ok: false, why: 'page-full' }, { ok: false, why: 'looks-secret' }],
        },
      }],
    });
    await handshake(w);
    send(w, 0, 'a', '1');
    send(w, 1, 'a', '2');
    send(w, 2, 'b', '1');
    send(w, 3, 'c', '1');
    await turns(4);
    await tick();
    await until(() => w.got.length === 4, 'four answers');
    const answersPosted = w.worker.posted.filter((m) => m.t === 'answers');
    expect(answersPosted).toEqual([{
      t: 'answers',
      rows: [
        { ns: [0, 1], answer: { ok: true, revision: 4 } },
        { ns: [2], answer: { ok: false, why: 'page-full' } },
        { ns: [3], answer: { ok: false, why: 'looks-secret' } },
      ],
    }]);
  });

  it('a results array of another length refuses every save of the part not-accepted', async () => {
    const w = openWorld({ responses: [{ status: 200, body: { ok: true, revision: 2, prev: 1, results: [] } }] });
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    await until(() => w.got.length === 1, 'the answer');
    expect(w.got).toEqual([{ t: 'refused', v: 1, n: 0, why: 'not-accepted' }]);
  });

  // A part refused whole settles like a part answered: ONE answers message to the worker, whatever the number of its rows.
  const wholeRefusals: Array<[string, Answer]> = [
    ['a not-accepted answer (a 400 bad-batch)', { status: 400, body: { ok: false, error: 'bad-batch' } }],
    ['a mismatch (a 200 whose results array has another length)', { status: 200, body: { ok: true, revision: 2, prev: 1, results: [{ key: 'a', ok: true, rev: 2 }] } }],
  ];
  for (const [name, answer] of wholeRefusals) {
    it(`a part of three entries refused whole by ${name} is ONE answers message to the worker, its rows in the part's sent order, each with all its numbers`, async () => {
      const w = openWorld({ responses: [answer] });
      await handshake(w);
      send(w, 0, 'a', '1');
      send(w, 1, 'a', '2');
      send(w, 2, 'b', '1');
      send(w, 3, 'c', '1');
      await turns(4);
      await tick();
      expect(batchAt(w, 0).changes.map((c) => c.key)).toEqual(['a', 'b', 'c']);
      await until(() => w.got.length === 4, 'four answers');
      const answersPosted = w.worker.posted.filter((m) => m.t === 'answers');
      expect(answersPosted).toEqual([{
        t: 'answers',
        rows: [
          { ns: [0, 1], answer: { ok: false, why: 'not-accepted' } },
          { ns: [2], answer: { ok: false, why: 'not-accepted' } },
          { ns: [3], answer: { ok: false, why: 'not-accepted' } },
        ],
      }]);
      expect(w.got.map((m) => [m.t, m.n, m.why]).sort((x, y) => (x[1] as number) - (y[1] as number)))
        .toEqual([0, 1, 2, 3].map((n) => ['refused', n, 'not-accepted']));
      expect(w.bars.at(-1)).toEqual({ kind: 'refused', why: 'not-accepted' });
    });
  }
});

// Task M2b.4 (design §5.5, §6.3 "Back to the page"): the view's focus check must tell the console's own batches from another
// hand's, so the port reports each answer of verdicts with that answer's `prev` and `revision`, and nothing else.
describe('the port reports each answer (M2b.4)', () => {
  type Told = { readonly prev: number; readonly revision: number };
  /** One saved key, a tick, and the world waited on until its write has been called. */
  async function sendOne(w: World, n = 0): Promise<void> {
    send(w, n, `k${n}`, '1');
    await turns(4);
    await tick();
  }

  it('an answer of verdicts is reported once, with its prev and its revision', async () => {
    const w = openWorld({ responses: [{ status: 200, body: { ok: true, revision: 9, prev: 8, results: [{ key: 'k0', ok: true, rev: 9 }] } }] });
    const told: Told[] = [];
    w.port.onAnswered((a) => told.push(a));
    await handshake(w);
    await sendOne(w);
    await until(() => answered(w, 'saved').length === 1, 'the answer');
    expect(told).toEqual([{ prev: 8, revision: 9 }]);
  });

  it('a refusing verdict is still an answer of verdicts: it is reported too', async () => {
    const w = openWorld({ responses: [{ status: 200, body: { ok: true, revision: 5, prev: 5, results: [{ key: 'k0', ok: false, why: 'page-full' }] } }] });
    const told: Told[] = [];
    w.port.onAnswered((a) => told.push(a));
    await handshake(w);
    await sendOne(w);
    await until(() => answered(w, 'refused').length === 1, 'the answer');
    expect(told).toEqual([{ prev: 5, revision: 5 }]);
  });

  it('a failed try is not reported; the answer that settles the retry is, once', async () => {
    const w = openWorld({ responses: [{ status: 500, body: null }] });
    const told: Told[] = [];
    w.port.onAnswered((a) => told.push(a));
    await handshake(w);
    await sendOne(w);
    expect(w.write).toHaveBeenCalledTimes(1);
    expect(w.bars.at(-1)).toEqual({ kind: 'waiting', reason: 'server-error' });
    expect(told).toEqual([]);
    await tick(1000);
    await until(() => answered(w, 'saved').length === 1, 'the retry answered');
    expect(told).toEqual([{ prev: 0, revision: 1 }]);
  });

  it('a not-accepted answer is not reported', async () => {
    const w = openWorld({ responses: [{ status: 400, body: { ok: false, error: 'bad-batch' } }] });
    const told: Told[] = [];
    w.port.onAnswered((a) => told.push(a));
    await handshake(w);
    await sendOne(w);
    await until(() => answered(w, 'refused').length === 1, 'the refusal');
    expect(told).toEqual([]);
  });

  it('a mismatch (a results array of another length) is not reported', async () => {
    const w = openWorld({ responses: [{ status: 200, body: { ok: true, revision: 2, prev: 1, results: [] } }] });
    const told: Told[] = [];
    w.port.onAnswered((a) => told.push(a));
    await handshake(w);
    await sendOne(w);
    await until(() => answered(w, 'refused').length === 1, 'the refusal');
    expect(told).toEqual([]);
  });

  it('unsubscribing stops it, and another listener still hears', async () => {
    const w = openWorld();
    const first: Told[] = [];
    const second: Told[] = [];
    const off = w.port.onAnswered((a) => first.push(a));
    w.port.onAnswered((a) => second.push(a));
    await handshake(w);
    await sendOne(w, 0);
    await until(() => answered(w, 'saved').length === 1, 'the first answer');
    expect(first).toHaveLength(1);
    off();
    await sendOne(w, 1);
    await until(() => answered(w, 'saved').length === 2, 'the second answer');
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(2);
  });

  it('an answer that arrives after close is not reported', async () => {
    const w = openWorld();
    const told: Told[] = [];
    w.port.onAnswered((a) => told.push(a));
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    w.write.mockImplementation(async (_t: PageMemoryTarget, batch: PageMemoryBatch) => {
      await gate;
      return okAnswer(batch);
    });
    await handshake(w);
    await sendOne(w);
    expect(w.write).toHaveBeenCalledTimes(1);
    w.port.close();
    release();
    await turns(6);
    expect(told).toEqual([]);
  });
});

describe('the worker answers what it refuses itself', () => {
  it('a refused key, a value nested 33 deep and a value over the limit are answered on the port, never written, each word noted once', async () => {
    const w = openWorld();
    await handshake(w);
    const deep = `${'['.repeat(33)}${']'.repeat(33)}`;
    send(w, 0, '', '1');
    send(w, 1, 'k\u0001', '1');
    send(w, 2, 'ok', deep);
    send(w, 3, 'ok', `"${'x'.repeat(65_600)}"`);
    send(w, 4, 'ok', `"${'y'.repeat(65_600)}"`);
    await until(() => answered(w, 'refused').length === 5, 'five refusals');
    expect(answered(w, 'refused')).toEqual([
      { t: 'refused', v: 1, n: 0, why: 'not-accepted' }, { t: 'refused', v: 1, n: 1, why: 'not-accepted' },
      { t: 'refused', v: 1, n: 2, why: 'not-accepted' }, { t: 'refused', v: 1, n: 3, why: 'value-too-large' },
      { t: 'refused', v: 1, n: 4, why: 'value-too-large' },
    ]);
    await turns(4);
    // Each word is on the bar once: a second refusal of the same word posts no second note.
    expect(w.bars).toEqual([{ kind: 'refused', why: 'not-accepted' }, { kind: 'refused', why: 'value-too-large' }]);
    await tick(2000);
    expect(w.write).not.toHaveBeenCalled();
  });
});

describe('one bad save does not sink its flush', () => {
  const cases: Array<[string, string, string, 'not-accepted' | 'value-too-large']> = [
    ['a refused key does not sink its flush', 'bad\u0000key', '1', 'not-accepted'],
    ['a value that is not JSON does not sink its flush', 'bad', '{', 'not-accepted'],
    ['a value nested too deep does not sink its flush', 'bad', `${'['.repeat(33)}${']'.repeat(33)}`, 'not-accepted'],
    ['a value over the limit does not sink its flush', 'bad', `"${'x'.repeat(65_600)}"`, 'value-too-large'],
  ];
  for (const [name, badKey, badValue, why] of cases) {
    it(name, async () => {
      const w = openWorld();
      await handshake(w);
      send(w, 0, 'first', '1');
      send(w, 1, badKey, badValue);
      send(w, 2, 'second', '2');
      await until(() => answered(w, 'refused').length === 1, 'the bad save is refused');
      expect(answered(w, 'refused')).toEqual([{ t: 'refused', v: 1, n: 1, why }]);
      await tick();
      expect(w.write).toHaveBeenCalledTimes(1);
      expect(batchAt(w, 0).changes.map((c) => c.key)).toEqual(['first', 'second']);
      await until(() => answered(w, 'saved').length === 2, 'the good saves are answered');
      expect(answered(w, 'saved').map((m) => m.n).sort()).toEqual([0, 2]);
    });
  }
});

describe('too fast', () => {
  it('saves past the rate cap inside one window answer too-fast and set the bar', async () => {
    const w = openWorld();
    await handshake(w);
    const over = 3;
    for (let n = 0; n < PAGE_MEMORY_RATE_MAX + over; n += 1) send(w, n, 'k', '1');
    await until(() => answered(w, 'refused').length === over, 'the overflow is refused');
    expect(answered(w, 'refused')).toEqual(
      Array.from({ length: over }, (_, i) => ({ t: 'refused', v: 1, n: PAGE_MEMORY_RATE_MAX + i, why: 'too-fast' })),
    );
    expect(w.bars).toContainEqual({ kind: 'refused', why: 'too-fast' });
  });
});

describe('drops', () => {
  it('drops close: 16 dropped messages close the port and end the worker, 15 do not', async () => {
    const fifteen = openWorld();
    await handshake(fifteen);
    for (let i = 0; i < 15; i += 1) fifteen.page().postMessage('x');
    await turns(6);
    expect(fifteen.worker.terminated).toBe(false);
    expect(fifteen.bars).toEqual([]);
    const sixteen = openWorld();
    await handshake(sixteen);
    for (let i = 0; i < 16; i += 1) sixteen.page().postMessage('x');
    await until(() => sixteen.worker.terminated, 'the worker ends');
    expect(sixteen.bars).toEqual([{ kind: 'closed-after-drops' }]);
    // Nothing the page says now is read, and nothing is written.
    send(sixteen, 0, 'a', '1');
    await turns(4);
    await tick(2000);
    expect(sixteen.write).not.toHaveBeenCalled();
  });

  it('messageerror counts: 15 dropped messages and one messageerror close it', async () => {
    const w = openWorld();
    await handshake(w);
    for (let i = 0; i < 15; i += 1) w.page().postMessage('x');
    await turns(6);
    expect(w.worker.terminated).toBe(false);
    const handler = w.worker.startPort!.onmessageerror as unknown as (e: unknown) => void;
    expect(typeof handler).toBe('function');
    handler({});
    await until(() => w.worker.terminated, 'the worker ends');
    expect(w.bars).toEqual([{ kind: 'closed-after-drops' }]);
  });

  it('before ready: saves posted before a correct ready are dropped and never written', async () => {
    const w = openWorld();
    w.frame.fireLoad();
    await until(() => w.frame.hello.mock.calls.length === 1, 'hello');
    send(w, 0, 'a', '1');
    send(w, 1, 'b', '1');
    send(w, 2, 'c', '1');
    await turns(6);
    w.page().postMessage({ t: 'ready', v: 1, nonce: NONCE });
    await turns(4);
    send(w, 3, 'd', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    expect(batchAt(w, 0).changes.map((c) => c.key)).toEqual(['d']);
    // Three drops are not sixteen: the port is still open.
    expect(w.worker.terminated).toBe(false);
  });

  it('before ready: sixteen of them close the port', async () => {
    const w = openWorld();
    w.frame.fireLoad();
    await until(() => w.frame.hello.mock.calls.length === 1, 'hello');
    for (let n = 0; n < 16; n += 1) send(w, n, 'a', '1');
    await until(() => w.worker.terminated, 'the worker ends');
    expect(w.write).not.toHaveBeenCalled();
  });
});

describe('the hold outside the batch in flight is bounded', () => {
  /** Make the world's first write wait until `open` is called, then answer every change of its batch: a write that is slow to
   *  answer, as a server that is down or a sign-in that has run out is. */
  const slowFirstWrite = (w: World): { open(): void } => {
    let open!: () => void;
    const opened = new Promise<void>((r) => {
      open = r;
    });
    w.write.mockImplementationOnce(async (_t: PageMemoryTarget, batch: PageMemoryBatch): Promise<Answer> => {
      await opened;
      return okAnswer(batch);
    });
    return { open };
  };
  /** Tick and let the answers reach the frame until `count` saves are answered saved. */
  const drain = async (w: World, count: number): Promise<void> => {
    for (let i = 0; i < 12 && answered(w, 'saved').length < count; i += 1) {
      await tick();
      await turns(6);
    }
    await until(() => answered(w, 'saved').length === count, `${count} saves answered saved`);
  };
  const refusedNs = (w: World): unknown[] => answered(w, 'refused').map((m) => m.n);
  const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it('past the changes bound each save is answered too-fast by its own number, the bar says so once, and the held saves land in order', async () => {
    const w = openWorld();
    const gate = slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    // The batch in flight is not held: the bound counts what waits behind it.
    const over = 5;
    const total = MEMORY_HOLD_MAX_CHANGES + over;
    // The rate cap is the hold's own size, so the page's saves go in groups a window apart: the worker admits them all and the
    // bound that refuses the last five is the port owner's.
    const group = PAGE_MEMORY_RATE_MAX / 2;
    for (let n = 1; n <= total; n += 1) {
      send(w, n, `k${n}`, '1');
      if (n % group === 0) {
        await turns(8);
        w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
      }
    }
    await until(() => answered(w, 'refused').length === over, 'every save past the bound is refused');
    await turns(4);
    expect(refusedNs(w)).toEqual(range(MEMORY_HOLD_MAX_CHANGES + 1, total));
    for (const m of answered(w, 'refused')) expect(m.why).toBe('too-fast');
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    // Ticks while the flight waits send nothing more.
    await tick(2000);
    expect(w.write).toHaveBeenCalledTimes(1);
    gate.open();
    await drain(w, 1 + MEMORY_HOLD_MAX_CHANGES);
    // The held saves land, each by its own number, in the order the batches went out.
    expect(answered(w, 'saved').map((m) => m.n)).toEqual(range(0, MEMORY_HOLD_MAX_CHANGES));
    expect(w.write.mock.calls.length).toBe(1 + Math.ceil(MEMORY_HOLD_MAX_CHANGES / PAGE_MEMORY_MAX_CHANGES));
    expect(batchAt(w, 1).changes.map((c) => c.key)).toEqual(range(1, PAGE_MEMORY_MAX_CHANGES).map((n) => `k${n}`));
    expect(refusedNs(w)).toEqual(range(MEMORY_HOLD_MAX_CHANGES + 1, total));
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
  });

  it('past the bytes bound each save is answered too-fast by its own number, the bar says so once, and the held saves land in order', async () => {
    const w = openWorld();
    const gate = slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const big = JSON.stringify('x'.repeat(60_000));
    const keyOf = (n: number): string => `k${String(n).padStart(2, '0')}`;
    const each = pageMemoryUtf8Bytes(keyOf(1)) + pageMemoryUtf8Bytes(big);
    const fit = Math.floor(MEMORY_HOLD_MAX_BYTES / each);
    const total = fit + 3;
    expect(total).toBeLessThan(MEMORY_HOLD_MAX_CHANGES);
    for (let n = 1; n <= total; n += 1) send(w, n, keyOf(n), big);
    await until(() => answered(w, 'refused').length === 3, 'every save past the bound is refused');
    await turns(4);
    expect(refusedNs(w)).toEqual(range(fit + 1, total));
    for (const m of answered(w, 'refused')) expect(m.why).toBe('too-fast');
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    gate.open();
    await drain(w, 1 + fit);
    expect(answered(w, 'saved').map((m) => m.n)).toEqual(range(0, fit));
    // What the batches carried after the first is exactly what was held, in the order it came.
    const sent = w.write.mock.calls.slice(1).flatMap((c) => (c[1] as PageMemoryBatch).changes.map((ch) => ch.key));
    expect(sent).toEqual(range(1, fit).map(keyOf));
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
  });

  /** Hold the first write, then fill the hold by bytes and send `extra` saves past it: answers the key the held saves use. */
  const fillByBytes = async (w: World, extra: number): Promise<{ fit: number; keyOf: (n: number) => string; big: string }> => {
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const big = JSON.stringify('x'.repeat(60_000));
    const keyOf = (n: number): string => `k${String(n).padStart(2, '0')}`;
    const fit = Math.floor(MEMORY_HOLD_MAX_BYTES / (pageMemoryUtf8Bytes(keyOf(1)) + pageMemoryUtf8Bytes(big)));
    for (let n = 1; n <= fit + extra; n += 1) send(w, n, keyOf(n), big);
    await until(() => answered(w, 'refused').length === extra, 'every save past the bound is refused');
    await turns(4);
    return { fit, keyOf, big };
  };

  it('a save the hold refused goes to the worker as exactly one answers message with one row', async () => {
    const w = openWorld();
    slowFirstWrite(w);
    await handshake(w);
    const { fit } = await fillByBytes(w, 1);
    const answersPosted = w.worker.posted.filter((m) => m.t === 'answers');
    expect(answersPosted).toEqual([{ t: 'answers', rows: [{ ns: [fit + 1], answer: { ok: false, why: 'too-fast' } }] }]);
  });

  it('the bar hears too-fast once a mount when the hold refuses first and the worker\'s own rate limit refuses after', async () => {
    const w = openWorld();
    slowFirstWrite(w);
    await handshake(w);
    const { fit, keyOf } = await fillByBytes(w, 1);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    // A rate window on, more saves inside one window than the worker admits: the worker refuses and posts its own note.
    w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    for (let i = 0; i < PAGE_MEMORY_RATE_MAX + 3; i += 1) send(w, fit + 2 + i, keyOf(1), '1');
    await until(() => answered(w, 'refused').length >= 1 + 3, 'the worker refuses past its rate');
    await turns(8);
    expect(answered(w, 'refused').length).toBeGreaterThanOrEqual(4);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
  });

  it('the bar hears too-fast once a mount when the worker\'s own rate limit refuses first and the hold refuses after', async () => {
    const w = openWorld();
    slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    // More saves in one window than the worker admits, while the write is out: the worker refuses and posts its note first. The
    // first save is in this window too, so one fewer is sent for `over` of them to be refused.
    const over = 3;
    for (let i = 0; i < PAGE_MEMORY_RATE_MAX + over - 1; i += 1) send(w, 1 + i, 'k', '1');
    await until(() => answered(w, 'refused').length === over, 'the worker refuses past its rate');
    await turns(8);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    // A rate window on, the hold is filled by bytes and refuses: the same word is not said again.
    w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    const big = JSON.stringify('x'.repeat(60_000));
    const keyOf = (n: number): string => `k${String(n).padStart(2, '0')}`;
    const fit = Math.floor(MEMORY_HOLD_MAX_BYTES / (pageMemoryUtf8Bytes(keyOf(1)) + pageMemoryUtf8Bytes(big)));
    const extra = 2;
    const base = PAGE_MEMORY_RATE_MAX + 100;
    for (let i = 1; i <= fit + extra; i += 1) send(w, base + i, keyOf(i), big);
    await until(() => answered(w, 'refused').length === over + extra, 'the hold refuses past its bytes');
    await turns(8);
    expect(answered(w, 'refused').map((m) => m.n).slice(over)).toEqual([base + fit + 1, base + fit + 2]);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
  });

  it('re-saving ONE held key counts the decimal text of every number: past the numbers bound each save is refused by its own number, and every held number is told the key\'s answer, once', async () => {
    const w = openWorld();
    const gate = slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    // Eight-digit numbers: each counts eight bytes, and the bound is a whole count of them (131 072), so the numbers held reach
    // the bound exactly: the bound takes this many and refuses the next.
    const FIRST = 10_000_000;
    const digits = String(FIRST).length;
    const fit = MEMORY_HOLD_MAX_NUMBER_BYTES / digits;
    expect(Number.isInteger(fit), 'the case is built so the last number taken lands on the bound').toBe(true);
    const over = 5;
    const total = fit + over;
    // One key, saved again and again, in groups a window apart so the worker's own rate never refuses: the entry stays one and
    // its content stays flat, so only the numbers tally can stop it.
    const group = PAGE_MEMORY_RATE_MAX / 2;
    for (let i = 1; i <= total; i += 1) {
      send(w, FIRST + i, 'one', '1');
      if (i % group === 0) {
        await turns(8);
        w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
      }
    }
    await until(() => answered(w, 'refused').length === over, 'every save past the bound is refused');
    await turns(4);
    expect(refusedNs(w)).toEqual(range(FIRST + fit + 1, FIRST + total));
    for (const m of answered(w, 'refused')) expect(m.why).toBe('too-fast');
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    gate.open();
    await drain(w, 1 + fit);
    // Every held number is told the key's answer, by its own number, once; no refused number is told saved.
    const savedNs = answered(w, 'saved').map((m) => m.n as number);
    expect(savedNs.length).toBe(1 + fit);
    expect(new Set(savedNs).size).toBe(1 + fit);
    expect(savedNs.slice().sort((a, b) => a - b)).toEqual([0, ...range(FIRST + 1, FIRST + fit)]);
    expect(w.write).toHaveBeenCalledTimes(2);
    expect(batchAt(w, 1).changes.map((c) => c.key)).toEqual(['one']);
    expect(refusedNs(w)).toEqual(range(FIRST + fit + 1, FIRST + total));
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
  }, 20_000);

  it('the many-key shape meets no too-fast: every one of 1 000 keys changed on each of 20 flushes while the write never answers, and every save is told when it does', async () => {
    const w = openWorld();
    const gate = slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    // A page inside the helper and its limits that keeps its key names: the same 1 000 keys changed on each flush, each flush a window after the one before, the
    // write unanswered for 20 ticks. The numbers pile 1 000 a flush onto the same 1 000 held keys, while the entries stay 1 000.
    const flushes = 20;
    const keys = 1000;
    let n = 1;
    for (let flush = 0; flush < flushes; flush += 1) {
      for (let k = 0; k < keys; k += 1) send(w, n++, `key${k}`, String(flush));
      await turns(8);
      await tick();
      w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    }
    await turns(8);
    expect(answered(w, 'refused'), 'not one save was refused').toEqual([]);
    expect(w.bars.filter((b) => b.kind === 'refused'), 'the bar heard nothing').toEqual([]);
    expect(w.write).toHaveBeenCalledTimes(1);
    gate.open();
    await drain(w, 1 + flushes * keys);
    const savedNs = answered(w, 'saved').map((m) => m.n as number).sort((a, b) => a - b);
    expect(savedNs, 'every save told saved, each once').toEqual(range(0, flushes * keys));
    expect(batchAt(w, 1).changes.length, 'the 1 000 keys went out as 1 000 changes').toBe(keys);
    expect(answered(w, 'refused')).toEqual([]);
  });
});

describe('the hold meets a page that makes new key names while the write is out', () => {
  const slowFirstWrite = (w: World): { open(): void } => {
    let open!: () => void;
    const opened = new Promise<void>((r) => {
      open = r;
    });
    w.write.mockImplementationOnce(async (_t: PageMemoryTarget, batch: PageMemoryBatch): Promise<Answer> => {
      await opened;
      return okAnswer(batch);
    });
    return { open };
  };
  const drain = async (w: World, count: number): Promise<void> => {
    for (let i = 0; i < 20 && answered(w, 'saved').length < count; i += 1) {
      await tick();
      await turns(6);
    }
    await until(() => answered(w, 'saved').length === count, `${count} saves answered saved`);
  };
  const refusedNs = (w: World): unknown[] => answered(w, 'refused').map((m) => m.n);
  const GENERATIONS = 7;
  const PER = 1000;
  /** One save a page made in a flush, by name: what it did and the number it was given. */
  interface Sent { readonly n: number; readonly key: string; readonly op: 'set' | 'remove'; readonly gen: number }
  /** Play `GENERATIONS` flushes against a write that never answers. Flush `g` removes the names of `nameOf(g - 1)` (none for the
   *  first when `rotating`; every generation's own names when not), then sets `nameOf(g)`, in one burst, then a tick, then the
   *  clock moves a rate window on. Answers every save sent, in sent order, after the first write is out. */
  const playFlushes = async (w: World, rotating: boolean): Promise<Sent[]> => {
    const sent: Sent[] = [];
    let n = 1;
    const nameOf = (g: number, k: number): string => (rotating ? `g${g}-k${k}` : `k${k}`);
    for (let g = 0; g < GENERATIONS; g += 1) {
      if (rotating ? g > 0 : true) {
        for (let k = 0; k < PER; k += 1) {
          const key = nameOf(rotating ? g - 1 : g, k);
          sent.push({ n, key, op: 'remove', gen: g });
          send(w, n++, key);
        }
      }
      for (let k = 0; k < PER; k += 1) {
        const key = nameOf(g, k);
        sent.push({ n, key, op: 'set', gen: g });
        send(w, n++, key, String(g));
      }
      await turns(16);
      await tick();
      w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    }
    await turns(16);
    return sent;
  };
  const utf8 = (key: string, value: string | undefined): number => pageMemoryUtf8Bytes(key) + (value === undefined ? 0 : pageMemoryUtf8Bytes(value));

  it('rotating names: the saves past the keys bound that would add an entry are refused, each by its own number, the bar hears it once, and everything held lands in order, each number told once, the batches after carrying no more than the keys and content bounds', async () => {
    const w = openWorld();
    const gate = slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const sent = await playFlushes(w, true);
    expect(w.write).toHaveBeenCalledTimes(1);
    // What the hold does with each save, by the rule it states: a save onto a held key is taken (a removal frees bytes and adds
    // no entry); a save of a key not held adds one entry and is refused once the hold is at its changes bound.
    const heldKeys = new Set<string>();
    const taken: Sent[] = [];
    const refusedExpected: Sent[] = [];
    for (const s of sent) {
      if (heldKeys.has(s.key) || heldKeys.size < MEMORY_HOLD_MAX_CHANGES) {
        heldKeys.add(s.key);
        taken.push(s);
      } else {
        refusedExpected.push(s);
      }
    }
    const refusedBy = (gen: number, op: 'set' | 'remove'): number => refusedExpected.filter((s) => s.gen === gen && s.op === op).length;
    // The hold fills in generations 0 to 3 (4 000 names), and generation 4's 1 000 new names are the first refused.
    const firstRefusedGen = Math.min(...refusedExpected.map((s) => s.gen));
    expect(firstRefusedGen).toBe(4);
    expect(Array.from({ length: GENERATIONS }, (_, g) => refusedBy(g, 'set') + refusedBy(g, 'remove')))
      .toEqual([0, 0, 0, 0, 1000, 2000, 2000]);
    // The removals of generation 4 land on held names and are taken; later removals are of names that were refused, so not held.
    expect(refusedBy(4, 'remove')).toBe(0);
    expect(refusedBy(5, 'remove')).toBe(PER);
    // The console agrees with that, number by number.
    expect(refusedNs(w)).toEqual(refusedExpected.map((s) => s.n));
    for (const m of answered(w, 'refused')) expect(m.why).toBe('too-fast');
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    gate.open();
    await drain(w, 1 + taken.length);
    // Every taken number is told saved exactly once, and the sequence is the order the entries went out: each key in the order of
    // its first save, its numbers oldest first.
    const order: string[] = [];
    const numbersByKey = new Map<string, number[]>();
    for (const s of taken) {
      if (!numbersByKey.has(s.key)) {
        numbersByKey.set(s.key, []);
        order.push(s.key);
      }
      numbersByKey.get(s.key)!.push(s.n);
    }
    expect(answered(w, 'saved').map((m) => m.n)).toEqual([0, ...order.flatMap((k) => numbersByKey.get(k)!)]);
    expect(refusedNs(w)).toEqual(refusedExpected.map((s) => s.n));
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    // The batches after the first carry each held key once, removals first (every held key ended as a removal here), in order.
    const later = w.write.mock.calls.slice(1).map((c) => c[1] as PageMemoryBatch);
    const carried = later.flatMap((b) => b.changes);
    expect(carried.map((c) => c.key)).toEqual(order);
    expect(carried.every((c) => !('value' in c))).toBe(true);
    for (const b of later) expect(b.changes.length).toBeLessThanOrEqual(PAGE_MEMORY_MAX_CHANGES);
    expect(carried.length).toBeLessThanOrEqual(MEMORY_HOLD_MAX_CHANGES);
    expect(carried.reduce((a, c) => a + utf8(c.key, 'value' in c ? c.value : undefined), 0)).toBeLessThanOrEqual(MEMORY_HOLD_MAX_BYTES);
  });

  it('the control: the same names every generation (remove then set again) meets no too-fast, and every number is told once when the write answers', async () => {
    const w = openWorld();
    const gate = slowFirstWrite(w);
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const sent = await playFlushes(w, false);
    expect(sent.length).toBe(GENERATIONS * 2 * PER);
    expect(answered(w, 'refused'), 'not one save was refused').toEqual([]);
    expect(w.bars.filter((b) => b.kind === 'refused'), 'the bar heard nothing').toEqual([]);
    expect(w.write).toHaveBeenCalledTimes(1);
    gate.open();
    await drain(w, 1 + sent.length);
    expect(answered(w, 'saved').map((m) => m.n as number).sort((a, b) => a - b)).toEqual(Array.from({ length: 1 + sent.length }, (_, i) => i));
    expect(answered(w, 'refused')).toEqual([]);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([]);
    // The 1 000 names went out once, each as the last thing the page did to it: a set.
    const later = w.write.mock.calls.slice(1).map((c) => c[1] as PageMemoryBatch);
    expect(later.flatMap((b) => b.changes).map((c) => c.key)).toEqual(Array.from({ length: PER }, (_, k) => `k${k}`));
  });
});

describe('the hold meets a page that swaps the keys it holds through a pool of long names', () => {
  /** The next `count` writes wait, each until its own `open` is called, and then answer every change of their batch. */
  const slowWrites = (w: World, count: number): Array<{ open(): void }> =>
    Array.from({ length: count }, () => {
      let open!: () => void;
      const opened = new Promise<void>((r) => {
        open = r;
      });
      w.write.mockImplementationOnce(async (_t: PageMemoryTarget, batch: PageMemoryBatch): Promise<Answer> => {
        await opened;
        return okAnswer(batch);
      });
      return { open };
    });
  const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const POOL = PAGE_MEMORY_MAX_KEYS;
  const HELD = 50;
  const FLUSHES = 80;
  // The first write answers just before flush 20's tick, the second just before flush 60's.
  const FIRST_ANSWERS_AT = 20;
  const SECOND_ANSWERS_AT = 60;
  /** A name of the pool: the longest key the rule admits, 200 four-byte code points (800 bytes); only its first point differs. */
  const nameOf = (j: number): string =>
    String.fromCodePoint(0x1f600 + j) + String.fromCodePoint(0x1f600).repeat(PAGE_MEMORY_MAX_KEY_CODE_POINTS - 1);

  it('refuses only saves that add an entry, from the first flush the hold stands full, each by its own number, the bar hears it once, and every taken number is told saved once', async () => {
    const nameBytes = pageMemoryUtf8Bytes(nameOf(0));
    expect(nameBytes).toBe(4 * PAGE_MEMORY_MAX_KEY_CODE_POINTS);
    expect(admitPageMemoryKey(nameOf(0)) && admitPageMemoryKey(nameOf(POOL - 1))).toBe(true);
    expect(new Set(Array.from({ length: POOL }, (_, j) => nameOf(j))).size).toBe(POOL);
    // The page holds 50 names at a time, each with a value that is the JSON text of a string of quote marks, so the 50 keys and
    // their values fill the page to the byte limit or just under it.
    const quotes = Math.floor((PAGE_MEMORY_MAX_PAGE_BYTES / HELD - nameBytes - 2) / 2);
    const value = JSON.stringify('"'.repeat(quotes));
    const valueBytes = pageMemoryUtf8Bytes(value);
    expect(HELD * (nameBytes + valueBytes)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_PAGE_BYTES);
    // One more quote mark a value (two bytes of its JSON text) would take the 50 over the page limit.
    expect(HELD * (nameBytes + valueBytes + 2)).toBeGreaterThan(PAGE_MEMORY_MAX_PAGE_BYTES);
    expect(valueBytes).toBeLessThan(PAGE_MEMORY_MAX_VALUE_BYTES);
    const w = openWorld();
    const [gate1, gate2] = slowWrites(w, 2) as [{ open(): void }, { open(): void }];
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    let n = 1;
    const refusedByFlush: number[] = [];
    for (let f = 0; f < FLUSHES; f += 1) {
      const before = answered(w, 'refused').length;
      // Flush f removes the 50 names it holds and sets the next 50 of the pool, wrapping round it, in one burst.
      if (f > 0) for (let k = 0; k < HELD; k += 1) send(w, n++, nameOf(((f - 1) * HELD + k) % POOL));
      for (let k = 0; k < HELD; k += 1) send(w, n++, nameOf((f * HELD + k) % POOL), value);
      await turns(16);
      refusedByFlush.push(answered(w, 'refused').length - before);
      if (f === FIRST_ANSWERS_AT) {
        gate1.open();
        await turns(8);
      }
      if (f === SECOND_ANSWERS_AT) {
        gate2.open();
        await turns(8);
      }
      await tick();
      w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    }
    await turns(16);
    // The page saved 80 flushes of 100 (the first of 50) after the one save before them.
    expect(n).toBe(1 + HELD + (FLUSHES - 1) * 2 * HELD);
    // Measured: the first write waits 20 flushes, so flush 20's tick cuts the whole pending set, 977 changes in one part and 23
    // queued, and the second write, out until flush 60, lets the hold fill with the queued part and the entries of the page's
    // swaps (a removal of a name that stands in the queued part is a held entry of its own, with its 800 byte key). The hold's
    // content bound refuses from flush 37, and then 3, 11, 18 and 22 saves a flush; the changes bound (4 000 entries) is never met.
    const refusingFrom = 37;
    expect(refusedByFlush.findIndex((c) => c > 0)).toBe(refusingFrom);
    expect(refusedByFlush).toEqual([
      ...Array.from({ length: refusingFrom }, () => 0), 3, 11, 18, ...Array.from({ length: SECOND_ANSWERS_AT - refusingFrom - 2 }, () => 22),
      ...Array.from({ length: FLUSHES - SECOND_ANSWERS_AT - 1 }, () => 0),
    ]);
    const refusedTotal = refusedByFlush.reduce((a, b) => a + b, 0);
    expect(refusedTotal).toBe(3 + 11 + 18 + 22 * (SECOND_ANSWERS_AT - refusingFrom - 2));
    // Every refused save is answered too-fast by its own number, each number once, and the bar hears the word once.
    const refusedNs = answered(w, 'refused').map((m) => m.n as number);
    expect(refusedNs.length).toBe(refusedTotal);
    expect(new Set(refusedNs).size).toBe(refusedTotal);
    for (const m of answered(w, 'refused')) expect(m.why).toBe('too-fast');
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    // The keys bound is never near: no batch carries more entries than the page has keys (and a few more), and the cut that
    // met the full hold carried 977 and 23.
    const lengths = (): number[] => w.write.mock.calls.map((c) => (c[1] as PageMemoryBatch).changes.length);
    expect(lengths().slice(0, 3)).toEqual([1, 977, 23]);
    expect(Math.max(...lengths())).toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEYS + 100);
    // The writes answer from here on; every taken number is told saved once, and nothing is told twice.
    for (let i = 0; i < 60 && answered(w, 'saved').length < n - refusedTotal; i += 1) {
      await tick();
      await turns(6);
    }
    await until(() => answered(w, 'saved').length === n - refusedTotal, 'every taken save answered saved');
    await turns(8);
    const told = w.got.map((m) => m.n as number);
    expect(told.length).toBe(n);
    expect(told.slice().sort((a, b) => a - b)).toEqual(range(0, n - 1));
    const refusedSet = new Set(refusedNs);
    expect(answered(w, 'saved').every((m) => !refusedSet.has(m.n as number))).toBe(true);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([{ kind: 'refused', why: 'too-fast' }]);
    expect(Math.max(...lengths())).toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEYS + 100);
  }, 60_000);
});

describe('the hold meets a page that only changes the values of the keys it holds, whose cut leaves a queued part', () => {
  const KEYS = PAGE_MEMORY_MAX_KEYS;
  const FLUSHES = 60;
  // The first write answers just before flush 20's tick, the second just before flush 50's, and every later one at once.
  const FIRST_ANSWERS_AT = 20;
  const SECOND_ANSWERS_AT = 50;
  const keyOf = (k: number): string => `k${String(k).padStart(3, '0')}`;
  const entriesOf = (value: string): ReturnType<typeof coalesceEntry>[] =>
    Array.from({ length: KEYS }, (_, k) => coalesceEntry(undefined, { n: k, key: keyOf(k), value }));
  const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

  it('is never refused: not one save, the bar hears nothing, a queued part stands while the second write is out, and every number is told once', async () => {
    // Values of quote marks: each is two bytes of the value's JSON text and four in the batch body (the text's own quote
    // and backslash are written escaped), so the body is twice the content. `quotes` is the fewest that make one cut of the
    // whole set pass the body limit, so the cut queues a part. The second text is backslashes, the same size, so the page
    // changes every value on each flush and never grows. A page within the page limit (262 144 bytes) writes at most about
    // 570 000 bytes of body and would never need a second part, so this page holds about twice that limit in content: the
    // server answers it `page-full` in its own time, which this case does not play (its writes accept every change).
    const frame = { epoch: 7, place: PLACE };
    const textOf = (quotes: number, mark: string): string => JSON.stringify(mark.repeat(quotes));
    let quotes = 1;
    while (cutAtBodyLimit(entriesOf(textOf(quotes, '"')), new Map(), frame).length < 2) quotes += 1;
    const valueA = textOf(quotes, '"');
    const valueB = textOf(quotes, '\\');
    expect(pageMemoryUtf8Bytes(valueA)).toBe(pageMemoryUtf8Bytes(valueB));
    const cut = cutAtBodyLimit(entriesOf(valueA), new Map(), frame);
    expect(cut.length).toBe(2);
    expect(cutAtBodyLimit(entriesOf(textOf(quotes - 1, '"')), new Map(), frame).length).toBe(1);
    const content = KEYS * (pageMemoryUtf8Bytes(keyOf(0)) + pageMemoryUtf8Bytes(valueA));
    expect(content).toBeGreaterThan(PAGE_MEMORY_MAX_PAGE_BYTES);
    expect(PAGE_MEMORY_MAX_BODY_BYTES).toBeGreaterThan(content);
    // What the hold keeps of such a page is its entries (a flush re-sets the same 1 000) and the one part queued behind the
    // cut: 1 002 entries, far under the entries bound's half (2 000), and content at or under half of the content bound. The
    // sum below counts the two queued values and not their two keys (8 bytes), which the margin holds many times over.
    expect(content + cut[1]!.length * pageMemoryUtf8Bytes(valueA)).toBeLessThanOrEqual(MEMORY_HOLD_MAX_BYTES / 2);
    const w = openWorld();
    const [gate1, gate2] = [0, 1].map(() => {
      let open!: () => void;
      const opened = new Promise<void>((r) => {
        open = r;
      });
      w.write.mockImplementationOnce(async (_t: PageMemoryTarget, batch: PageMemoryBatch): Promise<Answer> => {
        await opened;
        return okAnswer(batch);
      });
      return { open };
    }) as [{ open(): void }, { open(): void }];
    await handshake(w);
    send(w, 0, 'first', '1');
    await turns(4);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    let n = 1;
    for (let f = 0; f < FLUSHES; f += 1) {
      for (let k = 0; k < KEYS; k += 1) send(w, n++, keyOf(k), f % 2 === 0 ? valueA : valueB);
      await turns(16);
      if (f === FIRST_ANSWERS_AT) {
        gate1.open();
        await turns(8);
      }
      if (f === SECOND_ANSWERS_AT) {
        gate2.open();
        await turns(8);
      }
      await tick();
      w.clock.now += PAGE_MEMORY_RATE_WINDOW_MS + 100;
    }
    await turns(16);
    // A part stood queued: the first cut is two batches, the part and the rest, which are the cut's own sizes.
    const lengths = (): number[] => w.write.mock.calls.map((c) => (c[1] as PageMemoryBatch).changes.length);
    expect(lengths().slice(0, 3)).toEqual([1, cut[0]!.length, cut[1]!.length]);
    expect(lengths().slice(1).some((l) => l < KEYS)).toBe(true);
    // Not one save was refused, and the bar heard nothing.
    expect(answered(w, 'refused'), 'not one save was refused').toEqual([]);
    expect(w.bars.filter((b) => b.kind === 'refused'), 'the bar heard nothing').toEqual([]);
    for (let i = 0; i < 60 && answered(w, 'saved').length < n; i += 1) {
      await tick();
      await turns(6);
    }
    await until(() => answered(w, 'saved').length === n, 'every save answered saved');
    await turns(8);
    expect(answered(w, 'saved').map((m) => m.n as number).sort((a, b) => a - b), 'every number told saved, each once').toEqual(range(0, n - 1));
    expect(w.got.length).toBe(n);
    expect(answered(w, 'refused')).toEqual([]);
    expect(w.bars.filter((b) => b.kind === 'refused')).toEqual([]);
  }, 120_000);
});

describe('the answers are matched to the order a part was sent', () => {
  it('a flush that sets a and then removes b goes out removal first, and each row settles its own save', async () => {
    const w = openWorld({
      responses: [{
        status: 200,
        body: {
          ok: true, revision: 3, prev: 2,
          results: [{ key: 'b', ok: false, why: 'changed-elsewhere' }, { key: 'a', ok: true, rev: 3 }],
        },
      }],
    });
    await handshake(w);
    send(w, 0, 'a', '1');
    send(w, 1, 'b');
    await turns(4);
    await tick();
    expect(batchAt(w, 0).changes).toEqual([{ key: 'b', seenRev: 0 }, { key: 'a', value: '1', seenRev: 0 }]);
    await until(() => w.got.length === 2, 'both saves answered');
    const byN = (n: number): unknown => w.got.find((m) => m.n === n);
    expect(byN(1)).toEqual({ t: 'refused', v: 1, n: 1, why: 'changed-elsewhere' });
    expect(byN(0)).toEqual({ t: 'saved', v: 1, n: 0, revision: 3 });
  });
});

describe('the batch id', () => {
  it('is drawn from exactly sixteen bytes: the id is the hex of the array the port handed the draw', async () => {
    const asked: number[] = [];
    const w = openWorld({
      random: (b) => {
        asked.push(b.length);
        for (let i = 0; i < b.length; i += 1) b[i] = i;
        return b;
      },
    });
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    expect(asked).toEqual([16]);
    const { id } = batchAt(w, 0);
    expect(PAGE_MEMORY_BATCH_ID_RE.test(id)).toBe(true);
    expect(id).toBe('000102030405060708090a0b0c0d0e0f');
  });
});
