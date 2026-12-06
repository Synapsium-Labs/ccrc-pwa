// The memory port's wire decider (design `docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4.2, §6.3,
// §7.2; plan `docs/superpowers/plans/2026-12-05-docs-interactive-pages.md` Task M2a.1). `memoryWire.ts` is ring L1: every
// decision the port's worker and the port owner make about a message, a rate, a batch's cut and an answer is a pure
// function there, so this file runs them with no worker, no port and no clock. The case names are the plan's mutation rows'
// (M2-M1 "sliding window", M2-M2 and M2-M15 "every grammar refusal", M2-M3 "answer sorting", M2-M27 "cut at the body limit").
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PAGE_MEMORY_BATCH_ID_RE, PAGE_MEMORY_DROP_LIMIT, PAGE_MEMORY_MAX_BODY_BYTES, PAGE_MEMORY_MAX_CHANGES,
  PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_MESSAGE_UNITS, PAGE_MEMORY_MAX_PAGE_BYTES, PAGE_MEMORY_MAX_VALUE_BYTES, PAGE_MEMORY_RATE_MAX,
  PAGE_MEMORY_RATE_WINDOW_MS, PAGE_MEMORY_RETRY_CEILING_MS, PAGE_MEMORY_RETRY_FIRST_MS, PAGE_MEMORY_WHY, pageMemoryUtf8Bytes,
  type PageMemoryAnswer, type PageMemoryPlace, type PageMemoryWhy,
} from '../../shared/pageMemory';
import {
  MEMORY_HOLD_MAX_BYTES, MEMORY_HOLD_MAX_CHANGES, MEMORY_HOLD_MAX_NUMBER_BYTES, MEMORY_WIRE_VERSION, answersByEntry, barAfter,
  batchIdOf, changesOf, coalesceEntry, cutAtBodyLimit, dropVerdict, firstNote, holdAfterSend, holdOf, holdVerdict, numbersOf,
  parseFrameMessage, rateVerdict, refusalRows, retryDelay, saveVerdict, seenAfter, sortAnswer, tallyOf, tickStep, unsavedOnLeave,
  type FrameOp, type HoldTally, type PendingSave, type RateWindow, type SaveAnswer, type SaveOp,
} from '../src/docs/mockup/memoryWire';

const NONCE = '0123456789abcdef0123456789abcdef';
const PLACE: PageMemoryPlace = { kind: 'default', servedRef: 'abc123', servedVia: 'main' };
const FRAME = { epoch: 3, place: PLACE } as const;
const NO_SEEN: ReadonlyMap<string, number> = new Map();

const ready = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ t: 'ready', v: 1, nonce: NONCE, ...extra });
const save = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({ t: 'save', v: 1, n: 0, key: 'k', value: '1', ...extra });
/** A held entry standing for the saves `ns` (oldest first), built the way the wire builds one: by `coalesceEntry`, save by save. */
const pend = (key: string, value: string | undefined, ...ns: number[]): PendingSave => {
  let entry: PendingSave | undefined;
  for (const n of ns) entry = coalesceEntry(entry, { n, key, value });
  return entry!;
};
/** The settle's answers as a map by save number, from the rows the wire answers per entry. */
const answersByN = (part: readonly PendingSave[], answer: PageMemoryAnswer): ReadonlyMap<number, SaveAnswer> | 'mismatch' => {
  const rows = answersByEntry(part, answer);
  return rows === 'mismatch' ? rows : new Map(rows.flatMap((r) => r.ns.map((n) => [n, r.answer] as const)));
};
/** A save the frame sent, as `parseFrameMessage` answers it. */
const op = (n: number, key: string, value: string | undefined): SaveOp => ({ t: 'save', n, key, value });

/** What the server measures of a part: the body's real JSON, UTF-8 counted. */
const realBytes = (part: readonly PendingSave[], seen: ReadonlyMap<string, number> = NO_SEEN): number =>
  pageMemoryUtf8Bytes(JSON.stringify({ id: '0'.repeat(32), epoch: FRAME.epoch, place: FRAME.place, changes: changesOf(part, seen) }));

describe('every grammar refusal', () => {
  const parse = (data: unknown, o: { nonce?: string; ready?: boolean; ports?: number } = {}): FrameOp | null =>
    parseFrameMessage(data, o.nonce ?? NONCE, o.ready ?? true, o.ports ?? 0);

  it('answers the wire version as 1', () => {
    expect(MEMORY_WIRE_VERSION).toBe(1);
  });

  it('parses a correct ready and a correct save', () => {
    expect(parse(ready(), { ready: false })).toEqual({ t: 'ready', nonce: NONCE });
    expect(parse(save({ n: 4, key: 'a', value: '[1]' }))).toEqual({ t: 'save', n: 4, key: 'a', value: '[1]' });
    const removal = parse({ t: 'save', v: 1, n: 5, key: 'a' });
    expect(removal).toEqual({ t: 'save', n: 5, key: 'a', value: undefined });
  });

  it('drops a message that is not a plain object', () => {
    class Shaped { t = 'ready'; v = 1; nonce = NONCE; }
    for (const data of [null, undefined, [], [ready()], 'x', 5, true, new Shaped()]) {
      expect(parse(data, { ready: false })).toBeNull();
    }
    // An object with no prototype is plain.
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, ready());
    expect(parse(bare, { ready: false })).toEqual({ t: 'ready', nonce: NONCE });
  });

  it('drops an unknown op', () => {
    expect(parse({ t: 'read', v: 1 })).toBeNull();
    expect(parse({ v: 1 })).toBeNull();
    expect(parse({ t: 5, v: 1 })).toBeNull();
  });

  it('drops an extra key on a ready and on a save, and a missing one', () => {
    expect(parse(ready({ extra: 1 }), { ready: false })).toBeNull();
    expect(parse(save({ extra: 1 }))).toBeNull();
    expect(parse({ t: 'ready', v: 1 }, { ready: false })).toBeNull();
    expect(parse({ t: 'save', v: 1, n: 1 })).toBeNull();
    expect(parse({ t: 'save', v: 1, key: 'k' })).toBeNull();
  });

  it('drops an own __proto__ key', () => {
    const proto = JSON.parse(`{"__proto__":1,"t":"ready","v":1,"nonce":"${NONCE}"}`) as unknown;
    expect(parse(proto, { ready: false })).toBeNull();
    const protoSave = JSON.parse('{"__proto__":{},"t":"save","v":1,"n":0,"key":"k"}') as unknown;
    expect(parse(protoSave)).toBeNull();
  });

  it('drops a version that is not 1', () => {
    expect(parse(ready({ v: 2 }), { ready: false })).toBeNull();
    expect(parse(ready({ v: '1' }), { ready: false })).toBeNull();
    const noVersion = ready();
    delete noVersion.v;
    expect(parse(noVersion, { ready: false })).toBeNull();
    expect(parse(save({ v: 2 }))).toBeNull();
  });

  it('drops a message that carried ports', () => {
    expect(parse(ready(), { ready: false, ports: 1 })).toBeNull();
    expect(parse(save(), { ports: 2 })).toBeNull();
    expect(parse(ready(), { ready: false, ports: 0 })).not.toBeNull();
  });

  it('drops a message one unit past the size limit and parses its control one unit under', () => {
    // The sum of every own string field's length: 't' is four units, so the key fills the rest.
    const keyFor = (total: number): string => 'a'.repeat(total - 'save'.length);
    expect(parse({ t: 'save', v: 1, n: 0, key: keyFor(PAGE_MEMORY_MAX_MESSAGE_UNITS + 1) })).toBeNull();
    expect(parse({ t: 'save', v: 1, n: 0, key: keyFor(PAGE_MEMORY_MAX_MESSAGE_UNITS) })).not.toBeNull();
    // Over the limit across two fields.
    const half = Math.floor(PAGE_MEMORY_MAX_MESSAGE_UNITS / 2);
    expect(parse({ t: 'save', v: 1, n: 0, key: 'a'.repeat(half), value: '1'.repeat(half) })).toBeNull();
  });

  it('measures the size before any other field is read', () => {
    // A wrong version and an extra key do not matter: the oversize message is dropped either way, and a huge array under a
    // field the grammar does not know is refused by the shape, not read for its size.
    expect(parse({ t: 'save', v: 9, n: 0, key: 'a'.repeat(PAGE_MEMORY_MAX_MESSAGE_UNITS) })).toBeNull();
    expect(parse({ t: 'save', v: 1, n: 0, key: 'k', extra: new Array(100_000).fill('x') })).toBeNull();
  });

  it('drops a ready with the wrong nonce, and parses it with the right one', () => {
    expect(parse(ready({ nonce: 'f'.repeat(32) }), { ready: false })).toBeNull();
    expect(parse(ready(), { ready: false })).toEqual({ t: 'ready', nonce: NONCE });
  });

  it('drops a ready whose nonce is not a batch-id-shaped string', () => {
    for (const nonce of ['', 'ABCDEF0123456789ABCDEF0123456789', NONCE.slice(1), `${NONCE}0`, 7, null]) {
      expect(PAGE_MEMORY_BATCH_ID_RE.test(String(nonce))).toBe(false);
      expect(parse(ready({ nonce }), { ready: false, nonce: String(nonce) })).toBeNull();
    }
  });

  it('drops a second ready', () => {
    expect(parse(ready(), { ready: true })).toBeNull();
  });

  it('drops a save before a correct ready', () => {
    expect(parse(save(), { ready: false })).toBeNull();
  });

  it('drops a save whose n is not a whole number from 0 up to 2 ** 31 (exclusive)', () => {
    for (const n of [-1, 0.5, 2 ** 31, 2 ** 40, NaN, Infinity, '1', null, undefined]) {
      expect(parse(save({ n }))).toBeNull();
    }
    expect(parse(save({ n: 0 }))).not.toBeNull();
    expect(parse(save({ n: 2 ** 31 - 1 }))).not.toBeNull();
  });

  it('drops a save whose key is not a string, and one whose value is present but not a string', () => {
    expect(parse(save({ key: 5 }))).toBeNull();
    expect(parse(save({ key: undefined }))).toBeNull();
    expect(parse(save({ value: undefined }))).toBeNull();
    expect(parse(save({ value: 7 }))).toBeNull();
    expect(parse(save({ value: null }))).toBeNull();
    expect(parse(save({ value: ['1'] }))).toBeNull();
  });

  it('reads own properties only, never the prototype chain', () => {
    const inherited = Object.create({ nonce: NONCE }) as Record<string, unknown>;
    Object.assign(inherited, { t: 'ready', v: 1 });
    // Its prototype is not Object.prototype, so it is not a plain object at all.
    expect(parse(inherited, { ready: false })).toBeNull();
  });
});

