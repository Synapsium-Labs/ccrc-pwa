/**
 * THE AUTOMATIC ROLLOUT (Linear automation wave 9, D-9221, D-9222). L4 delivery: after the proven pilot it migrates each remaining
 * team in turn, through the migration's own `start` and `act` (`startedBy` `rollout`), and asks `rolloutPolicy.ts` (L1) every
 * question; it decides nothing itself.
 *
 *   decide     inside the coordination serialiser, over fresh routes: build the facts, ask `rolloutStep`, raise the owner items it
 *              lists, and do the act the step names (adopt the pilot, start, approve, close, summarise, complete).
 *   measure    a team's share (open issues without a fleet mark): the reads happen OUTSIDE the serialiser, a bounded page count a
 *              tick, the cursor kept in memory; the write happens inside it, after the team is proved again under fresh routes.
 *   collect    the bounded re-reads of closed issues, the same split: the reads outside, the write inside.
 *
 * Every decision is read from stored rows (the migrations and their `startedBy`, `linear_rollout`, the shares, the move rows and
 * the reports). Memory holds only the migration lane's rest, the share cursor and nothing else, so a restart costs re-reads and
 * never a repeated non-idempotent write. A feed line written after a transaction can be lost to a crash; the item's note stays.
 */
import type { ReleaseSourceRead } from '../config.js';
import type { NoticeSink } from '../notice.js';
import type { CoordRoutesHandle } from '../coord/routes.js';
import type { HierarchyProjectFacts, MigrationRow } from '../coord/planStore.js';
import { teamOwnerProject } from '../coord/planPolicy.js';
import type { RolloutStatus } from '../../../shared/plan.js';
import { ISSUE_MOVE_FIELDS } from './driftPolicy.js';
import { LINEAR_VIA_FLEET_MAX_ITEMS } from './journal.js';
import type { LinearMigration, LinearMigrationDeps } from './migration.js';
import { countsOfMap, reportCounts, type IssueSnapshotRow } from './migrationPolicy.js';
import { isFleetMarked } from './ops.js';
import { measuredProjectTeam, type TeamRoutes } from './route.js';
import {
  pilotOf, REREAD_ATTEMPTS, rolloutApprovalNote, rolloutComplete, rolloutDoneNote, rolloutFeed, rolloutStep, rolloutSummaryInput,
  SHARE_READ_ATTEMPTS, SHARE_RETRY_MS,
  type PilotEvidence, type RolloutAct, type RolloutFacts, type RolloutRow, type RolloutStep, type TeamOutcome, type TeamRef, type TeamsRead,
} from './rolloutPolicy.js';

/** What `index.ts` hands the lane beside the migration's own deps (all ports, wired once). */
export interface RolloutDeps {
  /** The Linear journal's `viaFleet`: which of these issue identifiers a fleet write created. */
  viaFleet: (ids: readonly string[]) => ReadonlySet<string>;
  /** The feed sink (`record-only`); absent: no feed line. */
  notice?: NoticeSink;
  /** The release source, whose repository names ccrc's own project (P1). */
  releaseSource: ReleaseSourceRead;
}

type Serial = CoordRoutesHandle['serial'];
type Next = { kind: 'measure'; team: TeamRef } | { kind: 'collect' } | null;
type ShareRead = { kind: 'measured' | 'too-many'; open: number; unmarked: number } | { kind: 'refused'; retryAfterS: number | null };
type RereadRead = { id: number; identifier: string; read: 'closed' | 'reopened' | 'gone' | { rate: true } | { refused: true } };

const sameTeam = (a: { workspaceId: string; teamKey: string }, b: { workspaceId: string; teamKey: string }): boolean => a.workspaceId === b.workspaceId && a.teamKey === b.teamKey;
const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
const newestOf = (rows: readonly MigrationRow[], t: { workspaceId: string; teamKey: string }): MigrationRow | undefined =>
  rows.filter((r) => sameTeam(r, t)).reduce<MigrationRow | undefined>((n, r) => (n === undefined || r.id > n.id ? r : n), undefined);
