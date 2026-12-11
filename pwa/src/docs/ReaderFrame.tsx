// A Markdown leaf's rich reader (native Docs reader, W8a Task 8; the rich-docs spec's (docs/superpowers/specs/2026-10-12-rich-docs-reader-and-shared-renderer-design.md, amended 2026-10-31)
// section 4.1 (host, focus, remount) and section 4.6 (every trigger, the fixed note), M8.7, M8.11, M8.17, M8.19 and the W8a plan's refinement (g)).
// Ring L4 delivery: it runs the render, the images and the mount under one `AbortController` and acts on what the
// policy owners answer (`routeReaderLink`, `copyDecision`, `readerDocKey`, `readerPrefsOf`, `readerBodyReducer`); it
// decides none of it. (The frame's start watchdog is the adapter's, `mountReader`'s, from the same policy.)
//
// Where a body lands, in the order of section 4.6 (the architecture's R6):
//   G1  no reader (`MarkdownBody` does not mount this component at all): the plain view as today;
//   G2  bytes over `DOCS_RENDER_GATE_BYTES`: `DocMarkdown`, which asks first. No render and no mount;
//   G4  a render that was refused, not rendered, threw, or whose worker failed or is unavailable: `DocMarkdown`, which
//       says its own note. The reason goes to the console;
//   G5  a render timeout: `DocPlain` with the timeout note, and no second parse;
//   G3  an adapter chunk that does not load, or a mount that rejects for any cause: the fixed note over `DocMarkdown`;
//   G6  the frame's own `onFallback`: the same, after the mount is destroyed;
//   G7  a Mermaid chunk that does not load is `mountReader`'s own on request (it drops the scan and still mounts), and
//       the library's own after `ready` (every figure stays its source, with the load note).
// On the Docs screen the mount asks for the bar the screen's slot names (`docs/readerBar.ts`), as it starts; on ccrc's
// bar the handle (the title, the commands, the progress) is published while the frame is ready (the library 1.1
// take-up plan, refinement (i)).
// A body also takes part in reader mode (X6 XR1.4 with XR2.1, D-8975, D-8805; `useReaderMode.ts`'s context, absent outside a Docs
// screen, which reads as reader mode off): every production mount listens for `progress` (the bar's, and a changed share counts as
// the reader's activity), its figure `place`s count as activity too, and its `reader` acts go to the context (`menu`, `exit`,
// `toggle`, and `active`, which is activity only). A mount is made under the reading the context says is in force for this body's
// own document (`readingFor`), and a frame that is ready is handed to the context (`setFrame`, which brings it to the reading in
// force); a frame that falls back, or a body that ends, takes it away again, and a fallback reaches the context so reader mode ends.
//
// A body stays where it landed until its `bodyKey` changes (`MarkdownBody` keys this component by it), so a fallback
// never mounts again. The reason of G3, G4 and G6 is kept for the console and never reaches the page.
// One thing starts the body again: images that answered 401 (`ReaderImages.auth`). Those images show the frame's own
// "not loaded" chip, and signing in cures them, so a body whose images reported one listens for `onAuthRegained` (the plain
// view's precedent, `useImageSrc`) and, when it fires, `ReaderFrame` starts a NEW body (it keys the body by the count of
// those sign-ins): the old body's cleanup tears the mount down and gives its drafts back, and the new body runs the render,
// the images and the mount from `rendering`, its "Formatting…" note shown, once per sign-in. A run inside the old body would
// start where that body landed, and `readerBodyReducer` takes `plain` only from `rendering` and `ready` only from
// `mounting`, so a second render that timed out or was refused would land nowhere (review 2361 F1). The body listens from
// before its images walk: sign-in is announced once, and a sign-in that completes while a queued load is still pending is
// latched, so a walk that ends with a 401 starts the new body at once, with no mount of its own (review 2372 F1). A body whose
// images reported none stops listening when the walk ends.
//
// A body also owns its history (completion plan Task 12 part B, `readerHistory.ts`): when the leaf hands it the opened pin
// (`opened`), the body's run starts the commit-list read as the render starts, so it runs beside the render and the images,
// and awaits the seed once the images are in and before the mount. The mount then carries the version seed (the served
// commit, the draft flag, the commits and the day filter) and the `changes` and `openVersion` of that body, which are closed
// over the body's own pin and text and answer nothing once the body ends. The document carries no version of its own: the
// seed is the one carrier. Without `opened` there is no history read and no version list, and the seed is the served hash alone.
//
// A body also owns the item links of its document (X2 P5.2, `ReaderDeps.trackerRules` and `trackerLinks`): with rules that apply to the
// project (`readerItemWords`), the render is asked for the document's item values, and once it lists any the tracker job is started beside
// the images and the version seed and awaited right before the mount. The mount carries the words and the links only when the job
// answered links; a timeout, a failure, a rejection or no job runner mounts the rendered document with its items as text, never the
// plain view. With no rule for the project nothing is asked of the library and no job is made.
//
// A body also owns its visit's places (X2 P5.3, D-8763, `reader/places.ts`): it starts the visit as it starts, hands the frame
// `onPlace` and `onHash`, registers the mounted frame as the host of the pops that close its overlay or return from a jump,
// and ends the visit with its cleanup when the page has moved to another doc or to a screen that is not a doc. It also tells the
// screen the explicit places the reader chose (`ExplicitPlaceContext`, Open in browser): a link followed, and, through the visit, a
// pushed jump and the Back or Forward to one; the scroll report is never one.
//
// The address it reads, the links it follows, the fragment it writes and the visit it opens are its tree's Docs host's
// (`docsHost.ts`, the session drawer spec 2026-11-30 4.2), read through the live ref when the effect and the frame's callbacks run.
//
// The library's host and the frame's asset texts reach the main bundle only through the two literal dynamic imports in
// `lazyMountReader`; this file names the adapter's types with `import type` only.
import { THEMES } from '@ccrc/ui';
import { useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { DocPin, DocsPageLocation, DocsShowOk } from '../../../shared/docs';
import { utf8ByteLength } from '../lib/markdownGuard';
import { DOCS_PARSE_BUDGET_MS, DOCS_RENDER_GATE_BYTES } from '../lib/markdownLimits';
import type { MarkdownParser, MarkdownRunner } from '../lib/markdownRunner';
import type { ReaderRenderOutcome } from '../lib/readerRenderJob';
import type { TrackerRule } from '../../../shared/docsTrackerRule';
import { onAuthRegained } from '../lib/auth';
import { useThemeChoice } from '../lib/theme';
import { useHostAppearance } from '../lib/appearance';
import { appearanceStamp } from '../lib/appearanceStamp';
import { DocsAssetContext } from './DocImage';
import { PartContext } from './range/partContext';
import type { DocsHistoryLoader } from './failures';
import type { DocLinkContextValue } from './DocLink';
import { DocMarkdown, DocPlain, docMarkdownSource, docsPlainNote, DOC_FORMATTING } from './DocMarkdown';
import {
  ReaderCopyFailedSheet, ReaderCopySheet, ReaderLinkSheet,
  type ReaderCopyAsk, type ReaderCopyFailedAsk, type ReaderLinkAsk,
} from './ReaderSheets';
import type { ReaderImages, loadReaderImages } from './reader/images';
import type { ReaderMount, ReaderMountInput, ReaderThemePref } from './reader/bridge';
import {
  READER_LAYOUT_RULE, readerAnchorRidesSwap, readerLayoutChoice, readerLayoutReadable, readerLayoutRemount, readerModeDocKeyOf,
  readerRemountDelayMs, type ReaderReading,
} from './reader/readerMode';
import { onReaderLayout, readReaderLayout } from './reader/layoutPref';
import { ReaderModeContext, type ReaderModeFrame } from './useReaderMode';
import { readerServedHash, readerVersionSeed } from './reader/history';
import { startReaderHistory } from './readerHistory';
import { useDocsHost } from './browserDocsHost';
import { ExplicitPlaceContext } from './explicitPlace';
import { decodedOnce } from './fragmentMark';
import {
  copyDecision, readerBarTitle, readerBodyReducer, readerDocKey, readerItemWords, readerMountLayout, readerPrefsOf, readerTrackerLinks,
  readerTrackerWhy, READER_TRACKER_REJECTED, routeReaderLink, type ReaderBodyState, type ReaderLayout, type ReaderLink,
} from './reader/policy';
import { READER_FALLBACK_NOTE, type ReaderHiddenChar } from './reader/readerText';
import { ReaderBarContext, createReaderProgress, usePublishReaderBar, type ReaderBar } from './readerBar';
import { leafName } from './docsTree';
import { copyText } from './share';
import { READER_BODY, usePublishExportBody } from './exportBody';
import { usePublishPrintSource } from './print/printSource';
import { usePrintFigures } from './print/usePrintFigures';

type LinkBase = Omit<DocLinkContextValue, 'urls'>;

/** The attribute that keeps the reader host under the reading ground (X6 XR1.4, the amendment's first-paint row; docs.css draws
 *  it `visibility: hidden`): a library mount made while reader mode is on, a same-document remount included, carries it from
 *  before the frame is inserted until its `ready` has been heard and the turn the library posts at ready has had these frames to
 *  apply. `setReading`'s replay at ready is not a paint guarantee: the new frame builds its bar and running head first and takes
 *  them away only when it has applied the turn. */
const READER_HOLD_ATTR = 'data-reader-hold';
/** How many animation frames the hold outlasts the frame's `ready` by. The library posts the turn before it calls `onReady`, and the
 *  frame applies it in its next task; the library offers no acknowledgement to wait for, so this is a margin, not a signal. The
 *  browser row (`reader-mode.browser.test.ts`) measures it: with one frame it held in three runs of three at both sizes on the
 *  box it was built on, so two is the margin kept over that. */
const READER_HOLD_FRAMES = 2;

/** What the leaf needs of the reader: the render job, the mount, and the page's images. A test injects all three. */
export interface ReaderDeps {
  render(
    src: string,
    o: {
      budgetMs: number; signal?: AbortSignal; blocks?: true; print?: true;
      /** The item words (X2 P5.2): asked only for a project that has tracker rules. */
      reader?: { itemFields: readonly string[]; itemHeadings: readonly string[] };
    },
  ): Promise<ReaderRenderOutcome>;
  mount(el: HTMLElement, input: ReaderMountInput): Promise<ReaderMount>;
  images: typeof loadReaderImages;
  /** The doc's commit list (B2's history loader). Absent, no commit list is read. */
  readonly history?: DocsHistoryLoader;
  /** The tracker rules the console holds now (X2 P5.2), read as each body starts its render. Absent, or empty: no item words, no job. */
  readonly trackerRules?: () => readonly TrackerRule[];
  /** The tracker job (the worker's, through the runner): the links for a document's listed item values. Absent, no job is made. */
  readonly trackerLinks?: MarkdownRunner['trackerLinks'];
}

/** The default `mount`: the adapter and the frame's texts load on first use, each through its own literal `import()`
 *  (so the library's host and the asset strings are chunks, and the main bundle holds neither). A rejected import
 *  rejects this promise whole, and the caller falls back (G3). */
export const lazyMountReader: ReaderDeps['mount'] = async (el, input) => {
  const [{ mountReader }, { loadReaderAssets, loadMermaidAsset }] = await Promise.all([
    import('./reader/bridge'),
    import('./reader/assets'),
  ]);
  return mountReader(el, input, { assets: loadReaderAssets, mermaid: loadMermaidAsset });
};

export interface ReaderFrameProps {
  readonly show: DocsShowOk;
  readonly bodyKey: string;
  readonly link: LinkBase;
  readonly parser: MarkdownParser;
  readonly reader: ReaderDeps;
  /** What the body's history is read for: the pin the leaf opened it at, the page now and the day filter of the history
   *  entry the page stands on. Absent, no history is read and the frame offers no `changes` or `openVersion`. */
  readonly opened?: { readonly pin: DocPin; readonly page: DocsPageLocation & { kind: 'path' }; readonly only: string | null };
  /** The visit's pending fragment: handed to the frame as its `initialHash` when it mounts. */
  readonly pendingFragment: string | null;
  /** Called when this body's frame reports `ready` with an anchor to spend: at the first `ready` when the mount was handed
   *  the fragment, and at the `ready` of each frame a same-page link reopened at its anchor (`openAt`), whether or not the
   *  mount was handed one. So it can run more than once for one body, and the handler must bear a repeat (the leaf's,
   *  `DocsLeaf`'s `setFragment(null)`, does). */
  onFragmentConsumed(): void;
}

/** What is asked of the reader in a sheet. */
type Ask =
  | { readonly kind: 'link'; readonly ask: ReaderLinkAsk }
  | { readonly kind: 'copy'; readonly ask: ReaderCopyAsk }
  | { readonly kind: 'copy-failed'; readonly ask: ReaderCopyFailedAsk };

const NO_IMAGES: ReaderImages = { urls: {}, drafts: 0, auth: 0 };

/** What was thrown, for the console only: an error's name and message, else its type. */
function reasonOf(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : typeof e;
}

/** Why a render did not succeed, for the console only: the arm, then the arm's own reason (a refusal's rule and line, which
 *  limit or failure a not-rendered answer names, the thrown error's name). Names and numbers only; the document's text is
 *  never part of an outcome, so it is never part of this line. */
function outcomeReason(o: Exclude<ReaderRenderOutcome, { kind: 'rendered' | 'timeout' }>): string {
  switch (o.kind) {
    case 'refused':
      return `refused: ${o.why} at line ${o.line}`;
    case 'not-rendered':
      return `not-rendered: ${o.why}`;
    case 'threw':
    case 'worker-failed':
      return `${o.kind}: ${o.error}`;
    case 'worker-unavailable':
      return o.kind;
    case 'blocks':
    case 'headings':
      // Only a job that asked for blocks or for headings is answered so, and the frame never asks for either: a render that
      // came back as one is a wrong answer, not a page.
      return `${o.kind}: not a page`;
  }
}

/** Tells Export that the reader frame shows this body (refinement (a)). Mounted in the frame's arm only, so a fallback's
 *  plain view publishes its own body in its place. */
function ReaderShown(): null {
  usePublishExportBody(READER_BODY);
  return null;
}

/** Publishes the frame's bar for the Docs header while the frame is ready (the take-up plan, refinement (i)). Mounted in
 *  the ready arm only, so a fallback or an unmount withdraws it. */
function ReaderBarShown(p: { readonly bar: ReaderBar }): null {
  usePublishReaderBar(p.bar);
  return null;
}

/** A Markdown body in the rich reader. `MarkdownBody` answers the two byte kinds that are not Markdown before it mounts
 *  this, so `null` here has one meaning: that answer was not Markdown, and the caller has shown it already. */
export function ReaderFrame(p: ReaderFrameProps): ReactNode {
  const src = useMemo(() => docMarkdownSource(p.show), [p.show]);
  /** How many times sign-in has returned over a body with 401 images: the body's key, so each one starts a new body. */
  const [signedIn, setSignedIn] = useState(0);
  if (src.kind !== 'markdown') return null;
  return <ReaderBody key={signedIn} {...p} text={src.text} onSignedIn={() => setSignedIn((n) => n + 1)} />;
}

function ReaderBody(p: ReaderFrameProps & { readonly text: string; readonly onSignedIn: () => void }): ReactNode {
  const { text } = p;
  const bytes = useMemo(() => utf8ByteLength(text), [text]);
  const overGate = bytes > DOCS_RENDER_GATE_BYTES;
  const assets = useContext(DocsAssetContext);
  /** The part this body renders, when the text was cut into parts (`MarkdownParts`); `null`: the body is the whole text. */
  const partCtx = useContext(PartContext);
  const prefs = readerPrefsOf(useThemeChoice(), THEMES).theme;
  const stamp = useHostAppearance();
  const link = useMemo<DocLinkContextValue>(() => ({ ...p.link, urls: new WeakMap() }), [p.link]);
  const [state, dispatch] = useReducer(
    readerBodyReducer, undefined, (): ReaderBodyState => (overGate ? { s: 'plain', why: 'over-gate' } : { s: 'rendering' }),
  );
  const [ask, setAsk] = useState<Ask | null>(null);
  /** The `data:` URLs this body's images came to, by ref, for the print view (X2 P6.1 Step 1); `null` until its walk ends. */
  const [printImages, setPrintImages] = useState<Readonly<Record<string, string>> | null>(null);
  // What Print draws from (spec 4.6): this text, ready once the frame has reported `ready` (or when the body is not the frame: the
  // plain view and its fallback, which the worker's print render answers for as for any text). Published while mounted.
  const printReady = state.s === 'ready' || state.s === 'fallback' || state.s === 'plain';
  const mountRef = useRef<ReaderMount | null>(null);
  // The frame's drawn figures for print (X2 P5.5): Print asks the live mount for a run at its press; a frame that is not up (the
  // plain view, a fallback) answers that none can come.
  const printFigures = usePrintFigures(() => (state.s === 'ready' ? mountRef.current?.printFigures?.() ?? false : false), text);
  const figuresState = printFigures.state;
  usePublishPrintSource(useMemo(
    () => ({
      kind: 'markdown' as const, text, ready: printReady, ...(printImages === null ? {} : { images: printImages }), figures: figuresState,
    }),
    [text, printReady, printImages, figuresState]));
  /** The bar this body's frame publishes once ready; `null`: its frame is on its own bar, or not mounted yet. */
  const [bar, setBar] = useState<ReaderBar | null>(null);
  const barSlot = useContext(ReaderBarContext);
  /** Reader mode's context; `null` outside a Docs screen, which reads as reader mode off. */
  const readerMode = useContext(ReaderModeContext);
  /** The screen's receiver of explicit places (Open in browser, `explicitPlace.ts`); `null` outside a Docs screen. */
  const explicit = useContext(ExplicitPlaceContext);
  /** The Docs host of this tree: the address it reads, the links it follows, the visit it opens. */
  const docsHost = useDocsHost();
  const hostRef = useRef<HTMLDivElement | null>(null);
  /** The frame theme the frame was last given: the mount's seed, then each `setPrefs`. */
  const seededPrefs = useRef<ReaderThemePref['theme'] | null>(null);
  /** The latest props, for the callbacks the frame holds for its whole life. */
  const live = useRef({ props: p, link, assets, prefs, stamp, barSlot, readerMode, partCtx, explicit, docsHost, ask });
  useEffect(() => {
    live.current = { props: p, link, assets, prefs, stamp, barSlot, readerMode, partCtx, explicit, docsHost, ask };
  });
  const followedStamp = useRef<string | null>(null);

  // A later change of the DERIVED theme reaches the frame as its `prefs` operation: no remount, so the reading position
  // survives, and a switch between two palettes of one mode sends nothing.
  useEffect(() => {
    const m = mountRef.current;
    if (m === null || m.seed?.hosted || seededPrefs.current === prefs) return;
    seededPrefs.current = prefs;
    m.follow(prefs);
  }, [prefs]);

  const appearanceFrame = useRef<number | null>(null);
  const scheduleAppearance = (m: ReaderMount): void => {
    if (appearanceFrame.current !== null) return;
    appearanceFrame.current = requestAnimationFrame(() => {
      appearanceFrame.current = null;
      const current = appearanceStamp(document.documentElement);
      if (mountRef.current !== m || followedStamp.current === current) return;
      followedStamp.current = current;
      m.follow(live.current.prefs);
    });
  };
  useEffect(() => () => {
    if (appearanceFrame.current !== null) cancelAnimationFrame(appearanceFrame.current);
    appearanceFrame.current = null;
  }, []);
  useEffect(() => {
    const m = mountRef.current;
    if (m !== null && m.seed?.hosted && followedStamp.current !== stamp) scheduleAppearance(m);
  }, [stamp]);

  useEffect(() => {
    if (overGate) return undefined;
    const ac = new AbortController();
    /** The reader's last place, for a frame that reports ready and then fails (wave 126): what the frame's `ready` spent (the
     *  opening's fragment, or the anchor a same-page link reopened it at), then each place the reader chose after it (a pushed
     *  jump, a Back or Forward; `null` for the top, or for a place no link can name). The fallback hands it back to the visit, so
     *  the plain view opens where the reader last was, as it does for a fallback before ready (review 5663 F2). */
    let keptPlace: string | null = null;
    // The visit's places (D-8763): started before the frame mounts, for the doc this body shows, and ended with the body.
    const places = live.current.docsHost.openVisit({
      doc: live.current.docsHost.here(), scope: p.bodyKey,
      // The places the reader chose (a pushed jump, the Back or Forward to one) are the screen's explicit place for this doc, and the
      // place a fallback after ready hands back.
      onExplicit: (fragment) => {
        keptPlace = fragment;
        live.current.explicit?.(fragment, live.current.docsHost.here());
      },
      // The place the frame opens at, the visit's first explicit place: a Back onto the doc's own entry reports it (wave 126).
      opening: live.current.props.pendingFragment,
    });
    let mount: ReaderMount | null = null;
    let landed = false;
    let counted = 0;
    let uncount: ((delta: number) => void) | null = null;
    /** The listener for sign-in: subscribed before the images walk, and kept after it only when the walk reported a 401. */
    let unwatchAuth: (() => void) | null = null;
    /** The anchor a same-page link last opened the frame at, held by the visit until the frame opened at it is ready. */
    let reopened: string | null = null;
    /** The frame this body handed reader mode's context, while it stands; the context clears it only if it is still this one. */
    let published: ReaderModeFrame | null = null;

    /** Whether the host carries the hold now, and the animation frame that will release it. */
    let held = false;
    let releaseFrame: number | null = null;
    /** Whether reader mode asked the frame for focus while the host was held (leaving, the overlay's Esc): a hidden iframe cannot take
     *  it, so it is given when the hold lifts, whether reader mode is still on or not (spec 6.5: on leaving, focus returns to the frame). */
    let focusAsked = false;
    /** The reader mode document key of this body's own document (what `readingFor` is asked about). */
    const docKeyNow = (): string => readerModeDocKeyOf({
      kind: 'project', owner: live.current.props.link.project, section: live.current.props.show.section, path: live.current.props.show.path,
    });
    /** Puts the host under the reading ground, before a library mount made under a reading. */
    const holdHost = (): void => {
      const host = hostRef.current;
      if (host === null) return;
      if (releaseFrame !== null) cancelAnimationFrame(releaseFrame);
      releaseFrame = null;
      held = true;
      focusAsked = false;
      host.setAttribute(READER_HOLD_ATTR, '');
    };
    const releaseHost = (): void => {
      if (releaseFrame !== null) cancelAnimationFrame(releaseFrame);
      releaseFrame = null;
      if (!held) return;
      held = false;
      hostRef.current?.removeAttribute(READER_HOLD_ATTR);
    };
    /** At the frame's `ready`: the host is shown again after `READER_HOLD_FRAMES` animation frames, and the frame is given the focus
     *  its hidden iframe could not take at its insertion, when reader mode is still on for this document. */
    const releaseAfterReading = (): void => {
      if (!held) return;
      let left = READER_HOLD_FRAMES;
      const next = (): void => {
        releaseFrame = requestAnimationFrame(() => {
          releaseFrame = null;
          left -= 1;
          if (left > 0) { next(); return; }
          const asked = focusAsked;
          releaseHost();
          if (asked || live.current.readerMode?.readingFor(docKeyNow()) !== 'off') mount?.focus?.();
        });
      };
      next();
    };

    // The layout (X2 P5.1, D-8762). `issued` is the layout the bridge was last ASKED to mount: the mount's own until a request is made,
    // then that request's, set only where `remount` is actually called, so a request still waiting out the quiet (`remountTimer`) or
    // cancelled has changed nothing and a decision made then reads where the frame is; `chosenHere` the layout the reader chose from
    // the Layout row during this body, which beats the visit's `?variant=` and the stored one for its exit from reader mode
    // (`readerMountLayout`'s `chosen`);
    // `lastProgressAt` the clock reading of the frame's last `progress` message, which a reader-mode remount waits
    // `READER_REMOUNT_QUIET_MS` beyond; `remountTimer` that wait, a local of this body's effect, cleared with it, the latest request
    // replacing it; `sentReading` what the frame was last sent as its reading, which each request carries. `scheduleLayoutRemount`
    // (set once the mount lands) is the one way a reader-mode remount is made: the wait, the hold, the focus, then the request.
    let issued: ReaderLayout = 'default';
    let chosenHere: ReaderLayout | null = null;
    let lastProgressAt: number | null = null;
    let remountTimer: ReturnType<typeof setTimeout> | null = null;
    let unwatchLayout: (() => void) | null = null;
    let sentReading: ReaderReading = 'off';
    let scheduleLayoutRemount: (m: ReaderMount, to: ReaderLayout) => void = () => undefined;
    /** Publishes the frame as it stands now (set with `publishFrame`, once the mount lands): every write of `issued` after the first
     *  publish is followed by it, so the context never reads a layout the body has moved off (review 4233 F2). */
    let republishFrame: () => void = () => undefined;
    const cancelRemount = (): void => {
      if (remountTimer !== null) clearTimeout(remountTimer);
      remountTimer = null;
    };
    /** The layout reader mode's exit gives back: the reader's choice this visit, else the visit's `?variant=`, else the device's. */
    const chosenLayout = (): ReaderLayout => readerMountLayout({
      pref: readReaderLayout(), visit: live.current.props.link.pageVariant, chosen: chosenHere, readingOn: false,
    });

    const drop = (): void => {
      places.host(null);
      releaseHost();
      cancelRemount();
      unwatchLayout?.();
      unwatchLayout = null;
      mount?.destroy();
      mount = null;
      mountRef.current = null;
      if (published !== null) live.current.readerMode?.dropFrame(published);
      published = null;
    };
    /** The drafts this body counted go back once: a fallback hands the page to the plain view, which counts its own. */
    const giveBack = (): void => {
      if (counted !== 0 && uncount !== null) uncount(-counted);
      counted = 0;
    };
    const unwatch = (): void => {
      unwatchAuth?.();
      unwatchAuth = null;
    };
    /** G3 and G6: the mount, if any, goes; the fixed note shows; the reason stays in the console. */
    const fallBack = (reason: string): void => {
      if (ac.signal.aborted || landed) return;
      landed = true;
      unwatch();
      console.warn(`ccrc: reader fell back (${reason})`);
      drop();
      giveBack();
      // The rich view is gone: reader mode, if it is on, ends and gives its place back (X6.24).
      live.current.readerMode?.setFallback();
      dispatch({ e: 'fallback', reason });
      // The reader's last place goes back to the visit, unless the visit holds a newer anchor: a same-page link's, for a frame
      // that has not reported ready (review 5663 F1). The plain view then opens at that anchor, as it did before wave 126.
      if (keptPlace !== null && reopened === null) live.current.link.onFragment(keptPlace, live.current.docsHost.here());
    };
    /** G4 and G5: the plain view, decided before any mount. */
    const goPlain = (why: string, budgetMs?: number): void => {
      if (ac.signal.aborted || landed) return;
      landed = true;
      // A body made while reader mode was on, which lands in the plain view, leaves no rich view to read: it ends as a fallback does.
      live.current.readerMode?.setFallback();
      dispatch(budgetMs === undefined ? { e: 'plain', why } : { e: 'plain', why, budgetMs });
    };

    /** A sheet a message of this frame opens at once (the link sheet, the copy sheet; wave 89, D-9277). The frame took the focus at
     *  the person's mousedown in its own process, and the page may hear of it only after the message: the sheet's opener, the element
     *  active at its open (`Sheet`'s one rule), would then be what held the page's focus before, and a Cancel would leave the focus
     *  there, not in the frame. So the frame is given the page's focus first, then the sheet opens, in this one task, and the opener
     *  reads the frame in either order. Not while a sheet is open: the sheet on top holds the focus, and a focus moved under its live
     *  trap is pulled back at once. The copy-failed sheet opens later, after the clipboard refused, and is not this. */
    const askFromFrame = (next: Ask): void => {
      if (live.current.ask === null) mount?.focusIfAway?.();
      setAsk(next);
    };
    const onLink = (l: ReaderLink): void => {
      const cur = live.current;
      const r = routeReaderLink(cur.link, l, location.hostname);
      switch (r.kind) {
        case 'in-app':
          // The reader chose that document (and its fragment, if the link names one): Open in browser follows it.
          cur.explicit?.(r.fragment, r.href);
          if (r.fragment !== null) cur.link.onFragment(r.fragment, r.href);
          cur.docsHost.follow(r.href);
          break;
        case 'hash':
          cur.explicit?.(r.id, cur.docsHost.here());
          cur.docsHost.writeFragment(r.id);
          // The policy says the frame did not scroll (a link to this very page spelled with its file name): this body's
          // live mount opens the same document again at the anchor. The visit holds the anchor too, so a fallback of the
          // frame opened at it lands the plain view there; that frame's `ready` spends it. `mount` is null before the mount
          // lands and after a fallback or the body's end, so a late link opens nothing.
          if (r.reopen && mount !== null && mount.openAt !== undefined) {
            const currentMount = mount;
            reopened = r.id;
            cur.link.onFragment(r.id, cur.docsHost.here());
            if (mount !== currentMount) break;
            // The anchor wins over a layout remount still waiting out the quiet (M1): it is dropped, and the frame opens at the anchor in
            // the layout the mount has. The bridge drops one that is already loading the same way, except reader mode's own swap into
            // default (`readerAnchorRidesSwap`, I-4b), which the anchor rides: `issued` then stays where the frame is going.
            const waiting = remountTimer !== null;
            cancelRemount();
            // A new frame made while reader mode is on stays under the reading ground until it has applied the turn.
            if (cur.readerMode !== null && cur.readerMode.readingFor(docKeyNow()) !== 'off') holdHost();
            // A swap in flight is one the bridge was asked for (`issued` is not the layout it carries yet).
            const inFlight = issued !== (currentMount.layout ?? issued);
            // A request still waiting out the quiet was never sent to the bridge: its recorded reading is brought up to what was decided,
            // so the bridge and the body judge the swap in flight by the same reading.
            if (waiting && inFlight) currentMount.setReading?.(sentReading);
            const rides = readerAnchorRidesSwap({ reading: sentReading, pending: inFlight ? issued : null });
            // The bridge opens the frame at the anchor's arrival (wave 97, D-9348: an anchor under a heading at the heading) and flashes
            // it at the ready of the frame that opens, the one a riding swap mounts included.
            currentMount.openAt?.(decodedOnce(r.id));
            if (!rides) {
              const before = issued;
              issued = currentMount.layout ?? issued;
              // The swap the anchor dropped is no longer asked for: the context says the layout the frame has (review 4233 F2, hole B).
              // Only when `issued` moved: an anchor that dropped no swap changes nothing the context carries.
              if (issued !== before) republishFrame();
            }
            if (waiting) {
              // The request that was waiting is asked again of the one decider (I-4c), from where the frame stands now, rather than the
              // reading being set on a frame that is in the wrong layout for it: it is made behind a new quiet wait, with the hold,
              // and until then the frame stands as it is. With nothing to remount for, the reading is set in place.
              const to = currentMount.remount === undefined ? null : readerLayoutRemount({
                mounted: issued, chosen: chosenLayout(), reading: sentReading, rule: READER_LAYOUT_RULE,
              });
              if (to === null) currentMount.setReading?.(sentReading);
              else scheduleLayoutRemount(currentMount, to);
            }
            // openAt replaces the frame and its seed without replacing the handle. Reconcile even if the root's
            // intermediate stamp never reaches React's observer, sharing any already queued appearance frame.
            if (mount === currentMount && currentMount.seed?.hosted) {
              followedStamp.current = currentMount.seed.stamp;
              scheduleAppearance(currentMount);
            }
          }
          break;
        case 'sheet':
          askFromFrame({ kind: 'link', ask: { url: r.url, host: r.host, foreign: r.foreign } });
          break;
        case 'inert':
          break;
      }
    };
    const onCopy = (t: string, hidden: readonly ReaderHiddenChar[]): void => {
      const d = copyDecision(t, hidden);
      if (d.kind === 'sheet') {
        askFromFrame({ kind: 'copy', ask: { text: d.text, hidden: d.hidden, failed: false } });
        return;
      }
      copyText(d.text).catch(() => setAsk({ kind: 'copy-failed', ask: { text: d.text } }));
    };

    void (async () => {
      const first = live.current;
      // The body's history starts with its render, so the commit list is read beside the render and the images.
      const opened = first.props.opened;
      const history = opened === undefined ? null : startReaderHistory({
        project: first.props.link.project, show: first.props.show, text, pin: opened.pin,
        page: () => (live.current.props.opened ?? opened).page, only: opened.only,
        history: first.props.reader.history ?? null, loaders: first.assets?.loaders ?? null,
        queue: first.assets?.queue ?? null, signal: ac.signal,
        part: first.partCtx === null ? null : { whole: first.partCtx.whole, part: first.partCtx.part },
        host: first.docsHost,
      });
      // The item words (X2 P5.2): the names of the rules that apply to this project. With none the render is asked for no items, no job
      // is made and the mount seeds no link; the rules are the ones the console holds as the body starts.
      const rules = first.props.reader.trackerRules?.() ?? [];
      const words = readerItemWords(rules, first.props.link.project);
      let outcome: ReaderRenderOutcome;
      try {
        outcome = await first.props.reader.render(text, {
          budgetMs: DOCS_PARSE_BUDGET_MS(bytes), signal: ac.signal, ...(words === null ? {} : { reader: words }),
        });
      } catch (e) {
        if (ac.signal.aborted) return;
        console.warn(`ccrc: reader render rejected (${reasonOf(e)})`);
        goPlain('render-rejected');
        return;
      }
      if (ac.signal.aborted) return;
      if (outcome.kind === 'timeout') {
        goPlain('timeout', outcome.budgetMs);
        return;
      }
      if (outcome.kind !== 'rendered') {
        const reason = outcomeReason(outcome);
        console.warn(`ccrc: reader not rendered (${reason})`);
        goPlain(reason);
        return;
      }

      // The tracker job starts as soon as the render has listed the document's item values, beside the images and the version seed, and is
      // awaited right before the mount. Whatever it answers (a timeout, a failure, a rejection, no worker) only means no links: the
      // rendered document mounts, never the plain view.
      const listed = outcome.result.meta.items;
      const trackerJob = first.props.reader.trackerLinks;
      let linksJob: Promise<readonly { readonly value: string; readonly href: string }[]> | null = null;
      if (words !== null && listed !== undefined && listed.length > 0 && trackerJob !== undefined) {
        try {
          linksJob = trackerJob({ project: first.props.link.project, values: listed, rules }, { signal: ac.signal }).then(
            (o) => {
              const why = readerTrackerWhy(o);
              if (why !== null && !ac.signal.aborted) console.warn(`ccrc: tracker links (${why})`); // the kind only, never a value or a rule
              return readerTrackerLinks(o);
            },
            () => {
              if (!ac.signal.aborted) console.warn(`ccrc: tracker links (${READER_TRACKER_REJECTED})`);
              return [];
            },
          );
        } catch {
          linksJob = null;
        }
      }

      const second = live.current;
      // Sign-in is listened for from before the images walk, not after it: `clearAuthLost` announces once, to the listeners
      // already subscribed, and a sign-in can complete while a queued image load is still pending (review 2372 F1). The
      // listener latches that sign-in; once the walk has ended, a 401 left in it starts the new body at once.
      let regained = false;
      /** Set once the walk has reported a 401: from then on a sign-in starts the new body itself. */
      let watching = false;
      unwatchAuth = onAuthRegained(() => {
        if (!watching) {
          regained = true;
          return;
        }
        // Sign-in returned: `ReaderFrame` starts a new body, whose run asks the images again; this body's cleanup ends this run.
        unwatch();
        live.current.props.onSignedIn();
      });
      let images: ReaderImages;
      try {
        images = second.assets === null
          ? NO_IMAGES
          : await second.props.reader.images(outcome.images, second.link, second.assets, ac.signal);
      } catch (e) {
        if (ac.signal.aborted) return;
        fallBack(`images ${reasonOf(e)}`);
        return;
      }
      if (ac.signal.aborted || landed) return;
      if (images.auth === 0) {
        unwatch();
      } else if (regained) {
        // A sign-in completed during the walk, after a load answered 401: the new body asks the images again, so this body
        // counts no drafts and mounts nothing.
        unwatch();
        live.current.props.onSignedIn();
        return;
      } else {
        watching = true;
      }
      setPrintImages(images.urls);
      if (second.assets !== null && images.drafts !== 0) {
        counted = images.drafts;
        uncount = second.assets.onDraftAsset;
        uncount(counted);
      }

      // The version seed: the served commit (or a draft's head) with the doc's commits and the day filter. It is awaited here,
      // after the images, so the frame is seeded when it mounts; a body that ended or landed meanwhile mounts nothing.
      const shown = first.props.show;
      const seed = history === null
        ? readerVersionSeed(readerServedHash(shown) ?? '', shown.source === 'draft', null, null)
        : await history.seed;
      if (ac.signal.aborted || landed) return;
      // The links, bounded by the runner's own deadlines (250 ms of matching, 2 s to be acknowledged); a body that ended meanwhile mounts nothing.
      const itemLinks = linksJob === null ? [] : await linksJob;
      if (ac.signal.aborted || landed) return;

      const cur = live.current;
      const el = hostRef.current;
      if (el === null) {
        fallBack('no host element');
        return;
      }
      dispatch({ e: 'mount' });
      seededPrefs.current = cur.prefs;
      // The bar is read once, here: the frame keeps it for its life (refinement (f)).
      const chrome = cur.barSlot?.chrome ?? 'frame-bar';
      // Every production mount asks for progress (D-8805): the bar's line on ccrc's bar, and the reader's activity on either.
      const progress = createReaderProgress();
      const barTitle = readerBarTitle(outcome.result.meta.title, leafName(cur.props.show.path));
      const readingMinutes = outcome.result.meta.readingMinutes;
      // The reading this mount is made under, asked as the mount starts: the turn when reader mode is on for this body's own
      // document (and it is still the screen's), else `off`. A mount made under a reading is sent it before its `ready`.
      const reading = cur.readerMode?.readingFor(docKeyNow()) ?? 'off';
      // The layout this mount carries (X2 P5.1): the default layout whenever reader mode is on for this document (a new commit's body
      // made while it is on included, whatever the stored layout), else the visit's `?variant=`, else the device's. The reader's choice
      // is listened for from here, before the mount lands, so a choice made while it loads is not lost.
      const mountLayout = readerMountLayout({
        pref: readReaderLayout(), visit: cur.props.link.pageVariant, chosen: chosenHere, readingOn: reading !== 'off',
      });
      issued = mountLayout;
      /** Asks the live mount `m` for `to`, in the one shape every remount takes: the reading the frame was last sent (so a frame that
       *  swaps in is under it), and the word that the frame stands (`onKept`: the layout's texts did not load (M3), or the request
       *  was for the layout the mount already carries, which the bridge drops with nothing to mount, I-4a): then `issued` is the layout
       *  the mount carries again, a host held for this request is released, and the frame is published as it stands. The stored
       *  layout needs no guard here: the storage port the bridge hands the library keeps it through every frame write (I-3). The
       *  frame is published again as the request is made, naming the layout it is on its way to (`issued`), so the offer, the note and
       *  `r` read it (I-1). `held`: whether this request holds the host (reader mode's entry and exit do, a Layout choice does not). */
      const askRemount = (m: ReaderMount, to: ReaderLayout, held: boolean): void => {
        issued = to;
        publishFrame();
        m.remount?.({
          layout: to, reading: sentReading,
          onKept: () => {
            if (mount !== m) return;
            issued = m.layout ?? issued;
            if (held) releaseAfterReading();
            publishFrame();
          },
        });
      };
      /** A reader-mode remount into `to` for the live mount `m`: behind the quiet wait (`READER_REMOUNT_QUIET_MS` after the frame's
       *  last `progress` message, read again when the wait ends, so a message that came meanwhile extends it), with the host held under
       *  the reading ground like a reopened frame, the reading sent before its `ready`, and the focus taken then. The latest request
       *  replaces a waiting one (`cancelRemount`, which every caller makes first). */
      scheduleLayoutRemount = (m: ReaderMount, to: ReaderLayout): void => {
        const remount = (): void => {
          remountTimer = null;
          if (mount !== m) return;
          const wait = readerRemountDelayMs(Date.now(), lastProgressAt);
          if (wait > 0) {
            remountTimer = setTimeout(remount, wait);
            return;
          }
          holdHost();
          focusAsked = true;
          askRemount(m, to, true);
        };
        remount();
      };
      unwatchLayout = onReaderLayout((layout) => {
        chosenHere = layout;
        // Remount now, or wait for reader mode's next exit (which gives `chosenHere` back), or nothing: the one decider says (M4).
        if (mount === null || mount.remount === undefined) return;
        const readingNow = live.current.readerMode?.readingFor(docKeyNow()) ?? 'off';
        if (readerLayoutChoice({ mounted: issued, chosen: layout, reading: readingNow }) !== 'remount') return;
        cancelRemount();
        askRemount(mount, layout, false);
      });
      sentReading = reading;
      /** Whether this body's frame has reported `ready`: with the mount, it is what makes the frame the context's. */
      let isReady = false;
      /** Hands reader mode's context this body's frame, once the mount has landed and the frame is ready (again after each
       *  same-page reopening: a new frame, made under the reading the handle last sent). */
      const publishFrame = (): void => {
        const m = mount;
        const ctx = live.current.readerMode;
        if (!isReady || m === null || ctx === null) return;
        const f: ReaderModeFrame = {
          ready: true,
          // The layout the bridge was last asked to mount (I-1): the frame is on its way to it while a request loads, and the note and
          // `r` read it. `live` is the layout of the frame that stands (the mount's own), which the offer reads with it (review 4233
          // F2): neither alone says that reader mode can read. The published `live` moves at the new frame's ready, whose republish
          // reads the mount again; between a cached swap and that ready the context holds the asked-for layout against the old
          // `live`, so reader mode is withheld then (the safe side), and nothing republishes for the swap itself until that ready
          // (another request, a kept answer or an anchor that moves the asked-for layout republishes as always; review 4242 A1).
          layout: issued,
          live: m.layout ?? issued,
          planned: sentReading,
          focus: () => {
            if (held) focusAsked = true;
            m.focus?.();
          },
          setReading: (mode) => {
            // The backstop of what is offered (I-1): a reading is never sent to a frame in a layout the rule refuses it, read as the
            // offer reads it (`readerLayoutReadable`, the layout asked for and the one that stands, both now). `off` always is. A refusal
            // is not silent while the controller goes on (review 4233 F2): reader mode ends by the operator's own exit. The exit is
            // deferred to a microtask: this call comes from inside the controller's step (`start-reading`), which has already stored
            // `state = answer.state` and tells React's sink only after its acts. An exit stepped here, synchronously, would set the
            // controller off in the middle of the entry, and the entry's remaining acts (`focus-frame`, `announce`) and its final
            // `sink.state(on)` would then run for a reader mode that is over and tell React `on`. The entry's own announcement is
            // guarded the same way (`useReaderMode`'s `announce`: spoken only while reader mode is still on).
            if (mode !== 'off' && !readerLayoutReadable({ requested: issued, live: m.layout ?? issued, rule: READER_LAYOUT_RULE })) {
              queueMicrotask(() => { if (!ac.signal.aborted) ctx.frameExit(); });
              return;
            }
            sentReading = mode;
            // Reader mode reads in the default layout (D-8975): entering from another layout, and leaving back to the reader's own,
            // mount the same document again (`readerLayoutRemount` decides, from the layout the bridge was last asked to mount, so a
            // request still waiting out the quiet is not yet where the frame is; a mount with no `remount` is set in place). The
            // latest request replaces a waiting one, and one that finds nothing to remount sets the reading in place.
            cancelRemount();
            const to = m.remount === undefined ? null : readerLayoutRemount({
              mounted: issued, chosen: chosenLayout(), reading: mode, rule: READER_LAYOUT_RULE,
            });
            if (to === null) {
              m.setReading?.(mode);
              return;
            }
            scheduleLayoutRemount(m, to);
          },
          command: (name) => m.command?.(name),
          title: barTitle,
          progress,
          // The reading time the library gave this document, for the overlay's time left; absent when it gave none.
          ...(readingMinutes === undefined ? {} : { readingMinutes }),
        };
        published = f;
        ctx.setFrame(f);
      };
      republishFrame = publishFrame;
      /** The fragment this mount was handed: `onReady` spends it. */
      const handedFragment = cur.props.pendingFragment;
      let spent = false;
      const input: ReaderMountInput = {
        document: {
          result: outcome.result,
          scan: { mermaid: outcome.mermaid },
          images: images.urls,
          // Decoded once; the bridge opens the frame at its arrival and flashes it at the frame's `ready` (wave 97, D-9348).
          initialHash: handedFragment === null ? null : decodedOnce(handedFragment),
        },
        // The W8a plan's refinement (k) and Task 12: the commit a committed doc was read at, or the head a draft was read over
        // with its flag, with the doc's commits and the day filter. Absent for a served hash that is not a full commit.
        ...(seed === null ? {} : { version: seed }),
        // The item words and the links the job resolved (X2 P5.2): only when there is a link to draw.
        ...(words === null || itemLinks.length === 0 ? {} : { items: { words, links: itemLinks } }),
        ...(history === null ? {} : {
          changes: (sha: string) => history.changes(sha),
          openVersion: (v: { sha?: string; only?: string }) => history.openVersion(v),
          // The tab's comparison base for this doc (X2 P5.4): read at each library mount, so a reload and a link back seed the pick.
          changesBase: () => history.changesBase(),
        }),
        bytes,
        docKey: readerDocKey(cur.props.link.project, cur.props.show.section, cur.props.show.path),
        title: leafName(cur.props.show.path),
        prefs: { theme: cur.prefs },
        appearanceRoot: document.documentElement,
        onLink,
        onHash: places.onHash,
        // The visit's places hear the frame's figure opening and closing, and so does the reader's activity (the wake lock).
        onPlace: (kind) => {
          places.onPlace(kind);
          // Reader mode is not offered while the figure is open (X6 XR fix round 1).
          live.current.readerMode?.setFigure(kind === 'overlay');
          live.current.readerMode?.activity();
        },
        // The frame's drawn figures for print (X2 P5.5), to the body's figures hook, which checks each before anything uses it.
        onPrintFigure: printFigures.onPrintFigure,
        copy: onCopy,
        reading,
        layout: mountLayout,
        // A changed share is activity; a share resent is not.
        onProgress: (share: number) => {
          lastProgressAt = Date.now();
          const last = progress.read();
          progress.set(share);
          if (share !== last) live.current.readerMode?.activity();
        },
        onReader: (act) => {
          const ctx = live.current.readerMode;
          if (ctx === null) return;
          switch (act) {
            case 'menu':
              ctx.menu();
              break;
            case 'exit':
              ctx.frameExit();
              break;
            case 'toggle':
              ctx.frameToggle();
              break;
            case 'active':
              ctx.activity();
              break;
          }
        },
        onReady: () => {
          if (ac.signal.aborted || landed) return;
          dispatch({ e: 'ready' });
          // The fragment is spent here, once and only for this body: a fallback raised before `ready`, after the mount has
          // resolved included, keeps it for the plain view's scroll.
          if (!spent && handedFragment !== null) {
            spent = true;
            keptPlace = handedFragment;
            live.current.props.onFragmentConsumed();
          } else if (reopened !== null) {
            // The frame opened at a same-page link's anchor is up: the visit no longer holds the anchor for the plain view.
            keptPlace = reopened;
            reopened = null;
            live.current.props.onFragmentConsumed();
          }
          // A ready after the first is a replaced frame's: a layout swap's (the bridge mounts it when the layout's texts have loaded) or
          // a same-page reopening's. A hosted mount read the root as it mounted, so, as after `openAt`, its seed is taken as followed
          // and the root is read again, sharing any appearance frame already queued (m-3).
          const swapped = isReady;
          isReady = true;
          publishFrame();
          releaseAfterReading();
          if (swapped && mount !== null && mount.seed?.hosted) {
            followedStamp.current = mount.seed.stamp;
            scheduleAppearance(mount);
          }
        },
        onFallback: (r) => fallBack(String(r)),
        chrome,
      };
      // A first mount made while reader mode is on (a new commit of the document read in it) is held as a reopened frame is.
      if (reading !== 'off') holdHost();
      performance.mark('ccrc-reader-mount-start');
      let m: ReaderMount;
      try {
        m = await cur.props.reader.mount(el, input);
      } catch (e) {
        fallBack(`mount ${reasonOf(e)}`);
        return;
      } finally {
        performance.mark('ccrc-reader-mount-end');
      }
      if (ac.signal.aborted || landed) {
        m.destroy();
        return;
      }
      mount = m;
      mountRef.current = m;
      // A layout chosen from the Layout row while this mount was loading: asked for now, unless reader mode holds the document in the
      // default layout (the next exit gives it back).
      const askedWhileLoading = chosenHere;
      if (askedWhileLoading !== null && m.remount !== undefined) {
        const readingNow = live.current.readerMode?.readingFor(docKeyNow()) ?? 'off';
        if (readerLayoutChoice({ mounted: issued, chosen: askedWhileLoading, reading: readingNow }) === 'remount') {
          askRemount(m, askedWhileLoading, false);
        }
      }
      // The pops that are the frame's reach the mount through this host. A figure the dispatcher closes (a Back) is closed by
      // the host's own command, which the frame does not report, so reader mode hears of it here.
      places.host({
        // A mount with no `closeOverlay` has no figure to close (it was made without places), so only a real close clears it.
        closeOverlay: () => {
          if (m.closeOverlay === undefined) return;
          m.closeOverlay();
          live.current.readerMode?.setFigure(false);
        },
        goto: (id, from) => m.goto?.(id, from),
        gotoTop: (id) => m.gotoTop?.(id),
      });
      // Only a mount on ccrc's own bar publishes the bar's handle.
      if (chrome === 'host-bar') {
        setBar({ title: barTitle, command: (name) => m.command?.(name), progress });
      }
      // The frame may have reported ready before the mount's promise landed here.
      publishFrame();
      const latest = live.current;
      if (m.seed?.hosted) {
        followedStamp.current = m.seed.stamp;
        const current = appearanceStamp(document.documentElement);
        if (current !== m.seed.stamp) {
          followedStamp.current = current;
          m.follow(latest.prefs);
        }
      } else if (latest.prefs !== seededPrefs.current) {
        seededPrefs.current = latest.prefs;
        m.follow(latest.prefs);
      }
    })();

    return () => {
      ac.abort();
      unwatch();
      drop();
      giveBack();
      places.end();
    };
  }, [overGate, text, bytes]);

  /** A write from a sheet's own button: the sheet closes when it lands and stays, saying so, when the clipboard refuses. */
  const writeFromSheet = (text: string, onRefused: () => void): void => {
    copyText(text).then(() => setAsk(null), onRefused);
  };

  const sheets = (
    <>
      <ReaderLinkSheet
        ask={ask?.kind === 'link' ? ask.ask : null}
        onCancel={() => setAsk(null)}
        onOpen={(a) => {
          setAsk(null);
          window.open(a.url, '_blank', 'noopener,noreferrer');
        }}
      />
      <ReaderCopySheet
        ask={ask?.kind === 'copy' ? ask.ask : null}
        onCancel={() => setAsk(null)}
        onCopy={(a) => writeFromSheet(a.text, () => setAsk({ kind: 'copy', ask: { ...a, failed: true } }))}
      />
      <ReaderCopyFailedSheet
        ask={ask?.kind === 'copy-failed' ? ask.ask : null}
        onClose={() => setAsk(null)}
        onRetry={(a) => writeFromSheet(a.text, () => setAsk({ kind: 'copy-failed', ask: a }))}
      />
    </>
  );

  switch (state.s) {
    case 'fallback':
      return (
        <>
          <p className="doc-plain-note">{READER_FALLBACK_NOTE}</p>
          <DocMarkdown text={text} pinKey={p.bodyKey} parser={p.parser} link={p.link} />
        </>
      );
    case 'plain':
      return state.budgetMs === undefined
        ? <DocMarkdown text={text} pinKey={p.bodyKey} parser={p.parser} link={p.link} />
        : <DocPlain text={text} note={docsPlainNote({ kind: 'timeout', budgetMs: state.budgetMs })} />;
    default:
      return (
        <>
          {state.s !== 'ready' && <p className="doc-formatting">{DOC_FORMATTING}</p>}
          <div className="docs-reader" ref={hostRef} />
          {sheets}
          <ReaderShown />
          {state.s === 'ready' && bar !== null && <ReaderBarShown bar={bar} />}
        </>
      );
  }
}
