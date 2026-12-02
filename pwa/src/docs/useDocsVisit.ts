// One Docs visit's state (spec 2026-10-01 4.3): the tree slots, the file slots, the leaf's expected pin, auto-refresh
// once per open, the retry plan's timers and the three lock ages (refinement (l)), and the re-list triggers (a
// refresh answer, a file read that says the listing is stale, a return to the tab after DOCS_STALE_MS, a sign-in).
// A visit is one mount of the hook: everything it remembers, including which keys it auto-refreshed and which
// failures it auto-retried, dies with the mount, so reopening the screen is a new visit.
//
// Every request is started from an effect or an answer handler, never from render; render only reads. The visit's
// memory lives in refs (so an answer handler always reads the newest state, and StrictMode's second effect pass sees
// the first pass's in-flight request), and a version counter re-renders when an answer lands.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  DOCS_CLASS_CAP, DOCS_STALE_MS, contentClass, docsRefText, entryView, isDocsFolderLocation, isDocsQualifiedRef, parseDocsPage,
  type DocListPin, type DocPin, type DocsEntry, type DocsFailure, type DocsFailureBody, type DocsFileResponse, type DocsPageLocation,
  type DocsRefreshFetch, type DocsRefSpec, type DocsTreeOk, type DocsTreeResponse, type DocsWhereOk,
} from '../../../shared/docs';
import { onAuthRegained } from '../lib/auth';
import { onPageVisible } from '../lib/pageClock';
import {
  docsRetryPlan, docsWhereWord, type DocsClientSlot, type DocsFileAnswer, type DocsLoaders, type DocsNotOk,
  type DocsRefreshLoaderAnswer, type DocsTreeAnswer, type DocsWhereLoader,
} from './failures';
import type { WhereState } from './branchFallback';
import { DOCS_RELIST_WORDS } from './docsText';
import { openedRangePin, rangePinOf, rangeReadKey } from './range/rangePolicy';

/** A tree slot, exactly spec 4.3's type. `loading` is also what a page shows before its first GET has started. */
export type TreeSlot =
  | { s: 'loading' }
  | { s: 'ok'; answer: DocsTreeResponse; receivedAt: number }
  | { s: 'failed'; body: DocsFailureBody }
  | DocsClientSlot;

/** The current leaf's body. Every arm but `none` carries the pin it is about.
 *  - `none`: no file request is due here: the tree slot is not `ok`, the page is not a leaf of this tree, `pinFor`
 *    answered null, or the leaf is a raster (`DocImage` loads its bytes through `loaders.raster`) or of class `other`
 *    within its cap (spec 4.4: "No preview" and Download, which reads the bytes itself when tapped).
 *  - `too-large`: the listed size is over `DOCS_CLASS_CAP` for the path's class; nothing was requested (spec 4.4). The
 *    leaf reads it by range up to `DOCS_RANGE_MAX_BYTES` (X2 P1, spec 4.3).
 *  - `stat-pinned`: a draft the listing could not fingerprint (X2 P1, spec 4.3): the file route cannot read it, so
 *    nothing was requested; the leaf reads it by range, whatever its size.
 *  - `changing`: a read answered a word that means the listing moved (`DOCS_RELIST_WORDS`) after the one automatic
 *    re-list was spent; the page offers Retry.
 *  - `ok`: `pin` is the OPENED pin. After a re-list it can be older than `pinFor`'s answer only while the new pin's
 *    read is in flight (the old body stays on screen). */
export type FileSlot =
  | { s: 'none' }
  | { s: 'loading'; pin: DocPin }
  | { s: 'ok'; pin: DocPin; answer: DocsFileResponse; receivedAt: number }
  | { s: 'failed'; pin: DocPin; body: DocsFailureBody }
  | { s: 'too-large'; pin: DocListPin; size: number; cap: number }
  | { s: 'stat-pinned'; pin: DocListPin; size: number }
  | { s: 'changing'; pin: DocPin; word: DocsFailure }
  | (DocsClientSlot & { pin: DocPin });

/** The refresh state of the current tree key (spec 4.5's freshness chip reads it beside the tree's own facts).
 *  - `idle`: no chip for this key: no refresh was made this visit, or what its chip showed was cleared (`relist-failed` by
 *    the next good GET, a `refresh-failed` over a 401 by the sign-in, a dropped answer's `fetching` by the screen's return).
 *  - `fetching`: a POST is in flight.
 *  - `answered`: the route answered `fetch`; `at` is when (Date.now()).
 *  - `soon`: `fetch-too-soon`; `retryAt` (Date.now() clock) is when the one automatic POST was or is due. Its timer may
 *    have been dropped (the key was left before it fired, or the screen was hidden), so once `retryAt` has passed the
 *    chip reads the stamp.
 *  - `stale-lock`: `ref-locked` with a lock at least `DOCS_LOCK_STALE_MS` old; no automatic retry. `ref` null: the
 *    answer named no ref.
 *  - `refresh-failed`: the POST itself got no route answer (a word from the route, or a client slot).
 *  - `relist-failed`: a re-list (a refresh's tree, or a GET) failed while a listing was held; the listing stays. */
export type Freshness =
  | { s: 'idle' }
  | { s: 'fetching'; reason: 'auto' | 'manual' }
  | { s: 'answered'; fetch: DocsRefreshFetch; at: number }
  | { s: 'soon'; retryAt: number }
  | { s: 'stale-lock'; ref: string | null }
  | { s: 'refresh-failed'; answer: DocsNotOk }
  | { s: 'relist-failed'; answer: DocsNotOk };

const NUL = '\u0000';

/** A tree slot's key: the project and the ref as the page names it, never the path (spec 4.3), so every page of
 *  one (project, ref) shares one listing and two refs of one project are two slots. */
export function treeKey(project: string, ref: DocsRefSpec | null): string {
  return project + NUL + (ref === null ? '' : docsRefText(ref));
}

function findEntry(tree: DocsTreeOk, section: DocPin['section'], path: string): DocsEntry | undefined {
  return tree.entries.find((e) => e.section === section && e.path === path);
}

/** A file body's key (spec 4.3 item 2). A committed body is keyed by its blob (and its place, since the class comes
 *  from the path), so a file unchanged across a moving branch is not downloaded again; a committed pin whose entry
 *  is not committed in `tree` falls back to the exact commit. A draft is keyed by every field of its pin, and the
 *  body of a version page (`version`) by its pin's commit, which the listing's moving cannot change. */