describe('value at the limit answered', () => {
  /** A JSON string text of exactly `bytes` UTF-8 bytes. */
  const textOf = (bytes: number): string => `"${'a'.repeat(bytes - 2)}"`;

  it('parses a value one byte over the limit and answers it value-too-large, never dropping it', () => {
    const value = textOf(PAGE_MEMORY_MAX_VALUE_BYTES + 1);
    expect(pageMemoryUtf8Bytes(value)).toBe(PAGE_MEMORY_MAX_VALUE_BYTES + 1);
    const parsed = parseFrameMessage({ t: 'save', v: 1, n: 1, key: 'k', value }, NONCE, true, 0);
    expect(parsed).not.toBeNull();
    expect(saveVerdict(parsed as SaveOp)).toEqual({ ok: false, why: 'value-too-large' });
  });

  it('admits a value of exactly the limit', () => {
    const value = textOf(PAGE_MEMORY_MAX_VALUE_BYTES);
    const parsed = parseFrameMessage({ t: 'save', v: 1, n: 1, key: 'k', value }, NONCE, true, 0);
    expect(parsed).not.toBeNull();
    expect(saveVerdict(parsed as SaveOp)).toEqual({ ok: true, change: { key: 'k', value } });
  });

  it('answers a value whose bytes pass the limit though its units do not', () => {
    // 22 000 characters of three bytes each: 66 000 bytes, under the limit in units.
    const value = `"${'€'.repeat(22_000)}"`;
    expect(value.length).toBeLessThan(PAGE_MEMORY_MAX_VALUE_BYTES);
    expect(pageMemoryUtf8Bytes(value)).toBeGreaterThan(PAGE_MEMORY_MAX_VALUE_BYTES);
    expect(saveVerdict(op(1, 'k', value))).toEqual({ ok: false, why: 'value-too-large' });
  });

  it('admits a value padded with whitespace past the limit whose canonical JSON is small, and carries the canonical text', () => {
    // The server measures the canonical JSON, never the text the page wrote, so padding is no reason to refuse.
    const padded = `${' '.repeat(PAGE_MEMORY_MAX_VALUE_BYTES + 1)}[1, 2]`;
    expect(padded.length).toBeGreaterThan(PAGE_MEMORY_MAX_VALUE_BYTES);
    expect(padded.length).toBeLessThanOrEqual(PAGE_MEMORY_MAX_MESSAGE_UNITS);
    const parsed = parseFrameMessage({ t: 'save', v: 1, n: 1, key: 'k', value: padded }, NONCE, true, 0);
    expect(parsed).not.toBeNull();
    expect(saveVerdict(parsed as SaveOp)).toEqual({ ok: true, change: { key: 'k', value: '[1,2]' } });
  });
});

describe('a key the key rule refuses is answered, never batched', () => {
  const parseKey = (key: string): FrameOp | null => parseFrameMessage({ t: 'save', v: 1, n: 2, key, value: '1' }, NONCE, true, 0);

  it('parses each bad key and answers it not-accepted', () => {
    const lone = '\ud800';
    for (const key of ['', 'a\u0001b', 'a\u007fb', 'a\u0085b', 'a'.repeat(201), '\u{1d11e}'.repeat(201), lone, `x${lone}`]) {
      const parsed = parseKey(key);
      expect(parsed, JSON.stringify(key)).not.toBeNull();
      expect(saveVerdict(parsed as SaveOp)).toEqual({ ok: false, why: 'not-accepted' });
    }
  });

  it('admits a key of 200 code points, in units or in code points', () => {
    expect(saveVerdict(op(1, 'a'.repeat(200), '1')).ok).toBe(true);
    expect(saveVerdict(op(1, '\u{1d11e}'.repeat(200), '1')).ok).toBe(true);
  });

  it('answers a removal of a bad key the same way', () => {
    expect(saveVerdict(op(1, '', undefined))).toEqual({ ok: false, why: 'not-accepted' });
  });
});

describe('a value nested too deep is answered, never batched', () => {
  const nested = (depth: number): string => '['.repeat(depth) + ']'.repeat(depth);

  it('refuses 33 nested arrays and admits 32', () => {
    expect(saveVerdict(op(1, 'k', nested(33)))).toEqual({ ok: false, why: 'not-accepted' });
    expect(saveVerdict(op(1, 'k', nested(32)))).toEqual({ ok: true, change: { key: 'k', value: nested(32) } });
  });

  it('refuses text that is not JSON', () => {
    for (const value of ['{', '', 'undefined', "{'a':1}", '1 2', 'NaN']) {
      expect(saveVerdict(op(1, 'k', value)), JSON.stringify(value)).toEqual({ ok: false, why: 'not-accepted' });
    }
  });

  it('admits a removal, with value undefined', () => {
    expect(saveVerdict(op(1, 'k', undefined))).toEqual({ ok: true, change: { key: 'k', value: undefined } });
  });

  it('hands on the canonical text the value check wrote', () => {
    expect(saveVerdict(op(1, 'k', ' [1, 2] '))).toEqual({ ok: true, change: { key: 'k', value: '[1,2]' } });
    expect(saveVerdict(op(1, 'k', '{ "a" : 1 }'))).toEqual({ ok: true, change: { key: 'k', value: '{"a":1}' } });
  });
});

describe('sliding window', () => {
  const empty: RateWindow = { arrivals: [] };
  /** Feed arrivals in order, answering each verdict and the last window. */
  const feed = (times: readonly number[], from: RateWindow = empty): { verdicts: ('ok' | 'too-fast')[]; window: RateWindow } => {
    let window = from;
    const verdicts: ('ok' | 'too-fast')[] = [];
    for (const now of times) {
      const r = rateVerdict(window, now);
      window = r.window;
      verdicts.push(r.verdict);
    }
    return { verdicts, window };
  };

  it('admits the cap inside one window and refuses the next', () => {
    // The cap's worth of arrivals, spread over the first 499 ms, then one more at the last of them.
    const times = Array.from({ length: PAGE_MEMORY_RATE_MAX + 1 }, (_, i) => 1000 + Math.floor((i * (PAGE_MEMORY_RATE_WINDOW_MS - 1)) / PAGE_MEMORY_RATE_MAX));
    const { verdicts } = feed(times);
    expect(verdicts.length).toBe(PAGE_MEMORY_RATE_MAX + 1);
    expect(verdicts.slice(0, PAGE_MEMORY_RATE_MAX).every((v) => v === 'ok')).toBe(true);
    expect(verdicts[PAGE_MEMORY_RATE_MAX]).toBe('too-fast');
  });

  it('admits a stream spread so that no window holds more than the cap', () => {
    const gap = PAGE_MEMORY_RATE_WINDOW_MS / PAGE_MEMORY_RATE_MAX; // 0.125 ms: exactly the cap in any one window
    const times = Array.from({ length: 3 * PAGE_MEMORY_RATE_MAX }, (_, i) => 5_000 + i * gap);
    const { verdicts } = feed(times);
    expect(verdicts.every((v) => v === 'ok')).toBe(true);
  });

  it('admits two flushes of half the cap arriving 432 ms apart', () => {
    const half = PAGE_MEMORY_RATE_MAX / 2;
    const first = Array.from({ length: half }, () => 10_000);
    const second = Array.from({ length: half }, () => 10_432);
    const { verdicts } = feed([...first, ...second]);
    expect(verdicts.every((v) => v === 'ok')).toBe(true);
  });

  it('is sliding, not a fixed bucket: a burst before a boundary and one after meet in one window', () => {
    // 3 000 at t = 499 and 3 000 at t = 501: a bucket reset at 500 would admit all of them; one 500 ms window holds both
    // bursts, so the 1 001st of the second burst is the first refused.
    const burst = 3_000;
    const before = feed(Array.from({ length: burst }, () => 499));
    expect(before.verdicts.every((v) => v === 'ok')).toBe(true);
    const after = feed(Array.from({ length: burst }, () => 501), before.window);
    const room = PAGE_MEMORY_RATE_MAX - burst;
    expect(after.verdicts.slice(0, room).every((v) => v === 'ok')).toBe(true);
    expect(after.verdicts[room]).toBe('too-fast');
    expect(after.verdicts.slice(room).every((v) => v === 'too-fast')).toBe(true);
  });

  it('lets old arrivals fall out of the window', () => {
    const full = feed(Array.from({ length: PAGE_MEMORY_RATE_MAX }, () => 100));
    expect(rateVerdict(full.window, 100).verdict).toBe('too-fast');
    // At exactly one window later the arrivals at 100 no longer count (kept only when later than now - window).
    const later = rateVerdict(full.window, 100 + PAGE_MEMORY_RATE_WINDOW_MS);
    expect(later.verdict).toBe('ok');
    expect(later.window.arrivals).toEqual([100 + PAGE_MEMORY_RATE_WINDOW_MS]);
  });

  it('does not grow the window for a refused message, and never mutates its input', () => {
    const full = feed(Array.from({ length: PAGE_MEMORY_RATE_MAX }, () => 100)).window;
    const before = [...full.arrivals];
    const refused = rateVerdict(full, 101);
    expect(refused.verdict).toBe('too-fast');
    expect(refused.window.arrivals.length).toBe(PAGE_MEMORY_RATE_MAX);
    expect(full.arrivals).toEqual(before);
    const small: RateWindow = { arrivals: [1, 2] };
    const admitted = rateVerdict(small, 3);
    expect(admitted.window.arrivals).toEqual([1, 2, 3]);
    expect(small.arrivals).toEqual([1, 2]);
  });
});

