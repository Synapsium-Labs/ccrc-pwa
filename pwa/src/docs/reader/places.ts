// The reader's places (X2 P5.3, D-8763; parity spec 4.7): what a reader body does with the frame's reports of a place, and
// the host it registers for the pops that are the frame's. Ring L4 delivery: it names `history`, `location` and
// `crypto`, and it decides nothing. Every decision (is a place pushed, which number it takes, what Back means, what a
// frame's own close expects) is `lib/historyPlaces.ts`'s, the pure L1 decider; the page's one `popstate` listener and the
// tab's record are `lib/popstate.ts`'s, and this file reads and writes that record only through `readPlaces` and
// `writePlaces`.
//
// A body starts a visit (`startPlaces`, before its frame mounts) for the doc it shows: the page address less its
// fragment. The same doc as the record's visit continues that visit (a remount, a sign-in remount, a reload), another
// starts a new one, whose base entry is the entry the page stands on. The frame then reports: `onPlace('overlay')` and
// a `hash` with `push` each push one entry, tagged with the visit; `onPlace('overlay-closed')` asks the decider whether
// the frame closed its overlay over that entry's place, and if so steps back once. A pushed entry carries the page's
// current URL (a jump's with its id as the fragment instead, D-9117) and the current history state (so the reader's day
// filter survives) and nothing from the frame but the id and the position token it gave: the port's nonce is the
// port's alone and never reaches the state. When the body ends, the visit ends only if the page has moved to another
// doc or to a screen that is not a doc.
//
// The visit also tells its body which places the reader CHOSE (`onExplicit`, for Open in browser, `docs/explicitPlace.ts`): a pushed
// jump, and the Back or Forward that returns to one. The scroll report is not one, and neither is a figure's overlay.
//
// Reader mode's place (X6 XR1.3) is one more place of the visit, made by the console and not by the frame: the module
// functions below push it (`pushReaderPlace`, through the same push the frame's places use), step back over it when an exit
// was not a pop (`stepBelowReaderPlace`: one `history.go(-n)`; the caller marks the landing expected first, `markReaderExitPending`), and read the record for the hook
// (`readerPlaceFreeNow`, `landedBelowReaderPlace`, `standingOnDeadReaderEntry`, `markReaderExitPending`). They read and
// write the tab record only through `readPlaces` and `writePlaces`; every number and every decision is `historyPlaces.ts`'s.
// A new visit's base entry is stamped into the record (`baseIdx`) when the visit starts.
import {
  IDX_KEY, PLACE_KEY, beginVisit, closedByFrame, endVisit, jumpEntryUrl, jumpNamed, landedBelowReader, pushPlace, readEntry,
  readerPlaceFree, readerStepBack, stampVisitBase, standingOnDeadReader, visitEnds, visitKey, withExitPending, type PlaceKind,
} from '../../lib/historyPlaces';
import { readPlaces, setPlaceHost, writePlaces } from '../../lib/popstate';
import { replaceFragment } from '../../lib/router';
import type { ReaderMountInput } from './bridge';

/** What the frame reports of its full-screen figure (the library's own words, through the mount input's `onPlace`). */
export type FramePlace = Parameters<NonNullable<ReaderMountInput['onPlace']>>[0];

/** What a body gets of its visit. */
export interface Places {
  /** The frame's full-screen figure opened or closed. */
  onPlace(kind: FramePlace): void;
  /** The frame went to the place `id`. A move marked `push` is a place to return to (an entry is pushed); any other
   *  replaces the page's fragment, as the scroll report always has. */
  onHash(id: string, entry?: { readonly push: boolean; readonly from: string | null; readonly inGrammar: boolean }): void;
  /** The mounted frame, for the pops that are its: `null` when it is dropped or fell back. */
  host(mount: { closeOverlay?(): void; goto?(id: string, from?: string): void; gotoTop?(id: string): void } | null): void;
  /** The body ended: the visit ends when the page is on another doc or a screen that is not a doc now. */
  end(): void;
}

/** The doc a visit is for: the page address less its fragment. */
export const docNow = (): string => location.pathname + location.search;

/** A fresh visit id. Random and never the port's nonce. Not every context has `randomUUID` (an insecure page does not). */
function randomVisitId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The current history state as an object to copy (any other value copies as no keys). */
const currentState = (): Record<string, unknown> => {
  const s: unknown = history.state;
  return typeof s === 'object' && s !== null && !Array.isArray(s) ? { ...(s as Record<string, unknown>) } : {};
};

