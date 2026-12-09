// The frame's helper and its `localStorage` face (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3
// "Budget", §4.1, §4.3, §7.2 and §8 row T5; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2a.3,
// mutation rows M2-M6, M2-M24, M2-M35 and M2-M36). The helper's TEXT, as `memoryHelperScript` writes it, is run in a fresh jsdom
// realm per case: an `<iframe>` appended to the test document, whose `contentWindow` is a window of its own, and the text is
// handed to that window's `eval`. Nothing here parses the text or reads its source: every case drives what the page would
// see, through `window.pageMemory` and `window.localStorage`.
//
// The clock: the helper's flush is one `setTimeout` of `PAGE_MEMORY_FLUSH_MS`. Each realm's `setTimeout` and `clearTimeout` are
// replaced, before the text runs, by a queue the test fires by hand (`tick`), so no case waits and every case reads the delay
// the helper asked for. The `hello`: the test dispatches a `message` event on the realm's window whose `data` and `ports` are
// defined on a plain `Event`, carrying a fake port; `fakePort.postMessage` records what the helper posts, and the test answers
// by calling `fakePort.onmessage`. Placeholders only.
import { afterEach, describe, expect, it } from 'vitest';
import {
  PAGE_MEMORY_FLUSH_MS, PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_VALUE_BYTES, type PageMemorySeed,
} from '../../shared/pageMemory';
import { PAGE_MEMORY_NOT_HELD } from '../../shared/refusal';
import {
  MEMORY_HELPER_CHARS, MEMORY_HELPER_MARK, MEMORY_SEED_MAX_CHARS, memoryHelperScript,
} from '../src/docs/mockup/memoryHelper';
import { MEMORY_WIRE_VERSION, type KeepOpening, type MemoryOpening } from '../src/docs/mockup/memoryWire';
import { scriptJson } from '../src/docs/mockup/modules';

// ===== The openings =====

const NONCE = '0123456789abcdef0123456789abcdef';
const seedOf = (values: readonly (readonly [string, string, number])[] = []): PageMemorySeed => ({ nonce: NONCE, epoch: 3, revision: 9, values });
const keepOf = (values: readonly (readonly [string, string, number])[] = []): KeepOpening => ({
  mode: 'keep',
  target: { kind: 'project', project: 'project-a', view: ':default', section: 'specs', path: 'x.md' },
  place: { kind: 'default', servedRef: 'abc123', servedVia: 'main' },
  seed: seedOf(values),
});
const readOnlyOf = (values: readonly (readonly [string, string, number])[] = []): MemoryOpening => ({ mode: 'read-only', seed: seedOf(values) });
const NONE: MemoryOpening = { mode: 'none' };

// ===== The realm =====

interface Answer { readonly ok: boolean; readonly why?: string }
interface PageMemoryApi {
  read(key: string): unknown;
  save(key: string, value?: unknown): Promise<Answer>;
}
interface StorageFace {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
  clear(): void;
  key(i: number): string | null;
  readonly length: number;
}
interface HelperWindow {
  eval(text: string): unknown;
  Event: new (type: string) => Event;
  TextEncoder?: typeof TextEncoder;
  setTimeout: (fn: () => void, ms?: number) => number;
  clearTimeout: (id: number) => void;
  addEventListener: (type: string, fn: (e: Event) => void, o?: unknown) => void;
  dispatchEvent(e: Event): boolean;
  pageMemory: PageMemoryApi;
  localStorage: StorageFace;
  sessionStorage: StorageFace;
}
interface FakePort {
  readonly posted: Record<string, unknown>[];
  onmessage: ((e: { readonly data: unknown }) => void) | null;
  postMessage(m: Record<string, unknown>): void;
}
const fakePort = (): FakePort => {
  const port: FakePort = { posted: [], onmessage: null, postMessage(m) { port.posted.push(m); } };
  return port;
};

const frames: HTMLIFrameElement[] = [];
afterEach(() => {
  for (const f of frames.splice(0)) f.remove();
});

function realm(text: string) {
  const frame = document.createElement('iframe');
  document.body.appendChild(frame);
  frames.push(frame);
  const win = frame.contentWindow as unknown as HelperWindow;
  if (win.TextEncoder === undefined) win.TextEncoder = TextEncoder;
  const timers = new Map<number, () => void>();
  const delays: number[] = [];
  let nextId = 1;
  win.setTimeout = (fn, ms) => {
    const id = nextId;
    nextId += 1;
    timers.set(id, fn);
    delays.push(ms ?? 0);
    return id;
  };
  win.clearTimeout = (id) => { timers.delete(id); };
  const listened: string[] = [];
  const add = win.addEventListener.bind(win);
  win.addEventListener = (type, fn, o) => {
    listened.push(type);
    add(type, fn, o);
  };
  const before = new Set(Object.getOwnPropertyNames(win));
  win.eval(text);
  const after = Object.getOwnPropertyNames(win).filter((n) => !before.has(n));
  const deliver = (data: unknown, ports: readonly unknown[]): void => {
    const ev = new win.Event('message');
    Object.defineProperty(ev, 'data', { value: data });
    Object.defineProperty(ev, 'ports', { value: ports });
    win.dispatchEvent(ev);
  };
  return {
    win, timers, delays, listened, added: after,
    pm: win.pageMemory, ls: win.localStorage, ss: win.sessionStorage,
    /** Fire every queued timer once: one flush window has passed. */
    tick(): void {
      const due = [...timers.values()];
      timers.clear();
      for (const fn of due) fn();
    },
    deliver,
    /** The console's one hello, with a fresh fake port; answers the port. */
    hello(): FakePort {
      const port = fakePort();
      deliver({ t: 'hello', v: MEMORY_WIRE_VERSION }, [port]);
      return port;
    },
  };
}

