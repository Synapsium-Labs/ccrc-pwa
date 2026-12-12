// The Overlord's designation deciders (Overlord W1, designation A, plan Task 2; spec §3.1, §3.4 C46 and C56). Ring L1,
// context C5: pure decisions over facts the door gathers. It imports L0, `poolrule.ts` and `sessionReading.ts` (L1) only, makes no I/O and
// reads no clock (`nowS` rides in the facts). `designateVerdict` (Start the Overlord's refusals, in order, and the one
// create it allows), `overlordAccounts` (C56's ordered account list and the count that gates it), `retireVerdict` (what a
// retire does to the row it reads), and the Settings doors' (designation C): `modelClassVerdict`, `setWidens` and
// `accountSetVerdict`, with the step-up each door asks; and designation B's `rebindVerdict`, `overlordBodyOf`, `restartVerdict` and
// `pendingDeadlineOf` (Rebind, Restart, and the deadline sweep's one action per pass), and `renewalSetOf` (the write-set step).
import { DEAD_CAUSES, type BuildAgreement, type DeadCause, type FleetSession } from '../../../shared/api.js';
import { OVERLORD_HISTORY_OP } from '../../../shared/agent-protocol.js';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, LAUNCH_PROFILE_LANE, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import { DESIGNATE_CCD_WORDS, DESIGNATE_SERVER_WORDS } from '../../../shared/overlord-designation.js';
import type { AttemptAction, DesignationRead, DesignationView, OverlordModelClass, RebindSaw, SettleFact } from '../../../shared/overlord-designation.js';
import { orgSpread, type OrgSpread } from '../../../shared/accountOrg.js';
import type { ProjectedHome } from '../../../shared/api.js';
import { poolSetSpelling } from '../../../shared/poolset.js';
import type { PoolSet } from '../../../shared/poolset.js';
import type { Roster } from '../../../shared/roster.js';
import { poolRule } from '../../../shared/poolrule.js';
import { serviceability } from '../../../shared/serviceability.js';
import type { LaneFacts } from '../../../shared/serviceability.js';
import { heldOutOfList, type AccountHoldsRead } from '../../../shared/renewal-readings.js';
import type { AccountLimits } from '../limits.js';
import { parsePoolAnswer, poolRostered, resolvedAccountPool } from '../poolrule.js';
import { rowStanding } from '../sessionReading.js';
import { historyUnreachableText, type HistoryAgentChoice, type HistoryLink } from './overlordHistory.js';

// ── the lanes and the history op a start needs (overlord-v1's guard, call 1887; the plan's entry rows E11 and E18) ─────────

/** The lane-arm rows the Overlord's body needs live before a Start or a rebind places it: its renewals (`continuity`), its
 *  launch profile (`launch-profile`), and its anchor card (`anchor-slot`: in shadow the hook prints today's role card, which
 *  tells the body it is a coordinator). Read, and named on the refusal, in this order. The same three as the replay quiz's
 *  `W1A_ARM_ROWS` today, and legitimately a list of its own: that one is the lanes the quiz baseline guards, which any later
 *  W1a lane joins, and this one is what a start needs, which a later lane joins only by a ruling of its own. */
export const DESIGNATE_LANES: readonly LaneArmLane[] = [CONTINUITY_LANE, LAUNCH_PROFILE_LANE, ANCHOR_SLOT_LANE];
/** How a lane that is not live reads on the refusal, and nothing else rides it (the store's own detail is the server log's):
 *  `shadow` (stored shadow, or never written, as the lane-arm owner reads an absent row), `gated` (stored live while its gate
 *  is closed) or `unread` (the row could not be read, or holds a token this build does not know: never live, never shadow). */
export type LaneReading = 'shadow' | 'gated' | 'unread';
export interface UnarmedLane { readonly lane: LaneArmLane; readonly reads: LaneReading }
/** One lane's reading from the lane-arm owner's own view (`laneArm.ts#laneArmRowViewOf`), or null while it is live. A lane the
 *  door handed no view for reads `unread`. */
export function laneReadingOf(v: LaneArmRowView | undefined): LaneReading | null {
  if (v === undefined) return 'unread';
  if (v.live) return null;
  if (v.stored === 'shadow' || v.stored === 'absent') return 'shadow';
  return v.stored === 'live' ? 'gated' : 'unread';
}
const unarmedLanes = (views: readonly LaneArmRowView[]): readonly UnarmedLane[] => DESIGNATE_LANES.flatMap((lane) => {
  const reads = laneReadingOf(views.find((v) => v.lane === lane));
  return reads === null ? [] : [{ lane, reads }];
});
/** The history op's reading for a start (E18): the history door's own chooser over the agent links
 *  (`overlordHistory.ts#historyAgentFor`), one connected agent serving it or not (none, or several). It is asked only in remote
 *  mode: a server with no fleet link by configuration (local mode, `DesignateFacts.fleetMode`) is not asked and not refused
 *  (call 1887's ruling 5b and call 1893: a single-box install can Start). The mode is the configuration's, never read from the
 *  list's length (call 1941, review 4172 F1): in local mode the list holds the server's own fleet state, which serves no op. */
