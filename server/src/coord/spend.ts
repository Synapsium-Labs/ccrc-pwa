// What runs cost, summed once for programmes and requests, and what the Overlord's own session costs (Overlord spec §5.6
// "What it cost", H38; the W2 index's question 22 as forecasts B amended it; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 2, HQ8, HQ9). Ring L1, context C5 (Coordination).
// PURE: no `fs`, no store, no clock; `now` is the caller's. It imports `shared/` and `./programmeMeasures.ts` (L1) only.
//
// ONE SUMMATION (slug `request-spend-reads-run-spend`). `spendOfRuns` is the sum that lived inline in `portfolio.ts#spendEntry`
// (forecasts B), moved here unchanged: `portfolioFor` calls it per programme, and the requests read calls it per request.
//
// NEVER ZERO FOR UNREAD. A closed run with no measured row, a dispatched open run with no session, and an open run whose reading
// is not `measured` count in `runsUnmeasured`; `total` is null when nothing was measured.
import type { PortfolioRun, LiveSpendReading, LiveSpendRow } from '../../../shared/portfolio.js';
import type { RunSpendRow } from '../../../shared/programmeFacts.js';
import type { DesignationRead } from '../../../shared/overlord-designation.js';
import { isOverlordSpendUnmeasured, type OverlordSpend } from '../../../shared/overlordSpend.js';
import { isOpenRun, runSpendVerdict } from './programmeMeasures.js';

const SPEND_KINDS: readonly string[] = ['work', 'review'];

/** The Overlord's spend words as this file spells them (`shared/overlordSpend.ts`'s unmeasured reasons), for the coordination
 *  directory's kebab-token census. Each rides an answer's `why`, never a mail or run code. */
export const isSpendKebab = (word: string): boolean => isOverlordSpendUnmeasured(word);

/** The summed spend of some runs: the total (null when nothing was measured), by model class, and the runs not measured. */
export interface RunsSpend { readonly total: number | null; readonly byClass: Readonly<Record<string, number>>; readonly runsUnmeasured: number }

/** The index's question 22 over some runs (question 10, ruled): measured `run_spend` rows, plus each open run's live reading
 *  judged as the spend arm judges a closed run, by `runSpendVerdict` as of now (fix round 1, F1: the window, the session's
 *  turns, a later dispatch, the dispatch conversation and the `/clear`), once per session. A run never dispatched has spent
 *  nothing and is skipped. A closed run with no measured row, a dispatched open run with no session, and an open run whose
 *  reading is not `measured` count in `runsUnmeasured`, never as 0. `total` is null when nothing was measured (F4), never 0. */
export function spendOfRuns(runs: readonly PortfolioRun[], spend: readonly RunSpendRow[], liveRows: readonly LiveSpendRow[], now: number): RunsSpend {
  const ids = new Set(runs.map((r) => r.id));
  const rows = new Map<number, RunSpendRow>(spend.filter((r) => ids.has(r.runId)).map((r) => [r.runId, r] as const));
  const byClass: Record<string, number> = {};
  let total: number | null = null, runsUnmeasured = 0;
  const add = (cls: string | null, cost: number): void => { total = (total ?? 0) + cost; const k = cls ?? 'unknown'; byClass[k] = (byClass[k] ?? 0) + cost; };
  for (const r of runs) {
    if (!SPEND_KINDS.includes(r.kind) || isOpenRun(r)) continue;
    const row = rows.get(r.id);
    if (row !== undefined && row.state === 'measured' && row.cost !== null) add(row.class, row.cost); else runsUnmeasured += 1;
  }
  const counted = new Set<string>();
  const live = new Map(liveRows.map((l) => [l.runId, l] as const));
  for (const r of runs) {
    if (!SPEND_KINDS.includes(r.kind) || !isOpenRun(r) || r.dispatchedAt === null) continue;
    const l = live.get(r.id);
    const reading = l?.reading.kind === 'reading' ? l.reading : null;
    const v = l === undefined ? null : runSpendVerdict({ sessionId: l.sessionId, dispatchedAt: r.dispatchedAt, closedAt: now,
      redispatched: l.redispatched, resumed: l.resumed, clearedAt: l.clearedAt, conversation: l.conversation }, reading);
    if (l === undefined || v === null || v.state !== 'measured' || v.cost === null) { runsUnmeasured += 1; continue; }
    if (counted.has(l.sessionId)) continue;
    counted.add(l.sessionId);
    add(v.class, v.cost);
  }
  return { total, byClass, runsUnmeasured };
}

/** The Overlord's own spend (HQ9; slug `overlord-spend-through-the-run-verdict`): the bound session's live reading, judged by
 *  `runSpendVerdict` with no window and the registry's current conversation, so a reading from before a `/clear`, one a later
 *  turn or live background work outran, or one the marker cannot vouch for is `stale`. The current generation's figure only:
 *  across generations it would need a stored history. `reading` is `not-asked` exactly when no session is bound. */
export function overlordSpendOf(designation: DesignationRead, reading: LiveSpendReading | 'not-asked'): OverlordSpend {
  if (designation.kind === 'unmeasured') return { kind: 'unmeasured', why: 'designation-unmeasured' };
  if (designation.kind === 'not-designated' || reading === 'not-asked') return { kind: 'unmeasured', why: 'unbound' };
  if (reading.kind === 'none') return { kind: 'unmeasured', why: 'absent' };
  if (reading.kind === 'unreadable') return { kind: 'unmeasured', why: 'unreadable' };
  if (reading.kind === 'not-ready') return { kind: 'unmeasured', why: 'not-ready' };
  const v = runSpendVerdict({ sessionId: designation.sessionId, dispatchedAt: 0, closedAt: reading.readAt, redispatched: false,
    resumed: false, clearedAt: null, conversation: reading.conversationUuid }, reading);
  if (v.state === 'absent') return { kind: 'unmeasured', why: 'absent' };
  if (v.state !== 'measured' || v.cost === null) return { kind: 'unmeasured', why: 'stale' };
  return { kind: 'measured', cost: v.cost, byClass: { [v.class ?? 'unknown']: v.cost }, at: reading.readAt, scope: 'generation' };
}
