// The drawer's Docs host (the session document drawer, build wave 2, Task 2.2; spec 2026-11-30 4.2, 4.4, 4.5): `useDrawerDocsHost`
// keeps the drawer's addresses in memory over `docsDrawerHistory.ts`, answers the nine members of `DocsHost`, and reaches neither
// the browser's history nor the page's navigation, place host or visit. Every case below also asserts that no such function was
// called. The host is ONE object for the life of the mount.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const spies = vi.hoisted(() => ({
  navigate: vi.fn(), replaceFragment: vi.fn(), setPlaceHost: vi.fn(() => () => undefined),
  setReaderPlaceHost: vi.fn(() => () => undefined), onPop: vi.fn(() => () => undefined), startPlaces: vi.fn(() => ({ visit: true })),
}));
vi.mock('../src/lib/router', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/lib/router')>();
  return { ...orig, navigate: spies.navigate, replaceFragment: spies.replaceFragment };
});
vi.mock('../src/lib/popstate', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/lib/popstate')>();
  return { ...orig, setPlaceHost: spies.setPlaceHost, setReaderPlaceHost: spies.setReaderPlaceHost, onPop: spies.onPop };
});
vi.mock('../src/docs/reader/places', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/docs/reader/places')>();
  return { ...orig, startPlaces: spies.startPlaces };
});

const { useDrawerDocsHost } = await import('../src/docs/drawerDocsHost');

const A = '/docs/project-a/specs/a.md';
const B = '/docs/project-a/specs/b.md';
const historySpies = {
  pushState: vi.spyOn(history, 'pushState'), replaceState: vi.spyOn(history, 'replaceState'), back: vi.spyOn(history, 'back'),
  go: vi.spyOn(history, 'go'), forward: vi.spyOn(history, 'forward'),
};

beforeEach(() => {
  for (const s of Object.values(spies)) s.mockClear();
  for (const s of Object.values(historySpies)) s.mockClear();
});
afterEach(() => {
  // Whatever a case did, none of the browser's history or the page's navigation was reached.
  for (const [name, s] of Object.entries(spies)) expect(s, name).not.toHaveBeenCalled();
  for (const [name, s] of Object.entries(historySpies)) expect(s, `history.${name}`).not.toHaveBeenCalled();
});

function mount(open: { address: string; fragment: string | null } = { address: `${A}?ref=main`, fragment: 'sec' }) {
  const onLeave = vi.fn();
  const view = renderHook((p: { open: typeof open }) => useDrawerDocsHost({ open: p.open, onLeave }), { initialProps: { open } });
  return { ...view, onLeave };
}

describe('the opening', () => {
  it('here, incomingFragment, address and canGoBack read the one entry the drawer opened at', () => {
    const { result } = mount();
    expect(result.current.host.here()).toBe(`${A}?ref=main`);
    expect(result.current.host.incomingFragment()).toBe('sec');
    expect(result.current.address).toEqual({ path: A, search: '?ref=main' });
    expect(result.current.canGoBack).toBe(false);
    expect(result.current.host.entryState()).toEqual({});
  });

  it('an address with no search splits to an empty search, and no fragment is null', () => {
    const { result } = mount({ address: A, fragment: null });
    expect(result.current.address).toEqual({ path: A, search: '' });
    expect(result.current.host.incomingFragment()).toBeNull();
  });

  it('one opening per mount: a later `open` prop changes nothing', () => {
    const { result, rerender } = mount();
    rerender({ open: { address: B, fragment: null } });
    expect(result.current.host.here()).toBe(`${A}?ref=main`);
  });
});

