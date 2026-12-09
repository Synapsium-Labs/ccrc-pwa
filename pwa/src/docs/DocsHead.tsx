// The Docs header (spec 2026-10-01 4.4's layout, 4.5; W5 part 1 Task 10): back (up one level, never
// `history.back()`: a deep link has no history), the crumbs (on a phone the last two behind a leading `…`), the truth
// line (the served ref, the short commit with copy commit, how the ref was chosen, a leaf's source, badge and size,
// and the freshness chip), the actions (View on GitHub, Share, Export, Open committed version) and "Updated to <short>". A pure
// renderer of the page, the visit and the tree answer: it starts no request, and the chip's tap is the visit's
// `refreshManual`. Every draft word is `entryView`'s through `ENTRY_BADGE_TEXT`, the one badge function the rows use
// too (M4.T7). Share (spec 4.16) opens ShareSheet over shareTargetFor's answer and makes no request either; Export
// (spec 4.17) follows Share on a leaf: exportStateFor decides, and ExportSheet builds and saves.
// Under DOCS_COMPACT_QUERY (600 CSS px) a leaf page draws the phone head instead, `PhoneHead`, one shell in two states at
// the same place. The compact row (the phone-header plan of 2026-11-03): back, where and what, Share and Export as icons,
// and Page details, which opens a panel holding the crumbs, the truth line and the link actions (`CompactControls`,
// `CompactPanelTail`). Once the leaf's reader frame is ready on ccrc's bar, the one bar (`OneBarControls`, the library 1.1
// take-up plan): back, the title opening that panel with worded actions, the reader's tools, and the reading line; this
// phone-born bar remains on widening. While the tree is not `ok` the compact width draws back and the crumbs
// (`CompactHead`). Other pages retain the existing header: at a wider
// viewport, one row and one dense line (desk-nav Part B, D-8101), with back, crumbs and actions sharing `HeadRow`, action
// words giving way first, and the dense truth line below. A leaf's row ends in Page details too (SC5.2, an icon at every stage,
// `usePageDetails`), whose panel (`DeskPageDetails`) follows the row: Print, Layout, Comment and the artifacts, and, under a coarse pointer at the row's last stage, View on GitHub. A desktop-born reader keeps its frame bar on narrowing.
import {
  useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import {
  DOCS_CLASS_CAP, DOCS_STALE_MS, contentClass, docListPinKey, docsApi, docSectionTakesComments, docsPageUrl, entryView, githubBlobUrl,
  isDocsFolderLocation, type DocContentClass, type DocListPin, type DocPin, type DocsFolderLocation, type DocsPageLocation, type DocsShowOk, type DocsTreeOk,
  type EntryBadge, type EntryMode, type GithubTarget,
} from '../../../shared/docs';
import { doorMark } from '../command/door';
import { formatAge } from '../fleet/formatReset';
import { NO_SUBSCRIPTION, openExternal } from '../lib/markdown';
import { NEW_TAB_WORDS } from '../lib/docTab';
import { FLEET_PATH } from '../lib/routes';
import { useFollowLink } from '../lib/useTabLink';
import { DESK_QUERY, useMediaQuery } from '../lib/useMediaQuery';
import { Button, Icon, useNow, type IconName } from '@overlord/ui';
import { docsLocation } from './docsLinks';
import { pageHeadKey } from './docsLinkBase';
import { ArtifactList } from './artifact/ArtifactList';
import { artifactPageKey, useArtifactPageStay } from './artifact/useArtifacts';
import { DocCommentsMount } from './comments/DocComments';
import { commentPathOffered, commentSizeOffered } from './comments/commentWords';
import { drawerFold, drawerLineTwo, type DrawerLineTwo, type DrawerTruthFacts } from './docsDrawerPolicy';
import { DrawerBarLead, DrawerBarTail, useDrawerBar } from './drawerBar';
import {
  DESK_DETAILS_TEXT, ROW_FOLD_STAGE, ROW_GITHUB_MOVE_STAGE, ROW_OPEN_MOVE_STAGE, deskDetailsNoteFor, fullHeadFormFor, githubLeavesRowFor, headLayoutFor,
  isLeafPage, rowStagesFor,
  type FullHeadForm, type RowStage,
} from './docsHeadWords';
import {
  DOCS_FOLDER_TEXT, DOCS_HEAD_TEXT, DOCS_TOOL_TEXT, ENTRY_BADGE_TEXT, EXPORT_WAIT_TEXT, GITHUB_REFUSAL_TEXT, VIA_SENTENCE,
  failureSentence, fillSentence, kib, relationSentence, servedRefText, shortCommit, slotSentence, worktreeLabel,
} from './docsText';
import { SECTION_LABEL, docsPathKind, githubTargetFor } from './docsTree';
import { DocsPageLink } from './DocsTreeView';
import type { DocsNotOk } from './failures';
import { folderActions, folderTruthLine, utcMinuteText } from './folderPage';
import { copyText, shareTargetFor, type ShareOpened } from './share';
import { ShareSheet } from './ShareSheet';
import { docMarkdownSource } from './DocMarkdown';
import { ExportSheet } from './ExportSheet';
import { PrintControlContext } from './print/usePrint';
import { PRINT_ROW_TEXT, printPreparing } from './print/printWords';
import type { ExportRequest, ExportSource } from './export/exportInput';
import type { ExportWait } from './export/policy';
import { showBytes } from './objectUrls';
import type { ExportBody } from './exportBody';
import type { ExportAssets } from './export/exportAssets';
import type { HighlightStore } from '../lib/highlightStore';
import { rangeHasTextView } from './range/rangePolicy';
import { decodeRangeBytes } from './range/rangeText';
import { pinCommit, pinFor, samePin, type DocsVisit, type FileSlot, type Freshness, type RangeOpened } from './useDocsVisit';
import { oneBarTools, type ReaderCommand, type ReaderLayout } from './reader/policy';
import { READER_LAYOUTS_OFFERED } from './reader/offeredLayouts';
import { chooseReaderLayout, onReaderLayout } from './reader/layoutPref';
import { READER_LAYOUT_TEXT, READER_MODE_TEXT } from './reader/readerModeWords';
import type { ReaderBar, ReaderProgress } from './readerBar';
import { ReaderModeContext, type ReaderModeContextValue, type ReaderModeFrame } from './useReaderMode';

type Leaf = DocsPageLocation & { kind: 'path' };
type TreePage = Exclude<DocsPageLocation, { kind: 'index' }>;

const SEP = ' · ';
/** `sourceDraft` after its `{badge}`, so a draft source can draw its badge as the `.docs-badge` the rows draw. */
const SOURCE_DRAFT_TAIL = DOCS_HEAD_TEXT.sourceDraft.slice(DOCS_HEAD_TEXT.sourceDraft.indexOf('{badge}') + '{badge}'.length);
/** The truth line's clause for a stat-pinned draft once its range read finished (X2 P6.1 Step 0c; spec 4.3 "The pin"): when its bytes were
 *  read. A committed document's bytes are named by its commit, so it says nothing of the kind. Local, as the Docs words file is held. */
const READ_AT_TEXT = 'as read at {time}';

function modeOf(page: DocsPageLocation): EntryMode {
  return page.kind !== 'index' && page.ref !== null ? 'ref' : 'default';
}

/** The size the tree listing holds for the file a leaf page opens (review 5549 F3): the draft's where the page opens a draft, else
 *  the committed side's. `null` is one answer, "the listing names no size for it": no such file, a file that opens nothing, a
 *  listing with no size, and a version page (it reads another commit's blob, which the listing at the served commit does not size). */
function listedSizeOf(tree: DocsTreeOk, page: Leaf): number | null {
  if (page.at !== null) return null;
  const k = docsPathKind(tree, page.section, page.path, modeOf(page));
  const pin = pinFor(tree, page);
  if (k.kind !== 'leaf' || pin === null) return null;
  const size = pin.kind === 'draft' ? k.entry.draft?.size : k.entry.committed?.size;
  return typeof size === 'number' ? size : null;
}

function notOkSentence(answer: DocsNotOk): string {
  return answer.s === 'failed' ? failureSentence(answer.body) : slotSentence(answer);
}

/** Where back goes (spec 4.4: "up one level"): a leaf or a directory to its parent directory or its section, a
 *  section to its project, a project to the index, the index to the fleet (`FLEET_PATH`). The page's ref is kept; `view` is
 *  dropped. */
export function docsUpHref(page: DocsPageLocation | DocsFolderLocation): string {
  if (isDocsFolderLocation(page)) {
    // An outside folder (X2 P2.4): a leaf or a directory to its parent directory or its section, a section to the folder's
    // root, the root to the index.
    if (page.kind === 'folder') return docsPageUrl({ kind: 'index' });
    if (page.kind === 'folder-section') return docsPageUrl({ kind: 'folder', label: page.label });
    const cut = page.path.lastIndexOf('/');
    return docsPageUrl(cut < 0
      ? { kind: 'folder-section', label: page.label, section: page.section }
      : { kind: 'folder-path', label: page.label, section: page.section, path: page.path.slice(0, cut), dirSlash: true });
  }
  switch (page.kind) {
    case 'index':
      return FLEET_PATH;
    case 'project':
      return docsPageUrl(docsLocation(page, { kind: 'index' }));
    case 'section':
      return docsPageUrl(docsLocation(page, { kind: 'project' }));
    case 'path': {
      const cut = page.path.lastIndexOf('/');
      return docsPageUrl(docsLocation(page, cut < 0
        ? { kind: 'section', section: page.section }
        : { kind: 'path', section: page.section, path: page.path.slice(0, cut), dirSlash: true }));
    }
  }
}

/** One crumb: its label and the page it links. The last crumb is the page itself (rendered, not linked). */
export interface DocsCrumb { readonly label: string; readonly href: string }

/** The crumbs from the index down to `page`, each keeping the page's ref (refinement (q)). */
export function docsCrumbs(page: DocsPageLocation | DocsFolderLocation): DocsCrumb[] {
  if (isDocsFolderLocation(page)) {
    // An outside folder (X2 P2.4): Docs, the folder as `~label`, its section, then each directory of the path.
    const folderCrumbs: DocsCrumb[] = [
      { label: DOCS_HEAD_TEXT.index, href: docsPageUrl({ kind: 'index' }) },
      { label: '~' + page.label, href: docsPageUrl({ kind: 'folder', label: page.label }) },
    ];
    if (page.kind === 'folder') return folderCrumbs;
    folderCrumbs.push({
      label: SECTION_LABEL[page.section],
      href: docsPageUrl({ kind: 'folder-section', label: page.label, section: page.section }),
    });
    if (page.kind === 'folder-section') return folderCrumbs;
    const names = page.path.split('/');
    names.forEach((label, i) => {
      const last = i === names.length - 1;
      folderCrumbs.push({
        label,
        href: docsPageUrl({
          kind: 'folder-path', label: page.label, section: page.section, path: names.slice(0, i + 1).join('/'),
          dirSlash: last ? page.dirSlash : true,
        }),
      });
    });
    return folderCrumbs;
  }
  const crumbs: DocsCrumb[] = [{ label: DOCS_HEAD_TEXT.index, href: docsPageUrl(docsLocation(page, { kind: 'index' })) }];
  if (page.kind === 'index') return crumbs;
  crumbs.push({ label: page.project, href: docsPageUrl(docsLocation(page, { kind: 'project' })) });
  if (page.kind === 'project') return crumbs;
  crumbs.push({ label: SECTION_LABEL[page.section], href: docsPageUrl(docsLocation(page, { kind: 'section', section: page.section })) });
  if (page.kind === 'section') return crumbs;
  const parts = page.path.split('/');
  parts.forEach((label, i) => {
    const last = i === parts.length - 1;
    const to = { kind: 'path', section: page.section, path: parts.slice(0, i + 1).join('/'), dirSlash: last ? page.dirSlash : true } as const;
    crumbs.push({ label, href: docsPageUrl(docsLocation(page, to)) });
  });
  return crumbs;
}

/** View on GitHub's and Share's target (spec 3.11, 4.4, 4.16): `docsTree.ts`'s, re-exported for the callers that import
 *  it from the header. */
export { githubTargetFor };

/** A leaf's source (spec 4.5). `badge` null on a draft: the opened draft pin's entry no longer opens a draft in
 *  this tree (the pin outlived a re-list); `worktreePath` null: the drafts are no longer held by one worktree. */
type LeafSource =
  | { readonly kind: 'none' }
  | { readonly kind: 'committed'; readonly viewCommitted: boolean }
  /** The version view (rich-docs spec G6): the committed bytes at `commit`, the page's `at`. */
  | { readonly kind: 'version'; readonly commit: string }
  | { readonly kind: 'draft'; readonly badge: EntryBadge | null; readonly label: string; readonly worktreePath: string | null };

function leafSource(tree: DocsTreeOk, page: Leaf, opened: DocListPin | null): LeafSource {
  if (opened === null) return { kind: 'none' };
  if (opened.kind === 'committed' && page.at !== null) return { kind: 'version', commit: opened.commit };
  if (opened.kind === 'committed') return { kind: 'committed', viewCommitted: page.view === 'committed' };
  const d = tree.drafts;
  const e = tree.entries.find((x) => x.section === page.section && x.path === page.path);
  const badge = e === undefined ? null : entryView(e, d, modeOf(page)).badge;
  return d.state === 'holder'
    ? { kind: 'draft', badge, label: worktreeLabel(d.worktree), worktreePath: d.worktree.path }
    : { kind: 'draft', badge, label: opened.branch, worktreePath: null };
}

/** The pin the leaf has open: the visit's file slot's, else the one the tree implies (nothing read yet). */
function openedPin(tree: DocsTreeOk, page: Leaf, file: DocsVisit['file']): DocListPin | null {
  return file.s === 'none' ? pinFor(tree, page) : file.pin;
}

function badgeText(badge: EntryBadge | null): string {
  return badge === null ? DOCS_HEAD_TEXT.sourceDraftUnbadged : ENTRY_BADGE_TEXT[badge];
}

/** The truth line's source for a leaf (spec 4.5): `committed`, `committed (view=committed)`, `version <short>` (a page
 *  with `at`), or `draft · <state> in <worktree label>`. `opened` is the pin the leaf opened; null = nothing opened yet (or nothing
 *  to open), which reads "nothing opened". */
export function truthSource(tree: DocsTreeOk, page: Leaf, opened: DocListPin | null): string {
  const s = leafSource(tree, page, opened);
  switch (s.kind) {
    case 'none':
      return DOCS_HEAD_TEXT.sourceNone;
    case 'committed':
      return s.viewCommitted ? DOCS_HEAD_TEXT.sourceViewCommitted : DOCS_HEAD_TEXT.sourceCommitted;
    case 'version':
      return fillSentence(DOCS_HEAD_TEXT.sourceVersion, { short: shortCommit(s.commit) });
    case 'draft':
      return fillSentence(DOCS_HEAD_TEXT.sourceDraft, { badge: badgeText(s.badge), label: s.label });
  }
}

/** Whether Share is offered on `page`, and on what (spec 4.5, 4.16; M4.SH8, M4.EX12). The header draws no actions until
 *  the tree slot is `ok`, so Share is hidden before then. Past that:
 *  - `absent`: no Share here: the index, a full-screen mockup (`frame=full`), or a path this listing does not hold
 *    (no GitHub counterpart, as for View on GitHub; refinement (m));
 *  - `updating`: a leaf that does not show `pinFor`'s pin yet: its first read is in flight, a re-list moved the pin and
 *    the new read is in flight, or its raster image has not settled (refinements (f), (h)). `to` is the commit it is
 *    moving to (a draft pin's holder HEAD);
 *  - `ready`: what the page opened, for `shareTargetFor`.
 *  Here and not in `share.ts` (refinement (o)): the header renders under tests that mock `share.ts` to `copyText`. */
export type ShareState =
  | { readonly s: 'absent' }
  | { readonly s: 'updating'; readonly to: string }
  | { readonly s: 'ready'; readonly opened: ShareOpened };

export function shareStateFor(
  page: DocsPageLocation, tree: DocsTreeOk, file: FileSlot, leafImage: DocPin | null,
): ShareState {
  if (page.kind === 'index' || (page.kind === 'path' && page.frame === 'full')) return { s: 'absent' };
  if (githubTargetFor(page, tree) === null) return { s: 'absent' };
  const none: ShareState = { s: 'ready', opened: { kind: 'none' } };
  if (page.kind !== 'path') return none;
  const k = docsPathKind(tree, page.section, page.path, modeOf(page));
  const expected = pinFor(tree, page);
  // A directory, or a leaf that opens nothing (a symlink, a submodule, a withheld new file): refinement (r).
  if (k.kind !== 'leaf' || expected === null) return none;
  const updating: ShareState = { s: 'updating', to: pinCommit(expected) };
  const readyAt = (pin: DocListPin, show: DocsShowOk | null): ShareState => ({ s: 'ready', opened: { kind: 'file', pin, show } });
  if (contentClass(page.path) === 'raster') {
    // `DocImage` refuses a raster over its class cap and never loads it, as nothing is read for a file slot's
    // `too-large`: the leaf is ready at `pinFor`'s pin.
    const size = expected.kind === 'draft' ? k.entry.draft?.size : k.entry.committed?.size;
    if (typeof size === 'number' && size > DOCS_CLASS_CAP.raster) return readyAt(expected, null);
    return leafImage !== null && samePin(leafImage, expected) ? readyAt(expected, null) : updating;
  }
  // `none` at a leaf that opens a file is a class Docs does not preview (`other`): nothing is read until Download, so
  // the leaf is ready at `pinFor`'s pin (refinement (q)).
  if (file.s === 'none') return contentClass(page.path) === 'other' ? readyAt(expected, null) : updating;
  if (file.s === 'loading') return updating;
  // A same-blob re-list rebinds only an `ok` slot's pin (`useDocsVisit`'s settle effect), so a settled slot that is not
  // `ok` (failed, changing, too-large, a client slot) still carries the older pin. It shows no bytes, so the page
  // serves the tree's commit: ready at `pinFor`'s pin with no answer, as refinement (f) settles a failed raster. Only
  // an `ok` slot's body can still be the old one, so only it waits for the new read (a held body in flight).
  if (file.s !== 'ok') return readyAt(expected, null);
  return samePin(file.pin, expected) ? readyAt(file.pin, file.answer.show) : updating;
}

/** Whether Export is offered on `page`, and on what (spec 4.5, 4.17; M4.SH3, M4.SH8, M4.EX12, M4.EX15; refinements (a),
 *  (j), (k)). Only a leaf has Export, never in `frame=full`; the header draws no actions until the tree slot is `ok`.
 *  - `absent`: a leaf that opens nothing (a withheld new file, a symlink, a submodule); class `other`; an over-cap
 *    raster; a file slot that settled with no bytes to show (refinement (k));
 *  - `updating`: the leaf does not show `pinFor`'s pin yet (its read, or its raster image, is in flight);
 *  - `waiting`: disabled, with why (`ExportWait`);
 *  - `plain-view`: the reader frame shows the leaf; a tap turns it off so Export saves the plain view (refinement (a));
 *  - `ready`: what to export. `part` (X2 P6.1 Step 0c): the document is shown in parts and the source is the part on screen.
 *  Here and not in a module the header imports from `share.ts`: Share's refinement (o). */
export type ExportState =
  | { readonly s: 'absent' }
  | { readonly s: 'updating'; readonly to: string }
  | { readonly s: 'waiting'; readonly why: ExportWait }
  | { readonly s: 'plain-view' }
  | { readonly s: 'ready'; readonly source: ExportSource; readonly part?: true };

export interface ExportInputs {
  /** What the leaf's body shows; `null`: nothing published (it is formatting, or nothing is mounted). */
  readonly body: ExportBody | null;
  /** The page's or text leaf's store; `null`: none published. */
  readonly store: HighlightStore | null;
  /** `store.settled()`, read by the caller so the header re-renders when it settles. */
  readonly settled: boolean;
  /** The visit's image registry; `null`: none, so a raster leaf never readies. */
  readonly assets: ExportAssets | null;
  /** What the range read of the page gave (`DocsVisit.rangeOpened`); absent or `null`: none has (X2 P6.1 Step 0c). */
  readonly ranged?: RangeOpened | null;
}

const EXPORT_ABSENT: ExportState = { s: 'absent' };
const exportWaits = (why: ExportWait): ExportState => ({ s: 'waiting', why });

/** A mockup's Export (class `html`; spec 4.17's table, 5.6.9; rows M5.EX6): no body yet is "Preparing…" (the parse or the
 *  plan is not done); the render gate waiting is "Render the mockup first"; a page the pre-scan refused (`plain`) and a
 *  planned attempt (`mockup`), each for the text shown, are ready (assets still loading are awaited by the builder, not
 *  here); a body for another text is "Preparing…" again. */
function htmlExportState(b: ExportBody | null, text: string, pin: DocPin, show: DocsShowOk): ExportState {
  if (b === null) return exportWaits('preparing');
  if (b.kind === 'gate') return exportWaits('render-first');
  if (b.kind === 'plain' && b.text === text) return { s: 'ready', source: { kind: 'plain', pin, show, body: b } };
  if (b.kind === 'mockup' && b.text === text) return { s: 'ready', source: { kind: 'mockup', pin, show, doc: b.doc, assets: b.assets } };
  return exportWaits('preparing');
}

/** Whether a body says it is one part of a text above 2 MiB (`part`, set by whatever draws it inside the parts). */
function isPartBody(b: ExportBody): boolean {
  return (b.kind === 'tree' || b.kind === 'plain' || b.kind === 'text') && b.part === true;
}

/** What a Markdown or text body published says to Export, once the leaf's pin is settled. `shows`: whether a body's text is
 *  what the page shows: the whole text the page read (a file read whole, or a document read by range: the text of the bytes
 *  that read gave). `show`: the file answer the leaf shows, `null` for a document read by range. What is ready is the part on
 *  screen when the body says it is one (`part`, set by the body drawn inside the parts; its text is the part's, so `shows`
 *  does not ask), and the leaf that shows no text (`none`) has no Export. */
function bodyExportState(
  cls: DocContentClass, b: ExportBody | null, shows: (text: string) => boolean, pin: DocPin, show: DocsShowOk | null, x: ExportInputs,
): ExportState {
  if (b === null) return exportWaits('formatting');
  if (b.kind === 'none') return EXPORT_ABSENT;
  if (cls === 'markdown' && b.kind === 'reader') return { s: 'plain-view' };
  if (cls === 'markdown' && b.kind === 'gate') return exportWaits('gate');
  const part = isPartBody(b);
  const ready = (source: ExportSource): ExportState => (part ? { s: 'ready', source, part: true } : { s: 'ready', source });
  if (b.kind === 'plain' && (part || shows(b.text))) return ready({ kind: 'plain', pin, show, body: b });
  if (cls === 'markdown' && b.kind === 'tree' && (part || shows(b.text))) {
    return x.store === null || !x.settled ? exportWaits('highlighting') : ready({ kind: 'tree', pin, show, body: b, store: x.store });
  }
  if (cls === 'text' && b.kind === 'text' && (part || shows(b.text))) {
    if (b.lang === null) return ready({ kind: 'text', pin, show, body: b, store: null });
    return x.store === null || !x.settled ? exportWaits('highlighting') : ready({ kind: 'text', pin, show, body: b, store: x.store });
  }
  return exportWaits('formatting');
}

/** Export of a document read by range (X2 P6.1 Step 0c; spec 4.3 "The pin", "Markdown in parts"): the leaf's file slot is `stat-pinned`
 *  or `too-large`, and the bytes it shows are the part on screen under the OPENED pin the read gave (`x.ranged`), so there is no
 *  answer to take `show` from. The body is compared with the text of the bytes the read gave, as a whole read's is with its
 *  answer's: a part that fell back to the plain view, or the tree, of its own text is no such body, so Export waits for the one
 *  that is. The bytes are decoded here, after the class check and through the leaf's own memoised decoder (the leaf decoded the
 *  same array to show them), so a read of an image, a PDF or any other download is never decoded. A body that says it is a part
 *  (a text above 2 MiB, shown in parts: `isPartBody`) is the part on screen, and is ready as one. Only a class with a view above its cap (Markdown, text) has one. A read that has given no bytes (in progress, cancelled,
 *  failed, past the range ceiling) leaves nothing to export, so there is no Export, as there is none for any file slot that settled
 *  with no bytes (refinement (k)). */
function rangeExportState(cls: DocContentClass, expected: DocListPin, x: ExportInputs): ExportState {
  if (!rangeHasTextView(cls)) return EXPORT_ABSENT;
  const ranged = x.ranged ?? null;
  if (ranged === null || !samePin(ranged.pin, expected)) return EXPORT_ABSENT;
  // The leaf hands the visit the bytes of a class with a text view only (`RangeOpened.bytes`), so none here is a read with nothing
  // to compare a body with: no Export, as for a read that gave no bytes.
  const bytes = ranged.bytes;
  if (bytes === undefined) return EXPORT_ABSENT;
  return bodyExportState(cls, x.body, (t) => t === decodeRangeBytes(bytes).text, ranged.pin, null, x);
}

export function exportStateFor(page: DocsPageLocation, tree: DocsTreeOk, file: FileSlot, x: ExportInputs): ExportState {
  if (page.kind !== 'path' || page.frame === 'full') return EXPORT_ABSENT;
  const k = docsPathKind(tree, page.section, page.path, modeOf(page));
  const expected = pinFor(tree, page);
  if (k.kind !== 'leaf' || expected === null) return EXPORT_ABSENT;
  const cls = contentClass(page.path);
  if (cls === 'other' || cls === 'pdf') return EXPORT_ABSENT;
  const updating: ExportState = { s: 'updating', to: pinCommit(expected) };
  if (cls === 'raster') {
    const size = expected.kind === 'draft' ? k.entry.draft?.size : k.entry.committed?.size;
    if (typeof size === 'number' && size > DOCS_CLASS_CAP.raster) return EXPORT_ABSENT;
    // A draft image with no fingerprint is read by range and registered under its opened pin (the snapshot's digest),
    // which the listing's pin does not hold: it exports nothing here.
    if (expected.kind === 'draft' && expected.fp === null) return EXPORT_ABSENT;
    const held = x.assets?.get(docsApi.file(page.project, expected));
    if (held === undefined || held.s === 'loading') return updating;
    if (held.s === 'failed') return exportWaits('image-failed');
    return held.asset.kind === 'raster' ? { s: 'ready', source: { kind: 'raster', pin: expected, asset: held.asset } } : EXPORT_ABSENT;
  }
  if (file.s === 'none' || file.s === 'loading') return updating;
  if (file.s === 'stat-pinned' || file.s === 'too-large') return rangeExportState(cls, expected, x);
  if (file.s !== 'ok') return EXPORT_ABSENT;
  if (!samePin(file.pin, expected)) return updating;
  const pin = file.pin;
  const show = file.answer.show;
  if (cls === 'svg') {
    const bytes = file.answer.contentClass === 'svg' ? showBytes(show) : null;
    return bytes === null ? EXPORT_ABSENT : { s: 'ready', source: { kind: 'svg', pin, show, bytes } };
  }
  const src = docMarkdownSource(show);
  if (src.kind === 'no-bytes') return EXPORT_ABSENT;
  const b = x.body;
  if (cls === 'html') return htmlExportState(b, src.text, pin, show);
  return bodyExportState(cls, b, (t) => t === src.text, pin, show, x);
}

/** The freshness chip's `data-state` (spec 4.5's table). */
export type FreshChipState = 'none' | 'never' | 'ok' | 'local' | 'failed' | 'fetching' | 'soon';
type FreshChipFacts = { readonly text: string } & (
  | { readonly state: 'ok'; readonly recent: boolean }
  | { readonly state: Exclude<FreshChipState, 'ok'> }
);

/** When the `soon` chip's wait ends (ms since the epoch), or null when the freshness is not a `soon` one. The visit's
 *  own `soon` (its one automatic retry pending) carries it; an answered `fetch-too-soon` past that retry (a second one
 *  in the visit) is `soon` too (spec 4.5: an answered fetch-too-soon is the `soon` state), counted from the answer's
 *  `retryAfterMs` and when it landed, with no retry behind it. The time can lie in the past: a retry dropped because
 *  the user left the key leaves its `soon` behind, and a second answer's wait runs out with nothing after it. Both
 *  readers then treat the wait as over: the chip falls back to the stamp (`freshnessChip`), and the no-listing page's
 *  fetch note, which has no stamp, says nothing (`fetchNoteOf`, DocsScreen). Neither counts "again in 0s". */
export function soonUntil(freshness: Freshness): number | null {
  if (freshness.s === 'soon') return freshness.retryAt;
  if (freshness.s === 'answered' && freshness.fetch.state === 'failed' && freshness.fetch.failure.failure === 'fetch-too-soon') {
    const after = freshness.fetch.failure.retryAfterMs;
    return freshness.at + (typeof after === 'number' && Number.isFinite(after) && after >= 0 ? after : 0);
  }
  return null;
}

/** The freshness chip (spec 4.5), from the tree's own facts and the visit's refresh state. A `soon` freshness shows
 *  its countdown only while `now < soonUntil`; from that time on (nothing is due and nothing is pending) the chip
 *  is the stamp's, as if the visit had no `soon`. Ages are
 *  `attemptAgeMs + (now - receivedAt)` (and `okAgeMs` likewise), in `formatAge`'s words; an answer this visit got is
 *  aged from when it landed. */
export function freshnessChip(
  tree: DocsTreeOk, receivedAt: number, freshness: Freshness, now: number,
): FreshChipFacts {
  const f = tree.freshness;
  const ageMs = (ms: number): number => ms + Math.max(0, now - receivedAt);
  const aged = (ms: number): string => formatAge(Math.floor(ageMs(ms) / 1000));
  const okAge = f.stamp === null || f.stamp.okAgeMs === null ? DOCS_HEAD_TEXT.freshNeverGood : aged(f.stamp.okAgeMs);
  if (f.remote === null) return { state: 'none', text: DOCS_HEAD_TEXT.freshNone };
  switch (freshness.s) {
    case 'fetching':
      return { state: 'fetching', text: DOCS_HEAD_TEXT.freshFetching };
    case 'stale-lock':
      return {
        state: 'failed',
        text: freshness.ref === null ? DOCS_HEAD_TEXT.freshStaleLockUnnamed : fillSentence(DOCS_HEAD_TEXT.freshStaleLock, { ref: freshness.ref }),
      };
    case 'relist-failed':
      return { state: 'failed', text: fillSentence(DOCS_HEAD_TEXT.freshRelistFailed, { sentence: notOkSentence(freshness.answer) }) };
    case 'refresh-failed':
      return { state: 'failed', text: fillSentence(DOCS_HEAD_TEXT.freshRefreshFailed, { sentence: notOkSentence(freshness.answer) }) };
    case 'soon':
    case 'answered': {
      const until = soonUntil(freshness);
      if (until !== null) {
        // The wait is over (now >= until): nothing is due and nothing is pending, so the chip is what it would be with
        // no `soon` at all, the stamp's. Before then `n` is at least 1, so it never reads "again in 0s".
        if (now < until) return { state: 'soon', text: fillSentence(DOCS_HEAD_TEXT.freshSoon, { n: Math.ceil((until - now) / 1000) }) };
        break;
      }
      if (freshness.s !== 'answered') break;
      if (freshness.fetch.state === 'skipped') return { state: 'local', text: DOCS_HEAD_TEXT.freshLocalRef };
      // The same word the stamp path maps to `local`: the repository has no such branch on origin, which is not a failure.
      if (freshness.fetch.state === 'failed' && freshness.fetch.failure.failure === 'remote-branch-absent') {
        return { state: 'local', text: DOCS_HEAD_TEXT.freshLocalOnly };
      }
      if (freshness.fetch.state === 'failed') {
        const age = formatAge(Math.floor(Math.max(0, now - freshness.at) / 1000));
        return {
          state: 'failed',
          text: fillSentence(DOCS_HEAD_TEXT.freshFailed, { age, sentence: failureSentence(freshness.fetch.failure), okAge }),
        };
      }
      break;
    }
    case 'idle':
      break;
  }
  const stamp = f.stamp;
  if (stamp === null) return { state: 'never', text: DOCS_HEAD_TEXT.freshNever };
  if (stamp.lastOutcome === 'ok') return {
    state: 'ok', recent: ageMs(stamp.attemptAgeMs) < DOCS_STALE_MS,
    text: fillSentence(DOCS_HEAD_TEXT.freshOk, { age: aged(stamp.attemptAgeMs) }),
  };
  if (stamp.lastOutcome === 'remote-branch-absent') return { state: 'local', text: DOCS_HEAD_TEXT.freshLocalOnly };
  const sentence = failureSentence({ ok: false, failure: stamp.lastOutcome });
  return { state: 'failed', text: fillSentence(DOCS_HEAD_TEXT.freshFailed, { age: aged(stamp.attemptAgeMs), sentence, okAge }) };
}

/** The compact head's width (phone-header refinement (b)): under 600 CSS px, the compact window class. A leaf page draws one row there
 *  (`PhoneHead`; `CompactHead` while the tree is not `ok`); a tablet, a desktop, and every other page at any width keep the
 *  header as it was. Spelled once, here:
 *  docs.css keys the row's rules on its own classes, never on a width (docs-compact-css.test.ts holds that half; docs-compact-head.test.tsx
 *  holds the other, that DocsHead.tsx alone spells it under pwa/src). */
export const DOCS_COMPACT_QUERY = '(max-width: 599.98px)';

/** A touch screen's pointer: no hover, so a `title` is never seen (review 1697 F5). */
const COARSE_POINTER_QUERY = '(pointer: coarse)';

/** The Page details button's dot (phone-header refinement (f)), from the freshness chip's state: `ok` a good fetch, `warn`
 *  never fetched, `failed` a failed fetch, re-list or refresh, or a stale lock. `warn` and `failed` draw the same
 *  attention colour, as the picked mockup does; the button's name tells them apart. `null` has one meaning: no dot (no
 *  origin, a local ref, a fetch in flight, a `soon` wait), where the chip itself says nothing a glance must catch. */
export type FreshDot = 'ok' | 'warn' | 'failed' | null;

export function freshDot(state: FreshChipState): FreshDot {
  return state === 'ok' ? 'ok' : state === 'never' ? 'warn' : state === 'failed' ? 'failed' : null;
}

/** Page details' words for a dot (phone-header refinement (f)): the ⋯ button's name, and the hidden tail of the one bar's
 *  title (the take-up plan, refinement (k)). */
function moreName(dot: FreshDot): string {
  return dot === 'failed' ? DOCS_HEAD_TEXT.moreFailed : dot === 'warn' ? DOCS_HEAD_TEXT.moreNever : DOCS_HEAD_TEXT.more;
}

/** Share's words (spec 4.5): "Share", or "Updating to <short>…" while the leaf moves to `pinFor`'s pin. The full header's
 *  button reads them; the compact row's icon takes them as its accessible name (phone-header refinement (e)). */
function shareWords(share: Exclude<ShareState, { s: 'absent' }>): string {
  return share.s === 'updating' ? fillSentence(DOCS_HEAD_TEXT.shareUpdating, { short: shortCommit(share.to) }) : DOCS_HEAD_TEXT.share;
}

/** Export's words (spec 4.17): "Export", "Export (plain view)", "Updating to <short>…" or why it waits. As for Share's. */
function exportWords(state: Exclude<ExportState, { s: 'absent' }>): string {
  return state.s === 'updating' ? fillSentence(DOCS_HEAD_TEXT.shareUpdating, { short: shortCommit(state.to) })
    : state.s === 'waiting' ? EXPORT_WAIT_TEXT[state.why]
      : state.s === 'plain-view' ? DOCS_HEAD_TEXT.exportPlainView : DOCS_HEAD_TEXT.export;
}

/** The crumbs (spec 4.4's layout): every crumb on a desktop; on a phone (under 900 px) the last two behind a leading
 *  `…` button, which shows them all. The last crumb is the page itself. `unfold`: every crumb at any width, with no `…`
 *  button (the compact head's panel, phone-header refinement (c)). `fold`: the last two behind `…` at a desk width too,
 *  when the desk row has no room for every crumb (desk-nav Part B, fix round 2: `HeadRow`). `--docs-crumbs-n` is the
 *  number of crumbs drawn, the `…` button counted, which docs.css's desk row reads for the crumbs' floor. A list the user
 *  unfolded with `…` is marked `data-unfolded`, and docs.css's desk row wraps it rather than clip its start (review 1704
 *  F1), as the compact head's panel does. */
function Crumbs(p: { readonly crumbs: readonly DocsCrumb[]; readonly unfold?: boolean; readonly fold?: boolean; readonly omitCurrent?: boolean }): ReactNode {
  const desktop = useMediaQuery(DESK_QUERY);
  const [whole, setWhole] = useState(false);
  const crumbs = p.omitCurrent ? p.crumbs.slice(0, -1) : p.crumbs;
  const folded = p.unfold !== true && (!desktop || p.fold === true) && !whole && crumbs.length > 2;
  const shown = folded ? crumbs.slice(-2) : crumbs;
  if (shown.length === 0) return null;
  const drawn = { '--docs-crumbs-n': shown.length + (folded ? 1 : 0) } as CSSProperties;
  return (
    <nav className="docs-crumbs" aria-label={DOCS_HEAD_TEXT.crumbs} style={drawn} data-unfolded={whole ? '' : undefined}>
      <ol>
        {folded && (
          <li>
            <button type="button" className="docs-crumbs-more" aria-label={DOCS_HEAD_TEXT.crumbsMore} onClick={() => setWhole(true)}>
              …
            </button>
          </li>
        )}
        {shown.map((c, i) => (
          <li key={c.href}>
            {i === shown.length - 1 && !p.omitCurrent
              ? <span className="docs-crumb-here" aria-current="page" title={c.label}>{c.label}</span>
              : <DocsPageLink className="docs-crumb" href={c.href} title={c.label}>{c.label}</DocsPageLink>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** "copy commit" (spec 4.5): the FULL commit, through `copyText`, the one clipboard writer under `pwa/src/docs`. */
function CopyCommit(p: { readonly commit: string }): ReactNode {
  const [said, setSaid] = useState<'copied' | 'failed' | null>(null);
  const onClick = (): void => {
    setSaid(null);
    void copyText(p.commit).then(() => setSaid('copied'), () => setSaid('failed'));
  };
  // Below 600 px in the session drawer (D-9288) copy draws its icon, its word as its name and title, so line two holds at 320 px.
  const glyph = useDrawerBar()?.compact === true;
  return (
    <>
      {glyph ? (
        <button type="button" className="docs-copy" onClick={onClick} aria-label={DOCS_HEAD_TEXT.copyCommit} title={DOCS_HEAD_TEXT.copyCommit}>
          <Icon name="copy" size={16} />
        </button>
      ) : <button type="button" className="docs-copy" onClick={onClick}>{DOCS_HEAD_TEXT.copyCommit}</button>}
      {said !== null && (
        <span className="docs-copy-said" role="status">{said === 'copied' ? DOCS_HEAD_TEXT.copied : DOCS_HEAD_TEXT.copyFailed}</span>
      )}
    </>
  );
}

/** The freshness chip: a `<button>` whose tap is one manual refresh, disabled while one runs; static text when the
 *  repository has no origin. `icon` (decided by `TruthLine`): a successful fetch younger than the staleness threshold on the
 *  session drawer's line two below 600 px. Its words name and title the icon and stay visible in Page details. An older success
 *  keeps its age in words on line two. A stale lock is a failure, not an old success; it keeps its words too. */
function FreshChip(p: { readonly chip: ReturnType<typeof freshnessChip>; readonly onRefresh: () => void; readonly icon: boolean }): ReactNode {
  const { chip } = p;
  if (chip.state === 'none') return <span className="docs-fresh" data-state={chip.state}>{chip.text}</span>;
  if (p.icon) {
    return (
      <button type="button" className="docs-fresh" data-state={chip.state} onClick={p.onRefresh} aria-label={chip.text} title={chip.text}>
        <Icon name="refresh-cw" size={16} />
      </button>
    );
  }
  return (
    <button type="button" className="docs-fresh" data-state={chip.state} disabled={chip.state === 'fetching'} onClick={p.onRefresh}>
      {chip.text}
    </button>
  );
}

/** The truth line (spec 4.5), facts inline joined by ` · `. At the desk row's last stage it also ends with Open in browser,
 *  in its words (`openInBrowser`, native Docs reader wave 73, fix round 2): the row moved it here so the page's name keeps its
 *  room, and it is then the document's one such anchor. */
function TruthLine(p: {
  readonly page: TreePage; readonly visit: DocsVisit; readonly tree: DocsTreeOk; readonly receivedAt: number;
  readonly now: number;
  readonly openInBrowser?: { readonly href: string; readonly anchorRef: (el: HTMLAnchorElement | null) => void } | null;
  /** The session drawer's line two (wave 93, D-9287): only the parts `drawerLineTwo` keeps. Absent: the whole line. */
  readonly lineTwo?: true;
} | {
  /** An outside folder's page (X2 P2.4): no ref, commit or freshness, only "Not in a repository" and the file's time. */
  readonly folder: { readonly mtimeNs: string | null };
}): ReactNode {
  const phone = useDrawerBar()?.compact === true;
  if ('folder' in p) return <p className="docs-truth" data-truth="folder">{folderTruthLine(p.folder.mtimeNs)}</p>;
  const { page, visit, tree } = p;
  const ref = tree.ref;
  const keep = (source: DrawerTruthFacts['source']): DrawerLineTwo | null =>
    p.lineTwo === true ? drawerLineTwo({ via: ref.via, relation: ref.relation, source }) : null;
  let show = keep(null);
  const chip = freshnessChip(tree, p.receivedAt, visit.freshness, p.now);
  const freshIcon = phone && p.lineTwo === true && chip.state === 'ok' && chip.recent;
  const withRelation = ref.via === 'local' || ref.via === 'origin' || ref.via === 'qualified';
  const c = ref.counterpart;
  // ccd counts from the SERVED side (`ahead`: the served ref's lead over the counterpart), but the sentences speak of
  // LOCAL against origin. So when origin is served the two numbers trade places: `{ahead}` is always local's lead.
  const counts: Record<string, number> = {};
  const localLead = c === null ? null : ref.side === 'origin' ? c.behind : c.ahead;
  const originLead = c === null ? null : ref.side === 'origin' ? c.ahead : c.behind;
  // How the ref was chosen. The desk line may cut it to an ellipsis (desk-nav Part B, fix round 1, F2), so its title
  // carries the whole sentence.
  const via = fillSentence(VIA_SENTENCE[ref.via], ref.requested === null ? {} : { requested: ref.requested });
  if (localLead !== null) counts['ahead'] = localLead;
  if (originLead !== null) counts['behind'] = originLead;
  let leaf: ReactNode = null;
  if (page.kind === 'path') {
    const k = docsPathKind(tree, page.section, page.path, modeOf(page));
    if (k.kind === 'leaf') {
      const file = visit.file;
      const opened = openedPin(tree, page, file);
      const s = leafSource(tree, page, opened);
      show = keep(s.kind === 'committed' && s.viewCommitted ? 'committed-view' : s.kind);
      const source = s.kind === 'draft'
        ? (
          <span className="docs-truth-source" title={s.worktreePath ?? undefined}>
            {s.badge === null ? DOCS_HEAD_TEXT.sourceDraftUnbadged : <span className="docs-badge">{ENTRY_BADGE_TEXT[s.badge]}</span>}
            {fillSentence(SOURCE_DRAFT_TAIL, { label: s.label })}
          </span>
        )
        : s.kind === 'version'
          ? (
            <>
              <span className="docs-truth-source" title={s.commit}>{truthSource(tree, page, opened)}</span>{SEP}
              <DocsPageLink className="docs-hint-link" href={docsPageUrl(docsLocation(page, { kind: 'version', at: null }))}>
                {DOCS_HEAD_TEXT.backToLatest}
              </DocsPageLink>
            </>
          )
          : <span className="docs-truth-source">{truthSource(tree, page, opened)}</span>;
      // A stat-pinned draft read by range (X2 P6.1 Step 0c): the time its bytes were read, once they were.
      const readTime = file.s === 'stat-pinned' && visit.rangeOpened !== null ? utcMinuteText(visit.rangeOpened.readAt) : null;
      leaf = (
        <>
          {(show?.source ?? true) && <>{SEP}{source}</>}
          {k.view.badge !== null && s.kind !== 'draft' && page.at === null && <>{SEP}<span className="docs-badge">{ENTRY_BADGE_TEXT[k.view.badge]}</span></>}
          {file.s === 'ok' && (show?.size ?? true) && <>{SEP}<span className="docs-truth-size">{kib(file.answer.show.size)}</span></>}
          {readTime !== null && (show?.read ?? true) && <>{SEP}<span className="docs-truth-read">{fillSentence(READ_AT_TEXT, { time: readTime })}</span></>}
        </>
      );
    }
  }
  return (
    <p className="docs-truth" data-line-two={show === null ? undefined : ''}>
      <span className="docs-truth-ref" title={ref.served}>{servedRefText(ref)}</span>{SEP}
      <code className="docs-truth-commit" title={ref.commit}>{shortCommit(ref.commit)}</code>{' '}
      <CopyCommit key={ref.commit} commit={ref.commit} />
      {(show?.via ?? true) && <>{SEP}<span className="docs-truth-via" title={via}>{via}</span></>}
      {withRelation && (show?.relation ?? true) && (
        <>
          {SEP}
          <span className="docs-truth-relation" data-tone={ref.relation === 'diverged' ? 'warn' : 'info'}>
            {fillSentence(relationSentence(ref.relation, ref.side, counts), counts)}
          </span>
        </>
      )}
      {ref.tried[0]?.result === 'dangling' && <>{SEP}<span className="docs-truth-dangling">{DOCS_HEAD_TEXT.danglingHead}</span></>}
      {leaf}
      {/* Where the chip is the refresh icon (FreshChip's `icon`), it follows copy's icon with no separator: two icons side by side,
          each a whole tap, so the plain state's line two holds one row at 320 px (measured: the separator is 21.6 px of a 272 px
          line that was 10.4 px over). */}
      {!freshIcon && SEP}
      <FreshChip chip={chip} onRefresh={visit.refreshManual} icon={freshIcon} />
      {p.openInBrowser !== undefined && p.openInBrowser !== null && (
        <>{SEP}<OpenInBrowserAction href={p.openInBrowser.href} anchorRef={p.openInBrowser.anchorRef} /></>
      )}
    </p>
  );
}

/** An action's face in the full head's row (desk-nav Part B, D-8101): its icon, then its words in `.docs-action-words`,
 *  which docs.css hides when `HeadRow` asks (and under the `docs-head` container query); the control's name is set
 *  beside it, so it is kept. */
function RowFace(p: { readonly icon: IconName; readonly words: string; readonly wordsClass?: string }): ReactNode {
  return <><Icon name={p.icon} size={16} /><span className={p.wordsClass ?? 'docs-action-words'}>{p.words}</span></>;
}

/** Reader mode's glyph on the desk row, the one bar and the compact row (X6 XR1.5): an open book, vendored in `@overlord/ui`. No
 *  other action of the row wears it (GitHub's is `folder-code`, Share's `share`, Export's `download`, Open committed's
 *  `file-text`, Open in browser's `external-link`). */
const READER_MODE_ICON: IconName = 'book-open';

/** Reader mode on the desk head (X6 XR1.5, spec 2026-11-20 3.1): the row's first action, the word beside the icon. Its word is
 *  `.docs-reader-words`, not `.docs-action-words`: the row's first stage hides its neighbours' words and keeps this one, which
 *  gives way only at the row's next stage (`useRowStage`'s `readerWord`, `data-reader-word`) and under the `docs-head` container
 *  query, the widths where the row's words gave way before reader mode was drawn. Its name and its tooltip are its words. Its
 *  tap is the context's `enter('button')`; whether it is drawn at all is the context's `offered`, decided by the caller. The
 *  compact row draws the same control as its icon alone (`compact`), so the one control is written once. */
function ReaderModeAction(p: { readonly ctx: ReaderModeContextValue; readonly compact?: true }): ReactNode {
  return (
    <button
      type="button" className="docs-action docs-reader-mode" aria-label={READER_MODE_TEXT.enter} title={READER_MODE_TEXT.enter}
      onClick={() => p.ctx.enter('button')}
    >
      {p.compact === true
        ? <Icon name={READER_MODE_ICON} size={20} />
        : <RowFace icon={READER_MODE_ICON} words={READER_MODE_TEXT.enter} wordsClass="docs-reader-words" />}
    </button>
  );
}

/** View on GitHub (spec 3.11, opened with `openExternal` on tap), with its may-differ note, or its refusal in words.
 *  `showsDraft`: the leaf shows draft bytes, which GitHub never has, so the note stands whatever the ref's relation.
 *  `onVersion`: a version page (rich-docs G6) shows the bytes at a commit and GitHub shows the branch, which may differ,
 *  so the note stands there too.
 *  `row`: the full head's form (desk-nav Part B): the icon and "GitHub", named "View on GitHub". There the note is a
 *  marker (`≠`) that takes no room from the crumbs (fix round 1, F1): its words are its `title`, a screen reader's
 *  text inside it, and the link's accessible description. Under a coarse pointer, which has no hover to show a
 *  `title`, the row's note draws its words instead (review 1697 F5; Task C16, D-8139). Nothing here is marked for the row's probe:
 *  View on GitHub leaving or joining the row at stage 4 is the probe's own render, and `useWidthProbe` takes its records back, so a
 *  change of GitHub's own nodes for another reason (the link its refusal, the note appearing or leaving) starts a probe under either
 *  pointer (review 4775 F6, review 4798 F5). `anchorRef` is the desk's carry (`useFocusCarried`),
 *  on the link in the row and in the desk Page details alike, so the keyboard's place follows the link across the move. */
function GithubAction(p: {
  readonly tree: DocsTreeOk; readonly target: GithubTarget; readonly showsDraft: boolean; readonly onVersion: boolean;
  readonly row?: boolean; readonly anchorRef?: AnchorRef;
}): ReactNode {
  const noteId = useId();
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const link = githubBlobUrl(p.tree.github, p.tree.ref, p.target);
  const row = p.row === true;
  if (!link.ok) {
    // The row may cut the refusal to an ellipsis (fix round 1, F5), so there its title carries the whole sentence.
    const off = fillSentence(DOCS_HEAD_TEXT.githubOff, { reason: GITHUB_REFUSAL_TEXT[link.why] });
    return <span className="docs-action-off" title={row ? off : undefined}>{off}</span>;
  }
  const noted = link.note === 'may-differ' || p.showsDraft || p.onVersion;
  return (
    <>
      <a
        ref={p.anchorRef}
        className="docs-action" href={link.url} target="_blank" rel="noopener noreferrer" onClick={(e) => openExternal(e, link.url)}
        aria-label={row ? DOCS_HEAD_TEXT.github : undefined} aria-describedby={row && noted ? noteId : undefined}
        title={row ? DOCS_HEAD_TEXT.github : undefined}
      >
        {row ? <RowFace icon="folder-code" words={DOCS_HEAD_TEXT.githubShort} /> : DOCS_HEAD_TEXT.github}
      </a>
      {noted && (row && !coarse
        ? (
          <span id={noteId} className="docs-action-note" title={DOCS_HEAD_TEXT.githubMayDiffer}>
            <span aria-hidden="true">≠</span><span className="sr-only">{DOCS_HEAD_TEXT.githubMayDiffer}</span>
          </span>
        )
        : <span id={row ? noteId : undefined} className="docs-action-note">{DOCS_HEAD_TEXT.githubMayDiffer}</span>)}
    </>
  );
}

/** Open in browser: the console's one explicit way to a browser tab of its own, for the document and the place the reader is on.
 *  Exactly one real anchor, and nothing imperative: the browser opens it (a plain click, a middle click, a copied link and the
 *  context menu all read the same `href`, which the caller worked out at this render, `DocsScreen`'s `openInBrowserHref`). Its
 *  name is its visible words and `NEW_TAB_WORDS`, spelled whole so the name starts with what is drawn; the arrow is decoration.
 *  The one bar's panel, the compact row's Page details and the desk head's truth line draw it in words (`ActionsRow`,
 *  `CompactPanelTail`, `TruthLine`); the stacked head draws none, since only a listing draws it and a listing has no address
 *  (wave 75, review 4432 A9). The desk row (`row`) draws its glyph `external-link` alone, with its name as its tooltip (fix round 2: its words
 *  in the row would take the room its neighbours' words have at 1440 x 900). At the row's last stage the row draws none and the
 *  truth line draws it (`HeadRowAndLine`): one anchor at every stage, and `anchorRef` carries the focus across that move. */
const OPEN_IN_BROWSER_ICON: IconName = 'external-link';

function OpenInBrowserAction(p: {
  readonly href: string; readonly row?: boolean; readonly anchorRef?: (el: HTMLAnchorElement | null) => void;
}): ReactNode {
  const name = DOCS_HEAD_TEXT.openInBrowser + NEW_TAB_WORDS;
  return (
    <a
      ref={p.anchorRef} className="docs-action docs-open-in-browser" href={p.href} target="_blank" rel="noopener noreferrer"
      aria-label={name} title={p.row === true ? name : undefined}
    >
      {p.row === true
        ? <Icon name={OPEN_IN_BROWSER_ICON} size={16} />
        : <>{DOCS_HEAD_TEXT.openInBrowser}<span aria-hidden="true"> ↗</span></>}
    </a>
  );
}

/** A ref for Open in browser's anchor that keeps the keyboard's place when the row's stage moves it between the row and the
 *  truth line (fix round 2): the anchor that leaves held the focus, so the one that comes takes it. React detaches the leaving
 *  anchor's ref while it is still in the document (before it is removed) and attaches the new one's after, in one commit.
 *  The carry lasts that one commit only (wave 75, review 4432 F1): the layout effect below runs after every commit of the
 *  hook's caller (`HeadRowAndLine`), after its descendants' refs are attached, and drops a carry no anchor took. The caller is
 *  the one component whose render places the anchor (its stage and the address), so every commit that removes or adds an
 *  anchor runs it. An anchor that left for any other reason (a listing, which has no address) hands nothing to the next. */
function useFocusCarried(): (el: HTMLAnchorElement | null) => void {
  const held = useRef<HTMLAnchorElement | null>(null);
  const carry = useRef(false);
  useLayoutEffect(() => { carry.current = false; });
  return useCallback((el: HTMLAnchorElement | null) => {
    if (el === null) {
      if (held.current !== null && document.activeElement === held.current) carry.current = true;
      held.current = null;
      return;
    }
    held.current = el;
    if (carry.current) {
      carry.current = false;
      el.focus({ preventScroll: true });
    }
  }, []);
}

/** A ref callback for an anchor that may return its own cleanup (React 19): the cleanup names the element that left. */
type AnchorRef = (el: HTMLAnchorElement | null) => void | (() => void);

/** What the desk row's probe tells View on GitHub's carry (`useGithubCarried`): `probing`, true from a probe's first render to the end
 *  of its last, and `settle`, called once when it ends. */
interface ProbeHooks {
  readonly probing: { current: boolean };
  readonly settle: { current: () => void };
}

/** View on GitHub's carry of the keyboard's place (review 4775 F5; x6-f1-fu-desk-github-focus-carry, review 4798). The link is drawn
 *  in the row or, at a coarse pointer's fifth stage, in the open Page details, and a probe walks the row's trial stages in between.
 *  Outside a probe it is `useFocusCarried`'s rule: the link that leaves holding the focus hands it to a link that mounts in the same
 *  commit, else the carry is dropped at the next commit. Inside a probe a link that leaves holding the focus sets a carry that lasts
 *  until the probe settles, and no link takes it for a trial; `settle` then gives the focus, once, to the link where it now stands
 *  (the row's or the panel's), and when there is none (the panel is closed) to Page details' button, the door to where it went.
 *  Each link's own cleanup names it, since the row's and the panel's links share this one ref. */
function useGithubCarried(hooks: ProbeHooks, fallback: RefObject<HTMLButtonElement | null>): AnchorRef {
  const mounted = useRef<HTMLAnchorElement[]>([]);
  const carry = useRef(false);
  useLayoutEffect(() => {
    if (!hooks.probing.current) carry.current = false;
    hooks.settle.current = (): void => {
      if (!carry.current) return;
      carry.current = false;
      (mounted.current.at(-1) ?? fallback.current)?.focus({ preventScroll: true });
    };
  });
  return useCallback((el: HTMLAnchorElement | null) => {
    if (el === null) return undefined;
    mounted.current.push(el);
    if (carry.current && !hooks.probing.current) {
      carry.current = false;
      el.focus({ preventScroll: true });
    }
    return () => {
      if (document.activeElement === el) carry.current = true;
      mounted.current = mounted.current.filter((m) => m !== el);
    };
  }, [hooks]);
}

/** Whether `store` has settled, re-read whenever it changes (its store-wide `subscribe()`); no store reads settled. */
function useStoreSettled(store: HighlightStore | null): boolean {
  const subscribe = useMemo(() => (store === null ? NO_SUBSCRIPTION : store.subscribe()), [store]);
  const read = (): boolean => store === null || store.settled();
  return useSyncExternalStore(subscribe, read, read);
}

/** Re-renders the caller whenever the image registry changes. */
function useAssetsVersion(assets: ExportAssets | null): number {
  const read = (): number => (assets === null ? 0 : assets.version());
  return useSyncExternalStore(assets === null ? NO_SUBSCRIPTION : assets.subscribe, read, read);
}

/** What an open export sheet is about (refinement (u)): the page, the commit its tree serves, and the pin it exports.
 *  `ExportAction` is keyed by it, so a re-list or a back gesture closes the sheet. The `export` prefix keeps it from
 *  ever equalling `shareKeyOf`'s key: both are siblings, and an `updating` pair would otherwise collide. */
function exportKeyOf(page: Leaf, tree: DocsTreeOk, state: Exclude<ExportState, { s: 'absent' }>): string {
  const shows = state.s === 'ready' ? docsApi.file(page.project, state.source.pin) : state.s;
  return ['export', docsPageUrl(page), tree.ref.commit, shows].join('\u0000');
}

/** Export (spec 4.17), after Share on a leaf. Ready: a tap opens the sheet over the request captured now. Plain view: a
 *  tap turns the reader off on this page (refinement (a)). Otherwise disabled, reading why; its accessible name then
 *  says it is Export's ("Export: <why>"), so it never shares a name with Share's own "Updating to <short>…". */
function ExportAction(p: {
  readonly page: Leaf; readonly tree: DocsTreeOk; readonly state: Exclude<ExportState, { s: 'absent' }>;
  readonly assets: ExportAssets | null; readonly readAt: number | null; readonly onPlainView: (() => void) | null;
  /** The compact row's form (phone-header refinement (e)): an icon, its words the accessible name. */
  readonly glyph?: boolean;
  /** The full head's form (desk-nav Part B): an icon beside its words, named as the words form is. */
  readonly row?: boolean;
}): ReactNode {
  const { page, tree, state } = p;
  const [request, setRequest] = useState<ExportRequest | null>(null);
  const words = exportWords(state);
  const busy = state.s === 'updating' || state.s === 'waiting';
  const enabled = state.s === 'ready' || (state.s === 'plain-view' && p.onPlainView !== null);
  const onClick = (): void => {
    if (state.s === 'plain-view') p.onPlainView?.();
    else if (state.s === 'ready') {
      setRequest({ page, tree, source: state.source, assets: p.assets, readAt: p.readAt, ...(state.part === true ? { part: true as const } : {}) });
    }
  };
  const name = busy ? fillSentence(DOCS_HEAD_TEXT.exportBusy, { state: words }) : p.glyph === true || p.row === true ? words : undefined;
  return (
    <>
      {/* The row's form shows its words only while the row has room, so its name is also its tooltip (a hover names the icon). */}
      <button
        type="button" className="docs-action docs-export" disabled={!enabled} onClick={onClick}
        aria-label={name} title={p.row === true ? name : undefined}
      >
        {p.glyph === true ? <Icon name="download" size={20} /> : p.row === true ? <RowFace icon="download" words={words} /> : words}
      </button>
      {request !== null && <ExportSheet request={request} onClose={() => setRequest(null)} />}
    </>
  );
}

/** Print (spec 2026-11-18 4.6) in PAGE DETAILS only (the plan's "a Print row in Page details"; the coordinator's ruling): a `<button>`
 *  wearing `.docs-action`, with its word, in the compact row's panel (`CompactPanelTail`) and in the stacked actions the one bar's
 *  panel draws (`ActionsRow`), and in the desk's Page details (`DeskPageDetails`). The desk ROW has none (it is where a fifth action
 *  broke the head's layout), and neither has the compact row's icon strip: the desk also prints with Ctrl+P or the browser's menu,
 *  which mount from what is prepared (`usePrint`).
 *  It reads the Docs screen's print control (`PrintControlContext`), so it is drawn only where a body has published something to
 *  print, and never on a listing. "Print", or "Download to print" for a PDF or an HTML page (`printOffer`'s answer, which prints
 *  from its downloaded file); while Print waits for the parts' trees it reads "Preparing part k of n…" and is disabled with that
 *  reason as its name; a Download to print with no download reachable from the head is disabled with its reason too. A failed
 *  download is said under the head's row (`PrintNote`). */
function PrintAction(): ReactNode {
  const control = useContext(PrintControlContext);
  if (control === null) return null;
  const progress = control.progress;
  const words = progress !== null ? printPreparing(progress.k, progress.n)
    : control.offer === 'download-to-print' ? PRINT_ROW_TEXT.downloadToPrint : PRINT_ROW_TEXT.print;
  const why = control.disabledWhy;
  const name = progress !== null ? words : why !== null ? `${words}: ${why}` : undefined;
  return (
    <button
      type="button" className="docs-action docs-print" disabled={progress !== null || why !== null} onClick={control.press}
      aria-label={name} title={why !== null ? name : undefined}
    >
      {words}
    </button>
  );
}

/** The Layout row (X2 P5.1, spec 2026-11-18 4.2): ONE control, at PAGE DETAILS (the stacked panel's actions and the compact row's
 *  panel), beside Print. The desk's actions row has none (D-9180); the command palette's Layout commands choose there. A native `<select>` of the reader's five layouts (Default,
 *  Classic, Editorial, Review, Guided), whose change is the device's choice (`chooseReaderLayout`: stored per device, and the frame
 *  mounted again in it). Whether it is drawn is `readerLayoutRowDrawn`'s, from the Docs screen's reader-mode context (`layoutRowDrawn`):
 *  a ready reader frame for a Markdown leaf, and never while reader mode is on; so never on a listing, the plain view, or while the
 *  frame loads. It shows the layout the reader chose at once (from it, or from the palette's Layout commands, which it hears through
 *  `onReaderLayout`), while the frame is still loading that layout's texts, and the layout of the frame that stands otherwise: the
 *  choice is held with the frame it was made over, so the next frame published (the new one's ready, or the old one again when the
 *  texts did not load) says what is shown. Under the layout rule `default-only`, outside the
 *  default layout, the context's note says why reader mode is not offered, beside the row (`readerModeLayoutNote`). */
function LayoutRow(): ReactNode {
  const readerMode = useContext(ReaderModeContext);
  const selectId = useId();
  const noteId = useId();
  const [picked, setPicked] = useState<{ readonly frame: ReaderModeFrame; readonly layout: ReaderLayout } | null>(null);
  const frame = readerMode?.frame ?? null;
  // Any choice, from this row or the palette's Layout commands, is shown at once, held with the frame it was made over (m-9): the row
  // hears the choice itself, so an open Page details never shows the layout the frame still carries while the new one loads.
  useEffect(() => {
    if (frame === null) return undefined;
    return onReaderLayout((layout) => { setPicked({ frame, layout }); });
  }, [frame]);
  if (readerMode === null || frame === null || !readerMode.layoutRowDrawn) return null;
  const note = readerMode.layoutNote;
  const shown = picked !== null && picked.frame === frame ? picked.layout : frame.layout;
  return (
    <div className="docs-layout-row">
      <label htmlFor={selectId}>{READER_LAYOUT_TEXT.label}</label>
      <select
        id={selectId} className="docs-layout-select" value={shown} aria-describedby={note === null ? undefined : noteId}
        onChange={(e) => {
          const chosen = READER_LAYOUTS_OFFERED.find((l) => l === e.currentTarget.value);
          if (chosen === undefined) return;
          chooseReaderLayout(chosen);
        }}
      >
        {READER_LAYOUTS_OFFERED.map((l) => <option key={l} value={l}>{READER_LAYOUT_TEXT.names[l]}</option>)}
      </select>
      {note !== null && <p id={noteId} className="docs-note">{note}</p>}
    </div>
  );
}

/** The desk's layout note (D-9180): under the default-only rule, outside the default layout, the sentence that says why reader mode is
 *  not offered and which palette command gives it back, on its own line under the head's row where `PrintNote` and "Updated to" sit,
 *  never inside the actions row. The rule is the context's (`layoutDeskNote`, the same `readerModeLayoutNote` as Page details'), drawn
 *  only where the Layout row would be (`layoutRowDrawn`). */
function DeskLayoutNote(): ReactNode {
  const readerMode = useContext(ReaderModeContext);
  const note = readerMode !== null && readerMode.layoutRowDrawn ? readerMode.layoutDeskNote : null;
  return note === null ? null : <p className="docs-note" data-layout-note="">{note}</p>;
}

/** What Print says below the head's row, as the head's other notes are (never inside the bar or the actions' flex box, whose width it
 *  would take): the head draws it after its row, beside "Updated to". A failed Download to print (`role="alert"`), and, for a document
 *  too long to print whole, the sentence that Print prints the part on screen and how to print the rest. */
function PrintNote(): ReactNode {
  const control = useContext(PrintControlContext);
  const note = control?.note ?? null;
  const tooLong = control?.tooLong ?? null;
  return (
    <>
      {note !== null && <p className="docs-note" role="alert">{note}</p>}
      {tooLong !== null && <p className="docs-note" role="status">{tooLong}</p>}
    </>
  );
}

/** What an open share sheet is about (refinement (n)): the page, the commit its tree serves, and what the leaf opened.
 *  `ShareAction` is keyed by it, so a sheet left open closes when any of them changes, rather than name a page the
 *  screen no longer shows. */
function shareKeyOf(page: TreePage, tree: DocsTreeOk, share: Exclude<ShareState, { s: 'absent' }>): string {
  const pin = share.s !== 'updating' && share.opened.kind === 'file' ? share.opened.pin : null;
  // A draft with no fingerprint has no file URL (it is read by range): the listing-pin key names every pin alike.
  const opened = share.s === 'updating' ? 'updating' : pin === null ? 'none' : docListPinKey(pin);
  return [docsPageUrl(page), tree.ref.commit, opened].join('\u0000');
}

/** Share (spec 4.5, 4.16), after View on GitHub: disabled, reading "Updating to <short>…", while the leaf does not show
 *  `pinFor`'s pin; otherwise a tap opens the sheet over `shareTargetFor`'s answer for what the page opened, worked out
 *  while the sheet is open. */
function ShareAction(p: {
  readonly page: TreePage; readonly tree: DocsTreeOk; readonly share: Exclude<ShareState, { s: 'absent' }>; readonly exportOffered: boolean;
  /** The compact row's form (phone-header refinement (e)): an icon, its words the accessible name ("Share: <words>" while
   *  it waits, as Export's is, since nothing visible says Share). */
  readonly glyph?: boolean;
  /** The full head's form (desk-nav Part B): an icon beside its words, named as the compact form is, so a waiting Share
   *  is "Share: <words>" whether or not its words show (fix round 1, F4). */
  readonly row?: boolean;
}): ReactNode {
  const { page, tree, share } = p;
  const [open, setOpen] = useState(false);
  const target = open && share.s === 'ready' ? shareTargetFor(tree, page, share.opened) : null;
  const words = shareWords(share);
  const name = p.glyph !== true && p.row !== true ? undefined : share.s === 'updating' ? fillSentence(DOCS_HEAD_TEXT.shareBusy, { state: words }) : words;
  return (
    <>
      {/* The row's form shows its words only while the row has room, so its name is also its tooltip (a hover names the icon). */}
      <button
        type="button" className="docs-action docs-share" disabled={share.s === 'updating'} onClick={() => setOpen(true)}
        aria-label={name} title={p.row === true ? name : undefined}
      >
        {p.glyph === true ? <Icon name="share" size={20} /> : p.row === true ? <RowFace icon="share" words={words} /> : words}
      </button>
      {/* Whether this page offers Export (spec 4.17): the refusals that take Export's clause then carry it (spec 4.16). */}
      {target !== null && <ShareSheet target={target} exportOffered={p.exportOffered} onClose={() => setOpen(false)} />}
    </>
  );
}

/** The actions (spec 4.5): View on GitHub; Share (spec 4.16), wherever `shareStateFor` offers it; and Open committed
 *  version, offered iff `entryView(...).offersCommitted` on a leaf not already at `view=committed`. Open committed
 *  version navigates with a history entry (URL state, so Back returns to the draft); the commit never enters the URL,
 *  it is resolved from this visit's tree. Export (spec 4.17) follows Share on a leaf. The full head draws them in its
 *  row (desk-nav Part B, D-8101): GitHub, Share, Export and Open committed version each an icon beside its words. Open in
 *  browser (a console tab's document only; `openInBrowserHref` is null elsewhere) is one anchor drawn last, so the order above
 *  is kept, in every form that draws a document's actions; in the row it is its glyph alone, and at the row's last stage it is
 *  drawn at the end of the truth line instead (`HeadRowAndLine`). */
function Actions(p: (ActionInputs & { readonly form: FullHeadForm }) | {
  /** An outside folder's page (X2 P2.4): every action is off, each with its reason (`folderActions()`'s table). */
  readonly off: readonly FolderOffAction[];
}): ReactNode {
  if ('off' in p) return <OffActions off={p.off} />;
  return <ProjectActions {...p} />;
}

/** One action that is off on this page, with the sentence that says why. */
type FolderOffAction = ReturnType<typeof folderActions>[number];

/** The actions of a page where none applies: each is a disabled control naming its reason beside it, so the head says what
 *  is missing and why rather than leaving it out. */
function OffActions(p: { readonly off: readonly FolderOffAction[] }): ReactNode {
  return (
    <ul className="docs-actions docs-folder-actions">
      {p.off.map((a) => (
        <li key={a.action}>
          <Button variant="ghost" className="docs-off-action" disabled aria-describedby={'docs-off-' + a.action} data-action={a.action}>
            {DOCS_FOLDER_TEXT.actionLabel[a.action]}
          </Button>{' '}
          <small id={'docs-off-' + a.action} className="docs-action-off">{a.reason}</small>
        </li>
      ))}
    </ul>
  );
}

function ProjectActions(p: ActionInputs & { readonly form: FullHeadForm }): ReactNode {
  const head = useHeadActions(p);
  return <ActionsRow {...p} head={head} />;
}

/** `Actions` over actions worked out by the caller: the phone head works them out once for its row and its panel. */
function ActionsRow(p: ActionInputs & { readonly form: FullHeadForm; readonly head: HeadActions }): ReactNode {
  const { page, tree } = p;
  const row = p.form === 'row';
  const { target, showsDraft, onVersion, share, exported, committedHref } = p.head;
  // Reader mode (X6 XR1.5): the row's first action, only in the desk row (the one bar draws its own control, and the panel's
  // stacked list is the page's details), and only while the Docs screen's context offers it: a ready frame outside the plain view.
  const readerMode = useContext(ReaderModeContext);
  const reader = row && readerMode !== null && readerMode.offered ? readerMode : null;
  // The Layout row (X2 P5.1): Page details' list only, one control (`LayoutRow`), drawn by `readerLayoutRowDrawn`. The desk's ROW has
  // none (D-9180: it is crowded at its widths): Layout is in Page details at every width, the desk's panel (`DeskPageDetails`) included,
  // and `DeskLayoutNote` says why reader mode is not offered.
  const layoutRow = !row && page.kind === 'path' && readerMode !== null && readerMode.layoutRowDrawn;
  // Page details (SC5.2): the desk row's LAST child, an icon only at every stage of the row, drawn for a leaf. The panel it opens is
  // `DeskPageDetails`, which `HeadRowAndLine` puts right after the row.
  const details = row ? p.pageDetails ?? null : null;
  const { openInBrowserHref } = p;
  if (target === null && committedHref === null && reader === null && !layoutRow && openInBrowserHref === null && details === null) return null;
  return (
    <div className="docs-actions">
      {reader !== null && <ReaderModeAction ctx={reader} />}
      {target !== null && p.githubMoved !== true && (
        <GithubAction tree={tree} target={target} showsDraft={showsDraft} onVersion={onVersion} row={row} anchorRef={row ? p.githubRef : undefined} />
      )}
      {share.s !== 'absent' && (
        <ShareAction key={shareKeyOf(page, tree, share)} page={page} tree={tree} share={share} exportOffered={exported.s !== 'absent'} row={row} />
      )}
      {exported.s !== 'absent' && page.kind === 'path' && (
        <ExportAction
          key={exportKeyOf(page, tree, exported)} page={page} tree={tree} state={exported} assets={p.exportAssets}
          readAt={p.head.readAt} onPlainView={p.onPlainView} row={row}
        />
      )}
      {page.kind === 'path' && !row && <PrintAction />}
      {layoutRow && <LayoutRow />}
      {committedHref !== null && (row
        ? (
          <DocsPageLink className="docs-action" href={committedHref} label={DOCS_HEAD_TEXT.openCommitted} title={DOCS_HEAD_TEXT.openCommitted}>
            <RowFace icon="file-text" words={DOCS_HEAD_TEXT.openCommitted} />
          </DocsPageLink>
        )
        : <DocsPageLink className="docs-action" href={committedHref}>{DOCS_HEAD_TEXT.openCommitted}</DocsPageLink>)}
      {openInBrowserHref !== null && p.openInBrowserMoved !== true && (
        <OpenInBrowserAction href={openInBrowserHref} row={row} anchorRef={p.openInBrowserRef} />
      )}
      {details !== null && <PageDetailsButton toggle={details} dot={null} size={16} tooltip />}
    </div>
  );
}

/** What the actions read: the page, its tree and file slot, and Export's inputs. */
interface ActionInputs {
  readonly page: TreePage; readonly tree: DocsTreeOk; readonly file: DocsVisit['file']; readonly leafImage: DocPin | null;
  readonly exportBody: ExportBody | null; readonly pageStore: HighlightStore | null; readonly exportAssets: ExportAssets | null;
  readonly onPlainView: (() => void) | null;
  /** The visit's range read of this page (`DocsVisit.rangeOpened`): what Export of a document read by range exports from. */
  readonly rangeOpened: RangeOpened | null;
  /** Open in browser's address (`DocsScreen`'s, worked out at its render); `null`: the page offers none (a listing, a Docs tab). */
  readonly openInBrowserHref: string | null;
  /** The desk row only (`HeadRowAndLine`): the row's last stage moved Open in browser to the truth line, so the row draws none. */
  readonly openInBrowserMoved?: boolean;
  /** The desk row only (`HeadRowAndLine`): the row's fifth stage, a coarse pointer's, moved View on GitHub into Page details, so the row draws none. */
  readonly githubMoved?: boolean;
  /** The desk row only: the ref that carries the focus when the anchor moves (`useFocusCarried`). */
  readonly openInBrowserRef?: (el: HTMLAnchorElement | null) => void;
  /** The desk row only: View on GitHub's own carry (`useGithubCarried`), shared with the link the desk Page details draws at the fifth stage. */
  readonly githubRef?: AnchorRef;
  /** The desk row only: Page details' disclosure (`HeadRowAndLine`'s), whose button the row draws last; absent: none. */
  readonly pageDetails?: PageDetailsToggle;
}

/** The actions on a page, worked out once for either header (phone-header refinement (e)): View on GitHub's target (`null`: none),
 *  whether the leaf shows draft bytes, Share's and Export's states, and Open committed version's href (`null`: not
 *  offered). The full header draws all of them in one line; the compact row draws Share and Export, and its panel the
 *  two links. */
interface HeadActions {
  readonly target: GithubTarget | null;
  readonly showsDraft: boolean;
  /** The page is a version page: View on GitHub carries its may-differ caution there (rich-docs G6). */
  readonly onVersion: boolean;
  readonly share: ShareState;
  readonly exported: ExportState;
  readonly committedHref: string | null;
  /** When the bytes Export would save were read: the file slot's `receivedAt`, or the range read's `readAt`; `null`: none read. */
  readonly readAt: number | null;
}

/** What View on GitHub reads, from the page, its tree and its file slot: the target (`null`: none), whether the leaf shows draft
 *  bytes, and whether it is a version page. One owner for every place that draws it: the row (`ActionsRow`), the compact panel, and the desk
 *  Page details a coarse pointer's last row stage moves it into (`HeadRowAndLine`). */
function githubInputsFor(page: TreePage, tree: DocsTreeOk, file: DocsVisit['file']): Pick<HeadActions, 'target' | 'showsDraft' | 'onVersion'> {
  return {
    target: githubTargetFor(page, tree),
    showsDraft: page.kind === 'path' && openedPin(tree, page, file)?.kind === 'draft',
    onVersion: page.kind === 'path' && page.at !== null,
  };
}

function useHeadActions(p: ActionInputs): HeadActions {
  const { page, tree, file } = p;
  const { target, showsDraft, onVersion } = githubInputsFor(page, tree, file);
  const share = shareStateFor(page, tree, file, p.leafImage);
  const settled = useStoreSettled(p.pageStore);
  useAssetsVersion(p.exportAssets);
  const exported = exportStateFor(page, tree, file, {
    body: p.exportBody, store: p.pageStore, settled, assets: p.exportAssets, ranged: p.rangeOpened,
  });
  const readAt = file.s === 'ok' ? file.receivedAt : p.rangeOpened?.readAt ?? null;
  let committedHref: string | null = null;
  if (page.kind === 'path' && page.view !== 'committed' && page.at === null) {
    const k = docsPathKind(tree, page.section, page.path, modeOf(page));
    if (k.kind === 'leaf' && k.view.offersCommitted) {
      // The same page in its committed view keeps the visit's layout (`?variant=`), as it keeps the ref (X2 P5.1).
      const to = {
        kind: 'path', section: page.section, path: page.path, dirSlash: false, view: 'committed', variant: page.variant ?? null,
      } as const;
      committedHref = docsPageUrl(docsLocation(page, to));
    }
  }
  return { target, showsDraft, onVersion, share, exported, committedHref, readAt };
}

/** The Docs header, ONE head for both families of page. A project page (`page` a `DocsPageLocation`, with its visit and tree)
 *  draws `ProjectHead`; an outside folder's page (X2 P2.4, a `DocsFolderLocation` with `folderTime`) draws `FolderHead`,
 *  which shares the back button, the crumbs, the truth line and the actions row with it. They are two components so a page
 *  that moves from one family to the other remounts, never changing a component's hooks. */
export function DocsHead(p: ProjectHeadProps | {
  readonly page: DocsFolderLocation;
  /** The modified time of the file read, a decimal nanosecond string; `null`: none (a listing, bytes not read yet, a failed
   *  or range read), and the truth line says its first clause alone. */
  readonly folderTime: string | null;
}): ReactNode {
  if ('folderTime' in p) return <FolderHead page={p.page} mtimeNs={p.folderTime} />;
  return <ProjectHead {...p} />;
}

/** A drawer listing pins its name and controls, not the navigation or actions below them. The current crumb's words
 *  are drawn here once; the crumbs below it still lead to its ancestors. */
function DrawerListingLine(p: { readonly name: string | undefined }): ReactNode {
  return (
    <div className="docs-head-bar">
      <DrawerBarLead />
      <span className="docs-drawer-heading docs-compact-name" title={p.name} aria-current="page">{p.name}</span>
      <DrawerBarTail />
    </div>
  );
}

/** Back, then the crumbs. The project head's stacked form and an outside folder's head draw it. */
function HeadBar(p: { readonly page: DocsPageLocation | DocsFolderLocation; readonly crumbs: readonly DocsCrumb[] }): ReactNode {
  const inDrawer = useDrawerBar() !== null;
  return (
    <>
      {inDrawer && <DrawerListingLine name={p.crumbs.at(-1)?.label} />}
      <div className="docs-head-bar">
        <BackButton page={p.page} />
        <Crumbs key={p.crumbs.at(-1)?.href} crumbs={p.crumbs} omitCurrent={inDrawer} />
      </div>
    </>
  );
}

/** An outside folder's head: back, the crumbs (the folder as `~label`), the truth line ("Not in a repository" and the file's
 *  time), and the five actions, all off with their reasons. A folder has no export, reader bar, Aa menu, plain view or Page
 *  details (they read a repository's file, its reader frame and its pin), so none is drawn. */
function FolderHead(p: { readonly page: DocsFolderLocation; readonly mtimeNs: string | null }): ReactNode {
  const crumbs = docsCrumbs(p.page);
  return (
    <header className="docs-head docs-folder-head" data-folder={p.page.label}>
      <HeadBar page={p.page} crumbs={crumbs} />
      <TruthLine folder={{ mtimeNs: p.mtimeNs }} />
      <Actions off={folderActions()} />
    </header>
  );
}

type ProjectHeadProps = Parameters<typeof ProjectHead>[0];

/** The project page's header. `tree` null has one meaning: the visit's tree slot is not `ok` (loading, failed, or the page names
 *  no project), so the header is back and the crumbs only (spec 4.7: a tree failure keeps the crumbs). */
function ProjectHead(p: {
  readonly page: DocsPageLocation; readonly visit: DocsVisit; readonly tree: DocsTreeOk | null;
  /** The pin a raster leaf's own image settled at (`DocsScreen`'s); absent or `null`, none has. */
  readonly leafImage?: DocPin | null;
  /** What the leaf's body shows, published for Export (`docs/exportBody.ts`); absent or `null`: nothing yet. */
  readonly exportBody?: ExportBody | null;
  /** The page's or text leaf's highlight store (W5h-a's `publish` slot); absent or `null`: none published. */
  readonly pageStore?: HighlightStore | null;
  /** The visit's image registry (refinement (g)); absent or `null`: none. */
  readonly exportAssets?: ExportAssets | null;
  /** The reader is off on this page, so Export can save the plain view (refinement (a)). */
  readonly plainView?: boolean;
  /** Turns the reader off on this page (refinement (a)); absent or `null`: the screen offers no plain view. */
  readonly onPlainView?: (() => void) | null;
  /** A ready frame on ccrc's bar (`docs/readerBar.ts`); absent or `null`: no frame on this page takes commands. */
  readonly readerBar?: ReaderBar | null;
  /** Open in browser's address: this document at the place the reader is on, for a new browser tab (`DocsScreen` works it out and
   *  reads the place during its render). Absent or `null`: the page offers no such action (a listing, a Docs tab, a page not
   *  yet known to be a document). */
  readonly openInBrowserHref?: string | null;
  /** The explicit place's fragment for this document (`DocsScreen`'s, `docs/explicitPlace.ts`): the section a comment starts on.
   *  Absent or `null`: none, and the composer starts on no section. */
  readonly explicitPlace?: string | null;
}): ReactNode {
  const { page, visit, tree } = p;
  const slow = useNow(30_000, tree !== null);
  // While the chip is `soon` it counts seconds: a 1 s tick re-renders, and the figure is read from the clock at render
  // (never from the last tick), so an answer that lands between two 30 s ticks does not overstate the wait. The tick
  // runs only while `Date.now() < until`: the one that lands at or past `until` renders the stamp (`freshnessChip`)
  // and, `active` being false from then on, is the last, so a chip never sits on "again in 0s".
  const until = soonUntil(visit.freshness);
  useNow(1000, tree !== null && until !== null && Date.now() < until);
  const now = until === null ? slow : Date.now();
  const crumbs = docsCrumbs(page);
  const slot = visit.tree;
  const receivedAt = slot?.s === 'ok' ? slot.receivedAt : now;
  // The person's stay on a leaf, for the artifact store (wave 91 fix round 1): a failed Revoke's sentence is forgotten when they
  // leave the page. Here, in the head that stays mounted across the desk and compact forms, so a width change is not a leave.
  useArtifactPageStay(isLeafPage(page) ? artifactPageKey(page.project, page.section, page.path) : null);
  const compactWidth = useMediaQuery(DOCS_COMPACT_QUERY);
  const bar = p.readerBar ?? null;
  const layout = headLayoutFor(compactWidth, page, bar !== null && tree !== null);
  const oneBarUp = layout === 'one-bar' && page.kind === 'path' && tree !== null && bar !== null;
  // The take-up's fix rounds 1 and 2 (F1, F1', F2'): choosing Export's plain view, from any head, must leave focus on a
  // stable control. The pressed Export cannot keep it: it goes disabled while the plain view formats, and it remounts as
  // its state moves (`exportKeyOf`); from the one bar's panel, the whole bar withdraws with the reader. So each head's
  // plain-view call is wrapped here, in the component that stays mounted across those swaps, and marks the choice for
  // this page. Once the head that follows it has drawn (never while the one bar is still up), focus goes to the
  // plain-view note, which every head that follows the choice draws (focusable by script only, `tabIndex={-1}`, still a
  // status, so a screen reader hears that the plain view is on, and never a control that navigates: fix round 3, A19
  // and A22); Page details stands in where no note is drawn. It moves only when focus was lost (body, or nothing) or is
  // still on the pressed Export. Focus elsewhere is the reader's own and stays. The mark is spent on that first commit,
  // so a later render (a tick, a rotation) moves nothing. A mount, a rotation or a tree recovery marks nothing.
  // The page-change clear is defensive: a mark outlives a commit only while the one bar is up, and the bar withdraws
  // in the commit after the tap, so no navigation can land between them in a case.
  const here = docsPageUrl(page);
  const choseAt = useRef<string | null>(null);
  const onPlainView = p.onPlainView == null ? null : (): void => {
    choseAt.current = here;
    p.onPlainView?.();
  };
  useLayoutEffect(() => {
    const at = choseAt.current;
    if (at === null) return;
    if (at !== here) { choseAt.current = null; return; }
    if (oneBarUp) return;
    choseAt.current = null;
    const held = document.activeElement;
    if (held !== null && held !== document.body && !held.classList.contains('docs-export')) return;
    const head = document.querySelector('.docs-head');
    (head?.querySelector<HTMLElement>('[data-plain-note]') ?? head?.querySelector<HTMLElement>('.docs-more'))?.focus();
  });
  // The take-up plan, refinement (f), and phone-header refinement (a): a leaf page at the compact width draws one row, and a
  // leaf whose frame takes commands draws the one bar once the tree is `ok` (its panel needs the tree). Both are `PhoneHead`
  // at the same place under the same key, so the swap at ready keeps the shell and back; `bar` null is the row. Keyed by
  // the page without its `?variant=` (`pageHeadKey`, review 4233 F1: a Layout choice ends the variant and must not remount the
  // head), so a navigation closes its panel. While the tree is not `ok`, the compact width draws back and the crumbs.
  if (page.kind === 'path' && tree !== null && (oneBarUp || layout === 'compact')) {
    return (
      <PhoneHead
        key={pageHeadKey(page)} page={page} visit={visit} tree={tree} bar={oneBarUp ? bar : null} receivedAt={receivedAt} now={now}
        crumbs={crumbs} leafImage={p.leafImage ?? null} exportBody={p.exportBody ?? null} pageStore={p.pageStore ?? null}
        exportAssets={p.exportAssets ?? null} plainView={p.plainView === true} onPlainView={onPlainView}
        openInBrowserHref={p.openInBrowserHref ?? null} explicitPlace={p.explicitPlace ?? null}
      />
    );
  }
  if (layout === 'compact' && page.kind === 'path') {
    return <CompactHead key={pageHeadKey(page)} page={page} visit={visit} crumbs={crumbs} plainView={p.plainView === true} />;
  }
  // The full head (desk-nav Part B, D-8101): one row of back, the crumbs and the actions, then the truth line as one dense
  // line, then the plain-view note and "Updated to". `docs-full` scopes docs.css's row and dense-line rules to this head,
  // so the compact head's panel, which draws the same truth line and link actions, keeps its own layout. Under the
  // compact width a listing keeps the stacked header main drew (fix round 1, F2(b)).
  const listed = tree !== null && page.kind !== 'index' ? { tree, page } : null;
  const actionInputs = {
    file: visit.file, leafImage: p.leafImage ?? null, exportBody: p.exportBody ?? null, pageStore: p.pageStore ?? null,
    exportAssets: p.exportAssets ?? null, onPlainView, rangeOpened: visit.rangeOpened, openInBrowserHref: p.openInBrowserHref ?? null,
  };
  if (fullHeadFormFor(compactWidth) === 'stacked') {
    return (
      <header className="docs-head">
        <HeadBar page={page} crumbs={crumbs} />
        {listed !== null && (
          <>
            <TruthLine page={listed.page} visit={visit} tree={listed.tree} receivedAt={receivedAt} now={now} />
            <Actions form="stacked" page={listed.page} tree={listed.tree} {...actionInputs} />
            {p.plainView === true && <PlainViewNote />}
          </>
        )}
        <PrintNote />
        {visit.updatedTo !== null && (
          <p className="docs-updated" role="status">{fillSentence(DOCS_HEAD_TEXT.updatedTo, { short: shortCommit(visit.updatedTo) })}</p>
        )}
      </header>
    );
  }
  return (
    <header className="docs-head docs-full">
      <HeadRowAndLine
        page={page} crumbs={crumbs} listed={listed} actionInputs={actionInputs} visit={visit} receivedAt={receivedAt} now={now}
        plainView={p.plainView === true} explicitPlace={p.explicitPlace ?? null}
      />
      <PrintNote />
      {visit.updatedTo !== null && (
        <p className="docs-updated" role="status">{fillSentence(DOCS_HEAD_TEXT.updatedTo, { short: shortCommit(visit.updatedTo) })}</p>
      )}
    </header>
  );
}

/** Whether the page's name is cut by a fraction of a pixel, which still draws its ellipsis while the integer
 *  `scrollWidth` and `clientWidth` agree: its text's own width against its box's. Unmeasurable (no Range geometry): not. */
function nameCut(here: HTMLElement): boolean {
  const text = document.createRange();
  text.selectNodeContents(here);
  if (typeof text.getBoundingClientRect !== 'function') return false;
  return text.getBoundingClientRect().width > here.getBoundingClientRect().width + 0.01;
}

/** Whether the row, as now laid out, shows the page's whole name, every drawn crumb whole inside the crumbs' box (none
 *  clipped at the start), and the actions on the crumbs' line. A row not laid out (no box: jsdom, a hidden head) fits. */
function rowFits(row: HTMLElement): boolean {
  const nav = row.querySelector<HTMLElement>('.docs-crumbs');
  const here = nav?.querySelector<HTMLElement>('.docs-crumb-here');
  if (nav === null || nav === undefined || here === null || here === undefined) return true;
  const box = nav.getBoundingClientRect();
  if (box.height === 0) return true;
  if (here.scrollWidth > here.clientWidth || nameCut(here)) return false;
  for (const li of nav.querySelectorAll('li')) {
    const b = li.getBoundingClientRect();
    if (b.left < box.left - 0.5 || b.right > box.right + 0.5) return false;
  }
  // The row's last part on the crumbs' line: the page's actions, or after them the session drawer's tail (wave 93, D-9286), which
  // the row must make room for too. On the Docs page the last part is the actions, or the crumbs themselves when there are none.
  const last = row.lastElementChild;
  return last === null || last.getBoundingClientRect().top < box.bottom - 0.5;
}

/** What a width probe's MutationObserver watches: its `init`, and which of its records `starts` a probe. One constant per caller. */
interface ProbeWatch {
  readonly init: MutationObserverInit;
  readonly starts: (records: readonly MutationRecord[], row: HTMLElement) => boolean;
}

/** The desk row's watch (`useRowStage`): everything in the row, down to its text, except what lands inside the crumbs (the fold's own).
 *  The stages' own moves (Open in browser, View on GitHub) are not filtered here: `useWidthProbe` takes a probe's records back. */
const ROW_WATCH: ProbeWatch = {
  init: { childList: true, subtree: true, characterData: true },
  starts: (records, row) => {
    const nav = row.querySelector('.docs-crumbs');
    return records.some((r) => nav === null || !nav.contains(r.target));
  },
};

/** The stage the row at `ref` stands at: the first of `stages` that fits (`rowFits`; 0 to 3, or 0 to 4 under a coarse pointer,
 *  `rowStagesFor`'s list, and the last is kept whatever it measures), re-measured from 0 (`useWidthProbe` says when) whenever
 *  the row's contents change outside the crumbs (an action's words, a navigation, the tree arriving). Starting from 0 every
 *  time makes the stage a function of the width and the words alone, so a wider row never stands further on than a narrower
 *  one. `rowFits` decides at 0.01 px. Changes inside the crumbs are the fold's own and are not watched. The stages' own moves
 *  (Open in browser leaving or joining the row at stage 3, fix round 2; View on GitHub's at stage 4, wave 91, item 7: a coarse
 *  pointer's alone) start no further probe because `useWidthProbe` takes the probe's own records back, not because anything is
 *  marked: a change of those nodes for another reason probes. A change of pointer (`stages`) probes again. With no ResizeObserver
 *  (jsdom) the row stays at 0.
 *  `stage` is the trial the row draws, walked from 0 on every probe. `settled` is the stage the last probe ended at, set once at the
 *  probe's end (inside `run`, so `takeRecords` covers it too): what a probe's trials must not move follows it (View on GitHub's place
 *  in Page details). `probe` tells `useGithubCarried` when a probe runs and when it ends (`settle`). */
function useRowStage(
  ref: { readonly current: HTMLElement | null }, stages: readonly RowStage[],
): { readonly stage: RowStage; readonly settled: RowStage; readonly readerWord: boolean; readonly probe: ProbeHooks } {
  const [stage, setStage] = useState<RowStage>(0);
  const [settled, setSettled] = useState<RowStage>(0);
  const hooks = useRef<ProbeHooks>({ probing: { current: false }, settle: { current: () => undefined } }).current;
  // Whether Reader mode's own word shows (X6 XR1.5). It is drawn at stage 0 and, where the row fits with it, at stage 1 as well:
  // the row's first stage hides the OTHER actions' words, and Reader mode's gives way only at the next step, where the old row
  // (before reader mode was drawn) had hidden its words too. A row with no Reader mode action draws nothing for it, so the
  // extra step costs nothing there.
  const [readerWord, setReaderWord] = useState(true);
  /** The stages' walk: the stage it ends at. */
  const walk = useCallback((row: HTMLElement): RowStage => {
    let last: RowStage = 0;
    for (const s of stages) {
      last = s;
      flushSync(() => { setStage(s); setReaderWord(s < ROW_FOLD_STAGE); });
      if (s === stages.at(-1) || rowFits(row)) return s;
      if (s === 1 && row.querySelector('.docs-reader-mode') !== null) {
        flushSync(() => setReaderWord(false));
        if (rowFits(row)) return s;
      }
    }
    return last;
  }, [stages]);
  const probe = useCallback((row: HTMLElement): void => {
    hooks.probing.current = true;
    try {
      const final = walk(row);
      flushSync(() => setSettled(final));
      hooks.settle.current();
    } finally {
      hooks.probing.current = false;
    }
  }, [walk, hooks]);
  useWidthProbe(ref, probe, ROW_WATCH);
  return { stage, settled, readerWord, probe: hooks };
}

/** The skeleton both of the head's width probes (`useRowStage`, `useDrawerGiveWay`) share: run `probe(row)` for the row at `ref`
 *  whenever the row's width changes (to the subpixel: the observer's `contentRect`, since an integer `clientWidth` misses a
 *  change under a pixel; review 1704 F9), a change `watch` names starts one, or a font face finishes loading
 *  (`watchLateFonts`). `probe` null: inactive, nothing is watched. Each probe renders synchronously (`flushSync`) from the
 *  observer's callback, so a try that does not fit is not painted after any of these. A face that loads between the browser's
 *  paint and its promise settling can still show one frame at the old try. A new `probe` or `watch` watches again. With no
 *  ResizeObserver (jsdom) nothing is watched, and nothing probes. The two jobs differ only in their probe and their watch.
 *  After every probe run (resize, mutation or font) the observer's queue is taken back (`takeRecords`): the probe's own
 *  synchronous renders queued records, and the probe measured the row as it stands after them, so every queued record is
 *  accounted for and a probe never starts another. */
function useWidthProbe(ref: { readonly current: HTMLElement | null }, probe: ((row: HTMLElement) => void) | null, watch: ProbeWatch): void {
  useLayoutEffect(() => {
    const row = ref.current;
    if (probe === null || row === null || typeof ResizeObserver === 'undefined') return;
    let changed: MutationObserver | null = null;
    const run = (): void => {
      probe(row);
      // The probe's own renders queued records; the probe measured the row after them, so they are all accounted for.
      changed?.takeRecords();
    };
    let width = -1;
    const resized = new ResizeObserver((entries) => {
      const w = entries.at(-1)?.contentRect.width;
      if (w === undefined || w === width) return;
      width = w;
      run();
    });
    changed = new MutationObserver((records) => {
      if (watch.starts(records, row)) run();
    });
    resized.observe(row);
    changed.observe(row, watch.init);
    const stopWatchingFonts = watchLateFonts(run);
    return () => {
      resized.disconnect();
      changed.disconnect();
      stopWatchingFonts();
    };
  }, [ref, probe, watch]);
}

/** The space a label needs can change without resizing its row. Watch faces still loading (including late additions),
 *  not just the set's final event: one outstanding face need not hold up the probe for another. Each face is watched on its
 *  own (review 1704 F7): the set's `loadingdone` waits for every face, so a UI font that swaps in while the mono font still
 *  loads would change the geometry with no probe. At mount every face not yet loaded is watched through its `loaded` promise,
 *  `unloaded` ones too, since a CSS face turns `loading` only at the first layout; each `loading` event scans the set again,
 *  since Chromium's event names no face (its `fontfaces` is empty); and no face is watched twice (review 1722 F1). */
function watchLateFonts(probe: () => void): () => void {
  const fonts = document.fonts;
  let live = true;
  const watched = new WeakSet<FontFace>();
  const watch = (face: FontFace): void => {
    if ((face.status !== 'unloaded' && face.status !== 'loading') || watched.has(face)) return;
    watched.add(face);
    void face.loaded.then(() => { if (live) probe(); }, () => undefined);
  };
  const onLoading = (): void => { fonts?.forEach?.(watch); };
  onLoading();
  fonts?.addEventListener?.('loading', onLoading);
  fonts?.addEventListener?.('loadingdone', probe);
  return () => {
    live = false;
    fonts?.removeEventListener?.('loading', onLoading);
    fonts?.removeEventListener?.('loadingdone', probe);
  };
}

/** The full head's row (desk-nav Part B, D-8101): back, the crumbs and the actions. When the row is short it gives way in
 *  the order fix round 2 ruled: the action words hide first (each icon keeps its name and `title`), then the middle
 *  crumbs fold behind `…` (`useRowStage`), then (native Docs reader wave 73) Open in browser moves to the end of the truth
 *  line (`HeadRowAndLine`); under a coarse pointer alone (wave 91, item 7) View on GitHub then moves into Page details'
 *  panel too; then the page's name shortens to its floor, and only then do the actions wrap onto a second
 *  line (docs.css). The folded stages are marked `data-fold`: only there does GitHub's refusal sentence shorten, before the
 *  name does (review 1722 F2). */
function HeadRow(p: {
  readonly rowRef: RefObject<HTMLDivElement | null>; readonly stage: RowStage; readonly readerWord: boolean;
  readonly page: DocsPageLocation; readonly crumbs: readonly DocsCrumb[];
  readonly listed: { readonly tree: DocsTreeOk; readonly page: TreePage } | null;
  readonly actionInputs: Omit<ActionInputs, 'page' | 'tree'>;
  readonly drawerListing: boolean;
}): ReactNode {
  const { stage, drawerListing } = p;
  return (
    <div
      className="docs-head-bar" ref={p.rowRef}
      data-words={stage === 0 ? undefined : 'off'} data-reader-word={p.readerWord ? undefined : 'off'}
      data-fold={stage >= ROW_FOLD_STAGE ? '' : undefined}
    >
      {!drawerListing && <DrawerBarLead />}
      <BackButton page={p.page} />
      <Crumbs key={p.crumbs.at(-1)?.href} crumbs={p.crumbs} fold={stage >= ROW_FOLD_STAGE} omitCurrent={drawerListing} />
      {p.listed !== null && <Actions form="row" page={p.listed.page} tree={p.listed.tree} {...p.actionInputs} />}
      {!drawerListing && <DrawerBarTail />}
    </div>
  );
}

/** View on GitHub once the row's fifth stage has moved it out of the row (a coarse pointer's): what `GithubAction` draws in the desk
 *  Page details, and the carry its link shares with the row's (`anchorRef`). */
interface MovedGithub {
  readonly tree: DocsTreeOk; readonly target: GithubTarget; readonly showsDraft: boolean; readonly onVersion: boolean;
  readonly anchorRef: AnchorRef;
}

/** The desk's Page details panel (SC5.2): in the DOM right after the row and before the truth line, so at the row's last stage the
 *  keyboard meets Page details, then this panel's controls while it is open, then Open in browser (which that stage moved to the
 *  truth line's end). Under a coarse pointer's fifth stage (wave 91, item 7) the first of them is View on GitHub, in the compact
 *  panel's words (`GithubAction`), before the sentence, Print and the Layout row, so the link is one tap from Page details and the
 *  next Tab from it. Print and the Layout row (the same controls, under the same drawn rules as the compact panel's), then the
 *  page's comments, then its artifacts. It is the panel `PhoneHead` draws, minus the crumbs and the truth line the desk shows
 *  anyway; docs.css's `.docs-full` row rules leave its own action list stacked. In the drawer (wave 93, D-9287) the panel opens with
 *  the whole truth line instead, line two being its summary, so there the truth line's controls (Copy commit, the fresh chip) come
 *  before View on GitHub and the next Tab from Page details is the first of them. */
function DeskPageDetails(p: {
  readonly toggle: PageDetailsToggle; readonly page: Leaf; readonly file: DocsVisit['file']; readonly body: ExportBody | null;
  readonly place: string | null;
  /** The size the tree listing holds for the page's file (`listedSizeOf`); `null`: the listing holds none, or names another commit's file. */
  readonly listedSize: number | null;
  /** In the session drawer (wave 93, D-9287): the whole truth line, drawn first, since line two leaves part of it out. */
  readonly truth: ReactNode;
  /** View on GitHub, when the row's last stage moved it here; `null`: it is in the row (or not offered). */
  readonly github: MovedGithub | null;
}): ReactNode {
  const { page } = p;
  const printed = useContext(PrintControlContext) !== null;
  const framed = useContext(ReaderModeContext)?.layoutRowDrawn === true;
  const { open } = p.toggle;
  // The panel says why it holds no Print and no Comment (wave 91): one sentence, drawn only while open, chosen from positive evidence
  // only (reviews 4775 F1, 4798 F1, 4822 F1, F2, F3, F4, F8). A document read by range may still print by parts, so the sentence names
  // Print only where none is drawn. Comment is named only where what is known before the file opens passes the offer's own tests:
  // Markdown, in a section that takes comments, at a path the offer takes (`commentPathOffered`, review 5530 F5). The section is asked
  // of the page's own section (`page.section`), because a slot that is not yet read carries no pin; the pin the Comment mount asks
  // (`DocCommentsMount`) is built from that same page section, so the two agree wherever both exist. The offer's size test is asked
  // of the size the tree listing holds (`p.listedSize`, review 5549 F3), so a loading file over the gate is told nothing; where the
  // listing holds no size, the loading sentence stays. The view (the reader's render, not plain or raw) and the encoding cannot be
  // known while the file loads, so a loading file that fails one of them is still told Comment will appear; the sentence goes
  // when the file opens.
  const cls = contentClass(page.path);
  const note = deskDetailsNoteFor(p.file, cls, printed,
    cls === 'markdown' && docSectionTakesComments(page.section) && commentPathOffered(page.path),
    p.listedSize === null || commentSizeOffered(p.listedSize));
  // Closed, the panel draws nothing and asks nothing (fix round 2): View on GitHub, Print, the Layout row, the sentence and the artifact
  // list mount only while it is open, so no pin, Tab or request meets them in a closed panel. The comment root stays mounted, hidden:
  // it asks nothing until the panel opens, and it is what steps a reload off a dead composer entry (D-9263) and holds an open composer.
  return (
    <PageDetailsPanel toggle={p.toggle}>
      {open && p.truth}
      {open && p.github !== null && (
        <div className="docs-details-actions">
          <GithubAction
            tree={p.github.tree} target={p.github.target} showsDraft={p.github.showsDraft} onVersion={p.github.onVersion}
            anchorRef={p.github.anchorRef}
          />
        </div>
      )}
      {open && note !== null && <p className="docs-note docs-details-note">{DESK_DETAILS_TEXT[note]}</p>}
      {open && (printed || framed) && (
        <div className="docs-details-actions">
          <PrintAction />
          <LayoutRow />
        </div>
      )}
      {/* Keyed by the page (not the pin): another page mounts a fresh comment root, so its list never shows the last page's rows. */}
      <DocCommentsMount key={pageHeadKey(page)} project={page.project} path={page.path} file={p.file} body={p.body} place={p.place} open={open} />
      {open && <ArtifactList scope={{ project: page.project, section: page.section, path: page.path }} />}
    </PageDetailsPanel>
  );
}

/** The full head's row and its truth line (native Docs reader wave 73, fix round 2; the coordinator's ruling): the row's stage
 *  (`useRowStage`) is decided here, once, so that from stage 3 on the row draws no Open in browser and the truth line draws it
 *  at its end, in its words, and the page's name keeps the room it had before that action was drawn. One anchor at every stage,
 *  and its ref (`useFocusCarried`) carries the keyboard's place across the move. Under a coarse pointer alone, stage 4 (wave 91,
 *  item 7) also takes View on GitHub out of the row and hands it to the desk Page details (`DeskPageDetails`), drawn there while
 *  the panel is open; the lists of stages are `docsHeadWords.ts`'s, and this component only measures and renders them. */
function HeadRowAndLine(p: {
  readonly page: DocsPageLocation; readonly crumbs: readonly DocsCrumb[];
  readonly listed: { readonly tree: DocsTreeOk; readonly page: TreePage } | null;
  readonly actionInputs: Omit<ActionInputs, 'page' | 'tree'>;
  readonly visit: DocsVisit; readonly receivedAt: number; readonly now: number; readonly plainView: boolean;
  /** The explicit place's fragment, the section a comment starts on; `null`: none. */
  readonly explicitPlace: string | null;
}): ReactNode {
  const ref = useRef<HTMLDivElement>(null);
  const coarse = useMediaQuery(COARSE_POINTER_QUERY);
  const stages = rowStagesFor(coarse);
  const { stage, settled, readerWord, probe } = useRowStage(ref, stages);
  const anchorRef = useFocusCarried();
  const details = usePageDetails(pageHeadKey(p.page), false);
  // View on GitHub's own carry (review 4775 F5, review 4798 F1): every probe walks the stages from 0, but the panel's link follows
  // the stage the probe SETTLES at, so a probe that ends at stage 4 again never unmounts it, and a focus the probe's trials take
  // from a link is handed on once, when the probe settles.
  const githubRef = useGithubCarried(probe, details.button);
  const href = p.actionInputs.openInBrowserHref;
  const moved = stage >= ROW_OPEN_MOVE_STAGE && href !== null;
  const leaf = isLeafPage(p.page) && p.listed !== null ? p.page : null;
  // View on GitHub moves into the panel only where there is a panel (a leaf's) and the pointer's list reaches the stage; the target
  // (`null`: GitHub is not offered here) is `githubInputsFor`'s, the same the row reads. The row's own link follows the trial `stage`,
  // the panel's the settled one: the panel sits outside the observed row (`DeskPageDetails` is the row's next sibling), so a link
  // drawn there during a trial changes no measurement.
  const github = leaf !== null && p.listed !== null && githubLeavesRowFor(coarse)
    ? githubInputsFor(p.listed.page, p.listed.tree, p.visit.file) : null;
  const githubTarget = github !== null && github.target !== null && p.listed !== null ? { github, target: github.target, listed: p.listed } : null;
  const githubMoved = githubTarget !== null && stage >= ROW_GITHUB_MOVE_STAGE;
  const githubIn: MovedGithub | null = githubTarget !== null && settled >= ROW_GITHUB_MOVE_STAGE
    ? {
      tree: githubTarget.listed.tree, target: githubTarget.target, showsDraft: githubTarget.github.showsDraft,
      onVersion: githubTarget.github.onVersion, anchorRef: githubRef,
    } : null;
  const inDrawer = useDrawerBar() !== null;
  const drawerListing = inDrawer && !isLeafPage(p.page);
  const lineTwo = inDrawer && leaf !== null;
  return (
    <>
      {drawerListing && <DrawerListingLine name={p.crumbs.at(-1)?.label} />}
      <HeadRow
        rowRef={ref} stage={stage} readerWord={readerWord} page={p.page} crumbs={p.crumbs} listed={p.listed} drawerListing={drawerListing}
        actionInputs={{
          ...p.actionInputs, openInBrowserMoved: moved, githubMoved, openInBrowserRef: anchorRef, githubRef,
          pageDetails: leaf === null ? undefined : details,
        }}
      />
      {leaf !== null && p.listed !== null && (
        <DeskPageDetails
          toggle={details} page={leaf} file={p.visit.file} body={p.actionInputs.exportBody} place={p.explicitPlace}
          listedSize={listedSizeOf(p.listed.tree, leaf)}
          github={githubIn}
          truth={lineTwo && <TruthLine page={leaf} visit={p.visit} tree={p.listed.tree} receivedAt={p.receivedAt} now={p.now} />}
        />
      )}
      {p.listed !== null && (
        <>
          <TruthLine
            page={p.listed.page} visit={p.visit} tree={p.listed.tree} receivedAt={p.receivedAt} now={p.now}
            openInBrowser={moved ? { href, anchorRef } : null} lineTwo={lineTwo || undefined}
          />
          {p.plainView && <PlainViewNote />}
          {p.page.kind === 'path' && <DeskLayoutNote />}
        </>
      )}
    </>
  );
}

/** Back (spec 4.4: up one level, never `history.back()`), the one control both headers draw. The index's up door goes to
 *  the fleet: it is the `go-fleet` door there (W2 Task S5), and only there. */
function BackButton(p: { readonly page: DocsPageLocation | DocsFolderLocation }): ReactNode {
  const up = docsUpHref(p.page);
  const follow = useFollowLink();
  return (
    <button
      type="button"
      className="docs-back"
      aria-label={DOCS_HEAD_TEXT.back}
      onClick={() => follow(up)}
      {...(up === FLEET_PATH ? doorMark('go-fleet') : {})}
    >
      ‹
    </button>
  );
}

/** The compact row's draft word (phone-header refinement (g)): the word, and the form, the truth line draws for this leaf, so the
 *  row follows the one source (M4.T7, one badge function). `entryView`'s badge through `ENTRY_BADGE_TEXT` is drawn as a
 *  `.docs-badge` (`badged`); for a draft whose entry no longer opens one (the pin outlived a re-list) the truth line draws
 *  `DOCS_HEAD_TEXT.sourceDraftUnbadged` as plain text, and so does the row (`badged` false). On a version page the word is
 *  the version's own (`version <short>`, `truthSource`'s), drawn as a badge. `null` when the truth line draws no draft
 *  word. */
interface RowBadge { readonly word: string; readonly badged: boolean }
function rowBadge(tree: DocsTreeOk, page: Leaf, file: DocsVisit['file']): RowBadge | null {
  const k = docsPathKind(tree, page.section, page.path, modeOf(page));
  if (k.kind !== 'leaf') return null;
  const s = leafSource(tree, page, openedPin(tree, page, file));
  if (s.kind === 'draft') return { word: badgeText(s.badge), badged: s.badge !== null };
  if (s.kind === 'version') return { word: truthSource(tree, page, openedPin(tree, page, file)), badged: true };
  // A version page draws no entry badge: the entry's is the latest's (a version page's source is `version` or `none`).
  return k.view.badge === null || page.at !== null ? null : { word: ENTRY_BADGE_TEXT[k.view.badge], badged: true };
}

/** The compact row's two lines (phone-header refinements (c), (g)): where the page is over its name. The first line is the
 *  parent crumb and, when one is shown, the served ref, joined by ` · ` (the ref's own span holds the separator), each its
 *  own text that ends in an ellipsis and the crumb the one that gives way first, so a long parent directory never hides
 *  which ref is served; the draft badge follows as a sibling, so a long ref is cut and the badge never is. Text, not
 *  links: back goes up one level, and the whole path is the panel's first line. */
function CompactLabel(p: {
  readonly where: string; readonly name: string; readonly refText: string | null; readonly badge: RowBadge | null;
}): ReactNode {
  return (
    <p className="docs-compact-label">
      <CompactWhere where={p.where} refText={p.refText} badge={p.badge} />
      <span className="docs-compact-name">{p.name}</span>
    </p>
  );
}

/** The label's first line, the row's and the one bar's (the take-up plan, refinement (h)): the parent crumb, a served ref
 *  that is not origin/HEAD, then the draft badge beside the text. */
function CompactWhere(p: { readonly where: string; readonly refText: string | null; readonly badge: RowBadge | null }): ReactNode {
  return (
    <span className="docs-compact-where">
      <span className="docs-compact-where-text">
        <span className="docs-compact-where-crumb">{p.where}</span>
        {p.refText !== null && <span className="docs-compact-where-ref">{SEP}{p.refText}</span>}
      </span>
      {p.badge !== null && <>{SEP}{p.badge.badged ? <span className="docs-badge">{p.badge.word}</span> : p.badge.word}</>}
    </span>
  );
}

/** The served ref the row names (phone-header refinement (g)): a ref the page asked for, a local side, or any default
 *  that is not origin/HEAD (a local main or master, or origin's main or master when origin/HEAD is unset or dangling,
 *  `ccd/ccd#default_chain`). The usual default view, origin/HEAD resolved, adds nothing. */
function rowRefText(page: Leaf, tree: DocsTreeOk): string | null {
  const ref = tree.ref;
  return page.ref !== null || ref.side === 'local' || ref.via !== 'default:origin-head' ? servedRefText(ref) : null;
}

/** What the compact head is given: the full header's inputs, settled (phone-header refinement (a)). */
interface CompactProps {
  readonly page: Leaf; readonly visit: DocsVisit; readonly receivedAt: number; readonly now: number;
  readonly crumbs: readonly DocsCrumb[]; readonly leafImage: DocPin | null; readonly exportBody: ExportBody | null;
  readonly pageStore: HighlightStore | null; readonly exportAssets: ExportAssets | null; readonly plainView: boolean;
  readonly onPlainView: (() => void) | null;
  /** Open in browser's address, drawn in the panel only (`CompactPanelTail`, or the one bar's stacked `ActionsRow`); `null`: none. */
  readonly openInBrowserHref: string | null;
  /** The explicit place's fragment, the section a comment starts on (section comments SC4.3); `null`: none. */
  readonly explicitPlace: string | null;
}

/** The compact head while the tree slot is not `ok` (loading, or failed): back and the crumbs, as the full header's is (spec
 *  4.7: a tree failure keeps the crumbs). The row and its panel need the tree, so they are `PhoneHead`'s. The two notes that
 *  answer a tap or a re-list (the plain view shown, Updated to) stay under it, where the full header draws them. */
function CompactHead(p: Pick<CompactProps, 'page' | 'visit' | 'crumbs' | 'plainView'>): ReactNode {
  const { page, visit } = p;
  return (
    <header className="docs-head docs-compact">
      <div className="docs-compact-crumbs">
        <DrawerBarLead />
        <BackButton page={page} />
        <Crumbs key={p.crumbs.at(-1)?.href} crumbs={p.crumbs} />
        <DrawerBarTail />
      </div>
      {p.plainView && <PlainViewNote />}
      {visit.updatedTo !== null && (
        <p className="docs-updated" role="status">{fillSentence(DOCS_HEAD_TEXT.updatedTo, { short: shortCommit(visit.updatedTo) })}</p>
      )}
    </header>
  );
}

/** What Page details' disclosure hands the control that opens it: whether the panel is open, the panel's id, the ref the
 *  shell returns focus to on Escape (the control puts it on its button), and the tap and key handlers. */
interface PageDetailsToggle {
  readonly open: boolean;
  readonly panelId: string;
  readonly button: RefObject<HTMLButtonElement | null>;
  readonly onToggle: () => void;
  readonly onKeyDown: (e: KeyboardEvent) => void;
}

/** THE one owner of Page details' disclosure (SC5.2), mounted by both heads: the phone head's shell and the desk's row. Its open
 *  state, the panel's id, the button's ref, the toggle and Escape. The panel closes whenever `resetKey` changes (the desk: the page,
 *  `pageHeadKey`; the phone: the swap between the row and the one bar, which is the state's own key). With `scoped`, a key
 *  pressed outside the element the handler sits on (a sheet the panel's Share or Export opened, portalled out but bubbling here
 *  through React's tree) is that sheet's own and does not close the panel. Escape returns focus to the button. */
function usePageDetails(resetKey: string, scoped: boolean): PageDetailsToggle {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(resetKey);
  if (key !== resetKey) {
    setKey(resetKey);
    setOpen(false);
  }
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !open) return;
    if (scoped && (!(e.target instanceof Node) || !e.currentTarget.contains(e.target))) return;
    e.stopPropagation();
    setOpen(false);
    button.current?.focus();
  };
  return { open, panelId, button, onToggle: () => setOpen((o) => !o), onKeyDown };
}

/** The Page details button, ⋯ (the compact row's, 20 px, with the freshness dot; the desk row's, 16 px like its other icons, with
 *  none): named "Page details", or by what the dot says. */
function PageDetailsButton(p: { readonly toggle: PageDetailsToggle; readonly dot: FreshDot; readonly size: 16 | 20; readonly tooltip?: true }): ReactNode {
  const { toggle } = p;
  return (
    <button
      ref={toggle.button} type="button" className="docs-more" aria-expanded={toggle.open} aria-controls={toggle.panelId}
      aria-label={moreName(p.dot)} title={p.tooltip === true ? moreName(p.dot) : undefined}
      onClick={toggle.onToggle} onKeyDown={toggle.onKeyDown}
    >
      <Icon name="ellipsis" size={p.size} />
      {p.dot !== null && <span className="docs-more-dot" data-tone={p.dot} aria-hidden="true" />}
    </button>
  );
}

/** Page details' panel: a region in the page's flow under the row, `hidden` while closed, closed by Escape inside it. */
function PageDetailsPanel(p: { readonly toggle: PageDetailsToggle; readonly children: ReactNode }): ReactNode {
  const { toggle } = p;
  return (
    <div id={toggle.panelId} className="docs-more-panel" role="region" aria-label={DOCS_HEAD_TEXT.more} onKeyDown={toggle.onKeyDown} hidden={!toggle.open}>
      {p.children}
    </div>
  );
}

/** The phone head once the tree is `ok` (phone-header refinements (a) to (h); the library 1.1 take-up plan, refinements (f) to
 *  (l)): ONE component for both of its states, so the swap at ready replaces only what differs. While the reader is not up on
 *  ccrc's bar (`bar` null) it draws the compact row: back, the label, Share and Export as icons, and Page details. Once the
 *  reader frame is ready on the bar it draws the one bar: back, the title, the reader's tools and the reading line.
 *  This shell owns what both states draw: the `header` (its class names per state), the row `div.docs-compact-bar` with back as
 *  its first child, the details panel (`div.docs-more-panel`, its id, its Escape handler, the crumbs and the truth line in it)
 *  and its open state. Back is therefore the SAME DOM element across the swap, so a reader of the page who had moved focus to
 *  it while the reader's chunk was loading keeps it: nothing here calls `focus()` on back, and a head that returned a
 *  different component for each state would unmount it. The panel is a disclosure: its button's `aria-expanded` and
 *  `aria-controls` name the panel, a region in the page's flow under the row, `hidden` while closed. Escape inside the
 *  button or the panel closes it and puts focus back on the button (Page details in the row, the title in the bar); in the
 *  bar a key pressed in a sheet the panel's Share or Export opened is the sheet's own (it is portalled out of the panel but
 *  bubbles here through React's tree), so only a key pressed in the panel's or the title's own DOM closes it. The swap closes
 *  the panel, as the two components it replaces did. "Updated to", which answers a re-list, stays under the row, outside the
 *  panel; the plain-view note follows the row only (choosing Export's plain view unmounts the reader, which withdraws the
 *  bar, so that note is under the row's form). The hooks run once whichever state is drawn. */
function PhoneHead(p: CompactProps & { readonly tree: DocsTreeOk; readonly bar: ReaderBar | null }): ReactNode {
  const { page, visit, tree, bar } = p;
  const file = visit.file;
  const oneBar = bar !== null;
  const toggle = usePageDetails(oneBar ? 'bar' : 'row', oneBar);
  const head = useHeadActions({
    page, tree, file, leafImage: p.leafImage, exportBody: p.exportBody, pageStore: p.pageStore,
    exportAssets: p.exportAssets, onPlainView: p.onPlainView, rangeOpened: visit.rangeOpened, openInBrowserHref: p.openInBrowserHref,
  });
  const dot = freshDot(freshnessChip(tree, p.receivedAt, visit.freshness, p.now).state);
  // In the session drawer (wave 93, D-9287) line two is under the row, so the label names no ref; and (D-9288) when the title or the
  // label would fall below a whole tap, the row's own icons move into Page details, last first (`drawerFold`).
  const inDrawer = useDrawerBar() !== null;
  const rowRef = useRef<HTMLDivElement>(null);
  const icons = phoneIcons(bar, page, head, useContext(ReaderModeContext));
  const fold = drawerFold(icons, useDrawerGiveWay(rowRef, inDrawer, icons.length));
  const iconProps = { page, tree, head, assets: p.exportAssets, onPlainView: p.onPlainView, bar };
  return (
    <header className={oneBar ? 'docs-head docs-compact docs-one-bar' : 'docs-head docs-compact'}>
      <div className="docs-compact-bar" ref={rowRef}>
        <DrawerBarLead />
        <BackButton page={page} />
        {bar === null
          ? <CompactControls {...p} head={head} dot={dot} toggle={toggle} refText={inDrawer ? null : rowRefText(page, tree)} kept={fold.kept} />
          : <OneBarControls page={page} visit={visit} tree={tree} crumbs={p.crumbs} bar={bar} dot={dot} toggle={toggle} refText={inDrawer ? null : rowRefText(page, tree)} kept={fold.kept} iconProps={iconProps} />}
        <DrawerBarTail />
      </div>
      {inDrawer && <TruthLine page={page} visit={visit} tree={tree} receivedAt={p.receivedAt} now={p.now} lineTwo />}
      <PageDetailsPanel toggle={toggle}>
        {fold.moved.length > 0 && (
          <div className="docs-details-actions docs-moved-icons">
            {fold.moved.map((id) => <PhoneIcon key={id} id={id} {...iconProps} />)}
          </div>
        )}
        {/* Keyed by the state, so the swap draws the panel's content anew, as the two heads did before this shell: a
            control focused inside the open panel is not left focused, hidden, once the swap closes it (D-8730). */}
        <Crumbs key={`${bar === null ? 'row' : 'bar'}:${p.crumbs.at(-1)?.href ?? ''}`} crumbs={p.crumbs} unfold />
        <TruthLine key={bar === null ? 'row' : 'bar'} page={page} visit={visit} tree={tree} receivedAt={p.receivedAt} now={p.now} />
        {bar === null
          ? <CompactPanelTail tree={tree} head={head} openInBrowserHref={p.openInBrowserHref} />
          : (
            <ActionsRow
              page={page} tree={tree} file={file} leafImage={p.leafImage} exportBody={p.exportBody} pageStore={p.pageStore}
              exportAssets={p.exportAssets} onPlainView={p.onPlainView} rangeOpened={visit.rangeOpened} form="stacked" head={head}
              openInBrowserHref={p.openInBrowserHref}
            />
          )}
        <DocCommentsMount project={page.project} path={page.path} file={file} body={p.exportBody} place={p.explicitPlace} open={toggle.open} />
        <ArtifactList scope={{ project: page.project, section: page.section, path: page.path }} />
      </PageDetailsPanel>
      {bar === null && p.plainView && <PlainViewNote />}
      <PrintNote />
      {visit.updatedTo !== null && (
        <p className="docs-updated" role="status">{fillSentence(DOCS_HEAD_TEXT.updatedTo, { short: shortCommit(visit.updatedTo) })}</p>
      )}
    </header>
  );
}

/** The compact row's controls after back (phone-header refinements (c) to (g)): the label, Share and Export as icons, and the
 *  Page details button, which opens the shell's panel. */
function CompactControls(p: CompactProps & {
  readonly tree: DocsTreeOk; readonly head: HeadActions; readonly dot: FreshDot; readonly toggle: PageDetailsToggle;
  readonly refText: string | null;
  /** The row's own icons that stay on it (`phoneIcons`, less what the drawer's give-way moved into Page details). */
  readonly kept: readonly PhoneIconId[];
}): ReactNode {
  const { page, visit, tree, head, toggle } = p;
  const file = visit.file;
  return (
    <>
      <CompactLabel
        where={p.crumbs.at(-2)?.label ?? ''} name={p.crumbs.at(-1)?.label ?? ''} refText={p.refText} badge={rowBadge(tree, page, file)}
      />
      {p.kept.map((id) => <PhoneIcon key={id} id={id} page={page} tree={tree} head={head} assets={p.exportAssets} onPlainView={p.onPlainView} bar={null} />)}
      <PageDetailsButton toggle={toggle} dot={p.dot} size={20} />
    </>
  );
}

/** The page's own icons on the phone row (Share, Export, Reader mode) or the one bar (the reader's tools, then Reader mode), in row
 *  order: what the drawer's give-way may move into Page details (D-9288). Back, the title or label, Page details and the drawer's
 *  three are not icons of the page and never move. */
type PhoneIconId = 'share' | 'export' | 'reader-mode' | ReaderCommand;

function phoneIcons(bar: ReaderBar | null, page: Leaf, head: HeadActions, readerMode: ReaderModeContextValue | null): PhoneIconId[] {
  const own: PhoneIconId[] = bar !== null ? [...oneBarTools(page.section)]
    : [...(head.share.s !== 'absent' ? ['share' as const] : []), ...(head.exported.s !== 'absent' ? ['export' as const] : [])];
  return readerMode !== null && readerMode.offered ? [...own, 'reader-mode'] : own;
}

/** One of the page's own icons, as the row draws it, wherever it is drawn: on the row, or moved to the top of Page details.
 *  Reader mode (X6 XR1.5): on the row an icon only, a whole tap like Share's and Export's, drawn only while the context offers it (a
 *  frame mounted at a desk width has no host bar, so narrowing below 600 px gives the row over a READY frame, where nothing else
 *  draws its entry); on the one bar, a tool, its last control (spec 2026-11-20 3.1). A tool takes no focus on its press
 *  (`keepFrameFocus`). */
function PhoneIcon(p: {
  readonly id: PhoneIconId; readonly page: Leaf; readonly tree: DocsTreeOk; readonly head: HeadActions;
  readonly assets: ExportAssets | null; readonly onPlainView: (() => void) | null; readonly bar: ReaderBar | null;
}): ReactNode {
  const { page, tree, head, bar } = p;
  const { share, exported } = head;
  const readerMode = useContext(ReaderModeContext);
  switch (p.id) {
    case 'share':
      return share.s === 'absent' ? null
        : <ShareAction key={shareKeyOf(page, tree, share)} page={page} tree={tree} share={share} exportOffered={exported.s !== 'absent'} glyph />;
    case 'export':
      return exported.s === 'absent' ? null : (
        <ExportAction
          key={exportKeyOf(page, tree, exported)} page={page} tree={tree} state={exported} assets={p.assets}
          readAt={head.readAt} onPlainView={p.onPlainView} glyph
        />
      );
    case 'reader-mode':
      if (readerMode === null || !readerMode.offered) return null;
      return bar === null ? <ReaderModeAction ctx={readerMode} compact /> : (
        <button type="button" className="docs-tool" aria-label={READER_MODE_TEXT.enter} onClick={() => readerMode.enter('button')}>
          <Icon name={READER_MODE_ICON} size={20} />
        </button>
      );
    default: {
      const t = p.id;
      return bar === null ? null : (
        <button type="button" className="docs-tool" aria-label={DOCS_TOOL_TEXT[t]} onPointerDown={keepFrameFocus} onClick={() => bar.command(t)}>
          <Icon name={TOOL_ICON[t]} size={20} />
        </button>
      );
    }
  }
}

/** The drawer's phone give-way (D-9288): how many of the row's own icons move into Page details so that the title or the label keeps
 *  a whole tap (`--tap-min`, the floor the page's own one-bar check holds the title to). 0 off the drawer, and with no ResizeObserver
 *  (jsdom). Measured as the desk row's stages are (`useRowStage`), by the same hook (`useWidthProbe`): from 0 up, each try
 *  rendered synchronously, whenever the row's width changes, a part joins or leaves it (Previous, the swap to the one bar), or a
 *  late font loads, never for the give-way's own moves. The two probes differ in their predicate (D-9288: here the name's width
 *  against a whole tap and the state a count, where the desk row's is a stage list against the row's overflow) and in their
 *  watch (`GIVE_WAY_WATCH`: the row's own children only). */
function useDrawerGiveWay(ref: RefObject<HTMLDivElement | null>, active: boolean, count: number): number {
  const [moved, setMoved] = useState(0);
  const probe = useCallback((row: HTMLElement): void => {
    const fits = (): boolean => {
      const name = row.querySelector<HTMLElement>(':scope > .docs-title, :scope > .docs-compact-label');
      const floor = Number.parseFloat(getComputedStyle(row).getPropertyValue('--tap-min')) || 44;
      return name === null || name.getBoundingClientRect().width >= floor - 0.5;
    };
    for (let k = 0; k <= count; k++) {
      flushSync(() => setMoved(k));
      if (k === count || fits()) return;
    }
  }, [count]);
  useWidthProbe(ref, active ? probe : null, GIVE_WAY_WATCH);
  return active ? moved : 0;
}

/** The give-way's watch (`useDrawerGiveWay`): any of the row's own children joining or leaving. The give-way's own icon moves start
 *  nothing because the shared hook takes a probe's own records back (`takeRecords`); an icon replaced outside a probe is a real change
 *  of the row and starts one (review 5530 F6: the filter of the give-way's own icons that stood here is gone). */
const GIVE_WAY_WATCH: ProbeWatch = {
  init: { childList: true },
  starts: (records) => records.length > 0,
};

/** The compact panel's tail, after the crumbs and the truth line: the links (GitHub, Open in browser, Open committed version),
 *  and the notes that say why Share or Export waits (the row's icons say nothing). */
function CompactPanelTail(p: { readonly tree: DocsTreeOk; readonly head: HeadActions; readonly openInBrowserHref: string | null }): ReactNode {
  const { tree, openInBrowserHref } = p;
  const { target, showsDraft, onVersion, share, exported, committedHref } = p.head;
  const printed = useContext(PrintControlContext) !== null;
  const framed = useContext(ReaderModeContext)?.layoutRowDrawn === true;
  const exportNote = exported.s === 'plain-view' ? DOCS_HEAD_TEXT.exportPlainHint
    : exported.s === 'updating' || exported.s === 'waiting' ? fillSentence(DOCS_HEAD_TEXT.exportBusy, { state: exportWords(exported) })
      : null;
  return (
    <>
      {(target !== null || committedHref !== null || printed || framed || openInBrowserHref !== null) && (
        <div className="docs-actions">
          {target !== null && <GithubAction tree={tree} target={target} showsDraft={showsDraft} onVersion={onVersion} />}
          {committedHref !== null && <DocsPageLink className="docs-action" href={committedHref}>{DOCS_HEAD_TEXT.openCommitted}</DocsPageLink>}
          {openInBrowserHref !== null && <OpenInBrowserAction href={openInBrowserHref} />}
          <PrintAction />
          <LayoutRow />
        </div>
      )}
      {share.s === 'updating' && <p className="docs-note">{fillSentence(DOCS_HEAD_TEXT.shareBusy, { state: shareWords(share) })}</p>}
      {exportNote !== null && <p className="docs-note">{exportNote}</p>}
    </>
  );
}

/** The tools' glyphs (refinement (j)): icons already vendored, so nothing is fetched. */
const TOOL_ICON: Record<ReaderCommand, IconName> = {
  jump: 'search', settings: 'settings', contents: 'layout-list', outline: 'list-checks',
};

/** The reading line (refinement (l)): the frame's share, along the bar's bottom edge. Only this element reads the store. */
function ReadLine(p: { readonly progress: ReaderProgress }): ReactNode {
  const share = useSyncExternalStore(p.progress.subscribe, p.progress.read, p.progress.read);
  return <span className="docs-read" aria-hidden="true" style={{ inlineSize: `${Math.round(share * 1000) / 10}%` }} />;
}

/** The plain-view note (refinement (a)), drawn by every head once the reader is off on the page. It takes focus after a
 *  plain-view choice (fix round 3, A19): focusable by script only, still a status. One writer for the three heads. */
function PlainViewNote(): ReactNode {
  return <p className="docs-note" role="status" tabIndex={-1} data-plain-note="">{DOCS_HEAD_TEXT.exportPlainShown}</p>;
}

/** A press on one of the reader's tools takes no focus (#2903), as the key bar's caps keep the terminal's. The frame is
 *  sandboxed, so Chrome runs it in a process of its own: had the press moved the focus to ccrc's button, the frame's
 *  loss of it would travel apart from the command the tap posts, and could reach the frame after the command had
 *  opened Quick jump, taking the focus back out of its field. With the focus left where it is, the frame never loses
 *  it, and the command's own `iframe.focus()` brings it back from wherever on ccrc's page it was. */
const keepFrameFocus = (e: { preventDefault(): void }): void => e.preventDefault();

/** The one bar's controls after back (the library 1.1 take-up plan, refinements (f) to (l)): the title (the label's first line
 *  above the document's own title, the freshness dot before it), which opens the shell's panel; the reader's tools, each
 *  running its command in the tap itself; the reading line. The panel holds the crumbs, the truth line and the full header's
 *  actions, in §4.5's order (`PhoneHead`). */
function OneBarControls(p: {
  readonly page: Leaf; readonly visit: DocsVisit; readonly tree: DocsTreeOk; readonly crumbs: readonly DocsCrumb[];
  readonly bar: ReaderBar; readonly dot: FreshDot; readonly toggle: PageDetailsToggle; readonly refText: string | null;
  /** The bar's own icons that stay on it (`phoneIcons`, less what the drawer's give-way moved into Page details). */
  readonly kept: readonly PhoneIconId[];
  readonly iconProps: Omit<Parameters<typeof PhoneIcon>[0], 'id'>;
}): ReactNode {
  const { page, visit, bar, toggle } = p;
  return (
    <>
      <button
        ref={toggle.button} type="button" className="docs-title" aria-expanded={toggle.open} aria-controls={toggle.panelId}
        onClick={toggle.onToggle} onKeyDown={toggle.onKeyDown}
      >
        <CompactWhere where={p.crumbs.at(-2)?.label ?? ''} refText={p.refText} badge={rowBadge(p.tree, page, visit.file)} />
        <span className="docs-compact-name">
          {p.dot !== null && <span className="docs-title-dot" data-tone={p.dot} aria-hidden="true" />}
          {bar.title}
        </span>
        <span className="sr-only">{moreName(p.dot)}</span>
      </button>
      {/* The reader's tools, then Reader mode (X6 XR1.5, spec 2026-11-20 3.1): the bar's LAST control, icon only, a whole tap like
          the tools. It is ccrc's own action, not one of `oneBarTools` (the library's command names only), and draws only while the
          context offers it. It is a `.docs-tool`, so it takes the tools' size and floor from that rule (`PhoneIcon`). */}
      {p.kept.map((id) => <PhoneIcon key={id} id={id} {...p.iconProps} />)}
      <ReadLine progress={bar.progress} />
    </>
  );
}
