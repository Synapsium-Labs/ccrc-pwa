// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md), L1: every verdict as a pure
// function. The doors (review open, `runs review-rounds`, ticket-add, plan put, the `runs open` plan gate) read the
// facts, ask here, and act by the mode. No I/O.
import {
  DEFAULT_LIMITS, LIMIT_KEYS, type LimitsMode, type ProgrammeLimits,
} from '../../../shared/programme-limits.js';
import type { EpicState } from '../../../shared/plan.js';

/** A stored record (any field may be missing or null) read with the defaults filling the gaps. */
export function limitsOf(row: Partial<Record<keyof ProgrammeLimits, number | null>> | null): ProgrammeLimits {
  const out = { ...DEFAULT_LIMITS };
  if (!row) return out;
  for (const k of LIMIT_KEYS) {
    const v = row[k];
    if (typeof v === 'number' && Number.isSafeInteger(v)) out[k] = v;
  }
  return out;
}

const RANGE_MAX = { reviewHard: 10, parallelEpics: 10, idleCloseDays: 30 } as const;

/** The operator's body: exactly the five keys, each a safe integer within its range. */
export function parseLimits(body: unknown): { ok: true; limits: ProgrammeLimits } | { ok: false; detail: string } {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return { ok: false, detail: 'body must be an object of the five limits' };
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) {
    if (!(LIMIT_KEYS as readonly string[]).includes(k)) return { ok: false, detail: `unknown field ${k}` };
  }
  for (const k of LIMIT_KEYS) {
    if (!(k in b)) return { ok: false, detail: `missing field ${k}` };
    if (typeof b[k] !== 'number' || !Number.isSafeInteger(b[k])) return { ok: false, detail: `${k} must be a whole number` };
  }
  const l = b as unknown as ProgrammeLimits;
  if (l.reviewSoft < 1 || l.reviewSoft > l.reviewHard) return { ok: false, detail: 'reviewSoft must be from 1 to reviewHard' };
  if (l.reviewHard > RANGE_MAX.reviewHard) return { ok: false, detail: `reviewHard must be from reviewSoft to ${RANGE_MAX.reviewHard}` };
  if (l.parallelEpics < 1 || l.parallelEpics > RANGE_MAX.parallelEpics) return { ok: false, detail: `parallelEpics must be from 1 to ${RANGE_MAX.parallelEpics}` };
  if (l.idleCloseDays < 2 || l.idleCloseDays > RANGE_MAX.idleCloseDays) return { ok: false, detail: `idleCloseDays must be from 2 to ${RANGE_MAX.idleCloseDays}` };
  if (l.idleWarnDays < 1 || l.idleWarnDays > l.idleCloseDays - 1) return { ok: false, detail: 'idleWarnDays must be from 1 to idleCloseDays - 1' };
  return { ok: true, limits: { reviewSoft: l.reviewSoft, reviewHard: l.reviewHard, parallelEpics: l.parallelEpics, idleWarnDays: l.idleWarnDays, idleCloseDays: l.idleCloseDays } };
}

export interface ReviewRoundFacts { rounds: number; extensions: number; limits: ProgrammeLimits }

/** Opening review round `rounds + 1`: free up to the soft limit, one extension per round past it, never past hard. */
export function reviewOpenVerdict(i: ReviewRoundFacts): { ok: true } | { ok: false; refused: 'review-ceiling' | 'review-extension-needed' } {
  const n = i.rounds + 1;
  if (n <= i.limits.reviewSoft) return { ok: true };
  if (n > i.limits.reviewHard) return { ok: false, refused: 'review-ceiling' };
  return i.extensions >= n - i.limits.reviewSoft ? { ok: true } : { ok: false, refused: 'review-extension-needed' };
}

/** `runs review-rounds`: one extension, covering exactly the next round. */
export function reviewExtendVerdict(i: ReviewRoundFacts):
  { ok: true; extensionsAfter: number } | { ok: false; refused: 'cap-not-reached' | 'review-ceiling' } {
  const n = i.rounds + 1;
  // The ceiling first: a reviewHard lowered under a round the extensions already cover must say so, not "already allowed",
  // since `runs open` refuses that round `review-ceiling` (final review M1).
  if (n > i.limits.reviewHard) return { ok: false, refused: 'review-ceiling' };
  if (n <= i.limits.reviewSoft || i.extensions >= n - i.limits.reviewSoft) return { ok: false, refused: 'cap-not-reached' };
  return { ok: true, extensionsAfter: i.extensions + 1 };
}

export interface FollowUpRun { program: string; kind: 'work' | 'review'; epicId: number | null }
export interface FollowUpEpic { id: number; program: string | null; state: EpicState }

/** Where a review leftover goes: an existing epic of the same programme, by default the reviewed run's own.
 *  `fromRun`: `'absent'` when none was sent, `null` when the run was not found. */
export function followUpVerdict(i: { slug: string; fromRun: FollowUpRun | null | 'absent'; namedEpic: FollowUpEpic | null }):
  { ok: true; epicId: number } | { ok: false; refused: 'follow-up-needs-run' | 'follow-up-epic'; detail: string } {
  const needs = (detail: string) => ({ ok: false as const, refused: 'follow-up-needs-run' as const, detail });
  if (i.fromRun === 'absent') return needs('a follow-up names fromRun, the work run whose review found it');
  if (i.fromRun === null) return needs('fromRun names no run');
  if (i.fromRun.kind === 'review') return needs('fromRun names a review run; name the work run it reviewed');
  if (i.fromRun.program !== i.slug) return needs(`fromRun names a run of another programme (${i.fromRun.program})`);
  const e = i.namedEpic;
  if (!e) return i.fromRun.epicId === null ? needs('the run has no epic; name one') : { ok: true, epicId: i.fromRun.epicId };
  if (e.program === null) return { ok: false, refused: 'follow-up-epic', detail: 'an Upkeep epic takes no follow-ups; name an epic of this programme' };
  if (e.program !== i.slug) return { ok: false, refused: 'follow-up-epic', detail: 'the epic belongs to another programme' };
  if (e.state === 'dropped') return { ok: false, refused: 'follow-up-epic', detail: 'the epic is dropped' };
  return { ok: true, epicId: e.id };
}

/** A run may open in an epic already in flight, or in a new one while fewer than `limit` are. */
export function epicParallelVerdict(i: { epicId: number; inFlight: readonly number[]; limit: number }):
  { ok: true } | { ok: false; refused: 'epic-parallel-limit'; inFlight: readonly number[] } {
  if (i.inFlight.includes(i.epicId) || i.inFlight.length < i.limit) return { ok: true };
  return { ok: false, refused: 'epic-parallel-limit', inFlight: i.inFlight };
}

export function modeActs(mode: LimitsMode): { refuse: boolean; record: boolean } {
  return { refuse: mode === 'on', record: mode !== 'off' };
}
