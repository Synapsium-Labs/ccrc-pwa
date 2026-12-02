// The session screen's Docs drawer (the session document drawer, spec 2026-11-30 §6.4 and §7.4, build wave 2, Task 2.6): the
// opening, its one browser history entry, the one latched close and the suspension while sign-in is lost. Ring L4 delivery: it
// acts on what `drawerEntry.ts` (L1) decides and decides nothing itself. It lives in a file of its own so the session screen
// takes one call, the opener's provider and the drawer's mount.
//
// THE ENTRY. Each opening mints a token, writes it to a ref, and only then pushes the drawer entry (`router.ts#pushHereWith`,
// the entry's one writer). The push's own synthetic pop runs before React commits the opening, so the pop subscriber reads the
// ref, never state; it tells the decider that pop is the push's own (a ref set around the push), which answers `stay`. After
// every router pop the subscriber asks `drawerEntryOnPop` what the entry now shown means: `close` (Back left the entry: no
// history call), `step-off` (a dead drawer entry reached by Forward: one step back), or nothing. A suspended drawer keeps its
// token, so it counts as open.
//
// ONE CLOSE, LATCHED. `close` clears the ref on its first call, so two calls in one tick (a scrim tap is heard twice) step back
// once; it is what the control, Escape, a drag and the scrim call. With the drawer's own entry on top it steps off it with one
// `history.back()`; with none (a refused push, below) it makes no history call. Never stepping back: a pop (Back already left
// it), a leave to a non-Docs page (`navigate`, replacing the drawer's entry when it is on top, else pushing), a suspension and
// an unmount.
//
// A REFUSED PUSH (one that throws, a SecurityError, or one that returns without writing an entry) opens the drawer with no
// entry of its own. Whether its entry is on top is read from the entry now shown, at the close and at the leave
// (`drawerEntryOnClose`, `drawerEntryOnLeave`), never from the push call returning, which can throw after the entry was
// written: with none on top a close makes no history call and a leave pushes, so neither acts on the session's own entry.
//
// ONE DRAWER, REUSED (spec A3): a second opening while one stands shows its document in the same drawer under the same entry
// (`DocsDrawer` follows it, as a link inside the drawer would), and the focus still goes back to the first opener.
//
// A RELOAD with the drawer entry on top loads the session on it with no drawer: the mount asks the pop decider, which answers
// `step-off` for a token with none open, and steps off once, latched by a ref, so a development double mount steps back once.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthLost } from '../lib/auth';
import { onPop } from '../lib/popstate';
import { navigate, pushHereWith } from '../lib/router';
import type { DocsDrawerOpener } from './docsDrawerOpener';
import { DRAWER_ENTRY_KEY, drawerEntryOnClose, drawerEntryOnLeave, drawerEntryOnPop, drawerTokenOf } from './drawerEntry';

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
  // True while this hook's push runs: the pop heard then is the push's own.
  const pushing = useRef(false);

  const opener = useCallback<DocsDrawerOpener>((href, from) => {
    if (token.current !== null) {
      // One drawer, reused (A3): a second opening while one stands shows its document in the same drawer, on the same entry.
      // A new opening object is what tells `DocsDrawer` to follow it; the first opening keeps the give-back, a `null` one (a
      // command's) included, so the drawer still gives the focus to the element focused when it opened.
      const held = token.current;
      setOpening((was) => ({ token: held, href, opener: was === null ? from : was.opener }));
      return;
    }
    const next = mintToken();
    token.current = next;
    setOpening({ token: next, href, opener: from });
    pushing.current = true;
    try {
      pushHereWith(DRAWER_ENTRY_KEY, next);
    } catch (e) {
      // The push was refused, or threw after writing the entry: the drawer opens either way, and a close or a leave reads
      // which entry is on top. With none of its own, the browser's own Back leaves the session screen, and the pop closes the
      // drawer with it: the session's unsent text goes with the screen (it is the composer's state), and when the session is
      // the tab's first entry Back leaves the tab or the app.
      console.warn('ccrc: the Docs drawer could not add its history entry', e);
    } finally {
      pushing.current = false;
    }
  }, []);

  const close = useCallback((): void => {
    const open = token.current;
    if (open === null) return;
    token.current = null;
    setOpening(null);
    if (drawerEntryOnClose({ shown: drawerTokenOf(history.state), open }) === 'back') history.back();
  }, []);

  const leave = useCallback((href: string): void => {
    const how = drawerEntryOnLeave({ shown: drawerTokenOf(history.state), open: token.current });
    token.current = null;
    setOpening(null);
    navigate(href, { replace: how === 'replace' });
  }, []);

  useEffect(() => onPop(() => {
    const answer = drawerEntryOnPop({ shown: drawerTokenOf(history.state), open: token.current, own: pushing.current });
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
    if (drawerEntryOnPop({ shown: drawerTokenOf(history.state), open: token.current }) === 'step-off') history.back();
  }, []);

  // Sign-in lost: the drawer renders no Sheet while the cover is up, and keeps its opening (§7.4).
  const { lost } = useAuthLost();
  return {
    open: opening !== null,
    opener,
    drawer: { open: opening, suspended: opening !== null && lost, onClose: close, onLeave: leave },
  };
}
