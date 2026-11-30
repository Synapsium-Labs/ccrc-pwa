// What a Docs tab is (desktop polish wave 174, `lib/docTab.ts`) and how a move from a control is made. A tab is a Docs tab
// from its own history alone (`isDocsTab`). No width and no tab kind decides where a link opens: an ordinary Docs link or
// command moves THIS tab, at every width, from the console and from a Docs tab alike (`useFollowLink` is `navigate`). Pinned
// here on their own: the definition of a Docs address and of a Docs tab, the title a Docs tab carries, and that move.
//
// Mutation table (each guard, and the case that goes red without it):
//   `pathOf` (search and fragment cut) ............... "a Docs address with a search or a fragment is still a Docs address"
//   the route's own pattern in `isDocsHref` .......... "an address that is not an in-app path is never a Docs address"
//   `docsSoFar &&` in `isDocsTab` .................... "a Docs page is a Docs tab only while the tab has shown only Docs pages"
//   `isDocsHref(path)` in `isDocsTab` ................ "a console page is never a Docs tab"
//   the fold (once false, false) ..................... "the fold falls at the first page that is not Docs and never rises"
//   `useFollowLink` as `navigate` (a `window.open` arm, or a move it does not make)
//                                                      .. "moves this tab, never opens a window"
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { docsTabTitle } from '../src/docs/docsTabTitle';
import { CONSOLE_ROOT, isDocsHref, isDocsTab } from '../src/lib/docTab';
import { navigate } from '../src/lib/router';
import { DocsTabContext, useFollowLink } from '../src/lib/useTabLink';

const DOC = '/docs/project-a/specs/2026-11-18-native-docs-parity-design.md';

