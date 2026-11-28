// The tracker job, worker side (X2 Native Docs parity P5.2; spec 2026-11-18 section 4.5 "Tracker links"). Ring L1: it makes no
// I/O, and it imports only `shared/docsTrackerRule.ts`, the rule core, which imports nothing. It is the ONE importer of the list
// matcher `resolveItemLinks`; the single-value `resolveItemLink` has no importer in shipped code and is the tests' reference the
// list form is held equal to (`docs-ring.test.ts` allows this file alone to import either name). A matcher runs an operator's
// pattern against a document's value, and nothing may do it on a main thread, so it runs here, in the parse worker, under the
// runner's own 250 ms budget.
//
// The job rides the render job's lazy chunk: `readerRenderJob.ts` imports and re-exports `answerTrackerMessage`, and
// `markdownWorker.ts` reaches it through the same one `import()` it makes for a render. So the worker posts its
// acknowledgement only once that chunk has loaded, which is why the runner starts the budget at the acknowledgement and not
// at the post (a cold worker's load is not charged to the match). On the main thread this file is reached only through
// `import type`.
//
// `answerTrackerJob` is the pure answer: the values the job sends (`trackerJobValues`: at most 50 strings of at most 100 code
// units, each once), matched as one list by `resolveItemLinks` against the rules that apply to the job's project, and a link kept when
// the frame would draw its href (`isTrackerHref`: the frame refuses the whole list for one bad href, so a bad link is dropped
// alone). A value no rule matches is no link: it stays text. `answerTrackerMessage` is the
// wiring that tests call, as `answerRenderJob` is for the render job: a message with no finite numeric `id` is dropped; the
// acknowledgement is posted first, before the shape of the message is read; a message of the wrong shape answers `threw`
// `TypeError`; and the posts are wrapped as the render job wraps its post (a post that throws is answered once more with
// `threw`, and a throw from that is swallowed, so the runner's budget answers the job). The runner adds `timeout`,
// `worker-unavailable` and `worker-failed`.
import { isTrackerHref, trackerJobValues, resolveItemLinks, type TrackerRule } from '../../../shared/docsTrackerRule';

/** One tracker job for the worker, as the runner posts it. */
export interface TrackerLinksJob {
  readonly id: number;
  readonly kind: 'tracker-links';
  readonly project: string;
  readonly values: readonly string[];
  readonly rules: readonly TrackerRule[];
}

/** One item value a rule matched, and the absolute `https:` URL it opens. */
export interface TrackerLink {
  readonly value: string;
  readonly href: string;
}

/** What a tracker job answers with: the links, or why there are none. The runner makes `timeout`, `worker-failed` and
 *  `worker-unavailable` itself; the worker answers `links` and `threw`. */
export type TrackerLinksOutcome =
  | { kind: 'links'; links: readonly TrackerLink[] }
  | { kind: 'threw'; error: string }
  | { kind: 'timeout'; budgetMs: number }
  | { kind: 'worker-failed'; error: string }
  | { kind: 'worker-unavailable' };

/** What the worker posts for a tracker job: the acknowledgement, then the outcome. */
export type TrackerWorkerMessage =
  | { readonly id: number; readonly ack: true }
  | { readonly id: number; readonly outcome: TrackerLinksOutcome };

/** The links for a job's values. Pure; never throws for a job of the type above. */
export function answerTrackerJob(job: TrackerLinksJob): { id: number; links: TrackerLink[] } {
  const links: TrackerLink[] = [];
  const values = trackerJobValues(job.values);
  // One list for all the values: each rule is checked once, not once per value (up to 20 rules by 50 values in the 250 ms budget).
  const hrefs = resolveItemLinks(job.rules, job.project, values);
  values.forEach((value, i) => {
    const href = hrefs[i];
    if (href !== null && href !== undefined && isTrackerHref(href)) links.push({ value, href });
  });
  return { id: job.id, links };
}

/** The name of whatever was thrown: `name` for an error (a `DOMException` included), else its `typeof`. */
function errorName(e: unknown): string {
  if (typeof e === 'object' && e !== null && 'name' in e && typeof e.name === 'string') return e.name;
  return typeof e;
}

function isPlain(x: unknown): x is Record<string, unknown> {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false;
  const proto = Object.getPrototypeOf(x) as unknown;
  return proto === Object.prototype || proto === null;
}

/** The rules of a message, copied, or null when one is not a plain object of three strings and an optional list of strings. */
function readRules(x: unknown): TrackerRule[] | null {
  if (!Array.isArray(x)) return null;
  const out: TrackerRule[] = [];
  for (const r of x as unknown[]) {
    if (!isPlain(r)) return null;
    const { name, pattern, template, projects } = r;
    if (typeof name !== 'string' || typeof pattern !== 'string' || typeof template !== 'string') return null;
    if (projects === undefined) {
      out.push({ name, pattern, template });
    } else if (Array.isArray(projects) && (projects as unknown[]).every((p) => typeof p === 'string')) {
      out.push({ name, pattern, template, projects: [...(projects as string[])] });
    } else {
      return null;
    }
  }
  return out;
}

/** The job a message holds, or null when its shape is wrong (a project that is not a string, values that are not an array,
 *  rules that are not as above). The values are not checked here: `trackerJobValues` drops what is not a value. */
function readJob(id: number, m: { readonly project?: unknown; readonly values?: unknown; readonly rules?: unknown }): TrackerLinksJob | null {
  if (typeof m.project !== 'string' || !Array.isArray(m.values)) return null;
  const rules = readRules(m.rules);
  if (rules === null) return null;
  return { id, kind: 'tracker-links', project: m.project, values: m.values as readonly string[], rules };
}

/** Everything the worker does with one tracker message (`markdownWorker.ts` is only the wiring), here so tests never import the
 *  worker entry. Posts the acknowledgement first, then the outcome. Never throws. */
export function answerTrackerMessage(data: unknown, post: (m: TrackerWorkerMessage) => void): void {
  if (typeof data !== 'object' || data === null) return;
  const m = data as { readonly id?: unknown; readonly project?: unknown; readonly values?: unknown; readonly rules?: unknown };
  const id = m.id;
  if (typeof id !== 'number' || !Number.isFinite(id)) return;
  try {
    post({ id, ack: true });
  } catch {
    // Nothing can be said about a lost acknowledgement: the answer below still goes, and a runner that heard no
    // acknowledgement answers the job at its deadline.
  }
  let outcome: TrackerLinksOutcome;
  try {
    const job = readJob(id, m);
    outcome = job === null ? { kind: 'threw', error: 'TypeError' } : { kind: 'links', links: answerTrackerJob(job).links };
  } catch (e) {
    outcome = { kind: 'threw', error: errorName(e) };
  }
  try {
    post({ id, outcome });
  } catch (e) {
    try {
      post({ id, outcome: { kind: 'threw', error: errorName(e) } });
    } catch {
      // Nothing more can be said from here: the runner's budget timer answers this job.
    }
  }
}
