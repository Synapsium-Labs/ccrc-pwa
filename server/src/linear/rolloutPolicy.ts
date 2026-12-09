// L1, pure: the automatic rollout's decider (wave 9, D-9221). It reads plain facts the caller resolved (routes, owners, shares,
// the switch, the pilot's stored identity) and answers one step; it does no I/O and takes no clock but the `now` it is given.
// The L4 lane acts on the step inside the coordination serialiser, after a fresh read.
import {
  LINEAR_SYNC_PROGRAMME, type AutoTicketChoice, type MapCounts, type MigrationStarter, type MigrationState, type MigrationWaitingWhy,
  type PilotUnprovenWhy, type RolloutHold, type RolloutShareWord, type RolloutStatus, type RolloutWord,
} from '../../../shared/plan.js';
import type { RaiseItemInput } from '../coord/ledgersStore.js';
import { countsLine, migrationSettled, putBackVerdict, type MigrationFacts } from './migrationPolicy.js';

// ── The pilot (P1, P2): ccrc's own project's team, proven by the stored migration home ──

/** A migration row as the rollout reads it. `project` is the stored migration home (`null` before it was recorded). */
export interface RolloutRow {
  id: number; workspaceId: string; teamKey: string; project: string | null; state: MigrationState; startedBy: MigrationStarter;
  itemId: number | null; reportItemId: number | null; reportDoneAt: number | null; putBackAskedAt: number | null; waitingWhy: MigrationWaitingWhy[];
}
export interface PilotIdentity { workspaceId: string; teamKey: string; project: string }
/** What the caller measured: the release source's repository, the projects whose measured slug equals it, and the pin if one is stored. */
export interface PilotEvidence {
  release: { owner: string; repo: string } | null;
  ownProjects: { project: string; route: { workspaceId: string; teamKey: string } | 'unresolved' }[];
  persisted: PilotIdentity | null;
}
export type PilotVerdict =
  | { kind: 'unproven'; why: PilotUnprovenWhy }
  | { kind: 'adopt'; pilot: PilotIdentity }
  | { kind: 'open' | 'reversed' | 'done'; pilot: PilotIdentity; rowId: number };

/** The one team comparison and the one "newest row" pick of the rollout (the lane imports them; there is no second copy). */
export const sameTeam = (a: { workspaceId: string; teamKey: string }, b: { workspaceId: string; teamKey: string }): boolean =>
  a.workspaceId === b.workspaceId && a.teamKey === b.teamKey;
export const newest =<R extends { id: number }>(rows: readonly R[]): R | undefined => rows.reduce<R | undefined>((n, r) => (n === undefined || r.id > n.id ? r : n), undefined);

/** Whether the pinned team's reshape is open, reversed or done, from its newest row in its workspace alone: an older done
 *  row, another workspace's row or another team's row never speaks for it, and a repeat attempt needs its own done report. */
function pinnedVerdict(pilot: PilotIdentity, rows: readonly RolloutRow[]): PilotVerdict {
  const last = newest(rows.filter((r) => sameTeam(r, pilot)));
  if (last === undefined) return { kind: 'unproven', why: 'not-reshaped' };
  if (last.project !== pilot.project) return { kind: 'unproven', why: last.project === null ? 'home-unrecorded' : 'home-mismatch' };
  if (last.state === 'put-back' || last.state === 'failed' || last.putBackAskedAt !== null) return { kind: 'reversed', pilot, rowId: last.id };
  return { kind: last.state === 'applied' && last.reportDoneAt !== null ? 'done' : 'open', pilot, rowId: last.id };
}

/** P1: with a pin stored it is read, and a current route naming another team is `relinked` (an empty or unresolved list does
 *  not unseat it). With none, the release source, an own project, its route and the retained provenance must agree. */
