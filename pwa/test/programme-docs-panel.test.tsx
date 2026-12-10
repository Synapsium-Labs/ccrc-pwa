// Desktop polish wave 239: the programme screen's key documents panel (`ledgers/ProgrammeDocsPanel.tsx`): the read hook and
// the panel it draws. The read is the Docs reader's programme read through its own client, handed in here as a stub; the shaping
// is the reader's helper, run for real. Placeholders only: projects `project-a` and `project-b`, programme `prog-a`.
//
// Mutation table (each break alone, measured red; counts in the task note):
//   Q1 the panel starts open: "folded by default"
//   Q2 the panel keeps its own fold memory, not the Work map's: "the fold is remembered in the Work map's memory"
//   Q3 the hook re-reads on every render: "one read on mount"
//   Q4 the hook ignores the epoch: "again on a new epoch"
//   Q5 the hook does not ask again on elsewhere: "asks again once"
//   Q6 the hook asks a third time: "never a third read"
//   Q7 a client case is drawn as the empty state: "a client case is never drawn empty"
//   Q8 a row with no address is drawn as a link: "a null address is a plain row"
//   Q9 the links bypass the screen's Docs navigation: "a plain click opens through the drawer opener"
//   Q10 the hook draws an answer held for another programme: "an answer for another programme is never drawn under this one"
//   Q11 the hook reads with no project: "asks nothing until the runs are heard, then nothing with no project to ask in"
//   Fix round 1 (review 5169):
//   Q12 the held answer keyed by the programme alone, not its project (F3): "an answer held for one project is never drawn
//       under another"
//   Q13 the helper's shaping outside the guarded path (A2): "an ok answer the helper cannot shape reads as failed"
//   Q14 the ask-again sent without the live check (A3): "no ask-again after cleanup"
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import {
  DOC_SECTION_SLUGS, DOC_SECTION_WORDS, type DocsFailureBody, type DocsProgrammeEntry, type DocsProgrammeOk, type DocsProgrammeResponse,
} from '../../shared/docs';
import type { DocsProgrammeAnswer } from '../src/docs/failures';
import { ProgrammeDocsPanel, useProgrammeKeyDocs, type KeyDocsReader } from '../src/ledgers/ProgrammeDocsPanel';
import { FOLDS_KEY, foldsFor, rememberFold } from '../src/ledgers/workTreeFolds';
import type { KeyDocsRead } from '../src/ledgers/programmeDocsWords';
import { DocsDrawerOpenerContext } from '../src/session/docsDrawerOpener';

const COMMIT = 'a'.repeat(40);
const pe = (over: Partial<DocsProgrammeEntry> = {}): DocsProgrammeEntry => ({
  section: 'specs', path: '2026-12-01-prog-a-design.md', title: null, titleFrom: 'file', key: true, keyRank: 1,
  where: { word: 'default' }, onDefault: 'yes', ...over,
});
function ok(entries: readonly DocsProgrammeEntry[], over: Partial<DocsProgrammeOk> = {}): DocsProgrammeAnswer {
  const groups = [...DOC_SECTION_SLUGS]
    .sort((a, b) => DOC_SECTION_WORDS[a].groupRank - DOC_SECTION_WORDS[b].groupRank)
    .map((s) => ({ group: DOC_SECTION_WORDS[s].listGroup, entries: entries.filter((e) => e.section === s) }))
    .filter((g) => g.entries.length > 0);
  const programme: DocsProgrammeOk = {
    project: 'project-a', slug: 'prog-a', facts: 'not-asked',
    ledger: { path: 'prog-a.md', served: 'refs/remotes/origin/main', commit: COMMIT, draft: false, onDefault: 'yes' },
    keyFrom: 'heading', pin: 'not-needed', groups, count: 9, listed: 9,
    bounded: { references: false, entries: false, lookups: 0 }, dropped: {}, ...over,
  };
  const value: DocsProgrammeResponse = { ok: true, programme, cacheAgeMs: null };
  return { s: 'ok', value };
}
const failed = (body: Omit<DocsFailureBody, 'ok'>): DocsProgrammeAnswer => ({ s: 'failed', body: { ok: false, ...body } as DocsFailureBody });