describe('sixteen drops close', () => {
  it('keeps at 15 and closes at 16', () => {
    expect(PAGE_MEMORY_DROP_LIMIT).toBe(16);
    expect(dropVerdict(0)).toBe('keep');
    expect(dropVerdict(PAGE_MEMORY_DROP_LIMIT - 1)).toBe('keep');
    expect(dropVerdict(PAGE_MEMORY_DROP_LIMIT)).toBe('close');
    expect(dropVerdict(PAGE_MEMORY_DROP_LIMIT + 10)).toBe('close');
  });
});

describe('first note', () => {
  it('is true for a word not yet noted, false for one already noted', () => {
    const noted = new Set<PageMemoryWhy>(['too-fast']);
    expect(firstNote(noted, 'too-fast')).toBe(false);
    expect(firstNote(noted, 'not-accepted')).toBe(true);
    expect(noted.size).toBe(1); // it decides; the owner adds
  });
});

describe('coalesceEntry', () => {
  /** What the port owner does with each save: set the one entry the wire answers into its map. */
  const store = (pending: Map<string, PendingSave>, s: { n: number; key: string; value: string | undefined }): void => {
    pending.set(s.key, coalesceEntry(pending.get(s.key), s));
  };

  it('keeps the order of each key\'s first save, takes the latest value and adds the number', () => {
    const pending = new Map<string, PendingSave>();
    store(pending, { n: 1, key: 'a', value: '1' });
    store(pending, { n: 2, key: 'b', value: '2' });
    store(pending, { n: 3, key: 'a', value: '3' });
    store(pending, { n: 4, key: 'c', value: undefined });
    store(pending, { n: 5, key: 'b', value: undefined });
    expect([...pending.keys()]).toEqual(['a', 'b', 'c']);
    const facts = (key: string): unknown => {
      const e = pending.get(key)!;
      return { key: e.key, value: e.value, ns: numbersOf(e.ns) };
    };
    expect(facts('a')).toEqual({ key: 'a', value: '3', ns: [1, 3] });
    expect(facts('b')).toEqual({ key: 'b', value: undefined, ns: [2, 5] });
    expect(facts('c')).toEqual({ key: 'c', value: undefined, ns: [4] });
  });

  it('answers a new entry and leaves the earlier one untouched', () => {
    const earlier = pend('a', '1', 1);
    const next = coalesceEntry(earlier, { n: 2, key: 'a', value: '2' });
    expect(next).not.toBe(earlier);
    expect({ value: earlier.value, ns: numbersOf(earlier.ns) }).toEqual({ value: '1', ns: [1] });
    expect({ value: next.value, ns: numbersOf(next.ns) }).toEqual({ value: '2', ns: [1, 2] });
    expect(numbersOf(coalesceEntry(undefined, { n: 3, key: 'z', value: '1' }).ns)).toEqual([3]);
  });

  it('shares the list of numbers: the new entry\'s tail is the very object of the earlier entry\'s list, so a save copies nothing', () => {
    let entry = coalesceEntry(undefined, { n: 0, key: 'k', value: '1' });
    for (let n = 1; n <= 2000; n += 1) {
      const next = coalesceEntry(entry, { n, key: 'k', value: '1' });
      // A copy of the list per save, however cheap, is a different object: this holds only when no cell is copied.
      expect(next.ns.rest).toBe(entry.ns);
      entry = next;
    }
    expect(numbersOf(entry.ns)).toEqual(Array.from({ length: 2001 }, (_, i) => i));
  });

  it('carries its own running counts: the decimal bytes of every number, and the content bytes of its own key and value', () => {
    const one = coalesceEntry(undefined, { n: 7, key: 'k', value: '"é"' });
    expect({ numberBytes: one.numberBytes, contentBytes: one.contentBytes }).toEqual({ numberBytes: 1, contentBytes: 1 + 4 });
    const two = coalesceEntry(one, { n: 12_345, key: 'k', value: undefined });
    // The numbers add up (7 and 12 345: one and five bytes); the content is the latest save's own: a removal is its key only.
    expect({ numberBytes: two.numberBytes, contentBytes: two.contentBytes }).toEqual({ numberBytes: 6, contentBytes: 1 });
  });
});

