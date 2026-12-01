// A leaf read by range (X2 P1 Tasks P1.4 and P1.5; spec 4.3): a file above its class cap, or a draft the listing could
// not fingerprint. Over `DOCS_RANGE_MAX_BYTES` it says so and offers nothing that would read past the ceiling. Up to it,
// the read shows its progress and a Cancel, runs frame by frame (`readRange`), and hands the checked bytes to
// `children` (Markdown in parts, or the image view); a class with no view above its cap gets a Download that reads the
// file by range first. Cancel, leaving the page or opening another doc aborts the read and drops every frame held.
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DocsAssetContext } from '../DocImage';
import { usePublishPrintSource, type PrintSource } from '../print/printSource';
import { ASSET_FAILED } from '../export/exportAssets';
import { Button } from '@overlord/ui';
import {
  DOCS_IMAGE_VIEW_MAX_PIXELS, DOCS_IMAGE_VIEW_MAX_SIDE, DOCS_RANGE_MAX_BYTES, DOCS_RASTER_TYPES, sniffRaster,
  type DocContentClass, type DocPin,
} from '../../../../shared/docs';
import { DOCS_RANGE_TEXT, DOCS_VIEW_TEXT, failureSentence, fillSentence, mib, slotSentence } from '../docsText';
import { declaredRaster } from '../failures';
import { rasterObjectUrl, saveBytes } from '../objectUrls';
import type { DocsVisit, RangeStale } from '../useDocsVisit';
import { imageHeaderDims, imageViewVerdict, rangeHasTextView, rangeReadKey, rangeVerdict } from './rangePolicy';
import { readRange, type RangeLoader, type RangeReadFailure, type RangeTarget } from './readRange';

/** The words for a read that gave no bytes. */
export function rangeFailureSentence(why: RangeReadFailure, size: number): string {
  switch (why.kind) {
    case 'answer':
      return why.answer.s === 'failed' ? failureSentence(why.answer.body) : slotSentence(why.answer);
    case 'aborted':
      return DOCS_RANGE_TEXT.cancelled;
    case 'size-mismatch':
      return DOCS_VIEW_TEXT.changing;
    case 'over-ceiling':
      return fillSentence(DOCS_RANGE_TEXT.overCeiling, { size: mib(size), cap: mib(DOCS_RANGE_MAX_BYTES) });
    case 'frame-mismatch':
    case 'frame-digest':
      return DOCS_RANGE_TEXT.mismatch;
    case 'no-digest':
      return DOCS_RANGE_TEXT.noDigest;
    case 'whole-digest':
      return DOCS_RANGE_TEXT.mismatch;
    case 'threw':
      return DOCS_RANGE_TEXT.threw;
  }
}

type ReadState =
  | { s: 'idle' }
  | { s: 'reading'; done: number; total: number }
  | { s: 'done'; bytes: Uint8Array<ArrayBuffer>; digest: string }
  /** A re-list is under way (the visit took it, or the page already waits for one): loading, until it answers. */
  | { s: 'waiting' }
  /** A re-list answered a view-less leaf's wait: it asks for a new tap. */
  | { s: 'again' }
  | { s: 'failed'; why: RangeReadFailure; stale: Exclude<RangeStale, 'relist'> };

/** The bytes a range read gave, and their digest (the snapshot's sha256, which a stat-pinned draft's page pin takes as
 *  its `fp`). */
export interface RangeBytes { readonly bytes: Uint8Array<ArrayBuffer>; readonly digest: string }

/** `rangePolicy.ts`'s, which the visit reads too; still named here for the callers that import it from the leaf. */
export { rangeReadKey };