describe('follow', () => {
  it('pushes an entry: address, fragment and canGoBack change, and the next call reads them at once', () => {
    const { result } = mount();
    act(() => { result.current.host.follow(`${B}?ref=x#part-2`); });
    expect(result.current.host.here()).toBe(`${B}?ref=x`);
    expect(result.current.host.incomingFragment()).toBe('part-2');
    expect(result.current.address).toEqual({ path: B, search: '?ref=x' });
    expect(result.current.canGoBack).toBe(true);
  });

  it('reads a call made straight after a follow, in the same act', () => {
    const { result } = mount();
    let seen: string | null = null;
    act(() => { result.current.host.follow(B); seen = result.current.host.here(); });
    expect(seen).toBe(B);
  });

  it('an empty fragment is none', () => {
    const { result } = mount();
    act(() => { result.current.host.follow(`${B}#`); });
    expect(result.current.host.incomingFragment()).toBeNull();
    expect(result.current.host.here()).toBe(B);
  });

  it('replace rewrites the entry in place (no new entry), with `from` matching', () => {
    const { result } = mount();
    act(() => { result.current.host.follow(`${B}#top`, { replace: true, from: `${A}?ref=main` }); });
    expect(result.current.host.here()).toBe(B);
    expect(result.current.host.incomingFragment()).toBe('top');
    expect(result.current.canGoBack).toBe(false);
  });

  it('a `from` that is not the current address changes nothing and notifies nobody', () => {
    const { result } = mount();
    const listener = vi.fn();
    result.current.host.onMove(listener);
    act(() => { result.current.host.follow(B, { replace: true, from: '/docs/project-a/specs/elsewhere.md' }); });
    expect(result.current.host.here()).toBe(`${A}?ref=main`);
    expect(result.current.host.incomingFragment()).toBe('sec');
    expect(listener).not.toHaveBeenCalled();
  });

  it('an address that is not a Docs page calls onLeave with the href and changes nothing else', () => {
    const { result, onLeave } = mount();
    const listener = vi.fn();
    result.current.host.onMove(listener);
    act(() => { result.current.host.follow('/sessions/abc#x'); });
    expect(onLeave.mock.calls).toEqual([['/sessions/abc#x']]);
    expect(result.current.host.here()).toBe(`${A}?ref=main`);
    expect(result.current.canGoBack).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('a Docs follow never calls onLeave', () => {
    const { result, onLeave } = mount();
    act(() => { result.current.host.follow(B); });
    expect(onLeave).not.toHaveBeenCalled();
  });
});

describe('back', () => {
  it('steps to the previous entry, the entries kept', () => {
    const { result } = mount();
    act(() => { result.current.host.follow(B); });
    act(() => { result.current.host.back(); });
    expect(result.current.host.here()).toBe(`${A}?ref=main`);
    expect(result.current.host.incomingFragment()).toBe('sec');
    expect(result.current.canGoBack).toBe(false);
  });

  it('goBack is the same step; at the first entry nothing moves and nobody is told', () => {
    const { result } = mount();
    const listener = vi.fn();
    result.current.host.onMove(listener);
    act(() => { result.current.goBack(); });
    expect(listener).not.toHaveBeenCalled();
    act(() => { result.current.host.follow(B); });
    listener.mockClear();
    act(() => { result.current.goBack(); });
    expect(result.current.host.here()).toBe(`${A}?ref=main`);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('fragment and state writes', () => {
  it('a writeFragment made before incomingFragment() is read answers it, and moves nothing', () => {
    const { result } = mount({ address: A, fragment: null });
    act(() => { result.current.host.writeFragment('x'); });
    expect(result.current.host.incomingFragment()).toBe('x');
    expect(result.current.host.here()).toBe(A);
    expect(result.current.canGoBack).toBe(false);
  });

  it('setEntryState merges over the current entry and keeps its other keys; a follow starts an empty record', () => {
    const { result } = mount();
    act(() => { result.current.host.setEntryState({ mark: 'm' }); });
    act(() => { result.current.host.setEntryState({ other: 1 }); });
    expect(result.current.host.entryState()).toEqual({ mark: 'm', other: 1 });
    act(() => { result.current.host.follow(B); });
    expect(result.current.host.entryState()).toEqual({});
    act(() => { result.current.host.back(); });
    expect(result.current.host.entryState()).toEqual({ mark: 'm', other: 1 });
  });

  it('a write on the current entry leaves the earlier ones alone', () => {
    const { result } = mount();
    act(() => { result.current.host.follow(B); });
    act(() => { result.current.host.writeFragment('later'); });
    act(() => { result.current.host.back(); });
    expect(result.current.host.incomingFragment()).toBe('sec');
  });
});

describe('onMove', () => {
  it('is told after a follow, a replace and a back, and a listener reads the new address', () => {
    const { result } = mount();
    const seen: string[] = [];
    result.current.host.onMove(() => { seen.push(result.current.host.here()); });
    act(() => { result.current.host.follow(B); });
    act(() => { result.current.host.follow(`${A}#r`, { replace: true }); });
    act(() => { result.current.host.back(); });
    expect(seen).toEqual([B, A, `${A}?ref=main`]);
  });

  it('is not told of a fragment or state write', () => {
    const { result } = mount();
    const listener = vi.fn();
    result.current.host.onMove(listener);
    act(() => { result.current.host.writeFragment('x'); result.current.host.setEntryState({ k: 1 }); });
    expect(listener).not.toHaveBeenCalled();
  });

  it('answers an unsubscribe, and each listener is told once a move', () => {
    const { result } = mount();
    const one = vi.fn();
    const two = vi.fn();
    const off = result.current.host.onMove(one);
    result.current.host.onMove(two);
    act(() => { result.current.host.follow(B); });
    off();
    act(() => { result.current.host.follow(A); });
    expect(one).toHaveBeenCalledTimes(1);
    expect(two).toHaveBeenCalledTimes(2);
  });
});

describe('openVisit (spec 4.4)', () => {
  const visitInput = { doc: A, scope: 'body-1', newVisitId: () => 'v1' };

  it('overlay sets the figure flag and overlay-closed clears it', () => {
    const { result } = mount();
    const visit = result.current.host.openVisit(visitInput);
    expect(result.current.figureOpen()).toBe(false);
    visit.onPlace('overlay');
    expect(result.current.figureOpen()).toBe(true);
    visit.onPlace('overlay-closed');
    expect(result.current.figureOpen()).toBe(false);
    expect(result.current.canGoBack).toBe(false);
  });

  it('a pushed jump in grammar reports the id as explicit and writes it as the entry\'s fragment, pushing no entry', () => {
    const { result } = mount();
    const onExplicit = vi.fn();
    const visit = result.current.host.openVisit({ ...visitInput, onExplicit });
    visit.onHash('part-3', { push: true, from: 'tok', inGrammar: true });
    expect(onExplicit.mock.calls).toEqual([['part-3']]);
    expect(result.current.host.incomingFragment()).toBe('part-3');
    expect(result.current.canGoBack).toBe(false);
  });

  it('a pushed jump out of grammar reports the top and writes no fragment', () => {
    const { result } = mount();
    const onExplicit = vi.fn();
    const visit = result.current.host.openVisit({ ...visitInput, onExplicit });
    visit.onHash('not a fragment', { push: true, from: null, inGrammar: false });
    expect(onExplicit.mock.calls).toEqual([[null]]);
    expect(result.current.host.incomingFragment()).toBe('sec');
  });

  it('an unpushed hash writes the fragment and reports nothing', () => {
    const { result } = mount();
    const onExplicit = vi.fn();
    const visit = result.current.host.openVisit({ ...visitInput, onExplicit });
    visit.onHash('scrolled');
    visit.onHash('scrolled-2', { push: false, from: null, inGrammar: true });
    expect(onExplicit).not.toHaveBeenCalled();
    expect(result.current.host.incomingFragment()).toBe('scrolled-2');
  });

  it('a pushed jump with no onExplicit given is fine', () => {
    const { result } = mount();
    const visit = result.current.host.openVisit(visitInput);
    expect(() => { visit.onHash('j', { push: true, from: null, inGrammar: true }); }).not.toThrow();
    expect(result.current.host.incomingFragment()).toBe('j');
  });

  it('host(mount) keeps the mount, and closeFigure calls its closeOverlay and clears the flag', () => {
    const { result } = mount();
    const visit = result.current.host.openVisit(visitInput);
    const closeOverlay = vi.fn();
    visit.host({ closeOverlay });
    visit.onPlace('overlay');
    expect(result.current.figureOpen()).toBe(true);
    act(() => { result.current.closeFigure(); });
    expect(closeOverlay).toHaveBeenCalledTimes(1);
    expect(result.current.figureOpen()).toBe(false);
  });

  it('closeFigure with no mount (or one with no closeOverlay) is a no-op that clears the flag', () => {
    const { result } = mount();
    const visit = result.current.host.openVisit(visitInput);
    visit.onPlace('overlay');
    expect(() => { result.current.closeFigure(); }).not.toThrow();
    expect(result.current.figureOpen()).toBe(false);
    visit.host({});
    visit.onPlace('overlay');
    expect(() => { result.current.closeFigure(); }).not.toThrow();
    expect(result.current.figureOpen()).toBe(false);
  });

  it('the flag is cleared by host(null), by a new mount, and by end(), and the mount is forgotten', () => {
    const { result } = mount();
    const visit = result.current.host.openVisit(visitInput);
    const first = vi.fn();
    visit.host({ closeOverlay: first });
    visit.onPlace('overlay');
    visit.host({ closeOverlay: vi.fn() });
    expect(result.current.figureOpen()).toBe(false);
    visit.onPlace('overlay');
    visit.host(null);
    expect(result.current.figureOpen()).toBe(false);
    visit.onPlace('overlay');
    result.current.closeFigure();
    expect(first).not.toHaveBeenCalled();
    const second = vi.fn();
    visit.host({ closeOverlay: second });
    visit.onPlace('overlay');
    visit.end();
    expect(result.current.figureOpen()).toBe(false);
    result.current.closeFigure();
    expect(second).not.toHaveBeenCalled();
  });

  it('a late end() of the document before forgets nothing the next document\'s visit has kept', () => {
    const { result } = mount();
    const before = result.current.host.openVisit(visitInput);
    before.host({ closeOverlay: vi.fn() });
    const next = result.current.host.openVisit(visitInput);
    const close = vi.fn();
    next.host({ closeOverlay: close });
    next.onPlace('overlay');
    before.end();
    expect(result.current.figureOpen()).toBe(true);
    result.current.closeFigure();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a fresh mount of the hook starts with the flag clear', () => {
    const first = mount();
    first.result.current.host.openVisit(visitInput).onPlace('overlay');
    expect(first.result.current.figureOpen()).toBe(true);
    const second = mount();
    expect(second.result.current.figureOpen()).toBe(false);
  });

  it('a visit reads and writes the entry the drawer is on now, not the one it was opened on', () => {
    const { result } = mount();
    const visit = result.current.host.openVisit(visitInput);
    act(() => { result.current.host.follow(B); });
    visit.onHash('x');
    expect(result.current.host.incomingFragment()).toBe('x');
    act(() => { result.current.host.back(); });
    expect(result.current.host.incomingFragment()).toBe('sec');
  });
});

describe('identity', () => {
  it('host, goBack, closeFigure and figureOpen are the same across a re-render and after a follow', () => {
    const { result, rerender } = mount();
    const first = result.current;
    rerender({ open: { address: A, fragment: null } });
    expect(result.current.host).toBe(first.host);
    act(() => { result.current.host.follow(B); });
    act(() => { result.current.host.follow(`${A}#r`, { replace: true }); });
    act(() => { result.current.host.back(); });
    expect(result.current.host).toBe(first.host);
    expect(result.current.goBack).toBe(first.goBack);
    expect(result.current.closeFigure).toBe(first.closeFigure);
    expect(result.current.figureOpen).toBe(first.figureOpen);
    expect(result.current.host.here).toBe(first.host.here);
  });

  it('a follow re-renders with the new address (the hook\'s state moved, not only its ref)', () => {
    let renders = 0;
    const { result } = renderHook(() => { renders += 1; return useDrawerDocsHost({ open: { address: A, fragment: null }, onLeave: () => undefined }); });
    const before = renders;
    act(() => { result.current.host.follow(B); });
    expect(renders).toBeGreaterThan(before);
    expect(result.current.address.path).toBe(B);
  });

  it('onLeave is read when it is called, so a new function a later render passes is the one that answers', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = renderHook((p: { leave: (h: string) => void }) =>
      useDrawerDocsHost({ open: { address: A, fragment: null }, onLeave: p.leave }), { initialProps: { leave: first } });
    rerender({ leave: second });
    act(() => { result.current.host.follow('/sessions/x'); });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith('/sessions/x');
  });
});
