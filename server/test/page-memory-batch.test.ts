// Page memory's batch verdict (design docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md §5.3, §6.1, §6.3;
// plan M1.3 and its mutation rows M1-M1 to M1-M28). `server/src/coord/pageMemoryPolicy.ts` is L1: it decides a batch from the
// page's row, what the page stores and the room left, and returns the answer AND what the row records. The store (L3)
// applies it as given, so every rule here is measured on the policy alone, with no database: `commit` below plays the
// store's part (apply the removals and the sets, raise the revision, write `recentBatches` as given) for the cases that
// need a batch decided against the row an earlier batch left.
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import {
  KEPT_CODE_LETTERS, PAGE_MEMORY_KEPT_BATCH_MAX_BYTES, PAGE_MEMORY_MAX_KEPT_BYTES, REUSED_ID_DETAIL, batchDigest, batchIdOk, clearFormOf,
  folderPageKey, folderWriteStep, listAnswer, parseBatch, placeVerdict, projectPageKey, readRecentBatches, usableFolderRow, verdictOfBatch,
  type BatchVerdict, type PageListFact, type PageMemoryRecentBatch, type PageRow,
} from '../src/coord/pageMemoryPolicy.js';
import {
  DEFAULT_VIEW, FOLDER_VIEW, PAGE_MEMORY_MAX_BOX_BYTES, PAGE_MEMORY_MAX_CHANGES, PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_MAX_PAGE_BYTES,
  PAGE_MEMORY_MAX_PAGES, PAGE_MEMORY_MAX_PROJECT_BYTES, PAGE_MEMORY_MAX_VALUE_BYTES, PAGE_MEMORY_RATE_MAX, PAGE_MEMORY_RECENT_BATCHES, PAGE_MEMORY_WHY,
  branchView, pageMemoryUtf8Bytes,
  type PageMemoryAnswer, type PageMemoryBatch, type PageMemoryChange, type PageMemoryPlace, type PageMemoryResult,
} from '../../shared/pageMemory.js';

type Stored = Map<string, { rev: number; bytes: number }>;
type Applied = Extract<BatchVerdict, { kind: 'apply' }>;

const BIG = { project: PAGE_MEMORY_MAX_PROJECT_BYTES, box: PAGE_MEMORY_MAX_BOX_BYTES, pages: 0 };
const ORIGIN = 'refs/remotes/origin/main';
const SHA = 'a'.repeat(40);
const SECRET = 'sk-secret';
const SECRET_KEY = 'sk-secret-key-7';
const DEFAULT_PLACE: PageMemoryPlace = { kind: 'default', servedRef: ORIGIN, servedVia: 'default:origin-main' };

/** A batch id: 32 lowercase hex characters from a number. */
const bid = (n: number): string => n.toString(16).padStart(32, '0');
const looksSecret = (t: string): boolean => t.includes(SECRET);
const noSecret = (): boolean => false;

function page(over: Partial<PageRow> = {}): PageRow {
  return { handle: 'h1', revision: 3, epoch: 2, anchor: null, defaultRef: ORIGIN, recentBatches: [], bytes: 0, keys: 0, savedAt: null, ...over };
}
function storedOf(o: Record<string, { rev: number; bytes: number }> = {}): Stored {
  return new Map(Object.entries(o));
}
const set = (key: string, value: unknown, seenRev = 0): PageMemoryChange => ({ key, value: JSON.stringify(value), seenRev });
const rm = (key: string, seenRev: number): PageMemoryChange => ({ key, seenRev });
function batchOf(changes: readonly PageMemoryChange[], over: Partial<PageMemoryBatch> = {}): PageMemoryBatch {
  return { id: bid(1), epoch: 2, place: DEFAULT_PLACE, changes, ...over };
}
function decide(
  p: PageRow | null, stored: Stored, b: PageMemoryBatch, room = BIG, probe: (t: string) => boolean = looksSecret, view = DEFAULT_VIEW,
): BatchVerdict {
  return verdictOfBatch(view, p, stored, b, room, probe);
}
function applied(v: BatchVerdict): Applied {
  if (v.kind !== 'apply') throw new Error(`expected apply, got ${v.kind}`);
  return v;
}
/** A verdict's answer: every arm but `reused` carries one (D-9433). */
function answerOf(v: BatchVerdict): Exclude<BatchVerdict, { kind: 'reused' }>['answer'] {
  if (v.kind === 'reused') throw new Error('expected an answer, got reused');
  return v.answer;
}
const resultsOf = (v: BatchVerdict): readonly PageMemoryResult[] => answerOf(v).results;
/** The item bytes of a set: its key's UTF-8 bytes and its value's JSON text (design §6.1). */
const itemBytes = (key: string, value: unknown): number => pageMemoryUtf8Bytes(key) + pageMemoryUtf8Bytes(JSON.stringify(value));

/** The store's part: apply an `apply` verdict as given and return the row it leaves (a missing row is made only when
 *  something landed, at revision 0 and epoch 0, before the batch raises the revision). */
function commit(p: PageRow | null, stored: Stored, v: Applied): PageRow | null {
  if (p === null && !v.landed) return null;
  const base: PageRow = p ?? page({ revision: 0, epoch: 0, anchor: null, defaultRef: null, recentBatches: [] });
  for (const k of v.removals) stored.delete(k);
  for (const s of v.sets) stored.set(s.key, { rev: v.answer.revision, bytes: s.bytes });
  return {
    ...base,
    revision: v.landed ? v.answer.revision : base.revision,
    anchor: base.anchor ?? v.anchor,
    defaultRef: base.defaultRef ?? v.defaultRef,
    recentBatches: v.recentBatches,
  };
}

describe('malformed id', () => {
  it('admits 32 lowercase hex characters and nothing else', () => {
    expect(batchIdOk('0123456789abcdef0123456789abcdef')).toBe(true);
    expect(batchIdOk(bid(255))).toBe(true);
    expect(batchIdOk('0123456789ABCDEF0123456789ABCDEF')).toBe(false); // uppercase
    expect(batchIdOk('0123456789abcdef0123456789abcde')).toBe(false); // 31
    expect(batchIdOk('0123456789abcdef0123456789abcdef0')).toBe(false); // 33
    expect(batchIdOk('0123456789abcdef0123456789abcdeg')).toBe(false); // not hex
    expect(batchIdOk('')).toBe(false);
    expect(batchIdOk(' 123456789abcdef0123456789abcdef')).toBe(false);
    expect(batchIdOk(`${bid(1)}\n`)).toBe(false); // a trailing newline is no part of an id
    expect(batchIdOk(undefined)).toBe(false);
    expect(batchIdOk(null)).toBe(false);
    expect(batchIdOk(12345)).toBe(false);
    expect(batchIdOk(['0123456789abcdef0123456789abcdef'])).toBe(false);
  });
});

describe('stale epoch', () => {
  it('refuses every key cleared-elsewhere and applies nothing (step 1)', () => {
    const stored = storedOf({ a: { rev: 2, bytes: 5 } });
    const v = applied(decide(page({ epoch: 2, revision: 3 }), stored, batchOf([set('a', 1, 2), set('b', 2), rm('a', 2)], { epoch: 1 })));
    expect(resultsOf(v)).toStrictEqual([
      { key: 'a', ok: false, why: 'cleared-elsewhere' }, { key: 'b', ok: false, why: 'cleared-elsewhere' },
      { key: 'a', ok: false, why: 'cleared-elsewhere' },
    ]);
    expect(v.removals).toEqual([]);
    expect(v.sets).toEqual([]);
    expect(v.landed).toBe(false);
    expect(v.answer.revision).toBe(3);
    expect(v.answer.prev).toBe(3);
    expect(v.anchor).toBeNull();
    expect(v.defaultRef).toBeNull();
  });

  it('is decided before the retried-batch rule: a clear makes an old id a new batch (step 1 before step 2)', () => {
    const b = batchOf([set('a', 1)], { id: bid(5), epoch: 2 });
    const old: PageMemoryRecentBatch = { id: bid(5), digest: batchDigest(b), revision: 2, prev: 1, codes: 's' };
    const v = decide(page({ epoch: 3, recentBatches: [old] }), storedOf(), b);
    expect(v.kind).toBe('apply');
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'cleared-elsewhere' }]);
  });

  it('a page with no row has epoch 0: a batch of epoch 0 passes and any other is refused', () => {
    expect(resultsOf(decide(null, storedOf(), batchOf([set('a', 1)], { epoch: 0 })))).toStrictEqual([{ key: 'a', ok: true, rev: 1 }]);
    expect(resultsOf(decide(null, storedOf(), batchOf([set('a', 1)], { epoch: 1 })))).toStrictEqual([
      { key: 'a', ok: false, why: 'cleared-elsewhere' },
    ]);
  });

  it('a batch of the page\'s own epoch is not refused', () => {
    const v = applied(decide(page({ epoch: 2 }), storedOf(), batchOf([set('a', 1)], { epoch: 2 })));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: true, rev: 4 }]);
  });

  // Review 5105's F2: a batch refused for its epoch is not recorded. Recorded, the same stale send repeated pushed the page's
  // real kept answers out of the list, and its id then made the same body sent at the right epoch read as a retry.
  it('is not recorded: the kept list is the page\'s own, however often the same stale batch is sent', () => {
    const real = (n: number): PageMemoryBatch => batchOf([set(`k${n}`, n)], { id: bid(100 + n), epoch: 2 });
    const kept: PageMemoryRecentBatch[] = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: bid(100 + n), digest: batchDigest(real(n)), revision: n, prev: n - 1, codes: 's' }));
    let p: PageRow | null = page({ epoch: 2, revision: 8, recentBatches: kept });
    const stored = storedOf();
    const stale = batchOf([set('a', 1), rm('b', 0)], { id: bid(9), epoch: 1 });
    for (let i = 0; i < 3; i += 1) {
      const v = applied(decide(p, stored, stale));
      expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'cleared-elsewhere' }, { key: 'b', ok: false, why: 'cleared-elsewhere' }]);
      expect(v.recentBatches).toStrictEqual(kept);
      p = commit(p, stored, v);
    }
    expect(p!.recentBatches).toStrictEqual(kept);
    expect(p!.revision).toBe(8);
    // The oldest real kept answer is still there, and a retry of it is answered from it.
    const retry = decide(p, stored, real(1));
    expect(retry).toStrictEqual({ kind: 'retried', answer: { ok: true, revision: 1, prev: 0, results: [{ key: 'k1', ok: true, rev: 1 }] } });
  });

  it('the same id and changes then sent at the page\'s epoch are decided as a fresh batch, never as a retry', () => {
    let p: PageRow | null = page({ epoch: 2, revision: 3 });
    const stored = storedOf();
    const changes = [set('a', 1), set('b', 2)];
    for (let i = 0; i < 3; i += 1) p = commit(p, stored, applied(decide(p, stored, batchOf(changes, { id: bid(9), epoch: 1 }))));
    const fresh = applied(decide(p, stored, batchOf(changes, { id: bid(9), epoch: 2 })));
    expect(resultsOf(fresh)).toStrictEqual([{ key: 'a', ok: true, rev: 4 }, { key: 'b', ok: true, rev: 4 }]);
    expect(fresh.landed).toBe(true);
    expect(fresh.recentBatches.map((r) => r.id)).toEqual([bid(9)]);
  });

  it('a batch refused for its place, unlike one refused for its epoch, is still recorded (step 3)', () => {
    const v = applied(decide(page({ epoch: 2 }), storedOf(), batchOf([set('a', 1)], { id: bid(9), place: { kind: 'folder' } })));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'no-memory-here' }]);
    expect(v.recentBatches.map((r) => r.id)).toEqual([bid(9)]);
  });
});