export function pilotOf(e: PilotEvidence, rows: readonly RolloutRow[]): PilotVerdict {
  if (e.persisted !== null) {
    const pin = e.persisted;
    const moved = e.ownProjects.some((p) => p.route !== 'unresolved' && !sameTeam(p.route, pin));
    return moved ? { kind: 'unproven', why: 'relinked' } : pinnedVerdict(pin, rows);
  }
  if (e.release === null) return { kind: 'unproven', why: 'no-release-source' };
  if (e.ownProjects.length === 0) return { kind: 'unproven', why: 'no-own-project' };
  const routes = e.ownProjects.map((p) => p.route);
  if (routes.some((r) => r === 'unresolved')) return { kind: 'unproven', why: 'own-route-unresolved' };
  const routed = routes.filter((r): r is { workspaceId: string; teamKey: string } => r !== 'unresolved');
  const t = routed[0]!;
  if (routed.some((r) => !sameTeam(r, t))) return { kind: 'unproven', why: 'contradictory' };
  const own = new Set(e.ownProjects.map((p) => p.project));
  const fromOwn = rows.filter((r) => r.project !== null && own.has(r.project));
  if (fromOwn.length === 0) {
    const ofT = rows.filter((r) => sameTeam(r, t));
    if (ofT.some((r) => r.project === null)) return { kind: 'unproven', why: 'home-unrecorded' };
    return { kind: 'unproven', why: ofT.length > 0 ? 'home-mismatch' : 'not-reshaped' };
  }
  if (fromOwn.some((r) => !sameTeam(r, t))) return { kind: 'unproven', why: 'history-contradicts' };
  return { kind: 'adopt', pilot: { workspaceId: t.workspaceId, teamKey: t.teamKey, project: newest(fromOwn)!.project! } };
}

// ── The order (P10): a share only ranks, it never gates ──

export interface TeamRef { workspaceId: string; teamKey: string; project: string }
export interface TeamShare { workspaceId: string; teamKey: string; open: number; unmarked: number; word: RolloutShareWord; attempts: number; retryAt: number | null }

/** P10: how long a refused share read waits before it is tried again, by the attempts made so far (the Retry-After of a 429 may be
 *  longer, never shorter), and how many attempts end it as a final `unmeasured` share. */
export const SHARE_RETRY_MS: readonly number[] = [5 * 60_000, 15 * 60_000, 60 * 60_000, 6 * 60 * 60_000];
export const SHARE_READ_ATTEMPTS = 4;
/** P11: how many times one closed issue is read again (a rate refusal counts) before its result is `unknown`. */
export const REREAD_ATTEMPTS = 3;

const byKey = (a: TeamRef, b: TeamRef): number => (a.teamKey < b.teamKey ? -1 : a.teamKey > b.teamKey ? 1 : 0);
const RANK: Readonly<Record<RolloutShareWord, number>> = { measured: 0, 'too-many': 1, unmeasured: 2, deferred: 3 };
const ratio = (s: TeamShare): number => (s.open <= 0 ? 0 : s.unmarked / s.open);
/** Spec §3 "Hand-edited share" (D-9494): a measured unmarked share above this bound is edited by hand and waits for every other ranked team. */
export const HAND_EDITED_BOUND = 0.2;
export const handEdited = (s: TeamShare | undefined): boolean => s !== undefined && s.word === 'measured' && ratio(s) > HAND_EDITED_BOUND;

/** The team to measure and the team to pick, in the first workspace holding one that can be either now: the pilot's workspace,
 *  then the rest by id. A workspace whose only ready teams are deferred and not due is passed over. A hand-edited team (D-9494) waits
 *  for every other ready team in its workspace, including one whose share read is still deferred and not due (D-9517): a workspace
 *  whose head is hand-edited while such a peer waits yields no pick and is passed over, as a deferred-only workspace is, so later
 *  workspaces are measured and started meanwhile. When nothing anywhere can be measured or picked, the answer is
 *  `{ measure: null, pick: null, waitingShare }`. An ordinary head beside a waiting peer is still picked. */
export function rolloutOrder(ready: readonly TeamRef[], shares: readonly TeamShare[], pilotWorkspace: string | null, now: number):
  { measure: TeamRef | null; pick: TeamRef | null; waitingShare: TeamRef[] } {
  const shareOf = (t: TeamRef): TeamShare | undefined => shares.find((s) => sameTeam(s, t));
  type Cls = { t: TeamRef; share: TeamShare | undefined; kind: 'measure' | 'rank' | 'wait' };
  const classed = (t: TeamRef): Cls => {
    const share = shareOf(t);
    if (share === undefined) return { t, share, kind: 'measure' };
    if (share.word === 'deferred') return { t, share, kind: share.retryAt === null || share.retryAt <= now ? 'measure' : 'wait' };
    return { t, share, kind: 'rank' };
  };
  const all = [...ready].sort(byKey).map(classed);
  const waitingShare = all.filter((c) => c.kind === 'wait').map((c) => c.t);
  const workspaces = [...new Set(ready.map((t) => t.workspaceId))].sort((a, b) => (a === pilotWorkspace ? -1 : b === pilotWorkspace ? 1 : a < b ? -1 : a > b ? 1 : 0));
  for (const ws of workspaces) {
    const here = all.filter((c) => c.t.workspaceId === ws);
    const measure = here.find((c) => c.kind === 'measure');
    if (measure !== undefined) return { measure: measure.t, pick: null, waitingShare };
    const ranked = here.filter((c) => c.kind === 'rank').sort((a, b) =>
      Number(handEdited(a.share)) - Number(handEdited(b.share)) || RANK[a.share!.word] - RANK[b.share!.word] || (a.share!.word === 'measured' ? ratio(a.share!) - ratio(b.share!) : 0) || byKey(a.t, b.t));
    // D-9494, D-9517: a hand-edited head waits for a peer whose share read is still deferred: this workspace is passed over.
    if (ranked.length > 0 && handEdited(ranked[0]!.share) && here.some((c) => c.kind === 'wait')) continue;
    if (ranked.length > 0) return { measure: null, pick: ranked[0]!.t, waitingShare };
  }
  return { measure: null, pick: null, waitingShare };
}

