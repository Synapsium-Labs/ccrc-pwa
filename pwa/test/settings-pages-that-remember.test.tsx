// Settings › Integrations › Pages that remember (docs interactive pages, plan M2b.5; design §6.5, amended 2026-12-07): the card
// that lists what pages keep, one row a page, with Clear on a row and Clear all. Every sentence is `memoryWords.ts`'s, so these
// cases compare against the words file's own functions and never retype a sentence. The list and clear doors are fakes
// (`memoryApi`), so nothing here reaches a server. Neutral fixtures: `project-a`, the folder label `notes`, the branch `ws/board`.
//
// Mutation rows (plan M2-M11): a card that renders a row's whole JSON (a key, a value, a path the row happened to carry) fails the
// "never a key, a value or a path" case; one that drops the `foldersUnchecked` line fails the unchecked case.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { PageMemoryClear, PageMemoryList, PageMemoryListRow } from '../../shared/pageMemory';
import {
  CARD_CLEAR_ALL, CARD_DARK, CARD_EMPTY, CARD_FOLDERS_UNCHECKED, CARD_INTRO, CARD_TITLE, cardDarkFolders, cardFooter,
  cardRowFacts, cardRowName, clearAllSheet, clearSheet,
} from '../src/docs/mockup/memoryWords';
import { formatAge } from '../src/fleet/formatReset';
import { PagesThatRememberSection } from '../src/screens/settings/PagesThatRememberSection';

const NOW = Date.UTC(2026, 11, 7, 12);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const AGE = (at: number): string => formatAge(Math.floor((NOW - at) / 1000));

const PAGE: PageMemoryListRow = {
  handle: 'h-page', project: 'project-a', view: ':default', section: 'specs', path: 'launch-board.html',
  keys: 3, bytes: 2_048, savedAt: NOW - 4 * 60_000,
};
const BRANCH: PageMemoryListRow = {
  handle: 'h-branch', project: 'project-a', view: 'refs/heads/ws/board', section: 'plans', path: 'board.html',
  keys: 1, bytes: 100, savedAt: NOW - 3 * 3_600_000,
};
const FOLDER: PageMemoryListRow = {
  handle: 'h-folder', label: 'notes', view: '-', section: 'specs', path: 'ideas.html', keys: 2, bytes: 1_024, savedAt: null,
};
const EARLIER: PageMemoryListRow = { ...FOLDER, handle: 'h-earlier', label: 'notes', earlierFolder: true, path: 'old.html' };

const listBody = (rows: readonly PageMemoryListRow[], more: Partial<PageMemoryList> = {}): PageMemoryList => ({ ok: true, rows, ...more });

type Call = { readonly status: number | null; readonly body: unknown };
const fakeApi = (first: Call, later: Call = first, clear: Call = { status: 200, body: { ok: true, cleared: 1 } }) => {
  const listPageMemory = vi.fn<() => Promise<Call>>();
  listPageMemory.mockResolvedValueOnce(first);
  listPageMemory.mockResolvedValue(later);
  const clearPageMemory = vi.fn<(form: PageMemoryClear) => Promise<Call>>(async () => clear);
  return { listPageMemory, clearPageMemory };
};
const mount = async (list: PageMemoryList, more: Partial<Parameters<typeof fakeApi>> = []) => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  const api = fakeApi({ status: 200, body: list }, more[1] ?? { status: 200, body: list }, more[2]);
  render(<PagesThatRememberSection memoryApi={api} />);
  await screen.findByRole('region', { name: CARD_TITLE });
  await waitFor(() => expect(document.querySelector('[data-page-memory="loading"]')).toBeNull());
  return api;
};
const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const row = (r: PageMemoryListRow): HTMLElement => document.querySelector(`[data-handle="${r.handle}"]`) as HTMLElement;