const saved = (n: number, revision = 10) => ({ data: { t: 'saved', v: MEMORY_WIRE_VERSION, n, revision } });
const refused = (n: number, why: string) => ({ data: { t: 'refused', v: MEMORY_WIRE_VERSION, n, why } });
const json = (v: unknown): string => JSON.stringify(v);

/** The promise's answer, or 'pending' when it has not settled by the next task. */
const settled = <T,>(p: Promise<T>): Promise<T | 'pending'> =>
  Promise.race([p, new Promise<'pending'>((r) => { setTimeout(() => r('pending'), 0); })]);

// ===== pageMemory =====

describe('pageMemory.read and save in a keep opening (design §4.1)', () => {
  it('read sees a save at once, and the save is posted on the next flush, after the hello', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    expect(r.pm.read('a')).toBeUndefined();
    const p = r.pm.save('a', { x: 1 });
    expect(json(r.pm.read('a'))).toBe('{"x":1}');
    // Before the port has come nothing is posted, and the change waits.
    r.tick();
    const port = r.hello();
    expect(port.posted).toEqual([{ t: 'ready', v: MEMORY_WIRE_VERSION, nonce: NONCE }]);
    r.tick();
    expect(port.posted.slice(1)).toEqual([{ t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: 'a', value: '{"x":1}' }]);
    expect(await settled(p)).toBe('pending');
    port.onmessage!(saved(0));
    expect(await p).toEqual({ ok: true });
    expect(json(r.pm.read('a'))).toBe('{"x":1}');
  });

  it('read answers the seed\'s values, parsed from their JSON text', () => {
    const r = realm(memoryHelperScript(keepOf([['a', '{"n":[1,2]}', 4], ['b', '"text"', 5]])));
    expect(json(r.pm.read('a'))).toBe('{"n":[1,2]}');
    expect(r.pm.read('b')).toBe('text');
    expect(r.pm.read('absent')).toBeUndefined();
  });

  it('fresh copy: mutating what read answered changes nothing the next read answers', () => {
    const r = realm(memoryHelperScript(keepOf([['a', '{"x":[1]}', 1]])));
    const first = r.pm.read('a') as { x: number[] };
    first.x.push(2);
    expect(json(r.pm.read('a'))).toBe('{"x":[1]}');
    const mine = { y: [1] };
    void r.pm.save('b', mine);
    mine.y.push(2);
    expect(json(r.pm.read('b'))).toBe('{"y":[1]}');
    (r.pm.read('b') as { y: number[] }).y.push(3);
    expect(json(r.pm.read('b'))).toBe('{"y":[1]}');
  });

  it('a refusal falls back to the last confirmed value, for a set, a new key and a removal', async () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"old"', 3]])));
    const port = r.hello();
    const p = r.pm.save('a', 'new');
    expect(r.pm.read('a')).toBe('new');
    expect(r.ls.getItem('a')).toBe('new');
    r.tick();
    port.onmessage!(refused(0, 'changed-elsewhere'));
    expect(await p).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(r.pm.read('a')).toBe('old');
    expect(r.ls.getItem('a')).toBe('old');

    const q = r.pm.save('b', 1);
    expect(r.pm.read('b')).toBe(1);
    r.tick();
    port.onmessage!(refused(1, 'looks-secret'));
    expect(await q).toEqual({ ok: false, why: 'looks-secret' });
    expect(r.pm.read('b')).toBeUndefined();

    const rm = r.pm.save('a', undefined);
    expect(r.pm.read('a')).toBeUndefined();
    r.tick();
    port.onmessage!(refused(2, 'cleared-elsewhere'));
    expect(await rm).toEqual({ ok: false, why: 'cleared-elsewhere' });
    expect(r.pm.read('a')).toBe('old');
  });

  it('after a save lands, a later refusal falls back to the saved value, not the seed\'s', async () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"seed"', 1]])));
    const port = r.hello();
    const first = r.pm.save('a', 'x');
    r.tick();
    port.onmessage!(saved(0));
    expect(await first).toEqual({ ok: true });
    const second = r.pm.save('a', 'y');
    r.tick();
    port.onmessage!(refused(1, 'page-full'));
    expect(await second).toEqual({ ok: false, why: 'page-full' });
    expect(r.pm.read('a')).toBe('x');
  });

  it('a save made through the storage face and refused late falls back, for getItem, to the last confirmed value', () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"seed"', 1]])));
    const port = r.hello();
    // The seed's value is the last confirmed one.
    r.ls.setItem('a', 'x');
    expect(r.ls.getItem('a')).toBe('x');
    r.tick();
    expect(port.posted.at(-1)).toEqual({ t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: 'a', value: '"x"' });
    port.onmessage!(refused(0, 'changed-elsewhere'));
    expect(r.ls.getItem('a')).toBe('seed');
    // A confirmed save of the face is the last confirmed value from then on.
    r.ls.setItem('a', 'y');
    r.tick();
    port.onmessage!(saved(1));
    expect(r.ls.getItem('a')).toBe('y');
    r.ls.setItem('a', 'z');
    r.tick();
    port.onmessage!(refused(2, 'page-full'));
    expect(r.ls.getItem('a')).toBe('y');
    // A key the console never confirmed has no value to fall back to.
    r.ls.setItem('b', '1');
    r.tick();
    port.onmessage!(refused(3, 'looks-secret'));
    expect(r.ls.getItem('b')).toBeNull();
  });

  it('a refusal of an earlier save does not revert a key whose later save still waits or is in flight', async () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"seed"', 1]])));
    const port = r.hello();
    const p1 = r.pm.save('a', 'v1');
    r.tick(); // n0 posted
    const p2 = r.pm.save('a', 'v2'); // waits for the next flush
    port.onmessage!(refused(0, 'changed-elsewhere'));
    expect(await p1).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(r.pm.read('a')).toBe('v2');
    r.tick(); // n1 posted
    expect(port.posted.at(-1)).toEqual({ t: 'save', v: MEMORY_WIRE_VERSION, n: 1, key: 'a', value: '"v2"' });
    // Two posted changes of one key: the earlier one's refusal leaves the later one's value, the later one's refusal reverts.
    const p3 = r.pm.save('a', 'v3');
    r.tick(); // n2 posted
    port.onmessage!(refused(1, 'changed-elsewhere'));
    expect(await p2).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(r.pm.read('a')).toBe('v3');
    port.onmessage!(refused(2, 'changed-elsewhere'));
    expect(await p3).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(r.pm.read('a')).toBe('seed');
  });

  it('an answer for an unknown n, or one that is not on the grammar, is ignored; a known n answers once', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    const port = r.hello();
    const p = r.pm.save('a', 1);
    r.tick();
    port.onmessage!(saved(41));
    port.onmessage!({ data: null });
    port.onmessage!({ data: { t: 'saved', v: 2, n: 0, revision: 1 } });
    expect(await settled(p)).toBe('pending');
    port.onmessage!(saved(0));
    expect(await p).toEqual({ ok: true });
    port.onmessage!(refused(0, 'page-full'));
    expect(r.pm.read('a')).toBe(1);
  });

  it('flush: many saves of a few keys inside one window post one message per changed key, with the latest value', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    const port = r.hello();
    const first: Promise<Answer>[] = [];
    const second: Promise<Answer>[] = [];
    for (let i = 0; i < 50; i += 1) {
      first.push(r.pm.save('a', i));
      second.push(r.pm.save('b', -i));
    }
    // One timer, at the flush window, however many saves; nothing is posted until it fires.
    expect(r.timers.size).toBe(1);
    expect(r.delays).toEqual([PAGE_MEMORY_FLUSH_MS]);
    expect(port.posted).toHaveLength(1);
    r.tick();
    expect(port.posted.slice(1)).toEqual([
      { t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: 'a', value: '49' },
      { t: 'save', v: MEMORY_WIRE_VERSION, n: 1, key: 'b', value: '-49' },
    ]);
    port.onmessage!(saved(0));
    port.onmessage!(refused(1, 'looks-secret'));
    expect((await Promise.all(first)).every((a) => a.ok && a.why === undefined)).toBe(true);
    expect(await Promise.all(second)).toEqual(Array.from({ length: 50 }, () => ({ ok: false, why: 'looks-secret' })));
    // A removal is one message with no `value`, numbered on from the last. A key set and removed in one window the console never
    // saw has no removal to post (carried finding 1 of wave M2b: the flush posts no removal of a key the page does not hold).
    void r.pm.save('a', undefined);
    void r.pm.save('c', 1);
    void r.pm.save('c', undefined);
    r.tick();
    const rest = port.posted.slice(3);
    expect(rest).toHaveLength(1);
    expect(rest[0]).toEqual({ t: 'save', v: MEMORY_WIRE_VERSION, n: 2, key: 'a' });
    expect('value' in rest[0]!).toBe(false);
  });

  it('a save the page\'s own value cannot make into JSON answers not-accepted at once', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    r.hello();
    const loop: { self?: unknown } = {};
    loop.self = loop;
    expect(await settled(r.pm.save('a', loop))).toEqual({ ok: false, why: 'not-accepted' });
    expect(await settled(r.pm.save('a', () => 1))).toEqual({ ok: false, why: 'not-accepted' });
    expect(await settled(r.pm.save('a', Symbol('s')))).toEqual({ ok: false, why: 'not-accepted' });
    expect(r.pm.read('a')).toBeUndefined();
    expect(r.timers.size).toBe(0);
  });

  it('page-full in the frame: the 1 001st key answers at once and is never posted; a value past the byte limit answers value-too-large at once', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    const port = r.hello();
    const kept: Promise<Answer>[] = [];
    for (let i = 0; i < PAGE_MEMORY_MAX_KEYS; i += 1) kept.push(r.pm.save(`k${i}`, i));
    expect(await settled(r.pm.save('one-too-many', 1))).toEqual({ ok: false, why: 'page-full' });
    expect(r.pm.read('one-too-many')).toBeUndefined();
    // A key already held may still change, and a removal frees room.
    void r.pm.save('k0', 'again');
    expect(r.pm.read('k0')).toBe('again');
    void r.pm.save('k1', undefined);
    void kept;
    expect(await settled(r.pm.save('one-more', 1))).toBe('pending');
    r.tick();
    const posts = port.posted.slice(1);
    expect(posts.map((m) => m.key)).not.toContain('one-too-many');
    // 1 001 keys were changed, but `k1` was set and removed inside this window, so the console never saw it and no removal of it goes.
    expect(posts.map((m) => m.key)).not.toContain('k1');
    expect(posts).toHaveLength(PAGE_MEMORY_MAX_KEYS);

    const big = realm(memoryHelperScript(keepOf()));
    big.hello();
    expect(await settled(big.pm.save('big', 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES)))).toEqual({ ok: false, why: 'value-too-large' });
    // Counted in UTF-8 bytes, not in code units: 30 000 euro signs are 90 000 bytes.
    expect(await settled(big.pm.save('wide', '€'.repeat(30_000)))).toEqual({ ok: false, why: 'value-too-large' });
    expect(await settled(big.pm.save('fits', 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES - 2)))).toBe('pending');
    expect(big.timers.size).toBe(1);
  });

  it('page-full in the frame: the page\'s bytes, keys and values together, stop at the limit', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    r.hello();
    const chunk = 'x'.repeat(60_000);
    for (let i = 0; i < 4; i += 1) expect(await settled(r.pm.save(`key${i}`, chunk))).toBe('pending');
    expect(await settled(r.pm.save('key4', chunk))).toEqual({ ok: false, why: 'page-full' });
    // A seed already near the limit counts too.
    const near = realm(memoryHelperScript(keepOf([['a', json('x'.repeat(PAGE_MEMORY_MAX_PAGE_BYTES - 100)), 1]])));
    near.hello();
    expect(await settled(near.pm.save('b', 'y'.repeat(200)))).toEqual({ ok: false, why: 'page-full' });
    expect(await settled(near.pm.save('b', 'y'))).toBe('pending');
  });

  it('the helper keeps no key rule: the empty key and a 201-code-point key are posted, and the console\'s word comes back', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    const port = r.hello();
    const empty = r.pm.save('', 1);
    const long = r.pm.save('k'.repeat(201), 1);
    expect(await settled(empty)).toBe('pending');
    r.tick();
    expect(port.posted.slice(1)).toEqual([
      { t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: '', value: '1' },
      { t: 'save', v: MEMORY_WIRE_VERSION, n: 1, key: 'k'.repeat(201), value: '1' },
    ]);
    port.onmessage!(refused(0, 'not-accepted'));
    port.onmessage!(refused(1, 'not-accepted'));
    expect(await empty).toEqual({ ok: false, why: 'not-accepted' });
    expect(await long).toEqual({ ok: false, why: 'not-accepted' });
  });

  it('the hello: only the exact message with a port is taken, once, and the listener is the only one', () => {
    const r = realm(memoryHelperScript(keepOf()));
    expect(r.listened).toEqual(['message']);
    const decoy = fakePort();
    r.deliver({ t: 'hello', v: MEMORY_WIRE_VERSION, extra: 1 }, [decoy]);
    r.deliver({ t: 'hello', v: 2 }, [decoy]);
    r.deliver({ t: 'hello', v: MEMORY_WIRE_VERSION }, []);
    r.deliver({ t: 'ready', v: MEMORY_WIRE_VERSION }, [decoy]);
    r.deliver(null, [decoy]);
    r.deliver('hello', [decoy]);
    expect(decoy.posted).toEqual([]);
    expect(decoy.onmessage).toBeNull();
    const port = r.hello();
    expect(port.posted).toEqual([{ t: 'ready', v: MEMORY_WIRE_VERSION, nonce: NONCE }]);
    expect(port.onmessage).toBeTypeOf('function');
    const second = r.hello();
    expect(second.posted).toEqual([]);
    expect(second.onmessage).toBeNull();
  });

  it('defines window.pageMemory as a frozen, unwritable, unconfigurable property, and leaks no other global', () => {
    const r = realm(memoryHelperScript(keepOf()));
    expect(r.added).toEqual(['pageMemory']);
    const d = Object.getOwnPropertyDescriptor(r.win, 'pageMemory')!;
    expect(d.writable).toBe(false);
    expect(d.configurable).toBe(false);
    expect(Object.isFrozen(r.pm)).toBe(true);
    expect(Object.keys(r.pm).sort()).toEqual(['read', 'save']);
  });
});

