// Section comments SC5.3: Back with the comment composer open closes it and nothing else. The composer writes one history entry per
// opening (`router.ts#pushHereWith` under `docComment`), and the one dispatcher (`lib/popstate.ts`) hands the pop that leaves it to
// the composer's host. Driven on the real jsdom `history` and the real dispatcher; the api and the headings job are spies. Fixture
// words only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { DocPin } from '../../shared/docs';
import { api } from '../src/lib/api';
import { docsRunner } from '../src/lib/markdownRunner';
import { composerTokenOf } from '../src/lib/historyPlaces';
import { onPop, resetPopstateForTests } from '../src/lib/popstate';
import { DocComments } from '../src/docs/comments/DocComments';
import { draftKey } from '../src/docs/comments/commentWords';

const COMMIT = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const PIN: DocPin = { kind: 'committed', commit: COMMIT, servedRef: 'refs/heads/main', section: 'specs', path: 'a.md' };
const MOVED: DocPin = { ...PIN, commit: 'b'.repeat(40) };
const DEST = { ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } } as const;
const ADDRESS = '/docs/demo/specs/a.md';

beforeEach(() => {
  resetPopstateForTests();
  history.replaceState(null, '', ADDRESS);
  // jsdom keeps one history across the file, and a push drops the entries above the one shown: stand on a fresh top entry so
  // a count of entries is the test's own.
  history.pushState(null, '', ADDRESS);
  vi.spyOn(api, 'docCommentDestination').mockResolvedValue(DEST);
  vi.spyOn(api, 'docComments').mockResolvedValue({ ok: true, value: { ok: true, comments: [], more: false } });
  vi.spyOn(docsRunner, 'render').mockResolvedValue({ kind: 'headings', headings: [] } as never);
});
afterEach(() => {
  cleanup();
  resetPopstateForTests();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  history.replaceState(null, '', '/');
});

const settle = async (ms = 0): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
/** A real traversal fires its popstate a task later. */
const traversed = async (): Promise<void> => { await settle(30); };
const tree = (pin: DocPin = PIN): ReactElement => (
  <div><DocComments project="project-a" pin={pin} source={'# Intro\n'} place={null} open /></div>
);
const sheetOpen = (): boolean => screen.queryByText('Comment on this section') !== null;
const textArea = (): HTMLTextAreaElement => screen.getByPlaceholderText('Plain text. 2000 characters at most.') as HTMLTextAreaElement;

/** Mounts with one subscriber on the dispatcher (the page always has one), waits for the destination, and taps Comment. */
async function open(): Promise<{ view: ReturnType<typeof render>; heard: ReturnType<typeof vi.fn> }> {
  const heard = vi.fn();
  onPop(heard);
  const view = render(tree());
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
  await screen.findByText('Comment on this section');
  await settle();
  return { view, heard };
}

