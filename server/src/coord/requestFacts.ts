// A request's facts: its linked runs as the next-step decider reads them, and what the request cost (Overlord spec §5.4 and
// §5.6; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 2, HQ1, HQ8; F2, F5). Ring L3,
// context C5 (Coordination). It decides no next step and sums nothing itself: `./nextStep.ts#nextStepFor` (L1) reads
// `nextStepInput`, and `./spend.ts#spendOfRuns` (L1) is the one summation. The one rule it applies is the keep rule below,
// which runs reach the decider. It sits here because the plan's ports put the decider's inputs, "a request's linked runs",
// in this reader (Task 2's interface), and it reads its open phases from the decider's one list (`OPEN_PHASES`).
//
// PORTS THIS FILE DECLARES. Every read goes through `RequestFactsPorts`, and its consumer wires them: the store's
// `runsForRequest`, `runEvents` and `runsReviewing`, the watcher's pull-request reading, and the spend rows with their live
// readings (slug `request-facts-reads-through-declared-ports`). No clock: `now` is the caller's.
//
// NO OVERLOADED NULL. A read of the request's runs or its spend that throws answers `{ ok: false }` for the whole answer,
// never an empty map or a zero. A run's own reads keep their distinctions: a session with no pull-request reading is
// `pr: 'unmeasured'`, a failed read of its events or its review runs is `review: 'unmeasured'` (never `latest: null`, which
// means "reviewed by nothing"), and review comments are always `'unmeasured'` (HQ2).
//
// WHICH RUNS THE DECIDER SEES (slug `next-step-reads-work-runs-with-a-session-and-open-terminal-prs`). The decider reads the
// request's work runs that have a session (a review run has no pull request; a run with no session has opened none). An open
// run is read whatever its reading says, so an unmeasured one holds the request at `pr-unmeasured` (Table 1, row 2). A closed
// (`done` or `failed`) run is read only when its reading is measured and its pull request is open or a draft, so Table 1's
// rows 3 and 4 count it beside the open runs: a closed run with no reading, or with a merged, closed or absent pull request,
// is history and never holds the request. Spend reads every linked run, as `spendOfRuns` decides which count.
//
// A KNOWN LIMIT (review 4342, C). The watcher sets a session's reading on each sweep and never forgets one: nothing deletes
// from its map, and a sweep reads only the registry rows that are listed and have a workspace. So a closed run whose
// registry row is gone keeps its last reading for the server's lifetime. A stale `open` reading of such a run then counts
// as open. Beside another open pull request it reads `several-prs`. When it is the request's only open one and its checks
// read `fail`, it reads `fix-checks`, offered on a pull request that has since merged or closed. The age-out is the wave's
// that adds this reader's first caller; nothing calls it yet.

import type { PrState, RunKind } from '../../../shared/api.js';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import type { LiveSpendRow, PortfolioRun } from '../../../shared/portfolio.js';
import type { RunSpendRow } from '../../../shared/programmeFacts.js';
import type { RequestSpend } from '../../../shared/overlordSpend.js';
import { OPEN_PHASES, type NextStepInput, type NextStepRun } from './nextStep.js';
import { spendOfRuns } from './spend.js';
import type { PrQueue } from '../prstate.js';

/** One linked run, as the store's `runsForRequest` answers it (the fields this reader and `spendOfRuns` read). */
export interface RequestFactsRun {
  readonly id: number; readonly program: string; readonly wave: number; readonly kind: RunKind; readonly reviews: number | null;
  readonly state: string; readonly sessionId: string | null; readonly openedAt: number; readonly dispatchedAt: number | null;
  readonly closedAt: number | null; readonly closeDetail?: string | null;
}

/** The reads this file asks for. Each may throw; the answer says which throws cost what (the header). */
export interface RequestFactsPorts {
  /** The runs of `programme` that carry `requestId` (`CoordStore#runsForRequest`). */
  readonly runsForRequest: (requestId: number, programme: string) => readonly RequestFactsRun[];
  /** One run's state moves, oldest first (`CoordStore#runEvents`). */
  readonly runEvents: (runId: number) => readonly { readonly at: number; readonly fromState: string; readonly toState: string }[];
  /** The runs that review `runId` (`CoordStore#runsReviewing`). */
  readonly runsReviewing: (runId: number) => readonly { readonly id: number; readonly state: string; readonly closedAt: number | null }[];
  /** The watcher's pull-request reading and queue word for a session, or `unmeasured` when it holds no reading. */
  readonly prOf: (sessionId: string) => { readonly state: PrState; readonly queue: PrQueue | 'absent' } | 'unmeasured';
  /** The `run_spend` rows and the open runs' live readings of `programme` (forecasts B's reads). */
  readonly spendFacts: (programme: string) => { readonly spend: readonly RunSpendRow[]; readonly live: readonly LiveSpendRow[] };
}

