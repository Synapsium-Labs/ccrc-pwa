// The chat list's wiring of the above-reader hold and its bounds (desktop polish wave 168, review 3607 F1 and F7).
//
// `footFollow.ts#heightMove` decides and `foot-follow.test.ts` pins the decision; this file pins what the list feeds it
// and what it does with the answer, so cutting a bound in `ChatList.tsx` (not only in the decider) turns a case red:
//  - a static reader is held when a row above them changes size, and the hold keeps its own baseline (no drift);
//  - the list moving for any reason the scroller reports (a scroll event, whatever moved it) holds nothing, and a move
//    between the change and the compare holds nothing either;
//  - the hold's own correcting write is not taken for the list moving;
//  - a change that came with an item at an end of the list holds nothing;
//  - a tap on a disclosure holds nothing (the header the reader tapped stays).
//
// jsdom lays nothing out, so the stand-in list draws its rows INSIDE the scroller it hands over, and every row's place is
// computed from a height model: rows stacked in DOM order, each 100px unless the case changes it, less the scroller's
// position. Frames run by hand, in the browser's order: the scroll event a position change owes, then the frame callbacks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { ChatEvent } from '../../shared/api';
import { SkinSetProvider } from '../src/skins/frame';
import { REFINED_SET } from '../src/skins/refined/parts';
import { NO_PAGING, type OlderPaging } from '../src/session/olderPages';
import type { PendingSend } from '../src/stores/session';

const lay = vi.hoisted(() => ({
  scroller: null as HTMLElement | null,
  /** The scroller's position, and whether a change of it owes a scroll event the next frame dispatches. */
  top: 0,
  owed: false,
  /** Row heights by row key; a row not named is 100px. */
  heights: new Map<string, number>(),
  /** Whether a write to the scroller lands on a whole pixel, as a browser rounds a position to its device pixels. */
  round: false,
  props: null as Record<string, unknown> | null,
  /** Every `scrollToIndex` the list asked of virtuoso (the list's one way to the foot, `toFoot`). */
  toIndex: [] as unknown[],
}));

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: React.forwardRef((props: Record<string, unknown>, ref: React.Ref<unknown>) => {
      lay.props = props;
      React.useImperativeHandle(ref, () => ({ scrollToIndex: (o: unknown) => { lay.toIndex.push(o); } }));
      const own = React.useCallback((el: HTMLDivElement | null) => {
        if (el !== null) {
          Object.defineProperty(el, 'scrollTop', {
            configurable: true,
            get: () => lay.top,
            set: (v: number) => { const at = lay.round ? Math.round(v) : v; if (at !== lay.top) { lay.top = at; lay.owed = true; } },
          });
          Object.defineProperty(el, 'clientHeight', { configurable: true, value: 600 });
          // The rows' heights stacked (wave 237, fix round 1): jsdom's 0 put every scroll at the foot (`footTop`).
          Object.defineProperty(el, 'scrollHeight', {
            configurable: true,
            get: () => [...el.querySelectorAll<HTMLElement>('[data-row-key]')]
              .reduce((sum, r) => sum + (lay.heights.get(r.dataset.rowKey!) ?? 100), 0),
          });
          // Virtuoso moves its scroller only through these two (fix round 1, F1: the list notes where each left it).
          el.scrollTo = ((o: ScrollToOptions) => { el.scrollTop = o.top ?? el.scrollTop; }) as HTMLElement['scrollTo'];
          el.scrollBy = ((o: ScrollToOptions) => { el.scrollTop += o.top ?? 0; }) as HTMLElement['scrollBy'];
        }
        lay.scroller = el;
        (lay.props!.scrollerRef as (el: HTMLElement | null) => void)(el);
      }, []);
      const count = props.totalCount as number;
      // Virtuoso hands its callbacks its own index, which counts from `firstItemIndex` (wave 175).
      const first = (props.firstItemIndex as number | undefined) ?? 0;
      const key = props.computeItemKey as (i: number) => string | number;
      const content = props.itemContent as (i: number) => React.ReactNode;
      const rows: React.ReactNode[] = [];
      for (let i = 0; i < count; i += 1) rows.push(React.createElement('div', { key: key(first + i), 'data-index': i }, content(first + i)));
      return React.createElement('div', { ref: own, 'data-testid': 'scroller' }, rows);
    }),
  };
});

const { ChatList } = await import('../src/session/ChatList');

// ---- the clock, the frames and the layout ------------------------------------------------------------------------------
let clock = 0;
const frames: FrameRequestCallback[] = [];
const rect = (top: number, height: number): DOMRect =>
  ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
const rowsIn = (s: HTMLElement): HTMLElement[] => [...s.querySelectorAll<HTMLElement>('[data-row-key]')];
const heightOf = (key: string): number => lay.heights.get(key) ?? 100;

