// The Docs screen (spec 2026-10-01 3.1, 4.2-4.4, 4.7; W5 part 1 Task 9): the route component the app's `docs` arm
// mounts, unkeyed, so one mount is one visit. It parses the URL (a parse failure is its sentence and a link to the
// index), fixes a non-canonical URL by replace, loads the index or the visit's tree, follows a linked worktree to the
// repository that owns it by replace, and hands the page to its view: the index, a project, section or directory
// page, or a leaf. It owns the page's image queue and the drafted-asset count, and gives both to the images through
// `DocsAssetContext`. Above the view sit `DocsHead` (back, crumbs, truth line, freshness chip, actions) on every page
// that parsed, and `DocsBanners` on a page with a listing; so a tree failure keeps the crumbs and a file failure keeps
// the header and the truth line (spec 4.7's placement, M4.F4). It also owns the explicit place of the document (the `#fragment` it
// opened at, a link followed, a jump pushed, a Back or Forward to one; `docs/explicitPlace.ts`) and works out the header's Open in
// browser address from it, in the console's own tab only. Its stylesheet is docs/docs.css (spec 4.14), which
// also holds the fleet header's Docs door: this static import, through app.tsx's, puts it in the main stylesheet.
// The address it shows and every move it makes go through the Docs host (`docs/docsHost.ts`, the session drawer spec 2026-11-30
// 4.2): it reads the host provided above it, or the browser adapter where none is, and provides that host to everything it renders.
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  DOCS_PAGE_PREFIX, DOCS_WHERE_MAX_LISTED, docsPageUrl, docsResolvedRefLocation, isDocsFolderLocation, parseDocsPage, parseDocsRef,
  type DocPin, type DocsPageLocation, type DocsProjectsResponse, type DocsRefSpec, type DocsTreeOk,
} from '../../../shared/docs';
import { EMPTY_DOCS_SETTINGS, parseDocsSettings, type DocsSettings, type DocsSettingsResponse } from '../../../shared/docsTracker';
import type { TrackerRule } from '../../../shared/docsTrackerRule';
import { DocsAssetContext, type DocsAssetContextValue } from '../docs/DocImage';
import { DocsBanners } from '../docs/DocsBanners';
import { DOCS_COMPACT_QUERY, DocsHead, soonUntil, type FreshChipState } from '../docs/DocsHead';
import { DocsFailureView } from '../docs/DocsFailureView';
import { DocsIndexView } from '../docs/DocsIndexView';
import { DocsLeaf } from '../docs/DocsLeaf';
import { DocsReading } from '../docs/DocsReading';
import { readerModeHandle, setReaderModeHandle } from '../docs/readerModeHandle';
import { readerModeDocKey } from '../docs/reader/readerMode';
import { NO_READER_PLACES, ReaderModeContext, useReaderMode } from '../docs/useReaderMode';
import { lazyMountReader, type ReaderDeps } from '../docs/ReaderFrame';
import { loadReaderImages } from '../docs/reader/images';
import { DocsPageLink, DocsTreeView } from '../docs/DocsTreeView';
import { ProgrammeListView } from '../docs/ProgrammeListView';
import { programmePageOf, programmeRedirect, programmeWordOf, type ProgrammePage } from '../docs/programmeList';
import { useProgrammeRead, type ProgrammeRead } from '../docs/useProgrammeRead';
import { FolderPage } from '../docs/FolderPages';
import { createFetchQueue } from '../docs/fetchQueue';
import { createExportAssets } from '../docs/export/exportAssets';
import { ExportBodyContext, type ExportBody } from '../docs/exportBody';
import { PrintSourceContext, type PrintSource } from '../docs/print/printSource';
import type { PrintRender } from '../docs/print/preparePrint';
import { PrintControlContext, usePrint } from '../docs/print/usePrint';
import { ReaderBarContext, type ReaderBar, type ReaderBarSlot } from '../docs/readerBar';
import { readerChromeFor } from '../docs/reader/policy';
import {
  docsRetryPlan, type DocsAnswer, type DocsLoaders, type DocsNotOk, type DocsProgrammeLoader, type DocsWhereLoader,
} from '../docs/failures';
import { docsLocation } from '../docs/docsLinks';
import { branchFallback, type FallbackAnswer, type FallbackNote, type OtherCarrier, type TreeFacts } from '../docs/branchFallback';
import { pageAfterVariantEnded } from '../docs/docsLinkBase';
import { onReaderLayout, readerLayoutAddress, readerLayoutChosenAt, setReaderLayoutAddress } from '../docs/reader/layoutPref';
import { useDocsHost } from '../docs/browserDocsHost';
import { DocsHostContext } from '../docs/docsHost';
import { folderIndexSlot, type DocsFolderLoaders, type FolderIndexSlot } from '../docs/folderPage';
import {
  DOCS_HEAD_TEXT, DOCS_PAGE_INVALID_SENTENCE, DOCS_VIEW_TEXT, failureSentence, fillSentence, slotSentence,
} from '../docs/docsText';
import { docsPathKind } from '../docs/docsTree';
import {
  ExplicitPlaceContext, openInBrowserUrl, placeAfterRedirect, placeFor, type ExplicitPlace, type ExplicitPlaceReceiver,
} from '../docs/explicitPlace';
import { canFetchUnresolvedRef, useDocsVisit, useDocsWhere, type Freshness, type TreeSlot } from '../docs/useDocsVisit';
import { Button } from '@overlord/ui';
import { api } from '../lib/api';
import { onAuthRegained } from '../lib/auth';
import { HighlighterContext, type HighlighterContextValue } from '../lib/highlighterContext';
import type { HighlightStore } from '../lib/highlightStore';
import { docsRunner, type MarkdownParser } from '../lib/markdownRunner';
import { DocsTabContext } from '../lib/useTabLink';
import { useMediaQuery } from '../lib/useMediaQuery';
import { useNow } from '@ccrc/ui';
import '../docs/docs.css';

/** The defaults are module-scope constants (spec 4.3, the `MailScreen` idiom), so their identities are stable across
 *  renders: a new `loaders` would reload every image on the page (`DocsAssetContext`'s contract). */
