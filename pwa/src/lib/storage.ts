// The PWA's ONE storage port (D-7190; W7 Task C7l; ARCH-75 #810, spec K14): every per-device value the PWA keeps (the
// skin, the theme, the fleet's folds, the seen acks, the notify watermark, the drawer's view, the strip's fold, the
// overview card's section folds, …) is read, written and removed here and nowhere else. A lib adapter by `pwaRing` (L3: it names
// the browser's storage). It moves WHERE the access lives, never what is stored: each owner keeps its own key and its
// own value, byte for byte, so a device keeps every remembered choice across the deploy.
//
// EVERY ACCESS IS GUARDED. Storage throws in a private window, in previews and thumbnail capture, under a full quota
// and when a policy blocks it, sometimes on merely being named. A guarded read that fails answers `null` ("nothing
// stored"), and a guarded write or remove that fails changes nothing and answers `false`, so an owner that must tell
// a refused write apart (the page then holds the choice) can. An owner that must tell "the read threw" from "nothing
// is stored" passes its own answer for the first (`readKey(key, from, UNREADABLE)`).
//
// ALWAYS VIA `window.` — Node 22+ ships an experimental bare `localStorage` global that shadows jsdom's working one
// under vitest (the idiom `fleet/foldState.ts` and `fleet/stripExpanded.ts` carried before this port).
//
// INJECTABLE: every function takes the store as a getter (`from`), so a test can hand it one that throws, or the
// in-memory instance below; production passes nothing and gets the page's.
//
// enumerablePageStorage hands the page's store to one guarded consumer (the reader mount), which needs key() and
// length; it is `pageStorage` under a name that says why it is asked for, and adds no owner and no second guard.

/** The slice of `Storage` the PWA uses: the one storage type. The DOM's `Storage` is one, and so is `memoryStorage`. */
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A `StoragePort` that can also be enumerated: the DOM's `Storage` is one. */
export interface EnumerableStoragePort extends StoragePort {
  key(index: number): string | null;
  readonly length: number;
}

/** Where a value is kept: a getter, so naming the store happens inside the guard. `null` is "no storage here". */
export type StorageSource = () => StoragePort | null;

/** The page's store, `window.localStorage`, or `null` where there is none (no window) or naming it throws. */
export const pageStorage = (): EnumerableStoragePort | null => {
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
};

/** This browser tab's own store, `window.sessionStorage`, or `null` where there is none or naming it throws. It is kept
 *  across a reload of the tab and dropped with the tab, so it holds what one tab is (the Docs tab's mark, `tabMark.ts`),
 *  never a choice the device keeps. */