describe('the hold the port owner keeps outside the batch in flight', () => {
  const EMPTY: HoldTally = { changes: 0, bytes: 0, numbers: 0 };
  /** The save a page's message becomes once the worker admitted it. */
  const sv = (key: string, value: string | undefined, n = 0): { n: number; key: string; value: string | undefined } => ({ n, key, value });
  /** A tally standing `room` changes and `spare` content bytes short of their bounds, with no numbers held. */
  const near = (room: number, spare: number, numbers = 0): HoldTally => ({
    changes: MEMORY_HOLD_MAX_CHANGES - room, bytes: MEMORY_HOLD_MAX_BYTES - spare, numbers,
  });
  /** A tally standing `spare` bytes of numbers short of the numbers bound, the other two tallies low. */
  const nearNumbers = (spare: number): HoldTally => ({ changes: 5, bytes: 100, numbers: MEMORY_HOLD_MAX_NUMBER_BYTES - spare });

  it('bounds the hold at twice the batch cap of entries and four page limits of content and of numbers, derived from the shared limits', () => {
    expect(MEMORY_HOLD_MAX_CHANGES).toBe(2 * PAGE_MEMORY_MAX_CHANGES);
    expect(MEMORY_HOLD_MAX_BYTES).toBe(4 * PAGE_MEMORY_MAX_PAGE_BYTES);
    // The numbers bound is the content bound's own figure, defined once beside it.
    expect(MEMORY_HOLD_MAX_NUMBER_BYTES).toBe(MEMORY_HOLD_MAX_BYTES);
  });

  it('tallies everything held, the pending map and every queued part: entries, content in UTF-8 and the numbers\' decimal text', () => {
    const pending = new Map<string, PendingSave>([['a', pend('a', '12', 0)], ['€', pend('€', undefined, 10)]]);
    const parts = [[pend('b', '"é"', 2)], [pend('c', '1', 3, 456), pend('d', undefined, 4)]];
    // Content: a: 1 + 2; €: 3 (a removal counts its key only); b: 1 + 4; c: 1 + 1; d: 1. Numbers: 0 -> 1, 10 -> 2, 2 -> 1,
    // 3 and 456 -> 4, 4 -> 1.
    expect(holdOf(pending, parts)).toEqual({ changes: 5, bytes: 3 + 3 + 5 + 2 + 1, numbers: 1 + 2 + 1 + 4 + 1 });
    expect(holdOf(new Map(), [])).toEqual(EMPTY);
    // A key in a queued part and in the pending map is two held entries, as the owner keeps it.
    expect(holdOf(new Map([['a', pend('a', '1', 5)]]), [[pend('a', '1', 0)]])).toEqual({ changes: 2, bytes: 4, numbers: 2 });
  });

  it('counts an entry once whatever its saves: an entry standing for three saves is one change and its content once', () => {
    const entry = pend('a', '1', 0, 1, 2);
    expect(holdOf(new Map([['a', entry]]), [])).toEqual({ changes: 1, bytes: 2, numbers: 3 });
    expect(tallyOf([entry, pend('b', undefined, 7)])).toEqual({ changes: 2, bytes: 3, numbers: 4 });
  });

  it('takes a new key when the change count stays within the bound, and refuses the one past it', () => {
    const atBound = holdVerdict(near(1, 1000), undefined, sv('k', '1'));
    expect(atBound).toEqual({ take: true, hold: { changes: MEMORY_HOLD_MAX_CHANGES, bytes: MEMORY_HOLD_MAX_BYTES - 1000 + 2, numbers: 1 } });
    const full = near(0, 1000);
    expect(holdVerdict(full, undefined, sv('k', '1'))).toEqual({ take: false });
    expect(holdVerdict(full, undefined, sv('k', undefined))).toEqual({ take: false });
  });

  it('takes a new key when the byte total reaches the bound exactly, and refuses one byte more', () => {
    // The key is one byte and the value's text `n` bytes.
    const exact = holdVerdict(near(5, 5), undefined, sv('k', '1234'));
    expect(exact).toEqual({ take: true, hold: { changes: MEMORY_HOLD_MAX_CHANGES - 4, bytes: MEMORY_HOLD_MAX_BYTES, numbers: 1 } });
    expect(holdVerdict(near(5, 5), undefined, sv('k', '12345'))).toEqual({ take: false });
    // A removal of a new key counts its key's bytes only.
    expect(holdVerdict(near(5, 1), undefined, sv('k', undefined))).toEqual({
      take: true, hold: { changes: MEMORY_HOLD_MAX_CHANGES - 4, bytes: MEMORY_HOLD_MAX_BYTES, numbers: 1 },
    });
    expect(holdVerdict(near(5, 0), undefined, sv('k', undefined))).toEqual({ take: false });
  });

  it('counts a key and a value in UTF-8 bytes, not units', () => {
    // '€' is one unit and three bytes: key and value together are six bytes.
    expect(holdVerdict(near(5, 6), undefined, sv('€', '"€"'))).toEqual({ take: false });
    expect(holdVerdict(near(5, 8), undefined, sv('€', '"€"'))).toEqual({
      take: true, hold: { changes: MEMORY_HOLD_MAX_CHANGES - 4, bytes: MEMORY_HOLD_MAX_BYTES - 8 + 3 + 5, numbers: 1 },
    });
  });

  it('replaces a held key in place: no change added, taken while its content fits, even with the entries at their bound', () => {
    const held = pend('k', '12', 0);
    const full: HoldTally = { changes: MEMORY_HOLD_MAX_CHANGES, bytes: MEMORY_HOLD_MAX_BYTES, numbers: 1 };
    // One byte longer than the held value: over by one.
    expect(holdVerdict(full, held, sv('k', '123', 1))).toEqual({ take: false });
    // The same size, and shorter: taken, the entry count the same and the number's text added.
    expect(holdVerdict(full, held, sv('k', '34', 1))).toEqual({ take: true, hold: { ...full, numbers: 2 } });
    expect(holdVerdict(full, held, sv('k', '3', 1))).toEqual({
      take: true, hold: { changes: MEMORY_HOLD_MAX_CHANGES, bytes: MEMORY_HOLD_MAX_BYTES - 1, numbers: 2 },
    });
    // With one byte to spare a value one byte longer is taken, and a second byte is not.
    const spare: HoldTally = { changes: MEMORY_HOLD_MAX_CHANGES, bytes: MEMORY_HOLD_MAX_BYTES - 1, numbers: 1 };
    expect(holdVerdict(spare, held, sv('k', '123', 1))).toEqual({ take: true, hold: { ...full, numbers: 2 } });
    expect(holdVerdict(spare, held, sv('k', '1234', 1))).toEqual({ take: false });
  });

  it('frees a held key\'s value on a removal, keeping the entry and its key, and always takes it while its number fits', () => {
    const held = pend('k', '12345', 0);
    expect(holdVerdict({ changes: 3, bytes: 100, numbers: 1 }, held, sv('k', undefined, 1))).toEqual({
      take: true, hold: { changes: 3, bytes: 95, numbers: 2 },
    });
    const full: HoldTally = { changes: MEMORY_HOLD_MAX_CHANGES, bytes: MEMORY_HOLD_MAX_BYTES, numbers: 1 };
    expect(holdVerdict(full, held, sv('k', undefined, 1))).toEqual({
      take: true, hold: { changes: MEMORY_HOLD_MAX_CHANGES, bytes: MEMORY_HOLD_MAX_BYTES - 5, numbers: 2 },
    });
    // A held removal set again takes the value's bytes.
    expect(holdVerdict({ changes: 3, bytes: 100, numbers: 1 }, pend('k', undefined, 0), sv('k', '12', 1))).toEqual({
      take: true, hold: { changes: 3, bytes: 102, numbers: 2 },
    });
  });

  it('takes a save at the numbers bound exactly and refuses the next byte: a new key, and a save onto a held key', () => {
    const held = pend('k', '12', 0);
    // A number of three digits adds three bytes of numbers: three bytes of room takes it, two do not.
    expect(holdVerdict(nearNumbers(3), undefined, sv('x', '1', 100))).toEqual({
      take: true, hold: { changes: 6, bytes: 102, numbers: MEMORY_HOLD_MAX_NUMBER_BYTES },
    });
    expect(holdVerdict(nearNumbers(2), undefined, sv('x', '1', 100))).toEqual({ take: false });
    expect(holdVerdict(nearNumbers(3), held, sv('k', '34', 100))).toEqual({
      take: true, hold: { changes: 5, bytes: 100, numbers: MEMORY_HOLD_MAX_NUMBER_BYTES },
    });
    expect(holdVerdict(nearNumbers(2), held, sv('k', '34', 100))).toEqual({ take: false });
    // A removal of a held key is refused past the numbers bound too: its content fits, its number does not.
    expect(holdVerdict(nearNumbers(0), held, sv('k', undefined, 5))).toEqual({ take: false });
    expect(holdVerdict(nearNumbers(1), held, sv('k', undefined, 5))).toEqual({
      take: true, hold: { changes: 5, bytes: 98, numbers: MEMORY_HOLD_MAX_NUMBER_BYTES },
    });
  });

  it('counts a number as the bytes of its decimal text', () => {
    for (const [n, digits] of [[0, 1], [9, 1], [10, 2], [99_999, 5], [100_000, 6], [2_147_483_647, 10]] as const) {
      const v = holdVerdict(EMPTY, undefined, sv('k', '1', n));
      expect(v.take && v.hold.numbers).toBe(digits);
    }
  });

  it('refuses a save on any one tally past its bound, each alone, and a refused save changes no tally', () => {
    const base: HoldTally = { changes: 10, bytes: 100, numbers: 20 };
    for (const full of [
      { ...base, changes: MEMORY_HOLD_MAX_CHANGES },
      { ...base, bytes: MEMORY_HOLD_MAX_BYTES },
      { ...base, numbers: MEMORY_HOLD_MAX_NUMBER_BYTES },
    ]) {
      const before = { ...full };
      expect(holdVerdict(full, undefined, sv('new', '1', 5))).toEqual({ take: false });
      expect(full).toEqual(before);
    }
    // A save onto a held key at the entries bound is taken (it adds no entry); at either of the other two it is refused.
    const held = pend('k', '1', 0);
    expect(holdVerdict({ ...base, changes: MEMORY_HOLD_MAX_CHANGES }, held, sv('k', '1', 5)).take).toBe(true);
    expect(holdVerdict({ ...base, bytes: MEMORY_HOLD_MAX_BYTES }, held, sv('k', '12', 5))).toEqual({ take: false });
    expect(holdVerdict({ ...base, numbers: MEMORY_HOLD_MAX_NUMBER_BYTES }, held, sv('k', '1', 5))).toEqual({ take: false });
  });

  it('takes a page inside its limits whose write is slow: 1 000 keys changed on each flush pile numbers, never entries, and are all taken', () => {
    // The many-key shape: every one of 1 000 keys is saved again on each flush while the write never answers. Entries and
    // content stay flat; the numbers grow by 1 000 a flush, 7 bytes each past a million saves. Twenty flushes are 20 000
    // numbers: far under the bound (about 150 000 numbers of six digits), and a count of numbers against the entries bound
    // (4 000) would have refused from the fifth flush.
    const pending = new Map<string, PendingSave>();
    let hold = EMPTY;
    let n = 0;
    for (let flush = 0; flush < 20; flush += 1) {
      for (let k = 0; k < 1000; k += 1) {
        const key = `key${k}`;
        const verdict = holdVerdict(hold, pending.get(key), sv(key, '1', n));
        expect(verdict.take).toBe(true);
        if (!verdict.take) return;
        pending.set(key, coalesceEntry(pending.get(key), sv(key, '1', n)));
        hold = verdict.hold;
        n += 1;
      }
    }
    expect(hold.changes).toBe(1000);
    expect(hold.numbers).toBeLessThan(MEMORY_HOLD_MAX_NUMBER_BYTES);
  });

  it('answers a new tally and never changes its input', () => {
    const hold: HoldTally = { changes: 2, bytes: 10, numbers: 3 };
    const verdict = holdVerdict(hold, undefined, sv('k', '1'));
    expect(verdict.take).toBe(true);
    if (verdict.take) expect(verdict.hold).not.toBe(hold);
    expect(hold).toEqual({ changes: 2, bytes: 10, numbers: 3 });
  });

  it('holds what it takes: a save taken after a save taken lands on the tally holdOf measures', () => {
    const pending = new Map<string, PendingSave>();
    let hold = EMPTY;
    for (const [n, key, value] of [[0, 'a', '12'], [1, 'b', undefined], [2, 'a', '345'], [30, 'c', '"x"'], [4, 'a', undefined]] as const) {
      const verdict = holdVerdict(hold, pending.get(key), sv(key, value, n));
      expect(verdict.take).toBe(true);
      if (!verdict.take) return;
      pending.set(key, coalesceEntry(pending.get(key), { n, key, value }));
      hold = verdict.hold;
      expect(hold).toEqual(holdOf(pending, []));
    }
  });

  it('takes a part\'s entries out of the hold when it is sent, and leaves the rest', () => {
    const queued = [pend('a', '1', 0, 1), pend('b', undefined, 22)];
    const rest = [pend('c', '12', 3)];
    const hold = holdOf(new Map(rest.map((p) => [p.key, p])), [queued]);
    expect(holdAfterSend(hold, queued)).toEqual(holdOf(new Map(rest.map((p) => [p.key, p])), []));
    expect(holdAfterSend(hold, queued)).toEqual({ changes: 1, bytes: 3, numbers: 1 });
    expect(holdAfterSend(hold, rest.concat(queued))).toEqual(EMPTY);
  });
});

