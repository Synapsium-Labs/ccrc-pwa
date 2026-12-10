// L1 policy, pure (D-8186): the migration map's deciders. They check a map against the open issues and the plans, order
// the writes, say how to resume a half-done move, and say how to put a migration back. No I/O: the caller reads Linear
// and the store, and runs the steps this returns.
import { isPlanKey, MAP_CLASSES, TICKET_KINDS, type HierarchyState, type IssueSnapshot, type MapBody, type MapClass, type MapCounts, type MapEntry, type MigrationState, type PlanEpicBody, type TicketKind } from '../../../shared/plan.js';
import type { LinkingMode } from '../../../shared/api.js';
import { LINEAR_TEAMS_MAX } from '../../../shared/linear.js';
import type { MigrationStarter } from '../../../shared/plan.js';
import { linearFailureClass, PLAN_SYNC_BACKOFF_MS, requeueTarget } from './planSyncPolicy.js';
import { LINEAR_SYNC_PROGRAMME } from '../../../shared/plan.js';
import type { RaiseItemInput } from '../coord/ledgersStore.js';
import { parsePlanPut, teamOwnerUnmeasured } from '../coord/planPolicy.js';
import type { HierarchyProjectFacts, StoredPlan } from '../coord/planStore.js';
import type { CcrcOpName } from './hierarchyOps.js';
import { normalText } from './driftPolicy.js';
import { publicTextVerdict } from '../linking/policy.js';
import { measuredProjectTeam, routeProjectTeam, type LinearRouteSlot, type TeamRoutes } from './route.js';

export type IssueSnapshotRow = IssueSnapshot & { linearId: string; identifier: string };
export interface IssueAfter {
  /** What the issue reads after the write, in a re-read's terms (state TYPE, team KEY, ids): for reconcile and put back. */
  expect: Partial<IssueSnapshot>;
  [k: string]: unknown;
}
export type MigrationStep = { op: CcrcOpName; linearId: string | null; before: IssueSnapshot | null; after: Readonly<Record<string, unknown>> };
export type MoveKind = 'issue' | 'programme' | 'epic' | 'checkpoint';
/** A `linear_migration_moves` row with `before` and `after` parsed. */
export interface MoveRow {
  id: number; migrationId: number; subject: string; kind: MoveKind; linearId: string | null; identifier: string | null;
  before: IssueSnapshot | null; after: Readonly<Record<string, unknown>>; appliedAt: number | null; revertedAt: number | null;
}
export interface MapContext {
  /** The team's owning project: the project of a map-declared epic that names none. */
  home: string;
  /** A ccrc project's team key, or null when it has none. */
  teamOf(project: string): string | null;
  /** Ticket keys already in the home project's Upkeep epic. */
  upkeepKeys: ReadonlySet<string>;
  /** The Linear ids and identifiers of the issues ccrc's plan already holds in the workspace: a superseded entry's successor
   *  exists in the map or here (review 2892 F6). Absent: none. */
  heldIssues?: ReadonlySet<string>;
  /** D-8808: whether a project's team is the map's team IN THE MIGRATION'S WORKSPACE (`projectOnTeam`). Absent: every project is. */
  sameWorkspace?: (project: string) => boolean;
}
/** A finished entry's pull request: `<owner>/<repo>#<number>` (review 2892 F7, D-8801): its shape only, as L1 cannot ask GitHub. */
const PR_REF = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#([1-9][0-9]{0,8})$/u;
/** The longest one-line reason a finished entry may give for having no pull request. */
export const FINISHED_REASON_MAX_CHARS = 200;
/** Whether a finished entry carries its evidence (spec §10.3, review 2892 F7, D-8801): a pull request, or a one-line reason. */
const hasEvidence = (t: MapEntry['target']): boolean =>
  (typeof t?.pr === 'string' && PR_REF.test(t.pr))
  || (typeof t?.reason === 'string' && t.reason.trim() !== '' && !/[\r\n]/u.test(t.reason) && t.reason.length <= FINISHED_REASON_MAX_CHARS);
export type PlanFacts = { declared: boolean; live: boolean; plan: StoredPlan | null };
type MapWord = 'map-incomplete' | 'map-rewrites-plan' | 'plan-bad-body';
type Checked = { ok: true; counts: MapCounts } | { ok: false; word: MapWord; detail: string };

const FIELDS = ['state', 'team', 'project', 'parent', 'milestone', 'title', 'description'] as const satisfies readonly (keyof IssueSnapshot)[];
/** A field holds a value a re-read can measure: a string, or null for an absent project, parent or milestone. */
const measured = (v: unknown): boolean => typeof v === 'string' || v === null;
/** The texts compare as the drift pass compares them (`normalText`): Linear may re-flow the markdown whitespace it stores, so a
 *  description the sync wrote reads back equal, never as a person's edit (the wave's review). */
const TEXT_FIELDS: ReadonlySet<keyof IssueSnapshot> = new Set(['title', 'description']);
const fieldEq = (f: keyof IssueSnapshot, x: unknown, y: unknown): boolean =>
  TEXT_FIELDS.has(f) && typeof x === 'string' && typeof y === 'string' ? normalText(x) === normalText(y) : x === y;
/** Equal on every listed field, by key and type (D-8795): a field either side cannot measure is never a match. */
const sameOn = (a: Partial<IssueSnapshot>, b: Partial<IssueSnapshot>, fields: readonly (keyof IssueSnapshot)[] = FIELDS): boolean =>
  fields.every((f) => measured(a[f]) && measured(b[f]) && fieldEq(f, a[f], b[f]));
/** Whether a fresh read of an issue still matches the snapshot its map was drafted from (every field; texts as above). */
export const snapshotHolds = (was: IssueSnapshot, now: IssueSnapshot): boolean => sameOn(now, was);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const ticketKeyOf = (e: MapEntry): string => e.target?.ticketKey ?? e.identifier.toLowerCase();
export const ticketKindOf = (e: MapEntry): TicketKind => e.target?.kind ?? 'task';
export const programmeOfEntry = (e: MapEntry): string | null => e.target?.programme ?? null;

// ── checkMap ──

interface EpicFacts { project: string; checkpoints: Set<string>; tickets: string[] }

/** The epics a programme has, from the map's declarations and the stored plan (a dropped or put-back epic is no target). */
function epicsOf(map: MapBody, prog: string, plans: (p: string) => PlanFacts, home: string): Map<string, EpicFacts> {
  const out = new Map<string, EpicFacts>();
  const declared = [...(map.backlog ?? []).filter((g) => g.slug === prog), ...(map.epics ?? []).filter((g) => g.programme === prog)];
  for (const g of declared) {
    for (const e of g.epics) {
      out.set(e.key, { project: e.project ?? home, checkpoints: new Set(e.checkpoints.map((c) => c.key)), tickets: (e.tickets ?? []).map((t) => t.key) });
    }
  }
  for (const e of plans(prog).plan?.epics ?? []) {
    if (e.state === 'dropped' || e.putBackAt !== null) continue;
    out.set(e.key, { project: e.project, checkpoints: new Set(e.checkpoints.map((c) => c.key)), tickets: e.tickets.map((t) => t.key) });
  }
  return out;
}

function storedTicketKeys(plan: StoredPlan | null): string[] {
  return (plan?.epics ?? []).flatMap((e) => e.tickets.map((t) => t.key));
}

