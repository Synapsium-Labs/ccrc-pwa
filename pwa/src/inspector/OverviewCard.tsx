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
// THE SHEET (a phone; plan wave C, task C2, and the coordinator's rulings on C2, wave 215): closed on arrival and on every
// entry, as the float. The handle above the composer (`OverviewHandle`, mounted by the session screen) opens it by a tap or
// an upward pull, and `i` opens it; it is `@ccrc/ui`'s modal `Sheet`, titled Overview, whose body opens with the same
// handle, expanded, which a tap closes (Q1), then the column's sections in the column's order less Tasks, Mail and Helpers,
// which stay in the chat's strips (`overviewHoldsStrips`, Q3). A pull down, the scrim and Escape close it too (the Sheet's);
// `i` under it does nothing, because the shortcut layer holds every key under an open dialog (D-5457, Q2). The Sheet owns
// the focus: before an open the foot handle takes it, so the Sheet reads the handle as its opener and gives the focus back
// there on every close, however the sheet was opened. A widening to a desk that takes the handle or the open sheet away
// while the focus is on either puts the focus on the Overview button, never the body; a narrowing to a phone that takes
// the header's button or the card away while the focus is on either puts it on the foot handle (`crossingFocusDoor`,
// review 4536's carries, wave D). A crossing between the column and the float that takes the card holding the focus away
// (the float is entered closed, a column may come back folded) puts it on the Overview button (review 4558 F3). A focus
// anywhere else at the crossing is left where it is.
//
// THE LANDING SECTION (plan wave E2, wave 218): the card fills its Landing slot with `LandingSection`, the session's
// project's landing line with this session's PR marked, at every placement; the project and the PR are the row's, read
// once here, and before the first fleet frame there is no row and no section. The card holds the visit's memory of it
// (`useLandingVisit`, fix round 1 of wave 218): whether the section drew this project's line in this session's visit, so
// a fold, a closed float or sheet and a crossing keep the ruling A's "it outlives a line it drew", and another session
// starts without it.
//
// At every placement it publishes `{ placement, open, toggle }` (`overviewTarget.ts`) for the command layer, the header's
// Overview button at a desk and the handle on a phone (`overviewDoor`).
//
// The card is a `<section aria-label="Overview">` inside `main`, never an `<aside>` nested in it (axe's
// `landmark-complementary-is-top-level`).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Icon, Sheet } from '@ccrc/ui';
import { commandDoor } from '../command/door';
import { useSessionHeaderView, type SessionHeaderProps } from '../session/SessionHeader';
import { focusShownLandmark } from '../skins/frame';
import { LandingSection, useLandingVisit } from './LandingSection';
import { OverviewHandle } from './OverviewHandle';
import { OverviewSections } from './OverviewSections';
import {
  crossingFocusDoor, overviewHoldsStrips, overviewOpensOn, type OverviewDoor, type OverviewPlacement,
} from './overviewPlacement';
import { OVERVIEW_ID, usePublishOverviewTarget } from './overviewTarget';
import './overview.css';

/** Every door to `toggle-overview`: the header's Overview button first (it precedes the card in the pane), then a folded
 *  column's unfold door. */
const DOOR = "[data-command='toggle-overview']";

/** The handle above the composer (the session screen's, inside the chat), never the open sheet's own. */
const FOOT_HANDLE = '.chat .overview-handle';

/** The header's Overview button, in either skin's header. */
const HEADER_DOOR = `.chat-head ${DOOR}`;

/** Put focus on the Overview button, never on the body: the card it was in is about to close. Where no header places the
 *  button, the landmark that is on screen. */
function focusOverviewDoor(): void {
  const door = document.querySelector<HTMLElement>(DOOR);
  door?.focus({ preventScroll: true });
  if (door === null || document.activeElement !== door) focusShownLandmark();
}

/** Put focus on the door a crossing names (`crossingFocusDoor`): the header's Overview button at a desk, the foot handle on
 *  a phone; the landmark on screen where that door is not placed. */
function focusDoorAfterCrossing(door: OverviewDoor): void {
  if (door === 'header') {
    focusOverviewDoor();
    return;
  }
  const handle = document.querySelector<HTMLElement>(FOOT_HANDLE);
  handle?.focus({ preventScroll: true });
  if (handle === null || document.activeElement !== handle) focusShownLandmark();
}

/** Whether the focus is on the card or its door at `placement`, read at a crossing, before its commit takes either away:
 *  on a phone the foot handle or the open sheet (its own handle included); at a desk the card (open or folded) or the
 *  header's Overview button. */
