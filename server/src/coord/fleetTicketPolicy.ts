// The deciders of a pull request's automatic ticket (plan docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md,
// D-9205, D-9206, D-9208): ring L1 (pure: no fs, no db, no fastify, no clock), context Coordination. It decides; the lane
// gathers the facts and acts.
import type { LinkingMode } from '../../../shared/api.js';
import type { AutoTicketChoice, AutoTicketOverride, EpicState, HierarchyState, TicketState } from '../../../shared/plan.js';
import { publicTextVerdict, ticketRefOfBranch } from '../linking/policy.js';
import { measuredProjectTeam, type TeamRoutes } from '../linear/route.js';

/** Whether a project files a ticket for its pull requests: never without a team key, whatever the setting; else the
 *  project's override when it is not `default`, else the global choice (D-9205). */
export function autoTicketFor(
  project: { teamKey: string | null; autoTickets: AutoTicketOverride }, global: AutoTicketChoice,
): boolean {
  if (project.teamKey === null) return false;
  return autoTicketResolved(project.autoTickets, global) === 'on';
}

/** What a project's override resolves to (what `Default` shows in the console). */
export function autoTicketResolved(override: AutoTicketOverride, global: AutoTicketChoice): AutoTicketChoice {
  return override === 'default' ? global : override;
}

// ── Which pull request gets a ticket, where, and when it settles (D-9206, D-9208) ──────────────────────────────────────

export type FleetPrPhase = 'open' | 'merged' | 'closed';
/** A pull request ccrc sees this pass, from one source. `read` says whether the facts a ticket needs were read: `measured`
 *  means `title` and `branch` are what the read answered (null there is a read that carried none), `unmeasured` that no read
 *  answered this pass (no capability, the link down, the budget spent, a failed call), so null says nothing. Only a measured
 *  sight files; an unmeasured one waits for a later pass (D-9206). */
export interface FleetSight {
  project: string; pr: number; source: 'landing' | 'session'; author: string; // the setter, or the session id
  sessionId: string | null; title: string | null; branch: string | null; read: 'measured' | 'unmeasured';
  phase: FleetPrPhase | 'unmeasured'; firstSeenAt: number; // landing: pinnedAt; session: the pull request's createdAt (D-9208)
}
export interface FleetProject {
  project: string; teamKey: string | null; mode: LinkingMode; slug: string | null; // slug: the measured repo, or null
  on: boolean; // autoTicketFor's answer
  managed: 'yes' | 'no' | 'unmeasured'; // the team's newest migration is applied
  workspaceId: string | null; // the project's resolved Linear workspace; null when unmeasured (D-9206)
}
/** What the lane read of a project before the pass's awaited reads (D-9206): its link (the team key and the row's workspace
 *  pin), which the filing span compares with the link it reads. */
export interface FleetProjectMeasure {
  project: string; teamKey: string; workspacePin: string | null;
}
/** A project as read again in the filing span (D-9206): its linking row (null when the project has no row now), its linking,
 *  and its team's migration state measured in the span (`hierarchyStateOfRow`, production's decision, over the project rows,
 *  the migrations and the routes read for the span). */
export interface FleetProjectNow {
  row: { teamKey: string | null; workspaceId: string | null; autoTickets: AutoTicketOverride } | null;
  mode: LinkingMode; slug: string | null; state: HierarchyState;
}
/** A project row's resolved Linear workspace over one routes reading, by the plan routes' one resolver
 *  (`measuredProjectTeam`); null when its team key, the routes or the resolver leave it unknown (D-9206). */
export function fleetWorkspaceOf(routes: TeamRoutes | null, row: { teamKey: string | null; workspaceId: string | null }): string | null {
  if (row.teamKey === null) return null;
  const route = measuredProjectTeam(routes, { teamKey: row.teamKey, workspaceId: row.workspaceId });
  return route.kind === 'slot' ? route.slot.workspaceId : null;
}
/** A project's filing facts at the filing boundary (D-9206), from what was read before the pass's awaited reads and what is
 *  read again after them. `on` is decided again from the row and the setting read now (`unreadable`: nothing files).
 *  `managed` is the span's own measure (`now.state`, whose migration and owner facts are fresh as of the span and whose routes
 *  are as of the read just before it), and it and the workspace stand only while the row still names the link read at the
 *  start of the pass and the routes read after the last awaited read (`routes.now`) resolve that link to the same workspace
 *  as the first reading (`routes.measuredOn`). Otherwise (a team key changed or cleared, a pin moved, the team routed
 *  elsewhere, the routes unreadable or unresolved now) `managed` is `unmeasured` and the workspace null, so every home of the
 *  project waits a pass and the next pass reads again. Nothing here is atomic with Linear. */
