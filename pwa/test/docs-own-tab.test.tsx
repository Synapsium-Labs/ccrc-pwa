// A Docs tab (desktop polish wave 174): at a desk a Docs route draws the reader alone, in both skins, and is quiet. It
// mounts no fleet column, accounts strip or top bar, no toast host, badge, fleet sheets, palette or splash, opens no fleet
// stream and asks nothing but the Docs API; the sign-in and block screens still draw there. Its title names the document,
// and its one link back is an ordinary in-app link to the console, which moves THIS tab (nothing opens a new browser tab;
// the tab then is the console for good, so Browser Back never brings the quiet shell back). What a tab is comes from its
// history alone, never its width, and
// survives a reload (fix rounds 1 and 2): a tab that has shown only Docs pages is a Docs tab at any width, and a console
// that moves to a document shows it inside the console at any width, characterised below as it is on main.
//
// The reader is the real `DocsScreen`. Every request the page makes is recorded by a stub `fetch` that answers 503 (so no
// 401 raises the sign-in screen by accident) and a stub `WebSocket` that records the address it was opened on.
//
// Mutation table (each guard, and the case that goes red without it):
//   `docsTab` in `App` (the reader-alone branch) ....... every "at a desk" case in "a Docs tab draws the reader alone"
//   `alone`'s NO_PARTS in `ShellFrame` ............... "draws no fleet column, accounts strip, banner stack or top bar"
//   the frame class dropped when `alone` ............. "the shell carries no skin frame class and is marked a Docs tab"
//   the gated `connect()` ............................ "opens no fleet stream and asks only the Docs API"
//   the gated Overlord start ......................... "opens no fleet stream and asks only the Docs API"
//   the gated session preload ........................ "loads no session screen"
//   the title effect ................................. "titles the tab with the document" / "gives the console its title back"
//   `ConsoleLink` an in-app anchor (no target, no new-tab name)
//                                                      .. "its one link back is the in-tab Console link, and Back stays in the console"
//   LoginScreen / BlockScreen kept in the branch ..... "still draws the sign-in screen and the block screen"
//   `docsSoFar` in `App` (history, not width) ........ "narrowed below the desk width and widened again, it stays a Docs tab",
//                                                      "a console widened while it shows a document … is the console throughout"
//   the fold's fall in `App` ......................... "a narrow Docs tab that went Back to the console, then opened a
//                                                      document in the app, is the console"
//   `wasConsoleTab()` at the start (R4) .............. "a console reloaded on a Docs address is the console", and the release case
//   `markConsoleTab()` for a console (R4) ............ the same cases
//   `useFollowLink` in the reader's Back (F1) ........ "the reader's Back at the Docs index" (moves this tab, opens nothing)
//   the gated witness exchange (Overlord W1) ......... "a Docs tab starts no witness exchange, and starts one once it is the console"
//   the witness exchange's sign-in term .............. "on a console tab, sign-in lost stops the witness exchange …"
//   the effect returning the exchange's stop .......... the same case (no ask in a repeat while signed out)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { INSTRUMENT, REFINED, toast } from '@overlord/ui';
import { DOCS_RESPONSE_HEADERS } from '../../shared/docs';
import type { DocsLoaders } from '../src/docs/failures';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { parseMarkdown, type ParseOutcome } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { BLOB_1, COMMIT_A, entry, fakeLoaders, fileResponse, okFile, treeOk, treeResponse } from './docsFixtures';

/** What the console's chrome mounted, by name: each mocked module below records its own mount. */
const mounted = vi.hoisted(() => new Set<string>());
/** Whether the session screen's chunk was asked for (`preloadWhenIdle`). */
const preloaded = vi.hoisted(() => ({ session: 0 }));

vi.mock('../src/face/AppBadge', async (orig) => {
  const real = await orig<typeof import('../src/face/AppBadge')>();
  return { ...real, AppBadge: (): ReactNode => { mounted.add('AppBadge'); return real.AppBadge(); } };
});
vi.mock('../src/fleet/FleetFlows', async (orig) => {
  const real = await orig<typeof import('../src/fleet/FleetFlows')>();
  return { ...real, FleetFlows: (): ReactNode => { mounted.add('FleetFlows'); return real.FleetFlows(); } };
});
vi.mock('../src/command/CommandLayer', async (orig) => {
  const real = await orig<typeof import('../src/command/CommandLayer')>();
  return {
    ...real,
    CommandLayer: (p: Parameters<typeof real.CommandLayer>[0]): ReactNode => { mounted.add('CommandLayer'); return real.CommandLayer(p); },
  };
});
vi.mock('../src/face/SplashScreen', async (orig) => {
  const real = await orig<typeof import('../src/face/SplashScreen')>();
  return { ...real, Splash: (): ReactNode => { mounted.add('Splash'); return real.Splash(); } };
});
vi.mock('../src/lib/lazyScreen', async (orig) => {
  const real = await orig<typeof import('../src/lib/lazyScreen')>();
  return { ...real, preloadWhenIdle: (s: { preload(): Promise<void> }): (() => void) => { preloaded.session += 1; return real.preloadWhenIdle(s); } };
});

const { App } = await import('../src/app');
const { DocsScreen } = await import('../src/screens/DocsScreen');
const { navigate, useLocation } = await import('../src/lib/router');
const { initSkin, setSkin } = await import('../src/lib/skin');
const { useFleetStore } = await import('../src/stores/fleet');
const { clearAuthLost, raiseAuthLost } = await import('../src/lib/auth');
const { WITNESS_EVERY_MS } = await import('../src/lib/witness');
const { noteActivated, resetReloadGateForTests, startReloadGate } = await import('../src/lib/swupdate');

const DOC = '/docs/project-a/specs/2026-11-18-native-docs-parity-design.md';

/** The window's width class now, and the desk query's listeners, so a case can resize the window under a mounted app. */
let deskWide = false;
const deskListeners = new Set<() => void>();