export type HistoryAgentFact = HistoryAgentChoice<HistoryLink>['kind'];

/** The ccd words the create itself needs, past `DESIGNATE_CCD_WORDS`' first five, are in that list already (the eight). */
export interface AccountFacts {
  readonly roster: Roster; readonly limits: Readonly<Record<string, AccountLimits>>;
  readonly edges: ReadonlyMap<string, readonly string[]>;
  /** One entry per roster account, built by the door with `limits.ts#laneFactsOf`; a missing entry is unmeasured. */
  readonly lanes: Readonly<Record<string, LaneFacts>>;
  readonly nowS: number;
  /** The standing account holds (renewal readings PR H, §3.6; `continuity/accountHolds.ts#accountHolds`), read once per call by
   *  every caller that builds these facts. Unread: the list is the unfiltered one, marked `unread`, never an empty one. */
  readonly held: AccountHoldsRead;
}

export interface DesignateFacts {
  readonly read: DesignationRead;
  readonly ccdWords: readonly string[] | null;          // the fleet state's `ccdVerbs`; null is no evidence
  readonly serverWords: readonly string[];               // `SERVER_CAPS`
  readonly builds: BuildAgreement;
  readonly probe: ReturnType<typeof parsePoolAnswer>;    // asked of the id the door minted (plan question 2)
  readonly model: OverlordModelClass; readonly accountPools: PoolSet;
  readonly accounts: AccountFacts;
  /** The door's `projectHome(…, { state: 'set', set }, …)`; `null` is no lane placeable, and the pick falls back. */
  readonly home: ProjectedHome | null;
  /** The lane-arm owner's view of each of `DESIGNATE_LANES` (step 3b). */
  readonly lanes: readonly LaneArmRowView[];
  /** The server's fleet mode, from its configuration (`config.ts#FleetMode`): step 2's history arm asks remote mode only. */
  readonly fleetMode: 'local' | 'remote';
  /** Whether the history op is served (step 2's arm, E18), asked in remote mode only. */
  readonly historyAgent: HistoryAgentFact;
}

/** The kebab words this decider and its store (`overlordDesignationStore.ts`) spell as literals that are no wire refusal:
 *  the verdicts' acts, the store's answers, the body adapter's ccd verbs, and the words of the reads they take (`PoolAnswerRead`'s `not-run`, the set
 *  side's `set-side`, ccd's `pool-set` word, `DesignationRead`'s `not-designated`, the read door's `unknown-pool` warning and the create door's attempt outcome `create-failed` and the first prompt's `INJECTED_PROMPTS` key). The mail-routes kebab census admits
 *  them through `isDesignationKebab`; a refusal the door answers is `OVERLORD_REFUSALS`' and admitted there. */
export const DESIGNATION_KEBABS = ['refuse-input', 'retire-live', 'cancel-pending', 'not-designated', 'not-pending',
  'generation-set', 'bad-outcome', 'not-run', 'set-side', 'pool-set', 'unknown-pool', 'create-failed', 'overlord-first-prompt',
  // the body adapter's ccd verbs and the `ws-add` refusal words it reads (`overlordBody.ts`, `workspaceCreate.ts#classifyAddFailure`)
  'project-add', 'ws-add', 'keep-awake', 'account-refused', 'slug-taken', 'bad-slug',
  // the Settings doors (designation C): the gate's own refusal word the set decider re-asks, and the set door's op-key stem
  'step-up-required', 'account-set',
  // designation B: the deadline sweep's attempt outcomes and settle fact, and `rebindPending`'s refusal
  'deadline-passed', 'authority-unrecorded', 'no-report', 'attempt-pending'] as const;
export const isDesignationKebab = (w: string): boolean => (DESIGNATION_KEBABS as readonly string[]).includes(w);

export type DesignateVerdict =
  | { readonly act: 'refuse'; readonly word: 'overlord-exists' | 'capability-missing' | 'launch-profile-unmet'
      | 'overlord-single-account' | 'overlord-lanes-unarmed'; readonly detail: string;
      readonly needs?: readonly string[]; readonly count?: number; readonly lanes?: readonly UnarmedLane[] }
  | { readonly act: 'refuse-input'; readonly why: 'unspellable' }
  | { readonly act: 'unmeasured'; readonly why: string }
  | { readonly act: 'create'; readonly wrapper: string; readonly acctorder: string; readonly poolset: string };