export function fleetProjectAtFiling(
  m: FleetProjectMeasure, now: FleetProjectNow, global: AutoTicketChoice | 'unreadable',
  routes: { measuredOn: TeamRoutes | null; now: TeamRoutes | null },
): FleetProject {
  const row = now.row;
  const on = row !== null && global !== 'unreadable' && autoTicketFor({ teamKey: row.teamKey, autoTickets: row.autoTickets }, global);
  const linkStands = row !== null && row.teamKey === m.teamKey && row.workspaceId === m.workspacePin;
  const measuredIn = fleetWorkspaceOf(routes.measuredOn, { teamKey: m.teamKey, workspaceId: m.workspacePin });
  const workspaceId = linkStands ? fleetWorkspaceOf(routes.now, row) : null;
  const stands = workspaceId !== null && workspaceId === measuredIn;
  const managed: FleetProject['managed'] = now.state === 'migrated' ? 'yes' : now.state === 'unmeasured' ? 'unmeasured' : 'no';
  return {
    project: m.project, teamKey: row?.teamKey ?? null, mode: now.mode, slug: now.slug, on,
    managed: stands ? managed : 'unmeasured', workspaceId: stands ? workspaceId : null,
  };
}
/** A programme's epic as the home reads it, with its project's resolved Linear workspace (null when unmeasured, D-9206). */
export interface FleetEpic { id: number; state: EpicState; project: string; workspaceId: string | null }
/** Per author that is a programme's coordinator. */
export interface FleetHome {
  program: string; ended: boolean;
  newestRunEpic: FleetEpic | null; liveEpics: FleetEpic[];
}
export interface FleetRow {
  id: number; project: string; pr: number; ticketState: TicketState; lastPhase: FleetPrPhase;
  rereadAt: number | null; settledAt: number | null;
}
export interface FleetLanding { project: string; pr: number; runId: number | null; state: string }
/** An author's home as read: a programme it coordinates, `null` when it coordinates none, or `unreadable` when the read
 *  failed, which is never folded into `null` (that would file a coordinator's pull request into Upkeep, D-9206). */
export type FleetHomeRead = FleetHome | null | { unreadable: true };
export interface FleetTicketFacts {
  now: number; since: number; sights: FleetSight[]; landing: FleetLanding[]; landingUnread: string[]; // projects
  projects: FleetProject[]; homes: Record<string, FleetHomeRead>; rows: FleetRow[]; privateTrackerKeys: string[];
}
export type FleetTicketStep =
  | { kind: 'file'; project: string; pr: number; author: string; sessionId: string | null;
      // epicProject: the chosen epic's project as decided, which the store re-checks (an epic moved since is not filed into, D-9206)
      home: { kind: 'epic'; program: string; epicId: number; epicProject: string } | { kind: 'upkeep' }; title: string; body: string }
  | { kind: 'observe'; rowId: number; phase: FleetPrPhase }
  | { kind: 'settle'; rowId: number; to: 'done' | 'dropped' }
  | { kind: 'reread'; rowId: number; project: string; pr: number };

/** How long an unseen open row waits before the lane reads its pull request again. */
export const FLEET_REREAD_MS = 6 * 60 * 60 * 1000;
/** How long a read of a pull request with no row yet stays fresh enough to file from (D-9206). */
export const FLEET_READ_FRESH_MS = 10 * 60 * 1000;
/** Whether a read taken at `readAt` may still stand for its pull request at `now` (D-9206): a read kept while its filing
 *  waited is fresh for `FLEET_READ_FRESH_MS`; an older one says nothing of the phase now, so the lane reads it again (a
 *  sight with no fresh read is `unmeasured` and files nothing). */
export function fleetReadFresh(readAt: number, now: number): boolean {
  return now - readAt < FLEET_READ_FRESH_MS;
}

type FileStep = Extract<FleetTicketStep, { kind: 'file' }>;
const liveEpic = (e: { state: EpicState }): boolean => e.state === 'planned' || e.state === 'active';
const keyOf = (project: string, pr: number): string => `${project}\u0000${pr}`;

