// Docs, the seventh section `programs` (a programme's documents, build 1, Task 1.3 and Task 1.7): the Docs screen over a seven-section
// tree lists the `programmes` row, opens a ledger and a task note under it, and offers NO Comment on either, while a spec of the same
// file shape does (the control). The Comment offer is asked of the opened file's own section: `DocCommentsMount` passes
// `docSectionTakesComments(file.pin.section)` to `commentOffer`, so the "no Comment on a ledger" cases go through the mount, not through
// `commentOffer`'s unit alone (the unit is `docs-comments-words.test.ts`'s). The session drawer mounts the same `DocsScreen`, hence the
// same `DocsHead` and the same `DocCommentsMount`, so its cases are the same pair over `DocsDrawer`. Placeholders only: project
// `project-a`, programme `programme-a`.
//
// Mutation row W95-M18 (the mount passes `sectionTakesComments: true` in place of the predicate's answer): the Comment cases below
// ("no Comment" on a ledger and on a task note, in the page and in the drawer) go red; the control cases stay green.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DocPin, DocsTreeOk } from '../../shared/docs';
import { DocsScreen } from '../src/screens/DocsScreen';
import { DocsDrawer, type DocsDrawerTestSeam } from '../src/docs/DocsDrawer';
import { DOCS_HEAD_TEXT } from '../src/docs/docsText';
import { COMMENT_TEXT } from '../src/docs/comments/commentWords';
import type { DocsFileAnswer, DocsLoaders } from '../src/docs/failures';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount } from '../src/docs/reader/bridge';
import type { ReaderRenderOutcome } from '../src/lib/readerRenderJob';
import { api } from '../src/lib/api';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { navigate, useLocation } from '../src/lib/router';
import { entry, failedAnswer, fakeLoaders, fileResponse, okTree, treeOk, type FakeLoaders } from './docsFixtures';

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

/** matchMedia at `width`: a min-width or max-width query answered as an engine at that width answers it (the desk head's form). */
function atWidth(width: number): void {
  vi.stubGlobal('matchMedia', (q: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(q);
    const max = /max-width:\s*([\d.]+)px/.exec(q);
    const matches = q === '(pointer: coarse)' ? false
      : (min === null || width >= Number(min[1])) && (max === null || width <= Number(max[1])) && (min !== null || max !== null);
    return {
      matches, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    };
  });
}