const SPEC = pe();
const PLAN = pe({ section: 'plans', path: '2026-12-02-prog-a.md', keyRank: 2 });
const GONE = pe({ path: '2026-11-01-gone-design.md', keyRank: 3, where: { word: 'nowhere' } });

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the read hook', () => {
  const hook = (reader: KeyDocsReader, init: { project: string | null; ready?: boolean; epoch?: number; slug?: string }) =>
    renderHook((p: { project: string | null; ready: boolean; epoch: number; slug: string }) => useProgrammeKeyDocs({ ...p, reader }), {
      initialProps: { ready: true, epoch: 0, slug: 'prog-a', ...init },
    });

  it('reads once on mount, in the project given, at the default view; re-renders read nothing', async () => {
    const reader = vi.fn<KeyDocsReader>(async () => ok([SPEC]));
    const { result, rerender } = hook(reader, { project: 'project-a' });
    expect(result.current.s).toBe('reading');
    await waitFor(() => expect(result.current.s).toBe('shown'));
    rerender({ project: 'project-a', ready: true, epoch: 0, slug: 'prog-a' });
    rerender({ project: 'project-a', ready: true, epoch: 0, slug: 'prog-a' });
    expect(reader).toHaveBeenCalledTimes(1);
    expect(reader).toHaveBeenCalledWith('project-a', 'prog-a');
  });

  it('reads again on a new epoch (the screen\'s Refresh), keeping the last answer drawn until the new one arrives', async () => {
    let release: (a: DocsProgrammeAnswer) => void = () => {};
    const reader = vi.fn<KeyDocsReader>(async () => ok([SPEC]));
    const { result, rerender } = hook(reader, { project: 'project-a' });
    await waitFor(() => expect(result.current.s).toBe('shown'));
    reader.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    rerender({ project: 'project-a', ready: true, epoch: 1, slug: 'prog-a' });
    expect(reader).toHaveBeenCalledTimes(2);
    expect(result.current.s).toBe('shown');
    await act(async () => { release(failed({ failure: 'link-failed' })); });
    expect(result.current).toEqual({ s: 'failed', word: 'link-failed' });
  });

  it('asks again once on programme-elsewhere that names a project, in that project, and shows the second answer', async () => {
    const reader = vi.fn<KeyDocsReader>(async (project) =>
      project === 'project-a' ? failed({ failure: 'programme-elsewhere', project: 'project-b' }) : ok([SPEC], { project: 'project-b' }));
    const { result } = hook(reader, { project: 'project-a' });
    await waitFor(() => expect(result.current.s).toBe('shown'));
    expect(reader.mock.calls).toEqual([['project-a', 'prog-a'], ['project-b', 'prog-a']]);
  });

  it('never a third read: a second elsewhere is shown as failed', async () => {
    const reader = vi.fn<KeyDocsReader>(async (project) =>
      failed({ failure: 'programme-elsewhere', project: project === 'project-a' ? 'project-b' : 'project-c' }));
    const { result } = hook(reader, { project: 'project-a' });
    await waitFor(() => expect(result.current).toEqual({ s: 'failed', word: 'programme-elsewhere' }));
    await act(async () => { await Promise.resolve(); });
    expect(reader).toHaveBeenCalledTimes(2);
  });

  it('an elsewhere that names no project is shown as failed, never asked again', async () => {
    const reader = vi.fn<KeyDocsReader>(async () => failed({ failure: 'programme-elsewhere' }));
    const { result } = hook(reader, { project: 'project-a' });
    await waitFor(() => expect(result.current).toEqual({ s: 'failed', word: 'programme-elsewhere' }));
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('a client case reads as its word, never as an empty list', async () => {
    const cases: readonly (readonly [DocsProgrammeAnswer, string])[] = [
      [{ s: 'auth' }, 'unauthenticated'], [{ s: 'unreachable' }, 'link-failed'],
      [{ s: 'no-docs-route' }, 'no-programme-route'], [{ s: 'unexpected-response', status: 200, contentType: 'text/html' }, 'malformed-answer'],
    ];
    for (const [answer, word] of cases) {
      const { result, unmount } = hook(async () => answer, { project: 'project-a' });
      await waitFor(() => expect(result.current, word).toEqual({ s: 'failed', word }));
      unmount();
    }
  });

  it('asks nothing until the runs are heard, then nothing with no project to ask in', () => {
    const reader = vi.fn<KeyDocsReader>(async () => ok([SPEC]));
    const { result, rerender } = hook(reader, { project: null, ready: false });
    expect(result.current.s).toBe('reading');
    rerender({ project: null, ready: true, epoch: 0, slug: 'prog-a' });
    expect(result.current.s).toBe('no-project');
    expect(reader).not.toHaveBeenCalled();
  });

  it('a reader that throws is a failed read, not a crash', async () => {
    const { result } = hook(async () => { throw new TypeError('offline'); }, { project: 'project-a' });
    await waitFor(() => expect(result.current).toEqual({ s: 'failed', word: 'link-failed' }));
  });

  it('an answer for another programme is never drawn under this one', async () => {
    const releases: ((a: DocsProgrammeAnswer) => void)[] = [];
    const reader = vi.fn<KeyDocsReader>(() => new Promise((r) => { releases.push(r); }));
    const { result, rerender } = hook(reader, { project: 'project-a' });
    rerender({ project: 'project-a', ready: true, epoch: 0, slug: 'prog-b' });
    expect(reader.mock.calls).toEqual([['project-a', 'prog-a'], ['project-a', 'prog-b']]);
    // A late answer for the programme left behind is dropped.
    await act(async () => { releases[0]!(ok([SPEC])); });
    expect(result.current.s).toBe('reading');
    // And an answer held for one programme is not drawn under the next while the next is read.
    await act(async () => { releases[1]!(ok([SPEC])); });
    expect(result.current.s).toBe('shown');
    rerender({ project: 'project-a', ready: true, epoch: 0, slug: 'prog-c' });
    expect(result.current.s).toBe('reading');
  });

  it('an answer held for one project is never drawn under another: a change of project reads, and says reading meanwhile', async () => {
    const releases: ((a: DocsProgrammeAnswer) => void)[] = [];
    const reader = vi.fn<KeyDocsReader>(() => new Promise((r) => { releases.push(r); }));
    const { result, rerender } = hook(reader, { project: 'project-a' });
    await act(async () => { releases[0]!(ok([SPEC])); });
    expect(result.current.s).toBe('shown');
    // The home project is heard after the coordinator's: the same programme, another project.
    rerender({ project: 'project-b', ready: true, epoch: 0, slug: 'prog-a' });
    expect(reader.mock.calls).toEqual([['project-a', 'prog-a'], ['project-b', 'prog-a']]);
    expect(result.current.s).toBe('reading');
    await act(async () => { releases[1]!(failed({ failure: 'no-ledger' })); });
    expect(result.current).toEqual({ s: 'failed', word: 'no-ledger' });
  });

  it('an ok answer the helper cannot shape reads as failed, never as reading for good', async () => {
    const malformed = { s: 'ok', value: { ok: true, programme: null, cacheAgeMs: null } } as unknown as DocsProgrammeAnswer;
    const { result } = hook(async () => malformed, { project: 'project-a' });
    await waitFor(() => expect(result.current).toEqual({ s: 'failed', word: 'malformed-answer' }));
  });

  it('no ask-again after cleanup: an unmounted panel, or one moved to another programme, sends no second request', async () => {
    const elsewhere = failed({ failure: 'programme-elsewhere', project: 'project-b' });
    // Unmounted while the first answer is in flight.
    let release: (a: DocsProgrammeAnswer) => void = () => {};
    const gone = vi.fn<KeyDocsReader>(() => new Promise((r) => { release = r; }));
    const first = hook(gone, { project: 'project-a' });
    first.unmount();
    await act(async () => { release(elsewhere); });
    expect(gone.mock.calls).toEqual([['project-a', 'prog-a']]);
    // Moved to another programme while the first answer is in flight: that programme's read only.
    const releases: ((a: DocsProgrammeAnswer) => void)[] = [];
    const moved = vi.fn<KeyDocsReader>(() => new Promise((r) => { releases.push(r); }));
    const { rerender } = hook(moved, { project: 'project-a' });
    rerender({ project: 'project-a', ready: true, epoch: 0, slug: 'prog-b' });
    await act(async () => { releases[0]!(elsewhere); });
    expect(moved.mock.calls).toEqual([['project-a', 'prog-a'], ['project-a', 'prog-b']]);
  });
});

