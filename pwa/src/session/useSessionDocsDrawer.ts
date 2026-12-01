// The session screen's Docs drawer (the session document drawer, spec 2026-11-30 §6.4 and §7.4, build wave 2, Task 2.6): the
// opening, its one browser history entry, the one latched close and the suspension while sign-in is lost. Ring L4 delivery: it
// acts on what `drawerEntry.ts` (L1) decides and decides nothing itself. It lives in a file of its own so the session screen
// takes one call, the opener's provider and the drawer's mount.
//
// THE ENTRY. Each opening mints a token, writes it to a ref, and only then pushes the drawer entry (`router.ts#pushHereWith`,
// the entry's one writer). The push's own synthetic pop runs before React commits the opening, so the pop subscriber reads the
// ref, never state, and answers `stay`. After every router pop the subscriber asks `drawerEntryOnPop` what the entry now shown
// means: `close` (Back left the entry: no history call), `step-off` (a dead drawer entry reached by Forward: one step back),
// or nothing. A suspended drawer keeps its token, so it counts as open.
//
// ONE CLOSE, LATCHED. `close` clears the ref on its first call, so two calls in one tick (a scrim tap is heard twice) step back
// once; it is what the control, Escape, a drag and the scrim call, and each steps off the entry with one `history.back()`.
// Never stepping back: a pop (Back already left it), a leave to a non-Docs page (`navigate` with `replace` drops the token),
// a suspension and an unmount.
//
// A RELOAD with the drawer entry on top loads the session on it with no drawer: the mount finds a token and no opening and
// steps off once, latched by a ref, so a development double mount steps back once.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthLost } from '../lib/auth';
import { onPop } from '../lib/popstate';
import { navigate, pushHereWith } from '../lib/router';
import type { DocsDrawerOpener } from './docsDrawerOpener';
import { DRAWER_ENTRY_KEY, drawerEntryOnPop, drawerTokenOf } from './drawerEntry';

/** One opening of the drawer: its token, the address it opened at and the element activated. */
export interface DrawerOpening {
  readonly token: string;
  readonly href: string;
  readonly opener: HTMLElement | null;
}

/** What the session screen hands `DocsDrawer`, less `fallbackFocus`, which is the screen's own. */
export interface SessionDocsDrawerProps {
  readonly open: DrawerOpening | null;
  readonly suspended: boolean;
  readonly onClose: () => void;
  readonly onLeave: (href: string) => void;
}

let minted = 0;
/** A token for one opening: unique in this page; a token from an earlier page load is never one this page holds open. */
function mintToken(): string {
  minted += 1;
  return `${Date.now().toString(36)}-${minted}`;
}

export function useSessionDocsDrawer(): {
  /** An opening stands (a suspended one included): the session's own keyboard handling is off meanwhile (§6.2). */
  readonly open: boolean;
  readonly opener: DocsDrawerOpener;
  readonly drawer: SessionDocsDrawerProps;
} {
  const [opening, setOpening] = useState<DrawerOpening | null>(null);
  // The open token, read by the pop subscriber and the latch; written before the push.
  const token = useRef<string | null>(null);

  const opener = useCallback<DocsDrawerOpener>((href, from) => {
    if (token.current !== null) {
      // One drawer, reused (A3): a second opening while one stands takes its place on the same entry.
      const held = token.current;
      setOpening({ token: held, href, opener: from });
      return;
    }
    const next = mintToken();
    token.current = next;
    setOpening({ token: next, href, opener: from });
    try {
      pushHereWith(DRAWER_ENTRY_KEY, next);
    } catch (e) {
      // No entry: the drawer still opens, and Back then leaves the session as it would without one.
      console.warn('ccrc: the Docs drawer could not add its history entry', e);
    }
  }, []);

  const close = useCallback((): void => {
    if (token.current === null) return;
    token.current = null;
    setOpening(null);
    history.back();
  }, []);

  const leave = useCallback((href: string): void => {
    token.current = null;
    setOpening(null);
    navigate(href, { replace: true });
  }, []);

  useEffect(() => onPop(() => {
    const answer = drawerEntryOnPop({ shown: drawerTokenOf(history.state), open: token.current });
    if (answer === 'close') {
      token.current = null;
      setOpening(null);
    } else if (answer === 'step-off') {
      history.back();
    }
  }), []);

  // A reload (or a mount) on a dead drawer entry steps off it once.
  const steppedOff = useRef(false);
  useEffect(() => {
    if (steppedOff.current) return;
    steppedOff.current = true;
    if (token.current === null && drawerTokenOf(history.state) !== null) history.back();
  }, []);

  // Sign-in lost: the drawer renders no Sheet while the cover is up, and keeps its opening (§7.4).
  const { lost } = useAuthLost();
  return {
    open: opening !== null,
    opener,
    drawer: { open: opening, suspended: opening !== null && lost, onClose: close, onLeave: leave },
  };
}