/** The set's MEMBERS, in roster order: the enabled, home-able Anthropic accounts `poolRule` admits under the set. The one
 *  membership filter: `overlordAccounts` orders and counts over it, and the start lane's digest (`overlordAutoStart.ts#autoStartDigestOf`,
 *  C86) hashes it. Servability, sign-out, holds and limits other than `disabled` are never part of it, so a flapping account
 *  does not change who the members are. */
export function overlordMembers(set: PoolSet, f: Pick<AccountFacts, 'roster' | 'limits' | 'edges'>): readonly string[] {
  const side = { state: 'set', set } as const;
  const ids: string[] = [];
  for (const a of f.roster.accounts) {
    if (f.limits[a.id]?.disabled === true) continue;
    // ccd's `--wrapper` refuses a lane that is not home-able, so it is neither counted nor picked (review 2349 F5).
    if (!a.homeAble) continue;
    // An Anthropic account only: an API-key lane (pay-per-use) and another provider's lane are left out; an undeclared
    // provider is not known to be Anthropic, so it is left out too. The provider is `exec.provider`, and `upstream` is
    // Anthropic by construction (`shared/roster.ts#rosterKindOf`'s rule; that function has one caller by a census pin, so
    // this reads the same field rather than calling it).
    const provider = a.exec.kind === 'upstream' ? 'anthropic' : a.exec.provider;
    if (provider !== 'anthropic') continue;
    if (!poolRule(resolvedAccountPool(a.id, a, f.edges), side).ok) continue;
    ids.push(a.id);
  }
  return ids;
}

/** C56's list: every enabled Anthropic account the set admits, in the set's pool order, roster order within a pool,
 *  untagged accounts after every pool (only when the set admits them). `counted` are those not signed out and servable
 *  for the class now; `unmeasured` are those whose servability nothing has measured. An unmeasured account is in the
 *  list, never in `counted`, and never folded into "unservable": a count that could pass on it must refuse instead. No
 *  pay-per-use or other-provider lane is listed until an operator-lists-it fact exists (review F10, ruled). The list
 *  orders and never admits: every member passes `poolRule` under the set.
 *  THE HOLDS (renewal readings PR H, §3.6): `list` leaves every held account out (L0's `heldOutOfList`), so every caller of the
 *  list leaves it out and no second list exists; holds that would leave none keep the list as it was, `overridden`; holds that
 *  could not be read keep it unfiltered, `unread`. `counted` and `unmeasured` are over the list before the holds: C56 counts the
 *  accounts that can serve, and a hold orders, it does not disable. */
export function overlordAccounts(set: PoolSet, cls: OverlordModelClass, f: AccountFacts): {
  readonly list: readonly string[]; readonly counted: readonly string[]; readonly unmeasured: readonly string[];
  readonly holds: 'applied' | 'overridden' | 'unread';
} {
  const members = new Set(overlordMembers(set, f));
  const ranked: { id: string; rank: number; at: number }[] = [];
  f.roster.accounts.forEach((a, at) => {
    if (!members.has(a.id)) return;
    const pool = resolvedAccountPool(a.id, a, f.edges);
    const named = pool.state === 'tagged' ? set.pools.findIndex((p) => pool.pools.includes(p)) : -1;
    ranked.push({ id: a.id, rank: named >= 0 ? named : set.pools.length, at });
  });
  ranked.sort((x, y) => x.rank - y.rank || x.at - y.at);
  const all = ranked.map((r) => r.id);
  const kept = f.held.ok ? heldOutOfList(all, f.held.lanes) : null;
  const list = kept === null ? all : kept.list;
  const counted: string[] = [];
  const unmeasured: string[] = [];
  for (const id of all) {
    if (f.limits[id]?.authDead === true) continue;
    const lane = f.lanes[id];
    if (lane === undefined) { unmeasured.push(id); continue; }
    const s = serviceability(cls, lane, 'set-side', f.nowS);
    if (s.kind === 'servable') counted.push(id);
    else if (s.kind !== 'unservable') unmeasured.push(id);
  }
  return { list, counted, unmeasured, holds: kept === null ? 'unread' : kept.overridden ? 'overridden' : 'applied' };
}

const present = (words: readonly string[] | null, w: string): boolean => words !== null && words.includes(w);

/** Question 2: `answer`, or `refused` with code 1 (no such session), means the agent ran the verb. */
function probeRan(p: DesignateFacts['probe']): boolean {
  return p.kind === 'answer' || (p.kind === 'refused' && p.code === 1);
}

