// The research lane's fetch ports (Overlord spec §3.9 C93; plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md, Task 5).
// Ring L2, context C5 (Coordination): declared by the lane that consumes them, each with its failure contract. PR 5's body
// `fetch` door is the first caller of `PageFetcher`; `researchFetcher.ts` is its one adapter, and `researchResolver.ts` the
// one adapter of `NameResolver`. Types only: nothing here runs.
import type { FetchFailReason, FetchRefusalReason } from '../../../shared/research.js';

/** One fetch's answer. A `page` is exactly what a `research_pages` row keeps of a page (the private store's migration 5): the
 *  URL the last hop fetched, its host, the HTTP status, the kept text (at most `RESEARCH_BOUNDS.pageKeptBytes` of UTF-8) and its
 *  sha256, and `cut` when the page was cut at the read cap or its text at the kept cap. A status that is not a 2xx keeps no
 *  text and no sha256. `refused` and `failed` each carry one closed reason, which the row's `reason` keeps for the research
 *  log; the body hears `fetch-refused` alone (C93). */
export type PageFetchAnswer =
  | {
    readonly kind: 'page'; readonly url: string; readonly host: string; readonly status: number;
    readonly text: string | null; readonly sha256: string | null; readonly cut: boolean;
  }
  | { readonly kind: 'refused'; readonly reason: FetchRefusalReason }
  | { readonly kind: 'failed'; readonly reason: FetchFailReason };

/** Fetches one URL for the research body. FAILURE CONTRACT: it never throws and never rejects. Every hop's refusal is one
 *  `FetchRefusalReason` and every failure one `FetchFailReason`. It reads the facts (the console's sign-in among them) at every
 *  fetch, resolves each hop's name once, connects only to an address the rule passed, and the whole fetch, every hop and
 *  redirect included, is bounded by `RESEARCH_BOUNDS.pageReadMs`. It writes no row and no log line: the caller keeps the
 *  answer. */
export interface PageFetcher {
  fetch(url: string): Promise<PageFetchAnswer>;
}

/** Resolves one host name to every address it has, once per call, with no cache. FAILURE CONTRACT: it never throws and never
 *  rejects; a name that does not resolve, a resolver error and a lookup past its bound are each `'failed'`, never an empty
 *  list. An empty list is not an answer it gives. */
export interface NameResolver {
  lookup(host: string): Promise<readonly string[] | 'failed'>;
}
