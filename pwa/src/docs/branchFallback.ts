import type {
  DocSectionSlug, DocsFailure, DocsFolderLocation, DocsPageLocation, DocsWhereOk,
} from '../../../shared/docs';
import { DOCS_WHERE_MAX_LISTED, docsPageUrl, isDocsFolderLocation, parseDocsRef } from '../../../shared/docs';
import { defaultBranchOf, type DocsSettings } from '../../../shared/docsTracker';
import { docsLocation } from './docLinkTarget';

/** Only an unresolved configured branch falls back. A failed fetch, an explicit different ref, or a version pin does not. */
export function docsDefaultBranchFallback(
  page: DocsPageLocation, failure: DocsFailure | null, settings?: DocsSettings,
): { href: string; branch: string } | null {
  if (failure !== 'unresolved-ref' || settings === undefined || page.kind === 'index' || page.ref?.kind !== 'bare'
    || (page.kind === 'path' && page.at !== null)) return null;
  const branch = defaultBranchOf(settings, page.project);
  if (branch !== page.ref.name) return null;
  return { branch, href: docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref: null })) };
}

// ===== W88 B5: the reader's decision for a page another branch has (spec 2026-12-02 section 2.3). L1: pure, no I/O. =====

/** What the page's tree slot says, as the decision needs it (the caller measures `listsPage` with `docsPathKind`). */
export type TreeFacts =
  | { s: 'loading' }
  | { s: 'ok'; listsPage: boolean }
  | { s: 'failed'; failure: DocsFailure; resolved: boolean; hint: boolean };

/** The visit's `where` slot: not asked yet, an answer, or the failure word the ask ended in (`unsupported` included). */
export type WhereState =
  | { s: 'unasked' }
  | { s: 'ok'; answer: DocsWhereOk }
  | { s: 'failed'; failure: DocsFailure };

export interface FallbackInput {
  readonly page: DocsPageLocation | DocsFolderLocation;
  readonly tree: TreeFacts;
  /** The Docs settings, once read; the configured-default arm needs them. */
  readonly settings?: DocsSettings;
  /** The current note says a fallback reached this very address: the page it lands on is final. */
  readonly reachedByFallback: boolean;
  readonly where: WhereState;
}

/** The banner's sentence, by key; the words are `docsText`'s (a later step adds one entry per kind). */
export type FallbackNote =
  | { kind: 'configured-default-gone'; branch: string }
  | { kind: 'not-on-default'; branch: string }
  | { kind: 'gone-to-default'; gone: string }
  | { kind: 'gone-to-carrier'; gone: string; branch: string };

/** Another carrier, drawn as text; `href` is null when the name fails the bare-ref rule. */
export interface OtherCarrier { readonly name: string; readonly href: string | null }

/** Which bound cut a `bounded` answer: the refs read stopped below the refs found, else the ancestry comparisons ran out. */
export type BoundedReason = { kind: 'refs'; checked: number; refs: number } | { kind: 'comparisons' };

export type FallbackAnswer =
  | { answer: 'ask'; project: string; section: DocSectionSlug; path: string }
  /** `capped`: the answer lists the lookup's cap of carriers, so more may lie past it. */
  | { answer: 'open'; href: string; note: FallbackNote; others: OtherCarrier[]; capped: boolean }
  /** `unsupported`: the box lacks the lookup; `unmeasured`: it failed (`failure` names the word); `bounded`: not all measured. */
  | { answer: 'line'; line: 'unsupported'; failure: null }
  | { answer: 'line'; line: 'unmeasured'; failure: DocsFailure }
  | { answer: 'line'; line: 'bounded'; reason: BoundedReason; failure: null }
  | { answer: 'none' };

const NONE: FallbackAnswer = { answer: 'none' };

/** A branch name's address on `page`'s project, only through the bare-ref rule; null when it fails it. */
function carrierHref(page: PathPage, name: string): string | null {
  const ref = parseDocsRef(name);
  if (ref === null || ref.kind !== 'bare') return null;
  return docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref }));
}

type PathPage = DocsPageLocation & { kind: 'path' };

/** The one decision (spec 2.3): `ask` the lookup, `open` a page, show a `line`, or `none` (today's view). */
export function branchFallback(input: FallbackInput): FallbackAnswer {
  const { page, tree, where } = input;
  if (isDocsFolderLocation(page) || page.kind === 'index') return NONE;
  const configured = docsDefaultBranchFallback(page, tree.s === 'failed' ? tree.failure : null, input.settings);
  if (configured !== null) {
    return { answer: 'open', href: configured.href, note: { kind: 'configured-default-gone', branch: configured.branch }, others: [], capped: false };
  }
  if (input.reachedByFallback) return NONE;
  if (page.kind !== 'path' || page.dirSlash || page.at !== null || page.view !== 'effective') return NONE;
  let gone: string | null = null;
  if (page.ref === null) {
    if (tree.s !== 'ok' || tree.listsPage) return NONE;
  } else {
    if (page.ref.kind !== 'bare' || tree.s !== 'failed' || tree.failure !== 'unresolved-ref' || tree.resolved || tree.hint) return NONE;
    // Until the settings are read, "not the configured default" cannot be told: none, never ask. The caller re-decides
    // when the settings arrive (the configured arm above then answers, or the ask follows).
    if (input.settings === undefined) return NONE;
    gone = page.ref.name;
  }
  if (where.s === 'unasked') return { answer: 'ask', project: page.project, section: page.section, path: page.path };
  if (where.s === 'failed') {
    return where.failure === 'unsupported'
      ? { answer: 'line', line: 'unsupported', failure: null }
      : { answer: 'line', line: 'unmeasured', failure: where.failure };
  }
  const a = where.answer;
  if (gone !== null && a.default?.carries === true) {
    return { answer: 'open', href: docsPageUrl(docsLocation(page, { kind: 'same-page', project: page.project, ref: null })), note: { kind: 'gone-to-default', gone }, others: [], capped: false };
  }
  if (a.default?.carries === true || a.carriers === null) return NONE; // the default carries a listing older than the lookup: Refresh cures it
  const linked = a.carriers.map((c) => ({ name: c.name, href: carrierHref(page, c.name) }));
  const best = linked.find((c) => c.href !== null);
  if (best === undefined) {
    if (!a.bounded) return NONE;
    const reason: BoundedReason = a.counts.checked < a.counts.refs
      ? { kind: 'refs', checked: a.counts.checked, refs: a.counts.refs } : { kind: 'comparisons' };
    return { answer: 'line', line: 'bounded', reason, failure: null };
  }
  const others = linked.filter((c) => c !== best);
  const note: FallbackNote = gone === null
    ? { kind: 'not-on-default', branch: best.name }
    : { kind: 'gone-to-carrier', gone, branch: best.name };
  return { answer: 'open', href: best.href!, note, others, capped: a.carriers.length >= DOCS_WHERE_MAX_LISTED };
}
