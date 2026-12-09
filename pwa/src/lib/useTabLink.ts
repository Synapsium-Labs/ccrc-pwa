// An in-app link's behaviour (desktop polish wave 174 drew a tab of its own for a document at a desk; the operator removed
// that, so a Docs link is an ordinary link now). Ring L4: these hooks act and decide nothing, and neither reads the width.
//
// An in-app link is an anchor with a real address and `inAppClick`: a plain click moves THIS tab within the app, and a
// modified or middle click is left to the browser, so its own new tab, copy link and context menu work on it as on any link.
// That is the same for a Docs address and a console address, in the console and in a Docs tab, at a desk and below it. A
// control that is not an anchor (a command, a button) moves through `useFollowLink`: the Docs host's follow when a Docs host is
// provided above it (`docs/docsHost.ts`, the session drawer spec 2026-11-30 3.2), else `navigate`. Inside a session screen a
// plain click on a Docs address, and a command's move to one, opens the session's Docs drawer instead
// (`session/docsDrawerOpener.ts`); a Docs host above the link or the command wins over it, so a move inside the drawer
// follows in the drawer.
import { createContext, useCallback, useContext } from 'react';
import type { MouseEvent } from 'react';
import { DocsHostContext } from '../docs/docsHost';
import { inAppClick } from '../fleet/settingsText';
import { DocsDrawerOpenerContext } from '../session/docsDrawerOpener';
import { isDocsHref } from './docTab';
import { isPlainClick } from './plainClick';
import { navigate } from './router';

/** Whether this tree is drawn in a Docs tab (`isDocsTab`). `App` provides it; the render fallback reads it, and the Docs
 *  screen, which offers Open in browser only in the console's tab. No link reads it, since a link behaves the same in either
 *  kind of tab. Outside its provider the answer is the console's, `false`. */
export const DocsTabContext = createContext(false);

/** The props an in-app anchor spreads: its address and the click that keeps a plain click in the app. */
export interface TabLinkProps {
  readonly href: string;
  readonly onClick: (e: MouseEvent<HTMLAnchorElement>) => void;
}

/** A function from an in-app address to its anchor's props. One hook call serves every link a component draws, a list's
 *  included. A plain click (`isPlainClick`), in this order (the session drawer spec 2026-11-30 §3.2):
 *  1. under a Docs host (inside the drawer), follows in that host;
 *  2. else, under the session's drawer opener and for a Docs address, opens the drawer there, handing over the anchor for focus;
 *  3. else moves this tab (`inAppClick`), as it always has.
 *  A modified, middle or other-button click is the browser's on every arm. */
export function useTabLink(): (href: string) => TabLinkProps {
  const host = useContext(DocsHostContext);
  const opener = useContext(DocsDrawerOpenerContext);
  return useCallback((href: string): TabLinkProps => {
    if (host !== null) {
      return { href, onClick: (e) => { if (!isPlainClick(e)) return; e.preventDefault(); host.follow(href); } };
    }
    if (opener !== null && isDocsHref(href)) {
      return { href, onClick: (e) => { if (!isPlainClick(e)) return; e.preventDefault(); opener(href, e.currentTarget); } };
    }
    return { href, onClick: inAppClick(href) };
  }, [host, opener]);
}

/** A move from a control that is not an anchor (a command the palette, a bar door or a key runs, a menu command, a
 *  button), in the same order as `useTabLink` (the session drawer spec 2026-11-30 §3.2, rows L5, L6 and L6b):
 *  1. under a Docs host (inside the drawer, or on the Docs page), follows in that host;
 *  2. else, under the session's drawer opener and for a Docs address, opens the drawer there, handing over no element (a
 *     command has none: the drawer gives the focus back to the element focused when it opened, spec §6.3);
 *  3. else `navigate(href)`, in this tab. */
export function useFollowLink(): (href: string) => void {
  const host = useContext(DocsHostContext);
  const opener = useContext(DocsDrawerOpenerContext);
  return useCallback((href: string): void => {
    if (host !== null) host.follow(href);
    else if (opener !== null && isDocsHref(href)) opener(href, null);
    else navigate(href);
  }, [host, opener]);
}
