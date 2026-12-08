// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md), the L0 kernel: the five numbers a
// programme is held to, their defaults and ranges, the mode that turns the four rules on, and the refusal words.
// Imports nothing (L0).

/** `off`: today's behaviour, nothing recorded. `shadow`: today's behaviour plus a "would refuse" record. `on`: the
 *  rules refuse. */
export const LIMITS_MODES = ['off', 'shadow', 'on'] as const;
export type LimitsMode = (typeof LIMITS_MODES)[number];

/** Anything that is not a known token reads `shadow`: nothing ever reads `on` by accident. */
export function limitsModeOf(raw: unknown): LimitsMode {
  return typeof raw === 'string' && (LIMITS_MODES as readonly string[]).includes(raw) ? (raw as LimitsMode) : 'shadow';
}

export interface ProgrammeLimits {
  /** Review rounds open freely up to here; each one past it needs a coordinator extension. */
  reviewSoft: number;
  /** No review round opens past here. */
  reviewHard: number;
  /** Epics with work in flight at once. */
  parallelEpics: number;
  /** Days without a move before the claimant is warned. */
  idleWarnDays: number;
  /** Days without a move before the run is abandoned. */
  idleCloseDays: number;
}

export const LIMIT_KEYS = ['reviewSoft', 'reviewHard', 'parallelEpics', 'idleWarnDays', 'idleCloseDays'] as const;

/** How far back the Limits panel counts the would-refusals (spec §2.1, "last week's counts"): a reporting window of its own,
 *  unrelated to token rotation (`token-shared.test.ts` rules it a separate seven-day quantity). */
export const LIMITS_WOULD_WINDOW_MS = 7 * 24 * 3_600_000;

export const DEFAULT_LIMITS: Readonly<ProgrammeLimits> = Object.freeze({
  reviewSoft: 3,
  reviewHard: 5,
  parallelEpics: 3,
  idleWarnDays: 5,
  idleCloseDays: 7,
});

export const LIMIT_REFUSALS = {
  reviewCeiling: 'review-ceiling',
  reviewExtensionNeeded: 'review-extension-needed',
  reviewLiftRetired: 'review-lift-retired',
  followUpNeedsRun: 'follow-up-needs-run',
  followUpEpic: 'follow-up-epic',
  epicParallelLimit: 'epic-parallel-limit',
} as const;
export type LimitRefusal = (typeof LIMIT_REFUSALS)[keyof typeof LIMIT_REFUSALS];
export const LIMIT_REFUSAL_WORDS: readonly LimitRefusal[] = Object.values(LIMIT_REFUSALS);

export const LIMIT_DOORS = ['review-open', 'review-extend', 'ticket-add', 'plan-put', 'work-open'] as const;
export type LimitDoor = (typeof LIMIT_DOORS)[number];

/** The kebab words of this vocabulary, for the mail-routes census: the doors, the refusals and the cap word the extend door
 *  reuses. */
const LIMITS_KEBAB: ReadonlySet<string> = new Set<string>([...LIMIT_DOORS, ...Object.values(LIMIT_REFUSALS), 'cap-not-reached']);
export const isProgrammeLimitsKebab = (tok: string): boolean => LIMITS_KEBAB.has(tok);

/** One "would refuse" record, written while the mode reads `shadow` (and `on`). */
export interface LimitWould {
  program: string;
  door: LimitDoor;
  code: LimitRefusal;
  /** What was refused: a run id, a ticket key or an epic key, as text. */
  subject: string;
  at: number;
}

/** GET /api/programmes/:slug/limits. */
export interface ProgrammeLimitsView {
  ok: true;
  limits: ProgrammeLimits;
  mode: LimitsMode;
  isDefault: boolean;
  wouldLast7d: Record<LimitRefusal, number>;
}