/** A desk (or not): `(min-width: 900px)` answers `desk`. */
function stubWidth(desk: boolean): void {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('min-width: 900px') ? desk : false,
    media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

describe('a Docs address and a Docs tab (isDocsHref, isDocsTab)', () => {
  it('the Docs index, a project, a document and a ref view are Docs addresses; console pages are not', () => {
    for (const href of [DOC, '/docs', '/docs/project-a?ref=ws/a-branch']) expect(isDocsHref(href), href).toBe(true);
    for (const href of ['/s/lane-a-project-a', '/runs/12', CONSOLE_ROOT]) expect(isDocsHref(href), href).toBe(false);
  });

  it('an address that is not an in-app path is never a Docs address', () => {
    for (const href of ['https://example.com/docs/x', '//example.com/docs/x', '#docs', 'docs/superpowers/specs/x.md', '']) {
      expect(isDocsHref(href), href).toBe(false);
    }
  });

  it('a Docs address with a search or a fragment is still a Docs address; /docsearch is not one', () => {
    expect(isDocsHref(`${DOC}?ref=ws/a#in-short`)).toBe(true);
    expect(isDocsHref(`${DOC}#in-short`)).toBe(true);
    expect(isDocsHref('/docs?x=1')).toBe(true);
    expect(isDocsHref('/docsearch')).toBe(false);
  });

  // What a tab is takes no width (fix round 2, R2): the definition has no width to be given.
  it('a Docs page is a Docs tab only while the tab has shown only Docs pages', () => {
    expect(isDocsTab('/docs', true)).toBe(true);
    expect(isDocsTab(DOC, true)).toBe(true);
    expect(isDocsTab(DOC, false)).toBe(false);
    expect(isDocsTab.length).toBe(2);
  });

  it('a console page is never a Docs tab', () => {
    for (const docsSoFar of [true, false]) expect(isDocsTab('/fleet', docsSoFar)).toBe(false);
  });

  it('the fold falls at the first page that is not Docs and never rises', () => {
    const fold = (pages: string[]): boolean => pages.reduce((so, page) => isDocsTab(page, so), true);
    expect(fold([DOC])).toBe(true);
    expect(fold([DOC, '/docs', '/docs/project-a?ref=b'])).toBe(true);
    expect(fold(['/fleet'])).toBe(false);
    expect(fold([DOC, '/', DOC])).toBe(false);
    expect(fold(['/docsearch'])).toBe(false);
  });

  it('the link back opens the console at its root', () => {
    expect(CONSOLE_ROOT).toBe('/');
  });
});

describe('a Docs tab title (docsTabTitle)', () => {
  it('names the document first, then its project', () => {
    expect(docsTabTitle(DOC, '')).toBe('2026-11-18-native-docs-parity-design.md · project-a · Docs · Overlord');
    expect(docsTabTitle('/docs/project-a/plans/2026-11/one.md', '?ref=ws/a')).toBe('one.md · project-a · Docs · Overlord');
  });

  it('names a directory by its own name, a section by its label, a project by its name, and the index as Docs', () => {
    expect(docsTabTitle('/docs/project-a/plans/2026-11/', '')).toBe('2026-11 · project-a · Docs · Overlord');
    expect(docsTabTitle('/docs/project-a/specs', '')).toBe('specs · project-a · Docs · Overlord');
    expect(docsTabTitle('/docs/project-a', '')).toBe('project-a · Docs · Overlord');
    expect(docsTabTitle('/docs', '')).toBe('Docs · Overlord');
  });

  it('two documents of one project read apart, and an address the reader refuses reads Docs', () => {
    expect(docsTabTitle('/docs/project-a/specs/a.md', '')).not.toBe(docsTabTitle('/docs/project-a/specs/b.md', ''));
    expect(docsTabTitle('/docs/project-a/specs/a.md', '?bogus=1')).toBe('Docs · Overlord');
  });

  it('an outside folder titles as a project does, its label where the project name goes (X2 P2.4)', () => {
    expect(docsTabTitle('/docs/~notes/plans/2026-11/one.md', '')).toBe('one.md · notes · Docs · Overlord');
    expect(docsTabTitle('/docs/~notes/plans/2026-11/', '')).toBe('2026-11 · notes · Docs · Overlord');
    expect(docsTabTitle('/docs/~notes/specs', '')).toBe('specs · notes · Docs · Overlord');
    expect(docsTabTitle('/docs/~notes', '')).toBe('notes · Docs · Overlord');
    expect(docsTabTitle('/docs/~Not-A-Label', '')).toBe('Docs · Overlord');
  });
});

/** `useFollowLink` as a component drawn in a Docs tab (or the console) would hold it. */
function follower(docsTab: boolean): (href: string) => void {
  const wrapper = ({ children }: { children: ReactNode }): ReactNode => createElement(DocsTabContext, { value: docsTab }, children);
  return renderHook(() => useFollowLink(), { wrapper }).result.current;
}

describe('useFollowLink, the move for a control that is not an anchor', () => {
  // The same four starting points at both widths: the console and a Docs tab, a Docs address and a console address. Every
  // one is an in-place move and none opens a window.
  for (const desk of [true, false]) {
    const width = desk ? 'at a desk' : 'below the desk width';
    it(`${width}, from the console, moves this tab to a document and to a console page`, () => {
      stubWidth(desk);
      navigate('/fleet');
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const follow = follower(false);
      follow(DOC);
      expect(location.pathname).toBe(DOC);
      follow('/runs');
      expect(location.pathname).toBe('/runs');
      expect(open).not.toHaveBeenCalled();
    });

    it(`${width}, from a Docs tab, moves this tab to another document and to the console`, () => {
      stubWidth(desk);
      history.replaceState(null, '', DOC);
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      const follow = follower(true);
      follow('/docs/project-a/specs/other.md');
      expect(location.pathname).toBe('/docs/project-a/specs/other.md');
      follow('/fleet');
      expect(location.pathname).toBe('/fleet');
      expect(open).not.toHaveBeenCalled();
    });
  }
});
