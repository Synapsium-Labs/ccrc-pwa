// `pushHereWith`, the drawer entry's one writer (session drawer wave 2, Task 2.3; spec 2026-11-30 section 6.4): one
// pushState at the current address, the current state less its number and place plus one key, then the synthetic pop
// the one dispatcher numbers. It runs no view transition. Driven on the real jsdom `history` and the real dispatcher.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDX_KEY, PLACE_KEY } from '../src/lib/historyPlaces';
import { onPop, resetPopstateForTests } from '../src/lib/popstate';
import { pushHereWith } from '../src/lib/router';

const at = (): string => location.pathname + location.search + location.hash;

beforeEach(() => {
  resetPopstateForTests();
  history.replaceState(null, '', '/');
});

afterEach(() => {
  resetPopstateForTests();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

describe('pushHereWith', () => {
  it('adds one entry at the same address, carries the key and the other keys, drops the place and is numbered', () => {
    // Stand on a session-like entry with a number, a place and another key BEFORE the page's first subscriber arrives:
    // it seeds the tab's record from the entry it finds, so the dispatcher numbers the next entry above this one.
    history.replaceState({ [IDX_KEY]: 5, [PLACE_KEY]: { seq: 1, kind: 'overlay', idx: 5 }, keep: 'k' }, '', '/s/abc?x=1#frag');
    const pops = vi.fn();
    const off = onPop(pops);
    const before = history.length;
    const addr = at();
    expect(addr).toBe('/s/abc?x=1#frag');

    pushHereWith('docsDrawer', 't1');

    expect(history.length).toBe(before + 1);
    expect(at()).toBe(addr);
    const state = history.state as Record<string, unknown>;
    expect(state.docsDrawer).toBe('t1');
    expect(state.keep).toBe('k');
    expect(PLACE_KEY in state).toBe(false);
    expect(typeof state[IDX_KEY]).toBe('number');
    expect(state[IDX_KEY] as number).toBeGreaterThan(5);
    expect(pops).toHaveBeenCalledTimes(1);
    off();
  });

  it('from a state of null it pushes an entry carrying the key alone, numbered', () => {
    const pops = vi.fn();
    const off = onPop(pops);
    history.replaceState(null, '', '/s/abc');
    pushHereWith('docsDrawer', 't9');
    const state = history.state as Record<string, unknown>;
    expect(state.docsDrawer).toBe('t9');
    expect(typeof state[IDX_KEY]).toBe('number');
    expect(pops).toHaveBeenCalledTimes(1);
    off();
  });

  it('under the composer\'s key it keeps the drawer\'s token and drops the number and the place (SC5.3)', () => {
    history.replaceState({ [IDX_KEY]: 5, [PLACE_KEY]: { seq: 1, kind: 'overlay', idx: 5 }, docsDrawer: 'd1' }, '', '/s/abc');
    const pops = vi.fn();
    const off = onPop(pops);
    const before = history.length;
    pushHereWith('docComment', 'c1');
    expect(history.length).toBe(before + 1);
    const state = history.state as Record<string, unknown>;
    expect(state.docComment).toBe('c1');
    expect(state.docsDrawer).toBe('d1');
    expect(PLACE_KEY in state).toBe(false);
    expect(state[IDX_KEY] as number).toBeGreaterThan(5);
    expect(at()).toBe('/s/abc');
    expect(pops).toHaveBeenCalledTimes(1);
    off();
  });

  it('starts no view transition', () => {
    const vt = vi.fn((update: () => void) => { update(); return { finished: Promise.resolve() }; });
    Object.defineProperty(document, 'startViewTransition', { value: vt, configurable: true, writable: true });
    try {
      const off = onPop(() => undefined);
      history.replaceState({ [IDX_KEY]: 1 }, '', '/s/abc');
      pushHereWith('docsDrawer', 't1');
      expect(vt).not.toHaveBeenCalled();
      off();
    } finally {
      delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
    }
  });

  it('lets a refused pushState throw to the caller', () => {
    history.replaceState(null, '', '/s/abc');
    vi.spyOn(history, 'pushState').mockImplementation(() => { throw new Error('refused'); });
    expect(() => pushHereWith('docsDrawer', 't1')).toThrow('refused');
  });
});
