// The Markdown `a` of a Docs page (spec 2026-10-01 4.11; W5 part 1 Task 6) and the context it reads. `DocLink` is,
// with Task 7's `DocImage`, the only way a URL reaches the DOM from a document: `detachUrls` took every URL out of the
// tree, and `DocLink` reads the link's own from the map through its `node`, asks `docLinkTarget` what it is, and
// renders that: an in-app link, an anchor that scrolls inside the article, an external or GitHub link opened on tap,
// or an inert span with no `href`. An in-app link follows, and a fragment link reports, through its tree's Docs host
// (`docsHost.ts`, the session drawer spec 2026-11-30 4.2).
import { createContext, useContext, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import type { Element as HastElement } from 'hast';
import type { DocSectionSlug, DocsRefSpec, DocsTreeOk, ReaderLayout } from '../../../shared/docs';
import { openExternal } from '../lib/markdown';
import { isPlainClick } from '../lib/plainClick';
import { useDocsHost } from './browserDocsHost';
import { DOCS_HEAD_TEXT, DOC_LINK_OUTSIDE_PAGE } from './docsText';
import { docLinkTarget, type DetachedUrls } from './docsLinks';
import { ExplicitPlaceContext } from './explicitPlace';
import { fragmentTarget } from './fragmentMark';

/** The page a link is resolved from (spec 4.11's `{project, pageRef, view, section, path, tree, pageSource}`; refinement
 *  (p)), plus the detached tree's map and the fragment hand-off. `pageRef: null` is the default view (the page names
 *  no ref). `pageSource` is the source of the body on screen. `onFragment` receives a cross-doc link's fragment, and
 *  the in-app URL that click navigates to, so the visit scrolls to it once THAT page's body renders (refinement (o)). */
export interface DocLinkContextValue {
  readonly project: string;
  readonly pageRef: DocsRefSpec | null;
  /** The page's version (`at=`, rich-docs spec G6); `null` has one meaning, the latest. Its links and images follow it. */
  readonly pageAt: string | null;
  /** The reader layout the page's visit names (`?variant=`, X2 P5.1); `null`: it names none, so the reader opens in the device's own
   *  layout. Its in-app links carry it (`docLinkTarget`), as they carry `pageRef`, so a visit stays in its layout. A listing page, an
   *  outside folder's page and a page whose reader chose a layout from the Layout row (the choice ends the visit's variant) have
   *  none. Every builder of the context says it. */
  readonly pageVariant: ReaderLayout | null;
  readonly view: 'effective' | 'committed';
  readonly section: DocSectionSlug;
  readonly path: string;
  readonly tree: DocsTreeOk;
  readonly pageSource: 'committed' | 'draft';
  readonly urls: WeakMap<HastElement, DetachedUrls>;
  readonly onFragment: (fragment: string, href: string) => void;
}

/** The Docs page around a document body. `null`, the default, has ONE meaning: `DocLink` is rendered outside a Docs
 *  page, and renders every link inert. */
export const DocLinkContext = createContext<DocLinkContextValue | null>(null);

/** `true` inside the children of a `DocLink` anchor (an in-app, fragment, external or GitHub link), `false` elsewhere.
 *  `DocImage` reads it: a loaded image inside a link is a bare `<img>` and a refused one is plain text, so
 *  their tap is the link's alone. A DEFERRED image (index 30 and on) inside a link still renders its Load button
 *  inside the anchor, because the image can be loaded no other way; its tap loads the image and does not follow the
 *  link. An inert link is a span with no action and does not set it. */
export const DocInLinkContext = createContext(false);

/** The element whose id is `fragment` (the one id rule, decided in `fragmentMark.ts`, wave 97); named here as well, where the
 *  plain view's links first used it. */
export { fragmentTarget };

/** Marks, for a moment, the place an arrival at `fragment` names inside `root` (wave 97): the leaf's one actor
 *  (`DocsLeaf.tsx`'s `useArrivalMark`), which owns the mark and its deadline. `null`, the default, has ONE meaning: no Docs leaf
 *  is around this link, and nothing is marked. */
export const ArrivalMarkContext = createContext<((root: ParentNode, fragment: string) => void) | null>(null);

/** A fragment link's click, whatever the button or modifier: prevented, so there is never a history entry (a new tab
 *  would open this same page), and the element the fragment names inside this link's `<article>` is scrolled into
 *  view, then marked for a moment by `mark` (wave 97); nothing outside the article is. */
function scrollToFragment(
  e: MouseEvent<HTMLAnchorElement>, fragment: string, mark: ((root: ParentNode, fragment: string) => void) | null,
): void {
  e.preventDefault(); // no history entry, whatever the click
  const article = e.currentTarget.closest('article');
  if (article === null) return;
  fragmentTarget(article, fragment)?.scrollIntoView();
  mark?.(article, fragment);
}

/** The Markdown `a` of a Docs page (spec 4.11). Its URL comes only from the detached map, through `node`; every other
 *  prop the tree gave it (an `id`, a `title`, a footnote's `data-*` and `aria-*`) is passed on, and no URL prop is.
 *  - `in-app`: `href` is the page URL plus `#fragment` when the link names one (a new tab keeps it); a plain left
 *    click is prevented, tells the screen's explicit place (Open in browser) the document and fragment, hands the fragment to
 *    `onFragment`, and navigates to the URL without it. A modified click is the browser's and reports nothing.
 *  - `fragment`: `scrollToFragment`, on any click, which also tells the explicit place this page's fragment and marks the place.
 *  - `external` and `github`: `target="_blank" rel="noopener noreferrer"`, opened with `openExternal` on tap only;
 *    a GitHub link carries the trailing "↗ GitHub" mark, titled with the may-differ caution when
 *    `githubBlobUrl` gave one.
 *  - `inert`, and any link outside a Docs page: `<span className="doc-link-inert" title>` with no `href`. */
export function DocLink(p: ComponentProps<'a'> & { node?: HastElement }): ReactNode {
  const { node, children, href: _href, ping: _ping, target: _target, rel: _rel, onClick: _onClick, ...rest } = p;
  const ctx = useContext(DocLinkContext);
  // The screen's receiver of explicit places (Open in browser): a link the reader follows is a place they chose.
  const explicit = useContext(ExplicitPlaceContext);
  const mark = useContext(ArrivalMarkContext);
  const host = useDocsHost();
  if (ctx === null) return <span className="doc-link-inert" title={DOC_LINK_OUTSIDE_PAGE}>{children}</span>;
  const raw = (node === undefined ? undefined : ctx.urls.get(node)?.attrs['href']) ?? '';
  const t = docLinkTarget(ctx, raw);
  switch (t.kind) {
    case 'in-app':
      return (
        <a {...rest} href={t.fragment === null ? t.href : `${t.href}#${t.fragment}`} onClick={(e) => {
          if (!isPlainClick(e)) return;
          e.preventDefault();
          explicit?.(t.fragment, t.href);
          if (t.fragment !== null) ctx.onFragment(t.fragment, t.href);
          host.follow(t.href);
        }}><DocInLinkContext value={true}>{children}</DocInLinkContext></a>
      );
    case 'fragment':
      // The host's address plus the fragment, so a middle click or copy link in the drawer names the drawer's document; on the page
      // it resolves to the same absolute address as the bare `#fragment` did.
      return <a {...rest} href={`${host.here()}#${t.fragment}`} onClick={(e) => {
        explicit?.(t.fragment, host.here());
        scrollToFragment(e, t.fragment, mark);
      }}>
        <DocInLinkContext value={true}>{children}</DocInLinkContext>
      </a>;
    case 'external':
    case 'github':
      return (
        <a {...rest} href={t.href} target="_blank" rel="noopener noreferrer" onClick={(e) => openExternal(e, t.href)}>
          <DocInLinkContext value={true}>{children}</DocInLinkContext>
          {t.kind === 'github' && (
            <>{' '}<span className="doc-link-gh" title={t.note === 'may-differ' ? DOCS_HEAD_TEXT.githubMayDiffer : undefined}>↗ GitHub</span></>
          )}
        </a>
      );
    case 'inert':
      return <span className="doc-link-inert" title={t.title}>{children}</span>;
  }
}
