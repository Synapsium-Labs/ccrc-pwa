// The plan tables' SQL (Linear hierarchy design 2026-11-10 §4.2, D-8181): epics, checkpoints, tickets, the Linear bindings,
// the sync's due queue and the per-project hierarchy settings; and the programme's phases and their references (programme
// work map WM0, D-8715), whose one writer this is too; and a ticket's done time and evidence (`doneAt`, `doneEvidence`, WM1,
// D-8727), written here and by WM1's back-fill migration alone.
//
// Ring L3: an adapter, which reads and writes coord.db through the handle it is handed. Its `node:sqlite` import is a type,
// so its facts alone read L1, and this line is what holds it in L3 (D-9148, pinned by `outward-edges.test.ts`).
//
// It sits beside `store.ts` in the same ring and context (Coordination), in `ledgersStore.ts`'s idiom: every function takes
// the store's `DatabaseSync` and is synchronous. It holds the handle (`core-vocab.test.ts`'s `HANDLE_HOLDERS`); the plan
// routes, the hierarchy routes, `PlanSync`, `DriftPass` and `LinearMigration` take the `PlanStorePort` built once in
// `index.ts` and never name `coord.db`. A function named `…InTx` runs inside the caller's open transaction and opens none
// (`DatabaseSync` transactions do not nest); every other write opens its own. The decisions are `planPolicy.ts`'s.
import type { DatabaseSync } from 'node:sqlite';
import type { RunState } from '../../../shared/api.js';
import { REVIEW_DONE_SUBJECT, TERMINAL_RUN_STATES } from '../../../shared/api.js';
import type { FleetRow, FleetTicketStep } from './fleetTicketPolicy.js';
import {
  LINEAR_SYNC_PROGRAMME, UPKEEP_DUE_PREFIX, UPKEEP_EPIC_KEY, UPKEEP_EPIC_TITLE,
  type BindingKind, type BindingState, type InboundState, type CheckpointEvidence, type CheckpointKind, type CheckpointState, type EpicState,
  type PhaseRefKind, type PlanEndOutcome, type TicketDoneEvidence, type TicketKind, type TicketSource, type TicketState,
  MIGRATION_PLAN_BY, type IssueSnapshot, type MapBody, type MigrationState, type MigrationWaitingWhy,
  AUTO_TICKET_CHOICES, AUTO_TICKET_OVERRIDES, type AutoTicketChoice, type AutoTicketOverride, fleetTicketKey, type TicketDoneMode,
  type MigrationStarter, type MigrationView, type RolloutChoice, type RolloutShareWord,
} from '../../../shared/plan.js';
import { AUTO_TICKET_PREFIX, autoTicketKey, ccrcIssueIds, epicAdmitsRun, epicIsDone, fitInboundText } from './planPolicy.js';
import { inboundRetirable, retireWhyOf, type RetireWhy } from '../linear/inboundRetire.js';
import { ADOPTED_FINGERPRINT } from '../linear/planSyncPolicy.js';
// D-9131: the `adopted` word's home is the L1 fingerprint encoding; the store imports it and re-exports it for its own readers.
export { ADOPTED_FINGERPRINT } from '../linear/planSyncPolicy.js';
import { tx } from './tx.js';
import * as lifecycle from './programmeLifecycleStore.js';
import { markSyncDueInTx } from './programmeLifecycleStore.js';
export { markSyncDueInTx } from './programmeLifecycleStore.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import type { FleetFileRefusal } from '../../../shared/plan.js';

// ── Rows ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface EpicRow {
  id: number; program: string | null; project: string; waves: number[]; key: string; ordinal: number; title: string;
  summary: string; state: EpicState; droppedWhy: string | null; putBackAt: number | null; openedAt: number | null;
  doneAt: number | null;
}
export interface CheckpointRow {
  id: number; epicId: number; key: string; ordinal: number; title: string; kind: CheckpointKind; proves: number[];
  state: CheckpointState; droppedWhy: string | null; putBackAt: number | null; metAt: number | null;
  evidence: CheckpointEvidence | null; itemId: number | null;
}
export interface TicketRow {
  id: number; program: string | null; project: string; epicId: number; checkpointId: number | null; key: string;
  kind: TicketKind; title: string; body: string; source: TicketSource; state: TicketState; runId: number | null;
  droppedWhy: string | null; putBackAt: number | null;
}
export interface BindingRow {
  id: number; localKind: BindingKind; localId: number; workspaceId: string; teamKey: string | null;
  linearId: string | null; identifier: string | null; fingerprint: string | null; syncedAt: number | null;
  state: BindingState; failedAt: number | null; failedWord: string | null; failedInputs: string | null;
  driftCount: number; driftSince: number | null; heldItemId: number | null;
}
/** The migration's `planBy` (`shared/plan.ts`), named here for the store's readers. */
export { MIGRATION_PLAN_BY };
export interface StoredPlan {
  program: string; planBy: string | null; required: boolean;
  epics: (EpicRow & { checkpoints: CheckpointRow[]; tickets: TicketRow[] })[];
}
/** A phase reference (programme work map WM0): `refId` is an epic's or a ticket's id by `kind`; `carriedTo` the phase id a
 *  recorded carry took this ticket to. */
export interface PhaseRefRow { id: number; phaseId: number; kind: PhaseRefKind; refId: number; carriedTo: number | null; carriedAt: number | null }
/** A phase of the sequence, dropped when `droppedWhy` is set, with its references. */
export interface PhaseRow {
  id: number; program: string; key: string; ordinal: number; title: string; summary: string; droppedWhy: string | null;
  refs: PhaseRefRow[];
}

// ── Changes (what `plan put` and the verbs write) ──────────────────────────────────────────────────────────────────────

export interface NewEpic { key: string; project: string; waves: number[]; ordinal: number; title: string; summary: string }
export type EpicPatch = Partial<{ project: string; waves: number[]; ordinal: number; title: string; summary: string }>;
/** A new checkpoint names its epic by `epicKey`; the epic may be inserted in the same change. */
export interface NewCheckpoint {
  epicKey: string; key: string; ordinal: number; title: string; kind: CheckpointKind; proves: number[]; itemId: number | null;
}
export type CheckpointPatch = Partial<{ ordinal: number; title: string; kind: CheckpointKind; proves: number[]; itemId: number | null }>;
/** A new ticket names its epic by `epicKey` (and its checkpoint by `checkpointKey`). `program` is null for a ticket in a
 *  team's Upkeep epic, whose epic is then found by `project` and `epicKey`. */
export interface NewTicket {
  program: string | null; epicKey: string; checkpointKey: string | null; key: string; kind: TicketKind; title: string;
  body: string; project: string; source: TicketSource;
}
export type TicketPatch = Partial<{
  epicId: number; checkpointId: number | null; kind: TicketKind; title: string; body: string; project: string;
  state: TicketState; droppedWhy: string | null; runId: number | null;
}>;
export interface Changes<N, P> { insert: N[]; update: (P & { id: number })[]; drop: { id: number; why: string }[] }
export interface PlanChanges {
  epics: Changes<NewEpic, EpicPatch>; checkpoints: Changes<NewCheckpoint, CheckpointPatch>; tickets: Changes<NewTicket, TicketPatch>;
  /** The put's phases (`diffPhases`), applied after the tickets in the same transaction; absent: the phases are untouched. */
  phases?: PhaseChanges;
}
/** A new phase, or a reference a put ADDS (by keys: a put may add the epic or ticket it references in the same write). */
export interface NewPhase { key: string; ordinal: number; title: string; summary: string }
export type PhasePatch = Partial<{ ordinal: number; title: string; summary: string }>;
export interface NewPhaseRef { phaseKey: string; kind: PhaseRefKind; key: string }
export interface PhaseChanges { phases: Changes<NewPhase, PhasePatch>; refs: NewPhaseRef[] }
/** `plan phase-ref`'s one write (`phaseRefVerdict` decides it): add a reference, remove one, or record a carry. */
export type PhaseRefWrite =
  | { kind: 'insert'; phaseId: number; refKind: PhaseRefKind; refId: number }
  | { kind: 'delete'; refRowId: number }
  | { kind: 'carry'; fromPhaseId: number; toPhaseId: number; ticketId: number }
  | { kind: 'none' };
export const NO_PLAN_CHANGES = (): PlanChanges => ({
  epics: { insert: [], update: [], drop: [] }, checkpoints: { insert: [], update: [], drop: [] },
  tickets: { insert: [], update: [], drop: [] },
});

/** The ticket a run opens with (Task 2.5 reads this from the route's verdict). */
export type OpenRunTicket =
  | { kind: 'existing'; id: number; epicId: number; reproject: string | null }
  | { kind: 'new'; epicId: number; project: string; title: string };

/** A project's hierarchy settings (the `project_linking` columns of migration 59). */
export interface HierarchySettingsBody {
  initiatives: 'on' | 'off'; linearOwner: string | null; ownsTeam: boolean;
  /** D-9205: the project's automatic-ticket override. Absent on a write keeps the stored value; a read always carries it. */
  autoTickets?: AutoTicketOverride;
  /** D-9537: what a done ticket's issue is sent. Absent on a write keeps the stored value; a read always carries it. */
  ticketDone?: TicketDoneMode;
}

// ── Row readers ────────────────────────────────────────────────────────────────────────────────────────────────────────

type Raw = Record<string, unknown>;
const json = <T>(v: unknown, fallback: T): T => {
  if (typeof v !== 'string') return fallback;
  try { return JSON.parse(v) as T; } catch { return fallback; }
};
const epicOf = (r: Raw): EpicRow => ({ ...(r as unknown as EpicRow), waves: json<number[]>(r.waves, []) });
const checkpointOf = (r: Raw): CheckpointRow => ({
  ...(r as unknown as CheckpointRow), proves: json<number[]>(r.proves, []), evidence: json<CheckpointEvidence | null>(r.evidence, null),
});
const ticketOf = (r: Raw): TicketRow => r as unknown as TicketRow;

/** The due-queue key of an epic: its programme's slug, or `upkeep:<project>` for a team's Upkeep epic. */
const dueKeyOf = (e: { program: string | null; project: string }): string =>
  e.program ?? `${UPKEEP_DUE_PREFIX}${e.project}`;

// ── The queue ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// `markSyncDueInTx` lives in `programmeLifecycleStore.ts` (programme lifecycle W1 review, A7): the lifecycle's one writer
// marks a sync due too, and importing it from here made the two adapters import each other.
export function markSyncDue(db: DatabaseSync, program: string, at: number): void { markSyncDueInTx(db, program, at); }
export function dueSyncs(db: DatabaseSync, now: number): string[] {
  return (db.prepare('SELECT program FROM plan_sync_due WHERE dueAt <= ? ORDER BY dueAt, program').all(now) as Raw[])
    .map((r) => r.program as string);
}
export function clearSyncDue(db: DatabaseSync, program: string): void {
  db.prepare('DELETE FROM plan_sync_due WHERE program = ?').run(program);
}
/** Why a due row is deferred: a `failure`'s backoff (the next mark must not shorten it, A7/A12) or an ordinary `wait`. */
export type SyncDeferral = 'failure' | 'wait';
/** Defer a due row to `until`, for a `failure` or a `wait` ({@link SyncDeferral}). */
export function deferSync(db: DatabaseSync, program: string, until: number, why: SyncDeferral): void {
  db.prepare('UPDATE plan_sync_due SET dueAt = ?, attempts = CASE WHEN ? THEN attempts + 1 ELSE 0 END WHERE program = ?')
    .run(until, why === 'failure' ? 1 : 0, program);
}
/** The `dueAt` of a row deferred for a failure whose backoff has not passed at `now`; null when none holds the programme. */
export function heldSyncUntil(db: DatabaseSync, program: string, now: number): number | null {
  const r = db.prepare('SELECT dueAt FROM plan_sync_due WHERE program = ? AND attempts > 0 AND dueAt > ?').get(program, now) as Raw | undefined;
  return r === undefined ? null : (r.dueAt as number);
}

// ── Reads ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

export function planOf(db: DatabaseSync, program: string): StoredPlan {
  const prog = db.prepare('SELECT planBy, planRequired FROM programs WHERE slug = ?').get(program) as Raw | undefined;
  const epics = (db.prepare('SELECT * FROM plan_epics WHERE program = ? ORDER BY ordinal, id').all(program) as Raw[]).map(epicOf);
  const cps = db.prepare('SELECT c.* FROM plan_checkpoints c JOIN plan_epics e ON e.id = c.epicId WHERE e.program = ? ORDER BY c.ordinal, c.id')
    .all(program) as Raw[];
  const tks = db.prepare('SELECT * FROM plan_tickets WHERE program = ? ORDER BY id').all(program) as Raw[];
  return {
    program, planBy: (prog?.planBy as string | null | undefined) ?? null,
    // An absent row requires a plan: answering false would silently disarm `plan-missing` for a new programme.
    required: prog === undefined ? true : prog.planRequired !== 0,
    epics: epics.map((e) => ({
      ...e,
      checkpoints: cps.filter((c) => c.epicId === e.id).map(checkpointOf),
      tickets: tks.filter((t) => t.epicId === e.id).map(ticketOf),
    })),
  };
}

/** A programme's phases in order (dropped ones included), each with its references. */
export function phasesOf(db: DatabaseSync, program: string): PhaseRow[] {
  const phases = db.prepare('SELECT id, program, key, ordinal, title, summary, droppedWhy FROM plan_phases WHERE program = ? ORDER BY ordinal, id')
    .all(program) as unknown as Omit<PhaseRow, 'refs'>[];
  if (phases.length === 0) return [];
  const refs = db.prepare(
    'SELECT r.id, r.phaseId, r.kind, r.refId, r.carriedTo, r.carriedAt FROM plan_phase_refs r JOIN plan_phases p ON p.id = r.phaseId '
    + 'WHERE p.program = ? ORDER BY r.id',
  ).all(program) as unknown as PhaseRefRow[];
  return phases.map((p) => ({ ...p, refs: refs.filter((r) => r.phaseId === p.id) }));
}

export function planEndOf(db: DatabaseSync, program: string): { outcome: PlanEndOutcome; why: string | null; at: number } | null {
  const r = db.prepare('SELECT planEnd, planEndWhy, planEndAt FROM programs WHERE slug = ?').get(program) as Raw | undefined;
  if (r === undefined || r.planEnd === null || r.planEnd === undefined) return null;
  return { outcome: r.planEnd as PlanEndOutcome, why: (r.planEndWhy as string | null) ?? null, at: (r.planEndAt as number | null) ?? 0 };
}

/** Programme lifecycle W1 (D-8985, D-8993; W1 review C3): the programme's bound coordinator, its one owner. A live
 *  programme that has been bound and is not now (released, handed over by its binding alone) has no plan owner, so a
 *  released coordinator never keeps writing its plan. An ended programme (its binding released by the end) and one never
 *  bound (one the migration could not seed, a conflict, a Linear backlog row) keep `main`'s rule, so the Linear sync still
 *  tells whoever ran it: the `claimedBy` of its newest claimed run, else the session that first declared its plan (every
 *  plan door refuses an ended programme `plan-closed` on its own). */
export function planOwnerOf(db: DatabaseSync, program: string): string | null {
  const row = lifecycle.programmeRowOf(db, program);
  if (row?.coordinator != null) return row.coordinator;
  if (row !== null && !isEnded(row.state) && lifecycle.everBoundInTx(db, program)) return null;
  const run = db.prepare('SELECT claimedBy FROM runs WHERE program = ? AND claimedBy IS NOT NULL ORDER BY id DESC LIMIT 1')
    .get(program) as Raw | undefined;
  if (run !== undefined) return run.claimedBy as string;
  const prog = db.prepare('SELECT planBy FROM programs WHERE slug = ?').get(program) as Raw | undefined;
  return (prog?.planBy as string | null | undefined) ?? null;
}

/** A ticket's done facts (programme work map WM1, D-8727): `doneAt` and `doneEvidence` as stored. `evidence` is null when
 *  none is stored and `malformed` when the column holds something that is not `{ runId }` or `{ pr }` (never folded into
 *  none). Kept beside `TicketRow`, not in it, so a plan read stays as it was. */