/** First refusal wins (plan Task 2, "The order"). */
export function designateVerdict(f: DesignateFacts): DesignateVerdict {
  // 0. a row this reader cannot narrow is never read as "none": the door answers 503 `unavailable`.
  // 1. a session is bound or pending.
  if (f.read.kind === 'unmeasured') {
    return { act: 'unmeasured', why: `the designation could not be read: ${f.read.why}` };
  }
  const row = f.read.kind === 'designated' ? f.read.row : f.read.row;
  if (f.read.kind === 'designated' || (row !== null && row.pending !== null)) {
    return { act: 'refuse', word: 'overlord-exists', detail: 'an Overlord is already designated or being started' };
  }
  return createSteps(f);
}

/** Designate's steps 2 to 6, which rebind shares (plan Task 6: "designate's steps 2 to 5, then create"), over the class and the
 *  set it is handed (a rebind's are the row's, `rebind-keeps-the-class-and-set`). Its second caller is the start lane
 *  (`overlordAutoStart.ts#autoStartVerdict`, C87: the nothing-bound arm and the rebind arm), so the lane never keeps a copy of
 *  these gates. */
export function createSteps(f: Omit<DesignateFacts, 'read'>): DesignateVerdict {
  // 2. every missing word, ccd's, then the server's, then the probe's.
  const needs: string[] = [];
  for (const w of DESIGNATE_CCD_WORDS) if (!present(f.ccdWords, w)) needs.push(w);
  for (const w of DESIGNATE_SERVER_WORDS) if (!f.serverWords.includes(w)) needs.push(w);
  let detail = '';
  if (!probeRan(f.probe)) {
    if (!needs.includes('pool-set')) needs.push('pool-set');
    if (f.probe.kind !== 'not-run') detail = "the agent's pool answer could not be read";
  }
  // The history op (E18) rides the same arm, in remote mode only: a link that does not serve it is a missing op; local mode is
  // not asked (a server with no fleet link by configuration).
  const history = f.fleetMode === 'remote' && f.historyAgent !== 'agent' ? f.historyAgent : null;
  if (history !== null) needs.push(OVERLORD_HISTORY_OP);
  if (needs.length > 0) {
    const base = detail || `missing: ${needs.join(', ')}`;
    return { act: 'refuse', word: 'capability-missing', detail: history === null ? base : `${base}; ${historyUnreachableText(history)}`, needs };
  }
  // 3. the builds the launch profile hashes against must agree.
  if (f.builds !== 'agreed') {
    return { act: 'refuse', word: 'launch-profile-unmet', detail: f.builds === 'skewed' ? 'skewed' : 'unmeasured' };
  }
  // 3b. the lanes the body needs must be live (call 1887): a Start with one in shadow is wrong, not degraded.
  const unarmed = unarmedLanes(f.lanes);
  if (unarmed.length > 0) {
    return { act: 'refuse', word: 'overlord-lanes-unarmed', lanes: unarmed,
      detail: `not live: ${unarmed.map((u) => `${u.lane} (${u.reads})`).join(', ')}` };
  }
  // 4. a set the grammar cannot spell is the caller's input error.
  const spelled = poolSetSpelling(f.accountPools);
  if (spelled.kind === 'unspellable') return { act: 'refuse-input', why: 'unspellable' };
  // 5. at least two counted accounts; an empty set counts zero.
  const { list, counted, unmeasured } = overlordAccounts(f.accountPools, f.model, f.accounts);
  if (counted.length < 2) {
    return {
      act: 'refuse', word: 'overlord-single-account', count: counted.length,
      detail: unmeasured.length > 0
        ? `${counted.length} counted account(s) and ${unmeasured.length} unmeasured: the count is unmeasured`
        : `${counted.length} counted account(s); the Overlord needs at least two`,
    };
  }
  // 6. the pick is always inside the counted list, and inside the held-out list when any counted account is (renewal readings PR
  //    H, slug designate-pick-avoids-a-held-account): a hold leaves its account out of the start's pick as it does of the list.
  const open = counted.filter((id) => list.includes(id));
  const pickable = open.length > 0 ? open : counted;
  const wrapper = f.home !== null && pickable.includes(f.home.wrapper) ? f.home.wrapper : pickable[0]!;
  // `empty` cannot reach here: it counts zero above.
  const poolset = spelled.kind === 'spelled' ? spelled.spelling : '';
  return { act: 'create', wrapper, acctorder: list.join(','), poolset };
}

// ── designation B: rebind, Restart and the pending deadline (plan Tasks 6 and 7; spec §3.1, §3.2 C2, §6.4 C23) ───────────