export function fileKey(pin: DocPin, tree: DocsTreeOk, version: boolean): string {
  if (pin.kind === 'draft') {
    return ['draft', pin.branch, pin.head, pin.section, pin.path, pin.fp].join(NUL);
  }
  // A version page's body is keyed by its pin's commit: the listing's blob is the tip's, and the listing can move under it.
  if (version) return ['commit', pin.commit, pin.section, pin.path].join(NUL);
  const blob = findEntry(tree, pin.section, pin.path)?.committed?.blob;
  return blob === undefined
    ? ['commit', pin.commit, pin.section, pin.path].join(NUL)
    : ['blob', blob, pin.section, pin.path].join(NUL);
}

/** The pin the tree implies for the page's leaf (spec 4.3 item 5; pure). Null has one meaning: the page opens no
 *  file in this tree (not a leaf page, no such entry, or `entryView` opens nothing for it). The default view
 *  (`page.ref === null`) never opens a draft; `view=committed` opens the committed side of a draft row, or nothing
 *  when there is none. A version page (`at`) opens the committed bytes at `at`, or nothing. */
export function pinFor(tree: DocsTreeOk, page: DocsPageLocation): DocListPin | null {
  if (page.kind !== 'path' || page.dirSlash) return null;
  const entry = findEntry(tree, page.section, page.path);
  if (entry === undefined) return null;
  // The version view (rich-docs spec G6; refinement (p)): the committed bytes at `at`, for a doc the served listing holds
  // as a committed file. Never a draft: a version is a commit.
  if (page.at !== null) {
    const kind = entry.committed?.kind;
    return kind === 'file' || kind === 'exec'
      ? { kind: 'committed', commit: page.at, servedRef: tree.ref.served, section: page.section, path: page.path }
      : null;
  }
  const view = entryView(entry, tree.drafts, page.ref === null ? 'default' : 'ref');
  if (view.opens === 'none') return null;
  const committed: DocPin = {
    kind: 'committed', commit: tree.ref.commit, servedRef: tree.ref.served, section: page.section, path: page.path,
  };
  if (view.opens === 'committed') return committed;
  if (page.view === 'committed') return view.offersCommitted ? committed : null;
  const drafts = tree.drafts;
  const fp = entry.draft?.fp;
  // entryView opens a draft only for an admitted holder's regular file, with a fingerprint or (X2 P1) a stat pin.
  if (drafts.state !== 'holder' || fp === undefined) {
    throw new Error('pinFor: a draft opened with no holder');
  }
  const where = { kind: 'draft', branch: drafts.branch, head: drafts.worktree.head, section: page.section, path: page.path } as const;
  if (fp !== null) return { ...where, fp };
  // X2 P1 (spec 4.3): a draft the listing could not fingerprint is pinned by its size and modified time until its
  // prepare answers; never a throw (the carry from X2's review): the leaf reads it by range.
  if (view.pin?.kind === 'stat') return { ...where, fp: null, stat: { size: view.pin.size, mtimeNs: view.pin.mtimeNs } };
  throw new Error('pinFor: a draft opened with neither a fingerprint nor a stat pin');
}

/** What `DocsVisit.rangeFailed` answers a failed range read (see there). */
export type RangeStale = 'relist' | 'changing' | 'other';

/** What a finished range read tells the visit (`DocsVisit.rangeRead`): the read's identity (`rangeReadKey` of its target: the
 *  project, the place, the range pin and the size, so a moved listing pin over the same bytes is the same read), the snapshot's
 *  digest of the bytes it gave, when its last frame was checked (Date.now()) and, for a class with a text view, the bytes themselves
 *  (`RangeOpened.bytes`; the visit never decodes them). `bytes` absent has one meaning: this read's text is never compared, because
 *  its class has no text view (`rangeHasTextView`), so the leaf handed none (a leaf with no view stays mounted after it saves, and
 *  would otherwise keep up to 64 MiB no view can use). The leaf drops the facts when it goes (`rangeDropped`), so they are held no
 *  longer than the page that read them. */
export interface RangeReadFacts {
  readonly key: string; readonly digest: string; readonly readAt: number; readonly bytes?: Uint8Array<ArrayBuffer>;
}

/** The page's range read, as the head reads it (`DocsVisit.rangeOpened`): the OPENED pin (a stat-pinned draft's carries the
 *  snapshot's digest as `fp`, X2 P1), when the bytes were read, and the bytes themselves for a class with a text view. The head
 *  decodes them (`decodeRangeBytes`, the leaf's own, memoised per array) only for such a class (Markdown, text), after its class
 *  check. `bytes` absent has one meaning, the facts': this read's text is never compared, its class has no text view. */
export interface RangeOpened { readonly pin: DocPin; readonly readAt: number; readonly bytes?: Uint8Array<ArrayBuffer> }

