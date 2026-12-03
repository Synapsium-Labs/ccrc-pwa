// The characters' display copy (the Overlord face plan, Task 7; L1: words only). The Settings cards and the Switch
// character command both read `CHARACTER_CHOICES`, so a name is written once. The character's NAME (delegated rulings PR 1)
// is read through `speakerName` only, so every place the character speaks names it the same way.
import { CHARACTERS, type Character, type FaceNames } from '../../../shared/face';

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

/** The name field's words (design section 4.2). The pool's two sentences are PR 13's. */
export const NAME_FIELD_WORDS = {
  label: 'Name your Overlord',
  die: 'Roll a name',
  typeOrRoll: 'Type a name, or roll one',
  /** After a roll from the character's own list. */
  rolledFrom: (character: Character): string => `Rolled from ${CHARACTER_LABEL[character].replace(/^The /, 'the ')}'s list`,
  save: 'Save',
  saving: 'Saving',
  saved: 'Saved',
  refused: 'That name was not saved: use letters, digits, spaces, apostrophes, hyphens, commas and full stops, up to 40.',
  failed: 'The name could not be saved. Try again.',
  /** The Start form's line before "Change character": the link stays inside a sentence (WCAG 2.5.8's exemption). */
  changeLead: 'The name goes with the face beside it.',
  changeCharacter: 'Change character',
} as const;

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