const DEFAULT_DOCS_LOADERS: DocsLoaders & DocsWhereLoader & DocsProgrammeLoader = api.docs;
const DEFAULT_DOCS_PARSER: MarkdownParser = (src, o) => docsRunner.parse(src, o);
const DEFAULT_DOCS_FOLDERS: DocsFolderLoaders = api.docs.folders;
/** The rich reader's defaults: the runner's render job, the lazily loaded mount, and the page's image loader. The
 *  screen takes them only where a `Worker` exists (the render job needs one); without it a Markdown leaf is the plain
 *  view, exactly as before the reader. */
const DEFAULT_READER: ReaderDeps = {
  render: (src, o) => docsRunner.render(src, o),
  mount: lazyMountReader,
  images: loadReaderImages,
  history: api.docs,
  // The tracker job (X2 P5.2) runs in the parse worker, through the same runner as the render.
  trackerLinks: (job, o) => docsRunner.trackerLinks(job, o),
};
/** No tracker rule: what the reader is told until Settings has been read (a document rendered before then has no item words). */
const NO_RULES: readonly TrackerRule[] = [];

/** The render job Print asks for its trees when the screen has no reader deps (no `Worker` here, or a caller that chose none): the
 *  render job is never asked (the screen's pin `reader-frame.test.tsx`: no reader, no `docsRunner.render`), and the page prints as its
 *  plain text under the worker-unavailable sentence. */
const DEFAULT_PRINT_RENDER: PrintRender = () => Promise.resolve({ kind: 'worker-unavailable' });

/** The index's answer this visit. `null` has one meaning: no index request has been made in this visit yet. */
type IndexSlot = { s: 'loading' } | { s: 'ok'; answer: DocsProjectsResponse } | DocsNotOk;

/** A replace-navigation the screen owes, and the note the page it lands on shows (`null`: none). */
interface Redirect {
  readonly href: string; readonly note: string | null;
  /** Set by the branch fallback (W88): the other carriers its banner lists; and by the programme list's two redirects (W98), with
   *  none, so a page one of them lands on is reached by the same one marker (`note.fallback`). Its presence IS the marker. */
  readonly others?: readonly OtherCarrier[];
  readonly capped?: boolean;
  /** Set only by the branch fallback (W90): its note, which the landing page hands back to the decision. */
  readonly landedBy?: FallbackNote;
}

/** The redirect note, with the URL it was written for. `arrived`: the reader has been on that URL, so the note is
 *  spent as soon as the URL moves away from it (it does not come back on a later visit to the same URL). `fallback`
 *  (W88): the branch fallback wrote it, so the page it lands on is final (`reachedByFallback`); `others` are the other
 *  carriers the banner links, as text unless an address is held; `landedBy` (W90) is the fallback's own note, so the page
 *  it lands on can say when it lacks the page. */
interface Note {
  readonly at: string; readonly text: string; readonly arrived: boolean;
  readonly fallback: boolean; readonly others: readonly OtherCarrier[]; readonly capped: boolean;
  readonly landedBy: FallbackNote | null;
}

/** The banner's sentence for a fallback's note (the words are `docsText`'s). */
function fallbackNoteText(note: FallbackNote): string {
  switch (note.kind) {
    case 'configured-default-gone': return fillSentence(DOCS_VIEW_TEXT.configuredBranchGone, { branch: note.branch });
    case 'not-on-default': return fillSentence(DOCS_VIEW_TEXT.fallbackNotOnDefault, { branch: note.branch });
    case 'gone-to-default': return fillSentence(DOCS_VIEW_TEXT.fallbackGoneToDefault, { gone: note.gone });
    case 'gone-to-branch': return fillSentence(DOCS_VIEW_TEXT.fallbackGoneToCarrier, { gone: note.gone, branch: note.branch });
  }
}

/** What the page's tree slot says, in the decision's terms: whether the listing holds the page, or the failure's facts. */
function treeFactsOf(page: DocsPageLocation, slot: TreeSlot | null): TreeFacts {
  if (slot?.s === 'ok') {
    const listsPage = page.kind !== 'path'
      || docsPathKind(slot.answer.tree, page.section, page.path, page.ref === null ? 'default' : 'ref').kind !== 'missing';
    return { s: 'ok', listsPage };
  }
  if (slot?.s === 'failed') {
    return {
      s: 'failed', failure: slot.body.failure, resolved: docsResolvedRefLocation(page, slot.body) !== null, hint: slot.body.hint !== undefined,
    };
  }
  return { s: 'loading' };
}

const NO_FALLBACK: FallbackAnswer = { answer: 'none' };
const NO_OTHERS: readonly OtherCarrier[] = [];

/** The owner redirects of one chain: the pages already redirected from, and the URL the last one went to (the chain
 *  ends when the URL is anything else). Inconsistent owner data (a names b, b names a) is refused by it. */
interface Trail { readonly from: readonly string[]; readonly next: string | null }
const NO_TRAIL: Trail = { from: [], next: null };

/** The words that send a page to the repository that owns it (spec 4.7). */
function isOwnedElsewhere(slot: TreeSlot | null): slot is Extract<TreeSlot, { s: 'failed' }> {
  return slot?.s === 'failed' && (slot.body.failure === 'linked-worktree' || slot.body.failure === 'shared-repo');
}

/** The owner redirect (spec 4.7, refinement (c)): the same page in the owner's project. A redirect to the page
 *  itself (the owner is the page's own project at the same ref) is no redirect: the screen says so (review M2).
 *  `branch` a ref Docs can address: that ref. `branch: null` (a detached HEAD, or a branch ccd could not read): the owner's default view,
 *  with refinement (c)'s sentence. A `branch` string Docs cannot address: the default view, saying so. `branch`
 *  ABSENT (a `shared-repo` answer names only its owner): the page's own ref, since it is the same repository. An
 *  owner that is not a string (`null`, or absent): no redirect; the page renders the word's sentence. */
function ownerRedirect(page: DocsPageLocation, slot: TreeSlot | null): Redirect | null {
  if (!isOwnedElsewhere(slot) || page.kind === 'index') return null;
  const { owner, branch } = slot.body;
  if (typeof owner !== 'string') return null;
  let ref: DocsRefSpec | null = page.ref;
  let note: string | null = null;
  if (branch === null) {
    ref = null;
    note = fillSentence(DOCS_VIEW_TEXT.redirectNullBranch, { owner });
  } else if (typeof branch === 'string') {
    ref = parseDocsRef(branch);
    if (ref === null) note = fillSentence(DOCS_VIEW_TEXT.redirectBadBranch, { owner, branch });
  }
  return { href: docsPageUrl(docsLocation(page, { kind: 'same-page', project: owner, ref })), note };
}