export function RangeLeaf(p: {
  readonly target: RangeTarget;
  readonly cls: DocContentClass;
  readonly name: string;
  readonly loader: RangeLoader;
  /** The view of the bytes once read; absent, the class has no view above its cap and the leaf offers Download only. */
  readonly children?: (read: RangeBytes) => ReactNode;
  /** The visit, which owns the one automatic re-list (spec 4.3 item 1) for this page: a refused read is handed to it, and
   *  it answers whether it re-listed, has no re-list left, or the word is none of its business. It also keeps what a finished
   *  read gave (`rangeRead`) and drops it when a read of the page starts or the leaf goes (`rangeDropped`: a visit that keeps no
   *  facts, as an outside folder's, may omit it). */
  readonly visit: Pick<DocsVisit, 'rangeFailed' | 'rangeRead' | 'rangeRetry' | 'rangeRelists' | 'rangeWaiting'> & Partial<Pick<DocsVisit, 'rangeDropped'>>;
  /** A leaf with no view reads and saves as it opens (a Download tap already made, as on a version page where the file
   *  route's refusal named the blob), instead of waiting for a tap of its own. The leaf is keyed by its read key, so this
   *  runs once per such answer. */
  readonly saveOnOpen?: boolean;
}): ReactNode {
  const key = rangeReadKey(p.target);
  const verdict = rangeVerdict(p.target.size, p.cls, p.target.range.kind);
  const hasView = p.children !== undefined;
  // The newest props, read by a read in flight: a re-render's new objects never restart it.
  const saveOnOpen = p.saveOnOpen === true;
  const latest = useRef({ target: p.target, loader: p.loader, name: p.name, cls: p.cls, hasView, visit: p.visit, saveOnOpen });
  latest.current = { target: p.target, loader: p.loader, name: p.name, cls: p.cls, hasView, visit: p.visit, saveOnOpen };
  const [state, setState] = useState<ReadState>({ s: 'idle' });
  const ac = useRef<AbortController | null>(null);
  // True while a re-list is pending for this leaf: when the visit says a re-list that started after the failure has
  // answered, whatever pin it gave (a worktree that moved and came back gives the same one), a leaf with a view reads
  // again to show the document, and a leaf with none asks for a new tap. A save never follows a re-list: it answers the
  // tap that made it, in the same leaf, with no re-list in between.
  const pending = useRef(false);
  const relists = p.visit.rangeRelists;
  const lastRelists = useRef(relists);

  const start = useCallback((save: boolean) => {
    ac.current?.abort();
    const mine = new AbortController();
    ac.current = mine;
    pending.current = false;
    const { target, loader } = latest.current;
    // A read starting is no read of the page: what an earlier one gave is dropped, so a Cancel or a failure leaves none.
    latest.current.visit.rangeDropped?.();
    setState({ s: 'reading', done: 0, total: target.size });
    void readRange(loader, target, {
      signal: mine.signal,
      onProgress: (done, total) => { if (!mine.signal.aborted) setState({ s: 'reading', done, total }); },
    }).then((r) => {
      if (ac.current !== mine) return;
      if (!r.ok) {
        const { why } = r;
        const stale: RangeStale = why.kind === 'answer' && why.answer.s === 'failed'
          ? latest.current.visit.rangeFailed(why.answer.body.failure) : 'other';
        if (stale === 'relist') {
          pending.current = true;
          setState({ s: 'waiting' });
          return;
        }
        setState({ s: 'failed', why, stale });
        return;
      }
      // What the read gave, for the page's head: its identity, the bytes' digest and when its last frame was checked, and, only for a
      // class with a text view (`rangeHasTextView`), the bytes, whose text is what Export compares a body with. A leaf with no view
      // stays mounted after it saves, so a read of any other class hands the visit none to hold.
      const facts = { key: rangeReadKey(target), digest: r.digest, readAt: Date.now() };
      latest.current.visit.rangeRead(rangeHasTextView(latest.current.cls) ? { ...facts, bytes: r.bytes } : facts);
      if (save) saveBytes(latest.current.name, r.bytes);
      setState(save && !latest.current.hasView ? { s: 'idle' } : { s: 'done', bytes: r.bytes, digest: r.digest });
    }, () => { if (ac.current === mine) setState({ s: 'failed', why: { kind: 'threw' }, stale: 'other' }); });
  }, []);

  // A leaf with a view reads as soon as it opens, once per read key (a leaf with none does when `saveOnOpen`); leaving it
  // aborts the read, whatever its state. While the visit still has a re-list pending for this page (a leaf that mounted
  // under it), the pin it was given is the stale one: it waits for that re-list instead of reading it.
  useEffect(() => {
    // A leaf that opens holds no read yet, whatever an earlier visit of the page gave.
    latest.current.visit.rangeDropped?.();
    if (verdict !== 'over-ceiling' && (hasView || latest.current.saveOnOpen)) {
      if (latest.current.visit.rangeWaiting) {
        pending.current = true;
        setState({ s: 'waiting' });
      } else {
        start(!hasView);
      }
    }
    return () => { ac.current?.abort(); ac.current = null; };
  }, [key, verdict, hasView, start]);
  // The leaf going takes what its read gave with it: the visit keeps the bytes (`rangeRead`), and none outlive the page that read
  // them. Unmount only: a leaf that stays across a re-list (the same read key) keeps its read, as the visit's facts say.
  useEffect(() => () => { latest.current.visit.rangeDropped?.(); }, []);
  // A re-list that served this leaf's wait: a leaf with a view reads again with the pin it now has, to show the document;
  // one with none says the file changed and waits for a new tap (one that moved the read key too was remounted, and its
  // mount effect above started it fresh).
  useEffect(() => {
    if (lastRelists.current === relists) return;
    lastRelists.current = relists;
    if (!pending.current || verdict === 'over-ceiling') return;
    pending.current = false;
    if (latest.current.hasView) start(false);
    else setState({ s: 'again' });
  }, [relists, verdict, start]);
  const { target } = p;
  const view = p.children;

  if (verdict === 'over-ceiling') {
    return (
      <p className="docs-note" role="status">
        {fillSentence(DOCS_RANGE_TEXT.overCeiling, { size: mib(target.size), cap: mib(DOCS_RANGE_MAX_BYTES) })}
      </p>
    );
  }
  const cancel = (): void => {
    ac.current?.abort();
    ac.current = null;
    setState({ s: 'failed', why: { kind: 'aborted' }, stale: 'other' });
  };
  const download = (
    <Button variant="ghost" className="docs-range-download" disabled={state.s === 'reading'}
      onClick={() => {
        if (state.s === 'done') { saveBytes(p.name, state.bytes); return; }
        // A page that waits for a re-list holds the stale pin: the Download waits for it as the mount does.
        if (latest.current.visit.rangeWaiting) { pending.current = true; setState({ s: 'waiting' }); return; }
        start(true);
      }}>
      {DOCS_VIEW_TEXT.download}
    </Button>
  );
  if (state.s === 'reading') {
    return (
      <div className="docs-range-reading" role="status">
        <p className="docs-loading">{fillSentence(DOCS_RANGE_TEXT.reading, { done: mib(state.done), total: mib(state.total) })}</p>
        <progress max={state.total} value={state.done} />
        <Button variant="ghost" className="docs-range-cancel" onClick={cancel}>{DOCS_RANGE_TEXT.cancel}</Button>
      </div>
    );
  }
  if (state.s === 'waiting') {
    // A re-list is under way: loading, as the file route shows it, until it answers.
    return <p className="docs-loading" role="status">{DOCS_VIEW_TEXT.loading}</p>;
  }
  if (state.s === 'again') {
    // A Download a re-list interrupted never saves on its own: the file changed, and the next tap is the user's.
    return (
      <>
        <p className="docs-note" role="alert">{DOCS_VIEW_TEXT.changing + ' ' + DOCS_VIEW_TEXT.tapDownloadAgain}</p>
        <div className="docs-leaf-actions">{download}</div>
      </>
    );
  }
  if (state.s === 'failed') {
    return (
      <>
        <p className="docs-note" role="alert">
          {state.stale === 'other' ? rangeFailureSentence(state.why, target.size) : DOCS_VIEW_TEXT.changing}
        </p>
        <div className="docs-leaf-actions">
          {view !== undefined && <Button variant="ghost" className="docs-fail-action" onClick={() => {
            // A stale pin is mended by a new listing, not by sending it again: re-list through the visit, and the read
            // starts when that listing answers, with the pin it gives or the same one.
            if (state.stale === 'other') { start(false); return; }
            pending.current = true;
            setState({ s: 'waiting' });
            latest.current.visit.rangeRetry();
          }}>{DOCS_RANGE_TEXT.readAgain}</Button>}
          {download}
        </div>
      </>
    );
  }
  if (state.s === 'done' && view !== undefined) {
    return <>{view({ bytes: state.bytes, digest: state.digest })}<div className="docs-leaf-actions">{download}</div></>;
  }
  return (
    <>
      <p className="docs-note">{fillSentence(DOCS_RANGE_TEXT.downloadOnly, { size: mib(target.size) })}</p>
      <div className="docs-leaf-actions">{download}</div>
    </>
  );
}