function focusOnCard(placement: OverviewPlacement, card: HTMLElement | null): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return false;
  if (placement === 'sheet') return active.closest(`${FOOT_HANDLE}, .overview-sheet`) !== null;
  return card?.contains(active) === true || active.closest(HEADER_DOOR) !== null;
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
  // The Landing slot (plan wave E2, wave 218): one element, handed to the column, the float and the sheet alike.
  const row = inputs.session;
  const landingVisit = useLandingVisit(row?.id ?? null);
  const landingSlot = row === null
    ? null
    : <LandingSection project={row.project} pr={row.pr?.number ?? null} visit={landingVisit} />;
  // Open or folded, one answer per placement (the coordinator's ruling 1, fix round 1): the column's stands for the whole
  // visit, across live crossings; the float's and the sheet's are set to their opening rule again each time the pane
  // enters them.
  const [shown, setShown] = useState(() => ({
    column: overviewOpensOn('column'), float: overviewOpensOn('float'), sheet: overviewOpensOn('sheet'),
  }));
  const cardRef = useRef<HTMLElement | null>(null);
  // Where a crossing puts the focus, decided at the crossing (review 4536's carries, wave D; review 4558 F3): read here, in
  // the crossing's render, while the foot handle, the sheet, the card and the header's button are still in the document;
  // the commit that follows takes them away. The card is open at the new placement by the same rule as below: the column's
  // own answer, the float's and the sheet's opening rule.
  const crossing = useRef<{ to: OverviewPlacement; door: OverviewDoor | null } | null>(null);
  const [at, setAt] = useState(placement);
  if (at !== placement) {
    const openThere = placement === 'column' ? shown.column : overviewOpensOn(placement);
    crossing.current = { to: placement, door: crossingFocusDoor(at, placement, focusOnCard(at, cardRef.current), openThere) };
    setAt(placement);
    if (placement !== 'column') setShown((s) => ({ ...s, [placement]: overviewOpensOn(placement) }));
  }
  const open = shown[placement];

  const toggle = useCallback((): void => {
    if (placement === 'sheet') {
      // The Sheet owns the focus and gives it back to its opener: the foot handle takes it before an open, so every close
      // returns there, whether a tap, a pull or `i` opened it.
      if (!open) document.querySelector<HTMLElement>(FOOT_HANDLE)?.focus({ preventScroll: true });
    } else if (cardRef.current?.contains(document.activeElement) === true) {
      // With focus inside, the card's controls (or the folded rail's door) are about to go, so focus goes to the button.
      focusOverviewDoor();
    }
    setShown((s) => ({ ...s, [placement]: !s[placement] }));
  }, [placement, open]);
  const closeSheet = useCallback((): void => { setShown((s) => ({ ...s, sheet: false })); }, []);

  // A crossing between a phone and a desk (fix round 1, wave 215; review 4536's carries, wave D): widening takes the foot
  // handle, and an open sheet with it, away in the crossing's commit; narrowing takes the header's Overview button and the
  // column or float away; a crossing between the column and the float can take the card away (review 4558 F3). A focus
  // that was on any of them at the crossing (recorded above) would fall to the body. The
  // header's button mounts only once the new target is published, after this effect, so the focus moves when the
  // crossing's task ends: to the new placement's door, and only if it is still on the body then (a focus the reader has
  // since put somewhere is theirs). A crossing back before then cancels the move.
  useEffect(() => {
    const c = crossing.current;
    if (c === null || c.to !== placement || c.door === null) return undefined;
    const door = c.door;
    const t = window.setTimeout(() => {
      if (document.activeElement === null || document.activeElement === document.body) focusDoorAfterCrossing(door);
    }, 0);
    return () => window.clearTimeout(t);
  }, [placement]);

  const target = useMemo(() => ({ placement, open, toggle }), [placement, open, toggle]);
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

  if (placement === 'sheet') {
    return (
      <Sheet open={open} onClose={closeSheet} title="Overview" eyebrow={<OverviewHandle />} className="overview-sheet">
        <section
          id={OVERVIEW_ID}
          ref={cardRef}
          className="overview overview--sheet"
          aria-label="Overview"
          data-placement="sheet"
          data-open="true"
        >
          <OverviewSections view={view} strips={overviewHoldsStrips(placement)} landingSlot={landingSlot} />
        </section>
      </Sheet>
    );
  }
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
      <OverviewSections view={view} strips={overviewHoldsStrips(placement)} landingSlot={landingSlot} />
    </section>
  );
}
