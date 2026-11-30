// The Docs tab (desktop polish wave 174): a browser tab whose first page is a Docs address draws the Docs reader alone, so a
// document can be read in a window of its own beside the sessions. Pure (ring L1): no store, no DOM, no clock.
//
// WHAT A DOCS TAB IS (`isDocsTab`, the one definition). A tab is one of two kinds: the console, or a Docs tab, which draws
// the reader alone. What a tab is comes from its history alone, never from its width (fix round 2, R2): it is a Docs tab
// while it shows a Docs page and has shown only Docs pages, so a document that a tab loads first, at any width, stays a
// Docs tab however its window is resized, and a console that shows a document in the app stays the console, as on main.
// Its history survives a reload of the tab (`tabMark.ts` keeps "this tab has been the console" in the tab's own store).
// The kind only ever falls: a Docs tab that moves to a console page is the console for good.
//
// NO LINK OPENS A BROWSER TAB BY THIS FILE'S RULE, because there is no such rule. An ordinary in-app link, to a document or
// to a console page, from the console or from a Docs tab, at any width, is an anchor with a real address whose plain click
// moves THIS tab (`useTabLink`) and whose modified or middle click is the browser's; a command or a button that moves is
// `navigate` (`useFollowLink`), both in `useTabLink.ts`. Neither reads the width or the tab's kind. The tab's kind reaches
// the shell from `App`, which asks `isDocsTab`, and decides only what the tab draws.
import { ROUTES, matchRoute } from './routes';

/** The console's root, the address a Docs tab's link back moves to: the route table's home row. */
export const CONSOLE_ROOT: string = ROUTES.find((r) => r.id === 'home')!.path!;

/** What a link that opens a new browser tab adds to its accessible name, so a screen reader hears where it goes. No ordinary
 *  Docs link uses it: it is for an explicit "open in a new tab" action, which names itself so. */
export const NEW_TAB_WORDS = ', opens in a new tab';

/** The path half of an in-app address: everything before its `?` or `#`. */
function pathOf(href: string): string {
  const cut = href.search(/[?#]/);
  return cut < 0 ? href : href.slice(0, cut);
}

/** Whether `href`, an in-app address (a path, with an optional `?search` and `#fragment`), is a page of the Docs route.
 *  Anything that is not a path from the root (an outside URL, a protocol-relative one, a fragment alone) is not: the
 *  route's own pattern refuses it. */
export function isDocsHref(href: string): boolean {
  return matchRoute(pathOf(href))?.route.id === 'docs';
}

/** Whether the tab showing `path` is a Docs tab, given whether it has shown only Docs pages before this one
 *  (`docsSoFar`): it is exactly when this page is a Docs page too. It is also the fold `App` keeps over every page its tab
 *  shows, starting at the first page from what the tab was before its load (`wasConsoleTab`): once false, it stays false. */
export function isDocsTab(path: string, docsSoFar: boolean): boolean {
  return docsSoFar && isDocsHref(path);
}
