// The name pool's vocabulary (delegated rulings design 2026-12-02 section 4.2; plan `2026-12-04-dr-name-pool.md` Task 2): the
// narrower shape a written name must hold before it enters the pool, the join, the limit, the word windows the private-name
// check reads, and the duplicate key. Pure: no fixture home. Every code point that is not plain ASCII is written by its number (`cp`).
import { describe, it, expect } from 'vitest';
import { CHARACTERS } from '../../shared/face.js';
import { NAME_LISTS, joinName } from '../../shared/faceNames.js';
import {
  NAME_POOL_ASK_BOUND_MS, NAME_POOL_BATCH, NAME_POOL_FLOOR, NAME_POOL_HOUR_MS, NAME_POOL_THEME, poolNameKey, poolNameWindows,
  poolNameShape,
} from '../../shared/namePool.js';

const cp = (...n: number[]): string => String.fromCodePoint(...n);

describe('the constants (section 4.2, Q2, Q3, Q8)', () => {
  it('a floor of 20, a batch of 10, one batch an hour, an ask that ends after six hours', () => {
    expect(NAME_POOL_FLOOR).toBe(20);
    expect(NAME_POOL_BATCH).toBe(10);
    expect(NAME_POOL_HOUR_MS).toBe(3_600_000);
    expect(NAME_POOL_ASK_BOUND_MS).toBe(6 * 3_600_000);
  });

  it('one theme line per character, plain words', () => {
    for (const c of CHARACTERS) {
      expect(NAME_POOL_THEME[c].length, c).toBeGreaterThan(10);
      expect(NAME_POOL_THEME[c], c).toMatch(/^[\x20-\x7e]+$/);
    }
  });
});

describe('poolNameShape: the parser, then Latin letters, spaces, hyphens and apostrophes only, then the join and the limit', () => {
  it('shapes a name and a title, joined by the join grammar', () => {
    expect(poolNameShape('Skarvex', 'the Unrebased')).toEqual(
      { kind: 'shaped', name: 'Skarvex', title: 'the Unrebased', joined: 'Skarvex the Unrebased' });
    expect(poolNameShape('Gloamrick', 'of the Long Ledger')).toEqual(
      { kind: 'shaped', name: 'Gloamrick', title: 'of the Long Ledger', joined: 'Gloamrick of the Long Ledger' });
    expect(poolNameShape("Zz'Alpha", 'Keeper of the Thrice-Run Tests')).toEqual(
      { kind: 'shaped', name: "Zz'Alpha", title: 'Keeper of the Thrice-Run Tests', joined: "Zz'Alpha, Keeper of the Thrice-Run Tests" });
    expect(poolNameShape('Lumirel', 'who counts the waves').kind).toBe('shaped');
  });

  it('applies the parser first: trimmed, NFKC, the typographic apostrophe folded', () => {
    expect(poolNameShape('  Skarvex ', ' the Unrebased')).toMatchObject({ name: 'Skarvex', joined: 'Skarvex the Unrebased' });
    expect(poolNameShape(`Zz${cp(0x2019)}Alpha`, 'the Calm')).toMatchObject({ name: "Zz'Alpha" });
    const fullWidth = cp(0xff33, 0xff4b, 0xff41, 0xff52);
    expect(poolNameShape(fullWidth, 'the Calm')).toMatchObject({ name: 'Skar' });
  });

  it('drops a lookalike letter of another script as latin (CYRILLIC SMALL LETTER A for "a")', () => {
    expect(poolNameShape(`Sk${cp(0x430)}rvex`, 'the Unrebased')).toEqual({ kind: 'dropped', why: 'latin' });
    expect(poolNameShape('Skarvex', `the Unr${cp(0x435)}based`)).toEqual({ kind: 'dropped', why: 'latin' });
    expect(poolNameShape(`Na${cp(0x303)}ndu`, 'the Calm'), 'a combining mark, composed by NFKC to a non-ASCII letter')
      .toEqual({ kind: 'dropped', why: 'latin' });
  });

  it('drops a digit, a full stop and a comma inside a part', () => {
    expect(poolNameShape('Unit 7', 'the Calm')).toEqual({ kind: 'dropped', why: 'latin' });
    expect(poolNameShape('Skarvex Jr.', 'the Calm')).toEqual({ kind: 'dropped', why: 'latin' });
    expect(poolNameShape('Skarvex, Lord', 'the Calm')).toEqual({ kind: 'dropped', why: 'latin' });
    expect(poolNameShape('Skarvex', 'the Calm, Again')).toEqual({ kind: 'dropped', why: 'latin' });
  });

  it('drops what the parser refuses, and an empty part, as shape', () => {
    expect(poolNameShape('Skar<vex>', 'the Calm')).toEqual({ kind: 'dropped', why: 'shape' });
    expect(poolNameShape('', 'the Calm')).toEqual({ kind: 'dropped', why: 'shape' });
    expect(poolNameShape('Skarvex', '   ')).toEqual({ kind: 'dropped', why: 'shape' });
    expect(poolNameShape(7, 'the Calm')).toEqual({ kind: 'dropped', why: 'shape' });
    expect(poolNameShape('Skarvex', undefined)).toEqual({ kind: 'dropped', why: 'shape' });
    expect(poolNameShape(`Orb${cp(0x16fe4)}`, 'the Calm')).toEqual({ kind: 'dropped', why: 'shape' });
  });

  it('the joined name holds at most 40 code points: 40 shapes, 41 is dropped as length', () => {
    const name = 'A'.repeat(20);
    expect(poolNameShape(name, `the ${'b'.repeat(15)}`)).toMatchObject({ kind: 'shaped' }); // 20 + 1 + 4 + 15 = 40
    expect(poolNameShape(name, `the ${'b'.repeat(16)}`)).toEqual({ kind: 'dropped', why: 'length' }); // 41
    expect(poolNameShape('A'.repeat(41), 'the Calm')).toEqual({ kind: 'dropped', why: 'length' });
  });

  it('every list name shapes unchanged: the lists are Latin', () => {
    for (const c of CHARACTERS) {
      for (const n of NAME_LISTS[c].names) {
        for (const t of NAME_LISTS[c].titles) {
          expect(poolNameShape(n, t), `${n} / ${t}`).toEqual({ kind: 'shaped', name: n, title: t, joined: joinName(n, t) });
        }
      }
    }
  });
});