describe('the card draws what the list says, and only that', () => {
  it('is titled by the words file, with its intro as the purpose line', async () => {
    await mount(listBody([PAGE]));
    const card = screen.getByRole('region', { name: CARD_TITLE });
    expect(screen.getByRole('heading', { level: 3, name: CARD_TITLE })).toBeInTheDocument();
    expect(within(card).getByText(CARD_INTRO)).toBeInTheDocument();
  });

  it('draws a row per page with its name, its count, size and age', async () => {
    await mount(listBody([PAGE, BRANCH]));
    expect(within(row(PAGE)).getByText(cardRowName(PAGE))).toBeInTheDocument();
    expect(within(row(PAGE)).getByText(cardRowFacts(PAGE, AGE(PAGE.savedAt!)))).toBeInTheDocument();
    expect(cardRowFacts(PAGE, AGE(PAGE.savedAt!))).toBe('3 things · 2 KB · last saved 4m ago');
    expect(within(row(BRANCH)).getByText(cardRowName(BRANCH))).toBeInTheDocument();
    expect(within(row(BRANCH)).getByText(cardRowFacts(BRANCH, AGE(BRANCH.savedAt!)))).toBeInTheDocument();
  });

  it('never shows a key, a value or a path, whatever else a row carries (mutation M2-M11)', async () => {
    const rich = {
      ...PAGE,
      keyNames: ['<b>x</b>'],
      values: [{ key: '<b>x</b>', value: '"<b>x</b>"' }],
    } as unknown as PageMemoryListRow;
    const folder = { ...FOLDER, folderPath: '/home/user/notes', note: '<b>x</b>' } as unknown as PageMemoryListRow;
    await mount(listBody([rich, folder]));
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('<b>x</b>');
    expect(text).not.toContain('keyNames');
    // A row is never drawn whole (its JSON would carry whatever the list's row held, a key list included).
    expect(text).not.toContain('"handle"');
    expect(text).not.toMatch(/[{}]/);
    expect(text).not.toContain('/home/user/notes');
    expect(document.querySelector('b')).toBeNull();
    // The row it did draw is the words file's, byte for byte.
    expect(within(row(PAGE)).getByText(cardRowName(PAGE))).toBeInTheDocument();
  });

  it('an outside folder row shows its label, its section and path, and never a folder path', async () => {
    const folder = { ...FOLDER, folderPath: '/home/user/notes' } as unknown as PageMemoryListRow;
    await mount(listBody([folder, EARLIER]));
    expect(within(row(FOLDER)).getByText(cardRowName(FOLDER))).toBeInTheDocument();
    expect(cardRowName(FOLDER)).toBe('notes · specs/ideas.html');
    expect(within(row(EARLIER)).getByText(cardRowName(EARLIER))).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('/home/user');
  });

  it("a row's name opens its page: the default view, a branch view by ?ref=, a folder by its label; an earlier folder has no link", async () => {
    await mount(listBody([PAGE, BRANCH, FOLDER, EARLIER]));
    const href = (r: PageMemoryListRow): string | null => within(row(r)).queryByRole('link')?.getAttribute('href') ?? null;
    expect(href(PAGE)).toBe('/docs/project-a/specs/launch-board.html');
    expect(href(BRANCH)).toBe('/docs/project-a/plans/board.html?ref=ws/board');
    expect(href(FOLDER)).toBe('/docs/~notes/specs/ideas.html');
    // Its label now names another folder, so a link by label would open that one's page.
    expect(href(EARLIER)).toBeNull();
    expect(within(row(EARLIER)).getByText(cardRowName(EARLIER))).toBeInTheDocument();
  });

  it('draws the footer: the total of the rows against the box ceiling, and the restore sentence', async () => {
    await mount(listBody([PAGE, BRANCH]));
    expect(screen.getByText(cardFooter(PAGE.bytes + BRANCH.bytes))).toBeInTheDocument();
    expect(cardFooter(PAGE.bytes + BRANCH.bytes)).toBe('3 KB of 64 MB used. A backup restored later brings cleared pages back.');
  });

  it('says the empty line, and offers no Clear all, when nothing is kept', async () => {
    await mount(listBody([]));
    expect(screen.getByText(CARD_EMPTY)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CARD_CLEAR_ALL })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Clear' })).toBeNull();
  });
});

describe('sign-in dark and folders that could not be checked', () => {
  it('while dark: the card says so, counts the hidden folder pages, and lists no folder row', async () => {
    await mount(listBody([PAGE], { folderPages: 2 }));
    expect(screen.getByText(CARD_DARK)).toBeInTheDocument();
    expect(screen.getByText(cardDarkFolders(2))).toBeInTheDocument();
    expect(document.querySelectorAll('[data-handle]')).toHaveLength(1);
    expect(screen.queryByText(CARD_FOLDERS_UNCHECKED)).toBeNull();
  });

  it('while dark with no hidden folder page: the first sentence only', async () => {
    await mount(listBody([PAGE], { folderPages: 0 }));
    expect(screen.getByText(CARD_DARK)).toBeInTheDocument();
    expect(screen.queryByText(cardDarkFolders(0))).toBeNull();
    expect(document.body.textContent).not.toContain('outside folders are listed');
  });

  it('armed: neither dark sentence shows', async () => {
    await mount(listBody([PAGE, FOLDER]));
    expect(screen.queryByText(CARD_DARK)).toBeNull();
    expect(document.body.textContent).not.toContain('listed once you sign in');
  });

  it('foldersUnchecked with a folder row: the sentence under the list (mutation: dropping it)', async () => {
    await mount(listBody([PAGE, FOLDER], { foldersUnchecked: true }));
    expect(screen.getByText(CARD_FOLDERS_UNCHECKED)).toBeInTheDocument();
  });

  it('foldersUnchecked with no folder row: nothing is said', async () => {
    await mount(listBody([PAGE], { foldersUnchecked: true }));
    expect(screen.queryByText(CARD_FOLDERS_UNCHECKED)).toBeNull();
  });

  it('no mark: the unchecked sentence is absent even beside a folder row', async () => {
    await mount(listBody([PAGE, FOLDER]));
    expect(screen.queryByText(CARD_FOLDERS_UNCHECKED)).toBeNull();
  });
});

