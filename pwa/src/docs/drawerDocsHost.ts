// The Docs host's drawer adapter (the session document drawer, spec 2026-11-30 4.2, 4.4 and 4.5, build wave 2, Task 2.2): the
// host the drawer provides to the Docs screen it holds. Its addresses are kept in memory, one `DrawerHistory`
// (`docsDrawerHistory.ts`, the pure L1 list) per opening, and it never reaches the browser's history: it calls no `navigate`,
// no `replaceFragment`, no `history` function, no place host and no `startPlaces`, and names no `location`, `history` or
// `window`. A visit (`openVisit`) pushes nothing and registers nothing: the figure's open state is a flag here, closed by the
// mount the visit kept. Ring L4 delivery: a React hook, which decides nothing the list does not decide.
//
// IDENTITY. The returned `host` is ONE object for the life of the mount, whatever follows and renders happen: the Docs screen's
// redirect, visit and day-filter effects list the host as a dependency, so a new object per render would re-run them. The
// current list lives in a ref, written synchronously inside each member (a call right after a `follow` already reads the new
// address), and a counter in state re-renders the hook's owner when an address moves, so `address` and `canGoBack` follow it.
// `goBack`, `figureOpen` and `closeFigure` are as stable. `onLeave` is read when it is called, so a later render's function
// answers. One opening per mount: `open` is read once.
import { useReducer, useRef } from 'react';
import { isDocsHref } from '../lib/docTab';
import {
  drawerBack, drawerFollow, drawerHere, drawerOpen, drawerSetFragment, drawerSetState, type DrawerHistory,
} from './docsDrawerHistory';
import type { DocsHost } from './docsHost';

export interface DrawerDocsHostOptions {
  /** The opening: read once, at mount. */
  readonly open: { readonly address: string; readonly fragment: string | null };
  /** Called with the href of a follow that is not a Docs page; nothing else changes then. */
  onLeave(href: string): void;
}

export interface DrawerDocsHost {
  readonly host: DocsHost;
  /** The current entry's address, split for the Docs screen's props. */
  readonly address: { readonly path: string; readonly search: string };
  /** More than one entry stands behind the index. */
  readonly canGoBack: boolean;
  /** A step back, as `host.back()`. */
  goBack(): void;
  /** Whether the reader reported a full-screen figure open and nothing has closed it. */
  figureOpen(): boolean;
  /** Closes the figure through the kept mount, and clears the flag. */
  closeFigure(): void;
}

type Mount = Parameters<ReturnType<DocsHost['openVisit']>['host']>[0];
const NO_KEYS: Readonly<Record<string, unknown>> = Object.freeze({});

/** An in-app href split at its first `#`: the address (path and search) and the fragment, `null` when absent or empty. The
 *  one splitter of a drawer href: the drawer's opening reads it too (`DocsDrawer.tsx`). */
export function splitHref(href: string): { readonly address: string; readonly fragment: string | null } {
  const cut = href.indexOf('#');
  if (cut < 0) return { address: href, fragment: null };
  const fragment = href.slice(cut + 1);
  return { address: href.slice(0, cut), fragment: fragment === '' ? null : fragment };
}

/** An address split at its `?` (kept in `search`), or `''` for none. */
function splitAddress(address: string): { readonly path: string; readonly search: string } {
  const cut = address.indexOf('?');
  return cut < 0 ? { path: address, search: '' } : { path: address.slice(0, cut), search: address.slice(cut) };
}

interface Core {
  readonly host: DocsHost;
  readonly goBack: () => void;
  readonly figureOpen: () => boolean;
  readonly closeFigure: () => void;
  readonly history: () => DrawerHistory;
}

export function useDrawerDocsHost(o: DrawerDocsHostOptions): DrawerDocsHost {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const onLeave = useRef(o.onLeave);
  onLeave.current = o.onLeave;
  const core = useRef<Core | null>(null);
  if (core.current === null) core.current = buildCore(drawerOpen(o.open.address, o.open.fragment), onLeave, rerender);
  const c = core.current;
  const h = c.history();
  return { host: c.host, address: splitAddress(drawerHere(h).address), canGoBack: h.index > 0, goBack: c.goBack, figureOpen: c.figureOpen, closeFigure: c.closeFigure };
}

function buildCore(opened: DrawerHistory, onLeave: { readonly current: (href: string) => void }, rerender: () => void): Core {
  let h = opened;
  let figure = false;
  let kept: Mount = null;
  let keptBy: object | null = null;
  const listeners = new Set<() => void>();
  const moved = (): void => {
    rerender();
    for (const l of [...listeners]) l();
  };

  const back = (): void => {
    const next = drawerBack(h);
    if (next === null) return;
    h = next;
    moved();
  };

  const host: DocsHost = {
    here: () => drawerHere(h).address,
    incomingFragment: () => drawerHere(h).fragment,
    follow(href, opts) {
      const { address, fragment } = splitHref(href);
      const cut = address.search(/[?#]/);
      if (!isDocsHref(cut < 0 ? address : address.slice(0, cut))) {
        onLeave.current(href);
        return;
      }
      const next = drawerFollow(h, address, fragment, {
        ...(opts?.replace === undefined ? {} : { replace: opts.replace }),
        ...(opts?.from === undefined ? {} : { from: opts.from }),
      });
      if (next === h) return;
      h = next;
      moved();
    },
    back,
    writeFragment(id) { h = drawerSetFragment(h, id); },
    entryState: () => (Object.keys(drawerHere(h).state).length === 0 ? NO_KEYS : drawerHere(h).state),
    setEntryState(patch) { h = drawerSetState(h, patch); },
    onMove(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    openVisit(input) {
      // Each visit forgets only the mount it kept itself, as the page's visit unregisters only its own host: a late `end()` of
      // the document before never drops the mount the next document's visit has kept.
      const visit = {};
      return {
        onPlace(kind) { figure = kind === 'overlay'; },
        onHash(id, entry) {
          if (entry?.push === true) {
            input.onExplicit?.(entry.inGrammar ? id : null);
            if (entry.inGrammar) h = drawerSetFragment(h, id);
            return;
          }
          h = drawerSetFragment(h, id);
        },
        host(mount) {
          kept = mount;
          keptBy = visit;
          figure = false;
        },
        end() {
          if (keptBy !== null && keptBy !== visit) return;
          kept = null;
          keptBy = null;
          figure = false;
        },
      };
    },
  };

  return {
    host,
    goBack: back,
    figureOpen: () => figure,
    closeFigure() {
      kept?.closeOverlay?.();
      figure = false;
    },
    history: () => h,
  };
}
