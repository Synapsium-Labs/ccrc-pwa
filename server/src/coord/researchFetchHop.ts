// The fetcher's hop decider (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 4).
// Ring L1, context C5 (Coordination): pure, total, no I/O, no clock. From the fetch child's answer for one hop, the next step:
// follow a redirect (its absolute URL, which the fetcher checks again from the top, `researchFetchTarget.ts#fetchHostVerdict`
// then `#fetchTargetVerdict`), keep a page, or fail with one closed reason. It never resolves and never connects.
import {
  RESEARCH_BOUNDS, RESEARCH_PAGE_TYPE_SUFFIXES, RESEARCH_PAGE_TYPES, type FetchFailReason,
} from '../../../shared/research.js';

/** What the child answers for one hop (`researchFetchChild.ts`), as the fetcher read it from the child's line. A redirect carries
 *  its `Location` and no text; a 2xx carries the page's kept text and its sha256; any other status carries neither. */
export type HopAnswer =
  | {
    readonly kind: 'response'; readonly status: number; readonly contentType: string | null; readonly location: string | null;
    readonly text: string | null; readonly sha256: string | null; readonly cut: boolean;
  }
  | { readonly kind: 'failed'; readonly reason: FetchFailReason };

/** Where the fetch is: the URL this hop fetched and how many redirects it has followed before it. */
export interface HopState { readonly url: string; readonly redirects: number }

export type HopStep =
  | { readonly step: 'follow'; readonly url: string }
  | { readonly step: 'page'; readonly status: number; readonly text: string | null; readonly sha256: string | null; readonly cut: boolean }
  | { readonly step: 'failed'; readonly reason: FetchFailReason };

const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);
const PAGE_TYPES: ReadonlySet<string> = new Set(RESEARCH_PAGE_TYPES);

const failed = (reason: FetchFailReason): HopStep => ({ step: 'failed', reason });

/** A media type as a `Content-Type` header spells it, less its parameters, in lower case; an absent header is the empty type. */
export const mediaTypeOf = (contentType: string | null): string => (contentType ?? '').split(';')[0]!.trim().toLowerCase();

/** A type the lane reads (C93): one of the listed types, or a type with a listed suffix after a name of its own. */
const readable = (type: string): boolean => PAGE_TYPES.has(type)
  || RESEARCH_PAGE_TYPE_SUFFIXES.some((s) => type.endsWith(s) && !type.endsWith(`/${s}`));

/** The next step after one hop (see the header). The sixth redirect fails `redirects`; a redirect whose `Location` is absent or
 *  does not parse against the URL it came from fails `bad-redirect`; a 2xx of a type the lane does not read fails
 *  `content-type`; any status but a redirect or a 2xx is a page with that status and no text. */
export function fetchHopVerdict(state: HopState, answer: HopAnswer): HopStep {
  if (answer.kind === 'failed') return failed(answer.reason);
  if (REDIRECT_STATUSES.has(answer.status)) {
    if (state.redirects >= RESEARCH_BOUNDS.redirects) return failed('redirects');
    if (answer.location === null || answer.location === '') return failed('bad-redirect');
    let next: URL;
    try { next = new URL(answer.location, state.url); } catch { return failed('bad-redirect'); }
    return { step: 'follow', url: next.href };
  }
  if (answer.status >= 200 && answer.status <= 299) {
    if (!readable(mediaTypeOf(answer.contentType))) return failed('content-type');
    return { step: 'page', status: answer.status, text: answer.text, sha256: answer.sha256, cut: answer.cut };
  }
  return { step: 'page', status: answer.status, text: null, sha256: null, cut: false };
}