/** Whether the owner redirect `to` would lead back: to the page itself, or from a page this chain already left. */
function leadsBack(to: Redirect, page: DocsPageLocation, here: string, trail: Trail): boolean {
  return to.href === docsPageUrl(page) || trail.from.includes(here);
}

/** A path page whose slash the tree contradicts (spec 3.1): a directory reached without its slash goes to the slash
 *  form, and a leaf reached with one goes to the slash-less form. */
function slashRedirect(page: DocsPageLocation, tree: DocsTreeOk): Redirect | null {
  if (page.kind !== 'path') return null;
  const kind = docsPathKind(tree, page.section, page.path, page.ref === null ? 'default' : 'ref').kind;
  if (kind === 'dir' && !page.dirSlash) {
    return { href: docsPageUrl(docsLocation(page, { kind: 'path', section: page.section, path: page.path, dirSlash: true })), note: null };
  }
  if (kind === 'leaf' && page.dirSlash) {
    const to = { kind: 'path', section: page.section, path: page.path, dirSlash: false, view: page.view } as const;
    return { href: docsPageUrl(docsLocation(page, to)), note: null };
  }
  return null;
}

/** What Fetch from origin is doing or how it ended, for a page that has no listing (so no chip): the chip's own
 *  sentences for the states a manual fetch can leave, from the visit's freshness. `null`: nothing to say (no fetch yet,
 *  or one that ran and left the ref unresolved). A `soon` wait (`soonUntil`: the visit's pending retry, or an answered
 *  `fetch-too-soon`) counts down only while `now < until`, so `n` is at least 1 and never reads "again in 0s"; from
 *  `until` on (nothing is due and nothing is pending) the note is what it would be with no `soon`, as the chip's is
 *  (`freshnessChip`). This page has no stamp to fall back to, so that is `null`: an answered `fetch-too-soon` past its
 *  wait is not a `failed` note either. */
function fetchNoteOf(freshness: Freshness, now: number): { state: FreshChipState; text: string } | null {
  const until = soonUntil(freshness);
  if (until !== null) {
    return now < until ? { state: 'soon', text: fillSentence(DOCS_HEAD_TEXT.freshSoon, { n: Math.ceil((until - now) / 1000) }) } : null;
  }
  switch (freshness.s) {
    case 'fetching':
      return { state: 'fetching', text: DOCS_HEAD_TEXT.freshFetching };
    case 'stale-lock':
      return {
        state: 'failed',
        text: freshness.ref === null ? DOCS_HEAD_TEXT.freshStaleLockUnnamed : fillSentence(DOCS_HEAD_TEXT.freshStaleLock, { ref: freshness.ref }),
      };
    case 'refresh-failed': {
      const a = freshness.answer;
      return { state: 'failed', text: fillSentence(DOCS_HEAD_TEXT.freshRefreshFailed, { sentence: a.s === 'failed' ? failureSentence(a.body) : slotSentence(a) }) };
    }
    case 'answered': {
      const f = freshness.fetch;
      if (f.state === 'skipped') return { state: 'local', text: DOCS_HEAD_TEXT.freshLocalRef };
      if (f.state === 'failed') {
        return f.failure.failure === 'remote-branch-absent'
          ? { state: 'local', text: DOCS_HEAD_TEXT.freshLocalOnly }
          : { state: 'failed', text: failureSentence(f.failure) };
      }
      return null;
    }
    default:
      return null;
  }
}

function treeOf(slot: TreeSlot | null): DocsTreeOk | null {
  return slot?.s === 'ok' ? slot.answer.tree : null;
}

/** Whether `page` is a document the tree lists: a path page with no directory slash that the tree answers as a leaf. The body draws
 *  the leaf by it, and the header offers Open in browser by it. */
function isLeafPage(page: DocsPageLocation, tree: DocsTreeOk): boolean {
  return page.kind === 'path' && !page.dirSlash
    && docsPathKind(tree, page.section, page.path, page.ref === null ? 'default' : 'ref').kind === 'leaf';
}

/** A number for each listing answer the visit has held, in the order they were first seen: the programme read's key holds it, so a
 *  new answer (a Refresh, a re-list) is a new read and the same answer never is. An answer is an object the visit replaces, never
 *  mutates, so its identity is its number. */
const answerNumbers = new WeakMap<object, number>();
let answersSeen = 0;
function answerKeyOf(slot: TreeSlot | null): string {
  if (slot?.s !== 'ok') return '';
  let n = answerNumbers.get(slot.answer);
  if (n === undefined) { answersSeen += 1; n = answersSeen; answerNumbers.set(slot.answer, n); }
  return String(n);
}

/** The programme list's redirect (design 4.3, rows 6 and 9), as the screen's `Redirect`: `programmeRedirect` decides it, from the
 *  failed read's word, `why` and context, and says nothing once the page was reached by a redirect (`reached`: the ONE marker,
 *  `note.fallback` at this address). Row 6's note is wave 88's own sentence; row 9's is empty (a marker, no line). Both carry
 *  `others: []`, which is what marks a redirect as a fallback (`targetFallback`), so the page they land on is final. */
function programmeMove(page: PathPage, read: ProgrammeRead, reached: boolean): Redirect | null {
  const state = read.state;
  if (state === null || state.s === 'loading' || state.s === 'ok') return null;
  const body = state.s === 'failed' ? state.body : null;
  const move = programmeRedirect(programmeWordOf(state), body?.why, body ?? {}, page, reached);
  if (move === null) return null;
  const branch = body?.branch;
  const note = move.note === 'not-on-default' && typeof branch === 'string'
    ? fallbackNoteText({ kind: 'not-on-default', branch }) : '';
  return { href: move.href, note, others: NO_OTHERS, capped: false };
}

type PathPage = DocsPageLocation & { kind: 'path' };

