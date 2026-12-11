// W98 build 3, Task 3.3: the programme list on the Docs page (design 2026-12-03 sections 4.2, 4.3, 6.1 to 6.3). The real `DocsScreen`
// with fixture loaders that carry a `programme` read: every row of 4.3 through the view, each `where` word and each mark, each state of
// 6.3, the two redirects (rows 6 and 9: one replace, never a second on the page they land on), and the directory pages that stay
// today's (a folder with notes and no ledger, the template, loaders with no `programme`). The words come from `programmeList.ts`; a
// case that reads a sentence names it as the design writes it. Placeholders only: project `demo`, programme `slug-a`, branches `ws/a`.
//
// Mutation table (each break, alone; the red cases are recorded in the build's note):
//   W98-M10 the screen's programme redirect carries no fallback marker (`others` left off): "row 6 ... one replace" and "row 9"
//   W98-M11 `DocsScreen` reads and draws the list for any non-null answer of `programmePageOf` (the slug from the path, and the draw
//           condition `programmePage !== null`): the four directory pages of "the directory pages that stay today's" and the bar's
//           answer for a notes-only folder. The draw condition's half alone reds nothing (redundant with the slug's, not proven)
//   W98-M18 the read slot ignores its carried list (the returned state is `loading` while a new read is out): four cases of
//           "a refresh keeps the list on screen" and the newer-ok case of "the carry's order"
//   W98-M21 the carry's order check deleted (every settled answer moves its programme's carry): both cases of "the carry's order"
//   W98-M22 one carry for the whole slot (a settled answer clears every other programme's): "a programme visited again keeps its
//           own carry"
//   W101-M1 the automatic re-read's timer drops its current-key check (a superseded key is read again): the two direction cases
//           of "the automatic re-read is for the key still shown", and the third at its no-stray-read check
//   W101-M2 (as wave 126 rewrote it) the timer skips a superseded key and marks nothing for the return: "a key whose re-read was
//           skipped is read at once on a return to it"
//   W126-M1 a return reads any held failure, spent or not: "a return reads nothing for a key whose automatic re-read was spent"
//   W126-M2 the read on a return leaves its automatic re-read unspent: "a key whose re-read was skipped is read at once ..." at its
//           one-time check
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { DocsPageLocation, DocsProgrammeEntry, DocsProgrammeOk } from '../../shared/docs';
import type { DocsSettingsResponse } from '../../shared/docsTracker';
import { DocsScreen } from '../src/screens/DocsScreen';
import type {
  DocsAnswer, DocsLoaders, DocsProgrammeAnswer, DocsProgrammeLoader, DocsRefreshLoaderAnswer, DocsWhereLoader,
} from '../src/docs/failures';
import { DOCS_VIEW_TEXT, fillSentence } from '../src/docs/docsText';
import { PROGRAMME_LIST_TEXT, PROGRAMME_NO_ROUTE_SENTENCE, programmeArmSentence, type ProgrammePage } from '../src/docs/programmeList';
import { useProgrammeRead } from '../src/docs/useProgrammeRead';
import { clearAuthLost } from '../src/lib/auth';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { navigate, useLocation } from '../src/lib/router';
import {
  COMMIT_A, RAN, entry, failedAnswer, fakeLoaders, okRefresh, okTree, treeOk, treeResponse, type FakeLoaders,
} from './docsFixtures';

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
const SETTINGS = vi.fn(async (): Promise<DocsAnswer<DocsSettingsResponse>> =>
  ({ s: 'ok', value: { ok: true, settings: { rules: [], defaultBranches: {} } } }));

type Loaders = DocsLoaders & Partial<DocsWhereLoader> & Partial<DocsProgrammeLoader>;

const LIST = '/docs/demo/programs/slug-a/';
const here = (): string => location.pathname + location.search;
const SPEC = '2026-12-03-docs-programme-documents-design.md';

const pe = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
  section: 'specs', path: SPEC, title: null, titleFrom: 'file', key: false, keyRank: null,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});
const LEDGER = pe({ section: 'programs', path: 'slug-a.md' });