beforeEach(() => {
  atWidth(1280);
  vi.spyOn(api, 'docCommentDestination').mockResolvedValue({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } } as never);
  vi.spyOn(api, 'docComments').mockResolvedValue({ ok: true, value: { ok: true, comments: [], more: false } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

const LEDGER = '# Programme A\n\n## Goals\n\nA ledger.\n';
const NOTE = '# A task note\n\n## Result\n\nA note.\n';
const SPEC = '# A spec\n\n## Goals\n\nA spec.\n';

/** A seven-section tree over `project-a`: a ledger and a task note under `programs`, and one spec. */
function sevenTree(): DocsTreeOk {
  return {
    ...treeOk({
      entries: [
        entry('programs', 'programme-a.md'),
        entry('programs', 'programme-a/note.md'),
        entry('specs', 'a.md'),
      ],
    }),
    project: 'project-a',
  };
}

const TEXTS: Record<string, string> = {
  'programs/programme-a.md': LEDGER,
  'programs/programme-a/note.md': NOTE,
  'specs/a.md': SPEC,
};

function fileAs(section: string, path: string, text: string): DocsFileAnswer {
  const r = fileResponse(text);
  return { s: 'ok', value: { ...r, contentClass: 'markdown', show: { ...r.show, section: section as never, path, size: text.length } } };
}

/** Loaders over `sevenTree`, whose file loader answers each document by its own section and path. */
function loaders(): FakeLoaders {
  const f = fakeLoaders({ tree: okTree(sevenTree()) });
  f.file.mockImplementation(async (_project: string, pin: DocPin) => {
    const text = TEXTS[`${pin.section}/${pin.path}`];
    return text === undefined ? failedAnswer('absent-path') : fileAs(pin.section, pin.path, text);
  });
  return f;
}

const RENDERED: ReaderRenderOutcome = {
  kind: 'rendered',
  result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: null, frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
  mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
  images: [],
  imagesTruncated: false,
};

/** A `ReaderDeps` whose mount reports ready: with it the screen shows a Markdown file through the library reader, which is the body
 *  `commentOffer` asks for (`ReaderFrame` publishes the reader body). Without one the page shows the plain Markdown view. */
function readerSpy(): ReaderDeps {
  const handle = { destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), closeOverlay: vi.fn(), seed: { hosted: false as const }, follow: vi.fn() };
  return {
    render: vi.fn<ReaderDeps['render']>(async () => RENDERED),
    mount: vi.fn<ReaderDeps['mount']>(async (_el, input) => { input.onReady(); return handle as unknown as ReaderMount; }),
    images: vi.fn<ReaderDeps['images']>(async () => ({ urls: {}, drafts: 0, auth: 0 })),
  };
}

function Routed(p: { readonly loaders: DocsLoaders; readonly reader: ReaderDeps | null }): ReactNode {
  const { path, search } = useLocation();
  return <DocsScreen path={path} search={search} loaders={p.loaders} parser={parser} reader={p.reader} />;
}

function open(url: string, f: FakeLoaders = loaders(), reader: ReaderDeps | null = null): FakeLoaders {
  navigate(url);
  render(<Routed loaders={f.loaders} reader={reader} />);
  return f;
}

/** Waits until the reader has mounted the document (the head then holds the reader body). */
async function readerShown(reader: ReaderDeps): Promise<void> {
  await waitFor(() => expect(reader.mount).toHaveBeenCalled());
  await settle();
}

const rowNames = (root: string): (string | null | undefined)[] =>
  [...document.querySelectorAll(`${root} .docs-row-name`)].map((r) => r.textContent);

const crumbs = (): string[] =>
  [...document.querySelectorAll('nav.docs-crumbs li')].map((li) => li.textContent ?? '');

const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

describe('the seven-section tree on the project page and the programmes directory', () => {
  it('the project page lists the programmes row, last, with the section path', async () => {
    open('/docs/project-a');
    await screen.findByText('programmes', { selector: '.docs-row-name' });
    const rows = [...document.querySelectorAll('.docs-project > .docs-rows > li > .docs-row')];
    expect(rows.map((r) => r.querySelector('.docs-row-name')?.textContent))
      .toEqual(['specs', 'plans', 'design', 'conventions', 'vision', 'promise', 'programmes']);
    expect(rows.at(-1)).toHaveTextContent('docs/superpowers/programs');
  });

  it("the programmes directory page lists the ledger `programme-a.md` and the folder `programme-a/`", async () => {
    open('/docs/project-a/programs');
    await screen.findByText('programme-a/', { selector: '.docs-row-name' });
    // The listing draws a file under its humanized name ("programme a") with the file name in the row's title; a folder keeps
    // its own name and a trailing slash.
    const rows = [...document.querySelectorAll<HTMLElement>('.docs-listing .docs-row')];
    expect(rows.map((r) => r.getAttribute('title'))).toContain('programme-a.md');
    expect(rowNames('.docs-listing')).toContain('programme-a/');
    expect(rows).toHaveLength(2);
    // Nothing from the specs section is listed here.
    expect(rows.map((r) => r.getAttribute('title'))).not.toContain('a.md');
  });
});

describe('a ledger and a task note open under programs', () => {
  it('/docs/project-a/programs/programme-a.md opens the ledger, with the crumbs Docs, project-a, programmes, programme-a.md', async () => {
    const f = open('/docs/project-a/programs/programme-a.md');
    expect(await screen.findByText('A ledger.')).toBeInTheDocument();
    await waitFor(() => expect(crumbs()).toEqual(['Docs', 'project-a', 'programmes', 'programme-a.md']));
    expect(f.file).toHaveBeenCalled();
    expect(f.file.mock.calls[0]![1]).toMatchObject({ section: 'programs', path: 'programme-a.md' });
  });

  it('/docs/project-a/programs/programme-a/note.md opens the task note', async () => {
    const f = open('/docs/project-a/programs/programme-a/note.md');
    expect(await screen.findByText('A note.')).toBeInTheDocument();
    expect(f.file.mock.calls[0]![1]).toMatchObject({ section: 'programs', path: 'programme-a/note.md' });
    await waitFor(() => expect(crumbs().slice(0, 3)).toEqual(['Docs', 'project-a', 'programmes']));
    expect(crumbs().at(-1)).toBe('note.md');
  });
});

/** The head's Page details panel, opened (the Comment mount asks and draws only once it is open). */
async function openDetails(): Promise<HTMLElement> {
  await act(async () => { fireEvent.click(await screen.findByRole('button', { name: DOCS_HEAD_TEXT.more })); });
  await settle();
  return document.querySelector<HTMLElement>('header.docs-head .docs-more-panel')!;
}
const commentButtons = (): HTMLElement[] => screen.queryAllByRole('button', { name: new RegExp(`^${COMMENT_TEXT.action}`), hidden: true });

describe('the Comment action is the offer of a section that takes comments (the page)', () => {
  it('a specs page of this file shape offers Comment, in the open Page details (the control)', async () => {
    const reader = readerSpy();
    open('/docs/project-a/specs/a.md', loaders(), reader);
    await readerShown(reader);
    const panel = await openDetails();
    const comment = await within(panel).findByRole('button', { name: COMMENT_TEXT.action });
    expect(comment).toBeEnabled();
    expect(api.docCommentDestination).toHaveBeenCalledTimes(1);
  });

  it('the ledger page offers no Comment, and asks nobody who receives comments', async () => {
    const reader = readerSpy();
    open('/docs/project-a/programs/programme-a.md', loaders(), reader);
    await readerShown(reader);
    const panel = await openDetails();
    expect(panel).not.toBeNull();
    expect(commentButtons()).toHaveLength(0);
    expect(api.docCommentDestination).not.toHaveBeenCalled();
    expect(api.docComments).not.toHaveBeenCalled();
  });

  it('a task note page offers no Comment either', async () => {
    const reader = readerSpy();
    open('/docs/project-a/programs/programme-a/note.md', loaders(), reader);
    await readerShown(reader);
    await openDetails();
    expect(commentButtons()).toHaveLength(0);
    expect(api.docCommentDestination).not.toHaveBeenCalled();
  });

  it('the ledger page and the spec page differ only in the Comment: the control and the case are one page shape', async () => {
    // Same document text under both sections: the offer is the section's, not the text's.
    TEXTS['programs/programme-a.md'] = SPEC;
    try {
      const reader = readerSpy();
      open('/docs/project-a/programs/programme-a.md', loaders(), reader);
      await readerShown(reader);
      await openDetails();
      expect(commentButtons()).toHaveLength(0);
    } finally {
      TEXTS['programs/programme-a.md'] = LEDGER;
    }
  });
});

// The session drawer mounts the same `DocsScreen` (`DocsDrawer`, `surface="drawer"`), so the same head and the same `DocCommentsMount`.
describe('the Comment action in the session drawer', () => {
  function drawerAt(href: string, f: FakeLoaders, reader: ReaderDeps): void {
    const seam: DocsDrawerTestSeam = { loaders: f.loaders, parser, reader };
    render(<DocsDrawer open={{ token: 't1', href, opener: null }} suspended={false} onClose={() => {}} onLeave={() => {}} fallbackFocus={() => null} testSeam={seam} />);
  }

  it('a spec opened in the drawer offers Comment (the control)', async () => {
    const reader = readerSpy();
    drawerAt('/docs/project-a/specs/a.md', loaders(), reader);
    await readerShown(reader);
    const panel = await openDetails();
    expect(await within(panel).findByRole('button', { name: COMMENT_TEXT.action })).toBeEnabled();
  });

  it('the ledger opened in the drawer offers no Comment', async () => {
    const reader = readerSpy();
    drawerAt('/docs/project-a/programs/programme-a.md', loaders(), reader);
    await readerShown(reader);
    await openDetails();
    expect(commentButtons()).toHaveLength(0);
    expect(api.docCommentDestination).not.toHaveBeenCalled();
  });
});