// ── The step ──

export type TeamsRead = { ready: TeamRef[]; noOwner: TeamRef[]; ownerUnmeasured: TeamRef[]; unresolved: { teamKey: string; why: 'team-ambiguous' | 'no-slot' }[] } | { unmeasurable: true };
export interface RolloutFacts {
  choice: AutoTicketChoice | 'unreadable'; pilot: PilotVerdict; rows: readonly RolloutRow[]; teams: TeamsRead; shares: readonly TeamShare[];
  ownerLive: (workspaceId: string, teamKey: string) => boolean | null; summaryItemId: number | null; completedAt: number | null; collectLeft: number; now: number;
}
export type RolloutStep =
  | { kind: 'hold' }
  | { kind: 'adopt-pilot'; pilot: PilotIdentity }
  | { kind: 'approve' | 'done'; migrationId: number; itemId: number }
  | { kind: 'measure' | 'start'; team: TeamRef }
  | { kind: 'collect' } | { kind: 'summarise' } | { kind: 'complete' };

/** A queued Put back: the request waits to drain (`migrationSettled` counts it unsettled, P5). */
const queuedPutBack = (r: RolloutRow): boolean => r.putBackAskedAt !== null && (r.state === 'applied' || r.state === 'failed');
const unsettled = (r: RolloutRow): boolean => !migrationSettled(r);

const resolvedOf = (t: Exclude<TeamsRead, { unmeasurable: true }>): TeamRef[] => [...t.ready, ...t.noOwner, ...t.ownerUnmeasured];

/** P12: the routing is fully measured and every linked team, the pilot included, has its newest row applied with its report
 *  done; no team waits, is unresolved, failed its cutover or was put back. */
export function rolloutComplete(f: RolloutFacts): boolean {
  if (f.choice === 'unreadable' || 'unmeasurable' in f.teams || f.pilot.kind !== 'done') return false;
  const t = f.teams;
  // A team without a live owner blocks only while it is still to migrate: the `every` below needs its newest row applied and done, so
  // a migrated team (the pilot included) counts whatever its owner's presence is now.
  if (t.unresolved.length > 0) return false;
  const all = resolvedOf(t);
  if (all.length === 0) return false;
  return all.every((team) => {
    const last = newest(f.rows.filter((r) => sameTeam(r, team)));
    return last !== undefined && last.state === 'applied' && last.reportDoneAt !== null && last.putBackAskedAt === null;
  });
}

const holdReason = (r: RolloutRow, ownerLive: RolloutFacts['ownerLive']): RolloutHold => {
  if ((r.state === 'proposing' || r.state === 'proposed') && !(r.state === 'proposed' && r.itemId !== null)) {
    return ownerLive(r.workspaceId, r.teamKey) === false ? 'owner-missing' : 'map-waiting';
  }
  if (r.waitingWhy.includes('live-programme')) return 'live-wave';
  if (r.waitingWhy.includes('write-uncertain')) return 'write-uncertain';
  if (queuedPutBack(r)) return 'put-back-queued';
  return 'applying';
};

