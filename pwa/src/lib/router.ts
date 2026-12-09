// Tiny path router shared by the shell (app.tsx) and screens. Lives outside
// app.tsx so screens can navigate without importing the shell (no cycles).
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import { prefersReducedMotion } from '@overlord/ui';
import { COMPOSER_ENTRY_KEY, IDX_KEY, PLACE_KEY, composerTokenOf, readEntry, replacedState } from './historyPlaces';
import { onPop, setComposerHost } from './popstate';
import { reloadOnMove } from './swupdate';

/** document.startViewTransition, where the platform has it. */
type DocWithVT = Document & {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
};

/** Programmatic navigation for screens/cards: pushState (or replaceState) + notify the router.
 *  Route changes ride a view transition when the platform supports it — the
 *  card→chat shared-element morph (the tapped card title carries
 *  `view-transition-name: session-title` into the chat header; timing lives
 *  in base.css on the ::view-transition pseudos). Reduced motion and older
 *  engines get the plain instant swap.
 *
 *  `href` is a path with an optional search (`/docs/p?ref=b`); a `#` fragment
 *  is outside this contract. `opts.replace: true` rewrites the current history
 *  entry (`replaceState`), so Back skips it, and the entry keeps its `docsIdx` (D-9116); absent or `false` pushes a new
 *  one. Both ride the same view transition and the same `flushSync` dispatch
 *  of `popstate`: only the history call differs.
 *
 *  After a release, a pending reload runs here (console speed, Task C3): the gate in `swupdate.ts` is asked first,
 *  and when it loads `href` as a full page nothing is pushed, so the old build never draws the new screen.
 *
 *  `opts.from` names the address (path and search) the move leaves. With it the move lands only while the page is still
 *  there: it is checked when `navigate` is called and again when the history call runs, which a view transition defers
 *  to a later frame. So a move that waited never overwrites a navigation made meanwhile (Overlord W1 home, review 3319
 *  F1: the home's replace of `/` landed over the page a test or a tap had opened). */
export function navigate(href: string, opts?: { replace?: boolean; from?: string }): void {
  const still = (): boolean => opts?.from === undefined || read() === opts.from;
  if (!still()) return;
  if (reloadOnMove(href, opts?.replace === true)) return;
  const go = (): void => {
    if (!still()) return;
    // A replace carries the replaced entry's `docsIdx` and nothing else (D-9116): the entry keeps its place in the tab's
    // numbering, as the plan's "every routed entry gains a docsIdx and keeps its state" has it. Written as null it would
    // be numbered afresh by the synthetic pop, above any forward entries, and a later skip over stale places would read
    // its direction the wrong way round. Its `docsPlace` is not carried.
    if (opts?.replace === true) history.replaceState(replacedState(history.state), '', href);
    else history.pushState(null, '', href);
    // flushSync so the new screen is in the DOM before the transition
    // captures its "new" snapshot (no-op for the non-transition path).
    flushSync(() => {
      dispatchEvent(new PopStateEvent('popstate'));
    });
  };
  const vt = (document as DocWithVT).startViewTransition?.bind(document);
  // `prefersReducedMotion` (@overlord/ui), not a second spelling of the media
  // query: the design system already owns this question for its own
  // components, and the literal census found the copy that used to sit here.
  if (vt && !prefersReducedMotion()) vt(go);
  else go();
}

/** The session drawer's entry, and its one writer (session drawer wave 2, Task 2.3; spec 2026-11-30 section 6.4): one
 *  `history.pushState` at the CURRENT address (no URL argument, so path, search and fragment stay), whose state is the
 *  current one less its `docsIdx` and `docsPlace` plus `key: value`, then the same `flushSync` synthetic `popstate`
 *  `navigate` dispatches, so the one dispatcher numbers the entry as it numbers any routed push. No view transition and
 *  no `reloadOnMove`: the address does not change.
 *
 *  It has two writers, each under its own key and each passing a token minted for one opening: the session screen's drawer
 *  (`docsDrawer`; `session/drawerEntry.ts` reads it back) and the comment composer (`docComment`, SC5.3;
 *  `historyPlaces.ts#composerTokenOf` reads it back, and the composer opened in the drawer keeps the drawer's token). The
 *  entry carries no `docsPlace`, so the decider (`historyPlaces.ts#decidePop`) answers a pop onto or off a drawer entry as
 *  the router's, and the subscribers run; the composer's entry is the decider's own (its rules C1 and C2). A `pushState` the browser refuses throws: the caller decides. */
export function pushHereWith(key: string, value: string): void {
  const state: unknown = history.state;
  const kept: Record<string, unknown> =
    typeof state === 'object' && state !== null && !Array.isArray(state) ? { ...(state as Record<string, unknown>) } : {};
  delete kept[IDX_KEY];
  delete kept[PLACE_KEY];
  history.pushState({ ...kept, [key]: value }, '');
  flushSync(() => {
    dispatchEvent(new PopStateEvent('popstate'));
  });
}