function listOk(over: Partial<DocsProgrammeOk> = {}): DocsProgrammeOk {
  return {
    project: 'demo', slug: 'slug-a', facts: 'recorded',
    ledger: { path: 'slug-a.md', served: 'refs/remotes/origin/main', commit: COMMIT_A, draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'used',
    groups: [
      { group: 'Specs', entries: [pe({ key: true, keyRank: 1 }), pe({ path: '2026-12-02-b.md' })] },
      { group: 'Notes', entries: [LEDGER, pe({ section: 'programs', path: 'slug-a/n.md' })] },
    ],
    count: 4, listed: 4, bounded: { references: false, entries: false, lookups: 0 }, dropped: {}, ...over,
  };
}
const answerOk = (p: DocsProgrammeOk = listOk()): DocsProgrammeAnswer => ({ s: 'ok', value: { ok: true, programme: p, cacheAgeMs: null } });
/** A list whose one Specs row is `row` (and whose ledger is the Notes row). */
const withRow = (row: DocsProgrammeEntry, over: Partial<DocsProgrammeOk> = {}): DocsProgrammeAnswer =>
  answerOk(listOk({ groups: [{ group: 'Specs', entries: [row] }, { group: 'Notes', entries: [LEDGER] }], count: 2, listed: 2, ...over }));

/** The tree lists the ledger (so the page is a programme list by rule 2). */
const WITH_LEDGER = okTree(treeOk({ entries: [entry('programs', 'slug-a.md')] }));
/** The tree lists notes under the programme and no ledger (rule 3: the ordinary directory page). */
const NOTES_ONLY = okTree(treeOk({ entries: [entry('programs', 'slug-a/n.md')] }));
/** The tree lists neither (rule 4: the list, whose read answers one of the rows of 4.3). */
const LISTS_NOTHING = okTree(treeOk({ entries: [entry('specs', 'a.md')] }));

interface World extends FakeLoaders {
  readonly programme: ReturnType<typeof vi.fn<DocsProgrammeLoader['programme']>>;
  readonly all: Loaders;
  readonly pages: (ProgrammePage | null)[];
}
/** `answers`: one programme answer for every ask, or a function of (project, ref name or null). */
function world(
  tree: ReturnType<typeof okTree>,
  answers: DocsProgrammeAnswer | ((project: string, ref: string | null) => DocsProgrammeAnswer),
): World {
  const f = fakeLoaders({ tree });
  const programme = vi.fn<DocsProgrammeLoader['programme']>(async (project, _slug, ref) =>
    typeof answers === 'function' ? answers(project, ref === null ? null : ref.kind === 'bare' ? ref.name : '?') : answers);
  return { ...f, programme, all: { ...f.loaders, programme }, pages: [] };
}

function Routed(p: {
  readonly loaders: Loaders; readonly pages?: (ProgrammePage | null)[];
  /** The address each answer was handed for, beside `pages`. */
  readonly ats?: string[];
}): ReactNode {
  const { path, search } = useLocation();
  return (
    <DocsScreen
      path={path} search={search} loaders={p.loaders} parser={parser} reader={null} readSettings={SETTINGS}
      onProgrammePage={p.pages === undefined ? undefined : (a, at) => { p.pages!.push(a); p.ats?.push(at); }}
    />
  );
}
/** Opens `url` and answers the history length once the address is in place, so a later change is the screen's own. */
function open(url: string, w: { readonly all: Loaders; readonly pages?: (ProgrammePage | null)[] }): number {
  navigate(url);
  const length = history.length;
  render(<Routed loaders={w.all} pages={w.pages} />);
  return length;
}

const eyebrow = (): string | null => document.querySelector('.docs-programme-eyebrow')?.textContent ?? null;
const heading = (): HTMLElement => screen.getByRole('heading', { level: 1 });
const banner = (): Element | null => document.querySelector('.docs-redirect-note');
/** The row of `title` (a link, or the off row's div): the `.docs-row` that holds it. */
function rowOf(title: string): HTMLElement {
  const hit = [...document.querySelectorAll<HTMLElement>('.docs-row')].find((r) => r.querySelector('.docs-row-name, .min-w-0')?.textContent === title);
  if (hit === undefined) throw new Error(`no row titled ${title}`);
  return hit;
}
const marksOf = (row: HTMLElement): string[] => [...row.querySelectorAll('.docs-badge')].map((b) => b.textContent ?? '');

beforeEach(() => { history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); clearAuthLost(); });

describe('the list: its heading, its count and its groups (design 6.1)', () => {
  it('draws the small word above an h1 with the programme\'s name, and the h1 can take focus by script', async () => {
    const w = world(WITH_LEDGER, answerOk());
    open(LIST, w);
    await screen.findByRole('heading', { level: 1 });
    expect(heading().textContent).toBe('Slug a');
    expect(heading().getAttribute('tabindex')).toBe('-1');
    expect(eyebrow()).toBe(PROGRAMME_LIST_TEXT.eyebrow);
    expect(eyebrow()).toBe('Programme');
    // The eyebrow sits above the heading in document order.
    expect(eyebrow() !== null && heading().compareDocumentPosition(document.querySelector('.docs-programme-eyebrow')!)
      & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    expect(w.programme).toHaveBeenCalledTimes(1);
    expect(w.programme).toHaveBeenCalledWith('demo', 'slug-a', null);
  });

  it('draws each group as an h2 with its word and count, and the count line under the heading', async () => {
    open(LIST, world(WITH_LEDGER, answerOk()));
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Specs 2', 'Notes 2']);
    expect(document.querySelector('.docs-programme-count')?.textContent).toBe('4 documents · 1 key');
  });

  it('a count of one says "1 document"', async () => {
    open(LIST, world(WITH_LEDGER, answerOk(listOk({ groups: [{ group: 'Notes', entries: [LEDGER] }], count: 1, listed: 1 }))));
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('.docs-programme-count')?.textContent).toBe('1 document · 0 key');
  });

  it('a row is a link with the file-name title and its date, and carries the path in its details', async () => {
    open(LIST, world(WITH_LEDGER, answerOk()));
    await screen.findByRole('heading', { level: 1 });
    const row = rowOf('docs programme documents design');
    expect(row.tagName).toBe('A');
    expect(row.getAttribute('href')).toBe(`/docs/demo/specs/${SPEC}`);
    expect(row.getAttribute('title')).toBe(SPEC);
    expect(row.querySelector('.docs-row-note')?.textContent).toBe('2026-12-03');
  });

  it('a link-titled row reads the link\'s text', async () => {
    open(LIST, world(WITH_LEDGER, withRow(pe({ title: 'Docs programme documents', titleFrom: 'link' }))));
    await screen.findByRole('heading', { level: 1 });
    expect(rowOf('Docs programme documents').getAttribute('href')).toBe(`/docs/demo/specs/${SPEC}`);
  });

  it('a row of the key mark is badged "Key"', async () => {
    open(LIST, world(WITH_LEDGER, answerOk()));
    await screen.findByRole('heading', { level: 1 });
    expect(marksOf(rowOf('docs programme documents design'))).toEqual(['Key']);
    expect(marksOf(rowOf('b'))).toEqual([]);
  });
});

