// L3 adapter: the replay quiz's record, `continuity_quiz_runs` (Overlord spec §3.3.9 C52; W1a, the replay quiz piece, plan
// `w1a-replay-quiz.md` Task 1, and the record path, plan `2026-11-17-overlord-quiz-record.md` Task 7). Its own module, so the
// quiz lane shares no store file with the server spine. ONE inserter, `insertQuizRun`, which records a run as `pending` with
// no baseline (slug quiz-run-pending-until-confirmed); ONE ruler, `ruleQuizRun`, the one writer of `state`, `ruledAt`,
// `ruledBy` and `baseline`, which asks `quiz.ts#quizRuleVerdict` inside its own transaction over the rows already recorded and
// the W1a lane-arm rows read through the reader its caller hands it (`CoordStore.laneArmSetting`, the one reader of
// `lane_arm_settings`). Reads: `quizRuns`, `quizRecordedAts` and `quizPendingWaits` (the lane's: confirmed rows, and whether
// any run is pending), `quizBaselineRead` (the lane-arm door's fact, confirmed rows only, with the baseline's date),
// `quizPendingRead` (the card's) and `quizPendingCount` (the record door's). Run 3212 adds the unattended run's status row,
// `continuity_quiz_status`: ONE writer, `writeQuizStatus`, and its read, `quizStatusRead`. Review 3232 adds the unattended
// record's confirm key (`confirmKeyHash`, written by the inserter alone: minted on a record, and only a pending run's is ever
// read, so a run once ruled can never be confirmed by it again), the operator's withdraw (`withdrawnAt`, `withdrawnBy`, the
// ruler's) and the baseline's wake (`wokeAt`, ONE writer, `markQuizBaselineWoken`). Nothing here decides beyond asking those
// rules, and no read folds a failure into an answer: each tells a failed read apart.
import { createHash, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { LaneArmQuizReads, LaneArmRead } from '../coord/laneArm.js';
import { tx } from '../coord/tx.js';
import type { CoordStore } from '../coord/store.js';
import { itemRaisedWithTitle } from '../coord/ledgersStore.js';
import { QUIZ_SHA_PREFIX, isQuizTickOutcome, type LaneArmQuizPending, type LaneArmQuizTick } from '../../../shared/lane-arm.js';
import {
  QUIZ_ITEM_PROGRAMME, QUIZ_RUN_STATES, QUIZ_WITHDRAW_RULING, W1A_ARM_ROWS, quizRuleVerdict, type QuizArmed, type QuizConfirmKeyFact,
  type QuizConfirmedRun, type QuizReport, type QuizRuling, type QuizRunExtra, type QuizRunState, type W1aArmRow,
} from './quiz.js';
import type { QuizLanePort } from './quizLane.js';

/** What the inserter records: the report and its extra columns as `quizRecordVerdict` read them, who recorded it, and when. */
export interface QuizRunInsert {
  report: QuizReport;
  extra: QuizRunExtra;
  recordedBy: string;
  recordedAt: number;
  /** The sha256 of a fresh confirm key, for an unattended record (review 3232 F1a); absent for a hand record. */
  confirmKeyHash?: string;
}

/** One recorded run. The extra columns are null on a row an older build wrote (none exist live: the record door never shipped
 *  before them). */
export interface QuizRunRow extends QuizReport {
  id: number;
  recordedAt: number;
  recordedBy: string;
  baseline: boolean;
  state: QuizRunState | 'unknown';
  ruledAt: number | null;
  ruledBy: string | null;
  answered: number | null;
  runFailed: number | null;
  absent: number | null;
}

/** `fresh: false` is a resend that met the unique `reportSha`: the first row stands, and its id and state are answered (a
 *  discarded report's bytes are never recorded again). A statement that fails answers `write-failed`, never a throw. */
export type QuizRunInsertResult =
  | { ok: true; id: number; fresh: boolean; state: QuizRunState | 'unknown'; keyed: boolean }
  | { ok: false; kind: 'write-failed' };
export type QuizRunsRead = { ok: true; rows: QuizRunRow[] } | { ok: false; detail: string };
/** Whether a confirmed baseline row exists, with its `recordedAt`, or the read failed: never folded into `exists: false`.
 *  Assignable to `LaneArmBaseline`, so the lane-arm door and the lane read it unchanged (slug baseline-read-carries-its-date). */
export type QuizBaselineRead =
  | { ok: true; exists: true; at: number } | { ok: true; exists: false; at: null } | { ok: false; detail: string };
export type QuizPendingRead = { ok: true; runs: LaneArmQuizPending[] } | { ok: false; detail: string };
/** `changed: false` is a `match` resend: the row was already ruled with the same sha, and nothing was written. */
export type QuizRuleResult =
  | { ok: true; id: number; state: Exclude<QuizRunState, 'pending'>; baseline: boolean; changed: boolean; reportSha: string }
  | { ok: false; kind: 'bad-request'; detail: string }
  | { ok: false; kind: 'write-failed' };

const stateOf = (v: unknown): QuizRunState | 'unknown' =>
  (typeof v === 'string' && (QUIZ_RUN_STATES as readonly string[]).includes(v) ? v as QuizRunState : 'unknown');

const COLS = 'id, measuredAt, recordedAt, recordedBy, reportSha, questionsSha, questions, families, score, lo, hi, judgeModel, '
  + 'ccrcRelease, claudeBuilds, steerArmed, agentsOnArmed, baseline, state, ruledAt, ruledBy, answered, runFailed, absent';

interface RawRow {
  id: number; measuredAt: number; recordedAt: number; recordedBy: string; reportSha: string; questionsSha: string;
  questions: number; families: number; score: number; lo: number; hi: number; judgeModel: string; ccrcRelease: string;
  claudeBuilds: string; steerArmed: string; agentsOnArmed: string; baseline: number; state: string; ruledAt: number | null;
  ruledBy: string | null; answered: number | null; runFailed: number | null; absent: number | null;
}

/** The row's JSON column is written by `insertQuizRun` alone, from a typed array, so a value that does not parse as one is a
 *  corrupt file: it throws, naming the row, and the read answers that failure. */
function rowOf(r: RawRow): QuizRunRow {
  const builds: unknown = JSON.parse(r.claudeBuilds);
  if (!Array.isArray(builds) || !builds.every((b) => typeof b === 'string')) throw new Error(`quiz run ${r.id}: claudeBuilds is not a string list`);
  return {
    id: r.id, measuredAt: r.measuredAt, recordedAt: r.recordedAt, recordedBy: r.recordedBy, reportSha: r.reportSha,
    questionsSha: r.questionsSha, questions: r.questions, families: r.families, score: r.score, lo: r.lo, hi: r.hi,
    judgeModel: r.judgeModel, ccrcRelease: r.ccrcRelease, claudeBuilds: builds as string[],
    steerArmed: r.steerArmed as QuizArmed, agentsOnArmed: r.agentsOnArmed as QuizArmed, baseline: r.baseline === 1,
    state: stateOf(r.state), ruledAt: r.ruledAt, ruledBy: r.ruledBy, answered: r.answered, runFailed: r.runFailed, absent: r.absent,
  };
}

/** THE TABLE'S ONE INSERTER. In one transaction: a resend (the same `reportSha`) answers the stored row and writes nothing,
 *  but for one case: an unattended resend of a run that is still pending and was itself recorded unattended replaces its key
 *  hash, so a runner whose confirmation was lost can confirm on its next tick (the old key is void). A hand-recorded run never
 *  gains a key. Otherwise the row is inserted `pending`, with no baseline: only a ruling (`ruleQuizRun`) can make one. `keyed`
 *  says whether `confirmKeyHash` now stands for this call. */
export function insertQuizRun(db: DatabaseSync, input: QuizRunInsert): QuizRunInsertResult {
  try {
    return tx(db, () => {
      const dup = db.prepare('SELECT id, state, confirmKeyHash FROM continuity_quiz_runs WHERE reportSha = ?').get(input.report.reportSha) as
        { id: number; state: string; confirmKeyHash: string | null } | undefined;
      if (dup !== undefined) {
        const rekey = input.confirmKeyHash !== undefined && dup.state === 'pending' && dup.confirmKeyHash !== null;
        if (rekey) db.prepare('UPDATE continuity_quiz_runs SET confirmKeyHash = ? WHERE id = ?').run(input.confirmKeyHash ?? null, dup.id);
        return { ok: true as const, id: dup.id, fresh: false, state: stateOf(dup.state), keyed: rekey };
      }
      const r = input.report;
      const x = input.extra;
      const res = db.prepare(
        'INSERT INTO continuity_quiz_runs (measuredAt, recordedAt, recordedBy, reportSha, questionsSha, questions, families, score, '
        + 'lo, hi, judgeModel, ccrcRelease, claudeBuilds, steerArmed, agentsOnArmed, baseline, state, answered, correct, runFailed, '
        + 'absent, arm, settingsMode, pilot, ci, method, bootstrapB, inputs, confirmKeyHash) '
        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(r.measuredAt, input.recordedAt, input.recordedBy, r.reportSha, r.questionsSha, r.questions, r.families, r.score, r.lo,
        r.hi, r.judgeModel, r.ccrcRelease, JSON.stringify(r.claudeBuilds), r.steerArmed, r.agentsOnArmed, x.answered, x.correct,
        x.runFailed, x.absent, x.arm, x.settingsMode, x.pilot, x.ci, x.method, x.bootstrapB, JSON.stringify(x.inputs),
        input.confirmKeyHash ?? null);
      return { ok: true as const, id: Number(res.lastInsertRowid), fresh: true, state: 'pending' as const, keyed: input.confirmKeyHash !== undefined };
    });
  } catch {
    return { ok: false, kind: 'write-failed' };
  }
}

/** The confirm key a `match` carried, measured against the run's stored hash in constant time. */
function keyFactOf(stored: string | null, key: string | undefined): QuizConfirmKeyFact {
  if (stored === null || key === undefined) return 'absent';
  const a = Buffer.from(createHash('sha256').update(key, 'utf8').digest('hex'), 'utf8');
  const b = Buffer.from(stored, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b) ? 'matches' : 'wrong';
}
/** The sha256 hex a confirm key is stored as. */
export const quizConfirmKeyHash = (key: string): string => createHash('sha256').update(key, 'utf8').digest('hex');

/** THE TABLE'S ONE RULER (F3): the one writer of `state`, `ruledAt`, `ruledBy`, `baseline`, `withdrawnAt` and `withdrawnBy`. In
 *  one transaction it reads the run's state, report sha and key hash, every row's state and baseline, and the W1a rows through
 *  `readLane`, asks `quizRuleVerdict`, and writes its answer; a refusal, and a `match` resend (`same`), write nothing. `sha` and
 *  `key` are the `match` ruling's (run 3212; review 3232 F1a): the sha the unattended run measured and the confirm key its
 *  record call was answered. A withdraw writes `withdrawnAt`/`withdrawnBy` and keeps the confirmation's `ruledAt`/`ruledBy`. */
export function ruleQuizRun(
  db: DatabaseSync, input: { id: number; action: QuizRuling; at: number; by: string; sha?: string; key?: string },
  readLane: (lane: W1aArmRow) => LaneArmRead,
): QuizRuleResult {
  try {
    return tx(db, (): QuizRuleResult => {
      const all = (db.prepare('SELECT id, state, baseline, reportSha, confirmKeyHash FROM continuity_quiz_runs ORDER BY id').all() as
        { id: number; state: string; baseline: number; reportSha: string; confirmKeyHash: string | null }[]);
      const self = all.find((r) => r.id === input.id);
      const runs = all.filter((r) => r.id !== input.id).flatMap((r) => {
        const state = stateOf(r.state);
        return state === 'unknown' ? [] : [{ state, baseline: r.baseline === 1 }];
      });
      const w1aChoices = Object.fromEntries(W1A_ARM_ROWS.map((lane) => [lane, readLane(lane)])) as Record<W1aArmRow, LaneArmRead>;
      const withdraw = input.action === QUIZ_WITHDRAW_RULING;
      const sha = input.sha === undefined && !withdraw ? undefined
        : { stored: self?.reportSha ?? null, claimed: input.sha ?? '', baseline: self?.baseline === 1 };
      const v = quizRuleVerdict({ id: input.id, state: self === undefined ? null : stateOf(self.state), action: input.action, runs, w1aChoices,
        ...(sha === undefined ? {} : { sha }), key: keyFactOf(self?.confirmKeyHash ?? null, input.key) });
      if (v.kind === 'refuse') return { ok: false, kind: 'bad-request', detail: v.detail };
      const reportSha = self?.reportSha ?? '';
      if (v.kind === 'same') return { ok: true, id: input.id, state: v.state, baseline: v.baseline, changed: false, reportSha };
      db.prepare(withdraw ? 'UPDATE continuity_quiz_runs SET state = ?, baseline = ?, withdrawnAt = ?, withdrawnBy = ? WHERE id = ?'
        : 'UPDATE continuity_quiz_runs SET state = ?, baseline = ?, ruledAt = ?, ruledBy = ? WHERE id = ?')
        .run(v.state, v.baseline ? 1 : 0, input.at, input.by, input.id);
      return { ok: true, id: input.id, state: v.state, baseline: v.baseline, changed: true, reportSha };
    });
  } catch {
    return { ok: false, kind: 'write-failed' };
  }
}

/** Every recorded run, oldest first. */
export function quizRuns(db: DatabaseSync): QuizRunsRead {
  try {
    const rows = db.prepare(`SELECT ${COLS} FROM continuity_quiz_runs ORDER BY id`).all() as unknown as RawRow[];
    return { ok: true, rows: rows.map(rowOf) };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** When each CONFIRMED run was recorded, oldest first: the quiz lane's read. Review 2442 F2 replaced review 2121 F2's rule
 *  (a pending run held the week): a pending run never silences the week's item, and a discarded one counts for nothing. It
 *  selects that column alone, so a corrupt value in another column never makes the lane's read fail. */
export function quizRecordedAts(db: DatabaseSync): { ok: true; value: number[] } | { ok: false; detail: string } {
  try {
    const rows = db.prepare("SELECT recordedAt FROM continuity_quiz_runs WHERE state = 'confirmed' ORDER BY id").all() as { recordedAt: number }[];
    return { ok: true, value: rows.map((r) => r.recordedAt) };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Run 4809: the newest confirmed run (by when it was confirmed: its ruling's time, else its record's), the quiz lane's settle
 *  read; null when none is, or why the read failed. */
export function quizLatestConfirmed(db: DatabaseSync): { ok: true; value: QuizConfirmedRun | null } | { ok: false; detail: string } {
  try {
    const r = db.prepare("SELECT id, reportSha, baseline, recordedAt, COALESCE(ruledAt, recordedAt) AS at FROM continuity_quiz_runs WHERE state = 'confirmed' "
      + 'ORDER BY at DESC, id DESC LIMIT 1').get() as { id: number; reportSha: string; baseline: number; recordedAt: number; at: number } | undefined;
    return { ok: true, value: r === undefined ? null : { id: r.id, reportSha: r.reportSha, baseline: r.baseline === 1, at: r.at, recordedAt: r.recordedAt } };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** Whether any recorded run waits for the operator's ruling: the quiz lane's read, so the week's item says so. */
export function quizPendingWaits(db: DatabaseSync): { ok: true; value: boolean } | { ok: false; detail: string } {
  try {
    return { ok: true, value: db.prepare("SELECT 1 FROM continuity_quiz_runs WHERE state = 'pending' LIMIT 1").get() !== undefined };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** How many runs are pending, leaving out a row with `exceptSha` (a resend of that report): the record door's count for the
 *  pending cap. It throws on a failed read, and the door answers `write-failed`. */
export function quizPendingCount(db: DatabaseSync): number {
  return (db.prepare("SELECT count(*) AS n FROM continuity_quiz_runs WHERE state = 'pending'").get() as { n: number }).n;
}

/** Whether a report with this sha is already recorded, in any state (review 2449 F3: its resend answers its own row before the
 *  pending cap). Throws on a failed read, as `quizPendingCount` does. */
export function quizReportRecorded(db: DatabaseSync, reportSha: string): boolean {
  return db.prepare('SELECT 1 FROM continuity_quiz_runs WHERE reportSha = ?').get(reportSha) !== undefined;
}

/** Whether a confirmed baseline row exists, and when it was recorded: the lane-arm door's fact (`decideLaneArmPost`), the quiz
 *  lane's title and the card's line. */
export function quizBaselineRead(db: DatabaseSync): QuizBaselineRead {
  try {
    const hit = db.prepare("SELECT recordedAt FROM continuity_quiz_runs WHERE baseline = 1 AND state = 'confirmed' ORDER BY id LIMIT 1")
      .get() as { recordedAt: number } | undefined;
    return hit === undefined ? { ok: true, exists: false, at: null } : { ok: true, exists: true, at: hit.recordedAt };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** The confirmed baseline's run, its report sha and when the coordinator was mailed for it (review 3232 F4), or none, or why
 *  the read failed. */
export type QuizBaselineWakeRead =
  | { ok: true; row: { id: number; reportSha: string; wokeAt: number | null } | null } | { ok: false; detail: string };
export function quizBaselineWakeRead(db: DatabaseSync): QuizBaselineWakeRead {
  try {
    const r = db.prepare("SELECT id, reportSha, wokeAt FROM continuity_quiz_runs WHERE baseline = 1 AND state = 'confirmed' ORDER BY id LIMIT 1")
      .get() as { id: number; reportSha: string; wokeAt: number | null } | undefined;
    return { ok: true, row: r ?? null };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
/** `wokeAt`'S ONE WRITER (review 3232 F4): the baseline run's wake was queued at `at`. False when the statement failed. */
export function markQuizBaselineWoken(db: DatabaseSync, id: number, at: number): boolean {
  try {
    db.prepare('UPDATE continuity_quiz_runs SET wokeAt = ? WHERE id = ? AND wokeAt IS NULL').run(at, id);
    return true;
  } catch {
    return false;
  }
}

/** The runs waiting for the operator's ruling, in id order (the order they were recorded, never a field inside a report):
 *  the card's read, with what the operator matches before a Confirm (review 2442 F1). */
export function quizPendingRead(db: DatabaseSync): QuizPendingRead {
  try {
    const rows = db.prepare('SELECT id, recordedAt, reportSha, recordedBy, measuredAt, score, lo, hi, questions, families, answered, '
      + "runFailed, absent FROM continuity_quiz_runs WHERE state = 'pending' ORDER BY id").all() as unknown as
      (Omit<LaneArmQuizPending, 'reportShaPrefix'> & { reportSha: string } & Record<string, number | null>)[];
    return { ok: true, runs: rows.map((r) => ({
      id: r.id, recordedAt: r.recordedAt, reportShaPrefix: r.reportSha.slice(0, QUIZ_SHA_PREFIX), recordedBy: r.recordedBy,
      measuredAt: r.measuredAt, score: r.score, lo: r.lo, hi: r.hi, questions: r.questions, families: r.families,
      answered: r.answered ?? 0, runFailed: r.runFailed ?? 0, absent: r.absent ?? 0,
    })) };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/** What the status row keeps beside the tick: the week and word the coordinator was last mailed for, and the waiting streak
 *  on the week's account (review 3232 F9; the account is the week's since run 3538). */
export interface QuizStatusKept { mailedKey: string | null; waitingSince: string | null; goneMailedKey: string | null }
/** The unattended run's last status (run 3212), with what the row keeps beside it, or no row yet, or why the read failed
 *  (never folded into "no row"). */
export type QuizStatusRead =
  | { ok: true; row: (LaneArmQuizTick & QuizStatusKept) | null } | { ok: false; detail: string };
export function quizStatusRead(db: DatabaseSync): QuizStatusRead {
  try {
    const r = db.prepare('SELECT week, act, outcome, word, detail, account, at, mailedKey, waitingSince, goneMailedKey FROM continuity_quiz_status '
      + 'WHERE id = 1').get() as
      ({ week: string | null; act: string; outcome: string; word: string | null; detail: string | null; account: string | null; at: number } & QuizStatusKept)
      | undefined;
    if (r === undefined) return { ok: true, row: null };
    if (!isQuizTickOutcome(r.outcome)) return { ok: false, detail: `continuity_quiz_status holds the outcome ${JSON.stringify(r.outcome)}` };
    return { ok: true, row: { ...r, outcome: r.outcome } };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}
/** THE STATUS ROW'S ONE WRITER (run 3212): replaces row 1 with the tick's status, the runner's trace, when the server stored it,
 *  and what the door decided to keep (`quiz.ts#quizStatusMailOf`, `quiz.ts#quizWaitingStreakOf`). A statement that fails
 *  answers false, never a throw. */
export function writeQuizStatus(db: DatabaseSync, t: LaneArmQuizTick, by: string, receivedAt: number, kept: QuizStatusKept): boolean {
  try {
    db.prepare('INSERT INTO continuity_quiz_status (id, week, act, outcome, word, detail, account, at, receivedAt, mailedKey, reportedBy, '
      + 'waitingSince, goneMailedKey) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET week = excluded.week, '
      + 'act = excluded.act, outcome = excluded.outcome, word = excluded.word, detail = excluded.detail, account = excluded.account, '
      + 'at = excluded.at, receivedAt = excluded.receivedAt, mailedKey = excluded.mailedKey, reportedBy = excluded.reportedBy, '
      + 'waitingSince = excluded.waitingSince, goneMailedKey = excluded.goneMailedKey')
      .run(t.week, t.act, t.outcome, t.word, t.detail, t.account, t.at, receivedAt, kept.mailedKey, by, kept.waitingSince, kept.goneMailedKey);
    return true;
  } catch {
    return false;
  }
}

/** The Shadow lanes card's quiz reads (`laneArm.ts#laneArmViewOf`), each its own failure, and the baseline's run id. */
export function quizCardReads(db: DatabaseSync): LaneArmQuizReads {
  const run = quizBaselineWakeRead(db);
  return { baseline: quizBaselineRead(db), baselineId: run.ok && run.row !== null ? run.row.id : null, pending: quizPendingRead(db),
    status: quizStatusRead(db) };
}

/** The quiz lane's port (`quizLane.ts#QuizLanePort`) over the store, built once in the composition root. */
export function quizLanePortOf(coord: Pick<CoordStore, 'db' | 'raiseItem' | 'itemsFor' | 'moveItem'>, recordReady: boolean): QuizLanePort {
  const read = <T>(f: () => T): { ok: true; value: T } | { ok: false; detail: string } => {
    try { return { ok: true, value: f() }; } catch (e) { return { ok: false, detail: e instanceof Error ? e.message : String(e) }; }
  };
  return {
    recordReady,
    recordedAts: () => quizRecordedAts(coord.db),
    pendingWaits: () => quizPendingWaits(coord.db),
    baseline: () => quizBaselineRead(coord.db),
    itemRaised: (titles) => read(() => titles.some((t) => itemRaisedWithTitle(coord.db, QUIZ_ITEM_PROGRAMME, 'ccrc', t))),
    // run 4809: the tick alone, without what the row keeps beside it for the mail rules
    status: () => {
      const s = quizStatusRead(coord.db);
      if (!s.ok) return s;
      if (s.row === null) return { ok: true, value: null };
      const { week, act, outcome, word, detail, account, at } = s.row;
      return { ok: true, value: { week, act, outcome, word, detail, account, at } };
    },
    latestConfirmed: () => quizLatestConfirmed(coord.db),
    openItems: (now) => read(() => coord.itemsFor(QUIZ_ITEM_PROGRAMME, now).open
      .map((i) => ({ id: i.id, title: i.title, raisedBy: i.raisedBy, raisedAt: i.raisedAt }))),
    raise: (input, now) => coord.raiseItem(input, now, 'ccrc'),
    settle: (id, note, now) => {
      const r = coord.moveItem(id, 'settle', 'ccrc', { note }, now, { programmeHasOpenRun: false });
      // an item closed between the read and the move is closed already: only another refusal is a failure
      if (!r.ok && r.why !== 'not-open') throw new Error(`the quiz lane could not settle item ${id}: ${r.why}`);
    },
  };
}