/** The old body as the reclaim door's re-measurement reads it (`reclaim.ts#measureClaimant`'s `state`). */
export type OldBodyState = 'dead' | 'alive' | 'unmeasurable';

export interface RebindFacts extends Omit<DesignateFacts, 'model' | 'accountPools'> {
  readonly old: OldBodyState;
  readonly force: boolean;
}

export type RebindVerdict =
  | DesignateVerdict
  | { readonly act: 'refuse'; readonly word: 'not-found' | 'overlord-attempt-pending' | 'overlord-body-alive'; readonly detail: string };

/** Rebind's order, first refusal wins (plan Task 6, review F6): no live binding; an attempt pending on the one slot; an old body
 *  that does not measure dead or absent (an unmeasurable registry refuses too, and `force` lifts this step only); then
 *  designate's capability words, builds, set spelling and count, under the row's class and set; then the create. */
export function rebindVerdict(f: RebindFacts): RebindVerdict {
  if (f.read.kind === 'unmeasured') return { act: 'unmeasured', why: `the designation could not be read: ${f.read.why}` };
  if (f.read.kind !== 'designated') return { act: 'refuse', word: 'not-found', detail: 'no Overlord is bound, so there is nothing to rebind' };
  const row = f.read.row;
  if (row.pending !== null) return { act: 'refuse', word: 'overlord-attempt-pending', detail: 'an attempt is already pending on the designation' };
  if (f.old !== 'dead' && !f.force) {
    return { act: 'refuse', word: 'overlord-body-alive',
      detail: f.old === 'alive' ? 'the bound body is alive' : 'the bound body could not be measured dead or absent' };
  }
  return createSteps({ ...f, model: row.model, accountPools: row.accountPools });
}

/** Whether the binding a rebind's caller saw still stands (home C, slug `forced-rebind-names-the-session-it-stops`): `null` when
 *  it does, and for a read that failed, which the door answers as it does today (`unmeasured` stays unmeasured, never
 *  "moved"); otherwise the detail of what is bound now, or that nothing is. The detail says no more than the designation read
 *  serves the same caller (the session and its term). The pair is compared here and used nowhere else: the door acts on its own
 *  read. */
export function rebindMovedDetail(read: DesignationRead, saw: RebindSaw): string | null {
  if (read.kind === 'unmeasured') return null;
  if (read.kind === 'not-designated') return 'nothing is bound';
  return read.sessionId === saw.sessionId && read.term === saw.term ? null : `${read.sessionId} is bound, at term ${read.term}`;
}

/** The Overlord's body, from the tick's listing and its assembled session (plan Task 7, shared with readiness). */
export type OverlordBodyState =
  | { readonly kind: 'up' } | { readonly kind: 'down'; readonly since: number | null } | { readonly kind: 'asleep' }
  | { readonly kind: 'gone'; readonly cause: DeadCause } | { readonly kind: 'unmeasured'; readonly why: string };

/** A present row is read through `sessionReading.ts#rowStanding`; a listed id with no assembled session is `unmeasured`; only an
 *  id absent from the listing is `gone` (`absent`), and a listing that failed is `unmeasured`. `down` is `rowStanding`'s
 *  `doubt` with presence `alive`, lifecycle `restarting` and no unmeasured identity field: the supervisor is restarting it.
 *  Its `since` is null here: the decider has no clock, and the readiness lane keeps its own first sighting
 *  (`body-down-since-is-the-lane's`). Any other `doubt` is `unmeasured`. A `gone` row names its lifecycle when that is a dead
 *  cause, and `orphan` otherwise (its pane is gone and nothing says it was stopped). */
export function overlordBodyOf(f: { readonly sessionId: string; readonly listedIds: ReadonlySet<string> | null;
  readonly session: FleetSession | null }): OverlordBodyState {
  if (f.listedIds === null) return { kind: 'unmeasured', why: 'the registry listing could not be read' };
  if (!f.listedIds.has(f.sessionId)) return { kind: 'gone', cause: 'absent' };
  const s = f.session;
  if (s === null) return { kind: 'unmeasured', why: 'the registry lists the body, but its session was not assembled' };
  switch (rowStanding(s)) {
    case 'here': return { kind: 'up' };
    case 'asleep': return { kind: 'asleep' };
    case 'gone': {
      const lc = s.lifecycle ?? null;
      return { kind: 'gone', cause: lc !== null && (DEAD_CAUSES as readonly string[]).includes(lc) ? (lc as DeadCause) : 'orphan' };
    }
    case 'doubt':
      return s.presence === 'alive' && s.lifecycle === 'restarting' && (s.unmeasured ?? []).length === 0
        ? { kind: 'down', since: null } : { kind: 'unmeasured', why: 'the body\'s reading is in doubt' };
  }
}

