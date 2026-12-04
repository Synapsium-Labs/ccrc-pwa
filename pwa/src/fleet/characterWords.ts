// The characters' display copy (the Overlord face plan, Task 7; L1: words only). The Settings cards and the Switch
// character command both read `CHARACTER_CHOICES`, so a name is written once. The character's NAME (delegated rulings PR 1)
// is read through `speakerName` only, so every place the character speaks names it the same way.
import {
  CHARACTER_NAME_MAX, CHARACTERS, normalizeCharacterName, parseCharacterName, type Character, type FaceNames,
} from '../../../shared/face';

export const CHARACTER_LABEL: Record<Character, string> = { orb: 'The Orb', 'dark-lord': 'The Dark Lord' };

/** The choices, in the vocabulary's order. */
export const CHARACTER_CHOICES: readonly { id: Character; label: string }[] =
  CHARACTERS.map((id) => ({ id, label: CHARACTER_LABEL[id] }));

/** The name the character speaks under (design 2026-12-02 Table 4f): the name the operator saved for it, or, when none is
 *  saved, the place's own word as it reads today (`unnamed`, usually "The Overlord"), so nothing changes for someone who never
 *  names it (departure `unnamed-keeps-todays-words`). Controls, warnings, refusals, docs and ids never read it. */
export function speakerName(character: Character, names: FaceNames, unnamed: string): string {
  return names[character] ?? unnamed;
}

/** FIRST STRONG ISOLATE U+2068 and POP DIRECTIONAL ISOLATE U+2069 (review 4849 F9): a saved name inside a sentence a string
 *  carries (an accessible name, a placeholder, the `ready` sentence) is isolated, so a right-to-left name ending in a full stop
 *  draws its stop on its own side. A heading isolates with `<bdi>` instead. */
const FIRST_STRONG_ISOLATE = String.fromCodePoint(0x2068);
const POP_DIRECTIONAL_ISOLATE = String.fromCodePoint(0x2069);
export function isolatedName(name: string): string {
  return `${FIRST_STRONG_ISOLATE}${name}${POP_DIRECTIONAL_ISOLATE}`;
}

/** The name a Start saves (choice C6; review 4849 F2 and K1): only once Start answered `done`, only on a server that keeps
 *  names, and only a draft the parser takes as a name. A draft it refuses never holds Start: Start starts and saves no name,
 *  and an empty draft saves none, so the one-time card stays to ask again (Table 4a's two enders). */
export function startNameToSave(outcome: 'done' | 'step-up' | 'refused', supported: boolean, draft: string): string | null {
  if (outcome !== 'done' || !supported) return null;
  const parsed = parseCharacterName(draft);
  return parsed.kind === 'name' ? parsed.value : null;
}

/** How many code points the parser counts in a draft: its own measure, after NFKC and the trim (review 4858 F1). */
const nameMeasure = (raw: string): number => [...normalizeCharacterName(raw)].length;

/** The most code points of raw text the cap reads: four times the parser's limit (review 4890 F8). A draft the parser keeps
 *  is within it (a leading or trailing space, a decomposed letter, Hangul jamo at three to a syllable), and it bounds the walk
 *  below, so a pasted run of whitespace neither makes the cut quadratic nor passes through whole. */
const NAME_INPUT_RAW_MAX = 4 * CHARACTER_NAME_MAX;

/** The longest grapheme-whole prefix of `raw` holding at most `NAME_INPUT_RAW_MAX` code points: one pass, stopped at the bound. */
function boundRaw(raw: string): string {
  if (raw.length <= NAME_INPUT_RAW_MAX) return raw;
  let kept = '';
  let count = 0;
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(raw)) {
    const n = [...segment].length;
    if (count + n > NAME_INPUT_RAW_MAX) break;
    kept += segment;
    count += n;
  }
  return kept;
}

/** The name field's text, capped at the parser's limit by the parser's own measure (K1; review 4858 F1), so a leading space
 *  or a decomposed letter never cuts a draft the parser would keep. The raw text is first bounded (`boundRaw`). Past the
 *  limit, it is cut at a grapheme boundary to the longest prefix the parser measures at most `CHARACTER_NAME_MAX`, so a
 *  letter never loses its mark. The measure of a prefix only grows as whole graphemes are added, so the walk stops at the
 *  first one past the limit. */
export function capNameInput(raw: string): string {
  const bounded = boundRaw(raw);
  if (nameMeasure(bounded) <= CHARACTER_NAME_MAX) return bounded;
  let kept = '';
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(bounded)) {
    if (nameMeasure(kept + segment) > CHARACTER_NAME_MAX) break;
    kept += segment;
  }
  return kept;
}

/** What the die excludes (review 4849 F3): the name the draft parses to, so a draft with a trailing space or an NFKC
 *  variant of a listed name is never rolled again; the raw draft when it does not parse as a name. */
export function dieCurrent(draft: string): string {
  const parsed = parseCharacterName(draft);
  return parsed.kind === 'name' ? parsed.value : draft;
}

/** The character's label in running text: "the Dark Lord", "the Orb". */
const inRunningText = (character: Character): string => CHARACTER_LABEL[character].replace(/^The /, 'the ');

/** The name field's words (design section 4.2), the pool's two sentences included (delegated rulings PR 13). */
export const NAME_FIELD_WORDS = {
  label: 'Name your Overlord',
  die: 'Roll a name',
  typeOrRoll: 'Type a name, or roll one',
  /** After a roll from the character's own list. */
  rolledFrom: (character: Character): string => `Rolled from ${inRunningText(character)}'s list`,
  /** Beside it while the character's pool is empty: the die rolls from the list only then. */
  poolEmpty: 'Names come from the list until the Overlord writes more',
  /** After a roll from the character's pool. */
  writtenFor: (character: Character): string => `Written for ${inRunningText(character)} by the Overlord, not checked against the web`,
  save: 'Save',
  saving: 'Saving',
  saved: 'Saved',
  refused: 'That name was not saved: use letters, digits, spaces, apostrophes, hyphens, commas and full stops, up to 40.',
  failed: 'The name could not be saved. Try again.',
  /** The Start form's line before "Change character": the link stays inside a sentence (WCAG 2.5.8's exemption). */
  changeLead: 'The name goes with the face beside it.',
  changeCharacter: 'Change character',
} as const;

/** The sentence under the field after a roll (section 4.2): a pool name was written by the Overlord; a list name comes from
 *  the list only while the pool is empty (the die takes a pool name whenever it holds one), so it says both. */
export function rolledNote(character: Character, from: 'pool' | 'list'): string {
  return from === 'pool'
    ? NAME_FIELD_WORDS.writtenFor(character)
    : `${NAME_FIELD_WORDS.rolledFrom(character)}. ${NAME_FIELD_WORDS.poolEmpty}`;
}

/** Whether the one-time "Meet your Overlord" card is drawn (design Table 4a, choice C8): only on a server that keeps names,
 *  while the card has not ended, once an Overlord is designated (before that, the Start form asks for the name), and while
 *  the character in force has no name (one named in Settings first is not asked again). */
export function nameCardShown(names: { readonly supported: boolean; readonly names: FaceNames; readonly cardEnded: boolean },
  character: Character, designated: boolean): boolean {
  return names.supported && !names.cardEnded && designated && names.names[character] === undefined;
}

/** The one-time card on the Throne Room (design Table 4a). */
export const NAME_CARD_WORDS = {
  title: 'Meet your Overlord',
  lead: 'Give your character a name. It shows where the Overlord speaks; controls and warnings keep "The Overlord".',
  notNow: 'Not now',
} as const;