export interface TicketDoneRow {
  ticketId: number; key: string; project: string; doneAt: number | null; evidence: TicketDoneEvidence | 'malformed' | null;
}
const evidenceOf = (raw: unknown): TicketDoneEvidence | 'malformed' | null => {
  if (raw === null || raw === undefined) return null;
  try {
    const v = JSON.parse(String(raw)) as unknown;
    if (typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length === 1) {
      const [k, n] = Object.entries(v)[0]!;
      if ((k === 'runId' || k === 'pr') && Number.isSafeInteger(n) && (n as number) >= 1) return k === 'runId' ? { runId: n as number } : { pr: n as number };
    }
  } catch { /* malformed below */ }
  return 'malformed';
};
/** Every ticket of a programme with its done facts, in id order (the evidence check of `plan ticket-done`, and WM2's map). */
export function doneFactsOf(db: DatabaseSync, program: string): TicketDoneRow[] {
  const rows = db.prepare('SELECT id, key, project, doneAt, doneEvidence FROM plan_tickets WHERE program = ? ORDER BY id').all(program) as Raw[];
  return rows.map((r) => ({
    ticketId: r.id as number, key: r.key as string, project: r.project as string, doneAt: (r.doneAt as number | null) ?? null,
    evidence: evidenceOf(r.doneEvidence),
  }));
}
/** A run's own ticket (`runs.ticketId` and that ticket's key): null for no such run; `ticketId` null for a run with none. */
/** A run's ticket, the ONE reader of it (the routes, the run facts and the plan sync all ask here; review 2892 F9): a ticket put
 *  back (`putBackAt`, Task 2.2, or the migration's put back) is no longer the run's, so it answers none, as the sync's snapshot
 *  leaves it out (wave 3 A5, carried to wave 7, D-8186). Null: no such run. */
export function ticketOfRun(db: DatabaseSync, runId: number): { ticketId: number | null; key: string | null } | null {
  const r = db.prepare('SELECT t.id AS ticketId, t.key AS key FROM runs r LEFT JOIN plan_tickets t ON t.id = r.ticketId AND t.putBackAt IS NULL WHERE r.id = ?')
    .get(runId) as Raw | undefined;
  if (r === undefined) return null;
  return { ticketId: (r.ticketId as number | null) ?? null, key: (r.key as string | null) ?? null };
}

export function ticketById(db: DatabaseSync, id: number): TicketRow | null {
  const r = db.prepare('SELECT * FROM plan_tickets WHERE id = ?').get(id) as Raw | undefined;
  return r === undefined ? null : ticketOf(r);
}
export function ticketByKey(db: DatabaseSync, program: string | null, epicId: number, key: string): TicketRow | null {
  const r = db.prepare('SELECT * FROM plan_tickets WHERE program IS ? AND epicId = ? AND key = ?').get(program, epicId, key) as Raw | undefined;
  return r === undefined ? null : ticketOf(r);
}

const epicById = (db: DatabaseSync, id: number): EpicRow | null => {
  const r = db.prepare('SELECT * FROM plan_epics WHERE id = ?').get(id) as Raw | undefined;
  return r === undefined ? null : epicOf(r);
};

// ── Settling an epic ───────────────────────────────────────────────────────────────────────────────────────────────────

/** THE one writer of an epic's `done`: a `planned` or `active` epic whose checkpoints and tickets satisfy `epicIsDone` is
 *  set `done` with `doneAt`, and its programme is marked due. An Upkeep epic (no programme) never closes. */
export function settleEpicInTx(db: DatabaseSync, epicId: number, now: number): void {
  const e = epicById(db, epicId);
  if (e === null || e.program === null || (e.state !== 'planned' && e.state !== 'active')) return;
  const cps = db.prepare('SELECT state FROM plan_checkpoints WHERE epicId = ?').all(epicId) as unknown as { state: CheckpointState }[];
  const tks = db.prepare('SELECT state, source FROM plan_tickets WHERE epicId = ?').all(epicId) as unknown as { state: TicketState; source: TicketSource }[];
  if (!epicIsDone(cps, tks)) return;
  db.prepare("UPDATE plan_epics SET state = 'done', doneAt = ? WHERE id = ?").run(now, epicId);
  markSyncDueInTx(db, e.program, now);
}

// ── Writes: the plan ───────────────────────────────────────────────────────────────────────────────────────────────────

const ARRAY_FIELDS = new Set(['waves', 'proves']);
function patchStatement(update: string, patch: Record<string, unknown>, allowed: readonly string[], id: number): { sql: string; args: unknown[] } | null {
  const cols = Object.keys(patch).filter((k) => allowed.includes(k) && patch[k] !== undefined);
  if (cols.length === 0) return null;
  return {
    sql: `${update}${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    args: [...cols.map((c) => (ARRAY_FIELDS.has(c) ? JSON.stringify(patch[c]) : patch[c])), id],
  };
}
const EPIC_COLS = ['project', 'waves', 'ordinal', 'title', 'summary'] as const;
const CHECKPOINT_COLS = ['ordinal', 'title', 'kind', 'proves', 'itemId'] as const;
const TICKET_COLS = ['epicId', 'checkpointId', 'kind', 'title', 'body', 'project', 'state', 'droppedWhy', 'runId'] as const;

function epicIdByKey(db: DatabaseSync, program: string | null, project: string, key: string): number | null {
  const r = (program === null
    ? db.prepare('SELECT id FROM plan_epics WHERE program IS NULL AND project = ? AND key = ?').get(project, key)
    : db.prepare('SELECT id FROM plan_epics WHERE program = ? AND key = ?').get(program, key)) as Raw | undefined;
  return r === undefined ? null : (r.id as number);
}
function checkpointIdByKey(db: DatabaseSync, epicId: number, key: string): number | null {
  const r = db.prepare('SELECT id FROM plan_checkpoints WHERE epicId = ? AND key = ?').get(epicId, key) as Raw | undefined;
  return r === undefined ? null : (r.id as number);
}

function insertTicketInTx(db: DatabaseSync, t: NewTicket, now: number): number {
  const epicId = epicIdByKey(db, t.program, t.project, t.epicKey);
  if (epicId === null) throw new Error(`plan store: no epic ${t.epicKey} for a new ticket ${t.key}`);
  const checkpointId = t.checkpointKey === null ? null : checkpointIdByKey(db, epicId, t.checkpointKey);
  if (t.checkpointKey !== null && checkpointId === null) throw new Error(`plan store: no checkpoint ${t.checkpointKey} in epic ${t.epicKey}`);
  const res = db.prepare(
    "INSERT INTO plan_tickets (program, project, epicId, checkpointId, key, kind, title, body, source, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')",
  ).run(t.program, t.project, epicId, checkpointId, t.key, t.kind, t.title, t.body, t.source);
  const e = epicById(db, epicId);
  if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
  return Number(res.lastInsertRowid);
}

export function insertTicket(db: DatabaseSync, t: NewTicket, now: number): number {
  return tx(db, () => {
    const id = insertTicketInTx(db, t, now);
    const row = ticketById(db, id);
    if (row !== null) settleEpicInTx(db, row.epicId, now);
    return id;
  });
}

export function updateTicket(db: DatabaseSync, id: number, patch: TicketPatch, now: number): void {
  tx(db, () => {
    const before = ticketById(db, id);
    if (before === null) return;
    const st = patchStatement('UPDATE plan_tickets SET ', patch, TICKET_COLS, id);
    if (st !== null) db.prepare(st.sql).run(...(st.args as never[]));
    const touched = new Set<number>([before.epicId]);
    if (patch.epicId !== undefined) touched.add(patch.epicId);
    for (const epicId of touched) {
      const e = epicById(db, epicId);
      if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
      settleEpicInTx(db, epicId, now);
    }
  });
}

export function applyPlanChanges(
  db: DatabaseSync, program: string, changes: PlanChanges, by: string, now: number,
  newRow: { home: string; title: string; byUuid?: string | null } | null,
): void {
  tx(db, () => applyPlanChangesInTx(db, program, changes, by, now, newRow));
}
/** `applyPlanChanges` inside the caller's transaction. A new row is `active` unless `newRow.state` says `paused` (a backlog
 *  programme a migration map proposes, D-8186). */
function applyPlanChangesInTx(
  db: DatabaseSync, program: string, changes: PlanChanges, by: string, now: number,
  newRow: { home: string; title: string; state?: 'paused'; byUuid?: string | null } | null,
): void {
  {
    // Programme lifecycle W1 (D-8983, D-8985, D-8993): a new row through the lifecycle's one writer. A backlog programme the
    // Linear map proposes is minted `paused` by the system (a hold the operator or the Overlord resumes). A coordinator's put
    // on a new slug is the same start as its first run (R11 rule 3, amended in the W1 review): the putter owns it, bound with
    // its attributed uuid, and the route has refused it (`owns-another-programme`, `not-your-programme`) when
    // `mayStartProgrammeInTx` would not admit it. Asked again here, inside the transaction: a put raced past the route's read
    // throws, rolling the put back, and never mints a programme nobody may run.
    if (newRow !== null && lifecycle.programmeRowOf(db, program) === null) {
      if (newRow.state === 'paused') {
        lifecycle.mintInTx(db, { slug: program, title: newRow.title, homeProject: newRow.home, state: 'paused', planRequired: 1,
          actor: { kind: 'system', id: by }, why: 'backlog' }, now);
      } else {
        const uuid = newRow.byUuid ?? null;
        const may = lifecycle.mayStartProgrammeInTx(db, by, uuid);
        if (!may.ok) throw new Error(`plan put: ${may.kind} (${may.by})`);
        const bound = lifecycle.startOwnedInTx(db, { slug: program, title: newRow.title, homeProject: newRow.home, planRequired: 1,
          actor: { kind: 'coordinator', id: by }, why: 'plan put on a new programme', session: by, uuid }, now);
        if (!bound.ok) throw new Error(`plan put: ${bound.kind} (${bound.by})`);
      }
    }
    const touched = new Set<number>();
    const touchEpic = (id: number | null): void => { if (id !== null) touched.add(id); };

    for (const e of changes.epics.insert) {
      db.prepare("INSERT INTO plan_epics (program, project, waves, key, ordinal, title, summary, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'planned')")
        .run(program, e.project, JSON.stringify(e.waves), e.key, e.ordinal, e.title, e.summary);
      touchEpic(epicIdByKey(db, program, e.project, e.key));
    }
    for (const u of changes.epics.update) {
      const st = patchStatement('UPDATE plan_epics SET ', u, EPIC_COLS, u.id);
      if (st !== null) db.prepare(st.sql).run(...(st.args as never[]));
      touchEpic(u.id);
    }
    for (const d of changes.epics.drop) {
      db.prepare("UPDATE plan_epics SET state = 'dropped', droppedWhy = ? WHERE id = ?").run(d.why, d.id);
      touchEpic(d.id);
    }

    for (const c of changes.checkpoints.insert) {
      const epicId = epicIdByKey(db, program, '', c.epicKey);
      if (epicId === null) throw new Error(`plan store: no epic ${c.epicKey} for a new checkpoint ${c.key}`);
      db.prepare("INSERT INTO plan_checkpoints (epicId, key, ordinal, title, kind, proves, state, itemId) VALUES (?, ?, ?, ?, ?, ?, 'open', ?)")
        .run(epicId, c.key, c.ordinal, c.title, c.kind, JSON.stringify(c.proves), c.itemId);
      touchEpic(epicId);
    }
    for (const u of changes.checkpoints.update) {
      const st = patchStatement('UPDATE plan_checkpoints SET ', u, CHECKPOINT_COLS, u.id);
      if (st !== null) db.prepare(st.sql).run(...(st.args as never[]));
      touchEpic((db.prepare('SELECT epicId FROM plan_checkpoints WHERE id = ?').get(u.id) as { epicId: number } | undefined)?.epicId ?? null);
    }
    for (const d of changes.checkpoints.drop) {
      db.prepare("UPDATE plan_checkpoints SET state = 'dropped', droppedWhy = ? WHERE id = ?").run(d.why, d.id);
      touchEpic((db.prepare('SELECT epicId FROM plan_checkpoints WHERE id = ?').get(d.id) as { epicId: number } | undefined)?.epicId ?? null);
    }

    for (const t of changes.tickets.insert) {
      insertTicketInTx(db, { ...t, program: t.program ?? program }, now);
      touchEpic(epicIdByKey(db, t.program ?? program, t.project, t.epicKey));
    }
    for (const u of changes.tickets.update) {
      const before = ticketById(db, u.id);
      if (before === null) continue;
      const st = patchStatement('UPDATE plan_tickets SET ', u, TICKET_COLS, u.id);
      if (st !== null) db.prepare(st.sql).run(...(st.args as never[]));
      touchEpic(before.epicId);
      touchEpic(u.epicId ?? null);
    }
    for (const d of changes.tickets.drop) {
      const before = ticketById(db, d.id);
      if (before === null) continue;
      db.prepare("UPDATE plan_tickets SET state = 'dropped', droppedWhy = ? WHERE id = ?").run(d.why, d.id);
      touchEpic(before.epicId);
    }

    if (changes.phases !== undefined) applyPhaseChangesInTx(db, program, changes.phases);

    // `planBy` names who declared the plan. A plan a migration's map declared (`MIGRATION_PLAN_BY`) becomes its coordinator's at
    // the coordinator's first plan write, so put back never ends a programme its coordinator has since taken over (review 2892
    // F1, D-8802: Task 2.2 sets them on the first call only); a coordinator's plan stays theirs.
    db.prepare('UPDATE programs SET planBy = ?, planAt = ? WHERE slug = ? AND (planBy IS NULL OR (planBy = ? AND ? <> ?))')
      .run(by, now, program, MIGRATION_PLAN_BY, by, MIGRATION_PLAN_BY);
    for (const epicId of touched) settleEpicInTx(db, epicId, now);
    markSyncDueInTx(db, program, now);
  }
}

const PHASE_COLS = ['ordinal', 'title', 'summary'] as const;
const phaseIdByKey = (db: DatabaseSync, program: string, key: string): number | null =>
  (db.prepare('SELECT id FROM plan_phases WHERE program = ? AND key = ?').get(program, key) as Raw | undefined)?.id as number | undefined ?? null;

/** Inside `applyPlanChanges`' transaction, after the tickets: the put's phases, then the references it ADDS, each resolved by
 *  key (the epic or ticket may be the put's own) and inserted unless the phase already holds it (D18: a put never removes a
 *  reference, so it never undoes a carry). `diffPhases` checked every key; one that does not resolve throws, which rolls the
 *  whole put back. */
function applyPhaseChangesInTx(db: DatabaseSync, program: string, c: PhaseChanges): void {
  for (const p of c.phases.insert) {
    db.prepare('INSERT INTO plan_phases (program, key, ordinal, title, summary) VALUES (?, ?, ?, ?, ?)').run(program, p.key, p.ordinal, p.title, p.summary);
  }
  for (const u of c.phases.update) {
    const st = patchStatement('UPDATE plan_phases SET ', u, PHASE_COLS, u.id);
    if (st !== null) db.prepare(st.sql).run(...(st.args as never[]));
  }
  for (const d of c.phases.drop) db.prepare('UPDATE plan_phases SET droppedWhy = ? WHERE id = ? AND droppedWhy IS NULL').run(d.why, d.id);
  for (const r of c.refs) {
    const phaseId = phaseIdByKey(db, program, r.phaseKey);
    const row = (r.kind === 'epic'
      ? db.prepare('SELECT id FROM plan_epics WHERE program = ? AND key = ?')
      : db.prepare('SELECT id FROM plan_tickets WHERE program = ? AND key = ?')).get(program, r.key) as Raw | undefined;
    if (phaseId === null || row === undefined) throw new Error(`plan store: phase ${r.phaseKey} cannot reference ${r.kind} ${r.key}`);
    db.prepare('INSERT INTO plan_phase_refs (phaseId, kind, refId) VALUES (?, ?, ?) ON CONFLICT(phaseId, kind, refId) DO NOTHING')
      .run(phaseId, r.kind, row.id as number);
  }
}

/** THE one writer of `plan phase-ref` (D17): one reference added or removed, or a carry, in one transaction. A carry marks
 *  the `from` phase's ticket reference carried to `to` (inserting it when `from` held the ticket through a whole-epic
 *  reference) and inserts a ticket reference in `to` unless it is there (review 2268 F12: both halves or neither). */
export function writePhaseRef(db: DatabaseSync, w: PhaseRefWrite, now: number): void {
  tx(db, () => {
    if (w.kind === 'insert') {
      db.prepare('INSERT INTO plan_phase_refs (phaseId, kind, refId) VALUES (?, ?, ?) ON CONFLICT(phaseId, kind, refId) DO NOTHING')
        .run(w.phaseId, w.refKind, w.refId);
    } else if (w.kind === 'delete') {
      db.prepare('DELETE FROM plan_phase_refs WHERE id = ?').run(w.refRowId);
    } else if (w.kind === 'carry') {
      db.prepare(
        "INSERT INTO plan_phase_refs (phaseId, kind, refId, carriedTo, carriedAt) VALUES (?, 'ticket', ?, ?, ?) "
        + 'ON CONFLICT(phaseId, kind, refId) DO UPDATE SET carriedTo = excluded.carriedTo, carriedAt = excluded.carriedAt',
      ).run(w.fromPhaseId, w.ticketId, w.toPhaseId, now);
      db.prepare("INSERT INTO plan_phase_refs (phaseId, kind, refId) VALUES (?, 'ticket', ?) ON CONFLICT(phaseId, kind, refId) DO NOTHING")
        .run(w.toPhaseId, w.ticketId);
    }
  });
}

/** Programme lifecycle W1 (D-8983): an end, through the lifecycle's one writer (`decideInTx`), never a write of its own:
 *  the decision (`state`) and its record (`planEnd`, `planEndWhy`, `planEndAt`) together, the binding released, the sync
 *  due. `actor` is who decided (the coordinator's plan close, the operator's end, the Linear put-back). */
export function closePlan(
  db: DatabaseSync, program: string, outcome: PlanEndOutcome, why: string | null, now: number,
  actor: lifecycle.ProgrammeActor = { kind: 'system', id: 'unmeasured' },
): void {
  tx(db, () => {
    // The first recorded end stands: `decideInTx` holds that rule (`already-ended`, W1 review A6), so a second close of an
    // ended programme writes nothing, and an equal one writes nothing either.
    lifecycle.decideInTx(db, { slug: program, to: outcome, edge: 'ended', actor, why: why ?? 'the plan was closed', planEndWhy: why }, now);
  });
}

/** A live programme that has been bound and is not now (released, or handed over by its binding alone): its plan has no
 *  owner NOW, which is not the "no owner yet" of a programme nobody has started (`planOwnerOf`'s null), so the plan doors
 *  refuse every writer rather than admitting any (programme lifecycle W1 review, C3). */
export function planOwnerless(db: DatabaseSync, program: string): boolean {
  const row = lifecycle.programmeRowOf(db, program);
  return row !== null && row.coordinator === null && !isEnded(row.state) && lifecycle.everBoundInTx(db, program);
}

/** May `session` start a programme it would own (the plan put on a new slug asks before it writes; R11 rules 3, 4, 6)? */
export function mayStartProgramme(db: DatabaseSync, session: string, uuid: string | null): ReturnType<typeof lifecycle.mayStartProgrammeInTx> {
  return lifecycle.mayStartProgrammeInTx(db, session, uuid);
}

/** The one end predicate over the stored decision (D-8983): `isEnded(state)`. A programme with no row has not ended. */
export function programmeEnded(db: DatabaseSync, program: string): boolean {
  const r = lifecycle.programmeRowOf(db, program);
  return r !== null && isEnded(r.state);
}

/** THE writer of `plan ticket-done` (programme work map WM1, D-8727): an `open` ticket no run holds is set `done` with its
 *  time and evidence, its epic settles and the programme's sync is due, in one transaction. The verdict was
 *  `planPolicy.ts#ticketDoneVerdict`'s; the guard here only keeps a raced write from closing a ticket that moved since. */
export function markTicketDone(db: DatabaseSync, ticketId: number, evidence: TicketDoneEvidence, now: number): void {
  tx(db, () => {
    const t = ticketById(db, ticketId);
    if (t === null) return;
    db.prepare("UPDATE plan_tickets SET state = 'done', doneAt = ?, doneEvidence = ? WHERE id = ? AND state = 'open' AND runId IS NULL")
      .run(now, JSON.stringify(evidence), ticketId);
    const e = epicById(db, t.epicId);
    if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
    settleEpicInTx(db, t.epicId, now);
  });
}

export function markCheckpointMet(db: DatabaseSync, checkpointId: number, evidence: CheckpointEvidence, now: number): void {
  tx(db, () => {
    const c = db.prepare('SELECT epicId FROM plan_checkpoints WHERE id = ?').get(checkpointId) as { epicId: number } | undefined;
    if (c === undefined) return;
    db.prepare("UPDATE plan_checkpoints SET state = 'met', metAt = ?, evidence = ? WHERE id = ? AND state = 'open'")
      .run(now, JSON.stringify(evidence), checkpointId);
    const e = epicById(db, c.epicId);
    if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
    settleEpicInTx(db, c.epicId, now);
  });
}

// ── Runs and tickets ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Inside `openRun`'s transaction: re-check the plan facts (the plan open, the epic live, a named ticket `open` with no
 *  run), then take the wave's orphaned auto ticket (one a failed run of the same wave left `open`), else insert the auto
 *  ticket (key `run-<runId>`, derived again on a retry), or re-project the named one, and attach it only when
 *  `runs.ticketId IS NULL`, so a retried open attaches nothing twice. */
export function attachTicketInTx(
  db: DatabaseSync, runId: number, ticket: OpenRunTicket, now: number,
): { ok: true } | { ok: false; refused: 'plan-closed' | 'wave-epic-mismatch' | 'ticket-unavailable' } {
  const run = db.prepare('SELECT program, wave, ticketId FROM runs WHERE id = ?').get(runId) as { program: string; wave: number; ticketId: number | null } | undefined;
  if (run === undefined) return { ok: false, refused: 'wave-epic-mismatch' };
  if (run.ticketId !== null) return { ok: true };
  if (programmeEnded(db, run.program)) return { ok: false, refused: 'plan-closed' };
  const epic = epicById(db, ticket.epicId);
  if (epic === null || epic.program !== run.program || !epicAdmitsRun(epic.state)) {
    return { ok: false, refused: 'wave-epic-mismatch' };
  }
  // A settled epic that lists the wave takes the run and is live again (reopened only once every refusal is behind us, since a
  // refusal is returned and the transaction commits); it settles afresh when this run's ticket closes.
  const reopenEpic = (): void => {
    if (epic.state === 'done') db.prepare("UPDATE plan_epics SET state = 'active', doneAt = NULL WHERE id = ? AND state = 'done'").run(epic.id);
  };
  let ticketId: number;
  if (ticket.kind === 'existing') {
    const t = ticketById(db, ticket.id);
    if (t === null || t.program !== run.program) return { ok: false, refused: 'ticket-unavailable' };
    if (t.epicId !== ticket.epicId) return { ok: false, refused: 'wave-epic-mismatch' };
    if (t.state !== 'open' || t.runId !== null) return { ok: false, refused: 'ticket-unavailable' };
    reopenEpic();
    db.prepare('UPDATE plan_tickets SET runId = ?, project = COALESCE(?, project) WHERE id = ?').run(runId, ticket.reproject, t.id);
    ticketId = t.id;
  } else {
    reopenEpic();
    // A failed run returns its auto ticket to `open` with no run; the next open of the same wave with no ticket takes that
    // ticket (re-projected and re-titled to this run) rather than minting another, so a retried wave leaves no orphan
    // `open` ticket that would keep the epic from settling. An auto ticket's key is reserved (`isAutoTicketKey`), so only
    // ccrc's own tickets match.
    const orphan = db.prepare(
      "SELECT t.id AS id FROM plan_tickets t WHERE t.program = ? AND t.epicId = ? AND t.state = 'open' AND t.runId IS NULL "
      + 'AND substr(t.key, 1, ?) = ? AND EXISTS (SELECT 1 FROM runs r WHERE r.ticketId = t.id AND r.wave = ?) ORDER BY t.id LIMIT 1',
    ).get(run.program, ticket.epicId, AUTO_TICKET_PREFIX.length, AUTO_TICKET_PREFIX, run.wave) as { id: number } | undefined;
    if (orphan !== undefined) {
      db.prepare('UPDATE plan_tickets SET runId = ?, project = ?, title = ? WHERE id = ?').run(runId, ticket.project, ticket.title, orphan.id);
      ticketId = orphan.id;
    } else {
      const res = db.prepare(
        "INSERT INTO plan_tickets (program, project, epicId, checkpointId, key, kind, title, body, source, state, runId) VALUES (?, ?, ?, NULL, ?, 'work', ?, '', 'plan', 'open', ?)",
      ).run(run.program, ticket.project, ticket.epicId, autoTicketKey(runId), ticket.title, runId);
      ticketId = Number(res.lastInsertRowid);
    }
  }
  db.prepare('UPDATE runs SET ticketId = ? WHERE id = ? AND ticketId IS NULL').run(ticketId, runId);
  markSyncDueInTx(db, run.program, now);
  return { ok: true };
}

/** The epic a run's ticket sits in (the follow-up verb's own-epic check, Task 2.4), or null for a run with no ticket. */
export function epicOfRun(db: DatabaseSync, runId: number): number | null {
  const r = db.prepare('SELECT t.epicId AS epicId FROM runs r JOIN plan_tickets t ON t.id = r.ticketId WHERE r.id = ?').get(runId) as { epicId: number } | undefined;
  return r?.epicId ?? null;
}

/** Called from `advanceInner`, in its own transaction: `dispatched` starts the run's ticket and activates its epic, `done`
 *  closes the ticket with its time and evidence (`{ runId }`, programme work map WM1) and settles the epic, and a run that
 *  ends `failed` returns the ticket to `open` with no run. A review run, or a run with no ticket, moves nothing. */
export function onRunAdvancedInTx(db: DatabaseSync, runId: number, from: RunState, to: RunState, now: number): void {
  if (from === to) return;
  const run = db.prepare('SELECT program, kind, ticketId FROM runs WHERE id = ?').get(runId) as
    { program: string; kind: string; ticketId: number | null } | undefined;
  if (run === undefined || run.kind !== 'work' || run.ticketId === null) return;
  const t = ticketById(db, run.ticketId);
  if (t === null || t.runId !== runId) return;
  if (to === 'dispatched') {
    db.prepare("UPDATE plan_tickets SET state = 'started' WHERE id = ? AND state = 'open'").run(t.id);
    db.prepare("UPDATE plan_epics SET state = 'active', openedAt = ? WHERE id = ? AND state = 'planned'").run(now, t.epicId);
  } else if (to === 'done') {
    db.prepare("UPDATE plan_tickets SET state = 'done', doneAt = ?, doneEvidence = ? WHERE id = ? AND state IN ('open', 'started')")
      .run(now, JSON.stringify({ runId }), t.id);
    settleEpicInTx(db, t.epicId, now);
  } else if (to === 'failed') {
    db.prepare("UPDATE plan_tickets SET state = 'open', runId = NULL WHERE id = ? AND state IN ('open', 'started')").run(t.id);
  } else return;
  markSyncDueInTx(db, run.program, now);
}

// ── Bindings ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export function bindingOf(db: DatabaseSync, kind: BindingKind, localId: number, workspaceId: string): BindingRow | null {
  const r = db.prepare('SELECT * FROM linear_bindings WHERE localKind = ? AND localId = ? AND workspaceId = ?').get(kind, localId, workspaceId);
  return (r as BindingRow | undefined) ?? null;
}
export function ensurePending(db: DatabaseSync, kind: BindingKind, localId: number, workspaceId: string, teamKey: string | null): BindingRow {
  db.prepare("INSERT INTO linear_bindings (localKind, localId, workspaceId, teamKey, state) VALUES (?, ?, ?, ?, 'pending') ON CONFLICT DO NOTHING")
    .run(kind, localId, workspaceId, teamKey);
  return bindingOf(db, kind, localId, workspaceId)!;
}
/** `teamKey`, when given, replaces the stored key (an issue moved to another team); absent or null leaves it. */
export function markBound(db: DatabaseSync, id: number, linearId: string, identifier: string | null, fingerprint: string, now: number, teamKey?: string | null): void {
  db.prepare(
    "UPDATE linear_bindings SET linearId = ?, identifier = ?, fingerprint = ?, syncedAt = ?, state = 'bound', failedAt = NULL, failedWord = NULL, failedInputs = NULL, teamKey = COALESCE(?, teamKey) WHERE id = ?",
  ).run(linearId, identifier, fingerprint, now, teamKey ?? null, id);
}
export function markFailed(db: DatabaseSync, id: number, word: string, inputs: string, now: number): void {
  db.prepare("UPDATE linear_bindings SET state = 'failed', failedAt = ?, failedWord = ?, failedInputs = ? WHERE id = ?").run(now, word, inputs, id);
}
/** `failed` bindings back to `to`, clearing the three `failed*` columns and keeping the stored fingerprint; `where` narrows by
 *  workspace, one binding or failures older than a time. C17 (`requeueVerdict` decides `to`): only a binding with a Linear
 *  object returns to `bound`, only one without returns to `pending`, so a row is never a create of an object that exists.
 *  Returns how many it returned. */
