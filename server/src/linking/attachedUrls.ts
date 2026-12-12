// Linear-hierarchy wave 8 (the one attached-issues capture, #3123; Task 8.3's Files line, D-8808): the URL source of the
// attached-issues read. Linear is asked which issues are attached to this repository's recent merged pull requests; their URLs
// come from what the pull request sweep already read (`ccd pr-state --project`'s rows), never from a caller and never from a
// call of their own. The capture door reads them now; the wiring wave reuses this reader for the attached-issues read itself.
//
// L1 POLICY: pure and total, no I/O. The rows are typed structurally (the three fields read), so this file imports nothing.

/** The most pull request URLs one read asks of each slot: the reader's bound (`attachedIssues.ts` re-exports it). */
export const ATTACHED_URLS_MAX = 10;

/** A pull request row as `ccd pr-state` carries it (`CcdPrRow`, `prstate.ts`), narrowed to what this reader reads. */
export interface PullRowFacts { state?: string; url?: string; mergedAt?: string | null }

/** A GitHub pull request URL, whole: the shape the PR sweep's rows carry. Anything else is never asked. */
const PULL_URL = /^https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}\/pull\/[1-9][0-9]{0,9}$/;

/**
 * The repository's recent merged pull request URLs, newest merge first, each once, at most `max`: the rows whose state is
 * `MERGED` and whose URL is a GitHub pull request URL. A merged row with no merge time sorts after every dated one (the
 * row says merged; its time is unmeasured, not old). No rows is no URLs.
 */
export function mergedPullUrls(rows: readonly PullRowFacts[], max: number = ATTACHED_URLS_MAX): string[] {
  const newest = new Map<string, string>();
  for (const r of rows) {
    if (r.state !== 'MERGED' || typeof r.url !== 'string' || !PULL_URL.test(r.url)) continue;
    const at = typeof r.mergedAt === 'string' ? r.mergedAt : '';
    const seen = newest.get(r.url);
    if (seen === undefined || at > seen) newest.set(r.url, at);
  }
  return [...newest.entries()]
    .sort(([ua, a], [ub, b]) => (a === b ? (ua < ub ? -1 : ua > ub ? 1 : 0) : a > b ? -1 : 1))
    .slice(0, Math.max(0, max))
    .map(([u]) => u);
}
