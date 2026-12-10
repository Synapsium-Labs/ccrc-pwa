// W98 build 3, Task 3.4, the free half (design 2026-12-03 section 6.4, N21): the programme list in the session document drawer and on
// the Docs page, and where focus goes when it is returned to. A row's plain click records its address in the entry being left,
// through the Docs host, before the follow; on mount and at each arrival the list focuses the recorded row (in the drawer), or its
// heading (on the page, or when the row is gone), and a fresh visit moves no focus. The real `DocsDrawer` through its test seam, and the
// real `DocsScreen` under the browser host. The held half: the drawer's bar and the dialog read the programme's name on its folder
// page (design 4.2, D-9362), at desk and phone width, after a move that changes only the ref, and a folder of notes keeps its own
// name. Placeholders only: project `demo`, programme `slug-a`.
//
// Mutation table (each break, alone; the red cases are recorded in the build's note):
//   W98-M12 the record is written after the follow, onto the new entry: "open a row, then Previous ...", "the record is written
//           on the entry being left", "on the page, Back ..."
//   W98-M13 `drawerTitle` ignores the answer: every case that finds the list's dialog by the programme's name
//   W98-M19 the drawer hands its bar the last reported answer whatever address it was for (`programmePage?.answer ?? null`): "the
//           bar never names the programme it left"
//   W98-M20 the list's focus effect no longer holds to one decision per arrival (`|| decidedFor.current === arrival` dropped):
//           "focus is placed once per arrival"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DocsProgrammeEntry, DocsProgrammeOk } from '../../shared/docs';
import { DocsDrawer, type DocsDrawerOpen, type DocsDrawerTestSeam } from '../src/docs/DocsDrawer';
import { DRAWER_WORDS } from '../src/docs/docsDrawerWords';
import type { DrawerDocsHost } from '../src/docs/drawerDocsHost';
import { PROGRAMME_FOCUS_KEY } from '../src/docs/programmeList';
import type { DocsLoaders, DocsProgrammeAnswer, DocsProgrammeLoader } from '../src/docs/failures';
import { DocsScreen } from '../src/screens/DocsScreen';
import { clearAuthLost } from '../src/lib/auth';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { navigate, useLocation } from '../src/lib/router';
import { COMMIT_A, entry, fakeLoaders, okTree, treeOk } from './docsFixtures';

// The drawer's host, caught as the drawer builds it, so a case can follow without a click (no record written) and read the entry's
// record. Everything else passes through to the real hook.
const caught = vi.hoisted(() => ({
  host: null as null | {
    follow(href: string): void; back(): void; entryState(): Readonly<Record<string, unknown>>;
    setEntryState(patch: Readonly<Record<string, unknown>>): void;
  },
}));
vi.mock('../src/docs/drawerDocsHost', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/docs/drawerDocsHost')>();
  return {
    ...real,
    useDrawerDocsHost: (o: Parameters<typeof real.useDrawerDocsHost>[0]): DrawerDocsHost => {
      const r = real.useDrawerDocsHost(o);
      caught.host = r.host;
      return r;
    },
  };
});

// The drawer's bar name as each render derived it: the address it was derived for and the title it got. Everything else passes through.
const titled = vi.hoisted(() => ({ seen: [] as { address: string; title: string }[] }));
vi.mock('../src/docs/docsDrawerWords', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/docs/docsDrawerWords')>();
  return {
    ...real,
    drawerTitle: (...a: Parameters<typeof real.drawerTitle>): string => {
      const title = real.drawerTitle(...a);
      titled.seen.push({ address: a[0], title });
      return title;
    },
  };
});

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

const SPEC = '2026-12-03-docs-programme-documents-design.md';
const SPEC_HREF = `/docs/demo/specs/${SPEC}`;
const LIST = '/docs/demo/programs/slug-a/';
/** The programme's name, which the drawer's bar and the dialog read on its folder page (D-9362): `programmeNameFromSlug`. */
const LIST_NAME = 'Slug a';
/** A folder of notes with no ledger: not a programme, so the bar keeps the folder's own name. */
const NOTES = '/docs/demo/programs/notes-a/';
/** Another programme's folder page, in the same project. */
const OTHER = '/docs/demo/programs/slug-b/';
const SESSION = '/sessions/s-1';
const ROW_NAME = /docs programme documents design/;