describe('retried batch', () => {
  /** Three batches decided and committed in turn, each a set of `k<n>` and, from the second, a removal of `k<n-1>`; the
   *  batches and the answers each was given. */
  function three(): { p: PageRow; stored: Stored; batches: PageMemoryBatch[]; answers: PageMemoryAnswer[] } {
    const stored = storedOf();
    let p: PageRow | null = page({ revision: 0, recentBatches: [] });
    const batches: PageMemoryBatch[] = [];
    const answers: PageMemoryAnswer[] = [];
    for (let n = 1; n <= 3; n += 1) {
      const b = batchOf(n === 1 ? [set(`k${n}`, n)] : [set(`k${n}`, n), rm(`k${n - 1}`, n - 1)], { id: bid(n) });
      const v = applied(decide(p, stored, b));
      p = commit(p, stored, v);
      batches.push(b);
      answers.push(v.answer);
    }
    return { p: p!, stored, batches, answers };
  }

  it('answers a kept id sent with the same body as it was answered, rebuilt in the batch\'s order, and applies nothing', () => {
    const { p, stored, batches, answers } = three();
    const v = decide(p, stored, batches[1]!);
    expect(v.kind).toBe('retried');
    expect(v.kind === 'retried' ? v.answer : null).toStrictEqual(answers[1]);
    expect(answers[1]!.results).toStrictEqual([{ key: 'k2', ok: true, rev: 2 }, { key: 'k1', ok: true, rev: 0 }]);
    expect(Object.keys(v).sort()).toEqual(['answer', 'kind']); // nothing to apply and nothing to record
  });

  it('finds an id that is not the newest: every remembered batch is answered, not only the last', () => {
    const { p, stored, batches, answers } = three();
    batches.forEach((b, i) => {
      const v = decide(p, stored, b);
      expect(v.kind).toBe('retried');
      expect(v.kind === 'retried' ? v.answer : null).toStrictEqual(answers[i]);
    });
  });

  it('decides an id that is not remembered as a new batch', () => {
    const { p, stored } = three();
    const v = decide(p, stored, batchOf([set('zzz', 9)], { id: bid(9) }));
    expect(v.kind).toBe('apply');
  });

  // Review 5086's N6, the coordinator's ruling (D-9433): a kept id with another body is the client's fault, `reused`, never a
  // throw (which answered 503) and never another body's answer. Its number of changes alike or not.
  it('a kept id sent with another body is reused: the policy\'s fixed detail, nothing to apply', () => {
    const { p, stored, batches } = three();
    for (const other of [
      batchOf([set('zzz', 9), rm('k1', 1)], { id: bid(2) }), // the same number of changes, other keys
      batchOf([set('k2', 99), rm('k1', 1)], { id: bid(2) }), // the same keys, another value
      batchOf([set('k2', 2), rm('k1', 0)], { id: bid(2) }), // another seen revision
      batchOf([set('k2', 2)], { id: bid(2) }), // fewer changes
      batchOf([set('k2', 2), rm('k1', 1), set('x', 1)], { id: bid(2) }), // more
      batchOf([set('k2', 2), rm('k1', 1)], { id: bid(2), place: { kind: 'branch', servedAt: SHA } }), // another place
    ]) {
      expect(batchDigest(other)).not.toBe(batchDigest(batches[1]!));
      const v = decide(p, stored, other);
      expect(v).toStrictEqual({ kind: 'reused', detail: REUSED_ID_DETAIL });
    }
    expect(REUSED_ID_DETAIL).not.toMatch(/k1|k2|zzz/);
  });

  it('a kept answer the first build wrote (no digest) is told by its number of changes, and rebuilt with the retry\'s keys', () => {
    const first: PageMemoryRecentBatch = { id: bid(4), digest: null, revision: 5, prev: 4, codes: 'sk' };
    const p = page({ revision: 5, recentBatches: [first] });
    const same = decide(p, storedOf(), batchOf([set('a', 1), set(SECRET_KEY, 1)], { id: bid(4) }));
    expect(same.kind === 'retried' ? same.answer : null).toStrictEqual({
      ok: true, revision: 5, prev: 4, results: [{ key: 'a', ok: true, rev: 5 }, { ok: false, why: 'looks-secret' }],
    });
    expect(decide(p, storedOf(), batchOf([set('a', 1)], { id: bid(4) }))).toStrictEqual({ kind: 'reused', detail: REUSED_ID_DETAIL });
  });
});