/** One visit, as the Docs views read it. */
export interface DocsVisit {
  /** The current page's tree slot; null = the page names no project (the index, or a URL that did not parse). */
  readonly tree: TreeSlot | null;
  readonly file: FileSlot;
  readonly freshness: Freshness;
  /** The commit the current leaf now reads at after its pin moved to a new file key and the new read answered: the
   *  new pin's commit (committed) or the holder's HEAD (draft). A file key changes with a committed pin's blob (or,
   *  for an entry the tree lists with no blob, its commit), a draft's holder HEAD or fingerprint (so a HEAD move with
   *  the same fingerprint counts), the draft's branch, and a switch between the committed and draft sides. Null = the
   *  leaf's pin has not moved to a new file key in this visit. A same-blob move of a committed pin keeps its file key
   *  and sets nothing. */
  readonly updatedTo: string | null;
  /** A fragment to scroll to once the body renders; null = nothing to scroll to. It belongs to ONE page (a leaf's
   *  project, ref, section and path): it reads `null` on any other page, and leaves the visit when the page changes. */
  readonly pendingFragment: string | null;
  /** GET the current tree again now: Retry on a failed slot, Re-list on an ok one. A no-op while one is in flight. */
  retryTree(): void;
  /** Read the current leaf again: after `changing`, re-list first; after any other failure, read again. */
  retryFile(): void;
  /** A range read of the current leaf was refused with `word`. The one owner of the automatic re-list for a read that
   *  went by range, beside the file route's (`relist`: the word asked for it and the visit just took the page's one
   *  re-list, so the leaf waits for the new pin; `changing`: it asked and the re-list is spent, so the leaf says the
   *  listing changed and offers Read it through `rangeRetry`; `other`: not a re-list word, or a version page). On
   *  `relist` the read waits as a file read does: the re-list that STARTS after this call and answers moves
   *  `rangeRelists`, whatever pin it gives. A hand-built visit in a test takes the stub of `docsFixtures.ts`. */
  rangeFailed(word: DocsFailure): RangeStale;
  /** A range read of the current leaf gave its bytes: re-arms the page's one automatic re-list, as an ok file read does, and keeps
   *  its `facts` for this page (`rangeOpened`). */
  rangeRead(facts: RangeReadFacts): void;
  /** A range read of the page starts, its leaf opens, or its leaf goes: what an earlier read gave is no longer shown, so it is
   *  dropped (a read that is cancelled or fails then leaves none, and the bytes are held no longer than the leaf). */
  rangeDropped(): void;
  /** What the range read of the page now open gave, once it finished; `null` has one meaning: no finished read stands for these
   *  bytes (nothing read yet, one in progress, cancelled or failed; another page; or other bytes), or the file slot is neither
   *  `stat-pinned` nor `too-large`. Export and the truth line's "as read at" read it: Export reads its bytes too (a class with a
   *  text view hands them, `rangeHasTextView`), and the truth line asks for no bytes. */
  readonly rangeOpened: RangeOpened | null;
  /** Read it after a spent re-list: re-lists again and waits for it as `rangeFailed` does, taking no one-shot. */
  rangeRetry(): void;
  /** How many re-lists of this page's listing served a range read that waited for one: a leaf that waits restarts when
   *  it moves, with the pin it was given or an identical one (a worktree that moved and came back). */
  readonly rangeRelists: number;
  /** Whether a range read of this page waits for a re-list now (`rangeFailed` took one that has not answered): a leaf that
   *  mounts meanwhile holds the stale pin, so it waits for `rangeRelists` to move instead of reading it. */
  readonly rangeWaiting: boolean;
  /** The freshness chip's tap: one manual POST, only while the tree slot is ok and no POST is in flight. */
  refreshManual(): void;
  /** `unresolved-ref`'s Fetch from origin: one manual POST, only while the slot holds that word. */
  fetchFromOrigin(): void;
  /** Hand the visit a fragment for the page named by `forHref` (a cross-doc link's in-app URL, which the link is about
   *  to navigate to), or, with no `forHref`, for the page open now (a direct load's `location.hash`). `null` clears. */
  setFragment(fragment: string | null, forHref?: string): void;
}

type Target = { readonly project: string; readonly ref: DocsRefSpec | null };
/** `relistAfter`: null = the read waits for no re-list; a number = it does, and is the request number in force when the
 *  word landed, so only a GET numbered above it (one that STARTED after the word) can release it. */
type FileEntry = {
  slot: Exclude<FileSlot, { s: 'none' } | { s: 'too-large' } | { s: 'stat-pinned' }>; treeKey: string; relistAfter: number | null;
};
type Wanted =
  | { kind: 'none' }
  | { kind: 'too-large'; slot: FileSlot }
  | { kind: 'stat-pinned'; slot: FileSlot }
  | { kind: 'read'; target: Target; tKey: string; fKey: string; leaf: string; pin: DocPin; version: boolean };

interface Store {
  alive: boolean;
  readonly targets: Map<string, Target>;
  readonly trees: Map<string, TreeSlot>;
  readonly treeInflight: Set<string>;
  readonly refreshInflight: Set<string>;
  readonly freshness: Map<string, Freshness>;
  readonly files: Map<string, FileEntry>;
  /** Per leaf (tree key, section, path, view, at): the file key last shown `ok`. */
  readonly shown: Map<string, string>;
  readonly updatedTo: Map<string, string>;
  readonly timers: Set<ReturnType<typeof setTimeout>>;
  /** The pending automatic refresh retry per tree key: a POST of any kind for the key ends it. */
  readonly refreshTimers: Map<string, ReturnType<typeof setTimeout>>;
  /** The in-flight file reads, each with the file key whose entry it is the single-flight mark of. */
  readonly aborts: Map<AbortController, string>;
  /** The last request number handed out (a GET takes one when it STARTS, a POST when its answer ARRIVES), and per tree key the number
   *  of the answer that last set the slot: an older answer landing later is not applied. */
  seq: number;
  readonly slotSeq: Map<string, number>;
  /** Per page (`relistPageKey`): a range read waiting for the re-list that starts after its failure, as a file entry's
   *  `relistAfter` does; and the count of re-lists that served such a read (`DocsVisit.rangeRelists`). */
  readonly rangeWaits: Map<string, { readonly treeKey: string; readonly relistAfter: number }>;
  readonly rangeRelists: Map<string, number>;
  /** The last finished range read (`rangeRead`'s facts) and the page (`relistPageKey`) it was made for: one at a time, so a
   *  read of another page replaces it, a read starting or its leaf going drops it (`rangeDropped`), and it shows only while the
   *  page's file slot names the same read (same `rangeReadKey`). */
  ranged: { readonly page: string; readonly facts: RangeReadFacts } | null;
}

function newStore(): Store {
  return {
    alive: false, targets: new Map(), trees: new Map(), treeInflight: new Set(), refreshInflight: new Set(),
    freshness: new Map(), files: new Map(), shown: new Map(), updatedTo: new Map(),
    timers: new Set(), refreshTimers: new Map(), aborts: new Map(), seq: 0, slotSeq: new Map(),
    rangeWaits: new Map(), rangeRelists: new Map(), ranged: null,
  };
}

function targetOf(page: DocsPageLocation | null): Target | null {
  if (page === null || page.kind === 'index') return null;
  return { project: page.project, ref: page.ref };
}

/** Spec 2 row 60's PWA half (refinement (m)): a `refs/heads/` view never auto-POSTs, whatever `refreshDue` says. */
function isLocalHeadsRef(ref: DocsRefSpec | null): boolean {
  return ref !== null && ref.kind === 'qualified' && ref.ref.startsWith('refs/heads/');
}

/** A failed listing can fetch only a named branch on origin, not a local-only or tag view. */
export function canFetchUnresolvedRef(ref: DocsRefSpec | null): boolean {
  return ref !== null && (ref.kind === 'bare' || (isDocsQualifiedRef(ref.ref) && !isLocalHeadsRef(ref)));
}

/** The compatibility spelling `origin/b` can serve the exact tracking ref for `b`. Use that answer for both kinds
 * of refresh, but keep the visit keyed by the URL. A literal local branch named `origin/b` is still a bare branch. */
function refreshRef(ref: DocsRefSpec | null, slot: TreeSlot | undefined): string | null {
  if (ref === null) return null;
  const served = slot?.s === 'ok' ? slot.answer.tree.ref : null;
  return ref.kind === 'bare' && ref.name.startsWith('origin/') && served?.via === 'qualified' && served.side === 'origin'
    ? served.served : docsRefText(ref);
}