const pe = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
  section: 'specs', path: SPEC, title: null, titleFrom: 'file', key: false, keyRank: null,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});
function listOk(): DocsProgrammeOk {
  const ledger = pe({ section: 'programs', path: 'slug-a.md' });
  return {
    project: 'demo', slug: 'slug-a', facts: 'recorded',
    ledger: { path: 'slug-a.md', served: 'refs/remotes/origin/main', commit: COMMIT_A, draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'used',
    groups: [
      { group: 'Specs', entries: [pe({ key: true, keyRank: 1 }), pe({ path: '2026-12-02-b.md' })] },
      { group: 'Notes', entries: [ledger, pe({ section: 'programs', path: 'slug-a/n.md', where: { word: 'nowhere' }, onDefault: 'no' })] },
    ],
    count: 4, listed: 4, bounded: { references: false, entries: false, lookups: 0 }, dropped: {},
  };
}
const answerOk = (): DocsProgrammeAnswer => ({ s: 'ok', value: { ok: true, programme: listOk(), cacheAgeMs: null } });

type Loaders = DocsLoaders & DocsProgrammeLoader;
function programmeLoaders(): { readonly loaders: Loaders; readonly programme: ReturnType<typeof vi.fn<DocsProgrammeLoader['programme']>> } {
  const f = fakeLoaders({
    tree: okTree(treeOk({ entries: [entry('programs', 'slug-a.md'), entry('specs', SPEC), entry('specs', '2026-12-02-b.md')] })),
  });
  const programme = vi.fn<DocsProgrammeLoader['programme']>(async () => answerOk());
  return { loaders: { ...f.loaders, programme }, programme };
}

const SETTINGS: NonNullable<DocsDrawerTestSeam['readSettings']> = async () => ({ s: 'ok', value: { ok: true, settings: { rules: [], defaultBranches: {} } } });

const calls = { onClose: vi.fn(), onLeave: vi.fn() };

function Harness(p: { readonly href: string; readonly seam: DocsDrawerTestSeam }): ReactNode {
  const [open, setOpen] = useState<DocsDrawerOpen | null>({ token: 't1', href: p.href, opener: null });
  return (
    <DocsDrawer
      open={open} suspended={false} onClose={() => { calls.onClose(); setOpen(null); }} onLeave={calls.onLeave}
      fallbackFocus={() => null} testSeam={p.seam}
    />
  );
}
function renderDrawer(href = LIST): { readonly programme: ReturnType<typeof programmeLoaders>['programme'] } {
  const w = programmeLoaders();
  render(<Harness href={href} seam={{ loaders: w.loaders, parser, reader: null, readSettings: SETTINGS }} />);
  return { programme: w.programme };
}

beforeEach(() => {
  calls.onClose.mockClear();
  calls.onLeave.mockClear();
  caught.host = null;
  titled.seen.length = 0;
  history.replaceState(null, '', SESSION);
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
});
afterEach(() => {
  cleanup();
  clearAuthLost();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
});

const dialogNamed = (name: string): Promise<HTMLElement> => screen.findByRole('dialog', { name });
const previous = (dialog: HTMLElement): HTMLElement | null => within(dialog).queryByRole('button', { name: DRAWER_WORDS.previous });
const rowLink = (dialog: HTMLElement): HTMLElement => within(dialog).getByRole('link', { name: ROW_NAME });
const isRow = (el: Element | null): boolean => el !== null && el.matches('a.docs-row, .docs-row');

describe('in the drawer: returning to the list', () => {
  it('open a row, then Previous: focus is on that row', async () => {
    renderDrawer();
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    await userEvent.click(rowLink(dialog));
    dialog = await dialogNamed(SPEC);
    await userEvent.click(previous(dialog)!);
    dialog = await dialogNamed(LIST_NAME);
    const row = rowLink(dialog);
    await waitFor(() => expect(document.activeElement).toBe(row));
    expect(row.getAttribute('href')).toBe(SPEC_HREF);
  });

  it('the record is written on the entry being left, not on the one the follow opens', async () => {
    renderDrawer();
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    expect(caught.host!.entryState()[PROGRAMME_FOCUS_KEY], 'a fresh list has no record').toBeUndefined();
    await userEvent.click(rowLink(dialog));
    dialog = await dialogNamed(SPEC);
    expect(caught.host!.entryState()[PROGRAMME_FOCUS_KEY], 'the opened document\'s entry holds none').toBeUndefined();
    await userEvent.click(previous(dialog)!);
    await dialogNamed(LIST_NAME);
    expect(caught.host!.entryState()[PROGRAMME_FOCUS_KEY], 'the list\'s entry holds the row it opened').toBe(SPEC_HREF);
  });

  it('a modified click follows nothing here and records nothing', async () => {
    renderDrawer();
    const dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    await act(async () => { fireEvent.click(rowLink(dialog), { ctrlKey: true }); });
    expect(caught.host!.entryState()[PROGRAMME_FOCUS_KEY]).toBeUndefined();
    expect(screen.queryByRole('dialog', { name: SPEC })).toBeNull();
  });

  it('a record naming a row the list no longer holds focuses the heading', async () => {
    renderDrawer();
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    act(() => { caught.host!.setEntryState({ [PROGRAMME_FOCUS_KEY]: '/docs/demo/specs/gone.md' }); });
    act(() => { caught.host!.follow(SPEC_HREF); });
    dialog = await dialogNamed(SPEC);
    await userEvent.click(previous(dialog)!);
    dialog = await dialogNamed(LIST_NAME);
    const h1 = within(dialog).getByRole('heading', { level: 1 });
    await waitFor(() => expect(document.activeElement).toBe(h1));
  });

  it('Previous with no record moves no focus onto the list', async () => {
    renderDrawer();
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    act(() => { caught.host!.follow(SPEC_HREF); });
    dialog = await dialogNamed(SPEC);
    await userEvent.click(previous(dialog)!);
    dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    expect(document.activeElement).not.toBe(within(dialog).getByRole('heading', { level: 1 }));
    expect(isRow(document.activeElement)).toBe(false);
  });

  it('a fresh visit moves no focus onto the heading or a row', async () => {
    renderDrawer();
    const dialog = await dialogNamed(LIST_NAME);
    const h1 = await within(dialog).findByRole('heading', { level: 1 });
    await act(async () => { await new Promise<void>((r) => { setTimeout(r, 20); }); });
    expect(document.activeElement).not.toBe(h1);
    expect(isRow(document.activeElement)).toBe(false);
  });

  it('the list asks no second read for the return', async () => {
    const { programme } = renderDrawer();
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    await userEvent.click(rowLink(dialog));
    dialog = await dialogNamed(SPEC);
    await userEvent.click(previous(dialog)!);
    await dialogNamed(LIST_NAME);
    expect(programme).toHaveBeenCalledTimes(1);
  });

  // On a listing the drawer draws no line two: the stops after line one are the rest of the head, its crumbs and actions
  // (review 5055 A1).
  it('the tab order is line one from Previous to Close, then the rest of the head, then the first list row; headings and a switched-off row are no stops', async () => {
    renderDrawer(SPEC_HREF);
    let dialog = await dialogNamed(SPEC);
    act(() => { caught.host!.follow(LIST); });
    dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    const stops = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, select, textarea, [tabindex]')]
      .filter((e) => e.getAttribute('tabindex') !== '-1');
    const expand = within(dialog).getByRole('button', { name: DRAWER_WORDS.expand });
    const close = within(dialog).getByRole('button', { name: DRAWER_WORDS.close });
    const prev = previous(dialog)!;
    const head = dialog.querySelector('.docs-head')!;
    const lineOne = head.firstElementChild!;
    const lineOneStops = stops.filter((e) => lineOne.contains(e));
    const followingHeadStops = stops.filter((e) => head.contains(e) && !lineOne.contains(e));
    expect(lineOneStops).toEqual([prev, expand, close]);
    expect(followingHeadStops.length, 'the rest of the head has navigation stops').toBeGreaterThan(0);
    expect(stops.slice(0, lineOneStops.length + followingHeadStops.length + 1))
      .toEqual([prev, expand, close, ...followingHeadStops, rowLink(dialog)]);
    for (const h of dialog.querySelectorAll('h1, h2')) expect(stops).not.toContain(h);
    const off = dialog.querySelector<HTMLElement>('.docs-row-off')!;
    expect(off, 'the switched-off row is drawn').not.toBeNull();
    expect(stops.some((e) => off.contains(e) || e === off)).toBe(false);
  });
});

describe('in the drawer: focus is placed once per arrival', () => {
  it('focus is placed once per arrival: a new answer for the same list does not take it back to the recorded row', async () => {
    const f = fakeLoaders({
      tree: okTree(treeOk({ entries: [entry('programs', 'slug-a.md'), entry('specs', SPEC), entry('specs', '2026-12-02-b.md')] })),
    });
    // Each ask answers a new object (a list whose key documents could not be read, so it carries a Retry): a new answer is a new
    // value for the focus effect, whatever the arrival.
    const programme = vi.fn<DocsProgrammeLoader['programme']>(async () => (
      { s: 'ok', value: { ok: true, programme: { ...listOk(), keyFrom: 'unmeasured' }, cacheAgeMs: null } }));
    render(<Harness href={LIST} seam={{ loaders: { ...f.loaders, programme }, parser, reader: null, readSettings: SETTINGS }} />);
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    await userEvent.click(rowLink(dialog));
    dialog = await dialogNamed(SPEC);
    await userEvent.click(previous(dialog)!);
    dialog = await dialogNamed(LIST_NAME);
    // The arrival places focus on the row the person opened.
    const recorded = rowLink(dialog);
    await waitFor(() => expect(document.activeElement).toBe(recorded));
    // The person moves on to another row; the list then asks again and a new answer replaces the first.
    const other = dialog.querySelector<HTMLElement>('a.docs-row[href$="2026-12-02-b.md"]')!;
    other.focus();
    expect(document.activeElement).toBe(other);
    const asked = programme.mock.calls.length;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(programme.mock.calls.length).toBe(asked + 1));
    await act(async () => { await new Promise<void>((r) => { setTimeout(r, 30); }); });
    expect(caught.host!.entryState()[PROGRAMME_FOCUS_KEY], 'the record is still held, so a second decision would use it').toBe(SPEC_HREF);
    expect(document.activeElement).toBe(other);
    expect(isRow(document.activeElement)).toBe(true);
    expect(other.isConnected).toBe(true);
  });
});

