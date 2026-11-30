// The Docs host's browser adapter (the session document drawer, build wave 1, Task 1.4; spec 2026-11-30 4.2): every member of
// `BROWSER_DOCS_HOST` forwards to the function the Docs reader called before the seam, with the same arguments, so the page's
// behaviour does not move; `useDocsHost` answers the provided host, or the browser adapter with none; and the layout address slot
// (`setReaderLayoutAddress`) overrides the address a layout choice records, until it is cleared.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';
import { renderHook } from '@testing-library/react';

const spies = vi.hoisted(() => ({
  navigate: vi.fn(), replaceFragment: vi.fn(), onPop: vi.fn(() => () => undefined), startPlaces: vi.fn(() => ({ visit: true })),
}));
vi.mock('../src/lib/router', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/lib/router')>();
  return { ...orig, navigate: spies.navigate, replaceFragment: spies.replaceFragment };
});
vi.mock('../src/lib/popstate', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/lib/popstate')>();
  return { ...orig, onPop: spies.onPop };
});
vi.mock('../src/docs/reader/places', async (importOriginal) => {
  const orig = await importOriginal<typeof import('../src/docs/reader/places')>();
  return { ...orig, startPlaces: spies.startPlaces };
});

const { BROWSER_DOCS_HOST, useDocsHost } = await import('../src/docs/browserDocsHost');
const { DocsHostContext } = await import('../src/docs/docsHost');
const { chooseReaderLayout, readerLayoutAddress, readerLayoutChosenAt, resetReaderLayoutChoiceForTests, setReaderLayoutAddress } =
  await import('../src/docs/reader/layoutPref');

beforeEach(() => {
  for (const s of Object.values(spies)) s.mockClear();
  history.replaceState(null, '', '/docs/project-a/specs/a.md?ref=main#sec');
});
afterEach(() => {
  vi.restoreAllMocks();
  setReaderLayoutAddress(null);
  resetReaderLayoutChoiceForTests();
  history.replaceState(null, '', '/');
});

describe('BROWSER_DOCS_HOST forwards to today\'s functions', () => {
  it('here: the path and search, no fragment', () => {
    expect(BROWSER_DOCS_HOST.here()).toBe('/docs/project-a/specs/a.md?ref=main');
  });

  it('incomingFragment: the fragment as it follows #, or null for none', () => {
    expect(BROWSER_DOCS_HOST.incomingFragment()).toBe('sec');
    history.replaceState(null, '', '/docs/project-a/specs/a.md');
    expect(BROWSER_DOCS_HOST.incomingFragment()).toBeNull();
    history.replaceState(null, '', '/docs/project-a/specs/a.md#');
    expect(BROWSER_DOCS_HOST.incomingFragment()).toBeNull();
  });

  it('follow: navigate, with the href alone, or with replace and from', () => {
    BROWSER_DOCS_HOST.follow('/docs/project-a/specs/b.md');
    BROWSER_DOCS_HOST.follow('/docs/project-a/specs#top', { replace: true, from: '/docs/project-a/specs/' });
    expect(spies.navigate.mock.calls).toEqual([
      ['/docs/project-a/specs/b.md'],
      ['/docs/project-a/specs#top', { replace: true, from: '/docs/project-a/specs/' }],
    ]);
  });

  it('back: history.back', () => {
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    BROWSER_DOCS_HOST.back();
    expect(back).toHaveBeenCalledTimes(1);
    expect(back.mock.calls[0]).toEqual([]);
  });

  it('writeFragment: replaceFragment', () => {
    BROWSER_DOCS_HOST.writeFragment('part-2');
    expect(spies.replaceFragment.mock.calls).toEqual([['part-2']]);
  });

  it('entryState: history.state, and no keys for a state that is not an object', () => {
    history.replaceState({ docsIdx: 3, other: 'x' }, '');
    expect(BROWSER_DOCS_HOST.entryState()).toEqual({ docsIdx: 3, other: 'x' });
    history.replaceState(null, '');
    expect(BROWSER_DOCS_HOST.entryState()).toEqual({});
    history.replaceState('text', '');
    expect(BROWSER_DOCS_HOST.entryState()).toEqual({});
  });

  it('setEntryState: history.replaceState over the current state, keeping its other keys and the address', () => {
    history.replaceState({ docsIdx: 3, other: 'x' }, '');
    const replace = vi.spyOn(history, 'replaceState');
    BROWSER_DOCS_HOST.setEntryState({ mark: 'm' });
    expect(replace.mock.calls).toEqual([[{ docsIdx: 3, other: 'x', mark: 'm' }, '']]);
    expect(history.state).toEqual({ docsIdx: 3, other: 'x', mark: 'm' });
    expect(location.pathname + location.search + location.hash).toBe('/docs/project-a/specs/a.md?ref=main#sec');
  });

  it('onMove: onPop, handing back its unsubscribe', () => {
    const listener = (): void => undefined;
    const off = BROWSER_DOCS_HOST.onMove(listener);
    expect(spies.onPop.mock.calls).toEqual([[listener]]);
    expect(off).toBe(spies.onPop.mock.results[0]?.value);
  });

  it('openVisit: startPlaces with the same input, answering its visit', () => {
    const input = { doc: '/docs/project-a/specs/a.md', scope: 'body-1' };
    const visit = BROWSER_DOCS_HOST.openVisit(input);
    expect(spies.startPlaces.mock.calls).toEqual([[input]]);
    expect(visit).toBe(spies.startPlaces.mock.results[0]?.value);
  });
});

describe('useDocsHost', () => {
  it('answers the browser adapter with no host provided, and the provided host under one', () => {
    expect(renderHook(() => useDocsHost()).result.current).toBe(BROWSER_DOCS_HOST);
    const provided = { ...BROWSER_DOCS_HOST };
    const wrapper = ({ children }: { children: ReactNode }): ReactNode => createElement(DocsHostContext, { value: provided }, children);
    expect(renderHook(() => useDocsHost(), { wrapper }).result.current).toBe(provided);
  });
});

describe('the layout address slot', () => {
  it('a set slot is the address a choice records; clearing it brings back location\'s', () => {
    const read = (): string => '/docs/project-a/specs/elsewhere.md';
    setReaderLayoutAddress(read);
    expect(readerLayoutAddress()).toBe(read);
    chooseReaderLayout('editorial');
    expect(readerLayoutChosenAt()).toBe('/docs/project-a/specs/elsewhere.md');
    setReaderLayoutAddress(null);
    expect(readerLayoutAddress()).toBeNull();
    chooseReaderLayout('editorial');
    expect(readerLayoutChosenAt()).toBe('/docs/project-a/specs/a.md?ref=main');
  });
});