export function checkMap(map: MapBody, open: readonly IssueSnapshotRow[], plans: (programme: string) => PlanFacts, ctx: MapContext): Checked {
  const fail = (word: MapWord, detail: string): Checked => ({ ok: false, word, detail });

  // 1. Coverage: every open issue once, and nothing else.
  const openIds = new Set(open.map((o) => o.linearId));
  const seen = new Set<string>();
  for (const e of map.entries) {
    if (!openIds.has(e.issue)) return fail('map-incomplete', `not-open:${e.identifier}`);
    if (seen.has(e.issue)) return fail('map-incomplete', `twice:${e.identifier}`);
    seen.add(e.issue);
  }
  const missing = open.find((o) => !seen.has(o.linearId));
  if (missing) return fail('map-incomplete', `missing:${missing.identifier}`);

  // 2. The map declares structure only for a programme with no plan and no live run (design §10.1).
  const backlog = map.backlog ?? [];
  const groups = map.epics ?? [];
  for (const slug of [...groups.map((g) => g.programme), ...backlog.map((g) => g.slug)]) {
    const f = plans(slug);
    if (f.declared || f.live) return fail('map-rewrites-plan', slug);
  }
  for (const g of backlog) if ((plans(g.slug).plan?.epics.length ?? 0) > 0) return fail('map-rewrites-plan', g.slug);

  // 3. Body shape.
  const slugs = [...groups.map((g) => g.programme), ...backlog.map((g) => g.slug)];
  for (const s of slugs) if (!isPlanKey(s)) return fail('plan-bad-body', `programme-key:${String(s)}`);
  const dup = slugs.find((s, i) => slugs.indexOf(s) !== i);
  if (dup !== undefined) return fail('plan-bad-body', `programme-twice:${dup}`);
  for (const g of backlog) if (typeof g.title !== 'string' || g.title === '') return fail('plan-bad-body', `backlog-title:${g.slug}`);
  for (const g of [...groups.map((x) => ({ slug: x.programme, epics: x.epics })), ...backlog.map((x) => ({ slug: x.slug, epics: x.epics }))]) {
    const p = parsePlanPut({ epics: g.epics });
    if (!p.ok) return fail('plan-bad-body', `${g.slug}: ${p.detail}`);
  }

  // 4. Targets, by class.
  const declaredProg = new Set(slugs);
  const progExists = (p: string | undefined): boolean => p !== undefined && (declaredProg.has(p) || plans(p).plan !== null || plans(p).declared);
  const cache = new Map<string, Map<string, EpicFacts>>();
  const epicsFor = (p: string) => cache.get(p) ?? (cache.set(p, epicsOf(map, p, plans, ctx.home)), cache.get(p)!);
  const unknown = (e: MapEntry) => fail('plan-bad-body', `unknown-target:${e.identifier}`);
  // A successor is an issue on this map, by id or identifier, other than the entry itself, or one ccrc's plan already holds
  // (review 2892 F6): its value goes to Linear as the relation's other end, so a typo never reaches it.
  const onMap = new Set(map.entries.flatMap((e) => [e.issue, e.identifier]));
  for (const e of map.entries) {
    const t = e.target ?? {};
    const ep = t.programme !== undefined && t.epic !== undefined ? epicsFor(t.programme).get(t.epic) : undefined;
    let good: boolean;
    switch (e.class) {
      case 'leaf': good = progExists(t.programme) && ep !== undefined && (t.checkpoint === undefined || ep.checkpoints.has(t.checkpoint)); break;
      case 'programme': good = progExists(t.programme); break;
      case 'epic': good = progExists(t.programme) && ep !== undefined; break;
      case 'checkpoint': good = progExists(t.programme) && ep !== undefined && t.checkpoint !== undefined && ep.checkpoints.has(t.checkpoint); break;
      case 'superseded':
        if (typeof t.successor !== 'string' || t.successor === '') { good = false; break; }
        if (t.successor === e.issue || t.successor === e.identifier || !(onMap.has(t.successor) || (ctx.heldIssues?.has(t.successor) ?? false))) {
          return fail('plan-bad-body', `unknown-successor:${e.identifier}`);
        }
        good = true; break;
      case 'finished':
        if (!hasEvidence(e.target)) return fail('plan-bad-body', `finished-needs-evidence:${e.identifier}`);
        good = true; break;
      default: good = true;
    }
    if (!good) return unknown(e);
  }

  // 5. A leaf stays in its own team: a migration never moves an issue across teams. And the structure a map declares lives in
  //    the map's own team: an owner never creates projects in another team's projects (D-8186, a security review's finding).
  const team = map.team.toLowerCase();
  for (const g of [...groups.map((x) => ({ slug: x.programme, epics: x.epics })), ...backlog.map((x) => ({ slug: x.slug, epics: x.epics }))]) {
    for (const ep of g.epics) {
      const key = ctx.teamOf(ep.project ?? ctx.home);
      if (key === null || key.toLowerCase() !== team || ctx.sameWorkspace?.(ep.project ?? ctx.home) === false) return fail('plan-bad-body', `epic-other-team:${g.slug}/${ep.key}`);
    }
  }
  for (const e of map.entries) {
    if (e.class !== 'leaf') continue;
    const project = epicsFor(e.target!.programme!).get(e.target!.epic!)!.project;
    const key = ctx.teamOf(project);
    if (key === null) return fail('plan-bad-body', `leaf-no-team:${e.identifier}`);
    if (key.toLowerCase() !== team || ctx.sameWorkspace?.(project) === false) return fail('plan-bad-body', `leaf-other-team:${e.identifier}`);
  }

  // 6. Ticket keys.
  const usedIn = new Map<string, Set<string>>();
  const upkeepUsed = new Set(ctx.upkeepKeys);
  for (const e of map.entries) {
    if (e.class !== 'leaf' && e.class !== 'upkeep') continue;
    const key = ticketKeyOf(e);
    if (!isPlanKey(key)) return fail('plan-bad-body', `ticket-key-bad:${e.identifier}`);
    if (e.target?.kind !== undefined && !(TICKET_KINDS as readonly string[]).includes(e.target.kind)) return fail('plan-bad-body', `ticket-kind:${e.identifier}`);
    let used: Set<string>;
    if (e.class === 'upkeep') used = upkeepUsed;
    else {
      const p = e.target!.programme!;
      used = usedIn.get(p) ?? new Set([...storedTicketKeys(plans(p).plan), ...[...epicsFor(p).values()].flatMap((x) => x.tickets)]);
      usedIn.set(p, used);
    }
    if (used.has(key)) return fail('plan-bad-body', `ticket-key-used:${key}`);
    used.add(key);
  }

  // 7. Counts.
  const counts = countsOfMap(map);
  if (counts.moved + counts.closed + counts.left !== map.entries.length) throw new Error('migrationPolicy: counts do not add up');
  return { ok: true, counts };
}

/** A map's counts before it is applied (§10.3): the objects its structure creates, the issues it moves, closes and leaves. */
export function countsOfMap(map: MapBody): MapCounts {
  const n = (cls: MapEntry['class'][]) => map.entries.filter((e) => cls.includes(e.class)).length;
  const groups = [...(map.epics ?? []), ...(map.backlog ?? [])];
  const declaredEpics: PlanEpicBody[] = groups.flatMap((g) => g.epics);
  return {
    created: groups.length + declaredEpics.length + declaredEpics.reduce((a, e) => a + e.checkpoints.length, 0),
    moved: n(['leaf', 'upkeep']),
    closed: n(['programme', 'epic', 'checkpoint', 'finished', 'superseded', 'stale']),
    left: n(['unclear']),
    skipped: 0,
  };
}