/** The drawer's two names for a page (wave 93, D-9286; review 5055 F1): the Sheet's title, which the caller's bar keeps as the
 *  dialog's name for assistive technology only, and the words line one draws, the listing's heading in the drawer. */
const barName = (dialog: HTMLElement): { readonly dialog: string | null; readonly lineOne: string | null } => ({
  dialog: dialog.querySelector('.sheet-title')?.textContent ?? null,
  lineOne: dialog.querySelector('.docs-drawer-heading')?.textContent ?? null,
});
const atWidth = (phone: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: phone, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
};

// The caller draws the drawer's bar (wave 93, D-9286), so the Sheet's title is the dialog's name only; line one reads the folder
// as written, the last crumb, as on every listing, and the list's own heading below it reads the name (the coordinator's ruling on
// review 5055 F1: nothing repeated).
describe('in the drawer: the dialog names the programme, and line one reads the folder as written', () => {
  for (const phone of [false, true]) {
    it(`a programme's folder page: the dialog reads its name and line one the folder as written (${phone ? 'phone' : 'desk'})`, async () => {
      atWidth(phone);
      renderDrawer();
      const dialog = await dialogNamed(LIST_NAME);
      await within(dialog).findByRole('heading', { level: 1 });
      expect(barName(dialog)).toEqual({ dialog: LIST_NAME, lineOne: 'slug-a' });
    });
  }

  it('a move that changes only the ref keeps the programme\'s name as the dialog\'s', async () => {
    renderDrawer();
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    act(() => { caught.host!.follow(`${LIST}?ref=ws/b`); });
    await waitFor(() => expect(within(screen.getByRole('dialog')).queryByRole('heading', { level: 1 })).toBeNull());
    dialog = await dialogNamed(LIST_NAME);
    await waitFor(() => expect(within(dialog).queryByRole('heading', { level: 1 })).not.toBeNull());
    expect(barName(dialog)).toEqual({ dialog: LIST_NAME, lineOne: 'slug-a' });
  });

  it('the dialog never names the programme it left, on any render after a move to another address', async () => {
    const f = fakeLoaders({
      tree: okTree(treeOk({ entries: [entry('programs', 'slug-a.md'), entry('programs', 'slug-b.md'), entry('specs', SPEC)] })),
    });
    const programme = vi.fn<DocsProgrammeLoader['programme']>(async () => answerOk());
    render(<Harness href={LIST} seam={{ loaders: { ...f.loaders, programme }, parser, reader: null, readSettings: SETTINGS }} />);
    let dialog = await dialogNamed(LIST_NAME);
    await within(dialog).findByRole('heading', { level: 1 });
    expect(titled.seen.some((t) => t.address === LIST && t.title === LIST_NAME)).toBe(true);
    const before = titled.seen.length;
    // Another programme's folder: the screen has not reported an answer for it when the drawer first renders its new address.
    act(() => { caught.host!.follow(OTHER); });
    dialog = await dialogNamed('Slug b');
    await within(dialog).findByRole('heading', { level: 1 });
    const renders = titled.seen.slice(before).filter((t) => t.address !== LIST);
    expect(renders.length, 'the new address was rendered').toBeGreaterThan(0);
    expect(renders.filter((t) => t.title === LIST_NAME)).toEqual([]);
    expect(barName(dialog)).toEqual({ dialog: 'Slug b', lineOne: 'slug-b' });
  });

  it('a folder of notes with no ledger keeps its own name', async () => {
    const f = fakeLoaders({ tree: okTree(treeOk({ entries: [entry('programs', 'notes-a/n.md'), entry('specs', SPEC)] })) });
    const programme = vi.fn<DocsProgrammeLoader['programme']>(async () => answerOk());
    render(<Harness href={NOTES} seam={{ loaders: { ...f.loaders, programme }, parser, reader: null, readSettings: SETTINGS }} />);
    const dialog = await dialogNamed('notes-a');
    await act(async () => { await new Promise<void>((r) => { setTimeout(r, 20); }); });
    expect(barName(dialog)).toEqual({ dialog: 'notes-a', lineOne: 'notes-a' });
    expect(screen.queryByRole('dialog', { name: 'Notes a' })).toBeNull();
    expect(programme).not.toHaveBeenCalled();
  });
});