function autoRetryId(scope: string, key: string, word: string): string {
  return [scope, key, word].join(NUL);
}

/** The page the one automatic re-list belongs to: tree key, section, path. It is never a file key, which carries a
 *  fingerprint or a stat pin that can move on every listing (a per-key one-shot would then re-list without end). */
function relistPageKey(tKey: string, section: string, path: string): string {
  return [tKey, section, path].join(NUL);
}

/** Whether a failed read's word asks for the one automatic re-list: a word that means the listing moved, off a version
 *  page (a version's commit is the URL's own, so no re-list can change its answer). The file route and the range read
 *  both ask it. */
function relistsOn(word: DocsFailure, version: boolean): boolean {
  return DOCS_RELIST_WORDS.has(word) && !version;
}

/** Whether two pins name the same bytes: every field equal; a committed pin never equals a draft pin. Share compares a
 *  leaf's opened pin with `pinFor`'s answer through it (spec 4.16). */
export function samePin(a: DocListPin, b: DocListPin): boolean {
  if (a.kind === 'committed' && b.kind === 'committed') {
    return a.commit === b.commit && a.servedRef === b.servedRef && a.section === b.section && a.path === b.path;
  }
  if (a.kind === 'draft' && b.kind === 'draft') {
    const place = a.branch === b.branch && a.head === b.head && a.section === b.section && a.path === b.path;
    // X2 P1: a stat-pinned draft's listing pin (`fp: null`) is the same bytes as the pin it opened at, which carries the
    // snapshot's digest as `fp` and the same stat; two pins that both name a digest compare by it.
    if (a.fp === null || b.fp === null) {
      return place && a.stat !== undefined && b.stat !== undefined
        && a.stat.size === b.stat.size && a.stat.mtimeNs === b.stat.mtimeNs;
    }
    return place && a.fp === b.fp;
  }
  return false;
}

function wantedFile(slot: TreeSlot | null, page: DocsPageLocation | null, target: Target | null): Wanted {
  if (slot?.s !== 'ok' || page?.kind !== 'path' || target === null) return { kind: 'none' };
  const tree = slot.answer.tree;
  const pin = pinFor(tree, page);
  if (pin === null || contentClass(page.path) === 'raster') return { kind: 'none' };
  const entry = findEntry(tree, page.section, page.path);
  // A version's size is not the listing's (the listing is the served commit's): the class cap is ccd's answer there.
  const size = page.at !== null ? undefined : pin.kind === 'draft' ? entry?.draft?.size : entry?.committed?.size;
  const cap = DOCS_CLASS_CAP[contentClass(page.path)];
  if (typeof size === 'number' && size > cap) return { kind: 'too-large', slot: { s: 'too-large', pin, size, cap } };
  if (pin.kind === 'draft' && pin.fp === null) return { kind: 'stat-pinned', slot: { s: 'stat-pinned', pin, size: pin.stat.size } };
  if (contentClass(page.path) === 'other') return { kind: 'none' };
  const tKey = treeKey(target.project, target.ref);
  const leaf = [tKey, page.section, page.path, page.view, page.at ?? ''].join(NUL);
  return { kind: 'read', target, tKey, fKey: fileKey(pin, tree, page.at !== null), leaf, pin, version: page.at !== null };
}

/** The page a pending fragment is meant for: a leaf's project, ref, section and path, never its view, slash or frame
 *  (a link drops the view, and a canonical fix moves the slash, without changing the page); its version, yes. Null: a
 *  page that holds no body to scroll in (the index, a project, a section, a directory, or a URL that did not parse). */
function fragmentKey(page: DocsPageLocation | null): string | null {
  if (page === null || page.kind !== 'path') return null;
  return [treeKey(page.project, page.ref), page.section, page.path, page.at ?? ''].join(NUL);
}

/** `fragmentKey` of the page an in-app URL (`/docs/...` plus an optional `?search`) names; null if it names none. */
function fragmentKeyOfHref(href: string): string | null {
  const q = href.indexOf('?');
  const parsed = parseDocsPage(q < 0 ? href : href.slice(0, q), q < 0 ? '' : href.slice(q));
  // An outside folder's page holds no pending fragment (X2 P2.4: it is read by its own page, not this visit).
  return parsed.ok && !isDocsFolderLocation(parsed.loc) ? fragmentKey(parsed.loc) : null;
}

/** The commit a pin reads at: a committed pin's commit, a draft pin's holder HEAD. */
export function pinCommit(pin: DocListPin): string {
  return pin.kind === 'committed' ? pin.commit : pin.head;
}

/** The visit for `page` (null = a URL that failed to parse: no request). `loaders` may change identity between
 *  renders; the newest is used for every later request. */