// ── applySteps ──

const APPLY_ORDER: readonly (readonly MapEntry['class'][])[] = [['leaf', 'upkeep'], ['finished', 'superseded', 'stale'], ['programme', 'epic', 'checkpoint']];

/** The writes to run now, in order: tickets are placed before a replaced level is closed, so its relation names the first
 *  ticket placed. An issue changed since the map was stored is skipped; a live programme's part waits. */
export function applySteps(map: MapBody, live: ReadonlySet<string>, reread: ReadonlyMap<string, IssueSnapshot | 'closed'>,
  afterOf: (e: MapEntry) => IssueAfter | null): { now: MigrationStep[]; waiting: string[]; skipped: string[] } {
  const now: MigrationStep[] = [];
  const waiting: string[] = [];
  const skipped: string[] = [];
  for (const group of APPLY_ORDER) {
    for (const e of map.entries.filter((x) => group.includes(x.class))) {
      const prog = programmeOfEntry(e);
      if (prog !== null && live.has(prog)) { waiting.push(e.issue); continue; }
      const cur = reread.get(e.issue);
      const was = map.snapshot[e.issue];
      if (cur === undefined || cur === 'closed' || was === undefined || !sameOn(cur, was)) { skipped.push(e.issue); continue; }
      const after = afterOf(e);
      if (after === null) { waiting.push(e.issue); continue; }
      now.push({ op: 'issueUpdate', linearId: e.issue, before: cur, after });
    }
  }
  return { now, waiting, skipped };
}

// ── reconcileMove and put back ──

/** A row with no `appliedAt` found on a re-run: did the write land before the crash? */
export function reconcileMove(row: MoveRow, reread: IssueSnapshot | 'closed'): 'applied' | 'redo' | 'skip' {
  if (row.before === null) return row.linearId === null ? 'redo' : 'applied';
  const expect: Partial<IssueSnapshot> = isObj(row.after.expect) ? (row.after.expect as Partial<IssueSnapshot>) : {};
  if (reread === 'closed') return expect.state === 'completed' || expect.state === 'canceled' ? 'applied' : 'skip';
  // An `expect` that names no field proves nothing: the row is listed, never marked applied on no evidence.
  const named = FIELDS.filter((f) => f in expect);
  if (named.length > 0 && sameOn(reread, expect, named)) return 'applied';
  return sameOn(reread, row.before) ? 'redo' : 'skip';
}

/** D-9537: a finished close that left the issue's state to the project: it wrote only a comment, so put back has nothing to
 *  restore and nothing to read, and the report counts it as closing. */
export function stateLeft(m: Pick<MoveRow, 'after'>): boolean { return m.after['stateLeft'] === true; }

/** The steps that put an applied migration back, last move first. An issue that moved since is listed in `moved`, never
 *  touched. A milestone the migration created is written nothing (Linear's milestone has no status, D-8795): it stays in
 *  Linear under its canceled project, and `left` lists it by subject for the report. */
export function putBackSteps(moves: readonly MoveRow[], current: ReadonlyMap<string, IssueSnapshot>): { steps: MigrationStep[]; moved: string[]; left: string[] } {
  const steps: MigrationStep[] = [];
  const moved: string[] = [];
  const left: string[] = [];
  const done = moves.filter((m) => m.appliedAt !== null && m.revertedAt === null).sort((a, b) => b.id - a.id);
  for (const m of done) {
    if (m.before === null) {
      // A create: cancel the object. A milestone has no status, so it is left.
      const op: CcrcOpName | null = m.kind === 'programme' ? 'initiativeUpdate' : m.kind === 'epic' ? 'projectUpdate' : null;
      if (op !== null) steps.push({ op, linearId: m.linearId, before: null, after: { cancel: true } });
      else left.push(m.subject);
      continue;
    }
    if (m.kind !== 'issue' || m.linearId === null) continue;
    // D-9537: a finished close that left the state wrote only a comment: there is nothing to restore, so it is left.
    if (stateLeft(m)) { left.push(m.subject); continue; }
    const cur = current.get(m.linearId);
    const expect: Partial<IssueSnapshot> = isObj(m.after.expect) ? (m.after.expect as Partial<IssueSnapshot>) : {};
    if (cur === undefined || !sameOn(cur, expect, FIELDS.filter((f) => f in expect))) { moved.push(m.identifier ?? m.linearId); continue; }
    steps.push({ op: 'issueUpdate', linearId: m.linearId, before: cur, after: { expect: m.before, restore: m.before } });
  }
  return { steps, moved, left };
}

// ── the comment on a replaced issue ──

/** A public team's comment carries no URL and no identifier; a private team's may carry the link. */
export function replacementComment(home: string, mode: LinkingMode, url: string | null): string {
  const link = mode === 'private' && url !== null ? ` (${url})` : '';
  return `This issue now lives in “${home}”${link}. ccrc's migration closed it; nothing was deleted.`;
}

/** What a replaced level's close relates to (spec §10.4 and Task 7.3: "closed, related to the first ticket placed under it"; the
 *  coordinator's ruling on review 2918 F2). The leaves under it are the map's `leaf` entries in its programme, its epic for an
 *  epic or checkpoint, and its checkpoint for a checkpoint. `relate` names the first of them, in map order, whose move row is
 *  applied (`applied`, by Linear issue id); `wait` while one of them is neither applied nor skipped (`skipped`, by identifier):
 *  it is adopted and its write not yet settled, or it is still to be placed, so its ticket comes and the close waits for it;
 *  `none` when no leaf under it is placed (none listed, or every one skipped), and the close goes ahead with no relation. */
export type CloserRelation = { kind: 'relate'; issue: string } | { kind: 'wait' } | { kind: 'none' };
export function closerRelation(e: MapEntry, entries: readonly MapEntry[], applied: ReadonlySet<string>, skipped: ReadonlySet<string>): CloserRelation {
  const t = e.target ?? {};
  const under = entries.filter((x) => x.class === 'leaf' && x.target?.programme === t.programme
    && (e.class === 'programme' || x.target?.epic === t.epic) && (e.class !== 'checkpoint' || x.target?.checkpoint === t.checkpoint));
  const first = under.find((x) => applied.has(x.issue));
  if (first !== undefined) return { kind: 'relate', issue: first.issue };
  return under.some((x) => !skipped.has(x.identifier)) ? { kind: 'wait' } : { kind: 'none' };
}

/** Every skipped issue a live binding holds moves to the taken list (review 2955 F2): the team's Linear owner took it through
 *  inbound, so it leaves the migration. `isHeld` is the plan store's one reader (`issueBound`); taken stays deduplicated, in order. */
export function shedTaken(skipped: readonly string[], taken: readonly string[], isHeld: (identifier: string) => boolean): { skipped: string[]; taken: string[]; moved: boolean } {
  const held = skipped.filter((i) => isHeld(i));
  return { skipped: skipped.filter((i) => !held.includes(i)), taken: [...new Set([...taken, ...held])], moved: held.length > 0 };
}

