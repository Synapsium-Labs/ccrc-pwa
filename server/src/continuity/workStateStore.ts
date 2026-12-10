// L3 adapter, context C3 (continuity): `work_state_entries`, a session's work state as append-only entries (collaboration
// spec 2026-12-01 §3; plan `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`, Task 2). ONE WRITER:
// `appendWorkStateEntry`, the only INSERT into the table in the tree. ONE READER: `workStateEntriesOf`, keyed on session,
// incarnation and run (`runId IS ?`, so NULL matches NULL only). Nothing here decides or folds: the fold is the L1
// `workState.ts` (Task 3). `phaseOf` is the one exported follow-up read, and keeps a failed read apart from "no phase".
// Never a throw: every answer is a union.
import type { DatabaseSync } from 'node:sqlite';
import { isWorkStatePhase, type WorkStatePhase } from '../../../shared/work-state.js';

/** One entry as stored: only the fields the call set are non-null. `tried` and `artifacts` are what the call added. */
export interface WorkStateEntryRow {
  sessionId: string;
  incarnation: string;
  runId: number | null;
  at: number;
  goal: string | null;
  phase: WorkStatePhase | null;
  reason: string | null;
  tried: { what: string; why: string }[] | null;
  artifacts: { label: string; ref: string }[] | null;
}
/** An entry read back: the row plus its id; a field that did not narrow reads null. */
export interface WorkStateEntry extends WorkStateEntryRow { id: number }

export type WorkStateAppend = { readonly ok: true; readonly id: number } | { readonly ok: false; readonly detail: string };
export type WorkStateEntriesRead =
  | { readonly ok: true; readonly entries: WorkStateEntry[]; readonly unreadable: number }
  | { readonly ok: false; readonly detail: string };
export type PhaseOfRead = { readonly ok: true; readonly phase: WorkStatePhase | null } | { readonly ok: false };

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The table's one writer. */
export function appendWorkStateEntry(db: DatabaseSync, row: WorkStateEntryRow): WorkStateAppend {
  try {
    const r = db.prepare(
      'INSERT INTO work_state_entries (sessionId, incarnation, runId, at, goal, phase, reason, tried, artifacts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      row.sessionId, row.incarnation, row.runId, row.at, row.goal, row.phase, row.reason,
      row.tried === null ? null : JSON.stringify(row.tried), row.artifacts === null ? null : JSON.stringify(row.artifacts),
    );
    return { ok: true, id: Number(r.lastInsertRowid) };
  } catch (e) {
    return { ok: false, detail: `work_state_entries write failed: ${msg(e)}` };
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function pairs<A extends string, B extends string>(raw: unknown, a: A, b: B): ({ [K in A | B]: string }[]) | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string') return undefined;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return undefined; }
  if (!Array.isArray(v)) return undefined;
  const out: { [K in A | B]: string }[] = [];
  for (const x of v) {
    if (!isObj(x) || typeof x[a] !== 'string' || typeof x[b] !== 'string') return undefined;
    out.push({ [a]: x[a], [b]: x[b] } as { [K in A | B]: string });
  }
  return out;
}

/** The entries of one key, oldest first. A field that does not narrow reads null and its entry counts in `unreadable`. */
export function workStateEntriesOf(db: DatabaseSync, sessionId: string, incarnation: string, runId: number | null): WorkStateEntriesRead {
  try {
    const rows = db.prepare(
      'SELECT id, sessionId, incarnation, runId, at, goal, phase, reason, tried, artifacts FROM work_state_entries '
      + 'WHERE sessionId = ? AND incarnation = ? AND runId IS ? ORDER BY id ASC',
    ).all(sessionId, incarnation, runId) as Record<string, unknown>[];
    let unreadable = 0;
    const entries = rows.map((r): WorkStateEntry => {
      let bad = false;
      const str = (v: unknown): string | null => {
        if (v === null || v === undefined) return null;
        if (typeof v === 'string') return v;
        bad = true; return null;
      };
      let phase: WorkStatePhase | null = null;
      if (r.phase !== null && r.phase !== undefined) { if (isWorkStatePhase(r.phase)) phase = r.phase; else bad = true; }
      const tried = pairs(r.tried, 'what', 'why');
      const artifacts = pairs(r.artifacts, 'label', 'ref');
      if (tried === undefined || artifacts === undefined) bad = true;
      const goal = str(r.goal);
      const reason = str(r.reason);
      if (bad) unreadable++;
      return {
        id: Number(r.id), sessionId: String(r.sessionId), incarnation: String(r.incarnation),
        runId: r.runId === null ? null : Number(r.runId), at: Number(r.at), goal, phase, reason,
        tried: tried ?? null, artifacts: artifacts ?? null,
      };
    });
    return { ok: true, entries, unreadable };
  } catch (e) {
    return { ok: false, detail: `work_state_entries read failed: ${msg(e)}` };
  }
}

/** The phase of the newest incarnation that wrote for this run (a run binds one worker): the newest entry whose phase reads.
 *  A minimal scan; the full fold is `workStateOf` (Task 3). `{ ok: false }` when the read fails, never "no phase". */
export function phaseOf(db: DatabaseSync, sessionId: string, runId: number | null): PhaseOfRead {
  try {
    const head = db.prepare(
      'SELECT incarnation FROM work_state_entries WHERE sessionId = ? AND runId IS ? ORDER BY id DESC LIMIT 1',
    ).get(sessionId, runId) as { incarnation: string } | undefined;
    if (head === undefined) return { ok: true, phase: null };
    const read = workStateEntriesOf(db, sessionId, head.incarnation, runId);
    if (!read.ok) return { ok: false };
    for (let i = read.entries.length - 1; i >= 0; i--) {
      const p = read.entries[i]!.phase;
      if (p !== null) return { ok: true, phase: p };
    }
    return { ok: true, phase: null };
  } catch {
    return { ok: false };
  }
}