/** The image view above the class cap (spec 4.3): the header's dimensions checked before any decode, the bytes checked
 *  against the declared raster type, then one object URL of that type, revoked when the view goes. */
export function RangeImage(p: {
  readonly bytes: Uint8Array<ArrayBuffer>; readonly path: string; readonly name: string;
  /** Export's registry key for the leaf's own image (`docsApi.file` of the page pin), or null: nothing is registered. */
  readonly assetKey?: string | null;
  /** Called once the image is shown, with the pin it opened at (Share waits for the leaf's image, spec 4.16). */
  readonly onShown?: ((pin: DocPin) => void) | null;
  readonly openedPin?: DocPin | null;
}): ReactNode {
  const declared = declaredRaster(p.path);
  const dims = imageHeaderDims(p.bytes);
  const verdict = dims === null ? null : imageViewVerdict(dims);
  const matches = declared !== null && sniffRaster(declared, p.bytes) === 'match';
  const [url, setUrl] = useState<string | null>(null);
  const assets = useContext(DocsAssetContext);
  const latest = useRef({ onShown: p.onShown ?? null, openedPin: p.openedPin ?? null });
  latest.current = { onShown: p.onShown ?? null, openedPin: p.openedPin ?? null };
  const assetKey = p.assetKey ?? null;
  useEffect(() => {
    const hold = assetKey === null || assets?.exportAssets == null ? null : assets.exportAssets.track(assetKey);
    if (declared === null || !matches || verdict !== 'show') {
      hold?.report(ASSET_FAILED);
      return () => hold?.release();
    }
    const mime = DOCS_RASTER_TYPES[declared].mime;
    const u = rasterObjectUrl(p.bytes, mime);
    setUrl(u);
    hold?.report({ s: 'loaded', asset: { kind: 'raster', bytes: p.bytes, mime } });
    const { onShown, openedPin } = latest.current;
    if (onShown !== null && openedPin !== null) onShown(openedPin);
    return () => { hold?.release(); URL.revokeObjectURL(u); setUrl(null); };
  }, [p.bytes, declared, matches, verdict, assetKey, assets]);
  // Print draws the very object URL the view shows (X2 P6.1 Step 1), once it is made.
  usePublishPrintSource(useMemo<PrintSource | null>(() => (url === null ? null : { kind: 'image', src: url, name: p.name }), [url, p.name]));
  if (!matches) return <p className="docs-note" role="status">{DOCS_RANGE_TEXT.imageMismatch}</p>;
  if (dims === null) return <p className="docs-note" role="status">{DOCS_RANGE_TEXT.imageNoHeader}</p>;
  if (verdict === 'side') {
    return <p className="docs-note" role="status">{fillSentence(DOCS_RANGE_TEXT.imageSide, { w: dims.w, h: dims.h, side: DOCS_IMAGE_VIEW_MAX_SIDE })}</p>;
  }
  if (verdict === 'pixels') {
    return (
      <p className="docs-note" role="status">
        {fillSentence(DOCS_RANGE_TEXT.imagePixels, { w: dims.w, h: dims.h, px: Math.floor(DOCS_IMAGE_VIEW_MAX_PIXELS / 1048576) })}
      </p>
    );
  }
  // `msg-img` holds the image to the page's width (DocImage's own class); width and height are the aspect hint only.
  return url === null ? null : <div className="docs-raster"><img className="msg-img" src={url} alt={p.name} width={dims.w} height={dims.h} /></div>;
}
