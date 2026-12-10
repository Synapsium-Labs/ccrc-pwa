// The Overlord's create steps, moved out of `overlordRoutes.ts` (auto-start PR 2, Task 2; characterized first by
// `overlord-start-steps.characterization.test.ts`). Ring L4, context C5: it acts (it calls the body, writes the pending row's
// outcome through the store and delivers the first prompt), so it is delivery code beside the doors, and it decides nothing the
// deciders (`overlordDesignation.ts`, L1) do not: every refusal word is theirs. Its imports are L0 to L3 and types of the doors'
// own dependencies; the doors import it, never the reverse (the `OverlordBody` port and `OverlordRouteDeps` come in by type only).
//
// What moved: the account-facts read, the start facts (the three lanes' views, the fleet mode and the history op), the one log
// line for an unread lane, the pending attempt's deadline, the drain of owed stops, the foreign-marker item, and `createBody`,
// the steps after the pending row (designate's, and a rebind's for its new body): the project, the named create, the generation
// bound, the set and the list, keep-awake on, then the first prompt (X4). A failure from the project step on ends the attempt,
// owes and drains only what this create may have made, and is ANSWERED as `{ ok: false, detail, sessionId }`: the 502 is the
// door's, because the reply stays the door's. Each function takes its dependencies explicitly, as `StartStepsDeps`.
//
// Auto-start PR 3 (Task 2, characterized first by `overlord-restart-steps.characterization.test.ts`) moved the Restart door's
// steps after its verdict here too (`restartBody`), so the start lane restarts a lost body through the same steps. A rebind's
// steps after its pending row were already `createBody`'s.
import type { RouteFields } from '../../../shared/api.js';
import { STATE_DEADLINE_S } from '../../../shared/continuity.js';
import type { LaneArmLane, LaneArmRowView } from '../../../shared/lane-arm.js';
import type { LaneFacts } from '../../../shared/serviceability.js';
import { launchDigestOf } from '../continuity/launchProfile.js';
import type { SessionHost } from '../continuity/sessionHost.js';
import type { ActorFlags } from '../ccdargv.js';
import { laneFactsOf } from '../limits.js';
import type { SharesRead } from '../shares.js';
import type { Clock } from '../time/ports.js';
import { laneArmRowViewOf } from './laneArm.js';
import { DESIGNATE_LANES, laneReadingOf, type AccountFacts, type DesignateVerdict, type HistoryAgentFact } from './overlordDesignation.js';
import { historyAgentFor } from './overlordHistory.js';
import { OVERLORD_PROJECT, type OverlordModelClass } from '../../../shared/overlord-designation.js';
import type { OverlordBody, OverlordCoord, OverlordRouteDeps } from './overlordRoutes.js';

/** What the steps reach: the store's members, the body, the account facts, the clock, the host and the kit's route. A `Pick` of the
 *  doors' own dependencies, so the doors hand `deps` as it is. */
export type StartStepsDeps = Pick<OverlordRouteDeps, 'coord' | 'body' | 'clock' | 'host' | 'kitRoute' | 'facts' | 'chat'>;

/** The pending attempt's deadline, set once at the create (plan question 5, slug `pending-deadline-covers-the-first-turn`):
 *  derived from the continuity states a healthy first start passes through, never a new literal. */
export const PENDING_DEADLINE_MS = (STATE_DEADLINE_S.clearing + STATE_DEADLINE_S.carded + STATE_DEADLINE_S.probing) * 1000;

/** THE DESIGNATION'S OWN FIRST PROMPTS (wave 357, fix B). Create and Restart type the Overlord's first prompt themselves (X4), and
 *  the generations lane's mint of the generation that start begins plans one too. `recordFirstPrompts` wraps the doors' host: a sent
 *  `overlord-first-prompt` is remembered by session id, and `prompted(id, genId)` answers whether it covers that generation: one was
 *  sent within `PENDING_DEADLINE_MS`, the window the designation's own first turn is given, and the generation is the one the door's
 *  start minted, so the renewal act types no second one. The door cannot name that generation (its start is reported later, by the
 *  hook), so the first generation to ask after the send is bound to it and no other generation is ever covered by it: a renewal
 *  that ends the door's generation inside the window still has its first prompt typed (wave 357 fix round 1, F3). A process memo,
 *  never a decision's durable state: a restart forgets it, which can type the line once more, never leave it untyped. A mint whose
 *  act ran before the door's line was sent is not covered (the lane's line is then the first, and the door's the second), and the
 *  line is then bound to the next generation that asks inside the window, which goes without its first prompt: the residual. */
