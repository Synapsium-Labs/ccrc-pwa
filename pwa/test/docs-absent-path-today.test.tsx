// Native Docs reader wave 88, Task B0.1 (plan 2026-12-02-docs-absent-path-branch-fallback): today's two failures, pinned
// on `main` before anything is built, so the build's change is measured against them. A document link built from a
// repository path carries no ref, so it opens the default view; a page the default view's listing lacks renders the
// missing sentence, and an unresolved bare branch that is not a configured default has no fallback. Placeholders only
// (`demo`, `branch-a`).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { docsPageUrl } from '../../shared/docs';
import { docHref, docsDefaultBranchFallback, docsLocation } from '../src/docs/docsLinks';
import { docsPathKind } from '../src/docs/docsTree';
import { DocsTreeView } from '../src/docs/DocsTreeView';
import { DOCS_VIEW_TEXT, fillSentence, shortCommit } from '../src/docs/docsText';
import { COMMIT_A, pageAt, treeOk } from './docsFixtures';

afterEach(() => { cleanup(); });

/** The draft spec of the defect: committed on `branch-a` only, so the default view's listing lacks it. */
const SPEC = 'docs/superpowers/specs/x-design.md';

describe('today: a document link opens the default view', () => {
  it('docHref builds the address with no ref', () => {
    const href = docHref(SPEC, 'demo');
    expect(href).toBe('/docs/demo/specs/x-design.md');
    const page = pageAt(href!);
    expect(page).toMatchObject({ kind: 'path', project: 'demo', section: 'specs', path: 'x-design.md', ref: null, at: null });
  });

  it('a path the default listing lacks is missing, and the page says only that it is not in this listing', () => {
    const tree = treeOk();
    expect(docsPathKind(tree, 'specs', 'x-design.md', 'default')).toEqual({ kind: 'missing' });
    const page = pageAt(docHref(SPEC, 'demo')!);
    const { container } = render(<DocsTreeView tree={tree} page={page} />);
    expect(container.textContent).toBe(fillSentence(DOCS_VIEW_TEXT.missing, { short: shortCommit(COMMIT_A) }));
  });

  it('no fallback applies to an ok default view', () => {
    const page = pageAt(docHref(SPEC, 'demo')!);
    expect(docsDefaultBranchFallback(page, null, undefined)).toBeNull();
  });
});

describe('today: a link at a branch that is gone', () => {
  const page = pageAt('/docs/demo/specs/x-design.md?ref=branch-a');

  it('the address names the bare branch', () => {
    expect(page).toMatchObject({ kind: 'path', ref: { kind: 'bare', name: 'branch-a' }, at: null });
    expect(docsPageUrl(docsLocation(page, { kind: 'same-page', project: 'demo', ref: null })))
      .toBe('/docs/demo/specs/x-design.md');
  });

  it('unresolved-ref has no fallback without a configured default', () => {
    expect(docsDefaultBranchFallback(page, 'unresolved-ref', undefined)).toBeNull();
  });
});