describe('the kept answers (review 5086\'s I1; D-9433)', () => {
  it('keep one distinct letter per result kind, and every why round-trips through a kept answer', () => {
    expect(new Set(KEPT_CODE_LETTERS).size).toBe(KEPT_CODE_LETTERS.length);
    for (const l of KEPT_CODE_LETTERS) expect(l).toMatch(/^[a-z]$/);
    expect(KEPT_CODE_LETTERS).toHaveLength(3 + PAGE_MEMORY_WHY.length);
    // One stored answer per `why`, as the first build kept it, read back and rebuilt: each why comes back as itself.
    for (const why of PAGE_MEMORY_WHY) {
      const [k] = readRecentBatches([{ id: bid(1), answer: { ok: true, revision: 3, prev: 3, results: [{ key: 'a', ok: false, why }] } }])!;
      const v = decide(page({ recentBatches: [k!] }), storedOf(), batchOf([set('a', 1)]));
      expect(v.kind === 'retried' ? v.answer.results : null, why).toStrictEqual([{ key: 'a', ok: false, why }]);
    }
  });

  it('hold no key text: not a plain key\'s, not a secret-looking key\'s', () => {
    const v = applied(decide(page(), storedOf({ gone: { rev: 1, bytes: 5 } }), batchOf([set('plain-key-1', 1), set(SECRET_KEY, 2), rm('gone', 1)])));
    expect(v.recentBatches.at(-1)).toStrictEqual({ id: bid(1), digest: batchDigest(batchOf([set('plain-key-1', 1), set(SECRET_KEY, 2), rm('gone', 1)])), revision: 4, prev: 3, codes: 'skr' });
    const text = JSON.stringify(v.recentBatches);
    for (const k of ['plain-key-1', SECRET_KEY, SECRET, 'gone']) expect(text).not.toContain(k);
  });

  it('readRecentBatches reads this build\'s shape and the first build\'s, and refuses anything else', () => {
    const now: PageMemoryRecentBatch = { id: bid(1), digest: '0123456789abcdef', revision: 2, prev: 1, codes: 'srkc' };
    expect(readRecentBatches([now])).toStrictEqual([now]);
    expect(readRecentBatches([{ ...now, digest: null }])).toStrictEqual([{ ...now, digest: null }]);
    expect(readRecentBatches([])).toStrictEqual([]);
    const old = { id: bid(2), answer: { ok: true, revision: 7, prev: 6, results: [
      { key: 'a', ok: true, rev: 7 }, { key: 'b', ok: true, rev: 0 }, { ok: false, why: 'looks-secret' }, { key: 'c', ok: false, why: 'page-full' },
    ] } };
    expect(readRecentBatches([old, now])).toStrictEqual([{ id: bid(2), digest: null, revision: 7, prev: 6, codes: 'srkp' }, now]);
    for (const bad of [
      null, {}, 'x', [null], [{ ...now, id: 'A'.repeat(32) }], [{ ...now, digest: 'xyz' }], [{ ...now, revision: -1 }], [{ ...now, prev: 1.5 }],
      [{ ...now, codes: 'sZ' }], [{ ...now, codes: 's'.repeat(PAGE_MEMORY_MAX_CHANGES + 1) }], [{ ...now, extra: 1 }],
      [{ id: bid(2), answer: { ...old.answer, results: [{ key: 'a', ok: false, why: 'no-such-word' }] } }],
      [{ id: bid(2), answer: { ...old.answer, results: [{ ok: false, why: 'page-full' }] } }], // keyless, but not looks-secret
      [{ id: bid(2), answer: { ...old.answer, results: 'x' } }], [{ id: bid(2) }],
    ]) expect(readRecentBatches(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
  });

  // Review 5105's F1: the first build had no batch cap, so a kept answer of its shape can hold more results than a batch may
  // now hold. Read as letters it would be written back over the cap and the row would no longer read. It is dropped instead:
  // a retry of it has more changes than a batch may hold, so `parseBatch` refuses it before step 2 could look for it.
  it('drops a first-build kept answer with more results than a batch may hold, and keeps the rest', () => {
    const result = { key: 'a', ok: true, rev: 7 };
    const over = { id: bid(2), answer: { ok: true, revision: 7, prev: 6, results: Array(PAGE_MEMORY_MAX_CHANGES + 1).fill(result) } };
    const at = { id: bid(3), answer: { ok: true, revision: 8, prev: 7, results: Array(PAGE_MEMORY_MAX_CHANGES).fill({ ...result, rev: 8 }) } };
    const now: PageMemoryRecentBatch = { id: bid(4), digest: '0123456789abcdef', revision: 9, prev: 8, codes: 's' };
    expect(readRecentBatches([over, at, now])).toStrictEqual([
      { id: bid(3), digest: null, revision: 8, prev: 7, codes: 's'.repeat(PAGE_MEMORY_MAX_CHANGES) }, now,
    ]);
    expect(readRecentBatches([over])).toStrictEqual([]);
    // This build's shape over the cap is still unreadable, as before: this build never writes one.
    expect(readRecentBatches([{ ...now, codes: 's'.repeat(PAGE_MEMORY_MAX_CHANGES + 1) }])).toBeNull();
  });

  it('the bound is the widest kept answer, eight times, with the brackets and commas', () => {
    const widest = JSON.stringify({ id: bid(1), digest: '0'.repeat(16), revision: Number.MAX_SAFE_INTEGER, prev: Number.MAX_SAFE_INTEGER, codes: 'c'.repeat(PAGE_MEMORY_MAX_CHANGES) });
    expect(PAGE_MEMORY_KEPT_BATCH_MAX_BYTES).toBe(widest.length);
    expect(PAGE_MEMORY_MAX_KEPT_BYTES).toBe(JSON.stringify(Array(PAGE_MEMORY_RECENT_BATCHES).fill(JSON.parse(widest))).length);
    expect(PAGE_MEMORY_MAX_KEPT_BYTES).toBeLessThan(20_000);
  });

  it('a batch holds at most two changes per key the page may hold, and the rate is two whole batches', () => {
    expect(PAGE_MEMORY_MAX_CHANGES).toBe(2 * PAGE_MEMORY_MAX_KEYS);
    expect(PAGE_MEMORY_RATE_MAX).toBe(2 * PAGE_MEMORY_MAX_CHANGES);
  });
});

describe('retried removal', () => {
  it('a batch that only removed is answered as it was, though the key is gone and a new decision would refuse it', () => {
    const stored = storedOf({ a: { rev: 2, bytes: 5 } });
    let p: PageRow | null = page({ revision: 2 });
    const removal = batchOf([rm('a', 2)], { id: bid(6) });
    const first = applied(decide(p, stored, removal));
    expect(resultsOf(first)).toStrictEqual([{ key: 'a', ok: true, rev: 0 }]);
    expect(first.removals).toEqual(['a']);
    expect(first.landed).toBe(true);
    p = commit(p, stored, first);
    expect(stored.has('a')).toBe(false);
    expect(p!.revision).toBe(3);
    // the same batch again: its key is absent now, so as a new batch its seenRev 2 would be refused changed-elsewhere
    const again = decide(p, stored, removal);
    expect(again.kind).toBe('retried');
    expect(answerOf(again)).toEqual(first.answer);
    expect(answerOf(again).results).toStrictEqual([{ key: 'a', ok: true, rev: 0 }]);
  });
});

describe('ninth batch', () => {
  function runBatches(n: number): { p: PageRow; stored: Stored } {
    const stored = storedOf();
    let p: PageRow | null = page({ revision: 0, recentBatches: [] });
    for (let i = 1; i <= n; i += 1) {
      const v = applied(decide(p, stored, batchOf([set(`k${i}`, i)], { id: bid(i) })));
      expect(resultsOf(v)).toStrictEqual([{ key: `k${i}`, ok: true, rev: i }]);
      p = commit(p, stored, v);
    }
    return { p: p!, stored };
  }

  it('keeps eight: after eight batches all eight ids are remembered', () => {
    const { p } = runBatches(PAGE_MEMORY_RECENT_BATCHES);
    expect(p.recentBatches.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map(bid));
  });

  it('drops the oldest at the ninth: eight kept, the first\'s id gone, the others still answered', () => {
    const { p, stored } = runBatches(9);
    expect(p.recentBatches).toHaveLength(8);
    expect(p.recentBatches.map((r) => r.id)).toEqual([2, 3, 4, 5, 6, 7, 8, 9].map(bid));
    const second = decide(p, stored, batchOf([set('k2', 2)], { id: bid(2) }));
    expect(second.kind).toBe('retried');
    expect(second.kind === 'retried' ? second.answer : null).toStrictEqual({ ok: true, revision: 2, prev: 1, results: [{ key: 'k2', ok: true, rev: 2 }] });
  });

  it('decides the first batch\'s retry as a new batch, refused changed-elsewhere when its key moved', () => {
    const { p, stored } = runBatches(9);
    const retry = decide(p, stored, batchOf([set('k1', 1, 0)], { id: bid(1) }));
    expect(retry.kind).toBe('apply');
    expect(resultsOf(retry)).toStrictEqual([{ key: 'k1', ok: false, why: 'changed-elsewhere' }]);
    expect(applied(retry).landed).toBe(false);
  });

  it('records a batch where nothing landed too, and drops the oldest for it', () => {
    const { p, stored } = runBatches(8);
    const b = batchOf([set('k1', 7, 0)], { id: bid(20) });
    const refused = applied(decide(p, stored, b));
    expect(refused.landed).toBe(false);
    expect(refused.recentBatches).toHaveLength(8);
    expect(refused.recentBatches[7]).toStrictEqual({ id: bid(20), digest: batchDigest(b), revision: 8, prev: 8, codes: 'c' });
    expect(refused.recentBatches.map((r) => r.id)).not.toContain(bid(1));
  });
});

describe('place', () => {
  const sets = (): PageMemoryChange[] => [set('a', 1), set('b', 2)];

  it('refuses a default write whose servedRef is not the row\'s, every key no-memory-here, nothing applied', () => {
    const v = applied(decide(page(), storedOf(), batchOf(sets(), { place: { ...DEFAULT_PLACE, servedRef: 'refs/remotes/origin/master' } })));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'no-memory-here' }, { key: 'b', ok: false, why: 'no-memory-here' }]);
    expect(v.removals).toEqual([]);
    expect(v.sets).toEqual([]);
    expect(v.landed).toBe(false);
    expect(v.answer.revision).toBe(3);
    expect(v.recentBatches).toHaveLength(1); // a refused batch on a row that exists is recorded
  });

  it('refuses a local via, however the row stands: default:local-main, default:local-master and a word nobody knows', () => {
    for (const via of ['default:local-main', 'default:local-master', 'default:nowhere', '']) {
      for (const p of [page(), page({ defaultRef: null }), null]) {
        const v = decide(p, storedOf(), batchOf(sets(), { epoch: p === null ? 0 : 2, place: { ...DEFAULT_PLACE, servedVia: via } }));
        expect(resultsOf(v).map((r) => ('why' in r ? r.why : 'ok'))).toEqual(['no-memory-here', 'no-memory-here']);
      }
    }
  });

  it('admits the three origin vias', () => {
    for (const via of ['default:origin-head', 'default:origin-main', 'default:origin-master']) {
      const v = applied(decide(page(), storedOf(), batchOf(sets(), { place: { ...DEFAULT_PLACE, servedVia: via } })));
      expect(v.landed).toBe(true);
    }
  });

  it('sets defaultRef only on a row with none, from the place, and only when something lands', () => {
    const fresh = applied(decide(page({ defaultRef: null }), storedOf(), batchOf(sets())));
    expect(fresh.defaultRef).toBe(ORIGIN);
    const had = applied(decide(page({ defaultRef: ORIGIN }), storedOf(), batchOf(sets())));
    expect(had.defaultRef).toBeNull();
    const none = applied(decide(page({ defaultRef: null }), storedOf({ a: { rev: 1, bytes: 3 } }), batchOf([set('a', 1, 0)])));
    expect(none.landed).toBe(false);
    expect(none.defaultRef).toBeNull();
    const created = applied(decide(null, storedOf(), batchOf(sets(), { epoch: 0 })));
    expect(created.defaultRef).toBe(ORIGIN);
  });

  it('a row with a defaultRef holds the page to it; a row with none takes any qualified ref from an origin via', () => {
    const other = batchOf(sets(), { place: { ...DEFAULT_PLACE, servedRef: 'refs/heads/main' } });
    expect(resultsOf(decide(page({ defaultRef: null }), storedOf(), other))[0]).toStrictEqual({ key: 'a', ok: true, rev: 4 });
    expect(resultsOf(decide(page({ defaultRef: ORIGIN }), storedOf(), other))[0]).toStrictEqual({ key: 'a', ok: false, why: 'no-memory-here' });
  });

  it('keeps a place to its view: default on a branch view, branch on the default view, folder on either, and so on', () => {
    const br = branchView('feature/x');
    const branch: PageMemoryPlace = { kind: 'branch', servedAt: SHA };
    const folder: PageMemoryPlace = { kind: 'folder' };
    const cases: [string, PageMemoryPlace, 'ok' | 'no-memory-here'][] = [
      [DEFAULT_VIEW, DEFAULT_PLACE, 'ok'], [br, DEFAULT_PLACE, 'no-memory-here'], [FOLDER_VIEW, DEFAULT_PLACE, 'no-memory-here'],
      [br, branch, 'ok'], [DEFAULT_VIEW, branch, 'no-memory-here'], [FOLDER_VIEW, branch, 'no-memory-here'],
      [FOLDER_VIEW, folder, 'ok'], [DEFAULT_VIEW, folder, 'no-memory-here'], [br, folder, 'no-memory-here'],
    ];
    for (const [view, place, want] of cases) {
      expect(placeVerdict(view, page({ defaultRef: null }), place), `${view} ${place.kind}`).toBe(want);
    }
  });

  it('a branch write with no servedAt on a row with no anchor is refused no-memory-here, a missing row included', () => {
    const br = branchView('feature/x');
    const noAt: PageMemoryPlace = { kind: 'branch' };
    expect(placeVerdict(br, page({ anchor: null }), noAt)).toBe('no-memory-here');
    expect(placeVerdict(br, null, noAt)).toBe('no-memory-here');
    const v = applied(decide(page({ anchor: null }), storedOf(), batchOf(sets(), { place: noAt }), BIG, looksSecret, br));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'no-memory-here' }, { key: 'b', ok: false, why: 'no-memory-here' }]);
    expect(v.landed).toBe(false);
  });

  it('records servedAt as the anchor only on a row with no anchor, and ignores it otherwise', () => {
    const br = branchView('feature/x');
    const at = batchOf(sets(), { place: { kind: 'branch', servedAt: SHA } });
    const fresh = applied(decide(page({ anchor: null }), storedOf(), at, BIG, looksSecret, br));
    expect(fresh.landed).toBe(true);
    expect(fresh.anchor).toBe(SHA);
    expect(fresh.defaultRef).toBeNull();
    const created = applied(decide(null, storedOf(), { ...at, epoch: 0 }, BIG, looksSecret, br));
    expect(created.anchor).toBe(SHA);
    const anchored = applied(decide(page({ anchor: 'b'.repeat(40) }), storedOf(), at, BIG, looksSecret, br));
    expect(anchored.landed).toBe(true); // servedAt of another commit does not refuse: it is ignored
    expect(anchored.anchor).toBeNull();
    const without = applied(decide(page({ anchor: 'b'.repeat(40) }), storedOf(), batchOf(sets(), { place: { kind: 'branch' } }), BIG, looksSecret, br));
    expect(without.landed).toBe(true);
    expect(without.anchor).toBeNull();
    const nothing = applied(decide(page({ anchor: null }), storedOf({ a: { rev: 1, bytes: 3 } }), batchOf([set('a', 1, 0)], { place: { kind: 'branch', servedAt: SHA } }), BIG, looksSecret, br));
    expect(nothing.landed).toBe(false);
    expect(nothing.anchor).toBeNull();
  });

  it('a folder write records neither an anchor nor a default ref', () => {
    const v = applied(decide(page({ defaultRef: null }), storedOf(), batchOf(sets(), { place: { kind: 'folder' } }), BIG, looksSecret, FOLDER_VIEW));
    expect(v.landed).toBe(true);
    expect(v.anchor).toBeNull();
    expect(v.defaultRef).toBeNull();
  });
});

