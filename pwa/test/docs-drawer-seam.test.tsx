// The session drawer's link seam, entry and closes (session document drawer, spec 2026-11-30 §3, §6.1-6.4, §7.4; plan build
// wave 2, Task 2.6): a real `SessionScreen` over a fake fleet and a transcript, the real `DocsDrawer` (its Docs loaders and reader
// are the test seam, handed in through a module wrapper, since the screen passes none), the real history of jsdom. Placeholders
// only: project `project-a`, Docs project `demo`.
//
// THE SEAM'S STAND-INS, said once: `DocsDrawer` is wrapped (a `vi.mock` of its module) only to add `testSeam` (fixture loaders, a
// parser, no reader mount), the props the app never passes. `HistoryTab` is replaced by a sheet holding one `useTabLink` anchor at
// a Docs address: no real session sheet of wave 2 draws a Docs anchor (the session's own Docs door runs a command, Task 3.2), and
// the case "a Docs link inside another open session sheet" needs one. Opening it is the real path: the overview card's handle,
// then its History row (the ⋯ menu's History item until desktop polish wave 232).
//
// Mutation table (each break, alone, and the cases that go red; the runs are in the task note):
//   (a) `useTabLink` consults the opener before the host ........ "under a Docs host a plain click follows in the host, not the opener"
//   (b) `useSessionDocsDrawer`'s `close` loses its latch (the `token.current === null` return) ... "two closes in one tick step back once"
// WHAT JSDOM CANNOT SAY: a drag through vaul (it computes no transform), layout and the real keyboard. Task 2.7's, in Chrome.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ChatEvent, FleetSession } from '../../shared/api';
import type { DocPin, DocsTreeOk } from '../../shared/docs';
import { fleetSession } from './fleetFixture';
import { entry, failedAnswer, fakeLoaders, fileResponse, okTree, treeOk, type FakeLoaders } from './docsFixtures';
import { DocsDrawer, type DocsDrawerTestSeam } from '../src/docs/DocsDrawer';
import { DRAWER_WORDS, drawerTitle } from '../src/docs/docsDrawerWords';
import { sessionDocsHref } from '../src/docs/docsLinks';
import { DOCS_HEAD_TEXT } from '../src/docs/docsText';
import { commandDoor } from '../src/command/door';
import type { DocsHost } from '../src/docs/docsHost';
import { DocsHostContext } from '../src/docs/docsHost';
import type { DocsFileAnswer } from '../src/docs/failures';
import { DocsScreen } from '../src/screens/DocsScreen';
import { sessionLabel } from '../src/fleet/sessionLabel';
import { clearAuthLost, raiseAuthLost, useAuthLost } from '../src/lib/auth';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { useFollowLink, useTabLink } from '../src/lib/useTabLink';
import { DocsDrawerOpenerContext } from '../src/session/docsDrawerOpener';
import { DRAWER_ENTRY_KEY, drawerTokenOf } from '../src/session/drawerEntry';
import { useSessionDocsDrawer } from '../src/session/useSessionDocsDrawer';
import { MessageBubble } from '../src/session/MessageBubble';
import { ChatRefsContext } from '../src/session/chatRefsContext';
import { CommandLayer } from '../src/command/CommandLayer';
import { useShortcuts } from '../src/command/useShortcuts';
import { createFleetStore } from '../src/stores/fleet';
import { createSessionStore } from '../src/stores/session';
import { withSyncHighlight } from './highlightTestStore';

const seam = vi.hoisted(() => ({ current: undefined as undefined | DocsDrawerTestSeam }));

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: (props: { totalCount: number; itemContent: (i: number) => ReactNode }) =>
      React.createElement('div', { 'data-testid': 'virtuoso' },
        Array.from({ length: props.totalCount }, (_, i) => React.createElement('div', { key: i }, props.itemContent(i)))),
  };
});

vi.mock('../src/docs/DocsDrawer', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/docs/DocsDrawer')>();
  const React = await import('react');
  return {
    ...real,
    DocsDrawer: (p: Parameters<typeof real.DocsDrawer>[0]) => React.createElement(real.DocsDrawer, { ...p, testSeam: seam.current }),
  };
});

vi.mock('../src/session/HistoryTab', async () => {
  const React = await import('react');
  const { Sheet } = await import('@overlord/ui');
  const { useTabLink: tabLink } = await import('../src/lib/useTabLink');
  function Probe(): ReactNode {
    const props = tabLink()('/docs/demo/specs/b.md');
    return React.createElement('a', { ...props, 'data-probe': '' }, 'a link in the sheet');
  }
  return {
    HistoryTab: (p: { open: boolean; onClose: () => void }) =>
      p.open ? React.createElement(Sheet, { open: true, onClose: p.onClose, title: 'Probe sheet', children: React.createElement(Probe) }) : null,
  };
});

const { api } = await import('../src/lib/api');
const { SessionScreen } = await import('../src/screens/SessionScreen');

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

function fileAs(path: string, text: string): DocsFileAnswer {
  const r = fileResponse(text);
  return { s: 'ok', value: { ...r, contentClass: 'markdown', show: { ...r.show, path, size: text.length } } };
}