/** The comment on an issue closed as finished (spec §10.3, review 2892 F7, D-8801): it names its evidence. A private team's names the
 *  pull request; a public (or unmeasured) team's names it only when it is in the project's own repository (`repo`, measured),
 *  and says "a pull request" for any other, which may be private. The text passes the public-text check for the team, or the
 *  comment names no evidence. */
export function finishedComment(t: Pick<NonNullable<MapEntry['target']>, 'pr' | 'reason'>, fact: { teamKey: string | null; mode: LinkingMode }, repo: string | null, privateKeys: readonly string[], stateLeft = false): string {
  // D-9537: a project whose done-ticket word is `leave` keeps the issue's state, so the comment records the finish, never a close.
  const did = stateLeft ? 'recorded' : 'closed';
  const left = stateLeft ? '; its state is left to the project' : '';
  const bare = `ccrc's migration ${did} this issue as finished, as the approved map says;${stateLeft ? ' its state is left to the project, and' : ''} nothing was deleted.`;
  const pr = typeof t.pr === 'string' ? PR_REF.exec(t.pr) : null;
  const evidence = pr !== null
    ? (fact.mode === 'private' || (repo !== null && pr[1]!.toLowerCase() === repo.toLowerCase()) ? `pull request ${pr[1]}#${pr[2]}` : 'a pull request')
    : typeof t.reason === 'string' ? `no pull request: ${t.reason.trim()}` : null;
  if (evidence === null) return bare;
  const text = `ccrc's migration ${did} this issue as finished, as the approved map says; its evidence: ${evidence}${left}. Nothing was deleted.`;
  return publicTextVerdict(text, fact.teamKey, fact.mode, privateKeys).ok ? text : bare;
}

// ── The migration's lifecycle words (Tasks 7.2 to 7.4; L1, pure) ──

/** The facts of a migration row these deciders read (the store's `MigrationRow`, narrowed). */
export interface MigrationFacts {
  id: number; workspaceId: string; teamKey: string; state: MigrationState; appliedAt: number | null; putBackAt: number | null;
  reportDoneAt: number | null; itemId: number | null; reportItemId: number | null; createdAt: number; updatedAt: number;
  /** When the operator asked for Put back (queued until it is the executor's turn); null: none asked. */
  putBackAskedAt: number | null;
  /** Who started it, as the stored row carries it; null (a row from before the column) reads as an operator's. */
  startedBy: MigrationStarter | null;
}
/** A migration that no longer holds the order (§10.2, P5): put back, or failed or applied (its report closed) with no Put back
 *  queued. A queued Put back keeps its row unsettled until it drains, so every start waits. */
export const migrationSettled = (m: Pick<MigrationFacts, 'state' | 'reportDoneAt' | 'putBackAskedAt'>): boolean =>
  m.state === 'put-back' || (m.putBackAskedAt === null && (m.state === 'failed' || (m.state === 'applied' && m.reportDoneAt !== null)));

/** The executor's one turn (P5), from stored columns only so a restart picks the same one: an `applying` row first (the lowest
 *  id), then the `applied` or `failed` row whose Put back was asked first (a tie to the lower id), then the lowest-id `approved`. */
export type ExecutorTurn = { kind: 'apply' | 'put-back'; id: number } | { kind: 'idle' };
export function executorTurn(rows: readonly Pick<MigrationFacts, 'id' | 'state' | 'putBackAskedAt'>[]): ExecutorTurn {
  const lowest = <R extends { id: number }>(rs: readonly R[]): R | undefined => rs.reduce<R | undefined>((a, r) => (a === undefined || r.id < a.id ? r : a), undefined);
  const applying = lowest(rows.filter((r) => r.state === 'applying'));
  if (applying !== undefined) return { kind: 'apply', id: applying.id };
  const asked = rows.filter((r) => (r.state === 'applied' || r.state === 'failed') && r.putBackAskedAt !== null);
  const first = asked.reduce<(typeof asked)[number] | undefined>((a, r) =>
    a === undefined || r.putBackAskedAt! < a.putBackAskedAt! || (r.putBackAskedAt === a.putBackAskedAt && r.id < a.id) ? r : a, undefined);
  if (first !== undefined) return { kind: 'put-back', id: first.id };
  const approved = lowest(rows.filter((r) => r.state === 'approved'));
  return approved === undefined ? { kind: 'idle' } : { kind: 'apply', id: approved.id };
}

/** The follow-up map a team waits for (P6): applied with issues skipped as changed, its report open and no Put back asked. One
 *  predicate for the lane's `waits` (beside `proposing`), its mail and its shed path. A rollout team never waits on one: nobody
 *  there is asked to propose a second map. `skipped` is the report's skipped count. */
export const awaitsFollowUp = (m: Pick<MigrationFacts, 'state' | 'reportDoneAt' | 'putBackAskedAt' | 'startedBy'> & { skipped: number }): boolean =>
  m.startedBy !== 'rollout' && m.state === 'applied' && m.reportDoneAt === null && m.putBackAskedAt === null && m.skipped > 0;

/** Sends of one kind (comment or state) an issue's write may spend before the migration holds `write-uncertain` (P7). */
export const MIGRATION_SEND_BUDGET = PLAN_SYNC_BACKOFF_MS.length;

/** What one issue's write comes to (P7), the READ first: an issue ends only by what a fresh read shows. `refusal` is the write's
 *  last refusal, if any; `sends` is the counter of THE write in question (comment or state), never their sum. A read of `expect`
 *  is `applied` whatever was refused. A read of `before` is `terminal` only after a definitive refusal (class `fail`, not maybe
 *  sent), so an unknown earlier attempt is never classed failed by a later definitive one; else `resend` within the budget and
 *  `hold` past it. `unread` holds; `gone` or any other read is `skip`. A row with no recorded `before` (null) cannot show the
 *  issue unchanged, so only `applied` can end it: any other read holds (final review M7). */
export function issueVerdict(o: {
  refusal: { word: string; maybeSent: boolean; outsideTable?: true } | null; sends: number; read: IssueSnapshot | 'gone' | 'unread';
  before: IssueSnapshot | null; expect: Partial<IssueSnapshot>;
  /** The write's proven refusals: Linear's 429s to attempts that did not apply (review fix round 1, F2). */
  refusals: number;
}): 'applied' | 'terminal' | 'skip' | 'resend' | 'hold' {
  if (o.read === 'unread') return 'hold';
  if (o.read === 'gone') return 'skip';
  // An `expect` that names no field proves nothing, as in `reconcileMove`.
  const named = FIELDS.filter((f) => f in o.expect);
  if (named.length > 0 && sameOn(o.read, o.expect, named)) return 'applied';
  if (o.before === null) return 'hold';
  if (!snapshotHolds(o.before, o.read)) return 'skip';
  if (o.refusal !== null && definitiveRefusal(o.refusal)) return 'terminal';
  // Review fix round 1, F2: terminal only when EVERY attempt was a proven refusal; a possibly-sent one stands and holds.
  if (o.refusals >= MIGRATION_REFUSAL_BUDGET) return o.sends === 0 ? 'terminal' : 'hold';
  return o.sends < MIGRATION_SEND_BUDGET ? 'resend' : 'hold';
}