describe('each where word and each onDefault mark (design 5.2 and 6.1)', () => {
  const T = PROGRAMME_LIST_TEXT.marks;
  const SPEC_PATH = `/docs/demo/specs/${SPEC}`;
  const TITLE = 'docs programme documents design';

  it.each([
    ['default', { word: 'default' }, 'yes', SPEC_PATH, []],
    ['unchecked', { word: 'unchecked' }, 'yes', SPEC_PATH, []],
    ['unmeasured under no', { word: 'unmeasured', cause: 'cut' }, 'no', SPEC_PATH, [T.notOnDefault, T.otherBranchesUnchecked]],
    ['unmeasured under unmeasured', { word: 'unmeasured', cause: 'cut' }, 'unmeasured', SPEC_PATH, []],
    ['default-carries in the default view', { word: 'default-carries' }, 'yes', SPEC_PATH, [T.defaultCarriesDefaultView]],
    ['branch', { word: 'branch', branch: 'ws/b' }, 'no', `${SPEC_PATH}?ref=ws/b`, ['on ws/b', T.notOnDefault]],
  ] as const)('%s', async (_name, where, onDefault, href, marks) => {
    open(LIST, world(WITH_LEDGER, withRow(pe({ where: where as DocsProgrammeEntry['where'], onDefault }))));
    await screen.findByRole('heading', { level: 1 });
    const row = rowOf(TITLE);
    expect(row.getAttribute('href')).toBe(href);
    expect(marksOf(row)).toEqual(marks);
  });

  it('list-ref opens at the page\'s ref and a row not on the default branch is still marked', async () => {
    const w = world(okTree(treeOk({ entries: [entry('programs', 'slug-a.md')] })), withRow(pe({ where: { word: 'list-ref' }, onDefault: 'no' })));
    open(`${LIST}?ref=ws/a`, w);
    await screen.findByRole('heading', { level: 1 });
    const row = rowOf(TITLE);
    expect(row.getAttribute('href')).toBe(`${SPEC_PATH}?ref=ws/a`);
    expect(marksOf(row)).toEqual([T.notOnDefault]);
    expect(w.programme).toHaveBeenCalledWith('demo', 'slug-a', { kind: 'bare', name: 'ws/a' });
  });

  it('a branch that is the ref in view says "on this branch now"; default-carries under a branch view says it alone', async () => {
    const answers = answerOk(listOk({
      groups: [{
        group: 'Specs',
        entries: [
          pe({ path: '2026-12-01-a.md', where: { word: 'branch', branch: 'ws/a' }, onDefault: 'no' }),
          pe({ path: '2026-12-01-c.md', where: { word: 'default-carries' } }),
        ],
      }],
      count: 2, listed: 2,
    }));
    open(`${LIST}?ref=ws/a`, world(WITH_LEDGER, answers));
    await screen.findByRole('heading', { level: 1 });
    expect(marksOf(rowOf('a'))).toEqual([T.onBranchNow, T.notOnDefault]);
    expect(marksOf(rowOf('c'))).toEqual([T.defaultCarriesRefView]);
  });

  it('a switched-off row is no link, takes no tab stop, and says why in its own words', async () => {
    open(LIST, world(WITH_LEDGER, withRow(pe({ where: { word: 'nowhere' }, onDefault: 'no' }))));
    await screen.findByRole('heading', { level: 1 });
    const row = rowOf(TITLE);
    expect(row.tagName).toBe('DIV');
    expect(row.classList.contains('docs-row-off')).toBe(true);
    expect(row.getAttribute('href')).toBeNull();
    expect(row.hasAttribute('tabindex')).toBe(false);
    expect(row.querySelector('a, button')).toBeNull();
    expect(row.textContent).toContain('Not on any branch of this repository.');
    expect(screen.queryByRole('link', { name: new RegExp(TITLE) })).toBeNull();
  });
});

