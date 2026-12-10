// The session document drawer (spec 2026-11-30 4.3, 5.3, 5.4, 6.1, 6.3, 7.1-7.4, 8.2; plan build wave 2, Task 2.5): the Docs reader in a
// `stops` Sheet, under its own Docs host. One `DocsScreen` (`surface="drawer"`) sits under `DocsHostContext` with the drawer adapter
// (`drawerDocsHost.ts`), so every address it reads and every follow it makes stays in memory and never reaches the browser's history.
//
// ONE OPENING PER TOKEN. The inner component is keyed by `open.token`: it holds the drawer host and the stop, so a new opening starts
// fresh at its own address, and `open: null` unmounts it and discards both. A later opening under the same token (spec A3, the
// drawer reused) is followed in place, as a link inside the drawer would be. SUSPENDED (sign-in lost, spec 7.4): the Sheet is not rendered
// at all, so it unmounts at once with no exit animation and its focus trap goes with it; this component, its host and its stop stay
// mounted, so the address and the stop are kept, and the Docs screen reads again when the Sheet comes back. The give-back of focus is
// asked at the Sheet's unmount, so it reads a ref the render before the unmount has already written (`'nothing'` while suspended).
//
// Ring L4 delivery: a component that composes the Sheet, the adapter and the screen; the words are `docsDrawerWords.ts`'s, the list of
// addresses is `docsDrawerHistory.ts`'s, and the sizing is `docsDrawer.css`'s.
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Sheet, SHEET_REST_SHARE } from '@overlord/ui';
import { DocsScreen } from '../screens/DocsScreen';
import { keyboardInsetNow, useKeyboardInset } from '../lib/keyboard';
import { useMediaQuery } from '../lib/useMediaQuery';
import { DOCS_COMPACT_QUERY } from './DocsHead';
import { DocsHostContext } from './docsHost';
import { DRAWER_WORDS, drawerTitle } from './docsDrawerWords';
import { drawerBarHome } from './docsDrawerPolicy';
import { DrawerBarContext, DrawerBarLead, DrawerBarTail, type DrawerBar } from './drawerBar';
import type { ProgrammePage } from './programmeList';
import { splitHref, useDrawerDocsHost } from './drawerDocsHost';
import './docsDrawer.css';

/** The Docs screen's own dependencies, which the app never passes (the defaults apply). A TEST SEAM: only a test passes it, to
 *  hand the real screen fixture loaders, a parser and a fake reader mount, as `DocsScreen`'s own props do. */
export type DocsDrawerTestSeam = Pick<ComponentProps<typeof DocsScreen>, 'loaders' | 'parser' | 'reader' | 'folders' | 'readSettings'>;

export interface DocsDrawerOpen {
  /** One opening per token: a new token starts the drawer afresh at its `href`. */
  readonly token: string;
  /** The in-app address the drawer opens at, with its `#fragment` if it names one. */
  readonly href: string;
  /** The element the opening came from, which takes focus back at close while it is still in the document. */
  readonly opener: HTMLElement | null;
}

/** Below this rest height (px) the drawer opens expanded and offers no Collapse (spec 5.2). */
const REST_MIN_PX = 320;

/** Whether rest would be too short: the arm's own rest height (its share of the window's height less the keyboard's inset,
 *  `SHEET_REST_SHARE`, the one definition) under `REST_MIN_PX`. */
const restTooShort = (height: number, inset: number): boolean => Math.round(SHEET_REST_SHARE * (height - inset)) < REST_MIN_PX;

/** Measure clearance for native scrolling and the space left for the frame. One observer follows the pin and the body's viewport. */
function watchDrawerPin(drawer: HTMLDivElement | null): (() => void) | void {
  const body = drawer?.parentElement;
  if (drawer === null || body == null || typeof ResizeObserver === 'undefined') return;
  let row: HTMLElement | null = null;
  const measure = (): void => {
    const pin = row?.getBoundingClientRect().height ?? 0;
    const screen = row?.closest('.docs-screen');
    // The Sheet body is the viewport; the screen's trailing padding also follows the frame at the end of its scroll.
    const bottom = parseFloat(getComputedStyle(body).paddingBlockEnd)
      + (screen == null ? 0 : parseFloat(getComputedStyle(screen).paddingBlockEnd));
    body.style.setProperty('--docs-drawer-pin-height', `${pin}px`);
    body.style.setProperty('--docs-drawer-reader-room', `${body.clientHeight - pin - bottom}px`);
  };
  const resized = new ResizeObserver(measure);
  resized.observe(body);
  const bind = (): void => {
    const next = drawer.querySelector<HTMLElement>(':scope > .docs-screen > .docs-head > :first-child, :scope > .docs-drawer-bar');
    if (row === next) return;
    if (row !== null) resized.unobserve(row);
    row = next;
    if (row !== null) resized.observe(row, { box: 'border-box' });
    measure();
  };
  const changed = new MutationObserver(bind);
  bind();
  changed.observe(drawer, { childList: true, subtree: true });
  return () => {
    changed.disconnect();
    resized.disconnect();
    body.style.removeProperty('--docs-drawer-pin-height');
    body.style.removeProperty('--docs-drawer-reader-room');
  };
}