function docsLoaders(): FakeLoaders {
  const tree: DocsTreeOk = treeOk({ entries: [entry('specs', 'a.md'), entry('specs', 'b.md')] });
  const files: Readonly<Record<string, DocsFileAnswer>> = {
    'a.md': fileAs('a.md', '# A\n\n## Sec\n\n[to b](b.md)\n'), 'b.md': fileAs('b.md', '# B\n'),
  };
  const f = fakeLoaders({ tree: okTree(tree) });
  f.file.mockImplementation(async (_project: string, pin: DocPin) => files[pin.path] ?? failedAnswer('absent-path'));
  return f;
}

const ID = 'project-a-quiet-basin';
const SESSION_PATH = `/sessions/${ID}`;
const S: FleetSession = fleetSession({ id: ID, project: 'project-a', workspace: 'quiet-basin', branch: 'ws/quiet-basin' });
const TS = '2026-11-30T10:00:00.000Z';
const CHIP_HREF = '/docs/project-a/specs/a.md?ref=ws/quiet-basin';
const WRITTEN_HREF = '/docs/demo/specs/a.md#sec';

const MESSAGES: ChatEvent[] = [
  { kind: 'assistant', uuid: 'a1', ts: TS, text: 'Read `docs/superpowers/specs/a.md` first.' },
  { kind: 'user', uuid: 'u1', ts: TS, text: 'I have read docs/superpowers/specs/a.md already.' },
  { kind: 'assistant', uuid: 'a2', ts: TS, text: 'See [the section](/docs/demo/specs/a.md#sec) and [the run](/runs/12).' },
];

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The fine pointer (the Escape interrupt's predicate); coarse otherwise, as setup.ts's shim answers. */
const stubPointer = (fine: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('pointer: fine') ? fine : false,
    media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {},
    onchange: null, dispatchEvent: () => false,
  }));
};

const fakeSocket = (): WebSocket =>
  ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket;

/** The sign-in cover's stand-in: a field that takes focus as the cover mounts (the app's real cover is `app.tsx`'s, above the screen). */
function Cover(): ReactNode {
  const { lost } = useAuthLost();
  return lost ? <input data-testid="signin" autoFocus /> : null;
}

interface MountOver {
  readonly status?: 'idle' | 'busy';
  readonly events?: ChatEvent[];
  readonly strict?: boolean;
  readonly cover?: boolean;
}

/** `SessionScreen` with the command layer beside it, as `app.tsx` mounts them. */
function mount(o: MountOver = {}) {
  const status = o.status ?? 'idle';
  const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt: vi.fn().mockResolvedValue(undefined) } });
  const fleet = createFleetStore({ makeSocket: fakeSocket });
  act(() => { fleet.setState({ sessions: [{ ...S, status }], conn: 'open' }); });
  const tree = (
    <>
      {o.cover === true && <Cover />}
      <CommandLayer openNewSession={() => {}} />
      <SessionScreen id={ID} store={store} fleet={fleet} />
    </>
  );
  const view = render(o.strict === true ? <StrictMode>{tree}</StrictMode> : tree);
  act(() => { store.setState({ uuid: 'u1', status, events: o.events ?? MESSAGES }); });
  return { store, fleet, view };
}

/** The drawer's dialog: an open dialog holding the drawer's content, or null. */
const drawerDialog = (): HTMLElement | null =>
  document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]:has([data-docs-drawer])');
const link = (href: string): HTMLAnchorElement => document.querySelector<HTMLAnchorElement>(`a[href="${href}"]`)!;
const here = (): string => location.pathname + location.search;

/** Run `step` (a history call) and let the browser's pop and the app's answer land. */
async function traverse(step: () => void): Promise<void> {
  await act(async () => { step(); await sleep(60); });
}

/** Open the drawer by a plain click on `a` and wait for its dialog. */
async function openBy(a: Element): Promise<HTMLElement> {
  fireEvent.click(a);
  await waitFor(() => expect(drawerDialog()).not.toBeNull());
  return drawerDialog()!;
}

const closeButton = (dialog: HTMLElement): HTMLElement => within(dialog).getByRole('button', { name: DRAWER_WORDS.close });
const gone = (): void => { expect(drawerDialog()).toBeNull(); };

beforeEach(() => {
  seam.current = { loaders: docsLoaders().loaders, parser, reader: null };
  history.replaceState(null, '', SESSION_PATH);
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});

afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  Reflect.deleteProperty(window, 'visualViewport');
});