describe('Clear and Clear all', () => {
  it("a row's Clear asks the bar's sheet with its count; Keep posts nothing", async () => {
    const api = await mount(listBody([PAGE, BRANCH]));
    fireEvent.click(within(row(PAGE)).getByRole('button', { name: 'Clear' }));
    const sheet = screen.getByRole('dialog', { name: clearSheet(PAGE.keys).text });
    expect(clearSheet(PAGE.keys).text).toBe('Clear what this page remembers? It forgets 3 things on every device. This cannot be undone.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep' }));
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.clearPageMemory).not.toHaveBeenCalled();
    expect(api.listPageMemory).toHaveBeenCalledTimes(1);
  });

  it("confirming a row's Clear posts that page's handle, then reads the list again", async () => {
    const after = listBody([BRANCH]);
    const api = await mount(listBody([PAGE, BRANCH]), [undefined, { status: 200, body: after }]);
    fireEvent.click(within(row(PAGE)).getByRole('button', { name: 'Clear' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(api.clearPageMemory).toHaveBeenCalledTimes(1));
    expect(api.clearPageMemory).toHaveBeenCalledWith({ handles: ['h-page'] });
    await waitFor(() => expect(api.listPageMemory).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.querySelector('[data-handle="h-page"]')).toBeNull());
    expect(row(BRANCH)).not.toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Clear all asks its own sheet, posts {all: true}, then reads again', async () => {
    const api = await mount(listBody([PAGE, BRANCH]), [undefined, { status: 200, body: listBody([]) }]);
    fireEvent.click(screen.getByRole('button', { name: CARD_CLEAR_ALL }));
    const sheet = screen.getByRole('dialog', { name: clearAllSheet.text });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(api.clearPageMemory).toHaveBeenCalledWith({ all: true }));
    await waitFor(() => expect(screen.getByText(CARD_EMPTY)).toBeInTheDocument());
    expect(api.listPageMemory).toHaveBeenCalledTimes(2);
  });

  it('a refused clear says so, keeps the list and reads nothing again', async () => {
    const api = await mount(listBody([PAGE]), [undefined, undefined, { status: 500, body: null }]);
    fireEvent.click(within(row(PAGE)).getByRole('button', { name: 'Clear' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(api.clearPageMemory).toHaveBeenCalledTimes(1));
    await screen.findByRole('status');
    expect(row(PAGE)).not.toBeNull();
    expect(api.listPageMemory).toHaveBeenCalledTimes(1);
  });
});

describe('a read that failed', () => {
  const failed = async (first: Call): Promise<ReturnType<typeof fakeApi>> => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const api = fakeApi(first, { status: 200, body: listBody([PAGE]) });
    render(<PagesThatRememberSection memoryApi={api} />);
    await waitFor(() => expect(document.querySelector('[data-page-memory="failed"]')).not.toBeNull());
    return api;
  };

  it.each([
    ['no answer', { status: null, body: null }],
    ['a server error', { status: 500, body: null }],
    ['a 200 that is not the list', { status: 200, body: { ok: true, rows: 'many' } }],
    ['a row of the wrong shape', { status: 200, body: { ok: true, rows: [{ handle: 'h' }] } }],
  ] as const)('%s is a failed read with Retry, never an empty list', async (_name, call) => {
    await failed(call);
    expect(screen.queryByText(CARD_EMPTY)).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('Retry reads again and draws the list', async () => {
    const api = await failed({ status: 500, body: null });
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(row(PAGE)).not.toBeNull());
    expect(api.listPageMemory).toHaveBeenCalledTimes(2);
  });
});