describe('stale seen rev', () => {
  it('refuses a key whose stored rev differs from the batch\'s changed-elsewhere and applies the others', () => {
    const stored = storedOf({ a: { rev: 2, bytes: 4 }, b: { rev: 2, bytes: 4 }, c: { rev: 1, bytes: 4 } });
    const v = applied(decide(page(), stored, batchOf([
      set('a', 1, 1), // stale: stored 2
      set('b', 1, 2), // current
      set('c', 1, 0), // stale: it exists
      set('d', 1, 0), // current: absent
      set('e', 1, 5), // stale: absent, the batch saw a rev
      rm('b2', 0), // absent, saw absent: lands as a no-op
    ])));
    expect(resultsOf(v)).toStrictEqual([
      { key: 'a', ok: false, why: 'changed-elsewhere' }, { key: 'b', ok: true, rev: 4 },
      { key: 'c', ok: false, why: 'changed-elsewhere' }, { key: 'd', ok: true, rev: 4 },
      { key: 'e', ok: false, why: 'changed-elsewhere' }, { key: 'b2', ok: true, rev: 0 },
    ]);
    expect(v.sets.map((s) => s.key)).toEqual(['b', 'd']);
    expect(v.landed).toBe(true);
  });

  it('refuses a removal whose seen rev is stale and removes nothing', () => {
    const stored = storedOf({ a: { rev: 2, bytes: 4 } });
    const v = applied(decide(page(), stored, batchOf([rm('a', 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'changed-elsewhere' }]);
    expect(v.removals).toEqual([]);
    expect(v.landed).toBe(false);
  });

  it('a stale removal frees no room: the others are decided against the room as if it were not there', () => {
    const stored = storedOf({ a: { rev: 2, bytes: PAGE_MEMORY_MAX_PAGE_BYTES } });
    const v = applied(decide(page(), stored, batchOf([rm('a', 1), set('b', 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'changed-elsewhere' }, { key: 'b', ok: false, why: 'page-full' }]);
  });
});

describe('removals first', () => {
  it('a batch that removes 10 keys and sets 10 fits a page that is full before it', () => {
    const per = 26_214; // ten of them are 262 140 bytes, 4 under the page's 262 144
    const stored = storedOf();
    const removes: PageMemoryChange[] = [];
    for (let i = 0; i < 10; i += 1) { stored.set(`o${i}`, { rev: 1, bytes: per }); removes.push(rm(`o${i}`, 1)); }
    const text = 'x'.repeat(per - 2 - 2); // key `n0` is 2 bytes and the JSON text of the string has two quotes
    const sets = Array.from({ length: 10 }, (_, i) => set(`n${i}`, text));
    expect(itemBytes('n0', text)).toBe(per);
    // the sets come first in the batch and the removals after: the removals still land first and free the room
    const v = applied(decide(page({ bytes: 10 * per, keys: 10 }), stored, batchOf([...sets, ...removes])));
    expect(resultsOf(v).slice(0, 10).every((r) => r.ok)).toBe(true);
    expect(resultsOf(v).slice(10).every((r) => r.ok)).toBe(true);
    expect(v.removals).toHaveLength(10);
    expect(v.sets).toHaveLength(10);
    expect(v.sets.reduce((n, s) => n + s.bytes, 0)).toBe(10 * per);
  });

  it('without the removals the same sets are refused page-full', () => {
    const per = 26_214;
    const stored = storedOf();
    for (let i = 0; i < 10; i += 1) stored.set(`o${i}`, { rev: 1, bytes: per });
    const text = 'x'.repeat(per - 4);
    const v = applied(decide(page(), stored, batchOf(Array.from({ length: 10 }, (_, i) => set(`n${i}`, text)))));
    expect(resultsOf(v).filter((r) => !r.ok)).toHaveLength(10);
    expect(resultsOf(v).every((r) => !r.ok && r.why === 'page-full')).toBe(true);
  });

  it('a page of 1 000 keys takes one new key beside one removal', () => {
    const stored = storedOf();
    for (let i = 0; i < PAGE_MEMORY_MAX_KEYS; i += 1) stored.set(`k${i}`, { rev: 1, bytes: 10 });
    const v = applied(decide(page(), stored, batchOf([set('new', 1), rm('k0', 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'new', ok: true, rev: 4 }, { key: 'k0', ok: true, rev: 0 }]);
  });

  it('a removal frees the project\'s and the box\'s room too', () => {
    const stored = storedOf({ a: { rev: 1, bytes: 20 } });
    const v = applied(decide(page(), stored, batchOf([set('b', 1), rm('a', 1)]), { project: 0, box: 0, pages: 0 }));
    expect(resultsOf(v)).toStrictEqual([{ key: 'b', ok: true, rev: 4 }, { key: 'a', ok: true, rev: 0 }]);
  });
});

describe('room', () => {
  it('looks-secret: a value whose canonical text looks secret is refused with its key; the next key is still decided', () => {
    const v = applied(decide(page(), storedOf(), batchOf([set('a', `v-${SECRET}`), set('b', 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'looks-secret' }, { key: 'b', ok: true, rev: 4 }]);
    expect(v.sets.map((s) => s.key)).toEqual(['b']);
  });

  it('asks the probe of the value\'s canonical JSON text, the text that is stored', () => {
    const asked: string[] = [];
    // `e` in the sent text is `e` once parsed: only the canonical text holds the whole word
    const change: PageMemoryChange = { key: 'a', value: `"sk-s\\u0065cret" `, seenRev: 0 };
    const v = applied(decide(page(), storedOf(), batchOf([change]), BIG, (t) => { asked.push(t); return looksSecret(t); }));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'looks-secret' }]);
    expect(asked).toContain('"sk-secret"');
  });

  it('stores the canonical text and counts its key and its text', () => {
    const v = applied(decide(page(), storedOf(), batchOf([{ key: 'kéy', value: ' { "a" : 1 , "b" : [ 2 ] } ', seenRev: 0 }])));
    expect(v.sets).toEqual([{ key: 'kéy', value: '{"a":1,"b":[2]}', bytes: pageMemoryUtf8Bytes('kéy') + 15 }]);
    expect(pageMemoryUtf8Bytes('kéy')).toBe(4);
  });

  it('value-too-large: a text of 65 536 bytes is kept, 65 537 is refused, the next key is decided', () => {
    const fits = 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES - 2);
    const over = 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES - 1);
    const v = applied(decide(page(), storedOf(), batchOf([set('a', fits), set('b', over), set('c', 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: true, rev: 4 }, { key: 'b', ok: false, why: 'value-too-large' }, { key: 'c', ok: true, rev: 4 }]);
  });

  it('value-too-large is judged before page-full, and looks-secret before value-too-large', () => {
    const stored = storedOf({ a: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES } });
    const over = 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES);
    const overSecret = `${SECRET}${'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES)}`;
    const v = applied(decide(page(), stored, batchOf([set('b', over), set('c', overSecret)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'b', ok: false, why: 'value-too-large' }, { key: 'c', ok: false, why: 'looks-secret' }]);
  });

  it('page-full counts the keys\' bytes: a key and a value past 262 144 are refused though the values alone would fit', () => {
    const stored = storedOf({ big: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES - 4 } });
    const v = applied(decide(page(), stored, batchOf([
      set('abc', 1), // 3 + 1 = 4: the page is exactly full
    ])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'abc', ok: true, rev: 4 }]);
    const w = applied(decide(page(), stored, batchOf([set('abcdefghij', 1)]))); // 10 + 1 = 11 > 4 left; the value alone is 1
    expect(resultsOf(w)).toStrictEqual([{ key: 'abcdefghij', ok: false, why: 'page-full' }]);
    const x = applied(decide(page(), stored, batchOf([set('abcd', 1)]))); // 5 > 4 left
    expect(resultsOf(x)).toStrictEqual([{ key: 'abcd', ok: false, why: 'page-full' }]);
  });

  it('page-full is judged against the room left after the keys before it in the same batch', () => {
    const stored = storedOf({ big: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES - 7 } });
    const v = applied(decide(page(), stored, batchOf([
      set('k1', 1), // 3: 4 left
      set('k2', 'xxxxxxxx'), // 2 + 10: refused, and it takes nothing
      set('k3', 1), // 3: 1 left
      set('k4', 1), // 3 > 1: refused
    ])));
    expect(resultsOf(v)).toStrictEqual([
      { key: 'k1', ok: true, rev: 4 }, { key: 'k2', ok: false, why: 'page-full' },
      { key: 'k3', ok: true, rev: 4 }, { key: 'k4', ok: false, why: 'page-full' },
    ]);
  });

  it('page-full by 1 000 keys: a 1 001st key is refused, a replaced key is not, and 999 keys leave room for one', () => {
    const full = storedOf();
    for (let i = 0; i < PAGE_MEMORY_MAX_KEYS; i += 1) full.set(`k${i}`, { rev: 1, bytes: 10 });
    const v = applied(decide(page(), full, batchOf([set('new', 1), set('k5', 1, 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'new', ok: false, why: 'page-full' }, { key: 'k5', ok: true, rev: 4 }]);
    const almost = storedOf();
    for (let i = 0; i < PAGE_MEMORY_MAX_KEYS - 1; i += 1) almost.set(`k${i}`, { rev: 1, bytes: 10 });
    const w = applied(decide(page(), almost, batchOf([set('new1', 1), set('new2', 1)])));
    expect(resultsOf(w)).toStrictEqual([{ key: 'new1', ok: true, rev: 4 }, { key: 'new2', ok: false, why: 'page-full' }]);
  });

  it('replacing a key counts the difference: a value that shrinks fits a page that is full', () => {
    const stored = storedOf({ a: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES } });
    const v = applied(decide(page(), stored, batchOf([set('a', 1, 1)]), { project: 0, box: 0, pages: 0 }));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: true, rev: 4 }]);
    // a value that grows by 4 bytes does not fit a page with 3 left
    const tight = storedOf({ a: { rev: 1, bytes: 3 }, big: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES - 6 } });
    const grows = applied(decide(page(), tight, batchOf([set('a', 'xxxx', 1)]))); // 1 + 6 = 7: 4 more than its 3
    expect(grows.sets).toHaveLength(0);
    expect(resultsOf(grows)).toStrictEqual([{ key: 'a', ok: false, why: 'page-full' }]);
    const same = applied(decide(page(), tight, batchOf([set('a', 'xx', 1)]))); // 1 + 4 = 5: 2 more, fits the 3 left
    expect(resultsOf(same)).toStrictEqual([{ key: 'a', ok: true, rev: 4 }]);
  });

  it('project-full against the room left after the keys before it (outside folders count as one in the room the store hands over)', () => {
    const v = applied(decide(page(), storedOf(), batchOf([set('k1', 1), set('k2', 1), set('k3', 1), set('k4', 1)]), { ...BIG, project: 10 }));
    expect(resultsOf(v)).toStrictEqual([
      { key: 'k1', ok: true, rev: 4 }, { key: 'k2', ok: true, rev: 4 }, { key: 'k3', ok: true, rev: 4 },
      { key: 'k4', ok: false, why: 'project-full' },
    ]);
  });

  it('box-full against the room left after the keys before it', () => {
    const v = applied(decide(page(), storedOf(), batchOf([set('k1', 1), set('k2', 1), set('k3', 1)]), { ...BIG, box: 7 }));
    expect(resultsOf(v)).toStrictEqual([{ key: 'k1', ok: true, rev: 4 }, { key: 'k2', ok: true, rev: 4 }, { key: 'k3', ok: false, why: 'box-full' }]);
  });

  // The coordinator's ruling of 2026-12-08: the box keeps at most `PAGE_MEMORY_MAX_PAGES` rows.
  describe('the box-wide page row cap', () => {
    const atCap = { ...BIG, pages: PAGE_MEMORY_MAX_PAGES };
    const fresh = (changes: readonly PageMemoryChange[]): PageMemoryBatch => batchOf(changes, { epoch: 0 });

    it('a set on a page with no row, with the box at the cap, is refused whole not-accepted and nothing lands', () => {
      const v = applied(decide(null, storedOf(), fresh([set('a', 1), set('b', 2)]), atCap));
      expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'not-accepted' }, { key: 'b', ok: false, why: 'not-accepted' }]);
      expect(v.sets).toEqual([]);
      expect(v.removals).toEqual([]);
      expect(v.landed).toBe(false);
      expect(commit(null, storedOf(), v)).toBeNull();
    });

    it('one set among removals still refuses every change, the removal of an absent key included', () => {
      const v = applied(decide(null, storedOf(), fresh([rm('gone', 0), set('a', 1)]), atCap));
      expect(resultsOf(v)).toStrictEqual([{ key: 'gone', ok: false, why: 'not-accepted' }, { key: 'a', ok: false, why: 'not-accepted' }]);
      expect(v.landed).toBe(false);
    });

    it('a batch of removals only, on a page with no row, at the cap, is answered as it is below the cap', () => {
      const b = fresh([rm('a', 0), rm('b', 0)]);
      const below = applied(decide(null, storedOf(), b, BIG));
      const at = applied(decide(null, storedOf(), b, atCap));
      expect(resultsOf(at)).toStrictEqual([{ key: 'a', ok: true, rev: 0 }, { key: 'b', ok: true, rev: 0 }]);
      expect(at).toStrictEqual(below);
      expect(at.landed).toBe(false);
    });

    it('a set on a page that has a row lands at the cap', () => {
      const v = applied(decide(page({ epoch: 0 }), storedOf(), fresh([set('a', 1)]), atCap));
      expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: true, rev: 4 }]);
      expect(v.landed).toBe(true);
    });

    it('a set on a page with no row lands one below the cap, and over it is refused as at it', () => {
      const one = applied(decide(null, storedOf(), fresh([set('a', 1)]), { ...BIG, pages: PAGE_MEMORY_MAX_PAGES - 1 }));
      expect(resultsOf(one)).toStrictEqual([{ key: 'a', ok: true, rev: 1 }]);
      expect(one.landed).toBe(true);
      const over = applied(decide(null, storedOf(), fresh([set('a', 1)]), { ...BIG, pages: PAGE_MEMORY_MAX_PAGES + 1 }));
      expect(resultsOf(over)).toStrictEqual([{ key: 'a', ok: false, why: 'not-accepted' }]);
    });

    it('a key that looks secret still gets the keyless row at the cap, and the others are not-accepted', () => {
      const v = applied(decide(null, storedOf(), fresh([set(SECRET_KEY, 1), set('b', 2)]), atCap));
      expect(resultsOf(v)).toStrictEqual([{ ok: false, why: 'looks-secret' }, { key: 'b', ok: false, why: 'not-accepted' }]);
      expect(JSON.stringify(v)).not.toContain(SECRET_KEY);
    });

    it('the refusal is the same on every retry: no row keeps it, and the next send is decided afresh and answered the same', () => {
      const b = fresh([set('a', 1)]);
      const first = applied(decide(null, storedOf(), b, atCap));
      expect(commit(null, storedOf(), first)).toBeNull();
      expect(resultsOf(applied(decide(null, storedOf(), b, atCap)))).toStrictEqual(resultsOf(first));
    });

    it('a page whose box bytes are used up is still box-full: the word for bytes is unchanged below the row cap', () => {
      const v = applied(decide(null, storedOf(), fresh([set('a', 1)]), { project: BIG.project, box: 0, pages: 0 }));
      expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'box-full' }]);
    });
  });

  it('the ceilings are judged in order: page-full, then project-full, then box-full', () => {
    const stored = storedOf({ a: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES } });
    expect(resultsOf(decide(page(), stored, batchOf([set('b', 1)]), { project: 0, box: 0, pages: 0 }))[0]).toStrictEqual({ key: 'b', ok: false, why: 'page-full' });
    expect(resultsOf(decide(page(), storedOf(), batchOf([set('b', 1)]), { project: 0, box: 0, pages: 0 }))[0]).toStrictEqual({ key: 'b', ok: false, why: 'project-full' });
    expect(resultsOf(decide(page(), storedOf(), batchOf([set('b', 1)]), { project: 5, box: 0, pages: 0 }))[0]).toStrictEqual({ key: 'b', ok: false, why: 'box-full' });
  });

  it('a refused set takes no room: the next fits where the refused would not have', () => {
    const v = applied(decide(page(), storedOf(), batchOf([set('big', 'x'.repeat(50)), set('k', 1)]), { ...BIG, project: 10 }));
    expect(resultsOf(v)).toStrictEqual([{ key: 'big', ok: false, why: 'project-full' }, { key: 'k', ok: true, rev: 4 }]);
  });

  it('a value the policy cannot read as JSON is not-accepted (parseBatch refuses it first, so a door never reaches this)', () => {
    const v = applied(decide(page(), storedOf(), batchOf([{ key: 'a', value: '{nope', seenRev: 0 }, set('b', 1)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'not-accepted' }, { key: 'b', ok: true, rev: 4 }]);
  });
});

