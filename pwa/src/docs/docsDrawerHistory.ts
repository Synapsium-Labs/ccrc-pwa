// The session drawer's own addresses, kept in memory (session drawer wave 2, Task 2.1; spec 4.5). Ring L1 policy: pure.
// It names no React, no DOM and no browser global (`location`, `history`, `window`), imports nothing, and every function
// returns new objects and never writes to its input, so each rule is a case in a test. The drawer adapter (L4) holds one
// `DrawerHistory` per opening and asks this module for every move; these entries are never browser history.
//
// The list is a sequence of entries (`address`, `fragment`, and a `state` record the Docs screen writes back: the day
// filter's mark, the mockup's origin) and an index into it. A follow pushes a new entry with an empty state after the index and drops every
// entry after it; a replace rewrites the current entry in place (address and fragment set, state reset, as a browser
// replace with no state would); `from` guards a follow against a stale caller, so a follow that names an address other
// than the current one changes nothing and answers the same object. Back steps the index down one and keeps the entries,
// so a later follow drops the forward ones; at the first entry it answers `null`. At most `DRAWER_ENTRIES_MAX` entries are
// held: a push past it drops the oldest, and the index stays on the new last entry. The fragment and state writes touch
// the current entry only.

export interface DrawerEntry {
  readonly address: string;
  readonly fragment: string | null;
  readonly state: Readonly<Record<string, unknown>>;
}

export interface DrawerHistory {
  readonly entries: readonly DrawerEntry[];
  readonly index: number;
}

/** The most entries one opening holds; a push past it drops the oldest. */
export const DRAWER_ENTRIES_MAX = 50;

/** A new opening: one entry at the link's address. */
export function drawerOpen(address: string, fragment: string | null): DrawerHistory {
  return { entries: [{ address, fragment, state: {} }], index: 0 };
}

/** The entry the drawer shows now. Every function here keeps the list non-empty and the index inside it. */
export const drawerHere = (h: DrawerHistory): DrawerEntry => h.entries[h.index] as DrawerEntry;

/** Follows to an address: a push (dropping the forward entries), or with `replace` a rewrite of the current entry. When
 *  `from` is given and is not the current entry's address, nothing changes and the same object comes back. */
export function drawerFollow(
  h: DrawerHistory,
  address: string,
  fragment: string | null,
  o: { readonly replace?: boolean; readonly from?: string } = {},
): DrawerHistory {
  if (o.from !== undefined && o.from !== drawerHere(h).address) return h;
  const entry: DrawerEntry = { address, fragment, state: {} };
  if (o.replace === true) {
    return { entries: h.entries.map((e, i) => (i === h.index ? entry : e)), index: h.index };
  }
  const kept = [...h.entries.slice(0, h.index + 1), entry];
  const entries = kept.length > DRAWER_ENTRIES_MAX ? kept.slice(kept.length - DRAWER_ENTRIES_MAX) : kept;
  return { entries, index: entries.length - 1 };
}

/** One step back, the entries kept; `null` at the first entry. */
export function drawerBack(h: DrawerHistory): DrawerHistory | null {
  return h.index > 0 ? { entries: [...h.entries], index: h.index - 1 } : null;
}

/** Sets the current entry's fragment. */
export function drawerSetFragment(h: DrawerHistory, fragment: string | null): DrawerHistory {
  return withHere(h, (e) => ({ ...e, fragment }));
}

/** Merges a patch over the current entry's state, keeping its other keys. */
export function drawerSetState(h: DrawerHistory, patch: Readonly<Record<string, unknown>>): DrawerHistory {
  return withHere(h, (e) => ({ ...e, state: { ...e.state, ...patch } }));
}

function withHere(h: DrawerHistory, f: (e: DrawerEntry) => DrawerEntry): DrawerHistory {
  return { entries: h.entries.map((e, i) => (i === h.index ? f(e) : e)), index: h.index };
}