/** Pushes one place's entry over the current state, at `url` (the page's current URL by default). False when nothing was
 *  pushed (the visit's budget is spent, there is no visit, or the history call was refused). The one push: the frame's
 *  places and the reader place both go through it. */
function pushEntry(p: { kind: PlaceKind; id?: string; from?: string; outOfGrammar?: true }, url: string = location.href): boolean {
  const rec = readPlaces();
  const here = readEntry(history.state);
  const pushed = pushPlace(rec, p, { idx: here.idx, place: here.place });
  if (pushed.push === null) return false;
  let numbered = false;
  try {
    if (pushed.stamp !== null || pushed.strip) {
      // The entry pushed from is rewritten in place: numbered when it had no number, and without another visit's place
      // when it holds one (as a new visit's start does), so one Back from the new place lands on a live entry.
      const next = currentState();
      if (pushed.strip) delete next[PLACE_KEY];
      if (pushed.stamp !== null) next[IDX_KEY] = pushed.stamp;
      history.replaceState(next, '');
    }
    numbered = pushed.stamp !== null;
    history.pushState({ ...currentState(), [IDX_KEY]: pushed.push.idx, [PLACE_KEY]: pushed.push.place }, '', url);
  } catch (e) {
    console.warn('ccrc: the history entry for a place could not be pushed', e);
    // A refused push after the number was written leaves the entry numbered: keep that number taken.
    if (numbered && pushed.numbered !== null) writePlaces(pushed.numbered);
    return false;
  }
  writePlaces(pushed.rec);
  return true;
}

/** Whether a reader place can still be pushed now: a visit is open and its budget is not spent. */
export function readerPlaceFreeNow(): boolean {
  return readerPlaceFree(readPlaces());
}

/** Pushes reader mode's place: one entry of kind `reader` at the page's current URL, over the current state, exactly as the
 *  frame's places are pushed. False when nothing was pushed (budget spent, no visit, or the history call refused). */
export function pushReaderPlace(): boolean {
  return pushEntry({ kind: 'reader' });
}

/** An exit of reader mode that was not a pop: steps history back below the reader place, over it and every live place
 *  above it, with one `history.go(-n)`. Returns `n`; 0 (nothing stepped) when no reader place counts. It does not mark the
 *  exit pending: the caller (the hook, or `leaveDead`) does that first, with `markReaderExitPending(true)`, so the
 *  landing is expected before the step is made. */
export function stepBelowReaderPlace(): number {
  const step = readerStepBack(readPlaces());
  if (step.n === 0) return 0;
  history.go(-step.n);
  return step.n;
}

/** Whether a pop has already landed below the reader place (the settle after a lost full screen asks it before it steps). */
export function landedBelowReaderPlace(): boolean {
  return landedBelowReader(readPlaces());
}

/** Sets or clears the record's mark that an exit's landing is expected. */
export function markReaderExitPending(on: boolean): void {
  writePlaces(withExitPending(readPlaces(), on));
}

/** Whether the tab stands on a dead reader entry: reader mode is off and the entry the page stands on is a place of this
 *  visit at or above a reader place. */
export function standingOnDeadReaderEntry(readerOn: boolean): boolean {
  return standingOnDeadReader(readPlaces(), readerOn, readEntry(history.state).place);
}

/** Starts one body's visit. Reads the tab's record, begins or continues the visit for the body (`o.doc` under `o.scope`:
 *  a doc shown in parts has one scope per part, so each part is a visit of its own), drops an ended visit's place from the
 *  base entry it stands on (a new visit only), numbers that entry when it has no number, and keeps the record. */
