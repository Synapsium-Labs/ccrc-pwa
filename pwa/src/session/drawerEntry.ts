// The drawer entry's decider (session drawer wave 2, Task 2.3; spec 2026-11-30-docs-session-drawer-design.md section 6.4).
//
// PURE (L1): two tokens in (and, for a pop, whether it is the push's own), one word out. No React, no DOM, no `location`, no
// `history`. Opening the Docs drawer adds exactly one browser history entry, the drawer entry: an entry at the session's
// own address whose state carries one key, `docsDrawer`, holding a token minted for that opening (`router.ts#pushHereWith`
// writes it). The session screen subscribes through `onPop` and, after each router pop, asks this decider what the entry
// now shown means. It reads the TOKENS only and never the address: `navigate` pushes even when the address does not change, so the session can stand
// on several entries with one address, and Back from the drawer entry must close the drawer whatever lies beneath.
//
// `shown` is the token the entry now shown carries (`drawerTokenOf(history.state)`); `open` is the token of the drawer
// open now, or null when it is closed (the screen's ref, never React state: the push's own synthetic pop runs before
// React commits the open). A suspended drawer keeps its token, so it counts as open. `own` says the pop is the push's own
// synthetic pop, heard while the push is still running.
//
//   the push's own pop                      -> 'stay'      whatever is shown: a push that returned without writing an entry
//                                                          shows the session's own entry, and the drawer still opens
//   shown is this opening's token, open     -> 'stay'      nothing to do (a Forward back onto it)
//   shown none, drawer open                 -> 'close'     close without a history call: Back already left the entry
//   shown a token, drawer closed or another -> 'step-off'  one `history.back()`: a dead drawer entry (Forward, a reload)
//   shown none, drawer closed               -> 'nothing'
//
// A close or a leave asks the same two tokens whether the entry now shown is the open drawer's own (`drawerEntryOnLeave`). A
// browser may refuse the push, by throwing (a SecurityError) or by returning without writing an entry (no browser this was
// measured on does; the shape is answered all the same): the drawer then opens with no entry, the session's own entry stays
// on top, and stepping Back or replacing would act on THAT entry. So the answer is read from the entry itself, after the
// push, never from the push call returning (it can throw after the entry was written):
//
//   shown is the open drawer's token -> 'back'  (a close: one `history.back()`) / 'replace' (a leave)
//   anything else                    -> 'none'  (a close: no history call)      / 'push'    (a leave)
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
export function drawerEntryOnPop(o: {
  readonly shown: string | null; readonly open: string | null; readonly own?: boolean;
}): DrawerEntryAnswer {
  if (o.own === true) return 'stay';
  if (o.shown === null) return o.open === null ? 'nothing' : 'close';
  return o.open !== null && o.shown === o.open ? 'stay' : 'step-off';
}

/** How a leave from the open drawer moves the tab, and whether a close steps Back: the entry now shown is the open drawer's
 *  own (`replace`; a close steps back) or it is not (`push`; a close makes no history call). */
export type DrawerLeaveAnswer = 'replace' | 'push';

/** Whether the entry now shown is the open drawer's own (the table above): read from its token, never from the push call. */
export function drawerEntryOnLeave(o: { readonly shown: string | null; readonly open: string | null }): DrawerLeaveAnswer {
  return o.open !== null && o.shown === o.open ? 'replace' : 'push';
}

/** What a close does to history: one step back off the drawer's own entry, or nothing when no entry of its own is on top. */
export function drawerEntryOnClose(o: { readonly shown: string | null; readonly open: string | null }): 'back' | 'none' {
  return drawerEntryOnLeave(o) === 'replace' ? 'back' : 'none';
}
