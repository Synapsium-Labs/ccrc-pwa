// A Docs leaf (spec 2026-10-01 4.4's leaf row, 5.4, 5.5, 6.1; refinement (b); W5 part 1 Task 9): the body by
// `contentClass(path)`. `markdown` is `DocMarkdown`; `raster` is ONE `DocImage` (its bytes through `loaders.raster`,
// an object URL); `svg` is the same `data:` image Markdown gets, with Source and Download; `html` is the mockup viewer
// (`MockupView`: one sandboxed frame, C2 Task 8), keyed by the document's identity and the mode; `text` is the file in `<pre class="doc-plain">`, or `CodeBlock`
// on a one-block highlight store (W5h-a) when a registered grammar matches its extension; `pdf` is the isolated PDF frame (X2 P3, spec
// 2026-11-18 4.4: `PdfLeaf`, read by range between the class cap and the inline ceiling, Download only above it); `other` is "No preview" and Download. A listed size over its
// class cap is the `too-large` sentence, and nothing was requested (the visit's `too-large` slot). The header and the
// banners are `DocsScreen`'s (`DocsHead`, `DocsBanners`), above this body, so a file failure replaces only the body.
import { useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Button } from '@overlord/ui';
import type { Element as HastElement } from 'hast';
import {
  DOCS_CLASS_CAP, DOCS_MAX_IMAGE_BYTES, contentClass, docsApi, entryView, pdfVerdict, type DocListPin, type DocPin, type DocsEntry, type DocsPageLocation,
  type DocsRangePin, type DocsShowOk, type DocsTreeOk,
} from '../../../shared/docs';
import { utf8Bytes } from '../../../shared/utf8';
import { api } from '../lib/api';
import { DOCS_RENDER_GATE_BYTES } from '../lib/markdownLimits';
import { MarkdownParts } from './range/MarkdownParts';
import { RangeImage, RangeLeaf, rangeReadKey, type RangeBytes } from './range/RangeLeaf';
import { actsOnPart, openedRangePin, rangeOfTooLarge, rangePinOf } from './range/rangePolicy';
import { decodeRangeBytes } from './range/rangeText';
import type { RangeLoader } from './range/readRange';
import { SourceParts } from './range/SourceParts';
import { CodeBlock, PreHighlightContext } from '../lib/markdown';
import { isRegisteredGrammar } from '../lib/highlightNames';
import { useDocsHighlightStore } from '../lib/highlighterContext';
import type { MarkdownParser } from '../lib/markdownRunner';
import { DocImage, DocsAssetContext, DocsLeafImageContext, rasterDataUrl, svgDataUrl, type DocsAssetContextValue } from './DocImage';
import { usePublishPrintSource, type PrintSource } from './print/printSource';
import { MockupView } from './MockupView';
import { ArtifactOffer } from './artifact/ArtifactOffer';
import { PdfLeaf, pdfOverInlineSentence } from './pdf/PdfLeaf';
import { mockupAssetReader } from './mockup/load';
import type { MockupContext } from './mockup/ports';
import { ArrivalMarkContext, DocInLinkContext, DocLinkContext, type DocLinkContextValue } from './DocLink';
import { ARRIVAL_MARK_ATTR, FRAGMENT_MARK_MS, fragmentTarget } from './fragmentMark';
import { DOC_NOT_UTF8_NOTE, DocMarkdown, DocPlain, docMarkdownSource } from './DocMarkdown';
import { DocsFailureView } from './DocsFailureView';
import type { DetachedUrls } from './docsLinks';
import { linkBaseFor, type LinkBase } from './docsLinkBase';
import {
  DOCS_RANGE_TEXT, DOCS_SHOW_NO_BYTES, DOCS_SHOW_NOT_SVG, DOCS_VIEW_TEXT, failureSentence, fillSentence, kib, mib, shortCommit, slotSentence,
} from './docsText';
import { leafName } from './docsTree';
import type { DocsLoaders, DocsNotOk } from './failures';
import { downloadDocFile, showBytes } from './objectUrls';
import { ReaderFrame, type ReaderDeps } from './ReaderFrame';
import { useReaderOnly } from './readerHistory';
import { pinFor, type DocsVisit, type FileSlot } from './useDocsVisit';
import { NONE_BODY, PartExportBody, usePublishExportBody, type ExportBody } from './exportBody';

type Leaf = DocsPageLocation & { kind: 'path' };

/** A client-built `malformed-answer` for a file answer that does not hold what its class needs. */
function malformed(why: string): DocsNotOk {
  return { s: 'failed', body: { ok: false, failure: 'malformed-answer', why } };
}

/** A failed or client file slot as the failure view's answer (its pin dropped). */
function notOkOf(file: Extract<FileSlot, { s: 'failed' | 'auth' | 'unreachable' | 'no-docs-route' | 'unexpected-response' }>): DocsNotOk {
  switch (file.s) {
    case 'failed':
      return { s: 'failed', body: file.body };
    case 'unexpected-response':
      return { s: 'unexpected-response', status: file.status, contentType: file.contentType };
    default:
      return { s: file.s };
  }
}

/** The plain view's one arrival mark (wave 97, plan §4): the element `fragmentTarget` names takes the fixed attribute
 *  `ARRIVAL_MARK_ATTR` (styled in `docs.css`) for `FRAGMENT_MARK_MS`. A second arrival replaces the mark, and a fragment that names
 *  nothing changes nothing, a standing mark included (decided here: the element rule has nothing to name). The deadline's handle
 *  is held on a ref, armed by the arrival and cleared with the mark by the next arrival and when the leaf unmounts; a new body
 *  under the same leaf leaves a standing mark to its deadline. It moves no focus and no scroll, and writes no history. */