export type RestartVerdict =
  | { readonly ok: true; readonly endAttempt: string | null } | { readonly ok: false; readonly error: 'not-found' }
  | { readonly ok: false; readonly error: 'overlord-attempt-pending' }
  | { readonly ok: false; readonly error: 'overlord-body-alive'; readonly detail: 'alive' | 'restarting' | 'unmeasured' }
  | { readonly ok: false; readonly error: 'overlord-lanes-unarmed'; readonly lanes: readonly UnarmedLane[]; readonly detail: string };

/** Restart the Overlord (C23): the resume path for a body that is asleep or gone. An `up` body has nothing to restart, a `down`
 *  one is being restarted by its supervisor (an `ensure` would only race it), and an `unmeasured` one is never acted on. No live
 *  binding is `not-found` (question 8). While an attempt is pending on the slot INSIDE its deadline it refuses
 *  `overlord-attempt-pending`, whatever the bound body reads (`restart-refuses-while-an-attempt-is-pending`): two Overlord bodies
 *  are never started side by side, and a forced rebind's stop is not undone by one tap. At or past the deadline the attempt is
 *  over: an accepted Restart names it in `endAttempt`, and the door ends it as failed before its ordinary steps
 *  (`restart-ends-an-overdue-attempt`), so the operator is never locked out while the deadline sweep is not Live.
 *  Last, a body it would restart needs the anchor slot live (call 1941, amending call 1887's "Restart never reads the lanes"): in
 *  shadow the hook prints today's role card, which tells a revived body it is a coordinator, so Restart refuses
 *  `overlord-lanes-unarmed` naming that lane alone, and ends no attempt. It reads no other lane: the launch profile's fields are in
 *  the route record written at Start, and a renewal revives only with `continuity` live. The door passes the lane-arm owner's view
 *  of the anchor slot; readiness's `restartable` asks this decider without one (`anchor` absent: the lane is not asked), so it
 *  reads the binding and the body only. */
export function restartVerdict(binding: { readonly sessionId: string; readonly pending: { readonly sessionId: string; readonly deadlineAt: number } | null } | null,
  body: OverlordBodyState, now: number, anchor?: LaneArmRowView): RestartVerdict {
  if (binding === null) return { ok: false, error: 'not-found' };
  const p = binding.pending;
  if (p !== null && now < p.deadlineAt) return { ok: false, error: 'overlord-attempt-pending' };
  switch (body.kind) {
    case 'up': return { ok: false, error: 'overlord-body-alive', detail: 'alive' };
    case 'down': return { ok: false, error: 'overlord-body-alive', detail: 'restarting' };
    case 'unmeasured': return { ok: false, error: 'overlord-body-alive', detail: 'unmeasured' };
    case 'asleep': case 'gone': {
      const anchorReads = anchor === undefined ? null : laneReadingOf(anchor);
      if (anchorReads !== null) {
        return { ok: false, error: 'overlord-lanes-unarmed', lanes: [{ lane: ANCHOR_SLOT_LANE, reads: anchorReads }],
          detail: `not live: ${ANCHOR_SLOT_LANE} (${anchorReads})` };
      }
      return { ok: true, endAttempt: p === null ? null : p.sessionId };
    }
  }
}

/** The pending deadline and the settle retry, by the wall clock (the server's own deadline, set once, never extended, §11.5).
 *  A pending attempt past its deadline expires: `authority-unrecorded` when the stored report of its own body and generation
 *  holds the check (the go-live record never landed), `deadline-passed` otherwise. Inside it, a stored report of its own body
 *  and generation is settled again through the one settle path (`settle-runs-after-the-answer`: a settle lost after the door's
 *  answer, a stale one, or a go-live the journal refused). Otherwise owed stops are drained. An unreadable row acts on nothing. */
export function pendingDeadlineOf(read: DesignationRead, settle: SettleFact, now: number): AttemptAction {
  if (read.kind === 'unmeasured' || read.row === null) return { kind: 'none' };
  const p = read.row.pending;
  if (p !== null) {
    const own = settle.kind === 'reported' && settle.sessionId === p.sessionId && p.generation !== null && settle.generation === p.generation
      ? settle : null;
    if (now >= p.deadlineAt) return { kind: 'expire', sessionId: p.sessionId, outcome: own?.held === true ? 'authority-unrecorded' : 'deadline-passed' };
    if (own !== null) return { kind: 'resettle', sessionId: p.sessionId, startId: own.startId };
  }
  return read.row.stopsOwed.length > 0 ? { kind: 'drain', ids: read.row.stopsOwed } : { kind: 'none' };
}