export function requeueFailed(db: DatabaseSync, where: { workspaceId?: string; bindingId?: number; olderThan?: number; to: 'bound' | 'pending' }): number {
  const conds = ["state = 'failed'", where.to === 'bound' ? 'linearId IS NOT NULL' : 'linearId IS NULL'];
  const args: (string | number)[] = [];
  if (where.workspaceId !== undefined) { conds.push('workspaceId = ?'); args.push(where.workspaceId); }
  if (where.bindingId !== undefined) { conds.push('id = ?'); args.push(where.bindingId); }
  if (where.olderThan !== undefined) { conds.push('failedAt < ?'); args.push(where.olderThan); }
  const res = db.prepare(
    `UPDATE linear_bindings SET state = ?, failedAt = NULL, failedWord = NULL, failedInputs = NULL WHERE ${conds.join(' AND ')}`,
  ).run(where.to, ...args);
  return Number(res.changes);
}
/** Every `operator-act` checkpoint of a programme that is still open and names an operator item: what the sync's tick checks
 *  against the item's state (design §4.1: ccrc marks it met when that item is done). */
export function openOperatorActs(db: DatabaseSync): { checkpointId: number; itemId: number; program: string }[] {
  return (db.prepare(
    "SELECT c.id AS checkpointId, c.itemId AS itemId, e.program AS program FROM plan_checkpoints c JOIN plan_epics e ON e.id = c.epicId "
    + "WHERE c.state = 'open' AND c.kind = 'operator-act' AND c.itemId IS NOT NULL AND e.program IS NOT NULL ORDER BY c.id",
  ).all() as Raw[]).map((r) => ({ checkpointId: r.checkpointId as number, itemId: r.itemId as number, program: r.program as string }));
}
/** The `programs` row's rowid: the key of the programme's own bindings (C6); null for a slug with no row. */
export function programmeRowId(db: DatabaseSync, slug: string): number | null {
  const r = db.prepare('SELECT rowid AS rid FROM programs WHERE slug = ?').get(slug) as Raw | undefined;
  return r === undefined ? null : Number(r.rid);
}
/** Every binding of a programme's objects (its own row, its epics, checkpoints and tickets), or, for `upkeep:<project>`,
 *  of that project's Upkeep epic and its tickets. A programme's own binding is keyed by the `programs` row's `rowid`. */
export function bindingsOf(db: DatabaseSync, program: string): BindingRow[] {
  if (program.startsWith(UPKEEP_DUE_PREFIX)) {
    const project = program.slice(UPKEEP_DUE_PREFIX.length);
    return db.prepare(
      "SELECT b.* FROM linear_bindings b WHERE (b.localKind = 'epic' AND b.localId IN (SELECT id FROM plan_epics WHERE program IS NULL AND project = ?)) "
      + "OR (b.localKind = 'ticket' AND b.localId IN (SELECT t.id FROM plan_tickets t JOIN plan_epics e ON e.id = t.epicId WHERE e.program IS NULL AND e.project = ?)) ORDER BY b.id",
    ).all(project, project) as unknown as BindingRow[];
  }
  return db.prepare(
    "SELECT b.* FROM linear_bindings b WHERE (b.localKind = 'programme' AND b.localId = (SELECT rowid FROM programs WHERE slug = ?)) "
    + "OR (b.localKind = 'epic' AND b.localId IN (SELECT id FROM plan_epics WHERE program = ?)) "
    + "OR (b.localKind = 'checkpoint' AND b.localId IN (SELECT c.id FROM plan_checkpoints c JOIN plan_epics e ON e.id = c.epicId WHERE e.program = ?)) "
    + "OR (b.localKind = 'ticket' AND b.localId IN (SELECT id FROM plan_tickets WHERE program = ?)) ORDER BY b.id",
  ).all(program, program, program, program) as unknown as BindingRow[];
}