describe('Back with the composer open', () => {
  it('closes the composer and leaves the place, the address and the Comment action', async () => {
    const { heard } = await open();
    expect(composerTokenOf(history.state), 'the opening wrote its entry').not.toBeNull();
    const ran = heard.mock.calls.length;
    history.back();
    await traversed();
    expect(sheetOpen()).toBe(false);
    expect(location.pathname).toBe(ADDRESS);
    expect(screen.getByRole('button', { name: 'Comment' })).toBeTruthy();
    expect(composerTokenOf(history.state)).toBeNull();
    expect(heard.mock.calls.length, 'the landing ran no subscriber').toBe(ran);
  });

  it('(a) a Forward after it does not reopen the composer, and leaves the tab on a live entry', async () => {
    const { heard } = await open();
    history.back();
    await traversed();
    expect(heard).toHaveBeenCalled();
    history.forward();
    await traversed();
    expect(sheetOpen()).toBe(false);
    expect(composerTokenOf(history.state), 'stepped off the dead entry').toBeNull();
    expect(location.pathname).toBe(ADDRESS);
  });

  it('(b) a reload with the composer\'s entry on top steps off it once, and Comment brings the saved text back', async () => {
    // The first life: type, so the draft is kept in the tab's storage.
    const first = await open();
    fireEvent.change(textArea(), { target: { value: 'words kept across the reload' } });
    await settle();
    first.view.unmount();
    cleanup();
    await traversed();
    resetPopstateForTests();
    // The second life: the page loads on an entry that carries the composer's token, with an entry below to step back to.
    history.replaceState({ other: 1 }, '', ADDRESS);
    history.pushState({ docComment: 'reload-token' }, '', ADDRESS);
    const back = vi.spyOn(history, 'back');
    onPop(() => undefined);
    const view = render(tree());
    // The mount's effect ran inside `render`, and its step back has not landed (a traversal fires a task later): the entry
    // still carries the token when the root goes away and a new one mounts on it.
    expect(back).toHaveBeenCalledTimes(1);
    expect(composerTokenOf(history.state), 'the step back has not landed').toBe('reload-token');
    view.unmount();
    render(tree());
    await settle();
    expect(back, 'a real remount on the same entry steps off once').toHaveBeenCalledTimes(1);
    await traversed();
    expect(composerTokenOf(history.state)).toBeNull();
    expect(sheetOpen()).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    expect(textArea().value).toBe('words kept across the reload');
    expect(window.sessionStorage.getItem(draftKey('project-a', PIN))).not.toBeNull();
  });

  it('(b2) a root that mounts on the entry of a LIVE opening (the composer open in another root) steps off nothing', async () => {
    const first = await open();
    const token = composerTokenOf(history.state);
    expect(token, 'the opening wrote its entry').not.toBeNull();
    const back = vi.spyOn(history, 'back');
    const second = render(tree());
    await settle();
    expect(back, 'the second root\'s mount stepped off a live opening\'s entry').not.toHaveBeenCalled();
    await traversed();
    expect(composerTokenOf(history.state), 'the entry is still the one shown').toBe(token);
    expect(sheetOpen(), 'the first root\'s composer is still open').toBe(true);
    second.unmount();
    first.view.unmount();
  });

  it('(d) a Back after that Forward does in one press what Back did before the composer was opened', async () => {
    // One entry below the one the composer opens over, at another address: Back there is the router's (an unnumbered entry).
    history.pushState(null, '', '/docs/demo/specs/b.md');
    const { heard } = await open();
    history.back();
    await traversed();
    expect(sheetOpen()).toBe(false);
    history.forward();
    await traversed();
    expect(composerTokenOf(history.state), 'stepped off the dead entry').toBeNull();
    expect(location.pathname).toBe('/docs/demo/specs/b.md');
    const back = vi.spyOn(history, 'back');
    const ran = heard.mock.calls.length;
    history.back();
    await traversed();
    expect(location.pathname, 'one Back moved the address underneath').toBe(ADDRESS);
    expect(heard.mock.calls.length, 'and it ran the subscribers as an ordinary pop').toBeGreaterThan(ran);
    expect(back, 'only the press itself: nothing skipped on from it').toHaveBeenCalledTimes(1);
    expect(sheetOpen()).toBe(false);
  });

  it('(e) a Back straight after a reload steps off the dead entry once, then leaves the page as it would have', async () => {
    // The page loads on the composer's entry, with two entries below it; the composer is never opened or closed here.
    history.replaceState({ prev: 1 }, '', '/docs/demo/specs/p.md');
    history.pushState({ other: 1 }, '', ADDRESS);
    history.pushState({ docComment: 'reload-token-e' }, '', ADDRESS);
    const back = vi.spyOn(history, 'back');
    const heard = vi.fn();
    onPop(heard);
    render(tree());
    await settle();
    expect(back, 'the mount steps off the dead entry').toHaveBeenCalledTimes(1);
    await traversed();
    expect(composerTokenOf(history.state)).toBeNull();
    expect(location.pathname).toBe(ADDRESS);
    expect(sheetOpen()).toBe(false);
    const ran = heard.mock.calls.length;
    history.back();
    await traversed();
    expect(location.pathname, 'one Back left for the entry underneath').toBe('/docs/demo/specs/p.md');
    expect(heard.mock.calls.length, 'as an ordinary pop').toBeGreaterThan(ran);
    expect(back, 'the mount\'s step and the press itself, nothing more').toHaveBeenCalledTimes(2);
    expect(sheetOpen()).toBe(false);
  });

  it('(c) one opening writes exactly one entry, whatever re-renders and a moved pin do', async () => {
    onPop(() => undefined);
    const view = render(tree());
    await settle();
    const before = history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    expect(history.length).toBe(before + 1);
    view.rerender(tree());
    view.rerender(tree());
    await settle();
    view.rerender(tree(MOVED));
    await settle();
    fireEvent.change(textArea(), { target: { value: 'typed' } });
    await settle();
    expect(history.length, 'after re-renders and a moved pin').toBe(before + 1);
    expect(sheetOpen()).toBe(true);
  });

  it('(c) under StrictMode the opening still writes one entry', async () => {
    const { StrictMode } = await import('react');
    onPop(() => undefined);
    render(<StrictMode>{tree()}</StrictMode>);
    await settle();
    const before = history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await screen.findByText('Comment on this section');
    await settle();
    expect(history.length).toBe(before + 1);
  });
});

