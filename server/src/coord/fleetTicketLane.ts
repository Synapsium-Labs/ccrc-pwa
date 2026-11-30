/**
 * L4 delivery lane (context Coordination, D-9206, D-9208): files and settles a Linear ticket for a pull request that no run
 * owns. Once a pass it gathers the facts through its ports (the workspace sessions' pull requests, the landing line, the
 * linking and hierarchy state, the plan store's rows), asks the one decider, `fleetTicketPolicy.ts#fleetTicketSteps` (L1),
 * and acts each step through the plan store's writers. It decides nothing itself.
 * It reads GitHub only through `ccd pr-state --pr`, behind `ccdCan(…, 'prStatePr')`, at most `FLEET_READS_PER_PASS` rows a
 * pass (the new run-less entries first, then re-reads); a call that did not run is `unmeasured` and retried. A session's
 * pull request spends no read: its creation time comes with the `pr` sweep's own `--project` row (D-9208).
 */
import type { FleetState } from '../fleetstate.js';
import { CCD_ARGV, ccdCan } from '../ccdargv.js';
import { readPrStatePrRow, type PrStatePrRow } from '../prstate.js';
import type { PrState } from '../../../shared/api.js';
import { LANDING_ENTRY_TERMINAL } from '../../../shared/landingLine.js';
import type { RunCcd } from './ports.js';
import type { CoordStore } from './store.js';
import type { PlanStorePort } from './planStore.js';
import type { TeamRoutes } from '../linear/route.js';
import { hierarchyStateOfRow } from '../linear/migrationPolicy.js';
import {
  autoTicketFor, fleetProjectAtFiling, fleetReadFresh, fleetWorkspaceOf, fleetTicketSteps, rereadOutcome, reviewNoteBody, reviewedTipOf,
  type FleetHomeRead, type FleetLanding, type FleetProject, type FleetProjectMeasure, type FleetSight, type FleetTicketFacts,
} from './fleetTicketPolicy.js';

/** How many per-pull-request rows one pass reads from GitHub. */
export const FLEET_READS_PER_PASS = 5;
/** How many closed reviews one pass queues a note for. */
export const REVIEW_NOTES_PER_PASS = 10;

export interface FleetTicketLaneDeps {
  plan: PlanStorePort;
  coord: Pick<CoordStore, 'readLanding' | 'linkingOf' | 'programmeOf'>;
  /** `createdAt`: the bound pull request's creation time from the sweep's row (`boundPrCreatedAt`), null when unread. */
  sessions: () => { id: string; project: string; branch: string | null; pr: PrState | null; createdAt: number | null }[];
  runCcd: RunCcd;
  fleetState?: FleetState;
  /** The Linear store's team routes (null when the store cannot be listed), read twice a pass (D-9206): first, the reading a
   *  project's link is compared over; again after the last per-pull-request read, for the workspaces and the teams' migration
   *  states the filing span decides on. */
  teamRoutes: () => Promise<TeamRoutes | null>;
  privateTrackerKeys: readonly string[];
  now: () => number;
  warn: (line: string) => void;
}

/** What one read of a pull request's row came to: an answer, or nothing (the cap is absent, the call did not run or failed). */
type Read = PrStatePrRow | { kind: 'none' };

/** What one row read answered for a pull request with no row yet, and when (`fleetReadFresh` rules how long it stands). */
type Got = { phase: 'open' | 'merged' | 'closed'; title: string | null; branch: string | null; readAt: number };
/** The lane's memory of what its title reads answered, so a project that waits (unmanaged) does not spend the budget each pass
 *  while the read is fresh (`fleetReadFresh`, D-9206). */
const titles = new WeakMap<object, Map<string, Got>>();
const said = new WeakMap<object, { unreadable: boolean }>();

const keyOf = (project: string, pr: number): string => `${project}\u0000${pr}`;

/** D-9206: each project's resolved Linear workspace over one routes reading (`fleetWorkspaceOf`), null where its team key or the
 *  routes leave it unknown. Synchronous: the lane asks it in the filing span, over the routes read just before it. */
function workspacesOf(rows: ReturnType<PlanStorePort['hierarchyProjectsOf']>, routes: TeamRoutes | null): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const row of rows) out.set(row.project, fleetWorkspaceOf(routes, { teamKey: row.teamKey, workspaceId: row.workspaceId ?? null }));
  return out;
}
/** The landing lines of the named projects, synchronous; a line that cannot be read puts its project in `landingUnread`, never a
 *  bare skip. The lane reads them at the start (the projects On then, and any with a fleet row), for the new run-less entries it
 *  reads from GitHub, and again in the filing span (every project On under the setting read in the span, and any with a fleet
 *  row), for the facts the decision uses (D-9206): an entry bound to a run since is run-owned then, and a line unreadable then
 *  waits its project. */
