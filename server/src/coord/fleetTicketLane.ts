/**
 * L4 delivery lane (context Coordination, D-9206, D-9208): files and settles a Linear ticket for a pull request that no run
 * owns. Once a pass it gathers the facts through its ports (the workspace sessions' pull requests, the landing line, the
 * linking and hierarchy state, the plan store's rows), asks the one decider, `fleetTicketPolicy.ts#fleetTicketSteps` (L1),
 * and acts each step through the plan store's writers. It decides nothing itself.
 * It reads GitHub only through `ccd pr-state --pr`, behind `ccdCan(…, 'prStatePr')`, at most `FLEET_READS_PER_PASS` rows a
 * pass (the titles of new run-less entries first, then the creation times of the sessions' new pull requests, then re-reads);
 * a call that did not run is `unmeasured` and retried.
 */
import type { FleetState } from '../fleetstate.js';
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import { readPrStatePrRow, type PrStatePrRow } from '../prstate.js';
import type { PrState } from '../../../shared/api.js';
import type { HierarchyState } from '../../../shared/plan.js';
import { LANDING_ENTRY_TERMINAL } from '../../../shared/landingLine.js';
import type { RunCcd } from './ports.js';
import type { CoordStore } from './store.js';
import type { PlanStorePort } from './planStore.js';
import {
  autoTicketFor, fleetTicketSteps, rereadOutcome, reviewNoteBody, reviewedTipOf,
  type FleetHomeRead, type FleetLanding, type FleetProject, type FleetSight, type FleetTicketFacts,
} from './fleetTicketPolicy.js';

/** How many per-pull-request rows one pass reads from GitHub. */
export const FLEET_READS_PER_PASS = 5;
/** How many closed reviews one pass queues a note for. */
export const REVIEW_NOTES_PER_PASS = 10;

export interface FleetTicketLaneDeps {
  plan: PlanStorePort;
  coord: Pick<CoordStore, 'readLanding' | 'linkingOf' | 'programmeOf'>;
  sessions: () => { id: string; project: string; branch: string | null; pr: PrState | null }[];
  runCcd: RunCcd;
  fleetState?: FleetState;
  projectState: (p: { teamKey: string | null; workspaceId: string | null }) => Promise<HierarchyState>;
  privateTrackerKeys: readonly string[];
  now: () => number;
  warn: (line: string) => void;
}

/** What one read of a pull request's row came to: an answer, or nothing (the cap is absent, the call did not run or failed). */
type Read = PrStatePrRow | { kind: 'none' };

/** What one row read answered for a pull request with no row yet. */
type Got = { phase: 'open' | 'merged' | 'closed'; title: string | null; branch: string | null; createdAt: number | null };
/** The lane's memory of what its title reads answered, so a project that waits (unmanaged) does not spend the budget each pass. */
const titles = new WeakMap<object, Map<string, Got>>();
const said = new WeakMap<object, { unreadable: boolean }>();

const keyOf = (project: string, pr: number): string => `${project}\u0000${pr}`;
const phaseOf = (p: PrState['phase']): FleetSight['phase'] => (p === 'open' || p === 'draft' ? 'open' : p === 'merged' || p === 'closed' ? p : 'unmeasured');

function warnItem(d: FleetTicketLaneDeps, what: string, err: unknown): void {
  d.warn(`ccrc-server: fleet tickets: ${what} failed (${err instanceof Error ? err.message.slice(0, 120) : 'unknown'})`);
}

export async function fleetTicketPass(d: FleetTicketLaneDeps, memory: object = d): Promise<void> {
  const flag = said.get(memory) ?? { unreadable: false };
  said.set(memory, flag);
  const setting = d.plan.autoTicketSetting();
  if ('unreadable' in setting) {
    if (!flag.unreadable) { flag.unreadable = true; d.warn('ccrc-server: fleet tickets: the automatic-ticket setting is unreadable; nothing is filed'); }
    return;
  }
  flag.unreadable = false;
  // Two guarded parts: a throw in the fleet part's reads does not stop the notes, and the notes' throw does not stop it.
  try { await fleetPart(d, memory, setting); } catch (err) { warnItem(d, 'the pull-request part', err); }
  queueReviewNotes(d, setting.since);
}

type ReadSetting = Exclude<ReturnType<PlanStorePort['autoTicketSetting']>, { unreadable: unknown }>;