/** The write-set step before each renewal of the Overlord (plan Task 10; the renewal readings' question 9, F9): what the route
 *  record takes again from the row, for the session being renewed. Only a `designated` read naming that session writes; the set
 *  must spell and the ordered list (C56, in the set's order) must name an account. The class rides with them, so a Settings
 *  write that failed is healed at the next renewal (designation C's carried note). Anything else answers why, and nothing is
 *  written. Wave 361: a refusal says whether it lasts. Only an unmeasured read passes (the next renewal may read it); every
 *  other refusal stands until the operator or the designation changes it, so the renewal degrades once rather than asking
 *  again. The ordered list leaves no member out for a limit: only a disabled account, a lane that is not home-able, another
 *  provider or a pool the set does not admit (`overlordMembers`), each the operator's data, and a hold never empties it
 *  (`heldOutOfList`). */
export function renewalSetOf(read: DesignationRead, sessionId: string, f: AccountFacts):
  | { readonly ok: true; readonly poolset: string; readonly acctorder: string; readonly model: OverlordModelClass }
  | { readonly ok: false; readonly detail: string; readonly lasting: boolean } {
  if (read.kind === 'unmeasured') return { ok: false, detail: `the designation could not be read: ${read.why}`, lasting: false };
  if (read.kind !== 'designated') return { ok: false, detail: 'no Overlord is bound', lasting: true };
  if (read.sessionId !== sessionId) return { ok: false, detail: `the bound Overlord is ${read.sessionId}, not ${sessionId}`, lasting: true };
  const spelled = poolSetSpelling(read.row.accountPools);
  if (spelled.kind !== 'spelled') return { ok: false, detail: `the account set is ${spelled.kind}`, lasting: true };
  const { list } = overlordAccounts(read.row.accountPools, read.row.model, f);
  if (list.length === 0) return { ok: false, detail: 'the ordered account list is empty', lasting: true };
  return { ok: true, poolset: spelled.spelling, acctorder: list.join(','), model: read.row.model };
}

/** What a retire does to the row it reads (plan question 8). */
export function retireVerdict(read: DesignationRead):
  | { readonly act: 'retire-live' } | { readonly act: 'cancel-pending' }
  | { readonly act: 'none' } | { readonly act: 'unmeasured' } {
  if (read.kind === 'unmeasured') return { act: 'unmeasured' };
  if (read.kind === 'designated') return { act: 'retire-live' };
  return read.row !== null && read.row.pending !== null ? { act: 'cancel-pending' } : { act: 'none' };
}

// ── the Settings doors (designation C, plan Tasks 8 and 9; spec §3.4 C45, C46, C56, §11.2) ──────────────────────────────

/** The bodies the row names: the live one, then a pending one. A Settings change writes the route record of each. */
const bodiesOf = (v: DesignationView): string[] =>
  [v.bound?.sessionId, v.pending?.sessionId].filter((x): x is string => x !== undefined);

/** C45, §11.2: the model door asks a step-up when the body selects `fable`, never for `opus`. */
export const modelStepUp = (model: OverlordModelClass): boolean => model === 'fable';

export type ModelClassVerdict =
  | { readonly act: 'unmeasured'; readonly why: string } | { readonly act: 'not-found' } | { readonly act: 'none' }
  | { readonly act: 'refuse'; readonly word: 'overlord-single-account'; readonly detail: string; readonly count: number }
  | { readonly act: 'set'; readonly bodies: readonly string[]; readonly warnings: readonly SingleAccountWarning[] };
export type SingleAccountWarning = { readonly warning: 'overlord-single-account'; readonly count: number };

/** Task 8: `none` when the class is unchanged; otherwise C56 is counted again under the NEW class (slug
 *  `model-door-recounts-c56`, the coordinator's ruling): a move to `fable` (a widening) with a body bound or pending and fewer
 *  than two accounts that serve it refuses, as the set door does, so a save never wedges every later set change. A move to
 *  `opus` narrows, and the operator can always narrow (review 2410 F2): below two it only warns, as a save with no body does.
 *  Else `set`, naming the bodies whose route record takes the class. */
export function modelClassVerdict(read: DesignationRead, model: OverlordModelClass, f: AccountFacts): ModelClassVerdict {
  if (read.kind === 'unmeasured') return { act: 'unmeasured', why: read.why };
  if (read.row === null) return { act: 'not-found' };
  if (read.row.model === model) return { act: 'none' };
  const bodies = bodiesOf(read.row);
  const serving = overlordAccounts(read.row.accountPools, model, f);
  const count = serving.counted.length;
  if (modelStepUp(model) && bodies.length > 0 && count <= 1) {
    return { act: 'refuse', word: 'overlord-single-account', count,
      detail: `${count} account(s) serve ${model} in the set and ${serving.unmeasured.length} unmeasured; the Overlord needs at least two` };
  }
  return { act: 'set', bodies, warnings: count <= 1 ? [{ warning: 'overlord-single-account', count }] : [] };
}