// The two findings carried into wave M2b (design §4.2 "Rate": one flush carries at most 2 000 messages, the removals of the at most
// 1 000 keys the page holds and at most 1 000 keys set). A key's EXPECTED state is the value of its highest-numbered send still
// outstanding, else the value the console confirmed.
describe('the flush sends no removal of a key the page does not hold, and an answer leaves the expected state visible (M2b carried findings 1 and 2)', () => {
  const removals = (posts: readonly Record<string, unknown>[]): number => posts.filter((m) => m['t'] === 'save' && !('value' in m)).length;

  it('A1: a removal of a key the page does not hold posts nothing and answers ok at once; a removal of a held key is posted', async () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"x"', 1]])));
    const port = r.hello();
    const ghost = r.pm.save('ghost', undefined);
    r.tick();
    expect(port.posted.slice(1), 'nothing is posted for a key the page never held').toEqual([]);
    expect(await settled(ghost)).toEqual({ ok: true });
    // CONTROL: a key the console holds is removed by a message.
    const held = r.pm.save('a', undefined);
    r.tick();
    expect(port.posted.slice(1)).toEqual([{ t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: 'a' }]);
    // A second removal of it while the first is still out is not posted (the expected state is already absent), and it waits for
    // the first removal's answer rather than answering ok on its own.
    const again = r.pm.save('a', undefined);
    r.tick();
    expect(port.posted).toHaveLength(2);
    expect(await settled(again)).toBe('pending');
    expect(await settled(held)).toBe('pending');
    port.onmessage!(saved(0));
    expect(await held).toEqual({ ok: true });
    expect(await again).toEqual({ ok: true });
    expect(r.pm.read('a')).toBeUndefined();
  });

  it('A1: a removal not posted behind a removal still out takes that removal\'s refusal, so the page is never told a refused removal landed', async () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"x"', 1]])));
    const port = r.hello();
    const first = r.pm.save('a', undefined);
    r.tick(); // n0, the removal, out
    const second = r.pm.save('a', undefined);
    r.tick(); // not posted
    expect(port.posted).toHaveLength(2);
    port.onmessage!(refused(0, 'changed-elsewhere'));
    expect(await first).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(await second).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(r.pm.read('a')).toBe('x');
  });

  it('A2: a key set and then removed inside one flush window posts nothing, and both promises answer ok', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    const port = r.hello();
    const set = r.pm.save('c', 1);
    const gone = r.pm.save('c', undefined);
    expect(r.pm.read('c')).toBeUndefined();
    r.tick();
    expect(port.posted.slice(1)).toEqual([]);
    expect(await set).toEqual({ ok: true });
    expect(await gone).toEqual({ ok: true });
    expect(r.pm.read('c')).toBeUndefined();
    // The same key set later is a first set as before: nothing of the dropped removal is left behind.
    const again = r.pm.save('c', 2);
    r.tick();
    expect(port.posted.slice(1)).toEqual([{ t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: 'c', value: '2' }]);
    port.onmessage!(saved(0));
    expect(await again).toEqual({ ok: true });
  });

  it('A3: a page holding 1 000 keys removes them and sets 1 000 others in one window, then, before any answer, removes those and sets 1 000 more: no flush carries more than 2 000 messages or 1 000 removals', () => {
    const held = Array.from({ length: PAGE_MEMORY_MAX_KEYS }, (_, i): readonly [string, string, number] => [`k${i}`, '1', 1]);
    const r = realm(memoryHelperScript(keepOf(held)));
    const port = r.hello();
    const keys = (prefix: string): string[] => Array.from({ length: PAGE_MEMORY_MAX_KEYS }, (_, i) => `${prefix}${i}`);
    // Window 1: the held keys go, 1 000 ghosts (never held) are "removed" too, and 1 000 others are set.
    for (const k of keys('k')) void r.pm.save(k, undefined);
    for (const k of keys('g')) void r.pm.save(k, undefined);
    for (const k of keys('s')) void r.pm.save(k, 1);
    r.tick();
    const first = port.posted.slice(1);
    expect(first.length, 'window 1 carries at most 2 000 messages').toBeLessThanOrEqual(2 * PAGE_MEMORY_MAX_KEYS);
    expect(removals(first), 'window 1 carries at most 1 000 removals').toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEYS);
    expect(first.map((m) => m['key']).filter((k) => String(k).startsWith('g')), 'no ghost is posted').toEqual([]);
    // Window 2, before any answer: those 1 000 are removed again (and so are the first window's held keys), and 1 000 more are set.
    for (const k of keys('s')) void r.pm.save(k, undefined);
    for (const k of keys('k')) void r.pm.save(k, undefined);
    for (const k of keys('t')) void r.pm.save(k, 1);
    r.tick();
    const second = port.posted.slice(1 + first.length);
    expect(second.length, 'window 2 carries at most 2 000 messages').toBeLessThanOrEqual(2 * PAGE_MEMORY_MAX_KEYS);
    expect(removals(second), 'window 2 carries at most 1 000 removals').toBeLessThanOrEqual(PAGE_MEMORY_MAX_KEYS);
    // The figure is reached, not undershot: 1 000 removals and 1 000 sets each time.
    expect(removals(first)).toBe(PAGE_MEMORY_MAX_KEYS);
    expect(removals(second)).toBe(PAGE_MEMORY_MAX_KEYS);
    expect(second.length).toBe(2 * PAGE_MEMORY_MAX_KEYS);
  });

  it('B1: an earlier save lands after a later save of the same key was refused: the visible value is the earlier one\'s, for read and for getItem', async () => {
    const r = realm(memoryHelperScript(keepOf()));
    const port = r.hello();
    const p1 = r.pm.save('a', 'one');
    r.tick(); // n0 in flight
    const p2 = r.pm.save('a', 'two');
    r.tick(); // n1 in flight
    expect(r.pm.read('a')).toBe('two');
    // The later number is refused first (the console's hold can refuse it at once): n0 is still out, so the visible value is n0's.
    port.onmessage!(refused(1, 'too-fast'));
    expect(await p2).toEqual({ ok: false, why: 'too-fast' });
    expect(r.pm.read('a')).toBe('one');
    expect(r.ls.getItem('a')).toBe('one');
    port.onmessage!(saved(0));
    expect(await p1).toEqual({ ok: true });
    expect(r.pm.read('a')).toBe('one');
    expect(r.ls.getItem('a')).toBe('one');
  });

  it('B1: the earlier of two sends refused first leaves the later one\'s value; a refusal with nothing else outstanding still falls back to the confirmed value', async () => {
    const r = realm(memoryHelperScript(keepOf([['a', '"seed"', 1]])));
    const port = r.hello();
    void r.pm.save('a', 'one');
    r.tick(); // n0
    void r.pm.save('a', 'two');
    r.tick(); // n1
    port.onmessage!(refused(0, 'changed-elsewhere'));
    expect(r.pm.read('a')).toBe('two');
    port.onmessage!(saved(1));
    expect(r.pm.read('a')).toBe('two');
    expect(r.ls.getItem('a')).toBe('two');
    // Nothing else outstanding: a refusal falls back to what the console confirmed (n1's value now).
    void r.pm.save('a', 'three');
    r.tick(); // n2
    port.onmessage!(refused(2, 'page-full'));
    expect(r.pm.read('a')).toBe('two');
    // A key the console never held falls back to absent when its only send is refused.
    void r.pm.save('b', 1);
    r.tick(); // n3
    port.onmessage!(refused(3, 'looks-secret'));
    expect(r.pm.read('b')).toBeUndefined();
  });
});