export const tabStorage = (): StoragePort | null => {
  try {
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
};

/** The page's store as an enumerable port, or `null` for one condition only: "no storage here" (there is no window, or
 *  naming the store throws). It is `pageStorage`, the one guard, and declares no body of its own. */
export function enumerablePageStorage(): EnumerableStoragePort | null {
  return pageStorage();
}

/** One act on the one key a rewrite is asked about, and what it answers: write this text, or remove the key. */
export type PortWrite = { readonly kind: 'set'; readonly value: string } | { readonly kind: 'remove' };

/** What the store holds under the key at the moment of a write: its `text`, `absent` for nothing stored, and `unreadable` when the
 *  read threw. Three words, so the port keeps "the read threw" apart from "nothing stored" and a rule never has to guess (today the
 *  reader's layout rule happens to answer the two alike, for every act). A tagged union rather than the `UNREADABLE` symbol, so a
 *  pure policy can name it with a type import. */
export type StoredRead =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable' };

/** `port`, with every write AND removal of the one key `key` rewritten first: `rewrite(act, stored)` gets the act (`set` with the
 *  value written, or `remove`) and what the store holds under `key` at that moment (`StoredRead`: a read that throws is
 *  `unreadable`, never `absent`), and its answer is what is done: a `set` of its text, or a removal. The rewrite is always asked,
 *  the unreadable case included, so its rule decides what an unreadable store means. Every read, the enumeration and every other
 *  key's write and removal pass through unchanged. The reader mount hands the library such a port, so the library's whole-object
 *  writes of its prefs key, and its removal of it (the library turns the JSON text `null` into a removal), keep a field the console
 *  owns (`reader/bridge.ts`, X2 P5.1 I-3): the port's one owner holds the wrapping, and the rule it applies is its caller's. */
export function rewritingWrites(
  port: EnumerableStoragePort, key: string, rewrite: (act: PortWrite, stored: StoredRead) => PortWrite,
): EnumerableStoragePort {
  const storedNow = (): StoredRead => {
    try {
      const text = port.getItem(key);
      return text === null ? { kind: 'absent' } : { kind: 'text', text };
    } catch {
      return { kind: 'unreadable' };
    }
  };
  const apply = (answer: PortWrite): void => {
    if (answer.kind === 'set') port.setItem(key, answer.value);
    else port.removeItem(key);
  };
  return {
    getItem: (k) => port.getItem(k),
    setItem: (k, value) => {
      if (k !== key) { port.setItem(k, value); return; }
      apply(rewrite({ kind: 'set', value }, storedNow()));
    },
    removeItem: (k) => {
      if (k !== key) { port.removeItem(k); return; }
      apply(rewrite({ kind: 'remove' }, storedNow()));
    },
    key: (index) => port.key(index),
    get length() { return port.length; },
  };
}

/** `port`, with every write and removal done only while `open()` answers true, asked at each one, and dropped otherwise. Every read
 *  and the enumeration pass through either way. The reader mount hands the library such a port, open while its frame is on the page:
 *  a frame the Docs drawer has already taken away still saves its place as it goes, finds none, and would remove the reading
 *  position the reader comes back to (wave 126). */
export function writesWhile(port: EnumerableStoragePort, open: () => boolean): EnumerableStoragePort {
  return {
    getItem: (k) => port.getItem(k),
    setItem: (k, value) => { if (open()) port.setItem(k, value); },
    removeItem: (k) => { if (open()) port.removeItem(k); },
    key: (index) => port.key(index),
    get length() { return port.length; },
  };
}

/** The answer a caller passes to tell "the read threw, or there is no store" from "nothing is stored". */
export const UNREADABLE: unique symbol = Symbol('unreadable');

/** The value stored under `key`, or `null`: for nothing stored, and for a store that throws or is absent. */
export function readKey(key: string, from?: StorageSource): string | null;
/** The value stored under `key`, `null` when nothing is, and `unreadable` when the store throws or is absent. */
export function readKey<U>(key: string, from: StorageSource, unreadable: U): string | null | U;
export function readKey<U>(key: string, from: StorageSource = pageStorage, unreadable: U | null = null): string | null | U {
  try {
    const s = from();
    return s === null ? unreadable : s.getItem(key);
  } catch {
    return unreadable;
  }
}

/** Store `value` under `key`. `true` when the store took it; `false` when it threw or there is none (nothing changed). */
export function writeKey(key: string, value: string, from: StorageSource = pageStorage): boolean {
  try {
    const s = from();
    if (s === null) return false;
    s.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Forget `key`. `true` when the store did; `false` when it threw or there is none. */
export function removeKey(key: string, from: StorageSource = pageStorage): boolean {
  try {
    const s = from();
    if (s === null) return false;
    s.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** A working in-memory `Storage` of its own: the injectable instance. `test/setup.ts` installs one as the page's store
 *  where the environment's is unusable; a suite can hand one to any function above as `() => memoryStorage()`'s
 *  result. Never used by production code. */
export function memoryStorage(): Storage {
  const backing = new Map<string, string>();
  return {
    get length(): number {
      return backing.size;
    },
    clear: (): void => backing.clear(),
    getItem: (k: string): string | null => backing.get(k) ?? null,
    key: (i: number): string | null => [...backing.keys()][i] ?? null,
    removeItem: (k: string): void => void backing.delete(k),
    setItem: (k: string, v: string): void => void backing.set(k, String(v)),
  };
}
