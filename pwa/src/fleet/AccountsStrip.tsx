// Accounts strip: the lanes row. Every lane is a card (its name, then a row for each window it has: the window, a
// meter, the percentage and the countdown to its reset), read straight from telemetry (/api/accounts, backed by
// ~/.cc-limits) so it survives restarts, respawns and swaps whichever sessions are running, and drawn most free first
// (`lanesByFree`).
//
// THE FOLD (desktop polish S5b, D-6530; S5c). The strip folds at every width, and `foldLanes` (stripFold.ts) decides it
// all: a phone shows two lines of the tracks its grid draws (`useRowWidth` reads them; four lanes before the first
// measure), and the desk one line of the freest lanes that fit beside the end cell (the width is `useRowWidth`'s
// measure, the count `rowFit`'s and `foldShown`'s). The lanes left out are not mounted at all, never hidden by CSS. A
// folded strip never hides fewer than two lanes, so a short one shows every lane and no control. When it folds, the
// end cell holds one control (before All accounts, at the desk), worded by `foldWords` alone ("+13 more" and a count of
// the hidden lanes that need the operator, or "Show fewer"). The desk's choice is kept on the device (`useStripExpanded`); below
// 900 px the strip is always folded and that choice is neither read nor written. This component only renders what the
// fold answers and reads no lane count of its own.
//
// WHERE IT MOUNTS. One component at every width. At the desk both bars mount it under their line, inside the frame's
// header, and the control pins the strip open. On a phone it sits in Refined's phone header and in Instrument's phone
// fleet column, and the control opens the phone's panel (below) instead.
//
// WHAT IT OPENS. Each card is a link to its own lane, /accounts?lane=<id> (`accountsLaneHref` builds it): a per-row
// `actionDoor('open-lane', …)` that navigates by itself, and Enter activates it as it does an anchor. The cards are
// ONE tab stop, a roving `tabIndex` (the card last focused, the first at mount), and the arrow keys, Home and End move
// across the SHOWN cards without wrapping (`rovingStep`); a stop on a lane that folded away falls to the first shown
// card. After the last card the end cell holds the fold's control, if any, then, at the desk, All accounts, the `go-accounts`
// command door, the next tab stop. The row itself is a group, not a door.
//
// NO DOOR TO THE ACCOUNTS PLACE ON A PHONE (desktop-polish PL10, D-7952; spec D25; review 1466 F3, the coordinator's ruling
// of 2026-11-04). Below 900 px the phone's bottom bar holds the Accounts place, and a phone head keeps no door to a bar place:
// the lane cards are gauges and stay, each its own lane's door, and so does the fold's control, which opens the panel of the
// lanes the line folds away; All accounts is not drawn, and the end cell is drawn only for the control. With no lane to show
// the strip is the placeholder door (below) at the desk, and nothing at all on a phone, where the bar's Accounts door is the
// durable door to the Accounts screen.
//
// THE FLYOUT (R120, strip-hover-flyout). At the desk, while the strip is folded, resting the pointer on the line (the
// group, its end cell included) or moving keyboard focus into it opens `.accounts-flyout`: a panel under the line, drawn over
// the content, holding ONLY the lanes the line folds away (`fold.hidden`), in `lanesByFree`'s order from the line's last
// card, so every lane is drawn once across the two (Task C13) and the panel holds as many cards as the control's "+n"
// says. The stylesheet sets its cards in the line's own tracks, its columns under the line's. It is the same card, from
// the same `laneCard` function, and the same `open-lane` door; it is a group of its own, one tab stop with the arrows,
// Home and End across it. It sits in the DOM inside the strip's group, after the line's cards and before the end cell,
// so Tab goes line, flyout, control, All accounts, and focus moving between them never leaves the strip. It opens after
// `FLYOUT_OPEN_MS`, and stays open while EITHER the pointer OR keyboard focus is inside the line or the flyout. "Focus"
// is KEYBOARD focus on a card of the line or the flyout (`keyboardHeld`, `:focus-visible`): the focus a click leaves
// behind holds nothing, and neither does focus in the end cell. It closes after `FLYOUT_CLOSE_MS` once neither is: the
// pointer has left with no keyboard focus held, or keyboard focus has left with the pointer outside (a pointer passing by,
// or crossing the gap, flickers nothing). WHO STARTED an open decides what a passing pointer does (`openBy`): an open the
// pointer started is cancelled when the pointer leaves, whatever focus is parked in the strip; only an open keyboard focus
// started survives it. It closes at once on Escape, which is default-prevented so the desk's Escape interrupt skips it, and
// then stays shut until the pointer enters again or keyboard focus arrives again. A close that finds focus in the flyout,
// and a flyout made moot while it holds focus (another tab expands the strip, a poll leaves nothing to fold), hand it back
// to the line's tab stop first, and only from the page or from inside the strip: focus the operator has put in a field
// elsewhere is never pulled. (The desk itself ending is no third route: the shell bar that holds the desk strip unmounts
// at that breakpoint, so the strip goes with it and nothing is left to hand back.) Only keyboard focus ARRIVING opens
// it: from outside the strip, or from the strip's end cell (Shift+Tab back from the control or All accounts, Task S5c,
// review 1108's F1). A move between the cards of the line and the flyout is no arrival, so an Escape holds against the
// arrow keys; and the end cell itself never holds the flyout open. Not foldable, expanded, or below the desk: it is not
// mounted and nothing about it runs. Presentation state, per mount.
//
// THE PHONE'S PANEL (S5c, phone-strip-tap-panel). Below 900 px a folded strip has no hover and no stored choice, so its
// control opens the SAME panel as the desk's flyout (`lanesPanel`: the lanes the line folds away, in `lanesByFree`'s
// order, each card its lane's door) on a TAP, and on nothing else: not the pointer resting on the strip, not focus, not a tap on a line card
// (a line card is a door and only navigates). It sits in the DOM inside the end cell, after the control, so Tab goes the
// control, the panel's cards, then out of the strip. The panel is drawn below 900 px only and All accounts from 900 px only,
// so the two never share the strip (review 1511 F2). The stylesheet draws it over the content under
// the strip, and `--panel-room` (the room left under the strip, measured when it opens and when the window resizes)
// bounds its height. The control names its state: `aria-expanded` is whether the panel is open, `aria-controls` is its
// id. It closes on a second tap of the control, a tap outside the strip and the panel (a document `pointerdown`),
// Escape (default-prevented, as the flyout's, so the desk's Escape interrupt skips it), a tap or Enter on one of its
// cards (which then opens that lane), a device that crosses 900 px, and a poll that leaves nothing to fold. An Escape
// another layer has handled is that layer's: the palette and the ask surface stop it in the capture phase, so the
// panel never sees it, and a default-prevented one is left alone. A close that finds focus in the panel (or on the
// page, where a panel that just left the DOM drops it) hands it to the control, or to the line's tab stop when a poll
// took the control in the same commit, or to the placeholder door when it left no live lane (on a phone, where no
// placeholder is drawn, the page keeps it); focus anywhere else
// stays where it is (the same hand-back as the flyout's). Crossing back to a phone does not reopen it. Presentation
// state, per mount.
//
// THE PLACEHOLDER DOOR (D-161). With no lane to show the strip is exactly one `go-accounts` door at the desk and never
// renders nothing there (on a phone it renders nothing, above: the bottom bar's Accounts door is that door). As a full-width readout of meters the strip read as DATA rather than navigation, so an operator hunting for
// the passkey enrolment button on the screen behind it never found it. FleetScreen's header now carries a named
// control ("Account — your sign-in and accounts"), and PasskeyNotice is a third route in the one posture that most needs it, but
// the state the strip used to bail out on entirely (every lane markered `-disabled`, or no poll landed or succeeded
// yet) is exactly the state the Accounts screen exists to explain (its bespoke "<home-able accounts>, all disabled"
// copy, see homeAbleLabelList in lib/accounts.ts). So the link stays mounted, with a quiet placeholder body, instead
// of disappearing with the cards.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, KeyboardEvent, PointerEvent, ReactNode } from 'react';
import type { AccountUsage } from '../../../shared/api';
import { accountColorVar, accountLabel } from '../lib/accounts';
import { useFleetStore, type FleetStore } from '../stores/fleet';
import { Button, useNow } from '@overlord/ui';
import { actionDoor, commandDoor } from '../command/door';
import { useDesk } from '../lib/useMediaQuery';
import { rovingStep } from '../lib/rovingStep';
import { accountsLaneHref } from '../lib/routes';
import { navigate } from '../lib/router';
import { lanesByFree } from './laneOrder';
import { FLYOUT_CLOSE_MS, FLYOUT_LABEL, FLYOUT_OPEN_MS, foldLanes, foldShown, foldWords, LANE_CARD_MIN, rowFit } from './stripFold';
import { setStripExpanded, useStripExpanded } from './stripExpanded';
import { useRowWidth } from './useRowWidth';
import { ACCOUNTS_DOOR_LABEL, ALL_ACCOUNTS, laneDoorLabel, lanesRowLabel, NO_READING } from './laneWords';
import { AccountMeterRow } from './AccountMeterRow';
import './fleet.css';