describe('in a session screen a Docs link opens the drawer and the session stays where it is', () => {
  it.each([
    ['a document reference (the assistant\'s chip)', CHIP_HREF],
    ['a written root-relative link', WRITTEN_HREF],
  ])('%s: a plain click', async (_what, href) => {
    mount();
    const before = here();
    const a = link(href);
    expect(a, `the transcript draws ${href}`).not.toBeNull();
    const dialog = await openBy(a);
    expect(dialog.querySelector('[data-docs-drawer]')).not.toBeNull();
    expect(here(), 'the session\'s path and search are unchanged').toBe(before);
    expect(await within(dialog).findByRole('heading', { name: 'A' })).toBeInTheDocument();
  });

  it('an absolute link to this console\'s Docs page (a Markdown link and a bare URL) opens the drawer too', async () => {
    const abs = `${location.origin}/docs/demo/specs/a.md#sec`;
    mount({ events: [
      { kind: 'assistant', uuid: 'a1', ts: TS, text: `See [the section](${abs}).` },
      { kind: 'user', uuid: 'u1', ts: TS, text: `And ${abs} too.` },
    ] });
    const before = here();
    const written = document.querySelector<HTMLAnchorElement>('.msg-assist a')!;
    expect(written.getAttribute('href')).toBe(WRITTEN_HREF);
    await openBy(written);
    expect(here()).toBe(before);
    cleanup();
    mount({ events: [{ kind: 'user', uuid: 'u1', ts: TS, text: `And ${abs} too.` }] });
    const bare = document.querySelector<HTMLAnchorElement>('.msg-user a')!;
    expect(bare.textContent).toBe(abs);
    await openBy(bare);
    expect(here()).toBe(before);
  });

  it('a document reference in a user message opens it too', async () => {
    mount();
    const a = document.querySelector<HTMLAnchorElement>('.msg-user a');
    expect(a, 'the user message draws the path as a link').not.toBeNull();
    expect(a!.getAttribute('href')).toBe(CHIP_HREF);
    const before = here();
    await openBy(a!);
    expect(here()).toBe(before);
  });

  it('Enter on a focused link is the browser\'s click, and it opens the drawer', async () => {
    mount();
    const a = link(CHIP_HREF);
    a.focus();
    expect(document.activeElement).toBe(a);
    // user-event delivers Enter on an anchor with an address as a click, as the browser does.
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(drawerDialog()).not.toBeNull());
    expect(here()).toBe(SESSION_PATH);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['Cmd', { metaKey: true }],
    ['Shift', { shiftKey: true }],
    ['Alt', { altKey: true }],
    ['a middle-button', { button: 1 }],
  ])('a %s click opens nothing and is not prevented', (_what, mod) => {
    mount();
    for (const href of [CHIP_HREF, WRITTEN_HREF]) {
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ...mod });
      act(() => { link(href).dispatchEvent(ev); });
      expect(ev.defaultPrevented, `${href} left to the browser`).toBe(false);
    }
    expect(drawerDialog()).toBeNull();
    expect(here()).toBe(SESSION_PATH);
  });

  it('a link to a run page moves the tab, as today', () => {
    mount();
    fireEvent.click(link('/runs/12'));
    expect(here()).toBe('/runs/12');
    expect(drawerDialog()).toBeNull();
  });

  it('a Docs link inside another open session sheet opens the drawer above it, and Escape closes the drawer first', async () => {
    mount();
    fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Overview' })).getByRole('button', { name: 'History' }));
    const sheet = await screen.findByRole('dialog', { name: 'Probe sheet' });
    const probe = within(sheet).getByText('a link in the sheet');
    const dialog = await openBy(probe);
    // The drawer is above: it is later in the body, and the sheet stands behind it.
    expect(sheet.compareDocumentPosition(dialog) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sheet).toHaveAttribute('data-state', 'open');
    await userEvent.keyboard('{Escape}');
    await waitFor(gone);
    expect(screen.getByRole('dialog', { name: 'Probe sheet' }), 'the other sheet is still open').toHaveAttribute('data-state', 'open');
  });
});

describe('outside a session the same link moves the tab', () => {
  const MESSAGE_CTX = { repo: 'owner-a/repo-a', project: 'project-a', branch: 'ws/quiet-basin', knownRuns: new Set<number>(), knownItems: new Set<number>(), runsElsewhere: false };

  it('the chat\'s message bubble, with no session screen above it', () => {
    render(withSyncHighlight(
      <ChatRefsContext value={MESSAGE_CTX}>
        <MessageBubble id="sess-a" event={{ kind: 'assistant', uuid: 'a1', ts: TS, text: 'Read `docs/superpowers/specs/a.md` and [this](/docs/demo/specs/a.md#sec).' }} />
      </ChatRefsContext>,
    ));
    const chip = link(CHIP_HREF);
    expect(chip).not.toBeNull();
    fireEvent.click(chip);
    expect(here()).toBe(CHIP_HREF);
    expect(drawerDialog()).toBeNull();
    history.replaceState(null, '', SESSION_PATH);
    fireEvent.click(link('/docs/demo/specs/a.md#sec'));
    expect(location.pathname).toBe('/docs/demo/specs/a.md');
    expect(drawerDialog()).toBeNull();
  });

  it('a link on the Docs page moves the tab (its own host), with no drawer', async () => {
    const AT = '/docs/demo/specs/a.md';
    history.replaceState(null, '', AT);
    render(<DocsScreen path={AT} search="" loaders={docsLoaders().loaders} parser={parser} reader={null} />);
    fireEvent.click(await screen.findByRole('link', { name: 'to b' }));
    expect(location.pathname).toBe('/docs/demo/specs/b.md');
    expect(drawerDialog()).toBeNull();
  });
});