describe('a key that looks secret', () => {
  const KEYLESS = { ok: false, why: 'looks-secret' };
  const plain = (): PageMemoryChange[] => [set('plain1', 1), set(SECRET_KEY, 'plain value'), set('plain2', 2)];

  /** The verdict has no trace of the key, in the answer or in what the row records. */
  function expectNoKey(v: BatchVerdict): void {
    expect(JSON.stringify(v)).not.toContain(SECRET_KEY);
    expect(JSON.stringify(v)).not.toContain(SECRET);
  }
  function expectKeyless(r: PageMemoryResult | undefined): void {
    expect(r).toStrictEqual(KEYLESS);
    expect(Object.keys(r!)).toEqual(['ok', 'why']);
    expect('key' in r!).toBe(false);
  }

  it('is refused looks-secret with a keyless row at its place, and nothing of it is applied or recorded', () => {
    const v = applied(decide(page(), storedOf(), batchOf(plain())));
    expectKeyless(resultsOf(v)[1]);
    expect(v.sets.map((s) => s.key)).toEqual(['plain1', 'plain2']);
    expect(v.removals).toEqual([]);
    expect(v.landed).toBe(true);
    expectNoKey(v);
    // what the row records: the kept answer holds the keyless row's letter at the same place, and no key text at all
    const recorded = v.recentBatches[v.recentBatches.length - 1]!;
    expect(recorded.id).toBe(bid(1));
    expect(recorded.codes).toBe('sks');
    expect(JSON.stringify(v.recentBatches)).not.toContain(SECRET);
  });

  it('leaves the batch\'s other keys answered as they would be without it', () => {
    const withIt = applied(decide(page(), storedOf(), batchOf(plain())));
    const without = applied(decide(page(), storedOf(), batchOf([set('plain1', 1), set('plain2', 2)])));
    expect([resultsOf(withIt)[0], resultsOf(withIt)[2]]).toStrictEqual([...resultsOf(without)]);
    expect(withIt.answer.revision).toBe(without.answer.revision);
    expect(withIt.answer.prev).toBe(without.answer.prev);
    expect(withIt.sets).toEqual(without.sets);
  });

  it('takes no room of the batch: the keys after it are decided against the room as if it were not there', () => {
    const stored = storedOf({ big: { rev: 1, bytes: PAGE_MEMORY_MAX_PAGE_BYTES - 10 } });
    const v = applied(decide(page(), stored, batchOf([set(SECRET_KEY, 1), set('ab', 'cdefgh')]))); // 2 + 8 = 10: exactly the room
    expectKeyless(resultsOf(v)[0]);
    expect(resultsOf(v)[1]).toStrictEqual({ key: 'ab', ok: true, rev: 4 });
  });

  it('a batch of nothing but a secret-looking key lands nothing and keeps the revision', () => {
    const v = applied(decide(page(), storedOf(), batchOf([set(SECRET_KEY, 1)])));
    expect(resultsOf(v)).toStrictEqual([KEYLESS]);
    expect(v.landed).toBe(false);
    expect(v.answer.revision).toBe(3);
    expectNoKey(v);
  });

  it('is the same keyless row when the batch is refused at step 1 (stale epoch)', () => {
    const v = applied(decide(page(), storedOf(), batchOf(plain(), { epoch: 1 })));
    expect(resultsOf(v)[0]).toStrictEqual({ key: 'plain1', ok: false, why: 'cleared-elsewhere' });
    expectKeyless(resultsOf(v)[1]);
    expect(resultsOf(v)[2]).toStrictEqual({ key: 'plain2', ok: false, why: 'cleared-elsewhere' });
    expectNoKey(v);
  });

  it('is the same keyless row when the batch is refused at step 3 (wrong place)', () => {
    const v = applied(decide(page(), storedOf(), batchOf(plain(), { place: { ...DEFAULT_PLACE, servedRef: 'refs/remotes/origin/other' } })));
    expect(resultsOf(v)[0]).toStrictEqual({ key: 'plain1', ok: false, why: 'no-memory-here' });
    expectKeyless(resultsOf(v)[1]);
    expect(resultsOf(v)[2]).toStrictEqual({ key: 'plain2', ok: false, why: 'no-memory-here' });
    expectNoKey(v);
  });

  it('is the same keyless row when its own seenRev is stale (step 4), the other stale keys named', () => {
    const stored = storedOf({ plain1: { rev: 2, bytes: 8 }, [SECRET_KEY]: { rev: 2, bytes: 20 } });
    const v = applied(decide(page(), stored, batchOf([set('plain1', 1, 1), set(SECRET_KEY, 1, 1), set('plain2', 2)])));
    expect(resultsOf(v)[0]).toStrictEqual({ key: 'plain1', ok: false, why: 'changed-elsewhere' });
    expectKeyless(resultsOf(v)[1]);
    expect(resultsOf(v)[2]).toStrictEqual({ key: 'plain2', ok: true, rev: 4 });
    expectNoKey(v);
  });

  it('is the same keyless row for a removal of a secret-looking key, which never lands even when the key is stored', () => {
    const stored = storedOf({ [SECRET_KEY]: { rev: 1, bytes: 20 } });
    const v = applied(decide(page(), stored, batchOf([rm(SECRET_KEY, 1), set('plain', 1)])));
    expectKeyless(resultsOf(v)[0]);
    expect(v.removals).toEqual([]);
    expect(resultsOf(v)[1]).toStrictEqual({ key: 'plain', ok: true, rev: 4 });
    expectNoKey(v);
    const alone = applied(decide(page(), stored, batchOf([rm(SECRET_KEY, 1)])));
    expect(alone.landed).toBe(false);
    expect(alone.removals).toEqual([]);
  });

  it('asks the probe of the key, not only of the value (a plain value does not save a secret-looking key)', () => {
    const askedKey: string[] = [];
    decide(page(), storedOf(), batchOf([set('some-key', 1)]), BIG, (t) => { askedKey.push(t); return false; });
    expect(askedKey).toContain('some-key');
  });

  it('a plain key with a secret-looking value keeps its key in the row, so the page can match it', () => {
    const v = applied(decide(page(), storedOf(), batchOf([set('plain', `x-${SECRET}`)])));
    expect(resultsOf(v)[0]).toStrictEqual({ key: 'plain', ok: false, why: 'looks-secret' });
  });

  it('a retried batch is answered with the stored keyless row, and the key is in no row the page keeps', () => {
    const stored = storedOf();
    let p: PageRow | null = page();
    const first = applied(decide(p, stored, batchOf(plain())));
    p = commit(p, stored, first);
    expect(JSON.stringify(p)).not.toContain(SECRET);
    expect(JSON.stringify([...stored])).not.toContain(SECRET);
    const again = decide(p, stored, batchOf(plain()));
    expect(again.kind).toBe('retried');
    expectKeyless(answerOf(again).results[1]);
    expect(JSON.stringify(again)).not.toContain(SECRET);
  });
});

