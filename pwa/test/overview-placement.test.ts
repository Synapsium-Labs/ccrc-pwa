// Where the overview card stands (session overview card, plan wave B, task B1; spec 2026-11-29 §2.2 and §2.5; the
// coordinator's ruling 1: the column starts at a session PANE of 1040 px). One pure decider over the desk query and the
// pane's measured width; the parts act on its answer.
//
// RED FIRST, and what each case catches:
//   the column threshold off by one, or read from the window ........ "…a column from a pane of 1040"
//   an unmeasured pane taken for a wide one ........................... "…unmeasured, floats"
//   a phone answered by width ......................................... "…a phone is a sheet at any width"
//   the column not open on arrival, or a float opening itself ......... "…only the column opens on arrival"
//   strips left in the chat beside a card that holds them ............. "…the card holds the strips at a desk"
//   the two numbers changed without a visible decision ................ "…1040 and 320"
// And the phone (plan wave C, task C1; the coordinator's rulings on C2, wave 215):
//   the pull's threshold off by one, or a pull down taken for a pull up "…opens from 32 px up, never at 31 or downward"
//   the threshold changed without a visible decision .................. "…pins the pull at 32"
//   the header's button drawn on a phone, or the handle at a desk ...... "…the handle is the phone's door"
// And wave D (review 4536's carries): a crossing's focus move decided once, from the focus at the crossing:
//   a move with the focus elsewhere, or between column and float ....... "on the new placement's door, only when…"
import { describe, expect, it } from 'vitest';
import {
  OVERVIEW_COLUMN_MIN, OVERVIEW_FLOAT_WIDTH, PULL_OPEN_PX, crossingFocusDoor, overviewDoor, overviewHoldsStrips,
  overviewOpensOn, overviewPlacement, pullOpens,
} from '../src/inspector/overviewPlacement';

describe('overviewPlacement', () => {
  it('the card is a column from a pane of 1040 and floats below it, at a desk', () => {
    expect(overviewPlacement(true, 899)).toBe('float');
    expect(overviewPlacement(true, 900)).toBe('float');
    expect(overviewPlacement(true, 1039)).toBe('float');
    expect(overviewPlacement(true, 1040)).toBe('column');
    expect(overviewPlacement(true, 1920)).toBe('column');
    expect(overviewPlacement(true, OVERVIEW_COLUMN_MIN - 0.5)).toBe('float');
  });

  it('a desk pane not yet measured floats (closed), never a column it cannot know there is room for', () => {
    expect(overviewPlacement(true, null)).toBe('float');
  });

  it('a phone is a sheet at any width, measured or not', () => {
    for (const w of [null, 0, 390, 899, 900, 1040, 1920]) expect(overviewPlacement(false, w), String(w)).toBe('sheet');
  });

  it('pins the two numbers: a column from 1040, a card 320 wide', () => {
    expect(OVERVIEW_COLUMN_MIN).toBe(1040);
    expect(OVERVIEW_FLOAT_WIDTH).toBe(320);
  });
});

describe('what each placement does', () => {
  it('only the column opens on arrival; the float and the sheet wait for the button or i', () => {
    expect(overviewOpensOn('column')).toBe(true);
    expect(overviewOpensOn('float')).toBe(false);
    expect(overviewOpensOn('sheet')).toBe(false);
  });

  it('the card holds the strips at a desk (column and float); on a phone they stay in the chat', () => {
    expect(overviewHoldsStrips('column')).toBe(true);
    expect(overviewHoldsStrips('float')).toBe(true);
    expect(overviewHoldsStrips('sheet')).toBe(false);
  });

  it("the handle is the phone's door and the header's Overview button the desk's", () => {
    expect(overviewDoor('column')).toBe('header');
    expect(overviewDoor('float')).toBe('header');
    expect(overviewDoor('sheet')).toBe('handle');
  });
});

describe('the pull on the handle (wave C, task C1)', () => {
  it('opens from 32 px up, never at 31 or downward', () => {
    const start = 600;
    expect(pullOpens(start, start - 31)).toBe(false);
    expect(pullOpens(start, start - 32)).toBe(true);
    expect(pullOpens(start, start - 33)).toBe(true);
    expect(pullOpens(start, start - 31.5)).toBe(false);
    expect(pullOpens(start, start)).toBe(false);
    for (const down of [1, 31, 32, 33, 200]) expect(pullOpens(start, start + down), `${down} px down`).toBe(false);
  });

  it('pins the pull at 32 px', () => {
    expect(PULL_OPEN_PX).toBe(32);
  });
});

describe('where a crossing puts the focus (wave D, review 4536 carries)', () => {
  it("on the new placement's door, only when the focus was on the card or its door and the crossing changes the door or takes the card away", () => {
    // A crossing that changes the door moves the focus whether the card is open there or not.
    for (const openThere of [false, true]) {
      expect(crossingFocusDoor('sheet', 'float', true, openThere)).toBe('header');
      expect(crossingFocusDoor('sheet', 'column', true, openThere)).toBe('header');
      expect(crossingFocusDoor('float', 'sheet', true, openThere)).toBe('handle');
      expect(crossingFocusDoor('column', 'sheet', true, openThere)).toBe('handle');
      for (const [from, to] of [['sheet', 'float'], ['float', 'sheet'], ['column', 'sheet']] as const) {
        expect(crossingFocusDoor(from, to, false, openThere), `${from} to ${to}, the focus elsewhere`).toBeNull();
      }
    }
    // Column and float share the header's door: the focus moves there only when the crossing takes the card holding it away
    // (review 4558 F3: the float is entered closed, a column may come back folded); a card that stays open keeps it.
    expect(crossingFocusDoor('column', 'float', true, false)).toBe('header');
    expect(crossingFocusDoor('float', 'column', true, false)).toBe('header');
    expect(crossingFocusDoor('float', 'column', true, true)).toBeNull();
    expect(crossingFocusDoor('column', 'float', false, false)).toBeNull();
  });
});