/** Every binding of a workspace that holds a Linear object, whatever its other state, in id order (D-8183): the drift pass reads
 *  them BEFORE it reads Linear, so a sync write landing after its Linear read is seen as a moved fingerprint and never as drift;
 *  the inbound lane reads its `pending` ticket bindings, whose create may have been sent with its reply lost. A `retired` one
 *  holds none (review 2892 F5), here and in the readers below (`graceBindingsOf` too, review 2918 A2), so the issue it held is
 *  inbound again and no longer `plan-owned`. */
export function bindingsInWorkspace(db: DatabaseSync, workspaceId: string): BindingRow[] {
  return db.prepare("SELECT * FROM linear_bindings WHERE workspaceId = ? AND state <> 'retired' ORDER BY id").all(workspaceId) as unknown as BindingRow[];
}
/** The binding holding a Linear object in a workspace (the drift pass maps each node it reads to its binding, D-8183), or null.
 *  The lowest binding id wins when two hold one Linear id. Legitimately different from its twin `driftPolicy.ts#bindingByLinearIdOf`
 *  (the same rule): that is an L1 reader over rows the pass already holds, this is the store's SQL point read; the two are
 *  pinned to agree by drift-pass.test.ts ("the two twins agree on a duplicate"). */
export function bindingByLinearId(db: DatabaseSync, workspaceId: string, linearId: string): BindingRow | null {
  const r = db.prepare("SELECT * FROM linear_bindings WHERE workspaceId = ? AND linearId = ? AND state <> 'retired' ORDER BY id LIMIT 1").get(workspaceId, linearId);
  return (r as BindingRow | undefined) ?? null;
}
/** The sync's due key of a binding's programme: its slug, or `upkeep:<project>` for an Upkeep epic's own objects; null for a
 *  binding with no such object (D-8183: what the drift pass marks due or restores through). */
export function dueKeyOfBinding(db: DatabaseSync, bindingId: number): string | null {
  const b = db.prepare('SELECT localKind, localId FROM linear_bindings WHERE id = ?').get(bindingId) as { localKind: string; localId: number } | undefined;
  if (b === undefined) return null;
  const epic = (id: number): string | null => {
    const e = db.prepare('SELECT program, project FROM plan_epics WHERE id = ?').get(id) as { program: string | null; project: string } | undefined;
    return e === undefined ? null : e.program ?? `${UPKEEP_DUE_PREFIX}${e.project}`;
  };
  switch (b.localKind) {
    case 'programme': return (db.prepare('SELECT slug FROM programs WHERE rowid = ?').get(b.localId) as { slug: string } | undefined)?.slug ?? null;
    case 'epic': return epic(b.localId);
    case 'checkpoint': {
      const c = db.prepare('SELECT epicId FROM plan_checkpoints WHERE id = ?').get(b.localId) as { epicId: number } | undefined;
      return c === undefined ? null : epic(c.epicId);
    }
    case 'ticket': {
      const t = db.prepare('SELECT epicId FROM plan_tickets WHERE id = ?').get(b.localId) as { epicId: number } | undefined;
      return t === undefined ? null : epic(t.epicId);
    }
    default: return null;
  }
}

// ── Per-project settings ───────────────────────────────────────────────────────────────────────────────────────────────

/** A stored override word: NULL and any unknown word read `default` (D-9205). */
const overrideOf = (v: unknown): AutoTicketOverride => (AUTO_TICKET_OVERRIDES as readonly unknown[]).includes(v) ? v as AutoTicketOverride : 'default';
/** D-9537: a stored `ticketDone` word: only `leave` opts out, so NULL and any unknown word read `close`, today's behaviour. */
const ticketDoneOf = (v: unknown): TicketDoneMode => (v === 'leave' ? 'leave' : 'close');

export function hierarchySettingsOf(db: DatabaseSync, project: string): HierarchySettingsBody & { autoTickets: AutoTicketOverride; ticketDone: TicketDoneMode } {
  const r = db.prepare('SELECT initiatives, linearOwner, ownsTeam, autoTickets, ticketDone FROM project_linking WHERE project = ?').get(project) as Raw | undefined;
  return {
    initiatives: r?.initiatives === 'off' ? 'off' : 'on', linearOwner: (r?.linearOwner as string | null | undefined) ?? null, ownsTeam: r?.ownsTeam === 1,
    autoTickets: overrideOf(r?.autoTickets), ticketDone: ticketDoneOf(r?.ticketDone),
  };
}

/** D-9205: the global automatic-ticket default. A missing row, an unknown word or a failed read (a file with no table) is
 *  `unreadable`, never a default: the caller refuses to ticket on it. */
export function autoTicketSetting(db: DatabaseSync): { value: AutoTicketChoice; since: number; updatedAt: number | null } | { unreadable: true } {
  try {
    const r = db.prepare('SELECT choice, since, updatedAt FROM linear_auto_ticket_settings WHERE id = 1').get() as Raw | undefined;
    if (r === undefined || !(AUTO_TICKET_CHOICES as readonly unknown[]).includes(r.choice) || typeof r.since !== 'number') return { unreadable: true };
    return { value: r.choice as AutoTicketChoice, since: r.since, updatedAt: (r.updatedAt as number | null) ?? null };
  } catch { return { unreadable: true }; }
}
/** D-9205: seed the setting's row `on` with `since` = `at` (the app clock, passed at boot) when no row stands. It never updates an
 *  existing row, so `since` is written by the first seed only. */
export function seedAutoTicketSetting(db: DatabaseSync, at: number): { seeded: boolean } {
  const r = db.prepare("INSERT INTO linear_auto_ticket_settings (id, choice, since) VALUES (1, 'on', ?) ON CONFLICT(id) DO NOTHING").run(at);
  return { seeded: Number(r.changes) > 0 };
}
/** D-9205: THE one writer of the setting's row. It moves `choice`, `updatedAt` and `updatedBy`, never an existing row's `since`;
 *  a row that is missing is inserted with `since` = `at`. */
export function setAutoTicketDefault(db: DatabaseSync, value: AutoTicketChoice, by: string, at: number): void {
  tx(db, () => {
    db.prepare(
      'INSERT INTO linear_auto_ticket_settings (id, choice, since, updatedAt, updatedBy) VALUES (1, ?, ?, ?, ?) '
      + 'ON CONFLICT(id) DO UPDATE SET choice = excluded.choice, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy',
    ).run(value, at, at, by);
  });
}
/** D-9221: the rollout switch's one row. A missing row, or a null choice, reads `on` (P4); an unknown word or a failed read is
 *  `unreadable`, never a default, and the caller holds `unmeasured` on it. */
export function rolloutSetting(db: DatabaseSync): {
  value: RolloutChoice; updatedAt: number | null; pilot: { workspaceId: string; teamKey: string; project: string } | null;
  summaryItemId: number | null; completedAt: number | null;
} | { unreadable: true } {
  try {
    const r = db.prepare('SELECT * FROM linear_rollout WHERE id = 1').get() as Raw | undefined;
    if (r !== undefined && r.choice !== null && !(AUTO_TICKET_CHOICES as readonly unknown[]).includes(r.choice)) return { unreadable: true };
    const pilot = typeof r?.pilotWorkspaceId === 'string' && typeof r.pilotTeamKey === 'string' && typeof r.pilotProject === 'string'
      ? { workspaceId: r.pilotWorkspaceId, teamKey: r.pilotTeamKey, project: r.pilotProject } : null;
    return {
      value: (r?.choice as RolloutChoice | null | undefined) ?? 'on', updatedAt: (r?.choiceAt as number | null | undefined) ?? null, pilot,
      summaryItemId: (r?.summaryItemId as number | null | undefined) ?? null, completedAt: (r?.completedAt as number | null | undefined) ?? null,
    };
  } catch { return { unreadable: true }; }
}
/** D-9221: THE one writer of the switch's choice (`choiceAt`, `choiceBy` move with it). */
export function setRolloutChoice(db: DatabaseSync, value: RolloutChoice, by: string, at: number): void {
  db.prepare(
    'INSERT INTO linear_rollout (id, choice, choiceAt, choiceBy) VALUES (1, ?, ?, ?) '
    + 'ON CONFLICT(id) DO UPDATE SET choice = excluded.choice, choiceAt = excluded.choiceAt, choiceBy = excluded.choiceBy',
  ).run(value, at, by);
}
/** One once-only write on the rollout row: the set clause, guarded by its own null, in one statement (the row is
 *  created first, so a missing row is not a reason to refuse). A column already set throws, the first value staying. */
function setRolloutOnce(db: DatabaseSync, guard: string, set: string, args: (string | number)[], what: string): void {
  db.prepare('INSERT OR IGNORE INTO linear_rollout (id) VALUES (1)').run();
  if (Number(db.prepare(`UPDATE linear_rollout SET ${set} WHERE id = 1 AND ${guard} IS NULL`).run(...args).changes) === 0) throw new Error(`the rollout's ${what} is already recorded`);
}
/** D-9221: adopt the pilot team, once; a second call throws and the first stays. */
export function adoptRolloutPilot(db: DatabaseSync, p: { workspaceId: string; teamKey: string; project: string }, at: number): void {
  setRolloutOnce(db, 'pilotAdoptedAt', 'pilotWorkspaceId = ?, pilotTeamKey = ?, pilotProject = ?, pilotAdoptedAt = ?', [p.workspaceId, p.teamKey, p.project, at], 'pilot');
}
/** D-9221: record the one summary item, once, inside the caller's transaction. */
export function recordRolloutSummaryInTx(db: DatabaseSync, itemId: number, at: number): void {
  setRolloutOnce(db, 'summaryItemId', 'summaryItemId = ?, summarisedAt = ?', [itemId, at], 'summary');
}
/** D-9221 (P12): record completion, once, inside the caller's transaction. */
export function recordRolloutCompleteInTx(db: DatabaseSync, at: number): void {
  setRolloutOnce(db, 'completedAt', 'completedAt = ?', [at], 'completion');
}
export interface TeamShare {
  workspaceId: string; teamKey: string; open: number | null; unmarked: number | null; word: RolloutShareWord; attempts: number; retryAt: number | null; at: number;
}
export function teamSharesOf(db: DatabaseSync): TeamShare[] {
  return db.prepare('SELECT * FROM linear_rollout_shares ORDER BY workspaceId, teamKey').all() as unknown as TeamShare[];
}
/** D-9221 (P10): THE one writer of a team's share. A final row (`measured`, `too-many`, `unmeasured`) is never replaced: only
 *  `deferred` (or no row) gives way, in one statement. `written` false: a final row stands. */
export function writeTeamShare(db: DatabaseSync, s: TeamShare): { written: boolean } {
  const r = db.prepare(
    'INSERT INTO linear_rollout_shares (workspaceId, teamKey, open, unmarked, word, attempts, retryAt, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) '
    + "ON CONFLICT(workspaceId, teamKey) DO UPDATE SET open = excluded.open, unmarked = excluded.unmarked, word = excluded.word, "
    + "attempts = excluded.attempts, retryAt = excluded.retryAt, at = excluded.at WHERE linear_rollout_shares.word = 'deferred'",
  ).run(s.workspaceId, s.teamKey, s.open, s.unmarked, s.word, s.attempts, s.retryAt, s.at);
  return { written: Number(r.changes) > 0 };
}
/** Write one project's settings. `ownsTeam` true clears it on every other project with the same team key, in the same
 *  transaction. `by` and `at` are the caller's attribution (the route's journal line); the columns hold no author. */
export function setHierarchySettings(db: DatabaseSync, project: string, s: HierarchySettingsBody, _by: string, _at: number): void {
  tx(db, () => {
    db.prepare(
      'INSERT INTO project_linking (project, initiatives, linearOwner, ownsTeam) VALUES (?, ?, ?, ?) '
      + 'ON CONFLICT(project) DO UPDATE SET initiatives = excluded.initiatives, linearOwner = excluded.linearOwner, ownsTeam = excluded.ownsTeam',
    ).run(project, s.initiatives, s.linearOwner, s.ownsTeam ? 1 : 0);
    // D-9205: the override column moves only when the caller names it (`default` stores NULL); absent keeps the stored value.
    if (s.autoTickets !== undefined) {
      db.prepare('UPDATE project_linking SET autoTickets = ? WHERE project = ?').run(s.autoTickets === 'default' ? null : s.autoTickets, project);
    }
    // D-9537: the same rule; `close`, the default, stores NULL.
    if (s.ticketDone !== undefined) {
      db.prepare('UPDATE project_linking SET ticketDone = ? WHERE project = ?').run(s.ticketDone === 'close' ? null : s.ticketDone, project);
    }
    if (s.ownsTeam) {
      db.prepare(
        'UPDATE project_linking SET ownsTeam = 0 WHERE project <> ? AND ownsTeam = 1 AND teamKey IS NOT NULL '
        + 'AND teamKey = (SELECT teamKey FROM project_linking WHERE project = ?)',
      ).run(project, project);
    }
  });
}

/** Name one coordinator the owner of every project in ONE transaction, leaving each project's other settings. Returns the count. */
export function setLinearOwnerForAll(db: DatabaseSync, linearOwner: string): number {
  return tx(db, () => {
    const rows = hierarchyProjectsOf(db);
    for (const r of rows) {
      db.prepare(
        'INSERT INTO project_linking (project, initiatives, linearOwner, ownsTeam) VALUES (?, ?, ?, ?) '
        + 'ON CONFLICT(project) DO UPDATE SET linearOwner = excluded.linearOwner',
      ).run(r.project, r.initiatives, linearOwner, r.ownsTeam ? 1 : 0);
    }
    return rows.length;
  });
}

/** Every project the hierarchy settings can name: each `project_linking` row and each programme's home, with its settings. */
export interface HierarchyProjectFacts { project: string; teamKey: string | null; initiatives: 'on' | 'off'; linearOwner: string | null; ownsTeam: boolean; /** D-9205: the project's automatic-ticket override; NULL and unknown words read `default`; absent reads `default` too (`hierarchyProjectsOf` always fills it). */ autoTickets?: AutoTicketOverride; /** D-9537: what a done ticket's issue is sent; absent reads `close`. */ ticketDone?: TicketDoneMode; /** The `project_linking` row's insertion order: the first project that set a team key. Null for a project with no row. */ order: number | null; /** D-8808: the workspace id the row's key resolves in. Absent reads as null (`hierarchyProjectsOf` always fills it; `teamOwnerProject` folds both). */ workspaceId?: string | null }
export function hierarchyProjectsOf(db: DatabaseSync): HierarchyProjectFacts[] {
  const rows = db.prepare(
    'SELECT project, teamKey, initiatives, linearOwner, ownsTeam, rowid AS ord, teamWorkspace, autoTickets, ticketDone FROM project_linking '
    + 'UNION ALL SELECT homeProject, NULL, \'on\', NULL, 0, NULL, NULL, NULL, NULL FROM programs WHERE homeProject IS NOT NULL '
    + 'AND homeProject NOT IN (SELECT project FROM project_linking) GROUP BY homeProject ORDER BY 1',
  ).all() as unknown as Raw[];
  return rows.map((r) => ({
    project: r.project as string, teamKey: (r.teamKey as string | null) ?? null, initiatives: r.initiatives === 'off' ? 'off' as const : 'on' as const,
    linearOwner: (r.linearOwner as string | null) ?? null, ownsTeam: r.ownsTeam === 1, autoTickets: overrideOf(r.autoTickets), ticketDone: ticketDoneOf(r.ticketDone),
    order: (r.ord as number | null) ?? null, workspaceId: (r.teamWorkspace as string | null) ?? null,
  }));
}
/** The coordinator of a project's newest programme (the plan owner of the newest programme homed there), else null. */
export function latestProgrammeCoordinator(db: DatabaseSync, project: string): string | null {
  const progs = db.prepare('SELECT slug FROM programs WHERE homeProject = ? AND slug <> ? ORDER BY createdAt DESC, rowid DESC')
    .all(project, LINEAR_SYNC_PROGRAMME) as unknown as Raw[];
  for (const p of progs) {
    const owner = planOwnerOf(db, p.slug as string);
    if (owner !== null) return owner;
  }
  return null;
}
/** Every session id that has claimed a run or declared a plan: the ids a Linear owner may name. */
export function coordinatorIdsOf(db: DatabaseSync): string[] {
  const rows = db.prepare(
    'SELECT claimedBy AS id FROM runs WHERE claimedBy IS NOT NULL UNION SELECT planBy FROM programs WHERE planBy IS NOT NULL ORDER BY 1',
  ).all() as unknown as Raw[];
  return rows.map((r) => r.id as string);
}