/** Proven refusals (Linear's 429s to the state write) an issue's close may take before it is given up (review fix round 1, F2). */
export const MIGRATION_REFUSAL_BUDGET = MIGRATION_SEND_BUDGET;

/** The word a terminal verdict is listed under: a definitive refusal's own, else `rate-limited` when the refusal budget made it
 *  terminal, else `linear-invalid` (review fix round 1, F2). */
export const terminalWord = (o: { refusal: { word: string; maybeSent: boolean } | null; refusals: number }): string =>
  o.refusal !== null && definitiveRefusal(o.refusal) ? o.refusal.word : o.refusals >= MIGRATION_REFUSAL_BUDGET ? 'rate-limited' : 'linear-invalid';

/** A refusal Linear gave for good (P7): class `fail` and not maybe sent. Anything else (a hold-class word, a word outside the grammar,
 *  a maybe-sent one) may have landed or may pass, so it proves nothing. */
export const definitiveRefusal = (r: { word: string; maybeSent: boolean }): boolean => !r.maybeSent && linearFailureClass(r) === 'fail';

/** What one moved issue's Put back write comes to after Linear refused its restore for good, from a fresh read (final review F5b, P7's
 *  rule for Put back): the read shows the restored value (`restored`: the write had landed), still shows the moved value (`give-up`:
 *  list it as a put-back failure and go on), shows neither (`moved`: it changed since, listed as moved since), or could not be read
 *  (`unread`: the row stays and the tick tries again). A restore Linear did not refuse for good never comes here: it is tried again. */
export function putBackRefusalVerdict(o: { before: IssueSnapshot; expect: Partial<IssueSnapshot>; read: IssueSnapshot | 'gone' | 'unread' }):
  'restored' | 'give-up' | 'moved' | 'unread' {
  if (o.read === 'unread') return 'unread';
  if (o.read === 'gone') return 'moved';
  if (snapshotHolds(o.before, o.read)) return 'restored';
  const named = FIELDS.filter((f) => f in o.expect);
  return named.length > 0 && sameOn(o.read, o.expect, named) ? 'give-up' : 'moved';
}

/** A finite inability to restore one issue, measured before any write (review fix round 1, task 5, D-9222): the restored team is not
 *  among the teams of a slot whose team list was read (`team-gone`). An empty list says nothing about the workspace's teams, and a list at
 *  `LINEAR_TEAMS_MAX` may have been cut, so both are unmeasured (null: the row holds and is tried again). Never the directory's states: it is stored only when every page of its four
 *  collections was read, but a page-count cap can cut one short silently, so "no state of that type" is never proof of absence
 *  (the row holds). The caller still reads the issue and asks `putBackRefusalVerdict` before giving up. */
export function putBackInability(o: { wasTeam: string; teams: readonly { key: string }[] }): 'team-gone' | null {
  // A list at the record's cap may have been cut (the key check keeps at most LINEAR_TEAMS_MAX and the slot does not keep `more`).
  if (o.teams.length === 0 || o.teams.length >= LINEAR_TEAMS_MAX) return null;
  return o.teams.some((t) => t.key.toUpperCase() === o.wasTeam.toUpperCase()) ? null : 'team-gone';
}

/** The counter of the write a move row would send next, as `issueVerdict`'s budget reads it (P7; final review F5a). An adopted row has
 *  the state's alone (its sends are the sync's). A closer's comment carries a request id, so a resend can never duplicate it (Linear
 *  answers `conflict` for one made already, which reads as made): it is exempt from the budget, and counts 0 until it is made. Its
 *  state write is budgeted, and holds `write-uncertain` past the budget as before. */
export const budgetedSends = (o: { adopted: boolean; commented: boolean; stateSends: number }): number =>
  o.adopted || o.commented ? o.stateSends : 0;

/** The proven refusals of the write a move row would send next, as `issueVerdict` reads them (review fix round 1, F2): a close row's
 *  `stateRefusals`; an adopted row's sends are the sync's, so it has none. */
export const budgetedRefusals = (o: { adopted: boolean; stateRefusals: number }): number => (o.adopted ? 0 : o.stateRefusals);

/** The failed-cutover proof (P8), through the sync's own create recovery. `failed` is the first object the apply needs whose
 *  binding is failed; `probe` what the report holds of the one probe. No failed object: go on. A failed object with no probe
 *  for that binding: probe it (`to` by the requeue rule). Only a definitive failure AFTER the probe (class `fail`; not
 *  `malformed`, which is outside-grammar) fails the migration, and only with no unreconciled send and no unfenced writer; any
 *  other failure, or one no newer than the probe, holds. A probe is never sent twice. */
export type CutoverVerdict = { kind: 'go-on' } | { kind: 'probe'; to: 'pending' | 'bound' } | { kind: 'hold' } | { kind: 'fail'; failure: { word: string; object: string } };
export function cutoverVerdict(o: {
  failed: { object: string; bindingId: number; word: string; failedAt: number; hasLinearId: boolean } | null;
  probe: { object: string; bindingId: number; requeuedAt: number } | null; unreconciled: number; unfenced: number;
}): CutoverVerdict {
  if (o.failed === null) return { kind: 'go-on' };
  if (o.probe === null || o.probe.bindingId !== o.failed.bindingId) {
    return { kind: 'probe', to: requeueTarget(o.failed.hasLinearId) === 'to-bound' ? 'bound' : 'pending' };
  }
  const definitive = o.failed.failedAt > o.probe.requeuedAt && linearFailureClass({ word: o.failed.word }) === 'fail';
  if (!definitive || o.unreconciled > 0 || o.unfenced > 0) return { kind: 'hold' };
  return { kind: 'fail', failure: { word: o.failed.word, object: o.failed.object } };
}

/** Which hierarchy object the cutover judges this tick, from the objects the apply needs and the probe records by binding id (final
 *  review F6; was inline in the apply). A probe the sync has not answered (its binding still `pending`) takes precedence over every
 *  other failed object: the tick holds and probes nothing else, so no create is sent twice for it. Each binding keeps its OWN probe, so
 *  a failed object that already has one is judged first (its record is the proof or the wait), then any other failed object is probed
 *  in its turn. `under` is the object the verdict is asked about; `blockers` are the objects whose entries are not written this tick. */
export function cutoverSubject<O extends { bindingId: number; state: string }>(objects: readonly O[], probes: Readonly<Record<string, unknown>>):
  { unanswered: O | null; failedObj: O | null; under: O | null; blockers: O[] } {
  const probed = (o: O): boolean => probes[o.bindingId] !== undefined;
  const unanswered = objects.find((o) => probed(o) && o.state === 'pending') ?? null;
  const failedObj = unanswered !== null ? null : objects.find((o) => o.state === 'failed' && probed(o)) ?? objects.find((o) => o.state === 'failed') ?? null;
  return { unanswered, failedObj, under: unanswered ?? failedObj, blockers: objects.filter((o) => o.state === 'failed' || o === unanswered) };
}

/** The write's last refusal, as an issue's verdict reads it (P7; final review F6, was `bindingRefusal` in the apply). An adopted row's is
 *  the word the sync failed its binding with, maybe sent unless the word is a definitive one (`linearFailureClass` `fail`); no binding,
 *  or one that has not failed, is none. A closer's is the one its last send was refused with, kept on the row (`kept`), maybe sent unless
 *  it says otherwise. Null: none (never sent, or a send whose answer was lost, which is unknown). */