export function recordFirstPrompts(host: Pick<SessionHost, 'deliver'>, wall: () => number):
  { readonly host: Pick<SessionHost, 'deliver'>; readonly prompted: (sessionId: string, genId: number) => boolean } {
  const sent = new Map<string, { readonly at: number; gen: number | null }>();
  return {
    host: {
      deliver: async (id, prompt) => {
        const d = await host.deliver(id, prompt);
        if (d.kind === 'sent' && prompt === 'overlord-first-prompt') sent.set(id, { at: wall(), gen: null });
        return d;
      },
    },
    prompted: (id, genId) => {
      const s = sent.get(id);
      if (s === undefined || wall() - s.at > PENDING_DEADLINE_MS) return false;
      if (s.gen === null) s.gen = genId;
      return s.gen === genId;
    },
  };
}

// ── the drain ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a drain did: the ids stopped (an absent one included) and the ids that stay owed. */
export interface DrainResult { readonly stopped: readonly string[]; readonly owed: readonly string[] }

/** The one drain (review 2349 F5, F6; review 2366 N1): for each id, put the markers off FIRST, clear the set and the profile
 *  digest only when that succeeded, then ALWAYS stop. An `ok` stop, or `absent`, after an `off` that succeeded ends with
 *  `stopDone(id)`. A failed `off` leaves the id owed with its `poolset` and `acctorder` in place, so a later drain retries `off`,
 *  but the body is still stopped; a failed stop leaves the id owed too. `stopped` is the ids this call stopped and cleared. The
 *  route clears are best effort: a stopped body's route record is inert, and an owed id is stopped again by the next drain.
 *  `unrecorded` (review 2366 N4) names ids no row owes: a failure on one is logged as the residual it is, never as owed. It lives
 *  here, beside the create's failure path that calls it, so the doors' file imports it and re-exports it (no import cycle). */
export async function drainOwedStops(
  deps: { readonly body: OverlordBody; readonly coord: Pick<OverlordCoord, 'stopDone'> }, ids: readonly string[], unrecorded: ReadonlySet<string> = new Set(),
): Promise<DrainResult> {
  const stopped: string[] = [];
  const owed: string[] = [];
  for (const id of [...new Set(ids)]) {
    const off = await deps.body.keepAwake(id, 'off');
    if (off.ok) {
      await deps.body.writeSet(id, { poolset: '', acctorder: '' });
      await deps.body.clearProfile(id);
    }
    const s = await deps.body.stop(id);
    if (s.ok && off.ok) { deps.coord.stopDone(id); stopped.push(id); continue; }
    const why = off.ok ? `could not be stopped: ${s.ok ? '' : s.detail}` : `kept its keep-awake markers${s.ok ? ' (stopped)' : ''}: ${off.detail}`;
    if (unrecorded.has(id)) {
      console.warn(`ccrc-server: the Overlord's body ${id} ${why}; no row owes it, the pending row still names it and the next retire stops it`);
      continue;
    }
    owed.push(id);
    console.warn(`ccrc-server: the Overlord's body ${id} ${why}; it stays owed`);
  }
  return { stopped, owed };
}

// ── the facts ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Everything `overlordAccounts` and the placement read, once per call, the standing account holds among them (renewal readings
 *  PR H: the list leaves a held account out). A read that throws is the caller's to answer, never an empty list. */
