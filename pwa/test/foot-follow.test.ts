// What the chat list does when its height changes (desktop polish wave 168, review 3478 F5, F6 and A8, review 3607 F1):
// pure, beside the other chat policy. What the list feeds it, and does with its answer, is `hold-wiring.test.tsx`'s.
import { describe, expect, it } from 'vitest';
import {
  MOVE_SETTLE_MS, PAGE_TOOK_PX, TAP_SETTLE_MS, footLeft, heightMove, holdShift, pageTook, prependShift, type HeightChange,
} from '../src/session/footFollow';

/** A reader at the foot of a 2000px list in an 800px view, the pill's band 40px, nothing tapped. */
const AT_FOOT: HeightChange = {
  pinned: true, before: 2000, scrollTop: 1200, clientHeight: 800, band: 40, sinceTap: null, sinceMove: null, newItem: false,
  prepended: false,
};
/** A reader 900px above the foot. */
const UP: HeightChange = { ...AT_FOOT, pinned: false, scrollTop: 300 };

describe('heightMove', () => {
  it('goes to the foot for a change nobody tapped for, while the reader is at the foot', () => {
    expect(heightMove(AT_FOOT)).toBe('foot');
    // Within the pill's band of the foot is at the foot.
    expect(heightMove({ ...AT_FOOT, scrollTop: 1200 - 40 })).toBe('foot');
  });

  it('never takes a reader above the foot to it, whatever the flag says: it holds their place', () => {
    expect(heightMove({ ...AT_FOOT, scrollTop: 1200 - 42 })).toBe('hold');
    expect(heightMove({ ...AT_FOOT, pinned: false })).toBe('hold');
  });

  it('does nothing before the list has reported a height', () => {
    expect(heightMove({ ...AT_FOOT, before: null })).toBe('none');
  });

  it('moves nothing for a change the reader caused by opening or closing a disclosure: the header they tapped stays put', () => {
    for (const where of [AT_FOOT, { ...AT_FOOT, pinned: false, scrollTop: 300 }]) {
      expect(heightMove({ ...where, sinceTap: 0 })).toBe('none');
      expect(heightMove({ ...where, sinceTap: TAP_SETTLE_MS - 1 })).toBe('none');
    }
    // Once the disclosure has settled, a change nobody tapped for is acted on again.
    expect(heightMove({ ...AT_FOOT, sinceTap: TAP_SETTLE_MS })).toBe('foot');
    expect(heightMove({ ...AT_FOOT, pinned: false, sinceTap: TAP_SETTLE_MS })).toBe('hold');
  });
});

describe('the hold\'s bounds (the coordinator\'s, review 3478 round, review 3607 F1)', () => {
  it('never holds while the scroller reports the list moving, whatever moves it', () => {
    expect(heightMove(UP)).toBe('hold');
    expect(heightMove({ ...UP, sinceMove: 0 }), 'a scroll event just now: a fling, a smooth scroll, a key, code').toBe('none');
    expect(heightMove({ ...UP, sinceMove: MOVE_SETTLE_MS - 1 })).toBe('none');
    expect(heightMove({ ...UP, sinceMove: MOVE_SETTLE_MS })).toBe('hold');
  });

  it('never holds for a change that came with an item at either end: appends are the foot follow\'s', () => {
    expect(heightMove({ ...UP, newItem: true })).toBe('none');
    // The foot follow is not bounded by them: a reader at the foot is still followed.
    expect(heightMove({ ...AT_FOOT, newItem: true })).toBe('foot');
    expect(heightMove({ ...AT_FOOT, sinceMove: 0 })).toBe('foot');
  });
});

describe('holdShift', () => {
  it('scrolls by how far the item at the top of the view moved, and not for rounding', () => {
    expect(holdShift(-258, -208, false)).toBe(50);
    expect(holdShift(10, 4, false)).toBe(-6);
    expect(holdShift(10, 10.6, false)).toBe(0);
  });

  it('puts nothing back when the list moved between the change and the compare', () => {
    expect(holdShift(-258, -208, true), 'the difference holds the reader\'s own movement').toBe(0);
  });
});

describe('rows put before the first (desktop polish wave 175)', () => {
  it('a prepend is held for a reader above the foot, though it came with an item at an end', () => {
    expect(heightMove({ ...UP, newItem: true, prepended: true })).toBe('hold');
    expect(heightMove({ ...UP, newItem: true, prepended: false })).toBe('none');
  });

  it('a reader at the foot stays at the foot; a moving list and a tap are left alone, as for any change', () => {
    expect(heightMove({ ...AT_FOOT, newItem: true, prepended: true })).toBe('foot');
    expect(heightMove({ ...UP, newItem: true, prepended: true, sinceMove: MOVE_SETTLE_MS - 1 })).toBe('none');
    expect(heightMove({ ...UP, newItem: true, prepended: true, sinceTap: TAP_SETTLE_MS - 1 })).toBe('none');
  });
});