export function useDocsVisit(page: DocsPageLocation | null, loaders: DocsLoaders): DocsVisit {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const loadersRef = useRef(loaders);
  loadersRef.current = loaders;
  const pageRef = useRef(page);
  pageRef.current = page;
  // A fragment is stored WITH the page it was meant for, so it is spent on that page or on none (refinement (o)).
  const [held, setHeld] = useState<{ readonly fragment: string; readonly key: string } | null>(null);
  const pageKey = fragmentKey(page);
  const setFragment = useCallback((fragment: string | null, forHref?: string): void => {
    const key = forHref === undefined ? fragmentKey(pageRef.current) : fragmentKeyOfHref(forHref);
    setHeld(fragment === null || key === null ? null : { fragment, key });
  }, []);
  // Any page change drops a fragment meant for another page: it was either spent, or it will never be.
  useEffect(() => {
    setHeld((h) => (h !== null && h.key !== pageKey ? null : h));
  }, [pageKey]);
  const pendingFragment = held !== null && held.key === pageKey ? held.fragment : null;
  // Spec 4.3 items 3 and 4: one Set each, per mount. A key is added BEFORE its POST, synchronously.
  const autoRefreshed = useRef(new Set<string>());
  const autoRetried = useRef(new Set<string>());
  const storeRef = useRef<Store | null>(null);
  storeRef.current ??= newStore();
  const st = storeRef.current;

  const changed = (): void => {
    if (st.alive) bump();
  };
  const later = (ms: number, fn: () => void): ReturnType<typeof setTimeout> => {
    const t = setTimeout(() => {
      st.timers.delete(t);
      fn();
    }, ms);
    st.timers.add(t);
    return t;
  };
  /** True while `key` is the tree key of the page now open: a retry for a page the user left is not made. */
  const isCurrentKey = (key: string): boolean => {
    const now = targetOf(pageRef.current);
    return now !== null && treeKey(now.project, now.ref) === key;
  };
  /** A request's number: a GET takes it when it starts, a refresh POST when its answer arrives. */
  const nextSeq = (): number => {
    st.seq += 1;
    return st.seq;
  };
  /** Whether an answer to the request numbered `seq` is at least as new as the answer that last set `key`'s slot. */
  const isNewest = (key: string, seq: number): boolean => seq >= (st.slotSeq.get(key) ?? 0);
  /** One automatic retry per (request kind, key, word) for the whole visit; true when this call takes it. A re-list
   *  word takes the kind `relist` with the page as its key and no word: the four words say one thing, the listing moved. */
  const takeAutoRetry = (scope: string, key: string, word: string): boolean => {
    const id = autoRetryId(scope, key, word);
    if (autoRetried.current.has(id)) return false;
    autoRetried.current.add(id);
    return true;
  };

  const hasRelistWaiters = (tKey: string): boolean => {
    for (const e of st.files.values()) if (e.relistAfter !== null && e.treeKey === tKey) return true;
    for (const w of st.rangeWaits.values()) if (w.treeKey === tKey) return true;
    return false;
  };

  /** Drop every file entry that waited for `tKey`'s re-list and whose word landed before the request numbered `seq`
   *  started, so the next render reads its leaf again; a range read that waited is released the same way, by moving its
   *  page's counter (`rangeRelists`). A GET that started before the word is not the re-list. */
  const releaseRelistWaiters = (tKey: string, seq: number): void => {
    for (const [fKey, e] of st.files) {
      if (e.relistAfter !== null && e.relistAfter < seq && e.treeKey === tKey) st.files.delete(fKey);
    }
    releaseRangeWaiters(tKey, seq);
  };

  /** Release the range reads that waited for `tKey`'s re-list and whose word landed before the request numbered `seq`
   *  started (a listing that FAILED releases them all: `Infinity`, so the leaf reads again and says "changing").
   *  A save is never carried across: it answers its own tap, in the leaf that took it. */
  const releaseRangeWaiters = (tKey: string, seq: number): void => {
    for (const [pk, w] of st.rangeWaits) {
      if (w.relistAfter < seq && w.treeKey === tKey) {
        st.rangeWaits.delete(pk);
        st.rangeRelists.set(pk, (st.rangeRelists.get(pk) ?? 0) + 1);
      }
    }
  };

  /** A range read waits for a re-list that starts after now (the file route's `relistAfter`), whatever pin the new listing
   *  gives: a same-pin answer is released too. */
  const awaitRelist = (t: Target, pk: string): void => {
    st.rangeWaits.set(pk, { treeKey: treeKey(t.project, t.ref), relistAfter: st.seq });
    listTree(t);
  };

  const setTreeOk = (key: string, seq: number, answer: DocsTreeResponse): void => {
    st.slotSeq.set(key, seq);
    st.trees.set(key, { s: 'ok', answer, receivedAt: Date.now() });
    if (st.freshness.get(key)?.s === 'relist-failed') st.freshness.set(key, { s: 'idle' });
  };

  const refresh = (target: Target, reason: 'auto' | 'manual'): void => {
    const key = treeKey(target.project, target.ref);
    if (st.refreshInflight.has(key)) return;
    // A POST now answers whatever a pending automatic retry was waiting to ask.
    const pending = st.refreshTimers.get(key);
    if (pending !== undefined) {
      clearTimeout(pending);
      st.timers.delete(pending);
      st.refreshTimers.delete(key);
    }
    st.refreshInflight.add(key);
    const before = st.freshness.get(key);
    st.freshness.set(key, { s: 'fetching', reason });
    const body = { ref: refreshRef(target.ref, st.trees.get(key)), reason };
    void loadersRef.current.refresh(target.project, body).then((a) => {
      st.refreshInflight.delete(key);
      if (!st.alive) {
        // The answer is dropped, so the chip must not stay `fetching` for a screen shown again: it goes back to what it
        // showed before this POST (the default when it showed nothing).
        if (st.freshness.get(key)?.s === 'fetching') {
          if (before === undefined) st.freshness.delete(key);
          else st.freshness.set(key, before);
        }
        return;
      }
      // Numbered when it ARRIVES: the route read its tree after its fetch, so it is newer than any GET that
      // started before this answer, however early the POST began.
      applyRefresh(target, key, reason, nextSeq(), a);
      changed();
    }, (err: unknown) => {
      // The mark is the single-flight guard: a loader that rejects must not leave the key pinned for good.
      st.refreshInflight.delete(key);
      throw err;
    });
  };

  /** An automatic refresh retry for `key`: ended by any later POST for the key, skipped once the page has left it. */
  const retryRefreshLater = (target: Target, key: string, reason: 'auto' | 'manual', ms: number): void => {
    const t = later(ms, () => {
      st.refreshTimers.delete(key);
      if (isCurrentKey(key)) refresh(target, reason);
    });
    st.refreshTimers.set(key, t);
  };

  const applyRefresh = (target: Target, key: string, reason: 'auto' | 'manual', seq: number, a: DocsRefreshLoaderAnswer): void => {
    const now = Date.now();
    if (a.s !== 'ok') {
      st.freshness.set(key, { s: 'refresh-failed', answer: a });
      if (a.s === 'failed') {
        const plan = docsRetryPlan(a.body);
        if (plan.kind === 'auto' && takeAutoRetry('refresh', key, a.body.failure)) {
          retryRefreshLater(target, key, reason, plan.afterMs);
        }
      }
      return;
    }
    const { fetch, tree } = a.value;
    if (fetch.state === 'failed') {
      // A fetch failure changes only the chip (spec 4.3): the listing it came with is the one already held.
      const body = fetch.failure;
      const plan = docsRetryPlan(body);
      let fresh: Freshness = { s: 'answered', fetch, at: now };
      if (plan.kind === 'auto' && takeAutoRetry('refresh', key, body.failure)) {
        retryRefreshLater(target, key, reason, plan.afterMs);
        if (body.failure === 'fetch-too-soon') fresh = { s: 'soon', retryAt: now + plan.afterMs };
      } else if (body.failure === 'ref-locked' && plan.kind === 'none') {
        fresh = { s: 'stale-lock', ref: typeof body.ref === 'string' ? body.ref : null };
      }
      st.freshness.set(key, fresh);
      return;
    }
    // This answer's number was taken on arrival, so it is newer than every number the slot holds: no order check.
    if (tree.ok) {
      // It frees no read waiting for a re-list: the POST may have started before that read's word, and its route may
      // have read the tree before the move. Only a GET started after the word releases such a read (applyTreeGet).
      setTreeOk(key, seq, tree);
      st.freshness.set(key, { s: 'answered', fetch, at: now });
    } else if (st.trees.get(key)?.s === 'ok') {
      st.freshness.set(key, { s: 'relist-failed', answer: { s: 'failed', body: tree } });
    } else {
      const failed: TreeSlot = { s: 'failed', body: tree };
      st.slotSeq.set(key, seq);
      st.trees.set(key, failed);
      st.freshness.set(key, { s: 'answered', fetch, at: now });
      retryTreeLater(target, key, failed);
    }
  };

  /** The one automatic re-GET of a failed tree slot, by its word's plan (spec 4.7): a failure that came as a GET's
   *  answer and one carried in a refresh answer both take it. It acts only on the slot it was set for. */
  const retryTreeLater = (target: Target, key: string, a: TreeSlot): void => {
    if (a.s !== 'failed') return;
    const plan = docsRetryPlan(a.body);
    if (plan.kind === 'auto' && takeAutoRetry('tree', key, a.body.failure)) {
      later(plan.afterMs, () => {
        // Only the failed slot this timer was set for: a Retry since then has put another in its place.
        if (st.trees.get(key) === a && isCurrentKey(key)) listTree(target);
      });
    }
  };

  const listTree = (target: Target): void => {
    const key = treeKey(target.project, target.ref);
    if (st.treeInflight.has(key)) return;
    st.treeInflight.add(key);
    st.targets.set(key, target);
    // A held listing stays on screen through its re-list; anything else shows loading.
    if (st.trees.get(key)?.s !== 'ok') st.trees.set(key, { s: 'loading' });
    const seq = nextSeq();
    void loadersRef.current.tree(target.project, target.ref).then((a) => {
      st.treeInflight.delete(key);
      if (!st.alive) return;
      applyTreeGet(target, key, seq, a);
      changed();
    }, (err: unknown) => {
      st.treeInflight.delete(key);
      // A listing that failed serves no waiting range read: release them as a failure, so no leaf waits for good (an
      // unmounted visit has no leaf, as on the success path).
      if (st.alive) {
        releaseRangeWaiters(key, Number.POSITIVE_INFINITY);
        changed();
      }
      throw err;
    });
  };

  const applyTreeGet = (target: Target, key: string, seq: number, a: DocsTreeAnswer): void => {
    // A GET started before the answer that last set the slot says what the listing was, not what it is: it is not
    // applied and releases no read waiting for a re-list.
    if (isNewest(key, seq)) {
      // A newer answer is applied as usual, but frees only the reads whose word landed before this GET started.
      releaseRelistWaiters(key, seq);
      applyTreeAnswer(target, key, seq, a);
    }
    // A read still waiting was not served by this GET (stale, or started before its word), and no other GET is in
    // flight for the key (this was its one): the re-list it waits for is one that starts now, and releases it.
    if (hasRelistWaiters(key)) listTree(target);
  };

  const applyTreeAnswer = (target: Target, key: string, seq: number, a: DocsTreeAnswer): void => {
    const relisted = st.trees.get(key)?.s === 'ok';
    if (a.s === 'ok') {
      setTreeOk(key, seq, a.value);
      // Auto-refresh (spec 4.3): when the slot BECOMES ok (a re-list of a held listing is a GET only, M4.A3), once
      // per key per visit, and never on a refs/heads/ view (refinement (m)).
      if (!relisted && a.value.refreshDue && !isLocalHeadsRef(target.ref) && !autoRefreshed.current.has(key)) {
        autoRefreshed.current.add(key);
        refresh(target, 'auto');
      }
      return;
    }
    if (relisted && a.s !== 'auth') {
      st.freshness.set(key, { s: 'relist-failed', answer: a });
      return;
    }
    st.slotSeq.set(key, seq);
    st.trees.set(key, a);
    retryTreeLater(target, key, a);
  };

  const readFile = (w: Extract<Wanted, { kind: 'read' }>): void => {
    const { fKey, tKey, pin } = w;
    // The entry is the single-flight mark: the effect starts a read only for a key with no entry.
    st.files.set(fKey, { slot: { s: 'loading', pin }, treeKey: tKey, relistAfter: null });
    const ctl = new AbortController();
    st.aborts.set(ctl, fKey);
    void loadersRef.current.file(w.target.project, pin, ctl.signal).then((a) => {
      st.aborts.delete(ctl);
      if (!st.alive) return;
      applyFile(w, a);
      changed();
    }, (err: unknown) => {
      st.aborts.delete(ctl);
      if (ctl.signal.aborted) return;
      throw err;
    });
  };

  const applyFile = (w: Extract<Wanted, { kind: 'read' }>, a: DocsFileAnswer): void => {
    const { fKey, tKey, pin } = w;
    const put = (slot: FileEntry['slot'], relistAfter: number | null = null): FileEntry => {
      const e: FileEntry = { slot, treeKey: tKey, relistAfter };
      st.files.set(fKey, e);
      return e;
    };
    // The one automatic re-list belongs to the PAGE (tree key, section, path), never to the file key: a draft's key
    // carries its fingerprint, which can move on every listing, and a per-key one-shot would then re-list without end.
    // A body that reads ok re-arms it for the page's next move; a manual Retry does not, since it re-lists itself.
    const page = relistPageKey(tKey, pin.section, pin.path);
    if (a.s === 'ok') {
      autoRetried.current.delete(autoRetryId('relist', page, ''));
      put({ s: 'ok', pin, answer: a.value, receivedAt: Date.now() });
      return;
    }
    if (a.s !== 'failed') {
      put({ ...a, pin });
      return;
    }
    const word = a.body.failure;
    // A version's commit is the URL's, so a word that would mean "the listing moved" is that commit's own answer: no
    // re-list can change it (refinement (p)).
    if (relistsOn(word, w.version)) {
      // Spec 4.3 item 1: the listing moved under the read. Re-list once automatically, then "changing, Retry".
      if (takeAutoRetry('relist', page, '')) {
        put({ s: 'loading', pin }, st.seq);
        listTree(w.target);
      } else {
        put({ s: 'changing', pin, word });
      }
      return;
    }
    const failed = put({ s: 'failed', pin, body: a.body });
    // A version's re-list word is that commit's own answer (refinement (p)): reading it again cannot change it either.
    if (w.version && DOCS_RELIST_WORDS.has(word)) return;
    const plan = docsRetryPlan(a.body);
    if (plan.kind === 'auto' && takeAutoRetry('file', fKey, word)) {
      later(plan.afterMs, () => {
        // Only the failed entry this timer was set for: a Retry since then has put another in its place.
        if (st.files.get(fKey) !== failed) return;
        st.files.delete(fKey);
        changed();
      });
    }
  };

  // The mount: sign-in re-fetches, a return to the tab re-lists a stale listing, and unmount ends every timer and
  // read. StrictMode runs this twice; nothing here starts a request, so the second pass changes nothing.
  useEffect(() => {
    st.alive = true;
    const unsubscribe = onAuthRegained(() => {
      for (const [key, slot] of st.trees) {
        const target = st.targets.get(key);
        if (slot.s === 'auth' && target !== undefined) listTree(target);
      }
      for (const [fKey, e] of st.files) if (e.slot.s === 'auth') st.files.delete(fKey);
      // A refresh that answered 401 failed for want of the sign-in that is back: its chip goes, but the POST is not
      // made again (spec 4.3 item 3: once per open), so the next one is the user's tap.
      for (const [key, f] of st.freshness) {
        if (f.s === 'refresh-failed' && f.answer.s === 'auth') st.freshness.set(key, { s: 'idle' });
      }
      changed();
    });
    const onVisibility = (): void => {
      if (document.visibilityState !== 'visible') return;
      const target = targetOf(pageRef.current);
      if (target === null) return;
      const slot = st.trees.get(treeKey(target.project, target.ref));
      // A GET, never a POST (spec 4.3, M4.A3).
      if (slot?.s === 'ok' && Date.now() - slot.receivedAt > DOCS_STALE_MS) listTree(target);
    };
    const stopVisible = onPageVisible(onVisibility);
    return () => {
      st.alive = false;
      unsubscribe();
      stopVisible();
      for (const t of st.timers) clearTimeout(t);
      st.timers.clear();
      for (const [c, fKey] of st.aborts) {
        c.abort();
        // The aborted read's answer is dropped, so its mark must go: the next effect pass reads again.
        if (st.files.get(fKey)?.slot.s === 'loading') st.files.delete(fKey);
      }
      st.aborts.clear();
      st.refreshTimers.clear();
      // A first GET still in flight is orphaned (its answer is dropped while not alive): its `loading` slot goes, so
      // the next effect pass lists again instead of waiting for ever on an answer that will not be read.
      for (const key of st.treeInflight) if (st.trees.get(key)?.s === 'loading') st.trees.delete(key);
    };
    // `st` is this mount's store: one object for the hook's life, so this runs once per mount (twice under
    // StrictMode, whose second pass finds nothing to start).
  }, [st]);

  const target = targetOf(page);
  const tKey = target === null ? null : treeKey(target.project, target.ref);
  const tree: TreeSlot | null = tKey === null ? null : (st.trees.get(tKey) ?? { s: 'loading' });
  const wanted = wantedFile(tree, page, target);

  // Start what this page needs and settle what it shows. Runs after every commit; every start is guarded.
  useEffect(() => {
    if (target !== null && tKey !== null && !st.trees.has(tKey)) listTree(target);
    if (wanted.kind !== 'read') return;
    const e = st.files.get(wanted.fKey);
    if (e === undefined) {
      readFile(wanted);
      return;
    }
    if (e.slot.s !== 'ok') return;
    let dirty = false;
    if (!samePin(e.slot.pin, wanted.pin)) {
      // The same blob at a newer commit: the bytes held are the bytes at the new pin.
      st.files.set(wanted.fKey, { ...e, slot: { ...e.slot, pin: wanted.pin } });
      dirty = true;
    }
    const prev = st.shown.get(wanted.leaf);
    if (prev !== wanted.fKey) {
      st.shown.set(wanted.leaf, wanted.fKey);
      // Every move of the pin to a new file key is an update, a draft whose fingerprint alone moved included: it names
      // the new pin's commit, the holder's HEAD for a draft.
      if (prev !== undefined) {
        st.updatedTo.set(wanted.leaf, pinCommit(wanted.pin));
        dirty = true;
      }
    }
    if (dirty) changed();
  });

  let file: FileSlot = { s: 'none' };
  let updatedTo: string | null = null;
  if (wanted.kind === 'too-large' || wanted.kind === 'stat-pinned') file = wanted.slot;
  if (wanted.kind === 'read') {
    updatedTo = st.updatedTo.get(wanted.leaf) ?? null;
    const e = st.files.get(wanted.fKey);
    if (e !== undefined && e.slot.s !== 'loading') {
      file = e.slot;
    } else {
      // While the new pin's read is in flight, the leaf keeps the body it showed (spec 4.3: "keeping scroll").
      const prev = st.shown.get(wanted.leaf);
      const held = prev === undefined || prev === wanted.fKey ? undefined : st.files.get(prev);
      file = held?.slot.s === 'ok' ? held.slot : { s: 'loading', pin: wanted.pin };
    }
  }
  const freshness: Freshness = tKey === null ? { s: 'idle' } : (st.freshness.get(tKey) ?? { s: 'idle' });
  // The range read of THIS page, matched on the read's own identity (`rangeReadKey`: the project, the place, the range pin and the
  // size), never on a listing pin: a re-list that moves the commit or the worktree's head but leaves the bytes alone keeps the
  // read, and the opened pin is built from the CURRENT listing pin and the digest. A read of another page, or of other bytes (a
  // moved blob, a new stat), is not the page's.
  const ranged = st.ranged;
  let rangeOpened: RangeOpened | null = null;
  if (ranged !== null && tKey !== null && page?.kind === 'path' && tree?.s === 'ok'
    && ranged.page === relistPageKey(tKey, page.section, page.path) && (file.s === 'stat-pinned' || file.s === 'too-large')) {
    const entry = findEntry(tree.answer.tree, file.pin.section, file.pin.path);
    const range = entry === undefined ? null : rangePinOf(file.pin, entry);
    if (range !== null && rangeReadKey({ project: page.project, pin: file.pin, range, size: file.size }) === ranged.facts.key) {
      const opened = { pin: openedRangePin(file.pin, ranged.facts.digest), readAt: ranged.facts.readAt };
      rangeOpened = ranged.facts.bytes === undefined ? opened : { ...opened, bytes: ranged.facts.bytes };
    }
  }

  return {
    tree,
    file,
    freshness,
    updatedTo,
    pendingFragment,
    rangeRelists: tKey === null || page?.kind !== 'path' ? 0 : st.rangeRelists.get(relistPageKey(tKey, page.section, page.path)) ?? 0,
    rangeWaiting: tKey !== null && page?.kind === 'path' && st.rangeWaits.has(relistPageKey(tKey, page.section, page.path)),
    rangeOpened,
    retryTree: () => {
      const t = targetOf(pageRef.current);
      if (t === null) return;
      listTree(t);
      changed();
    },
    retryFile: () => {
      const t = targetOf(pageRef.current);
      const slot = t === null ? undefined : st.trees.get(treeKey(t.project, t.ref));
      const w = wantedFile(slot ?? null, pageRef.current, t);
      if (w.kind !== 'read') return;
      const e = st.files.get(w.fKey);
      if (e === undefined || e.slot.s === 'ok' || e.slot.s === 'loading') return;
      if (e.slot.s === 'changing') {
        st.files.set(w.fKey, { slot: { s: 'loading', pin: w.pin }, treeKey: w.tKey, relistAfter: st.seq });
        listTree(w.target);
      } else {
        st.files.delete(w.fKey);
      }
      changed();
    },
    rangeFailed: (word) => {
      const p = pageRef.current;
      const t = targetOf(p);
      if (t === null || p?.kind !== 'path' || !relistsOn(word, p.at !== null)) return 'other';
      const pk = relistPageKey(treeKey(t.project, t.ref), p.section, p.path);
      // The same one-shot as the file route's: one automatic re-list per page, spent here too.
      if (!takeAutoRetry('relist', pk, '')) return 'changing';
      awaitRelist(t, pk);
      changed();
      return 'relist';
    },
    rangeRetry: () => {
      const p = pageRef.current;
      const t = targetOf(p);
      if (t === null || p?.kind !== 'path') return;
      awaitRelist(t, relistPageKey(treeKey(t.project, t.ref), p.section, p.path));
      changed();
    },
    rangeRead: (facts) => {
      const p = pageRef.current;
      const t = targetOf(p);
      if (t === null || p?.kind !== 'path') return;
      const pk = relistPageKey(treeKey(t.project, t.ref), p.section, p.path);
      autoRetried.current.delete(autoRetryId('relist', pk, ''));
      st.ranged = { page: pk, facts };
      changed();
    },
    rangeDropped: () => {
      if (st.ranged === null) return;
      st.ranged = null;
      changed();
    },
    refreshManual: () => {
      const t = targetOf(pageRef.current);
      if (t === null || st.trees.get(treeKey(t.project, t.ref))?.s !== 'ok') return;
      refresh(t, 'manual');
      changed();
    },
    fetchFromOrigin: () => {
      const t = targetOf(pageRef.current);
      const slot = t === null ? undefined : st.trees.get(treeKey(t.project, t.ref));
      if (t === null || slot?.s !== 'failed' || slot.body.failure !== 'unresolved-ref') return;
      refresh(t, 'manual');
      changed();
    },
    setFragment,
  };
}