function useArrivalMark(): (root: ParentNode, fragment: string) => void {
  const held = useRef<{ readonly el: Element; readonly timer: ReturnType<typeof setTimeout> } | null>(null);
  const clear = useCallback(() => {
    const h = held.current;
    if (h === null) return;
    held.current = null;
    clearTimeout(h.timer);
    h.el.removeAttribute(ARRIVAL_MARK_ATTR);
  }, []);
  useEffect(() => clear, [clear]);
  return useCallback((root: ParentNode, fragment: string) => {
    const el = fragmentTarget(root, fragment);
    if (el === null) return;
    clear();
    // Read the layout once between the removal and the new mark, so a mark on the same element starts its fade again.
    void (el as HTMLElement).offsetWidth;
    el.setAttribute(ARRIVAL_MARK_ATTR, '');
    held.current = { el, timer: setTimeout(clear, FRAGMENT_MARK_MS) };
  }, [clear]);
}

/** Scrolls the visit's pending fragment into view once the body under `root` has rendered (refinement (o)): a cross-doc
 *  link's fragment, or a direct load's `location.hash`, and marks the place (`mark`, wave 97). Looked up inside the leaf's
 *  `<article>` by `DocLink`'s own id rule. The fragment is spent when the article is there, whether it holds the id or not, so
 *  it scrolls once and never waits for a later page. The body renders after the parse settles, so it watches for the article. */