/** `store` defaults to the app-wide fleet store (`RunsScreen`'s idiom). The strip reads the store's `usage` and
 *  `roster`, which its one `/api/accounts` poll writes (C8, D-6440); the strip runs no poll of its own, so its four
 *  mounts (one per width) cost no request. `usage` is `null` until a good answer lands, and a malformed or failed
 *  read keeps the last good rows, so the cards never fall back to the placeholder once they have drawn. */
export function AccountsStrip({ store = useFleetStore }: { store?: FleetStore } = {}): ReactNode {
  const accounts = store((s) => s.usage);
  const roster = store((s) => s.roster);
  const now = useNow(30_000); // tick the reset countdown
  // The roving tab stop is tracked by lane id, not by index: a re-sort moves the cards, and the stop stays on the lane
  // it was on. `null` (nothing focused yet) and an id no longer in the list both read as the first card.
  const [stopId, setStopId] = useState<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  // The fold: the stored choice (the desk's only), the width class, and the cards' group measured at every width (the
  // desk's width and gap, a phone's drawn tracks). The group's id is what the desk's control's `aria-controls` names.
  const desk = useDesk();
  const expanded = useStripExpanded(desk);
  const { ref: measureRef, row } = useRowWidth();
  // The strip's group, held for the panel's room and the outside-tap close; the measure's callback ref is called from
  // the one below.
  const groupEl = useRef<HTMLElement | null>(null);
  const groupRef = useCallback((el: HTMLElement | null) => { groupEl.current = el; measureRef(el); }, [measureRef]);
  const groupId = useId();
  const controlRef = useRef<HTMLButtonElement>(null);
  // Set by a user's "Show fewer" click and read once the strip has folded: the control scrolls itself into view then,
  // never on mount and never when another tab's choice arrives.
  const scrollAfterFold = useRef(false);
  useEffect(() => {
    if (expanded || !scrollAfterFold.current) return;
    scrollAfterFold.current = false;
    controlRef.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);

  // The flyout (strip-hover-flyout). `flyOpen` is the whole of its state; the rest is bookkeeping for its delays: the two
  // timers, and whether the pointer is inside the strip now (a close is cancelled by the pointer coming back, and a
  // focus leaving closes nothing while the pointer is on the strip). Its own roving stop is tracked by lane id like the
  // line's; the phone's panel is the same panel, and the two never exist together, so it keeps its stop and its cards
  // here too.
  const [flyOpen, setFlyOpen] = useState(false);
  const [flyStopId, setFlyStopId] = useState<string | null>(null);
  const flyRefs = useRef(new Map<string, HTMLElement>());
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerIn = useRef(false);
  // Who started the open delay that is pending, if one is: the pointer's is cancelled when the pointer leaves, keyboard
  // focus's is not.
  const openBy = useRef<'pointer' | 'keyboard' | null>(null);
  // The end cell, to tell focus arriving from it from a move inside the strip (`onGroupFocus`).
  const endRef = useRef<HTMLDivElement>(null);
  const stopTimers = (): void => {
    if (openTimer.current !== null) clearTimeout(openTimer.current);
    if (closeTimer.current !== null) clearTimeout(closeTimer.current);
    openTimer.current = null;
    closeTimer.current = null;
    openBy.current = null;
  };

  // `disabled` is optional on the wire in the sense that an older server omits
  // it — `a.disabled === true` treats that as enabled, so the PWA never needs
  // a server upgrade to render.
  const live = lanesByFree((accounts ?? []).filter((a) => a.disabled !== true));
  const nowSec = Math.floor(now / 1000);

  // Three flavours of "nothing to gauge", each still worth naming rather than
  // collapsing into one silence: no good answer has landed in the store yet
  // (or every read so far has failed or was malformed — the store writes
  // nothing then, so this is indistinguishable from "hasn't landed" and stays
  // named as one thing), a read landed with zero accounts (fresh host, no
  // `.cc-limits/*.json` yet), or every account that DID report is markered
  // `-disabled`. The strip's own filter for which GAUGES render stays exactly
  // as it was ("the strip's filter stays as is", Rider A) — only the element
  // itself no longer vanishes with them.
  // `accounts` is the store's `usage`: `null` until a good answer lands, an
  // array after it, and never `undefined` (the store keeps the last good rows
  // across a malformed answer, C8, D-6440).
  let placeholder: string | null = null;
  if (!accounts) placeholder = 'checking accounts…';
  else if (accounts.length === 0) placeholder = 'no accounts reporting';
  else if (live.length === 0) placeholder = 'all lanes disabled';

  // An unmeasured desk row answers a null count, which folds nothing (`foldLanes`). A phone counts the tracks its grid
  // draws (phone-fold-two-lines): its grid has no card floor for `rowFit` to fit, and before the first measure the
  // phone's count is `foldShown`'s own.
  const count = foldShown(desk, desk ? rowFit(row?.width ?? null, LANE_CARD_MIN, row?.gap ?? 0) : row?.tracks ?? null);
  const fold = foldLanes(live, expanded, count);
  // The flyout exists only at the desk, on a folded strip with lanes folded away.
  const flyoutOn = desk && fold.foldable && !fold.expanded;
  // The phone's panel exists only below the desk, on a folded strip with lanes folded away (a phone is never expanded);
  // `panelOpen` is a tap's, and the panel is mounted only while both hold.
  const [panelOpen, setPanelOpen] = useState(false);
  const panelOn = !desk && fold.foldable && !fold.expanded;
  const panelShown = panelOn && panelOpen;
  const panelId = useId();
  // The room under the strip, for the panel's height: measured when it opens and when the window resizes.
  const [panelRoom, setPanelRoom] = useState(0);
  // Whether focus is on a card of the panel, tracked by its own focus and blur, as `flyHeld` is the flyout's.
  const panelHeld = useRef(false);
  // The placeholder door, the hand-back's last stop when a poll leaves no live lane (review 1131 A2).
  const doorRef = useRef<HTMLDivElement>(null);
  // The line's tab stop: the card last focused, or the first shown when that lane is gone (a stop on a lane that folded
  // away falls to the first shown card).
  const lineStop = fold.shown.find((a) => a.wrapper === stopId)?.wrapper ?? fold.shown[0]?.wrapper;
  // Whether focus is on a card of the flyout, tracked by the flyout's own focus and blur: a flyout made moot by something
  // outside the strip leaves its DOM in the very commit that notices, so the DOM cannot be asked then.
  const flyHeld = useRef(false);
  // Whether `el` is a card of the line or the flyout holding KEYBOARD focus (`:focus-visible`): the one test of what "focus
  // inside" means to the flyout. The end cell's controls are no cards, and a click's focus is not keyboard focus.
  const keyboardHeld = (el: Element | null, group: HTMLElement): boolean =>
    el !== null && group.contains(el) && el.matches('.account-gauge:focus-visible');
  // Closing a panel that holds focus would drop focus to the page, so focus goes back first. The one
  // hand-back, for the desk's flyout and the phone's panel alike, on a close and on the panel becoming moot: `held` is
  // the panel's own focus flag, and `to` where its focus belongs. The desk's flyout hands it to the line's tab stop, the
  // card the operator came from; that move starts inside the strip, so `onGroupFocus` reads it as a move and not as
  // focus arriving. The phone's panel hands it to its control, the button that opened it, and to the line's tab stop
  // too when that control is gone (a poll left nothing to fold, and the control left in the same commit), and to the
  // placeholder door when there is no line either (a poll left no live lane). It moves focus only from the page (the
  // body, or nothing: a card that left the DOM drops it there) or from a card of the flyout or panel being closed: a
  // flag gone stale (a poll dropped the focused card's lane, which fires no blur) must never pull focus out of a field,
  // or off All accounts in the strip's own end cell, where the operator has since put it (review 1131 A1). With `lane`,
  // the held card's lane that moved onto the line while its panel stays shown (below), focus goes to that lane's line
  // card first: its panel card left the DOM holding focus, and the lane is still drawn, once, on the line (Task C13).
  const handFocusBack = (held: { current: boolean }, to: 'line' | 'control', lane?: string): void => {
    if (!held.current) return;
    held.current = false;
    const at = document.activeElement;
    if (at !== null && at !== document.body && at.closest('.accounts-flyout') === null) return;
    const onLine = lane === undefined ? undefined : cardRefs.current.get(lane);
    const control = to === 'control' ? controlRef.current : null;
    if (onLine !== undefined) onLine.focus();
    else if (control !== null) control.focus();
    else if (lineStop !== undefined) cardRefs.current.get(lineStop)?.focus();
    else doorRef.current?.focus();
  };
  // The timers die with the component, and with whatever makes the flyout moot: the strip expanding, or a poll leaving
  // nothing to fold. A plain effect: a focus held by the flyout that has just left the DOM rests on the page for a frame
  // before it is handed back, which is fine.
  useEffect(() => stopTimers, []);
  useEffect(() => {
    if (flyoutOn) return;
    stopTimers();
    handFocusBack(flyHeld, 'line');
    setFlyOpen(false);
    setFlyStopId(null);
  }, [flyoutOn]);
  // The panel's stop is a lane the line folds away (`flyStop`). While a panel stays SHOWN (the phone's panel open, or the
  // desk's flyout on and open), a poll's re-sort, or a desk resize that widens the line and still folds (measured in
  // real Chrome by review 1149, no committed case), can move it onto the line, and the card holding focus leaves the
  // panel. The one hand-back then follows the lane to its line card, for the shown panel that held focus (review 1142
  // F1). Only while shown: a change that also makes the panel moot (crossing 900 px, a poll or a widening that leaves
  // nothing to fold) leaves this arm out, so each moot path hands focus back as it always did, the phone's close to the
  // control (D-7254) and the desk's flyout to the line's tab stop (C12 item 20), whatever order the effects run in
  // (review 1149 F1, F2). A lane gone altogether is not on the line, so nothing runs here, and the close's hand-back
  // takes it later, as before. A focused LINE card whose lane folds away is not followed into the panel.
  const panelUp = panelShown || (flyoutOn && flyOpen);
  const stopOnLine = panelUp && flyStopId !== null && fold.shown.some((a) => a.wrapper === flyStopId) ? flyStopId : null;
  useEffect(() => {
    if (stopOnLine === null) return;
    handFocusBack(flyHeld, 'line', stopOnLine);
    handFocusBack(panelHeld, 'control', stopOnLine);
  }, [stopOnLine]);
  // The panel's close hands focus back through the one hand-back: to the control, or the line's tab stop without one.
  const closePanel = (): void => {
    handFocusBack(panelHeld, 'control');
    setPanelOpen(false);
    setFlyStopId(null);
  };
  // A panel made moot (the device crossed 900 px, or a poll left nothing to fold) closes; a return does not reopen it.
  useEffect(() => {
    if (panelOn) return;
    closePanel();
  }, [panelOn]);
  // While the panel shows: the room under the strip bounds it (laid out before paint, so it never shows unbounded), and
  // a tap outside the strip and the panel, or Escape, closes it. A pointer-down on the control is inside the strip: the
  // control's own click then toggles, so a tap on it closes the panel once. Escape is default-prevented: the desk's
  // Escape interrupt skips a prevented key, so closing the panel never stops a busy session's turn. And an Escape that
  // another layer has already handled is that layer's alone, so the panel under it stays open: the palette and the ask
  // surface stop it in the capture phase, so it never reaches this listener, and `defaultPrevented` covers the layers
  // that prevent it instead (review 1131 A9).
  useLayoutEffect(() => {
    if (!panelShown) return;
    const measure = (): void => {
      const group = groupEl.current;
      if (group !== null) setPanelRoom(Math.max(0, window.innerHeight - group.getBoundingClientRect().bottom));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [panelShown]);
  useEffect(() => {
    if (!panelShown) return;
    const onPointerDown = (e: Event): void => {
      if (e.target instanceof Node && groupEl.current?.contains(e.target)) return;
      closePanel();
    };
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      closePanel();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [panelShown]);

  // With no lane to show the strip is the `go-accounts` door itself: it asks the command layer, which navigates, as the
  // palette's "Go to Accounts" does.
  if (placeholder !== null) {
    if (!desk) return null;
    const door = commandDoor('go-accounts');
    // role="link" (not "button"): this mirrors an <a> to /accounts, so it takes the anchor's own keyboard contract:
    // Enter activates, Space does not (Space belongs to role="button"). tabIndex=0 is what makes a <div> reach the
    // tab order at all; the tap-target floor is `.accounts-strip[role="link"]`'s own rule in fleet.css.
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      door.onClick();
    };
    return (
      <div ref={doorRef} className="accounts-strip" role="link" tabIndex={0} aria-label={ACCOUNTS_DOOR_LABEL} {...door} onKeyDown={onKeyDown}>
        <span className="accounts-strip-empty">{placeholder}</span>
      </div>
    );
  }

  const { shown } = fold;
  const words = foldWords(fold, now);
  const toggle = (): void => {
    // A phone's control opens and closes the panel, and never the stored choice.
    if (!desk) {
      if (panelShown) closePanel();
      else setPanelOpen(true);
      return;
    }
    // "Show fewer" is the click that folds: remember to scroll once the cards are gone.
    scrollAfterFold.current = fold.expanded;
    setStripExpanded(!fold.expanded);
  };

  const stop = lineStop!;
  // The panel's tab stop, over the lanes it holds (`fold.hidden`): the card last focused, else its first. Undefined only
  // when nothing is folded away, and then no panel is mounted to read it.
  const flyStop = fold.hidden.find((a) => a.wrapper === flyStopId)?.wrapper ?? fold.hidden[0]?.wrapper;
  const flyShown = flyoutOn && flyOpen;

  // The flyout's delays and its closing (focus handed back first, by `handFocusBack`).
  const closeFlyout = (): void => {
    stopTimers();
    handFocusBack(flyHeld, 'line');
    setFlyOpen(false);
    setFlyStopId(null);
  };
  // A pending open that keyboard focus joins becomes keyboard's: it no longer depends on the pointer staying.
  const scheduleOpen = (by: 'pointer' | 'keyboard'): void => {
    if (!flyoutOn || flyOpen) return;
    if (openTimer.current !== null) {
      if (by === 'keyboard') openBy.current = 'keyboard';
      return;
    }
    openBy.current = by;
    openTimer.current = setTimeout(() => { openTimer.current = null; openBy.current = null; setFlyOpen(true); }, FLYOUT_OPEN_MS);
  };
  const scheduleClose = (): void => {
    if (openTimer.current !== null) { clearTimeout(openTimer.current); openTimer.current = null; openBy.current = null; }
    if (!flyOpen || closeTimer.current !== null) return;
    closeTimer.current = setTimeout(() => { closeTimer.current = null; closeFlyout(); }, FLYOUT_CLOSE_MS);
  };
  const cancelClose = (): void => {
    if (closeTimer.current !== null) { clearTimeout(closeTimer.current); closeTimer.current = null; }
  };
  const onEnter = (): void => { pointerIn.current = true; cancelClose(); scheduleOpen('pointer'); };
  // The flyout stays while either the pointer or keyboard focus is inside the line or the flyout, and closes when neither
  // is. So a pointer leaving with keyboard focus on a card changes nothing: it starts no close grace for an open flyout and
  // cancels no open delay that keyboard focus started; the close then waits for focus to leave (`onGroupBlur`). An open
  // the POINTER started is cancelled by its leaving, whatever focus is parked in the strip.
  const onLeave = (e: PointerEvent<HTMLElement>): void => {
    pointerIn.current = false;
    if (openBy.current !== 'pointer' && keyboardHeld(document.activeElement, e.currentTarget)) return;
    scheduleClose();
  };
  // `onFocus` and `onBlur` are React's focusin and focusout, so they fire for any element inside, the flyout's too. Focus
  // that is not keyboard focus on a card (a click's, the end cell's) holds nothing and opens nothing: with the pointer
  // outside it starts the close grace. Only keyboard focus ARRIVING opens the flyout, from outside the strip or from
  // its end cell: a move between its cards (an arrow key) is not an arrival, so an Escape, or a close by the pointer
  // leaving, stays shut until focus has left and come back. A pending close is cancelled by any focus inside.
  const onGroupFocus = (e: FocusEvent<HTMLElement>): void => {
    cancelClose();
    if (!keyboardHeld(document.activeElement, e.currentTarget)) {
      if (!pointerIn.current) scheduleClose();
      return;
    }
    // From inside the strip is a move, unless it is from the end cell, whose controls are no cards: that is an arrival.
    const from = e.relatedTarget;
    if (from instanceof Node && e.currentTarget.contains(from) && !endRef.current?.contains(from)) return;
    scheduleOpen('keyboard');
  };
  // A focusout whose destination is inside the strip is a move between the line and the flyout, not a leave; one with no
  // destination (focus left the page, or went to nothing) is a leave.
  const onGroupBlur = (e: FocusEvent<HTMLElement>): void => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    if (!pointerIn.current) scheduleClose();
  };
  // An Escape that closes the flyout, or cancels its pending open, is handled here and prevented: the desk's Escape
  // interrupt (`useEscapeInterrupt`) skips a default-prevented key, so closing the panel never stops a busy session's
  // turn (the D-5235 rule for sheets). With nothing to close the key is not the strip's and goes on.
  const onGroupKey = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key !== 'Escape' || !(flyOpen || openTimer.current !== null)) return;
    e.preventDefault();
    closeFlyout();
  };

  // One card, one markup: the line's cards and the flyout's are this function's output. `list` is what the group holds
  // (`shown` on the line, `hidden` in the flyout), `at` the roving stop's lane, `refs` and `onStop` its group's.
  // Enter opens the lane (a link, so Space does not); the arrow keys, Home and End step across `list`, none wrapping, and
  // moving focus moves the stop (`onFocus` records it). `list` is never empty here, so `rovingStep` has a card to land on.
  // `after` runs once the lane is open, from a tap and from Enter alike: the phone's panel closes itself with it.
  const laneCard = (
    a: AccountUsage, i: number, list: readonly AccountUsage[], at: string,
    refs: Map<string, HTMLElement>, onStop: (id: string) => void, after?: () => void,
  ): ReactNode => {
    // `off` as the Accounts screen computes it (D-5494). The filter above
    // already dropped a switched-off lane, so here it is a sign-in-expired
    // one: its numbers are frozen, so its fills grey while each meter keeps
    // its band. `=== true`: a server built before `authDead` omits it.
    const off = a.disabled === true || a.authDead === true;
    const door = actionDoor('open-lane', () => { navigate(accountsLaneHref(a.wrapper)); after?.(); });
    const name = accountLabel(roster, a.wrapper);
    const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
      if (e.key === 'Enter') {
        e.preventDefault();
        door.onClick();
        return;
      }
      const to = rovingStep(e.key, i, list.length, { wrap: false });
      if (to === null) return;
      e.preventDefault();
      refs.get(list[to]!.wrapper)?.focus();
    };
    return (
      <div
        key={a.wrapper}
        className="account-gauge"
        role="link"
        tabIndex={a.wrapper === at ? 0 : -1}
        aria-label={laneDoorLabel(a, roster, nowSec)}
        ref={(el) => { if (el === null) refs.delete(a.wrapper); else refs.set(a.wrapper, el); }}
        onFocus={() => onStop(a.wrapper)}
        {...door}
        onKeyDown={onKeyDown}
      >
        <span className="account-gauge-label" title={name} style={{ color: `var(${accountColorVar(roster, a.wrapper)})` }}>
          {name}
        </span>
        {/* Wrapped so the label can sit inline beside the windows on desktop
            (a flex row); on mobile this stays a plain block under the label.
            Only render a window that exists (gpt, Codex Pro, is weekly-only); a lane with neither says
            NO_READING and draws no row, so no meter claims a zero nobody measured. */}
        <div className="acct-rows">
          {a.five === null && a.seven === null && <span className="acct-unread">{NO_READING}</span>}
          {a.five !== null && <AccountMeterRow label="5h" pct={a.five} resetAt={a.fiveResetAt} nowSec={nowSec} rolledOver={a.fiveRolledOver} off={off} />}
          {a.seven !== null && <AccountMeterRow label="7d" pct={a.seven} resetAt={a.sevenResetAt} nowSec={nowSec} rolledOver={a.sevenRolledOver} off={off} />}
        </div>
      </div>
    );
  };

  // The panel of the lanes the line folds away (`fold.hidden`, so every lane is drawn once across the line and the panel,
  // Task C13), the desk's flyout and the phone's alike: a group of its own, named for what it holds (the line's group is
  // named by `lanesRowLabel`, and the two never share a name), not a dialog, and it takes no focus.
  // `held` is the ref its focus and blur keep (whether a card of it holds focus); the phone's call adds its id, its
  // bound and what a card does once it has opened its lane.
  const lanesPanel = (
    held: { current: boolean },
    phone?: { id: string; room: number; onOpenLane: () => void },
  ): ReactNode => (
    <div
      className="accounts-flyout"
      role="group"
      aria-label={FLYOUT_LABEL}
      id={phone?.id}
      style={phone === undefined ? undefined : ({ '--panel-room': `${phone.room}px` } as CSSProperties)}
      onFocus={() => { held.current = true; }}
      onBlur={() => { held.current = false; }}
    >
      {fold.hidden.map((a, i) => laneCard(a, i, fold.hidden, flyStop!, flyRefs.current, setFlyStopId, phone?.onOpenLane))}
    </div>
  );

  return (
    <div
      className="accounts-strip"
      role="group"
      id={groupId}
      ref={groupRef}
      aria-label={lanesRowLabel(live, roster)}
      style={{ '--lane-card-min': `${LANE_CARD_MIN}px` } as CSSProperties}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onFocus={onGroupFocus}
      onBlur={onGroupBlur}
      onKeyDown={onGroupKey}
    >
      {shown.map((a, i) => laneCard(a, i, shown, stop, cardRefs.current, setStopId))}
      {flyShown && lanesPanel(flyHeld)}
      {(desk || fold.foldable) && <div className="accounts-end" ref={endRef}>
        {/* Rendered iff the fold folds, the same element folded and expanded (never keyed on state), so focus stays on
            it across a toggle. Its words are its name; it is no door (no data-command, no data-action). At the desk it
            pins the strip open and names the cards' group; on a phone it opens the panel, which follows it, and names
            that. */}
        {fold.foldable && (
          <Button
            ref={controlRef}
            variant="quiet"
            size="fit"
            aria-expanded={desk ? fold.expanded : panelShown}
            aria-controls={desk ? groupId : panelId}
            onClick={toggle}
          >
            {words}
          </Button>
        )}
        {panelShown && lanesPanel(panelHeld, { id: panelId, room: panelRoom, onOpenLane: closePanel })}
        {desk && <Button variant="ghost" size="fit" {...commandDoor('go-accounts')}>{ALL_ACCOUNTS}</Button>}
      </div>}
    </div>
  );
}
