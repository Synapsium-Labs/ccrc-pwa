// The drawer entry's decider (session drawer wave 2, Task 2.3; spec 2026-11-30-docs-session-drawer-design.md section 6.4).
//
// PURE (L1): two tokens in, one word out. No React, no DOM, no `location`, no `history`. Opening the Docs drawer adds
// exactly one browser history entry, the drawer entry: an entry at the session's own address whose state carries one
// key, `docsDrawer`, holding a token minted for that opening (`router.ts#pushHereWith` writes it). The session screen
// subscribes through `onPop` and, after each router pop, asks this decider what the entry now shown means. It reads the
// TOKENS only and never the address: `navigate` pushes even when the address does not change, so the session can stand
// on several entries with one address, and Back from the drawer entry must close the drawer whatever lies beneath.
//
// `shown` is the token the entry now shown carries (`drawerTokenOf(history.state)`); `open` is the token of the drawer
// open now, or null when it is closed (the screen's ref, never React state: the push's own synthetic pop runs before
// React commits the open). A suspended drawer keeps its token, so it counts as open.
//
//   shown is this opening's token, open     -> 'stay'      nothing to do (its own synthetic pop, or a Forward back onto it)
//   shown none, drawer open                 -> 'close'     close without a history call: Back already left the entry
//   shown a token, drawer closed or another -> 'step-off'  one `history.back()`: a dead drawer entry (Forward, a reload)
//   shown none, drawer closed               -> 'nothing'
/** The key of a history entry's state that holds the drawer entry's token. */
export const DRAWER_ENTRY_KEY = 'docsDrawer';

/** What the session screen does after a router pop. */
export type DrawerEntryAnswer = 'stay' | 'close' | 'step-off' | 'nothing';

/** The drawer token a history state carries: the string under `DRAWER_ENTRY_KEY` of an object state (an array is no
 *  object here, as the dispatcher and the push read it), and null for anything else, an empty string included. */
export function drawerTokenOf(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || Array.isArray(state)) return null;
  const v = (state as Record<string, unknown>)[DRAWER_ENTRY_KEY];
  return typeof v === 'string' && v !== '' ? v : null;
}

/** What the entry now shown means to the screen (spec 6.4's table). The address is never an input. */
export function drawerEntryOnPop(o: { readonly shown: string | null; readonly open: string | null }): DrawerEntryAnswer {
  if (o.shown === null) return o.open === null ? 'nothing' : 'close';
  return o.open !== null && o.shown === o.open ? 'stay' : 'step-off';
}