/** A desk (or not) with a fine pointer: `(min-width: 900px)` answers `desk`, live, so `resize` moves it. */
function stubWidth(desk: boolean): void {
  deskWide = desk;
  vi.stubGlobal('matchMedia', (q: string) => {
    const isDesk = q.includes('min-width: 900px');
    return {
      get matches(): boolean { return isDesk ? deskWide : q.includes('pointer: fine'); },
      media: q, onchange: null,
      addEventListener(_t: string, cb: () => void) { if (isDesk) deskListeners.add(cb); },
      removeEventListener(_t: string, cb: () => void) { deskListeners.delete(cb); },
      addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

/** Resize the window across the desk width, then let the effects that follow run. */
async function resize(desk: boolean): Promise<void> {
  await act(async () => {
    deskWide = desk;
    for (const cb of [...deskListeners]) cb();
    await new Promise((r) => setTimeout(r, 30));
  });
}

/** Every request and socket the page opened, in order. */
let requests: string[] = [];
let sockets: string[] = [];

/** A socket that records where it was opened and never connects. */
class RecordingSocket extends EventTarget {
  static readonly CONNECTING = 0; static readonly OPEN = 1; static readonly CLOSING = 2; static readonly CLOSED = 3;
  /** Every socket opened in this case, so a case can ask whether each was closed. */
  static opened: RecordingSocket[] = [];
  readyState = 0;
  readonly url: string;
  constructor(url: string) { super(); this.url = url; sockets.push(url); RecordingSocket.opened.push(this); }
  send(): void {}
  close(): void { this.readyState = 3; }
}

function urlOf(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.pathname + input.search;
  return (input as { url: string }).url;
}

/** Mount the whole app at `at`, then let the mount's effects and their first requests run. */
async function mount(at: string): Promise<void> {
  navigate(at);
  render(<App />);
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

/** This tab loads `at` again as a full page (a reload, or a release's reload on a move): the page goes, so its tree
 *  unmounts and its stream closes, and the same tab, whose per-tab storage stays, loads `at` and mounts the app afresh.
 *  The recorders start over for the new page. */
async function reloadAt(at: string): Promise<void> {
  cleanup();
  act(() => { useFleetStore.getState().disconnect(); });
  mounted.clear();
  sockets = [];
  RecordingSocket.opened = [];
  history.pushState(null, '', at);
  render(<App />);
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}

/** The path of a recorded request, without its origin or query. */
const pathOf = (u: string): string => new URL(u, 'http://x').pathname;

beforeEach(() => {
  mounted.clear();
  preloaded.session = 0;
  requests = [];
  sockets = [];
  RecordingSocket.opened = [];
  deskListeners.clear();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.removeAttribute('data-skin');
  document.title = 'ccrc';
  initSkin();
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
    requests.push(urlOf(input));
    return new Response(JSON.stringify({ ok: false, error: 'unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } });
  }));
  vi.stubGlobal('WebSocket', RecordingSocket);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  act(() => { clearAuthLost(); });
  // The fleet store is one per module: a stream one case opened must not stand in for the next case's.
  act(() => { useFleetStore.getState().disconnect(); });
  navigate('/fleet');
  act(() => useFleetStore.setState({ sessions: [], conn: 'connecting', notices: [], blocked: false, pools: null }));
  act(() => { setSkin(REFINED); });
  localStorage.clear();
});

const shell = (): HTMLElement => document.querySelector<HTMLElement>('.app-shell')!;

describe('a Docs tab draws the reader alone', () => {
  for (const skin of [REFINED, INSTRUMENT]) {
    describe(`in ${skin}, at a desk`, () => {
      beforeEach(() => { act(() => { setSkin(skin); }); stubWidth(true); });

      it('draws no fleet column, accounts strip, banner stack or top bar', async () => {
        await mount(DOC);
        expect(shell().querySelector('.shell-nav')).toBeNull();
        expect(shell().querySelector('.shell-accounts')).toBeNull();
        expect(shell().querySelector('.shell-banners')).toBeNull();
        expect(shell().querySelector('.shell-inspector')).toBeNull();
        expect(shell().querySelector('.shell-status')).toBeNull();
        expect(shell().querySelector('.shell-phone-nav')).toBeNull();
        expect(screen.queryByRole('navigation', { name: 'Primary' })).toBeNull();
        expect(screen.queryByRole('region', { name: 'Fleet' })).toBeNull();
      });

      it('draws the reader in the main landmark, after the skip link and the tab bar', async () => {
        await mount(DOC);
        const main = screen.getByRole('main');
        expect(main).toHaveAttribute('id', 'content');
        expect(main.querySelector('.docs-screen')).not.toBeNull();
        const kids = [...shell().children].map((el) => el.className.split(' ')[0]);
        expect(kids).toEqual(['skip-link', 'shell-tab-bar', 'shell-detail']);
      });

      it('the shell carries no skin frame class and is marked a Docs tab', async () => {
        await mount(DOC);
        expect(shell().className).toBe('app-shell');
        expect(shell()).toHaveAttribute('data-tab', 'docs');
      });

      it('its one link back is the in-tab Console link, and Browser Back stays in the console', async () => {
        await mount(DOC);
        const open = vi.spyOn(window, 'open').mockReturnValue(null);
        const bar = document.querySelector<HTMLElement>('header.shell-tab-bar')!;
        const back = within(bar).getByRole('link', { name: 'Console' });
        expect(back).toHaveAttribute('href', '/');
        expect(back.getAttribute('target')).toBeNull();
        expect(within(bar).getAllByRole('link')).toHaveLength(1);
        // Outside the reader's head, whose action row is the reader's own.
        expect(back.closest('.docs-head')).toBeNull();
        // A plain click moves this tab: the shell is the console now, and nothing was opened.
        await act(async () => { fireEvent.click(back); await new Promise((r) => setTimeout(r, 30)); });
        expect(open).not.toHaveBeenCalled();
        // The console's root redirects in place to the fleet, so no entry of its own stands between the document and here.
        expect(location.pathname).toBe('/fleet');
        expect(shell()).not.toHaveAttribute('data-tab');
        // Browser Back returns to the document INSIDE the console: this tab is the console for good.
        await act(async () => { history.back(); await new Promise((r) => setTimeout(r, 50)); });
        expect(location.pathname).toBe(DOC);
        expect(shell(), 'still the console').not.toHaveAttribute('data-tab');
        expect(shell().querySelector('.shell-nav'), "the console's own nav").not.toBeNull();
      });

      it('titles the tab with the document', async () => {
        await mount(DOC);
        expect(document.title).toBe('2026-11-18-native-docs-parity-design.md · project-a · Docs · Overlord');
        act(() => { navigate('/docs/project-a/plans/other.md'); });
        expect(document.title).toBe('other.md · project-a · Docs · Overlord');
      });

      it('a move to another document stays a Docs tab', async () => {
        await mount(DOC);
        act(() => { navigate('/docs/project-a'); });
        expect(shell()).toHaveAttribute('data-tab', 'docs');
        expect(shell().querySelector('.shell-nav')).toBeNull();
      });

      it('mounts none of the console chrome: no badge, fleet sheets, palette, splash or toast host', async () => {
        await mount(DOC);
        expect([...mounted]).toEqual([]);
        act(() => { toast('a probe'); });
        expect(document.querySelector('.toast-host')).toBeNull();
      });

      it('opens no fleet stream and asks only the Docs API: one read in its first 1.5 s', async () => {
        await mount(DOC);
        await act(async () => { await new Promise((r) => setTimeout(r, 1500)); });
        expect(sockets).toEqual([]);
        expect(requests.map(pathOf)).toHaveLength(1);
        expect(requests.map(pathOf)[0]).toMatch(/^\/api\/docs\//);
      });

      it('loads no session screen', async () => {
        await mount(DOC);
        expect(preloaded.session).toBe(0);
      });

      it('still draws the sign-in screen and the block screen', async () => {
        await mount(DOC);
        act(() => { raiseAuthLost('no-session'); });
        expect(document.querySelector('.login-screen')).not.toBeNull();
        act(() => useFleetStore.setState({ blocked: true }));
        expect(document.querySelector('.block-screen')).not.toBeNull();
      });
    });
  }

  it('the index and a project page are Docs tabs too, and titled', async () => {
    stubWidth(true);
    await mount('/docs');
    expect(shell()).toHaveAttribute('data-tab', 'docs');
    expect(document.title).toBe('Docs · Overlord');
  });
});

describe('the console at a desk, for comparison', () => {
  it('a console page draws the console, opens the fleet stream and gives the console its title back', async () => {
    stubWidth(true);
    await mount(DOC);
    expect(document.title).not.toBe('ccrc');
    act(() => { navigate('/fleet'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(document.title).toBe('ccrc');
    expect(shell()).not.toHaveAttribute('data-tab');
    expect(shell().querySelector('.shell-nav')).not.toBeNull();
    expect(sockets.length).toBeGreaterThan(0);
    expect(mounted.has('CommandLayer')).toBe(true);
  });
});

// THE AUTHORITY WITNESS (Overlord W1 authority journal, programme call 1060): a Docs tab is not the console and starts no
// witness exchange; a console tab does, and so does a tab that stops being a Docs tab.
describe('the authority witness exchange', () => {
  const witnessAsks = (): number => requests.map(pathOf).filter((p) => p === '/api/overlord/witness').length;

  it('a Docs tab starts no witness exchange, and starts one once it is the console', async () => {
    stubWidth(true);
    await mount(DOC);
    expect(shell()).toHaveAttribute('data-tab', 'docs');
    expect(witnessAsks()).toBe(0);
    act(() => { navigate('/fleet'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(shell()).not.toHaveAttribute('data-tab');
    expect(witnessAsks()).toBe(1);
  });

  it('a console tab starts the witness exchange at once', async () => {
    stubWidth(true);
    await mount('/fleet');
    expect(witnessAsks()).toBe(1);
  });

  /** One repeat of the exchange's interval (these cases fake `setInterval` only, so the page's timeouts stay real), then the
   *  effects that follow. */
  async function oneRepeat(): Promise<void> {
    act(() => { vi.advanceTimersByTime(WITNESS_EVERY_MS); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  }

  /** Lose sign-in and let one repeat pass, then regain it, letting the effects that follow each run. */
  async function signOutAndIn(): Promise<{ out: number; back: number }> {
    act(() => { raiseAuthLost('no-session'); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(document.querySelector('.login-screen'), 'the sign-in screen').not.toBeNull();
    await oneRepeat();
    const out = witnessAsks();
    act(() => { clearAuthLost(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    return { out, back: witnessAsks() };
  }

  it('on a console tab, sign-in lost stops the witness exchange and sign-in regained starts it again', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      stubWidth(true);
      await mount('/fleet');
      expect(shell()).not.toHaveAttribute('data-tab');
      expect(witnessAsks()).toBe(1);
      await oneRepeat();
      expect(witnessAsks(), 'the faked clock drives the repeat').toBe(2);
      expect(await signOutAndIn(), 'no ask in a repeat while signed out; one at once on sign-in').toEqual({ out: 2, back: 3 });
    } finally { vi.useRealTimers(); }
  });

  it('on a Docs tab, sign-in lost and regained starts no witness exchange', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      stubWidth(true);
      await mount(DOC);
      expect(shell()).toHaveAttribute('data-tab', 'docs');
      expect(witnessAsks()).toBe(0);
      expect(await signOutAndIn()).toEqual({ out: 0, back: 0 });
    } finally { vi.useRealTimers(); }
  });
});

// A DOCS TAB AT ANY WIDTH (fix round 1, the coordinator's ruling L1): a tab whose first page was a Docs address, and which
// has shown nothing but Docs pages since, stays a Docs tab below the desk width too, so a document read in a half-width
// window beside a session never turns into the console. Resizing never flips it, never remounts the reader and never opens a
// fleet stream. In-app navigation to Docs at a phone width is the console's Docs screen, as before.
describe('a Docs tab at any width', () => {
  for (const skin of [REFINED, INSTRUMENT]) {
    it(`in ${skin}, narrowed below the desk width and widened again, it stays a Docs tab with the same reader`, async () => {
      act(() => { setSkin(skin); });
      stubWidth(true);
      await mount(DOC);
      const reader = document.querySelector('.docs-screen');
      expect(reader).not.toBeNull();
      const title = document.title;
      for (const desk of [false, true]) {
        await resize(desk);
        expect(shell()).toHaveAttribute('data-tab', 'docs');
        expect(shell().querySelector('.shell-nav')).toBeNull();
        expect(shell().querySelector('.shell-phone-nav')).toBeNull();
        expect(document.querySelector('.docs-screen'), 'the reader is the same element: never remounted').toBe(reader);
        expect(sockets).toEqual([]);
        expect([...mounted]).toEqual([]);
        expect(document.title).toBe(title);
      }
    });

    it(`in ${skin}, a Docs address loaded first at a phone width draws the reader alone, with no bar above its head`, async () => {
      act(() => { setSkin(skin); });
      stubWidth(false);
      await mount(DOC);
      expect(shell()).toHaveAttribute('data-tab', 'docs');
      expect(shell().querySelector('.shell-nav')).toBeNull();
      expect(shell().querySelector('.shell-phone-nav')).toBeNull();
      expect(screen.getByRole('main').querySelector('.docs-screen')).not.toBeNull();
      // Fix round 3: below the desk width the reader's head is the top of the page, as in the console, so the phone keeps
      // its one bar. The way back is the head's Back, which at the index moves to the console in place (pinned below).
      const kids = [...shell().children].map((el) => el.className.split(' ')[0]);
      expect(kids).toEqual(['skip-link', 'shell-detail']);
      expect(screen.queryByRole('link', { name: /^Console/ })).toBeNull();
      expect(sockets).toEqual([]);
      expect([...mounted]).toEqual([]);
      expect(document.title).toBe('2026-11-18-native-docs-parity-design.md · project-a · Docs · Overlord');
      // Widened, the bar comes; narrowed again, it goes, and the reader is never remounted.
      const reader = document.querySelector('.docs-screen');
      await resize(true);
      expect(shell().querySelector('header.shell-tab-bar')).not.toBeNull();
      await resize(false);
      expect(shell().querySelector('header.shell-tab-bar')).toBeNull();
      expect(document.querySelector('.docs-screen'), 'the same reader').toBe(reader);
    });

    // Characterised on main first: in-app navigation to Docs at a phone width is unchanged.
    it(`in ${skin}, in-app navigation to Docs at a phone width is the console's Docs screen, as before`, async () => {
      act(() => { setSkin(skin); });
      stubWidth(false);
      await mount('/fleet');
      await act(async () => { navigate(DOC); await new Promise((r) => setTimeout(r, 30)); });
      expect(shell()).not.toHaveAttribute('data-tab');
      expect(shell().className).not.toBe('app-shell');
      expect(shell().querySelector('.shell-tab-bar')).toBeNull();
      expect(shell().querySelector('.shell-nav')).not.toBeNull();
      expect(screen.getByRole('main').querySelector('.docs-screen')).not.toBeNull();
      expect(screen.queryByRole('link', { name: /^Console/ })).toBeNull();
      expect(sockets.length).toBeGreaterThan(0);
      expect(mounted.has('CommandLayer')).toBe(true);
      expect(mounted.has('FleetFlows')).toBe(true);
      expect(document.title).toBe('ccrc');
    });
  }

  // Fix round 2 (R2): what a tab is comes from its history, never its width. A console that shows a document in the app
  // stays the console when the window crosses the desk width, as on main.
  it('a console widened while it shows a document, and narrowed again, is the console throughout: one reader, the stream open', async () => {
    stubWidth(false);
    await mount('/fleet');
    await act(async () => { navigate(DOC); await new Promise((r) => setTimeout(r, 30)); });
    const reader = document.querySelector('.docs-screen');
    expect(reader).not.toBeNull();
    expect(sockets.length).toBeGreaterThan(0);
    for (const desk of [true, false]) {
      await resize(desk);
      expect(shell()).not.toHaveAttribute('data-tab');
      expect(shell().querySelector('.shell-nav')).not.toBeNull();
      expect(document.querySelector('.docs-screen'), 'the reader is mounted once').toBe(reader);
      expect(RecordingSocket.opened.some((w) => w.readyState !== RecordingSocket.CLOSED), 'the fleet stream stays open').toBe(true);
      expect(document.title).toBe('ccrc');
    }
  });

  it('at a desk, a console that moves to a document in the app shows it inside the console, as on main', async () => {
    stubWidth(true);
    await mount('/fleet');
    await act(async () => { navigate(DOC); await new Promise((r) => setTimeout(r, 30)); });
    expect(shell()).not.toHaveAttribute('data-tab');
    expect(shell().querySelector('.shell-nav')).not.toBeNull();
    expect(screen.getByRole('main').querySelector('.docs-screen')).not.toBeNull();
    expect(mounted.has('CommandLayer')).toBe(true);
  });
});

// A TAB'S KIND ACROSS A RELOAD (fix round 2, R4): a tab that has been the console stays the console when it loads a page
// again (a reload, a release's reload on a move, a back or forward reload), and a tab that has shown only Docs pages stays
// a Docs tab. The mark is per tab; with no storage, or storage that refuses, the first page decides, as before.
describe('a tab’s kind across a reload', () => {
  it('a phone console with a release pending: a tap on Docs loads the page afresh, and it is still the console, bar and stream intact', async () => {
    stubWidth(false);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    let now = 1_000_000;
    const go = vi.fn();
    const stop = startReloadGate({ reload: vi.fn(), go, now: () => now });
    try {
      await mount('/fleet');
      noteActivated();
      now += 60_000;
      const bar = document.querySelector<HTMLElement>('nav.shell-phone-nav')!;
      await act(async () => { fireEvent.click(within(bar).getByRole('button', { name: 'Docs' })); await new Promise((r) => setTimeout(r, 30)); });
      expect(go, 'the release turns the tap into a full load of the Docs address').toHaveBeenCalledWith('/docs', false);
      await reloadAt('/docs');
      expect(shell()).not.toHaveAttribute('data-tab');
      expect(shell().querySelector('.shell-phone-nav')).not.toBeNull();
      expect(screen.getByRole('main').querySelector('.docs-screen')).not.toBeNull();
      expect(sockets.length).toBeGreaterThan(0);
      expect(mounted.has('CommandLayer')).toBe(true);
    } finally {
      stop();
      resetReloadGateForTests();
    }
  });

  for (const desk of [true, false]) {
    it(`${desk ? 'at a desk' : 'on a phone'}, a console reloaded on a Docs address is the console`, async () => {
      stubWidth(desk);
      await mount('/fleet');
      await act(async () => { navigate(DOC); await new Promise((r) => setTimeout(r, 30)); });
      await reloadAt(DOC);
      expect(shell()).not.toHaveAttribute('data-tab');
      expect(shell().querySelector('.shell-nav')).not.toBeNull();
      expect(sockets.length).toBeGreaterThan(0);
      expect(document.title).toBe('ccrc');
    });

    it(`${desk ? 'at a desk' : 'on a phone'}, a Docs tab reloaded is a Docs tab`, async () => {
      stubWidth(desk);
      await mount(DOC);
      await act(async () => { navigate('/docs/project-a'); await new Promise((r) => setTimeout(r, 30)); });
      await reloadAt('/docs/project-a');
      expect(shell()).toHaveAttribute('data-tab', 'docs');
      expect(shell().querySelector('.shell-nav')).toBeNull();
      expect(sockets).toEqual([]);
      expect([...mounted]).toEqual([]);
    });
  }

  it('a Docs tab that moved to the console in place, then reloaded on a document, is the console', async () => {
    stubWidth(false);
    await mount('/docs');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Up one level' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(shell()).not.toHaveAttribute('data-tab');
    await reloadAt(DOC);
    expect(shell()).not.toHaveAttribute('data-tab');
  });

  for (const how of ['missing', 'refusing'] as const) {
    it(`with per-tab storage ${how}, the first page decides and nothing throws`, async () => {
      if (how === 'missing') {
        vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
      } else {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
      }
      stubWidth(false);
      await mount('/fleet');
      expect(shell()).not.toHaveAttribute('data-tab');
      await act(async () => { navigate(DOC); await new Promise((r) => setTimeout(r, 30)); });
      // The mark could not be kept, so the reload falls back to the first page's rule: a Docs address loaded first is a
      // Docs tab.
      await reloadAt(DOC);
      expect(shell()).toHaveAttribute('data-tab', 'docs');
      await reloadAt('/fleet');
      expect(shell()).not.toHaveAttribute('data-tab');
    });
  }

  it('a fresh tab with nothing kept, loaded at a Docs address, is a Docs tab', async () => {
    stubWidth(true);
    await mount(DOC);
    expect(shell()).toHaveAttribute('data-tab', 'docs');
  });
});

// THE READER'S BACK AT THE INDEX (fix round 1, F1): its up door goes to the fleet, so in a Docs tab at a desk it moves this
// tab to the console in place, as at every width, and opens no window.
describe('the reader’s Back at the Docs index', () => {
  it('in a Docs tab at a desk moves this tab to the console in place, which is then the console', async () => {
    stubWidth(true);
    await mount('/docs');
    expect(shell()).toHaveAttribute('data-tab', 'docs');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Up one level' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(open).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/fleet');
    expect(shell()).not.toHaveAttribute('data-tab');
  });

  // Unchanged by it, each as on main: Back below the index moves up within the tab; in the console on a phone, and in a
  // narrow Docs tab, Back at the index moves to the fleet in place.
  it('in a Docs tab at a desk, Back from a leaf moves up within the tab and opens nothing', async () => {
    stubWidth(true);
    await mount(DOC);
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Up one level' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(open).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/docs/project-a/specs');
    expect(shell()).toHaveAttribute('data-tab', 'docs');
  });

  it('in the console on a phone, Back at the index moves to the fleet in place', async () => {
    stubWidth(false);
    await mount('/fleet');
    await act(async () => { navigate('/docs'); await new Promise((r) => setTimeout(r, 30)); });
    expect(shell()).not.toHaveAttribute('data-tab');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Up one level' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(open).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/fleet');
  });

  it('in a narrow Docs tab, Back at the index moves to the fleet in place, as a phone does', async () => {
    stubWidth(false);
    await mount('/docs');
    expect(shell()).toHaveAttribute('data-tab', 'docs');
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Up one level' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(open).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/fleet');
    expect(shell()).not.toHaveAttribute('data-tab');
  });

  // The fold's fall (`App`'s `setDocsSoFar(false)`, desktop polish wave 177): a tab that has left Docs is the console for
  // good, so a document it opens in the app later is drawn inside the console, with no click that said otherwise.
  it('a narrow Docs tab that went Back to the console, then opened a document in the app, is the console', async () => {
    stubWidth(false);
    await mount('/docs');
    expect(shell()).toHaveAttribute('data-tab', 'docs');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Up one level' })); await new Promise((r) => setTimeout(r, 30)); });
    expect(location.pathname).toBe('/fleet');
    expect(shell()).not.toHaveAttribute('data-tab');
    await act(async () => { navigate(DOC); await new Promise((r) => setTimeout(r, 30)); });
    expect(location.pathname).toBe(DOC);
    expect(shell(), 'still the console').not.toHaveAttribute('data-tab');
    expect(shell().querySelector('.shell-phone-nav'), "the console's phone bar").not.toBeNull();
    expect(screen.getByRole('main').querySelector('.docs-screen'), 'the document inside the console').not.toBeNull();
  });
});

// OPEN IN BROWSER: the one explicit way to a browser tab. The Docs reader's document header offers one real anchor (target
// `_blank`, `rel` noopener, no handler and no `window.open`) to the document the reader is on, at the place the reader is on, and
// only in the console's own tab (a Docs tab IS that tab already). The place is an EXPLICIT one the screen was told of (the incoming
// `#fragment`, a link followed, a jump pushed, a Back or Forward to one), never `location.hash`, which ordinary scrolling rewrites.
//
// Two rigs. The presence cases render the whole `App` over a stub `fetch` that answers the Docs tree and file reads (the console
// at /fleet, then moved in place to a document), at a desk and at a phone width. The place cases render `DocsScreen` under the
// live location with an injected rich reader whose `mount` hands the test its `ReaderMountInput`, or with no reader (the plain view).
//
// Mutation table (each guard, and the case that goes red without it):
//   the action in the desk row (`ActionsRow`, form 'row') ........ "a desk: one link …"
//   the action in `CompactPanelTail` ............................. "a phone: one link …, in Page details"
//   `DocsTabContext` read by `DocsScreen` ......................... "a Docs tab draws none"
//   the leaf gate (`isLeafPage`) .................................. "the index, a project page and a section or directory listing …"
//   `onHash` reporting without `push` ............................ "an ordinary scroll report leaves the place alone"
//   the re-key on a redirect ...................................... "a non-canonical address with a fragment"
//   the effect that drops a place no longer for `here` ........... "a place never comes back with the document"
//   the `at === here` check on read ................................ "the render that follows a move away never shows the place …"
//   `DocLink` reporting an in-app fragment ........................ "a link to a fragment of another document"
//   a Forward reporting a jump only when a link can name it ......... "Back and Forward after a jump outside the fragment grammar"
//   the jump's grammar fact kept in the tab record ................. "Back and Forward after a jump outside the fragment grammar"
//   a Back reporting the landed address, never `from` .............. "a pop never puts the frame's position token in the address"
const OPEN_LINK = { name: /^Open in browser/ } as const;
const OPEN_NAME = 'Open in browser, opens in a new tab';
const OB_A = '/docs/demo/specs/a.md';
const OB_B = '/docs/demo/specs/b.md';
const OB_TREE = treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md'), entry('specs', 'sub/d.md')] });
const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });

/** `matchMedia` at `width`: a min-width or max-width query answered as an engine at that width answers it; a pointer query as a mouse. */
function viewportAt(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const sized = min !== null || max !== null;
    const matches = sized ? (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) : q.includes('pointer: fine');
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

/** A `fetch` that answers project `demo`'s Docs tree and file reads (any file: a Markdown leaf), and 503 for the rest. */
function stubDocsApi(): void {
  const json = { ...DOCS_RESPONSE_HEADERS, 'content-type': 'application/json; charset=utf-8' };
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
    const u = new URL(urlOf(input), 'http://x');
    requests.push(u.pathname + u.search);
    if (u.pathname.startsWith('/api/docs/demo/') && u.pathname.endsWith('/tree')) {
      return new Response(JSON.stringify(treeResponse(OB_TREE)), { status: 200, headers: json });
    }
    if (u.pathname.startsWith('/api/docs/demo/') && u.pathname.endsWith('/file')) {
      const r = fileResponse('# Title\n');
      const show = { ...r.show, section: u.searchParams.get('section'), path: u.searchParams.get('path'), commit: COMMIT_A, blob: BLOB_1, onRef: 'contains' };
      return new Response(JSON.stringify({ ...r, show }), { status: 200, headers: json });
    }
    return new Response(JSON.stringify({ ok: false, error: 'unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } });
  }));
}

/** Every "Open in browser" link in the document now. */
const openLinks = (): HTMLElement[] => screen.queryAllByRole('link', OPEN_LINK);
/** The one action's `href`; the count is asserted, so a second drawing fails here. */
function openHref(): string | null {
  const links = openLinks();
  expect(links, 'exactly one Open in browser action').toHaveLength(1);
  return links[0]!.getAttribute('href');
}

describe('Open in browser: the one explicit action, in the console tab', () => {
  beforeEach(() => { stubDocsApi(); });

  /** The console at /fleet at `width`, then moved in place to `to`. */
  async function consoleAt(to: string, width: number): Promise<void> {
    viewportAt(width);
    await mount('/fleet');
    await act(async () => { navigate(to); await sleep(30); });
    expect(shell(), 'the console, not a Docs tab').not.toHaveAttribute('data-tab');
  }
  /** Page details, opened, where the compact head keeps its actions. */
  async function openDetails(): Promise<void> {
    fireEvent.click(await screen.findByRole('button', { name: /^Page details/ }));
  }
  /** Waits for the page's tree to be read and drawn, so an absence is a measured one. */
  async function treeDrawn(): Promise<void> {
    await waitFor(() => expect(requests.some((r) => r.endsWith('/tree') || r.includes('/tree?'))).toBe(true));
    await act(async () => { await sleep(150); });
  }
  function expectOneRealAnchor(a: HTMLElement, href: string): void {
    expect(a.tagName).toBe('A');
    expect(a).toHaveAttribute('href', href);
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    expect(a).toHaveAccessibleName(OPEN_NAME);
    // No click handler: React never writes one as an attribute and jsdom opens no `_blank` tab, so this file cannot see one. The
    // guard is the real-Chrome file (`browser/docs-own-tab.browser.test.ts`): a handler would stop the new page it waits for.
  }

  it('a desk: one link in the header row, to this document in a new tab', async () => {
    await consoleAt(OB_A, 1280);
    await waitFor(() => expect(openLinks()).toHaveLength(1));
    const [a] = openLinks();
    expectOneRealAnchor(a!, OB_A);
    expect(a!.closest('.docs-head.docs-full .docs-head-bar .docs-actions'), 'in the desk row').not.toBeNull();
    // In the row it is its glyph alone, its name its tooltip (fix round 2: the truth line draws its words at the row's last stage).
    expect(a!.querySelector('svg[aria-hidden="true"]'), 'a glyph').not.toBeNull();
    expect(a!.querySelector('.docs-action-words'), 'no words in the row').toBeNull();
    expect(a!.getAttribute('title')).toBe(OPEN_NAME);
  });

  it('a phone: one link, in Page details', async () => {
    await consoleAt(OB_A, 390);
    await openDetails();
    await waitFor(() => expect(openLinks()).toHaveLength(1));
    const [a] = openLinks();
    expectOneRealAnchor(a!, OB_A);
    expect(a!.closest('.docs-more-panel'), 'in the panel').not.toBeNull();
    // The panel's form is words, the arrow decoration only.
    expect(a!.textContent).toBe('Open in browser ↗');
    expect(a!.querySelector('[aria-hidden="true"]')?.textContent).toBe(' ↗');
  });

  it('a Docs tab draws none, at a desk and on a phone', async () => {
    for (const width of [1280, 390]) {
      cleanup();
      viewportAt(width);
      await act(async () => { await mount(OB_A); });
      expect(shell()).toHaveAttribute('data-tab', 'docs');
      if (width < 600) await openDetails();
      // The tree is drawn when its other actions are.
      await screen.findByRole('link', { name: 'View on GitHub' });
      expect(openLinks(), `${width} wide`).toHaveLength(0);
    }
  });

  it('the index, a project page and a section or directory listing draw none', async () => {
    for (const to of ['/docs', '/docs/demo', '/docs/demo/specs', '/docs/demo/specs/sub/']) {
      cleanup();
      requests = [];
      await consoleAt(to, 1280);
      if (to !== '/docs') await treeDrawn();
      expect(openLinks(), to).toHaveLength(0);
    }
    cleanup();
    requests = [];
    await consoleAt('/docs/demo/specs', 390);
    await treeDrawn();
    expect(openLinks(), 'a section page on a phone').toHaveLength(0);
  });
});

/** An injected rich reader whose `mount` hands the test the frame's `ReaderMountInput`. */
const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};
function readerRig(): { readonly reader: ReaderDeps; readonly inputs: ReaderMountInput[] } {
  const inputs: ReaderMountInput[] = [];
  const handle = { destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), openAt: vi.fn(), seed: { hosted: false as const }, follow: vi.fn() };
  const reader: ReaderDeps = {
    render: async () => RENDERED,
    mount: async (_el, input) => { inputs.push(input); return handle as unknown as ReaderMount; },
    images: async () => ({ urls: {}, drafts: 0, auth: 0 }),
  };
  return { reader, inputs };
}

/** The in-thread parser the plain view needs. */
const plainParser: MarkdownParser = async (src): Promise<ParseOutcome> => parseMarkdown(src, 'docs');

/** The screen under the live location, as the app's `docs` arm mounts it: one mount across navigations. */
function Routed(p: { readonly loaders: DocsLoaders; readonly reader: ReaderDeps | null }): ReactNode {
  const { path, search } = useLocation();
  return <DocsScreen path={path} search={search} loaders={p.loaders} parser={plainParser} reader={p.reader} />;
}

describe('Open in browser: the place it carries', () => {
  beforeEach(() => { viewportAt(1280); vi.spyOn(console, 'warn').mockImplementation(() => {}); });

  /** The screen at `url` (its fragment included) over a reader, or the plain view for `reader` null, with `text` as the file. */
  function openDoc(url: string, reader: ReaderDeps | null, text = '# A\n'): void {
    navigate(url);
    render(<Routed loaders={fakeLoaders({ file: okFile(text) }).loaders} reader={reader} />);
  }
  async function frameUp(rig: ReturnType<typeof readerRig>): Promise<ReaderMountInput> {
    await waitFor(() => expect(rig.inputs.length).toBeGreaterThan(0));
    await act(async () => { await sleep(20); });
    return rig.inputs[rig.inputs.length - 1]!;
  }
  async function step(dir: 'back' | 'forward'): Promise<void> {
    await act(async () => { if (dir === 'back') history.back(); else history.forward(); await sleep(60); });
  }
  const push = (input: ReaderMountInput, id: string, from: string | null, inGrammar = true): void => {
    act(() => { input.onHash(id, { push: true, from, inGrammar }); });
  };
  /** A position token of the shape the frame library sends as `from`: JSON text of an anchor, never a fragment id. */
  const positionToken = (line: string): string => JSON.stringify({ line, offset: 0, y: 120 });

  for (const query of [`?ref=main`, `?at=${COMMIT_A}`, `?variant=classic`]) {
    it(`${query}: the canonical page address with the incoming fragment, joined as it came`, async () => {
      openDoc(`${OB_A}${query}#caf%C3%A9-1`, null);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}${query}#caf%C3%A9-1`));
    });
  }

  it('a non-canonical address with a fragment: the canonical document and the same fragment, the old query gone', async () => {
    openDoc(`${OB_A}?view=committed#sec-1`, null);
    await waitFor(() => expect(location.pathname + location.search).toBe(OB_A));
    await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-1`));
  });

  it('a document opened with no fragment has none', async () => {
    openDoc(OB_A, null);
    await waitFor(() => expect(openHref()).toBe(OB_A));
  });

  it('a link to a fragment of another document: that document and its fragment, though the address bar has none', async () => {
    openDoc(OB_A, null, '# A\n\n[to b](b.md#intro)\n');
    fireEvent.click(await screen.findByRole('link', { name: 'to b' }));
    await waitFor(() => expect(location.pathname).toBe(OB_B));
    expect(location.hash, 'the address bar names no place').toBe('');
    await waitFor(() => expect(openHref()).toBe(`${OB_B}#intro`));
    expect(openHref()).not.toContain('a.md');
  });

  it('a link to another document that names no fragment: that document, no fragment', async () => {
    openDoc(`${OB_A}#sec-1`, null, '# A\n\n[to b](b.md)\n');
    await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-1`));
    fireEvent.click(await screen.findByRole('link', { name: 'to b' }));
    await waitFor(() => expect(openHref()).toBe(OB_B));
  });

  it('a same-page fragment link of the plain view: the fragment is added, and the address bar is left alone', async () => {
    openDoc(OB_A, null, '# A\n\n[down](#sec-1)\n\n## Sec 1\n');
    fireEvent.click(await screen.findByRole('link', { name: 'down' }));
    await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-1`));
    expect(location.hash).toBe('');
  });

  describe('through the rich reader', () => {
    it('a jump that is pushed is the place; an ordinary scroll report leaves the place alone', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      expect(openHref()).toBe(OB_A);
      push(input, 'sec-2', null);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-2`));
      act(() => { input.onHash('sec-9'); });
      expect(location.hash, 'the scroll report rewrote the address').toBe('#sec-9');
      expect(openHref(), 'but the action keeps the explicit place').toBe(`${OB_A}#sec-2`);
    });

    it('a jump to an id outside the fragment grammar is no place a link can name', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      push(input, 'sec-2', null);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-2`));
      push(input, 'not a fragment id', 'sec-2', false);
      await waitFor(() => expect(openHref()).toBe(OB_A));
    });

    it('Back and Forward after a jump outside the fragment grammar: the pop names no place the push did not', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      push(input, 'sec-2', null);
      push(input, 'not a fragment id', positionToken('7'), false);
      await waitFor(() => expect(openHref()).toBe(OB_A));
      await step('back');
      await waitFor(() => expect(openHref(), 'back onto the first jump').toBe(`${OB_A}#sec-2`));
      await step('forward');
      await waitFor(() => expect(openHref(), 'forward onto the jump no link can name').toBe(OB_A));
      expect(openHref()).not.toContain('not a fragment id');
    });

    it('a pop never puts the frame\'s position token in the address: Back names where the jump was made from as the address does', async () => {
      const rig = readerRig();
      openDoc(`${OB_A}#intro`, rig.reader);
      const input = await frameUp(rig);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#intro`));
      push(input, 'sec-1', positionToken('3'));
      push(input, 'sec-3', positionToken('12'));
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-3`));
      await step('back');
      await waitFor(() => expect(openHref(), 'back onto the first jump').toBe(`${OB_A}#sec-1`));
      await step('back');
      await waitFor(() => expect(openHref(), 'back onto the page as it was opened').toBe(`${OB_A}#intro`));
      await step('forward');
      await waitFor(() => expect(openHref(), 'forward to the first jump').toBe(`${OB_A}#sec-1`));
      expect(openHref()).not.toContain('{');
    });

    it('Back and Forward through the jumps the frame pushed follow the place the frame is taken to', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      push(input, 'sec-1', null);
      push(input, 'sec-3', 'sec-1');
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-3`));
      await step('back');
      await waitFor(() => expect(openHref(), 'back onto the first jump').toBe(`${OB_A}#sec-1`));
      await step('back');
      await waitFor(() => expect(openHref(), 'back to the top').toBe(OB_A));
      await step('forward');
      await waitFor(() => expect(openHref(), 'forward to the first jump').toBe(`${OB_A}#sec-1`));
      await step('forward');
      await waitFor(() => expect(openHref(), 'forward to the second').toBe(`${OB_A}#sec-3`));
    });

    it('a link the frame reports: another document with its fragment, and an anchor of this one', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      act(() => { input.onLink({ kind: 'fragment', id: 'sec-4' }); });
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-4`));
      act(() => { input.onLink({ kind: 'relative', path: 'b.md', fragment: 'intro' }); });
      await waitFor(() => expect(location.pathname).toBe(OB_B));
      await waitFor(() => expect(openHref()).toBe(`${OB_B}#intro`));
    });

    // Wave 126 (review 4425 F1): a link to a section of another document pushes that document's address with no fragment, so the
    // Back from a jump made there lands on an address that names nothing. The place it reports is the one the visit opened at.
    it('a link to a section of another document, a jump, then Back: the section the link named, not the document\'s top', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const first = await frameUp(rig);
      act(() => { first.onLink({ kind: 'relative', path: 'b.md', fragment: 'intro' }); });
      await waitFor(() => expect(location.pathname).toBe(OB_B));
      await waitFor(() => expect(rig.inputs[rig.inputs.length - 1]).not.toBe(first));
      const input = await frameUp(rig);
      await waitFor(() => expect(openHref()).toBe(`${OB_B}#intro`));
      expect(location.hash, 'the address bar names no place').toBe('');
      push(input, 'sec-2', positionToken('5'));
      await waitFor(() => expect(openHref()).toBe(`${OB_B}#sec-2`));
      await step('back');
      await waitFor(() => expect(location.hash).toBe(''));
      await waitFor(() => expect(openHref(), 'back to where the link took the reader').toBe(`${OB_B}#intro`));
      await step('forward');
      await waitFor(() => expect(openHref(), 'forward to the jump').toBe(`${OB_B}#sec-2`));
    });

    it('a document opened with no place, a jump made from part way down, then Back: the top, as no place was chosen', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      push(input, 'sec-2', positionToken('9'));
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-2`));
      await step('back');
      await waitFor(() => expect(openHref()).toBe(OB_A));
    });
  });

  describe('a place belongs to its document', () => {
    it('a place never comes back with the document', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      push(input, 'sec-2', null);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-2`));
      act(() => { navigate(OB_B); });
      await waitFor(() => expect(openHref()).toBe(OB_B));
      await act(async () => { await sleep(20); });
      act(() => { navigate(OB_A); });
      await waitFor(() => expect(openHref()).toBe(OB_A));
    });

    it('a document with no target of its own has none', async () => {
      const rig = readerRig();
      openDoc(OB_A, rig.reader);
      const input = await frameUp(rig);
      push(input, 'sec-2', null);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-2`));
      act(() => { navigate(OB_B); });
      await waitFor(() => expect(location.pathname).toBe(OB_B));
      await waitFor(() => expect(openHref()).toBe(OB_B));
      expect(openHref()).not.toContain('#');
    });

    it('the render that follows a move away never shows the place it left, before the effect drops it too', async () => {
      openDoc(`${OB_A}#sec-2`, null);
      await waitFor(() => expect(openHref()).toBe(`${OB_A}#sec-2`));
      // Every value the action's address takes, the ones a later render replaced included: a context menu or a middle click can
      // read the address in the one render before the effect runs.
      const seen: string[] = [];
      const keep = (records: MutationRecord[]): void => {
        for (const r of records) {
          if (r.oldValue !== null && r.target instanceof Element && r.target.matches('a.docs-open-in-browser')) seen.push(r.oldValue);
        }
      };
      const watch = new MutationObserver(keep);
      watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['href'], attributeOldValue: true });
      act(() => { navigate(OB_B); });
      await waitFor(() => expect(openHref()).toBe(OB_B));
      keep(watch.takeRecords());
      watch.disconnect();
      expect(seen, 'the action changed address on the move').toContain(`${OB_A}#sec-2`);
      expect(seen.filter((h) => h.startsWith(OB_B) && h.includes('#')), 'B never wore A\'s place').toEqual([]);
    });
  });

  // A handler that only prevented the default would pass here (jsdom opens no `_blank` tab): the real-Chrome file is that guard.
  it('the action opens nothing itself: no window.open, and this page does not move', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openDoc(`${OB_A}#sec-1`, null);
    await waitFor(() => expect(openLinks()).toHaveLength(1));
    const before = location.href;
    fireEvent.click(openLinks()[0]!);
    await act(async () => { await sleep(30); });
    expect(open).not.toHaveBeenCalled();
    expect(location.href).toBe(before);
    expect(openHref()).toBe(`${OB_A}#sec-1`);
  });

  it('on a phone the one bar\'s panel draws it once', async () => {
    viewportAt(390);
    const rig = readerRig();
    openDoc(OB_A, rig.reader);
    const input = await frameUp(rig);
    expect(input.chrome).toBe('host-bar');
    act(() => { input.onReady(); });
    await waitFor(() => expect(document.querySelector('.docs-head.docs-one-bar')).not.toBeNull());
    fireEvent.click(document.querySelector<HTMLElement>('.docs-title')!);
    await waitFor(() => expect(openLinks()).toHaveLength(1));
    expect(openLinks()[0]!.closest('.docs-more-panel')).not.toBeNull();
    expect(openHref()).toBe(OB_A);
  });
});
