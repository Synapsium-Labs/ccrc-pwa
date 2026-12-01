// The Docs host's browser adapter (the session document drawer, spec 2026-11-30 4.2, build wave 1): the page's host. Every
// member forwards to the function the Docs reader called before the seam, with the same arguments, so the page's behaviour does
// not move, and it narrows nothing it receives (`follow` passes its options on exactly as given). Ring L4 delivery: it names
// `location` and `history` and decides nothing.
import { useContext } from 'react';
import { onPop } from '../lib/popstate';
import { navigate, replaceFragment } from '../lib/router';
import { DocsHostContext, type DocsHost } from './docsHost';
import { startPlaces } from './reader/places';

const NO_KEYS: Readonly<Record<string, unknown>> = Object.freeze({});

export const BROWSER_DOCS_HOST: DocsHost = {
  here: () => location.pathname + location.search,
  // A fragment is never empty here: a lone `#` reads as no fragment, as the screen's `location.hash.length > 1` had it.
  incomingFragment: () => (location.hash.length > 1 ? location.hash.slice(1) : null),
  follow: (href, o) => { if (o === undefined) navigate(href); else navigate(href, o); },
  back: () => { history.back(); },
  writeFragment: (id) => { replaceFragment(id); },
  entryState: () => {
    const s: unknown = history.state;
    return typeof s === 'object' && s !== null ? (s as Readonly<Record<string, unknown>>) : NO_KEYS;
  },
  setEntryState: (patch) => { history.replaceState({ ...(history.state as object | null), ...patch }, ''); },
  onMove: (listener) => onPop(listener),
  openVisit: (o) => startPlaces(o),
};

/** The host of the tree this is rendered in: the one provided, or the browser adapter where none is. */
export function useDocsHost(): DocsHost {
  return useContext(DocsHostContext) ?? BROWSER_DOCS_HOST;
}