describe('useTabLink: the host, then the opener, then the tab (spec 3.2)', () => {
  const DOCS = '/docs/demo/specs/a.md#sec';

  function Anchor({ href }: { href: string }): ReactNode {
    const props = useTabLink()(href);
    return <a data-testid="t" {...props}>x</a>;
  }
  function fakeHost(): { host: DocsHost; follow: ReturnType<typeof vi.fn> } {
    const follow = vi.fn();
    return { host: { follow } as unknown as DocsHost, follow };
  }
  const click = (mod: MouseEventInit = {}): MouseEvent => {
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ...mod });
    act(() => { screen.getByTestId('t').dispatchEvent(ev); });
    return ev;
  };

  it('under a Docs host a plain click follows in the host, not the opener', () => {
    const { host, follow } = fakeHost();
    const opener = vi.fn();
    render(<DocsHostContext value={host}><DocsDrawerOpenerContext value={opener}><Anchor href={DOCS} /></DocsDrawerOpenerContext></DocsHostContext>);
    const ev = click();
    expect(follow.mock.calls).toEqual([[DOCS]]);
    expect(opener).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(true);
    expect(here(), 'the tab did not move').toBe(SESSION_PATH);
  });

  it.each([
    ['Ctrl', { ctrlKey: true }], ['Cmd', { metaKey: true }], ['Shift', { shiftKey: true }], ['Alt', { altKey: true }], ['middle', { button: 1 }],
  ])('a %s click calls neither and is not prevented', (_what, mod) => {
    const { host, follow } = fakeHost();
    const opener = vi.fn();
    render(<DocsHostContext value={host}><DocsDrawerOpenerContext value={opener}><Anchor href={DOCS} /></DocsDrawerOpenerContext></DocsHostContext>);
    const ev = click(mod);
    expect(follow).not.toHaveBeenCalled();
    expect(opener).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('with no host, the opener takes a plain Docs click, with the anchor to give focus back to', () => {
    const opener = vi.fn();
    render(<DocsDrawerOpenerContext value={opener}><Anchor href={DOCS} /></DocsDrawerOpenerContext>);
    const ev = click();
    expect(opener).toHaveBeenCalledTimes(1);
    expect(opener).toHaveBeenCalledWith(DOCS, screen.getByTestId('t'));
    expect(ev.defaultPrevented).toBe(true);
    expect(here()).toBe(SESSION_PATH);
  });

  it('with no host, an opener leaves a non-Docs address to the tab, and no opener leaves a Docs one to it too', () => {
    const opener = vi.fn();
    const first = render(<DocsDrawerOpenerContext value={opener}><Anchor href="/runs/12" /></DocsDrawerOpenerContext>);
    click();
    expect(opener).not.toHaveBeenCalled();
    expect(here()).toBe('/runs/12');
    first.unmount();
    history.replaceState(null, '', SESSION_PATH);
    render(<Anchor href={DOCS} />);
    click();
    expect(location.pathname).toBe('/docs/demo/specs/a.md');
  });
});

// THE SESSION'S OWN WAYS IN (spec 3.1 rows L5, L6, L6b; plan Task 3.2): the overview card's Docs row (the ⋯ menu's Docs item until
// desktop polish wave 232), the palette's command and the
// command run as a door all reach `useFollowLink`, which asks the Docs host first, then the drawer opener, then moves the tab.
describe('useFollowLink: the host, then the opener, then the tab (spec 3.2)', () => {
  const DOCS = '/docs/demo/specs/a.md#sec';
  function Mover({ href }: { href: string }): ReactNode {
    const follow = useFollowLink();
    return <button type="button" data-testid="m" onClick={() => { follow(href); }}>go</button>;
  }
  const press = (): void => { act(() => { fireEvent.click(screen.getByTestId('m')); }); };

  it('under a Docs host it follows in the host, not the opener', () => {
    const follow = vi.fn();
    const opener = vi.fn();
    render(<DocsHostContext value={{ follow } as unknown as DocsHost}><DocsDrawerOpenerContext value={opener}><Mover href={DOCS} /></DocsDrawerOpenerContext></DocsHostContext>);
    press();
    expect(follow.mock.calls).toEqual([[DOCS]]);
    expect(opener).not.toHaveBeenCalled();
    expect(here()).toBe(SESSION_PATH);
  });

  it('with no host, the opener takes a Docs address, with no element (a command hands over none)', () => {
    const opener = vi.fn();
    render(<DocsDrawerOpenerContext value={opener}><Mover href={DOCS} /></DocsDrawerOpenerContext>);
    press();
    expect(opener.mock.calls).toEqual([[DOCS, null]]);
    expect(here()).toBe(SESSION_PATH);
  });

  it('with no host, an opener leaves a non-Docs address to the tab, and no opener leaves a Docs one to it too', () => {
    const opener = vi.fn();
    const first = render(<DocsDrawerOpenerContext value={opener}><Mover href="/runs/12" /></DocsDrawerOpenerContext>);
    press();
    expect(opener).not.toHaveBeenCalled();
    expect(here()).toBe('/runs/12');
    first.unmount();
    history.replaceState(null, '', SESSION_PATH);
    render(<Mover href={DOCS} />);
    press();
    expect(location.pathname + location.search + location.hash).toBe(DOCS);
  });
});