describe('the bar after an answer, and what is unsaved on leave', () => {
  const ok = (revision: number): SaveAnswer => ({ ok: true, revision });
  const no = (why: PageMemoryWhy): SaveAnswer => ({ ok: false, why });

  it('shows saved when every save landed, and the first refused word otherwise', () => {
    expect(barAfter([])).toEqual({ kind: 'saved' });
    expect(barAfter([ok(1), ok(1)])).toEqual({ kind: 'saved' });
    expect(barAfter([ok(1), no('page-full'), no('box-full')])).toEqual({ kind: 'refused', why: 'page-full' });
    expect(barAfter([no('looks-secret')])).toEqual({ kind: 'refused', why: 'looks-secret' });
  });

  it('is unsaved on leave for a batch in flight, a queued part or a pending entry, each alone', () => {
    expect(unsavedOnLeave({ inFlight: false, parts: 0, pending: 0 })).toBe(false);
    expect(unsavedOnLeave({ inFlight: true, parts: 0, pending: 0 })).toBe(true);
    expect(unsavedOnLeave({ inFlight: false, parts: 1, pending: 0 })).toBe(true);
    expect(unsavedOnLeave({ inFlight: false, parts: 0, pending: 1 })).toBe(true);
  });
});

describe('changes of a part', () => {
  it('writes key, value, seenRev in that order and omits value for a removal', () => {
    const seen = new Map([['a', 7]]);
    const changes = changesOf([pend('a', '1', 1), pend('b', undefined, 2)], seen);
    expect(JSON.stringify(changes)).toBe('[{"key":"a","value":"1","seenRev":7},{"key":"b","seenRev":0}]');
    expect('value' in changes[1]!).toBe(false);
  });
});

describe('cut at the body limit', () => {
  /** A set of `count` distinct sets whose value is `len` characters of a JSON number (no escaping). */
  const sets = (count: number, len: number, prefix = 's'): PendingSave[] =>
    Array.from({ length: count }, (_, i) => pend(`${prefix}${i}`, '1'.repeat(len), 100 + i));

  it('cuts a set whose JSON passes the body limit, each part\'s real batch under it', () => {
    const set = sets(40, 60_000);
    expect(realBytes(set)).toBeGreaterThan(PAGE_MEMORY_MAX_BODY_BYTES);
    const parts = cutAtBodyLimit(set, NO_SEEN, FRAME);
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) expect(realBytes(part)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_BODY_BYTES);
    // Every save appears in exactly one part, once, in order.
    expect(parts.flat().map((p) => p.key)).toEqual(set.map((p) => p.key));
  });

  it('places every removal before every set across the parts, each group keeping its order', () => {
    const mixed: PendingSave[] = [];
    for (let i = 0; i < 30; i += 1) {
      mixed.push(pend(`set${i}`, '1'.repeat(60_000), i));
      if (i % 3 === 0) mixed.push(pend(`rm${i}`, undefined, 1000 + i));
    }
    const parts = cutAtBodyLimit(mixed, NO_SEEN, FRAME);
    expect(parts.length).toBeGreaterThan(1);
    const flat = parts.flat();
    expect(flat.length).toBe(mixed.length);
    const firstSet = flat.findIndex((p) => p.value !== undefined);
    const lastRemoval = flat.map((p) => p.value === undefined).lastIndexOf(true);
    expect(lastRemoval).toBeLessThan(firstSet);
    expect(flat.filter((p) => p.value === undefined).map((p) => p.key)).toEqual(mixed.filter((p) => p.value === undefined).map((p) => p.key));
    expect(flat.filter((p) => p.value !== undefined).map((p) => p.key)).toEqual(mixed.filter((p) => p.value !== undefined).map((p) => p.key));
    for (const part of parts) expect(realBytes(part)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_BODY_BYTES);
  });

  it('keeps the largest single change in a part of its own, and fits it alone', () => {
    const key = '\u{1d11e}'.repeat(200);
    expect(pageMemoryUtf8Bytes(key)).toBe(800);
    const value = '"'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES);
    expect(pageMemoryUtf8Bytes(JSON.stringify(value))).toBe(2 * PAGE_MEMORY_MAX_VALUE_BYTES + 2);
    const biggest = pend(key, value, 1);
    const alone = cutAtBodyLimit([biggest], NO_SEEN, FRAME);
    expect(alone).toEqual([[biggest]]);
    expect(realBytes(alone[0]!)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_BODY_BYTES);
    // Eight of them are past the limit and are cut; every part is under it.
    const many = Array.from({ length: 8 }, (_, i) => pend(`${'\u{1d11e}'.repeat(199)}${i}`, value, i));
    expect(realBytes(many)).toBeGreaterThan(PAGE_MEMORY_MAX_BODY_BYTES);
    const parts = cutAtBodyLimit(many, NO_SEEN, FRAME);
    expect(parts.length).toBe(2);
    for (const part of parts) expect(realBytes(part)).toBeLessThanOrEqual(PAGE_MEMORY_MAX_BODY_BYTES);
    expect(parts.flat().length).toBe(8);
  });

  it('measures exactly: a part that reaches the limit to the byte stays whole, one byte more is cut', () => {
    const fillers = sets(17, 60_000);
    const tail = (len: number): PendingSave => pend('tail', '1'.repeat(len), 999);
    const base = realBytes([...fillers, tail(0)]);
    const room = PAGE_MEMORY_MAX_BODY_BYTES - base;
    expect(room).toBeGreaterThan(0);
    expect(room).toBeLessThan(PAGE_MEMORY_MAX_VALUE_BYTES);
    const exact = [...fillers, tail(room)];
    expect(realBytes(exact)).toBe(PAGE_MEMORY_MAX_BODY_BYTES);
    const whole = cutAtBodyLimit(exact, NO_SEEN, FRAME);
    expect(whole.length).toBe(1);
    expect(whole[0]!.length).toBe(18);
    const over = [...fillers, tail(room + 1)];
    expect(realBytes(over)).toBe(PAGE_MEMORY_MAX_BODY_BYTES + 1);
    const cut = cutAtBodyLimit(over, NO_SEEN, FRAME);
    expect(cut.map((p) => p.length)).toEqual([17, 1]);
  });

  it('counts the seen revisions each change carries and the place the batch states', () => {
    const seen = new Map<string, number>([['tail', 123_456_789]]);
    const fillers = sets(17, 60_000);
    const tail = (len: number): PendingSave => pend('tail', '1'.repeat(len), 999);
    const base = realBytes([...fillers, tail(0)], seen);
    const room = PAGE_MEMORY_MAX_BODY_BYTES - base;
    expect(cutAtBodyLimit([...fillers, tail(room)], seen, FRAME).length).toBe(1);
    expect(cutAtBodyLimit([...fillers, tail(room + 1)], seen, FRAME).length).toBe(2);
    // A longer place (the cut's envelope) leaves less room.
    const longer = { epoch: FRAME.epoch, place: { kind: 'default', servedRef: 'abc123'.repeat(20), servedVia: 'main' } as const };
    expect(cutAtBodyLimit([...fillers, tail(room)], seen, longer).length).toBe(2);
  });

  it('sends a change that would not fit alone in a part of its own', () => {
    const huge = pend('huge', '1'.repeat(PAGE_MEMORY_MAX_BODY_BYTES + 10), 2);
    const parts = cutAtBodyLimit([pend('a', '1', 1), huge, pend('b', '1', 3)], NO_SEEN, FRAME);
    expect(parts.map((p) => p.map((s) => s.key))).toEqual([['a'], ['huge'], ['b']]);
  });

  it('a first change that is over the body limit on its own heads a part of its own: no empty part comes first', () => {
    // The cut is called directly, so `saveVerdict` does not stand in the way of a value past the limit.
    const huge = pend('huge', '1'.repeat(PAGE_MEMORY_MAX_BODY_BYTES + 10), 1);
    const small = pend('small', '1', 2);
    const parts = cutAtBodyLimit([huge, small], NO_SEEN, FRAME);
    expect(parts.some((p) => p.length === 0), 'no part is empty').toBe(false);
    expect(parts.map((p) => p.length)).toEqual([1, 1]);
    expect(parts).toEqual([[huge], [small]]);
  });

  it('answers no part for an empty set, not one empty part', () => {
    const none = cutAtBodyLimit([], NO_SEEN, FRAME);
    expect(none).toEqual([]);
    expect(none.length).toBe(0);
  });
});

