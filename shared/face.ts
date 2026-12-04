// The Overlord's face vocabulary (L0, context K): which characters ship and which moods each can wear. Pure
// vocabulary, imports nothing. The art itself lives in `ui/src/characters/` (generated from the brand brief's SVGs);
// the mood a console chooses lives in `pwa/src/face/`; the character a person chooses is one server row.

/** The characters that ship: the Orb and the Dark Lord. */
export const CHARACTERS = ['orb', 'dark-lord'] as const;
export type Character = typeof CHARACTERS[number];
/** The character of someone who never chose: the Dark Lord since the rebrand to Overlord (design 2026-11-29 §2.3). A
 *  stored choice is never overwritten; the Orb stays a choice. */
export const DEFAULT_CHARACTER: Character = 'dark-lord';

/** The moods that ship, the brief's table order. The one list: a shorter answer to the brief's question 4 trims it here. */
export const MOODS = ['neutral', 'happy', 'laughing', 'sleeping', 'thinking', 'alert', 'suspicious', 'confused',
  'sad', 'crying', 'afraid', 'angry', 'dizzy', 'offline'] as const;
export type Mood = typeof MOODS[number];

/** The only way to narrow an untrusted value (a stored choice, a wire field) to a `Character`: the CONSTANT is
 *  searched, never the input cast (`isSessionRole`'s rule). */
export function isCharacter(v: unknown): v is Character {
  return typeof v === 'string' && (CHARACTERS as readonly string[]).includes(v);
}

/** The only way to narrow an untrusted value to a `Mood` (`isCharacter`'s rule). */
export function isMood(v: unknown): v is Mood {
  return typeof v === 'string' && (MOODS as readonly string[]).includes(v);
}

// ── the character's name (delegated rulings design 2026-12-02 §4.4; plan `2026-12-03-dr-naming.md` Task 1) ──

/** The most code points a name holds, after NFKC and the trim. The longest name the die rolls is 38. */
export const CHARACTER_NAME_MAX = 40;

/** The saved names, one key per named character: a missing key means never named (`GET /api/face`'s `names`). */
export type FaceNames = Partial<Record<Character, string>>;

/** What `parseCharacterName` answers: a name, an empty value that clears the saved one, or a refusal naming its step. */
export type ParsedCharacterName =
  | { readonly kind: 'name'; readonly value: string }
  | { readonly kind: 'clear' }
  | { readonly kind: 'refused'; readonly why: 'not-text' | 'too-long' | 'character' };

/** RIGHT SINGLE QUOTATION MARK, U+2019, which phone keyboards type for an apostrophe: folded to APOSTROPHE, U+0027, so one
 *  apostrophe is stored (the plan's choice C1). */
const TYPOGRAPHIC_APOSTROPHE = String.fromCodePoint(0x2019);
const APOSTROPHE = String.fromCodePoint(0x27);
/** Every code point a name may hold: a letter of any script (`\p{L}`), a combining mark (`\p{M}`, which many scripts need
 *  to write a letter; choice C2), a decimal digit (`\p{Nd}`), and five named code points: SPACE U+0020, APOSTROPHE U+0027,
 *  HYPHEN-MINUS U+002D, COMMA U+002C and FULL STOP U+002E. Nothing else: no quotation mark, backslash, backtick, control or
 *  format character, so a name never needs escaping inside a JSON string. */
const NAME_CODE_POINTS = /^[\p{L}\p{M}\p{Nd} ',.\-]+$/u;
/** Code points that draw nothing, refused even where `NAME_CODE_POINTS` would take them (review 4849 F1, ruled: refuse in the
 *  parser, never escape on the card). `\p{M}` and `\p{L}` hold some: the variation selectors U+FE00..FE0F and
 *  U+E0100..E01EF, the combining grapheme joiner U+034F, the Mongolian free variation selectors U+180B..180D and U+180F (the
 *  vowel separator U+180E between them is a format character, `\p{Cf}`, so `NAME_CODE_POINTS` never takes it), the Khmer
 *  inherent vowels U+17B4 and U+17B5, and the Hangul fillers U+115F, U+1160, U+3164 and U+FFA0. Unicode lists every one as
 *  a default-ignorable code point, so a name could hide text from every label that draws it and still carry it to the card.
 *  Four more draw no glyph in most fonts yet are not default-ignorable (review 4858 R1): KHITAN SMALL SCRIPT FILLER U+16FE4
 *  and DUPLOYAN THICK LETTER SELECTOR U+1BC9D (marks), and EGYPTIAN HIEROGLYPH FULL BLANK U+13441 and HALF BLANK U+13442
 *  (letters). They are named here, one alternative beside the property, so a hidden payload cannot ride them either. */
const INVISIBLE_CODE_POINTS = /\p{Default_Ignorable_Code_Point}|[\u{16FE4}\u{1BC9D}\u{13441}\u{13442}]/u;

/** The parser's first steps, the one owner of its measure: NFKC, then U+2019 folded to U+0027, then trimmed. The name field's
 *  cap measures a draft through it (review 4858 F1), so the field never cuts a draft the parser would keep. */
export function normalizeCharacterName(raw: string): string {
  return raw.normalize('NFKC').replaceAll(TYPOGRAPHIC_APOSTROPHE, APOSTROPHE).trim();
}

/** The one check of a name a person types (§4.4): NFKC, then U+2019 folded to U+0027, then trimmed; empty clears; then at
 *  most `CHARACTER_NAME_MAX` code points of `NAME_CODE_POINTS`, none of them default-ignorable. The face door and the console
 *  both call it, so a name is checked by one rule wherever it is entered. */
export function parseCharacterName(raw: unknown): ParsedCharacterName {
  if (typeof raw !== 'string') return { kind: 'refused', why: 'not-text' };
  const value = normalizeCharacterName(raw);
  if (value === '') return { kind: 'clear' };
  if ([...value].length > CHARACTER_NAME_MAX) return { kind: 'refused', why: 'too-long' };
  if (!NAME_CODE_POINTS.test(value)) return { kind: 'refused', why: 'character' };
  if (INVISIBLE_CODE_POINTS.test(value)) return { kind: 'refused', why: 'character' };
  return { kind: 'name', value };
}
