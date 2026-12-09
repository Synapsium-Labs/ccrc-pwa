// The global keys (D-5103). ⌘K or Ctrl+K opens the palette from anywhere; the
// single keys and the `g` chords are the registry's own `keys`, so every key
// the shortcut sheet lists is bound here. The sheet lists only the keys whose
// command is offered where it is opened, so a key bound here can be missing
// from it there: the overview's `i` where no card is placed (`CommandLayer`).
//
// A SINGLE KEY IS FOR THE PAGE, NEVER FOR A FIELD. `[`, `]`, `?` and the chords
// fire only when no modifier is held and the target is not a text field: a `]`
// typed into the composer is a `]`. A MODIFIER IS CTRL, ALT OR META — never
// Shift, because `?` is Shift+/ on the common layouts, and a Shift that counted
// would make `?` unreachable. Keys match on `e.key` (what the layout types),
// never `e.code` (where the key sits), so a non-QWERTY layout gets its own `?`.
//
// AN EMPTY COMPOSER IS THE ONE FIELD THAT PASSES KEYS ON (D-5457). On a fine
// pointer the composer takes focus every time a session opens, so on a desk
// focus is almost always there, and `]` would step once and then type. While
// the box marked `data-page-keys` is EMPTY, `[`, `]` and `?` go to the page:
// no message starts with a bare bracket or question mark often enough to
// matter, and a box holding text keeps every key. The `g` chords never pass:
// "gr" starts a word. ⌘K reaches every Go to from anywhere.
//
// A FOCUSED ASK CARD OWNS ITS KEYS TOO (R64 F10). At the desk the ask is an inline card in the session pane that blocks
// nothing, so the open-dialog hold never sees it. While the key's target is inside `[data-ask-surface="inline"]`, the
// single keys and the `g` chords stand down, as under a dialog; a mounted card with focus elsewhere holds nothing.
//
// A WINDOW BUBBLE LISTENER, ON PURPOSE. A surface that owns its keys stops them
// before they get here: the terminal (xterm stops what it handles, so Ctrl+K
// stays the shell's kill-line there), the ask sheet's keys (`useAskKeys`), and
// the palette's own Escape. Listening any earlier would take keys from them.
//
// READER MODE HOLDS THE KEYS TOO (X6 XR1.5). While the Docs screen's handle says reader mode is on, ⌘K and Ctrl+K open
// no palette, and every single key and `g` chord is held except `r`, the key that leaves it.
//
// EVERYTHING IS OFF while auth is lost or the build is blocked: the login and
// block screens cover the app, and a key that navigated behind them would move
// a page nobody can see.
import { useEffect, useRef } from 'react';
import { readerModeHandle } from '../docs/readerModeHandle';
import { READER_MODE_KEY } from '../docs/reader/readerModeWords';
import type { Command, CommandContext } from './registry';

/** How long the `g` of a chord waits for its second key. */
export const CHORD_MS = 1500;

/** Ctrl, Alt or Meta. Never Shift (`?` is Shift+/). */
export function modified(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.altKey || e.metaKey;
}

/** A target that takes typed text: a single key there is text, not a command. */
export function inTextField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  const tag = el?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable === true;
}

/** The single keys an empty composer passes to the page (D-5457). */
export const PASS_KEYS: readonly string[] = ['[', ']', '?'];

/** A field that takes the key as text. The composer, while empty, gives up
 *  `PASS_KEYS` (D-5457); every other field keeps every key. */
export function keepsKey(target: EventTarget | null, key: string): boolean {
  if (!inTextField(target)) return false;
  const el = target as HTMLTextAreaElement;
  return !(el.hasAttribute('data-page-keys') && el.value === '' && PASS_KEYS.includes(key));
}

/** A surface that owns the keys at this target: an open sheet or dialog, or focus INSIDE the mounted inline ask card
 *  (R64 F10). A single key would act on the page beneath a dialog (D-5457), and a `]`, `?` or `g` typed in the card is
 *  the card's own, never a page step, the shortcut sheet or a Go to. It reads the key's TARGET, not the mere presence of
 *  a card: an ask that is mounted while focus is on the page body, the composer or a transcript button holds nothing.
 *  ⌘K is not held back by either: the palette opens over a sheet and over the card. */
function keysOwnedBySurface(target: EventTarget | null): boolean {
  if (document.querySelector('[role="dialog"][data-state="open"]') !== null) return true;
  return target instanceof Element && target.closest('[data-ask-surface="inline"]') !== null;
}

/** The session's Docs drawer stands open: its content (`DocsDrawer`'s `[data-docs-drawer]`) is inside an open dialog. */
function docsDrawerOpen(): boolean {
  return document.querySelector('[role="dialog"][data-state="open"] [data-docs-drawer]') !== null;
}

export interface ShortcutOptions {
  /** False while auth is lost or the build is blocked: nothing fires. */
  enabled: boolean;
  commands: readonly Command[];
  /** Read at the moment a key fires, so a command never sees a stale path. */
  context: () => CommandContext;
  onPalette: () => void;
}

export function useShortcuts({ enabled, commands, context, onPalette }: ShortcutOptions): void {
  // The latest callbacks, so the listener is bound once per `enabled` flip
  // rather than on every render of the layer.
  const live = useRef({ commands, context, onPalette });
  live.current = { commands, context, onPalette };

  useEffect(() => {
    if (!enabled) return;
    let chordAt: number | null = null;
    const onKey = (e: KeyboardEvent): void => {
      const { commands: list, context: ctx, onPalette: palette } = live.current;
      // ⌘K / Ctrl+K: from anywhere, a text field included. Alt+K is not it.
      // While reader mode is on the console is hidden and the page is the reader's: no palette opens over it (X6 XR1.5).
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
        chordAt = null;
        // The browser's own Ctrl+K (its search bar) must not run over reader mode either, so the default is stopped first.
        e.preventDefault();
        if (readerModeHandle()?.on() === true) return;
        // Nor over the session's Docs drawer (spec 2026-11-30 §6.2, the default of its third open choice): the palette's
        // session commands would act on the session behind it. One check, so the other answer is one line away.
        if (docsDrawerOpen()) return;
        palette();
        return;
      }
      // Reader mode holds every single key and chord but `r`, which leaves it: the console they would move is hidden. A `g`
      // pressed before reader mode began is forgotten at once, so `r` is always the single key and never the second of `g r`.
      const readerOn = readerModeHandle()?.on() === true;
      if (readerOn) chordAt = null;
      const readerHeld = e.key !== READER_MODE_KEY && readerOn;
      if (e.defaultPrevented || e.isComposing || modified(e) || keepsKey(e.target, e.key) || keysOwnedBySurface(e.target) || readerHeld) {
        chordAt = null;
        return;
      }
      if (e.repeat) return;
      const fire = (c: Command): void => {
        e.preventDefault();
        c.run(ctx());
      };
      if (chordAt !== null && Date.now() - chordAt <= CHORD_MS) {
        chordAt = null;
        const second = list.find((c) => c.keys?.length === 2 && c.keys[0] === 'g' && c.keys[1] === e.key);
        if (second !== undefined) fire(second);
        return;
      }
      chordAt = null;
      if (e.key === 'g' && list.some((c) => c.keys?.length === 2 && c.keys[0] === 'g')) {
        chordAt = Date.now();
        return;
      }
      const single = list.find((c) => c.keys?.length === 1 && c.keys[0] === e.key);
      if (single !== undefined) fire(single);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