describe('the batch cap', () => {
  const small = (count: number): PendingSave[] => Array.from({ length: count }, (_, i) => pend(`k${i}`, '1', i));

  it('holds a set of exactly the cap in one part', () => {
    const parts = cutAtBodyLimit(small(PAGE_MEMORY_MAX_CHANGES), NO_SEEN, FRAME);
    expect(parts.length).toBe(1);
    expect(parts[0]!.length).toBe(PAGE_MEMORY_MAX_CHANGES);
  });

  it('cuts one more change into a second part and never holds a part above the cap', () => {
    const parts = cutAtBodyLimit(small(PAGE_MEMORY_MAX_CHANGES + 1), NO_SEEN, FRAME);
    expect(parts.length).toBe(2);
    expect(parts[0]!.length).toBe(PAGE_MEMORY_MAX_CHANGES);
    expect(parts[1]!.length).toBe(1);
    const many = cutAtBodyLimit(small(3 * PAGE_MEMORY_MAX_CHANGES + 5), NO_SEEN, FRAME);
    for (const part of many) expect(part.length).toBeLessThanOrEqual(PAGE_MEMORY_MAX_CHANGES);
    expect(many.flat().length).toBe(3 * PAGE_MEMORY_MAX_CHANGES + 5);
  });
});

describe('answer sorting', () => {
  const answer: PageMemoryAnswer = {
    ok: true,
    revision: 4,
    prev: 3,
    results: [{ key: 'a', ok: true, rev: 4 }, { key: 'b', ok: false, why: 'page-full' }, { ok: false, why: 'looks-secret' }],
  };

  it('sorts bad-batch, bad-query and foreign-request not-accepted', () => {
    expect(sortAnswer(400, { ok: false, error: 'bad-batch' })).toEqual({ kind: 'not-accepted' });
    expect(sortAnswer(400, { ok: false, failure: 'bad-query', why: 'body' })).toEqual({ kind: 'not-accepted' });
    expect(sortAnswer(403, { ok: false, failure: 'foreign-request', why: 'navigation' })).toEqual({ kind: 'not-accepted' });
  });

  it('sorts a word by the word before the status', () => {
    expect(sortAnswer(500, { ok: false, error: 'bad-batch' })).toEqual({ kind: 'not-accepted' });
    expect(sortAnswer(200, { ok: false, failure: 'bad-query' })).toEqual({ kind: 'not-accepted' });
  });

  it('sorts an unknown 4xx not-accepted', () => {
    for (const status of [404, 409, 413, 422, 429, 301]) expect(sortAnswer(status, { ok: false })).toEqual({ kind: 'not-accepted' });
    expect(sortAnswer(409, null)).toEqual({ kind: 'not-accepted' });
  });

  it('sorts a signed-out answer retry expired, with or without a body', () => {
    expect(sortAnswer(401, { ok: false, error: 'unauthenticated' })).toEqual({ kind: 'retry', reason: 'expired' });
    expect(sortAnswer(401, null)).toEqual({ kind: 'retry', reason: 'expired' });
    expect(sortAnswer(401, 'text')).toEqual({ kind: 'retry', reason: 'expired' });
  });

  it('sorts the folder words retry, each with its own reason', () => {
    expect(sortAnswer(501, { ok: false, error: 'auth-off' })).toEqual({ kind: 'retry', reason: 'folder-dark' });
    expect(sortAnswer(503, { ok: false, error: 'folder-unmeasured' })).toEqual({ kind: 'retry', reason: 'folder-unchecked' });
  });

  it('sorts a server error and no answer retry', () => {
    expect(sortAnswer(500, null)).toEqual({ kind: 'retry', reason: 'server-error' });
    expect(sortAnswer(502, null)).toEqual({ kind: 'retry', reason: 'server-error' });
    expect(sortAnswer(503, { ok: false, error: 'unavailable' })).toEqual({ kind: 'retry', reason: 'server-error' });
    expect(sortAnswer(null, null)).toEqual({ kind: 'retry', reason: 'no-answer' });
  });

  it('sorts a 200 with a well-formed answer a verdict carrying it', () => {
    expect(sortAnswer(200, answer)).toEqual({ kind: 'verdict', answer });
    expect(sortAnswer(201, answer)).toEqual({ kind: 'verdict', answer });
    expect(sortAnswer(200, { ...answer, results: [] })).toEqual({ kind: 'verdict', answer: { ...answer, results: [] } });
  });

  it('sorts a 2xx that does not read as an answer retry no-answer', () => {
    const noReason = { kind: 'retry', reason: 'no-answer' } as const;
    expect(sortAnswer(200, null)).toEqual(noReason);
    expect(sortAnswer(200, 'x')).toEqual(noReason);
    expect(sortAnswer(200, [])).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, ok: false })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, revision: -1 })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, prev: 1.5 })).toEqual(noReason);
    expect(sortAnswer(200, { ok: true, revision: 1, prev: 0 })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, results: [{ key: 'a', ok: false, why: 'not-a-word' }] })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, results: [{ key: 'a', ok: true, rev: -2 }] })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, results: [{ key: 'a', ok: true }] })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, results: [{ ok: false, why: 'page-full' }] })).toEqual(noReason);
    expect(sortAnswer(200, { ...answer, results: [null] })).toEqual(noReason);
  });

  it('reads every word of the vocabulary as a refused row', () => {
    for (const why of PAGE_MEMORY_WHY) {
      const body = { ok: true, revision: 1, prev: 1, results: [{ key: 'a', ok: false, why }] };
      expect(sortAnswer(200, body).kind, why).toBe('verdict');
    }
  });

  it('never throws on any input', () => {
    const hostile = Object.defineProperty({}, 'error', { get() { throw new Error('boom'); } }) as unknown;
    for (const body of [undefined, null, 1, 'x', [], {}, hostile, { results: 5 }]) {
      for (const status of [null, 0, 200, 401, 500, 999]) expect(() => sortAnswer(status, body)).not.toThrow();
    }
  });
});

describe('superseded save', () => {
  it('gives both numbers of one coalesced key the key\'s verdict', () => {
    const part = [pend('a', '2', 3, 7), pend('b', '1', 4)];
    const answer: PageMemoryAnswer = {
      ok: true, revision: 9, prev: 8, results: [{ key: 'a', ok: true, rev: 9 }, { key: 'b', ok: false, why: 'page-full' }],
    };
    const byN = answersByN(part, answer);
    expect(byN).not.toBe('mismatch');
    const m = byN as ReadonlyMap<number, unknown>;
    expect(m.get(3)).toEqual({ ok: true, revision: 9 });
    expect(m.get(7)).toEqual({ ok: true, revision: 9 });
    expect(m.get(4)).toEqual({ ok: false, why: 'page-full' });
    expect(m.size).toBe(3);
  });

  it('answers one row an entry, its numbers oldest first, and tells a refusal of a whole part in the same shape', () => {
    const part = [pend('a', '2', 3, 7, 9), pend('b', '1', 4)];
    const answer: PageMemoryAnswer = {
      ok: true, revision: 9, prev: 8, results: [{ key: 'a', ok: true, rev: 9 }, { key: 'b', ok: false, why: 'page-full' }],
    };
    expect(answersByEntry(part, answer)).toEqual([
      { ns: [3, 7, 9], answer: { ok: true, revision: 9 } },
      { ns: [4], answer: { ok: false, why: 'page-full' } },
    ]);
    expect(refusalRows(part, 'not-accepted')).toEqual([
      { ns: [3, 7, 9], answer: { ok: false, why: 'not-accepted' } },
      { ns: [4], answer: { ok: false, why: 'not-accepted' } },
    ]);
  });
});

