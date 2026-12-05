// Page memory's vocabulary and every limit, once (design 2026-12-04-docs-interactive-pages-design.md §4.2, §5.1, §6.2;
// plan M1.1). `shared/pageMemory.ts` is L0: the frame's helper, the port worker, the console and the server all read its
// one definition of a key, a value and each bound. Pure: no I/O beyond reading the file's own import block.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PAGE_MEMORY_MAX_KEY_CODE_POINTS, PAGE_MEMORY_MAX_DEPTH, PAGE_MEMORY_MAX_VALUE_BYTES, PAGE_MEMORY_ENVELOPE_UNITS,
  PAGE_MEMORY_MAX_MESSAGE_UNITS, PAGE_MEMORY_MAX_KEYS, PAGE_MEMORY_RATE_MAX, PAGE_MEMORY_WHY, DEFAULT_VIEW, FOLDER_VIEW,
  branchView, folderScope, isPageMemoryWord, admitPageMemoryKey, admitPageMemoryValue, pageMemoryUtf8Bytes,
} from '../../shared/pageMemory.js';
import { PAGE_MEMORY_NOT_HELD, PAGE_MEMORY_REFUSALS } from '../../shared/refusal.js';

/** A value nested `n` containers deep: `[[...[]...]]` with `n` arrays. */
function nestedArrays(n: number): unknown {
  let v: unknown = [];
  for (let i = 1; i < n; i += 1) v = [v];
  return v;
}