describe('the session\'s own ways in open the drawer at the session\'s Docs page (L5, L6, L6b)', () => {
  const AT = sessionDocsHref(S)!.href;
  const name = drawerTitle(AT);
  // The card's Docs row: the overview card is a sheet here (jsdom's narrow page), opened by its handle above the composer.
  const docsRow = (): HTMLAnchorElement | null =>
    document.querySelector<HTMLAnchorElement>('[data-section="overview"] a[data-command="session-docs"]');
  const openCard = async (): Promise<HTMLAnchorElement> => {
    fireEvent.click(document.querySelector<HTMLElement>('.chat .overview-handle')!);
    await waitFor(() => expect(docsRow()).not.toBeNull());
    return docsRow()!;
  };

  it('the card\'s Docs row, a plain click: the drawer opens there, the tab stays, and the focus goes back to the row', async () => {
    mount();
    const row = await openCard();
    expect(row).toHaveAttribute('href', AT);
    act(() => { row.focus(); });
    fireEvent.click(row);
    await waitFor(() => expect(drawerDialog()).not.toBeNull());
    expect(drawerDialog()).toHaveAccessibleName(name);
    expect(here()).toBe(SESSION_PATH);
    await act(async () => { fireEvent.click(closeButton(drawerDialog()!)); await sleep(60); });
    gone();
    await waitFor(() => expect(document.activeElement, 'the element focused when the drawer opened').toBe(docsRow()));
  });

  it('a modified click on the card\'s Docs row is the browser\'s: no drawer, not prevented', async () => {
    mount();
    const row = await openCard();
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    act(() => { row.dispatchEvent(ev); });
    await act(async () => { await sleep(60); });
    expect(ev.defaultPrevented).toBe(false);
    expect(drawerDialog()).toBeNull();
    expect(here()).toBe(SESSION_PATH);
  });

  it('the palette\'s "Open this session\'s docs" opens the drawer there, and the tab stays', async () => {
    mount();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Open this session\'s docs' } });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    await waitFor(() => expect(drawerDialog()).not.toBeNull());
    expect(drawerDialog()).toHaveAccessibleName(name);
    expect(here()).toBe(SESSION_PATH);
  });

  it('a drawer the palette opened, closed: the focus goes to the session\'s named region, never the body', async () => {
    // The palette runs the command before it closes, so the element focused at the drawer's opening is the palette's own input,
    // which then leaves; the close falls back to the session's chat region (spec 6.3).
    mount();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Open this session\'s docs' } });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    await waitFor(() => expect(drawerDialog()).not.toBeNull());
    await act(async () => { fireEvent.click(closeButton(drawerDialog()!)); await sleep(60); });
    gone();
    const region = document.querySelector<HTMLElement>('.chat')!;
    await waitFor(() => expect(document.activeElement, 'the session\'s region').toBe(region));
    expect(region).toHaveAccessibleName(sessionLabel(S));
  });

  it('the session-docs command run as a door (the overview card\'s path) opens the drawer there, and the tab stays', async () => {
    mount();
    act(() => { commandDoor('session-docs').onClick(); });
    await waitFor(() => expect(drawerDialog()).not.toBeNull());
    expect(drawerDialog()).toHaveAccessibleName(name);
    expect(here()).toBe(SESSION_PATH);
  });

  it('under the session\'s opener (a spy), the head\'s Up action inside an open drawer stays in the drawer', async () => {
    const opener = vi.fn();
    render(
      <DocsDrawerOpenerContext value={opener}>
        <DocsDrawer open={{ token: 't1', href: '/docs/demo/specs/a.md', opener: null }} suspended={false} onClose={() => {}} onLeave={() => {}} fallbackFocus={() => null} />
      </DocsDrawerOpenerContext>,
    );
    const dialog = await screen.findByRole('dialog', { name: 'a.md' });
    const before = { length: history.length, state: history.state as unknown };
    await act(async () => { fireEvent.click(await within(dialog).findByRole('button', { name: DOCS_HEAD_TEXT.back })); await sleep(60); });
    expect(opener, 'the session\'s opener is not asked').not.toHaveBeenCalled();
    expect(history.length).toBe(before.length);
    expect(history.state, 'the entry is unchanged').toEqual(before.state);
    expect(here()).toBe(SESSION_PATH);
    await waitFor(() => expect(drawerDialog()).not.toHaveAccessibleName('a.md'));
  });
});