describe('the panel', () => {
  const shownOf = async (answer: DocsProgrammeAnswer): Promise<KeyDocsRead> => {
    const { result, unmount } = renderHook(() => useProgrammeKeyDocs({ slug: 'prog-a', project: 'project-a', ready: true, epoch: 0, reader: async () => answer }));
    await waitFor(() => expect(result.current.s).not.toBe('reading'));
    const read = result.current;
    unmount();
    return read;
  };
  const head = (): HTMLElement => screen.getByRole('button', { name: /Documents/ });

  it('is folded by default, its head naming the panel and the count of the programme\'s documents', async () => {
    render(<ProgrammeDocsPanel slug="prog-a" read={await shownOf(ok([SPEC, PLAN]))} />);
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(head().textContent).toContain('Documents');
    expect(head().textContent).toContain('9 documents');
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('open: the key documents under their group words, each a link into the Docs reader, then See all', async () => {
    render(<ProgrammeDocsPanel slug="prog-a" read={await shownOf(ok([SPEC, PLAN, GONE]))} />);
    fireEvent.click(head());
    expect(head().getAttribute('aria-expanded')).toBe('true');
    const region = document.getElementById(head().getAttribute('aria-controls')!)!;
    const groups = [...region.querySelectorAll('[data-group]')].map((g) => g.getAttribute('data-group'));
    expect(groups).toEqual(['Specs', 'Plans']);
    const links = within(region).getAllByRole('link');
    expect(links.map((l) => [l.textContent, l.getAttribute('href')])).toEqual([
      ['prog a design', '/docs/project-a/specs/2026-12-01-prog-a-design.md'],
      ['prog a', '/docs/project-a/plans/2026-12-02-prog-a.md'],
      ['See all 9 documents', '/docs/project-a/programs/prog-a/'],
    ]);
  });

  it('a key document with no address is a plain row, with its reason, not a link', async () => {
    render(<ProgrammeDocsPanel slug="prog-a" read={await shownOf(ok([GONE]))} />);
    fireEvent.click(head());
    const row = document.querySelector('[data-doc="specs/2026-11-01-gone-design.md"]')!;
    expect(within(row as HTMLElement).queryByRole('link')).toBeNull();
    expect(row.textContent).toContain('gone design');
    expect(row.textContent).toContain('Not on any branch');
  });

  it('empty keys under a heading are the empty state, with See all', async () => {
    render(<ProgrammeDocsPanel slug="prog-a" read={await shownOf(ok([pe({ key: false, keyRank: null })], { keyFrom: 'heading' }))} />);
    fireEvent.click(head());
    expect(screen.getByText('No document is marked as key for this programme.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See all 9 documents' })).toBeTruthy();
  });

  it('a client case is never drawn empty: it says it was not read, and offers no See all', async () => {
    render(<ProgrammeDocsPanel slug="prog-a" read={await shownOf({ s: 'unreachable' })} />);
    expect(head().textContent).toContain('not read');
    fireEvent.click(head());
    expect(screen.getByText('The server could not be reached, so the documents are not shown.')).toBeTruthy();
    expect(screen.queryByText('No document is marked as key for this programme.')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('the fold is remembered per programme in the Work map\'s own fold memory, and read back', async () => {
    const read = await shownOf(ok([SPEC]));
    const { unmount } = render(<ProgrammeDocsPanel slug="prog-a" read={read} />);
    fireEvent.click(head());
    expect(Object.keys(localStorage)).toEqual([FOLDS_KEY]);
    expect(foldsFor('prog-a').get('panel:documents')).toBe(true);
    expect(foldsFor('prog-b').size).toBe(0);
    unmount();
    render(<ProgrammeDocsPanel slug="prog-a" read={read} />);
    expect(head().getAttribute('aria-expanded')).toBe('true');
    cleanup();
    rememberFold('prog-b', 'panel:documents', false);
    render(<ProgrammeDocsPanel slug="prog-b" read={read} />);
    expect(head().getAttribute('aria-expanded')).toBe('false');
  });

  it('a plain click on a document opens through the screen\'s Docs navigation (the drawer opener); a modified click is the browser\'s', async () => {
    const opener = vi.fn();
    render(<DocsDrawerOpenerContext value={opener}><ProgrammeDocsPanel slug="prog-a" read={await shownOf(ok([SPEC]))} /></DocsDrawerOpenerContext>);
    fireEvent.click(head());
    const link = screen.getByRole('link', { name: 'prog a design' });
    fireEvent.click(link);
    expect(opener).toHaveBeenCalledWith('/docs/project-a/specs/2026-12-01-prog-a-design.md', link);
    fireEvent.click(link, { ctrlKey: true });
    expect(opener).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('link', { name: 'See all 9 documents' }));
    expect(opener).toHaveBeenLastCalledWith('/docs/project-a/programs/prog-a/', expect.anything());
  });
});