describe('closing the composer by hand', () => {
  it('(iv) Escape closes it and steps back once, and that landing runs no subscriber', async () => {
    const { heard } = await open();
    const length = history.length;
    const ran = heard.mock.calls.length;
    const back = vi.spyOn(history, 'back');
    fireEvent.keyDown(textArea(), { key: 'Escape' });
    await settle();
    expect(sheetOpen()).toBe(false);
    expect(back).toHaveBeenCalledTimes(1);
    await traversed();
    expect(history.length, 'a step back adds no entry').toBe(length);
    expect(composerTokenOf(history.state), 'the composer\'s entry is no longer the one shown').toBeNull();
    expect(heard.mock.calls.length).toBe(ran);
    // The host is gone with its landing: a later Back is an ordinary pop (nothing closes or steps).
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('so does the Close button after an accepted send', async () => {
    vi.mocked(docsRunner.render).mockResolvedValue({ kind: 'headings', headings: [{ id: 'intro', level: 2, line: 1, lineEnd: 1, label: 'Intro' }] } as never);
    vi.spyOn(api, 'sendDocComment').mockResolvedValue({ ok: true, value: { ok: true, id: 7, programme: 'programme-a', sentTo: 'lane-a', at: 1, replay: false } });
    const { heard } = await open();
    const ran = heard.mock.calls.length;
    fireEvent.change(screen.getByLabelText('Section'), { target: { value: '1-1' } });
    fireEvent.change(textArea(), { target: { value: 'a note' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await settle();
    expect(sheetOpen()).toBe(false);
    await traversed();
    expect(composerTokenOf(history.state)).toBeNull();
    expect(heard.mock.calls.length).toBe(ran);
  });

  it('a page that moved under the open composer leaves the new entry alone (no step back)', async () => {
    await open();
    history.pushState({ docsIdx: 99 }, '', '/elsewhere');
    const back = vi.spyOn(history, 'back');
    cleanup();
    await settle();
    expect(back).not.toHaveBeenCalled();
  });

  it('with its own entry still on top, going away steps nothing: the actor that unmounted it owns that act', async () => {
    await open();
    const back = vi.spyOn(history, 'back');
    cleanup();
    await settle();
    expect(back).not.toHaveBeenCalled();
  });

  it('a head swapped under the open composer (one root goes, another mounts) steps off its entry exactly once', async () => {
    const first = await open();
    const back = vi.spyOn(history, 'back');
    first.view.unmount();
    render(tree());
    await settle();
    expect(back).toHaveBeenCalledTimes(1);
    await traversed();
    expect(composerTokenOf(history.state)).toBeNull();
  });
});

describe('the session drawer and the mount step-off', () => {
  // A reload with the composer opened in the drawer loads the session on an entry carrying both tokens, with the drawer closed.
  // The drawer's own mount steps off it (`useSessionDocsDrawer`); this component must not also, so it must not be mounted
  // while the drawer is closed. Pinned on the source: the drawer's content is drawn only under `open !== null` and not suspended.
  it('DocsDrawer draws its screen (and so the comment root) only while open', () => {
    const src = readFileSync(join(__dirname, '../src/docs/DocsDrawer.tsx'), 'utf8');
    expect(src).toMatch(/if \(open === null\) return null;\s+return <Opening /);
    const screenAt = src.indexOf('<DocsScreen');
    expect(screenAt).toBeGreaterThan(src.indexOf('{!p.suspended && ('));
  });
});