describe('page memory vocabulary: limits at, below and above each bound', () => {
  it('admits a key of 200 code points and refuses 201', () => {
    expect(admitPageMemoryKey('a'.repeat(200))).toBe(true);
    expect(admitPageMemoryKey('a'.repeat(199))).toBe(true);
    expect(admitPageMemoryKey('a'.repeat(201))).toBe(false);
  });

  it('counts code points, not UTF-16 units: 200 astral code points are 400 units and 800 bytes, and admitted', () => {
    const key = '\u{1F600}'.repeat(200);
    expect(key.length).toBe(400);
    expect(pageMemoryUtf8Bytes(key)).toBe(800);
    expect(admitPageMemoryKey(key)).toBe(true);
    expect(admitPageMemoryKey('\u{1F600}'.repeat(201))).toBe(false);
  });

  it('refuses a lone surrogate, in a longer key and alone', () => {
    expect(admitPageMemoryKey('a\uD800b')).toBe(false);
    expect(admitPageMemoryKey('a\uDC00b')).toBe(false);
    expect(admitPageMemoryKey('\uD800')).toBe(false);
    expect(admitPageMemoryKey('\uDC00\uD800')).toBe(false);
    expect(admitPageMemoryKey('\uD800\uD800')).toBe(false);
    // A well-formed pair is not lone.
    expect(admitPageMemoryKey('😀')).toBe(true);
  });

  it('refuses a control character: C0, DEL and C1', () => {
    for (const c of ['\u0000', '\u001f', '\u007f', '\u0085', '\u0080', '\u009f']) {
      expect(admitPageMemoryKey(`a${c}b`)).toBe(false);
      expect(admitPageMemoryKey(c)).toBe(false);
    }
    // The characters beside the ranges are not control characters.
    expect(admitPageMemoryKey(' ')).toBe(true);
    expect(admitPageMemoryKey(' ')).toBe(true);
    expect(admitPageMemoryKey('~')).toBe(true);
  });

  it('refuses an empty key and a key that is not a string', () => {
    expect(admitPageMemoryKey('')).toBe(false);
    for (const k of [undefined, null, 1, true, {}, [], ['a'], Symbol('k')]) expect(admitPageMemoryKey(k)).toBe(false);
  });

  it('admits a value of exactly 65 536 bytes of JSON and refuses 65 537', () => {
    // JSON text of a string value: the two quotes plus the content.
    const exact = 'x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES - 2);
    const at = admitPageMemoryValue(exact);
    expect(at).toEqual({ ok: true, json: JSON.stringify(exact), bytes: 65_536 });
    expect(admitPageMemoryValue('x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES - 3))).toMatchObject({ ok: true, bytes: 65_535 });
    expect(admitPageMemoryValue('x'.repeat(PAGE_MEMORY_MAX_VALUE_BYTES - 1))).toEqual({ ok: false, why: 'value-too-large' });
    // Bytes, not units: 3-byte characters fill the bound by their UTF-8 size.
    const wide = '€'.repeat(21_844); // 65 532 bytes + 2 quotes = 65 534
    expect(admitPageMemoryValue(wide)).toMatchObject({ ok: true, bytes: 65_534 });
    expect(admitPageMemoryValue(wide + 'ab')).toMatchObject({ ok: true, bytes: 65_536 });
    expect(admitPageMemoryValue(wide + 'abc')).toEqual({ ok: false, why: 'value-too-large' });
  });

  it('admits depth 32 and refuses 33 (the nesting depth of containers)', () => {
    expect(PAGE_MEMORY_MAX_DEPTH).toBe(32);
    expect(admitPageMemoryValue(nestedArrays(32)).ok).toBe(true);
    expect(admitPageMemoryValue(nestedArrays(33))).toEqual({ ok: false, why: 'not-json' });
    // Objects count the same as arrays, and a scalar is depth 0.
    let o: unknown = { a: 1 };
    for (let i = 1; i < 32; i += 1) o = { a: o };
    expect(admitPageMemoryValue(o).ok).toBe(true);
    expect(admitPageMemoryValue({ a: o })).toEqual({ ok: false, why: 'not-json' });
    expect(admitPageMemoryValue(7).ok).toBe(true);
    // A very deep value is refused, never a stack overflow.
    expect(admitPageMemoryValue(nestedArrays(50_000))).toEqual({ ok: false, why: 'not-json' });
  });

  it('admits strings, finite numbers, booleans, null, arrays and plain objects, as their JSON text', () => {
    expect(admitPageMemoryValue('hi')).toEqual({ ok: true, json: '"hi"', bytes: 4 });
    expect(admitPageMemoryValue(0)).toEqual({ ok: true, json: '0', bytes: 1 });
    expect(admitPageMemoryValue(-1.5)).toEqual({ ok: true, json: '-1.5', bytes: 4 });
    expect(admitPageMemoryValue(true)).toEqual({ ok: true, json: 'true', bytes: 4 });
    expect(admitPageMemoryValue(false)).toEqual({ ok: true, json: 'false', bytes: 5 });
    expect(admitPageMemoryValue(null)).toEqual({ ok: true, json: 'null', bytes: 4 });
    expect(admitPageMemoryValue([1, 'a', null, [true]])).toEqual({ ok: true, json: '[1,"a",null,[true]]', bytes: 19 });
    expect(admitPageMemoryValue({ a: 1, b: [2] })).toEqual({ ok: true, json: '{"a":1,"b":[2]}', bytes: 15 });
    expect(admitPageMemoryValue({}).ok).toBe(true);
    expect(admitPageMemoryValue([]).ok).toBe(true);
  });

  it('refuses NaN, Infinity, -Infinity, a Date, a class instance, undefined, a function, a symbol and a bigint', () => {
    class Point { x = 1; }
    const refused: unknown[] = [
      NaN, Infinity, -Infinity, new Date(0), new Point(), undefined, () => 1, function f() { return 1; }, Symbol('s'), 10n,
      new Map(), new Set(), /re/, new Uint8Array(2),
    ];
    for (const v of refused) expect(admitPageMemoryValue(v)).toEqual({ ok: false, why: 'not-json' });
    // Anywhere inside a container too.
    expect(admitPageMemoryValue([1, NaN])).toEqual({ ok: false, why: 'not-json' });
    expect(admitPageMemoryValue({ a: { b: undefined } })).toEqual({ ok: false, why: 'not-json' });
    expect(admitPageMemoryValue({ a: [new Date(0)] })).toEqual({ ok: false, why: 'not-json' });
    expect(admitPageMemoryValue([new Point()])).toEqual({ ok: false, why: 'not-json' });
  });

  it('refuses a cyclic value, never a stack overflow', () => {
    const a: { self?: unknown } = {};
    a.self = a;
    expect(admitPageMemoryValue(a)).toEqual({ ok: false, why: 'not-json' });
    const arr: unknown[] = [];
    arr.push(arr);
    expect(admitPageMemoryValue(arr)).toEqual({ ok: false, why: 'not-json' });
    // A shared reference that is not a cycle is fine.
    const shared = [1];
    expect(admitPageMemoryValue([shared, shared]).ok).toBe(true);
  });

  it('admits a plain object with a null prototype', () => {
    const o = Object.create(null) as Record<string, unknown>;
    o.k = 1;
    expect(admitPageMemoryValue(o)).toEqual({ ok: true, json: '{"k":1}', bytes: 7 });
  });

  it('keeps a lone surrogate in a string VALUE as its JSON escape, so the stored text is well formed UTF-8', () => {
    // Unlike a key, a value is stored as JSON text, and JSON.stringify writes a lone surrogate as a six-character escape.
    expect(admitPageMemoryValue('a\uD800b')).toEqual({ ok: true, json: '"a\\ud800b"', bytes: 10 });
    expect(admitPageMemoryValue('😀')).toMatchObject({ ok: true, bytes: 6 });
  });

  it('derives the message units and the rate from the other constants: 66 448 and 4 000', () => {
    expect(PAGE_MEMORY_MAX_MESSAGE_UNITS).toBe(66_448);
    expect(PAGE_MEMORY_MAX_MESSAGE_UNITS)
      .toBe(PAGE_MEMORY_MAX_VALUE_BYTES + 2 * PAGE_MEMORY_MAX_KEY_CODE_POINTS + PAGE_MEMORY_ENVELOPE_UNITS);
    expect(PAGE_MEMORY_RATE_MAX).toBe(4_000);
    expect(PAGE_MEMORY_RATE_MAX).toBe(2 * (2 * PAGE_MEMORY_MAX_KEYS));
  });

  it('counts UTF-8 bytes of a string', () => {
    expect(pageMemoryUtf8Bytes('')).toBe(0);
    expect(pageMemoryUtf8Bytes('abc')).toBe(3);
    expect(pageMemoryUtf8Bytes('é')).toBe(2);
    expect(pageMemoryUtf8Bytes('€')).toBe(3);
    expect(pageMemoryUtf8Bytes('\u{1F600}')).toBe(4);
  });
});

describe('page memory vocabulary: the page key and the words', () => {
  it('spells a branch view and a folder scope', () => {
    expect(branchView('main')).toBe('refs/heads/main');
    expect(branchView('feature/x')).toBe('refs/heads/feature/x');
    expect(branchView('default')).toBe('refs/heads/default');
    expect(folderScope('notes', '0123456789abcdef')).toBe('folder:notes@0123456789abcdef');
    expect(FOLDER_VIEW).toBe('-');
  });

  it('never lets a branch spell the default view', () => {
    expect(DEFAULT_VIEW).toBe(':default');
    for (const b of ['main', 'default', ':default', '', 'refs/heads/main']) expect(branchView(b)).not.toBe(DEFAULT_VIEW);
  });

  it('knows its own words: a why, a refusal, and not another', () => {
    expect(isPageMemoryWord('page-full')).toBe(true);
    for (const w of PAGE_MEMORY_WHY) expect(isPageMemoryWord(w)).toBe(true);
    for (const w of Object.keys(PAGE_MEMORY_REFUSALS)) expect(isPageMemoryWord(w)).toBe(true);
    expect(isPageMemoryWord('bad-batch')).toBe(true);
    expect(isPageMemoryWord('folder-unmeasured')).toBe(true);
    expect(isPageMemoryWord('not-a-word')).toBe(false);
    expect(isPageMemoryWord('')).toBe(false);
    expect(isPageMemoryWord('toString')).toBe(false);
  });

  it('declares its three refusals with their statuses', () => {
    expect(PAGE_MEMORY_REFUSALS).toEqual({ 'bad-batch': 400, 'folder-unmeasured': 503, 'no-memory-here': 409 });
  });

  it('writes the word a door and a key share once: the per-key list takes it from the refusal list (ruling a)', () => {
    expect(PAGE_MEMORY_NOT_HELD).toBe('no-memory-here');
    expect(PAGE_MEMORY_WHY).toContain(PAGE_MEMORY_NOT_HELD);
    expect(Object.keys(PAGE_MEMORY_REFUSALS)).toContain(PAGE_MEMORY_NOT_HELD);
    const count = (rel: string): number =>
      (readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8').match(/'no-memory-here'/g) ?? []).length;
    expect(count('../../shared/refusal.ts') + count('../../shared/pageMemory.ts'), 'the word is spelled twice in shared').toBe(1);
  });
});

describe('page memory vocabulary: the ring', () => {
  it('imports only shared/refusal.ts and shared/utf8.ts', () => {
    const src = readFileSync(fileURLToPath(new URL('../../shared/pageMemory.ts', import.meta.url)), 'utf8');
    const specifiers = [...src.matchAll(/^\s*(?:import|export)\b[^;'"]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    const bare = [...src.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    const dynamic = [...src.matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
    expect([...specifiers, ...bare, ...dynamic]).toEqual(['./refusal.js', './utf8.js']);
    expect(src).not.toMatch(/node:/);
  });
});