// ===== W88 B6: the visit's `where` slot (spec 2026-12-02 section 2.3). It is a hook of its own beside the visit, so no hand-built
// `DocsVisit` of a test moves: the screen mounts both, and one mount is one visit for both. =====

/** One page key's where read: in flight, answered, or the answer that was not one. */
type WhereEntry = { s: 'loading' } | { s: 'ok'; answer: DocsWhereOk } | { s: 'failed'; notOk: DocsNotOk };

/** What the screen reads of the where slot. */
export interface DocsWhereSlot {
  /** The decision's input: `unasked` until an answer lands (an ask in flight is still `unasked`, so the one ask is not repeated). */
  readonly state: WhereState;
  /** The ask's failure as the loader gave it, for the line's sentence; null when the ask did not fail. */
  readonly failed: DocsNotOk | null;
  /** Ask the lookup for the open page, once per page key: a no-op when the key has an entry, the page is no path page, or the
   *  loader has no `where`. The screen calls it only when the decision says `ask`. */
  ask(): void;
  /** Retry on the line: forgets the held answer (a failed ask, or a bounded one whose line offers Retry) for the open page's
   *  key and asks again. An ask still in flight stays. */
  retry(): void;
}

/** A path page's where key: its tree key, section and path (never a view or an `at`, which the decision never asks on). */
function whereKey(page: DocsPageLocation | null): string | null {
  if (page === null || page.kind !== 'path') return null;
  return [treeKey(page.project, page.ref), page.section, page.path].join(NUL);
}

