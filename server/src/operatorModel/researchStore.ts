// The research lane's rows in the private store (Overlord spec §3.9 C95, §9.4 rules 10 and 11; plan
// docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Tasks 2 to 4). Ring L3, context C11: the SQL of migration 5's four
// tables, and nothing else. Every function takes the handle `OperatorModelStore` holds and is called from its methods, inside
// their transaction where they write (`writers-map.test.ts` names each table's writers here). The wipe form is the one exception:
// W4's "wipe everything" calls it inside its own transaction.
//
// A question's state changes only through `RESEARCH_MOVES` (L0): `moveResearchQuestion` asks `researchMoveVerdict` (L1) first,
// and its `UPDATE` re-checks the state with a `WHERE state IN (…)` built from the same table, so a move that raced another
// changes no row and answers what it found (the `writeDeliveries` form). No function here logs, and none reads a text column
// back to a caller but the tests: a question's parts reach no log line.
import type { DatabaseSync } from 'node:sqlite';
import {
  RESEARCH_MOVES, RESEARCH_STATES, isResearchState,
  type EgressDoor, type ResearchInsertState, type ResearchMode, type ResearchQuestion, type ResearchState, type ResearchVerdicts,
} from '../../../shared/research.js';
import { researchMoveVerdict, type ResearchMoveRefusal } from '../coord/researchAsk.js';
import type { EgressRefusalAt } from '../coord/egressThrottle.js';
import type { ResearchCutoffs } from '../coord/researchRetention.js';

/** One question to insert: its parts already masked by the decider, its verdicts, and the state it is inserted at. */
export interface ResearchQuestionInsert {
  readonly at: number;
  readonly generation: number | null;
  readonly opKey: string | null;
  readonly mode: ResearchMode;
  readonly question: ResearchQuestion;
  readonly verdicts: ResearchVerdicts;
  readonly state: ResearchInsertState;
}

/** The question an operation key already recorded in this generation, or null. A key with no generation dedupes nothing. */
export function researchQuestionByKey(db: DatabaseSync, generation: number | null, opKey: string | null): number | null {
  if (generation === null || opKey === null) return null;
  const r = db.prepare('SELECT id FROM research_questions WHERE generation = ? AND opKey = ?').get(generation, opKey) as { id: number } | undefined;
  return r?.id ?? null;
}

/** Inserts one question and answers its id. In the caller's transaction. */
export function insertResearchQuestion(db: DatabaseSync, q: ResearchQuestionInsert): number {
  const r = db.prepare('INSERT INTO research_questions (at, generation, opKey, mode, ask, fields, seeds, verdicts, state) '
    + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(q.at, q.generation, q.opKey, q.mode, q.question.ask, JSON.stringify(q.question.fields), JSON.stringify(q.question.seeds),
      JSON.stringify(q.verdicts), q.state);
  return Number(r.lastInsertRowid);
}

/** Counts one egress refusal of a door (a throttled ask is recorded throttled, and the throttle does not count it). */
export function recordEgressRefusal(db: DatabaseSync, at: number, door: EgressDoor, throttled: boolean): void {
  db.prepare('INSERT INTO egress_refusals (at, door, throttled) VALUES (?, ?, ?)').run(at, door, throttled ? 1 : 0);
}

/** Every egress refusal after `since`, across every door: what the throttle's verdict reads. */
export function egressRefusalsSince(db: DatabaseSync, since: number): EgressRefusalAt[] {
  return (db.prepare('SELECT at, throttled FROM egress_refusals WHERE at > ? ORDER BY at').all(since) as { at: number; throttled: number }[])
    .map((r) => ({ at: r.at, throttled: r.throttled !== 0 }));
}

/** The states a question may move to `to` from, from `RESEARCH_MOVES`. */
const sourcesOf = (to: ResearchState): ResearchState[] => RESEARCH_STATES.filter((s) => RESEARCH_MOVES[s].includes(to));

export type ResearchMoveWrite =
  | { readonly changed: true; readonly state: ResearchState }
  | { readonly changed: false; readonly state: ResearchState | 'absent' | 'unknown'; readonly why: ResearchMoveRefusal | 'absent' | 'raced' };

/** Moves one question to `to` (with `cause` for `failed`), stamping `settledAt` when `to` is terminal. The verdict first; then
 *  the `UPDATE`, whose `WHERE state IN (…)` is the table's sources of `to`, so a raced move changes nothing. In the caller's
 *  transaction or alone. */
export function moveResearchQuestion(db: DatabaseSync, id: number, to: ResearchState, cause: string | null, at: number): ResearchMoveWrite {
  const row = db.prepare('SELECT state FROM research_questions WHERE id = ?').get(id) as { state: string } | undefined;
  if (row === undefined) return { changed: false, state: 'absent', why: 'absent' };
  const from = isResearchState(row.state) ? row.state : 'unknown';
  const v = researchMoveVerdict(row.state, to, cause);
  if (!v.ok) return { changed: false, state: from, why: v.why };
  const sources = sourcesOf(to);
  const terminal = RESEARCH_MOVES[to].length === 0;
  const r = db.prepare(`UPDATE research_questions SET state = ?, cause = ?, settledAt = ? WHERE id = ? AND state IN (${sources.map(() => '?').join(', ')})`)
    .run(to, cause, terminal ? at : null, id, ...sources);
  if (Number(r.changes) === 0) return { changed: false, state: from, why: 'raced' };
  return { changed: true, state: to };
}

export interface ResearchDeleted { readonly questions: number; readonly pages: number; readonly records: number; readonly refusals: number }

/** Retention (§9.4 rule 10), in the caller's transaction: the pages and records of every question at or before the question
 *  cutoff, then those questions; then every page at or before the page cutoff; then the egress count's old rows. A null
 *  question cutoff (an unreadable setting) deletes no question and no record. */
export function deleteResearchThrough(db: DatabaseSync, c: ResearchCutoffs): ResearchDeleted {
  let pages = 0;
  let records = 0;
  let questions = 0;
  if (c.questionsBefore !== null) {
    const old = 'SELECT id FROM research_questions WHERE at <= ?';
    pages += Number(db.prepare(`DELETE FROM research_pages WHERE questionId IN (${old})`).run(c.questionsBefore).changes);
    records += Number(db.prepare(`DELETE FROM research_records WHERE questionId IN (${old})`).run(c.questionsBefore).changes);
    questions = Number(db.prepare('DELETE FROM research_questions WHERE at <= ?').run(c.questionsBefore).changes);
  }
  pages += Number(db.prepare('DELETE FROM research_pages WHERE at <= ?').run(c.pagesBefore).changes);
  const refusals = Number(db.prepare('DELETE FROM egress_refusals WHERE at <= ?').run(c.refusalsBefore).changes);
  return { questions, pages, records, refusals };
}

/** The wipe form (§9.4 rule 11): every row of every research table, in the caller's transaction. W4's "wipe everything" is its
 *  caller. Each table is spelled out, so the writers census sees every DELETE; `research-store.test.ts` holds this list equal to
 *  `RESEARCH_TABLES`, which it holds equal to migration 5's tables. */
export function wipeResearchInTx(db: DatabaseSync): void {
  db.prepare('DELETE FROM research_pages').run();
  db.prepare('DELETE FROM research_records').run();
  db.prepare('DELETE FROM research_questions').run();
  db.prepare('DELETE FROM egress_refusals').run();
}