describe('poolNameWindows: each window of the name\'s words, on its own, joined by a hyphen, a space and nothing', () => {
  const TWO = ['Zz', 'Zz-Alpha', 'Zz Alpha', 'ZzAlpha', 'Alpha'];
  it('reads "Zz Alpha", "Zz\'Alpha" and "Zz, Alpha" alike: each word alone, and the two joined three ways', () => {
    for (const joined of ['Zz Alpha', "Zz'Alpha", 'Zz, Alpha', 'Zz-Alpha']) expect(poolNameWindows(joined), joined).toEqual(TWO);
  });

  it('splits on any run of separators, hyphens included, so a doubled one reads as a single one (review 4890 F1)', () => {
    for (const joined of ['Zz--Alpha', 'Zz  Alpha', "Zz, - 'Alpha"]) expect(poolNameWindows(joined), joined).toEqual(TWO);
  });

  it('reads every contiguous window, so a row beside a title on either side is read alone (review 4898 F1)', () => {
    expect(poolNameWindows('Kel, Zz Alpha')).toEqual([
      'Kel', 'Kel-Zz', 'Kel Zz', 'KelZz', 'Kel-Zz-Alpha', 'Kel Zz Alpha', 'KelZzAlpha',
      'Zz', 'Zz-Alpha', 'Zz Alpha', 'ZzAlpha', 'Alpha',
    ]);
    // Four words: four windows of one word, read once, and six of two or more, read three ways.
    const four = poolNameWindows('Zz Alpha the Great');
    expect(four).toHaveLength(4 + 6 * 3);
    expect(four).toEqual(expect.arrayContaining(['Zz-Alpha', 'Zz Alpha', 'ZzAlpha', 'Alpha the Great', 'Great']));
  });
});

describe('poolNameKey: the duplicate key (Q5)', () => {
  it('is the joined name after NFKC, in lower case', () => {
    expect(poolNameKey('Skarvex the Unrebased')).toBe('skarvex the unrebased');
    expect(poolNameKey(cp(0xff33) + 'karvex')).toBe('skarvex');
  });

  it('collapses each inner run of whitespace to one space, so a doubled space is the same name (review 4890 F3)', () => {
    expect(poolNameKey('Skarvex the  Unrebased')).toBe('skarvex the unrebased');
    expect(poolNameKey('Skarvex   the Unrebased')).toBe(poolNameKey('Skarvex the Unrebased'));
  });
});