function Routed(p: { readonly loaders: Loaders }): ReactNode {
  const { path, search } = useLocation();
  return <DocsScreen path={path} search={search} loaders={p.loaders} parser={parser} reader={null} readSettings={SETTINGS} />;
}

describe('on the page: returning to the list', () => {
  beforeEach(() => { history.replaceState(null, '', '/'); });

  it('Back with a record focuses the heading, not the row', async () => {
    navigate(LIST);
    render(<Routed loaders={programmeLoaders().loaders} />);
    const h1 = await screen.findByRole('heading', { level: 1 });
    await userEvent.click(screen.getByRole('link', { name: ROW_NAME }));
    await waitFor(() => expect(location.pathname).toBe(SPEC_HREF));
    expect(history.state?.[PROGRAMME_FOCUS_KEY], 'the new entry holds no record').toBeUndefined();
    await act(async () => { history.back(); await new Promise<void>((r) => { setTimeout(r, 30); }); });
    await waitFor(() => expect(location.pathname).toBe(LIST));
    const back = await screen.findByRole('heading', { level: 1 });
    expect(history.state?.[PROGRAMME_FOCUS_KEY], 'the list\'s entry holds the row it opened').toBe(SPEC_HREF);
    await waitFor(() => expect(document.activeElement).toBe(back));
    expect(isRow(document.activeElement)).toBe(false);
    expect(h1.isConnected).toBe(false);
  });

  it('a fresh visit moves no focus', async () => {
    navigate(LIST);
    render(<Routed loaders={programmeLoaders().loaders} />);
    const h1 = await screen.findByRole('heading', { level: 1 });
    await act(async () => { await new Promise<void>((r) => { setTimeout(r, 20); }); });
    expect(document.activeElement).not.toBe(h1);
    expect(isRow(document.activeElement)).toBe(false);
  });
});
