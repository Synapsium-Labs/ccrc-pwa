// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md §2.1, §2.6): the SQL of the limits
// record, the mode and the shadow journal.
//
// It sits beside `store.ts` in the same ring and context (Coordination), because it is that file's body moved out
// (`reviewCapStore.ts`'s idiom): every function takes the store's `DatabaseSync` and is synchronous, and `CoordStore`
// keeps one-line delegates of the same names. The decisions are `programmeLimits.ts`'s and nothing here.
//
// Writers: `programme_limits` and `programme_limits_settings` are written only by the operator's doors
// (`programmeLimitsRoutes.ts`, through `setProgrammeLimits` and `setLimitsMode`); `programme_limit_would` only by
// `recordLimitWould`, called by the doors that ask the deciders.
import type { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_LIMITS, LIMIT_REFUSAL_WORDS, limitsModeOf, type LimitRefusal, type LimitWould, type LimitsMode, type ProgrammeLimits,
} from '../../../shared/programme-limits.js';
import { limitsOf, modeActs, reviewOpenVerdict } from './programmeLimits.js';

type LimitsRow = Partial<Record<keyof ProgrammeLimits, number | null>>;

function limitsRow(db: DatabaseSync, program: string): LimitsRow | null {
  return (db.prepare('SELECT reviewSoft, reviewHard, parallelEpics, idleWarnDays, idleCloseDays FROM programme_limits WHERE program = ?')
    .get(program) as LimitsRow | undefined) ?? null;
}

/** A programme's limits, the defaults filling what is not stored. A read that fails gives the defaults: a doubt never
 *  tightens a limit. Never throws. */
export function programmeLimits(db: DatabaseSync, program: string): ProgrammeLimits {
  try { return limitsOf(limitsRow(db, program)); } catch { return { ...DEFAULT_LIMITS }; }
}

/** True when the programme has no stored record (or it cannot be read). */
export function programmeLimitsIsDefault(db: DatabaseSync, program: string): boolean {
  try { return limitsRow(db, program) === null; } catch { return true; }
}

/** The operator's write, through `POST /api/programmes/:slug/limits` only. */
export function setProgrammeLimits(db: DatabaseSync, program: string, l: ProgrammeLimits, by: string, now: number): void {
  db.prepare(
    'INSERT INTO programme_limits (program, reviewSoft, reviewHard, parallelEpics, idleWarnDays, idleCloseDays, updatedAt, updatedBy) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(program) DO UPDATE SET reviewSoft = excluded.reviewSoft, '
    + 'reviewHard = excluded.reviewHard, parallelEpics = excluded.parallelEpics, idleWarnDays = excluded.idleWarnDays, '
    + 'idleCloseDays = excluded.idleCloseDays, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy',
  ).run(program, l.reviewSoft, l.reviewHard, l.parallelEpics, l.idleWarnDays, l.idleCloseDays, now, by);
}

/** The mode. A lost row, a word this build does not know, or a failed read all read `shadow`. Never throws. */
export function limitsMode(db: DatabaseSync): LimitsMode {
  try {
    const r = db.prepare('SELECT choice FROM programme_limits_settings WHERE id = 1').get() as { choice: unknown } | undefined;
    return limitsModeOf(r?.choice);
  } catch { return 'shadow'; }
}

/** The operator's write, through `POST /api/coord/programme-limits` only. */
export function setLimitsMode(db: DatabaseSync, mode: LimitsMode, now: number): void {
  db.prepare('INSERT INTO programme_limits_settings (id, choice, updatedAt) VALUES (1, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET choice = excluded.choice, updatedAt = excluded.updatedAt').run(mode, now);
}

/** One "would refuse" record, its time moved to the latest. A failed write is dropped: the record is evidence, never a gate. */
export function recordLimitWould(db: DatabaseSync, w: LimitWould): void {
  try {
    db.prepare('INSERT INTO programme_limit_would (program, door, code, subject, at) VALUES (?, ?, ?, ?, ?) '
      + 'ON CONFLICT(program, door, code, subject) DO UPDATE SET at = excluded.at').run(w.program, w.door, w.code, w.subject, w.at);
  } catch { /* dropped */ }
}

/** Per refusal word, how many records a programme has at or after `sinceMs`. Every word is present. */
export function limitWouldCounts(db: DatabaseSync, program: string, sinceMs: number): Record<LimitRefusal, number> {
  const out = Object.fromEntries(LIMIT_REFUSAL_WORDS.map((w) => [w, 0])) as Record<LimitRefusal, number>;
  try {
    const rows = db.prepare('SELECT code, COUNT(*) AS n FROM programme_limit_would WHERE program = ? AND at >= ? GROUP BY code')
      .all(program, sinceMs) as { code: string; n: number | bigint }[];
    for (const r of rows) if (r.code in out) out[r.code as LimitRefusal] = Number(r.n);
  } catch { /* zeros */ }
  return out;
}

/** The review-round facts of one work run under the limits: its programme's limits and the coordinator's extensions.
 *  Null when the run is not found. */
export function reviewLimitFacts(db: DatabaseSync, workRunId: number): { program: string; limits: ProgrammeLimits; extensions: number } | null {
  const run = db.prepare('SELECT program FROM runs WHERE id = ?').get(workRunId) as { program: string } | undefined;
  if (run === undefined) return null;
  let extensions = 0;
  try {
    const r = db.prepare('SELECT extensions FROM review_cap WHERE workRunId = ?').get(workRunId) as { extensions: number | null } | undefined;
    extensions = Number(r?.extensions ?? 0);
  } catch { /* none */ }
  return { program: run.program, limits: programmeLimits(db, run.program), extensions };
}

/** The coordinator's granted rounds on a work run's cap (today's lift), 0 when none or unreadable. */
function reviewGrantedOf(db: DatabaseSync, workRunId: number): number {
  try {
    const r = db.prepare('SELECT granted FROM review_cap WHERE workRunId = ?').get(workRunId) as { granted: number | null } | undefined;
    return Number(r?.granted ?? 0);
  } catch { return 0; }
}

/** The review open's limit check, inside `openRun`'s transaction (spec §2.2). Reads the mode; in `off` it decides nothing.
 *  Otherwise it asks `reviewOpenVerdict`, records a refusal in the shadow journal, and answers the refusal only in `on`.
 *  `rounds` is the count `openRun` already read. */
export function reviewOpenLimitInTx(db: DatabaseSync, workRunId: number, rounds: number, now: number):
  { mode: LimitsMode; refused: 'review-ceiling' | 'review-extension-needed' | null } {
  const mode = limitsMode(db);
  const acts = modeActs(mode);
  if (!acts.record) return { mode, refused: null };
  const f = reviewLimitFacts(db, workRunId);
  if (f === null) return { mode, refused: null };
  // In shadow today's cap stands, so a coordinator's grant (+3 rounds, `review_cap.granted`) is the extensions it would have been
  // under the limits: counting it keeps the shadow evidence to the rounds `on` would really have refused (final review M2).
  const extensions = mode === 'shadow' ? f.extensions + reviewGrantedOf(db, workRunId) : f.extensions;
  const v = reviewOpenVerdict({ rounds, extensions, limits: f.limits });
  if (v.ok) return { mode, refused: null };
  recordLimitWould(db, { program: f.program, door: 'review-open', code: v.refused, subject: String(workRunId), at: now });
  return { mode, refused: acts.refuse ? v.refused : null };
}