describe('the lines under the count (design 6.1 and 6.3)', () => {
  const note = (text: string): boolean => [...document.querySelectorAll('.docs-programme-note')].some((n) => n.textContent?.startsWith(text));

  it('a list with only the ledger says the ledger names no documents yet', async () => {
    open(LIST, world(WITH_LEDGER, answerOk(listOk({ groups: [{ group: 'Notes', entries: [LEDGER] }], count: 1, listed: 1 }))));
    await screen.findByRole('heading', { level: 1 });
    expect(note('The ledger names no documents yet.')).toBe(true);
  });

  it('keyFrom none adds no sentence and marks no row', async () => {
    open(LIST, world(WITH_LEDGER, answerOk(listOk({
      keyFrom: 'none', groups: [{ group: 'Specs', entries: [pe(), pe({ path: '2026-12-02-b.md' })] }], count: 2, listed: 2,
    }))));
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelectorAll('.docs-programme-note')).toHaveLength(0);
    expect(document.querySelectorAll('.docs-badge')).toHaveLength(0);
  });

  it('keyFrom unmeasured says the key documents could not be read, with a Retry that asks the read again', async () => {
    const w = world(WITH_LEDGER, answerOk(listOk({ keyFrom: 'unmeasured' })));
    open(LIST, w);
    await screen.findByRole('heading', { level: 1 });
    expect(note('The key documents could not be read. Retry to check again.')).toBe(true);
    const retry = screen.getByRole('button', { name: 'Retry' });
    expect(w.programme).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(retry); });
    await waitFor(() => expect(w.programme).toHaveBeenCalledTimes(2));
  });

  it('only that one note carries a Retry', async () => {
    open(LIST, world(WITH_LEDGER, answerOk(listOk({ pin: 'refused', facts: 'unrecorded' }))));
    await screen.findByRole('heading', { level: 1 });
    expect(note("This programme's pinned spec has a path Docs does not open.")).toBe(true);
    expect(note('This server has no record of this programme.')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('a failed default listing says so once, under the count, and marks no row', async () => {
    open(`${LIST}?ref=ws/a`, world(WITH_LEDGER, answerOk(listOk({
      groups: [{ group: 'Specs', entries: [pe({ where: { word: 'list-ref' }, onDefault: 'unmeasured' })] }, { group: 'Notes', entries: [LEDGER] }],
      count: 2, listed: 2,
    }))));
    await screen.findByRole('heading', { level: 1 });
    expect(note('The default branch could not be read, so rows are not compared with it.')).toBe(true);
    expect(document.querySelectorAll('.docs-badge')).toHaveLength(0);
  });
});

describe('loading, and a read answered not ok (design 6.3)', () => {
  it('draws the tree view\'s loading line while the read is out', async () => {
    const f = fakeLoaders({ tree: WITH_LEDGER });
    const programme = vi.fn<DocsProgrammeLoader['programme']>(() => new Promise(() => undefined));
    open(LIST, { all: { ...f.loaders, programme } });
    await waitFor(() => expect(programme).toHaveBeenCalledTimes(1));
    expect(screen.getByText(DOCS_VIEW_TEXT.loading)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('a word with no programme row draws the failure view, with its Retry where its class has one', async () => {
    const w = world(WITH_LEDGER, failedAnswer('git-failed') as never);
    open(LIST, w);
    await screen.findByRole('alert');
    expect(document.querySelector('.docs-fail')?.getAttribute('data-failure')).toBe('git-failed');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
    await waitFor(() => expect(w.programme).toHaveBeenCalledTimes(2));
  });

  it('a word that never retries offers no Retry', async () => {
    open(LIST, world(WITH_LEDGER, failedAnswer('bad-programme') as never));
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('an auto-class word is read once more after its wait, and a second failure shows Retry', async () => {
    const f = fakeLoaders({ tree: WITH_LEDGER });
    const programme = vi.fn<DocsProgrammeLoader['programme']>()
      .mockResolvedValueOnce(failedAnswer('docs-busy', { retryAfterMs: 5 }) as never)
      .mockResolvedValueOnce(failedAnswer('docs-busy', { retryAfterMs: 5 }) as never);
    open(LIST, { all: { ...f.loaders, programme } });
    await waitFor(() => expect(programme).toHaveBeenCalledTimes(2));
    await screen.findByRole('button', { name: 'Retry' });
    await new Promise<void>((r) => { setTimeout(r, 40); });
    expect(programme).toHaveBeenCalledTimes(2);
  });

  it('an auto-class word that clears on the second read draws the list', async () => {
    const f = fakeLoaders({ tree: WITH_LEDGER });
    const programme = vi.fn<DocsProgrammeLoader['programme']>()
      .mockResolvedValueOnce(failedAnswer('docs-busy', { retryAfterMs: 5 }) as never)
      .mockResolvedValueOnce(answerOk());
    open(LIST, { all: { ...f.loaders, programme } });
    await screen.findByRole('heading', { level: 1 });
    expect(programme).toHaveBeenCalledTimes(2);
  });

  it('a server with no programme route names the ledger\'s link beside its own sentence', async () => {
    open(LIST, world(WITH_LEDGER, { s: 'no-docs-route' }));
    await screen.findByText(PROGRAMME_NO_ROUTE_SENTENCE);
    const link = within(document.querySelector('.docs-programme-failure') as HTMLElement).getByRole('link');
    expect(link.getAttribute('href')).toBe('/docs/demo/programs/slug-a.md');
  });
});

const failure = (word: string, ctx: Record<string, unknown> = {}): DocsProgrammeAnswer => failedAnswer(word, ctx) as never;

describe('every row of design 4.3 that the read answers, through the view', () => {
  const sentence = (): string => document.querySelector('.docs-programme-failure p, .docs-programme-failure')?.textContent ?? '';
  const linksIn = (): [string | null, string | null][] =>
    [...document.querySelectorAll('.docs-programme-failure a')].map((a) => [a.textContent, a.getAttribute('href')]);

  it('row 3: a stat pin links the ledger', async () => {
    open(LIST, world(LISTS_NOTHING, failure('programme-unmeasured', { why: 'stat-pin' })));
    await screen.findByRole('alert');
    expect(sentence()).toContain(programmeArmSentence('programme-unmeasured', 'stat-pin', 'default'));
    expect(linksIn().map(([, href]) => href)).toEqual(['/docs/demo/programs/slug-a.md']);
  });

  it('row 4: a listed ledger that opens nothing has its sentence and no action', async () => {
    open(LIST, world(LISTS_NOTHING, failure('no-ledger', { why: 'opens-none', reason: 'symlink' })));
    await screen.findByRole('alert');
    expect(sentence()).toContain('This branch lists the ledger, but it cannot be opened here (symlink).');
    expect(linksIn()).toEqual([]);
    expect(document.querySelectorAll('.docs-programme-failure button')).toHaveLength(0);
  });

  it('row 5: the default branch has the ledger: a link to the default view', async () => {
    open(`${LIST}?ref=ws/a`, world(LISTS_NOTHING, failure('no-ledger', { why: 'default-has' })));
    await screen.findByRole('alert');
    expect(sentence()).toContain("The default branch has this programme's ledger; this branch does not.");
    expect(linksIn().map(([, href]) => href)).toEqual([LIST]);
  });

  it('row 6, the ref already in view: no redirect, no link, Refresh, which re-lists the project', async () => {
    const w = world(LISTS_NOTHING, failure('no-ledger', { why: 'branch', branch: 'ws/a' }));
    const before = open(`${LIST}?ref=ws/a`, w);
    await screen.findByRole('alert');
    expect(sentence()).toContain('This branch has the ledger now. Refresh to list it.');
    expect(here()).toBe(`${LIST}?ref=ws/a`);
    expect(history.length).toBe(before);
    expect(linksIn()).toEqual([]);
    expect(w.refresh).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Refresh' })); });
    await waitFor(() => expect(w.refresh).toHaveBeenCalledTimes(1));
  });

  it('row 6: another branch is one replace to the same address at that branch, with wave 88\'s note; the landing page answers in place', async () => {
    const w = world(LISTS_NOTHING, (_project, ref) => (ref === 'ws/b'
      ? failure('no-ledger', { why: 'branch', branch: 'ws/c' })
      : failure('no-ledger', { why: 'branch', branch: 'ws/b' })));
    const before = open(LIST, w);
    await waitFor(() => expect(here()).toBe(`${LIST}?ref=ws/b`));
    expect(history.length).toBe(before);
    await waitFor(() => expect(banner()?.textContent).toBe(fillSentence(DOS_NOTE, { branch: 'ws/b' })));
    expect(banner()?.textContent).toBe('This page is not on the default branch yet. Shown from ws/b.');
    // The landing page's own read names another branch: it answers its row in place, with a link, and does not redirect again.
    await screen.findByText("ws/c has this programme's ledger.");
    expect(linksIn()).toEqual([['ws/c', `${LIST}?ref=ws/c`]]);
    await new Promise<void>((r) => { setTimeout(r, 30); });
    expect(here()).toBe(`${LIST}?ref=ws/b`);
    expect(history.length).toBe(before);
    expect(w.programme.mock.calls.map((c) => c[2]?.kind === 'bare' ? c[2].name : null)).toEqual([null, 'ws/b']);
  });

  it('row 6: while the redirect is pending the body is the loading line, never the failure', async () => {
    const f = fakeLoaders({ tree: LISTS_NOTHING });
    const programme = vi.fn<DocsProgrammeLoader['programme']>(async () => failure('no-ledger', { why: 'branch', branch: 'ws/b' }));
    open(LIST, { all: { ...f.loaders, programme } });
    await waitFor(() => expect(here()).toBe(`${LIST}?ref=ws/b`));
    expect(screen.queryByText(/ws\/b has this programme's ledger\./)).toBeNull();
  });

  it('row 7: the default view refreshes; a branch view links the default view and has no Refresh', async () => {
    open(LIST, world(LISTS_NOTHING, failure('no-ledger', { why: 'default-carries' })));
    await screen.findByRole('alert');
    expect(sentence()).toContain('The default branch has this ledger now. Refresh to list it.');
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
    cleanup();
    history.replaceState(null, '', '/');
    open(`${LIST}?ref=ws/a`, world(LISTS_NOTHING, failure('no-ledger', { why: 'default-carries' })));
    await screen.findByRole('alert');
    expect(sentence()).toContain("The default branch has this programme's ledger; this branch does not.");
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
    expect(linksIn().map(([, href]) => href)).toEqual([LIST]);
  });

  it.each(['cut', 'git-timeout'])('row 8: a lookup that could not be measured (%s) offers Retry', async (why) => {
    const w = world(LISTS_NOTHING, failure('programme-unmeasured', { why }));
    open(LIST, w);
    await screen.findByText('Could not check whether this programme has a ledger on another branch.');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
    await waitFor(() => expect(w.programme.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('row 12: the store that failed to read offers Retry', async () => {
    open(LIST, world(LISTS_NOTHING, failure('programme-unmeasured', { why: 'facts' })));
    await screen.findByText('Could not check whether this programme lives in another project.');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('row 9: a programme that lives in another project is one replace to its address with no ref, and no note line', async () => {
    const w = world(LISTS_NOTHING, (project) => (project === 'project-b'
      ? failure('programme-elsewhere', { project: 'project-c' })
      : failure('programme-elsewhere', { project: 'project-b' })));
    const before = open(`${LIST}?ref=ws/a`, w);
    await waitFor(() => expect(here()).toBe('/docs/project-b/programs/slug-a/'));
    expect(history.length).toBe(before);
    // The landing page answers its row in place, with a link, and has no visible note line.
    await screen.findByText('This programme lives in project-c.');
    expect(linksIn()).toEqual([['project-c', '/docs/project-c/programs/slug-a/']]);
    expect(banner()).toBeNull();
    await new Promise<void>((r) => { setTimeout(r, 30); });
    expect(here()).toBe('/docs/project-b/programs/slug-a/');
    expect(history.length).toBe(before);
    expect(w.programme.mock.calls.map((c) => c[0])).toEqual(['demo', 'project-b']);
  });

  it('row 10: no ledger anywhere is named by the programme, with no action', async () => {
    open(LIST, world(LISTS_NOTHING, failure('no-ledger', { why: 'none' })));
    await screen.findByText('Slug a has no ledger on the default branch yet, and no branch has one.');
    expect(linksIn()).toEqual([]);
  });

  it('row 11: no such programme links the project\'s programmes section', async () => {
    open(LIST, world(LISTS_NOTHING, failure('no-such-programme')));
    await screen.findByText('No programme by this name in demo.');
    expect(linksIn().map(([, href]) => href)).toEqual(['/docs/demo/programs']);
  });

  it('a ledger over its cap links the ledger', async () => {
    open(LIST, world(LISTS_NOTHING, failure('ledger-too-large', { size: 3145728 })));
    await screen.findByRole('alert');
    expect(sentence()).toContain("This programme's ledger is larger than Docs reads for a list (3072 KiB). Open the ledger itself.");
    expect(linksIn().map(([, href]) => href)).toEqual(['/docs/demo/programs/slug-a.md']);
  });
});

// The note text of wave 88's `not-on-default` redirect, as `docsText` has it.
const DOS_NOTE = DOCS_VIEW_TEXT.fallbackNotOnDefault;

describe('the directory pages that stay today\'s (design 4.2)', () => {
  it('a folder with notes and no ledger draws the directory page and asks no read', async () => {
    const w = world(NOTES_ONLY, answerOk());
    open(LIST, w);
    await waitFor(() => expect(document.querySelector('.docs-listing')).not.toBeNull());
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(w.programme).not.toHaveBeenCalled();
  });

  it('the template\'s folder draws the directory page and asks no read', async () => {
    const w = world(okTree(treeOk({ entries: [entry('programs', 'TEMPLATE.md')] })), answerOk());
    open('/docs/demo/programs/TEMPLATE/', w);
    await waitFor(() => expect(document.querySelector('.docs-missing')).not.toBeNull());
    expect(w.programme).not.toHaveBeenCalled();
  });

  it('a name that is not a programme slug draws the directory page and asks no read', async () => {
    const w = world(okTree(treeOk({ entries: [entry('programs', 'a.b.md')] })), answerOk());
    open('/docs/demo/programs/a.b/', w);
    await waitFor(() => expect(document.querySelector('.docs-missing')).not.toBeNull());
    expect(w.programme).not.toHaveBeenCalled();
  });

  it('loaders with no programme read draw today\'s view and ask nothing', async () => {
    const f = fakeLoaders({ tree: WITH_LEDGER });
    open(LIST, { all: f.loaders });
    await waitFor(() => expect(document.querySelector('.docs-missing')).not.toBeNull());
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('a deeper path and a slash-less path are not the list', async () => {
    const w = world(okTree(treeOk({ entries: [entry('programs', 'slug-a.md'), entry('programs', 'slug-a/notes/n.md')] })), answerOk());
    open('/docs/demo/programs/slug-a/notes/', w);
    await waitFor(() => expect(document.querySelector('.docs-listing')).not.toBeNull());
    expect(w.programme).not.toHaveBeenCalled();
  });
});

describe('one read per (project, slug, ref, tree answer)', () => {
  it('asks once, and again only when the project\'s listing is a new answer (Refresh)', async () => {
    const w = world(LISTS_NOTHING, failure('no-ledger', { why: 'default-carries' }));
    open(LIST, w);
    await screen.findByRole('button', { name: 'Refresh' });
    await act(async () => { await new Promise<void>((r) => { setTimeout(r, 10); }); });
    expect(w.programme).toHaveBeenCalledTimes(1);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Refresh' })); });
    await waitFor(() => expect(w.refresh).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(w.programme).toHaveBeenCalledTimes(2));
  });

  it('another ref is another read', async () => {
    const w = world(WITH_LEDGER, answerOk());
    open(LIST, w);
    await screen.findByRole('heading', { level: 1 });
    await act(async () => { navigate(`${LIST}?ref=ws/a`); });
    await waitFor(() => expect(w.programme).toHaveBeenCalledTimes(2));
    expect(w.programme.mock.calls.map((c) => c[2]?.kind === 'bare' ? c[2].name : null)).toEqual([null, 'ws/a']);
  });
});

interface Gate<T> { readonly promise: Promise<T>; readonly resolve: (v: T) => void }
function gate<T>(): Gate<T> {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
const tick = (): Promise<void> => act(async () => { await new Promise<void>((r) => { setTimeout(r, 20); }); });

/** A world whose every programme read is held until the case answers it (`reads[n]` is the n-th ask), and whose refresh POST is
 *  held until `land()`: the tree answers `refreshDue`, so the visit refreshes once on open, and the POST's tree is a new answer. */
function holding(ledgers: readonly string[] = ['slug-a.md']) {
  const tree = (): ReturnType<typeof treeOk> => treeOk({ entries: ledgers.map((l) => entry('programs', l)) });
  const f = fakeLoaders({ tree: okTree(tree(), true) });
  const reads: Gate<DocsProgrammeAnswer>[] = [];
  const programme = vi.fn<DocsProgrammeLoader['programme']>(() => { const g = gate<DocsProgrammeAnswer>(); reads.push(g); return g.promise; });
  const post = gate<DocsRefreshLoaderAnswer>();
  const refresh = vi.fn<DocsLoaders['refresh']>(() => post.promise);
  return {
    all: { ...f.loaders, refresh, programme } as Loaders, programme, reads,
    land: (): void => { post.resolve(okRefresh(RAN, treeResponse(tree()))); },
  };
}
const loadingLine = (): Element | null => document.querySelector('.docs-loading');
const countLine = (): string | null => document.querySelector('.docs-programme-count')?.textContent ?? null;

describe('a refresh keeps the list on screen (F2: the read slot carries the list while a new read is out)', () => {
  it('a new listing answer: the list stays drawn, focus stays on its row, and the second answer replaces it', async () => {
    const w = holding();
    open(LIST, w);
    await waitFor(() => expect(w.reads).toHaveLength(1));
    await act(async () => { w.reads[0]!.resolve(answerOk()); });
    await screen.findByRole('heading', { level: 1 });
    expect(countLine()).toBe('4 documents · 1 key');
    const row = rowOf('b');
    row.focus();
    expect(document.activeElement).toBe(row);
    // From here on, every change to the document is watched: the list or its rows may never go, and no loading line may come.
    const seen: string[] = [];
    const watch = new MutationObserver(() => {
      if (document.querySelector('.docs-programme') === null) seen.push('the list went');
      if (loadingLine() !== null) seen.push('a loading line came');
    });
    watch.observe(document.body, { childList: true, subtree: true });
    await act(async () => { w.land(); });
    await waitFor(() => expect(w.reads).toHaveLength(2));
    await tick();
    // The second read is out: the first list is still the body, its row is the same element, and focus has not moved.
    expect(heading().textContent).toBe('Slug a');
    expect(loadingLine()).toBeNull();
    expect(rowOf('b')).toBe(row);
    expect(document.activeElement).toBe(row);
    expect(countLine()).toBe('4 documents · 1 key');
    await act(async () => {
      w.reads[1]!.resolve(answerOk(listOk({
        groups: [{ group: 'Specs', entries: [pe({ key: true, keyRank: 1 }), pe({ path: '2026-12-02-b.md' }), pe({ path: '2026-12-05-c.md' })] }],
        count: 3, listed: 3,
      })));
    });
    await waitFor(() => expect(countLine()).toBe('3 documents · 1 key'));
    expect(rowOf('c').getAttribute('href')).toBe('/docs/demo/specs/2026-12-05-c.md');
    expect(rowOf('b')).toBe(row);
    expect(document.activeElement).toBe(row);
    watch.disconnect();
    expect(seen).toEqual([]);
    expect(w.programme).toHaveBeenCalledTimes(2);
  });

  it('a new failure replaces the carried list, and the old list is not drawn again under the read that follows', async () => {
    const w = holding();
    open(LIST, w);
    await waitFor(() => expect(w.reads).toHaveLength(1));
    await act(async () => { w.reads[0]!.resolve(answerOk()); });
    await screen.findByRole('heading', { level: 1 });
    await act(async () => { w.land(); });
    await waitFor(() => expect(w.reads).toHaveLength(2));
    expect(heading().textContent).toBe('Slug a');
    await act(async () => { w.reads[1]!.resolve(failure('programme-unmeasured', { why: 'facts' })); });
    // This word is of the auto class: the hook asks once more at once. That read is the failure's, and its body is the loading
    // line: the first list does not come back over the failure that replaced it.
    await waitFor(() => expect(w.reads).toHaveLength(3));
    expect(loadingLine()).not.toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  });

  it('an answer filed under a key the refresh already replaced is still the list drawn while the new read is out', async () => {
    const w = holding();
    open(LIST, w);
    await waitFor(() => expect(w.reads).toHaveLength(1));
    // The refresh lands before the first answer: the first read's key is dead, and the second read is out.
    await act(async () => { w.land(); });
    await waitFor(() => expect(w.reads).toHaveLength(2));
    expect(loadingLine()).not.toBeNull();
    await act(async () => { w.reads[0]!.resolve(answerOk()); });
    await screen.findByRole('heading', { level: 1 });
    expect(loadingLine()).toBeNull();
    expect(countLine()).toBe('4 documents · 1 key');
    await act(async () => { w.reads[1]!.resolve(answerOk(listOk({ count: 5, listed: 5 }))); });
    await waitFor(() => expect(countLine()).toBe('5 documents · 1 key'));
  });

  it('another ref shows the loading line, never the first ref\'s rows; its answer replaces it', async () => {
    const w = holding();
    open(LIST, w);
    await waitFor(() => expect(w.reads).toHaveLength(1));
    await act(async () => { w.reads[0]!.resolve(answerOk()); });
    await screen.findByRole('heading', { level: 1 });
    await act(async () => { navigate(`${LIST}?ref=ws/a`); });
    await waitFor(() => expect(w.reads.length).toBeGreaterThanOrEqual(2));
    await tick();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('.docs-row')).toBeNull();
    expect(loadingLine()).not.toBeNull();
    await act(async () => { w.reads.at(-1)!.resolve(answerOk(listOk({ count: 5, listed: 5 }))); });
    await waitFor(() => expect(countLine()).toBe('5 documents · 1 key'));
    expect(loadingLine()).toBeNull();
  });

  it('another programme shows the loading line, never the first programme\'s rows', async () => {
    const w = holding(['slug-a.md', 'slug-b.md']);
    open(LIST, w);
    await waitFor(() => expect(w.reads).toHaveLength(1));
    await act(async () => { w.reads[0]!.resolve(answerOk()); });
    await screen.findByRole('heading', { level: 1 });
    const asked = w.reads.length;
    await act(async () => { navigate('/docs/demo/programs/slug-b/'); });
    await waitFor(() => expect(w.reads.length).toBeGreaterThan(asked));
    await tick();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(document.querySelector('.docs-row')).toBeNull();
    expect(loadingLine()).not.toBeNull();
  });

  it('a programme visited again keeps its own carry: A, then B, back to A, and a new listing at A keeps A\'s rows', async () => {
    const w = holding(['slug-a.md', 'slug-b.md']);
    open(LIST, w);
    await waitFor(() => expect(w.reads).toHaveLength(1));
    await act(async () => { w.reads[0]!.resolve(answerOk()); });
    await screen.findByRole('heading', { level: 1 });
    await act(async () => { navigate('/docs/demo/programs/slug-b/'); });
    await waitFor(() => expect(w.reads).toHaveLength(2));
    await act(async () => { w.reads[1]!.resolve(answerOk(listOk({ slug: 'slug-b', count: 2, listed: 2 }))); });
    await waitFor(() => expect(heading().textContent).toBe('Slug b'));
    await act(async () => { navigate(LIST); });
    await waitFor(() => expect(heading().textContent).toBe('Slug a'));
    const row = rowOf('b');
    // The listing is asked again (the refresh the visit owes lands): A's new read is out, and A's own list stays drawn.
    await act(async () => { w.land(); });
    await waitFor(() => expect(w.reads).toHaveLength(3));
    await tick();
    expect(loadingLine()).toBeNull();
    expect(heading().textContent).toBe('Slug a');
    expect(countLine()).toBe('4 documents · 1 key');
    expect(rowOf('b')).toBe(row);
    await act(async () => { w.reads[2]!.resolve(answerOk(listOk({ count: 5, listed: 5 }))); });
    await waitFor(() => expect(countLine()).toBe('5 documents · 1 key'));
  });
});

/** The slot alone, under a tree key the case moves: each key is a new read of `slug-a` at the default view. */
const SLOT_PAGE = {
  kind: 'path', project: 'demo', section: 'programs', path: 'slug-a/', dirSlash: true, ref: null, at: null,
  view: 'effective', frame: 'inline',
} as const satisfies DocsPageLocation;
function slot() {
  const reads: Gate<DocsProgrammeAnswer>[] = [];
  const programme = vi.fn<DocsProgrammeLoader['programme']>(() => { const g = gate<DocsProgrammeAnswer>(); reads.push(g); return g.promise; });
  const hook = renderHook(({ tk }: { tk: string }) => useProgrammeRead(SLOT_PAGE, 'slug-a', { programme }, tk), { initialProps: { tk: 't1' } });
  const count = (): number | string => { const s = hook.result.current.state; return s?.s === 'ok' ? s.answer.count : s?.s ?? 'none'; };
  return { reads, hook, count };
}

describe('the carry\'s order: an older read that answers after a newer one moves nothing (fix round 2, G1 and G2)', () => {
  it('after a newer ok answer: the newer list is carried under the read that follows, never the older one', async () => {
    const { reads, hook, count } = slot();
    await waitFor(() => expect(reads).toHaveLength(1));
    hook.rerender({ tk: 't2' });
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { reads[1]!.resolve(answerOk(listOk({ count: 5, listed: 5 }))); });
    expect(count()).toBe(5);
    await act(async () => { reads[0]!.resolve(answerOk()); });
    expect(count()).toBe(5);
    hook.rerender({ tk: 't3' });
    await waitFor(() => expect(reads).toHaveLength(3));
    expect(count()).toBe(5);
  });

  it('after a newer failure: a re-read of it shows the loading line, never the older list', async () => {
    const { reads, hook, count } = slot();
    await waitFor(() => expect(reads).toHaveLength(1));
    hook.rerender({ tk: 't2' });
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { reads[1]!.resolve(failure('git-failed')); });
    expect(count()).toBe('failed');
    await act(async () => { reads[0]!.resolve(answerOk()); });
    expect(count()).toBe('failed');
    act(() => { hook.result.current.retry(); });
    await waitFor(() => expect(reads).toHaveLength(3));
    expect(count()).toBe('loading');
    await act(async () => { reads[2]!.resolve(answerOk(listOk({ count: 6, listed: 6 }))); });
    expect(count()).toBe(6);
  });
});

/** Waits out an automatic re-read's wait, then answers every read the hook made past the first `made` with `answer`. */
async function answerStrays(reads: Gate<DocsProgrammeAnswer>[], made: number, answer: DocsProgrammeAnswer): Promise<void> {
  await tick();
  await tick();
  await act(async () => { for (const g of reads.slice(made)) g.resolve(answer); });
}

describe('the automatic re-read is for the key still shown (build 4, task 4.0: review 5036, H1 and A1)', () => {
  it('a superseded key\'s re-read that would answer ok: the newer failure\'s Retry shows the loading line, never that list', async () => {
    const { reads, hook, count } = slot();
    await waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => { reads[0]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    hook.rerender({ tk: 't2' });
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { reads[1]!.resolve(failure('git-failed')); });
    expect(count()).toBe('failed');
    await answerStrays(reads, 2, answerOk(listOk({ count: 7, listed: 7 })));
    expect(count()).toBe('failed');
    const before = reads.length;
    act(() => { hook.result.current.retry(); });
    await waitFor(() => expect(reads).toHaveLength(before + 1));
    expect(count()).toBe('loading');
    expect(reads).toHaveLength(3);
  });

  it('a superseded key\'s re-read that would fail: the newer list on screen stays carried under the read that follows', async () => {
    const { reads, hook, count } = slot();
    await waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => { reads[0]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    hook.rerender({ tk: 't2' });
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { reads[1]!.resolve(answerOk(listOk({ count: 5, listed: 5 }))); });
    expect(count()).toBe(5);
    await answerStrays(reads, 2, failure('git-failed'));
    const before = reads.length;
    hook.rerender({ tk: 't3' });
    await waitFor(() => expect(reads).toHaveLength(before + 1));
    expect(count()).toBe(5);
    expect(reads).toHaveLength(3);
  });

  // Wave 126 (the coordinator's ruling on review 5051 F3): the return itself reads. A key whose automatic re-read was skipped (its
  // timer fired while another key was shown) is read at once when it is the one shown again, one time: that read is its automatic
  // re-read, so a failure it answers stays held until Retry, and a later return reads nothing.
  it('a key whose re-read was skipped is read at once on a return to it, one time, and that read is its automatic re-read', async () => {
    const { reads, hook, count } = slot();
    await waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => { reads[0]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    hook.rerender({ tk: 't2' });
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { reads[1]!.resolve(answerOk()); });
    await tick();
    await tick();
    expect(reads).toHaveLength(2);
    hook.rerender({ tk: 't1' });
    await waitFor(() => expect(reads).toHaveLength(3));
    await act(async () => { reads[2]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    await tick();
    await tick();
    expect(reads).toHaveLength(3);
    expect(count()).toBe('failed');
    hook.rerender({ tk: 't2' });
    hook.rerender({ tk: 't1' });
    await tick();
    expect(reads).toHaveLength(3);
    expect(count()).toBe('failed');
    act(() => { hook.result.current.retry(); });
    await waitFor(() => expect(reads).toHaveLength(4));
    await act(async () => { reads[3]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    await tick();
    await tick();
    expect(reads).toHaveLength(4);
    expect(count()).toBe('failed');
  });

  it('a return reads nothing for a key whose automatic re-read was spent, or whose failure has no automatic re-read', async () => {
    const { reads, hook, count } = slot();
    await waitFor(() => expect(reads).toHaveLength(1));
    await act(async () => { reads[0]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    await waitFor(() => expect(reads).toHaveLength(2));
    await act(async () => { reads[1]!.resolve(failure('docs-busy', { retryAfterMs: 5 })); });
    hook.rerender({ tk: 't2' });
    await waitFor(() => expect(reads).toHaveLength(3));
    await act(async () => { reads[2]!.resolve(failure('git-failed')); });
    hook.rerender({ tk: 't1' });
    await tick();
    await tick();
    expect(reads).toHaveLength(3);
    expect(count()).toBe('failed');
    hook.rerender({ tk: 't2' });
    await tick();
    await tick();
    expect(reads).toHaveLength(3);
    expect(count()).toBe('failed');
  });
});

describe('onProgrammePage: the answer the drawer hands its bar', () => {
  it('is null before the listing, the programme\'s name once it is one, and the folder\'s own answer for a notes-only folder', async () => {
    const w = world(WITH_LEDGER, answerOk());
    open(LIST, { ...w, pages: w.pages });
    await screen.findByRole('heading', { level: 1 });
    expect(w.pages[0]).toBeNull();
    // The heading can be drawn before the answer it follows from reaches `pages`: wait for the newest answer, never read it at
    // once (it was read as null once in CI).
    await waitFor(() => expect(w.pages.at(-1)).toEqual({ kind: 'programme', slug: 'slug-a', name: 'Slug a' }));
    cleanup();
    history.replaceState(null, '', '/');
    const n = world(NOTES_ONLY, answerOk());
    open(LIST, { ...n, pages: n.pages });
    await waitFor(() => expect(document.querySelector('.docs-listing')).not.toBeNull());
    await waitFor(() => expect(n.pages.at(-1)).toEqual({ kind: 'not-programme', why: 'notes-no-ledger' }));
  });

  it('is not repeated for a re-render that changes no answer', async () => {
    const w = world(WITH_LEDGER, answerOk());
    open(LIST, { ...w, pages: w.pages });
    await screen.findByRole('heading', { level: 1 });
    const n = w.pages.length;
    await act(async () => { await new Promise<void>((r) => { setTimeout(r, 10); }); });
    expect(w.pages.length).toBe(n);
  });

  it('names the address it is for, and is called again for a ref-only move that keeps the same answer', async () => {
    const w = world(WITH_LEDGER, answerOk());
    const ats: string[] = [];
    navigate(LIST);
    render(<Routed loaders={w.all} pages={w.pages} ats={ats} />);
    await screen.findByRole('heading', { level: 1 });
    expect(ats.at(-1)).toBe(LIST);
    const before = w.pages.length;
    act(() => { navigate(`${LIST}?ref=ws/b`); });
    await waitFor(() => expect(ats.at(-1)).toBe(`${LIST}?ref=ws/b`));
    expect(w.pages.length).toBeGreaterThan(before);
    expect(w.pages.at(-1)).toEqual({ kind: 'programme', slug: 'slug-a', name: 'Slug a' });
    // Back to an address whose listing the visit already holds: the answer may never pass through null on the way.
    act(() => { navigate(LIST); });
    await waitFor(() => expect(ats.at(-1)).toBe(LIST));
    expect(w.pages.at(-1)).toEqual({ kind: 'programme', slug: 'slug-a', name: 'Slug a' });
  });
});