// ── Drift, managed teams, inbound issues and the sync's streaks (D-8183, wave 4's migration) ───────────────────────────────────
// Every write here is one statement and opens no transaction. `linear_drift_events.value` and `.actor` and
// `linear_inbound.title` and `.body` hold Linear text: read only under `untrusted`.

/** The workspace and team of every team migration that stands `applied`, distinct and ordered: the managed teams. */
export function managedTeams(db: DatabaseSync): { workspaceId: string; teamKey: string }[] {
  return (db.prepare("SELECT DISTINCT workspaceId, teamKey FROM linear_migrations WHERE state = 'applied' ORDER BY workspaceId, teamKey").all() as Raw[])
    .map((r) => ({ workspaceId: r.workspaceId as string, teamKey: r.teamKey as string }));
}

/** When a workspace's first team migration was applied (the drift pass's first watermark, D-8183); null when none was. */
export function managedSince(db: DatabaseSync, workspaceId: string): number | null {
  const r = db.prepare("SELECT MIN(appliedAt) AS at FROM linear_migrations WHERE state = 'applied' AND workspaceId = ?").get(workspaceId) as Raw | undefined;
  return (r?.at as number | null | undefined) ?? null;
}

/** Whether the plan holds a ticket binding for a Linear issue, by its id or its identifier, WHATEVER ITS STATE (D-8183, §7.7: the
 *  proxy refuses a session's update of one in a managed team, `plan-owned`). A `failed` binding keeps its issue (D-8680) and is
 *  ccrc's as much as a `bound` one (review 2386 F4); a `pending` one holds no id yet. Absent ids never match. */
export function issueBound(db: DatabaseSync, workspaceId: string, issue: { id: string | null; identifier: string | null }): boolean {
  return db.prepare("SELECT 1 FROM linear_bindings WHERE localKind = 'ticket' AND workspaceId = ? AND state <> 'retired' AND (linearId = ? OR identifier = ?) LIMIT 1")
    .get(workspaceId, issue.id ?? '', issue.identifier ?? '') !== undefined;
}

/** A changed* sweep that reached the page cap and goes on at the next pass (review 2408 F3, D-8734): it reads from `since` (the
 *  watermark, held until the sweep ends), resumes after Linear's cursor `after`, has read up to `newest`, and began at `startedAt`. */
export interface DriftCursor { since: string; after: string; newest: string | null; startedAt: number }
export function driftCursorsOf(db: DatabaseSync, workspaceId: string): Partial<Record<DriftKindWord, DriftCursor>> {
  const out: Partial<Record<DriftKindWord, DriftCursor>> = {};
  for (const r of db.prepare('SELECT * FROM linear_drift_cursors WHERE workspaceId = ?').all(workspaceId) as Raw[]) {
    out[r.kind as DriftKindWord] = { since: r.since as string, after: r.after as string, newest: (r.newest as string | null) ?? null, startedAt: r.startedAt as number };
  }
  return out;
}
/** The one writer of `linear_drift_cursors`: a sweep's cursor kept (a capped read), or cleared (null: the sweep ended, or must start
 *  again). */
export function setDriftCursor(db: DatabaseSync, workspaceId: string, kind: DriftKindWord, c: DriftCursor | null): void {
  if (c === null) { db.prepare('DELETE FROM linear_drift_cursors WHERE workspaceId = ? AND kind = ?').run(workspaceId, kind); return; }
  db.prepare('INSERT INTO linear_drift_cursors (workspaceId, kind, since, after, newest, startedAt) VALUES (?, ?, ?, ?, ?, ?) '
    + 'ON CONFLICT(workspaceId, kind) DO UPDATE SET since = excluded.since, after = excluded.after, newest = excluded.newest, startedAt = excluded.startedAt')
    .run(workspaceId, kind, c.since, c.after, c.newest, c.startedAt);
}
/** The drift pass's watermark for each changed* kind (review 2386 A3): the `updatedAt` that kind's read reached. */
export interface DriftWatermarks { initiative: string; project: string; milestone: string; issue: string }
/** The four changed* kinds, as the drift marks and cursors key them. */
export type DriftKindWord = keyof DriftWatermarks;
export function driftMarkOf(db: DatabaseSync, workspaceId: string): { watermarks: DriftWatermarks; passAt: number } | null {
  const r = db.prepare('SELECT * FROM linear_drift_marks WHERE workspaceId = ?').get(workspaceId) as Raw | undefined;
  return r === undefined ? null : {
    watermarks: { initiative: r.initiatives as string, project: r.projects as string, milestone: r.milestones as string, issue: r.issues as string },
    passAt: r.passAt as number,
  };
}
export function setDriftMark(db: DatabaseSync, workspaceId: string, w: DriftWatermarks, passAt: number): void {
  db.prepare('INSERT INTO linear_drift_marks (workspaceId, initiatives, projects, milestones, issues, passAt) VALUES (?, ?, ?, ?, ?, ?) '
    + 'ON CONFLICT(workspaceId) DO UPDATE SET initiatives = excluded.initiatives, projects = excluded.projects, '
    + 'milestones = excluded.milestones, issues = excluded.issues, passAt = excluded.passAt')
    .run(workspaceId, w.initiative, w.project, w.milestone, w.issue, passAt);
}
/** The ticket bindings of a workspace whose grace stands (`driftSince` set): the drift pass re-reads each by id (review 2386 F1).
 *  A `retired` one holds no issue, so its grace is never read (review 2918 A2). */
export function graceBindingsOf(db: DatabaseSync, workspaceId: string): BindingRow[] {
  return db.prepare("SELECT * FROM linear_bindings WHERE workspaceId = ? AND localKind = 'ticket' AND state <> 'retired' AND driftSince IS NOT NULL AND linearId IS NOT NULL ORDER BY id")
    .all(workspaceId) as unknown as BindingRow[];
}

export interface DriftEventRow {
  id: number; bindingId: number; at: number; field: string; value: string; actor: string; restored: boolean; commentedAt: number | null;
}
export function recordDrift(db: DatabaseSync, ev: { bindingId: number; at: number; field: string; value: string; actor: string; restored: boolean }): number {
  const res = db.prepare('INSERT INTO linear_drift_events (bindingId, at, field, value, actor, restored) VALUES (?, ?, ?, ?, ?, ?)')
    .run(ev.bindingId, ev.at, ev.field, ev.value, ev.actor, ev.restored ? 1 : 0);
  return Number(res.lastInsertRowid);
}
/** The `at` of a binding's restores since `since`, ascending. */
export function driftRestoresOf(db: DatabaseSync, bindingId: number, since: number): number[] {
  return (db.prepare('SELECT at FROM linear_drift_events WHERE bindingId = ? AND restored = 1 AND at >= ? ORDER BY at, id').all(bindingId, since) as Raw[])
    .map((r) => r.at as number);
}
/** A binding's newest drift event for one field, or null (review 2386 A4: one change is recorded once). */
export function lastDriftEventOf(db: DatabaseSync, bindingId: number, field: string): { value: string; restored: boolean } | null {
  const r = db.prepare('SELECT value, restored FROM linear_drift_events WHERE bindingId = ? AND field = ? ORDER BY at DESC, id DESC LIMIT 1')
    .get(bindingId, field) as Raw | undefined;
  return r === undefined ? null : { value: r.value as string, restored: r.restored === 1 };
}
export function lastDriftCommentAt(db: DatabaseSync, bindingId: number): number | null {
  const r = db.prepare('SELECT MAX(commentedAt) AS at FROM linear_drift_events WHERE bindingId = ?').get(bindingId) as Raw | undefined;
  return (r?.at as number | null | undefined) ?? null;
}
export function markDriftCommented(db: DatabaseSync, eventId: number, at: number): void {
  db.prepare('UPDATE linear_drift_events SET commentedAt = ? WHERE id = ?').run(at, eventId);
}
export function driftEventsOf(db: DatabaseSync, bindingId: number, since: number): DriftEventRow[] {
  return (db.prepare('SELECT * FROM linear_drift_events WHERE bindingId = ? AND at >= ? ORDER BY at, id').all(bindingId, since) as Raw[]).map((r) => ({
    id: r.id as number, bindingId: r.bindingId as number, at: r.at as number, field: r.field as string, value: r.value as string,
    actor: r.actor as string, restored: r.restored === 1, commentedAt: (r.commentedAt as number | null) ?? null,
  }));
}
/** The one writer of `linear_bindings.driftSince` (null clears it) and, below, of `heldItemId`. */
export function setDriftSince(db: DatabaseSync, bindingId: number, at: number | null): void {
  db.prepare('UPDATE linear_bindings SET driftSince = ? WHERE id = ?').run(at, bindingId);
}
export function setDriftItem(db: DatabaseSync, bindingId: number, itemId: number | null): void {
  db.prepare('UPDATE linear_bindings SET heldItemId = ? WHERE id = ?').run(itemId, bindingId);
}

export interface InboundRow {
  linearId: string; workspaceId: string; teamKey: string; identifier: string; title: string; body: string | null; seenAt: number;
  mailedTo: string | null; mailedAt: number | null; handedTo: string | null; reason: string | null; actedAt: number | null; state: InboundState;
  /** The operator item a `raise` made for the row (D-8183): the link from a `raised` row to its answer. */
  itemId: number | null;
  /** Why a `retired` row left the lane (review 2457 F4, D-8735); null for every other state, and for a row retired before the column. */
  retiredWhy: RetireWhy | null;
}
const inboundRow = (r: Raw): InboundRow => ({
  linearId: r.linearId as string, workspaceId: r.workspaceId as string, teamKey: r.teamKey as string, identifier: r.identifier as string,
  title: r.title as string, body: (r.body as string | null) ?? null, seenAt: r.seenAt as number, mailedTo: (r.mailedTo as string | null) ?? null,
  mailedAt: (r.mailedAt as number | null) ?? null, handedTo: (r.handedTo as string | null) ?? null, reason: (r.reason as string | null) ?? null,
  actedAt: (r.actedAt as number | null) ?? null, state: r.state as InboundState, itemId: (r.itemId as number | null) ?? null,
  retiredWhy: retireWhyOf(r.retiredWhy),
});
/** A new issue is inserted `waiting`; a known one keeps its state and only refreshes `title` and `body`. The text is cut
 *  visibly to the plan's ticket bounds first (`fitInboundText`, D-8705): this is the one writer. */
export function upsertInbound(
  db: DatabaseSync, row: { linearId: string; workspaceId: string; teamKey: string; identifier: string; title: string; body: string | null; seenAt: number },
): 'new' | 'known' {
  const fit = fitInboundText(row.title, row.body);
  const known = db.prepare('SELECT 1 AS k FROM linear_inbound WHERE linearId = ?').get(row.linearId) !== undefined;
  if (known) {
    db.prepare('UPDATE linear_inbound SET title = ?, body = ? WHERE linearId = ?').run(fit.title, fit.body, row.linearId);
    return 'known';
  }
  db.prepare("INSERT INTO linear_inbound (linearId, workspaceId, teamKey, identifier, title, body, seenAt, state) VALUES (?, ?, ?, ?, ?, ?, ?, 'waiting')")
    .run(row.linearId, row.workspaceId, row.teamKey, row.identifier, fit.title, fit.body, row.seenAt);
  return 'new';
}
export function inboundOf(db: DatabaseSync, linearId: string): InboundRow | null {
  const r = db.prepare('SELECT * FROM linear_inbound WHERE linearId = ?').get(linearId) as Raw | undefined;
  return r === undefined ? null : inboundRow(r);
}
const INBOUND_PATCH_COLUMNS = ['state', 'mailedTo', 'mailedAt', 'handedTo', 'reason', 'actedAt', 'itemId', 'retiredWhy'] as const;
/** Set the named columns of one row; a column not named stays. The column names come from the list above, never the caller.
 *  THE RULE OF THE ROW'S NOTE (round 4 F2): a stored note (`InboundNote`) lives only while its row is `waiting`, so a patch that moves
 *  `state` to anything else (a triage, a take, a placement, a mail, a retire) deletes the row's note in the same transaction: inside
 *  the caller's when it holds one, else in one opened here. A patch that names no `state`, or names `waiting`, never touches it. */
export function setInboundState(
  db: DatabaseSync, linearId: string,
  patch: Partial<{ state: InboundState; mailedTo: string | null; mailedAt: number | null; handedTo: string | null; reason: string | null; actedAt: number | null; itemId: number | null; retiredWhy: RetireWhy | null }>,
): void {
  const cols = INBOUND_PATCH_COLUMNS.filter((c) => patch[c] !== undefined);
  if (cols.length === 0) return;
  const write = (): void => {
    db.prepare(`UPDATE linear_inbound SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE linearId = ?`)
      .run(...cols.map((c) => patch[c] as string | number | null), linearId);
    if (patch.state !== undefined && patch.state !== 'waiting') clearInboundNote(db, linearId);
  };
  if (db.isTransaction) write(); else tx(db, write);
}
/** THE ONE RETIRE of a stored inbound row (review 2457 F4, A6; D-8735): the state, its cause and the deletion of the row's stored note
 *  (`setInboundState` deletes it with any move out of `waiting`) are ONE act, so no retire leaves an orphan note behind and none
 *  leaves a row retired with no cause. A row that is not retirable now (`inboundRetirable`: taken, placed, an acted close, already
 *  retired, or gone) is left as it is and the answer is false: a door's
 *  re-read ran outside the transaction, so the row is judged again here. The caller holds the transaction (`retireInbound` opens one). */
export function retireInboundInTx(db: DatabaseSync, linearId: string, why: RetireWhy): boolean {
  const row = inboundOf(db, linearId);
  if (row === null || !inboundRetirable(row)) return false;
  setInboundState(db, linearId, { state: 'retired', retiredWhy: why });
  return true;
}
/** `retireInboundInTx` in a transaction of its own. */
export function retireInbound(db: DatabaseSync, linearId: string, why: RetireWhy): boolean { return tx(db, () => retireInboundInTx(db, linearId, why)); }
export function inboundByState(db: DatabaseSync, workspaceId: string | null, states: InboundState[]): InboundRow[] {
  if (states.length === 0) return [];
  const marks = states.map(() => '?').join(', ');
  const rows = workspaceId === null
    ? db.prepare(`SELECT * FROM linear_inbound WHERE state IN (${marks}) ORDER BY seenAt, linearId`).all(...states)
    : db.prepare(`SELECT * FROM linear_inbound WHERE workspaceId = ? AND state IN (${marks}) ORDER BY seenAt, linearId`).all(workspaceId, ...states);
  return (rows as Raw[]).map(inboundRow);
}
/** How many `waiting` rows sit in the team the project is linked to (keys compared upper-case). */
export function inboundWaiting(db: DatabaseSync, project: string): number {
  const r = db.prepare(
    "SELECT COUNT(*) AS n FROM linear_inbound i JOIN project_linking l ON UPPER(l.teamKey) = UPPER(i.teamKey) WHERE l.project = ? AND i.state = 'waiting'",
  ).get(project) as Raw;
  return r.n as number;
}

export interface StreakRow { keyDigest: string; since: number; lastFilledAt: number; refills: number }
/** The plan sync's episode streaks (D-8701), by key. */
export function streaksOf(db: DatabaseSync): Map<string, StreakRow> {
  const out = new Map<string, StreakRow>();
  for (const r of db.prepare('SELECT * FROM linear_sync_streaks ORDER BY key').all() as Raw[]) {
    out.set(r.key as string, { keyDigest: r.keyDigest as string, since: r.since as number, lastFilledAt: r.lastFilledAt as number, refills: r.refills as number });
  }
  return out;
}
/** Write one streak, or delete it with null. */
export function setStreak(db: DatabaseSync, key: string, s: StreakRow | null): void {
  if (s === null) { db.prepare('DELETE FROM linear_sync_streaks WHERE key = ?').run(key); return; }
  db.prepare('INSERT INTO linear_sync_streaks (key, keyDigest, since, lastFilledAt, refills) VALUES (?, ?, ?, ?, ?) '
    + 'ON CONFLICT(key) DO UPDATE SET keyDigest = excluded.keyDigest, since = excluded.since, lastFilledAt = excluded.lastFilledAt, refills = excluded.refills')
    .run(key, s.keyDigest, s.since, s.lastFilledAt, s.refills);
}
/** The plan sync's settled probes: workspace to the programme slugs whose probe settled. */
export function settledProbes(db: DatabaseSync): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const r of db.prepare('SELECT workspaceId, program FROM linear_probe_settled ORDER BY workspaceId, program').all() as Raw[]) {
    const set = out.get(r.workspaceId as string) ?? new Set<string>();
    set.add(r.program as string);
    out.set(r.workspaceId as string, set);
  }
  return out;
}
export function addSettledProbe(db: DatabaseSync, workspaceId: string, program: string): void {
  db.prepare('INSERT INTO linear_probe_settled (workspaceId, program) VALUES (?, ?) ON CONFLICT DO NOTHING').run(workspaceId, program);
}
export function clearSettledProbes(db: DatabaseSync, workspaceId: string): void {
  db.prepare('DELETE FROM linear_probe_settled WHERE workspaceId = ?').run(workspaceId);
}

