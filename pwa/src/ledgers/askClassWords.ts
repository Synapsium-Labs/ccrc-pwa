// The ask list on Waiting on you (collaboration spec 2026-12-01 §4.3; plan `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md`
// Task 8): the label each item and ask row shows for the class it reached the operator with, and the line that counts them.
// Ring L1 (pure, no React, no store, no clock), context Coordination: `WaitingScreen.tsx` (L4) draws them and decides nothing.
//
// The class texts are `shared/overlord.ts`'s, read through `statedClassText` (O1 to O8 and the stated none, D-9355), never copied
// here: that file is the list's one home, and a guard reds on a copy of its texts anywhere else in the tree.
import {
  STATED_CLASSES, isStatedClass, readShownClass, statedClassText, type ClassMixCount, type ShownClass, type StatedClass,
} from '../../../shared/overlord';

/** The words of the view's classes that are not on the list: one raised or released in shadow with none, an ask nobody
 *  checked, and a word a newer server stored. A `Record`, so a new view word is a compile error until it has its words. */
const OTHER_CLASS_WORD: Readonly<Record<Exclude<ShownClass, StatedClass> | 'unknown', string>> = {
  unclassed: 'unclassed',
  unchecked: 'unchecked',
  unknown: 'class unknown',
};

/** A row's label: `O3 · <the list's text>` for a stated class (`none · <its text>` for the stated none), the word for any other, and null (no label) for a row with no
 *  class word: an item or a declined ask from before the class, or a server before it. */
export function classLabel(word: unknown): string | null {
  const c = readShownClass(word);
  if (c === null) return null;
  return isStatedClass(c) ? `${c} · ${statedClassText(c)}` : OTHER_CLASS_WORD[c];
}

type CountKey = ShownClass | 'unknown';
/** The short word a count names: the class code, or the other word. */
const classCode = (k: CountKey): string => (isStatedClass(k) ? k : OTHER_CLASS_WORD[k]);

/** The order the counts read in: the list's order, then the other words. */
const ORDER: readonly CountKey[] = [...STATED_CLASSES, ...(Object.keys(OTHER_CLASS_WORD) as CountKey[])];

/** The line under the summary (D-9322): what reached the operator by class, and how many of those carry "the Overlord could
 *  answer this", with the rows whose mark could not be read named apart. Every word this build does not know is folded into
 *  one `class unknown` count, as its rows' labels read. Null when the server sent no counts (an older server, or a failed read
 *  of the asks), so absence never reads as zero, and null when no row shown carries a class. */
export function classMixLine(mix: Readonly<Record<string, ClassMixCount>> | undefined): string | null {
  if (mix === undefined) return null;
  const folded = new Map<CountKey, ClassMixCount>();
  for (const [w, c] of Object.entries(mix)) {
    const k = readShownClass(w) ?? 'unknown';
    const was = folded.get(k);
    folded.set(k, was === undefined ? c
      : { shown: was.shown + c.shown, couldAnswer: was.couldAnswer + c.couldAnswer, unmeasured: was.unmeasured + c.unmeasured });
  }
  const words = ORDER.filter((k) => folded.has(k));
  const part = (pick: (c: ClassMixCount) => number): string =>
    words.filter((k) => pick(folded.get(k)!) > 0).map((k) => `${classCode(k)} ${pick(folded.get(k)!)}`).join(', ');
  const reached = part((c) => c.shown);
  if (reached === '') return null;
  const could = part((c) => c.couldAnswer);
  const unread = part((c) => c.unmeasured);
  return [`Reached you: ${reached}`, ...(could === '' ? [] : [`the Overlord could answer: ${could}`]),
    ...(unread === '' ? [] : [`marks unread: ${unread}`])].join(' · ');
}
