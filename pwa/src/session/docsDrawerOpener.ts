// The session's Docs drawer opener (the session document drawer, spec 2026-11-30 §3.2, build wave 2): the one context a
// session screen provides around everything it renders, its flows' sheets included, so a link can open a Docs address in the
// drawer instead of moving the tab. Ring L4 delivery: a type and a React context, as `docs/docsHost.ts` is.
//
// Today one hook consults it: `lib/useTabLink.ts`'s `useTabLink`, which asks a Docs host above it first (inside the drawer a
// link follows in the drawer), then this opener, then today's move. `useFollowLink` and the session's commands do not consult
// it yet; that is wave 3's (plan Task 3.2). `null`, the default, has one meaning: no session screen is above, so a link moves
// the tab as it always has (a fleet action, a run screen, the Docs page).
import { createContext } from 'react';

/** Opens the drawer at `href` (a Docs address); `opener` is the element activated, for focus at close (spec §6.3), or
 *  `null` when none was (a command). */
export type DocsDrawerOpener = (href: string, opener: HTMLElement | null) => void;

/** The opener a session screen provides. `null`, the default: none, so links move the tab. */
export const DocsDrawerOpenerContext = createContext<DocsDrawerOpener | null>(null);