export async function readAccountFacts(d: { facts: Pick<OverlordRouteDeps['facts'], 'roster' | 'limits' | 'shares'>;
  coord: Pick<OverlordCoord, 'accountPoolEdges' | 'accountHolds'>; clock: Pick<Clock, 'wall'> }): Promise<AccountFacts & { shares: SharesRead }> {
  const roster = d.facts.roster();
  const [limits, shares] = await Promise.all([d.facts.limits(), d.facts.shares()]);
  const edges = d.coord.accountPoolEdges();
  const lanes: Record<string, LaneFacts> = {};
  for (const a of roster.accounts) lanes[a.id] = laneFactsOf(a, limits, shares);
  return { roster, limits, edges, lanes, nowS: Math.floor(d.clock.wall() / 1000), shares, held: d.coord.accountHolds() };
}

/** One lane's view by the lane-arm owner's own function over the store's one reader; a read that throws is the owner's
 *  unreadable row. The one caller of that reader in the doors' code, asked by a start (the three lanes) and by Restart (the anchor
 *  slot only, call 1941). */
export function laneViewOf(d: { readonly coord: Pick<OverlordCoord, 'laneArmSetting'> }, lane: LaneArmLane): LaneArmRowView {
  try { return laneArmRowViewOf(lane, d.coord.laneArmSetting(lane)); } catch (err) {
    return laneArmRowViewOf(lane, { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) });
  }
}

/** What a start needs beside the words (overlord-v1's guard, calls 1887 and 1941), read once per Start or Rebind and decided by
 *  the decider: each lane's view, the server's fleet mode from its configuration, and the history op through the history door's
 *  own chooser over the same agent links. The decider asks the op in remote mode only. */
export function startFactsOf(d: {
  readonly coord: Pick<OverlordCoord, 'laneArmSetting'>; readonly facts: Pick<OverlordRouteDeps['facts'], 'fleetMode'>;
  readonly chat?: Pick<NonNullable<OverlordRouteDeps['chat']>, 'links'>;
}): { lanes: readonly LaneArmRowView[]; fleetMode: 'local' | 'remote'; historyAgent: HistoryAgentFact } {
  return {
    lanes: DESIGNATE_LANES.map((lane) => laneViewOf(d, lane)),
    fleetMode: d.facts.fleetMode?.() ?? 'local',
    historyAgent: historyAgentFor(d.chat?.links() ?? []).kind,
  };
}

/** A refused start names each unread lane by its reading only; the store's own words go to this one log line (call 1887). */
export function logUnreadLanes(door: 'Start' | 'Rebind' | 'Restart', lanes: readonly LaneArmRowView[]): void {
  for (const v of lanes) {
    if (laneReadingOf(v) !== 'unread') continue;
    const why = v.detail ?? (v.stored === 'unknown' ? 'it holds a token this build does not know' : `it reads ${v.stored}`);
    console.warn(`ccrc-server: ${door} the Overlord refused: the lane-arm row of ${v.lane} could not be read: ${why.replace(/\s+/g, ' ')}`);
  }
}

// ── the steps ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** A marker someone else wrote (`.no-hibernate`, `.no-roll` or both) stands on the new body: it keeps working, and ONE item names
 *  each foreign marker (review 2349 F8). */