describe('record', () => {
  it('a batch that lands raises the revision by one and answers prev', () => {
    const stored = storedOf({ gone: { rev: 2, bytes: 8 } });
    const v = applied(decide(page({ revision: 7 }), stored, batchOf([set('a', 1), rm('gone', 2)])));
    expect(v.landed).toBe(true);
    expect(v.answer).toEqual({ ok: true, revision: 8, prev: 7, results: [{ key: 'a', ok: true, rev: 8 }, { key: 'gone', ok: true, rev: 0 }] });
  });

  it('a batch where nothing lands keeps the revision, prev the same', () => {
    const stored = storedOf({ a: { rev: 4, bytes: 8 } });
    const v = applied(decide(page({ revision: 7 }), stored, batchOf([set('a', 1, 1), set(SECRET_KEY, 1)])));
    expect(v.landed).toBe(false);
    expect(v.answer.revision).toBe(7);
    expect(v.answer.prev).toBe(7);
  });

  it('a removal that lands alone raises the revision', () => {
    const v = applied(decide(page({ revision: 7 }), storedOf({ a: { rev: 4, bytes: 8 } }), batchOf([rm('a', 4)])));
    expect(v.landed).toBe(true);
    expect(v.answer.revision).toBe(8);
    expect(v.removals).toEqual(['a']);
  });

  it('a removal of a key that is absent is answered ok with rev 0, and does not land', () => {
    const v = applied(decide(page({ revision: 7 }), storedOf(), batchOf([rm('nothing', 0)])));
    expect(resultsOf(v)).toStrictEqual([{ key: 'nothing', ok: true, rev: 0 }]);
    expect(v.removals).toEqual([]);
    expect(v.landed).toBe(false);
    expect(v.answer.revision).toBe(7);
  });

  it('records the batch\'s id, its digest and its answer\'s letters, appended to the row\'s list', () => {
    const before: PageMemoryRecentBatch[] = [{ id: bid(40), digest: '0123456789abcdef', revision: 2, prev: 1, codes: 'r' }];
    const b = batchOf([set('a', 1)], { id: bid(41) });
    const v = applied(decide(page({ recentBatches: before }), storedOf(), b));
    expect(v.recentBatches).toStrictEqual([...before, { id: bid(41), digest: batchDigest(b), revision: 4, prev: 3, codes: 's' }]);
  });

  it('a missing row is made only when something lands, from revision 0: the first batch answers revision 1, prev 0', () => {
    const b = batchOf([set('a', 1)], { epoch: 0 });
    const v = applied(decide(null, storedOf(), b));
    expect(v.landed).toBe(true);
    expect(v.answer).toEqual({ ok: true, revision: 1, prev: 0, results: [{ key: 'a', ok: true, rev: 1 }] });
    expect(v.recentBatches).toStrictEqual([{ id: bid(1), digest: batchDigest(b), revision: 1, prev: 0, codes: 's' }]);
    const none = applied(decide(null, storedOf(), batchOf([set(SECRET_KEY, 1), rm('x', 0)], { epoch: 0 })));
    expect(none.landed).toBe(false);
    expect(none.answer.revision).toBe(0);
    expect(none.answer.prev).toBe(0);
  });

  it('two batches in a row: the second is decided against the row the first left', () => {
    const stored = storedOf();
    let p: PageRow | null = null;
    const first = applied(decide(p, stored, batchOf([set('a', 1)], { id: bid(1), epoch: 0 })));
    p = commit(p, stored, first);
    expect(p).not.toBeNull();
    const second = applied(decide(p, stored, batchOf([set('a', 2, 1)], { id: bid(2), epoch: 0 })));
    expect(second.answer).toEqual({ ok: true, revision: 2, prev: 1, results: [{ key: 'a', ok: true, rev: 2 }] });
    expect(second.defaultRef).toBeNull(); // the first set it: the row has one now
    p = commit(p, stored, second);
    expect(p!.recentBatches.map((r) => r.id)).toEqual([bid(1), bid(2)]);
  });
});

