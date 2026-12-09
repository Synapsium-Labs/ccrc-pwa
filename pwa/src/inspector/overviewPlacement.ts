// Where the overview card stands (session overview card, plan wave B, task B1; spec 2026-11-29 §2.2 and §2.5). L1: pure,
// no React, no DOM, no store.
//
// One fact decides it: the session PANE's own width (`main#content`'s session pane, measured, never the window's), so a
// wider left panel or a narrower window moves the card live. At a desk (`DESK_QUERY`) the card is a column beside the chat
// from a pane of `OVERVIEW_COLUMN_MIN` (the coordinator's ruling 1: a 1440 px window gives that in both skins) and floats,
// `OVERVIEW_FLOAT_WIDTH` wide, over the chat's right edge below it. A pane not yet measured floats: the card is then
// closed, so nothing covers the chat on a guess. Below the desk it is a sheet from a handle above the composer (wave C),
// which a tap or an upward pull of `PULL_OPEN_PX` opens.
//
// `OVERVIEW_FLOAT_WIDTH` is the card's width in both desk forms; `overview.css` writes the same number and
// `skin-axis-census.test.ts` reds a drift, as it does for `RUN_COLUMN`.

/** The narrowest session pane that holds the card as a column beside the chat. */
export const OVERVIEW_COLUMN_MIN = 1040;

/** The card's width, as a column and as a floating card. */
export const OVERVIEW_FLOAT_WIDTH = 320;

export type OverviewPlacement = 'column' | 'float' | 'sheet';

/** The card's place: `sheet` below the desk, else `column` from a pane of `OVERVIEW_COLUMN_MIN`, else `float` (a pane not
 *  yet measured included). */
export function overviewPlacement(desk: boolean, paneWidth: number | null): OverviewPlacement {
  if (!desk) return 'sheet';
  return paneWidth !== null && paneWidth >= OVERVIEW_COLUMN_MIN ? 'column' : 'float';
}

/** Whether the card is open when a session opens: the column is (open whenever there is room, the operator, 2026-11-30);
 *  the float and the sheet wait for the button or `i`. */
export function overviewOpensOn(placement: OverviewPlacement): boolean {
  return placement === 'column';
}

/** Whether the card holds the task, mail and helpers strips, so the chat does not draw them (one instance per width): at a
 *  desk it does, open or not; on a phone they stay in the chat (spec §2.5). It governs Tasks, Mail and Helpers only: Timers
 *  and Work state are the card's at every placement, the phone's sheet included (spec §2.9), so no predicate decides them. */
export function overviewHoldsStrips(placement: OverviewPlacement): boolean {
  return placement !== 'sheet';
}

/** The card's door at each placement (wave C; the coordinator's rulings on C2, wave 215): the header's Overview button at a
 *  desk, the handle above the composer on a phone, never both. */
export type OverviewDoor = 'header' | 'handle';
export function overviewDoor(placement: OverviewPlacement): OverviewDoor {
  return placement === 'sheet' ? 'handle' : 'header';
}

/** Where a crossing puts the focus (wave D, review 4536's carries): on the new placement's door, but only when the crossing
 *  takes the focus's place away, that is when the focus was on the card or on its door at the crossing (`focusOnCard`,
 *  recorded then, never read later from the body). A crossing between a phone and a desk changes the door, so it moves the
 *  focus; one that keeps it (column and float) moves it only when the card is not open at `to` (`openThere`: the float is
 *  entered closed, a column may come back folded), which takes the card holding it away (review 4558 F3). A focus anywhere
 *  else (the composer, the chat, nothing at all) is never moved. */
export function crossingFocusDoor(
  from: OverviewPlacement, to: OverviewPlacement, focusOnCard: boolean, openThere: boolean,
): OverviewDoor | null {
  if (!focusOnCard) return null;
  return overviewDoor(from) !== overviewDoor(to) || !openThere ? overviewDoor(to) : null;
}

/** How far up a pull on the handle must travel to open the sheet (wave C, task C1): far enough that a tap that wobbles is
 *  still a tap, short enough for a thumb. */
export const PULL_OPEN_PX = 32;

/** Whether a pull from `startY` to `nowY` (client pixels, y down) opens the sheet: an upward pull of `PULL_OPEN_PX` or
 *  more. A pull down never opens it. */
export function pullOpens(startY: number, nowY: number): boolean {
  return startY - nowY >= PULL_OPEN_PX;
}
