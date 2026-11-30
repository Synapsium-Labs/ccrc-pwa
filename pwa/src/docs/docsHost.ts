// The Docs host (the session document drawer, spec 2026-11-30 4.2): the port through which the Docs screen and its reader read
// the address they show and write the history they move through. It is the browser's Location and History and nothing else,
// declared here by its consumer, the reader. Ring L4 delivery: a type and a React context, as `explicitPlace.ts` is; it imports
// no adapter.
//
// Two hosts answer it. The page's is the browser adapter (`browserDocsHost.ts`, build wave 1), which forwards to the functions
// the reader called before the seam, so the page's behaviour does not move. The drawer's (build wave 2) keeps its addresses in
// memory and never reaches the browser's history. One implementation for one wave: this is a port at an edge, so it lands with
// the browser adapter alone, and the drawer's adapter lands with the drawer that uses it.
//
// `DocsScreen` reads the context (none above it means the browser adapter) and provides the host it resolved to everything it
// renders, so a reader part never chooses an adapter; `useFollowLink` reads the same context.
import { createContext } from 'react';
import type { Places, startPlaces } from './reader/places';

export interface DocsHost {
  /** The address shown: the path and search, no fragment. */
  here(): string;
  /** The fragment the screen was opened with, as it would follow `#`, or `null` for none. */
  incomingFragment(): string | null;
  /** Moves to `href`: a new entry, or with `replace` the current one rewritten. With `from`, only while the address is still
   *  that one (`navigate`'s guard). */
  follow(href: string, o?: { readonly replace?: boolean; readonly from?: string }): void;
  /** Steps to the previous entry. */
  back(): void;
  /** Rewrites the current entry's fragment to `#id`, with no move. */
  writeFragment(id: string): void;
  /** The current entry's own record (no keys for none). */
  entryState(): Readonly<Record<string, unknown>>;
  /** Merges `patch` into the current entry's record, keeping its other keys and its address. */
  setEntryState(patch: Readonly<Record<string, unknown>>): void;
  /** Calls `listener` on every move through the entries; answers the unsubscribe. */
  onMove(listener: () => void): () => void;
  /** Starts one reader body's visit of its places (`places.ts`'s input and answer). */
  openVisit(o: Parameters<typeof startPlaces>[0]): Places;
}

/** The host provided to a Docs screen's tree. `null`, the default, has one meaning: none is provided, so the browser adapter. */
export const DocsHostContext = createContext<DocsHost | null>(null);
