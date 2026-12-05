// THE TURN-END REPORT'S ACT (collaboration section 2, spec 2026-12-01 sections 2.2 and 2.5; plan
// `docs/superpowers/plans/2026-12-05-overlord-collab-turn-end-report.md`, Task 5). Ring L4, context Coordination, beside
// `rundefsTx.ts#queueStallNotice`, whose shape it mirrors: ONE `tx` holds every read of the facts, the verdict
// (`turnReport.ts`, L1), the observation row and the mail, so a throw withdraws all of them. The L1 file decides; this file
// reads, runs it and writes what it said.
//
// - D-9417: every fact read sits in its own try; a read that throws or answers not-ok is `'unmeasured'` in the facts, and the
//   verdict answers `quiet` there, never `send`.
// - D-9420: the next step is the worker's own `thread` note keyed to the run, read through `liveNotes(worker)`. On `main` a
//   worker cannot write a run-keyed note (`noteKeys.ts` asks the caller to claim the run), so the line stays empty until
//   section 3 widens the key; the read stays so it appears when it can. A read that fails is `null`: the body omits the line.
//   The coordinator's own note on the run is never read (the read is keyed on the worker).
// - D-9423: the superseding write keys on the run, not the run and the worker (`CoordStore.supersedeTurnReports`).
// - Every observation is a `run_events` row, which the programme story and `childStaleActivity` read as the stall watch's
//   already are. The shadow row's detail is `turn-report-shadow:<stopAt>`, the live one's `turn-report:<stopAt>`; either one
//   makes the verdict `observed` (C2).
// - The reply's text is written into the mail body and nowhere else (C3): not an observation detail, not a log line.
import type { ChildMark } from '../../../shared/api.js';
import { TURN_REPORT_LANE } from '../../../shared/lane-arm.js';
import { laneArmRowViewOf } from './laneArm.js';
import { currentFor } from './questions.js';
import { incarnationOfMark } from './runWire.js';
import { insertSystemMailTx } from './rundefsTx.js';
import { stallReactivation, type TurnMarkRead } from './stall.js';
import type { CoordStore, RunRow, StallObservation } from './store.js';
import { tx } from './tx.js';
import {
  turnReportAskOpen, turnReportBody, turnReportMailFloor, turnReportVerdict,
  type TurnReportBinding, type TurnReportFacts, type TurnReportVerdict,
} from './turnReport.js';

export interface TurnReportActInput {
  /** The narrowed turn-end report (`hookReportOf`); its text is read here for the mail body and nowhere else. */
  readonly report: TurnReportFacts['report'];
  readonly workerId: string;
  /** The worker's registry mark: it builds the worker's incarnation for the binding read and is no other fact. */
  readonly mark: ChildMark;
  readonly marker: TurnMarkRead;
  readonly at: number;
}

export interface TurnReportActed {
  readonly verdict: TurnReportVerdict;
  /** The observation row's answer on a `send` or `shadow` verdict, else null. A door writes its shadow feed line only on `recorded`. */
  readonly observation: StallObservation | null;
  /** The mail a recorded `send` queued, else null. */
  readonly mail: { readonly mailId: number; readonly deliveryId: number } | null;
  readonly runId: number | null;
  /** The run's `claimedBy` as this act read it (the recipient of a send, the one a shadow line names), else null. */
  readonly coordinatorId: string | null;
}

/** Runs `read`; a throw is `'unmeasured'` (D-9417). */
function measured<T>(read: () => T | 'unmeasured'): T | 'unmeasured' {
  try { return read(); } catch { return 'unmeasured'; }
}

/** The binding: the one open run that binds the worker's incarnation, with the facts of it the verdict reads (and the row). */
function bindingOf(coord: CoordStore, workerId: string, mark: ChildMark): { binding: TurnReportBinding; row: RunRow | null } {
  const none = (kind: 'none' | 'ambiguous' | 'unmeasured'): { binding: TurnReportBinding; row: null } => ({ binding: { kind }, row: null });
  if (mark.kind === 'unreadable') return none('unmeasured');
  const open = coord.bindingsOf(workerId).worker({ incarnation: incarnationOfMark(coord, workerId, mark) });
  if (!open.ok) return none('unmeasured');
  if (open.siblings.length === 0) return none('none');
  if (open.siblings.length > 1) {
    console.warn(`ccrc-server: turn report: ${open.siblings.length} open runs bind worker ${workerId}: ${open.siblings.map((s) => s.id).join(',')}`);
    return none('ambiguous');
  }
  const id = open.siblings[0]!.id;
  const read = coord.run(id);
  if (!read.ok || read.run === null) return none('unmeasured');
  const row = read.run;
  const activation = stallReactivation(coord.runEvents(id));
  const assignedAt = activation.kind === 'unmeasured' ? 'unmeasured' as const
    : Math.max(row.dispatchedAt ?? 0, activation.kind === 'reactivated' ? activation.at : 0);
  return { binding: { kind: 'run', run: { id, state: row.state, claimedBy: row.claimedBy, kind: row.kind, assignedAt } }, row };
}