export function bindingRefusalOf(o: { adopted: boolean; binding: { state: string; failedWord: string | null } | null; kept: unknown }):
  { word: string; maybeSent: boolean; outsideTable?: true } | null {
  if (o.adopted) {
    if (o.binding === null || o.binding.state !== 'failed') return null;
    const word = o.binding.failedWord ?? 'malformed';
    return { word, maybeSent: linearFailureClass({ word }) !== 'fail' };
  }
  const kept = o.kept;
  if (!isObj(kept) || typeof kept['word'] !== 'string') return null;
  return { word: kept['word'], maybeSent: kept['maybeSent'] !== false, ...(kept['outsideTable'] === true ? { outsideTable: true as const } : {}) };
}

/** The `do` item a failed cutover raises (P8): Put back (reverses the moves that landed) and Done. */
export function failedReportItemInput(migrationId: number, team: string, c: MapCounts, failure: { word: string; object: string }): RaiseItemInput {
  return {
    program: LINEAR_SYNC_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do', neededBy: 'later', soonLabel: null, secretSlot: null,
    title: `Linear migration failed for team ${team}`,
    why: `The migration for team ${team} could not build ${failure.object}: Linear refused it with ${failure.word}. So far ${c.created} created, ${c.moved} moved, ${c.closed} closed. Put back reverses the moves that landed; nothing else changes in Linear.`,
    how: [
      'Read the object and its word above.',
      'Put back: ccrc reverses every move that landed from its record, cancels what it created (nothing is deleted), and lists any issue moved since.',
      'Done: the report closes with the team as it stands.',
    ],
    options: null, action: { verb: 'linear-report', migrationId },
  };
}

export const NO_TEAM_KEY = { ok: false, word: 'no-team-key', detail: 'the project has no Linear team key' } as const;

/** `POST /api/projects/:project/hierarchy/migrate` (Task 7.2): one team at a time, in order (§10.2), and never a team already
 *  migrated. `rows` are every migration, any order. */
export function startVerdict(rows: readonly MigrationFacts[], team: string | null, workspaceId: string | null):
  { ok: true } | { ok: false; word: 'no-team-key' | 'migration-in-flight'; detail: string } {
  if (team === null) return NO_TEAM_KEY;
  const open = rows.find((m) => !migrationSettled(m));
  if (open !== undefined) return { ok: false, word: 'migration-in-flight', detail: `team ${open.teamKey}'s migration is not finished` };
  const same = rows.filter((m) => m.teamKey.toUpperCase() === team.toUpperCase() && (workspaceId === null || m.workspaceId === workspaceId));
  if (same.some((m) => m.state === 'applied')) return { ok: false, word: 'migration-in-flight', detail: `team ${team} is migrated already` };
  return { ok: true };
}

/** D-8808: the migration a project row shows (`hierarchyStateOf` reads it): the newest of its team in its workspace. A row naming a
 *  workspace needs no slots; one naming none is routed (a slot gives the workspace, an ambiguous key shows none: the operator is
 *  refused at Reshape too); a key no slot serves matches by key alone only while all its migrations sit in one workspace. */
export function migrationOfProject<M extends { id: number; workspaceId: string; teamKey: string }>(
  row: { teamKey: string | null; workspaceId: string | null }, migrations: readonly M[], slots: readonly LinearRouteSlot[] | null,
): M | null {
  if (row.teamKey === null) return null;
  const key = row.teamKey.toUpperCase();
  const ofKey = migrations.filter((m) => m.teamKey.toUpperCase() === key);
  const newest = (ms: readonly M[]): M | null => [...ms].sort((a, b) => b.id - a.id)[0] ?? null;
  if (row.workspaceId !== null) return newest(ofKey.filter((m) => m.workspaceId === row.workspaceId));
  const route = slots === null || slots.length === 0 ? null : routeProjectTeam(slots, { teamKey: key, workspaceId: null });
  if (route !== null && route.kind === 'slot') return newest(ofKey.filter((m) => m.workspaceId === route.slot.workspaceId));
  if (route !== null && route.word === 'team-ambiguous') return null;
  return new Set(ofKey.map((m) => m.workspaceId)).size <= 1 ? newest(ofKey) : null;
}

/** D-8808: a caller must own exactly one waiting workspace. If an unmeasured workspace could be theirs, do not read
 *  any map. With no waiting migration the key-only holder (a null workspace) can receive a diagnostic, not permission. */
export function mapProposerVerdict(
  caller: string, waiting: readonly string[], holderWorkspaces: readonly (string | null)[],
  ownerIn: (workspaceId: string | null) => { kind: 'owner'; id: string | null } | { kind: 'none' } | { kind: 'unmeasured'; possibleIds: readonly string[] },
): { ok: true; workspaceId: string } | { ok: false; word: 'not-linear-owner' | 'plan-bad-body' | 'team-ambiguous' | 'unreachable' } {
  const workspaces = waiting.length === 0 ? holderWorkspaces : [...new Set(waiting)];
  const measured = workspaces.map((w) => ({ workspace: w, owner: ownerIn(w) }));
  const owned = measured.filter(({ owner }) => owner.kind === 'owner' && owner.id === caller);
  if (waiting.length === 0 && owned.length > 0) return { ok: false, word: 'plan-bad-body' };
  if (owned.length > 1) return { ok: false, word: 'team-ambiguous' };
  if (measured.some(({ owner }) => owner.kind === 'unmeasured' && owner.possibleIds.includes(caller))) return { ok: false, word: 'unreachable' };
  const workspaceId = owned[0]?.workspace;
  return workspaceId == null ? { ok: false, word: 'not-linear-owner' } : { ok: true, workspaceId };
}

/** The hierarchy state a project row shows (§11.1) from its team's newest migration: none is "Not migrated". */
export function hierarchyStateOf(m: MigrationFacts | null): { state: HierarchyState; at: number | null; itemId: number | null } {
  if (m === null) return { state: 'not-migrated', at: null, itemId: null };
  switch (m.state) {
    case 'proposed': return { state: 'map-waiting', at: m.updatedAt, itemId: m.itemId };
    case 'proposing': case 'approved': case 'applying': return { state: 'migrating', at: m.createdAt, itemId: m.itemId };
    case 'applied': return { state: 'migrated', at: m.appliedAt, itemId: m.reportItemId };
    case 'put-back': return { state: 'put-back', at: m.putBackAt, itemId: m.reportItemId };
    case 'failed': return { state: 'failed', at: m.updatedAt, itemId: m.reportItemId };
  }
}

/** F1 (D-8186, D-8808): the console state of a project row. It says `unmeasured`, never "not-migrated", and Reshape is not offered,
 *  when either measurement cannot be made: the row's own workspace (`measuredProjectTeam` with the row's pin, the measurement
 *  Reshape's `workspaceOfProject` makes: an unpinned row's routing, or a pinned row's own slot or a failed listing; review 3087 F1)
 *  or its team owner (`teamOwnerUnmeasured`, the pick the card's owner line reads: a pinned row outranked by an unpinned holder
 *  whose routing cannot be read). A row with no team key has none to measure. The caller only supplies the rows and the routing. */