function readLandings(
  d: FleetTicketLaneDeps, projects: Iterable<string>,
): { landing: FleetLanding[]; landingUnread: string[]; runLess: { project: string; entry: { pr: number; setBy: string; pinnedAt: number } }[] } {
  const landing: FleetLanding[] = [];
  const landingUnread: string[] = [];
  const runLess: { project: string; entry: { pr: number; setBy: string; pinnedAt: number } }[] = [];
  for (const project of new Set(projects)) {
    try {
      const read = d.coord.readLanding(project);
      if (!read.ok) { landingUnread.push(project); continue; }
      for (const e of read.facts.entries) {
        landing.push({ project: e.project, pr: e.pr, runId: e.runId, state: e.state });
        if (e.runId === null && !LANDING_ENTRY_TERMINAL[e.state]) runLess.push({ project: e.project, entry: { pr: e.pr, setBy: e.setBy, pinnedAt: e.pinnedAt } });
      }
    } catch (err) { landingUnread.push(project); warnItem(d, `the landing line of ${project}`, err); }
  }
  return { landing, landingUnread, runLess };
}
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
  let routes: TeamRoutes | null = null;
  try { routes = await d.teamRoutes(); } catch (err) { warnItem(d, 'reading the Linear store', err); }
  // Projects: every project row with a team key, with its link and its switch as read now; the switch gates this pass's reads
  // only. Every filing fact, the team's migration state included, is read again after the pass's last awaited read (below,
  // D-9206).
  const projectsRead: (FleetProjectMeasure & { on: boolean })[] = [];
  for (const row of d.plan.hierarchyProjectsOf()) {
    if (row.teamKey === null) continue;
    projectsRead.push({
      project: row.project, teamKey: row.teamKey, workspacePin: row.workspaceId ?? null,
      on: autoTicketFor({ teamKey: row.teamKey, autoTickets: row.autoTickets ?? 'default' }, setting.value),
    });
  }

  const sights: FleetSight[] = [];
  const have = new Set(rows.map((r) => keyOf(r.project, r.pr)));
  const wanted = new Set(rows.map((r) => r.project));
  // The new run-less entries this pass reads; the landing facts the decision uses are read again in the filing span (below).
  const startRead = projectsRead.filter((p) => p.on || wanted.has(p.project)).map((p) => p.project);
  const newEntries = readLandings(d, startRead).runLess.filter((n) => !have.has(keyOf(n.project, n.entry.pr)));
  for (const n of newEntries) {
    const k = keyOf(n.project, n.entry.pr);
    // D-9206: a cached read stands only while `fleetReadFresh` (L1) says so; a stale one is read again within the budget.
    const cached = cache.get(k) ?? null;
    let got = cached !== null && fleetReadFresh(cached.readAt, now) ? cached : null;
    if (got === null) {
      const read = projectsRead.find((p) => p.project === n.project)?.on === true ? await readPr(n.project, n.entry.pr) : { kind: 'none' as const };
      if (read.kind === 'row') got = { phase: read.phase, title: read.title, branch: read.branch, readAt: now };
    }
    if (got !== null) kept.set(k, got);
    // D-9206: with no read the sight is unmeasured and waits; with one, its phase is the read's (a merged one files nothing).
    sights.push({
      project: n.project, pr: n.entry.pr, source: 'landing', author: n.entry.setBy, sessionId: null, title: got?.title ?? null,
      branch: got?.branch ?? null, read: got === null ? 'unmeasured' : 'measured', phase: got?.phase ?? 'open', firstSeenAt: n.entry.pinnedAt,
    });
  }
  titles.set(memory, kept);

  // D-9206 (review 4478 F2): the routes are read again after the last per-pull-request read, by the same read as the pass's
  // first, so the store is read twice a pass. It is the pass's last await before the filing span.
  let routesNow: TeamRoutes | null = null;
  try { routesNow = await d.teamRoutes(); } catch (err) { warnItem(d, 'reading the Linear store again', err); }

  // D-9206 (reviews 4467 F2, 4478, 4489): the filing span. From here to the last filing nothing awaits. Read again now: the
  // setting, the linking rows (team key, pin, override, and the owner facts), the team migrations and the linkings. Each
  // project's team migration state is measured here by production's decision (`hierarchyStateOfRow`, what
  // `LinearMigration#stateOfProject` answers) over those rows and migrations and the routes read just above, and its filing
  // facts are decided on them and on both routes readings (`fleetProjectAtFiling`: `on` again from the setting and override
  // read now; a link other than the one read at the start, team keys compared as stored, or routes that resolve the project
  // elsewhere now or cannot be read now, waits a pass). Then the landing lines of exactly the projects On under that setting
  // and of any with a fleet row (an entry bound to a run since is run-owned; an unreadable line waits its project), the
  // sessions with an open or a ticketed run (whose pull requests file nothing) and the sessions. The programmes and epics the
  // home reads are read now and their workspaces resolved over the routes read now, and the filing is written in the same
  // synchronous span. The freshness boundary: the local inputs (migration and owner facts included) are fresh as of this
  // span; the routes are fresh as of the read just above it; nothing here is atomic with Linear itself.
  const settingNow = d.plan.autoTicketSetting();
  const rowsNow = d.plan.hierarchyProjectsOf();
  const migrationsNow = d.plan.migrationsOf();
  const workspaceOf = workspacesOf(rowsNow, routesNow);
  const projects: FleetProject[] = [];
  for (const m of projectsRead) {
    try {
      const row = rowsNow.find((r) => r.project === m.project);
      const link = { teamKey: row?.teamKey ?? null, workspaceId: row?.workspaceId ?? null };
      const linking = d.coord.linkingOf(m.project);
      projects.push(fleetProjectAtFiling(m, {
        row: row === undefined ? null : { ...link, autoTickets: row.autoTickets ?? 'default' },
        mode: linking.mode, slug: linking.measured.state === 'measured' ? linking.measured.slug : null,
        state: hierarchyStateOfRow(link, rowsNow, migrationsNow, routesNow).state,
      }, 'unreadable' in settingNow ? 'unreadable' : settingNow.value, { measuredOn: routes, now: routesNow }));
    } catch (err) { warnItem(d, `the state of ${m.project}`, err); }
  }
  const { landing, landingUnread } = readLandings(d, [...projects.filter((p) => p.on).map((p) => p.project), ...wanted]);
  // A session an open run is bound to, or one a ticketed work run was ever bound to (D-9206), files nothing: its work has a run.
  const runSessions = new Set([...d.plan.sessionsWithOpenRun(), ...d.plan.sessionsOfTicketedRuns()]);
  for (const s of d.sessions()) {
    if (s.pr === null || s.pr.number === null || runSessions.has(s.id)) continue;
    const phase = phaseOf(s.pr.phase);
    // D-9208: a session sight is measured by the sweep's own checked read with its pull request's GitHub creation time,
    // which is its first sight, so one opened before the setting began never files; with no time it waits.
    const measured = phase !== 'unmeasured' && s.createdAt !== null;
    sights.push({
      project: s.project, pr: s.pr.number, source: 'session', author: s.id, sessionId: s.id, title: s.pr.title, branch: s.branch,
      read: measured ? 'measured' : 'unmeasured', phase, firstSeenAt: s.createdAt ?? now,
    });
  }

  const homes: Record<string, FleetHomeRead> = {};
  for (const author of new Set(sights.map((s) => s.author))) {
    try {
      const prog = d.coord.programmeOf(author, null);
      if (prog === null) { homes[author] = null; continue; }
      const epics = d.plan.planOf(prog.slug).epics.map((e) => ({ id: e.id, state: e.state, project: e.project, workspaceId: workspaceOf.get(e.project) ?? null }));
      const newest = d.plan.newestRunEpicOf(prog.slug);
      homes[author] = {
        program: prog.slug, ended: d.plan.programmeEnded(prog.slug),
        newestRunEpic: newest === null ? null : epics.find((e) => e.id === newest) ?? null, liveEpics: epics,
      };
    } catch (err) { homes[author] = { unreadable: true }; warnItem(d, `the home of ${author}`, err); }
  }

  const facts: FleetTicketFacts = {
    now, since: 'unreadable' in settingNow ? setting.since : settingNow.since, sights, landing, landingUnread, projects, homes, rows, privateTrackerKeys: [...d.privateTrackerKeys],
  };
  const steps = fleetTicketSteps(facts);
  // The decision's writes, in the synchronous span above (D-9206): no await before the last of them.
  for (const step of steps) {
    try {
      if (step.kind === 'file') { d.plan.fileFleetTicket(step, now); continue; } // a refusal is decided again next pass
      if (step.kind === 'observe') { d.plan.observeFleetPr(step.rowId, step.phase, null, now); continue; }
      if (step.kind === 'settle') d.plan.settleFleetTicket(step.rowId, step.to, now);
    } catch (err) { warnItem(d, `a ${step.kind} step`, err); }
  }
  // The re-reads of rows already filed, which await, come after every filing.
  for (const step of steps) {
    if (step.kind !== 'reread') continue;
    try {
      if (!rows.some((r) => r.id === step.rowId)) continue; // a step names a row of this pass's facts; never a guessed one
      const read = await readPr(step.project, step.pr);
      const out = rereadOutcome(read.kind === 'row' || read.kind === 'absent' ? read : { kind: 'unmeasured' }, now);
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
