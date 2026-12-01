// The overview card's row rule and door list (session overview card, plan wave A, tasks A1 and A3).
//
// RED FIRST, and what each case catches:
//   the limit spelled as a literal or off by one ................ "…at and around OVERVIEW_ROWS"
//   an open section that loses its way back ...................... "…open, the fold still says how many fold away"
//   a door read from a second list, or Terminal among them ....... "…the menu's own entries, in the card's order"
import { describe, expect, it } from 'vitest';
import { fleetSession } from './fleetFixture';
import { sessionMenu } from '../src/session/sessionMenu';
import {
  FEWER_LABEL, OVERVIEW_DOOR_IDS, OVERVIEW_ROWS, moreLabel, overviewDoors, shownRows,
} from '../src/inspector/overviewWords';

describe('shownRows', () => {
  // Wave B, B0 (review 4450 F6): every other case derives its counts from the constant, so the product decision "five"
  // is pinned here alone, and changing the limit is a visible decision.
  it('folds past five rows: OVERVIEW_ROWS is 5', () => {
    expect(OVERVIEW_ROWS).toBe(5);
  });

  it('draws every row up to OVERVIEW_ROWS and folds the rest, at and around OVERVIEW_ROWS', () => {
    for (let total = 0; total <= 12; total += 1) {
      const folded = shownRows(total, false);
      expect(folded, `total ${total}`).toEqual({
        shown: Math.min(total, OVERVIEW_ROWS), more: Math.max(0, total - OVERVIEW_ROWS),
      });
    }
    expect(shownRows(OVERVIEW_ROWS, false)).toEqual({ shown: OVERVIEW_ROWS, more: 0 });
    expect(shownRows(OVERVIEW_ROWS + 1, false)).toEqual({ shown: OVERVIEW_ROWS, more: 1 });
  });

  it('open, every row is drawn and the fold still says how many fold away', () => {
    expect(shownRows(7, true)).toEqual({ shown: 7, more: 7 - OVERVIEW_ROWS });
    expect(shownRows(3, true)).toEqual({ shown: 3, more: 0 });
  });

  it('takes another limit when given one, and reads a total that is not a count as none', () => {
    expect(shownRows(4, false, 2)).toEqual({ shown: 2, more: 2 });
    expect(shownRows(-1, false)).toEqual({ shown: 0, more: 0 });
    expect(shownRows(Number.NaN, true)).toEqual({ shown: 0, more: 0 });
  });

  it('says the fold in words', () => {
    expect(moreLabel(3)).toBe('show 3 more');
    expect(FEWER_LABEL).toBe('show fewer');
  });
});

describe('overviewDoors', () => {
  it('are the menu\'s own entries, in the card\'s order, Docs only when the menu offers it, Terminal never', () => {
    const withDocs = sessionMenu(fleetSession({ project: 'project-a', workspace: 'ws-a' }));
    expect(withDocs.some((e) => e.id === 'session-docs')).toBe(true);
    const doors = overviewDoors(withDocs);
    expect(doors.map((d) => d.id)).toEqual([...OVERVIEW_DOOR_IDS]);
    // The entries themselves, so a door's words and gate are the menu's.
    for (const d of doors) expect(withDocs).toContain(d);
    expect(doors.map((d) => d.id)).not.toContain('open-terminal');

    const noDocs = withDocs.filter((e) => e.id !== 'session-docs');
    expect(overviewDoors(noDocs).map((d) => d.id)).toEqual(['open-history', 'session-browser']);
  });

  it('before the first frame, offers the menu\'s disabled Browser tools as the menu does', () => {
    const doors = overviewDoors(sessionMenu(null));
    expect(doors.map((d) => d.id)).toEqual(['open-history', 'session-browser']);
    expect(doors.find((d) => d.id === 'session-browser')?.enabled).toBe(false);
  });
});