function useFragmentScroll(
  root: RefObject<HTMLElement | null>, fragment: string | null, clear: (f: null) => void,
  mark: (root: ParentNode, fragment: string) => void,
): void {
  useEffect(() => {
    const el = root.current;
    if (fragment === null || el === null) return undefined;
    const settle = (): boolean => {
      const article = el.querySelector('article');
      if (article === null) return false;
      fragmentTarget(article, fragment)?.scrollIntoView();
      mark(article, fragment);
      clear(null);
      return true;
    };
    if (settle()) return undefined;
    const watch = new MutationObserver(() => {
      if (settle()) watch.disconnect();
    });
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [root, fragment, clear, mark]);
}

/** Download (spec 5.4): the file's original bytes through `downloadDocFile` and the page's loaders, octet-stream for
 *  every class; a failure is said under the button. */
function DownloadButton(p: {
  readonly project: string; readonly pin: DocPin; readonly name: string;
  /** A version page (review Q4): told when the file route refuses the file as too large and names its size and the blob at
   *  the version's commit, so the leaf shows the one range body (`RangeLeaf`, whose Download reads by range and saves).
   *  This button reads no range itself. Absent, the refusal is said under the button as any failure is. */
  readonly onOverCap?: ((over: { blob: string; size: number }) => void) | null;
}): ReactNode {
  const assets = useContext(DocsAssetContext);
  const [failed, setFailed] = useState<string | null>(null);
  const onOverCap = p.onOverCap ?? null;
  const onClick = (): void => {
    setFailed(null);
    void downloadDocFile(p.project, p.pin, p.name, assets?.loaders).then((a) => {
      if (a.s === 'ok') return;
      const over = a.s === 'failed' && p.pin.kind === 'committed' && onOverCap !== null ? rangeOfTooLarge(a.body) : null;
      if (over !== null && onOverCap !== null) onOverCap(over);
      else setFailed(a.s === 'failed' ? failureSentence(a.body) : slotSentence(a));
    });
  };
  return (
    <>
      <button type="button" className="docs-leaf-action" onClick={onClick}>{DOCS_VIEW_TEXT.download}</button>
      {failed !== null && (
        <p className="docs-note" role="alert">{fillSentence(DOCS_VIEW_TEXT.downloadFailed, { sentence: failed })}</p>
      )}
    </>
  );
}

// What Print draws from for a PDF and an HTML page (X2 P6.1 Step 1; spec 4.6, PL4 and PL5): they print from their downloaded file.
const PDF_PRINT: PrintSource = Object.freeze({ kind: 'download-to-print', cls: 'pdf' } as const);
const HTML_PRINT: PrintSource = Object.freeze({ kind: 'download-to-print', cls: 'html' } as const);

/** Publishes that this leaf is a PDF or an HTML page, which print from their file, while it is mounted. */
function PrintFromFile(p: { readonly cls: 'pdf' | 'html' }): null {
  usePublishPrintSource(p.cls === 'pdf' ? PDF_PRINT : HTML_PRINT);
  return null;
}

/** Publishes text that is shown as plain text because its bytes are not UTF-8 (the lossy decoding, with its note): Print draws it as
 *  one `pre`, as it draws any text leaf. */
function PrintAsText(p: { readonly text: string; readonly name: string }): null {
  usePublishPrintSource(useMemo<PrintSource>(() => ({ kind: 'text', parts: [p.text], name: p.name, at: 0 }), [p.text, p.name]));
  return null;
}

const NO_SUBSCRIPTION = (): (() => void) => () => {};

/** The registry key of the image a page's own pin names, or `''` for a draft with no fingerprint (which is read by range and
 *  registered under its opened pin, so no listing pin names it: Export's own rule). */
function listedAssetKey(project: string, pin: DocListPin): string {
  if (pin.kind === 'draft' && pin.fp === null) return '';
  return docsApi.file(project, pin);
}

/** Publishes a raster leaf's own image for Print once its bytes have loaded: the image the page already holds, from the visit's
 *  registry (`ExportAssets`, under the leaf's pin key, which Export reads the same way), as the `data:` URL of those verified
 *  bytes. Nothing while it loads or if it failed. */
function RasterPrintSource(p: { readonly assetKey: string; readonly name: string }): null {
  const exportAssets = useContext(DocsAssetContext)?.exportAssets ?? null;
  const read = (): number => (exportAssets === null ? 0 : exportAssets.version());
  useSyncExternalStore(exportAssets === null ? NO_SUBSCRIPTION : exportAssets.subscribe, read, read);
  const held = exportAssets === null ? undefined : exportAssets.get(p.assetKey);
  usePublishPrintSource(useMemo<PrintSource | null>(() => (
    held !== undefined && held.s === 'loaded' && held.asset.kind === 'raster'
      ? { kind: 'image', src: rasterDataUrl(held.asset.bytes, held.asset.mime), name: p.name } : null
  ), [held, p.name]));
  return null;
}

function SourceButton(p: { readonly shown: boolean; readonly onToggle: () => void }): ReactNode {
  return (
    <button type="button" className="docs-leaf-action" aria-pressed={p.shown} onClick={p.onToggle}>
      {DOCS_VIEW_TEXT.source}
    </button>
  );
}

/** A file's text as Source shows it: plain, in `<pre class="doc-plain">`; bytes that are not UTF-8 as `DocPlain`. */
function SourceText(p: { readonly show: DocsShowOk }): ReactNode {
  const src = docMarkdownSource(p.show);
  if (src.kind === 'no-bytes') return <DocsFailureView answer={malformed(DOCS_SHOW_NO_BYTES)} />;
  if (src.kind === 'not-utf8') return <DocPlain text={src.text} note={DOC_NOT_UTF8_NOTE} />;
  return <pre className="doc-plain">{src.text}</pre>;
}

/** A `text` leaf (spec 4.4, "The text leaf"): when a registered grammar knows the extension (`highlightNames.ts`, never
 *  highlight.js), the file is one `CodeBlock` on a one-block highlight store on the Docs highlighter, seeded with
 *  that block when it is created, published for the leaf's actions and released on unmount; else plain. */
function TextBody(p: { readonly show: DocsShowOk; readonly path: string }): ReactNode {
  const src = useMemo(() => docMarkdownSource(p.show), [p.show]);
  if (src.kind === 'no-bytes') return <DocsFailureView answer={malformed(DOCS_SHOW_NO_BYTES)} />;
  if (src.kind === 'not-utf8') return <><PrintAsText text={src.text} name={leafName(p.path)} /><DocPlain text={src.text} note={DOC_NOT_UTF8_NOTE} /></>;
  return <TextSource text={src.text} path={p.path} />;
}

/** The text of a `text` leaf, decoded, as source: one highlighted `CodeBlock` when a grammar knows the extension, else plain.
 *  It takes the text alone, so a part of a file read by range (`RangeSource`) is shown through it without an answer that
 *  would carry the whole file's digest beside the part's text. */
function TextSource(p: { readonly text: string; readonly path: string }): ReactNode {
  const name = leafName(p.path);
  // contentClass said `text`, so the extension is ASCII `a-z0-9` once lowered: `toLowerCase` lowers it the same way.
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const text = isRegisteredGrammar(ext) ? p.text : null;
  const store = useDocsHighlightStore(useMemo(
    () => (text === null ? null : [{ lang: ext, raw: text.replace(/\n$/, '') }]),
    [ext, text],
  ));
  // What this body shows, for Export: its text, and the grammar that colours it, if any.
  usePublishExportBody(useMemo<ExportBody>(
    () => ({ kind: 'text', text: p.text, lang: text === null ? null : ext }), [p.text, text, ext]));
  // And for Print: the whole text as the one part (a part of a file in parts is drawn inside `SourceParts`, which publishes them all).
  usePublishPrintSource(useMemo<PrintSource>(() => ({ kind: 'text', parts: [p.text], name, at: 0 }), [p.text, name]));
  if (store === null) return <pre className="doc-plain">{p.text}</pre>;
  return (
    <PreHighlightContext value={store}>
      <CodeBlock><code className={'language-' + ext}>{p.text}</code></CodeBlock>
    </PreHighlightContext>
  );
}

/** An SVG's bytes as the one `data:` image a Docs leaf draws (never a `blob:`, never `/api/`): the project leaf's and an
 *  outside folder's (`FolderPages.tsx`) both. */
export function SvgImage(p: { readonly bytes: Uint8Array; readonly name: string }): ReactNode {
  return <img className="docs-svg-img" src={svgDataUrl(p.bytes)} alt={p.name} />;
}

/** The `pdf` leaf (X2 spec 4.4): the PDF frame over the file route's bytes (at most the class cap), with Download beside
 *  it. An answer that holds no bytes is the same client-built failure an SVG's is. The view is keyed by the caller. */
function PdfBody(p: { readonly show: DocsShowOk; readonly download: ReactNode; readonly name: string }): ReactNode {
  const bytes = useMemo(() => showBytes(p.show), [p.show]);
  if (bytes === null) return <DocsFailureView answer={malformed(DOCS_SHOW_NO_BYTES)} />;
  return (
    <div className="docs-pdf">
      <PrintFromFile cls="pdf" />
      <div className="docs-leaf-actions">{p.download}</div>
      <PdfLeaf bytes={bytes} name={p.name} />
    </div>
  );
}

/** An `svg` leaf (spec 5.5): the bytes as the same `data:` image Markdown gets (never a `blob:`, never `/api/`),
 *  with Source and Download. */
function SvgBody(p: { readonly show: DocsShowOk; readonly answered: string; readonly download: ReactNode; readonly name: string }): ReactNode {
  const [source, setSource] = useState(false);
  // Held across renders: Print's source below is made from it, and a new array each render would publish a new source each render.
  const bytes = useMemo(() => (p.answered === 'svg' ? showBytes(p.show) : null), [p.answered, p.show]);
  // Print draws the very `data:` image the leaf draws (Source or not).
  usePublishPrintSource(useMemo<PrintSource | null>(
    () => (bytes === null ? null : { kind: 'image', src: svgDataUrl(bytes), name: p.name }), [bytes, p.name]));
  if (bytes === null) return <DocsFailureView answer={malformed(p.answered === 'svg' ? DOCS_SHOW_NO_BYTES : DOCS_SHOW_NOT_SVG)} />;
  return (
    <div className="docs-svg">
      <div className="docs-leaf-actions"><SourceButton shown={source} onToggle={() => setSource((s) => !s)} />{p.download}</div>
      {source ? <SourceText show={p.show} /> : <SvgImage bytes={bytes} name={p.name} />}
    </div>
  );
}

/** The `html` leaf (base 5.6.7): the mockup viewer. Its context is the page's own pin and the tree this leaf listed, and
 *  its reader goes through the screen's loaders and queue (`DocsAssetContext`), so a mockup's assets share the images'
 *  one queue. Outside a Docs screen there is no such context, and the leaf is Source and Download alone, with no frame.
 *  The view is keyed by the document's identity AND the mode (`bodyKeyOf`, the page's view and frame): a re-list that
 *  moves the commit but not the file does not remount it (its one-relist cap would start over), and a new draft
 *  fingerprint, a version page, a view or a frame change does (D-8711). */
function HtmlBody(p: {
  readonly show: DocsShowOk; readonly pin: DocPin; readonly tree: DocsTreeOk; readonly page: Leaf; readonly visit: DocsVisit;
  readonly bodyKey: string; readonly download: ReactNode;
}): ReactNode {
  const assets = useContext(DocsAssetContext);
  const { page, pin, tree } = p;
  const context = useMemo<MockupContext>(() => ({ project: page.project, pin, tree }), [page.project, pin, tree]);
  const loaders = assets?.loaders;
  const queue = assets?.queue;
  const reader = useMemo(
    () => (loaders === undefined || queue === undefined ? null : mockupAssetReader(page.project, loaders, queue)),
    [page.project, loaders, queue],
  );
  const [source, setSource] = useState(false);
  if (reader === null) {
    return (
      <div className="docs-standin">
        <PrintFromFile cls="html" />
        <div className="docs-leaf-actions"><SourceButton shown={source} onToggle={() => setSource((s) => !s)} />{p.download}</div>
        <ArtifactOffer project={page.project} pin={pin} page={page} census={null} wallsNote={null} retryTree={p.visit.retryTree} />
        {source && <SourceText show={p.show} />}
      </div>
    );
  }
  const key = [p.bodyKey, page.view, page.frame].join('\u0000');
  return (
    <>
      <PrintFromFile cls="html" />
      <MockupView key={key} show={p.show} context={context} reader={reader} page={page} relist={p.visit.retryTree} download={p.download} />
    </>
  );
}

/** The leaf's own image is not an embedded draft asset (the truth line already says draft), so this leaf's assets
 *  context never counts it. */
const IGNORE_DRAFT_ASSET = (): void => {};

/** A `raster` leaf (spec 4.4: "one `DocImage`"): the leaf's own file as the only image of a one-image page, so the
 *  pin rule, the cap, the queue, the raster checks and the object URL are all `DocImage`'s. The image is the page
 *  itself, so two things a Markdown image does are withheld here: a tap on it opens nothing (its target is this very
 *  leaf, and `DocImage` would push a duplicate entry and drop `view=committed`), so it renders inside
 *  `DocInLinkContext` as a bare `<img>` with no button to focus; and it is not counted as a drafted asset the page
 *  embeds. The Download button sits in the actions row under this body, so the in-link refusal (no action buttons) loses
 *  nothing. Its one image reports the pin it settled at to `onLeafImage` (through `DocsLeafImageContext`), which Share
 *  waits for (spec 4.16; refinement (f)); no image inside a document has that listener. */
function RasterBody(p: {
  readonly link: LinkBase; readonly name: string; readonly onLeafImage: ((pin: DocPin | null) => void) | null;
  /** The registry key of the leaf's own image (`docsApi.file` of the page's pin), which Print reads the loaded image under. */
  readonly assetKey: string;
  /** A version page (review Q4): told when the raster route answers `too-large` with the blob at the version's commit, so
   *  the leaf reads the image by range instead. Absent, the failure is the image's own sentence. This wrapper reads the
   *  raster answer a second time, beside `DocImage`'s own read of it, and that is legitimately different from a second
   *  mechanism: the visit reads no raster (`wantedFile` leaves it to `DocImage`), so the raster route's answer is the only
   *  place a version page's size and blob are named, and `DocImage` neither owns nor reports them. */
  readonly onOverCap?: ((over: { blob: string; size: number }) => void) | null;
}): ReactNode {
  const assets = useContext(DocsAssetContext);
  const onOverCap = p.onOverCap ?? null;
  const own = useMemo<DocsAssetContextValue | null>(() => {
    if (assets === null) return null;
    const base = { ...assets, onDraftAsset: IGNORE_DRAFT_ASSET };
    if (onOverCap === null) return base;
    const raster: DocsLoaders['raster'] = async (project, pin, signal) => {
      const answer = await assets.loaders.raster(project, pin, signal);
      const over = answer.s === 'failed' ? rangeOfTooLarge(answer.body) : null;
      if (over !== null) onOverCap(over);
      return answer;
    };
    return { ...base, loaders: { ...assets.loaders, raster } };
  }, [assets, onOverCap]);
  const node = useMemo<HastElement>(() => ({ type: 'element', tagName: 'img', properties: {}, children: [] }), []);
  const ctx = useMemo<DocLinkContextValue>(() => {
    const urls = new WeakMap<HastElement, DetachedUrls>();
    urls.set(node, { attrs: { src: './' + encodeURIComponent(p.name) }, imageIndex: 0 });
    return { ...p.link, urls };
  }, [p.link, p.name, node]);
  return (
    <div className="docs-raster">
      <RasterPrintSource assetKey={p.assetKey} name={p.name} />
      <DocsAssetContext value={own}>
        <DocLinkContext value={ctx}><DocInLinkContext value={true}><DocsLeafImageContext value={p.onLeafImage}><DocImage node={node} alt={p.name} /></DocsLeafImageContext></DocInLinkContext></DocLinkContext>
      </DocsAssetContext>
    </div>
  );
}

/** What a Markdown body is keyed by: a value that changes only when the bytes can. A draft is keyed by its pin (every
 *  field, its fingerprint among them, so a new fingerprint asks the render gate again). A version page's body
 *  (`version`) is keyed by its pin too, so it remounts the reader with its own sha (rich-docs spec 4.1) even when its
 *  blob is the latest's (refinement (p)). Any other committed body is keyed by the blob the ANSWER carries, so a re-list
 *  that moves the commit but not the file keeps the formatted body (and its scroll), and an answer with no blob falls
 *  back to the commit-bearing pin. */
function bodyKeyOf(pin: DocPin, show: DocsShowOk, pinKey: string, version: boolean): string {
  if (pin.kind === 'draft' || version || show.blob === undefined) return pinKey;
  return ['blob', show.blob, show.section, show.path].join('\u0000');
}

/** A Markdown leaf's body, keyed by its bytes' identity, under the page's link context: the rich reader (`ReaderFrame`,
 *  which falls back to the plain view itself) when the page has one, else `DocMarkdown` as before (`reader === null`:
 *  this browser has no worker, and the plain view is the only view). */
function MarkdownBody(p: {
  readonly show: DocsShowOk; readonly bodyKey: string; readonly link: LinkBase; readonly parser: MarkdownParser;
  /** What the reader's history is read for: the pin this body opened at, the page now and the day filter of the entry. */
  readonly pin: DocPin; readonly page: Leaf; readonly only: string | null;
  readonly reader: ReaderDeps | null; readonly pendingFragment: string | null; readonly onFragmentConsumed: () => void;
}): ReactNode {
  const src = useMemo(() => docMarkdownSource(p.show), [p.show]);
  // Print, for the plain view drawn here whole (no reader, up to the file cap): the text, formatted by the print render like any
  // other. The reader's body publishes its own, and parts publish from `MarkdownParts`.
  const plainText = p.reader === null && src.kind === 'markdown' && !actsOnPart(src.text) ? src.text : null;
  usePublishPrintSource(useMemo<PrintSource | null>(
    () => (plainText === null ? null : { kind: 'markdown', text: plainText, ready: true }), [plainText]));
  if (src.kind === 'no-bytes') return <DocsFailureView answer={malformed(DOCS_SHOW_NO_BYTES)} />;
  if (src.kind === 'not-utf8') return <><PrintAsText text={src.text} name={leafName(p.page.path)} /><DocPlain text={src.text} note={DOC_NOT_UTF8_NOTE} /></>;
  if (p.reader === null) {
    // The plain view of a text above the file cap (X2 P6.1 Step 0c; spec 4.3): the parts, each its own `DocMarkdown` under the render
    // gate, so Export has the part on screen to export. Up to the cap (a text read whole, or by range) the whole text keeps the
    // gate's own question (Format anyway, Show as text), and Export acts on the whole text.
    if (actsOnPart(src.text)) {
      return (
        <MarkdownParts
          // `bodyKey`: the reader's cut and place for this text, which the plain view of the same text takes up.
          key={p.bodyKey} bodyKey={p.bodyKey} text={src.text} pre={null} fragment={null}
          renderPart={(part) => {
            const key = p.bodyKey + '\u0000part:' + String(part.index);
            return (
              <PartExportBody>
                <DocMarkdown key={key} text={part.text} pinKey={key} parser={p.parser} link={p.link} />
              </PartExportBody>
            );
          }}
        />
      );
    }
    return <DocMarkdown key={p.bodyKey} text={src.text} pinKey={p.bodyKey} parser={p.parser} link={p.link} />;
  }
  // X2 P1 (spec 4.3, the render-gate carry): above the render gate the text is read in parts no larger than the gate,
  // each its own rich mount; the reader frame itself is unchanged (it meets no part above its gate).
  if (utf8Bytes(src.text) > DOCS_RENDER_GATE_BYTES) {
    const reader = p.reader;
    return (
      <MarkdownParts
        key={p.bodyKey} bodyKey={p.bodyKey} text={src.text} pre={reader.render} fragment={p.pendingFragment}
        renderPart={(part) => {
          const show: DocsShowOk = { ...p.show, encoding: 'utf8', text: part.text, size: utf8Bytes(part.text) };
          const key = p.bodyKey + '\u0000part:' + String(part.index);
          return (
            <ReaderFrame
              key={key + '\u0000' + (p.only ?? '')} show={show} bodyKey={key} link={p.link} parser={p.parser}
              reader={reader} opened={{ pin: p.pin, page: p.page, only: p.only }}
              pendingFragment={part.fragment} onFragmentConsumed={p.onFragmentConsumed}
            />
          );
        }}
      />
    );
  }
  return (
    <ReaderFrame
      // A new day filter on the same URL is a new body, which seeds it (M8.22); `bodyKey` itself is the bytes' identity.
      key={p.bodyKey + '\u0000' + (p.only ?? '')} show={p.show} bodyKey={p.bodyKey} link={p.link} parser={p.parser}
      reader={p.reader} opened={{ pin: p.pin, page: p.page, only: p.only }}
      pendingFragment={p.pendingFragment} onFragmentConsumed={p.onFragmentConsumed}
    />
  );
}

/** `rangePolicy.ts`'s, which the visit reads too; still named here for the callers that import it from the leaf. */
export { openedRangePin };

/** The docs-show answer of bytes read by range: their text, size and digest, under the opened pin. `blob`: the blob of the
 *  bytes, when it is not the listing's (a version page's, which the too-large answer named). */
function rangeShowOf(read: RangeBytes, entry: DocsEntry, opened: DocPin, text: string, blob: string | undefined): DocsShowOk {
  const base = {
    v: 1 as const, verb: 'docs-show' as const, ok: true as const, elapsedMs: 0, section: entry.section, path: entry.path,
    size: read.bytes.length, sha256: read.digest, encoding: 'utf8' as const, text,
  };
  return opened.kind === 'draft'
    ? { ...base, source: 'draft', branch: opened.branch, head: opened.head, fp: read.digest }
    : { ...base, source: 'committed', commit: opened.commit, blob: blob ?? entry.committed?.blob, onRef: 'unmeasured' };
}

/** A text leaf read by range (spec 4.3, review F1): a file above its class cap, or a draft with no fingerprint, shown as
 *  source in parts of at most the text class cap, each part through the same source and highlight body a text file under
 *  the cap gets (`TextSource`, which takes the part's text alone: no answer carries the whole file's digest beside a part).
 *  Bytes that are not UTF-8 show the plain view with its note, as the siblings do, up to the class cap; above it they stay a
 *  Download, because the plain view is one `<pre>` of the whole text and the point of the parts is that none is larger
 *  than the cap. The parts are keyed by the read's digest, so another document starts at its part 1. */
export function RangeSource(p: { readonly read: RangeBytes; readonly path: string }): ReactNode {
  const decoded = useMemo(() => decodeRangeBytes(p.read.bytes), [p.read.bytes]);
  const size = p.read.bytes.length;
  if (!decoded.utf8) {
    return size <= DOCS_CLASS_CAP.text
      ? <><PrintAsText text={decoded.text} name={leafName(p.path)} /><DocPlain text={decoded.text} note={DOC_NOT_UTF8_NOTE} /></>
      : <><NoExportBody /><p className="docs-note">{fillSentence(DOCS_RANGE_TEXT.downloadOnly, { size: mib(size) })}</p></>;
  }
  // Above 2 MiB the file is shown in parts and Export acts on the part on screen: each part's body says so.
  const inParts = actsOnPart(decoded.text);
  return (
    <SourceParts
      key={p.read.digest} text={decoded.text} size={size} maxBytes={DOCS_CLASS_CAP.text} name={leafName(p.path)}
      renderPart={(part) => {
        const body = <TextSource key={part.index} text={part.text} path={p.path} />;
        return inParts ? <PartExportBody key={part.index}>{body}</PartExportBody> : body;
      }}
    />
  );
}

/** A leaf that shows a note and no text publishes that no body will come, so Export is not offered (and does not wait for one). */
function NoExportBody(): ReactNode {
  usePublishExportBody(NONE_BODY);
  return null;
}

/** A Markdown leaf read by range (spec 4.3): its bytes as a docs-show answer of their own (text, size and digest), under
 *  the opened pin, through the same Markdown body, which shows it in parts. */
export function RangeMarkdown(p: {
  readonly read: RangeBytes; readonly entry: DocsEntry; readonly pin: DocListPin; readonly page: Leaf; readonly link: LinkBase;
  /** The blob of the bytes when it is not the listing's (a version page's); its own prop, so `entry` stays the tree's own
   *  object and the memos below hold across renders. */
  readonly blob?: string;
  readonly parser: MarkdownParser; readonly reader: ReaderDeps | null; readonly only: string | null;
  readonly pendingFragment: string | null; readonly onFragmentConsumed: () => void;
}): ReactNode {
  const opened = useMemo(() => openedRangePin(p.pin, p.read.digest), [p.pin, p.read.digest]);
  // Bytes that are not UTF-8 are shown as the plain view with its note, never parsed (spec 4.4's not-UTF-8 row).
  const decoded = useMemo(() => decodeRangeBytes(p.read.bytes), [p.read.bytes]);
  const show = useMemo<DocsShowOk>(
    () => rangeShowOf(p.read, p.entry, opened, decoded.text, p.blob), [p.read, p.entry, opened, decoded, p.blob]);
  const bodyKey = ['range', p.page.project, p.entry.section, p.entry.path, p.read.digest].join('\u0000');
  if (!decoded.utf8) return <><PrintAsText text={decoded.text} name={leafName(p.entry.path)} /><DocPlain text={decoded.text} note={DOC_NOT_UTF8_NOTE} /></>;
  return (
    <MarkdownBody
      show={show} bodyKey={bodyKey} link={p.link} parser={p.parser} pin={opened} page={p.page} only={p.only}
      reader={p.reader} pendingFragment={p.pendingFragment} onFragmentConsumed={p.onFragmentConsumed}
    />
  );
}

/** One leaf page's body (spec 4.4). `page` is a leaf of `tree` (`docsPathKind` said so); given anything else it
 *  renders nothing. */
export function DocsLeaf(p: {
  readonly visit: DocsVisit; readonly tree: DocsTreeOk; readonly page: Leaf; readonly parser: MarkdownParser;
  /** The rich reader's deps; absent or `null`, a Markdown leaf is the plain view alone. */
  readonly reader?: ReaderDeps | null;
  /** Where the leaf's own raster image reports the pin it settled at (Share waits for it, spec 4.16); absent or `null`,
   *  nothing listens. */
  readonly onLeafImage?: ((pin: DocPin | null) => void) | null;
  /** The range read's loader (X2 P1); absent, `api.docs.range`. */
  readonly rangeLoader?: RangeLoader;
}): ReactNode {
  const { visit, tree, page, parser } = p;
  const reader = p.reader ?? null;
  const assets = useContext(DocsAssetContext);
  const rangeLoader = p.rangeLoader ?? assets?.loaders.range ?? api.docs.range;
  // The day filter of the history entry the page stands on (never in the URL): it follows back and forward.
  const only = useReaderOnly();
  const root = useRef<HTMLDivElement | null>(null);
  const cls = contentClass(page.path);
  const mark = useArrivalMark();
  // Only a Markdown body has anchors; a fragment meant for any other leaf is spent as soon as that leaf is open.
  useFragmentScroll(root, cls === 'markdown' ? visit.pendingFragment : null, visit.setFragment, mark);
  const { pendingFragment, setFragment } = visit;
  const fragmentConsumed = useCallback(() => setFragment(null), [setFragment]);
  useEffect(() => {
    if (cls !== 'markdown' && pendingFragment !== null) setFragment(null);
  }, [cls, pendingFragment, setFragment]);
  // One pin object per (tree, page), so the range views' memos keyed by it hold across renders.
  const pin = useMemo(() => pinFor(tree, page), [tree, page]);
  // The visit's `?variant=` goes with the page's links: it is the page's own, and the Docs screen has already dropped it from the page
  // it hands down once a Layout choice ended it (X2 P5.1, I-2: one owner, `pageAfterVariantEnded`), so this reads no address and keeps
  // no state of its own.
  const link = useMemo<LinkBase>(
    () => linkBaseFor(page, tree, pin, visit.setFragment, page.variant ?? null), [page, tree, pin, visit.setFragment],
  );
  // On a version page, a raster (its own route's answer) and a class the visit reads no file for (`other`, whose Download
  // asks the file route) learn they are over their cap from that answer, and report its size and blob here, keyed by the
  // page they were told for, so another page never inherits them.
  const versionKey = JSON.stringify([page.project, page.ref, page.at, page.section, page.path]);
  const [toldOver, setToldOver] = useState<{ key: string; blob: string; size: number } | null>(null);
  const liveTold = useRef<((over: { blob: string; size: number }) => void) | null>(null);
  const onTold = useCallback(
    function told(over: { blob: string; size: number }) {
      // The guard is keyed by the tap, not the page: a callback is recreated whenever `versionKey` changes, so the
      // callback that carried a tap is the live one only while the page it was made on stays open. A late answer is
      // dropped unless that callback is still the live one; leaving the page and coming back makes a new callback,
      // so the old tap's answer saves nothing on the later visit.
      if (liveTold.current !== told) return;
      setToldOver({ key: versionKey, ...over });
    }, [versionKey]);
  liveTold.current = onTold;
  // A told answer belongs to the tap that made it: leaving the page drops it (and a late answer for a tap whose
  // callback is no longer live is dropped above), so coming back to the page asks again instead of mounting a leaf
  // that saves a file nobody asked for.
  useEffect(() => {
    setToldOver((t) => (t !== null && t.key !== versionKey ? null : t));
  }, [versionKey]);
  const entry = tree.entries.find((e) => e.section === page.section && e.path === page.path);
  if (entry === undefined) return null;
  const view = entryView(entry, tree.drafts, page.ref === null ? 'default' : 'ref');
  const name = leafName(page.path);
  let body: ReactNode;
  if (view.opens === 'none' || pin === null) {
    const why = view.committedKind === 'symlink' ? DOCS_VIEW_TEXT.symlink
      : view.committedKind === 'submodule' ? DOCS_VIEW_TEXT.submodule : DOCS_VIEW_TEXT.nothingToShow;
    body = <p className="docs-note">{why}</p>;
  } else {
    // A draft with no fingerprint is downloaded through its range read (`RangeLeaf`'s own button), never the file route.
    const download = pin.kind === 'draft' && pin.fp === null ? null
      : <DownloadButton project={page.project} pin={pin} name={name} onOverCap={page.at !== null ? onTold : null} />;
    const file = visit.file;
    const listedSize = page.at !== null ? undefined : pin.kind === 'draft' ? entry.draft?.size : entry.committed?.size;
    const rasterByRange = cls === 'raster'
      && ((pin.kind === 'draft' && pin.fp === null) || (typeof listedSize === 'number' && listedSize > DOCS_MAX_IMAGE_BYTES));
    // One range read of `rpin`'s bytes, the view by class: an image on its own page, Markdown in parts, a text file as
    // source in parts, any other class a Download that reads by range first.
    // `blob`: the blob of the bytes when it is not the listing's (a version page's, named by the answer).
    // `saveOnOpen`: the leaf was handed over by a Download tap (the file route's refusal), so it saves as it opens.
    // A PDF above the inline ceiling (X2 spec 4.4) is read by range only for its Download, and says why it is not drawn.
    const pdfOver = (size: number): boolean => cls === 'pdf' && pdfVerdict(size) === 'download';
    const rangeLeaf = (
      rpin: DocListPin, range: DocsRangePin, size: number, rentry: DocsEntry, blob: string | undefined, saveOnOpen: boolean,
    ): ReactNode => (
      <RangeLeaf
        key={rangeReadKey({ project: page.project, pin: rpin, range, size })}
        target={{ project: page.project, pin: rpin, range, size }} cls={cls} name={name} loader={rangeLoader} visit={visit}
        saveOnOpen={saveOnOpen}
      >
        {cls === 'raster'
          ? (read) => (
            <RangeImage
              bytes={read.bytes} path={page.path} name={name}
              assetKey={docsApi.file(page.project, openedRangePin(rpin, read.digest))}
              openedPin={openedRangePin(rpin, read.digest)} onShown={p.onLeafImage ?? null}
            />
          )
          : cls === 'markdown'
            ? (read) => (
              <RangeMarkdown
                read={read} entry={rentry} blob={blob} pin={rpin} page={page} link={link} parser={parser} reader={reader} only={only}
                pendingFragment={pendingFragment} onFragmentConsumed={fragmentConsumed}
              />
            )
            : cls === 'text'
              ? (read) => <RangeSource read={read} path={rentry.path} />
              : cls === 'pdf' && !pdfOver(size)
                ? (read) => <><PrintFromFile cls="pdf" /><PdfLeaf bytes={read.bytes} name={name} /></>
                : undefined}
      </RangeLeaf>
    );
    const rangeBody = (
      rpin: DocListPin, range: DocsRangePin, size: number, rentry: DocsEntry, blob?: string, saveOnOpen = false,
    ): ReactNode => {
      const leaf = rangeLeaf(rpin, range, size, rentry, blob, saveOnOpen);
      return pdfOver(size) ? <><p className="docs-note">{pdfOverInlineSentence(size)}</p>{leaf}</> : leaf;
    };
    // A version page (review Q4): the listing's size is the served commit's, so the file route (or, for an image, the
    // raster route) answered `too-large`, and that answer names the size and the blob of this path AT the version's
    // commit: the same range read, pinned by that blob. An answer that names none keeps the class cap's sentence.
    const told = toldOver !== null && toldOver.key === versionKey ? toldOver : null;
    const over = pin.kind !== 'committed' || page.at === null ? null
      : cls === 'raster' || cls === 'other' ? told
        : file.s === 'failed' ? rangeOfTooLarge(file.body) : null;
    if (over !== null) {
      // A class with no view (`other`) was told by `DownloadButton`'s tap, so its first tap saves.
      body = rangeBody(pin, { kind: 'blob', sha: over.blob }, over.size, entry, over.blob, cls === 'other');
      // An HTML version page above its cap never mounts the walls view either: the offer shows its version sentence beside it.
      if (cls === 'html') {
        body = <>{body}<ArtifactOffer project={page.project} pin={pin} page={page} census={null} wallsNote={null} retryTree={visit.retryTree} /></>;
      }
    } else if (cls === 'raster' && rasterByRange) {
      // X2 P1 (spec 4.3): an image above its class cap, or a draft image with no fingerprint, is shown on its own page
      // from bytes read by range, after its header's dimensions pass the image-view ceilings.
      const range = rangePinOf(pin, entry);
      body = range === null || typeof listedSize !== 'number'
        ? <p className="docs-note">{DOCS_VIEW_TEXT.nothingToShow}</p>
        : rangeBody(pin, range, listedSize, entry);
    } else if (cls === 'raster') {
      body = (
        <>
          <RasterBody
            link={link} name={name} onLeafImage={p.onLeafImage ?? null} onOverCap={page.at !== null ? onTold : null}
            assetKey={listedAssetKey(page.project, pin)}
          />
          <div className="docs-leaf-actions">{download}</div>
        </>
      );
    } else if (file.s === 'too-large' || file.s === 'stat-pinned') {
      // X2 P1 (spec 4.3): above the class cap, or a draft with no fingerprint, the file is read by range up to the range
      // ceiling: Markdown is shown in parts, a text file as source in parts (review F1); every other class is offered as a
      // Download read the same way.
      const range = rangePinOf(file.pin, entry);
      body = range === null ? <p className="docs-note">{DOCS_VIEW_TEXT.nothingToShow}</p> : rangeBody(file.pin, range, file.size, entry);
      // X5 A5.1: an HTML page above its cap never mounts the walls view, so the artifact offer sits beside its sentence and Download.
      if (cls === 'html') {
        body = <>{body}<ArtifactOffer project={page.project} pin={file.pin} page={page} census={null} wallsNote={null} retryTree={visit.retryTree} /></>;
      }
    } else if (cls === 'other') {
      const size = page.at !== null ? undefined : pin.kind === 'draft' ? entry.draft?.size : entry.committed?.size;
      body = (
        <>
          <p className="docs-note">{fillSentence(DOCS_VIEW_TEXT.noPreview, typeof size === 'number' ? { size: kib(size) } : {})}</p>
          <div className="docs-leaf-actions">{download}</div>
        </>
      );
    } else if (file.s === 'none') {
      body = <p className="docs-note">{DOCS_VIEW_TEXT.nothingToShow}</p>;
    } else if (file.s === 'loading') {
      body = <p className="docs-loading">{DOCS_VIEW_TEXT.loading}</p>;
    } else if (file.s === 'changing') {
      body = (
        <div className="docs-changing" role="alert">
          <p className="docs-note">{DOCS_VIEW_TEXT.changing}</p>
          <Button variant="ghost" className="docs-fail-action" onClick={visit.retryFile}>Retry</Button>
        </div>
      );
    } else if (file.s === 'failed' && page.at !== null && file.body.failure === 'unknown-commit') {
      // Refinement (p): the commit is the URL's, and no re-list can bring it back; on a shared link it may simply not be
      // in this box's clone, so the words name what is missing rather than the listing's remedy.
      // Retry is manual only: a refresh may have fetched the commit since, but nothing reads it again by itself.
      body = (
        <>
          <p className="docs-note">{fillSentence(DOCS_VIEW_TEXT.versionUnknownCommit, { short: shortCommit(page.at) })}</p>
          <div className="docs-leaf-actions">
            <Button variant="ghost" className="docs-fail-action" onClick={visit.retryFile}>Retry</Button>
          </div>
        </>
      );
    } else if (file.s !== 'ok') {
      body = <DocsFailureView answer={notOkOf(file)} onRetry={visit.retryFile} />;
    } else {
      const show = file.answer.show;
      const pinKey = docsApi.file(page.project, file.pin);
      switch (cls) {
        case 'markdown':
          body = (
            <MarkdownBody
              show={show} bodyKey={bodyKeyOf(file.pin, show, pinKey, page.at !== null)} link={link} parser={parser}
              pin={file.pin} page={page} only={only} reader={reader} pendingFragment={pendingFragment} onFragmentConsumed={fragmentConsumed}
            />
          );
          break;
        case 'text':
          body = <TextBody show={show} path={page.path} />;
          break;
        case 'svg':
          body = <SvgBody key={pinKey} show={show} answered={file.answer.contentClass} download={download} name={name} />;
          break;
        case 'pdf':
          body = <PdfBody key={pinKey} show={show} download={download} name={name} />;
          break;
        case 'html':
          body = (
            <HtmlBody
              show={show} pin={file.pin} tree={tree} page={page} visit={visit} download={download}
              bodyKey={bodyKeyOf(file.pin, show, pinKey, page.at !== null)}
            />
          );
          break;
      }
    }
  }
  return <div className="docs-leaf" data-class={cls} ref={root}><ArrivalMarkContext value={mark}>{body}</ArrivalMarkContext></div>;
}