export function DocsScreen(p: {
  /** `loaders` may carry a `where` and a `programme` (the default does); one that does not asks no such read and shows today's view. */
  path: string; search: string; loaders?: DocsLoaders & Partial<DocsWhereLoader> & Partial<DocsProgrammeLoader>; parser?: MarkdownParser;
  /** The rich reader's deps. Absent: the default where this browser has a `Worker`, else none. `null`: none. */
  reader?: ReaderDeps | null;
  /** The outside folders' loaders (X2 P2.4): the labels read the index makes and every folder page's reads. */
  folders?: DocsFolderLoaders;
  /** Console settings read. Fixture loaders can opt in without making a network request. */
  readSettings?: (signal: AbortSignal) => Promise<DocsAnswer<DocsSettingsResponse>>;
  /** Where the screen is drawn (the session drawer spec 2026-11-30 4.3). `'page'`, the default, is the console's own page. On
   *  `'drawer'` the screen sets no outside door to reader mode (`setReaderModeHandle`), hands the reader-mode hook the history port
   *  that places nothing (`NO_READER_PLACES`), provides no reader-mode context (so the head draws no reader-mode action and no Layout
   *  row), and tells `DocsReading` to provide no sheet portal. */
  surface?: 'page' | 'drawer';
  /** A count the session drawer raises on each step of its Previous (spec 2026-11-30, D-9236): at each rise the screen honours
   *  the host's incoming fragment again, by the same path it honours it on mount, so the document stepped back to opens at the
   *  place its entry holds. Absent (the page): never, as before. */
  arrival?: number;
  /** Called with `programmePageOf`'s answer for the page shown, at each new one (W98, design 4.2): `null` when the page is no path
   *  page or its listing is not held; otherwise the programme (with its name) or the reason it is the ordinary directory page. The
   *  drawer hands it to `drawerTitle`, which names its sheet's hidden dialog title (the bar the reader sees is the drawer's own,
   *  not this). `at` is the address it is for (the screen's `path + search`), and the call is made
   *  again whenever the address or the answer changes, so a ref-only move with the same answer still names its new address.
   *  Absent: nobody asks. */
  onProgrammePage?: (answer: ProgrammePage | null, at: string) => void;
}): ReactNode {
  const {
    path, search, loaders = DEFAULT_DOCS_LOADERS, parser = DEFAULT_DOCS_PARSER, surface = 'page', arrival,
    reader = typeof Worker === 'function' ? DEFAULT_READER : null, folders = DEFAULT_DOCS_FOLDERS,
  } = p;
  const here = path + search;
  // The Docs host this screen reads and moves through: the one provided above it, or the browser adapter.
  const host = useDocsHost();
  // A layout choice made while this screen is mounted records its host's address; the slot is cleared on unmount only if it is
  // still this screen's.
  useEffect(() => {
    const read = (): string => host.here();
    setReaderLayoutAddress(read);
    return () => { if (readerLayoutAddress() === read) setReaderLayoutAddress(null); };
  }, [host]);
  const parsed = useMemo(() => parseDocsPage(path, search), [path, search]);
  // An outside folder's page (X2 P2.4) is no project page: it has its own head and reads through the folder loaders, so
  // the visit, the banners and `DocsHead` see `null` there, exactly as they do for a page that did not parse.
  const folderPage = parsed.ok && isDocsFolderLocation(parsed.loc) ? parsed.loc : null;
  const parsedPage = parsed.ok && !isDocsFolderLocation(parsed.loc) ? parsed.loc : null;
  // The page every view is handed (X2 P5.1, I-2). A `?variant=` names the layout of one visit, and a Layout choice (the row, the
  // palette) ends it for the rest of that page without moving the address: the one fact "a choice ended the variant at this address"
  // is `layoutPref.ts`'s, and the page is derived from it here, once, so the head's links, the banners', the doc links and Print's all
  // follow from it and none reads the raw address. The screen is told of a choice to draw it again; the canonical redirect below
  // still reads the parsed address, which keeps its variant.
  const [, heardChoice] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onReaderLayout(() => heardChoice()), []);
  const endedAt = readerLayoutChosenAt();
  const page = useMemo(
    () => (parsedPage === null ? null : pageAfterVariantEnded(parsedPage, here, endedAt)), [parsedPage, here, endedAt],
  );
  const visit = useDocsVisit(page, loaders);
  const whereSlot = useDocsWhere(page, loaders);

  // The image queue and the drafted-asset count, one each per visit, stable across renders (DocsAssetContext).
  const [queue] = useState(createFetchQueue);
  const [exportAssets] = useState(createExportAssets);
  const [draftAssets, setDraftAssets] = useState(0);
  const onDraftAsset = useCallback((delta: number) => setDraftAssets((n) => n + delta), []);
  const assets = useMemo<DocsAssetContextValue>(() => ({ loaders, queue, onDraftAsset, exportAssets }), [loaders, queue, onDraftAsset, exportAssets]);
  // The pin a raster leaf's own image settled at, which Share waits for (spec 4.16; refinement (f)). `null`: none has
  // (not a raster leaf, or its image is still loading). The setter is stable, so the image reports once per pin.
  const [leafImage, setLeafImage] = useState<DocPin | null>(null);
  // Export (spec 4.17): what the leaf's body shows (`docs/exportBody.ts`), the page's or text leaf's highlight store (W5h-a's
  // `publish` slot, held here: D-7755), and the page URL the reader was turned off at so Export can save the plain view
  // (refinement (a)). The image registry is `exportAssets`, above, in the images' context.
  const [exportBody, setExportBody] = useState<ExportBody | null>(null);
  const [pageStore, setPageStore] = useState<HighlightStore | null>(null);
  // Print (X2 P6.1 Step 1): what the leaf's body shows, for print (`docs/print/printSource.ts`, as Export's body above), and the
  // control the head's Print row reads (`usePrint`, below, once the tree is known).
  const [printSource, setPrintSource] = useState<PrintSource | null>(null);
  const [plainAt, setPlainAt] = useState<string | null>(null);
  // The one bar (the library 1.1 take-up plan, refinement (i)): a frame mounted at the compact width is on ccrc's bar,
  // and once it is ready its handle comes back here for the head. A width change moves the next mount, never this one.
  const [readerBar, setReaderBar] = useState<ReaderBar | null>(null);
  const compactWidth = useMediaQuery(DOCS_COMPACT_QUERY);
  const barSlot = useMemo<ReaderBarSlot>(() => ({ chrome: readerChromeFor(compactWidth), publish: setReaderBar }), [compactWidth]);
  // Leaving the page brings the reader back, on a later return too (refinement (a)); `setTrail`'s effect has this form.
  useEffect(() => { setPlainAt((at) => (at === null || at === here ? at : null)); }, [here]);
  // Reader mode (X6 XR1.2): the hook is the screen's, so its container wraps the body in every view and the context reaches the
  // head and the body. The outside door (`r`, the palette) reads it through the handle, which is set while this screen is
  // mounted and cleared on unmount only if it is still this screen's.
  const inDrawer = surface === 'drawer';
  const readerMode = useReaderMode({
    doc: readerModeDocKey(page, folderPage), plainView: plainAt === here, ...(inDrawer ? { places: NO_READER_PLACES } : {}),
  });
  const readerControls = readerMode.controls;
  useEffect(() => {
    // The drawer has no reader mode, so it sets no outside door.
    if (inDrawer) return undefined;
    setReaderModeHandle(readerControls);
    return () => { if (readerModeHandle() === readerControls) setReaderModeHandle(null); };
  }, [readerControls, inDrawer]);

  // The default parser's worker is started on mount, so the first leaf does not wait for it (spec 4.3).
  useEffect(() => {
    if (parser === DEFAULT_DOCS_PARSER) docsRunner.prewarm();
  }, [parser]);

  // The Docs highlighter's worker is started on mount too, so the first code block does not wait for its boot
  // (base spec 4.10 "The highlight runner").
  const highlighters = useContext(HighlighterContext);
  // The page's store reaches Export through the context's `publish` slot (refinement (i)). Memoised on the outer value, so
  // `useDocsHighlightStore`'s memo is stable and no render makes a second store.
  // It hands each store on to an outer `publish` too, so a provider above the screen still hears it.
  const withPublish = useMemo<HighlighterContextValue>(() => ({
    ...highlighters,
    publish: (store) => { setPageStore(store); highlighters.publish?.(store); },
  }), [highlighters]);
  useEffect(() => {
    highlighters.docs.prewarm();
  }, [highlighters.docs]);

  // The explicit place (Open in browser, `docs/explicitPlace.ts`): where the reader was TAKEN, which `location.hash` is not, for it
  // follows ordinary scrolling. One receiver, stable, handed to the links and the reader through `ExplicitPlaceContext`, and one
  // piece of state, private to this screen. It is held for the address it was given for and read only while that is the address
  // shown; the effect on `here` drops it once it is not, so a document that was left never gets its place back on a later visit.
  // A return is a new arrival, not that place coming back: a Back or Forward reports the place its entry names, and the drawer's
  // Previous (`arrival`) honours its entry's fragment again, as a link with that fragment would.
  const [place, setPlace] = useState<ExplicitPlace | null>(null);
  const receivePlace = useCallback<ExplicitPlaceReceiver>((fragment, forHref) => setPlace({ fragment, at: forHref }), []);
  useEffect(() => { setPlace((p) => placeFor(p, here)); }, [here]);
  const inDocsTab = useContext(DocsTabContext);

  // A direct load's `#fragment` is honoured once, like a cross-doc link's (refinement (o)). It is the first explicit place too.
  // The drawer's Previous (`arrival`) honours it again, by the same function, for the entry it stepped back to.
  const setFragment = visit.setFragment;
  const honourIncoming = (): void => {
    const incoming = host.incomingFragment();
    if (incoming !== null) {
      setFragment(incoming);
      receivePlace(incoming, here);
    }
  };
  useEffect(() => {
    honourIncoming();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount: `here` is the address the incoming hash belongs to
  }, [setFragment, receivePlace, host]);
  // A screen that mounts with the count already raised (a suspended drawer's sheet coming back after a Previous) runs both
  // effects on that mount: the second call writes the same fragment and the same place for the same address, so it changes
  // nothing.
  useEffect(() => {
    if (arrival !== undefined && arrival > 0) honourIncoming();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- at each rise of `arrival` only, with the address it arrived at
  }, [arrival]);

  // The index: one GET per visit, re-made after a sign-in when it answered `auth`.
  const [index, setIndex] = useState<IndexSlot | null>(null);
  const indexInflight = useRef(false);
  const loadIndex = useCallback(() => {
    if (indexInflight.current) return;
    indexInflight.current = true;
    setIndex((s) => (s?.s === 'ok' ? s : { s: 'loading' }));
    void loaders.projects().then((a) => {
      indexInflight.current = false;
      setIndex(a.s === 'ok' ? { s: 'ok', answer: a.value } : a);
    });
  }, [loaders]);
  const isIndex = page?.kind === 'index';
  useEffect(() => {
    if (isIndex && index === null) loadIndex();
  }, [isIndex, index, loadIndex]);
  useEffect(() => onAuthRegained(() => setIndex((s) => (s?.s === 'auth' ? null : s))), []);
  // One parallel settings read for index links or a possible configured-branch fallback. An absent or unreadable
  // door leaves the Git defaults intact. A version pin or direct Git-default page never needs this read.
  const readSettings = p.readSettings ?? (loaders === DEFAULT_DOCS_LOADERS ? api.docs.settings.read : undefined);
  const needsSettings = page !== null && (page.kind === 'index'
    || (page.ref?.kind === 'bare' && (page.kind !== 'path' || page.at === null)));
  // The same read also serves a document page's tracker rules (X2 P5.2): `wantsSettings` is `needsSettings` or a path page under a reader.
  // Only `needsSettings` makes a page wait (`waitingSettings`): a document never waits for it, so one rendered before the read lands has
  // no item words, and the rules read later reach the next document.
  const wantsSettings = needsSettings || (page !== null && page.kind === 'path' && reader !== null);
  const [settings, setSettings] = useState<{ value?: DocsSettings } | null>(null);
  const rulesRef = useRef<readonly TrackerRule[]>(NO_RULES);
  useLayoutEffect(() => { rulesRef.current = settings?.value?.rules ?? NO_RULES; }, [settings]);
  const trackerReader = useMemo<ReaderDeps | null>(
    () => (reader === null ? null : { ...reader, trackerRules: () => rulesRef.current }), [reader]);
  useEffect(() => {
    if (!wantsSettings || readSettings === undefined || settings !== null) return undefined;
    const abort = new AbortController();
    void readSettings(abort.signal).then((a) => {
      if (abort.signal.aborted) return;
      const checked = a.s === 'ok' ? parseDocsSettings(a.value.settings) : null;
      setSettings(checked?.ok ? { value: checked.settings } : {});
    }, () => { if (!abort.signal.aborted) setSettings({}); });
    return () => abort.abort();
  }, [wantsSettings, readSettings, settings]);
  useEffect(() => onAuthRegained(() => setSettings(null)), []);
  // The outside folders' labels (X2 P2.4): one read per visit of the index, after a sign-in again when it was refused. It is
  // the ONLY folder read the index makes (the paths door is Settings'), and a refusal is one quiet line, never a banner.
  const [folderIdx, setFolderIdx] = useState<FolderIndexSlot | null>(null);
  useEffect(() => {
    if (!isIndex || folderIdx !== null) return undefined;
    let live = true;
    void folders.labels().then((a) => { if (live) setFolderIdx(folderIndexSlot(a)); }, () => undefined);
    return () => { live = false; };
  }, [isIndex, folderIdx, folders]);
  useEffect(() => onAuthRegained(() => setFolderIdx((s) => (s?.s === 'quiet' ? null : s))), []);
  // A labels read answered `caps-unknown` is read once more after the wait `docsRetryPlan` gives it (the slot carries it;
  // the projects read below follows the same rule), once per visit, so a folder group appears without another visit once
  // the server has learned the fleet box's caps (review 3816, carried to X2 P4). The timer ends with the page or the screen.
  const foldersRetried = useRef(false);
  useEffect(() => {
    if (!isIndex || folderIdx?.s !== 'ok' || folderIdx.retryAfterMs === undefined || foldersRetried.current) return undefined;
    const t = setTimeout(() => {
      foldersRetried.current = true;
      setFolderIdx((s) => (s === folderIdx ? null : s));
    }, folderIdx.retryAfterMs);
    return () => clearTimeout(t);
  }, [isIndex, folderIdx]);
  // An auto-class word (`docs-busy` and its kind) is read once more after its wait, like the tree's and the file's
  // (`useDocsVisit`): once per visit, and only if the index is still that same failure when the wait ends. The second
  // failure shows Retry. The timer ends with the page or the screen.
  const indexRetried = useRef(false);
  useEffect(() => {
    if (!isIndex || index === null || index.s !== 'failed' || indexRetried.current) return undefined;
    const plan = docsRetryPlan(index.body);
    if (plan.kind !== 'auto') return undefined;
    const t = setTimeout(() => {
      indexRetried.current = true;
      setIndex((s) => (s === index ? null : s));
    }, plan.afterMs);
    return () => clearTimeout(t);
  }, [isIndex, index]);

  // Every redirect is a replace (M4.R4): canonicalisation, the slash the tree decides, the owner of a worktree.
  const tree = treeOf(visit.tree);
  // The programme list (W98, design 4.2): the listing decides whether a one-segment directory page of `programs` is a programme
  // (`programmePageOf`), and only then is its read asked. A loader with no `programme` asks none (`state` is `null`) and the page
  // is today's directory page.
  const pathPage = page !== null && page.kind === 'path' ? page : null;
  const programmePage: ProgrammePage | null = pathPage !== null && tree !== null ? programmePageOf(pathPage, tree) : null;
  const programmeSlug = programmePage?.kind === 'programme' ? programmePage.slug : null;
  const programmeRead = useProgrammeRead(pathPage, programmeSlug, loaders, answerKeyOf(visit.tree));
  // Keyed by the address and the answer: a move that keeps the answer (a ref-only move between two programme pages of one
  // classification) still tells the listener which address the answer is now for.
  const programmePageKey = JSON.stringify([here, programmePage]);
  const onProgrammePage = useRef(p.onProgrammePage);
  onProgrammePage.current = p.onProgrammePage;
  useEffect(() => { onProgrammePage.current?.(programmePage, here); }, [programmePageKey]); // eslint-disable-line react-hooks/exhaustive-deps -- `programmePageKey` is the address and the answer
  const printRender = useMemo<PrintRender>(() => (reader === null ? DEFAULT_PRINT_RENDER : (src, o) => reader.render(src, o)), [reader]);
  const printControl = usePrint({ source: printSource, page, tree, visit, render: printRender, assets: exportAssets, loaders });
  // Fetch from origin on a page with no listing has no chip to show it: its state is said under the button, and a
  // `soon` wait counts down on the clock.
  const soon = soonUntil(visit.freshness);
  const clock = useNow(1000, soon !== null && Date.now() < soon);
  const [trail, setTrail] = useState<Trail>(NO_TRAIL);
  const [note, setNote] = useState<Note | null>(null);
  // A chain of owner redirects ends when the URL is anything but the one the last of them went to; a note is spent
  // once the URL leaves the one it was written for. (Declared before the redirect effect, which then wins a tie.)
  useEffect(() => {
    setTrail((t) => (t.next === null || t.next === here ? t : NO_TRAIL));
    setNote((n) => {
      if (n === null) return n;
      if (n.at === here) return n.arrived ? n : { ...n, arrived: true };
      return n.arrived ? null : n;
    });
  }, [here]);
  const owned = page === null ? null : ownerRedirect(page, visit.tree);
  const looped = owned !== null && page !== null && leadsBack(owned, page, here, trail);
  const failure = visit.tree?.s === 'failed' ? visit.tree.body : null;
  const waitingSettings = needsSettings && readSettings !== undefined && settings === null;
  // The branch fallback (W88, spec 2026-12-02 2.3): the configured-default arm and the page another branch has, one decision.
  // The address a fallback's note was written for is final (`reachedByFallback`), so a landing page is never asked about again.
  // `undefined` settings mean only "not read yet": a read that failed or answered nothing usable is the Git defaults, as everywhere else here.
  const fb: FallbackAnswer = page === null ? NO_FALLBACK : branchFallback({
    page, tree: treeFactsOf(page, visit.tree), settings: settings?.value ?? (settings === null ? undefined : EMPTY_DOCS_SETTINGS),
    reachedByFallback: note?.fallback === true && note.at === here,
    landedBy: note?.fallback === true && note.at === here ? note.landedBy ?? undefined : undefined, where: whereSlot.state,
  });
  // An unresolved bare name can also resolve as a tag or commit. Wait for settings before choosing between that
  // legacy destination and the Git default for a configured branch that disappeared.
  const resolved = page === null || waitingSettings ? null : docsResolvedRefLocation(page, failure);
  const refRedirect: Redirect | null = fb.answer === 'open'
    ? { href: fb.href, note: fallbackNoteText(fb.note), others: fb.others, capped: fb.capped, landedBy: fb.note }
    : resolved === null ? null : { href: docsPageUrl(resolved), note: null };
  const askWhere = whereSlot.ask;
  useEffect(() => { if (fb.answer === 'ask') askWhere(); }, [fb.answer, here, askWhere]);
  const slash = page !== null && tree !== null ? slashRedirect(page, tree) : null;
  // The programme list's own redirect (rows 6 and 9 of design 4.3): after the slash, which a programme page never takes; it needs a
  // held listing, which an owner redirect never has. `reached` is the one marker: the screen's own fallback note at this address.
  const programmeRedirectNow = pathPage !== null && programmeSlug !== null
    ? programmeMove(pathPage, programmeRead, note?.fallback === true && note.at === here) : null;
  let redirect: Redirect | null = null;
  if (parsed.ok && parsed.canonical !== here) redirect = { href: parsed.canonical, note: null };
  else if (refRedirect !== null) redirect = refRedirect;
  else if (slash !== null) redirect = slash;
  else if (programmeRedirectNow !== null) redirect = programmeRedirectNow;
  else if (!looped) redirect = owned;
  const viaOwner = redirect !== null && redirect === owned;
  const viaRef = redirect !== null && redirect === refRedirect;
  const viaProgramme = redirect !== null && redirect === programmeRedirectNow;
  const target = redirect?.href ?? null;
  const targetNote = redirect?.note ?? (slash !== null && redirect === slash && note?.at === here ? note.text : null);
  // A fallback's note keeps its flag and its carriers through a slash redirect that carries it on (the page it lands on stays final).
  const carriedNote = redirect !== null && redirect === slash && note?.at === here ? note : null;
  const targetFallback = redirect?.others !== undefined
    ? { others: redirect.others, capped: redirect.capped === true, landedBy: redirect.landedBy ?? null }
    : carriedNote?.fallback === true ? carriedNote : null;
  const fallbackRef = useRef(targetFallback);
  fallbackRef.current = targetFallback;
  const fallbackKey = targetFallback === null ? '' : JSON.stringify([targetFallback.others, targetFallback.capped]);
  useEffect(() => {
    if (target === null || target === here) return;
    let live = true;
    // On mount the parent router subscribes after this effect; let it install its popstate listener first.
    queueMicrotask(() => {
      if (!live || host.here() !== here) return;
      if (targetNote !== null) {
        const via = fallbackRef.current;
        setNote({
          at: target, text: targetNote, arrived: false, fallback: via !== null, others: via?.others ?? NO_OTHERS,
          capped: via?.capped ?? false, landedBy: via?.landedBy ?? null,
        });
      }
      if (viaOwner) setTrail((t) => ({ from: [...t.from, here], next: target }));
      // The router never reads the fragment. A new project, ref or pin changes the key the visit holds it under,
      // so hand it to the replacement page as well (refinement (o)).
      const fragment = host.incomingFragment();
      if ((viaOwner || viaRef) && fragment !== null) setFragment(fragment, target);
      // An explicit place held for this address goes with it to the replacement (every kind of redirect: canonical, ref, slash,
      // owner), so Open in browser keeps the effective target and the old address never reaches its href.
      setPlace((p) => placeAfterRedirect(p, here, target));
      host.follow(target + (fragment === null ? '' : `#${fragment}`), { replace: true, from: here });
    });
    return () => { live = false; };
  }, [target, targetNote, fallbackKey, viaOwner, viaRef, here, setFragment, host]);

  // Open in browser (the header's one explicit way to a new browser tab): this document, as the page now holds it, at the explicit
  // place for it, if any. Read during this render, so a context menu, a middle click and Copy link see the current target. None in
  // a Docs tab (it is that tab already), and none unless the tree says this page is a document (not a listing, not a failure).
  const openInBrowserHref = inDocsTab || page === null || tree === null || !isLeafPage(page, tree)
    ? null : openInBrowserUrl(docsPageUrl(page), placeFor(place, here));

  let body: ReactNode;
  if (!parsed.ok) {
    body = (
      <div className="docs-invalid" role="alert">
        <p className="docs-note">{DOCS_PAGE_INVALID_SENTENCE[parsed.why]}</p>
        <DocsPageLink className="docs-hint-link" href={DOCS_PAGE_PREFIX}>{DOCS_VIEW_TEXT.indexLink}</DocsPageLink>
      </div>
    );
  } else if (folderPage !== null) {
    // Keyed by the label: another folder is another read, with its own slot.
    body = <FolderPage key={folderPage.label} loc={folderPage} folders={folders} parser={parser} />;
  } else if (page === null || page.kind === 'index') {
    if (index === null || index.s === 'loading' || (index.s === 'ok' && waitingSettings)) {
      body = <p className="docs-loading">{DOCS_VIEW_TEXT.loading}</p>;
    } else if (index.s === 'ok') body = <DocsIndexView answer={index.answer} folders={folderIdx} settings={settings?.value} />;
    else body = <DocsFailureView answer={index} onRetry={() => { setIndex(null); }} />;
  } else {
    const slot = visit.tree;
    if (slot === null || slot.s === 'loading' || viaRef || viaProgramme || (waitingSettings && failure?.failure === 'unresolved-ref')) {
      body = <p className="docs-loading">{DOCS_VIEW_TEXT.loading}</p>;
    } else if (slot.s === 'ok') {
      const t = slot.answer.tree;
      const leaf = isLeafPage(page, t);
      body = leaf && page.kind === 'path'
        ? <DocsLeaf visit={visit} tree={t} page={page} parser={parser} reader={plainAt === here ? null : trackerReader} onLeafImage={setLeafImage} />
        : pathPage !== null && programmePage?.kind === 'programme' && programmeRead.state !== null
          ? (
            <ProgrammeListView
              page={pathPage} programme={programmePage} read={{ state: programmeRead.state, retry: programmeRead.retry }}
              surface={inDrawer ? 'drawer' : 'page'} arrival={arrival} refresh={visit.refreshManual}
            />
          )
          : <DocsTreeView tree={t} page={page} />;
    } else if (isOwnedElsewhere(slot) && typeof slot.body.owner === 'string' && !looped) {
      body = <p className="docs-loading">{fillSentence(DOCS_VIEW_TEXT.redirecting, { owner: slot.body.owner })}</p>;
    } else {
      const suggestHref = (name: string): string => {
        const ref = parseDocsRef(name);
        return ref === null ? here : docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref }));
      };
      body = (
        <>
          <DocsFailureView
            answer={slot} onRetry={visit.retryTree} suggestHref={suggestHref}
            onFetchFromOrigin={canFetchUnresolvedRef(page.ref) ? visit.fetchFromOrigin : undefined}
            fetching={visit.freshness.s === 'fetching'} fetchNote={fetchNoteOf(visit.freshness, soon === null ? clock : Date.now())}
          />
          {looped && <p className="docs-note">{DOCS_VIEW_TEXT.redirectLoop}</p>}
        </>
      );
    }
  }
  // The line under today's not-found body or failure view (W88): the lookup could not say whether another branch has the
  // page, or (W90) the page a fallback landed on in this visit lacks it: the landed lines (landed on the default branch, landed on
  // a branch, or a configured default branch that is gone).
  if (fb.answer === 'line' && page !== null && page.kind !== 'index' && !viaRef) {
    const failed = whereSlot.failed;
    let sentence: string;
    let retry = false;
    // W90: a landing page that lacks the page re-reads the same address on Retry (the tree, never a where ask, never a move).
    let onRetry: () => void = whereSlot.retry;
    if (fb.line === 'landed') {
      sentence = fb.branch === null ? DOCS_VIEW_TEXT.fallbackLandingDefault : fillSentence(DOCS_VIEW_TEXT.fallbackLandingBranch, { branch: fb.branch });
      retry = true;
      onRetry = visit.retryTree;
    } else if (fb.line === 'configured-gone') {
      sentence = fillSentence(DOCS_VIEW_TEXT.fallbackLandingConfiguredGone, { branch: fb.branch });
    } else if (fb.line === 'bounded') {
      const reason = fb.reason;
      switch (reason.kind) {
        case 'refs': sentence = fillSentence(DOCS_VIEW_TEXT.fallbackLineRefsChecked, { checked: reason.checked, refs: reason.refs }); break;
        case 'shallow': sentence = DOCS_VIEW_TEXT.fallbackLineShallow; break;
        // A comparison that ran out of time may finish on another ask: the one bounded reason a retry can cure.
        case 'unmeasured': sentence = DOCS_VIEW_TEXT.fallbackLineCompareTimedOut; retry = true; break;
        case 'comparisons': sentence = DOCS_VIEW_TEXT.fallbackLineBounded; break;
      }
    } else if (fb.line === 'unsupported') {
      sentence = DOCS_VIEW_TEXT.fallbackLineUnsupported;
    } else if (failed !== null && failed.s === 'no-docs-route') {
      // A server with no where route has just served this page, so the standing "predates Docs" sentence is not true here.
      sentence = DOCS_VIEW_TEXT.fallbackLineNoRoute;
    } else {
      // The decision says `unmeasured` only for a ask the slot holds as failed: its absence is a defect, never a sentence.
      if (failed === null) throw new Error('the where slot holds no failure for an unmeasured line');
      sentence = fillSentence(DOCS_VIEW_TEXT.fallbackLineUnmeasured, { sentence: failed.s === 'failed' ? failureSentence(failed.body) : slotSentence(failed) });
      retry = failed.s === 'failed' ? docsRetryPlan(failed.body).kind !== 'none' : failed.s !== 'auth';
    }
    body = (
      <>
        {body}
        <p className="docs-note docs-fallback-line">{sentence}</p>
        {retry && <Button variant="ghost" className="docs-fail-action" onClick={onRetry}>Retry</Button>}
      </>
    );
  }
  const screen = (
    <DocsAssetContext value={assets}>
      {/* In the drawer the value is `null`, the context's own default: no head action and no Layout row, whatever a provider above says. */}
      <ReaderModeContext value={inDrawer ? null : readerMode.value}>
        <div className="docs-screen" data-draft-assets={draftAssets}>
          {page !== null && (
            <PrintControlContext value={printControl}>
              <DocsHead
                page={page} visit={visit} tree={tree} leafImage={leafImage} exportBody={exportBody} pageStore={pageStore}
                exportAssets={exportAssets} plainView={plainAt === here} onPlainView={() => setPlainAt(here)}
                readerBar={readerBar} openInBrowserHref={openInBrowserHref} explicitPlace={placeFor(place, here)?.fragment ?? null}
              />
            </PrintControlContext>
          )}
          {/* A note with no words and no carriers is only the marker (the programme list's row 9): nothing is drawn for it. */}
          {note?.at === here && (note.text !== '' || note.others.length > 0) && (
            <p className="docs-note docs-redirect-note" role="status">
              {note.text}
              {note.others.length > 0 && (
                <>
                  {' '}{DOCS_VIEW_TEXT.fallbackAlsoOn}
                  {note.others.map((o, i) => (
                    <span key={o.name}>
                      {i === 0 ? ' ' : ', '}
                      {o.href === null ? o.name : <DocsPageLink href={o.href}>{o.name}</DocsPageLink>}
                    </span>
                  ))}
                  {/* Whether the list is capped is the decision's (`capped`); the screen only says it. */}
                  {note.capped && <>{' '}{fillSentence(DOCS_VIEW_TEXT.fallbackListCapped, { max: DOCS_WHERE_MAX_LISTED })}</>}
                </>
              )}
            </p>
          )}
          {page !== null && page.kind !== 'index' && tree !== null && (
            <DocsBanners page={page} tree={tree} file={visit.file} draftAssets={draftAssets} onRelist={visit.retryTree} />
          )}
          <ExportBodyContext value={setExportBody}>
            <PrintSourceContext value={setPrintSource}>
              <ReaderBarContext value={barSlot}>
                <HighlighterContext value={withPublish}>
                  <ExplicitPlaceContext value={receivePlace}>
                    {/* Always, in every view, with no key: adding the container remounts nothing (spec 4.1). */}
                    <DocsReading reading={readerMode.container} portal={!inDrawer}>{body}</DocsReading>
                  </ExplicitPlaceContext>
                </HighlighterContext>
              </ReaderBarContext>
            </PrintSourceContext>
          </ExportBodyContext>
        </div>
      </ReaderModeContext>
    </DocsAssetContext>
  );
  // The host this screen resolved, provided to everything it renders: a reader part never chooses an adapter.
  return <DocsHostContext value={host}>{screen}</DocsHostContext>;
}