describe('the drawer\'s one history entry (spec 6.4)', () => {
  it('opening pushes exactly one entry carrying the drawer token, and the drawer stands after the push\'s own pop', async () => {
    mount();
    const push = vi.spyOn(history, 'pushState');
    await openBy(link(CHIP_HREF));
    expect(push).toHaveBeenCalledTimes(1);
    const state = push.mock.calls[0]![0] as Record<string, unknown>;
    expect(typeof state[DRAWER_ENTRY_KEY]).toBe('string');
    expect(drawerTokenOf(history.state)).toBe(state[DRAWER_ENTRY_KEY]);
    await act(async () => { await sleep(60); });
    expect(drawerDialog(), 'the push\'s own pop did not close it').not.toBeNull();
    expect(push, 'and nothing else pushed').toHaveBeenCalledTimes(1);
  });

  it('Back closes the drawer with no history call of ours', async () => {
    mount();
    await openBy(link(CHIP_HREF));
    const back = history.back.bind(history);
    const spyBack = vi.spyOn(history, 'back');
    const spyPush = vi.spyOn(history, 'pushState');
    await traverse(back);
    gone();
    expect(spyBack, 'the app did not step back again').not.toHaveBeenCalled();
    expect(spyPush).not.toHaveBeenCalled();
    expect(drawerTokenOf(history.state)).toBeNull();
    expect(here()).toBe(SESSION_PATH);
  });

  it('the Close control steps back once', async () => {
    mount();
    const dialog = await openBy(link(CHIP_HREF));
    const spyBack = vi.spyOn(history, 'back');
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(spyBack).toHaveBeenCalledTimes(1);
    expect(drawerTokenOf(history.state)).toBeNull();
  });

  it('Escape steps back once', async () => {
    mount();
    await openBy(link(CHIP_HREF));
    const spyBack = vi.spyOn(history, 'back');
    await act(async () => { await userEvent.keyboard('{Escape}'); await sleep(60); });
    gone();
    expect(spyBack).toHaveBeenCalledTimes(1);
  });

  it('the scrim steps back once, though a scrim tap is heard twice', async () => {
    mount();
    await openBy(link(CHIP_HREF));
    const spyBack = vi.spyOn(history, 'back');
    const scrims = screen.getAllByTestId('sheet-overlay');
    await act(async () => { await userEvent.click(scrims[scrims.length - 1]!); await sleep(60); });
    gone();
    expect(spyBack).toHaveBeenCalledTimes(1);
  });

  it('two closes in one tick step back once', async () => {
    mount();
    const dialog = await openBy(link(CHIP_HREF));
    const spyBack = vi.spyOn(history, 'back');
    const close = closeButton(dialog);
    const scrims = screen.getAllByTestId('sheet-overlay');
    await act(async () => {
      close.click();
      close.click();
      scrims[scrims.length - 1]!.click();
      await sleep(60);
    });
    gone();
    expect(spyBack).toHaveBeenCalledTimes(1);
  });

  it('a reload with the drawer entry on top steps off it once', () => {
    history.replaceState({ [DRAWER_ENTRY_KEY]: 'a-token-of-an-earlier-page' }, '', SESSION_PATH);
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    mount();
    expect(drawerDialog(), 'no drawer is opened by it').toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('and under StrictMode (a double mount) still once', () => {
    history.replaceState({ [DRAWER_ENTRY_KEY]: 'a-token-of-an-earlier-page' }, '', SESSION_PATH);
    const back = vi.spyOn(history, 'back').mockImplementation(() => {});
    mount({ strict: true });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('Forward onto a dead drawer entry (after a close) steps off it once', async () => {
    mount();
    const dialog = await openBy(link(CHIP_HREF));
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(drawerTokenOf(history.state)).toBeNull();
    const spyBack = vi.spyOn(history, 'back');
    await traverse(() => { history.forward(); });
    expect(spyBack, 'the dead entry is stepped off, once').toHaveBeenCalledTimes(1);
    expect(drawerTokenOf(history.state)).toBeNull();
    gone();
  });
});

// A REFUSED PUSH (review F1, the coordinator's ruling): a browser may refuse `pushState` (a SecurityError, or a push that
// returns without writing an entry, which no browser measured does). The drawer still opens, with no entry of its own, so no close may step Back (that would leave the session's own entry) and a
// leave pushes where it would have replaced. Whether the drawer's entry is on top is read from the entry's own state after
// the call, never from the call returning: the push helper can throw after the entry was written (its synchronous pop).
describe('a refused push: the drawer opens with no entry, and no close or leave touches the session\'s entry (F1)', () => {
  const refuse = (): void => {
    vi.spyOn(history, 'pushState').mockImplementation(() => { throw new DOMException('refused', 'SecurityError'); });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  };
  const sessionState = (): unknown => history.state;

  it('the drawer opens, and the session\'s entry carries no drawer token', async () => {
    mount();
    const before = sessionState();
    refuse();
    await openBy(link(CHIP_HREF));
    expect(drawerTokenOf(history.state)).toBeNull();
    expect(history.state).toBe(before);
    expect(here()).toBe(SESSION_PATH);
  });

  it.each([
    ['the Close control', async (dialog: HTMLElement) => { fireEvent.click(closeButton(dialog)); }],
    ['Escape', async () => { await userEvent.keyboard('{Escape}'); }],
    ['the scrim', async () => { const s = screen.getAllByTestId('sheet-overlay'); await userEvent.click(s[s.length - 1]!); }],
  ] as const)('%s closes it with no history call', async (_what, act1) => {
    mount();
    refuse();
    const dialog = await openBy(link(CHIP_HREF));
    const spyBack = vi.spyOn(history, 'back');
    await act(async () => { await act1(dialog); await sleep(60); });
    gone();
    expect(spyBack, 'no step back off the session\'s own entry').not.toHaveBeenCalled();
    expect(here()).toBe(SESSION_PATH);
  });

  it('a push that returns without writing an entry still opens the drawer, and Close makes no history call', async () => {
    // The shape a browser that ignores a push without throwing would give: the router's own pop still follows the push, and
    // it shows the session's entry, with no drawer token. That pop is the push's own, so the drawer stands.
    mount();
    const length = history.length;
    vi.spyOn(history, 'pushState').mockImplementation(() => {});
    const dialog = await openBy(link(CHIP_HREF));
    await act(async () => { await sleep(60); });
    expect(drawerDialog(), 'the drawer stands after the push\'s own pop').toBe(dialog);
    // The session's entry is still shown (the router may number it on that pop, as it numbers any unnumbered entry).
    expect(drawerTokenOf(history.state)).toBeNull();
    expect(history.length).toBe(length);
    const spyBack = vi.spyOn(history, 'back');
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(spyBack, 'no step back off the session\'s own entry').not.toHaveBeenCalled();
    expect(here()).toBe(SESSION_PATH);
  });

  it('a push that throws after its entry was written is an entry on top: Close steps back once', async () => {
    mount();
    const real = history.pushState.bind(history);
    vi.spyOn(history, 'pushState').mockImplementation((s: unknown, u: string, url?: string | URL | null) => {
      real(s, u, url);
      throw new Error('thrown after the entry was written');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dialog = await openBy(link(CHIP_HREF));
    expect(drawerTokenOf(history.state), 'the entry stands').not.toBeNull();
    const spyBack = vi.spyOn(history, 'back');
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(spyBack).toHaveBeenCalledTimes(1);
  });

  it('a leave with no entry of the drawer\'s pushes, and replaces nothing', () => {
    history.replaceState({ mine: 'the session' }, '', SESSION_PATH);
    const { result } = renderHook(() => useSessionDocsDrawer());
    refuse();
    act(() => { result.current.opener(CHIP_HREF, null); });
    expect(result.current.drawer.open).not.toBeNull();
    vi.mocked(history.pushState).mockRestore();
    const push = vi.spyOn(history, 'pushState');
    // The router numbers the NEW entry with a replace after its push (its synthetic pop); no replace may land on the
    // session's own entry, so each replace is recorded with the entry it acted on.
    const realReplace = history.replaceState.bind(history);
    const replacedAt: string[] = [];
    vi.spyOn(history, 'replaceState').mockImplementation((s: unknown, u: string, url?: string | URL | null) => {
      replacedAt.push(location.pathname);
      realReplace(s, u, url);
    });
    act(() => { result.current.drawer.onLeave('/runs/12'); });
    expect(replacedAt.filter((p) => p === SESSION_PATH), 'the session\'s own entry is kept').toEqual([]);
    expect(push).toHaveBeenCalledTimes(1);
    expect(location.pathname).toBe('/runs/12');
    expect(result.current.drawer.open).toBeNull();
  });

  it('control: a leave with the drawer\'s entry on top replaces it', () => {
    const { result } = renderHook(() => useSessionDocsDrawer());
    act(() => { result.current.opener(CHIP_HREF, null); });
    expect(drawerTokenOf(history.state)).not.toBeNull();
    const push = vi.spyOn(history, 'pushState');
    const replace = vi.spyOn(history, 'replaceState');
    act(() => { result.current.drawer.onLeave('/runs/12'); });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    expect(location.pathname).toBe('/runs/12');
  });
});

// ONE DRAWER, REUSED (spec A3; review F4, the coordinator's ruling): a second opening while the drawer stands shows the new
// document in the same drawer, under the same history entry, as a follow inside the drawer would; the focus goes back to the
// FIRST opener at close. No person reaches it in wave 2 (the open drawer is modal, and no command consults the opener yet).
describe('a second opening while the drawer stands (F4)', () => {
  it('shows the new document in the same drawer under the same entry, and gives the focus back to the first opener', async () => {
    const f = docsLoaders();
    seam.current = { loaders: f.loaders, parser, reader: null };
    mount();
    const first = link(CHIP_HREF);
    first.focus();
    const push = vi.spyOn(history, 'pushState');
    await openBy(first);
    const token = drawerTokenOf(history.state);
    // Which document the drawer shows is read off the project its listing is asked for: the first link is `project-a`'s, the
    // second `demo`'s (the fixture's two files are the same text, so the screen may keep the one it read).
    const listed = (project: string): boolean => f.tree.mock.calls.some((c) => c[0] === project);
    await waitFor(() => expect(listed('project-a')).toBe(true));
    expect(listed('demo'), 'not yet the second document').toBe(false);
    await act(async () => { fireEvent.click(link(WRITTEN_HREF)); await sleep(60); });
    await waitFor(() => expect(listed('demo'), 'the second document is shown').toBe(true));
    expect(document.querySelectorAll('[data-docs-drawer]'), 'one drawer').toHaveLength(1);
    expect(push, 'one entry for both openings').toHaveBeenCalledTimes(1);
    expect(drawerTokenOf(history.state)).toBe(token);
    const spyBack = vi.spyOn(history, 'back');
    await act(async () => { fireEvent.click(closeButton(drawerDialog()!)); await sleep(60); });
    gone();
    expect(spyBack).toHaveBeenCalledTimes(1);
    expect(document.activeElement, 'the focus goes back to the first opener').toBe(first);
  });

  it('a first opening that handed over no element (a command) keeps that give-back when a link opens a second document', () => {
    const { result } = renderHook(() => useSessionDocsDrawer());
    act(() => { result.current.opener(CHIP_HREF, null); });
    const a = document.createElement('a');
    document.body.append(a);
    act(() => { result.current.opener(WRITTEN_HREF, a); });
    expect(result.current.drawer.open?.href).toBe(WRITTEN_HREF);
    expect(result.current.drawer.open?.opener, 'the give-back stays the first opening\'s: none, so the element focused at open').toBeNull();
  });
});

describe('the keys while the drawer stands', () => {
  it('Ctrl+K opens the palette with the drawer closed, and opens none with it open', async () => {
    mount();
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(screen.getAllByRole('option').length, 'CONTROL: the palette opens').toBeGreaterThan(0);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryAllByRole('option')).toEqual([]));

    await openBy(link(CHIP_HREF));
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    expect(screen.queryAllByRole('option'), 'no palette over the drawer').toEqual([]);
  });

  it('useShortcuts alone: an open dialog holding [data-docs-drawer] holds the palette, any other does not', () => {
    const onPalette = vi.fn();
    function Keys(): null {
      useShortcuts({ enabled: true, commands: [], context: () => ({}) as never, onPalette });
      return null;
    }
    render(<Keys />);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('data-state', 'open');
    document.body.append(dialog);
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(onPalette, 'CONTROL: another open dialog does not hold it').toHaveBeenCalledTimes(1);
    const drawer = document.createElement('div');
    drawer.setAttribute('data-docs-drawer', '');
    dialog.append(drawer);
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(onPalette).toHaveBeenCalledTimes(1);
  });

  it('Escape with the drawer open never interrupts the session\'s turn', async () => {
    stubPointer(true);
    const interrupt = vi.spyOn(api, 'interrupt').mockResolvedValue(undefined);
    mount({ status: 'busy' });
    await openBy(link(CHIP_HREF));
    await act(async () => { await userEvent.keyboard('{Escape}'); await sleep(60); });
    gone();
    expect(interrupt).not.toHaveBeenCalled();
    // CONTROL: the turn is interruptible, so the Escape that closed the drawer was the only reason it did not.
    fireEvent.keyDown(document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });
    expect(interrupt).toHaveBeenCalledTimes(1);
  });
});

describe('the keyboard inset (spec 6.2)', () => {
  it('reads 0 while the drawer is open, with the keyboard up before it opened, and returns when it closes', async () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0 });
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
    mount();
    const chat = document.querySelector<HTMLElement>('.chat')!;
    expect(chat.getAttribute('data-kb'), 'CONTROL: the session follows the keyboard').toBe('true');
    expect(chat.style.paddingBottom).toBe('300px');
    const dialog = await openBy(link(CHIP_HREF));
    expect(chat.hasAttribute('data-kb')).toBe(false);
    expect(chat.style.paddingBottom).toBe('');
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(chat.getAttribute('data-kb')).toBe('true');
    expect(chat.style.paddingBottom).toBe('300px');
  });
});