export function rolloutStep(f: RolloutFacts): { step: RolloutStep; ownerItems: TeamRef[]; status: RolloutStatus } {
  // A team whose owner is unmeasured waits like an unresolved one: the status never leaves it out.
  const unresolved = 'unmeasurable' in f.teams ? [] : [...f.teams.unresolved.map((u) => u.teamKey), ...f.teams.ownerUnmeasured.map((t) => t.teamKey)];
  const status = (word: RolloutWord, o: Partial<RolloutStatus> = {}): RolloutStatus => ({
    word, hold: null, why: null, team: null, next: null, waitingOwner: [], waitingShare: [], unresolved, summaryItemId: f.summaryItemId, completedAt: f.completedAt, ...o,
  });
  const hold = (word: RolloutWord, ownerItems: TeamRef[], o: Partial<RolloutStatus> = {}) => ({ step: { kind: 'hold' } as RolloutStep, ownerItems, status: status(word, o) });

  // 1. nothing is measured
  if (f.choice === 'unreadable' || 'unmeasurable' in f.teams) return hold('unmeasured', []);
  const teams = f.teams;
  // 2. the pilot
  const p = f.pilot;
  if (p.kind === 'unproven') return hold('pilot-unproven', [], { why: p.why });
  if (p.kind === 'adopt') return { step: { kind: 'adopt-pilot', pilot: p.pilot }, ownerItems: [], status: status('pilot-open', { team: p.pilot.teamKey, next: 'adopt-pilot' }) };
  if (p.kind === 'open') return hold('pilot-open', [], { team: p.pilot.teamKey });
  if (p.kind === 'reversed') return hold('pilot-reversed', [], { team: p.pilot.teamKey });

  // 5 (computed first: the owner items read it) the resolved teams less the pilot and any team already finished or reversed
  const finished = new Set(f.rows.filter((r) => r.state === 'applied' || r.state === 'failed' || r.state === 'put-back').map((r) => `${r.workspaceId}/${r.teamKey}`));
  const remaining = resolvedOf(teams).filter((t) => !sameTeam(t, p.pilot) && !finished.has(`${t.workspaceId}/${t.teamKey}`));
  const remainingKey = new Set(remaining.map((t) => `${t.workspaceId}/${t.teamKey}`));
  const stillNoOwner = teams.noOwner.filter((t) => remainingKey.has(`${t.workspaceId}/${t.teamKey}`));
  // 3. owner items, whatever holds below
  const ownerItems = f.choice === 'on' ? stillNoOwner : [];
  const waitingOwner = stillNoOwner.map((t) => t.teamKey);

  // 4. an unsettled row
  const open = f.rows.filter(unsettled).sort((a, b) => a.id - b.id);
  const act = open.find((r) => r.startedBy === 'rollout' && ((r.state === 'proposed' && r.itemId !== null) ||
    (r.state === 'applied' && r.reportDoneAt === null && r.putBackAskedAt === null && r.reportItemId !== null)));
  if (act !== undefined) {
    const proposed = act.state === 'proposed';
    return { step: { kind: proposed ? 'approve' : 'done', migrationId: act.id, itemId: (proposed ? act.itemId : act.reportItemId)! }, ownerItems,
      status: status('migrating', { team: act.teamKey, next: proposed ? 'approve' : 'done', waitingOwner }) };
  }
  const first = open[0];
  if (first !== undefined) {
    if (first.startedBy === 'operator') return hold('by-hand', ownerItems, { team: first.teamKey, waitingOwner });
    return hold('migrating', ownerItems, { team: first.teamKey, hold: holdReason(first, f.ownerLive), waitingOwner });
  }

  // 6. measure or start
  let waitingShare: TeamRef[] = [];
  if (f.choice === 'on') {
    const ready = teams.ready.filter((t) => remainingKey.has(`${t.workspaceId}/${t.teamKey}`));
    const o = rolloutOrder(ready, f.shares, p.pilot.workspaceId, f.now);
    waitingShare = o.waitingShare;
    if (o.measure !== null) return { step: { kind: 'measure', team: o.measure }, ownerItems, status: status('measuring', { team: o.measure.teamKey, next: 'measure', waitingOwner }) };
    if (o.pick !== null) return { step: { kind: 'start', team: o.pick }, ownerItems, status: status('migrating', { team: o.pick.teamKey, next: 'start', waitingOwner }) };
  }
  const waiting = waitingShare.map((t) => t.teamKey);
  const resting = (): RolloutWord =>
    f.completedAt !== null ? 'complete'
      : f.choice === 'on' && waitingOwner.length > 0 ? 'waiting-owner'
        : f.choice === 'on' && waiting.length > 0 ? 'waiting-share'
          : f.choice === 'off' ? 'off' : 'summarised';

  // 7. the summary, once nothing is in flight and no team is due for a share read
  if (f.summaryItemId === null && waiting.length === 0) {
    if (f.collectLeft > 0) return { step: { kind: 'collect' }, ownerItems, status: status('collecting', { next: 'collect', waitingOwner }) };
    return { step: { kind: 'summarise' }, ownerItems, status: status(resting(), { next: 'summarise', waitingOwner }) };
  }
  // 8. complete, once
  if (f.completedAt === null && rolloutComplete(f)) return { step: { kind: 'complete' }, ownerItems, status: status('complete', { next: 'complete', waitingOwner }) };
  // 9. rest
  return hold(resting(), ownerItems, { waitingOwner, waitingShare: waiting });
}