async function fleetPart(d: FleetTicketLaneDeps, memory: object, setting: ReadSetting): Promise<void> {
  const cache = titles.get(memory) ?? new Map<string, Got>();
  const kept = new Map<string, Got>(); // this pass's cache: only the live new entries
  const now = d.now();
  let budget = FLEET_READS_PER_PASS;
  const canRead = ccdCan(d.fleetState, 'prStatePr');
  const readPr = async (project: string, pr: number): Promise<Read> => {
    if (!canRead || budget <= 0) return { kind: 'none' };
    budget--;
    try {
      const res = await d.runCcd(CCD_ARGV.prStatePr(project, pr));
      if (res.ran === false) { budget = 0; return { kind: 'none' }; } // the link is down: no further read this pass
      if (!res.ok) return { kind: 'none' };
      return readPrStatePrRow(res.stdout, pr);
    } catch (err) { warnItem(d, `reading ${project} #${pr}`, err); return { kind: 'none' }; }
  };

  const rows = d.plan.fleetPrRows();
  // A session an open run is bound to, or one a ticketed work run was ever bound to (D-9206), files nothing: its work has a run.
  const runSessions = new Set([...d.plan.sessionsWithOpenRun(), ...d.plan.sessionsOfTicketedRuns()]);
  // Projects: every project row with a team key, with its decided switch and its team's migration state.
  const projects: FleetProject[] = [];
  for (const row of d.plan.hierarchyProjectsOf()) {
    if (row.teamKey === null) continue;
    try {
      const linking = d.coord.linkingOf(row.project);
      const state = await d.projectState({ teamKey: row.teamKey, workspaceId: row.workspaceId ?? null });
      projects.push({
        project: row.project, teamKey: row.teamKey, mode: linking.mode,
        slug: linking.measured.state === 'measured' ? linking.measured.slug : null,
        on: autoTicketFor(row, setting.value), managed: state === 'migrated' ? 'yes' : state === 'unmeasured' ? 'unmeasured' : 'no',
      });
    } catch (err) { warnItem(d, `the state of ${row.project}`, err); }
  }

  const sights: FleetSight[] = [];
  const landing: FleetLanding[] = [];
  const landingUnread: string[] = [];
  const have = new Set(rows.map((r) => keyOf(r.project, r.pr)));
  const wanted = new Set(rows.map((r) => r.project));
  const newEntries: { project: string; entry: { pr: number; setBy: string; pinnedAt: number } }[] = [];
  for (const p of projects) {
    if (!p.on && !wanted.has(p.project)) continue;
    try {
      const read = d.coord.readLanding(p.project);
      if (!read.ok) { landingUnread.push(p.project); continue; }
      for (const e of read.facts.entries) {
        landing.push({ project: e.project, pr: e.pr, runId: e.runId, state: e.state });
        if (e.runId === null && !LANDING_ENTRY_TERMINAL[e.state] && !have.has(keyOf(e.project, e.pr))) {
          newEntries.push({ project: e.project, entry: { pr: e.pr, setBy: e.setBy, pinnedAt: e.pinnedAt } });
        }
      }
    } catch (err) { landingUnread.push(p.project); warnItem(d, `the landing line of ${p.project}`, err); }
  }
  const isOn = (project: string): boolean => projects.find((p) => p.project === project)?.on === true;
  /** The read of a pull request with no row yet: kept from an earlier pass or this one while still needed, else one read from
   *  the shared budget. A row answer is kept whatever it carried (a missing creation time does not change on a re-read). */
  const gotOf = async (project: string, pr: number): Promise<Got | null> => {
    const k = keyOf(project, pr);
    let got = kept.get(k) ?? cache.get(k) ?? null;
    if (got === null && isOn(project)) {
      const read = await readPr(project, pr);
      if (read.kind === 'row') got = { phase: read.phase, title: read.title, branch: read.branch, createdAt: read.createdAt };
    }
    if (got !== null) kept.set(k, got);
    return got;
  };
  // The run-less landing entries read first; then the sessions' pull requests share what is left of the budget.
  for (const n of newEntries) {
    const got = await gotOf(n.project, n.entry.pr);
    // D-9206: with no read the sight is unmeasured and waits; with one, its phase is the read's (a merged one files nothing).
    sights.push({
      project: n.project, pr: n.entry.pr, source: 'landing', author: n.entry.setBy, sessionId: null, title: got?.title ?? null,
      branch: got?.branch ?? null, read: got === null ? 'unmeasured' : 'measured', phase: got?.phase ?? 'open', firstSeenAt: n.entry.pinnedAt,
    });
  }
  const runOwned = new Set(landing.filter((l) => l.runId !== null).map((l) => keyOf(l.project, l.pr)));
  for (const s of d.sessions()) {
    if (s.pr === null || s.pr.number === null || runSessions.has(s.id)) continue;
    const k = keyOf(s.project, s.pr.number);
    const phase = phaseOf(s.pr.phase);
    // D-9208: a session sight files only with its pull request's GitHub creation time, so one opened before the setting
    // began never files. Only a sight that could file spends a read; the rest (a row, a run's, a line unread, not open) do not.
    const couldFile = phase === 'open' && !have.has(k) && !runOwned.has(k) && !landingUnread.includes(s.project);
    const got = couldFile ? await gotOf(s.project, s.pr.number) : null;
    const createdAt = got?.createdAt ?? null;
    sights.push({
      project: s.project, pr: s.pr.number, source: 'session', author: s.id, sessionId: s.id, title: s.pr.title, branch: s.branch,
      read: createdAt === null ? 'unmeasured' : 'measured', phase, firstSeenAt: createdAt ?? now,
    });
  }
  titles.set(memory, kept);

  const homes: Record<string, FleetHomeRead> = {};
  for (const author of new Set(sights.map((s) => s.author))) {
    try {
      const prog = d.coord.programmeOf(author, null);
      if (prog === null) { homes[author] = null; continue; }
      const epics = d.plan.planOf(prog.slug).epics.map((e) => ({ id: e.id, state: e.state }));
      const newest = d.plan.newestRunEpicOf(prog.slug);
      homes[author] = {
        program: prog.slug, ended: d.plan.programmeEnded(prog.slug),
        newestRunEpic: newest === null ? null : epics.find((e) => e.id === newest) ?? null, liveEpics: epics,
      };
    } catch (err) { homes[author] = { unreadable: true }; warnItem(d, `the home of ${author}`, err); }
  }

  const facts: FleetTicketFacts = {
    now, since: setting.since, sights, landing, landingUnread, projects, homes, rows, privateTrackerKeys: [...d.privateTrackerKeys],
  };
  for (const step of fleetTicketSteps(facts)) {
    try {
      if (step.kind === 'file') { d.plan.fileFleetTicket(step, now); continue; } // a refusal is decided again next pass
      if (step.kind === 'observe') { d.plan.observeFleetPr(step.rowId, step.phase, null, now); continue; }
      if (step.kind === 'settle') { d.plan.settleFleetTicket(step.rowId, step.to, now); continue; }
      const row = rows.find((r) => r.id === step.rowId);
      if (row === undefined) continue; // a step names a row of this pass's facts; never a guessed phase
      const read = await readPr(step.project, step.pr);
      const out = rereadOutcome(read.kind === 'row' || read.kind === 'absent' ? read : { kind: 'unmeasured' }, row, now);
      if (out.kind === 'observe') d.plan.observeFleetPr(step.rowId, out.phase, out.rereadAt, now);
    } catch (err) { warnItem(d, `a ${step.kind} step`, err); }
  }
}