export function useDocsWhere(page: DocsPageLocation | null, loaders: Partial<DocsWhereLoader>): DocsWhereSlot {
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const loadersRef = useRef(loaders);
  loadersRef.current = loaders;
  const pageRef = useRef(page);
  pageRef.current = page;
  const entries = useRef(new Map<string, WhereEntry>());
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    // A sign-in that comes back ends the asks that were refused for want of it, as the index slot's `auth` ends: they are asked
    // again by the next render's decision. Every other failed ask keeps its mark until Retry.
    const unsubscribe = onAuthRegained(() => {
      let dropped = false;
      for (const [k, e] of entries.current) {
        if (e.s === 'failed' && e.notOk.s === 'auth') { entries.current.delete(k); dropped = true; }
      }
      if (dropped) bump();
    });
    return () => { alive.current = false; unsubscribe(); };
  }, []);
  const ask = (): void => {
    const p = pageRef.current;
    const key = whereKey(p);
    const read = loadersRef.current.where;
    if (p === null || p.kind !== 'path' || key === null || read === undefined || entries.current.has(key)) return;
    entries.current.set(key, { s: 'loading' });
    void read.call(loadersRef.current, p.project, p.section, p.path).then((a) => {
      entries.current.set(key, a.s === 'ok' ? { s: 'ok', answer: a.value.where } : { s: 'failed', notOk: a });
      if (alive.current) bump();
    }, (err: unknown) => {
      // The entry is the mark that the one ask was made: a loader that rejects ends it as an unreachable answer, never a loop.
      entries.current.set(key, { s: 'failed', notOk: { s: 'unreachable' } });
      if (alive.current) bump();
      throw err;
    });
  };
  const key = whereKey(page);
  const e = key === null ? undefined : entries.current.get(key);
  const state: WhereState = e === undefined || e.s === 'loading' ? { s: 'unasked' }
    : e.s === 'ok' ? { s: 'ok', answer: e.answer } : { s: 'failed', failure: docsWhereWord(e.notOk) };
  return {
    state,
    failed: e?.s === 'failed' ? e.notOk : null,
    ask,
    retry: () => {
      const k = whereKey(pageRef.current);
      // A failed ask, or an answer that was bounded by a comparison that did not finish (its line offers Retry); an ask in flight stays.
      const held = k === null ? undefined : entries.current.get(k);
      if (k === null || held === undefined || held.s === 'loading') return;
      entries.current.delete(k);
      ask();
      bump();
    },
  };
}
