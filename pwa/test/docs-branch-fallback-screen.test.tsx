// Native Docs reader wave 88, Steps B6 and B7: the screen's act on `branchFallback` (spec 2026-12-02 section 2.3). A page the
// default view's listing lacks, or a ref view whose branch is gone, asks `where` once per page key and then opens the branch
// that has it by REPLACE (never a push), with a banner; a failed or unsupported ask adds a line under today's view. Every test
// injects its loaders, `where` included. Placeholders only (`project-a`, `ws/a`, `ws/b`, `branch-a`).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DOCS_WHERE_MAX_LISTED, type DocsWhereCarrier, type DocsWhereOk } from '../../shared/docs';
import type { DocsSettingsResponse } from '../../shared/docsTracker';
import { DocsScreen } from '../src/screens/DocsScreen';
import type { DocsAnswer, DocsLoaders, DocsWhereAnswer, DocsWhereLoader } from '../src/docs/failures';
import { DOCS_VIEW_TEXT, fillSentence, shortCommit } from '../src/docs/docsText';
import { clearAuthLost, raiseAuthLost } from '../src/lib/auth';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { navigate, useLocation } from '../src/lib/router';
import { COMMIT_A, entry, failedAnswer, fakeLoaders, okTree, treeOk, type FakeLoaders } from './docsFixtures';

const parser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');
const SHA = 'c'.repeat(40);
const NAME = 'x-design.md';
const SPEC = `/docs/project-a/specs/${NAME}`;
const here = (): string => location.pathname + location.search;

const LACKING = okTree(treeOk({ entries: [entry('specs', 'a.md')] }));
const HAVING = okTree(treeOk({ entries: [entry('specs', NAME)] }));
const SETTINGS = vi.fn(async (): Promise<DocsAnswer<DocsSettingsResponse>> =>
  ({ s: 'ok', value: { ok: true, settings: { rules: [], defaultBranches: {} } } }));

function Routed(p: { readonly loaders: DocsLoaders & DocsWhereLoader; readonly readSettings?: typeof SETTINGS }): ReactNode {
  const { path, search } = useLocation();
  return <DocsScreen path={path} search={search} loaders={p.loaders} parser={parser} readSettings={p.readSettings ?? SETTINGS} />;
}

function carrier(name: string): DocsWhereCarrier {
  return { name, served: `refs/heads/${name}`, commit: SHA, tip: 200, touched: 100 };
}
function answer(over: Partial<DocsWhereOk> = {}): DocsWhereAnswer {
  const where: DocsWhereOk = {
    v: 1, verb: 'docs-where', ok: true, elapsedMs: 5, project: 'project-a', section: 'specs', path: NAME,
    default: { served: 'refs/remotes/origin/main', commit: SHA, carries: false }, carriers: [], skipped: null,
    counts: { refs: 3, checked: 3, unaddressable: 0, sides: 0, touched: 0 }, bounded: false, ...over,
  };
  return { s: 'ok', value: { ok: true, where, cacheAgeMs: null } };
}

interface World extends FakeLoaders { readonly where: ReturnType<typeof vi.fn<DocsWhereLoader['where']>>; readonly all: DocsLoaders & DocsWhereLoader }
/** `listing` answers a tree by ref name (`null`: the default view); an unnamed ref is `unresolved-ref`. */
function world(listing: Record<string, ReturnType<typeof okTree> | ReturnType<typeof failedAnswer>>, where: DocsWhereAnswer): World {
  const f = fakeLoaders();
  f.tree.mockImplementation(async (_p, ref) => (listing[ref === null ? 'default' : ref.kind === 'bare' ? ref.name : '?'] ?? failedAnswer('unresolved-ref')) as never);
  const w = vi.fn<DocsWhereLoader['where']>(async () => where);
  return { ...f, where: w, all: { ...f.loaders, where: w } };
}
/** Opens `url` and answers the history length once the address is in place, so a later change is the screen's own. */
function open(url: string, w: World, readSettings?: typeof SETTINGS): number {
  navigate(url);
  const length = history.length;
  render(<Routed loaders={w.all} readSettings={readSettings} />);
  return length;
}
const banner = (): string | null => document.querySelector('.docs-redirect-note')?.textContent ?? null;