describe('matched by order, never by key', () => {
  const part = [pend('a', '1', 1), pend('b', '2', 2), pend('c', undefined, 3)];

  it('maps a keyless looks-secret row to the save at its position', () => {
    const answer: PageMemoryAnswer = {
      ok: true, revision: 5, prev: 4,
      results: [{ key: 'a', ok: true, rev: 5 }, { ok: false, why: 'looks-secret' }, { key: 'c', ok: false, why: 'page-full' }],
    };
    const byN = answersByN(part, answer) as ReadonlyMap<number, unknown>;
    expect(byN.get(1)).toEqual({ ok: true, revision: 5 });
    expect(byN.get(2)).toEqual({ ok: false, why: 'looks-secret' });
    expect(byN.get(3)).toEqual({ ok: false, why: 'page-full' });
  });

  it('maps by position even when the rows carry other keys', () => {
    const answer: PageMemoryAnswer = {
      ok: true, revision: 5, prev: 4,
      results: [{ key: 'c', ok: false, why: 'page-full' }, { key: 'a', ok: true, rev: 5 }, { key: 'b', ok: false, why: 'box-full' }],
    };
    const byN = answersByN(part, answer) as ReadonlyMap<number, unknown>;
    expect(byN.get(1)).toEqual({ ok: false, why: 'page-full' });
    expect(byN.get(2)).toEqual({ ok: true, revision: 5 });
    expect(byN.get(3)).toEqual({ ok: false, why: 'box-full' });
  });

  it('matches the rows to the part in the order it was sent, never to the save numbers', () => {
    // The page set `a` (save 0) and then removed `b` (save 1); the cut puts the removal first, so the part goes out as b, a and
    // its numbers run 1, 0. Row 0 is b's and row 1 is a's.
    const sent = [pend('b', undefined, 1), pend('a', '1', 0)];
    const answer: PageMemoryAnswer = {
      ok: true, revision: 3, prev: 2,
      results: [{ key: 'b', ok: false, why: 'changed-elsewhere' }, { key: 'a', ok: true, rev: 3 }],
    };
    const byN = answersByN(sent, answer) as ReadonlyMap<number, unknown>;
    expect(byN.get(1)).toEqual({ ok: false, why: 'changed-elsewhere' });
    expect(byN.get(0)).toEqual({ ok: true, revision: 3 });
    expect(byN.size).toBe(2);
  });

  it('answers mismatch for a results array of another length', () => {
    const short: PageMemoryAnswer = { ok: true, revision: 1, prev: 0, results: [{ key: 'a', ok: true, rev: 1 }] };
    const long: PageMemoryAnswer = {
      ok: true, revision: 1, prev: 0,
      results: [...short.results, ...short.results, ...short.results, ...short.results],
    };
    expect(answersByN(part, short)).toBe('mismatch');
    expect(answersByN(part, long)).toBe('mismatch');
  });

  it('settles only each part\'s own saves when a set is cut into two parts', () => {
    const one = [pend('a', '1', 1, 5), pend('b', '1', 2)];
    const two = [pend('c', '1', 3), pend('d', '1', 4, 6)];
    const answerOne: PageMemoryAnswer = { ok: true, revision: 2, prev: 1, results: [{ key: 'a', ok: true, rev: 2 }, { key: 'b', ok: true, rev: 2 }] };
    const answerTwo: PageMemoryAnswer = { ok: true, revision: 3, prev: 2, results: [{ key: 'c', ok: true, rev: 3 }, { key: 'd', ok: false, why: 'page-full' }] };
    const first = answersByN(one, answerOne) as ReadonlyMap<number, unknown>;
    const second = answersByN(two, answerTwo) as ReadonlyMap<number, unknown>;
    expect([...first.keys()].sort()).toEqual([1, 2, 5]);
    expect([...second.keys()].sort()).toEqual([3, 4, 6]);
    expect(first.get(5)).toEqual({ ok: true, revision: 2 });
    expect(second.get(3)).toEqual({ ok: true, revision: 3 });
    expect(second.get(6)).toEqual({ ok: false, why: 'page-full' });
    // The first part's answer, read against the second part, is a mismatch in length or settles only the second part's saves.
    expect(answersByN(two, { ...answerOne, results: answerOne.results.slice(0, 1) })).toBe('mismatch');
  });
});

describe('seen after an answer', () => {
  const part = [pend('set', '1', 1), pend('gone', undefined, 2), pend('refused', '1', 3), pend('secret', '1', 4)];
  const answer: PageMemoryAnswer = {
    ok: true, revision: 8, prev: 7,
    results: [
      { key: 'set', ok: true, rev: 8 }, { key: 'gone', ok: true, rev: 0 },
      { key: 'refused', ok: false, why: 'changed-elsewhere' }, { ok: false, why: 'looks-secret' },
    ],
  };

  it('takes the revision of a landed set, forgets a landed removal\'s key (absent reads as zero), and keeps a refused key\'s old value', () => {
    const seen = new Map([['set', 2], ['gone', 5], ['refused', 6], ['other', 1]]);
    const after = seenAfter(seen, part, answer);
    expect(after.get('set')).toBe(8);
    expect(after.has('gone')).toBe(false);
    expect(seen.get('gone')).toBe(5); // input untouched
    expect(after.get('refused')).toBe(6);
    expect(after.has('secret')).toBe(false);
    expect(after.get('other')).toBe(1);
    expect(seen.get('set')).toBe(2); // input untouched
  });

  it('a page that removes fresh names for 50 ticks never makes the map larger than the keys the server holds, and a removal of a seeded key deletes it', () => {
    const seeded = ['held-a', 'held-b', 'held-c'];
    let seen: ReadonlyMap<string, number> = new Map(seeded.map((k, i) => [k, 10 + i] as const));
    let n = 0;
    for (let tick = 0; tick < 50; tick += 1) {
      const names = Array.from({ length: 1000 }, (_, k) => `fresh-${tick}-${k}`);
      const removals = names.map((key) => pend(key, undefined, n++));
      // The server answers a removal of a key it does not hold ok at revision 0.
      const ok: PageMemoryAnswer = {
        ok: true, revision: 1, prev: 1, results: names.map((key) => ({ key, ok: true as const, rev: 0 })),
      };
      seen = seenAfter(seen, removals, ok);
      expect(seen.size).toBe(seeded.length);
    }
    expect([...seen.keys()].sort()).toEqual(seeded);
    for (const k of seen.keys()) expect(k.startsWith('fresh-')).toBe(false);
    const removed = seenAfter(seen, [pend('held-b', undefined, n++)], { ok: true, revision: 2, prev: 1, results: [{ key: 'held-b', ok: true, rev: 0 }] });
    expect([...removed.keys()].sort()).toEqual(['held-a', 'held-c']);
  });

  it('returns a copy unchanged when the lengths differ', () => {
    const seen = new Map([['set', 2]]);
    const after = seenAfter(seen, part, { ...answer, results: answer.results.slice(1) });
    expect(after).not.toBe(seen);
    expect([...after]).toEqual([['set', 2]]);
  });
});

describe('retry delays', () => {
  it('doubles from the first wait and stops at the ceiling', () => {
    expect([0, 1, 2, 3, 4].map(retryDelay)).toEqual([1_000, 2_000, 4_000, 8_000, 16_000]);
    expect(PAGE_MEMORY_RETRY_FIRST_MS).toBe(1_000);
    for (const attempt of [5, 6, 10, 50, 2_000]) expect(retryDelay(attempt)).toBe(PAGE_MEMORY_RETRY_CEILING_MS);
    expect(PAGE_MEMORY_RETRY_CEILING_MS).toBe(30_000);
  });
});

describe('batch ids', () => {
  it('writes 16 bytes as 32 lower-case hex characters', () => {
    const bytes = Uint8Array.from({ length: 16 }, (_, i) => i * 17);
    const id = batchIdOf(bytes);
    expect(id).toBe('00112233445566778899aabbccddeeff');
    expect(PAGE_MEMORY_BATCH_ID_RE.test(id)).toBe(true);
    expect(batchIdOf(Uint8Array.from({ length: 16 }, () => 0x0a))).toBe('0a'.repeat(16));
  });
});

describe('one tick, one batch', () => {
  const pending = (...saves: PendingSave[]): Map<string, PendingSave> => new Map(saves.map((s) => [s.key, s]));
  const state = (over: Partial<Parameters<typeof tickStep>[0]> = {}): Parameters<typeof tickStep>[0] => ({
    inFlight: false, parts: [], pending: new Map(), seen: NO_SEEN, frame: FRAME, ...over,
  });

  it('waits while a batch is in flight', () => {
    expect(tickStep(state({ inFlight: true, parts: [[pend('a', '1', 1)]], pending: pending(pend('b', '1', 2)) }))).toEqual({ kind: 'wait' });
  });

  it('sends the next queued part before it cuts the pending set', () => {
    const queued = [[pend('a', '1', 1)], [pend('b', '1', 2)]];
    const p = pending(pend('c', '1', 3));
    const step = tickStep(state({ parts: queued, pending: p }));
    expect(step).toEqual({ kind: 'send', part: queued[0], parts: [queued[1]], pending: p });
    if (step.kind === 'send') expect(step.pending).toBe(p);
  });

  it('cuts the pending set into parts and sends only the first', () => {
    const many = pending(...Array.from({ length: PAGE_MEMORY_MAX_CHANGES + 3 }, (_, i) => pend(`k${i}`, '1', i)));
    const step = tickStep(state({ pending: many }));
    expect(step.kind).toBe('send');
    if (step.kind !== 'send') return;
    expect(step.part.length).toBe(PAGE_MEMORY_MAX_CHANGES);
    expect(step.parts.length).toBe(1);
    expect(step.parts[0]!.length).toBe(3);
    expect(step.pending.size).toBe(0);
    expect(many.size).toBe(PAGE_MEMORY_MAX_CHANGES + 3); // input untouched
  });

  it('waits with nothing to send', () => {
    expect(tickStep(state())).toEqual({ kind: 'wait' });
  });
});