describe('pageMemory in the other openings (design §4.1, §5.2, §5.3)', () => {
  it('no memory: a none opening\'s read answers undefined, save answers no-memory-here, setItem does not throw, and no listener is added', async () => {
    const r = realm(memoryHelperScript(NONE));
    expect(r.pm.read('a')).toBeUndefined();
    expect(await settled(r.pm.save('a', 1))).toEqual({ ok: false, why: PAGE_MEMORY_NOT_HELD });
    expect(PAGE_MEMORY_NOT_HELD).toBe('no-memory-here');
    expect(() => r.ls.setItem('a', '1')).not.toThrow();
    expect(r.pm.read('a')).toBeUndefined();
    expect(r.listened).toEqual([]);
    expect(r.timers.size).toBe(0);
  });

  it('read only: read answers the seed\'s value, save answers not-kept-here and posts nothing, and no message listener is added', async () => {
    const r = realm(memoryHelperScript(readOnlyOf([['a', '{"v":1}', 2]])));
    expect(json(r.pm.read('a'))).toBe('{"v":1}');
    expect(await settled(r.pm.save('a', 2))).toEqual({ ok: false, why: 'not-kept-here' });
    expect(await settled(r.pm.save('b', 2))).toEqual({ ok: false, why: 'not-kept-here' });
    expect(json(r.pm.read('a'))).toBe('{"v":1}');
    expect(r.pm.read('b')).toBeUndefined();
    expect(r.listened).toEqual([]);
    expect(r.timers.size).toBe(0);
    // No port was ever taken: a hello has nobody to answer it.
    const port = r.hello();
    expect(port.posted).toEqual([]);
    expect(port.onmessage).toBeNull();
  });
});

