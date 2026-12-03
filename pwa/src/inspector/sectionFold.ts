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
// private window still folds for the visit, even when its writes take or another tab writes the key. An event heard then
// marks the choices made before it, and the first read that works forgets only those and tells every mounted section, so
// the other tab's word reads once storage can be read again; a toggle made after the event keeps its key over it. Until
// reads recover, a toggle after the event is held, not written: a blind write would store the page's older choices over
// the other tab's word for keys this page did not choose since (wave 225, review 4746 F2). A held toggle lives in this
// page's memory only (`pageChoices`): after reads recover the page draws it, but storage still holds the other tab's
// word for that key until the next toggle of any section writes the folds in force with it. A reload or a close before
// that next toggle drops it (wave 226, review 4768 F5, carried by the coordinator's ruling).
// (2) The page's choices override storage (`writeRefused`): a write was REFUSED (reads still working), or a toggle was
// held under case (1). Storage then holds a stale word, so this page's choices since its last write that took are
// authoritative over it until another tab writes the key (a `storage` event, which forgets them) or a later write of this
// page succeeds. Otherwise storage wins, so a fold another tab stored is followed. The event is heard with no section
// mounted too: one listener, added with the first subscribe and kept (review 4746 F9).
import { useCallback, useSyncExternalStore } from 'react';
import { pageStorage, readKey, UNREADABLE, writeKey } from '../lib/storage';
import {
  parseSectionFolds, sectionFolded, type FoldableSection, type FoldWord, type SectionFolds,
} from './overviewWords';

/** The one key, spelled once. */
export const SECTION_FOLDS_KEY = 'ccrc-overview-folds';

/** This page's toggles, whether or not storage took them. A reload loses them, and storage keeps its own. */
let pageChoices: Partial<Record<FoldableSection, FoldWord>> = {};
/** The page's choices override storage: the last write of this page was refused, or a toggle was held (case (1)), so
 *  storage may hold stale words that `pageChoices` must override. */
let writeRefused = false;
/** Another tab wrote the key while storage could not be read: the sections whose page choice pre-dates that event, forgotten
 *  at the first read that works. `null` when no such event waits. A toggle after the event takes its section out. */
let beforeEvent: Set<FoldableSection> | null = null;
const listeners = new Set<() => void>();
/** The one `storage` listener, added with the first subscribe and kept, so an event is heard with nothing mounted. */
let listening = false;

function notifyAll(): void {
  for (const notify of [...listeners]) notify();
}

/** What storage holds, read, or `UNREADABLE` when the read threw or there is no store. */
function stored(): SectionFolds | typeof UNREADABLE {
  const raw = readKey(SECTION_FOLDS_KEY, pageStorage, UNREADABLE);
  return raw === UNREADABLE ? UNREADABLE : parseSectionFolds(raw);
}

/** The folds in force: storage's words, with this page's choices over them when storage is unreadable or refused a write. */
function folds(): SectionFolds {
  const s = stored();
  if (s === UNREADABLE) return pageChoices;
  // The other tab's event heard while reads threw (`heardAnotherTab`): storage can be read now, so its word is followed
  // for every section whose choice pre-dates that event. This runs inside a read, so the sections already drawn are told
  // a microtask later, never synchronously inside a snapshot read (review 4746 F1).
  if (beforeEvent !== null) {
    const kept = { ...pageChoices };
    for (const id of beforeEvent) delete kept[id];
    pageChoices = kept;
    beforeEvent = null;
    queueMicrotask(notifyAll);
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
  // A choice made after the other tab's event is the newest, so the forget at recovery leaves it.
  beforeEvent?.delete(id);
  if (beforeEvent !== null) {
    // Reads still throw and another tab wrote the key since: the folds in force are only this page's, and storage's word
    // cannot be read to merge with, so the write is held (case (1)). The choice reads over storage once reads recover.
    writeRefused = true;
    notifyAll();
    return;
  }
  writeRefused = !writeKey(SECTION_FOLDS_KEY, JSON.stringify(next));
  // Storage now holds every fold in force, this page's choices included, so they are forgotten: a later refused write
  // must not re-apply them over a word another tab stores in between. Only when storage can also be read back: while
  // reads throw, the page's choices are all there is to read, so a write that took forgets nothing.
  if (!writeRefused && stored() !== UNREADABLE) pageChoices = {};
  notifyAll();
}

/** Another tab wrote the key: its word is the newest, so this page's choices since its last write that took are
 *  forgotten with the refused flag, and a later refused write of this page never re-applies them over that word. While
 *  storage reads throw (case (1) above) the flag is still cleared, but the choices are kept until the first read that
 *  works: the other tab's word cannot be read to follow yet, and forgetting them now would snap every section back to its
 *  default (wave 223, review 4699 C4). Kept for that read, the event is not lost (wave 224, review 4729 N1), and only the
 *  choices it found are forgotten then: a choice made after it keeps its key (wave 225, review 4746 F2). */
function heardAnotherTab(): void {
  writeRefused = false;
  if (stored() === UNREADABLE) {
    beforeEvent = new Set([...(beforeEvent ?? []), ...(Object.keys(pageChoices) as FoldableSection[])]);
    return;
  }
  beforeEvent = null;
  pageChoices = {};
}

/** Another tab's write to the key (a `null` key is a `clear()`), so two open tabs agree without a reload. */
function onStorage(e: StorageEvent): void {
  if (e.key !== null && e.key !== SECTION_FOLDS_KEY) return;
  heardAnotherTab();
  notifyAll();
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  if (!listening) {
    window.addEventListener('storage', onStorage);
    listening = true;
  }
  return () => { listeners.delete(notify); };
}

/** Whether section `id` is folded, live, and its toggle: re-read when this page toggles any section or another tab writes
 *  the key. The toggle flips the value this section DREW, so a click always changes what is drawn, even when that click
 *  is the first read to find storage readable again and forget an older choice (review 4746 F1). */
export function useSectionFold(id: FoldableSection): readonly [folded: boolean, toggle: () => void] {
  const read = useCallback(() => readSectionFolded(id), [id]);
  const folded = useSyncExternalStore(subscribe, read, read);
  const toggle = useCallback(() => setSectionFolded(id, !folded), [id, folded]);
  return [folded, toggle] as const;
}

/** Forget this page's choices (test isolation only; production never calls it). The listener stays, as it does in a page. */
export function resetSectionFoldsForTests(): void {
  pageChoices = {};
  writeRefused = false;
  beforeEvent = null;
}
