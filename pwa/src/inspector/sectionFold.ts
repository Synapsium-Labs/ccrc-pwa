// sectionFold — the per-browser memory of which of the overview card's sections are folded (wave H, spec 2026-11-29 §2.7,
// D9 and D10). ONE value in `localStorage` under `ccrc-overview-folds`: a JSON object of section id to `'open'` or
// `'folded'`, the same for every session, so a Helpers folded on one session is folded on the next. It exports a hook, so
// it is L4 by `pwaRing`, as `stripExpanded.ts` is; the words, the defaults and the reading of the stored text are
// `overviewWords.ts`'s (`SECTION_FOLDED_BY_DEFAULT`, `parseSectionFolds`, `sectionFolded`). This is the sections' fold
// only: the card itself keeps no stored choice (spec §2.5).
//
// WHAT STORAGE MAY SAY: a known section's `open` or `folded`. Anything else (text that is not JSON, another shape, an
// unknown section, another word) reads that section's default, and the stored text is left as it is until the next
// toggle, which writes the folds in force (the sections it could read, with this page's choices over them after a refused
// write) plus the one toggled. Every read and write goes through the one storage port (`lib/storage.ts`, D-7190), which
// guards each one and says when a read threw or a write was refused.
//
// THE PAGE'S CHOICES: each toggle is also kept in a module value, as `stripExpanded.ts` keeps its one, and forgotten when a
// write takes and storage reads back (storage then holds them), or when another tab writes the key. They answer in two
// cases only. (1) Storage is unreadable: a section reads this page's choice if it made one, else its default, so a
// private window still folds for the visit, even when its writes take or another tab writes the key; an event heard then
// forgets the choices at the first read that works, so the other tab's word reads once storage can be read again.
// (2) A write was REFUSED (reads still working): storage then holds a stale word, so this page's choices since its last
// write that took are authoritative over it until another tab writes the key (a `storage` event, which forgets them) or a
// later write of this page succeeds. Otherwise storage wins, so a fold another tab stored is followed.
import { useCallback, useSyncExternalStore } from 'react';
import { pageStorage, readKey, UNREADABLE, writeKey } from '../lib/storage';
import {
  parseSectionFolds, sectionFolded, type FoldableSection, type FoldWord, type SectionFolds,
} from './overviewWords';

/** The one key, spelled once. */
export const SECTION_FOLDS_KEY = 'ccrc-overview-folds';

/** This page's toggles, whether or not storage took them. A reload loses them, and storage keeps its own. */
let pageChoices: Partial<Record<FoldableSection, FoldWord>> = {};
/** The last write of this page was refused, so storage may hold stale words that `pageChoices` must override. */
let writeRefused = false;
/** Another tab wrote the key while storage could not be read, so `pageChoices` are forgotten at the first read that works. */
let heardWhileUnreadable = false;
const listeners = new Set<() => void>();

/** What storage holds, read, or `UNREADABLE` when the read threw or there is no store. */
function stored(): SectionFolds | typeof UNREADABLE {
  const raw = readKey(SECTION_FOLDS_KEY, pageStorage, UNREADABLE);
  return raw === UNREADABLE ? UNREADABLE : parseSectionFolds(raw);
}

/** The folds in force: storage's words, with this page's choices over them when storage is unreadable or refused a write. */
function folds(): SectionFolds {
  const s = stored();
  if (s === UNREADABLE) return pageChoices;
  // The other tab's event heard while reads threw (`heardAnotherTab`): storage can be read now, so its word is followed.
  if (heardWhileUnreadable) {
    heardWhileUnreadable = false;
    pageChoices = {};
  }
  return writeRefused ? { ...s, ...pageChoices } : s;
}

/** Whether `id` is folded now. */
export function readSectionFolded(id: FoldableSection): boolean {
  return sectionFolded(folds(), id);
}

/** Fold or open `id`: the page's choice always, storage when it takes it. Every mounted section is told. */
export function setSectionFolded(id: FoldableSection, folded: boolean): void {
  const word: FoldWord = folded ? 'folded' : 'open';
  const next: SectionFolds = { ...folds(), [id]: word };
  pageChoices = { ...pageChoices, [id]: word };
  writeRefused = !writeKey(SECTION_FOLDS_KEY, JSON.stringify(next));
  // Storage now holds every fold in force, this page's choices included, so they are forgotten: a later refused write
  // must not re-apply them over a word another tab stores in between. Only when storage can also be read back: while
  // reads throw, the page's choices are all there is to read, so a write that took forgets nothing.
  if (!writeRefused && stored() !== UNREADABLE) pageChoices = {};
  for (const notify of [...listeners]) notify();
}

/** Another tab wrote the key: its word is the newest, so this page's choices since its last write that took are
 *  forgotten with the refused flag, and a later refused write of this page never re-applies them over that word. While
 *  storage reads throw (case (1) above) the flag is still cleared, but the choices are kept until the first read that
 *  works: the other tab's word cannot be read to follow yet, and forgetting them now would snap every section back to its
 *  default (wave 223, review 4699 C4). Kept for that read, the event is not lost (wave 224, review 4729 N1). A choice this
 *  page's write refused after the event, before reads recover, is forgotten with them: storage's word wins then. */
function heardAnotherTab(): void {
  writeRefused = false;
  if (stored() === UNREADABLE) {
    heardWhileUnreadable = true;
    return;
  }
  heardWhileUnreadable = false;
  pageChoices = {};
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  // Another tab's write to the key (a `null` key is a `clear()`), so two open tabs agree without a reload.
  const onStorage = (e: StorageEvent): void => {
    if (e.key !== null && e.key !== SECTION_FOLDS_KEY) return;
    heardAnotherTab();
    notify();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(notify);
    window.removeEventListener('storage', onStorage);
  };
}

/** Whether section `id` is folded, live, and its toggle: re-read when this page toggles any section or another tab writes
 *  the key. */
export function useSectionFold(id: FoldableSection): readonly [folded: boolean, toggle: () => void] {
  const read = useCallback(() => readSectionFolded(id), [id]);
  const folded = useSyncExternalStore(subscribe, read, read);
  const toggle = useCallback(() => setSectionFolded(id, !readSectionFolded(id)), [id]);
  return [folded, toggle] as const;
}

/** Forget this page's choices (test isolation only; production never calls it). */
export function resetSectionFoldsForTests(): void {
  pageChoices = {};
  writeRefused = false;
  heardWhileUnreadable = false;
}