export function raiseForeignMarker(d: Pick<StartStepsDeps, 'coord' | 'clock'>, id: string, markers: readonly string[]): void {
  try {
    d.coord.raiseItem({
      program: OVERLORD_PROJECT, runId: null, raisedBy: 'ccrc', kind: 'do',
      title: `The new Overlord body ${id} carries a keep-awake marker Overlord did not write`,
      why: `Starting the Overlord asked for its keep-awake marker, and ccd found one it did not write (${markers.join(', ')}). The Overlord is running; `
        + 'the marker is left where it is.',
      how: ['Look at who put the marker there.', 'Remove it if it is not wanted: the Overlord is kept awake by its own marker.'],
      options: null, neededBy: 'soon', soonLabel: 'keep awake', secretSlot: null,
      // The ask list (collaboration spec §4.3, D-9315): an item with no action names its class; removing a marker someone
      // else wrote overrides that person.
      operatorClass: 'O6',
    }, d.clock.wall(), 'ccrc');
  } catch (err) {
    console.warn(`ccrc-server: the foreign keep-awake marker on ${id} could not be raised as an item: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const warnFail = (id: string, err: unknown): void =>
  console.warn(`ccrc-server: the failed Overlord attempt ${id} could not be written: ${err instanceof Error ? err.message : String(err)}`);

/** What the create answered: the first prompt's outcome, or the failure the door turns into its 502 (`fleetFailed`). */
export type CreateBodyAnswer = { ok: true; prompted: boolean } | { ok: false; detail: string; sessionId: string };

/** The create's steps after the pending row (designate's, and a rebind's for its new body, plan Task 6): the project, the named
 *  create, the generation bound, the set and the list, keep-awake on, then the first prompt (X4). Any failure from here ends the
 *  attempt, owes and drains only what this create may have made, and answers `{ ok: false, … }` (`fail`, below). */
export async function createBody(d: StartStepsDeps, c: { id: string; slug: string; verdict: Extract<DesignateVerdict, { act: 'create' }>;
  model: OverlordModelClass; dec: ActorFlags | null }): Promise<CreateBodyAnswer> {
  const { id, slug, verdict, dec } = c;
  const { coord, body } = d;

  /** Any failure after the row is written ends the attempt: record it, owe the stop of what may exist, drain, answer the failure.
   *  The id is stopped even when the row no longer names it (a retire that ran between the steps), so nothing runs with no row.
   *  `owes` is whether ccd may have made the body: `yes`, `no`, or `unknown` (a lost `ws-add` answer re-measured absent). */
  const fail = async (detail: string, owes: 'yes' | 'no' | 'unknown'): Promise<CreateBodyAnswer> => {
    // A `failPending` that throws (a busy database) must not skip the drain: the pending row then stands and the id is drained
    // from here, and a stop that fails retries the write once so the id lands on `stopsOwed` (review 2349 F7).
    // An `unknown` id is recorded owed and NEVER drained in this call (review 2366 N2, the Global Constraint): ccd may still be
    // making it, so a stop answering `absent` now would clear a debt that is still real. A later drain (a DELETE, the next
    // designate, or designation B's deadline sweep, which re-drains `stopsOwed`) finds it absent or stops it.
    // A `failPending` that answers `unmeasured` recorded nothing (review 2366 N4, a residual): the pending row still names the
    // id and the next retire stops it, so a failure here is not logged as owed.
    let written = true;
    let recorded = true;
    try { recorded = coord.failPending(id, 'create-failed', d.clock.wall(), owes !== 'no').ok; } catch (err) { written = false; warnFail(id, err); }
    if (owes === 'unknown' && !written) {
      try { coord.failPending(id, 'create-failed', d.clock.wall(), true); } catch (err) { warnFail(id, err); }
    }
    const standing = coord.designationRead();
    const owed = standing.kind === 'unmeasured' || standing.row === null ? [] : standing.row.stopsOwed;
    const mine = owes === 'yes' || (owes === 'no' && !written) ? [id] : [];
    const ids = [...mine, ...owed].filter((x) => owes !== 'unknown' || x !== id);
    const drained = await drainOwedStops(d, ids, recorded ? new Set() : new Set([id]));
    if (!written && owes !== 'unknown' && drained.owed.includes(id)) {
      try { coord.failPending(id, 'create-failed', d.clock.wall(), true); } catch (err) { warnFail(id, err); }
    }
    return { ok: false, detail, sessionId: id };
  };

  const project = await body.ensureProject();
  if (!project.ok) return fail(project.detail, 'no');
  const profiled: RouteFields = { class: c.model, profile: 'overlord', profiledigest: launchDigestOf('overlord') };
  const route = d.kitRoute?.(profiled) ?? profiled;
  const made = await body.create(slug, id, verdict.wrapper, route, dec);
  if (!made.ok) return fail(made.detail, made.created);
  const bound = coord.bindPendingGeneration(id, made.generation, d.clock.wall());
  if (!bound.ok) return fail(bound.reason === 'unmeasured' ? bound.detail : `the attempt is no longer pending (${bound.reason})`, 'yes');
  const set = await body.writeSet(id, { poolset: verdict.poolset, acctorder: verdict.acctorder });
  if (!set.ok) return fail(set.detail, 'yes');
  const awake = await body.keepAwake(id, 'on');
  if (!awake.ok) return fail(awake.detail, 'yes');
  if (awake.foreign.length > 0) raiseForeignMarker(d, id, awake.foreign);
  const sent = await d.host.deliver(id, 'overlord-first-prompt');
  return { ok: true, prompted: sent.kind === 'sent' };
}

/** What Restart's steps answered: the markers and the first prompt, or the refusal word the door (or the start lane) answers. */
export type RestartBodyAnswer =
  | { ok: true; awake: boolean; prompted: boolean }
  | { ok: false; word: 'unavailable' | 'overlord-body-alive'; detail: string }
  | { ok: false; word: 'fleetFailed'; detail: string; sessionId: string };

/** Restart's steps after its verdict (designation B, plan Task 7; §6.4 C23), moved out of the Restart door (auto-start PR 3, Task 2;
 *  characterized first by `overlord-restart-steps.characterization.test.ts`) so the start lane runs the same ones: the same session
 *  id again, by the resume path. It writes the row in two ways only, each through the existing writer: it ends an overdue attempt
 *  (`endAttempt`, the decider's) through `failPending`, and its drain clears each stop it carries out through `stopDone`. `by` names
 *  who asked, for the log line. */
export async function restartBody(d: StartStepsDeps, r: { id: string; endAttempt: string | null; now: number; by: string }): Promise<RestartBodyAnswer> {
  const { coord, body } = d;
  const { id } = r;
  if (r.endAttempt !== null) {
    // An attempt past its deadline is over (`restart-ends-an-overdue-attempt`): failed through its one writer, in this hold,
    // its body's stop owed. A writer that throws answers a refusal word, as the create path's calls do (review 3754 F4).
    let ended: ReturnType<typeof coord.failPending>;
    try { ended = coord.failPending(r.endAttempt, 'deadline-passed', r.now, true); } catch (err) {
      return { ok: false, word: 'unavailable', detail: `the overdue attempt of ${r.endAttempt} could not be ended: ${err instanceof Error ? err.message : String(err)}` };
    }
    if (!ended.ok) return { ok: false, word: 'unavailable', detail: `the overdue attempt of ${r.endAttempt} could not be ended` };
    console.warn(`ccrc-server: Restart the Overlord: the attempt of ${r.endAttempt} was past its deadline and is failed (deadline-passed)`);
  }
  // Restart never starts the bound body while a stop is owed on the slot (review 3754 F1): every owed stop is drained first,
  // the ended attempt's included, and the result read. One still owed refuses as a failed forced stop does; the attempt stays
  // ended and the id stays owed, so the next Restart drains it again (`restart-starts-nothing-while-a-stop-is-owed`).
  const standing = coord.designationRead();
  if (standing.kind === 'unmeasured') return { ok: false, word: 'unavailable', detail: 'the designation row could not be read' };
  const owedIds = standing.row?.stopsOwed ?? [];
  if (owedIds.length > 0) {
    const drained = await drainOwedStops({ body, coord }, owedIds);
    if (drained.owed.length > 0) {
      return { ok: false, word: 'overlord-body-alive', detail: `a stop the Overlord owes failed: ${drained.owed.join(', ')}; nothing was started` };
    }
  }
  console.warn(`ccrc-server: Restart the Overlord: ensuring ${id}, asked by ${r.by}`);
  const ensured = await body.ensure(id);
  if (!ensured.ok) return { ok: false, word: 'fleetFailed', detail: ensured.detail, sessionId: id };
  // The markers are guards, never the fact (C4): a failed keep-awake or first prompt is said in the answer, not refused.
  const awake = await body.keepAwake(id, 'on');
  if (awake.ok && awake.foreign.length > 0) raiseForeignMarker(d, id, awake.foreign);
  const sent = await d.host.deliver(id, 'overlord-first-prompt');
  return { ok: true, awake: awake.ok, prompted: sent.kind === 'sent' };
}