// ===== The storage faces =====

describe.each([
  ['keep', () => keepOf([['a', '"seed"', 1]])],
  ['read-only', () => readOnlyOf([['a', '"seed"', 1]])],
  ['none', () => NONE],
] as const)('the localStorage face reads back the visit: %s', (mode, opening) => {
  const text = (): string => memoryHelperScript(opening());
  const seeded = mode !== 'none';

  it('setItem then getItem answers the string, removeItem and clear take effect, and key and length agree', () => {
    const r = realm(text());
    if (mode === 'keep') r.hello();
    expect(r.ls.getItem('a')).toBe(seeded ? 'seed' : null);
    r.ls.setItem('a', '1');
    expect(r.ls.getItem('a')).toBe('1');
    r.ls.setItem('b', '2');
    expect(r.ls.length).toBe(2);
    expect(r.ls.key(0)).toBe('a');
    expect(r.ls.key(1)).toBe('b');
    expect(r.ls.key(2)).toBeNull();
    expect(r.ls.getItem('missing')).toBeNull();
    r.ls.removeItem('a');
    expect(r.ls.getItem('a')).toBeNull();
    expect(r.ls.length).toBe(1);
    expect(r.ls.key(0)).toBe('b');
    r.ls.setItem('c', 'x');
    r.ls.clear();
    expect(r.ls.length).toBe(0);
    expect(r.ls.key(0)).toBeNull();
    expect(r.ls.getItem('b')).toBeNull();
    // The bare name in the page's own script is the same face.
    r.win.eval("localStorage.setItem('z', '9')");
    expect(r.win.eval("localStorage.getItem('z')")).toBe('9');
  });

  it('a value that is not a string is kept as its text, a non-string stored value reads back as its JSON text', () => {
    const r = realm(memoryHelperScript(mode === 'keep' ? keepOf([['n', '{"a":1}', 1], ['s', '"str"', 1]]) : mode === 'read-only' ? readOnlyOf([['n', '{"a":1}', 1], ['s', '"str"', 1]]) : NONE));
    r.ls.setItem('num', 5 as unknown as string);
    expect(r.ls.getItem('num')).toBe('5');
    if (seeded) {
      expect(r.ls.getItem('n')).toBe('{"a":1}');
      expect(r.ls.getItem('s')).toBe('str');
    }
  });

  it('what the visit wrote lives for the visit only: nothing is posted but in keep, and a second realm starts from the seed again', () => {
    const r = realm(text());
    const port = mode === 'keep' ? r.hello() : null;
    r.ls.setItem('a', '1');
    r.tick();
    if (port === null) {
      // No port is ever taken: no timer, no listener, nothing posted anywhere.
      expect(r.timers.size).toBe(0);
      expect(r.listened).toEqual([]);
    } else {
      expect(port.posted.slice(1)).toEqual([{ t: 'save', v: MEMORY_WIRE_VERSION, n: 0, key: 'a', value: '"1"' }]);
    }
    const again = realm(text());
    expect(again.ls.getItem('a')).toBe(seeded ? 'seed' : null);
    // pageMemory.read is not widened by the face: it answers what the console confirmed (the seed), or nothing.
    if (mode !== 'keep') expect(r.pm.read('a')).toBe(seeded ? 'seed' : undefined);
  });

  it('setItem throws QuotaExceededError for a value past the limit and for a full page, and for nothing else', () => {
    const r = realm(text());
    if (mode === 'keep') r.hello();
    let thrown: unknown;
    try {
      r.ls.setItem('big', 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES));
    } catch (e) {
      thrown = e;
    }
    expect((thrown as { name?: string }).name).toBe('QuotaExceededError');
    expect(r.ls.getItem('big')).toBeNull();
    for (let i = 0; i < PAGE_MEMORY_MAX_KEYS; i += 1) {
      try {
        r.ls.setItem(`k${i}`, 'v');
      } catch (e) {
        // Only a seeded key can leave less room than the limit; the face is full here.
        expect((e as { name?: string }).name).toBe('QuotaExceededError');
      }
    }
    expect(() => r.ls.setItem('one-too-many', 'v')).toThrowError(/./);
    r.ls.clear();
    // However often it is called, setItem never throws for that (mutation row M2-M6): 5 000 calls of one key.
    for (let i = 0; i < 5_000; i += 1) r.ls.setItem('typed', `text ${i}`);
    expect(r.ls.getItem('typed')).toBe('text 4999');
  });

  it('sessionStorage is a face of its own over an empty map: it never posts, holds no seed, and lives for the visit', () => {
    const r = realm(text());
    if (mode === 'keep') r.hello();
    expect(r.ss.getItem('a')).toBeNull();
    expect(r.ss.length).toBe(0);
    r.ss.setItem('a', '1');
    r.ss.setItem('b', '2');
    expect(r.ss.getItem('a')).toBe('1');
    expect(r.ss.length).toBe(2);
    expect(r.ss.key(1)).toBe('b');
    r.ss.removeItem('a');
    expect(r.ss.getItem('a')).toBeNull();
    r.ss.clear();
    expect(r.ss.length).toBe(0);
    r.ss.setItem('c', '3');
    // The two faces are separate, and the session one posted nothing.
    expect(r.ls.getItem('c')).toBeNull();
    r.tick();
    expect(r.timers.size).toBe(0);
    expect(realm(text()).ss.getItem('c')).toBeNull();
  });
});