/** Both Settings doors' top-level `route` (review 2410 F1): `failed` when any body's route write failed, so no reader has to
 *  look inside `written` to learn a body was not rewritten; `written` otherwise, a row that binds nothing included. */
export const routeOf = (written: readonly { readonly ok: boolean }[]): 'written' | 'failed' =>
  (written.every((w) => w.ok) ? 'written' : 'failed');

/** C46: `next` adds a pool or turns `untagged` on. A narrowing and a pure reorder are not widenings. */
export function setWidens(old: PoolSet, next: PoolSet): boolean {
  return (next.untagged && !old.untagged) || next.pools.some((p) => !old.pools.includes(p));
}

/** The step-up the account set door asks, from the row read before the gate: a widening asks one, and a row that cannot be
 *  read asks one too (the door refuses it after the gate); with no row there is nothing to widen. */
export function accountSetStepUp(read: DesignationRead, next: PoolSet): boolean {
  if (read.kind === 'unmeasured') return true;
  return read.row !== null && setWidens(read.row.accountPools, next);
}

/** A warning the set door answers beside its save: never a refusal. */
export type AccountSetWarning =
  | { readonly warning: 'unknown-pool'; readonly pool: string } | SingleAccountWarning;

export type AccountSetVerdict =
  | { readonly act: 'unmeasured'; readonly why: string } | { readonly act: 'not-found' }
  | { readonly act: 'refuse-input'; readonly why: 'unspellable' }
  | { readonly act: 'refuse'; readonly word: 'overlord-single-account' | 'step-up-required'; readonly detail: string; readonly count?: number }
  | { readonly act: 'none' | 'set'; readonly bodies: readonly string[]; readonly poolset: string; readonly acctorder: string;
      readonly accounts: ReturnType<typeof overlordAccounts>; readonly warnings: readonly AccountSetWarning[];
      readonly orgSpread: OrgSpread };

/** Task 9, in order: no row; an unspellable set; a widening the gate was not asked to step up (re-read on the serialiser, so a
 *  set that changed after the door asked the gate cannot widen without one); fewer than two counted accounts while a body is
 *  bound or pending (with no body the set is saved for the next Start, and the count only warns, as it does for the same set
 *  re-sent); then `none` for the same set in the same order, or `set` with the spelling, the list in the set's order, the warnings and the organization spread of the
 *  counted accounts (K2a; `unmeasured` when any listed account's servability is, so a partial figure says nothing). */
export function accountSetVerdict(read: DesignationRead, next: PoolSet, f: AccountFacts, stepped: boolean): AccountSetVerdict {
  if (read.kind === 'unmeasured') return { act: 'unmeasured', why: read.why };
  const row = read.row;
  if (row === null) return { act: 'not-found' };
  const spelling = poolSetSpelling(next);
  if (spelling.kind === 'unspellable') return { act: 'refuse-input', why: 'unspellable' };
  if (!stepped && setWidens(row.accountPools, next)) {
    return { act: 'refuse', word: 'step-up-required', detail: 'the account set widens, and a widening needs a step-up' };
  }
  const accounts = overlordAccounts(next, row.model, f);
  const count = accounts.counted.length;
  const bodies = bodiesOf(row);
  const warnings: AccountSetWarning[] = next.pools.filter((p) => !poolRostered(f.roster, p)).map((pool) => ({ warning: 'unknown-pool', pool }));
  const same = row.accountPools.untagged === next.untagged && row.accountPools.pools.join('\n') === next.pools.join('\n');
  if (count <= 1) {
    if (bodies.length > 0 && !same) {
      return { act: 'refuse', word: 'overlord-single-account', count,
        detail: `${count} counted account(s) and ${accounts.unmeasured.length} unmeasured; the Overlord needs at least two` };
    }
    warnings.push({ warning: 'overlord-single-account', count });
  }
  const org = new Map(f.roster.accounts.map((a) => [a.id, a.org]));
  const orgs = orgSpread(accounts.unmeasured.length > 0 ? 'unmeasured' : accounts.counted.map((id) => org.get(id) ?? null));
  return { act: same ? 'none' : 'set', bodies, poolset: spelling.kind === 'spelled' ? spelling.spelling : '',
    acctorder: [...accounts.list].join(','), accounts, warnings, orgSpread: orgs };
}