// ── The Upkeep epic and the inbound ticket (D-8183, Task 4.3) ─────────────────────────────────────────────────────────────

/** A project's Upkeep epic (no programme, one per project: the partial unique index `plan_epics_upkeep`), with its checkpoints
 *  (never any) and tickets; null before the first use. */
export function upkeepEpicOf(db: DatabaseSync, project: string): (EpicRow & { checkpoints: CheckpointRow[]; tickets: TicketRow[] }) | null {
  const r = db.prepare('SELECT * FROM plan_epics WHERE program IS NULL AND project = ?').get(project) as Raw | undefined;
  if (r === undefined) return null;
  const e = epicOf(r);
  const cps = db.prepare('SELECT * FROM plan_checkpoints WHERE epicId = ? ORDER BY ordinal, id').all(e.id) as Raw[];
  const tks = db.prepare('SELECT * FROM plan_tickets WHERE epicId = ? ORDER BY id').all(e.id) as Raw[];
  return { ...e, checkpoints: cps.map(checkpointOf), tickets: tks.map(ticketOf) };
}
/** The Upkeep epic as a plan, for the sync's snapshot and the console's page: its due key is `upkeep:<project>`, it has no
 *  coordinator and requires none. */
export function upkeepPlanOf(db: DatabaseSync, project: string): StoredPlan {
  const epic = upkeepEpicOf(db, project);
  return { program: `${UPKEEP_DUE_PREFIX}${project}`, planBy: null, required: false, epics: epic === null ? [] : [epic] };
}
/** Insert the project's Upkeep epic once (no programme, no waves, `active`, never closed: `settleEpicInTx` skips a programmeless
 *  epic) and answer its id; an epic already there is answered unchanged. Opens no transaction. */
export function ensureUpkeepEpicInTx(db: DatabaseSync, project: string, now: number): number {
  const held = upkeepEpicOf(db, project);
  if (held !== null) return held.id;
  const res = db.prepare(
    "INSERT INTO plan_epics (program, project, waves, key, ordinal, title, summary, state, openedAt) VALUES (NULL, ?, '[]', ?, 0, ?, ?, 'active', ?)",
  ).run(project, UPKEEP_EPIC_KEY, UPKEEP_EPIC_TITLE, 'Issues filed in Linear that no programme has taken yet.', now);
  return Number(res.lastInsertRowid);
}
/** The key of the ticket an inbound issue becomes: `inbound-<identifier lower-cased>`, a plan key. */
export const inboundTicketKey = (identifier: string): string => `inbound-${identifier.toLowerCase()}`;
/** A ticket for an inbound issue: `source` `inbound`, `kind` `task`, `open`, in the epic given (a programme's, or an Upkeep epic
 *  with `program` null); marks the epic's due key. Opens no transaction. */
export function inboundTicketInTx(
  db: DatabaseSync,
  t: { program: string | null; epicId: number; checkpointId: number | null; key: string; title: string; body: string; project: string },
  now: number,
): number {
  const res = db.prepare(
    "INSERT INTO plan_tickets (program, project, epicId, checkpointId, key, kind, title, body, source, state) VALUES (?, ?, ?, ?, ?, 'task', ?, ?, 'inbound', 'open')",
  ).run(t.program, t.project, t.epicId, t.checkpointId, t.key, t.title, t.body);
  const e = epicById(db, t.epicId);
  if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
  return Number(res.lastInsertRowid);
}
/** A `bound` ticket binding at an issue that exists already, with the adopted fingerprint, so the next pass sends one absolute
 *  update that re-parents the issue into its epic's project and never creates a second issue. Opens no transaction. */
export function adoptIssueBindingInTx(
  db: DatabaseSync, ticketId: number, workspaceId: string, teamKey: string, linearId: string, identifier: string, now: number,
): void {
  const b = ensurePending(db, 'ticket', ticketId, workspaceId, teamKey);
  markBound(db, b.id, linearId, identifier, ADOPTED_FINGERPRINT, now, teamKey);
}
/** An Upkeep ticket taken into a programme: `program`, `epicId` and `checkpointId` change in one statement; both epics' due keys
 *  are marked and both settle (the source epic may have nothing open now; an Upkeep epic never settles). Opens no transaction. */
export function moveTicketToProgrammeInTx(
  db: DatabaseSync, ticketId: number, program: string, epicId: number, checkpointId: number | null, now: number,
): void {
  const before = ticketById(db, ticketId);
  if (before === null) throw new Error(`plan store: no ticket ${ticketId} to move`);
  db.prepare('UPDATE plan_tickets SET program = ?, epicId = ?, checkpointId = ? WHERE id = ?').run(program, epicId, checkpointId, ticketId);
  for (const id of new Set([before.epicId, epicId])) {
    const e = epicById(db, id);
    if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
    settleEpicInTx(db, id, now);
  }
}
/** What the owner's next mail about a `waiting` inbound issue must carry beyond the first mail (D-8734, D-8735): a coordinator's
 *  return made while the team had no live owner (`returned`, its programme and masked note), or Linear's reopen of a retired
 *  issue (`reopened`). One per issue: a later note replaces an earlier one. A note lives only while its row is `waiting`: the lane
 *  mails it and deletes it in one transaction, and `setInboundState` deletes it with any other move of the row out of `waiting`
 *  (a triage, a take, a placement, a retire), in that move's own transaction. */
export type InboundNote = { kind: 'returned'; program: string; note: string; at: number } | { kind: 'reopened'; at: number; was: RetireWhy | null };
export function setInboundNote(db: DatabaseSync, linearId: string, n: InboundNote): void {
  db.prepare('INSERT INTO linear_inbound_notes (linearId, kind, program, note, at) VALUES (?, ?, ?, ?, ?) '
    + 'ON CONFLICT(linearId) DO UPDATE SET kind = excluded.kind, program = excluded.program, note = excluded.note, at = excluded.at')
    .run(linearId, n.kind, n.kind === 'returned' ? n.program : null, n.kind === 'returned' ? n.note : n.was, n.at);   // a reopen's `note` is the row's own retire cause, ccrc's word (review 2524 A4)
}
export function inboundNoteOf(db: DatabaseSync, linearId: string): InboundNote | null {
  const r = db.prepare('SELECT * FROM linear_inbound_notes WHERE linearId = ?').get(linearId) as Raw | undefined;
  if (r === undefined) return null;
  return r.kind === 'returned'
    ? { kind: 'returned', program: r.program as string, note: r.note as string, at: r.at as number }
    : { kind: 'reopened', at: r.at as number, was: retireWhyOf(r.note) };
}
/** Deletes an issue's note. `setInboundState` calls it with every move out of `waiting`; the lane calls it in the transaction that
 *  mails the note; the caller holds the transaction. */
export function clearInboundNote(db: DatabaseSync, linearId: string): void {
  db.prepare('DELETE FROM linear_inbound_notes WHERE linearId = ?').run(linearId);
}
/** The inbound row of an issue by its identifier (the verbs name it so) in a workspace (round 4 A2: two workspaces may each hold
 *  a team keyed alike), or null; `null` for the workspace (unmeasured) resolves only an identifier no other workspace holds. */
export function inboundByIdentifier(db: DatabaseSync, workspaceId: string | null, identifier: string): InboundRow | null {
  const rows = (workspaceId === null
    ? db.prepare('SELECT * FROM linear_inbound WHERE identifier = ? COLLATE NOCASE ORDER BY seenAt LIMIT 2').all(identifier)
    : db.prepare('SELECT * FROM linear_inbound WHERE workspaceId = ? AND identifier = ? COLLATE NOCASE ORDER BY seenAt LIMIT 1').all(workspaceId, identifier)) as Raw[];
  // two workspaces' identifiers are not told apart without a workspace: an ambiguous one resolves to nothing, never to a guess
  return rows.length === 0 || (workspaceId === null && rows.length > 1) ? null : inboundRow(rows[0]!);
}
/** The rows of that identifier handed to a programme (`plan take`'s: the taking programme names no issue workspace of its own). */
export function handedInboundByIdentifier(db: DatabaseSync, slug: string, identifier: string): InboundRow[] {
  return (db.prepare("SELECT * FROM linear_inbound WHERE state = 'handed' AND handedTo = ? AND identifier = ? COLLATE NOCASE ORDER BY seenAt").all(slug, identifier) as Raw[]).map(inboundRow);
}
/** The Upkeep ticket (no programme) whose issue is bound under that identifier in that workspace, or null. */
export function upkeepTicketByIdentifier(db: DatabaseSync, workspaceId: string | null, identifier: string): TicketRow | null {
  const base = "SELECT t.* FROM plan_tickets t JOIN linear_bindings b ON b.localKind = 'ticket' AND b.localId = t.id "
    + 'WHERE t.program IS NULL AND b.identifier = ? COLLATE NOCASE';
  // keyed by the binding's workspace (review 2524 A1), as `inboundByIdentifier` is; no workspace resolves only an identifier no other
  // workspace's ticket holds, never a guess
  const rows = (workspaceId === null
    ? db.prepare(`${base} ORDER BY t.id LIMIT 2`).all(identifier)
    : db.prepare(`${base} AND b.workspaceId = ? ORDER BY t.id LIMIT 1`).all(identifier, workspaceId)) as Raw[];
  return rows.length === 0 || (workspaceId === null && rows.length > 1) ? null : ticketOf(rows[0]!);
}

/** Every Linear id a binding holds in the workspace (the drift pass's one read of what is bound, D-8183). */
export function boundLinearIdsOf(db: DatabaseSync, workspaceId: string): string[] {
  return (db.prepare("SELECT DISTINCT linearId FROM linear_bindings WHERE workspaceId = ? AND linearId IS NOT NULL AND state <> 'retired' ORDER BY linearId").all(workspaceId) as Raw[])
    .map((r) => r.linearId as string);
}
/** The move rows of finished issues a migration of this workspace closed with their state left (`stateLeft`), applied, not put
 *  back and not yet read closed (`stateSettledAt`). */
const FINISHED_LEFT_SQL = `FROM linear_migration_moves mv JOIN linear_migrations m ON m.id = mv.migrationId
    WHERE m.workspaceId = ? AND mv.linearId IS NOT NULL AND mv.appliedAt IS NOT NULL AND mv.revertedAt IS NULL
      AND json_extract(mv.after, '$.stateLeft') = 1 AND json_extract(mv.after, '$.stateSettledAt') IS NULL`;
/** D-9537: the Linear ids of those rows: mapped work the project's automation has not closed yet, so neither inbound nor mappable
 *  again. Once a pass reads one closed (`settleFinishedLeft`) it leaves the list, so a later reopen is inbound, as under `close`. */
export function finishedLeftIdsOf(db: DatabaseSync, workspaceId: string): string[] {
  return (db.prepare(`SELECT DISTINCT mv.linearId ${FINISHED_LEFT_SQL} ORDER BY mv.linearId`).all(workspaceId) as Raw[]).map((r) => r.linearId as string);
}
/** D-9537: stamp `stateSettledAt` on the workspace's held rows of these issues, which a pass read completed or canceled. The one
 *  writer of that key; `after`'s other keys are kept. */
export function settleFinishedLeft(db: DatabaseSync, workspaceId: string, linearIds: readonly string[], at: number): void {
  const st = db.prepare(`UPDATE linear_migration_moves SET after = json_set(after, '$.stateSettledAt', ?)
    WHERE id IN (SELECT mv.id ${FINISHED_LEFT_SQL} AND mv.linearId = ?)`);
  for (const id of linearIds) st.run(at, workspaceId, id);
}
/** The projects that have an Upkeep epic, in order: the sweeps that walk every programme walk these keys too. */
export function upkeepProjectsOf(db: DatabaseSync): string[] {
  return (db.prepare('SELECT project FROM plan_epics WHERE program IS NULL ORDER BY project').all() as Raw[]).map((r) => r.project as string);
}

/** Run `fn` in ONE transaction on this handle (`BEGIN IMMEDIATE`, rolled back when it throws): the one door a route has to make
 *  a mail and an inbound row's state land together without naming the handle (D-8183). `fn` must open no transaction of its own. */
export function inTransaction<T>(db: DatabaseSync, fn: () => T): T { return tx(db, fn); }

/** What the composites below answer when the row is not there to act on. */
export type InboundAct = { ok: true; ticketId: number } | { ok: false; refused: 'issue-not-inbound' };

/** Whether a binding of the row's workspace already holds the issue, or a pending ticket's create carries its id (round 5 F2, round 6 P1;
 *  `ccrcIssueIds`, the one builder): read inside the composite's transaction, so a second ticket is never bound to one issue. */
const heldByCcrc = (db: DatabaseSync, row: InboundRow): boolean => ccrcIssueIds(bindingsInWorkspace(db, row.workspaceId)).has(row.linearId);

/** `plan triage upkeep` in ONE transaction: the project's Upkeep epic (made on first use), a ticket in it carrying the reporter's
 *  title and body (masked by the caller's `mask`), the issue's binding adopted, the row `placed`. */
export function placeInboundInUpkeep(
  db: DatabaseSync, p: { linearId: string; project: string; now: number; mask?: (text: string) => string },
): InboundAct {
  return tx(db, () => {
    const row = inboundOf(db, p.linearId);
    if (row === null || (row.state !== 'waiting' && row.state !== 'mailed') || heldByCcrc(db, row)) return { ok: false, refused: 'issue-not-inbound' };
    const mask = p.mask ?? ((x: string) => x);
    const epicId = ensureUpkeepEpicInTx(db, p.project, p.now);
    const ticketId = inboundTicketInTx(db, {
      program: null, epicId, checkpointId: null, key: inboundTicketKey(row.identifier), title: mask(row.title), body: mask(row.body ?? ''), project: p.project,
    }, p.now);
    adoptIssueBindingInTx(db, ticketId, row.workspaceId, row.teamKey, row.linearId, row.identifier, p.now);
    setInboundState(db, row.linearId, { state: 'placed' });
    return { ok: true, ticketId };
  });
}
/** `plan take` (and a hand to the owner's own programme) of an inbound row in ONE transaction: a ticket in the epic, its binding
 *  adopted, the row `taken`, the epic settled. The row must be `waiting`, `mailed` or `handed`. */
export function takeInboundIntoEpic(
  db: DatabaseSync,
  p: { linearId: string; program: string; epicId: number; checkpointId: number | null; project: string; now: number; mask?: (text: string) => string },
): InboundAct {
  return tx(db, () => {
    const row = inboundOf(db, p.linearId);
    if (row === null || (row.state !== 'waiting' && row.state !== 'mailed' && row.state !== 'handed') || heldByCcrc(db, row)) return { ok: false, refused: 'issue-not-inbound' };
    const mask = p.mask ?? ((x: string) => x);
    const ticketId = inboundTicketInTx(db, {
      program: p.program, epicId: p.epicId, checkpointId: p.checkpointId, key: inboundTicketKey(row.identifier), title: mask(row.title), body: mask(row.body ?? ''), project: p.project,
    }, p.now);
    adoptIssueBindingInTx(db, ticketId, row.workspaceId, row.teamKey, row.linearId, row.identifier, p.now);
    setInboundState(db, row.linearId, { state: 'taken' });
    settleEpicInTx(db, p.epicId, p.now);
    return { ok: true, ticketId };
  });
}
/** `plan take` of an Upkeep ticket in ONE transaction (`moveTicketToProgrammeInTx`). */
export function takeUpkeepTicket(
  db: DatabaseSync, p: { ticketId: number; program: string; epicId: number; checkpointId: number | null; now: number },
): { ok: true; ticketId: number } {
  return tx(db, () => { moveTicketToProgrammeInTx(db, p.ticketId, p.program, p.epicId, p.checkpointId, p.now); return { ok: true as const, ticketId: p.ticketId }; });
}

// ── The migration (D-8186, wave 7; the rows of migration 95, the columns of this wave's migration) ─────────────────────────

/** What a migration's report lists beyond its move rows: issues skipped as changed since the map was stored, issues of a live
 *  programme still waiting for its wave boundary, and, after put back, the issues that moved since (left untouched) and the
 *  milestones the migration created (they stay in Linear under their canceled project, D-8795). Identifiers, never UUIDs alone. */