const closingState = (after: Readonly<Record<string, unknown>>): boolean => {
  const e = after['expect'];
  const st = typeof e === 'object' && e !== null ? (e as { state?: unknown }).state : undefined;
  return st === 'completed' || st === 'canceled';
};

export class LinearRollout {
  /** The share read in progress: its page cursor and the counts so far (memory only; a restart reads again). */
  private cursor: { key: string; after: string | null; pages: number; open: number; unmarked: number } | null = null;

  constructor(
    private readonly mig: LinearMigration,
    private readonly deps: LinearMigrationDeps,
    private readonly rollout: RolloutDeps,
    private readonly limits: { callsPerTick: number; openPages: number },
  ) {}

  // ── The facts, built synchronously over inputs the caller just read ──

  private rowsOf(migrations: readonly MigrationRow[]): RolloutRow[] {
    return migrations.map((m) => ({
      id: m.id, workspaceId: m.workspaceId, teamKey: m.teamKey, project: m.project, state: m.state, startedBy: m.startedBy ?? 'operator',
      itemId: m.itemId, reportItemId: m.reportItemId, reportDoneAt: m.reportDoneAt, putBackAskedAt: m.putBackAskedAt,
      waitingWhy: [...new Set(Object.values(m.report?.waitingWhy ?? {}))],
    }));
  }

  private evidence(routes: TeamRoutes | null, projects: readonly HierarchyProjectFacts[], persisted: PilotEvidence['persisted']): PilotEvidence {
    const rs = this.rollout.releaseSource;
    const slug = rs.ok ? asciiLower(`${rs.owner}/${rs.repo}`) : null;
    const ownProjects = projects.flatMap((p): PilotEvidence['ownProjects'] => {
      if (slug === null || p.teamKey === null) return [];
      const measured = this.deps.coord.linkingOf(p.project).measured;
      if (measured.state !== 'measured' || asciiLower(measured.slug) !== slug) return [];
      const route = measuredProjectTeam(routes, { teamKey: p.teamKey, workspaceId: p.workspaceId ?? null });
      return [{ project: p.project, route: route.kind === 'slot' ? { workspaceId: route.slot.workspaceId, teamKey: p.teamKey.toUpperCase() } : 'unresolved' }];
    });
    return { release: rs.ok ? { owner: rs.owner, repo: rs.repo } : null, ownProjects, persisted };
  }