beforeEach(() => {
  clock = 0;
  frames.length = 0;
  lay.top = 0;
  lay.owed = false;
  lay.round = false;
  lay.heights.clear();
  lay.toIndex.length = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function place(this: HTMLElement): DOMRect {
    const s = lay.scroller;
    if (s === null) return rect(0, 0);
    if (this === s) return rect(0, 600);
    const key = this.dataset.rowKey;
    if (key === undefined) return rect(0, 0);
    let y = 0;
    for (const row of rowsIn(s)) {
      const h = heightOf(row.dataset.rowKey!);
      if (row === this) return rect(y - lay.top, h);
      y += h;
    }
    return rect(0, 0);
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  lay.scroller = null;
  lay.props = null;
});

/** One frame, in the browser's order: the scroll event a position change owes, then every frame callback queued
 *  (those queued while it runs, by the scroll event, included). */
const frame = (): void => act(() => {
  if (lay.owed) {
    lay.owed = false;
    lay.scroller!.dispatchEvent(new Event('scroll'));
  }
  for (const f of frames.splice(0)) f(clock);
});
/** The list reports its total height. */
const reports = (h: number): void => act(() => { (lay.props!.totalListHeightChanged as (h: number) => void)(h); });
const total = (): number => rowsIn(lay.scroller!).reduce((sum, r) => sum + heightOf(r.dataset.rowKey!), 0);
/** The row at `index` (DOM order) changes size by `by` px, and the list reports it. */
const resize = (index: number, by: number): void => {
  const key = rowsIn(lay.scroller!)[index]!.dataset.rowKey!;
  lay.heights.set(key, heightOf(key) + by);
  reports(total());
};

// ---- the session ---------------------------------------------------------------------------------------------------------
const TS = '2026-11-22T10:00:00.000Z';
/** Thirty turns of prose, with one tool stretch (a disclosure with `aria-expanded`) in each. */
function session(turns = 30): ChatEvent[] {
  const events: ChatEvent[] = [];
  for (let i = 0; i < turns; i += 1) {
    events.push({ kind: 'user', uuid: `q${i}`, ts: TS, text: `Step ${i}.` });
    events.push({ kind: 'assistant', uuid: `a${i}`, ts: TS, text: `Reading for step ${i}.` });
    events.push({ kind: 'tool_use', uuid: `u${i}`, ts: TS, toolId: `t${i}`, name: 'Read', input: JSON.stringify({ file_path: `/repo/a${i}.ts` }) });
    events.push({ kind: 'tool_result', ts: TS, toolId: `t${i}`, text: 'ok', isError: false });
  }
  return events;
}
/** The session as the list is handed it; `tail` is what trails the rows and belongs to no transcript file: the working
 *  pulse (`busy`) and the sends still pending (wave 179, fix round 1, F1). */
interface Tail { readonly busy?: boolean; readonly pending?: PendingSend[] }
const view = (events: ChatEvent[], older?: OlderPaging, tail: Tail = {}, set: typeof REFINED_SET = REFINED_SET) => (
  <SkinSetProvider set={set}>
    <ChatList id="s" events={events} pending={tail.pending ?? []} busy={tail.busy ?? false} onRetry={() => {}} onDiscard={() => {}} older={older} onLoadOlder={() => {}} />
  </SkinSetProvider>
);
/** Where the row `key` stands from the scroller's top, by the height model. */
const topOfRow = (key: string): number => {
  const row = rowsIn(lay.scroller!).find((r) => r.dataset.rowKey === key);
  expect(row, `no row ${key}`).toBeDefined();
  return row!.getBoundingClientRect().top;
};

/** Mount, and leave a reader resting 1050px down a 100px-per-row list (the row at index 10 crossing the top of the view,
 *  50px of it above), the list's first height reported long ago. */
function resting(events = session(), tail: Tail = {}) {
  const mounted = render(view(events, undefined, tail));
  expect(rowsIn(lay.scroller!).length, 'the stand-in list drew no rows inside its scroller').toBeGreaterThan(20);
  lay.scroller!.scrollTop = 1050;
  frame();
  reports(total());
  frame();
  clock += 1000;
  return mounted;
}

describe('the list\'s hold of a reader above the foot (review 3607 F1, F7)', () => {
  it('holds a static reader when a row above them grows or shrinks', () => {
    resting();
    resize(2, 50);
    frame();
    expect(lay.top, 'a row above grew by 50px and the reader was not held').toBe(1100);
    clock += 1000;
    resize(3, -30);
    frame();
    expect(lay.top, 'a row above shrank by 30px and the reader was not held').toBe(1070);
  });

  it('holds nothing while the scroller reports the list moving, whatever moved it', () => {
    resting();
    // A scroll no input event announced: a fling's momentum, a smooth scroll, a key with focus on the page, code.
    lay.scroller!.scrollTop = 1080;
    clock += 16;
    frame();
    clock += 50;
    resize(2, 50);
    frame();
    expect(lay.top, 'the hold wrote the scroller while it was moving').toBe(1080);
  });

  it('holds nothing when the list moves between the change and the compare', () => {
    resting();
    resize(2, 50);
    lay.scroller!.scrollTop += 30; // a scroll lands before the frame the hold compares in
    clock += 8;
    frame();
    expect(lay.top, 'the hold set back a reader who moved after the change').toBe(1080);
  });

  it('does not take its own correcting write for the list moving', () => {
    resting();
    resize(2, 50);
    frame();
    expect(lay.top).toBe(1100);
    frame(); // the scroll event the hold's own write owes
    clock += 50;
    resize(3, 40);
    frame();
    expect(lay.top, 'the hold\'s own write stopped the next hold').toBe(1140);
  });

  it('keeps the place it holds as its baseline, so changes under a pixel add up and are put back', () => {
    resting();
    resize(2, 0.6);
    frame();
    expect(lay.top, 'a change under a pixel is not a move').toBe(1050);
    clock += 1000;
    resize(2, 0.6);
    frame();
    expect(lay.top, 'two changes under a pixel drifted the reader by their sum').toBeCloseTo(1051.2, 5);
  });

  it('holds nothing for a change that came with an item at an end of the list', () => {
    const events = session();
    const { rerender } = resting(events);
    rerender(view([...events, { kind: 'assistant', uuid: 'a-new', ts: TS, text: 'One more thing.' }]));
    resize(2, 50); // in the same report as the item arriving
    frame();
    expect(lay.top, 'the hold acted on a change that came with a new item').toBe(1050);
  });

  it('holds nothing for a change the reader caused by tapping a disclosure', () => {
    resting();
    const disclosure = lay.scroller!.querySelector<HTMLElement>('[aria-expanded]');
    expect(disclosure, 'no disclosure in the list').not.toBeNull();
    fireEvent.click(disclosure!);
    clock += 100;
    resize(2, 50);
    frame();
    expect(lay.top, 'a tap\'s change was held').toBe(1050);
  });
});

describe('carried from the tool-stretch reviews (desktop polish wave 175, item 6)', () => {
  it('a scroll that moved the scroller in the frame before its event (a smooth scroll\'s first step) is not written over', () => {
    resting();
    resize(2, 50);
    lay.top += 30; // the position moved; its scroll event comes a frame later
    clock += 8;
    frame();
    expect(lay.top, 'the hold wrote over a scroll that had begun').toBe(1080);
  });

  it('the scroll event after the hold\'s write is the reader\'s when they moved the scroller since: the list is moving', () => {
    resting();
    resize(2, 50);
    frame();
    expect(lay.top).toBe(1100);
    lay.top += 40; // the reader scrolls before the event the hold's write owes is dispatched
    frame();
    clock += 50;
    resize(3, 25); // not the reader's 40, so a hold would show
    frame();
    expect(lay.top, 'a reader\'s scroll was taken for the hold\'s own write, and the list was held while moving').toBe(1140);
  });

  it('a position the browser rounds is put back with the next change, never taken as the new place to hold', () => {
    lay.round = true;
    resting();
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    for (let n = 0; n < 6; n += 1) {
      resize(2, 50.6);
      frame();
      frame(); // the event the write owes
      clock += 1000;
    }
    expect(Math.abs(topOfRow(key) - was), 'rounded writes drifted the reader').toBeLessThan(0.75);
  });
});

describe('rows put before the first: an older page (desktop polish wave 175)', () => {
  /** Virtuoso settles a prepend first; the list corrects once the scroller has been quiet for its frames. */
  const settle = (): void => { for (let i = 0; i < 5; i += 1) frame(); };

  const paged = (n: number): ChatEvent[] => Array.from({ length: n }, (_, i) => ({
    kind: 'user' as const, uuid: `old${i}`, ts: TS, text: `Older ${i}.`,
  }));

  it('keeps the row the reader is looking at in place when a page lands above them, by its key', () => {
    const events = session();
    const { rerender } = resting(events);
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    settle();
    expect(topOfRow(key), 'the row the reader was reading moved when the page landed').toBeCloseTo(was, 5);
  });

  it('holds the next row down when the page changes the row at the join (the first time divider goes)', () => {
    const events = session();
    const { rerender } = render(view(events));
    lay.scroller!.scrollTop = 10;
    frame();
    reports(total());
    frame();
    clock += 1000;
    const keys = rowsIn(lay.scroller!).map((r) => r.dataset.rowKey!);
    expect(keys[0]!.startsWith('div-'), 'the list opened without its first time divider').toBe(true);
    const second = keys[1]!;
    const was = topOfRow(second);
    rerender(view([...paged(5), ...events], { ...NO_PAGING, edge: 'more', rows: 5 }));
    expect(rowsIn(lay.scroller!).map((r) => r.dataset.rowKey!), 'the join kept its divider').not.toContain(keys[0]);
    reports(total());
    settle();
    expect(topOfRow(second), 'the row under the join moved when the page landed').toBeCloseTo(was, 5);
  });

  it('a reader who moves while the page settles is left where they moved, never set back', () => {
    const events = session();
    const { rerender } = resting(events);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    lay.scroller!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
    lay.scroller!.scrollTop = 900;
    settle();
    expect(lay.top, 'the settle set back a reader who moved').toBe(900);
  });

  it('fix round 1, F1: a list that moves with no input event while the page settles (a fling, a thumb dragged) is not set back', () => {
    const events = session();
    const { rerender } = resting(events);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    // The finger came down before the page (or none did): only the scroller says the list moved.
    lay.scroller!.scrollTop = 900;
    settle();
    expect(lay.top, 'the settle set back movement no input event announced').toBe(900);
  });

  it('fix round 1, F1: the list\'s own write while the page settles is not the reader moving: the row is held', () => {
    const events = session();
    const { rerender } = resting(events);
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    // Virtuoso's own compensation, from its estimates: 300px of the 1,200 the page added.
    act(() => { lay.scroller!.scrollBy({ top: 300 }); });
    settle();
    expect(topOfRow(key), 'the list\'s own write was taken for the reader, and the row was not held').toBeCloseTo(was, 5);
  });

  it('fix round 2, A3: the list\'s write through scrollTo is its own too: the row is held', () => {
    const events = session();
    const { rerender } = resting(events);
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    act(() => { lay.scroller!.scrollTo({ top: lay.top + 300 }); });
    settle();
    expect(topOfRow(key), 'a scrollTo write was taken for the reader, and the row was not held').toBeCloseTo(was, 5);
  });

  it('fix round 2, A3: a move after the list\'s own write, with no input event, is the reader\'s: left where it went', () => {
    const events = session();
    const { rerender } = resting(events);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    // Virtuoso writes (so the list knows where it left the scroller), then the scroller moves on, by no write of its own and
    // with no input event: a fling under way. Both before the next scroll event.
    act(() => { lay.scroller!.scrollBy({ top: 300 }); });
    const went = lay.top + 200;
    lay.scroller!.scrollTop = went;
    settle();
    expect(lay.top, 'the settle set back a move made after the list\'s own write').toBe(went);
  });

  it('fix round 2, A2: a scroll whose frame comes after a page has landed reads no anchor: the settle holds the reader\'s row', () => {
    const events = session();
    const { rerender } = resting(events);
    // The reader moves up 50px; the scroll event queues its read of the anchor for the next frame.
    lay.scroller!.scrollTop = 1000;
    lay.owed = false;
    act(() => { lay.scroller!.dispatchEvent(new Event('scroll')); });
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    // Before that frame, a page lands: the rows at the top of the view are the page's until virtuoso moves the scroller.
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    settle();
    expect(topOfRow(key), 'the anchor was read off the page\'s rows, and the reader\'s row was not held').toBeCloseTo(was, 5);
  });

  describe('desktop polish wave 237, fix round 1: a settle that ends with the list moved, while the column settles', () => {
    const FOOT = { index: 'LAST', align: 'end' };
    const atBottom = (b: boolean): void => act(() => { (lay.props!.atBottomStateChange as (b: boolean) => void)(b); });
    /** Mount, the reader resting at the foot, inside the column's opening settle (`Column.settling`, 1 s). */
    function atFoot(events = session()) {
      const mounted = render(view(events));
      lay.scroller!.scrollTop = total() - 600;
      frame();
      reports(total());
      frame();
      atBottom(true);
      clock += 100;
      lay.toIndex.length = 0;
      return mounted;
    }
    /** A reopen's backlog lands as a prepend, and the browser moves the scroller with no write of the list's own (it
     *  clamped as the content shrank), 10px short of where it stood. */
    const reopen = (rerender: (ui: ReturnType<typeof view>) => void, events: ChatEvent[], set = REFINED_SET): void => {
      rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }, {}, set));
      reports(total());
      lay.scroller!.scrollTop = lay.top - 10;
    };

    it('a reader at the foot is taken back to it', () => {
      const events = session();
      const { rerender } = atFoot(events);
      reopen(rerender, events);
      settle();
      expect(lay.toIndex, 'the settle left a reader at the foot where the clamp put them, short of the foot').toContainEqual(FOOT);
    });

    it('a reader\'s own wheel ends the settling: they are left where the list went', () => {
      const events = session();
      const { rerender } = atFoot(events);
      lay.scroller!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
      reopen(rerender, events);
      const went = lay.top;
      settle();
      expect(lay.toIndex, 'the settle took a reader who had wheeled to the foot').toEqual([]);
      expect(lay.top, 'the settle moved a reader who had wheeled').toBe(went);
    });

    it('once the column has settled, the list moving is the reader\'s: left where it went, as before', () => {
      const events = session();
      const { rerender } = atFoot(events);
      clock += 1000;
      reopen(rerender, events);
      const went = lay.top;
      settle();
      expect(lay.toIndex, 'the settle took the reader to the foot after the column had settled').toEqual([]);
      expect(lay.top).toBe(went);
    });

    it('a reader who was not at the foot is never moved, though the column settles', () => {
      const events = session();
      const { rerender } = resting(events);
      // The stand-in reports its first height inside the opening settle before anything says the reader left the foot.
      lay.toIndex.length = 0;
      // The column settled long ago: the reader moves up, and virtuoso reports they left the foot.
      lay.scroller!.scrollTop = lay.top - 200;
      frame();
      atBottom(false);
      expect(lay.toIndex, 'the reader moving up was taken back to the foot').toEqual([]);
      const set = { ...REFINED_SET }; // a skin switch settles the column again (`Column.resettle`)
      rerender(view(events, undefined, {}, set));
      frame();
      lay.toIndex.length = 0;
      reopen(rerender, events, set);
      const went = lay.top;
      settle();
      expect(lay.toIndex, 'the settle took a reader who was not at the foot to it').toEqual([]);
      expect(lay.top).toBe(went);
    });

    it('a reader who leaves the foot while the page settles is not taken back when the column settles again', () => {
      const events = session();
      const { rerender } = atFoot(events);
      const older = [...paged(12), ...events];
      rerender(view(older, { ...NO_PAGING, edge: 'more', rows: 12 }));
      reports(total());
      // The reader wheels up while the page settles, and virtuoso reports they left the foot.
      lay.scroller!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
      lay.scroller!.scrollTop = lay.top - 200;
      frame();
      atBottom(false);
      expect(lay.toIndex, 'the reader wheeling up was taken back to the foot').toEqual([]);
      // A skin switch settles the column again (`Column.resettle`) before the page's settle ends.
      rerender(view(older, { ...NO_PAGING, edge: 'more', rows: 12 }, {}, { ...REFINED_SET }));
      const went = lay.top;
      settle();
      expect(lay.toIndex, 'the settle took a reader who had left the foot back to it').toEqual([]);
      expect(lay.top, 'the settle moved a reader who had left the foot').toBe(went);
    });

    // While the column settles, a move away from the foot with no input of the reader's is the list's doing, not theirs:
    // the rule main applies when the list reports the foot left (since wave 175), and the older page's settle end applies
    // it to a reader the list still marks at the foot. Once the list reports them away, or any input of theirs arrives,
    // they are not taken back (the cases above).
    it('during the column\'s settle, a reader still marked at the foot who is moved with no input is taken back at the page\'s settle end', () => {
      const events = session();
      const { rerender } = atFoot(events);
      rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
      reports(total());
      lay.scroller!.scrollTop = lay.top - 200; // no wheel, key, touch or pointer, and no report of leaving the foot
      frame();
      expect(lay.toIndex).toEqual([]);
      settle();
      expect(lay.toIndex, 'the settle left a reader the list marks at the foot where the list moved them').toEqual([FOOT]);
    });

    it('during the column\'s settle, a reader moved with no input whom the list reports off the foot is put back at once, as on main', () => {
      const events = session();
      const { rerender } = atFoot(events);
      rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
      reports(total());
      lay.scroller!.scrollTop = lay.top - 200; // no wheel, key, touch or pointer
      frame();
      atBottom(false);
      expect(lay.toIndex, 'the list\'s report of leaving the foot, while the column settles, did not put the reader back').toEqual([FOOT]);
      settle();
      // Two: the report put the reader back and kept them marked at the foot, so the page's settle end writes to the foot
      // again. The second write repeats the first and changes nothing on the page.
      expect(lay.toIndex).toEqual([FOOT, FOOT]);
    });

    /** As the column opens: the list moves on its own, 27px up with no input event (virtuoso correcting its estimates),
     *  and the last row then measures 27px taller. Against the height before it the reader stands 27px off the foot,
     *  and the list is moving: `heightMove` alone answers `none`. */
    const opening = (): void => {
      lay.scroller!.scrollTop = lay.top - 27;
      clock += 16;
      frame();
      clock += 16;
      resize(rowsIn(lay.scroller!).length - 1, 27);
    };

    it('B: a height change while the column settles takes a reader at the foot back to it', () => {
      atFoot();
      opening();
      frame();
      expect(lay.toIndex, 'a reader at the foot was left short of it as the column opened').toContainEqual(FOOT);
    });

    it('B: the write comes in the frame after the report, not in it', () => {
      atFoot();
      opening();
      expect(lay.toIndex, 'the list wrote to the foot inside the height report').toEqual([]);
      frame();
      expect(lay.toIndex, 'the frame after the report did not take the reader to the foot').toContainEqual(FOOT);
    });

    /** As `opening`, but the list reports 10px more than the page has yet: the last row grows on the page only later,
     *  with no report of its own (measured at a reopen: the list said 2405 while the page stood 2393, then 2403). */
    const ahead = (): void => {
      lay.scroller!.scrollTop = lay.top - 27;
      clock += 16;
      frame();
      clock += 16;
      reports(total() + 10);
    };
    /** The page takes the height the list reported, with no further report. */
    const pageCatchesUp = (): void => {
      const rows = rowsIn(lay.scroller!);
      const key = rows[rows.length - 1]!.dataset.rowKey!;
      lay.heights.set(key, heightOf(key) + 10);
    };

    it('B: a page still short of the reported height gets no write, and gets it once it has the height', () => {
      atFoot();
      ahead();
      frame();
      expect(lay.toIndex, 'the list wrote to the foot of a page shorter than the height it reported').toEqual([]);
      frame();
      expect(lay.toIndex, 'the list wrote to the foot of a page shorter than the height it reported').toEqual([]);
      pageCatchesUp();
      frame();
      expect(lay.toIndex, 'the page took the height and the reader was not taken to the foot').toContainEqual(FOOT);
    });

    it('B: a page short of the list\'s sum by the rows\' rounding alone has the height (`data-known-size`)', () => {
      atFoot();
      // Virtuoso knows the last row 3px taller than the page draws it, as it rounds each row's size to the pixel.
      const rows = rowsIn(lay.scroller!);
      const last = rows[rows.length - 1]!;
      last.setAttribute('data-known-size', String(heightOf(last.dataset.rowKey!) + 3));
      lay.scroller!.scrollTop = lay.top - 27;
      clock += 16;
      frame();
      clock += 16;
      reports(total() + 3);
      frame();
      expect(lay.toIndex, 'a page at rest, short of the sum by rounding alone, was waited on as if still growing').toContainEqual(FOOT);
    });

    it('B: the reader\'s own input between the report and the write ends it', () => {
      atFoot();
      opening();
      lay.scroller!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
      frame();
      expect(lay.toIndex, 'the frame took a reader who wheeled after the report').toEqual([]);
    });

    it('B: the reader\'s own input while the list waits for the page ends the wait', () => {
      atFoot();
      ahead();
      frame();
      lay.scroller!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'ArrowUp' }));
      pageCatchesUp();
      frame();
      expect(lay.toIndex, 'the wait took a reader who pressed a key while it waited').toEqual([]);
    });

    it('B: the wait ends with the column\'s settle', () => {
      atFoot();
      ahead();
      frame();
      expect(lay.toIndex).toEqual([]);
      clock += 1000;
      pageCatchesUp();
      frame();
      frame();
      expect(lay.toIndex, 'the wait wrote to the foot after the column had settled').toEqual([]);
    });

    it('B: a later report while the list waits for the page: one write to the foot, from the later report\'s frame', () => {
      atFoot();
      ahead();
      frame();
      expect(lay.toIndex).toEqual([]);
      reports(total() + 10); // the list reports again while it waits
      pageCatchesUp();
      const was = lay.top;
      frame(); // the wait's frame, then the later report's
      expect(lay.toIndex, 'the wait went on for a report a later one superseded').toEqual([FOOT]);
      expect(lay.top, 'the earlier report\'s frame wrote the scroller').toBe(was);
    });

    it('B: two reports before their frame: one write to the foot, from the later report\'s frame', () => {
      atFoot();
      opening();
      resize(rowsIn(lay.scroller!).length - 1, 3); // the last row measures again before the frame
      const was = lay.top;
      frame();
      expect(lay.toIndex, 'the earlier report\'s frame asked as well as the later one\'s').toEqual([FOOT]);
      expect(lay.top, 'the earlier report\'s frame wrote the scroller').toBe(was);
    });

    it('B: a page landing while the list waits for the page\'s height: no write to the foot until the page has settled', () => {
      const events = session();
      const { rerender } = atFoot(events);
      ahead();
      frame();
      expect(lay.toIndex).toEqual([]);
      reopen(rerender, events); // a page lands; the browser moves the scroller as its content changes
      pageCatchesUp();
      frame();
      expect(lay.toIndex, 'the wait wrote to the foot while the page settled').toEqual([]);
      settle();
      expect(lay.toIndex, 'the settle did not take the reader to the foot, or the wait wrote as well').toEqual([FOOT]);
    });

    it('B: a wait that ends without a write reads the reader\'s place: a later change is held from there', () => {
      atFoot();
      ahead();
      frame();
      // While it waits, a row above the reader takes the height, with no report (the page catches up above them).
      const above = rowsIn(lay.scroller!)[2]!.dataset.rowKey!;
      lay.heights.set(above, heightOf(above) + 10);
      clock += 1000; // the column settles: the wait ends, with no write
      frame();
      expect(lay.toIndex).toEqual([]);
      const was = lay.top;
      clock += 300;
      resize(1, 0); // a later change, with nothing above the reader moved by it
      frame();
      expect(lay.toIndex).toEqual([]);
      expect(lay.top, 'the hold put back a move the wait\'s end had not read as the reader\'s place').toBe(was);
    });

    it('B: the reader\'s own touch while the list waits for the page ends the wait', () => {
      atFoot();
      ahead();
      frame();
      lay.scroller!.dispatchEvent(new Event('touchstart', { bubbles: true }));
      pageCatchesUp();
      frame();
      expect(lay.toIndex, 'the wait took a reader who touched the list while it waited').toEqual([]);
    });

    it('B: the reader\'s own pointer while the list waits for the page ends the wait', () => {
      atFoot();
      ahead();
      frame();
      lay.scroller!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      pageCatchesUp();
      frame();
      expect(lay.toIndex, 'the wait took a reader who pressed a pointer on the list while it waited').toEqual([]);
    });

    it('a reader at the foot who closes the newest stretch follows a live row whose report comes before the close\'s frame', () => {
      const events = session();
      const { rerender } = atFoot(events);
      clock += 1000; // the column has settled
      const stretch = [...lay.scroller!.querySelectorAll<HTMLElement>('[aria-expanded]')].pop()!;
      const row = stretch.closest<HTMLElement>('[data-row-key]')!.dataset.rowKey!;
      fireEvent.click(stretch); // the tap
      clock += 30;
      // The close: the newest stretch shrinks, the browser clamps the scroller to the new foot, and the list reports.
      lay.heights.set(row, heightOf(row) - 96);
      lay.scroller!.scrollTop = total() - 600;
      reports(total());
      // A live row lands and the list reports it, before the close's frame (a slow frame under load).
      clock += 75;
      rerender(view([...events, { kind: 'assistant', uuid: 'live-after-close', ts: TS, text: 'A live row.' }]));
      reports(total());
      frame(); // the close's frame; the live row's report wrote in the report and queued no frame
      expect(lay.toIndex, 'the live row was read as the tap\'s doing: the reader at the foot was not followed').toEqual([FOOT]);
    });

    /** As above, as measured in Chrome (fix round 3): the live row's report comes while the page stands about 100px short
     *  of the height reported, so its write is clamped and leaves the scroller where it was (this mock's `scrollToIndex`
     *  never moves it); a row then measures 5px smaller and the list moves the scroller up by as much, with a report of its
     *  own; then virtuoso reports the reader off the foot. */
    function closeThenLiveRowShort(): void {
      const events = session();
      const { rerender } = atFoot(events);
      clock += 1000; // the column has settled
      const stretch = [...lay.scroller!.querySelectorAll<HTMLElement>('[aria-expanded]')].pop()!;
      const row = stretch.closest<HTMLElement>('[data-row-key]')!.dataset.rowKey!;
      fireEvent.click(stretch); // the tap
      clock += 30;
      lay.heights.set(row, heightOf(row) - 96);
      lay.scroller!.scrollTop = total() - 600;
      reports(total());
      clock += 75;
      rerender(view([...events, { kind: 'assistant', uuid: 'live-after-close', ts: TS, text: 'A live row.' }]));
      reports(total() + 100); // the page has not yet drawn the live row's full height
      expect(lay.toIndex, 'the live row\'s report did not write to the foot in the report').toEqual([FOOT]);
      clock += 90;
      frame(); // the close's frame
      clock += 1;
      resize(2, -5); // a row above the reader measures 5px smaller: a later report
      act(() => { lay.scroller!.scrollBy({ top: -5 }); }); // the list keeps the rows in view: the scroller moves up 5px
      frame();
      clock += 90;
    }

    it('fix round 3: a clamped write to the foot, a later report and the list\'s own 5px move: virtuoso\'s report off the foot takes the reader back', () => {
      closeThenLiveRowShort();
      atBottom(false);
      expect(lay.toIndex, 'the reader the live row\'s report took to the foot was left above it, read as having moved up').toEqual([FOOT, FOOT]);
    });

    it('fix round 3: the reader\'s own wheel after that write: virtuoso\'s report off the foot leaves them where they went', () => {
      closeThenLiveRowShort();
      lay.scroller!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
      lay.scroller!.scrollTop = lay.top - 120;
      frame();
      atBottom(false);
      expect(lay.toIndex, 'a reader who wheeled up after the list took them to the foot was taken back').toEqual([FOOT]);
    });

    it('B: once the column has settled, a height change is decided as before: the list moving is the reader\'s', () => {
      atFoot();
      clock += 1000;
      opening();
      const went = lay.top;
      frame();
      expect(lay.toIndex, 'a height change took the reader to the foot after the column had settled').toEqual([]);
      expect(lay.top).toBe(went);
    });

    it('B: a reader\'s own wheel ends the settling: a height change then is decided as before', () => {
      atFoot();
      lay.scroller!.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -40 }));
      opening();
      const went = lay.top;
      frame();
      expect(lay.toIndex, 'a height change took a reader who had wheeled to the foot').toEqual([]);
      expect(lay.top).toBe(went);
    });

    it('B: a reader who was not at the foot is never moved by a height change, though the column settles', () => {
      const events = session();
      const { rerender } = resting(events);
      lay.scroller!.scrollTop = lay.top - 200;
      frame();
      atBottom(false);
      const set = { ...REFINED_SET }; // a skin switch settles the column again (`Column.resettle`)
      rerender(view(events, undefined, {}, set));
      frame();
      lay.toIndex.length = 0;
      clock += 300; // past the reader's own move: the list is still, and the change is held
      const was = lay.top;
      resize(2, 50); // a row above the reader grows
      frame();
      expect(lay.toIndex, 'a height change took a reader who was not at the foot to it').toEqual([]);
      expect(lay.top, 'the reader was not held where they read').toBe(was + 50);
    });
  });

  const reset: ChatEvent = { kind: 'system', uuid: 'local-reset-1', ts: TS, text: 'Session context reset' };
  /** The same thirty turns, as another transcript file holds them: every row's own key differs. */
  const otherFile = (): ChatEvent[] => session().map((e): ChatEvent => (e.kind === 'tool_result' ? { ...e, toolId: `x-${e.toolId}` }
    : e.kind === 'tool_use' ? { ...e, uuid: `x-${e.uuid}`, toolId: `x-${e.toolId}` } : { ...e, uuid: `x-${e.uuid}` }));
  const sending: PendingSend = { key: 'p1', text: 'One more thing.', state: 'sending' };

  // Wave 179, fix round 1, F1: the working pulse and a pending send belong to no file, so they survive a change of
  // transcript; they are no row in common, or the lead difference is added to a shift found on them alone.
  for (const [name, tail] of [
    ['idle', {}], ['busy (the working pulse trails)', { busy: true }], ['with a send pending', { pending: [sending] }],
  ] as const satisfies readonly (readonly [string, Tail])[]) {
    it(`desktop polish wave 179, A1: a context reset, then another transcript with no rotation notice, moves no first index (${name})`, () => {
      // The reset row on top (the lead a page goes after), then a backlog onto another file with no row in common and no
      // reset row: nothing was put before the first row, so virtuoso's first index stays where it was.
      const { rerender } = resting([reset, ...session()], tail);
      const first = lay.props!.firstItemIndex;
      rerender(view(otherFile(), undefined, tail));
      expect(rowsIn(lay.scroller!).some((r) => r.dataset.rowKey!.includes('reset')), 'the reset row stayed').toBe(false);
      expect(lay.props!.firstItemIndex, 'a list nothing was put before had its first index moved').toBe(first);
    });
  }

  it('desktop polish wave 179, fix round 1 (M1): a new list that opens with the reset row moves no first index', () => {
    // The other way round: a list with no lead, then another file under a reset row. No row is in common, so the new
    // lead is no rows put before the first either.
    const { rerender } = resting(session());
    const first = lay.props!.firstItemIndex;
    rerender(view([reset, ...otherFile()]));
    expect(rowsIn(lay.scroller!).slice(0, 2).some((r) => r.dataset.rowKey!.includes('reset')), 'the new list opened without its reset row').toBe(true);
    expect(lay.props!.firstItemIndex, 'a new list\'s lead was counted as rows put before the first').toBe(first);
  });

  for (const [name, tail] of [['idle', {}], ['busy', { busy: true }]] as const satisfies readonly (readonly [string, Tail])[]) {
    it(`wave 179, fix round 1, F2: a page under a list that is only the reset row moves no first index (${name})`, () => {
      const { rerender } = render(view([reset], { ...NO_PAGING, edge: 'more', next: 'c' }, tail));
      frame();
      const first = lay.props!.firstItemIndex;
      const keys = rowsIn(lay.scroller!).map((r) => r.dataset.rowKey!);
      rerender(view([reset, ...session(5)], { ...NO_PAGING, edge: 'more', next: 'c', rows: 20 }, tail));
      const now = rowsIn(lay.scroller!).map((r) => r.dataset.rowKey!);
      expect(lay.props!.firstItemIndex, `${keys.join(' ')} -> ${now.slice(0, 4).join(' ')}`).toBe(first);
    });
  }

  it('desktop polish wave 179, A2: a page under the reset row holds the reader\'s row (the lead read at the call site)', () => {
    const events = [reset, ...session()];
    const { rerender } = resting(events);
    expect(rowsIn(lay.scroller!).map((r) => r.dataset.rowKey!).slice(0, 2).some((k) => k.includes('reset')),
      'the list did not open with the reset row').toBe(true);
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    rerender(view([reset, ...paged(12), ...session()], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    settle();
    expect(topOfRow(key), 'the row the reader was reading moved when a page landed under the reset row').toBeCloseTo(was, 5);
  });

  it('fix round 2, A2: a height change whose frame comes after a page has landed writes nothing: the settle holds once', () => {
    const events = session();
    const { rerender } = resting(events);
    const key = rowsIn(lay.scroller!).find((r) => r.getBoundingClientRect().bottom > 0)!.dataset.rowKey!;
    const was = topOfRow(key);
    // A row above the reader grows; its hold is queued for the next frame. Before that frame, a page lands.
    resize(2, 40);
    rerender(view([...paged(12), ...events], { ...NO_PAGING, edge: 'more', rows: 12 }));
    reports(total());
    const at = lay.top;
    frame(); // the height change's frame: the page is settling, so it writes nothing
    expect(lay.top, 'the height change\'s frame wrote the scroller while the page settled').toBe(at);
    settle();
    expect(topOfRow(key), 'the row the reader was reading moved').toBeCloseTo(was, 5);
  });
});
