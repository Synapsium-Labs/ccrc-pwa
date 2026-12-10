// The Claims panel's deciders (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §4). Ring L1: pure, no store, no
// component, no clock of its own (the caller passes `now`). Named `claimsTable.ts`, not after the panel: `ClaimsPanel.tsx` beside
// it would be the same file on a case-insensitive disk.
//
// WHICH CLAIMS BELONG. The panel reads `GET /api/claims?project=<p>` once per project of this programme's runs; each answer is the
// project's live rows plus `recentlyLapsed`. A row belongs when its `runId` is one of this programme's runs (live, or closed and
// read so far). A row of another programme's run, or one that names no run, is not drawn.
//
// THE WORD. The wire's `live` is drawn "active" only while its lease holds (`expiresAt > now`, the server's own reader's rule); a
// live row past its lease that no sweep has lapsed yet is drawn "lapsed", as the server's `recentlyLapsed` words it. A state
// this build does not hold is drawn "ended" and offers no Break: the safe direction for a door that ends a claim.
import type { ClaimSummary, ClaimsListAnswer } from '../../../shared/api';
import { expiresIn } from '../fleet/claimWords';
import { agoWords } from './runsClaimsWords';
import type { ClaimWord } from './stateTone';

/** A claim's word as drawn: the four the tone table holds, or "ended" for a state this build does not hold. */
export type DrawnClaimWord = ClaimWord | 'ended';

export function claimWord(c: ClaimSummary, now: number): DrawnClaimWord {
  switch (c.state) {
    case 'live': return c.expiresAt > now ? 'active' : 'lapsed';
    case 'lapsed': case 'released': case 'broken': return c.state;
    default: return 'ended';
  }
}

/** Break is offered on an active row only: live, inside its lease. */
export const breakable = (c: ClaimSummary, now: number): boolean => claimWord(c, now) === 'active';


/** The lease words: "expires in 12m" (the strip's own `expiresIn`); "lapsed" for an unswept row, whose lapse time no read
 *  carries; "lapsed 5m ago"; "lapsed at its 8-hour cap" when the sweep ended it at its hard cap (`endedBy: 'hard-cap'`, the
 *  hours read off the row's own cap); "released 2h ago", "broken 3m ago"; the bare word when no end time is recorded. */
export function claimLease(c: ClaimSummary, now: number): string {
  const word = claimWord(c, now);
  if (word === 'active') return expiresIn(c.expiresAt, now);
  if (c.state === 'live') return 'lapsed';
  if (word === 'lapsed' && c.endedBy === 'hard-cap') {
    const hours = Math.round((c.hardExpiresAt - c.createdAt) / 3_600_000);
    return hours > 0 ? `lapsed at its ${hours}-hour cap` : 'lapsed at its cap';
  }
  return c.endedAt === null ? word : `${word} ${agoWords(c.endedAt, now)}`;
}

/** The per-project answers as read off the wire, or null for a shape this build never asked for (a stub, an older server): the
 *  panel then says the claims could not be read rather than drawing none. Each row is read by the deciders above. */
export function readClaimsAnswers(raw: unknown): ClaimsListAnswer[] | null {
  if (!Array.isArray(raw)) return null;
  const ok = raw.every((a: unknown) => typeof a === 'object' && a !== null && Array.isArray((a as { claims?: unknown }).claims)
    && ((a as { recentlyLapsed?: unknown }).recentlyLapsed === undefined || Array.isArray((a as { recentlyLapsed?: unknown }).recentlyLapsed)));
  return ok ? (raw as ClaimsListAnswer[]) : null;
}

/** One claim as the panel draws it. */
export interface ProgrammeClaim {
  readonly claim: ClaimSummary;
  readonly word: DrawnClaimWord;
  /** `claimLease`'s words: when the claim expires, or how it ended. */
  readonly expiry: string;
  readonly breakable: boolean;
}

/** The programme's claims from the per-project answers: the rows whose run is one of `runIds`, each once, active first, then
 *  the rest, each part newest first (by claim number, the order claims are taken). */
export function programmeClaimsOf(
  answers: readonly ClaimsListAnswer[], runIds: ReadonlySet<number>, now: number,
): ProgrammeClaim[] {
  const byId = new Map<number, ClaimSummary>();
  for (const a of answers) {
    for (const c of [...a.claims, ...(a.recentlyLapsed ?? [])]) {
      if (c.runId !== null && runIds.has(c.runId) && !byId.has(c.id)) byId.set(c.id, c);
    }
  }
  const rows = [...byId.values()].map((claim) => ({
    claim, word: claimWord(claim, now), expiry: claimLease(claim, now), breakable: breakable(claim, now),
  }));
  return rows.sort((a, b) => Number(b.word === 'active') - Number(a.word === 'active') || b.claim.id - a.claim.id);
}