export interface MigrationReport {
  skipped: string[]; waiting: string[]; movedSince: string[]; milestonesLeft: string[];
  /** Why each waiting issue waits, by identifier (review 2892 F3). Absent in a report written before it. */
  waitingWhy?: Record<string, MigrationWaitingWhy>;
  /** The replaced levels closed with no relation, as no ticket was placed under them (review 2918 F2). Absent before it. */
  unrelated?: string[];
  /** The issues a live binding holds, taken by the team's Linear owner through inbound, which leave the migration (review 2955 F2, A1). Absent before it. */
  taken?: string[];
  /** D-9222: the issues whose write the executor gave up on; the shapes are the wire's (`MigrationView`), written once there. */
  failed?: NonNullable<MigrationView['report']>['failed'];
  /** A failure of the hierarchy itself: its word, the object and when. */
  failure?: NonNullable<MigrationView['report']>['failure'];
  /** P8: the proof of a maybe-sent create, ONE record per binding, by binding id, persisted before the binding is requeued so a
   *  restart holds `write-uncertain`, and kept across the probes of other objects (the executor's writer). */
  cutoverProbes?: Record<string, { object: string; bindingId: number; word: string; requeuedAt: number }>;
  rateLimited?: boolean;
  reread?: NonNullable<MigrationView['report']>['reread'];
  /** Final review F5b: the moved issues Put back gave up on (Linear refused the restore for good and the read still shows the moved value). */
  putBackFailed?: NonNullable<MigrationView['report']>['putBackFailed'];
  /** How many bounded re-reads were tried, by identifier (a rate refusal counts), so a restart keeps each issue's count. */
  rereadTries?: Record<string, number>;
}
export const EMPTY_MIGRATION_REPORT = (): MigrationReport => ({ skipped: [], waiting: [], movedSince: [], milestonesLeft: [] });
export interface MigrationRow {
  id: number; workspaceId: string; teamKey: string; project: string | null; state: MigrationState; map: MapBody | null;
  itemId: number | null; reportItemId: number | null; createdAt: number; updatedAt: number; appliedAt: number | null;
  putBackAt: number | null; report: MigrationReport | null; putBackAskedAt: number | null; reportDoneAt: number | null;
  /** D-9221 (P3): who started it; NULL (a row from before the column) reads as the operator's. */
  startedBy: MigrationStarter | null;
}
/** A `linear_migration_moves` row as stored (`before` and `after` parsed): `kind` is `issue`, or the binding kind of an object the
 *  migration created (`before` null, `subject` `<kind>:<localId>`). */
export interface MoveRowStored {
  id: number; migrationId: number; subject: string; kind: 'issue' | 'programme' | 'epic' | 'checkpoint'; linearId: string | null;
  identifier: string | null; before: IssueSnapshot | null; after: Record<string, unknown>; appliedAt: number | null; revertedAt: number | null;
}
const migrationOf = (r: Raw): MigrationRow => ({
  ...(r as unknown as MigrationRow), map: json<MapBody | null>(r.map, null), report: json<MigrationReport | null>(r.report, null),
});
const moveOf = (r: Raw): MoveRowStored => ({
  ...(r as unknown as MoveRowStored), before: json<IssueSnapshot | null>(r.before, null), after: json<Record<string, unknown>>(r.after, {}),
});
export function migrationById(db: DatabaseSync, id: number): MigrationRow | null {
  const r = db.prepare('SELECT * FROM linear_migrations WHERE id = ?').get(id) as Raw | undefined;
  return r === undefined ? null : migrationOf(r);
}
/** Every migration, newest first (one row per team migration: a small table). */
export function migrationsOf(db: DatabaseSync): MigrationRow[] {
  return (db.prepare('SELECT * FROM linear_migrations ORDER BY id DESC').all() as Raw[]).map(migrationOf);
}
/** A new migration of one team, `proposing`. */
export function insertMigration(db: DatabaseSync, m: { workspaceId: string; teamKey: string; project: string; now: number; startedBy?: MigrationStarter | null }): number {
  const res = db.prepare(
    "INSERT INTO linear_migrations (workspaceId, teamKey, project, state, createdAt, updatedAt, startedBy) VALUES (?, ?, ?, 'proposing', ?, ?, ?)",
  ).run(m.workspaceId, m.teamKey, m.project, m.now, m.now, m.startedBy ?? null);
  return Number(res.lastInsertRowid);
}
const MIGRATION_PATCH = ['state', 'map', 'itemId', 'reportItemId', 'appliedAt', 'putBackAt', 'report', 'putBackAskedAt', 'reportDoneAt'] as const;
export type MigrationPatch = Partial<{
  state: MigrationState; map: MapBody | null; itemId: number | null; reportItemId: number | null; appliedAt: number | null;
  putBackAt: number | null; report: MigrationReport | null; putBackAskedAt: number | null; reportDoneAt: number | null;
}>;
/** THE one writer of a migration row's columns: the patch lands only while the row's state is one of `from` (a guard, so two
 *  acts never both move one row), and `updatedAt` moves with it. False: the row is not in any of those states. Opens no
 *  transaction of its own; a single statement is atomic. */
export function setMigration(db: DatabaseSync, id: number, from: readonly MigrationState[], patch: MigrationPatch, now: number): boolean {
  const cols = MIGRATION_PATCH.filter((c) => patch[c] !== undefined);
  const args = cols.map((c) => (c === 'map' || c === 'report') ? (patch[c] === null ? null : JSON.stringify(patch[c])) : patch[c] as string | number | null);
  const res = db.prepare(
    `UPDATE linear_migrations SET ${[...cols.map((c) => `${c} = ?`), 'updatedAt = ?'].join(', ')} WHERE id = ? AND state IN (${from.map(() => '?').join(', ')})`,
  ).run(...args, now, id, ...from);
  return Number(res.changes) > 0;
}
/** A move row, written BEFORE its write; a second insert of one subject keeps the first (the unique index): the row as it stands. */
export function insertMove(
  db: DatabaseSync,
  m: { migrationId: number; subject: string; kind: MoveRowStored['kind']; linearId: string | null; identifier: string | null; before: IssueSnapshot | null; after: Record<string, unknown> },
): MoveRowStored {
  db.prepare(
    'INSERT INTO linear_migration_moves (migrationId, subject, kind, linearId, identifier, before, after) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
  ).run(m.migrationId, m.subject, m.kind, m.linearId, m.identifier, m.before === null ? null : JSON.stringify(m.before), JSON.stringify(m.after));
  return moveOf(db.prepare('SELECT * FROM linear_migration_moves WHERE migrationId = ? AND subject = ?').get(m.migrationId, m.subject) as Raw);
}
export function movesOf(db: DatabaseSync, migrationId: number): MoveRowStored[] {
  return (db.prepare('SELECT * FROM linear_migration_moves WHERE migrationId = ? ORDER BY id').all(migrationId) as Raw[]).map(moveOf);
}
/** A move's later facts: its Linear id (a created object's, from its binding), its after (a re-measured one), when it was applied,
 *  when it was put back. A field not named stays. `retire` sets a skipped issue's row aside (its subject gains `:skipped:<id>`), so
 *  a follow-up map can write a fresh row for the issue under the unique index. */
export function setMove(db: DatabaseSync, id: number, p: Partial<{ linearId: string; after: Record<string, unknown>; appliedAt: number; revertedAt: number; retire: true }>): void {
  if (p.retire === true) db.prepare("UPDATE linear_migration_moves SET subject = subject || ':skipped:' || id WHERE id = ? AND appliedAt IS NULL AND subject NOT LIKE '%:skipped:%'").run(id);
  if (p.linearId !== undefined) db.prepare('UPDATE linear_migration_moves SET linearId = ? WHERE id = ?').run(p.linearId, id);
  if (p.after !== undefined) db.prepare('UPDATE linear_migration_moves SET after = ? WHERE id = ?').run(JSON.stringify(p.after), id);
  if (p.appliedAt !== undefined) db.prepare('UPDATE linear_migration_moves SET appliedAt = ? WHERE id = ? AND appliedAt IS NULL').run(p.appliedAt, id);
  if (p.revertedAt !== undefined) db.prepare('UPDATE linear_migration_moves SET revertedAt = ? WHERE id = ? AND revertedAt IS NULL').run(p.revertedAt, id);
}

/** The adoption was asked of an issue a live binding already holds (review 2918 F1): one issue never gets a second ticket or a
 *  second binding, so nothing is written and the caller skips it. */
export class IssueHeldError extends Error {
  constructor(readonly identifier: string) { super(`plan store: ${identifier} is held by a live binding`); }
}
/** Task 7.3's adoption of an existing open issue as a ticket (D-8186; D-8796: inside the caller's transaction, with its move
 *  row): a `plan_tickets` row (the key and kind the map gives, the issue's title and body fitted to the ticket bounds, the epic's
 *  project, `source` `plan` for a leaf and `inbound` for an upkeep entry, `started` when the issue's state type is `started`,
 *  else `open`) and a binding already `bound` to the issue with the adopted fingerprint, so the next pass of the key sends one
 *  absolute update and never creates a second issue (`adoptIssueBindingInTx`, the inbound path's). The key is marked due.
 *  An issue a live binding already holds is refused with `IssueHeldError`, before any write (review 2918 F1). Opens no transaction. */