// ===== The text's own terms (design §3.3 "Budget", §8 row T5) =====

/** The ceiling plan Task M2a.3 asks for: `MEMORY_HELPER_CHARS`, measured when the helper was written (4 016 characters), rounded
 *  up to the next 1 000. The helper's growth past it is a reviewed change: raise this figure in the commit that grows the text. */
const HELPER_CEILING = 5_000;

const FLOOR_SEED: PageMemorySeed = { nonce: 'f'.repeat(32), epoch: Number.MAX_SAFE_INTEGER, revision: Number.MAX_SAFE_INTEGER, values: [] };

describe('the helper\'s own size and its seed\'s', () => {
  it('the helper\'s ceiling: MEMORY_HELPER_CHARS equals the longest seedless text the writer returns for the three openings, and stays under the ceiling', () => {
    const none = memoryHelperScript(NONE).length;
    const keep = memoryHelperScript({ ...keepOf(), seed: FLOOR_SEED }).length;
    const readOnly = memoryHelperScript({ mode: 'read-only', seed: FLOOR_SEED }).length;
    expect(MEMORY_HELPER_CHARS).toBe(Math.max(none, keep, readOnly));
    // The seedless text with a seed's frame is longer than the none text, so a count from none alone is short.
    expect(MEMORY_HELPER_CHARS).toBeGreaterThan(none);
    expect(MEMORY_HELPER_CHARS).toBeLessThanOrEqual(HELPER_CEILING);
    process.stdout.write(`M2a.3 measured: MEMORY_HELPER_CHARS ${MEMORY_HELPER_CHARS}, MEMORY_SEED_MAX_CHARS ${MEMORY_SEED_MAX_CHARS}, ceiling ${HELPER_CEILING}\n`);
  });

  it('the frame term holds: a worst-case seed gives a text no longer than MEMORY_HELPER_CHARS + MEMORY_SEED_MAX_CHARS', () => {
    // 1 000 distinct keys of `<` and `>` (each written as six characters), values that are strings of `<`, keys and value
    // texts together exactly the page limit in bytes, every number at the largest safe integer.
    const keys = Array.from({ length: PAGE_MEMORY_MAX_KEYS }, (_, i) => i.toString(2).padStart(10, '0').replace(/0/g, '<').replace(/1/g, '>'));
    const keyBytes = keys.reduce((n, k) => n + k.length, 0);
    const rest = PAGE_MEMORY_MAX_PAGE_BYTES - keyBytes;
    const base = Math.floor(rest / PAGE_MEMORY_MAX_KEYS);
    const extra = rest - base * PAGE_MEMORY_MAX_KEYS;
    const values = keys.map((k, i): readonly [string, string, number] => [k, json('<'.repeat(base + (i < extra ? 1 : 0) - 2)), Number.MAX_SAFE_INTEGER]);
    expect(values.reduce((n, [k, v]) => n + k.length + v.length, 0)).toBe(PAGE_MEMORY_MAX_PAGE_BYTES);
    const seed: PageMemorySeed = { ...FLOOR_SEED, values };
    for (const opening of [{ ...keepOf(), seed }, { mode: 'read-only', seed }] as const) {
      const text = memoryHelperScript(opening);
      expect(text.length).toBeLessThanOrEqual(MEMORY_HELPER_CHARS + MEMORY_SEED_MAX_CHARS);
      // The bound is not slack by a wide margin: the text really does grow by about six characters a byte.
      expect(text.length).toBeGreaterThan(MEMORY_HELPER_CHARS + 6 * PAGE_MEMORY_MAX_PAGE_BYTES * 0.9);
    }
    expect(MEMORY_SEED_MAX_CHARS).toBeGreaterThanOrEqual(6 * PAGE_MEMORY_MAX_PAGE_BYTES);
  });

  it('no byte can end the text: the head and the tail hold none of the strings that end, open or nest a script element', () => {
    const none = memoryHelperScript(NONE);
    const config = scriptJson({ m: 'none', s: null });
    const parts = none.split(config);
    expect(parts).toHaveLength(2);
    for (const part of parts) {
      const lower = part.toLowerCase();
      for (const banned of ['</script', '<!--', '<script', '<iframe', 'srcdoc', 'default-src', '</']) {
        expect(lower, banned).not.toContain(banned);
      }
    }
    expect(parts[0]!.startsWith(MEMORY_HELPER_MARK)).toBe(true);
    // A seed's own bytes are written by scriptJson alone: a hostile key and value leave no banned string in the whole text.
    const hostile = '</script><!--<script --> <iframe srcdoc default-src>';
    const text = memoryHelperScript(keepOf([[hostile, json(hostile), 1]]));
    for (const banned of ['</script', '<!--', '<script', '-->', '<iframe', ' ']) expect(text.toLowerCase(), banned).not.toContain(banned);
    const r = realm(text);
    expect(r.pm.read(hostile)).toBe(hostile);
  });

  it('the helper\'s mark differs from the fetch shim\'s, and the text begins with it', () => {
    expect(MEMORY_HELPER_MARK).not.toBe('(function(t){');
    expect(memoryHelperScript(keepOf()).startsWith(MEMORY_HELPER_MARK)).toBe(true);
    expect(memoryHelperScript(NONE).startsWith(MEMORY_HELPER_MARK)).toBe(true);
  });

  it('whether saves may be posted is read from the opening\'s mode, never from the seed: the same seed text under read-only posts nothing', () => {
    const seed = seedOf([['a', '1', 1]]);
    const kept = realm(memoryHelperScript({ ...keepOf(), seed }));
    const only = realm(memoryHelperScript({ mode: 'read-only', seed }));
    expect(kept.listened).toEqual(['message']);
    expect(only.listened).toEqual([]);
  });
});
