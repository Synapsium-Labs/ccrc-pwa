// The anchor check of a branch view's page memory, on the real ccd (docs interactive pages, plan task M2b.1's server
// case; design 2026-12-04 §5.2 and its stated limit T19). The console checks a branch view's anchor with the committed
// read `docs-show --commit <anchor> --ref <the branch's served ref>` and reads its `onRef`: `contains` keeps the memory,
// `not-contained` is "earlier branch". The limit the design states is pinned here too: a branch re-made from the anchor
// or from a descendant of it reads as the same branch. Every case runs the SHIPPED dispatcher in a fixture HOME on a
// fresh fixture repository (`makeCcdHarness`, `runCcdDocs`); nothing here touches the real home.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { commitDocs, docsRepo, parseOneLine, runCcdDocs } from './ccdDocsHelpers.js';
import { DOCS_MAX_DOC_BYTES } from '../../shared/docs.js';

const SPECS = 'docs/superpowers/specs';
const PAGE = `${SPECS}/page.html`;
const LOCAL_B = 'refs/heads/b';
const ORIGIN_B = 'refs/remotes/origin/b';

let h: CcdHarness;
beforeEach(() => { h = makeCcdHarness('ccd-docs-anchor-'); });
afterEach(() => { h.cleanup(); });

/** The console's anchor read: the committed read of `anchor` against the branch view's served ref, and its `onRef`. */
const onRefOf = (anchor: string, servedRef: string): unknown => {
  const o = parseOneLine(runCcdDocs(h, [
    'docs-show', '--project', 'demo', '--commit', anchor, '--ref', servedRef,
    '--section', 'specs', '--path', 'page.html', '--max-bytes', String(DOCS_MAX_DOC_BYTES)]));
  // The read itself succeeded, so `onRef` is the answer and not a refusal's absence of one.
  expect(o).toMatchObject({ ok: true, source: 'committed', commit: anchor });
  return o['onRef'];
};

/** `demo` with the page committed on main (pushed) and the page's first commit; returns the checkout and that commit. */
const repoWithPage = (): { main: string; base: string } => {
  const main = docsRepo(h, 'demo', { [PAGE]: '<p>v0</p>\n' });
  return { main, base: h.git(main, 'rev-parse', 'HEAD') };
};
/** Makes `b` in the checkout from `from`, commits a change to the page on it, and returns that commit (the anchor). */
const branchWithOwnCommit = (main: string, from: string): string => {
  h.git(main, 'checkout', '-q', '-b', 'b', from);
  const a = commitDocs(h, main, { [PAGE]: '<p>on b</p>\n' }, 'b changes the page');
  h.git(main, 'checkout', '-q', 'main');
  return a;
};
/** Deletes `b` and makes it again at `from`. */
const remakeBranch = (main: string, from: string): void => {
  h.git(main, 'branch', '-q', '-D', 'b');
  h.git(main, 'branch', '-q', 'b', from);
};

describe('the re-made branch\'s anchor check (docs-show --commit <anchor> --ref <served ref>, design §5.2, T19)', () => {
  it('a branch whose own commit is the anchor, deleted and made again from a commit without it, is not-contained', () => {
    const { main, base } = repoWithPage();
    const anchor = branchWithOwnCommit(main, base);
    // CONTROL: before the branch is re-made the anchor is on it, so the answer below is about the re-making.
    expect(onRefOf(anchor, LOCAL_B)).toBe('contains');
    remakeBranch(main, base);
    expect(onRefOf(anchor, LOCAL_B)).toBe('not-contained');
  });

  it('the re-made branch\'s not-contained reads the same on the origin side of the branch', () => {
    const { main, base } = repoWithPage();
    const anchor = branchWithOwnCommit(main, base);
    h.git(main, 'update-ref', ORIGIN_B, anchor);
    expect(onRefOf(anchor, ORIGIN_B)).toBe('contains');
    h.git(main, 'update-ref', ORIGIN_B, base);
    expect(onRefOf(anchor, ORIGIN_B)).toBe('not-contained');
  });

  it('T19, the stated limit: a branch made again from the anchor itself reads as the same branch (contains)', () => {
    const { main, base } = repoWithPage();
    const anchor = branchWithOwnCommit(main, base);
    remakeBranch(main, anchor);
    expect(onRefOf(anchor, LOCAL_B)).toBe('contains');
  });

  it('T19, the stated limit: a branch made again from a descendant of the anchor reads as the same branch (contains)', () => {
    const { main, base } = repoWithPage();
    const anchor = branchWithOwnCommit(main, base);
    h.git(main, 'checkout', '-q', '-b', 'later', anchor);
    const descendant = commitDocs(h, main, { [PAGE]: '<p>later</p>\n' }, 'a descendant of the anchor');
    h.git(main, 'checkout', '-q', 'main');
    h.git(main, 'branch', '-q', '-D', 'later');
    remakeBranch(main, descendant);
    expect(h.git(main, 'merge-base', '--is-ancestor', anchor, descendant), 'fixture: a real descendant').toBe('');
    expect(onRefOf(anchor, LOCAL_B)).toBe('contains');
  });

  it('an anchor on a default-branch commit, the branch squash-merged into main and deleted, then made again from main, is contains', () => {
    const { main, base } = repoWithPage();
    // The page kept a value on a fresh branch before any commit of the branch's own: its anchor is D, main's commit.
    const d = base;
    h.git(main, 'checkout', '-q', '-b', 'b', d);
    commitDocs(h, main, { [`${SPECS}/other.md`]: '# b only\n' }, 'b work');
    h.git(main, 'checkout', '-q', 'main');
    h.git(main, 'merge', '--squash', 'b');
    h.git(main, 'commit', '-q', '-m', 'squash b');
    const squash = h.git(main, 'rev-parse', 'HEAD');
    // A squash is a new commit on main whose parent is D: b's own commits are not ancestors of main.
    const bTip = h.git(main, 'rev-parse', 'b');
    expect(squash).not.toBe(bTip);
    expect(h.git(main, 'branch', '--contains', bTip, '--list', 'main'), 'fixture: b\'s commit is not on main').toBe('');
    h.git(main, 'branch', '-q', '-D', 'b');
    h.git(main, 'branch', '-q', 'b', 'main');
    expect(onRefOf(d, LOCAL_B)).toBe('contains');
  });

  it('the same default-branch anchor, the branch made again from a commit before it, is not-contained', () => {
    const { main, base } = repoWithPage();
    const d = commitDocs(h, main, { [PAGE]: '<p>v1 on main</p>\n' }, 'the page changes on main');
    h.git(main, 'branch', '-q', 'b', d);
    expect(onRefOf(d, LOCAL_B), 'CONTROL: D is on b while b is made from it').toBe('contains');
    remakeBranch(main, base);
    expect(onRefOf(d, LOCAL_B)).toBe('not-contained');
  });
});