/** The home of a pull request filed by `author` into its project's Linear workspace `workspaceId`: the first, in this order,
 *  of the programme's newest-run epic when it is planned or active, its `active` epics by highest id, and its `planned` epics
 *  by lowest id (the next one, never a far future one that filing would activate, D-9206), that is in that workspace; Upkeep
 *  when there is no home, the programme ended or it has no live epic (the Upkeep epic is the project's own, so it never
 *  mismatches). A done or dropped epic is never chosen. It waits (no filing, never Upkeep) when the programme has live epics
 *  but none in that workspace, when the pull request's workspace is unmeasured, or when an epic met before a match has an
 *  unmeasured one: a ticket filed across workspaces is refused by every plan verb and stranded by the sync (D-9206). */
function homeOf(home: FleetHome | null | undefined, workspaceId: string | null): FileStep['home'] | { kind: 'wait' } {
  if (home === null || home === undefined || home.ended) return { kind: 'upkeep' };
  const order = [
    ...(home.newestRunEpic !== null && liveEpic(home.newestRunEpic) ? [home.newestRunEpic] : []),
    ...home.liveEpics.filter((e) => e.state === 'active').sort((a, b) => b.id - a.id),
    ...home.liveEpics.filter((e) => e.state === 'planned').sort((a, b) => a.id - b.id),
  ];
  if (order.length === 0) return { kind: 'upkeep' };
  if (workspaceId === null) return { kind: 'wait' };
  for (const e of order) {
    if (e.workspaceId === null) return { kind: 'wait' };
    if (e.workspaceId === workspaceId) return { kind: 'epic', program: home.program, epicId: e.id, epicProject: e.project };
  }
  return { kind: 'wait' };
}

function fileSteps(f: FleetTicketFacts): FileStep[] {
  const projects = new Map(f.projects.map((p) => [p.project, p]));
  const haveRow = new Set(f.rows.map((r) => keyOf(r.project, r.pr)));
  const runOwned = new Set(f.landing.filter((l) => l.runId !== null).map((l) => keyOf(l.project, l.pr)));
  const unread = new Set(f.landingUnread);
  const groups = new Map<string, FleetSight[]>();
  for (const s of f.sights) {
    const k = keyOf(s.project, s.pr);
    const g = groups.get(k);
    if (g) g.push(s); else groups.set(k, [s]);
  }
  const out: FileStep[] = [];
  for (const [k, group] of groups) {
    const first = group[0]!;
    const proj = projects.get(first.project);
    if (proj === undefined || !proj.on || haveRow.has(k) || runOwned.has(k)) continue;
    // An unread line cannot say whether a run owns the pull request: wait a pass rather than file a duplicate.
    if (unread.has(first.project)) continue;
    // D-9206: only a measured sight files; an unmeasured one's null title and branch say nothing, so it waits. In a private
    // project a landing sight with no branch counts as unmeasured too: the "branch names an issue" skip cannot run without it.
    const all = group.filter((s) => s.read === 'measured' && !(proj.mode === 'private' && s.source === 'landing' && s.branch === null));
    // D-9208: a pull request first seen before the setting began files nothing.
    if (!all.some((s) => s.phase === 'open' && s.firstSeenAt >= f.since)) continue;
    const ordered = [...all.filter((s) => s.source === 'landing'), ...all.filter((s) => s.source !== 'landing')];
    const branch = ordered.find((s) => s.branch !== null)?.branch ?? null;
    if (proj.mode === 'private' && branch !== null && ticketRefOfBranch(branch, proj.teamKey) !== null) continue;
    const author = ordered[0]!.author;
    const read = f.homes[author];
    if (read !== null && read !== undefined && 'unreadable' in read) continue; // the home is unknown: wait, never Upkeep
    const home = homeOf(read, proj.workspaceId);
    if (home.kind === 'wait') continue; // no epic of the programme in this workspace is known: wait, never Upkeep (D-9206)
    if (home.kind === 'upkeep' && proj.managed !== 'yes') continue; // 'unmeasured' waits a pass; 'no' files nothing (spec A6)
    const passes = (text: string): boolean => publicTextVerdict(text, proj.teamKey, proj.mode, f.privateTrackerKeys).ok;
    const rawTitle = ordered.find((s) => s.title !== null && s.title.trim() !== '')?.title ?? null;
    const title = rawTitle !== null && passes(rawTitle) ? rawTitle : `Pull request #${first.pr}`;
    // The link goes through the same public check as the title (D-9206): a slug that names a tracker id falls back to the number.
    const link = proj.slug === null ? null : `Pull request: https://github.com/${proj.slug}/pull/${first.pr}`;
    let body = link !== null && passes(link) ? link : `Pull request #${first.pr}`;
    if (home.kind === 'epic') {
      const line = `Programme: ${home.program}`;
      if (passes(line)) body += `\n${line}`;
    }
    out.push({
      kind: 'file', project: first.project, pr: first.pr, author,
      sessionId: ordered.find((s) => s.sessionId !== null)?.sessionId ?? null, home, title, body,
    });
  }
  return out.sort((a, b) => (a.project < b.project ? -1 : a.project > b.project ? 1 : a.pr - b.pr));
}