export function startPlaces(o: {
  doc: string; scope?: string; newVisitId?: () => string;
  /** Hears each EXPLICIT place the reader was taken to (Open in browser, `explicitPlace.ts`): `fragment` as it would follow a `#`,
   *  `null` for the top of the document or a place no link can name. Ordinary scrolling (an `onHash` that is not pushed) and a
   *  figure's overlay are no explicit place, so neither reports. */
  onExplicit?: (fragment: string | null) => void;
  /** The fragment this body's frame opens at (as it would follow a `#`), or `null`/absent for none: the explicit place the
   *  visit started at. A link to a section of another document pushes that document's address with no fragment, so a Back onto
   *  the doc's own entry reports this place when the entry's address names none (wave 126, review 4425 F1). */
  opening?: string | null;
}): Places {
  const entry = readEntry(history.state);
  const begun = beginVisit(
    readPlaces(), visitKey(o.doc, o.scope ?? ''), (o.newVisitId ?? randomVisitId)(), { idx: entry.idx, place: entry.place },
  );
  writePlaces(stampVisitBase(begun, { idx: entry.idx }));
  // A reader place the new visit took over (a new commit of the same doc) is re-tagged with the new visit, not stripped.
  const retag = begun.retag && entry.place !== null;
  const strip = !begun.continued && entry.place !== null && !retag;
  if (strip || retag || begun.stamp !== null) {
    // The entry keeps its state and its URL: only the ended visit's place goes (or is re-tagged), and the number is added.
    const next = currentState();
    if (strip) delete next[PLACE_KEY];
    if (retag && entry.place !== null && begun.rec.visit !== null) next[PLACE_KEY] = { ...entry.place, visit: begun.rec.visit };
    if (begun.stamp !== null) next[IDX_KEY] = begun.stamp;
    try {
      history.replaceState(next, '');
    } catch (e) {
      console.warn('ccrc: the history entry could not be updated for the reader\'s visit', e);
    }
  }
  const visit = begun.rec.visit;
  /** What a Forward onto the jump `id` reports: the jump itself, when a link can name it (`jumpNamed`), as its push reported. */
  const forwardPlace = (id: string): string | null => {
    const landed = readEntry(history.state).place;
    return landed !== null && landed.kind === 'jump' && landed.id === id && jumpNamed(readPlaces(), landed.seq) ? id : null;
  };
  /** What a Back from a jump reports: the frame returns to where the jump was made from, and this is that place as the address the
   *  pop landed on names it (the page's own fragment, a jump's id, or what the scroll report wrote there). An address only ever
   *  holds a fragment a link can name; the frame's position token (`from`) never reaches one. The doc's own entry (no place of
   *  the visit) whose address names nothing reports the place the visit opened at (`opening`): a link to a section pushed it
   *  without its fragment, and no jump was made from anywhere the reader was taken to since (wave 126, review 4425 F1). */
  const backPlace = (): string | null => {
    if (location.hash.length >= 2) return location.hash.slice(1);
    return readEntry(history.state).place === null ? (o.opening ?? null) : null;
  };
  /** Clears this body's host from the dispatcher, only while that host is still the dispatcher's. */
  let unregister: (() => void) | null = null;

  const push = pushEntry;

  const host: Places['host'] = (mount) => {
    unregister?.();
    unregister = null;
    if (mount === null) return;
    // A pop that takes the frame to a place of the visit is an explicit place too: Forward to the jump itself (no `from`), by the
    // push's own grammar rule; Back to where the jump was made from, as the landed address names it (`from` is the frame's
    // position token, JSON text and never a fragment); or the top (`gotoTop`, the jump was made from the very top). A figure's
    // close (`closeOverlay`) is not a place of the document.
    unregister = setPlaceHost({
      closeOverlay: () => mount.closeOverlay?.(),
      goto: (id, from) => { o.onExplicit?.(from === undefined ? forwardPlace(id) : backPlace()); mount.goto?.(id, from); },
      gotoTop: (id) => { o.onExplicit?.(null); mount.gotoTop?.(id); },
    });
  };

  return {
    onPlace(kind) {
      if (kind === 'overlay') {
        push({ kind: 'overlay' });
        return;
      }
      const closed = closedByFrame(readPlaces());
      if (!closed.back) return;
      writePlaces(closed.rec);
      history.back();
    },
    onHash(id, hashEntry) {
      if (hashEntry?.push === true) {
        // A pushed move is one the reader chose. An id outside the fragment grammar cannot be written as a link's fragment, so
        // it is no place a deep link can name: it reports the top rather than a fragment made up for it.
        o.onExplicit?.(hashEntry.inGrammar ? id : null);
        const place = {
          kind: 'jump' as const, id, ...(hashEntry.from === null ? {} : { from: hashEntry.from }),
          ...(hashEntry.inGrammar ? {} : { outOfGrammar: true as const }),
        };
        // The entry's address is `jumpEntryUrl`'s (D-9117). An id outside the fragment grammar never reaches the address,
        // not even through the fragment replace below, and the frame's report is not swallowed.
        const at = jumpEntryUrl(location, id, hashEntry.inGrammar);
        const pushed = push(place, at.url);
        if (at.report) {
          console.warn(pushed
            ? 'ccrc: a jump\'s id is outside the fragment grammar, so its history entry keeps the current address'
            : 'ccrc: a jump\'s id is outside the fragment grammar, and no history entry was pushed for it');
          return;
        }
        if (pushed) return;
      }
      replaceFragment(id);
    },
    host,
    end() {
      host(null);
      const rec = readPlaces();
      if (visitEnds(rec, visit, docNow())) writePlaces(endVisit(rec));
    },
  };
}
