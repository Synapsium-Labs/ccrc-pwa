// The session's overview card, placed at a desk (session overview card, plan wave B, tasks B3 and B4; spec 2026-11-29
// §2.2 and §2.5). It mounts INSIDE the session screen, in the session pane beside `.chat`, so both skins get it with no
// frame change, and the pane's own measured width decides where it stands (`overviewPlacement`, L1). L4: it acts on
// that answer and decides nothing of its own.
//
// THE COLUMN (a pane of `OVERVIEW_COLUMN_MIN` and wider): open beside the chat whenever a session opens, full height. The
// Overview button and `i` fold it to a narrow rail holding the unfold door, for the rest of THAT visit, across live
// crossings to the float and back: the session screen keys the card by the session id, so the next session mounts it
// open again, and nothing is stored.
//
// THE FLOAT (a narrower desk pane, or one not yet measured): closed on arrival, and closed again each time the pane
// enters the float by a live crossing (the coordinator's ruling 1, fix round 1); the button or `i` opens it over the chat's
// right edge, `OVERVIEW_FLOAT_WIDTH` wide, under the header, leaving the composer clear. It closes on the button, `i`,
// Escape and a pointer down in the chat. Hover opens nothing.
//   - Escape: a window `keydown` listener in the CAPTURE phase, mounted only while the float is open, closes it and
//     prevents the default, so the session screen's Escape interrupt (`useEscapeInterrupt`, which skips a prevented
//     event) never stops the turn for it; focus then goes to the Overview button. An Escape a dialog above takes is left
//     to the dialog, and one from a text field closes the card without being prevented (the field keeps its own Escape;
//     the interrupt never reads a text field's Escape anyway).
//   - Click-through: a CAPTURE `pointerdown` on the chat closes the card and never prevents or stops the event, so the
//     press still does what it does (no scrim). The Overview button is the one exception: it toggles the card itself.
//
// While placed (column or float, open or folded) it publishes `{ placement, open, toggle }` (`overviewTarget.ts`) for the
// command layer and the header's Overview button. The phone's sheet is wave C: there it draws nothing and publishes
// nothing, and the strips stay in the chat.
//
// The card is a `<section aria-label="Overview">` inside `main`, never an `<aside>` nested in it (axe's
// `landmark-complementary-is-top-level`).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Icon } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { useSessionHeaderView, type SessionHeaderProps } from '../session/SessionHeader';
import { focusShownLandmark } from '../skins/frame';
import { OverviewSections } from './OverviewSections';
import { overviewOpensOn, type OverviewPlacement } from './overviewPlacement';
import { OVERVIEW_ID, usePublishOverviewTarget } from './overviewTarget';
import './overview.css';

/** Every door to `toggle-overview`: the header's Overview button first (it precedes the card in the pane), then a folded
 *  column's unfold door. */
const DOOR = "[data-command='toggle-overview']";

/** Put focus on the Overview button, never on the body: the card it was in is about to close. Where no header places the
 *  button, the landmark that is on screen. */
function focusOverviewDoor(): void {
  const door = document.querySelector<HTMLElement>(DOOR);
  door?.focus({ preventScroll: true });
  if (door === null || document.activeElement !== door) focusShownLandmark();
}

/** A text field keeps its own Escape (a draft, an autocomplete). */
function inTextField(t: EventTarget | null): boolean {
  const el = t instanceof HTMLElement ? t : null;
  return el !== null && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

export function OverviewCard({ inputs, placement, chatRef }: {
  inputs: SessionHeaderProps;
  placement: OverviewPlacement;
  /** The chat beside the card: a pointer down in it closes a floating card. */
  chatRef: RefObject<HTMLElement | null>;
}): ReactNode {
  const view = useSessionHeaderView(inputs);
  // Open or folded, one answer per placement (the coordinator's ruling 1, fix round 1): the column's stands for the whole
  // visit, across live crossings; the float's is set to its opening rule again each time the pane enters the float.
  const [shown, setShown] = useState(() => ({ column: overviewOpensOn('column'), float: overviewOpensOn('float') }));
  const [at, setAt] = useState(placement);
  if (at !== placement) {
    setAt(placement);
    if (placement === 'float') setShown((s) => ({ ...s, float: overviewOpensOn('float') }));
  }
  const open = placement === 'sheet' ? false : shown[placement];
  const cardRef = useRef<HTMLElement | null>(null);

  const toggle = useCallback((): void => {
    if (placement === 'sheet') return;
    // With focus inside, the card's controls (or the folded rail's door) are about to go, so focus goes to the button.
    if (cardRef.current?.contains(document.activeElement) === true) focusOverviewDoor();
    setShown((s) => ({ ...s, [placement]: !s[placement] }));
  }, [placement]);

  const target = useMemo(() => (placement === 'sheet' ? null : { placement, open, toggle }), [placement, open, toggle]);
  usePublishOverviewTarget(target);

  useEffect(() => {
    if (placement !== 'float' || !open) return undefined;
    const close = (): void => setShown((s) => ({ ...s, float: false }));
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role="dialog"][data-state="open"]') !== null) return;
      close();
      if (inTextField(e.target)) return;
      e.preventDefault();
      focusOverviewDoor();
    };
    const onPointer = (e: PointerEvent): void => {
      if (e.target instanceof Element && e.target.closest(DOOR) !== null) return;
      close();
    };
    const chat = chatRef.current;
    window.addEventListener('keydown', onKey, true);
    chat?.addEventListener('pointerdown', onPointer, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      chat?.removeEventListener('pointerdown', onPointer, true);
    };
  }, [placement, open, chatRef]);

  if (placement === 'sheet') return null;
  if (!open) {
    if (placement === 'float') return null;
    return (
      <section
        id={OVERVIEW_ID}
        ref={cardRef}
        className="overview overview--rail"
        aria-label="Overview"
        data-placement="column"
        data-open="false"
      >
        <button
          type="button"
          className="overview-unfold"
          aria-label="Show the overview"
          title="Show the overview"
          aria-keyshortcuts="i"
          {...commandDoor('toggle-overview')}
        >
          <Icon name="panel-right-open" />
        </button>
      </section>
    );
  }
  return (
    <section
      id={OVERVIEW_ID}
      ref={cardRef}
      className={`overview overview--${placement}`}
      aria-label="Overview"
      data-placement={placement}
      data-open="true"
    >
      <OverviewSections view={view} />
    </section>
  );
}