function rowStep(f: FleetTicketFacts, r: FleetRow, unread: ReadonlySet<string>): FleetTicketStep | null {
  const k = keyOf(r.project, r.pr);
  const entries = unread.has(r.project) ? [] : f.landing.filter((l) => keyOf(l.project, l.pr) === k);
  const reread = (): FleetTicketStep | null =>
    r.rereadAt === null || f.now - r.rereadAt > FLEET_REREAD_MS ? { kind: 'reread', rowId: r.id, project: r.project, pr: r.pr } : null;
  if (entries.some((l) => l.state === 'landed')) return { kind: 'settle', rowId: r.id, to: 'done' };
  if (entries.some((l) => l.state === 'closed')) return { kind: 'settle', rowId: r.id, to: 'dropped' };
  // D-9206: a withdrawn entry is no settle source; the row falls to the sight and lastPhase rules below.
  const seen = f.sights.filter((s) => keyOf(s.project, s.pr) === k && s.phase !== 'unmeasured');
  if (seen.some((s) => s.phase === 'merged')) return { kind: 'settle', rowId: r.id, to: 'done' };
  if (seen.some((s) => s.phase === 'closed')) return { kind: 'settle', rowId: r.id, to: 'dropped' };
  if (seen.length > 0) return r.lastPhase !== 'open' ? { kind: 'observe', rowId: r.id, phase: 'open' } : null;
  if (r.lastPhase === 'merged') return { kind: 'settle', rowId: r.id, to: 'done' };
  if (r.lastPhase === 'closed') return { kind: 'settle', rowId: r.id, to: 'dropped' };
  return reread();
}

/** The one decider of the fleet-ticket lane: what to file, observe, settle and read again, from the facts it gathered.
 *  Deterministic: files first, by project then pull request, then row steps by row id. Off never stops a settle. */
export function fleetTicketSteps(f: FleetTicketFacts): FleetTicketStep[] {
  const unread = new Set(f.landingUnread);
  const rows: FleetTicketStep[] = [];
  for (const r of [...f.rows].sort((a, b) => a.id - b.id)) {
    if (r.ticketState !== 'started') continue;
    const step = rowStep(f, r, unread);
    if (step !== null) rows.push(step);
  }
  return [...fileSteps(f), ...rows];
}

/** What one re-read of a row's pull request changes: a row answer records its phase; an absent one (GitHub says no such pull
 *  request) records `closed`, as the landing line reads absence (`landed.ts`), so the row settles `dropped` on the next pass
 *  instead of being read again for ever (D-9206); each stamps the re-read's time. An unmeasured read (or no read) changes
 *  nothing, so the row is read again next pass. */
export function rereadOutcome(
  read: { kind: 'row'; phase: FleetPrPhase } | { kind: 'absent' } | { kind: 'unmeasured' },
  now: number,
): { kind: 'observe'; phase: FleetPrPhase; rereadAt: number } | { kind: 'none' } {
  if (read.kind === 'row') return { kind: 'observe', phase: read.phase, rereadAt: now };
  if (read.kind === 'absent') return { kind: 'observe', phase: 'closed', rereadAt: now };
  return { kind: 'none' };
}

// ── A closed review's one comment on its run's ticket (D-9208) ─────────────────────────────────────────────────────────

/** The tip a review read, from its `review-done` mail: the first line is JSON whose `reviewedTip` is 40 lowercase hex; any
 *  other shape (no mail, a first line that is not JSON, a short or upper-case sha) answers null, never a guess. */
export function reviewedTipOf(mailBody: string | null): string | null {
  if (mailBody === null) return null;
  const first = mailBody.split('\n', 1)[0]!;
  let parsed: unknown;
  try { parsed = JSON.parse(first); } catch { return null; }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const tip = (parsed as { reviewedTip?: unknown }).reviewedTip;
  return typeof tip === 'string' && /^[0-9a-f]{40}$/.test(tip) ? tip : null;
}

/** The one line a review round that closed `done` leaves on the ticket: the round and the first 12 characters of the tip it read. */
export function reviewNoteBody(round: number, tip: string | null): string {
  return tip === null ? `Review round ${round} closed done.` : `Review round ${round} read ${tip.slice(0, 12)} and closed done.`;
}