describe('sign-in lost with the drawer open (spec 7.4)', () => {
  /** Open, then press Expand: focus is first moved INTO the drawer, or the case passes whatever the code does. */
  async function openAndFocusInside(): Promise<HTMLElement> {
    const dialog = await openBy(link(CHIP_HREF));
    await userEvent.click(within(dialog).getByRole('button', { name: DRAWER_WORDS.expand }));
    expect(dialog.getAttribute('data-stop')).toBe('expanded');
    expect(dialog.contains(document.activeElement)).toBe(true);
    return dialog;
  }

  it('unmounts the Sheet, and the sign-in field has focus once it is gone', async () => {
    mount({ cover: true });
    await openAndFocusInside();
    act(() => { raiseAuthLost('expired'); });
    await waitFor(gone);
    expect(document.querySelector('[role="dialog"]'), 'the Sheet is not rendered at all').toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('signin'));
  });

  it('Back while suspended closes it, with no history call of ours, and regained shows nothing', async () => {
    mount({ cover: true });
    await openAndFocusInside();
    act(() => { raiseAuthLost('expired'); });
    await waitFor(gone);
    const back = history.back.bind(history);
    const spyBack = vi.spyOn(history, 'back');
    await traverse(back);
    expect(spyBack).not.toHaveBeenCalled();
    expect(drawerTokenOf(history.state)).toBeNull();
    act(() => { clearAuthLost(); });
    await act(async () => { await sleep(60); });
    gone();
  });

  it('regained, after a fresh open and not after Back, the drawer is back at the same address and stop', async () => {
    mount({ cover: true });
    const first = await openAndFocusInside();
    // Follow inside, so the address to keep is not the opening's.
    await userEvent.click(await within(first).findByRole('link', { name: 'to b' }));
    expect(await within(drawerDialog()!).findByRole('heading', { name: 'B' })).toBeInTheDocument();
    act(() => { raiseAuthLost('expired'); });
    await waitFor(gone);
    act(() => { clearAuthLost(); });
    const again = await waitFor(() => { const d = drawerDialog(); expect(d).not.toBeNull(); return d!; });
    expect(again.getAttribute('data-stop'), 'the stop is kept').toBe('expanded');
    expect(await within(again).findByRole('heading', { name: 'B' })).toBeInTheDocument();
    expect(drawerTokenOf(history.state), 'the entry was kept, not pushed again').not.toBeNull();
  });
});

describe('the region the drawer falls back to (spec 6.3)', () => {
  it('the .chat root is a focusable named region', () => {
    mount();
    const chat = document.querySelector<HTMLElement>('.chat')!;
    expect(chat.getAttribute('role')).toBe('region');
    expect(chat.tabIndex).toBe(-1);
    expect(chat.getAttribute('tabindex')).toBe('-1');
    expect(chat.getAttribute('aria-label')).toBe(sessionLabel(S));
    expect(screen.getByRole('region', { name: sessionLabel(S) })).toBe(chat);
  });

  it('at close focus goes back to the link while it is in the document', async () => {
    mount();
    const a = link(CHIP_HREF);
    a.focus();
    const dialog = await openBy(a);
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(document.activeElement).toBe(a);
  });

  it('and to the region when the link has left the document', async () => {
    const { store } = mount();
    const a = link(CHIP_HREF);
    (document.activeElement as HTMLElement | null)?.blur();
    const dialog = await openBy(a);
    act(() => { store.setState({ events: [] }); });
    expect(a.isConnected, 'the link has left the document').toBe(false);
    await act(async () => { fireEvent.click(closeButton(dialog)); await sleep(60); });
    gone();
    expect(document.activeElement).toBe(document.querySelector('.chat'));
  });
});