  /** Every project row's team through the routing and the owner rule. A share never makes a team unresolved (P10). */
  private teamsOf(routes: TeamRoutes | null, projects: readonly HierarchyProjectFacts[]): TeamsRead {
    if (routes === null) return { unmeasurable: true };
    const groups = new Map<string, { workspaceId: string; teamKey: string; projects: HierarchyProjectFacts[] }>();
    const unresolved = new Map<string, 'team-ambiguous' | 'no-slot'>();
    for (const p of projects) {
      if (p.teamKey === null) continue;
      const team = p.teamKey.toUpperCase();
      const route = measuredProjectTeam(routes, { teamKey: p.teamKey, workspaceId: p.workspaceId ?? null });
      if (route.kind === 'unmeasured') return { unmeasurable: true };
      if (route.kind === 'refused') { unresolved.set(team, route.word === 'team-ambiguous' ? 'team-ambiguous' : 'no-slot'); continue; }
      const key = `${route.slot.workspaceId}/${team}`;
      const g = groups.get(key) ?? { workspaceId: route.slot.workspaceId, teamKey: team, projects: [] };
      g.projects.push(p);
      groups.set(key, g);
    }
    const out: Extract<TeamsRead, { ready: TeamRef[] }> = { ready: [], noOwner: [], ownerUnmeasured: [], unresolved: [...unresolved].sort().map(([teamKey, why]) => ({ teamKey, why })) };
    for (const g of [...groups.values()].sort((a, b) => (a.workspaceId + a.teamKey < b.workspaceId + b.teamKey ? -1 : 1))) {
      const owning = teamOwnerProject(g.teamKey, projects, g.workspaceId, routes);
      const project = owning.kind === 'owner' ? owning.row.project : [...g.projects].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))[0]!.project;
      const ref: TeamRef = { workspaceId: g.workspaceId, teamKey: g.teamKey, project };
      const owner = this.mig.ownerOf(g.teamKey, g.workspaceId, routes);
      if (owner.kind === 'unmeasured') out.ownerUnmeasured.push(ref);
      else if (owner.kind === 'owner' && owner.id !== null && owner.live) out.ready.push(ref);
      else out.noOwner.push(ref);
    }
    return out;
  }

  /** The closed issues of each team's newest applied row that no re-read has answered yet (P11): the row, the move and the identifier. */
  private collectTargets(migrations: readonly MigrationRow[]): { row: MigrationRow; linearId: string; identifier: string }[] {
    const seen = new Set<string>();
    const out: { row: MigrationRow; linearId: string; identifier: string }[] = [];
    for (const m of [...migrations].sort((a, b) => b.id - a.id)) {
      const key = `${m.workspaceId}/${m.teamKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (m.state !== 'applied' || m.putBackAskedAt !== null) continue;
      for (const x of this.deps.plan.movesOf(m.id)) {
        if (x.kind !== 'issue' || x.appliedAt === null || x.before === null || x.subject.includes(':skipped:') || x.linearId === null || x.identifier === null) continue;
        if (!closingState(x.after) || m.report?.reread?.[x.identifier] !== undefined) continue;
        out.push({ row: m, linearId: x.linearId, identifier: x.identifier });
      }
    }
    return out.sort((a, b) => a.row.id - b.row.id || (a.identifier < b.identifier ? -1 : a.identifier > b.identifier ? 1 : 0));
  }

  private facts(routes: TeamRoutes | null): RolloutFacts {
    const { plan } = this.deps;
    const now = this.deps.now();
    const setting = plan.rolloutSetting();
    const unreadable = 'unreadable' in setting;
    const migrations = plan.migrationsOf();
    const projects = plan.hierarchyProjectsOf();
    const rows = this.rowsOf(migrations);
    const pilot = pilotOf(this.evidence(routes, projects, unreadable ? null : setting.pilot), rows);
    return {
      choice: unreadable ? 'unreadable' : setting.value, pilot, rows, teams: this.teamsOf(routes, projects),
      shares: plan.teamSharesOf().map((s) => ({ workspaceId: s.workspaceId, teamKey: s.teamKey, open: s.open ?? 0, unmarked: s.unmarked ?? 0, word: s.word, attempts: s.attempts, retryAt: s.retryAt })),
      ownerLive: (workspaceId, teamKey) => { const o = this.mig.ownerOf(teamKey, workspaceId, routes); return o.kind === 'unmeasured' ? null : o.kind === 'owner' && o.live; },
      summaryItemId: unreadable ? null : setting.summaryItemId, completedAt: unreadable ? null : setting.completedAt,
      collectLeft: this.collectTargets(migrations).length, now,
    };
  }

  /** The status the hierarchy answer shows, over routes the caller measured. */
  status(routes: TeamRoutes | null): RolloutStatus { return rolloutStep(this.facts(routes)).status; }

  // ── The tick ──

  async tick(): Promise<void> {
    const serial = this.mig.serialiser;
    if (serial === null) return;   // nothing runs before the coordination serialiser is bound
    const next = await serial(() => this.decide());
    if (next === null) return;
    if (next.kind === 'measure') await this.measure(serial, next.team);
    else await this.collect(serial);
  }

  private feed(act: RolloutAct, team: string, detail: string): void {
    this.rollout.notice?.({ kind: 'coord', sessionId: '', runId: null, title: 'Linear rollout', body: rolloutFeed(act, team, detail) }, 'record-only',
      { degraded: 'rollout feed archive degraded' });
  }

  /** Inside the serialiser: fresh routes, fresh facts, the owner items first (whatever the step), then the step's act. A step that
   *  needs Linear reads (measure, collect) is handed back for the reads outside the serialiser, unless the lane is resting. */
  private async decide(): Promise<Next> {
    const { plan, coord } = this.deps;
    const routes = await this.mig.routingFacts();
    const f = this.facts(routes);
    const answer = rolloutStep(f);
    const now = this.deps.now();
    for (const t of answer.ownerItems) this.mig.raiseOwnerItemOnce(t.project, now);
    const step: RolloutStep = answer.step;
    switch (step.kind) {
      case 'hold': return null;
      case 'measure': return this.mig.resting() ? null : { kind: 'measure', team: step.team };
      case 'collect': return this.mig.resting() ? null : { kind: 'collect' };
      case 'adopt-pilot':
        plan.adoptRolloutPilot(step.pilot, now);
        this.feed('adopt', step.pilot.teamKey, `the pilot, from ${step.pilot.project}`);
        return null;
      case 'start': {
        const out = this.mig.start(step.team.project, this.mig.whereIn(step.team.project, routes), 'rollout');
        if (out.ok) this.feed('start', step.team.teamKey, `migration ${out.migrationId}`);
        return null;
      }
      case 'approve':
      case 'done': {
        const m = plan.migrationById(step.migrationId);
        if (m === null) return null;
        const map = m.map;
        const counts = step.kind === 'approve'
          ? (map === null ? { created: 0, moved: 0, closed: 0, left: 0, skipped: 0 } : countsOfMap(map))
          : reportCounts(plan.movesOf(m.id).filter((x) => !x.subject.includes(':skipped:')), map ?? { team: m.teamKey, entries: [], snapshot: {} }, m.report?.skipped.length ?? 0, m.report?.taken ?? []);
        const note = step.kind === 'approve' ? rolloutApprovalNote(counts) : rolloutDoneNote(counts);
        const out = this.mig.act(step.itemId, step.migrationId, step.kind, note, routes, 'rollout');
        if (out.ok) this.feed(step.kind, m.teamKey, `migration ${m.id}`);
        return null;   // `not-open`: someone moved the row first, which is no failure
      }
      case 'summarise': {
        const outcomes = this.outcomesOf(f);
        coord.raiseItemWithMail(rolloutSummaryInput(outcomes), now, 'ccrc', (id) => {
          plan.recordRolloutSummaryInTx(id, now);
          if (rolloutComplete(f)) plan.recordRolloutCompleteInTx(now);
        });
        this.feed('summarise', 'all', `${outcomes.length} teams`);
        if (rolloutComplete(f)) this.feed('complete', 'all', 'every team migrated');
        return null;
      }
      case 'complete':
        plan.recordRolloutCompleteInTx(now);
        this.feed('complete', 'all', 'every team migrated');
        return null;
    }
  }

  // ── The summary's outcomes ──

  private outcomesOf(f: RolloutFacts): TeamOutcome[] {
    const { plan } = this.deps;
    const migrations = plan.migrationsOf();
    const pilot = f.pilot.kind === 'unproven' ? null : f.pilot.pilot;
    const out: TeamOutcome[] = [];
    const empty = (teamKey: string, workspaceId: string, outcome: TeamOutcome['outcome']): TeamOutcome => ({
      teamKey, workspaceId, migrationId: null, reportItemId: null, outcome, startedBy: 'operator', pilot: false, failed: [], failure: null,
      reopened: [], unknown: [], moved: 0, left: 0, skipped: 0, rateLimited: false,
    });
    if ('unmeasurable' in f.teams) return out;
    const t = f.teams;
    const noOwner = new Set(t.noOwner.map((x) => `${x.workspaceId}/${x.teamKey}`));
    for (const ref of [...t.ready, ...t.noOwner, ...t.ownerUnmeasured].sort((a, b) => (a.workspaceId + a.teamKey < b.workspaceId + b.teamKey ? -1 : 1))) {
      const m = newestOf(migrations, ref);
      const isPilot = pilot !== null && sameTeam(pilot, ref);
      if (m === undefined) {
        out.push({ ...empty(ref.teamKey, ref.workspaceId, noOwner.has(`${ref.workspaceId}/${ref.teamKey}`) ? 'waiting-owner' : 'unresolved'), pilot: isPilot });
        continue;
      }
      const report = m.report;
      const moves = plan.movesOf(m.id).filter((x) => !x.subject.includes(':skipped:'));
      const counts = reportCounts(moves, m.map ?? { team: m.teamKey, entries: [], snapshot: {} }, report?.skipped.length ?? 0, report?.taken ?? []);
      const moved = moves.filter((x) => x.kind === 'issue' && x.appliedAt !== null && typeof x.after['bindingId'] === 'number'
        && plan.driftEventsOf(x.after['bindingId'] as number, x.appliedAt).some((e) => (ISSUE_MOVE_FIELDS as readonly string[]).includes(e.field))).length;
      const reread = report?.reread ?? {};
      const failed = (report?.failed ?? []).map((i) => ({ identifier: i.identifier, word: i.word }));
      const outcome: TeamOutcome['outcome'] = m.state === 'failed' ? 'failed-cutover'
        : m.state === 'put-back' || m.putBackAskedAt !== null ? 'put-back'
          : m.state === 'applied' ? (failed.length > 0 ? 'migrated-with-failures' : 'migrated') : 'unresolved';
      out.push({
        teamKey: ref.teamKey, workspaceId: ref.workspaceId, migrationId: m.id, reportItemId: m.reportItemId, outcome, startedBy: m.startedBy ?? 'operator', pilot: isPilot,
        failed, failure: report?.failure === undefined ? null : { word: report.failure.word, object: report.failure.object },
        reopened: Object.keys(reread).filter((k) => reread[k] === 'reopened').sort(), unknown: Object.keys(reread).filter((k) => reread[k] === 'unknown').sort(),
        moved, left: counts.left, skipped: counts.skipped, rateLimited: report?.rateLimited === true,
      });
    }
    for (const u of t.unresolved) out.push(empty(u.teamKey, '', 'unresolved'));
    return out;
  }

  // ── Measure: the share of a team's open issues without a fleet mark (P10) ──

  /** How many of these open issues carry no fleet footer and are not named by the journal as a fleet write. */
  private unmarkedOf(rows: readonly IssueSnapshotRow[]): number {
    const candidates = rows.filter((r) => !isFleetMarked(r.description));
    const named = new Set<string>();
    for (let i = 0; i < candidates.length; i += LINEAR_VIA_FLEET_MAX_ITEMS) {
      for (const id of this.rollout.viaFleet(candidates.slice(i, i + LINEAR_VIA_FLEET_MAX_ITEMS).map((r) => r.identifier))) named.add(id);
    }
    return candidates.filter((r) => !named.has(r.identifier)).length;
  }

  /** Outside the serialiser: up to `callsPerTick` pages of the team's open issues, the cursor kept in memory. When the read ends
   *  (complete, capped, or refused) the result is stored inside the serialiser. */
  private async measure(serial: Serial, team: TeamRef): Promise<void> {
    const key = `${team.workspaceId}/${team.teamKey}`;
    const cur = this.cursor?.key === key ? this.cursor : { key, after: null as string | null, pages: 0, open: 0, unmarked: 0 };
    this.cursor = cur;
    let result: ShareRead | null = null;
    for (let n = 0; n < this.limits.callsPerTick && result === null; n += 1) {
      const page = await this.mig.readTeamOpen(team.workspaceId, team.teamKey, cur.after);
      if (!page.ok) { result = { kind: 'refused', retryAfterS: page.retryAfterS }; break; }
      cur.pages += 1;
      cur.open += page.rows.length;
      cur.unmarked += this.unmarkedOf(page.rows);
      if (page.next === null) result = { kind: 'measured', open: cur.open, unmarked: cur.unmarked };
      else if (cur.pages >= this.limits.openPages) result = { kind: 'too-many', open: cur.open, unmarked: cur.unmarked };
      else cur.after = page.next;
    }
    if (result === null) return;   // the next tick goes on from the cursor
    this.cursor = null;
    const read = result;
    await serial(async () => {
      // Proved again under fresh routes: still the team the lane would measure now, or the read is dropped.
      const f = this.facts(await this.mig.routingFacts());
      const again = rolloutStep(f).step;
      if (again.kind !== 'measure' || !sameTeam(again.team, team)) return;
      const prior = this.deps.plan.teamSharesOf().find((s) => sameTeam(s, team));
      if (prior !== undefined && prior.word !== 'deferred') return;
      const now = this.deps.now();
      const base = { workspaceId: team.workspaceId, teamKey: team.teamKey, at: now };
      if (read.kind !== 'refused') {
        this.deps.plan.writeTeamShare({ ...base, open: read.open, unmarked: read.unmarked, word: read.kind, attempts: prior?.attempts ?? 0, retryAt: null });
        this.feed('measure', team.teamKey, `${read.kind}: ${read.open} open, ${read.unmarked} without a fleet mark`);
        return;
      }
      const attempts = (prior?.attempts ?? 0) + 1;
      if (attempts >= SHARE_READ_ATTEMPTS) {
        this.deps.plan.writeTeamShare({ ...base, open: null, unmarked: null, word: 'unmeasured', attempts, retryAt: null });
        this.feed('measure', team.teamKey, `not measured after ${attempts} attempts`);
        return;
      }
      const wait = Math.max(SHARE_RETRY_MS[attempts - 1]!, (read.retryAfterS ?? 0) * 1000);
      this.deps.plan.writeTeamShare({ ...base, open: null, unmarked: null, word: 'deferred', attempts, retryAt: now + wait });
      this.feed('measure', team.teamKey, `deferred, attempt ${attempts}`);
    });
  }

  // ── Collect: the bounded re-reads of closed issues (P11) ──

  private async collect(serial: Serial): Promise<void> {
    const reads: RereadRead[] = [];
    for (const t of this.collectTargets(this.deps.plan.migrationsOf())) {
      if (reads.length >= this.limits.callsPerTick || this.mig.resting()) break;
      const got = await this.mig.readIssueIn(t.row.workspaceId, t.row.teamKey, t.linearId);
      const read: RereadRead['read'] = !got.ok ? (got.retryAfterS === null ? { refused: true } : { rate: true })
        : 'gone' in got ? 'gone' : got.state === 'completed' || got.state === 'canceled' ? 'closed' : 'reopened';
      reads.push({ id: t.row.id, identifier: t.identifier, read });
    }
    if (reads.length === 0) return;
    await serial(async () => {
      const { plan } = this.deps;
      for (const r of reads) {
        // Proved again: still the team's newest row, still applied with no Put back asked, and this key still unanswered.
        const m = plan.migrationById(r.id);
        if (m === null || m.state !== 'applied' || m.putBackAskedAt !== null) continue;
        if (newestOf(plan.migrationsOf(), m)?.id !== m.id || m.report?.reread?.[r.identifier] !== undefined) continue;
        const fresh = m.report ?? { skipped: [], waiting: [], movedSince: [], milestonesLeft: [] };
        const tries = (fresh.rereadTries?.[r.identifier] ?? 0) + 1;
        const rate = typeof r.read === 'object' && 'rate' in r.read;
        // A result, a non-rate refusal or a missing issue ends it; a rate refusal ends it only at the attempt cap.
        const result: 'reopened' | 'closed' | 'unknown' | null = r.read === 'closed' || r.read === 'reopened' ? r.read
          : rate && tries < REREAD_ATTEMPTS ? null : 'unknown';
        const next = { ...fresh, rereadTries: { ...(fresh.rereadTries ?? {}), [r.identifier]: tries }, ...(result === null ? {} : { reread: { ...(fresh.reread ?? {}), [r.identifier]: result } }) };
        if (plan.setMigration(m.id, ['applied'], { report: next }, this.deps.now()) && result !== null) this.feed('collect', m.teamKey, `${r.identifier} ${result}`);
      }
    });
  }
}