describe('parseBatch', () => {
  const validBody = () => ({
    id: bid(7), epoch: 0, place: { kind: 'default', servedRef: ORIGIN, servedVia: 'default:origin-main' },
    changes: [{ key: 'a', value: '1', seenRev: 0 }, { key: 'b', seenRev: 3 }],
  });
  /** A body with one field changed; `undefined` removes it. */
  function withField(path: readonly (string | number)[], value: unknown): unknown {
    const body = validBody() as Record<string, unknown>;
    let at: Record<string | number, unknown> = body;
    for (const step of path.slice(0, -1)) at = at[step] as Record<string | number, unknown>;
    const last = path[path.length - 1]!;
    if (value === undefined) delete at[last]; else at[last] = value;
    return body;
  }
  function refused(body: unknown): string {
    const r = parseBatch(body);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('admitted');
    expect(typeof r.detail).toBe('string');
    expect(r.detail.length).toBeGreaterThan(0);
    return r.detail;
  }

  it('admits a valid body and returns it as the batch', () => {
    const r = parseBatch(validBody());
    expect(r).toEqual({ ok: true, batch: validBody() });
  });

  it('admits each place arm', () => {
    for (const place of [
      { kind: 'default', servedRef: 'refs/heads/main', servedVia: 'default:local-main' }, // a local via parses: the place check refuses it
      { kind: 'branch' }, { kind: 'branch', servedAt: SHA }, { kind: 'branch', servedAt: 'b'.repeat(64) }, { kind: 'folder' },
    ]) {
      expect(parseBatch(withField(['place'], place)).ok, JSON.stringify(place)).toBe(true);
    }
  });

  it('refuses a body that is not exactly id, epoch, place and changes', () => {
    for (const body of [null, undefined, 'x', 3, [], [validBody()], withField(['extra'], 1), withField(['id'], undefined), withField(['epoch'], undefined),
      withField(['place'], undefined), withField(['changes'], undefined)]) {
      refused(body);
    }
  });

  it('refuses an id that is not 32 lowercase hex', () => {
    for (const id of ['', 'ABCDEF0123456789ABCDEF0123456789', 'a'.repeat(31), 'a'.repeat(33), 5, null]) refused(withField(['id'], id));
  });

  it('refuses an epoch that is not a non-negative safe integer', () => {
    for (const epoch of [-1, 1.5, '1', null, NaN, Infinity, 2 ** 53]) refused(withField(['epoch'], epoch));
    expect(parseBatch(withField(['epoch'], 2 ** 53 - 1)).ok).toBe(true);
  });

  it('refuses a place of an unknown kind, or one with an extra field on any arm, or a field missing', () => {
    for (const place of [
      null, 'default', [], {}, { kind: 'tag' }, { kind: 'default' }, { kind: 'default', servedRef: ORIGIN },
      { kind: 'default', servedRef: ORIGIN, servedVia: 'default:origin-main', extra: 1 },
      { kind: 'default', servedRef: ORIGIN, servedVia: 5 }, { kind: 'branch', extra: 1 }, { kind: 'branch', servedAt: SHA, extra: 1 },
      { kind: 'folder', servedAt: SHA }, { kind: 'folder', extra: true },
    ]) refused(withField(['place'], place));
  });

  it('refuses a servedRef that is not a qualified ref', () => {
    for (const servedRef of ['main', 'HEAD', 'refs/tags/v1', 'refs/heads/', 'refs/heads/a..b', 'refs/remotes/origin/', 7, null, '']) {
      refused(withField(['place'], { kind: 'default', servedRef, servedVia: 'default:origin-main' }));
    }
  });

  it('refuses a servedAt that is not a commit, whether or not the row will use it', () => {
    for (const servedAt of ['abc', 'A'.repeat(40), 'a'.repeat(41), 'a'.repeat(39), 7, null, '']) {
      refused(withField(['place'], { kind: 'branch', servedAt }));
    }
  });

  it('refuses a batch of more changes than one batch may hold, and admits one at the bound (D-9433)', () => {
    const changes = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, seenRev: 1 }));
    expect(parseBatch(withField(['changes'], changes(PAGE_MEMORY_MAX_CHANGES))).ok).toBe(true);
    expect(refused(withField(['changes'], changes(PAGE_MEMORY_MAX_CHANGES + 1)))).toBe('the changes are more than one batch may hold');
  });

  it('refuses changes that are missing, empty, not a list, or hold an entry of the wrong shape', () => {
    for (const changes of [undefined, [], {}, 'a', null, [null], ['a'], [[]],
      [{ key: 'a' }], [{ seenRev: 0 }], [{ key: 'a', seenRev: 0, extra: 1 }], [{ key: 'a', value: '1', seenRev: 0, extra: 1 }],
      [{ key: 'a', value: 1, seenRev: 0 }], [{ key: 'a', value: undefined, seenRev: 0, other: 1 }]]) {
      refused(withField(['changes'], changes));
    }
  });

  it('refuses a key the grammar refuses: empty, a control character, a lone surrogate, over 200 code points, not a string', () => {
    for (const key of ['', 'a\nb', 'a\u0000', 'a\u007f', 'a\u0085', 'a\ud800', 'x'.repeat(201), 5, null]) {
      refused(withField(['changes'], [{ key, value: '1', seenRev: 0 }]));
    }
    expect(parseBatch(withField(['changes'], [{ key: '\u{1F600}'.repeat(200), value: '1', seenRev: 0 }])).ok).toBe(true);
  });

  it('refuses a key twice in one batch, a set and a removal of it included', () => {
    refused(withField(['changes'], [{ key: 'a', value: '1', seenRev: 0 }, { key: 'a', value: '2', seenRev: 0 }]));
    refused(withField(['changes'], [{ key: 'a', value: '1', seenRev: 0 }, { key: 'a', seenRev: 0 }]));
  });

  it('refuses a seenRev that is not a non-negative safe integer', () => {
    for (const seenRev of [-1, 0.5, '0', null, undefined, NaN, 2 ** 53]) {
      refused(withField(['changes'], [{ key: 'a', value: '1', seenRev }]));
    }
  });

  it('refuses a value that is not a string of JSON', () => {
    for (const value of ['', '{nope', 'undefined', '1 2', "{'a':1}", '[1,]', 'NaN']) {
      refused(withField(['changes'], [{ key: 'a', value, seenRev: 0 }]));
    }
  });

  it('refuses a value nested past 32 containers (a shape failure of the value rule: the frame\'s helper refuses it before posting)', () => {
    const nested = (n: number): string => '['.repeat(n) + ']'.repeat(n);
    refused(withField(['changes'], [{ key: 'a', value: nested(33), seenRev: 0 }]));
    expect(parseBatch(withField(['changes'], [{ key: 'a', value: nested(32), seenRev: 0 }])).ok).toBe(true);
    refused(withField(['changes'], [{ key: 'a', value: nested(100_000), seenRev: 0 }])); // a parse that overflows is a refusal, not a throw
  });

  it('admits a value over 65 536 bytes: the size is a verdict for that key (step 6), not a refusal of the batch', () => {
    const big = JSON.stringify('x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES));
    const r = parseBatch(withField(['changes'], [{ key: 'a', value: big, seenRev: 0 }, { key: 'b', value: '1', seenRev: 0 }]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      const v = applied(decide(page({ epoch: 0 }), storedOf(), r.batch)); // the valid body's epoch is 0
      expect(resultsOf(v)).toStrictEqual([{ key: 'a', ok: false, why: 'value-too-large' }, { key: 'b', ok: true, rev: 4 }]);
    }
  });

  it('never echoes a key, a value or any body text in its detail', () => {
    const k = 'KEYTEXT-1';
    const v = 'VALTEXT-1';
    const details = [
      refused(withField(['changes'], [{ key: k, value: JSON.stringify(v), seenRev: 0 }, { key: k, value: '1', seenRev: 0 }])), // twice
      refused(withField(['changes'], [{ key: `${k}\n`, value: JSON.stringify(v), seenRev: 0 }])), // grammar
      refused(withField(['changes'], [{ key: k, value: `{${v}`, seenRev: 0 }])), // not JSON
      refused(withField(['changes'], [{ key: k, value: JSON.stringify(v), seenRev: -1 }])),
      refused(withField(['changes'], [{ key: k, value: JSON.stringify(v), seenRev: 0, [v]: 1 }])), // an extra field named by text
      refused(withField(['place'], { kind: 'default', servedRef: v, servedVia: k })),
      refused(withField(['place'], { kind: v })),
      refused(withField([v], 1)),
      refused(withField(['id'], v)),
    ];
    for (const d of details) {
      expect(d).not.toContain('KEYTEXT');
      expect(d).not.toContain('VALTEXT');
    }
    // fixed phrases: two different failing values of the same field give the same detail
    expect(refused(withField(['id'], v))).toBe(refused(withField(['id'], 'ZZZ-another')));
  });

  it('never throws on a body of any shape', () => {
    const cyc: Record<string, unknown> = {};
    cyc.self = cyc;
    for (const body of [cyc, Object.create(null), new Date(), () => 1, Symbol('x'), 1n, new Map()]) {
      expect(() => parseBatch(body)).not.toThrow();
      expect(parseBatch(body).ok).toBe(false);
    }
  });
});