export function turnReportAct(coord: CoordStore, input: TurnReportActInput, mask: (s: string) => string): TurnReportActed {
  const { report, workerId, mark, marker, at } = input;
  return tx(coord.db, (): TurnReportActed => {
    const bound = measured((): { binding: TurnReportBinding; row: RunRow | null } => bindingOf(coord, workerId, mark));
    const binding: TurnReportBinding = bound === 'unmeasured' ? { kind: 'unmeasured' } : bound.binding;
    const row = bound === 'unmeasured' ? null : bound.row;
    const run = binding.kind === 'run' ? binding.run : null;
    const observed = run === null ? 'unmeasured' : measured(() => coord.runEvents(run.id).some((e) =>
      e.detail === `turn-report:${report.stopAt}` || e.detail === `turn-report-shadow:${report.stopAt}`));
    // The mail read's floor is the span's start, never before the run opened (`turnReportMailFloor`, review 5090 F1): with no
    // floor every Stop read the worker's whole mail history, twice, inside this transaction.
    const floor = run === null || row === null ? 'unmeasured' : turnReportMailFloor(report.sinceAt, run.assignedAt, row.openedAt);
    const mail = run === null || floor === 'unmeasured' ? 'unmeasured'
      : measured(() => { const m = coord.stallMailFor(workerId, [run.id], floor); return m.ok ? m.mail : 'unmeasured'; });
    // The question store's one sanctioned reader (`questions.ts#currentFor`; `heldAskFor` is outside it) reads the worker's
    // newest ask; whether its state stands open is the L1 file's (`turnReportAskOpen`).
    const openAsk = measured(() => {
      const a = currentFor(coord, [workerId], 'ask');
      return a.ok ? turnReportAskOpen(a.asks.get(workerId)?.state ?? null) : 'unmeasured';
    });
    const pendingTimer = measured(() => { const t = coord.pendingTimersOf(workerId); return t.ok ? t.rows.length > 0 : 'unmeasured'; });
    const lane = measured((): 'shadow' | 'live' | 'unmeasured' => {
      const read = coord.laneArmSetting(TURN_REPORT_LANE);
      return read.kind === 'unreadable' ? 'unmeasured' : laneArmRowViewOf(TURN_REPORT_LANE, read).live ? 'live' : 'shadow';
    });
    const verdict = turnReportVerdict({ report, workerId, binding, mail, observed, openAsk, pendingTimer, marker, lane });
    const quiet = { verdict, observation: null, mail: null, runId: run?.id ?? null, coordinatorId: run?.claimedBy ?? null } as const;
    if (run === null || row === null || verdict.act === 'quiet') return quiet;
    if (verdict.act === 'shadow') {
      return { ...quiet, observation: coord.insertObservation(run.id, `turn-report-shadow:${report.stopAt}`, at, { kind: 'active' }) };
    }
    const observation = coord.insertObservation(run.id, `turn-report:${report.stopAt}`, at, { kind: 'active' });
    // The verdict answers `send` only past `no-coordinator`, so `claimedBy` is set; the guard keeps the type honest.
    if (!observation.recorded || run.claimedBy === null) return { ...quiet, observation };
    // Read BEFORE the supersede: the still-queued older reports this send replaces, plus those superseded since the last
    // report that reached the coordinator (D-9423, F5).
    const superseded = coord.queuedTurnReports(run.id) + coord.turnReportsSupersededSince(run.id);
    // The next step: the worker's own live `thread` note keyed to this run (D-9420); a failed read omits the line.
    const notes = measured(() => { const n = coord.liveNotes(workerId); return n.ok ? n.notes : 'unmeasured'; });
    const note = notes === 'unmeasured' ? undefined
      : notes.find((n) => n.kind === 'thread' && n.key.kind === 'run' && n.key.id === run.id && n.next !== '');
    const body = turnReportBody({ runId: run.id, workerId, stopAt: report.stopAt, word: report.word, text: report.text,
      truncated: report.truncated, nextStep: note?.next ?? null, tools: report.tools, plumb: report.plumb,
      toolsCut: report.toolsCut, superseded }, mask);
    const q = insertSystemMailTx(coord, row, { fromId: 'operator', toId: run.claimedBy, runId: run.id, kind: body.kind,
      subject: body.subject, body: body.body });
    coord.supersedeTurnReports(run.id, q.mailId);
    return { verdict, observation, mail: { mailId: q.mailId, deliveryId: q.deliveryId }, runId: run.id, coordinatorId: run.claimedBy };
  });
}
