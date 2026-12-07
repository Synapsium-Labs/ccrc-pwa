// The names the die rolls (delegated rulings design 2026-12-02 §4.2, §4.3; plan `2026-12-03-dr-naming.md` Task 1, choice C3).
// L0, context K: the lists, the join and the roll, pure, importing only the face vocabulary. They live in `shared/` because
// the name pool's duplicate check (PR 13) reads the same lists on the server, and the console's die rolls from them.
//
// THE LISTS ARE THE OPERATOR'S (Q10, approved 2026-12-03): every name and title was composed for the design and checked one
// by one, so an entry is never added or changed here without a new check. Each character has its own list (Q9).
import type { Character } from './face.js';

/** One character's list: the names and the titles the die joins (§4.3, Tables 4b to 4e). */
export interface NameList {
  readonly names: readonly string[];
  readonly titles: readonly string[];
}

export const NAME_LISTS: Readonly<Record<Character, NameList>> = {
  'dark-lord': {
    names: ['Skarvex', 'Morgrevane', 'Gloamrick', 'Quorvane', 'Kelvorax', 'Wrathmere', 'Obsidrel', 'Ixtrebor', 'Duskarion', 'Thornevar'],
    titles: ['the Unrebased', 'of the Long Ledger', 'Keeper of the Landing Line', 'of the Seven Pools', 'the Thrice-Reviewed',
      'Sealer of Predictions', 'the Green-Checked', 'the Unhurried', 'Shepherd of Sessions', 'of the Quiet Fleet'],
  },
  orb: {
    names: ['Lumirel', 'Iolenne', 'Sefrael', 'Aurivane', 'Ondrix', 'Orrasin', 'Solvenne'],
    titles: ['the Softly Shining', 'of the Steady Glow', 'Keeper of the Green Check', 'the Unclouded', 'Light of the Fleet',
      'the Even-Tempered', 'of the Clear Horizon', 'Reader of Ledgers', 'the Ever-Lit', 'who counts the waves'],
  },
};

/** A name and a title, joined (§4.2): a title starting "the" or "of" follows a space ("Skarvex the Unrebased"); any other
 *  title, one starting "who" included, follows a comma ("Lumirel, who counts the waves"). */
export function joinName(name: string, title: string): string {
  const first = title.split(' ', 1)[0];
  return first === 'the' || first === 'of' ? `${name} ${title}` : `${name}, ${title}`;
}

/** Every name the die can roll from a character's list, names in list order, each with every title. */
export function listNames(character: Character): readonly string[] {
  const { names, titles } = NAME_LISTS[character];
  return names.flatMap((n) => titles.map((t) => joinName(n, t)));
}

/** What a roll answers: the name, and where it came from, which the sentence under the field names. */
export interface Roll {
  readonly name: string;
  readonly from: 'pool' | 'list';
}

/** The die (§4.2). `pool` is the character's unused pool names: the roll draws from it while it holds a name other than
 *  `current`, and from the character's list otherwise, never answering `current` itself. `random` answers a number in
 *  [0, 1): the console passes `Math.random`, and tests a seeded one. The console passes the character's served unused pool
 *  names (`GET /api/face`'s `pool`, delegated rulings PR 13), which is empty until the Overlord writes a batch. */
export function rollName(character: Character, pool: readonly string[], current: string,
  random: () => number): Roll {
  const fromPool = pool.filter((n) => n !== current);
  const from = fromPool.length > 0 ? 'pool' : 'list';
  const choices = from === 'pool' ? fromPool : listNames(character).filter((n) => n !== current);
  const at = Math.min(choices.length - 1, Math.floor(random() * choices.length));
  return { name: choices[at]!, from };
}