describe('prependShift: how far the rows moved, by key', () => {
  it('the rows a page put on top, counted by where a row the reader sees went, not by how many were added', () => {
    // Three rows on top; the old first divider went at the join, so four were added and one taken.
    expect(prependShift(['div-a', 'a', 'b', 'c'], ['p1', 'p2', 'p3', 'p4', 'a', 'b', 'c'], 'b')).toBe(3);
  });

  it('a row the join replaced (a stretch that took the page\'s calls) is stood in for by the next one down', () => {
    expect(prependShift(['activity-t5', 'a', 'b'], ['p', 'activity-t1', 'a', 'b'], 'activity-t5')).toBe(1);
  });

  it('nothing on top (the first row the same): a shift of 0, found', () => {
    expect(prependShift(['a', 'b'], ['a', 'b', 'c'], 'b')).toBe(0);
  });

  it('desktop polish wave 179, A1: no row in both lists (a new file) is its own answer, never a shift of 0', () => {
    // The list adds the lead difference to a FOUND shift only: a 0 here read as "found" moved virtuoso's first index on
    // a list nothing was put before.
    expect(prependShift(['a', 'b'], ['x', 'y'], 'a')).toBeNull();
    expect(prependShift([], ['x'], null)).toBeNull();
    expect(prependShift(['a'], [], 'a')).toBeNull();
  });

  it('wave 179, fix round 1, F1: a row with no key (from no transcript file) is never the row in common', () => {
    // The working pulse and a pending send outlive a change of file; the list hands them in as null.
    expect(prependShift(['a', 'b', null], ['x', 'y', null], 'a')).toBeNull();
    expect(prependShift([null, 'a'], [null, 'x', 'a'], null)).toBe(1);
    expect(prependShift(['p', 'a', null], ['a', null], 'a')).toBe(-1);
  });

  it('rows taken from the top move it the other way', () => {
    expect(prependShift(['o1', 'o2', 'a', 'b'], ['a', 'b'], 'a')).toBe(-2);
  });
});

describe('footLeft: the foot left the reader, or the reader left the foot (desktop polish wave 175, item 6a)', () => {
  const GREW = { pinned: true, settling: false, movedUp: false, sinceTap: null };
  it('growth below the reader, or a view that shrank, takes them back to the foot', () => {
    expect(footLeft(GREW)).toBe('foot');
    expect(footLeft({ ...GREW, sinceTap: TAP_SETTLE_MS + 1 })).toBe('foot');
  });

  it('a reader who moved the scroller up leaves the foot', () => {
    expect(footLeft({ ...GREW, movedUp: true })).toBe('leave');
  });

  it('a change the reader caused by tapping a disclosure leaves them where they tapped', () => {
    expect(footLeft({ ...GREW, sinceTap: TAP_SETTLE_MS - 1 })).toBe('leave');
  });

  it('while the column settles, a pinned reader is taken back whatever moved', () => {
    expect(footLeft({ pinned: true, settling: true, movedUp: true, sinceTap: 0 })).toBe('foot');
  });

  it('wave 237, fix round 1: a reader who was not at the foot is never moved, settling or not', () => {
    for (const settling of [true, false]) {
      for (const movedUp of [true, false]) {
        for (const sinceTap of [null, 0, TAP_SETTLE_MS + 1]) {
          expect(footLeft({ pinned: false, settling, movedUp, sinceTap }), `settling ${settling}, movedUp ${movedUp}, sinceTap ${sinceTap}`)
            .toBe('leave');
        }
      }
    }
  });

  it('wave 237, fix round 1: the end of a prepend settle asks with movedUp set, so only the column\'s settle takes the reader back', () => {
    // The list moved since the rows came: outside the settle the reader stays where it went, as before this round.
    expect(footLeft({ pinned: true, settling: false, movedUp: true, sinceTap: null })).toBe('leave');
    // Inside it, a reader at the foot goes back to the foot (the reopen left the scroller a few pixels short of it).
    expect(footLeft({ pinned: true, settling: true, movedUp: true, sinceTap: null })).toBe('foot');
  });
});

describe('pageTook: the page has the height the list reported (desktop polish wave 237, fix round 1)', () => {
  it('a page still growing to the reported height has not taken it (measured at a reopen: 2405 reported, 2393 drawn)', () => {
    expect(pageTook({ reported: 2405, scrollHeight: 2393, rounded: 2 })).toBe(false);
  });

  it('a page short of the sum by the rows\' rounding alone has taken it (the same reopen at rest: 2403)', () => {
    expect(pageTook({ reported: 2405, scrollHeight: 2403, rounded: 2 })).toBe(true);
    // Without the rounding set aside, the page at rest would never have the height, and the list would never write.
    expect(pageTook({ reported: 2405, scrollHeight: 2403, rounded: 0 })).toBe(false);
  });

  it('a whole pixel of the page\'s own rounding is the height; more is not', () => {
    expect(pageTook({ reported: 1000, scrollHeight: 1000 - PAGE_TOOK_PX, rounded: 0 })).toBe(true);
    expect(pageTook({ reported: 1000, scrollHeight: 999 - PAGE_TOOK_PX, rounded: 0 })).toBe(false);
  });

  it('a page taller than the list reported (a list shorter than its view) has it', () => {
    expect(pageTook({ reported: 400, scrollHeight: 600, rounded: 0 })).toBe(true);
  });
});