export function adoptIssueAsTicketInTx(
  db: DatabaseSync,
  a: { issue: IssueSnapshot & { linearId: string; identifier: string }; programme: string | null; epicId: number; checkpointId: number | null; key: string; kind: TicketKind; source: 'plan' | 'inbound'; mask?: (text: string) => string },
  binding: { workspaceId: string; teamKey: string },
  now: number,
): number {
  if (issueBound(db, binding.workspaceId, { id: a.issue.linearId, identifier: a.issue.identifier })) throw new IssueHeldError(a.issue.identifier);
  const e = epicById(db, a.epicId);
  if (e === null) throw new Error(`plan store: no epic ${a.epicId} to adopt ${a.issue.identifier} into`);
  const mask = a.mask ?? ((x: string) => x);
  const fit = fitInboundText(mask(a.issue.title), mask(a.issue.description));
  const state: TicketState = a.issue.state === 'started' ? 'started' : 'open';
  const res = db.prepare(
    'INSERT INTO plan_tickets (program, project, epicId, checkpointId, key, kind, title, body, source, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(a.programme, e.project, a.epicId, a.checkpointId, a.key, a.kind, fit.title, fit.body ?? '', a.source, state);
  const ticketId = Number(res.lastInsertRowid);
  adoptIssueBindingInTx(db, ticketId, binding.workspaceId, binding.teamKey, a.issue.linearId, a.issue.identifier, now);
  markSyncDueInTx(db, dueKeyOf(e), now);
  return ticketId;
}
/** The structure a map declares for one programme (D-8186, §10.1; D-8796): its plan rows, a new `paused` row for a backlog
 *  programme, and one move row per object the plan sync will create for it (`before` null, no Linear id yet), all in ONE
 *  transaction, so put back finds every created object in the move record. The key is marked due (the sync creates the
 *  objects). `by` is the plan's author for `planBy`. Answers the move rows written. */
export function declareMapStructure(
  db: DatabaseSync, migrationId: number, program: string, changes: PlanChanges, by: string, now: number, newRow: { home: string; title: string; state: 'paused' } | null,
): MoveRowStored[] {
  return tx(db, () => {
    applyPlanChangesInTx(db, program, changes, by, now, newRow);
    const rowid = programmeRowId(db, program);
    const subjects: { subject: string; kind: MoveRowStored['kind'] }[] = [];
    if (rowid !== null && !(db.prepare("SELECT 1 FROM linear_bindings WHERE localKind = 'programme' AND localId = ?").get(rowid))) {
      subjects.push({ subject: `programme:${rowid}`, kind: 'programme' });
    }
    for (const e of changes.epics.insert) {
      const id = epicIdByKey(db, program, e.project, e.key);
      if (id !== null) subjects.push({ subject: `epic:${id}`, kind: 'epic' });
    }
    for (const c of changes.checkpoints.insert) {
      const epicId = epicIdByKey(db, program, '', c.epicKey);
      const id = epicId === null ? null : checkpointIdByKey(db, epicId, c.key);
      if (id !== null) subjects.push({ subject: `checkpoint:${id}`, kind: 'checkpoint' });
    }
    return subjects.map((x) => insertMove(db, { migrationId, ...x, linearId: null, identifier: null, before: null, after: { created: true, key: program } }));
  });
}
/** D-8796 (condition 1): the objects an `approved` or `applying` migration still writes through the sync, as
 *  `<bindingKind>:<localId>`: a created object's move row names its own, an adopted issue's names its ticket (`after.ticketId`). */
export function migratingLocals(db: DatabaseSync): Set<string> {
  const rows = db.prepare(
    "SELECT mv.subject AS subject, mv.after AS after FROM linear_migration_moves mv JOIN linear_migrations m ON m.id = mv.migrationId "
    + "WHERE m.state IN ('approved', 'applying') AND mv.appliedAt IS NULL",
  ).all() as Raw[];
  const out = new Set<string>();
  for (const r of rows) {
    const subject = r.subject as string;
    if (!subject.startsWith('issue:')) { out.add(subject); continue; }
    const t = json<Record<string, unknown>>(r.after, {})['ticketId'];
    if (typeof t === 'number') out.add(`ticket:${t}`);
  }
  return out;
}
/** Every programme of the team's migration made plan-required on apply (§4.3): a new run there names its ticket. */
export function setPlanRequired(db: DatabaseSync, programs: readonly string[]): void {
  for (const p of programs) db.prepare('UPDATE programs SET planRequired = 1 WHERE slug = ?').run(p);
}
/** Put back's ccrc half (D-8186, Task 7.4): the epics, checkpoints and tickets the migration made are dropped with the reason
 *  "put back" and `putBackAt` set, in ONE transaction; the sync's snapshot leaves out every record with `putBackAt` set
 *  (`withoutPutBack`), so it emits nothing for them. A record already put back is left. Each touched epic's key is marked due. */
type PutBackIds = { epics: readonly number[]; checkpoints: readonly number[]; tickets: readonly number[] };
export function dropPutBackInTx(db: DatabaseSync, ids: PutBackIds, now: number): void {
  const why = 'put back';
  for (const id of ids.tickets) db.prepare("UPDATE plan_tickets SET state = 'dropped', droppedWhy = ?, putBackAt = ? WHERE id = ? AND putBackAt IS NULL").run(why, now, id);
  for (const id of ids.checkpoints) db.prepare("UPDATE plan_checkpoints SET state = 'dropped', droppedWhy = ?, putBackAt = ? WHERE id = ? AND putBackAt IS NULL").run(why, now, id);
  for (const id of ids.epics) db.prepare("UPDATE plan_epics SET state = 'dropped', droppedWhy = ?, putBackAt = ? WHERE id = ? AND putBackAt IS NULL").run(why, now, id);
  const keys = new Set<string>();
  for (const id of ids.epics) { const e = epicById(db, id); if (e !== null) keys.add(dueKeyOf(e)); }
  for (const id of ids.tickets) { const t = ticketById(db, id); const e = t === null ? null : epicById(db, t.epicId); if (e !== null) keys.add(dueKeyOf(e)); }
  for (const k of keys) markSyncDueInTx(db, k, now);
}
export function dropPutBack(db: DatabaseSync, ids: PutBackIds, now: number): void { tx(db, () => dropPutBackInTx(db, ids, now)); }
/** A binding set aside (review 2892 F5): its state `retired`, its row and ids kept; it holds its issue for no reader. */
export function retireBindingInTx(db: DatabaseSync, id: number): void {
  db.prepare("UPDATE linear_bindings SET state = 'retired' WHERE id = ?").run(id);
}
/** An adopted issue that changed between its adoption and its write, set aside in ONE transaction (review 2892 F5, design §10.3
 *  step 5): its ticket dropped "put back" (the sync never writes over the person's change), its binding retired (so the issue
 *  reaches the team's Linear owner as inbound), and its move row set aside (so a follow-up map can move it). Nothing is deleted. */
export function setAsideAdopted(db: DatabaseSync, a: { moveId: number; ticketId: number | null; bindingId: number | null }, now: number): void {
  tx(db, () => setAsideAdoptedInTx(db, a, now));
}
/** The set-aside's writes inside the caller's transaction (`tx` does not nest): the executor's give-up lists the failure in the
 *  same transaction, so a crash leaves both or neither (D-9222). Opens no transaction. */
export function setAsideAdoptedInTx(db: DatabaseSync, a: { moveId: number; ticketId: number | null; bindingId: number | null }, now: number): void {
  if (a.ticketId !== null) dropPutBackInTx(db, { epics: [], checkpoints: [], tickets: [a.ticketId] }, now);
  if (a.bindingId !== null) retireBindingInTx(db, a.bindingId);
  setMove(db, a.moveId, { retire: true });
}

// ── A pull request's automatic ticket (D-9206, D-9208) ─────────────────────────────────────────────────────────────────

/** `fileFleetTicket`'s answer: the row and the ticket it made, or why nothing was written. */
export type FleetFileResult = { ok: true; rowId: number; ticketId: number } | { ok: false; refused: FleetFileRefusal };

/** File a pull request's ticket in ONE transaction: the unique key, the programme's end, the epic's state and the epic's project
 *  are re-checked inside it (the decider read them earlier), the row (`lastPhase` `open`) and the `started` fleet ticket are
 *  inserted, a `planned` epic becomes `active`, an upkeep home gets the Upkeep epic, and the epic's due key is marked. A refusal
 *  writes nothing. The project check answers `ticket-workspace-mismatch` (the plan verbs' word for a ticket that would sit in
 *  another Linear workspace) although it measures no workspace: it refuses an epic whose project changed since the decision, a
 *  defence in depth for any caller; the lane's own workspace measurement happens at its filing seam, not here. */
export function fileFleetTicket(db: DatabaseSync, s: Extract<FleetTicketStep, { kind: 'file' }>, now: number): FleetFileResult {
  return tx(db, (): FleetFileResult => {
    if (db.prepare('SELECT 1 FROM fleet_pr_tickets WHERE project = ? AND pr = ?').get(s.project, s.pr) !== undefined) return { ok: false, refused: 'exists' };
    let program: string | null = null;
    let epicId: number;
    if (s.home.kind === 'epic') {
      if (programmeEnded(db, s.home.program)) return { ok: false, refused: 'plan-closed' };
      const e = epicById(db, s.home.epicId);
      if (e === null || e.program !== s.home.program || (e.state !== 'planned' && e.state !== 'active')) return { ok: false, refused: 'epic-not-live' };
      // D-9206: a separate defence on the epic's project identity, never a workspace measurement (the lane measures the workspaces
      // and files in one synchronous span): an epic moved to another project since the decision is not filed into.
      if (e.project !== s.home.epicProject) return { ok: false, refused: 'ticket-workspace-mismatch' };
      program = s.home.program;
      epicId = e.id;
      if (e.state === 'planned') db.prepare("UPDATE plan_epics SET state = 'active', openedAt = ? WHERE id = ?").run(now, e.id);
    } else {
      epicId = ensureUpkeepEpicInTx(db, s.project, now);
    }
    const rowId = Number(db.prepare(
      "INSERT INTO fleet_pr_tickets (project, pr, ticketId, author, sessionId, lastPhase, observedAt) VALUES (?, ?, NULL, ?, ?, 'open', ?)",
    ).run(s.project, s.pr, s.author, s.sessionId, now).lastInsertRowid);
    const ticketId = Number(db.prepare(
      "INSERT INTO plan_tickets (program, project, epicId, checkpointId, key, kind, title, body, source, state, runId) VALUES (?, ?, ?, NULL, ?, 'work', ?, ?, 'fleet', 'started', NULL)",
    ).run(program, s.project, epicId, fleetTicketKey(rowId), s.title, s.body).lastInsertRowid);
    db.prepare('UPDATE fleet_pr_tickets SET ticketId = ? WHERE id = ?').run(ticketId, rowId);
    const e = epicById(db, epicId);
    if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
    return { ok: true, rowId, ticketId };
  });
}

/** Record what the lane saw of a row's pull request: its phase and when, and the time of a re-read when one is given
 *  (`null` leaves the stored one). `changed` is false only when no such row exists. */
export function observeFleetPr(db: DatabaseSync, rowId: number, phase: 'open' | 'merged' | 'closed', rereadAt: number | null, now: number): { changed: boolean } {
  const res = db.prepare('UPDATE fleet_pr_tickets SET lastPhase = ?, observedAt = ?, rereadAt = COALESCE(?, rereadAt) WHERE id = ?').run(phase, now, rereadAt, rowId);
  return { changed: Number(res.changes) > 0 };
}

/** THE writer of a fleet ticket's end: a `started` ticket becomes `done` (`doneAt`, `{pr}` evidence) or `dropped` (`closed
 *  unmerged`), its row is stamped settled, its epic settles and its due key is marked, in one transaction. Any other state
 *  of the ticket changes nothing. */
export function settleFleetTicket(db: DatabaseSync, rowId: number, to: 'done' | 'dropped', now: number): { changed: boolean } {
  return tx(db, () => {
    const row = db.prepare('SELECT project, pr, ticketId FROM fleet_pr_tickets WHERE id = ?').get(rowId) as { project: string; pr: number; ticketId: number | null } | undefined;
    if (row === undefined || row.ticketId === null) return { changed: false };
    const t = ticketById(db, row.ticketId);
    if (t === null || t.state !== 'started') return { changed: false };
    if (to === 'done') {
      db.prepare("UPDATE plan_tickets SET state = 'done', doneAt = ?, doneEvidence = ? WHERE id = ?").run(now, JSON.stringify({ pr: row.pr }), t.id);
    } else {
      db.prepare("UPDATE plan_tickets SET state = 'dropped', droppedWhy = 'closed unmerged' WHERE id = ?").run(t.id);
    }
    db.prepare('UPDATE fleet_pr_tickets SET settledAt = ? WHERE id = ?').run(now, rowId);
    const e = epicById(db, t.epicId);
    if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
    // D-9206: fleet tickets alone never close an epic; `epicIsDone` (L1), which every writer's `settleEpicInTx` asks, decides it.
    settleEpicInTx(db, t.epicId, now);
    return { changed: true };
  });
}

/** The unsettled rows, each with its ticket's state. */
export function fleetPrRows(db: DatabaseSync): FleetRow[] {
  return db.prepare(
    `SELECT f.id AS id, f.project AS project, f.pr AS pr, t.state AS ticketState, f.lastPhase AS lastPhase, f.rereadAt AS rereadAt, f.settledAt AS settledAt
       FROM fleet_pr_tickets f JOIN plan_tickets t ON t.id = f.ticketId WHERE f.settledAt IS NULL ORDER BY f.id`,
  ).all() as unknown as FleetRow[];
}

/** The pull request each of these tickets stands for (a ticket that is no fleet ticket is absent). */
export function fleetPrOfTicket(db: DatabaseSync, ticketIds: number[]): Record<number, { project: string; pr: number }> {
  const out: Record<number, { project: string; pr: number }> = {};
  if (ticketIds.length === 0) return out;
  const rows = db.prepare(`SELECT ticketId, project, pr FROM fleet_pr_tickets WHERE ticketId IN (${ticketIds.map(() => '?').join(',')})`)
    .all(...ticketIds) as unknown as { ticketId: number; project: string; pr: number }[];
  for (const r of rows) out[r.ticketId] = { project: r.project, pr: r.pr };
  return out;
}

// ── A closed review's note on its run's ticket (D-9208) ───────────────────────────────────────────────────────────────────

/** A review run that closed `done` at or after `since`, whose reviewed run holds a ticket, and that has no note yet: oldest first,
 *  at most `limit`. `round` counts the reviewed run's review runs up to this one; `doneMail` is this review run's newest
 *  `review-done` mail body (its first line carries the tip the close route verified), or null when none stands. */
export function reviewsAwaitingNote(db: DatabaseSync, since: number, limit: number): ReviewAwaitingNote[] {
  const rows = db.prepare(
    `SELECT r.id AS reviewRunId, r.reviews AS workRunId, w.ticketId AS ticketId,
            (SELECT COUNT(*) FROM runs q WHERE q.kind = 'review' AND q.reviews = r.reviews AND q.id <= r.id) AS round,
            (SELECT m.body FROM mail m WHERE m.runId = r.id AND m.subject = ? ORDER BY m.id DESC LIMIT 1) AS doneMail
       FROM runs r JOIN runs w ON w.id = r.reviews
      WHERE r.kind = 'review' AND r.state = 'done' AND r.closedAt >= ? AND w.ticketId IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM plan_ticket_notes n WHERE n.reviewRunId = r.id)
      ORDER BY r.id LIMIT ?`,
  ).all(REVIEW_DONE_SUBJECT, since, limit) as unknown as ReviewAwaitingNote[];
  return rows.map((r) => ({ ...r, doneMail: r.doneMail ?? null }));
}
export interface ReviewAwaitingNote { reviewRunId: number; workRunId: number; ticketId: number; round: number; doneMail: string | null }

/** THE writer of a queued note: one row per review run (a second queue of the same run changes nothing), and the ticket's epic's
 *  due key marked in the same transaction so the sync sends it. */
export function queueReviewNote(db: DatabaseSync, n: { ticketId: number; reviewRunId: number; body: string }, now: number): { changed: boolean } {
  return tx(db, () => {
    const res = db.prepare(
      'INSERT INTO plan_ticket_notes (ticketId, reviewRunId, body, queuedAt) VALUES (?, ?, ?, ?) ON CONFLICT(reviewRunId) DO NOTHING',
    ).run(n.ticketId, n.reviewRunId, n.body, now);
    if (Number(res.changes) === 0) return { changed: false };
    const t = ticketById(db, n.ticketId);
    const e = t === null ? null : epicById(db, t.epicId);
    if (e !== null) markSyncDueInTx(db, dueKeyOf(e), now);
    return { changed: true };
  });
}

/** The notes neither sent nor given up, per ticket, oldest first (a ticket with none is absent). */
export function unsentNotesOf(db: DatabaseSync, ticketIds: number[]): Record<number, { id: number; body: string }[]> {
  const out: Record<number, { id: number; body: string }[]> = {};
  if (ticketIds.length === 0) return out;
  const rows = db.prepare(`SELECT id, ticketId, body FROM plan_ticket_notes WHERE sentAt IS NULL AND givenUpAt IS NULL AND ticketId IN (${ticketIds.map(() => '?').join(',')}) ORDER BY id`)
    .all(...ticketIds) as unknown as { id: number; ticketId: number; body: string }[];
  for (const r of rows) (out[r.ticketId] ??= []).push({ id: r.id, body: r.body });
  return out;
}

/** THE writer of a note's `sentAt`; `changed` is false for a note already sent or absent. */
export function markNoteSent(db: DatabaseSync, id: number, now: number): { changed: boolean } {
  const res = db.prepare('UPDATE plan_ticket_notes SET sentAt = ? WHERE id = ? AND sentAt IS NULL').run(now, id);
  return { changed: Number(res.changes) > 0 };
}

/** THE writer of a note's give-up (a word Linear refused it with): recorded once, never over a sent note. `changed` is false for
 *  a note already sent, already given up or absent. It never touches the ticket's binding. */
export function markNoteGivenUp(db: DatabaseSync, id: number, word: string, now: number): { changed: boolean } {
  const res = db.prepare('UPDATE plan_ticket_notes SET givenUpWord = ?, givenUpAt = ? WHERE id = ? AND sentAt IS NULL AND givenUpAt IS NULL').run(word, now, id);
  return { changed: Number(res.changes) > 0 };
}

/** The epic of the ticket held by the programme's newest (highest id) work run that holds one; null when none does. */
export function newestRunEpicOf(db: DatabaseSync, program: string): number | null {
  const r = db.prepare(
    `SELECT t.epicId AS epicId FROM runs r JOIN plan_tickets t ON t.id = r.ticketId
      WHERE r.program = ? AND r.kind = 'work' AND r.ticketId IS NOT NULL ORDER BY r.id DESC LIMIT 1`,
  ).get(program) as { epicId: number } | undefined;
  return r === undefined ? null : r.epicId;
}

/** Every session id that a run not yet terminal is bound to. */
export function sessionsWithOpenRun(db: DatabaseSync): Set<string> {
  const rows = db.prepare(
    `SELECT DISTINCT sessionId FROM runs WHERE sessionId IS NOT NULL AND state NOT IN (${TERMINAL_RUN_STATES.map(() => '?').join(',')})`,
  ).all(...TERMINAL_RUN_STATES) as unknown as { sessionId: string }[];
  return new Set(rows.map((r) => r.sessionId));
}

/** Every session id a `work` run that holds or held a ticket is bound to, whatever the run's state (D-9206): a run that ended
 *  `failed` before its pull request reached the landing line leaves its session showing the pull request, and that work
 *  already has its ticket, so the fleet lane files no second one for it. */
export function sessionsOfTicketedRuns(db: DatabaseSync): Set<string> {
  const rows = db.prepare(
    "SELECT DISTINCT sessionId FROM runs WHERE sessionId IS NOT NULL AND kind = 'work' AND ticketId IS NOT NULL",
  ).all() as unknown as { sessionId: string }[];
  return new Set(rows.map((r) => r.sessionId));
}

// ── The port ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const PORT_FUNCTIONS = {
  fileFleetTicket, observeFleetPr, settleFleetTicket, fleetPrRows, fleetPrOfTicket, reviewsAwaitingNote, queueReviewNote, unsentNotesOf, markNoteSent, markNoteGivenUp, newestRunEpicOf, sessionsWithOpenRun, sessionsOfTicketedRuns,
  planOf, phasesOf, writePhaseRef, planEndOf, programmeEnded, mayStartProgramme, planOwnerOf, planOwnerless, applyPlanChanges, closePlan, settleEpicInTx, markCheckpointMet, insertTicket, updateTicket,
  doneFactsOf, ticketOfRun, markTicketDone,
  ticketById, ticketByKey, epicOfRun, attachTicketInTx, onRunAdvancedInTx, bindingOf, ensurePending, markBound, markFailed, requeueFailed,
  bindingsOf, markSyncDue, markSyncDueInTx, dueSyncs, clearSyncDue, deferSync, heldSyncUntil, hierarchySettingsOf, setHierarchySettings, autoTicketSetting, setAutoTicketDefault, seedAutoTicketSetting,
  hierarchyProjectsOf, setLinearOwnerForAll, latestProgrammeCoordinator, coordinatorIdsOf, programmeRowId, openOperatorActs,
  managedTeams, issueBound, driftMarkOf, setDriftMark, driftCursorsOf, setDriftCursor, graceBindingsOf, lastDriftEventOf, recordDrift, driftRestoresOf, lastDriftCommentAt, markDriftCommented, driftEventsOf,
  setDriftSince, setDriftItem, upsertInbound, inboundOf, setInboundState, retireInboundInTx, retireInbound, inboundByState, inboundWaiting, streaksOf, setStreak,
  settledProbes, addSettledProbe, clearSettledProbes, bindingByLinearId, bindingsInWorkspace, dueKeyOfBinding, managedSince,
  upkeepEpicOf, upkeepPlanOf, ensureUpkeepEpicInTx, inboundTicketInTx, adoptIssueBindingInTx, moveTicketToProgrammeInTx, inboundByIdentifier, handedInboundByIdentifier,
  upkeepTicketByIdentifier, setInboundNote, inboundNoteOf, clearInboundNote, placeInboundInUpkeep, takeInboundIntoEpic, takeUpkeepTicket, boundLinearIdsOf, finishedLeftIdsOf, settleFinishedLeft, upkeepProjectsOf, inTransaction,
  migrationById, migrationsOf, insertMigration, setMigration, insertMove, movesOf, setMove, adoptIssueAsTicketInTx, declareMapStructure,
  rolloutSetting, setRolloutChoice, adoptRolloutPilot, recordRolloutSummaryInTx, recordRolloutCompleteInTx, teamSharesOf, writeTeamShare,
  setPlanRequired, dropPutBack, migratingLocals, setAsideAdopted, setAsideAdoptedInTx,
};
type Bound<F> = F extends (db: DatabaseSync, ...a: infer A) => infer R ? (...a: A) => R : never;
type PortShape = { [K in keyof typeof PORT_FUNCTIONS]: Bound<(typeof PORT_FUNCTIONS)[K]> };
/** Every function above, bound to one handle without the `db` argument: what the routes and the sync hold instead of it. */
export interface PlanStorePort extends PortShape {}

export function planStorePort(db: DatabaseSync): PlanStorePort {
  const port: Record<string, unknown> = {};
  for (const [name, fn] of Object.entries(PORT_FUNCTIONS)) {
    port[name] = (...a: unknown[]) => (fn as (...x: unknown[]) => unknown)(db, ...a);
  }
  return port as unknown as PlanStorePort;
}