// ── The summary item, the notes and the feed line (P11) ──

export const TEAM_OUTCOMES = ['migrated', 'migrated-with-failures', 'failed-cutover', 'put-back', 'waiting-owner', 'unresolved'] as const;
export type TeamOutcomeWord = (typeof TEAM_OUTCOMES)[number];
export interface TeamOutcome {
  teamKey: string; workspaceId: string; migrationId: number | null; reportItemId: number | null;
  /** The report item whose Put back admits this team's row now (`putBackItemOf`), else null (review fix round 1, F5). */
  putBackItemId: number | null; outcome: TeamOutcomeWord; startedBy: MigrationStarter; pilot: boolean;
  /** D-9494: the team's measured share is above `HAND_EDITED_BOUND` (`handEdited`). */
  handEdited: boolean;
  failed: { identifier: string; word: string }[]; failure: { word: string; object: string } | null; reopened: string[]; unknown: string[];
  moved: number; left: number; skipped: number; rateLimited: boolean;
}
const OUTCOME_WORDS: Readonly<Record<TeamOutcomeWord, string>> = {
  migrated: 'migrated', 'migrated-with-failures': 'migrated with issue failures', 'failed-cutover': 'failed cutover', 'put-back': 'put back',
  'waiting-owner': 'waiting for an owner', unresolved: 'unresolved',
};
const teamLine = (t: TeamOutcome): string => {
  const parts = [OUTCOME_WORDS[t.outcome]];
  if (t.migrationId !== null) parts.push(`migration ${t.migrationId}, ${t.moved} moved since by hand, ${t.left} left, ${t.skipped} skipped`);
  if (t.putBackItemId !== null) parts.push(`Put back from item ${t.putBackItemId}`);
  if (t.pilot) parts.push('the pilot');
  if (t.handEdited) parts.push('edited by hand');   // D-9494
  if (t.failure !== null) parts.push(`${t.failure.word} on ${t.failure.object}`);
  if (t.failed.length > 0) parts.push(`issues that failed: ${t.failed.map((i) => `${i.identifier} (${i.word})`).join(', ')}`);
  if (t.reopened.length > 0) parts.push(`reopened: ${t.reopened.join(', ')}`);
  if (t.unknown.length > 0) parts.push(`not known after re-reading: ${t.unknown.join(', ')}`);
  if (t.rateLimited) parts.push('rate limited');
  return `${t.teamKey}: ${parts.join('; ')}`;
};

/** F5: the report item a summary links for Put back, only while the existing gate admits the row now: not put back, not asked,
 *  not followed by the team's next migration, and with a report item to act on. No second action: the report's own control acts. */
export const putBackItemOf = (m: MigrationFacts, rows: readonly MigrationFacts[]): number | null =>
  putBackVerdict(m, rows).ok && m.putBackAskedAt === null ? m.reportItemId : null;

/** The one summary the rollout raises, a point-in-time snapshot: a team still waiting or unresolved is listed as such, never as a success. */
export function rolloutSummaryInput(teams: readonly TeamOutcome[]): RaiseItemInput {
  const counts = TEAM_OUTCOMES.map((w) => ({ w, n: teams.filter((t) => t.outcome === w).length })).filter((c) => c.n > 0);
  return {
    program: LINEAR_SYNC_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do', neededBy: 'later', soonLabel: null, secretSlot: null,
    title: `Linear rollout summary: ${counts.length === 0 ? 'no teams' : counts.map((c) => `${c.n} ${OUTCOME_WORDS[c.w]}`).join(', ')}`,
    why: 'The rollout has nothing more in flight. This is how each team stood when it was written: a team that still waits or is unresolved is not counted as migrated, and a later change raises no second summary.',
    how: teams.map(teamLine),
    // Collaboration spec §4.3 (D-9315): this actionless server raise states the operator's reservation.
    operatorClass: 'O8',
    classProof: 'Operator ruling 2026-11-30 (Linear hierarchy decisions): problems the rollout meets are dealt with after rollout.',
    options: null, action: null,
  };
}
/** The title of the rollout's own "name an owner" item: the team and its project, so two workspaces' same key read apart. Words only:
 *  nothing keys on the title (an open `linear-owner` action for the project stands for it, review fix round 1, F3). */