export function hierarchyStateOfRow<M extends MigrationFacts & { id: number; workspaceId: string; teamKey: string }>(
  row: { teamKey: string | null; workspaceId: string | null }, rows: readonly HierarchyProjectFacts[], migrations: readonly M[], routing: TeamRoutes | null,
): { state: HierarchyState; at: number | null; itemId: number | null } {
  if (row.teamKey !== null && (measuredProjectTeam(routing, { teamKey: row.teamKey, workspaceId: row.workspaceId }).kind === 'unmeasured'
    || teamOwnerUnmeasured(row, rows, routing))) return { state: 'unmeasured', at: null, itemId: null };
  return hierarchyStateOf(migrationOfProject(row, migrations, routing?.slots ?? null));
}

/** Put back is offered until the team's next migration starts (§10.4): a later row for the same team refuses it. */
export function putBackVerdict(m: MigrationFacts, rows: readonly MigrationFacts[]):
  { ok: true } | { ok: false; word: 'migration-in-flight' | 'item-act-mismatch'; detail: string } {
  if (m.state !== 'applied' && m.state !== 'failed') return { ok: false, word: 'item-act-mismatch', detail: `the migration is ${m.state}` };
  const later = rows.some((r) => r.id > m.id && r.teamKey.toUpperCase() === m.teamKey.toUpperCase() && r.workspaceId === m.workspaceId);
  return later ? { ok: false, word: 'migration-in-flight', detail: 'the team\'s next migration has started' } : { ok: true };
}

/** A re-read in snapshot terms from the sync's planned owned fields of an issue (D-8796): the team by key, the state by type,
 *  the project and milestone by id, and the texts. `parentId` is not owned (ccrc sets no parent), so `expect` leaves it out. */
export function expectOfOwned(owned: Readonly<Record<string, unknown>>): Partial<IssueSnapshot> {
  const out: Partial<IssueSnapshot> = {};
  const str = (v: unknown): string | null | undefined => (typeof v === 'string' || v === null ? v : undefined);
  const pairs: [keyof IssueSnapshot, string][] = [['title', 'title'], ['description', 'description'], ['team', 'teamKey'], ['project', 'projectId'], ['milestone', 'milestoneId'], ['state', 'stateType']];
  for (const [to, from] of pairs) {
    const v = str(owned[from]);
    if (v !== undefined) (out as Record<string, string | null>)[to] = v;
  }
  return out;
}

/** The report's counts (§10.3): created objects and moved issues from the applied move rows; closed issues likewise; skipped
 *  and left from the report and the map. */
export function reportCounts(moves: readonly Pick<MoveRow, 'kind' | 'before' | 'appliedAt' | 'after' | 'identifier'>[], map: MapBody, skipped: number, taken: readonly string[] = []): MapCounts {
  // An issue a live binding came to hold after its close landed is the owner's now: it is listed taken, not counted closed (review 3004 F2).
  const applied = moves.filter((m) => m.appliedAt !== null && !(m.identifier !== null && taken.includes(m.identifier)));
  const closing = (m: (typeof applied)[number]): boolean => {
    if (stateLeft(m)) return true;
    const st = isObj(m.after.expect) ? (m.after.expect as Partial<IssueSnapshot>).state : undefined;
    return st === 'canceled' || st === 'completed';
  };
  return {
    created: applied.filter((m) => m.before === null).length,
    moved: applied.filter((m) => m.kind === 'issue' && m.before !== null && !closing(m)).length,
    closed: applied.filter((m) => m.kind === 'issue' && m.before !== null && closing(m)).length,
    left: map.entries.filter((e) => e.class === 'unclear').length,
    skipped,
  };
}

/** One entry as the Linear owner sends it: the visible identifier, and the Linear UUID only when the owner has it (D-8186). */
export interface ProposedEntry { identifier: string; issue?: string; class: MapClass; target?: MapEntry['target'] }
/** A map as the Linear owner sends it, shaped: resolved against the measured rows into a `MapBody` (`resolveMapProposal`). */
export interface MapProposal { team: string; entries: ProposedEntry[]; backlog?: MapBody['backlog']; epics?: MapBody['epics'] }

/** The map body a `plan map-propose` sends (`entries`, optional `backlog` and `epics`), shaped; the server fills `team` and
 *  `snapshot`. An entry names its issue by the visible identifier; the UUID is optional (D-8186). The deep checks are
 *  `resolveMapProposal`'s and `checkMap`'s; this refuses only a body of the wrong shape. */
export function parseMapProposal(body: unknown, team: string): { ok: true; proposal: MapProposal } | { ok: false; word: 'plan-bad-body'; detail: string } {
  const bad = (detail: string) => ({ ok: false as const, word: 'plan-bad-body' as const, detail });
  if (!isObj(body)) return bad('the body is not an object');
  const { entries, backlog, epics } = body;
  if (!Array.isArray(entries)) return bad('entries is not a list');
  const out: ProposedEntry[] = [];
  for (const e of entries) {
    if (!isObj(e) || typeof e['identifier'] !== 'string' || e['identifier'] === '' || !(MAP_CLASSES as readonly unknown[]).includes(e['class'])) return bad('an entry needs an identifier and a class');
    if ('issue' in e && typeof e['issue'] !== 'string') return bad("an entry's issue is not a string");
    const t = e['target'];
    if (t !== undefined && !isObj(t)) return bad(`${e['identifier']}: target is not an object`);
    for (const [k, v] of Object.entries(t ?? {})) {
      if (!['programme', 'epic', 'checkpoint', 'successor', 'ticketKey', 'kind', 'pr', 'reason'].includes(k) || typeof v !== 'string') return bad(`${e['identifier']}: target.${k}`);
    }
    out.push({
      identifier: e['identifier'], ...(typeof e['issue'] === 'string' ? { issue: e['issue'] } : {}), class: e['class'] as MapClass,
      ...(t === undefined ? {} : { target: t as MapEntry['target'] }),
    });
  }
  const groups = (v: unknown, key: 'slug' | 'programme'): boolean => v === undefined || (Array.isArray(v) && v.every((g) => isObj(g) && typeof g[key] === 'string' && Array.isArray(g['epics'])));
  if (!groups(backlog, 'slug')) return bad('backlog');
  if (!groups(epics, 'programme')) return bad('epics');
  return {
    ok: true,
    proposal: {
      team, entries: out,
      ...(backlog === undefined ? {} : { backlog: backlog as NonNullable<MapBody['backlog']> }),
      ...(epics === undefined ? {} : { epics: epics as NonNullable<MapBody['epics']> }),
    },
  };
}

/** Upper case for ASCII letters only: no other character folds, so no two different identifiers can compare equal by a
 *  locale's or Unicode's case rules. */
const asciiUpper = (s: string): string => s.replace(/[a-z]/gu, (c) => c.toUpperCase());
/** A proposal's entries resolved against the measured eligible rows (D-8186): each entry's issue is the row its identifier names
 *  (ASCII case-insensitive), with the row's own UUID and identifier, never the caller's spelling. A UUID the caller sent must
 *  be that row's. Coverage of a missing row stays `checkMap`'s. The first refusal, in the order sent, wins. */