/** One request as the requests read holds it: its id, its stored state word and its owner (a programme slug, or null). */
export interface RequestFactsRequest { readonly id: number; readonly state: string; readonly owner: string | null }

export interface RequestFacts { readonly nextStepInput: NextStepInput; readonly spend: RequestSpend }

export type RequestFactsAnswer =
  | { readonly ok: true; readonly byRequest: ReadonlyMap<number, RequestFacts> }
  | { readonly ok: false; readonly reason: string };

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const isTerminal = (state: string): boolean => (TERMINAL_RUN_STATES as readonly string[]).includes(state);

/** When the run last moved into `awaiting-review` (null: never), and its latest review run, or `unmeasured` on a failed read. */
function reviewOf(ports: RequestFactsPorts, runId: number): NextStepRun['review'] {
  try {
    let enteredReviewAt: number | null = null;
    for (const e of ports.runEvents(runId)) {
      if (e.toState === 'awaiting-review' && e.fromState !== 'awaiting-review') enteredReviewAt = Math.max(enteredReviewAt ?? e.at, e.at);
    }
    let latest: { readonly id: number; readonly state: string; readonly closedAt: number | null } | null = null;
    for (const r of ports.runsReviewing(runId)) if (latest === null || r.id > latest.id) latest = r;
    return { enteredReviewAt, latest: latest === null ? null : { state: latest.state, closedAt: latest.closedAt } };
  } catch {
    return 'unmeasured';
  }
}

/** The session's reading, or `unmeasured` when the watcher holds none or its read throws. */
function prOf(ports: RequestFactsPorts, sessionId: string): NextStepRun['pr'] {
  try { return ports.prOf(sessionId); } catch { return 'unmeasured'; }
}

const portfolioRunOf =(r: RequestFactsRun): PortfolioRun => ({
  id: r.id, program: r.program, wave: r.wave, kind: r.kind, reviews: r.reviews, state: r.state, openedAt: r.openedAt,
  dispatchedAt: r.dispatchedAt, closedAt: r.closedAt, closeDetail: r.closeDetail ?? null,
});

/** Each request's facts, keyed by its id. A request with no owner has no runs to read. `now` judges the live readings. */
export function requestFacts(ports: RequestFactsPorts, requests: readonly RequestFactsRequest[], now: number): RequestFactsAnswer {
  const byRequest = new Map<number, RequestFacts>();
  const spendByProgramme = new Map<string, { readonly spend: readonly RunSpendRow[]; readonly live: readonly LiveSpendRow[] }>();
  for (const q of requests) {
    let runs: readonly RequestFactsRun[] = [];
    let spendFacts: { readonly spend: readonly RunSpendRow[]; readonly live: readonly LiveSpendRow[] } = { spend: [], live: [] };
    if (q.owner !== null) {
      try {
        runs = ports.runsForRequest(q.id, q.owner);
        const cached = spendByProgramme.get(q.owner);
        spendFacts = cached ?? ports.spendFacts(q.owner);
        if (cached === undefined) spendByProgramme.set(q.owner, spendFacts);
      } catch (e) {
        return { ok: false, reason: `request ${q.id}: ${errText(e)}` };
      }
    }
    const nextStepRuns: NextStepRun[] = runs.flatMap((r) => {
      if (r.kind !== 'work' || r.sessionId === null) return [];
      const pr = prOf(ports, r.sessionId);
      if (isTerminal(r.state) && (pr === 'unmeasured' || !OPEN_PHASES.includes(pr.state.phase))) return [];
      return [{ runId: r.id, runState: r.state, pr, review: reviewOf(ports, r.id) }];
    });
    const sum = spendOfRuns(runs.map(portfolioRunOf), spendFacts.spend, spendFacts.live, now);
    byRequest.set(q.id, {
      nextStepInput: { requestState: q.state, runs: nextStepRuns, comments: 'unmeasured' },
      spend: { ...sum, attributed: true, coordinatorExcluded: true, classAtClose: true },
    });
  }
  return { ok: true, byRequest };
}
