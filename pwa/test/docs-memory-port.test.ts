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
  PAGE_MEMORY_FLUSH_MS, PAGE_MEMORY_MAX_CHANGES, PAGE_MEMORY_RATE_MAX, PAGE_MEMORY_RATE_WINDOW_MS,
  type PageMemoryBatch, type PageMemoryPlace,
} from '../../shared/pageMemory';
import type { KeepOpening, PageMemoryTarget } from '../src/docs/mockup/memoryWire';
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

function openWorld(opts: { target?: PageMemoryTarget; responses?: Response[]; seed?: KeepOpening['seed'] } = {}): World {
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
    random: (b) => {
      // A fresh id for every draw: counting up, so two batches never share one.
      idCounter += 1;
      let v = idCounter;
      for (let i = 0; i < b.length; i += 1) {
        b[i] = v & 0xff;
        v = Math.floor(v / 256);
      }
      return b;
    },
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
    const big = JSON.stringify('x'.repeat(60_000));
    for (let n = 0; n < 20; n += 1) send(w, n, `key-${n}`, big);
    await turns(8);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(1);
    const first = batchAt(w, 0).changes.length;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(20);
    await tick(0);
    await until(() => answered(w, 'saved').length === first, 'answer one reaches the frame');
    // Answer one settled part one's saves only.
    expect(answered(w, 'saved').map((m) => m.n)).toEqual(Array.from({ length: first }, (_, i) => i));
    // The answer came before the next tick: the second part waits for it.
    expect(w.write).toHaveBeenCalledTimes(1);
    await tick();
    expect(w.write).toHaveBeenCalledTimes(2);
    expect(batchAt(w, 0).changes.length + batchAt(w, 1).changes.length).toBe(20);
    await until(() => answered(w, 'saved').length === 20, 'answer two reaches the frame');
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

  it('a results array of another length refuses every save of the part not-accepted', async () => {
    const w = openWorld({ responses: [{ status: 200, body: { ok: true, revision: 2, prev: 1, results: [] } }] });
    await handshake(w);
    send(w, 0, 'a', '1');
    await turns(4);
    await tick();
    await until(() => w.got.length === 1, 'the answer');
    expect(w.got).toEqual([{ t: 'refused', v: 1, n: 0, why: 'not-accepted' }]);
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
  const cases: Array<[string, string, string]> = [
    ['a refused key does not sink its flush', 'bad\u0000key', '1'],
    ['a value that is not JSON does not sink its flush', 'bad', '{'],
    ['a value nested too deep does not sink its flush', 'bad', `${'['.repeat(33)}${']'.repeat(33)}`],
  ];
  for (const [name, badKey, badValue] of cases) {
    it(name, async () => {
      const w = openWorld();
      await handshake(w);
      send(w, 0, 'first', '1');
      send(w, 1, badKey, badValue);
      send(w, 2, 'second', '2');
      await until(() => answered(w, 'refused').length === 1, 'the bad save is refused');
      expect(answered(w, 'refused')).toEqual([{ t: 'refused', v: 1, n: 1, why: 'not-accepted' }]);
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