beforeEach(() => { history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); });

describe('A1: the operator case', () => {
  it('a default-view link to a spec only ws/a has opens ?ref=ws/a with the banner and no Also on', async () => {
    const w = world({ default: LACKING, 'ws/a': HAVING }, answer({ carriers: [carrier('ws/a')] }));
    const before = open(SPEC, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    expect(history.length).toBe(before);
    await waitFor(() => expect(banner()).toBe('This page is not on the default branch yet. Shown from ws/a.'));
    expect(document.querySelector('.docs-redirect-note a')).toBeNull();
    expect(w.where).toHaveBeenCalledTimes(1);
    expect(w.where).toHaveBeenCalledWith('project-a', 'specs', NAME);
  });
});

describe('case 1: the best carrier, by replace', () => {
  it('opens the first carrier with a replace, the banner and the other carriers as links', async () => {
    const w = world({ default: LACKING, 'ws/b': HAVING }, answer({ carriers: [carrier('ws/b'), carrier('ws/a')] }));
    const before = open(SPEC, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/b`));
    expect(history.length).toBe(before); // W88-M10: a push would add an entry
    await waitFor(() => expect(banner()).toContain('Shown from ws/b.'));
    expect(banner()).toContain('Also on:');
    const links = [...document.querySelectorAll('.docs-redirect-note a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['ws/a', `${SPEC}?ref=ws/a`]]);
  });

  it('the other carriers are separated by a comma and a space', async () => {
    const w = world({ default: LACKING, 'ws/b': HAVING }, answer({ carriers: [carrier('ws/b'), carrier('ws/a'), carrier('ws/c')] }));
    open(SPEC, w);
    await waitFor(() => expect(banner()).toContain('Also on: ws/a, ws/c'));
  });

  const many = (n: number): DocsWhereCarrier[] => Array.from({ length: n }, (_, i) => carrier(`ws/n${i}`));
  it('an answer listing the cap says Docs lists at most that many', async () => {
    const w = world({ default: LACKING, 'ws/n0': HAVING }, answer({ carriers: many(DOCS_WHERE_MAX_LISTED) }));
    open(SPEC, w);
    await waitFor(() => expect(banner()).toContain('Also on:'));
    expect(banner()).toContain(`Docs lists at most ${DOCS_WHERE_MAX_LISTED} branches.`);
  });

  it('one under the cap says nothing of a cap', async () => {
    const w = world({ default: LACKING, 'ws/n0': HAVING }, answer({ carriers: many(DOCS_WHERE_MAX_LISTED - 1) }));
    open(SPEC, w);
    await waitFor(() => expect(banner()).toContain('Also on:'));
    expect(banner()).not.toContain('Docs lists at most');
  });

  it('a carrier whose name fails the bare-ref rule is shown as text, never as a link or as HTML', async () => {
    const w = world({ default: LACKING, 'ws/a': HAVING },
      answer({ carriers: [carrier('ws/a'), carrier('<b>x</b> y')] }));
    open(SPEC, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    await waitFor(() => expect(banner()).toContain('Also on:'));
    expect(document.querySelector('.docs-redirect-note')?.querySelector('b')).toBeNull();
    expect(document.querySelector('.docs-redirect-note a')).toBeNull();
    expect(banner()).toContain('<b>x</b> y');
  });

  it('the fragment and the explicit place follow the redirect', async () => {
    const w = world({ default: LACKING, 'ws/a': HAVING }, answer({ carriers: [carrier('ws/a')] }));
    open(`${SPEC}#part`, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    expect(location.hash).toBe('#part');
    const href = (await screen.findByRole('link', { name: /Open in browser/ })).getAttribute('href');
    expect(href).toContain(`${SPEC}?ref=ws/a`);
    expect(href).toContain('#part');
  });
});

describe('case 2: a branch that is gone', () => {
  it('opens the default view when it carries the page, with the gone banner', async () => {
    const w = world({ default: HAVING }, answer({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: null, skipped: 'default-carries' }));
    const before = open(`${SPEC}?ref=branch-a`, w);
    await waitFor(() => expect(here()).toBe(SPEC));
    expect(history.length).toBe(before);
    await waitFor(() => expect(banner()).toBe('Branch branch-a is no longer in the repository. This page is now on the default branch.'));
  });

  it('opens a carrier with the both-things sentence and lists the others', async () => {
    const w = world({ 'ws/b': HAVING }, answer({ carriers: [carrier('ws/b'), carrier('ws/c')] }));
    const before = open(`${SPEC}?ref=branch-a`, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/b`));
    expect(history.length).toBe(before);
    await waitFor(() => expect(banner()).toContain(
      'Branch branch-a is no longer in the repository, and this page is not on the default branch. Shown from ws/b.'));
    expect(document.querySelector('.docs-redirect-note a')?.textContent).toBe('ws/c');
  });
});

describe('review fixes', () => {
  it('F1: a settings read that failed means the Git defaults, so a gone bare ref is still asked about', async () => {
    const w = world({ 'ws/b': HAVING }, answer({ carriers: [carrier('ws/b')] }));
    const failed = vi.fn(async (): Promise<DocsAnswer<DocsSettingsResponse>> => ({ s: 'unreachable' }));
    open(`${SPEC}?ref=branch-a`, w, failed);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/b`));
    expect(failed).toHaveBeenCalled();
    expect(w.where).toHaveBeenCalledTimes(1);
  });

  it('F1: while the settings are still being read nothing is asked', async () => {
    const w = world({}, answer({ carriers: [carrier('ws/b')] }));
    const pending = vi.fn(() => new Promise<DocsAnswer<DocsSettingsResponse>>(() => undefined));
    open(`${SPEC}?ref=branch-a`, w, pending);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(w.where).not.toHaveBeenCalled();
  });

  it('F2: an ask that failed for sign-in is asked again when sign-in comes back', async () => {
    const w = world({ default: LACKING, 'ws/a': HAVING }, { s: 'auth' } as never);
    open(SPEC, w);
    await waitFor(() => expect(w.where).toHaveBeenCalledTimes(1));
    await screen.findByText(/Other branches could not be checked/);
    w.where.mockResolvedValue(answer({ carriers: [carrier('ws/a')] }));
    act(() => { raiseAuthLost('expired'); });
    act(() => { clearAuthLost(); });
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    expect(w.where).toHaveBeenCalledTimes(2);
  });

  it('F4: a landing page whose listing is already held and lacks the page is final: one redirect, one ask', async () => {
    const w = world({ default: LACKING },
      answer({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: null, skipped: 'default-carries' }));
    open('/docs/project-a/specs', w); // the default listing is read and held here
    await waitFor(() => expect(w.tree).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const replaces: string[] = [];
    const real = history.replaceState.bind(history);
    const spy = vi.spyOn(history, 'replaceState').mockImplementation((s, t, u) => { replaces.push(String(u)); real(s, t, u); });
    try {
      act(() => { navigate(`${SPEC}?ref=branch-a`); });
      await waitFor(() => expect(here()).toBe(SPEC));
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    } finally { spy.mockRestore(); }
    expect(here()).toBe(SPEC);
    expect(w.where).toHaveBeenCalledTimes(1);
    expect(replaces.filter((u) => u.startsWith(SPEC))).toHaveLength(1);
  });
});

describe('one redirect, never two', () => {
  it('a default view the fallback landed on, whose listing still lacks the page, asks and redirects no more', async () => {
    const w = world({ default: LACKING },
      answer({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: null, skipped: 'default-carries' }));
    open(`${SPEC}?ref=branch-a`, w);
    await waitFor(() => expect(here()).toBe(SPEC));
    await screen.findByText(fillSentence(DOCS_VIEW_TEXT.missing, { short: shortCommit(COMMIT_A) }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(here()).toBe(SPEC);
    expect(w.where).toHaveBeenCalledTimes(1);
  });

  it('a ref view the fallback landed on, whose listing lacks the page, shows its own not found and asks no more', async () => {
    const w = world({ default: LACKING, 'ws/a': LACKING }, answer({ carriers: [carrier('ws/a')] }));
    open(SPEC, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    await screen.findByText(fillSentence(DOCS_VIEW_TEXT.missing, { short: shortCommit(COMMIT_A) }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(here()).toBe(`${SPEC}?ref=ws/a`);
    expect(w.where).toHaveBeenCalledTimes(1);
  });
});

describe('W90: the page a fallback landed on in this visit lacks the page', () => {
  const MISSING = fillSentence(DOCS_VIEW_TEXT.missing, { short: shortCommit(COMMIT_A) });
  const ON_BRANCH = fillSentence(DOCS_VIEW_TEXT.fallbackLandingBranch, { branch: 'ws/a' });
  const treeAsks = (w: World, name: string | null): number =>
    w.tree.mock.calls.filter(([, ref]) => (name === null ? ref === null : ref?.kind === 'bare' && ref.name === name)).length;

  it('a branch the lookup chose says so, and Retry reads the same address again: no ask, no move, the line again on a second miss', async () => {
    const w = world({ default: LACKING, 'ws/a': LACKING }, answer({ carriers: [carrier('ws/a')] }));
    open(SPEC, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    await screen.findByText(MISSING);
    expect(await screen.findByText(ON_BRANCH)).toBeInTheDocument();
    const before = treeAsks(w, 'ws/a');
    const length = history.length;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(treeAsks(w, 'ws/a')).toBe(before + 1));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    // The same line and Retry after a second miss: nothing counts attempts.
    expect(screen.getByText(ON_BRANCH)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(w.where).toHaveBeenCalledTimes(1);
    expect(here()).toBe(`${SPEC}?ref=ws/a`);
    expect(history.length).toBe(length);
    // A third read that finds the page shows it, and the line goes.
    w.tree.mockImplementation(async (_p, ref) => (ref?.kind === 'bare' && ref.name === 'ws/a' ? HAVING : LACKING) as never);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByText(ON_BRANCH)).toBeNull());
    expect(w.where).toHaveBeenCalledTimes(1);
    expect(here()).toBe(`${SPEC}?ref=ws/a`);
  });

  it('the default view the lookup chose for a gone branch says the page was found on the default branch', async () => {
    const w = world({ default: LACKING },
      answer({ default: { served: 'refs/remotes/origin/main', commit: SHA, carries: true }, carriers: null, skipped: 'default-carries' }));
    open(`${SPEC}?ref=branch-a`, w);
    await waitFor(() => expect(here()).toBe(SPEC));
    await screen.findByText(MISSING);
    expect(await screen.findByText(DOCS_VIEW_TEXT.fallbackLandingDefault)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(w.where).toHaveBeenCalledTimes(1);
  });

  it('R1: the configured default is gone and the Git default lacks the page: the reason, no Retry, nothing asked', async () => {
    const configured = vi.fn(async (): Promise<DocsAnswer<DocsSettingsResponse>> =>
      ({ s: 'ok', value: { ok: true, settings: { rules: [], defaultBranches: { 'project-a': 'branch-a' } } } }));
    const w = world({ default: LACKING }, answer({ carriers: [carrier('ws/a')] }));
    open(`${SPEC}?ref=branch-a`, w, configured);
    await waitFor(() => expect(here()).toBe(SPEC));
    await screen.findByText(MISSING);
    expect(await screen.findByText(fillSentence(DOCS_VIEW_TEXT.fallbackLandingConfiguredGone, { branch: 'branch-a' }))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(w.where).not.toHaveBeenCalled();
    expect(here()).toBe(SPEC);
  });

  it('a ref view opened by hand whose listing lacks the page is today\'s plain not found', async () => {
    const w = world({ default: LACKING, 'ws/a': LACKING }, answer({ carriers: [carrier('ws/a')] }));
    open(`${SPEC}?ref=ws/a`, w);
    await screen.findByText(MISSING);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByText(ON_BRANCH)).toBeNull();
    expect(document.querySelector('.docs-fallback-line')).toBeNull();
    expect(w.where).not.toHaveBeenCalled();
  });

  it('a reload of the landing address, which loses the note, is today\'s plain not found', async () => {
    const w = world({ default: LACKING, 'ws/a': LACKING }, answer({ carriers: [carrier('ws/a')] }));
    open(SPEC, w);
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    expect(await screen.findByText(ON_BRANCH)).toBeInTheDocument();
    cleanup();   // the reload: the same address, a new screen with no note
    render(<Routed loaders={w.all} />);
    await screen.findByText(MISSING);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByText(ON_BRANCH)).toBeNull();
    expect(document.querySelector('.docs-fallback-line')).toBeNull();
    expect(w.where).toHaveBeenCalledTimes(1);
  });
});

describe('the lookup is asked in no other state', () => {
  it.each([
    ['the listing has the page', SPEC, { default: HAVING }],
    ['a ref view whose listing lacks the page', `${SPEC}?ref=ws/a`, { default: LACKING, 'ws/a': LACKING }],
    ['a version page', `${SPEC}?at=${SHA}`, { default: LACKING }],
    ['another tree failure', SPEC, { default: failedAnswer('repo-unreadable') }],
    ['a project page', '/docs/project-a', { default: LACKING }],
    ['a section page', '/docs/project-a/specs', { default: LACKING }],
  ] as const)('%s', async (_what, url, listing) => {
    const w = world(listing as never, answer({ carriers: [carrier('ws/a')] }));
    open(url, w);
    await waitFor(() => expect(w.tree).toHaveBeenCalled());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(w.where).not.toHaveBeenCalled();
    expect(here()).toBe(url);
  });

  it('a loader with no where member asks nothing and shows today\'s view', async () => {
    const f = fakeLoaders({ tree: LACKING });
    navigate(SPEC);
    render(<DocsScreen path={SPEC} search="" loaders={f.loaders} parser={parser} />);
    await screen.findByText(fillSentence(DOCS_VIEW_TEXT.missing, { short: shortCommit(COMMIT_A) }));
    expect(here()).toBe(SPEC);
  });

  it('asks once per page key, however often the screen draws again', async () => {
    const w = world({ default: LACKING }, answer({ carriers: [] }));
    open(SPEC, w);
    await waitFor(() => expect(w.where).toHaveBeenCalledTimes(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(w.where).toHaveBeenCalledTimes(1);
    expect(here()).toBe(SPEC);
    expect(screen.queryByText(/Other branches/)).toBeNull(); // an ok, unbounded, empty answer is plain absence
  });
});

describe('the line under today\'s view', () => {
  const MISSING = fillSentence(DOCS_VIEW_TEXT.missing, { short: shortCommit(COMMIT_A) });

  it('an unsupported box shows not found plus the older-box line', async () => {
    const w = world({ default: LACKING }, failedAnswer('unsupported') as never);
    open(SPEC, w);
    await screen.findByText(MISSING);
    expect(await screen.findByText(
      "Other branches could not be checked: the fleet box's ccd predates this check; roll out a newer release.")).toBeInTheDocument();
    expect(here()).toBe(SPEC);
  });

  it('a failed ask names the failure word\'s sentence, and Retry asks again', async () => {
    const w = world({ default: LACKING, 'ws/a': HAVING }, failedAnswer('git-timeout') as never);
    open(SPEC, w);
    await screen.findByText(MISSING);
    await screen.findByText('Other branches could not be checked: A git command took too long on the fleet box and was stopped.');
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(w.where).toHaveBeenCalledTimes(1); // a failed ask is not retried on its own
    w.where.mockResolvedValue(answer({ carriers: [carrier('ws/a')] }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    expect(w.where).toHaveBeenCalledTimes(2);
  });

  it('a bounded answer that checked fewer refs than it found says how many it checked', async () => {
    const w = world({ default: LACKING }, answer({
      carriers: [], bounded: true, counts: { refs: 5000, checked: 4000, unaddressable: 0, sides: 0, touched: 0 },
    }));
    open(SPEC, w);
    await screen.findByText(MISSING);
    // F6: the count is of refs, so a branch both here and on origin counts twice, and the words say so.
    expect(await screen.findByText(
      "Docs checked the newest 4000 of the repository's 5000 branch refs (a branch both here and on origin counts twice).")).toBeInTheDocument();
  });

  const COUNTS = { refs: 3, checked: 3, unaddressable: 0, sides: 1, touched: 0 };

  it('F2: a shallow repository says Docs cannot compare a branch\'s two copies, and offers no Retry', async () => {
    const w = world({ default: LACKING }, answer({ carriers: [], bounded: true, shallow: true, counts: { ...COUNTS, unmeasured: 1 } }));
    open(SPEC, w);
    await screen.findByText(MISSING);
    expect(await screen.findByText(
      "Other branches could not all be checked: the repository's history is shallow, so Docs cannot compare a branch's two copies, and trying again will not help.",
    )).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('F2: a comparison that did not finish says so, and Retry asks again', async () => {
    const w = world({ default: LACKING, 'ws/a': HAVING }, answer({ carriers: [], bounded: true, counts: { ...COUNTS, unmeasured: 1 } }));
    open(SPEC, w);
    await screen.findByText(MISSING);
    expect(await screen.findByText(
      "Other branches could not all be checked: comparing a branch's two copies did not finish in time.")).toBeInTheDocument();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(w.where).toHaveBeenCalledTimes(1);
    w.where.mockResolvedValue(answer({ carriers: [carrier('ws/a')] }));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(here()).toBe(`${SPEC}?ref=ws/a`));
    expect(w.where).toHaveBeenCalledTimes(2);
  });

  it('the other bounded reasons offer no Retry (the comparison limit, the refs cut)', async () => {
    const w = world({ default: LACKING }, answer({ carriers: [], bounded: true }));
    open(SPEC, w);
    await screen.findByText(MISSING);
    await screen.findByText(/stopped at its limit of comparisons/);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    cleanup();
    // Fix round 2 F6: the refs cut offers no Retry either.
    const cut = world({ default: LACKING }, answer({ carriers: [], bounded: true, counts: { ...COUNTS, refs: 5, checked: 4 } }));
    open(SPEC, cut);
    await screen.findByText(MISSING);
    await screen.findByText(/^Docs checked the newest 4 of the repository's 5 branch refs/);
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('F4, F8: a server with no where route says the server is older than this check, not the fleet box\'s line, and no Retry', async () => {
    const w = world({ default: LACKING }, { s: 'no-docs-route' } as never);
    open(SPEC, w);
    await screen.findByText(MISSING);
    expect(await screen.findByText('Other branches could not be checked: this server is older than this check; update the server box.')).toBeInTheDocument();
    expect(screen.queryByText(/predates Docs/)).toBeNull();
    expect(screen.queryByText(/the fleet box's ccd predates this check/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(here()).toBe(SPEC);
  });

  it('a bounded answer that read every ref names the comparison limit', async () => {
    const w = world({ default: LACKING }, answer({ carriers: [], bounded: true }));
    open(SPEC, w);
    await screen.findByText(MISSING);
    expect(await screen.findByText(
      'Other branches could not all be checked: the check stopped at its limit of comparisons.')).toBeInTheDocument();
  });

  it('the line also sits under a failure view (a gone ref whose lookup failed)', async () => {
    const w = world({}, failedAnswer('unsupported') as never);
    open(`${SPEC}?ref=branch-a`, w);
    expect(await screen.findByText(/Other branches could not be checked/)).toBeInTheDocument();
    expect(here()).toBe(`${SPEC}?ref=branch-a`);
  });
});