export function resolveMapProposal(p: MapProposal, eligible: readonly IssueSnapshotRow[]):
  { ok: true; map: Omit<MapBody, 'snapshot'> } | { ok: false; word: 'map-incomplete' | 'plan-bad-body'; detail: string } {
  const entries: MapEntry[] = [];
  const seen = new Set<string>();
  for (const e of p.entries) {
    const want = asciiUpper(e.identifier);
    const candidates = eligible.filter((r) => asciiUpper(r.identifier) === want);
    const mismatch = { ok: false as const, word: 'plan-bad-body' as const, detail: `issue-mismatch:${e.identifier}` };
    if (candidates.length === 0) {
      if (e.issue !== undefined && eligible.some((r) => r.linearId === e.issue)) return mismatch;
      return { ok: false, word: 'map-incomplete', detail: `not-open:${e.identifier}` };
    }
    if (candidates.length > 1) return { ok: false, word: 'map-incomplete', detail: `ambiguous:${e.identifier}` };
    const row = candidates[0]!;
    if (e.issue !== undefined && e.issue !== row.linearId) return mismatch;
    if (seen.has(row.linearId)) return { ok: false, word: 'map-incomplete', detail: `twice:${row.identifier}` };
    seen.add(row.linearId);
    entries.push({ issue: row.linearId, identifier: row.identifier, class: e.class, ...(e.target === undefined ? {} : { target: e.target }) });
  }
  // D-8186, review 3350 F2: a superseded entry's successor that names an entry of this map by identifier in another ASCII case takes
  // that entry's canonical identifier (the apply sends it to Linear). An exact id of an entry, or anything naming nothing on the map,
  // is left as sent, so `checkMap`'s successor checks are the ones they were.
  const ids = new Set(entries.map((e) => e.issue));
  const canonical = new Map(entries.map((e) => [asciiUpper(e.identifier), e.identifier] as const));
  const settled = entries.map((e) => {
    const successor = e.class === 'superseded' ? e.target?.successor : undefined;
    const named = successor === undefined || ids.has(successor) ? undefined : canonical.get(asciiUpper(successor));
    return named === undefined ? e : { ...e, target: { ...e.target, successor: named } };
  });
  return { ok: true, map: { team: p.team, entries: settled, ...(p.backlog === undefined ? {} : { backlog: p.backlog }), ...(p.epics === undefined ? {} : { epics: p.epics }) } };
}

// ── Items and mails (§11.3; every one raised under `linear-sync`, acted on in the console only) ──

export const countsLine = (c: MapCounts): string =>
  `${c.created} to create, ${c.moved} to move, ${c.closed} to close, ${c.left} left as they are${c.skipped > 0 ? `, ${c.skipped} skipped as changed` : ''}`;

/** The map's `decide` item: Approve (recommended) or Return with a note to the Linear owner. */
export function mapItemInput(migrationId: number, team: string, owner: string, c: MapCounts): RaiseItemInput {
  return {
    program: LINEAR_SYNC_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'decide', neededBy: 'later', soonLabel: null, secretSlot: null,
    title: `Approve the Linear migration map for team ${team}`,
    why: `The Linear owner ${owner} proposed how team ${team}'s open issues fit the hierarchy: ${countsLine(c)}. Nothing changes in Linear until you approve it, and the report after it offers Put back.`,
    how: [
      'Read the counts, each programme\'s epics and checkpoints, and the issues grouped by class below.',
      'Approve: ccrc applies the map, each live programme\'s part at its next wave boundary, and raises a report when it is done.',
      'Return: write a note; it goes back to the Linear owner, who proposes again.',
    ],
    options: ['Approve', 'Return'], recommended: 0, recommendedWhy: 'The server checked that the map lists every open issue once and every target exists.',
    action: { verb: 'linear-map', migrationId },
  };
}
/** The report's `do` item: Put back (confirm) or Done. `done` names the finished programmes the map placed open tickets into:
 *  their initiatives are not forced to Completed (D-8796, point 6), and the report says so (review 2892 A6). */
export function reportItemInput(
  migrationId: number, team: string, c: MapCounts, done: readonly string[] = [], failed: readonly { identifier: string }[] = [],
): RaiseItemInput {
  // P9: a migration the executor finished with some issues given up on is "migrated with issue failures", and says so (final review F4).
  const failures = failed.length === 0 ? ''
    : ` It is migrated with ${failed.length} issue ${failed.length === 1 ? 'failure' : 'failures'}: Linear refused ${failed.map((f) => f.identifier).join(', ')}; the report lists each with its word.`;
  const doneLine = done.length === 0 ? ''
    : ` ${done.length === 1 ? 'Programme' : 'Programmes'} ${done.join(', ')} ${done.length === 1 ? 'is' : 'are'} done: each one's initiative stays active in Linear while its placed tickets are open.`;
  return {
    program: LINEAR_SYNC_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do', neededBy: 'later', soonLabel: null, secretSlot: null,
    title: `Linear migration report for team ${team}`,
    why: `The map for team ${team} is applied: ${c.created} created, ${c.moved} moved, ${c.closed} closed, ${c.skipped} skipped as changed, ${c.left} left.${failures} Team ${team} is now managed: ccrc keeps its Linear hierarchy.${doneLine}`,
    how: [
      'Read the counts and the full list below.',
      'Done: the report closes, and the next team may start.',
      'Put back: ccrc reverses every move from its record, cancels what it created (nothing is deleted), and lists any issue moved since.',
    ],
    options: null, action: { verb: 'linear-report', migrationId },
  };
}
/** The mail asking the team's Linear owner for the map (Task 7.2), deduped by its subject. */
export function proposeMail(migrationId: number, team: string, project: string, followUp: readonly string[] = [], by: MigrationStarter | null = null): { subject: string; body: string } {
  return {
    subject: followUp.length === 0 ? `linear migration ${migrationId}: propose the map for team ${team}`
      : `linear migration ${migrationId}: propose a follow-up map for team ${team} (${followUp.length} skipped)`,
    body: [
      `You are the Linear owner of project ${project}, whose team ${team} is to be reshaped into ccrc's hierarchy (migration ${migrationId}).`,
      followUp.length === 0
        ? 'Read the team\'s open issues, then send the map with `ccrc-api plan map-propose ' + team + ' --json -` (references/plan.md, "The migration map").'
        : `A follow-up map covers only the issues skipped as changed: ${followUp.join(', ')}. Send it with \`ccrc-api plan map-propose ${team} --json -\`.`,
      `${by === 'rollout' ? 'The automatic rollout approves it' : 'The operator approves it in the console'}; nothing in Linear changes before that.`,
    ].join('\n'),
  };
}
/** The mail asking a live programme's coordinator to declare its plan before the map places its issues (§10.1). */
export function declareMail(migrationId: number, team: string, slug: string): { subject: string; body: string } {
  return {
    subject: `linear migration ${migrationId}: declare the plan of ${slug} first`,
    body: `Team ${team} is being reshaped into ccrc's hierarchy. Programme ${slug} is live and has no declared plan: declare its epics (with their waves) and checkpoints with \`ccrc-api plan put ${slug}\`, so the team's Linear owner can place its open issues onto them. A map never rewrites your plan.`,
  };
}
/** The operator's Return, mailed to the Linear owner with its note. */
export function returnMail(migrationId: number, team: string, note: string, at: number): { subject: string; body: string } {
  return {
    subject: `linear migration ${migrationId}: the map for team ${team} came back at ${new Date(at).toISOString()}`,
    body: `The operator returned the map for team ${team} with this note:\n\n${note}\n\nPropose it again with \`ccrc-api plan map-propose ${team} --json -\`.`,
  };
}