/** D-9208: a review that closed `done` leaves one note on its run's ticket. These are NOT gated by the on/off setting: Off
 *  stops filing new pull-request tickets only, and a run's ticket (which exists whatever the switch) still hears of its review.
 *  An unreadable setting returned before, so no note is queued then either (its `since` is the bound). */
function queueReviewNotes(d: FleetTicketLaneDeps, since: number): void {
  let awaiting: ReturnType<PlanStorePort['reviewsAwaitingNote']> = [];
  try { awaiting = d.plan.reviewsAwaitingNote(since, REVIEW_NOTES_PER_PASS); } catch (err) { warnItem(d, 'reading the reviews awaiting a note', err); }
  const now = d.now();
  for (const n of awaiting) {
    try {
      d.plan.queueReviewNote({ ticketId: n.ticketId, reviewRunId: n.reviewRunId, body: reviewNoteBody(n.round, reviewedTipOf(n.doneMail)) }, now);
    } catch (err) { warnItem(d, `the note of review ${n.reviewRunId}`, err); }
  }
}

/** The lane the watcher's `fleetTickets` row ticks; its memory lives as long as the lane. */
export function fleetTicketLaneFor(deps: FleetTicketLaneDeps): { tick(): Promise<void> } {
  const memory = {};
  return { tick: () => fleetTicketPass(deps, memory) };
}