describe('a page that only changes the values of the keys it holds, stepped as the port owner steps the pure functions', () => {
  it('within the page limit, its whole set is one part: the cut never queues a part for it, so it holds at most one page', () => {
    // A content byte is at most two bytes of the body: a quote mark or a backslash in a key, or in a value's JSON text, is
    // written escaped. With 1 000 keys and each change's own fields (`key`, `value`, `seenRev`, at most ten digits), one page
    // of content is at most about 570 000 bytes of body, under the body limit, and 1 000 changes are under the change cap.
    // The worst shapes, each filling the page to its limit or just under it, and seen at the largest revision a number keeps:
    const keys = PAGE_MEMORY_MAX_KEYS;
    const fill = (keyOf: (k: number) => string, mark: string): PendingSave[] => {
      const keyBytes = pageMemoryUtf8Bytes(keyOf(0));
      const marks = Math.floor((PAGE_MEMORY_MAX_PAGE_BYTES / keys - keyBytes - 2) / 2);
      const value = JSON.stringify(mark.repeat(marks));
      return Array.from({ length: keys }, (_, k) => pend(keyOf(k), value, k));
    };
    const short = (k: number): string => `k${String(k).padStart(3, '0')}`;
    const quoted = (k: number): string => `${'"'.repeat(60)}${String(k).padStart(3, '0')}`;
    for (const set of [fill(short, '"'), fill(short, '\\'), fill(quoted, '"'), fill(quoted, '\\')]) {
      const content = set.reduce((a, p) => a + p.contentBytes, 0);
      expect(content).toBeLessThanOrEqual(PAGE_MEMORY_MAX_PAGE_BYTES);
      expect(content).toBeGreaterThan(PAGE_MEMORY_MAX_PAGE_BYTES - 2 * keys);
      const seen = new Map(set.map((p) => [p.key, 2 ** 31 - 1]));
      expect(cutAtBodyLimit(set, seen, FRAME).length).toBe(1);
    }
  });

  // The page below holds about twice the page limit in content, past what the helper lets a page hold (the server would
  // answer it `page-full`, which this case does not play), because only such a page makes one cut of its set pass the body
  // limit and leave a queued part: 1 000 keys, every value changed on each flush (two texts of one size, so the page never
  // grows), 60 flushes, and two slow writes, the first answered just before flush 20's tick and the second just before flush
  // 50's, every later write at once. It stays at or under half of each bound even so.
  const KEYS = PAGE_MEMORY_MAX_KEYS;
  const FLUSHES = 60;
  const FIRST_ANSWERS_AT = 20;
  const SECOND_ANSWERS_AT = 50;
  const keyOf = (k: number): string => `k${String(k).padStart(3, '0')}`;
  const entriesOf = (value: string): PendingSave[] => Array.from({ length: KEYS }, (_, k) => pend(keyOf(k), value, k));
  const textOf = (quotes: number, mark: string): string => JSON.stringify(mark.repeat(quotes));

  it('takes every save and holds, at every step, what the recount counts, at or under half of the entries and content bounds', () => {
    let quotes = 1;
    while (cutAtBodyLimit(entriesOf(textOf(quotes, '"')), NO_SEEN, FRAME).length < 2) quotes += 1;
    const valueA = textOf(quotes, '"');
    const valueB = textOf(quotes, '\\');
    expect(pageMemoryUtf8Bytes(valueA)).toBe(pageMemoryUtf8Bytes(valueB));
    const cut = cutAtBodyLimit(entriesOf(valueA), NO_SEEN, FRAME);
    expect(cut.length).toBe(2);
    expect(KEYS * (pageMemoryUtf8Bytes(keyOf(0)) + pageMemoryUtf8Bytes(valueA))).toBeGreaterThan(PAGE_MEMORY_MAX_PAGE_BYTES);
    // The state the port owner keeps, and a write in flight from the first save before flush 0.
    let pending = new Map<string, PendingSave>();
    let parts: readonly (readonly PendingSave[])[] = [];
    let hold: HoldTally = { changes: 0, bytes: 0, numbers: 0 };
    let inFlight = true;
    let n = 0;
    let refused = 0;
    let mismatches = 0;
    let maxChanges = 0;
    let maxBytes = 0;
    let queuedAtSomeStep = false;
    const sentParts: number[] = [];
    // The recount walks the whole hold: it is made after every save and after every tick.
    const recount = (): void => {
      const counted = holdOf(pending, parts);
      if (counted.changes !== hold.changes || counted.bytes !== hold.bytes || counted.numbers !== hold.numbers) mismatches += 1;
      maxChanges = Math.max(maxChanges, counted.changes);
      maxBytes = Math.max(maxBytes, counted.bytes);
      if (parts.length > 0) queuedAtSomeStep = true;
    };
    for (let f = 0; f < FLUSHES; f += 1) {
      const value = f % 2 === 0 ? valueA : valueB;
      for (let k = 0; k < KEYS; k += 1) {
        const key = keyOf(k);
        const next = { n, key, value };
        const verdict = holdVerdict(hold, pending.get(key), next);
        n += 1;
        if (!verdict.take) {
          refused += 1;
          continue;
        }
        pending.set(key, coalesceEntry(pending.get(key), next));
        hold = verdict.hold;
        recount();
      }
      if (f === FIRST_ANSWERS_AT || f === SECOND_ANSWERS_AT) inFlight = false;
      const step = tickStep({ inFlight, parts, pending, seen: NO_SEEN, frame: FRAME });
      if (step.kind === 'send') {
        parts = step.parts;
        pending = step.pending;
        hold = holdAfterSend(hold, step.part);
        sentParts.push(step.part.length);
        // The second write, sent at flush 20, stays out until flush 50; every write sent from then on is answered at once.
        inFlight = f < SECOND_ANSWERS_AT;
      }
      recount();
    }
    expect(refused, 'every verdict was take').toBe(0);
    expect(mismatches, 'the running tally equals the recount at every step').toBe(0);
    expect(queuedAtSomeStep, 'a queued part stood at some step').toBe(true);
    // The first cut at flush 20 is the cut's two parts, the second sent at flush 50.
    expect(sentParts.slice(0, 2)).toEqual([cut[0]!.length, cut[1]!.length]);
    // `MEMORY_HOLD_MAX_CHANGES / 2` and `MEMORY_HOLD_MAX_BYTES / 2` are half of each bound: a page that only changes the values
    // of the keys it holds keeps its keys in the pending map and, behind one cut, the rest of that cut in the queue, so it
    // stays at or under half of the entries bound and of the content bound.
    expect(maxChanges).toBeLessThanOrEqual(MEMORY_HOLD_MAX_CHANGES / 2);
    expect(maxBytes).toBeLessThanOrEqual(MEMORY_HOLD_MAX_BYTES / 2);
    // What it did hold at most: the page's 1 000 entries in the pending map and the part queued behind the cut, no more.
    const perEntry = pageMemoryUtf8Bytes(keyOf(0)) + pageMemoryUtf8Bytes(valueA);
    expect(maxChanges).toBe(KEYS + cut[1]!.length);
    expect(maxBytes).toBe((KEYS + cut[1]!.length) * perEntry);
  }, 120_000);
});

describe('pure', () => {
  const file = path.join(import.meta.dirname, '..', 'src', 'docs', 'mockup', 'memoryWire.ts');
  const source = readFileSync(file, 'utf8');

  it('names no clock, no random, no DOM, no network, no timer and no port', () => {
    const banned = [
      'Date', 'performance', 'Math.random', 'crypto', 'fetch', 'setTimeout', 'setInterval', 'postMessage', 'MessageChannel',
      'onmessage', 'window', 'document',
    ];
    for (const word of banned) {
      // `window` is also the name of `rateVerdict`'s answer property (the plan's signature), written `window:`; the global is
      // never followed by a colon, so a colon after the word excludes the property name and nothing else.
      const tail = word === 'window' ? '(?![A-Za-z0-9_$:])' : '(?![A-Za-z0-9_$])';
      const re = new RegExp(`(?<![A-Za-z0-9_$])${word.replace('.', '\\.')}${tail}`);
      expect(re.test(source), word).toBe(false);
    }
  });

  it('imports only from shared and the PWA\'s one wire-guard kit', () => {
    const specifiers = [...source.matchAll(/^import\s[^;]*?from\s+'([^']+)'/gms)].map((m) => m[1]!);
    expect(specifiers.length).toBeGreaterThan(0);
    for (const s of specifiers) expect(s.startsWith('../../../../shared/') || s === '../../lib/wire', s).toBe(true);
  });

  it('writes no literal limit', () => {
    // The one 500 the file may write is the HTTP status class it sorts as a server error (`status >= 500`), not a limit.
    const limits = source.replace('status >= 500', 'status >= SERVER_ERROR');
    expect(limits).not.toBe(source);
    for (const literal of ['500', '4000', '4_000', '1048576', '1_048_576', '65536', '65_536', '2000', '2_000', '1000', '1_000', '30000', '30_000']) {
      const re = new RegExp(`(?<![A-Za-z0-9_$.])${literal}(?![A-Za-z0-9_$])`);
      expect(re.test(limits), literal).toBe(false);
    }
  });
});