// Review 5086's N7 and N8, the coordinator's rulings: the doors' small decisions are the policy's, each in one place.
describe('the doors\' decisions (review 5086\'s N7 and N8)', () => {
  const ONE = '/fixture/outside/docs-a-one';
  const digestOf = (p: string): string => createHash('sha256').update(p).digest('hex').slice(0, 16);
  const q = { ok: true as const, label: 'docs-a', view: FOLDER_VIEW, section: 'specs', path: 'a.md' };

  it('a project page\'s key is its project as the scope, and a project\'s clear is that scope\'s', () => {
    expect(projectPageKey({ ok: true, project: 'project-a', view: DEFAULT_VIEW, section: 'specs', path: 'a.md' }))
      .toStrictEqual({ scope: 'project-a', view: DEFAULT_VIEW, section: 'specs', path: 'a.md' });
    expect(clearFormOf({ project: 'project-a' })).toStrictEqual({ scope: 'project-a' });
    expect(clearFormOf({ all: true })).toStrictEqual({ all: true });
    expect(clearFormOf({ handles: ['a'.repeat(32)] })).toStrictEqual({ handles: ['a'.repeat(32)] });
  });

  it('a usable folder row is read and has a path; nothing else is', () => {
    expect(usableFolderRow({ label: 'docs-a', path: ONE, state: 'ok' })).toBe(true);
    expect(usableFolderRow({ label: 'docs-a', path: null, state: 'ok' })).toBe(false);
    expect(usableFolderRow({ label: 'docs-a', path: ONE, state: 'unreadable' })).toBe(false);
  });

  it('ruling b in one place: held is the scope of the path\'s digest, not held is no-memory-here, unreadable is folder-unmeasured', () => {
    expect(folderPageKey([{ label: 'docs-a', path: ONE, state: 'ok' }], q))
      .toStrictEqual({ ok: true, key: { scope: `folder:docs-a@${digestOf(ONE)}`, view: FOLDER_VIEW, section: 'specs', path: 'a.md' } });
    expect(folderPageKey([], q)).toStrictEqual({ ok: false, refusal: 'no-memory-here' });
    expect(folderPageKey([{ label: 'docs-b', path: ONE, state: 'ok' }], q)).toStrictEqual({ ok: false, refusal: 'no-memory-here' });
    expect(folderPageKey(null, q)).toStrictEqual({ ok: false, refusal: 'folder-unmeasured' });
    expect(folderPageKey([{ label: 'docs-a', path: null, state: 'unreadable' }], q)).toStrictEqual({ ok: false, refusal: 'folder-unmeasured' });
  });

  it('the folder write: writes at a held label, refuses an unmeasured one, and answers a label not held key by key', () => {
    const b = batchOf([set('a', 1), set(SECRET_KEY, 2)], { place: { kind: 'folder' } });
    expect(folderWriteStep([{ label: 'docs-a', path: ONE, state: 'ok' }], q, b, looksSecret))
      .toStrictEqual({ kind: 'write', key: { scope: `folder:docs-a@${digestOf(ONE)}`, view: FOLDER_VIEW, section: 'specs', path: 'a.md' } });
    expect(folderWriteStep(null, q, b, looksSecret)).toStrictEqual({ kind: 'refuse', refusal: 'folder-unmeasured' });
    expect(folderWriteStep([], q, b, looksSecret)).toStrictEqual({
      kind: 'answer', answer: { ok: true, revision: 0, prev: 0, results: [{ key: 'a', ok: false, why: 'no-memory-here' }, { ok: false, why: 'looks-secret' }] },
    });
  });

  it('the list: an unreadable row for a page\'s label leaves its rows unmarked and says foldersUnchecked; a row for no page\'s label does not', () => {
    const fact = (scope: string, path = 'a.md'): PageListFact => ({ handle: 'a'.repeat(32), scope, view: FOLDER_VIEW, section: 'specs', path, keys: 1, bytes: 2, savedAt: 1 });
    const pages = [fact(`folder:docs-a@${digestOf('/elsewhere')}`), fact(`folder:docs-b@${digestOf(ONE)}`, 'b.md')];
    // docs-a's row is unreadable: its page is unmarked (it would be earlier otherwise) and the list says it could not check.
    const a = listAnswer(pages, false, { kind: 'read', rows: [{ label: 'docs-a', path: null, state: 'unreadable' }, { label: 'docs-b', path: ONE, state: 'ok' }] });
    expect(a.foldersUnchecked).toBe(true);
    expect(a.rows.map((r) => r.earlierFolder ?? false)).toEqual([false, false]);
    // the same, readable and re-registered: marked, and nothing unchecked.
    const b = listAnswer(pages, false, { kind: 'read', rows: [{ label: 'docs-a', path: ONE, state: 'ok' }, { label: 'docs-b', path: ONE, state: 'ok' }] });
    expect('foldersUnchecked' in b).toBe(false);
    expect(b.rows.map((r) => r.earlierFolder ?? false)).toEqual([true, false]);
    // an unreadable row whose label no page carries checks nothing away.
    const c = listAnswer(pages, false, { kind: 'read', rows: [{ label: 'docs-z', path: null, state: 'unreadable' }, { label: 'docs-a', path: ONE, state: 'ok' }] });
    expect('foldersUnchecked' in c).toBe(false);
    // never while dark.
    expect('foldersUnchecked' in listAnswer(pages, true, { kind: 'read', rows: [{ label: 'docs-a', path: null, state: 'unreadable' }] })).toBe(false);
  });
});