export const rolloutOwnerItemTitle = (team: string, project: string): string => `Name a Linear owner so the rollout can migrate team ${team} (project ${project})`;
/** The operator's item for a team the rollout cannot start for want of a live Linear owner (its own text: the inbound path's
 *  "issues were filed outside ccrc" is not true here). It keeps the Name control of `linear-owner`. `live` are the coordinators live now. */
export function rolloutOwnerItemInput(team: string, project: string, live: readonly string[]): RaiseItemInput {
  return {
    program: LINEAR_SYNC_PROGRAMME, runId: null, raisedBy: 'ccrc', kind: 'do', neededBy: 'later', soonLabel: null, secretSlot: null,
    title: rolloutOwnerItemTitle(team, project),
    why: `The automatic rollout cannot start team ${team} until its project ${project} names a live Linear owner. The other teams go on without it.`,
    how: [
      live.length === 0 ? 'No coordinator is live now: start the coordinator that should own this team, then choose it.' : `Coordinators live now: ${live.join(', ')}.`,
      "Choose one with this item's Name control: the rollout then migrates the team in its turn, and this item closes.",
    ],
    options: null, action: { verb: 'linear-owner', project },
  };
}
/** The note the rollout leaves when it approves a map in the operator's place. */
export const rolloutApprovalNote = (c: MapCounts): string => `Approved by the automatic rollout: ${countsLine(c)}.`;
/** The note the rollout leaves when it closes a report: nothing is waited on, a problem is reported. */
export const rolloutDoneNote = (c: MapCounts): string =>
  `Closed by the automatic rollout: ${c.created} created, ${c.moved} moved, ${c.closed} closed, ${c.left} left, ${c.skipped} skipped as changed. Put back stays available.`;
/** P10: what a refused share read becomes, from the attempts made before it and the Retry-After a rate refusal carried (null: none). The
 *  fourth attempt is the final `unmeasured`; any earlier one is `deferred` until the later of its backoff and the Retry-After. */
export function shareRefusalVerdict(priorAttempts: number, retryAfterS: number | null, now: number):
  { word: 'unmeasured'; attempts: number; retryAt: null } | { word: 'deferred'; attempts: number; retryAt: number } {
  const attempts = priorAttempts + 1;
  if (attempts >= SHARE_READ_ATTEMPTS) return { word: 'unmeasured', attempts, retryAt: null };
  return { word: 'deferred', attempts, retryAt: now + Math.max(SHARE_RETRY_MS[attempts - 1]!, (retryAfterS ?? 0) * 1000) };
}

/** P11: what one re-read of a closed issue records. A result ends it; a non-rate refusal or a missing issue is `unknown` at once; a rate
 *  refusal counts and is `unknown` only at the attempt cap (`tries` counts this attempt). null: no result yet. */
export function rereadVerdict(read: 'closed' | 'reopened' | 'gone' | 'rate' | 'refused', tries: number): 'reopened' | 'closed' | 'unknown' | null {
  if (read === 'closed' || read === 'reopened') return read;
  return read === 'rate' && tries < REREAD_ATTEMPTS ? null : 'unknown';
}

/** P11: a team's word in the summary, from its newest row (null: none) and whether it waits for an owner. A team never started that
 *  waits for no owner (the switch is Off, or its owner is unmeasured) is `unresolved`. */
export function teamOutcomeOf(row: { state: MigrationState; putBackAskedAt: number | null; failedIssues: number } | null, waitsForOwner: boolean): TeamOutcomeWord {
  if (row === null) return waitsForOwner ? 'waiting-owner' : 'unresolved';
  if (row.state === 'failed') return 'failed-cutover';
  if (row.state === 'put-back' || row.putBackAskedAt !== null) return 'put-back';
  if (row.state === 'applied') return row.failedIssues > 0 ? 'migrated-with-failures' : 'migrated';
  return 'unresolved';
}

export type RolloutAct = 'adopt' | 'measure' | 'start' | 'approve' | 'done' | 'collect' | 'summarise' | 'complete';
/** One feed line for an act of the lane. `detail` is the caller's own words, never Linear text. */
export const rolloutFeed = (act: RolloutAct, team: string, detail: string): string => `rollout ${act} ${team}: ${detail}`;
