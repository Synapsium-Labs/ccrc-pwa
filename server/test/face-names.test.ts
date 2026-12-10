// The character's name, its L0 half (delegated rulings design 2026-12-02 sections 4.2 to 4.4; plan `2026-12-03-dr-naming.md`
// Task 1): the parser's edges, the lists, the join and the roll. Pure: no fixture home. Every code point that is not plain
// ASCII is written by its number (`cp`), so no invisible character sits in this file.
import { describe, it, expect } from 'vitest';
import { CHARACTERS, CHARACTER_NAME_MAX, parseCharacterName } from '../../shared/face.js';
import { NAME_LISTS, joinName, listNames, rollName } from '../../shared/faceNames.js';

const cp = (...n: number[]): string => String.fromCodePoint(...n);
const name = (value: string) => ({ kind: 'name', value });
const refused = (why: string) => ({ kind: 'refused', why });

/** A seeded generator (mulberry32), so a roll test is the same on every run. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('parseCharacterName: NFKC, then letters of any script, digits and five named code points', () => {
  it('accepts a plain name, trimmed', () => {
    expect(parseCharacterName('  Skarvex the Unrebased  ')).toEqual(name('Skarvex the Unrebased'));
  });

  it('accepts each of the five named code points: space, apostrophe, hyphen-minus, comma, full stop', () => {
    expect(parseCharacterName("Zz'Alpha, the Thrice-Reviewed Jr.")).toEqual(name("Zz'Alpha, the Thrice-Reviewed Jr."));
  });

  it('folds the typographic apostrophe U+2019 to U+0027 (choice C1)', () => {
    expect(parseCharacterName(`Zz${cp(0x2019)}Alpha`)).toEqual(name("Zz'Alpha"));
  });

  it('accepts digits and letters of any script, with their combining marks (choice C2)', () => {
    const cyrillic = cp(0x421, 0x43a, 0x430, 0x440, 0x432, 0x435, 0x43a, 0x441);
    const greek = cp(0x3a3, 0x3ba, 0x3ac, 0x3c1, 0x3b2, 0x3b5, 0x3be);
    const arabic = cp(0x633, 0x643, 0x627, 0x631);
    const devanagari = cp(0x938, 0x94d, 0x915, 0x93e, 0x930); // with a virama and a vowel sign, both marks
    const cjk = cp(0x6697, 0x9ed2);
    const combining = `N${cp(0x303)}andu${cp(0x301)}`; // a letter and a combining tilde, which NFKC composes
    for (const v of ['Unit 7', cyrillic, greek, arabic, devanagari, cjk, combining]) {
      expect(parseCharacterName(v), v).toEqual(name(v.normalize('NFKC')));
    }
  });

  it('applies NFKC first: full-width letters and a no-break space become plain ones', () => {
    const fullWidth = cp(0xff33, 0xff4b, 0xff41, 0xff52, 0xff56, 0xff45, 0xff58);
    expect(parseCharacterName(`${fullWidth}${cp(0xa0)}${cp(0xff29)}`)).toEqual(name('Skarvex I'));
  });

  it('refuses every other code point: quotes, backslash, backtick, angle brackets, controls, emoji, format characters', () => {
    const others = ['"', '\\', '`', '<', '>', '\t', '\n', '!', '_', '/', ':', ';', '(', '+', '*',
      cp(0x1f608), // an emoji
      cp(0x200d), // ZERO WIDTH JOINER
      cp(0x200b), // ZERO WIDTH SPACE
      cp(0x2028), // LINE SEPARATOR
      cp(0x202e), // RIGHT-TO-LEFT OVERRIDE
      cp(0x201c), // LEFT DOUBLE QUOTATION MARK
      cp(0x2010), // HYPHEN, not HYPHEN-MINUS
    ];
    for (const o of others) {
      const v = `Skar${o}vex`;
      expect(parseCharacterName(v), JSON.stringify(v)).toEqual(refused('character'));
    }
  });

  // Review 4849 F1, ruled: a code point that draws nothing is refused in the parser, so no label shows a name the card
  // reads differently. Each class the review's probes named, inside a name and on its own.
  const INVISIBLE: ReadonlyArray<readonly [string, readonly number[]]> = [
    ['variation selectors', [0xfe00, 0xfe0f]],
    ['supplementary variation selectors', [0xe0100, 0xe01ef]],
    ['the combining grapheme joiner', [0x34f]],
    ['the Mongolian free variation selectors', [0x180b, 0x180c, 0x180d, 0x180f]],
    ['the Khmer inherent vowels', [0x17b4, 0x17b5]],
    ['the Hangul fillers', [0x115f, 0x1160, 0x3164, 0xffa0]],
  ];
  it.each(INVISIBLE)('refuses %s, inside a name and alone, with the character word', (_, points) => {
    for (const p of points) {
      expect(parseCharacterName(`Orb${cp(p)}`), p.toString(16)).toEqual(refused('character'));
      expect(parseCharacterName(`O${cp(p)}rb`), p.toString(16)).toEqual(refused('character'));
      expect(parseCharacterName(cp(p, p, p)), p.toString(16)).toEqual(refused('character'));
    }
  });

  // Review 4858 R1: four code points that draw no glyph in most fonts and are NOT default-ignorable, so the line above
  // missed them: KHITAN SMALL SCRIPT FILLER U+16FE4 and DUPLOYAN THICK LETTER SELECTOR U+1BC9D (marks), and EGYPTIAN
  // HIEROGLYPH FULL BLANK U+13441 and HALF BLANK U+13442 (letters). Refused by name, inside a name and alone.
  it('refuses the four blank-drawing code points that are not default-ignorable (review 4858 R1)', () => {
    for (const p of [0x16fe4, 0x1bc9d, 0x13441, 0x13442]) {
      expect(parseCharacterName(`Orb${cp(p)}`), p.toString(16)).toEqual(refused('character'));
      expect(parseCharacterName(`O${cp(p)}rb`), p.toString(16)).toEqual(refused('character'));
      expect(parseCharacterName(cp(p, p, p)), p.toString(16)).toEqual(refused('character'));
    }
    expect(parseCharacterName(`Orb${cp(0x16fe4).repeat(37)}`)).toEqual(refused('character'));
  });

  // Review 4858 F4: MONGOLIAN VOWEL SEPARATOR U+180E is a format character (Cf), which the character pattern refuses
  // before the default-ignorable line is read. This case pins the outcome, not that line: it stays green without it.
  it('refuses the Mongolian vowel separator U+180E, a format character the character pattern already refuses', () => {
    expect(parseCharacterName(`Orb${cp(0x180e)}`)).toEqual(refused('character'));
    expect(parseCharacterName(cp(0x180e, 0x180e))).toEqual(refused('character'));
  });

  it('refuses a short name carrying a long hidden payload of variation selectors', () => {
    expect(parseCharacterName(`Orb${cp(0xfe01).repeat(29)}`)).toEqual(refused('character'));
  });

  it('still accepts the visible letters of the scripts those fillers belong to', () => {
    for (const v of [cp(0xd55c, 0xae00), cp(0x1100, 0x1161), cp(0x1781, 0x17d2, 0x1798, 0x17c2, 0x179a), cp(0x182e, 0x1823, 0x1829, 0x182d, 0x1823)]) {
      expect(parseCharacterName(v).kind, JSON.stringify(v)).toBe('name');
    }
  });

  it('counts code points after NFKC: 40 is a name, 41 is too long', () => {
    expect(CHARACTER_NAME_MAX).toBe(40);
    expect(parseCharacterName('a'.repeat(39))).toEqual(name('a'.repeat(39)));
    expect(parseCharacterName('a'.repeat(40))).toEqual(name('a'.repeat(40)));
    expect(parseCharacterName('a'.repeat(41))).toEqual(refused('too-long'));
    // An astral letter (DESERET CAPITAL LETTER LONG I) is one code point, two UTF-16 units.
    expect(parseCharacterName(cp(0x10400).repeat(40))).toEqual(name(cp(0x10400).repeat(40)));
    // NFKC can widen a value past the limit: 20 ligatures U+FB03 are 60 letters once normalised.
    expect(parseCharacterName(cp(0xfb03).repeat(20))).toEqual(refused('too-long'));
  });

  it('an empty value, or spaces only, clears the name', () => {
    expect(parseCharacterName('')).toEqual({ kind: 'clear' });
    expect(parseCharacterName(`   ${cp(0xa0)} `)).toEqual({ kind: 'clear' });
  });

  it('refuses anything that is not text', () => {
    for (const v of [undefined, null, 7, {}, ['Skarvex']]) expect(parseCharacterName(v)).toEqual(refused('not-text'));
  });
});

describe('the lists and the join (section 4.3, Tables 4b to 4e)', () => {
  it('the lists hold the approved sizes: 100 names for the Dark Lord and 70 for the Orb', () => {
    expect(NAME_LISTS['dark-lord'].names).toHaveLength(10);
    expect(NAME_LISTS['dark-lord'].titles).toHaveLength(10);
    expect(NAME_LISTS.orb.names).toHaveLength(7);
    expect(NAME_LISTS.orb.titles).toHaveLength(10);
    expect(listNames('dark-lord')).toHaveLength(100);
    expect(listNames('orb')).toHaveLength(70);
    expect(new Set(listNames('dark-lord')).size).toBe(100);
    expect(new Set(listNames('orb')).size).toBe(70);
  });

  it('every name the die can roll passes the parser unchanged, and the longest is 38 code points', () => {
    const all = CHARACTERS.flatMap((c) => listNames(c));
    for (const n of all) expect(parseCharacterName(n), n).toEqual(name(n));
    expect(Math.max(...all.map((n) => [...n].length))).toBe(38);
    expect(all).toContain('Morgrevane, Keeper of the Landing Line');
  });

  it('a title starting "the" or "of" follows a space; any other, "who" included, follows a comma', () => {
    expect(joinName('Skarvex', 'the Unrebased')).toBe('Skarvex the Unrebased');
    expect(joinName('Gloamrick', 'of the Long Ledger')).toBe('Gloamrick of the Long Ledger');
    expect(joinName('Lumirel', 'who counts the waves')).toBe('Lumirel, who counts the waves');
    expect(joinName('Obsidrel', 'Keeper of the Landing Line')).toBe('Obsidrel, Keeper of the Landing Line');
    expect(joinName('Iolenne', 'the Even-Tempered')).toBe('Iolenne the Even-Tempered');
    expect(joinName('Ondrix', 'theory')).toBe('Ondrix, theory');
  });
});

describe('rollName: pool first, the list otherwise, never the name already in the field', () => {
  it('with an empty pool, rolls from the character list and says so', () => {
    for (const c of CHARACTERS) {
      const r = rollName(c, [], '', seeded(1));
      expect(r.from).toBe('list');
      expect(listNames(c)).toContain(r.name);
    }
  });

  it('never repeats the current name, over 10 000 seeded rolls a character', () => {
    for (const c of CHARACTERS) {
      const rand = seeded(42);
      let current = '';
      const seen = new Set<string>();
      for (let i = 0; i < 10_000; i++) {
        const r = rollName(c, [], current, rand);
        expect(r.name).not.toBe(current);
        seen.add(r.name);
        current = r.name;
      }
      expect(seen.size).toBe(listNames(c).length);
    }
  });

  it('a random answer at the top of its range still lands on a name', () => {
    expect(listNames('orb')).toContain(rollName('orb', [], '', () => 0.9999999999).name);
  });

  it('takes a pool name while the pool holds one other than the current name, and the list otherwise', () => {
    expect(rollName('orb', ['Aelvorn'], '', seeded(3))).toEqual({ name: 'Aelvorn', from: 'pool' });
    const r = rollName('orb', ['Aelvorn'], 'Aelvorn', seeded(3));
    expect(r.from).toBe('list');
    expect(r.name).not.toBe('Aelvorn');
  });
});