export function DocsDrawer(p: {
  open: DocsDrawerOpen | null;
  /** Sign-in lost: NO Sheet is rendered (unmounted, no exit animation); this component, its host and its stop stay mounted. */
  suspended: boolean;
  onClose(): void;
  /** A follow to an address that is not a Docs page (the drawer host's `onLeave`). */
  onLeave(href: string): void;
  fallbackFocus: () => HTMLElement | null;
  /** Test seam: see `DocsDrawerTestSeam`. */
  testSeam?: DocsDrawerTestSeam;
}): ReactNode {
  const { open, ...rest } = p;
  if (open === null) return null;
  return <Opening key={open.token} open={open} {...rest} />;
}

function Opening(p: {
  open: DocsDrawerOpen; suspended: boolean; onClose(): void; onLeave(href: string): void; fallbackFocus: () => HTMLElement | null;
  testSeam?: DocsDrawerTestSeam;
}): ReactNode {
  const [first] = useState(() => splitHref(p.open.href));
  const dh = useDrawerDocsHost({ open: first, onLeave: p.onLeave });
  // ONE DRAWER, REUSED (spec A3): a later opening under the same token is a new `open` object; its document is shown here, as a
  // follow inside the drawer (no browser history), and the opener stays the first one (`useSessionDocsDrawer` keeps it).
  const seen = useRef(p.open);
  useEffect(() => {
    if (seen.current === p.open) return;
    seen.current = p.open;
    dh.host.follow(p.open.href);
  }, [p.open, dh.host]);
  // The element focused when this opening mounted: the give-back's second choice. Read in the mount's effect, not its render:
  // a command run from a sheet (the session menu's Docs item) closes that sheet in the same commit, and the sheet gives the
  // focus back to its own opener in its effect's cleanup, which runs before this effect, so the element read here is the
  // one that stays (the menu's button), never the menu item that is about to leave. The palette runs the command and closes in
  // the same handler, one batched commit, but its layer leaves later and its own give-back waits on a timeout, so the element
  // read here is its own input, which then leaves, and the close falls back to the session's region (`fallbackFocus`, spec 6.3).
  const mountedFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const a = document.activeElement;
    mountedFocus.current = a instanceof HTMLElement && a !== document.body ? a : null;
  }, []);
  const inset = useKeyboardInset({ active: !p.suspended });
  const [height, setHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const read = (): void => { setHeight(window.innerHeight); };
    window.addEventListener('resize', read);
    return () => { window.removeEventListener('resize', read); };
  }, []);
  const restAllowed = !restTooShort(height, inset);
  // The opening's stop reads the keyboard's inset now: the hook's own value is 0 until its effect has run.
  const [stop, setStop] = useState<'rest' | 'expanded'>(() => (restTooShort(window.innerHeight, keyboardInsetNow()) ? 'expanded' : 'rest'));
  // Read by the Sheet's give-back at close AND at unmount, from the latest render: written here, before the commit that
  // unmounts the Sheet, so a suspension is already in it.
  const live = useRef({ suspended: p.suspended, opener: p.open.opener, fallback: p.fallbackFocus });
  live.current = { suspended: p.suspended, opener: p.open.opener, fallback: p.fallbackFocus };
  const returnFocus = (): HTMLElement | 'nothing' | null => {
    const now = live.current;
    if (now.suspended) return 'nothing';
    if (now.opener !== null && now.opener.isConnected) return now.opener;
    const atOpen = mountedFocus.current;
    if (atOpen !== null && atOpen.isConnected) return atOpen;
    return now.fallback();
  };

  // Raised on each step of Previous: the screen then opens the entry stepped back to at the place it holds (D-9236's Previous).
  const [arrival, setArrival] = useState(0);

  const address = dh.address.path + dh.address.search;
  // The screen's `programmePageOf` answer, with the address it was given for: the dialog's name reads it only while that address
  // shows. The bar is the caller's (`bar: 'caller'`), so `drawerTitle` names the dialog for assistive technology alone; line one
  // draws the folder as written, the last crumb (review 5055 F1, A2).
  const [programmePage, setProgrammePage] = useState<{ readonly at: string; readonly answer: ProgrammePage | null } | null>(null);
  const compact = useMediaQuery(DOCS_COMPACT_QUERY);
  // THE DRAWER'S BAR (native Docs reader wave 93, D-9286): Previous, Expand or Collapse and Close, which the head draws in its
  // first row (`drawerBar.tsx`). PREVIOUS (spec 2026-11-30, Waiting on you item 2; D-9236, whose residual this closes): one step
  // back through the documents opened in this drawer, in memory, never the browser's history, offered only when there is one.
  // When it leaves with the focus on it, the dialog's own focus scope moves the focus to the panel (measured), so it stays in the
  // drawer. While there is history left, a Previous pressed with the focus on it keeps the focus (review 4866 F5): below 600 px
  // the head is drawn again for the page it steps to, so the arrival it pressed for is kept, and the Previous drawn for that
  // arrival takes the focus as it mounts (`DrawerBarLead`).
  // THE ASK LAPSES (wave 122, D-9506): at the first follow to another address, and at the first focusin on the page that lands
  // anywhere but Previous or the panel (the panel is where the focus rests while the head is drawn anew). Otherwise a later
  // Previous drawn for the same step takes the focus again: below 600 px after a link followed, and after a resize down across
  // 600 px (measured). A click into the reader frame gives the page no focusin, and a click on ordinary text of the panel focuses
  // the panel, so neither lapses it; a click on a heading or note the drawer makes focusable by script (tabIndex -1) focuses
  // that element and lapses it, and a Tab away and back lapses it for good. Those gaps are
  // `close-fu-drawer-previous-focus-ask-gaps`. From 600 px up Previous is not drawn again for the page, and a follow moves no
  // focus: one that reaches the page before it hears the frame took the focus leaves it on Previous, as on main (measured).
  // `at` is the address the step showed, read in the first render of its arrival, where the step and the count land together.
  const [previousFocusAt, setPreviousFocusAt] = useState<{ readonly arrival: number; readonly at: string | null } | null>(null);
  let focusAsk = previousFocusAt;
  if (focusAsk !== null && focusAsk.arrival === arrival && focusAsk.at === null) {
    focusAsk = { arrival, at: address };
    setPreviousFocusAt(focusAsk);
  } else if (focusAsk !== null && (focusAsk.arrival !== arrival || focusAsk.at !== address)) {
    focusAsk = null;
    setPreviousFocusAt(null);
  }
  const asking = focusAsk !== null;
  useEffect(() => {
    if (!asking) return undefined;
    const landed = (e: FocusEvent): void => {
      const t = e.target;
      if (t instanceof Element && (t.closest('.docs-drawer-previous') !== null || t.matches('[data-sheet-stops]'))) return;
      setPreviousFocusAt(null);
    };
    document.addEventListener('focusin', landed);
    return () => { document.removeEventListener('focusin', landed); };
  }, [asking]);
  const restShown = restAllowed ? stop : 'expanded';
  const bar: DrawerBar = {
    previous: dh.canGoBack ? () => {
      const held = document.activeElement instanceof HTMLElement && document.activeElement.closest('.docs-drawer-previous') !== null;
      dh.goBack();
      setArrival(arrival + 1);
      setPreviousFocusAt(held ? { arrival: arrival + 1, at: null } : null);
    } : null,
    previousFocus: asking,
    stop: restAllowed ? { at: restShown, toggle: () => { setStop(restShown === 'rest' ? 'expanded' : 'rest'); } } : null,
    close: p.onClose,
    compact,
  };
  return (
    <>
      {!p.suspended && (
        <Sheet
          open
          onClose={p.onClose}
          title={drawerTitle(address, programmePage?.at === address ? programmePage.answer : null)}
          // Escape closes an open figure first (spec 6.1); with none open the Sheet closes as usual.
          onEscapeKeyDown={(e) => {
            if (!dh.figureOpen()) return;
            e.preventDefault();
            dh.closeFigure();
          }}
          stops={{
            stop: restShown,
            onStop: setStop,
            restAllowed,
            labels: { expand: DRAWER_WORDS.expand, collapse: DRAWER_WORDS.collapse, close: DRAWER_WORDS.close },
            returnFocus,
            keyboardInset: inset,
            bar: 'caller',
          }}
        >
          <div className="docs-drawer" data-docs-drawer="" ref={watchDrawerPin}>
            <DrawerBarContext value={bar}>
              {drawerBarHome(address) === 'drawer' && (
                // An address the reader refuses draws no head, so the bar is a row of the drawer's own (`drawerBarHome`).
                <div className="docs-drawer-bar">
                  <DrawerBarLead />
                  <DrawerBarTail />
                </div>
              )}
              <DocsHostContext value={dh.host}>
                <DocsScreen
                  surface="drawer" path={dh.address.path} search={dh.address.search} arrival={arrival}
                  onProgrammePage={(answer, at) => { setProgrammePage({ at, answer }); }} {...p.testSeam}
                />
              </DocsHostContext>
            </DrawerBarContext>
          </div>
        </Sheet>
      )}
    </>
  );
}