/** One opening of the comment composer's entry (SC5.3): what its root does with it after the push. */
export interface ComposerEntry {
  /** A close that is not a pop's (Escape, or the sheet's Close, which after an accepted send is its only close: an accepted send
   *  leaves the composer open with its receipt): with this opening's entry still the one shown, ONE step
   *  back, keeping the host until that landing (the decider consumes it); else the host is given up and nothing steps. */
  finish(): void;
  /** The root going away: the host is given up and nothing steps (whatever unmounts the root owns that history act). */
  release(): void;
}

/** A token for one opening: unique across page loads. */
function mintEntryToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The tokens of composer openings whose host is not yet given up. */
const liveComposers = new Set<string>();
/** The composer token of the entry last stepped off at a mount, so a remount while that step is on its way steps once. */
let steppedOffComposer: string | null = null;

/** The comment composer's history entry (SC5.3), written here beside the drawer's because it is a browser entry on every Docs
 *  host (the drawer's own entry is one too): so no file under `docs/` touches the History object (`docs-host-boundary.test.ts`).
 *  One call per opening: it mints the opening's token, pushes the entry (`pushHereWith` under `COMPOSER_ENTRY_KEY`), reads the
 *  entry now shown (never the push call's return: it can throw after writing the entry), and, when it carries the token and both
 *  numbers are known, registers the composer host with the one dispatcher (`popstate.ts#setComposerHost`): its entry's number
 *  and the number it was opened over. The decider (`historyPlaces.ts#decidePop`) decides every pop; `close` only closes. A push
 *  the browser refuses opens the composer with no entry, and Back then does what it did before. */
export function openComposerEntry(close: () => void): ComposerEntry {
  const token = mintEntryToken();
  const over = readEntry(history.state).idx;
  try {
    pushHereWith(COMPOSER_ENTRY_KEY, token);
  } catch (e) {
    console.warn('ccrc: the comment composer could not add its history entry', e);
  }
  const pushed = composerTokenOf(history.state) === token;
  let closing = false;
  let released = !pushed;
  let off: () => void = () => undefined;
  const release = (): void => {
    if (released) return;
    released = true;
    liveComposers.delete(token);
    off();
  };
  if (pushed) {
    liveComposers.add(token);
    const idx = readEntry(history.state).idx;
    if (idx !== null && over !== null) {
      const mine = { token, idx, over };
      // A pop's close, or the landing of this opening's own step back: the host is given up either way.
      off = setComposerHost({ entry: () => mine, close: () => { release(); close(); } });
    }
  }
  return {
    finish: () => {
      if (released || closing) return;
      if (composerTokenOf(history.state) === token) {
        closing = true;
        history.back();
      } else {
        release();
      }
    },
    release,
  };
}

/** A root that shows the composer mounts on an entry carrying a composer token with no opening of it live (a reload with the
 *  entry on top, or a head swapped across the compact width under an open composer): one step back off it, once for that
 *  entry. */
export function stepOffDeadComposerEntry(): void {
  const t = composerTokenOf(history.state);
  if (t === null || liveComposers.has(t) || steppedOffComposer === t) return;
  steppedOffComposer = t;
  history.back();
}

/** Where the app is. `path` is `location.pathname`; `search` is
 *  `location.search`: it includes its leading `?`, or is `''` when the URL has
 *  no query. */
export interface Loc { readonly path: string; readonly search: string }  // search includes '?', or ''
const read = (): string => location.pathname + location.search;

/** The current path and search, live across push, replace, back and forward
 *  (design 2026-10-01 section 4.2). One string in state, so a change of the
 *  search alone (`?ref=a` to `?ref=b`) re-renders; the memo hands out one
 *  object per location. `useState` + `popstate` (through `onPop`), never
 *  `useSyncExternalStore`: `navigate`'s `flushSync` and view-transition
 *  timing, and app-pane-reset-timing.test.tsx, rely on this mechanism. */
export function useLocation(): Loc {
  const [raw, setRaw] = useState(read);
  useEffect(() => {
    // Through the one dispatcher (`popstate.ts`), which asks the decider first: a pop that is a place's or the console's
    // own never reaches here. `navigate`'s own pop is the router's, so it still runs this before `navigate` returns.
    return onPop(() => setRaw(read()));
  }, []);
  return useMemo(() => {
    const q = raw.indexOf('?');          // a pathname cannot contain '?'
    return q < 0 ? { path: raw, search: '' } : { path: raw.slice(0, q), search: raw.slice(q) };
  }, [raw]);
}

/** Current location.pathname, live across push, replace, back and forward:
 *  the path half of `useLocation()`, so a search-only change re-renders its
 *  caller too. */
export function usePath(): string { return useLocation().path; }

/** Rewrite the current entry's fragment to `#id` without leaving the page: `history.replaceState` keeps the entry's
 *  `history.state` and its path and search, and the router is NOT notified, so the screen does not remount and the
 *  reader keeps its place (the W8a plan's refinement (n)). `id` is the frame's own anchor id, joined after `#` as it is. */
export function replaceFragment(id: string): void {
  history.replaceState(history.state, '', '#' + id);
}
